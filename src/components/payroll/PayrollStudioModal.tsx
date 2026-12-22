import React, { useEffect, useMemo, useState } from 'react';
import {
  Banknote,
  Building2,
  Calendar,
  CalendarCheck2,
  Check,
  CheckCircle2,
  Copy,
  Download,
  Edit3,
  FileSpreadsheet,
  FileText,
  Landmark,
  Lock,
  Plus,
  RefreshCw,
  Search,
  Sparkles,
  Trash2,
  UserPlus,
  Users,
  Wallet,
  X,
} from 'lucide-react';
import { CompanyProfile, QuoteData } from '../../types/logistics';
import { ShipmentRecord } from '../../types/shipment';
import { ROLE_PERMISSIONS, UserRole } from '../../types/analytics';
import { getShipments } from '../../services/shipment/shipmentService';
import { ShipmentDisbursementService } from '../../services/shipment/shipmentDisbursementService';
import {
  EMPLOYEE_DEPARTMENT_META,
  EmployeeDepartment,
  EmployeePayrollProfile,
  PAYROLL_PERIOD_META,
  PAYROLL_STATUS_META,
  PayrollPayslipEntry,
  PayrollPeriodType,
  PayrollRunRecord,
  VIETNAM_PAYROLL_BANKS,
} from '../../types/payroll';
import {
  buildPeriodDefaults,
  PayrollService,
  recalculatePayslipEntry,
} from '../../services/payroll/payrollService';
import {
  exportBatchPayslipsPdf,
  exportPayrollSummaryExcel,
  exportPayslipPdf,
} from '../../utils/exportPayrollReport';
import { formatNumberVND } from '../../utils/formatters';
import { buildZaloPayslipMessage, PayslipPreviewModal } from './PayslipPreviewModal';

export interface PayrollStudioModalProps {
  isOpen: boolean;
  onClose: () => void;
  quotes: QuoteData[];
  shipments?: ShipmentRecord[];
  companyProfile?: CompanyProfile;
  userRole?: UserRole;
  currentUser?: { uid: string; displayName?: string; email?: string };
  activeLanguage?: 'vi' | 'en';
  onOpenAttendance?: (initialMonth?: string) => void;
}

type StudioTab = 'runs' | 'employees';

interface EmployeeFormState {
  id?: string;
  employeeCode: string;
  fullName: string;
  department: EmployeeDepartment;
  jobTitle: string;
  email: string;
  phone: string;
  bankId: string;
  bankAccountNo: string;
  bankAccountHolder: string;
  baseSalaryMonthly: number;
  dailyRateOverride: number;
  mealAllowance: number;
  phoneAllowance: number;
  fuelAllowance: number;
  commissionRatePercent: number;
  perShipmentBonusVnd: number;
  insuranceBaseSalary: number;
  dependentsCount: number;
  applyPitTax: boolean;
  status: 'ACTIVE' | 'INACTIVE';
  notes: string;
}

const EMPTY_EMPLOYEE_FORM: EmployeeFormState = {
  employeeCode: '',
  fullName: '',
  department: 'SALES',
  jobTitle: 'Chuyên viên Kinh doanh Logistics',
  email: '',
  phone: '',
  bankId: 'VCB',
  bankAccountNo: '',
  bankAccountHolder: '',
  baseSalaryMonthly: 10_000_000,
  dailyRateOverride: 0,
  mealAllowance: 730_000,
  phoneAllowance: 300_000,
  fuelAllowance: 500_000,
  commissionRatePercent: 10,
  perShipmentBonusVnd: 0,
  insuranceBaseSalary: 5_500_000,
  dependentsCount: 0,
  applyPitTax: false,
  status: 'ACTIVE',
  notes: '',
};

