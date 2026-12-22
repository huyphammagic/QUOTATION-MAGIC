import {
  collection,
  doc,
  limit,
  onSnapshot,
  query,
  serverTimestamp,
  setDoc,
} from 'firebase/firestore';
import { db } from '../firebase/firebaseConfig';
import { getModuleData, setModuleData } from '../firebase/cloudStorageVaultService';
import { isSyntheticRecord, STRICT_REAL_DATA_ONLY } from '../firebase/dataVaultService';
import { handleFirestoreError, OperationType } from '../firebase/schemaMigrationService';
import { CompanyProfile, QuoteData } from '../../types/logistics';
import { ShipmentRecord } from '../../types/shipment';
import {
  resolveFundingSource,
  resolveReimbursementStatus,
  ShipmentDisbursementService,
} from '../shipment/shipmentDisbursementService';
import { numberToVietnameseWords } from '../../utils/numberToWords';
import {
  EmployeeDepartment,
  EmployeePayrollProfile,
  PAYROLL_PERIOD_META,
  PayrollCommissionLineItem,
  PayrollPayslipEntry,
  PayrollPeriodType,
  PayrollRunRecord,
  VIETNAM_PAYROLL_BANKS,
} from '../../types/payroll';
import {
  AttendanceService,
  calculateOvertimePayBreakdown,
} from './attendanceService';

const EMPLOYEES_COLLECTION = 'employeePayrollProfiles';
const PAYROLL_RUNS_COLLECTION = 'payrollRuns';
const SCHEMA_VERSION = 1;

let isApplyingEmployeeSnapshot = false;
let isApplyingRunSnapshot = false;

function stripUndefinedDeep<T>(value: T): T {
  if (Array.isArray(value)) {
    return value.map((v) => stripUndefinedDeep(v)) as unknown as T;
  }
  if (value && typeof value === 'object' && !(value instanceof Date)) {
    const out: Record<string, any> = {};
    for (const [k, v] of Object.entries(value as Record<string, any>)) {
      if (v !== undefined) {
        out[k] = stripUndefinedDeep(v);
      }
    }
    return out as T;
  }
  return value;
}

function normalizeNameForMatch(val?: string): string {
  if (!val) return '';
  return val
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/đ/g, 'd')
    .replace(/Đ/g, 'D')
    .toLowerCase()
    .replace(/\s+/g, ' ')
    .trim();
}

function namesMatch(a?: string, b?: string): boolean {
  const na = normalizeNameForMatch(a);
  const nb = normalizeNameForMatch(b);
  if (!na || !nb) return false;
  if (na === nb) return true;
  if (na.length >= 4 && nb.includes(na)) return true;
  if (nb.length >= 4 && na.includes(nb)) return true;
  return false;
}

function notifyPayrollUpdated(): void {
  if (typeof window !== 'undefined') {
    window.dispatchEvent(new CustomEvent('payroll-updated'));
  }
}

function readEmployeesRaw(): EmployeePayrollProfile[] {
  const list = getModuleData<EmployeePayrollProfile[]>('payroll_employees', []);
  return Array.isArray(list) ? list : [];
}

function writeEmployeesRaw(
  list: EmployeePayrollProfile[],
  options?: { skipUpload?: boolean; immediate?: boolean }
): EmployeePayrollProfile[] {
  return setModuleData<EmployeePayrollProfile[]>('payroll_employees', list, options);
}

function readRunsRaw(): PayrollRunRecord[] {
  const list = getModuleData<PayrollRunRecord[]>('payroll_runs', []);
  return Array.isArray(list) ? list : [];
}

function writeRunsRaw(
  list: PayrollRunRecord[],
  options?: { skipUpload?: boolean; immediate?: boolean }
): PayrollRunRecord[] {
  return setModuleData<PayrollRunRecord[]>('payroll_runs', list, options);
}

async function syncEmployeeToFirestore(emp: EmployeePayrollProfile): Promise<void> {
  if (!db) return;
  if (STRICT_REAL_DATA_ONLY && isSyntheticRecord(emp)) {
    throw new Error('STRICT_REAL_DATA_GUARD: Synthetic employee cannot persist to Firestore.');
  }
  const docPath = `${EMPLOYEES_COLLECTION}/${emp.id}`;
  try {
    const cleanPayload = stripUndefinedDeep({
      ...emp,
      schemaVersion: emp.schemaVersion || SCHEMA_VERSION,
      _schemaVersion: SCHEMA_VERSION,
      _deleted: emp._deleted === true,
      _updatedAt: serverTimestamp(),
    });
    await setDoc(doc(db, EMPLOYEES_COLLECTION, emp.id), cleanPayload, { merge: true });
  } catch (err) {
    console.warn('[PayrollService] Background employee sync warning:', err);
    try {
      handleFirestoreError(err, OperationType.WRITE, docPath);
    } catch {
      // Swallowed intentionally after diagnostic log so Cloud Vault keeps 0ms UX
    }
  }
}

async function syncRunToFirestore(run: PayrollRunRecord): Promise<void> {
  if (!db) return;
  if (STRICT_REAL_DATA_ONLY && isSyntheticRecord(run)) {
    throw new Error('STRICT_REAL_DATA_GUARD: Synthetic payroll run cannot persist to Firestore.');
  }
  const docPath = `${PAYROLL_RUNS_COLLECTION}/${run.id}`;
  try {
    const cleanPayload = stripUndefinedDeep({
      ...run,
      schemaVersion: run.schemaVersion || SCHEMA_VERSION,
      _schemaVersion: SCHEMA_VERSION,
      _deleted: run._deleted === true,
      _updatedAt: serverTimestamp(),
    });
    await setDoc(doc(db, PAYROLL_RUNS_COLLECTION, run.id), cleanPayload, { merge: true });
  } catch (err) {
    console.warn('[PayrollService] Background payroll run sync warning:', err);
    try {
      handleFirestoreError(err, OperationType.WRITE, docPath);
    } catch {
      // Swallowed intentionally
    }
  }
}

