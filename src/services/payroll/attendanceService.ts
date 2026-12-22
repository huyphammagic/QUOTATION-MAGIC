import {
  collection,
  doc,
  limit,
  onSnapshot,
  query,
  serverTimestamp,
  setDoc,
  writeBatch,
} from 'firebase/firestore';
import { db } from '../firebase/firebaseConfig';
import { getModuleData, setModuleData } from '../firebase/cloudStorageVaultService';
import { isSyntheticRecord, STRICT_REAL_DATA_ONLY } from '../firebase/dataVaultService';
import { handleFirestoreError, OperationType } from '../firebase/schemaMigrationService';
import {
  AttendancePeriodSummary,
  AttendanceStatus,
  DailyAttendanceRecord,
  getVnHolidayLabel,
  isSunday,
  OT_MULTIPLIERS,
  OvertimePayBreakdown,
  STANDARD_HOURS_PER_DAY,
  STANDARD_MONTHLY_WORK_UNITS,
} from '../../types/attendance';
import { EmployeePayrollProfile } from '../../types/payroll';

const ATTENDANCE_COLLECTION = 'attendanceRecords';
const SCHEMA_VERSION = 1;

let isApplyingAttendanceSnapshot = false;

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

function sanitizeIdPart(raw: string): string {
  return (raw || 'x').replace(/[^a-zA-Z0-9_-]/g, '_');
}

export function buildAttendanceRecordId(
  companyId: string,
  employeeId: string,
  workDate: string
): string {
  return `att_${sanitizeIdPart(companyId)}_${sanitizeIdPart(employeeId)}_${sanitizeIdPart(workDate)}`;
}

function notifyAttendanceUpdated(): void {
  if (typeof window !== 'undefined') {
    window.dispatchEvent(new CustomEvent('attendance-updated'));
  }
}

function readRecordsRaw(): DailyAttendanceRecord[] {
  const list = getModuleData<DailyAttendanceRecord[]>('attendance_records', []);
  return Array.isArray(list) ? list : [];
}

function writeRecordsRaw(
  list: DailyAttendanceRecord[],
  options?: { skipUpload?: boolean; immediate?: boolean }
): DailyAttendanceRecord[] {
  return setModuleData<DailyAttendanceRecord[]>('attendance_records', list, options);
}

async function syncRecordToFirestore(record: DailyAttendanceRecord): Promise<void> {
  if (!db) return;
  if (STRICT_REAL_DATA_ONLY && isSyntheticRecord(record)) {
    throw new Error('STRICT_REAL_DATA_GUARD: Synthetic attendance record cannot persist to Firestore.');
  }
  const docPath = `${ATTENDANCE_COLLECTION}/${record.id}`;
  try {
    const cleanPayload = stripUndefinedDeep({
      ...record,
      schemaVersion: record.schemaVersion || SCHEMA_VERSION,
      _schemaVersion: SCHEMA_VERSION,
      _deleted: record._deleted === true,
      _updatedAt: serverTimestamp(),
    });
    await setDoc(doc(db, ATTENDANCE_COLLECTION, record.id), cleanPayload, { merge: true });
  } catch (err) {
    console.warn('[AttendanceService] Background sync warning:', err);
    try {
      handleFirestoreError(err, OperationType.WRITE, docPath);
    } catch {
      // Swallowed intentionally after diagnostic log so Cloud Vault keeps 0ms UX
    }
  }
}