export const PayrollStudioModal: React.FC<PayrollStudioModalProps> = ({
  isOpen,
  onClose,
  quotes,
  shipments: propShipments,
  companyProfile,
  userRole = 'ADMIN',
  currentUser = { uid: 'user_operator', displayName: 'Quản trị / Kế toán' },
  activeLanguage = 'vi',
  onOpenAttendance,
}) => {
  const companyId = companyProfile?.companyId || 'company_profile';
  const actorName = currentUser?.displayName || companyProfile?.salesRepName || 'Kế toán';

  const [activeTab, setActiveTab] = useState<StudioTab>('runs');
  const [employees, setEmployees] = useState<EmployeePayrollProfile[]>(() =>
    PayrollService.getEmployees(companyId)
  );
  const [runs, setRuns] = useState<PayrollRunRecord[]>(() =>
    PayrollService.getPayrollRuns(companyId)
  );
  const [selectedRunId, setSelectedRunId] = useState<string>('');
  const [loadedShipments, setLoadedShipments] = useState<ShipmentRecord[]>(propShipments || []);
  const [searchQuery, setSearchQuery] = useState('');
  const [deptFilter, setDeptFilter] = useState<'ALL' | EmployeeDepartment>('ALL');

  // Inline feedback banner (replaces alert)
  const [bannerMessage, setBannerMessage] = useState<{
    type: 'success' | 'info' | 'warning';
    text: string;
  } | null>(null);

  // Create Run Drawer state
  const [isCreateRunOpen, setIsCreateRunOpen] = useState(false);
  const initialDefaults = useMemo(() => buildPeriodDefaults('MONTHLY'), []);
  const [newPeriodType, setNewPeriodType] = useState<PayrollPeriodType>('MONTHLY');
  const [newRefDate, setNewRefDate] = useState<string>(() => new Date().toISOString().split('T')[0]);
  const [newPeriodStart, setNewPeriodStart] = useState<string>(initialDefaults.periodStart);
  const [newPeriodEnd, setNewPeriodEnd] = useState<string>(initialDefaults.periodEnd);
  const [newPeriodLabel, setNewPeriodLabel] = useState<string>(initialDefaults.periodLabel);
  const [newRunTitle, setNewRunTitle] = useState<string>(initialDefaults.suggestedTitle);
  const [newStandardUnits, setNewStandardUnits] = useState<number>(initialDefaults.standardWorkUnits);
  const [newAutoPullOps, setNewAutoPullOps] = useState<boolean>(true);

  // Employee Editor Modal state
  const [isEmpFormOpen, setIsEmpFormOpen] = useState(false);
  const [empForm, setEmpForm] = useState<EmployeeFormState>(EMPTY_EMPLOYEE_FORM);

  // Batch / Single Payout Confirmation Bar state
  const [payoutTargetEntryIds, setPayoutTargetEntryIds] = useState<string[] | null>(null);
  const [payoutDate, setPayoutDate] = useState<string>(() => new Date().toISOString().split('T')[0]);
  const [payoutRef, setPayoutRef] = useState<string>('');
  const [payoutAccount, setPayoutAccount] = useState<string>('');

  // Confirm soft-delete states (2-step inline, zero window.confirm)
  const [confirmDeleteRunId, setConfirmDeleteRunId] = useState<string | null>(null);
  const [confirmDeleteEmpId, setConfirmDeleteEmpId] = useState<string | null>(null);

  // Payslip Preview Modal state
  const [previewEntryId, setPreviewEntryId] = useState<string | null>(null);
  const [copiedRowId, setCopiedRowId] = useState<string | null>(null);
  const [isExporting, setIsExporting] = useState(false);

  const permissions = ROLE_PERMISSIONS[userRole] || [];
  const hasPayrollAccess = permissions.includes('profitability.view');

  const showNotice = (type: 'success' | 'info' | 'warning', text: string) => {
    setBannerMessage({ type, text });
    setTimeout(() => {
      setBannerMessage((curr) => (curr?.text === text ? null : curr));
    }, 5000);
  };

  // Refresh local vault data + subscribe to Firestore sync only when modal is open
  useEffect(() => {
    if (!isOpen) return;

    const refreshLocal = () => {
      const nextEmps = PayrollService.getEmployees(companyId);
      const nextRuns = PayrollService.getPayrollRuns(companyId);
      setEmployees(nextEmps);
      setRuns(nextRuns);
      setSelectedRunId((prev) =>
        prev && nextRuns.some((r) => r.id === prev) ? prev : nextRuns[0]?.id || ''
      );
    };

    refreshLocal();
    const unsub = PayrollService.subscribeToPayrollSync(refreshLocal);
    window.addEventListener('payroll-updated', refreshLocal);

    return () => {
      unsub();
      window.removeEventListener('payroll-updated', refreshLocal);
    };
  }, [isOpen, companyId]);

  // Lazy load shipments once if not passed via props
  useEffect(() => {
    if (!isOpen) return;
    if (propShipments && propShipments.length > 0) {
      setLoadedShipments(propShipments);
      return;
    }
    let cancelled = false;
    getShipments(companyId, { pageLimit: 150 })
      .then((res) => {
        if (!cancelled && Array.isArray(res.shipments)) {
          setLoadedShipments(res.shipments);
        }
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, [isOpen, companyId, propShipments]);

  const companyBankOptions = useMemo(
    () => ShipmentDisbursementService.getCompanyBankOptions(companyProfile),
    [companyProfile]
  );

  useEffect(() => {
    if (!payoutAccount && companyBankOptions.length > 0) {
      setPayoutAccount(companyBankOptions[0].name);
    }
  }, [companyBankOptions, payoutAccount]);

  const activeRun = useMemo(() => {
    return runs.find((r) => r.id === selectedRunId) || runs[0] || null;
  }, [runs, selectedRunId]);

  const filteredRunEntries = useMemo(() => {
    if (!activeRun) return [];
    const q = searchQuery.toLowerCase().trim();
    return activeRun.entries.filter((e) => {
      if (deptFilter !== 'ALL' && e.department !== deptFilter) return false;
      if (!q) return true;
      return (
        e.fullName.toLowerCase().includes(q) ||
        e.employeeCode.toLowerCase().includes(q) ||
        e.jobTitle.toLowerCase().includes(q)
      );
    });
  }, [activeRun, searchQuery, deptFilter]);

  const filteredEmployees = useMemo(() => {
    const q = searchQuery.toLowerCase().trim();
    return employees.filter((e) => {
      if (deptFilter !== 'ALL' && e.department !== deptFilter) return false;
      if (!q) return true;
      return (
        e.fullName.toLowerCase().includes(q) ||
        e.employeeCode.toLowerCase().includes(q) ||
        e.jobTitle.toLowerCase().includes(q)
      );
    });
  }, [employees, searchQuery, deptFilter]);

  const previewEntry = useMemo(() => {
    if (!activeRun || !previewEntryId) return null;
    return activeRun.entries.find((e) => e.id === previewEntryId) || null;
  }, [activeRun, previewEntryId]);

  if (!isOpen) return null;

  const isVi = activeLanguage === 'vi';

  if (!hasPayrollAccess) {
    return (
      <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/70 backdrop-blur-xs p-4">
        <div className="w-full max-w-md bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 p-6 text-center shadow-2xl space-y-4">
          <div className="mx-auto w-12 h-12 rounded-xl bg-rose-50 dark:bg-rose-950/50 border border-rose-200 dark:border-rose-800 flex items-center justify-center">
            <Lock className="w-6 h-6 text-rose-600 dark:text-rose-400" />
          </div>
          <h3 className="text-base font-bold text-slate-900 dark:text-white">
            {isVi ? 'Không đủ quyền truy cập Bảng Lương' : 'Payroll Access Restricted'}
          </h3>
          <p className="text-xs text-slate-600 dark:text-slate-400">
            {isVi
              ? 'Phân hệ tính lương & hoa hồng yêu cầu quyền xem lợi nhuận (Admin, Sales Manager hoặc Pricing Specialist).'
              : 'Payroll & Commissions require Admin, Sales Manager, or Pricing Specialist permissions.'}
          </p>
          <button
            type="button"
            onClick={onClose}
            className="px-4 py-2 rounded-xl bg-slate-900 dark:bg-slate-700 text-white text-xs font-semibold cursor-pointer"
          >
            {isVi ? 'Đóng' : 'Close'}
          </button>
        </div>
      </div>
    );
  }

  const handlePeriodPresetChange = (type: PayrollPeriodType, dateStr = newRefDate) => {
    setNewPeriodType(type);
    const d = buildPeriodDefaults(type, dateStr);
    setNewPeriodStart(d.periodStart);
    setNewPeriodEnd(d.periodEnd);
    setNewPeriodLabel(d.periodLabel);
    setNewRunTitle(d.suggestedTitle);
    setNewStandardUnits(d.standardWorkUnits);
  };

  const handleSeedFromWorkspace = () => {
    const res = PayrollService.seedEmployeesFromWorkspace({
      companyProfile,
      quotes,
      shipments: loadedShipments,
      companyId,
    });
    setEmployees(res.employees);
    if (res.addedCount > 0) {
      showNotice(
        'success',
        `Đã tự động nhập ${res.addedCount} nhân sự thực tế từ Báo giá & Lô hàng vào hồ sơ lương.`
      );
    } else {
      showNotice(
        'info',
        'Tất cả nhân sự từ Báo giá & Lô hàng đã có sẵn trong danh sách hoặc chưa phát sinh tên mới.'
      );
    }
  };

  const handleCreateRunSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    let roster = PayrollService.getEmployees(companyId).filter((emp) => emp.status === 'ACTIVE');
    if (roster.length === 0) {
      const seeded = PayrollService.seedEmployeesFromWorkspace({
        companyProfile,
        quotes,
        shipments: loadedShipments,
        companyId,
      });
      roster = seeded.employees.filter((emp) => emp.status === 'ACTIVE');
      setEmployees(seeded.employees);
    }
    if (roster.length === 0) {
      showNotice(
        'warning',
        'Chưa có nhân sự nào đang hoạt động. Vui lòng thêm ít nhất 1 nhân viên ở tab Hồ Sơ Lương Nhân Sự.'
      );
      setIsCreateRunOpen(false);
      setActiveTab('employees');
      return;
    }

    const created = PayrollService.createPayrollRunFromEmployees({
      companyId,
      title: newRunTitle,
      periodType: newPeriodType,
      periodStart: newPeriodStart,
      periodEnd: newPeriodEnd,
      periodLabel: newPeriodLabel,
      standardWorkUnits: newStandardUnits,
      autoPullOps: newAutoPullOps,
      quotes,
      shipments: loadedShipments,
      actorName,
    });

    setRuns(PayrollService.getPayrollRuns(companyId));
    setSelectedRunId(created.id);
    setIsCreateRunOpen(false);
    setActiveTab('runs');
    showNotice(
      'success',
      `Đã tạo ${created.runCode} cho ${created.employeeCount} nhân viên (${created.periodLabel}).`
    );
  };

  const handleAutoPullActiveRun = () => {
    if (!activeRun) return;
    const synced = PayrollService.autoSyncOperationalMetricsForRun(
      activeRun,
      quotes,
      loadedShipments
    );
    setRuns(PayrollService.getPayrollRuns(companyId));
    showNotice(
      'success',
      `Đã đồng bộ lại Hoa hồng Sales (${formatNumberVND(synced.totalCommission)}đ) & Hoàn ứng TK Cá nhân (${formatNumberVND(synced.totalPersonalReimbursements)}đ).`
    );
  };

  const handleSyncAttendanceActiveRun = () => {
    if (!activeRun) return;
    const res = PayrollService.syncAttendanceToRun(activeRun);
    setRuns(PayrollService.getPayrollRuns(companyId));
    if (res.syncedEmployeesCount > 0) {
      showNotice(
        'success',
        `Đã đồng bộ chấm công & OT cho ${res.syncedEmployeesCount} nhân sự: ${res.totalOtHours}h (${formatNumberVND(res.totalOvertimePay)} đ).`
      );
    } else {
      showNotice(
        'warning',
        `Chưa có dữ liệu chấm công trong kỳ ${activeRun.periodStart} → ${activeRun.periodEnd}. Hãy mở "Chấm Công & OT" để ghi nhận.`
      );
    }
  };

  const handleInlineEntryUpdate = (
    entryId: string,
    patch: Partial<PayrollPayslipEntry>
  ) => {
    if (!activeRun) return;
    const nextEntries = activeRun.entries.map((entry) => {
      if (entry.id !== entryId) return entry;
      return recalculatePayslipEntry({ ...entry, ...patch }, activeRun.periodType);
    });
    const updated = PayrollService.upsertPayrollRun({
      ...activeRun,
      entries: nextEntries,
    });
    setRuns((prev) => prev.map((r) => (r.id === updated.id ? updated : r)));
  };

  const handleApproveRun = () => {
    if (!activeRun) return;
    const updated = PayrollService.upsertPayrollRun({
      ...activeRun,
      status: 'APPROVED',
      approvedBy: actorName,
      approvedAt: new Date().toISOString().split('T')[0],
    });
    setRuns(PayrollService.getPayrollRuns(companyId));
    showNotice('success', `Bảng lương ${updated.runCode} đã được duyệt chi.`);
  };

  const handleConfirmPayout = (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeRun || !payoutTargetEntryIds || payoutTargetEntryIds.length === 0) return;

    const { run, reimbursedDisbursementsCount } = PayrollService.markPayslipsPaid(
      activeRun.id,
      payoutTargetEntryIds,
      {
        paidAt: payoutDate,
        paymentRef: payoutRef,
        paidFromAccount: payoutAccount,
      },
      actorName
    );
    setRuns(PayrollService.getPayrollRuns(companyId));
    setPayoutTargetEntryIds(null);
    setPayoutRef('');
    if (run) {
      const reimbMsg =
        reimbursedDisbursementsCount > 0
          ? ` Đồng thời đã gạch nợ ${reimbursedDisbursementsCount} khoản hoàn ứng TK Cá nhân.`
          : '';
      showNotice(
        'success',
        `Đã xác nhận chi trả lương cho ${payoutTargetEntryIds.length} nhân sự.${reimbMsg}`
      );
    }
  };

  const handleDeleteRun = (runId: string) => {
    PayrollService.softDeletePayrollRun(runId);
    const remaining = PayrollService.getPayrollRuns(companyId);
    setRuns(remaining);
    if (selectedRunId === runId) {
      setSelectedRunId(remaining[0]?.id || '');
    }
    setConfirmDeleteRunId(null);
    showNotice('info', 'Đã xóa mềm bảng lương khỏi danh sách hiện hành.');
  };

  const handleSaveEmployee = (e: React.FormEvent) => {
    e.preventDefault();
    if (!empForm.fullName.trim()) return;
    const bankObj = VIETNAM_PAYROLL_BANKS.find((b) => b.bankId === empForm.bankId);
    PayrollService.upsertEmployee({
      id: empForm.id,
      companyId,
      employeeCode: empForm.employeeCode,
      fullName: empForm.fullName,
      department: empForm.department,
      jobTitle: empForm.jobTitle,
      email: empForm.email || undefined,
      phone: empForm.phone || undefined,
      bankId: empForm.bankId || undefined,
      bankName: bankObj?.shortName,
      bankAccountNo: empForm.bankAccountNo || undefined,
      bankAccountHolder: empForm.bankAccountHolder || empForm.fullName.toUpperCase(),
      baseSalaryMonthly: empForm.baseSalaryMonthly,
      dailyRateOverride: empForm.dailyRateOverride || undefined,
      mealAllowance: empForm.mealAllowance,
      phoneAllowance: empForm.phoneAllowance,
      fuelAllowance: empForm.fuelAllowance,
      commissionRatePercent: empForm.commissionRatePercent,
      perShipmentBonusVnd: empForm.perShipmentBonusVnd,
      insuranceBaseSalary: empForm.insuranceBaseSalary,
      dependentsCount: empForm.dependentsCount,
      applyPitTax: empForm.applyPitTax,
      status: empForm.status,
      notes: empForm.notes || undefined,
    });
    setEmployees(PayrollService.getEmployees(companyId));
    setIsEmpFormOpen(false);
    setEmpForm(EMPTY_EMPLOYEE_FORM);
    showNotice('success', `Đã lưu hồ sơ lương nhân viên ${empForm.fullName}.`);
  };

  const handleOpenEditEmployee = (emp: EmployeePayrollProfile) => {
    setEmpForm({
      id: emp.id,
      employeeCode: emp.employeeCode,
      fullName: emp.fullName,
      department: emp.department,
      jobTitle: emp.jobTitle,
      email: emp.email || '',
      phone: emp.phone || '',
      bankId: emp.bankId || 'VCB',
      bankAccountNo: emp.bankAccountNo || '',
      bankAccountHolder: emp.bankAccountHolder || '',
      baseSalaryMonthly: emp.baseSalaryMonthly,
      dailyRateOverride: emp.dailyRateOverride || 0,
      mealAllowance: emp.mealAllowance,
      phoneAllowance: emp.phoneAllowance,
      fuelAllowance: emp.fuelAllowance,
      commissionRatePercent: emp.commissionRatePercent,
      perShipmentBonusVnd: emp.perShipmentBonusVnd,
      insuranceBaseSalary: emp.insuranceBaseSalary,
      dependentsCount: emp.dependentsCount,
      applyPitTax: emp.applyPitTax,
      status: emp.status,
      notes: emp.notes || '',
    });
    setIsEmpFormOpen(true);
  };

  const handleCopyZaloRow = async (entry: PayrollPayslipEntry) => {
    if (!activeRun) return;
    const msg = buildZaloPayslipMessage(activeRun, entry, companyProfile);
    try {
      await navigator.clipboard.writeText(msg);
    } catch {
      const ta = document.createElement('textarea');
      ta.value = msg;
      ta.style.position = 'fixed';
      ta.style.opacity = '0';
      document.body.appendChild(ta);
      ta.select();
      document.execCommand('copy');
      document.body.removeChild(ta);
    }
    setCopiedRowId(entry.id);
    handleInlineEntryUpdate(entry.id, {
      sentAt: new Date().toISOString(),
      sentChannel: 'ZALO_COPY',
    });
    setTimeout(() => setCopiedRowId((c) => (c === entry.id ? null : c)), 2200);
  };

  const handleExportExcel = async () => {
    if (!activeRun) return;
    setIsExporting(true);
    try {
      await exportPayrollSummaryExcel({ run: activeRun, companyProfile });
      showNotice('success', `Đã xuất Excel 2 sheet (Bảng lương + Danh sách chuyển khoản).`);
    } finally {
      setIsExporting(false);
    }
  };

  const handleExportBatchPdf = async () => {
    if (!activeRun) return;
    setIsExporting(true);
    try {
      await exportBatchPayslipsPdf({ run: activeRun, companyProfile });
      showNotice('success', `Đã xuất PDF Phiếu lương hàng loạt cho ${activeRun.employeeCount} nhân viên.`);
    } finally {
      setIsExporting(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/75 backdrop-blur-xs p-2 sm:p-4">
      <div className="w-full max-w-[1440px] h-[94vh] bg-slate-50 dark:bg-slate-950 rounded-2xl border border-slate-200 dark:border-slate-800 shadow-2xl flex flex-col overflow-hidden">
        {/* Top Modal Header */}
        <div className="px-5 py-3.5 bg-white dark:bg-slate-900 border-b border-slate-200 dark:border-slate-800 flex flex-wrap items-center justify-between gap-3 shrink-0">
          <div className="flex items-center gap-3 min-w-0">
            <div className="w-10 h-10 rounded-xl bg-blue-600 text-white flex items-center justify-center shrink-0">
              <Banknote className="w-5 h-5" />
            </div>
            <div className="min-w-0">
              <h2 className="text-base font-bold text-slate-900 dark:text-white truncate">
                {isVi
                  ? 'Bảng Lương Đa Kỳ & Phiếu Lương Điện Tử (E-Payslip Studio)'
                  : 'Multi-Period Payroll & E-Payslip Studio'}
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-400 truncate">
                {isVi
                  ? 'Tính lương theo Ngày / Tuần / Tháng / Quý • Tự động kéo Hoa hồng Sales, Thưởng lô OPS & Hoàn ứng TK Cá nhân'
                  : 'Daily / Weekly / Monthly / Quarterly Payroll • Auto-sync Sales commissions, OPS bonuses & personal reimbursements'}
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2">
            {/* Segmented Tab Switch */}
            <div className="inline-flex rounded-xl bg-slate-100 dark:bg-slate-800 p-1 border border-slate-200 dark:border-slate-700">
              <button
                type="button"
                onClick={() => setActiveTab('runs')}
                className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold transition-colors cursor-pointer ${
                  activeTab === 'runs'
                    ? 'bg-white dark:bg-slate-900 text-blue-700 dark:text-blue-400 shadow-xs'
                    : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
                }`}
              >
                <Calendar className="w-3.5 h-3.5" />
                <span>{isVi ? 'Bảng Tính Lương Đa Kỳ' : 'Payroll Runs'}</span>
                <span className="font-mono text-[11px] px-1.5 rounded bg-slate-100 dark:bg-slate-800">
                  {runs.length}
                </span>
              </button>
              <button
                type="button"
                onClick={() => setActiveTab('employees')}
                className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold transition-colors cursor-pointer ${
                  activeTab === 'employees'
                    ? 'bg-white dark:bg-slate-900 text-blue-700 dark:text-blue-400 shadow-xs'
                    : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
                }`}
              >
                <Users className="w-3.5 h-3.5" />
                <span>{isVi ? 'Hồ Sơ Lương Nhân Sự' : 'Employee Profiles'}</span>
                <span className="font-mono text-[11px] px-1.5 rounded bg-slate-100 dark:bg-slate-800">
                  {employees.length}
                </span>
              </button>
            </div>

            {onOpenAttendance && (
              <button
                type="button"
                onClick={() => onOpenAttendance(activeRun?.periodStart?.slice(0, 7))}
                className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-teal-600 hover:bg-teal-500 text-white text-xs font-semibold transition-colors cursor-pointer"
                title="Mở Bảng Chấm Công Ngày & Tăng Ca (150% / 200% / 300% +30% đêm)"
              >
                <CalendarCheck2 className="w-3.5 h-3.5" />
                <span>{isVi ? 'Chấm Công & OT' : 'Attendance & OT'}</span>
              </button>
            )}

            <button
              type="button"
              onClick={onClose}
              className="p-2 rounded-xl text-slate-500 hover:text-slate-900 dark:text-slate-400 dark:hover:text-white hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors cursor-pointer"
              aria-label="Đóng"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        {/* Inline Feedback Banner */}
        {bannerMessage && (
          <div
            className={`px-5 py-2 text-xs font-medium flex items-center justify-between border-b shrink-0 ${
              bannerMessage.type === 'success'
                ? 'bg-emerald-50 text-emerald-800 border-emerald-200 dark:bg-emerald-950/60 dark:text-emerald-300 dark:border-emerald-800'
                : bannerMessage.type === 'warning'
                ? 'bg-amber-50 text-amber-800 border-amber-200 dark:bg-amber-950/60 dark:text-amber-300 dark:border-amber-800'
                : 'bg-blue-50 text-blue-800 border-blue-200 dark:bg-blue-950/60 dark:text-blue-300 dark:border-blue-800'
            }`}
          >
            <span>{bannerMessage.text}</span>
            <button
              type="button"
              onClick={() => setBannerMessage(null)}
              className="p-0.5 hover:opacity-75 cursor-pointer"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          </div>
        )}

        {/* Main Content Body */}
        <div className="flex-1 overflow-y-auto p-4 sm:p-5 space-y-4">
          {activeTab === 'runs' ? (
            <>
              {/* Run Selector & Primary Actions Bar */}
              <div className="bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800 p-3.5 flex flex-wrap items-center justify-between gap-3">
                <div className="flex flex-wrap items-center gap-2.5 min-w-0 flex-1">
                  {runs.length > 0 ? (
                    <select
                      value={activeRun?.id || ''}
                      onChange={(e) => setSelectedRunId(e.target.value)}
                      className="min-w-[260px] max-w-md px-3 py-2 rounded-xl bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-xs font-semibold text-slate-900 dark:text-white"
                    >
                      {runs.map((r) => (
                        <option key={r.id} value={r.id}>
                          [{PAYROLL_PERIOD_META[r.periodType]?.vi}] {r.title} ({r.runCode}) •{' '}
                          {PAYROLL_STATUS_META[r.status]?.vi}
                        </option>
                      ))}
                    </select>
                  ) : (
                    <span className="text-xs text-slate-500 dark:text-slate-400">
                      Chưa có bảng lương nào. Bấm "+ Tạo Bảng Lương Mới" để bắt đầu.
                    </span>
                  )}

                  {activeRun && (
                    <span
                      className={`text-[11px] font-semibold px-2.5 py-1 rounded-lg border ${
                        PAYROLL_STATUS_META[activeRun.status]?.badgeClass
                      }`}
                    >
                      {PAYROLL_STATUS_META[activeRun.status]?.vi} ({activeRun.paidCount}/
                      {activeRun.employeeCount} đã chi)
                    </span>
                  )}
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    onClick={() => setIsCreateRunOpen(true)}
                    className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-blue-600 hover:bg-blue-500 text-white text-xs font-semibold transition-colors cursor-pointer"
                  >
                    <Plus className="w-3.5 h-3.5" />
                    <span>Tạo Bảng Lương Mới</span>
                  </button>

                  {activeRun && (
                    <>
                      <button
                        type="button"
                        onClick={handleSyncAttendanceActiveRun}
                        className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-teal-50 hover:bg-teal-100 dark:bg-teal-950/40 dark:hover:bg-teal-950/70 text-teal-800 dark:text-teal-300 border border-teal-200 dark:border-teal-800 text-xs font-semibold transition-colors cursor-pointer"
                        title="Đồng bộ ngày công & giờ OT (150%/200%/300% +30% đêm) từ bảng chấm công"
                      >
                        <CalendarCheck2 className="w-3.5 h-3.5 text-teal-600 dark:text-teal-400" />
                        <span>Đồng Bộ Chấm Công</span>
                      </button>

                      <button
                        type="button"
                        onClick={handleAutoPullActiveRun}
                        className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-slate-100 hover:bg-slate-200 dark:bg-slate-800 dark:hover:bg-slate-700 text-slate-800 dark:text-slate-100 border border-slate-200 dark:border-slate-700 text-xs font-semibold transition-colors cursor-pointer"
                        title="Tự động kéo lại Hoa hồng chốt Deal, Thưởng lô OPS và Hoàn ứng TK Cá nhân"
                      >
                        <RefreshCw className="w-3.5 h-3.5 text-blue-600 dark:text-blue-400" />
                        <span>Kéo Hoa Hồng & Hoàn Ứng</span>
                      </button>

                      {activeRun.status === 'DRAFT' && (
                        <button
                          type="button"
                          onClick={handleApproveRun}
                          className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-500 text-white text-xs font-semibold transition-colors cursor-pointer"
                        >
                          <CheckCircle2 className="w-3.5 h-3.5" />
                          <span>Duyệt Bảng Lương</span>
                        </button>
                      )}

                      {activeRun.paidCount < activeRun.employeeCount && (
                        <button
                          type="button"
                          onClick={() =>
                            setPayoutTargetEntryIds(
                              activeRun.entries
                                .filter((e) => e.paymentStatus !== 'PAID')
                                .map((e) => e.id)
                            )
                          }
                          className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-semibold transition-colors cursor-pointer"
                        >
                          <Wallet className="w-3.5 h-3.5" />
                          <span>Chi Trả Hàng Loạt</span>
                        </button>
                      )}

                      <button
                        type="button"
                        onClick={handleExportExcel}
                        disabled={isExporting}
                        className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-white dark:bg-slate-900 hover:bg-slate-50 dark:hover:bg-slate-800 text-slate-700 dark:text-slate-200 border border-slate-200 dark:border-slate-700 text-xs font-semibold transition-colors cursor-pointer"
                      >
                        <FileSpreadsheet className="w-3.5 h-3.5 text-emerald-600" />
                        <span>Xuất Excel (Bank)</span>
                      </button>

                      <button
                        type="button"
                        onClick={handleExportBatchPdf}
                        disabled={isExporting}
                        className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-white dark:bg-slate-900 hover:bg-slate-50 dark:hover:bg-slate-800 text-slate-700 dark:text-slate-200 border border-slate-200 dark:border-slate-700 text-xs font-semibold transition-colors cursor-pointer"
                      >
                        <Download className="w-3.5 h-3.5 text-rose-600" />
                        <span>PDF Hàng Loạt</span>
                      </button>

                      {confirmDeleteRunId === activeRun.id ? (
                        <div className="inline-flex items-center gap-1 bg-rose-50 dark:bg-rose-950/60 border border-rose-200 dark:border-rose-800 rounded-xl px-2 py-1">
                          <button
                            type="button"
                            onClick={() => handleDeleteRun(activeRun.id)}
                            className="text-[11px] font-bold text-rose-700 dark:text-rose-300 px-1.5 cursor-pointer"
                          >
                            Xác nhận xóa
                          </button>
                          <button
                            type="button"
                            onClick={() => setConfirmDeleteRunId(null)}
                            className="text-[11px] text-slate-500 px-1 cursor-pointer"
                          >
                            Hủy
                          </button>
                        </div>
                      ) : (
                        <button
                          type="button"
                          onClick={() => setConfirmDeleteRunId(activeRun.id)}
                          className="p-2 rounded-xl text-slate-400 hover:text-rose-600 hover:bg-rose-50 dark:hover:bg-rose-950/50 transition-colors cursor-pointer"
                          title="Xóa mềm bảng lương"
                        >
                          <Trash2 className="w-4 h-4" />
                        </button>
                      )}
                    </>
                  )}
                </div>
              </div>

              {/* Payout Execution Modal Strip */}
              {payoutTargetEntryIds && activeRun && (
                <form
                  onSubmit={handleConfirmPayout}
                  className="bg-emerald-50 dark:bg-emerald-950/30 border border-emerald-200 dark:border-emerald-800 rounded-xl p-4 flex flex-wrap items-end gap-3"
                >
                  <div className="flex-1 min-w-[200px]">
                    <div className="text-xs font-bold text-emerald-900 dark:text-emerald-200">
                      Xác nhận chi trả lương cho {payoutTargetEntryIds.length} nhân sự
                    </div>
                    <p className="text-[11px] text-emerald-700 dark:text-emerald-300">
                      Hệ thống sẽ tự động gạch nợ hoàn ứng các khoản chi bằng Tài khoản Cá nhân đi kèm kỳ lương này.
                    </p>
                  </div>
                  <div>
                    <label className="block text-[11px] font-semibold text-slate-700 dark:text-slate-300 mb-1">
                      Ngày chi tiền
                    </label>
                    <input
                      type="date"
                      value={payoutDate}
                      onChange={(e) => setPayoutDate(e.target.value)}
                      className="px-2.5 py-1.5 rounded-lg bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-xs"
                      required
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] font-semibold text-slate-700 dark:text-slate-300 mb-1">
                      Chi từ Tài khoản Công ty
                    </label>
                    <select
                      value={payoutAccount}
                      onChange={(e) => setPayoutAccount(e.target.value)}
                      className="px-2.5 py-1.5 rounded-lg bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-xs min-w-[200px]"
                    >
                      {companyBankOptions.map((opt) => (
                        <option key={opt.name} value={opt.name}>
                          {opt.name}
                        </option>
                      ))}
                    </select>
                  </div>
                  <div>
                    <label className="block text-[11px] font-semibold text-slate-700 dark:text-slate-300 mb-1">
                      Mã UNC / Tham chiếu
                    </label>
                    <input
                      type="text"
                      value={payoutRef}
                      onChange={(e) => setPayoutRef(e.target.value)}
                      placeholder="VD: UNC-LUONG-T12"
                      className="px-2.5 py-1.5 rounded-lg bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-xs w-40"
                    />
                  </div>
                  <div className="flex items-center gap-2">
                    <button
                      type="submit"
                      className="px-3.5 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-semibold cursor-pointer"
                    >
                      Xác nhận Đã Chi
                    </button>
                    <button
                      type="button"
                      onClick={() => setPayoutTargetEntryIds(null)}
                      className="px-3 py-1.5 rounded-lg bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-xs cursor-pointer"
                    >
                      Hủy
                    </button>
                  </div>
                </form>
              )}

              {/* Active Run KPI Strip */}
              {activeRun ? (
                <>
                  <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
                    <div className="bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800 p-4">
                      <div className="text-xs font-medium text-slate-500 dark:text-slate-400">
                        Tổng Quỹ Lương (Gross)
                      </div>
                      <div className="text-xl font-bold text-slate-900 dark:text-white mt-1 tabular-nums">
                        {formatNumberVND(activeRun.totalGrossSalary)} đ
                      </div>
                      <div className="text-[11px] text-slate-500 mt-1">
                        {activeRun.periodLabel} • {activeRun.employeeCount} nhân sự
                      </div>
                    </div>

                    <div className="bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800 p-4">
                      <div className="text-xs font-medium text-slate-500 dark:text-slate-400">
                        Hoa Hồng Sales & Thưởng
                      </div>
                      <div className="text-xl font-bold text-blue-700 dark:text-blue-400 mt-1 tabular-nums">
                        {formatNumberVND(activeRun.totalCommission + activeRun.totalAllowancesAndBonuses)} đ
                      </div>
                      <div className="text-[11px] text-slate-500 mt-1 tabular-nums">
                        Hoa hồng Deal: {formatNumberVND(activeRun.totalCommission)} đ
                      </div>
                    </div>

                    <div className="bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800 p-4">
                      <div className="text-xs font-medium text-slate-500 dark:text-slate-400">
                        Gộp Hoàn Ứng TK Cá Nhân
                      </div>
                      <div className="text-xl font-bold text-amber-700 dark:text-amber-400 mt-1 tabular-nums">
                        {formatNumberVND(activeRun.totalPersonalReimbursements)} đ
                      </div>
                      <div className="text-[11px] text-slate-500 mt-1">
                        Miễn thuế TNCN • Tự gạch nợ khi trả lương
                      </div>
                    </div>

                    <div className="bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800 p-4">
                      <div className="text-xs font-medium text-slate-500 dark:text-slate-400">
                        Tổng Thực Chuyển Khoản
                      </div>
                      <div className="text-xl font-bold text-emerald-700 dark:text-emerald-400 mt-1 tabular-nums">
                        {formatNumberVND(activeRun.totalNetTransfer)} đ
                      </div>
                      <div className="text-[11px] text-slate-500 mt-1 tabular-nums">
                        Khấu trừ BHXH/TNCN/Ứng: -{formatNumberVND(activeRun.totalDeductions)} đ
                      </div>
                    </div>
                  </div>

                  {/* Filter Strip */}
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="relative flex-1 min-w-[220px] max-w-sm">
                      <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                      <input
                        type="text"
                        value={searchQuery}
                        onChange={(e) => setSearchQuery(e.target.value)}
                        placeholder="Tìm theo tên, mã NV, chức danh..."
                        className="w-full pl-8 pr-3 py-1.5 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 text-xs"
                      />
                    </div>
                    <select
                      value={deptFilter}
                      onChange={(e) => setDeptFilter(e.target.value as any)}
                      className="px-3 py-1.5 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 text-xs font-medium"
                    >
                      <option value="ALL">Tất cả bộ phận</option>
                      {(Object.keys(EMPLOYEE_DEPARTMENT_META) as EmployeeDepartment[]).map((d) => (
                        <option key={d} value={d}>
                          {EMPLOYEE_DEPARTMENT_META[d].vi}
                        </option>
                      ))}
                    </select>
                  </div>

                  {/* Interactive Spreadsheet Salary Matrix */}
                  <div className="bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800 overflow-hidden">
                    <div className="overflow-x-auto">
                      <table className="w-full text-left border-collapse text-xs">
                        <thead>
                          <tr className="bg-slate-100 dark:bg-slate-800/80 border-b border-slate-200 dark:border-slate-800 text-[11px] font-bold uppercase text-slate-600 dark:text-slate-300">
                            <th className="px-3 py-2.5 whitespace-nowrap">Nhân Sự & Bộ Phận</th>
                            <th className="px-2.5 py-2.5 text-center whitespace-nowrap">Ngày Công</th>
                            <th className="px-2.5 py-2.5 text-center whitespace-nowrap">Giờ OT</th>
                            <th className="px-3 py-2.5 text-right whitespace-nowrap">Lương & Phụ Cấp</th>
                            <th className="px-3 py-2.5 text-right whitespace-nowrap">Hoa Hồng / Lô</th>
                            <th className="px-2.5 py-2.5 text-right whitespace-nowrap">Thưởng Khác</th>
                            <th className="px-3 py-2.5 text-right whitespace-nowrap">Gross</th>
                            <th className="px-2.5 py-2.5 text-right whitespace-nowrap">Tạm Ứng / Trừ</th>
                            <th className="px-3 py-2.5 text-right whitespace-nowrap">BHXH & TNCN</th>
                            <th className="px-3 py-2.5 text-right whitespace-nowrap">Hoàn Ứng Cá Nhân</th>
                            <th className="px-3 py-2.5 text-right whitespace-nowrap">Thực Chuyển</th>
                            <th className="px-3 py-2.5 text-center whitespace-nowrap">Phiếu Lương & Chi</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                          {filteredRunEntries.map((entry) => {
                            const allowances =
                              entry.mealAllowance + entry.phoneAllowance + entry.fuelAllowance;
                            const isPaid = entry.paymentStatus === 'PAID';
                            return (
                              <tr
                                key={entry.id}
                                className="hover:bg-slate-50/80 dark:hover:bg-slate-800/40 transition-colors"
                              >
                                <td className="px-3 py-2.5 min-w-[180px]">
                                  <div className="font-bold text-slate-900 dark:text-white">
                                    {entry.fullName}
                                  </div>
                                  <div className="text-[11px] text-slate-500">
                                    {entry.employeeCode} •{' '}
                                    {EMPLOYEE_DEPARTMENT_META[entry.department]?.vi}
                                  </div>
                                </td>

                                {/* Actual Work Units Inline Input */}
                                <td className="px-2.5 py-2.5 text-center whitespace-nowrap">
                                  <div className="inline-flex items-center gap-1">
                                    <input
                                      type="number"
                                      min={0}
                                      step={0.5}
                                      value={entry.actualWorkUnits}
                                      disabled={isPaid}
                                      onChange={(e) =>
                                        handleInlineEntryUpdate(entry.id, {
                                          actualWorkUnits: Number(e.target.value) || 0,
                                        })
                                      }
                                      className="w-14 px-1.5 py-1 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-center font-semibold tabular-nums disabled:opacity-60"
                                    />
                                    <span className="text-[11px] text-slate-400">
                                      /{entry.standardWorkUnits}
                                    </span>
                                  </div>
                                </td>

                                {/* Overtime Hours Inline Input */}
                                <td className="px-2.5 py-2.5 text-center whitespace-nowrap">
                                  <input
                                    type="number"
                                    min={0}
                                    step={0.5}
                                    value={entry.overtimeHours}
                                    disabled={isPaid}
                                    onChange={(e) =>
                                      handleInlineEntryUpdate(entry.id, {
                                        overtimeHours: Number(e.target.value) || 0,
                                        otWeekdayHours: undefined,
                                        otWeekendHours: undefined,
                                        otHolidayHours: undefined,
                                        otNightHours: undefined,
                                        otBreakdownNote: undefined,
                                        otSyncedFromTimesheet: false,
                                      })
                                    }
                                    title={
                                      entry.otBreakdownNote
                                        ? `Đồng bộ từ chấm công: ${entry.otBreakdownNote} (${formatNumberVND(entry.overtimePay)} đ)`
                                        : `Tiền OT: ${formatNumberVND(entry.overtimePay)} đ (hệ số 150% mặc định)`
                                    }
                                    className="w-14 px-1.5 py-1 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-center tabular-nums disabled:opacity-60"
                                  />
                                  {entry.otBreakdownNote && (
                                    <div className="text-[9px] font-semibold text-teal-700 dark:text-teal-400 mt-0.5 leading-tight max-w-[96px] truncate mx-auto" title={entry.otBreakdownNote}>
                                      {entry.otBreakdownNote}
                                    </div>
                                  )}
                                </td>

                                {/* Prorated Base + Allowances + OT */}
                                <td className="px-3 py-2.5 text-right whitespace-nowrap tabular-nums">
                                  <div className="font-semibold text-slate-900 dark:text-white">
                                    {formatNumberVND(
                                      entry.baseSalaryProrated + allowances + entry.overtimePay
                                    )}{' '}
                                    đ
                                  </div>
                                  <div className="text-[10px] text-slate-500">
                                    Lương: {formatNumberVND(entry.baseSalaryProrated)} • PC:{' '}
                                    {formatNumberVND(allowances)}
                                  </div>
                                </td>

                                {/* Sales Commission + OPS Shipment Bonus */}
                                <td className="px-3 py-2.5 text-right whitespace-nowrap tabular-nums">
                                  <div className="font-semibold text-blue-700 dark:text-blue-400">
                                    {formatNumberVND(
                                      entry.salesCommissionPay + entry.shipmentBonusPay
                                    )}{' '}
                                    đ
                                  </div>
                                  <div className="text-[10px] text-slate-500">
                                    {entry.quotesWonCount} deal • {entry.shipmentsHandledCount} lô
                                  </div>
                                </td>

                                {/* Other Bonus Inline Input */}
                                <td className="px-2.5 py-2.5 text-right whitespace-nowrap">
                                  <input
                                    type="number"
                                    min={0}
                                    step={50000}
                                    value={entry.otherBonusPay}
                                    disabled={isPaid}
                                    onChange={(e) =>
                                      handleInlineEntryUpdate(entry.id, {
                                        otherBonusPay: Number(e.target.value) || 0,
                                      })
                                    }
                                    className="w-24 px-2 py-1 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-right tabular-nums disabled:opacity-60"
                                  />
                                </td>

                                {/* Gross Salary */}
                                <td className="px-3 py-2.5 text-right whitespace-nowrap font-bold text-slate-900 dark:text-white tabular-nums">
                                  {formatNumberVND(entry.grossSalary)} đ
                                </td>

                                {/* Salary Advance + Other Deduction Inline */}
                                <td className="px-2.5 py-2.5 text-right whitespace-nowrap">
                                  <input
                                    type="number"
                                    min={0}
                                    step={50000}
                                    value={entry.salaryAdvanceDeduction}
                                    disabled={isPaid}
                                    onChange={(e) =>
                                      handleInlineEntryUpdate(entry.id, {
                                        salaryAdvanceDeduction: Number(e.target.value) || 0,
                                      })
                                    }
                                    title="Trừ tạm ứng giữa kỳ"
                                    className="w-24 px-2 py-1 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-right text-rose-700 dark:text-rose-400 tabular-nums disabled:opacity-60"
                                  />
                                </td>

                                {/* BHXH + PIT */}
                                <td className="px-3 py-2.5 text-right whitespace-nowrap tabular-nums">
                                  <div className="font-semibold text-rose-700 dark:text-rose-400">
                                    -{formatNumberVND(entry.socialInsuranceEmployee + entry.personalIncomeTax)} đ
                                  </div>
                                  <div className="text-[10px] text-slate-500">
                                    BH: {formatNumberVND(entry.socialInsuranceEmployee)} • TNCN:{' '}
                                    {formatNumberVND(entry.personalIncomeTax)}
                                  </div>
                                </td>

                                {/* Personal Reimbursement Settlement */}
                                <td className="px-3 py-2.5 text-right whitespace-nowrap tabular-nums">
                                  {entry.personalReimbursementPay > 0 ? (
                                    <div>
                                      <span className="font-bold text-amber-700 dark:text-amber-400">
                                        +{formatNumberVND(entry.personalReimbursementPay)} đ
                                      </span>
                                      <div className="text-[10px] text-slate-500">
                                        {entry.includedDisbursementIds?.length || 0} khoản chi hộ
                                      </div>
                                    </div>
                                  ) : (
                                    <span className="text-slate-400">0 đ</span>
                                  )}
                                </td>

                                {/* Net Transfer */}
                                <td className="px-3 py-2.5 text-right whitespace-nowrap tabular-nums">
                                  <div className="font-extrabold text-emerald-700 dark:text-emerald-400 text-sm">
                                    {formatNumberVND(entry.netTransferAmount)} đ
                                  </div>
                                  <div className="text-[10px] text-slate-500">
                                    Net: {formatNumberVND(entry.netSalary)} đ
                                  </div>
                                </td>

                                {/* Actions */}
                                <td className="px-3 py-2.5 text-center whitespace-nowrap">
                                  <div className="inline-flex items-center gap-1">
                                    <button
                                      type="button"
                                      onClick={() => setPreviewEntryId(entry.id)}
                                      className="px-2 py-1 rounded-lg bg-blue-50 hover:bg-blue-100 dark:bg-blue-950/60 dark:hover:bg-blue-900/60 text-blue-700 dark:text-blue-300 font-semibold text-[11px] cursor-pointer"
                                      title="Xem Phiếu Lương A4 & VietQR"
                                    >
                                      Phiếu A4
                                    </button>
                                    <button
                                      type="button"
                                      onClick={() => exportPayslipPdf({ run: activeRun, entry, companyProfile })}
                                      className="p-1.5 rounded-lg hover:bg-slate-100 dark:hover:bg-slate-800 text-slate-600 dark:text-slate-300 cursor-pointer"
                                      title="Tải PDF Phiếu lương"
                                    >
                                      <FileText className="w-3.5 h-3.5" />
                                    </button>
                                    <button
                                      type="button"
                                      onClick={() => handleCopyZaloRow(entry)}
                                      className={`p-1.5 rounded-lg transition-colors cursor-pointer ${
                                        copiedRowId === entry.id
                                          ? 'bg-emerald-100 text-emerald-700 dark:bg-emerald-950 dark:text-emerald-300'
                                          : 'hover:bg-slate-100 dark:hover:bg-slate-800 text-slate-600 dark:text-slate-300'
                                      }`}
                                      title="Copy tin nhắn phiếu lương gửi Zalo / Email"
                                    >
                                      {copiedRowId === entry.id ? (
                                        <Check className="w-3.5 h-3.5" />
                                      ) : (
                                        <Copy className="w-3.5 h-3.5" />
                                      )}
                                    </button>
                                    {isPaid ? (
                                      <span className="px-2 py-0.5 rounded-md bg-emerald-50 dark:bg-emerald-950/60 text-emerald-700 dark:text-emerald-300 text-[10px] font-bold">
                                        Đã trả
                                      </span>
                                    ) : (
                                      <button
                                        type="button"
                                        onClick={() => setPayoutTargetEntryIds([entry.id])}
                                        className="px-2 py-1 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white text-[11px] font-semibold cursor-pointer"
                                      >
                                        Trả lương
                                      </button>
                                    )}
                                  </div>
                                </td>
                              </tr>
                            );
                          })}
                        </tbody>
                      </table>
                    </div>
                  </div>
                </>
              ) : (
                /* Empty Onboarding Card */
                <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 p-8 text-center space-y-4">
                  <div className="mx-auto w-14 h-14 rounded-2xl bg-blue-50 dark:bg-blue-950/50 border border-blue-200 dark:border-blue-800 flex items-center justify-center">
                    <Sparkles className="w-7 h-7 text-blue-600 dark:text-blue-400" />
                  </div>
                  <div className="max-w-lg mx-auto space-y-1.5">
                    <h3 className="text-base font-bold text-slate-900 dark:text-white">
                      Khởi tạo Bảng Lương Đa Kỳ chuyên nghiệp trong 1 chạm
                    </h3>
                    <p className="text-xs text-slate-600 dark:text-slate-400">
                      Hỗ trợ tính lương Theo Ngày / Chuyến, Theo Tuần, Theo Tháng, Theo Quý hoặc khoảng ngày tùy chọn. Tự động kéo Hoa hồng Sales, Thưởng lô OPS và Hoàn ứng TK Cá nhân.
                    </p>
                  </div>
                  <div className="flex flex-wrap items-center justify-center gap-2.5 pt-2">
                    <button
                      type="button"
                      onClick={handleSeedFromWorkspace}
                      className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-slate-100 hover:bg-slate-200 dark:bg-slate-800 dark:hover:bg-slate-700 text-slate-800 dark:text-slate-100 text-xs font-semibold cursor-pointer"
                    >
                      <Users className="w-4 h-4 text-blue-600" />
                      <span>1. Nhập Nhanh Nhân Sự Từ Báo Giá & Lô Hàng ({employees.length})</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => setIsCreateRunOpen(true)}
                      className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-blue-600 hover:bg-blue-500 text-white text-xs font-semibold cursor-pointer"
                    >
                      <Plus className="w-4 h-4" />
                      <span>2. Tạo Bảng Lương Đầu Tiên</span>
                    </button>
                  </div>
                </div>
              )}
            </>
          ) : (
            /* TAB 2: EMPLOYEE PAYROLL PROFILES */
            <div className="space-y-4">
              <div className="bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800 p-3.5 flex flex-wrap items-center justify-between gap-3">
                <div className="flex flex-wrap items-center gap-2 flex-1 min-w-[220px]">
                  <div className="relative flex-1 max-w-xs">
                    <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                    <input
                      type="text"
                      value={searchQuery}
                      onChange={(e) => setSearchQuery(e.target.value)}
                      placeholder="Tìm nhân sự..."
                      className="w-full pl-8 pr-3 py-1.5 rounded-xl bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-xs"
                    />
                  </div>
                  <select
                    value={deptFilter}
                    onChange={(e) => setDeptFilter(e.target.value as any)}
                    className="px-3 py-1.5 rounded-xl bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-xs"
                  >
                    <option value="ALL">Tất cả bộ phận</option>
                    {(Object.keys(EMPLOYEE_DEPARTMENT_META) as EmployeeDepartment[]).map((d) => (
                      <option key={d} value={d}>
                        {EMPLOYEE_DEPARTMENT_META[d].vi}
                      </option>
                    ))}
                  </select>
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    onClick={handleSeedFromWorkspace}
                    className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-slate-100 hover:bg-slate-200 dark:bg-slate-800 dark:hover:bg-slate-700 text-slate-800 dark:text-slate-100 border border-slate-200 dark:border-slate-700 text-xs font-semibold cursor-pointer"
                  >
                    <Sparkles className="w-3.5 h-3.5 text-blue-600" />
                    <span>Nhập Nhanh Từ Báo Giá & Lô Hàng</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setEmpForm(EMPTY_EMPLOYEE_FORM);
                      setIsEmpFormOpen(true);
                    }}
                    className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-blue-600 hover:bg-blue-500 text-white text-xs font-semibold cursor-pointer"
                  >
                    <UserPlus className="w-3.5 h-3.5" />
                    <span>Thêm Nhân Viên</span>
                  </button>
                </div>
              </div>

              {filteredEmployees.length === 0 ? (
                <div className="bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800 p-8 text-center text-xs text-slate-500">
                  Chưa có hồ sơ nhân sự. Bấm "Thêm Nhân Viên" hoặc "Nhập Nhanh Từ Báo Giá & Lô Hàng".
                </div>
              ) : (
                <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-3">
                  {filteredEmployees.map((emp) => (
                    <div
                      key={emp.id}
                      className="bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800 p-4 flex flex-col justify-between gap-3"
                    >
                      <div className="flex items-start justify-between gap-2">
                        <div>
                          <div className="flex items-center gap-2">
                            <span className="font-bold text-sm text-slate-900 dark:text-white">
                              {emp.fullName}
                            </span>
                            <span className="text-[11px] font-mono text-slate-500">
                              {emp.employeeCode}
                            </span>
                          </div>
                          <div className="text-xs text-slate-500 mt-0.5">
                            {EMPLOYEE_DEPARTMENT_META[emp.department]?.vi} • {emp.jobTitle}
                          </div>
                        </div>
                        <span
                          className={`text-[10px] font-bold px-2 py-0.5 rounded-md ${
                            emp.status === 'ACTIVE'
                              ? 'bg-emerald-50 text-emerald-700 dark:bg-emerald-950/60 dark:text-emerald-300'
                              : 'bg-slate-100 text-slate-500 dark:bg-slate-800'
                          }`}
                        >
                          {emp.status === 'ACTIVE' ? 'Đang làm' : 'Tạm ngưng'}
                        </span>
                      </div>

                      <div className="grid grid-cols-2 gap-2 text-xs bg-slate-50 dark:bg-slate-800/60 rounded-lg p-2.5 tabular-nums">
                        <div>
                          <span className="text-slate-500 block text-[11px]">Lương CB/tháng</span>
                          <span className="font-bold text-slate-900 dark:text-white">
                            {formatNumberVND(emp.baseSalaryMonthly)} đ
                          </span>
                        </div>
                        <div>
                          <span className="text-slate-500 block text-[11px]">Phụ cấp chuẩn</span>
                          <span className="font-semibold text-slate-800 dark:text-slate-200">
                            {formatNumberVND(
                              emp.mealAllowance + emp.phoneAllowance + emp.fuelAllowance
                            )}{' '}
                            đ
                          </span>
                        </div>
                        <div>
                          <span className="text-slate-500 block text-[11px]">Hoa hồng / Thưởng lô</span>
                          <span className="font-semibold text-blue-700 dark:text-blue-400">
                            {emp.commissionRatePercent}% / {formatNumberVND(emp.perShipmentBonusVnd)}đ
                          </span>
                        </div>
                        <div>
                          <span className="text-slate-500 block text-[11px]">BHXH & TNCN</span>
                          <span className="font-semibold text-slate-800 dark:text-slate-200">
                            {formatNumberVND(emp.insuranceBaseSalary)}đ •{' '}
                            {emp.applyPitTax ? `${emp.dependentsCount} NPT` : 'Không TNCN'}
                          </span>
                        </div>
                      </div>

                      <div className="flex items-center justify-between pt-1 border-t border-slate-100 dark:border-slate-800 text-[11px]">
                        <div className="text-slate-500 truncate pr-2 flex items-center gap-1">
                          <Landmark className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                          <span className="truncate">
                            {emp.bankName || emp.bankId || 'Chưa có NH'} • {emp.bankAccountNo || '—'}
                          </span>
                        </div>

                        <div className="flex items-center gap-1 shrink-0">
                          <button
                            type="button"
                            onClick={() => handleOpenEditEmployee(emp)}
                            className="p-1.5 rounded-lg hover:bg-slate-100 dark:hover:bg-slate-800 text-slate-600 dark:text-slate-300 cursor-pointer"
                            title="Sửa hồ sơ"
                          >
                            <Edit3 className="w-3.5 h-3.5" />
                          </button>
                          {confirmDeleteEmpId === emp.id ? (
                            <div className="inline-flex items-center gap-1 bg-rose-50 dark:bg-rose-950/60 px-2 py-0.5 rounded-lg">
                              <button
                                type="button"
                                onClick={() => {
                                  PayrollService.softDeleteEmployee(emp.id);
                                  setEmployees(PayrollService.getEmployees(companyId));
                                  setConfirmDeleteEmpId(null);
                                }}
                                className="text-rose-700 dark:text-rose-300 font-bold cursor-pointer"
                              >
                                Xóa
                              </button>
                              <button
                                type="button"
                                onClick={() => setConfirmDeleteEmpId(null)}
                                className="text-slate-500 cursor-pointer"
                              >
                                Hủy
                              </button>
                            </div>
                          ) : (
                            <button
                              type="button"
                              onClick={() => setConfirmDeleteEmpId(emp.id)}
                              className="p-1.5 rounded-lg hover:bg-rose-50 dark:hover:bg-rose-950/50 text-slate-400 hover:text-rose-600 cursor-pointer"
                              title="Xóa mềm nhân viên"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          )}
                        </div>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}
        </div>
      </div>

      {/* SUB-MODAL 1: CREATE MULTI-PERIOD PAYROLL RUN */}
      {isCreateRunOpen && (
        <div className="fixed inset-0 z-[60] flex items-center justify-center bg-slate-950/70 p-4">
          <form
            onSubmit={handleCreateRunSubmit}
            className="w-full max-w-lg bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 shadow-2xl overflow-hidden"
          >
            <div className="px-5 py-3.5 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between">
              <h3 className="text-sm font-bold text-slate-900 dark:text-white">
                Tạo Bảng Tính Lương Đa Kỳ Mới
              </h3>
              <button
                type="button"
                onClick={() => setIsCreateRunOpen(false)}
                className="p-1 rounded-lg text-slate-400 hover:text-slate-700 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="p-5 space-y-4 text-xs">
              <div>
                <label className="block font-semibold text-slate-700 dark:text-slate-300 mb-1.5">
                  Chọn Chu Kỳ Tính Lương
                </label>
                <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
                  {(Object.keys(PAYROLL_PERIOD_META) as PayrollPeriodType[]).map((pt) => (
                    <button
                      key={pt}
                      type="button"
                      onClick={() => handlePeriodPresetChange(pt)}
                      className={`px-3 py-2 rounded-xl border text-left font-semibold transition-colors cursor-pointer ${
                        newPeriodType === pt
                          ? 'bg-blue-600 text-white border-blue-600'
                          : 'bg-slate-50 dark:bg-slate-800 text-slate-700 dark:text-slate-300 border-slate-200 dark:border-slate-700'
                      }`}
                    >
                      {PAYROLL_PERIOD_META[pt].vi}
                    </button>
                  ))}
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block font-semibold text-slate-700 dark:text-slate-300 mb-1">
                    Ngày mốc chọn kỳ
                  </label>
                  <input
                    type="date"
                    value={newRefDate}
                    onChange={(e) => {
                      setNewRefDate(e.target.value);
                      handlePeriodPresetChange(newPeriodType, e.target.value);
                    }}
                    className="w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800"
                  />
                </div>
                <div>
                  <label className="block font-semibold text-slate-700 dark:text-slate-300 mb-1">
                    Công chuẩn kỳ
                  </label>
                  <input
                    type="number"
                    min={1}
                    step={0.5}
                    value={newStandardUnits}
                    onChange={(e) => setNewStandardUnits(Number(e.target.value) || 1)}
                    className="w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 font-semibold"
                  />
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block font-semibold text-slate-700 dark:text-slate-300 mb-1">
                    Từ ngày
                  </label>
                  <input
                    type="date"
                    value={newPeriodStart}
                    onChange={(e) => setNewPeriodStart(e.target.value)}
                    className="w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800"
                    required
                  />
                </div>
                <div>
                  <label className="block font-semibold text-slate-700 dark:text-slate-300 mb-1">
                    Đến ngày
                  </label>
                  <input
                    type="date"
                    value={newPeriodEnd}
                    onChange={(e) => setNewPeriodEnd(e.target.value)}
                    className="w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800"
                    required
                  />
                </div>
              </div>

              <div>
                <label className="block font-semibold text-slate-700 dark:text-slate-300 mb-1">
                  Tên Bảng Lương
                </label>
                <input
                  type="text"
                  value={newRunTitle}
                  onChange={(e) => setNewRunTitle(e.target.value)}
                  className="w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800"
                  required
                />
              </div>

              <label className="flex items-start gap-2.5 p-3 rounded-xl bg-blue-50/70 dark:bg-blue-950/30 border border-blue-200 dark:border-blue-800 cursor-pointer">
                <input
                  type="checkbox"
                  checked={newAutoPullOps}
                  onChange={(e) => setNewAutoPullOps(e.target.checked)}
                  className="mt-0.5"
                />
                <span className="text-slate-700 dark:text-slate-200">
                  <strong>Tự động kéo dữ liệu vận hành (Zero-Entry Sync):</strong> Cộng hoa hồng chốt báo giá (trừ chi phí nội bộ), thưởng lô OPS và các khoản hoàn ứng TK Cá nhân chưa thanh toán.
                </span>
              </label>
            </div>

            <div className="px-5 py-3.5 bg-slate-50 dark:bg-slate-800/50 border-t border-slate-200 dark:border-slate-800 flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setIsCreateRunOpen(false)}
                className="px-4 py-2 rounded-xl border border-slate-200 dark:border-slate-700 text-xs font-semibold cursor-pointer"
              >
                Hủy
              </button>
              <button
                type="submit"
                className="px-4 py-2 rounded-xl bg-blue-600 hover:bg-blue-500 text-white text-xs font-semibold cursor-pointer"
              >
                Khởi Tạo Bảng Lương
              </button>
            </div>
          </form>
        </div>
      )}

      {/* SUB-MODAL 2: ADD / EDIT EMPLOYEE PROFILE */}
      {isEmpFormOpen && (
        <div className="fixed inset-0 z-[60] flex items-center justify-center bg-slate-950/70 p-4 overflow-y-auto">
          <form
            onSubmit={handleSaveEmployee}
            className="w-full max-w-2xl bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 shadow-2xl overflow-hidden my-auto"
          >
            <div className="px-5 py-3.5 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between">
              <h3 className="text-sm font-bold text-slate-900 dark:text-white">
                {empForm.id ? 'Cập Nhật Hồ Sơ Lương Nhân Viên' : 'Thêm Hồ Sơ Nhân Viên Mới'}
              </h3>
              <button
                type="button"
                onClick={() => setIsEmpFormOpen(false)}
                className="p-1 rounded-lg text-slate-400 hover:text-slate-700 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="p-5 grid grid-cols-1 sm:grid-cols-2 gap-3.5 text-xs max-h-[72vh] overflow-y-auto">
              <div>
                <label className="block font-semibold mb-1">Họ và tên *</label>
                <input
                  type="text"
                  value={empForm.fullName}
                  onChange={(e) => setEmpForm({ ...empForm, fullName: e.target.value })}
                  placeholder="VD: Nguyễn Văn A"
                  className="w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800"
                  required
                />
              </div>
              <div>
                <label className="block font-semibold mb-1">Mã nhân viên</label>
                <input
                  type="text"
                  value={empForm.employeeCode}
                  onChange={(e) => setEmpForm({ ...empForm, employeeCode: e.target.value })}
                  placeholder="Tự động nếu để trống (NV-001)"
                  className="w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800"
                />
              </div>

              <div>
                <label className="block font-semibold mb-1">Bộ phận</label>
                <select
                  value={empForm.department}
                  onChange={(e) =>
                    setEmpForm({ ...empForm, department: e.target.value as EmployeeDepartment })
                  }
                  className="w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800"
                >
                  {(Object.keys(EMPLOYEE_DEPARTMENT_META) as EmployeeDepartment[]).map((d) => (
                    <option key={d} value={d}>
                      {EMPLOYEE_DEPARTMENT_META[d].vi}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block font-semibold mb-1">Chức danh</label>
                <input
                  type="text"
                  value={empForm.jobTitle}
                  onChange={(e) => setEmpForm({ ...empForm, jobTitle: e.target.value })}
                  className="w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800"
                />
              </div>

              <div>
                <label className="block font-semibold mb-1">Email nhận phiếu lương</label>
                <input
                  type="email"
                  value={empForm.email}
                  onChange={(e) => setEmpForm({ ...empForm, email: e.target.value })}
                  placeholder="name@company.vn"
                  className="w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800"
                />
              </div>
              <div>
                <label className="block font-semibold mb-1">Số điện thoại / Zalo</label>
                <input
                  type="text"
                  value={empForm.phone}
                  onChange={(e) => setEmpForm({ ...empForm, phone: e.target.value })}
                  className="w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800"
                />
              </div>

              <div>
                <label className="block font-semibold mb-1">Ngân hàng nhận lương (VietQR)</label>
                <select
                  value={empForm.bankId}
                  onChange={(e) => setEmpForm({ ...empForm, bankId: e.target.value })}
                  className="w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800"
                >
                  {VIETNAM_PAYROLL_BANKS.map((b) => (
                    <option key={b.bankId} value={b.bankId}>
                      {b.shortName} ({b.bankId})
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block font-semibold mb-1">Số tài khoản nhận lương</label>
                <input
                  type="text"
                  value={empForm.bankAccountNo}
                  onChange={(e) => setEmpForm({ ...empForm, bankAccountNo: e.target.value })}
                  placeholder="VD: 0071001234567"
                  className="w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 font-mono"
                />
              </div>

              <div>
                <label className="block font-semibold mb-1">Lương cơ bản tháng (26 công)</label>
                <input
                  type="number"
                  min={0}
                  step={100000}
                  value={empForm.baseSalaryMonthly}
                  onChange={(e) =>
                    setEmpForm({ ...empForm, baseSalaryMonthly: Number(e.target.value) || 0 })
                  }
                  className="w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 tabular-nums font-semibold"
                />
              </div>
              <div>
                <label className="block font-semibold mb-1">
                  Đơn giá công nhật (Nếu khoán ngày/tuần)
                </label>
                <input
                  type="number"
                  min={0}
                  step={50000}
                  value={empForm.dailyRateOverride}
                  onChange={(e) =>
                    setEmpForm({ ...empForm, dailyRateOverride: Number(e.target.value) || 0 })
                  }
                  placeholder="0 = Tự chia Lương tháng / 26"
                  className="w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 tabular-nums"
                />
              </div>

              <div>
                <label className="block font-semibold mb-1">Phụ cấp cơm trưa / tháng</label>
                <input
                  type="number"
                  min={0}
                  step={50000}
                  value={empForm.mealAllowance}
                  onChange={(e) =>
                    setEmpForm({ ...empForm, mealAllowance: Number(e.target.value) || 0 })
                  }
                  className="w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 tabular-nums"
                />
              </div>
              <div>
                <label className="block font-semibold mb-1">Phụ cấp điện thoại & xăng xe / tháng</label>
                <div className="grid grid-cols-2 gap-2">
                  <input
                    type="number"
                    min={0}
                    step={50000}
                    value={empForm.phoneAllowance}
                    onChange={(e) =>
                      setEmpForm({ ...empForm, phoneAllowance: Number(e.target.value) || 0 })
                    }
                    title="Phụ cấp điện thoại"
                    className="w-full px-2.5 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 tabular-nums"
                  />
                  <input
                    type="number"
                    min={0}
                    step={50000}
                    value={empForm.fuelAllowance}
                    onChange={(e) =>
                      setEmpForm({ ...empForm, fuelAllowance: Number(e.target.value) || 0 })
                    }
                    title="Phụ cấp xăng xe / đi cảng"
                    className="w-full px-2.5 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 tabular-nums"
                  />
                </div>
              </div>

              <div>
                <label className="block font-semibold mb-1">% Hoa hồng Lợi nhuận (Sales)</label>
                <input
                  type="number"
                  min={0}
                  max={100}
                  step={0.5}
                  value={empForm.commissionRatePercent}
                  onChange={(e) =>
                    setEmpForm({
                      ...empForm,
                      commissionRatePercent: Number(e.target.value) || 0,
                    })
                  }
                  className="w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 tabular-nums"
                />
              </div>
              <div>
                <label className="block font-semibold mb-1">Thưởng mỗi lô hàng OPS (VND)</label>
                <input
                  type="number"
                  min={0}
                  step={50000}
                  value={empForm.perShipmentBonusVnd}
                  onChange={(e) =>
                    setEmpForm({
                      ...empForm,
                      perShipmentBonusVnd: Number(e.target.value) || 0,
                    })
                  }
                  className="w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 tabular-nums"
                />
              </div>

              <div>
                <label className="block font-semibold mb-1">Lương đóng BHXH (10.5% NLĐ)</label>
                <input
                  type="number"
                  min={0}
                  step={100000}
                  value={empForm.insuranceBaseSalary}
                  onChange={(e) =>
                    setEmpForm({
                      ...empForm,
                      insuranceBaseSalary: Number(e.target.value) || 0,
                    })
                  }
                  className="w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 tabular-nums"
                />
              </div>
              <div>
                <label className="block font-semibold mb-1">Người phụ thuộc & Thuế TNCN</label>
                <div className="flex items-center gap-3">
                  <input
                    type="number"
                    min={0}
                    value={empForm.dependentsCount}
                    onChange={(e) =>
                      setEmpForm({ ...empForm, dependentsCount: Number(e.target.value) || 0 })
                    }
                    className="w-20 px-2.5 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-center"
                  />
                  <label className="inline-flex items-center gap-1.5 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={empForm.applyPitTax}
                      onChange={(e) => setEmpForm({ ...empForm, applyPitTax: e.target.checked })}
                    />
                    <span>Tính thuế TNCN lũy tiến</span>
                  </label>
                </div>
              </div>
            </div>

            <div className="px-5 py-3.5 bg-slate-50 dark:bg-slate-800/50 border-t border-slate-200 dark:border-slate-800 flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setIsEmpFormOpen(false)}
                className="px-4 py-2 rounded-xl border border-slate-200 dark:border-slate-700 text-xs font-semibold cursor-pointer"
              >
                Hủy
              </button>
              <button
                type="submit"
                className="px-4 py-2 rounded-xl bg-blue-600 hover:bg-blue-500 text-white text-xs font-semibold cursor-pointer"
              >
                Lưu Hồ Sơ Nhân Viên
              </button>
            </div>
          </form>
        </div>
      )}

      {/* SUB-MODAL 3: INTERACTIVE A4 E-PAYSLIP VIEWER */}
      <PayslipPreviewModal
        isOpen={Boolean(previewEntry)}
        onClose={() => setPreviewEntryId(null)}
        run={activeRun}
        entry={previewEntry}
        companyProfile={companyProfile}
        activeLanguage={activeLanguage}
        onMarkPaid={(entryId) => {
          setPreviewEntryId(null);
          setPayoutTargetEntryIds([entryId]);
        }}
        onRecordSentChannel={(entryId, channel) =>
          handleInlineEntryUpdate(entryId, {
            sentAt: new Date().toISOString(),
            sentChannel: channel,
          })
        }
      />
    </div>
  );
};