/**
 * Generates clean period boundaries and Vietnamese label for Daily / Weekly / Monthly / Quarterly / Custom runs.
 */
export function buildPeriodDefaults(
  periodType: PayrollPeriodType,
  refDateStr?: string
): {
  periodStart: string;
  periodEnd: string;
  periodLabel: string;
  standardWorkUnits: number;
  suggestedTitle: string;
} {
  const ref = refDateStr ? new Date(`${refDateStr}T12:00:00`) : new Date();
  const safeRef = isNaN(ref.getTime()) ? new Date() : ref;
  const pad = (n: number) => String(n).padStart(2, '0');
  const fmtIso = (d: Date) =>
    `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
  const fmtVi = (d: Date) =>
    `${pad(d.getDate())}/${pad(d.getMonth() + 1)}/${d.getFullYear()}`;

  const y = safeRef.getFullYear();
  const m = safeRef.getMonth();

  if (periodType === 'DAILY') {
    const iso = fmtIso(safeRef);
    const vi = fmtVi(safeRef);
    return {
      periodStart: iso,
      periodEnd: iso,
      periodLabel: `Ngày ${vi}`,
      standardWorkUnits: PAYROLL_PERIOD_META.DAILY.defaultUnits,
      suggestedTitle: `Bảng Lương Công Nhật / Chuyến - ${vi}`,
    };
  }

  if (periodType === 'WEEKLY') {
    const day = safeRef.getDay(); // 0=Sun, 1=Mon
    const diffToMon = day === 0 ? -6 : 1 - day;
    const mon = new Date(safeRef);
    mon.setDate(safeRef.getDate() + diffToMon);
    const sun = new Date(mon);
    sun.setDate(mon.getDate() + 6);
    const label = `${fmtVi(mon)} - ${fmtVi(sun)}`;
    return {
      periodStart: fmtIso(mon),
      periodEnd: fmtIso(sun),
      periodLabel: `Tuần (${label})`,
      standardWorkUnits: PAYROLL_PERIOD_META.WEEKLY.defaultUnits,
      suggestedTitle: `Bảng Lương Tuần (${label})`,
    };
  }

  if (periodType === 'QUARTERLY') {
    const qIndex = Math.floor(m / 3);
    const start = new Date(y, qIndex * 3, 1);
    const end = new Date(y, qIndex * 3 + 3, 0);
    const qLabel = `Quý ${qIndex + 1}/${y}`;
    return {
      periodStart: fmtIso(start),
      periodEnd: fmtIso(end),
      periodLabel: `${qLabel} (${fmtVi(start)} - ${fmtVi(end)})`,
      standardWorkUnits: PAYROLL_PERIOD_META.QUARTERLY.defaultUnits,
      suggestedTitle: `Bảng Lương & Hoa Hồng ${qLabel}`,
    };
  }

  if (periodType === 'CUSTOM') {
    const start = new Date(y, m, 1);
    const end = new Date(y, m, 15);
    return {
      periodStart: fmtIso(start),
      periodEnd: fmtIso(end),
      periodLabel: `${fmtVi(start)} - ${fmtVi(end)}`,
      standardWorkUnits: PAYROLL_PERIOD_META.CUSTOM.defaultUnits,
      suggestedTitle: `Bảng Lương Kỳ ${fmtVi(start)} - ${fmtVi(end)}`,
    };
  }

  // MONTHLY (default)
  const start = new Date(y, m, 1);
  const end = new Date(y, m + 1, 0);
  const mStr = `${pad(m + 1)}/${y}`;
  return {
    periodStart: fmtIso(start),
    periodEnd: fmtIso(end),
    periodLabel: `Tháng ${mStr}`,
    standardWorkUnits: PAYROLL_PERIOD_META.MONTHLY.defaultUnits,
    suggestedTitle: `Bảng Lương & Hoa Hồng Tháng ${mStr}`,
  };
}

/**
 * Computes progressive Vietnam Personal Income Tax (Thuế TNCN 7 bậc lũy tiến)
 * Deductibles: 11,000,000 VND self + 4,400,000 VND per dependent + employee BHXH 10.5%
 */
export function calculateVnPit(
  grossTaxableBaseVnd: number,
  socialInsuranceVnd: number,
  dependentsCount: number
): number {
  const selfDeduction = 11_000_000;
  const dependentDeduction = Math.max(0, Number(dependentsCount) || 0) * 4_400_000;
  const taxableIncome =
    Math.max(0, grossTaxableBaseVnd) -
    selfDeduction -
    dependentDeduction -
    Math.max(0, socialInsuranceVnd);

  if (taxableIncome <= 0) return 0;

  // Quick progressive formula (Biểu thuế lũy tiến từng phần VN)
  if (taxableIncome <= 5_000_000) return Math.round(taxableIncome * 0.05);
  if (taxableIncome <= 10_000_000) return Math.round(taxableIncome * 0.1 - 250_000);
  if (taxableIncome <= 18_000_000) return Math.round(taxableIncome * 0.15 - 750_000);
  if (taxableIncome <= 32_000_000) return Math.round(taxableIncome * 0.2 - 1_650_000);
  if (taxableIncome <= 52_000_000) return Math.round(taxableIncome * 0.25 - 3_250_000);
  if (taxableIncome <= 80_000_000) return Math.round(taxableIncome * 0.3 - 5_850_000);
  return Math.round(taxableIncome * 0.35 - 9_850_000);
}

/**
 * Deterministic 0ms recalculation of a single payslip entry
 */
export function recalculatePayslipEntry(
  entry: PayrollPayslipEntry,
  periodType: PayrollPeriodType
): PayrollPayslipEntry {
  const stdUnits = Math.max(1, Number(entry.standardWorkUnits) || 1);
  const actualUnits = Math.max(0, Number(entry.actualWorkUnits) || 0);
  const monthlyBase = Math.max(0, Number(entry.baseSalaryMonthly) || 0);
  const dailyOverride = Math.max(0, Number(entry.dailyRateOverride) || 0);

  let baseSalaryProrated = 0;
  if (periodType === 'DAILY' || periodType === 'WEEKLY' || periodType === 'CUSTOM') {
    const dailyRate = dailyOverride > 0 ? dailyOverride : monthlyBase / 26;
    baseSalaryProrated = Math.round(dailyRate * actualUnits);
  } else if (periodType === 'QUARTERLY') {
    const quarterBase = monthlyBase * 3;
    baseSalaryProrated = Math.round((quarterBase / stdUnits) * actualUnits);
  } else {
    // MONTHLY
    baseSalaryProrated = Math.round((monthlyBase / stdUnits) * actualUnits);
  }

  const hasTieredOt =
    (Number(entry.otWeekdayHours) || 0) > 0 ||
    (Number(entry.otWeekendHours) || 0) > 0 ||
    (Number(entry.otHolidayHours) || 0) > 0 ||
    (Number(entry.otNightHours) || 0) > 0;

  let otRate =
    Number(entry.overtimeHourlyRate) > 0
      ? Number(entry.overtimeHourlyRate)
      : Math.round((monthlyBase / 26 / 8) * 1.5);
  let overtimeHours = Math.max(0, Number(entry.overtimeHours) || 0);
  let overtimePay = Math.round(overtimeHours * otRate);
  let otNightPay = 0;
  let otBreakdownNote = entry.otBreakdownNote;

  if (hasTieredOt) {
    const breakdown = calculateOvertimePayBreakdown(
      monthlyBase,
      Number(entry.otWeekdayHours) || 0,
      Number(entry.otWeekendHours) || 0,
      Number(entry.otHolidayHours) || 0,
      Number(entry.otNightHours) || 0,
      26
    );
    overtimeHours = breakdown.totalOtHours;
    overtimePay = breakdown.totalOvertimePay;
    otNightPay = breakdown.otNightBonusPay;
    otRate = breakdown.effectiveAverageHourlyRate;
    otBreakdownNote = breakdown.breakdownSummaryVi || undefined;
  }

  const mealAllowance = Math.max(0, Math.round(Number(entry.mealAllowance) || 0));
  const phoneAllowance = Math.max(0, Math.round(Number(entry.phoneAllowance) || 0));
  const fuelAllowance = Math.max(0, Math.round(Number(entry.fuelAllowance) || 0));
  const salesCommissionPay = Math.max(0, Math.round(Number(entry.salesCommissionPay) || 0));
  const shipmentBonusPay = Math.max(0, Math.round(Number(entry.shipmentBonusPay) || 0));
  const otherBonusPay = Math.max(0, Math.round(Number(entry.otherBonusPay) || 0));

  const grossSalary =
    baseSalaryProrated +
    mealAllowance +
    phoneAllowance +
    fuelAllowance +
    overtimePay +
    salesCommissionPay +
    shipmentBonusPay +
    otherBonusPay;

  const insuranceBaseSalary = Math.max(0, Math.round(Number(entry.insuranceBaseSalary) || 0));
  const socialInsuranceEmployee =
    periodType === 'MONTHLY' ? Math.round(insuranceBaseSalary * 0.105) : 0;

  const personalIncomeTax = entry.applyPitTax
    ? calculateVnPit(grossSalary, socialInsuranceEmployee, entry.dependentsCount || 0)
    : 0;

  const salaryAdvanceDeduction = Math.max(
    0,
    Math.round(Number(entry.salaryAdvanceDeduction) || 0)
  );
  const otherDeduction = Math.max(0, Math.round(Number(entry.otherDeduction) || 0));

  const totalDeductions =
    socialInsuranceEmployee + personalIncomeTax + salaryAdvanceDeduction + otherDeduction;

  const netSalary = Math.max(0, grossSalary - totalDeductions);
  const personalReimbursementPay = Math.max(
    0,
    Math.round(Number(entry.personalReimbursementPay) || 0)
  );
  const netTransferAmount = Math.max(0, netSalary + personalReimbursementPay);
  const netTransferInWordsVi = numberToVietnameseWords(netTransferAmount);

  return {
    ...entry,
    standardWorkUnits: stdUnits,
    actualWorkUnits: actualUnits,
    overtimeHours,
    overtimeHourlyRate: otRate,
    otNightPay: hasTieredOt ? otNightPay : entry.otNightPay,
    otBreakdownNote,
    baseSalaryProrated,
    mealAllowance,
    phoneAllowance,
    fuelAllowance,
    overtimePay,
    salesCommissionPay,
    shipmentBonusPay,
    otherBonusPay,
    grossSalary,
    socialInsuranceEmployee,
    personalIncomeTax,
    salaryAdvanceDeduction,
    otherDeduction,
    totalDeductions,
    netSalary,
    personalReimbursementPay,
    netTransferAmount,
    netTransferInWordsVi,
  };
}

/**
 * Recomputes cached summary totals for a PayrollRunRecord
 */
export function recalculatePayrollRunTotals(run: PayrollRunRecord): PayrollRunRecord {
  const entries = (run.entries || []).map((e) => recalculatePayslipEntry(e, run.periodType));

  let totalGrossSalary = 0;
  let totalAllowancesAndBonuses = 0;
  let totalCommission = 0;
  let totalDeductions = 0;
  let totalPersonalReimbursements = 0;
  let totalNetTransfer = 0;
  let paidCount = 0;

  for (const e of entries) {
    totalGrossSalary += e.grossSalary;
    totalAllowancesAndBonuses +=
      e.mealAllowance +
      e.phoneAllowance +
      e.fuelAllowance +
      e.overtimePay +
      e.shipmentBonusPay +
      e.otherBonusPay;
    totalCommission += e.salesCommissionPay;
    totalDeductions += e.totalDeductions;
    totalPersonalReimbursements += e.personalReimbursementPay;
    totalNetTransfer += e.netTransferAmount;
    if (e.paymentStatus === 'PAID') paidCount++;
  }

  return {
    ...run,
    entries,
    totalGrossSalary,
    totalAllowancesAndBonuses,
    totalCommission,
    totalDeductions,
    totalPersonalReimbursements,
    totalNetTransfer,
    employeeCount: entries.length,
    paidCount,
  };
}

function resolveQuoteProfitVnd(q: QuoteData): number {
  const pVnd = Number(q.totalProfitVnd);
  if (!isNaN(pVnd) && pVnd !== 0) return Math.round(pVnd);
  const pUsd = Number(q.totalProfitUsd);
  if (!isNaN(pUsd) && pUsd !== 0) {
    const rate = Number(q.exchangeRate) > 0 ? Number(q.exchangeRate) : 25400;
    return Math.round(pUsd * rate);
  }
  return 0;
}

function getDefaultAllowanceRatio(periodType: PayrollPeriodType): number {
  if (periodType === 'QUARTERLY') return 3;
  if (periodType === 'WEEKLY') return 0.25;
  if (periodType === 'DAILY') return 0;
  return 1;
}

export const PayrollService = {
  /**
   * 0ms synchronous Cloud Vault RAM read for active employee payroll profiles
   */
  getEmployees(companyId?: string): EmployeePayrollProfile[] {
    const raw = readEmployeesRaw();
    const effectiveComp = (companyId || '').trim();
    return raw
      .filter((e) => {
        if (!e || e._deleted === true) return false;
        if (STRICT_REAL_DATA_ONLY && isSyntheticRecord(e)) return false;
        if (
          effectiveComp &&
          e.companyId &&
          e.companyId !== effectiveComp &&
          effectiveComp !== 'company_profile'
        ) {
          return true; // Preserve cross-profile visibility when switching workspace contexts
        }
        return true;
      })
      .sort((a, b) => (a.employeeCode || '').localeCompare(b.employeeCode || ''));
  },

  upsertEmployee(
    draft: Omit<EmployeePayrollProfile, 'id' | 'schemaVersion' | 'createdAt' | 'updatedAt'> & {
      id?: string;
      createdAt?: string;
      updatedAt?: string;
    }
  ): EmployeePayrollProfile {
    const list = readEmployeesRaw();
    const existingIdx = draft.id ? list.findIndex((e) => e.id === draft.id) : -1;
    const existing = existingIdx >= 0 ? list[existingIdx] : null;
    const nowIso = new Date().toISOString();

    const activeCount = list.filter((e) => !e._deleted).length;
    const resolvedBank = VIETNAM_PAYROLL_BANKS.find((b) => b.bankId === draft.bankId);

    const record: EmployeePayrollProfile = {
      ...existing,
      ...draft,
      id: existing?.id || draft.id || `emp_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
      schemaVersion: SCHEMA_VERSION,
      companyId: draft.companyId || existing?.companyId || 'company_profile',
      employeeCode:
        (draft.employeeCode || existing?.employeeCode || '').trim() ||
        `NV-${String(activeCount + 1).padStart(3, '0')}`,
      fullName: draft.fullName.trim(),
      jobTitle: draft.jobTitle.trim() || 'Chuyên viên Logistics',
      bankId: draft.bankId || existing?.bankId,
      bankName: draft.bankName || resolvedBank?.shortName || existing?.bankName,
      bankAccountNo: draft.bankAccountNo?.trim() || existing?.bankAccountNo,
      bankAccountHolder:
        draft.bankAccountHolder?.trim() ||
        existing?.bankAccountHolder ||
        draft.fullName.trim().toUpperCase(),
      baseSalaryMonthly: Math.max(0, Math.round(Number(draft.baseSalaryMonthly) || 0)),
      dailyRateOverride:
        draft.dailyRateOverride !== undefined
          ? Math.max(0, Math.round(Number(draft.dailyRateOverride) || 0))
          : existing?.dailyRateOverride,
      mealAllowance: Math.max(0, Math.round(Number(draft.mealAllowance) || 0)),
      phoneAllowance: Math.max(0, Math.round(Number(draft.phoneAllowance) || 0)),
      fuelAllowance: Math.max(0, Math.round(Number(draft.fuelAllowance) || 0)),
      commissionRatePercent: Math.max(0, Number(draft.commissionRatePercent) || 0),
      perShipmentBonusVnd: Math.max(0, Math.round(Number(draft.perShipmentBonusVnd) || 0)),
      insuranceBaseSalary: Math.max(0, Math.round(Number(draft.insuranceBaseSalary) || 0)),
      dependentsCount: Math.max(0, Math.round(Number(draft.dependentsCount) || 0)),
      applyPitTax: Boolean(draft.applyPitTax),
      status: draft.status || existing?.status || 'ACTIVE',
      createdAt: existing?.createdAt || draft.createdAt || nowIso,
      updatedAt: nowIso,
      _deleted: false,
    };

    const nextList = [...list];
    if (existingIdx >= 0) {
      nextList[existingIdx] = record;
    } else {
      nextList.push(record);
    }

    writeEmployeesRaw(nextList);
    notifyPayrollUpdated();
    syncEmployeeToFirestore(record).catch(() => {});

    return record;
  },

  softDeleteEmployee(id: string): boolean {
    const list = readEmployeesRaw();
    const idx = list.findIndex((e) => e.id === id);
    if (idx < 0) return false;
    const nowIso = new Date().toISOString();
    const deleted: EmployeePayrollProfile = {
      ...list[idx],
      _deleted: true,
      updatedAt: nowIso,
    };
    const nextList = [...list];
    nextList[idx] = deleted;
    writeEmployeesRaw(nextList);
    notifyPayrollUpdated();
    syncEmployeeToFirestore(deleted).catch(() => {});
    return true;
  },

  /**
   * Imports real staff names already present in CompanyProfile, Quotations, and Shipments
   * without duplicating existing profiles or inventing synthetic people.
   */
  seedEmployeesFromWorkspace(params: {
    companyProfile?: CompanyProfile;
    quotes?: QuoteData[];
    shipments?: ShipmentRecord[];
    companyId?: string;
  }): { addedCount: number; employees: EmployeePayrollProfile[] } {
    const existing = this.getEmployees(params.companyId);
    const compId = params.companyId || params.companyProfile?.companyId || 'company_profile';

    const candidates = new Map<
      string,
      {
        fullName: string;
        department: EmployeeDepartment;
        jobTitle: string;
        email?: string;
        phone?: string;
      }
    >();

    const registerCandidate = (
      rawName: string | undefined,
      dept: EmployeeDepartment,
      title: string,
      email?: string,
      phone?: string
    ) => {
      const clean = (rawName || '').trim();
      if (!clean || clean.length < 2) return;
      const lower = clean.toLowerCase();
      if (
        lower === 'n/a' ||
        lower === 'logistics operator' ||
        lower === 'unknown' ||
        lower.includes('admin')
      ) {
        return;
      }
      const key = normalizeNameForMatch(clean);
      if (!key) return;
      if (existing.some((e) => namesMatch(e.fullName, clean))) return;
      if (!candidates.has(key)) {
        candidates.set(key, {
          fullName: clean,
          department: dept,
          jobTitle: title,
          email,
          phone,
        });
      }
    };

    if (params.companyProfile?.salesRepName) {
      registerCandidate(
        params.companyProfile.salesRepName,
        'SALES',
        params.companyProfile.salesRepTitle || 'Chuyên viên Kinh doanh Logistics',
        params.companyProfile.salesRepEmail,
        params.companyProfile.salesRepPhone
      );
    }

    for (const q of params.quotes || []) {
      if (q.customer?.salesPerson) {
        registerCandidate(
          q.customer.salesPerson,
          'SALES',
          'Chuyên viên Kinh doanh (Sales Logistics)'
        );
      }
      if (q.company?.salesRepName) {
        registerCandidate(
          q.company.salesRepName,
          'SALES',
          q.company.salesRepTitle || 'Chuyên viên Kinh doanh Logistics',
          q.company.salesRepEmail,
          q.company.salesRepPhone
        );
      }
    }

    for (const s of params.shipments || []) {
      if (s.assignedToName) {
        registerCandidate(
          s.assignedToName,
          'OPS',
          'Nhân viên Hiện trường / Chứng từ (OPS)'
        );
      }
    }

    let addedCount = 0;
    for (const cand of candidates.values()) {
      this.upsertEmployee({
        companyId: compId,
        employeeCode: '',
        fullName: cand.fullName,
        department: cand.department,
        jobTitle: cand.jobTitle,
        email: cand.email,
        phone: cand.phone,
        baseSalaryMonthly: cand.department === 'SALES' ? 10_000_000 : 11_000_000,
        mealAllowance: 730_000,
        phoneAllowance: 300_000,
        fuelAllowance: cand.department === 'OPS' ? 1_000_000 : 500_000,
        commissionRatePercent: cand.department === 'SALES' ? 10 : 0,
        perShipmentBonusVnd: cand.department === 'OPS' || cand.department === 'DOCUMENTATION' ? 150_000 : 0,
        insuranceBaseSalary: 5_500_000,
        dependentsCount: 0,
        applyPitTax: false,
        status: 'ACTIVE',
      });
      addedCount++;
    }

    return { addedCount, employees: this.getEmployees(compId) };
  },

  /**
   * 0ms synchronous Cloud Vault RAM read for saved Payroll Runs
   */
  getPayrollRuns(companyId?: string): PayrollRunRecord[] {
    const raw = readRunsRaw();
    const effectiveComp = (companyId || '').trim();
    return raw
      .filter((r) => {
        if (!r || r._deleted === true) return false;
        if (STRICT_REAL_DATA_ONLY && isSyntheticRecord(r)) return false;
        if (
          effectiveComp &&
          r.companyId &&
          r.companyId !== effectiveComp &&
          effectiveComp !== 'company_profile'
        ) {
          return true;
        }
        return true;
      })
      .sort((a, b) => (b.periodStart || b.createdAt).localeCompare(a.periodStart || a.createdAt));
  },

  upsertPayrollRun(run: PayrollRunRecord): PayrollRunRecord {
    const list = readRunsRaw();
    const existingIdx = list.findIndex((r) => r.id === run.id);
    const nowIso = new Date().toISOString();
    const normalized = recalculatePayrollRunTotals({
      ...run,
      schemaVersion: SCHEMA_VERSION,
      updatedAt: nowIso,
      _deleted: false,
    });

    const nextList = [...list];
    if (existingIdx >= 0) {
      nextList[existingIdx] = normalized;
    } else {
      nextList.unshift(normalized);
    }

    writeRunsRaw(nextList);
    notifyPayrollUpdated();
    syncRunToFirestore(normalized).catch(() => {});

    return normalized;
  },

  softDeletePayrollRun(runId: string): boolean {
    const list = readRunsRaw();
    const idx = list.findIndex((r) => r.id === runId);
    if (idx < 0) return false;
    const nowIso = new Date().toISOString();
    const deleted: PayrollRunRecord = {
      ...list[idx],
      _deleted: true,
      updatedAt: nowIso,
    };
    const nextList = [...list];
    nextList[idx] = deleted;
    writeRunsRaw(nextList);
    notifyPayrollUpdated();
    syncRunToFirestore(deleted).catch(() => {});
    return true;
  },

  /**
   * Part 2: Zero-Entry Auto-Pull Engine
   * Pulls won Quote commissions (net of internal absorbed costs), OPS shipment bonuses,
   * and un-reimbursed Personal-Account expenses from ShipmentDisbursementService.
   */
  autoSyncOperationalMetricsForRun(
    run: PayrollRunRecord,
    quotes: QuoteData[],
    shipments: ShipmentRecord[]
  ): PayrollRunRecord {
    const start = run.periodStart;
    const end = run.periodEnd;
    const allDisbursements = ShipmentDisbursementService.getAllDisbursements(run.companyId);

    // Map internal absorbed shipment/quote expenses so Sales commission reflects true Net Gross Profit
    const internalCostByQuoteId = new Map<string, number>();
    const internalCostByQuoteNumber = new Map<string, number>();
    for (const d of allDisbursements) {
      if (d._deleted) continue;
      if (!d.isReimbursable || d.status === 'INTERNAL_ABSORBED') {
        const vnd = Number(d.totalVndEquivalent) || 0;
        if (d.quotationId) {
          internalCostByQuoteId.set(
            d.quotationId,
            (internalCostByQuoteId.get(d.quotationId) || 0) + vnd
          );
        }
        if (d.quotationNumber) {
          internalCostByQuoteNumber.set(
            d.quotationNumber,
            (internalCostByQuoteNumber.get(d.quotationNumber) || 0) + vnd
          );
        }
      }
    }

    const updatedEntries: PayrollPayslipEntry[] = run.entries.map((entry) => {
      const breakdown: PayrollCommissionLineItem[] = [];

      // 1. Sales Commissions from Won Quotes in Period
      let quotesWonCount = 0;
      let salesCommissionPay = 0;
      if ((Number(entry.commissionRatePercent) || 0) > 0) {
        const rateRatio = entry.commissionRatePercent / 100;
        for (const q of quotes) {
          const isWon =
            q.status === 'ACCEPTED' ||
            q.status === 'APPROVED' ||
            q.salesStage === 'DEAL_CLOSED';
          if (!isWon) continue;

          const qDate = (q.updatedDate || q.createdDate || '').slice(0, 10);
          if (start && qDate && qDate < start) continue;
          if (end && qDate && qDate > end) continue;

          const repName = q.customer?.salesPerson || q.company?.salesRepName;
          if (!namesMatch(repName, entry.fullName)) continue;

          const rawProfit = resolveQuoteProfitVnd(q);
          const absorbedCost =
            (q.id ? internalCostByQuoteId.get(q.id) || 0 : 0) ||
            (q.quoteNumber ? internalCostByQuoteNumber.get(q.quoteNumber) || 0 : 0);
          const netProfitVnd = Math.max(0, rawProfit - absorbedCost);
          const commVnd = Math.round(netProfitVnd * rateRatio);

          quotesWonCount++;
          salesCommissionPay += commVnd;
          breakdown.push({
            refNumber: q.quoteNumber,
            customerName: q.customer?.companyName || q.customer?.customerName || 'Khách hàng',
            grossProfitVnd: rawProfit,
            internalCostVnd: absorbedCost,
            commissionAmountVnd: commVnd,
            type: 'QUOTE_PROFIT',
          });
        }
      }

      // 2. OPS / Documentation Per-Shipment Bonuses in Period
      let shipmentsHandledCount = 0;
      let shipmentBonusPay = 0;
      if ((Number(entry.perShipmentBonusVnd) || 0) > 0) {
        for (const s of shipments) {
          if (s.status === 'CANCELLED') continue;
          const sDate = (s.etaActual || s.etdActual || s.updatedAt || s.createdAt || '').slice(
            0,
            10
          );
          if (start && sDate && sDate < start) continue;
          if (end && sDate && sDate > end) continue;

          const assignee = s.assignedToName || s.createdBy;
          if (!namesMatch(assignee, entry.fullName)) continue;

          shipmentsHandledCount++;
          shipmentBonusPay += entry.perShipmentBonusVnd;
          breakdown.push({
            refNumber: s.shipmentNumber,
            customerName: s.customerName || 'Lô hàng',
            grossProfitVnd: s.quotationSnapshot?.profitVnd || 0,
            internalCostVnd: 0,
            commissionAmountVnd: entry.perShipmentBonusVnd,
            type: 'SHIPMENT_BONUS',
          });
        }
      }

      // 3. Pending Personal-Account Reimbursements from ShipmentDisbursementService
      let personalReimbursementPay = 0;
      const includedDisbursementIds: string[] = [];
      for (const d of allDisbursements) {
        if (d._deleted) continue;
        if (resolveFundingSource(d) !== 'PERSONAL_ACCOUNT') continue;
        if (resolveReimbursementStatus(d) !== 'PENDING_REIMBURSE') continue;

        const payer = d.payerPersonName || d.advancedBy;
        if (!namesMatch(payer, entry.fullName)) continue;

        personalReimbursementPay += Math.round(Number(d.totalVndEquivalent) || 0);
        includedDisbursementIds.push(d.id);
      }

      return recalculatePayslipEntry(
        {
          ...entry,
          quotesWonCount,
          salesCommissionPay,
          shipmentsHandledCount,
          shipmentBonusPay,
          personalReimbursementPay,
          includedDisbursementIds,
          commissionBreakdown: breakdown,
        },
        run.periodType
      );
    });

    return this.upsertPayrollRun({
      ...run,
      entries: updatedEntries,
    });
  },

  /**
   * Syncs daily attendance records & tiered Vietnam Labor Law OT hours (150%/200%/300% +30% night)
   * directly into a PayrollRunRecord for the run's periodStart..periodEnd.
   */
  syncAttendanceToRun(run: PayrollRunRecord): {
    run: PayrollRunRecord;
    syncedEmployeesCount: number;
    totalOtHours: number;
    totalOvertimePay: number;
  } {
    const summaryMap = AttendanceService.summarizePeriodByEmployee(
      run.periodStart,
      run.periodEnd,
      run.companyId
    );
    if (summaryMap.size === 0) {
      return { run, syncedEmployeesCount: 0, totalOtHours: 0, totalOvertimePay: 0 };
    }

    let syncedEmployeesCount = 0;
    let totalOtHours = 0;
    let totalOvertimePay = 0;

    const updatedEntries: PayrollPayslipEntry[] = run.entries.map((entry) => {
      if (entry.paymentStatus === 'PAID') return entry;
      const sum = summaryMap.get(entry.employeeId);
      if (!sum || sum.recordedDays === 0) return entry;

      syncedEmployeesCount++;
      const recalculated = recalculatePayslipEntry(
        {
          ...entry,
          actualWorkUnits: sum.actualWorkUnits,
          otWeekdayHours: sum.otWeekdayHours,
          otWeekendHours: sum.otWeekendHours,
          otHolidayHours: sum.otHolidayHours,
          otNightHours: sum.otNightHours,
          overtimeHours: sum.totalOtHours,
          otSyncedFromTimesheet: true,
        },
        run.periodType
      );
      totalOtHours = Math.round((totalOtHours + recalculated.overtimeHours) * 100) / 100;
      totalOvertimePay += recalculated.overtimePay;
      return recalculated;
    });

    const saved = this.upsertPayrollRun({
      ...run,
      entries: updatedEntries,
    });

    return {
      run: saved,
      syncedEmployeesCount,
      totalOtHours,
      totalOvertimePay,
    };
  },

  /**
   * Builds a complete PayrollRunRecord from active employees and immediately runs Auto-Pull sync if enabled
   */
  createPayrollRunFromEmployees(params: {
    companyId: string;
    title: string;
    periodType: PayrollPeriodType;
    periodStart: string;
    periodEnd: string;
    periodLabel?: string;
    standardWorkUnits: number;
    autoPullOps: boolean;
    quotes: QuoteData[];
    shipments: ShipmentRecord[];
    actorName: string;
    employeeIds?: string[];
  }): PayrollRunRecord {
    const allEmployees = this.getEmployees(params.companyId).filter((e) => e.status === 'ACTIVE');
    const selectedEmployees =
      params.employeeIds && params.employeeIds.length > 0
        ? allEmployees.filter((e) => params.employeeIds!.includes(e.id))
        : allEmployees;

    const existingRuns = this.getPayrollRuns(params.companyId);
    const now = new Date();
    const yyyymm = `${now.getFullYear()}${String(now.getMonth() + 1).padStart(2, '0')}`;
    const runSeq = String(existingRuns.length + 1).padStart(3, '0');
    const runCode = `BL-${params.periodType.slice(0, 1)}-${yyyymm}-${runSeq}`;
    const allowanceRatio = getDefaultAllowanceRatio(params.periodType);
    const stdUnits = Math.max(1, Number(params.standardWorkUnits) || PAYROLL_PERIOD_META[params.periodType].defaultUnits);

    const entries: PayrollPayslipEntry[] = selectedEmployees.map((emp, idx) => {
      const baseEntry: PayrollPayslipEntry = {
        id: `ps_${Date.now()}_${idx}_${Math.random().toString(36).slice(2, 5)}`,
        payslipCode: `${runCode}-${emp.employeeCode || `NV${idx + 1}`}`,
        employeeId: emp.id,
        employeeCode: emp.employeeCode,
        fullName: emp.fullName,
        department: emp.department,
        jobTitle: emp.jobTitle,
        email: emp.email,
        phone: emp.phone,
        bankId: emp.bankId,
        bankName: emp.bankName,
        bankAccountNo: emp.bankAccountNo,
        bankAccountHolder: emp.bankAccountHolder || emp.fullName.toUpperCase(),

        baseSalaryMonthly: emp.baseSalaryMonthly,
        dailyRateOverride: emp.dailyRateOverride,
        standardWorkUnits: stdUnits,
        actualWorkUnits: stdUnits,
        overtimeHours: 0,
        overtimeHourlyRate: Math.round((emp.baseSalaryMonthly / 26 / 8) * 1.5),
        quotesWonCount: 0,
        shipmentsHandledCount: 0,
        commissionRatePercent: emp.commissionRatePercent,
        perShipmentBonusVnd: emp.perShipmentBonusVnd,
        insuranceBaseSalary: emp.insuranceBaseSalary,
        dependentsCount: emp.dependentsCount,
        applyPitTax: emp.applyPitTax,

        baseSalaryProrated: 0,
        mealAllowance: Math.round(emp.mealAllowance * allowanceRatio),
        phoneAllowance: Math.round(emp.phoneAllowance * allowanceRatio),
        fuelAllowance: Math.round(emp.fuelAllowance * allowanceRatio),
        overtimePay: 0,
        salesCommissionPay: 0,
        shipmentBonusPay: 0,
        otherBonusPay: 0,
        grossSalary: 0,

        socialInsuranceEmployee: 0,
        personalIncomeTax: 0,
        salaryAdvanceDeduction: 0,
        otherDeduction: 0,
        totalDeductions: 0,

        netSalary: 0,
        personalReimbursementPay: 0,
        includedDisbursementIds: [],
        netTransferAmount: 0,
        netTransferInWordsVi: '',

        commissionBreakdown: [],
        paymentStatus: 'PENDING',
      };

      return recalculatePayslipEntry(baseEntry, params.periodType);
    });

    const nowIso = now.toISOString();
    const draftRun: PayrollRunRecord = {
      id: `pr_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
      schemaVersion: SCHEMA_VERSION,
      companyId: params.companyId || 'company_profile',
      runCode,
      title: params.title.trim() || `Bảng Lương ${params.periodLabel || params.periodStart}`,
      periodType: params.periodType,
      periodStart: params.periodStart,
      periodEnd: params.periodEnd,
      periodLabel: params.periodLabel || `${params.periodStart} → ${params.periodEnd}`,
      standardWorkUnits: stdUnits,
      status: 'DRAFT',
      entries,
      totalGrossSalary: 0,
      totalAllowancesAndBonuses: 0,
      totalCommission: 0,
      totalDeductions: 0,
      totalPersonalReimbursements: 0,
      totalNetTransfer: 0,
      employeeCount: entries.length,
      paidCount: 0,
      createdBy: params.actorName,
      createdAt: nowIso,
      updatedAt: nowIso,
      _deleted: false,
    };

    if (params.autoPullOps) {
      return this.autoSyncOperationalMetricsForRun(draftRun, params.quotes, params.shipments);
    }
    return this.upsertPayrollRun(draftRun);
  },

  /**
   * Marks selected payslip entries as PAID and automatically settles any linked
   * Personal-Account expenses in ShipmentDisbursementService!
   */
  markPayslipsPaid(
    runId: string,
    entryIds: string[],
    paymentInfo: {
      paidAt?: string;
      paymentRef?: string;
      paidFromAccount?: string;
    },
    actorName = 'Kế toán'
  ): { run: PayrollRunRecord | null; reimbursedDisbursementsCount: number } {
    const runs = readRunsRaw();
    const target = runs.find((r) => r.id === runId && !r._deleted);
    if (!target) return { run: null, reimbursedDisbursementsCount: 0 };

    const idSet = new Set(entryIds);
    const nowIso = new Date().toISOString();
    const paidDate = paymentInfo.paidAt || nowIso.split('T')[0];
    const disbursementIdsToSettle: string[] = [];

    const updatedEntries = target.entries.map((entry) => {
      if (!idSet.has(entry.id)) return entry;
      if (entry.includedDisbursementIds && entry.includedDisbursementIds.length > 0) {
        for (const did of entry.includedDisbursementIds) {
          disbursementIdsToSettle.push(did);
        }
      }
      return {
        ...entry,
        paymentStatus: 'PAID' as const,
        paidAt: paidDate,
        paymentRef: paymentInfo.paymentRef?.trim() || entry.paymentRef,
        paidFromCompanyAccount:
          paymentInfo.paidFromAccount?.trim() || entry.paidFromCompanyAccount,
      };
    });

    const allPaid =
      updatedEntries.length > 0 && updatedEntries.every((e) => e.paymentStatus === 'PAID');

    const savedRun = this.upsertPayrollRun({
      ...target,
      entries: updatedEntries,
      status: allPaid ? 'PAID' : target.status === 'DRAFT' ? 'APPROVED' : target.status,
      paidAt: allPaid ? paidDate : target.paidAt,
      paidFromAccount: paymentInfo.paidFromAccount || target.paidFromAccount,
      batchPaymentRef: paymentInfo.paymentRef || target.batchPaymentRef,
    });

    let reimbursedDisbursementsCount = 0;
    if (disbursementIdsToSettle.length > 0) {
      const settled = ShipmentDisbursementService.markPersonalExpensesReimbursed(
        disbursementIdsToSettle,
        {
          reimbursedAt: paidDate,
          reimbursementRef: paymentInfo.paymentRef || savedRun.runCode,
          reimbursedFromAccount: paymentInfo.paidFromAccount || 'Tài khoản Công ty (Chi lương)',
          status: 'REIMBURSED',
          note: `Đã hoàn ứng gộp cùng kỳ lương ${savedRun.runCode}`,
        },
        actorName
      );
      reimbursedDisbursementsCount = settled.length;
    }

    return { run: savedRun, reimbursedDisbursementsCount };
  },

  /**
   * Real-time Firestore listener at workspace modal level (capped at 200 docs, zero loops)
   */
  subscribeToPayrollSync(onSynced?: () => void): () => void {
    if (!db) return () => {};

    const unsubs: Array<() => void> = [];

    try {
      const qEmp = query(collection(db, EMPLOYEES_COLLECTION), limit(200));
      unsubs.push(
        onSnapshot(
          qEmp,
          (snap) => {
            if (isApplyingEmployeeSnapshot) return;
            isApplyingEmployeeSnapshot = true;
            try {
              const local = readEmployeesRaw();
              const map = new Map<string, EmployeePayrollProfile>();
              for (const item of local) {
                if (item?.id) map.set(item.id, item);
              }
              let changed = false;
              snap.forEach((docSnap) => {
                const remote = docSnap.data() as EmployeePayrollProfile;
                if (!remote?.id) return;
                if (STRICT_REAL_DATA_ONLY && isSyntheticRecord(remote)) return;
                const existing = map.get(remote.id);
                if (!existing || (remote.updatedAt || '') > (existing.updatedAt || '')) {
                  map.set(remote.id, remote);
                  changed = true;
                }
              });
              if (changed) {
                writeEmployeesRaw(Array.from(map.values()), { skipUpload: true });
                notifyPayrollUpdated();
                onSynced?.();
              }
            } finally {
              isApplyingEmployeeSnapshot = false;
            }
          },
          (err) => {
            console.warn('[PayrollService] Employee listener notice:', err);
          }
        )
      );
    } catch (err) {
      console.warn('[PayrollService] Failed to subscribe to employees:', err);
    }

    try {
      const qRuns = query(collection(db, PAYROLL_RUNS_COLLECTION), limit(200));
      unsubs.push(
        onSnapshot(
          qRuns,
          (snap) => {
            if (isApplyingRunSnapshot) return;
            isApplyingRunSnapshot = true;
            try {
              const local = readRunsRaw();
              const map = new Map<string, PayrollRunRecord>();
              for (const item of local) {
                if (item?.id) map.set(item.id, item);
              }
              let changed = false;
              snap.forEach((docSnap) => {
                const remote = docSnap.data() as PayrollRunRecord;
                if (!remote?.id) return;
                if (STRICT_REAL_DATA_ONLY && isSyntheticRecord(remote)) return;
                const existing = map.get(remote.id);
                if (!existing || (remote.updatedAt || '') > (existing.updatedAt || '')) {
                  map.set(remote.id, remote);
                  changed = true;
                }
              });
              if (changed) {
                writeRunsRaw(Array.from(map.values()), { skipUpload: true });
                notifyPayrollUpdated();
                onSynced?.();
              }
            } finally {
              isApplyingRunSnapshot = false;
            }
          },
          (err) => {
            console.warn('[PayrollService] PayrollRun listener notice:', err);
          }
        )
      );
    } catch (err) {
      console.warn('[PayrollService] Failed to subscribe to payrollRuns:', err);
    }

    return () => {
      for (const u of unsubs) {
        try {
          u();
        } catch {
          // ignore
        }
      }
    };
  },
};