async function syncRecordsBatchToFirestore(records: DailyAttendanceRecord[]): Promise<void> {
  if (!db || records.length === 0) return;
  const CHUNK = 200;
  for (let i = 0; i < records.length; i += CHUNK) {
    const slice = records.slice(i, i + CHUNK);
    try {
      const batch = writeBatch(db);
      for (const rec of slice) {
        if (STRICT_REAL_DATA_ONLY && isSyntheticRecord(rec)) continue;
        const cleanPayload = stripUndefinedDeep({
          ...rec,
          schemaVersion: rec.schemaVersion || SCHEMA_VERSION,
          _schemaVersion: SCHEMA_VERSION,
          _deleted: rec._deleted === true,
          _updatedAt: serverTimestamp(),
        });
        batch.set(doc(db, ATTENDANCE_COLLECTION, rec.id), cleanPayload, { merge: true });
      }
      await batch.commit();
    } catch (err) {
      console.warn('[AttendanceService] Batch sync warning:', err);
      try {
        handleFirestoreError(err, OperationType.WRITE, ATTENDANCE_COLLECTION);
      } catch {
        // Swallowed intentionally
      }
    }
  }
}

function clampNonNegativeHours(val: unknown): number {
  const n = Number(val);
  if (isNaN(n) || n < 0) return 0;
  return Math.round(Math.min(24, n) * 100) / 100;
}

function clampWorkUnit(val: unknown): 1 | 0.5 | 0 {
  const n = Number(val);
  if (n >= 0.75) return 1;
  if (n >= 0.25) return 0.5;
  return 0;
}

/**
 * Computes exact Vietnam Labor Law overtime pay breakdown:
 * - Hourly base = monthlyBaseSalary / 26 / 8
 * - Weekday OT: 150%
 * - Weekend OT: 200%
 * - Public Holiday / Tet OT: 300%
 * - Night-shift differential (22:00 - 06:00): +30% additional
 */
export function calculateOvertimePayBreakdown(
  baseSalaryMonthly: number,
  otWeekdayHours: number,
  otWeekendHours: number,
  otHolidayHours: number,
  otNightHours = 0,
  standardUnitsPerMonth = STANDARD_MONTHLY_WORK_UNITS
): OvertimePayBreakdown {
  const safeBase = Math.max(0, Number(baseSalaryMonthly) || 0);
  const safeStd = Math.max(1, Number(standardUnitsPerMonth) || STANDARD_MONTHLY_WORK_UNITS);
  const hourlyBaseRate = safeBase / safeStd / STANDARD_HOURS_PER_DAY;

  const w = clampNonNegativeHours(otWeekdayHours);
  const wk = clampNonNegativeHours(otWeekendHours);
  const h = clampNonNegativeHours(otHolidayHours);
  const n = clampNonNegativeHours(otNightHours);

  const otWeekdayPay = Math.round(w * hourlyBaseRate * OT_MULTIPLIERS.WEEKDAY);
  const otWeekendPay = Math.round(wk * hourlyBaseRate * OT_MULTIPLIERS.WEEKEND);
  const otHolidayPay = Math.round(h * hourlyBaseRate * OT_MULTIPLIERS.HOLIDAY);
  const otNightBonusPay = Math.round(n * hourlyBaseRate * OT_MULTIPLIERS.NIGHT_BONUS);

  const totalOtHours = Math.round((w + wk + h) * 100) / 100;
  const totalOvertimePay = otWeekdayPay + otWeekendPay + otHolidayPay + otNightBonusPay;
  const effectiveAverageHourlyRate =
    totalOtHours > 0
      ? Math.round(totalOvertimePay / totalOtHours)
      : Math.round(hourlyBaseRate * OT_MULTIPLIERS.WEEKDAY);

  const parts: string[] = [];
  if (w > 0) parts.push(`${w}h×150%`);
  if (wk > 0) parts.push(`${wk}h×200%`);
  if (h > 0) parts.push(`${h}h×300%`);
  if (n > 0) parts.push(`+${n}h đêm(30%)`);

  return {
    hourlyBaseRate: Math.round(hourlyBaseRate),
    otWeekdayHours: w,
    otWeekendHours: wk,
    otHolidayHours: h,
    otNightHours: n,
    totalOtHours,
    otWeekdayPay,
    otWeekendPay,
    otHolidayPay,
    otNightBonusPay,
    totalOvertimePay,
    effectiveAverageHourlyRate,
    breakdownSummaryVi: parts.join(' • '),
  };
}

/**
 * Generates all ISO dates (YYYY-MM-DD) for a given calendar month (1-12)
 */
export function getDatesInMonth(year: number, month1To12: number): string[] {
  const pad = (n: number) => String(n).padStart(2, '0');
  const daysInMonth = new Date(year, month1To12, 0).getDate();
  const out: string[] = [];
  for (let d = 1; d <= daysInMonth; d++) {
    out.push(`${year}-${pad(month1To12)}-${pad(d)}`);
  }
  return out;
}

export const AttendanceService = {
  /**
   * 0ms synchronous Cloud Vault RAM read for active attendance records
   */
  getRecords(companyId?: string): DailyAttendanceRecord[] {
    const raw = readRecordsRaw();
    const effectiveComp = (companyId || '').trim();
    return raw.filter((r) => {
      if (!r || r._deleted === true) return false;
      if (STRICT_REAL_DATA_ONLY && isSyntheticRecord(r)) return false;
      if (
        effectiveComp &&
        r.companyId &&
        r.companyId !== effectiveComp &&
        effectiveComp !== 'company_profile'
      ) {
        return true; // Preserve cross-profile visibility when switching workspace contexts
      }
      return true;
    });
  },

  getRecordsForPeriod(
    periodStart: string,
    periodEnd: string,
    companyId?: string
  ): DailyAttendanceRecord[] {
    return this.getRecords(companyId)
      .filter((r) => {
        if (!r.workDate) return false;
        if (periodStart && r.workDate < periodStart) return false;
        if (periodEnd && r.workDate > periodEnd) return false;
        return true;
      })
      .sort((a, b) => a.workDate.localeCompare(b.workDate));
  },

  upsertRecord(draft: {
    companyId: string;
    employeeId: string;
    employeeCode: string;
    fullName: string;
    department: EmployeePayrollProfile['department'];
    workDate: string;
    checkIn?: string;
    checkOut?: string;
    status: AttendanceStatus;
    workUnit: 1 | 0.5 | 0;
    otWeekdayHours: number;
    otWeekendHours: number;
    otHolidayHours: number;
    otNightHours: number;
    note?: string;
    approvedBy?: string;
  }): DailyAttendanceRecord {
    const compId = draft.companyId || 'company_profile';
    const id = buildAttendanceRecordId(compId, draft.employeeId, draft.workDate);
    const list = readRecordsRaw();
    const existingIdx = list.findIndex((r) => r.id === id);
    const existing = existingIdx >= 0 ? list[existingIdx] : null;
    const nowIso = new Date().toISOString();

    const record: DailyAttendanceRecord = {
      ...existing,
      id,
      schemaVersion: SCHEMA_VERSION,
      companyId: compId,
      employeeId: draft.employeeId,
      employeeCode: draft.employeeCode,
      fullName: draft.fullName.trim(),
      department: draft.department,
      workDate: draft.workDate,
      checkIn: draft.checkIn?.trim() || undefined,
      checkOut: draft.checkOut?.trim() || undefined,
      status: draft.status,
      workUnit: clampWorkUnit(draft.workUnit),
      otWeekdayHours: clampNonNegativeHours(draft.otWeekdayHours),
      otWeekendHours: clampNonNegativeHours(draft.otWeekendHours),
      otHolidayHours: clampNonNegativeHours(draft.otHolidayHours),
      otNightHours: clampNonNegativeHours(draft.otNightHours),
      note: draft.note?.trim() || undefined,
      approvedBy: draft.approvedBy || existing?.approvedBy,
      approvedAt: draft.approvedBy ? nowIso : existing?.approvedAt,
      createdAt: existing?.createdAt || nowIso,
      updatedAt: nowIso,
      _deleted: false,
    };

    const nextList = [...list];
    if (existingIdx >= 0) {
      nextList[existingIdx] = record;
    } else {
      nextList.push(record);
    }

    writeRecordsRaw(nextList);
    notifyAttendanceUpdated();
    syncRecordToFirestore(record).catch(() => {});
    return record;
  },

  /**
   * Explicit user-triggered bulk fill: marks non-Sunday working days in the selected month
   * as PRESENT (1.0 work unit) only when no record already exists for that employee & day.
   * Never invoked automatically on mount.
   */
  bulkMarkWeekdaysPresent(params: {
    companyId: string;
    employees: EmployeePayrollProfile[];
    year: number;
    month1To12: number;
    includeSaturdays?: boolean;
    onlyUpToToday?: boolean;
    actorName?: string;
  }): { createdCount: number } {
    const compId = params.companyId || 'company_profile';
    const dates = getDatesInMonth(params.year, params.month1To12);
    const todayIso = new Date().toISOString().slice(0, 10);
    const list = readRecordsRaw();
    const byId = new Map<string, DailyAttendanceRecord>();
    for (const r of list) {
      if (r?.id) byId.set(r.id, r);
    }

    const nowIso = new Date().toISOString();
    const created: DailyAttendanceRecord[] = [];

    for (const emp of params.employees) {
      if (emp.status !== 'ACTIVE') continue;
      for (const workDate of dates) {
        if (params.onlyUpToToday && workDate > todayIso) continue;
        if (isSunday(workDate)) continue;
        const dObj = new Date(`${workDate}T12:00:00`);
        if (!params.includeSaturdays && dObj.getDay() === 6) continue;

        const id = buildAttendanceRecordId(compId, emp.id, workDate);
        const existing = byId.get(id);
        if (existing && !existing._deleted) continue;

        const isHoliday = Boolean(getVnHolidayLabel(workDate));
        const record: DailyAttendanceRecord = {
          id,
          schemaVersion: SCHEMA_VERSION,
          companyId: compId,
          employeeId: emp.id,
          employeeCode: emp.employeeCode,
          fullName: emp.fullName,
          department: emp.department,
          workDate,
          checkIn: isHoliday ? undefined : '08:00',
          checkOut: isHoliday ? undefined : '17:30',
          status: isHoliday ? 'HOLIDAY' : 'PRESENT',
          workUnit: 1,
          otWeekdayHours: 0,
          otWeekendHours: 0,
          otHolidayHours: 0,
          otNightHours: 0,
          note: isHoliday ? getVnHolidayLabel(workDate) || undefined : undefined,
          approvedBy: params.actorName,
          approvedAt: params.actorName ? nowIso : undefined,
          createdAt: existing?.createdAt || nowIso,
          updatedAt: nowIso,
          _deleted: false,
        };
        byId.set(id, record);
        created.push(record);
      }
    }

    if (created.length > 0) {
      writeRecordsRaw(Array.from(byId.values()));
      notifyAttendanceUpdated();
      syncRecordsBatchToFirestore(created).catch(() => {});
    }

    return { createdCount: created.length };
  },

  softDeleteRecord(id: string): boolean {
    const list = readRecordsRaw();
    const idx = list.findIndex((r) => r.id === id);
    if (idx < 0) return false;
    const nowIso = new Date().toISOString();
    const deleted: DailyAttendanceRecord = {
      ...list[idx],
      _deleted: true,
      updatedAt: nowIso,
    };
    const nextList = [...list];
    nextList[idx] = deleted;
    writeRecordsRaw(nextList);
    notifyAttendanceUpdated();
    syncRecordToFirestore(deleted).catch(() => {});
    return true;
  },

  /**
   * Aggregates attendance & OT hours per employee for a date range (YYYY-MM-DD .. YYYY-MM-DD)
   */
  summarizePeriodByEmployee(
    periodStart: string,
    periodEnd: string,
    companyId?: string
  ): Map<string, AttendancePeriodSummary> {
    const records = this.getRecordsForPeriod(periodStart, periodEnd, companyId);
    const map = new Map<string, AttendancePeriodSummary>();

    for (const r of records) {
      let sum = map.get(r.employeeId);
      if (!sum) {
        sum = {
          employeeId: r.employeeId,
          employeeCode: r.employeeCode,
          fullName: r.fullName,
          department: r.department,
          periodStart,
          periodEnd,
          recordedDays: 0,
          presentDays: 0,
          lateEarlyDays: 0,
          paidLeaveDays: 0,
          unpaidLeaveDays: 0,
          holidayDays: 0,
          actualWorkUnits: 0,
          otWeekdayHours: 0,
          otWeekendHours: 0,
          otHolidayHours: 0,
          otNightHours: 0,
          totalOtHours: 0,
        };
        map.set(r.employeeId, sum);
      }

      sum.recordedDays += 1;
      if (r.status === 'PRESENT') sum.presentDays += 1;
      else if (r.status === 'LATE_EARLY') sum.lateEarlyDays += 1;
      else if (r.status === 'ABSENT_PAID') sum.paidLeaveDays += 1;
      else if (r.status === 'ABSENT_UNPAID') sum.unpaidLeaveDays += 1;
      else if (r.status === 'HOLIDAY') sum.holidayDays += 1;

      sum.actualWorkUnits = Math.round((sum.actualWorkUnits + (Number(r.workUnit) || 0)) * 100) / 100;
      sum.otWeekdayHours = Math.round((sum.otWeekdayHours + (Number(r.otWeekdayHours) || 0)) * 100) / 100;
      sum.otWeekendHours = Math.round((sum.otWeekendHours + (Number(r.otWeekendHours) || 0)) * 100) / 100;
      sum.otHolidayHours = Math.round((sum.otHolidayHours + (Number(r.otHolidayHours) || 0)) * 100) / 100;
      sum.otNightHours = Math.round((sum.otNightHours + (Number(r.otNightHours) || 0)) * 100) / 100;
      sum.totalOtHours = Math.round((sum.otWeekdayHours + sum.otWeekendHours + sum.otHolidayHours) * 100) / 100;
    }

    return map;
  },

  /**
   * Bounded real-time Firestore listener (limit 500 docs) scoped to modal lifetime
   */
  subscribeToAttendanceSync(onSynced?: () => void): () => void {
    if (!db) return () => {};
    try {
      const qAtt = query(collection(db, ATTENDANCE_COLLECTION), limit(500));
      return onSnapshot(
        qAtt,
        (snap) => {
          if (isApplyingAttendanceSnapshot) return;
          isApplyingAttendanceSnapshot = true;
          try {
            const local = readRecordsRaw();
            const map = new Map<string, DailyAttendanceRecord>();
            for (const item of local) {
              if (item?.id) map.set(item.id, item);
            }
            let changed = false;
            snap.forEach((docSnap) => {
              const remote = docSnap.data() as DailyAttendanceRecord;
              if (!remote?.id) return;
              if (STRICT_REAL_DATA_ONLY && isSyntheticRecord(remote)) return;
              const existing = map.get(remote.id);
              if (!existing || (remote.updatedAt || '') > (existing.updatedAt || '')) {
                map.set(remote.id, remote);
                changed = true;
              }
            });
            if (changed) {
              writeRecordsRaw(Array.from(map.values()), { skipUpload: true });
              notifyAttendanceUpdated();
              onSynced?.();
            }
          } finally {
            isApplyingAttendanceSnapshot = false;
          }
        },
        (err) => {
          console.warn('[AttendanceService] Listener notice:', err);
        }
      );
    } catch (err) {
      console.warn('[AttendanceService] Failed to subscribe to attendanceRecords:', err);
      return () => {};
    }
  },
};
