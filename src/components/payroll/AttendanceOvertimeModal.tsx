import React, { useEffect, useMemo, useState } from 'react';
import {
  CalendarCheck2,
  CalendarDays,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Clock,
  FileSpreadsheet,
  Moon,
  RefreshCw,
  Search,
  Sparkles,
  Trash2,
  Users,
  X,
} from 'lucide-react';
import {
  ATTENDANCE_STATUS_META,
  AttendanceStatus,
  DailyAttendanceRecord,
  getVnHolidayLabel,
  isSunday,
  isWeekendDay,
} from '../../types/attendance';
import {
  EMPLOYEE_DEPARTMENT_META,
  EmployeeDepartment,
  EmployeePayrollProfile,
  PayrollRunRecord,
} from '../../types/payroll';
import {
  AttendanceService,
  buildAttendanceRecordId,
  calculateOvertimePayBreakdown,
  getDatesInMonth,
} from '../../services/payroll/attendanceService';
import { PayrollService } from '../../services/payroll/payrollService';
import { formatNumberVND } from '../../utils/formatters';
import { CompanyProfile } from '../../types/logistics';

export interface AttendanceOvertimeModalProps {
  isOpen: boolean;
  onClose: () => void;
  companyProfile?: CompanyProfile;
  currentUser?: { uid: string; displayName?: string; email?: string };
  activeLanguage?: 'vi' | 'en';
  initialMonth?: string; // YYYY-MM
  onOpenPayrollStudio?: () => void;
  onSyncedToPayroll?: (run: PayrollRunRecord) => void;
}

type ModalTab = 'matrix' | 'summary';

interface CellEditorDraft {
  employee: EmployeePayrollProfile;
  workDate: string;
  recordId?: string;
  checkIn: string;
  checkOut: string;
  status: AttendanceStatus;
  workUnit: 1 | 0.5 | 0;
  otWeekdayHours: number;
  otWeekendHours: number;
  otHolidayHours: number;
  otNightHours: number;
  note: string;
}

const WEEKDAY_SHORT_VI = ['CN', 'T2', 'T3', 'T4', 'T5', 'T6', 'T7'];
const WEEKDAY_SHORT_EN = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];

function getCurrentMonthStr(): string {
  const now = new Date();
  return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}`;
}

function shiftMonthStr(monthStr: string, delta: number): string {
  const [yStr, mStr] = monthStr.split('-');
  const y = Number(yStr) || new Date().getFullYear();
  const m = Number(mStr) || 1;
  const d = new Date(y, m - 1 + delta, 1);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
}

export const AttendanceOvertimeModal: React.FC<AttendanceOvertimeModalProps> = ({
  isOpen,
  onClose,
  companyProfile,
  currentUser = { uid: 'user_operator', displayName: 'Quản trị / Kế toán' },
  activeLanguage = 'vi',
  initialMonth,
  onOpenPayrollStudio,
  onSyncedToPayroll,
}) => {
  const isVi = activeLanguage === 'vi';
  const companyId = companyProfile?.companyId || 'company_profile';
  const actorName = currentUser?.displayName || companyProfile?.salesRepName || 'Kế toán';

  const [activeTab, setActiveTab] = useState<ModalTab>('matrix');
  const [selectedMonth, setSelectedMonth] = useState<string>(() => initialMonth || getCurrentMonthStr());
  const [searchQuery, setSearchQuery] = useState('');
  const [deptFilter, setDeptFilter] = useState<'ALL' | EmployeeDepartment>('ALL');

  const [employees, setEmployees] = useState<EmployeePayrollProfile[]>(() =>
    PayrollService.getEmployees(companyId)
  );
  const [records, setRecords] = useState<DailyAttendanceRecord[]>(() =>
    AttendanceService.getRecords(companyId)
  );
  const [runs, setRuns] = useState<PayrollRunRecord[]>(() =>
    PayrollService.getPayrollRuns(companyId)
  );
  const [targetRunId, setTargetRunId] = useState<string>('');

  const [cellDraft, setCellDraft] = useState<CellEditorDraft | null>(null);
  const [isBulkConfirmOpen, setIsBulkConfirmOpen] = useState(false);
  const [bulkIncludeSat, setBulkIncludeSat] = useState(false);
  const [bulkOnlyToToday, setBulkOnlyToToday] = useState(true);
  const [isExporting, setIsExporting] = useState(false);
  const [banner, setBanner] = useState<{ type: 'success' | 'info' | 'warning'; text: string } | null>(null);

  const showNotice = (type: 'success' | 'info' | 'warning', text: string) => {
    setBanner({ type, text });
    window.setTimeout(() => {
      setBanner((prev) => (prev?.text === text ? null : prev));
    }, 4500);
  };

  // Sync month if caller passed initialMonth when reopening
  useEffect(() => {
    if (isOpen && initialMonth && /^\d{4}-\d{2}$/.test(initialMonth)) {
      setSelectedMonth(initialMonth);
    }
  }, [isOpen, initialMonth]);

  // Refresh local RAM + subscribe to bounded Firestore sync while modal is open
  useEffect(() => {
    if (!isOpen) return;

    const refresh = () => {
      setEmployees(PayrollService.getEmployees(companyId));
      setRecords(AttendanceService.getRecords(companyId));
      setRuns(PayrollService.getPayrollRuns(companyId));
    };

    refresh();
    const unsubAtt = AttendanceService.subscribeToAttendanceSync(refresh);
    const unsubPay = PayrollService.subscribeToPayrollSync(refresh);
    window.addEventListener('attendance-updated', refresh);
    window.addEventListener('payroll-updated', refresh);

    return () => {
      unsubAtt();
      unsubPay();
      window.removeEventListener('attendance-updated', refresh);
      window.removeEventListener('payroll-updated', refresh);
    };
  }, [isOpen, companyId]);

  // Close with Escape
  useEffect(() => {
    if (!isOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        if (cellDraft) {
          setCellDraft(null);
        } else if (isBulkConfirmOpen) {
          setIsBulkConfirmOpen(false);
        } else {
          onClose();
        }
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [isOpen, cellDraft, isBulkConfirmOpen, onClose]);

  const { yearNum, monthNum, monthDates, periodStart, periodEnd } = useMemo(() => {
    const [yStr, mStr] = selectedMonth.split('-');
    const y = Number(yStr) || new Date().getFullYear();
    const m = Math.min(12, Math.max(1, Number(mStr) || 1));
    const dates = getDatesInMonth(y, m);
    return {
      yearNum: y,
      monthNum: m,
      monthDates: dates,
      periodStart: dates[0] || `${selectedMonth}-01`,
      periodEnd: dates[dates.length - 1] || `${selectedMonth}-28`,
    };
  }, [selectedMonth]);

  // Auto-select matching payroll run for this month when available
  useEffect(() => {
    if (!runs.length) {
      setTargetRunId('');
      return;
    }
    const matching = runs.find(
      (r) =>
        r.periodStart <= periodEnd &&
        r.periodEnd >= periodStart &&
        r.status !== 'PAID'
    );
    if (matching && (!targetRunId || !runs.some((r) => r.id === targetRunId))) {
      setTargetRunId(matching.id);
    } else if (!targetRunId || !runs.some((r) => r.id === targetRunId)) {
      setTargetRunId(runs[0].id);
    }
  }, [runs, periodStart, periodEnd, targetRunId]);

  const filteredEmployees = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return employees.filter((emp) => {
      if (emp.status !== 'ACTIVE') return false;
      if (deptFilter !== 'ALL' && emp.department !== deptFilter) return false;
      if (!q) return true;
      return (
        emp.fullName.toLowerCase().includes(q) ||
        emp.employeeCode.toLowerCase().includes(q) ||
        (emp.jobTitle || '').toLowerCase().includes(q)
      );
    });
  }, [employees, deptFilter, searchQuery]);

  // Fast O(1) lookup map: `${employeeId}__${workDate}` -> DailyAttendanceRecord
  const recordMap = useMemo(() => {
    const map = new Map<string, DailyAttendanceRecord>();
    for (const r of records) {
      if (r._deleted) continue;
      if (r.workDate < periodStart || r.workDate > periodEnd) continue;
      map.set(`${r.employeeId}__${r.workDate}`, r);
    }
    return map;
  }, [records, periodStart, periodEnd]);

  // Per-employee monthly summaries + OT pay breakdown
  const summaryRows = useMemo(() => {
    const summaryMap = AttendanceService.summarizePeriodByEmployee(periodStart, periodEnd, companyId);
    return filteredEmployees.map((emp) => {
      const s = summaryMap.get(emp.id);
      const ot = calculateOvertimePayBreakdown(
        emp.baseSalaryMonthly,
        s?.otWeekdayHours || 0,
        s?.otWeekendHours || 0,
        s?.otHolidayHours || 0,
        s?.otNightHours || 0
      );
      return {
        employee: emp,
        recordedDays: s?.recordedDays || 0,
        presentDays: s?.presentDays || 0,
        lateEarlyDays: s?.lateEarlyDays || 0,
        paidLeaveDays: s?.paidLeaveDays || 0,
        unpaidLeaveDays: s?.unpaidLeaveDays || 0,
        holidayDays: s?.holidayDays || 0,
        actualWorkUnits: s?.actualWorkUnits || 0,
        ot,
      };
    });
  }, [filteredEmployees, periodStart, periodEnd, companyId, records]);

  const kpiTotals = useMemo(() => {
    let totalWorkUnits = 0;
    let ot150 = 0;
    let ot200 = 0;
    let ot300 = 0;
    let otNight = 0;
    let totalOtPay = 0;
    for (const row of summaryRows) {
      totalWorkUnits += row.actualWorkUnits;
      ot150 += row.ot.otWeekdayHours;
      ot200 += row.ot.otWeekendHours;
      ot300 += row.ot.otHolidayHours;
      otNight += row.ot.otNightHours;
      totalOtPay += row.ot.totalOvertimePay;
    }
    return {
      totalWorkUnits: Math.round(totalWorkUnits * 100) / 100,
      ot150: Math.round(ot150 * 100) / 100,
      ot200: Math.round(ot200 * 100) / 100,
      ot300: Math.round(ot300 * 100) / 100,
      otNight: Math.round(otNight * 100) / 100,
      totalOtPay: Math.round(totalOtPay),
    };
  }, [summaryRows]);

  const draftOtPreview = useMemo(() => {
    if (!cellDraft) return null;
    return calculateOvertimePayBreakdown(
      cellDraft.employee.baseSalaryMonthly,
      cellDraft.otWeekdayHours,
      cellDraft.otWeekendHours,
      cellDraft.otHolidayHours,
      cellDraft.otNightHours
    );
  }, [cellDraft]);

  if (!isOpen) return null;

  const openCellEditor = (emp: EmployeePayrollProfile, workDate: string) => {
    const existing = recordMap.get(`${emp.id}__${workDate}`);
    const holidayLabel = getVnHolidayLabel(workDate);
    const defaultStatus: AttendanceStatus = holidayLabel
      ? 'HOLIDAY'
      : isSunday(workDate)
        ? 'WEEKEND'
        : 'PRESENT';

    setCellDraft({
      employee: emp,
      workDate,
      recordId: existing?.id,
      checkIn: existing?.checkIn || (defaultStatus === 'PRESENT' ? '08:00' : ''),
      checkOut: existing?.checkOut || (defaultStatus === 'PRESENT' ? '17:30' : ''),
      status: existing?.status || defaultStatus,
      workUnit: existing?.workUnit ?? ATTENDANCE_STATUS_META[defaultStatus].defaultUnit,
      otWeekdayHours: existing?.otWeekdayHours || 0,
      otWeekendHours: existing?.otWeekendHours || 0,
      otHolidayHours: existing?.otHolidayHours || 0,
      otNightHours: existing?.otNightHours || 0,
      note: existing?.note || (holidayLabel && !existing ? holidayLabel : ''),
    });
  };

  const handleSaveCellDraft = (e: React.FormEvent) => {
    e.preventDefault();
    if (!cellDraft) return;
    AttendanceService.upsertRecord({
      companyId,
      employeeId: cellDraft.employee.id,
      employeeCode: cellDraft.employee.employeeCode,
      fullName: cellDraft.employee.fullName,
      department: cellDraft.employee.department,
      workDate: cellDraft.workDate,
      checkIn: cellDraft.checkIn || undefined,
      checkOut: cellDraft.checkOut || undefined,
      status: cellDraft.status,
      workUnit: cellDraft.workUnit,
      otWeekdayHours: cellDraft.otWeekdayHours,
      otWeekendHours: cellDraft.otWeekendHours,
      otHolidayHours: cellDraft.otHolidayHours,
      otNightHours: cellDraft.otNightHours,
      note: cellDraft.note || undefined,
      approvedBy: actorName,
    });
    setRecords(AttendanceService.getRecords(companyId));
    const savedName = cellDraft.employee.fullName;
    const savedDate = cellDraft.workDate.split('-').reverse().join('/');
    setCellDraft(null);
    showNotice('success', `Đã lưu chấm công ngày ${savedDate} cho ${savedName}.`);
  };

  const handleDeleteCellDraft = () => {
    if (!cellDraft) return;
    const id = cellDraft.recordId || buildAttendanceRecordId(companyId, cellDraft.employee.id, cellDraft.workDate);
    AttendanceService.softDeleteRecord(id);
    setRecords(AttendanceService.getRecords(companyId));
    setCellDraft(null);
    showNotice('info', 'Đã xóa bản ghi chấm công của ngày đã chọn.');
  };

  const handleConfirmBulkFill = () => {
    if (filteredEmployees.length === 0) {
      showNotice('warning', 'Không có nhân sự nào phù hợp bộ lọc hiện tại.');
      setIsBulkConfirmOpen(false);
      return;
    }
    const res = AttendanceService.bulkMarkWeekdaysPresent({
      companyId,
      employees: filteredEmployees,
      year: yearNum,
      month1To12: monthNum,
      includeSaturdays: bulkIncludeSat,
      onlyUpToToday: bulkOnlyToToday,
      actorName,
    });
    setRecords(AttendanceService.getRecords(companyId));
    setIsBulkConfirmOpen(false);
    if (res.createdCount > 0) {
      showNotice(
        'success',
        `Đã chấm công đủ (1.0 công) cho ${res.createdCount} ô ngày thường chưa có dữ liệu và đồng bộ lên Firestore.`
      );
    } else {
      showNotice('info', 'Tất cả ngày thường trong phạm vi đã có dữ liệu chấm công.');
    }
  };

  const handleSyncToPayroll = () => {
    const targetRun = runs.find((r) => r.id === targetRunId);
    if (!targetRun) {
      showNotice('warning', 'Vui lòng tạo hoặc chọn một bảng lương trước khi đồng bộ.');
      return;
    }
    if (targetRun.status === 'PAID') {
      showNotice('warning', 'Bảng lương này đã chi trả toàn bộ nên không thể ghi đè số công / OT.');
      return;
    }
    const res = PayrollService.syncAttendanceToRun(targetRun);
    setRuns(PayrollService.getPayrollRuns(companyId));
    if (res.syncedEmployeesCount > 0) {
      onSyncedToPayroll?.(res.run);
      showNotice(
        'success',
        `Đã đồng bộ ${res.syncedEmployeesCount} nhân sự sang ${res.run.runCode}: ${res.totalOtHours}h OT (${formatNumberVND(res.totalOvertimePay)} đ).`
      );
    } else {
      showNotice(
        'warning',
        `Chưa có bản ghi chấm công nào trong kỳ ${targetRun.periodStart} → ${targetRun.periodEnd}.`
      );
    }
  };

  const handleExportExcel = async () => {
    if (summaryRows.length === 0) return;
    setIsExporting(true);
    try {
      const XLSX = await import('xlsx');
      const summaryData = summaryRows.map((row, i) => ({
        STT: i + 1,
        'Mã NV': row.employee.employeeCode,
        'Họ và Tên': row.employee.fullName,
        'Bộ Phận': EMPLOYEE_DEPARTMENT_META[row.employee.department]?.vi || row.employee.department,
        'Số Ngày Ghi Nhận': row.recordedDays,
        'Tổng Ngày Công': row.actualWorkUnits,
        'Nghỉ Phép (CL)': row.paidLeaveDays,
        'Nghỉ Không Lương': row.unpaidLeaveDays,
        'OT 150% (Giờ)': row.ot.otWeekdayHours,
        'OT 200% (Giờ)': row.ot.otWeekendHours,
        'OT 300% (Giờ)': row.ot.otHolidayHours,
        'Ca Đêm +30% (Giờ)': row.ot.otNightHours,
        'Tổng Giờ OT': row.ot.totalOtHours,
        'Tiền OT 150% (VNĐ)': row.ot.otWeekdayPay,
        'Tiền OT 200% (VNĐ)': row.ot.otWeekendPay,
        'Tiền OT 300% (VNĐ)': row.ot.otHolidayPay,
        'Phụ Cấp Đêm +30% (VNĐ)': row.ot.otNightBonusPay,
        'Tổng Tiền OT (VNĐ)': row.ot.totalOvertimePay,
      }));

      const wb = XLSX.utils.book_new();
      const wsSummary = XLSX.utils.json_to_sheet(summaryData);
      XLSX.utils.book_append_sheet(wb, wsSummary, 'TongHop_Cong_OT');

      const detailRows = monthDates.flatMap((workDate) =>
        filteredEmployees
          .map((emp) => {
            const rec = recordMap.get(`${emp.id}__${workDate}`);
            if (!rec) return null;
            return {
              Ngày: workDate,
              'Mã NV': emp.employeeCode,
              'Họ và Tên': emp.fullName,
              'Trạng Thái': ATTENDANCE_STATUS_META[rec.status]?.vi || rec.status,
              Công: rec.workUnit,
              'Giờ Vào': rec.checkIn || '',
              'Giờ Ra': rec.checkOut || '',
              'OT 150%': rec.otWeekdayHours || 0,
              'OT 200%': rec.otWeekendHours || 0,
              'OT 300%': rec.otHolidayHours || 0,
              'Đêm +30%': rec.otNightHours || 0,
              'Ghi Chú': rec.note || '',
            };
          })
          .filter(Boolean)
      );
      if (detailRows.length > 0) {
        const wsDetail = XLSX.utils.json_to_sheet(detailRows);
        XLSX.utils.book_append_sheet(wb, wsDetail, 'ChiTiet_ChamCong');
      }

      XLSX.writeFile(wb, `BangChamCong_OT_${selectedMonth}.xlsx`);
      showNotice('success', `Đã xuất file BangChamCong_OT_${selectedMonth}.xlsx.`);
    } catch (err) {
      console.error('[AttendanceExport] Failed:', err);
      showNotice('warning', 'Không thể xuất file Excel. Vui lòng thử lại.');
    } finally {
      setIsExporting(false);
    }
  };

  const todayIso = new Date().toISOString().slice(0, 10);

  return (
    <div className="fixed inset-0 z-[60] flex items-center justify-center bg-slate-950/75 backdrop-blur-xs p-2 sm:p-4">
      <div className="w-full max-w-[1440px] h-[94vh] bg-slate-50 dark:bg-slate-950 rounded-2xl border border-slate-200 dark:border-slate-800 shadow-2xl flex flex-col overflow-hidden">
        {/* Header */}
        <div className="px-5 py-3.5 bg-white dark:bg-slate-900 border-b border-slate-200 dark:border-slate-800 flex flex-wrap items-center justify-between gap-3 shrink-0">
          <div className="flex items-center gap-3 min-w-0">
            <div className="w-10 h-10 rounded-xl bg-teal-600 text-white flex items-center justify-center shrink-0">
              <CalendarCheck2 className="w-5 h-5" />
            </div>
            <div className="min-w-0">
              <h2 className="text-base font-bold text-slate-900 dark:text-white truncate">
                {isVi
                  ? 'Chấm Công Ngày & Quản Lý Tăng Ca (OT)'
                  : 'Daily Attendance & Overtime Timesheet'}
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-400 truncate">
                {isVi
                  ? 'Chuẩn Điều 98 Bộ luật Lao động: Ngày thường 150% • Cuối tuần 200% • Lễ/Tết 300% • Ca đêm +30% • Đồng bộ trực tiếp Bảng Lương'
                  : 'Tiered OT rates: Weekday 150% • Weekend 200% • Holiday 300% • Night shift +30% • Direct Payroll Sync'}
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2">
            <div className="inline-flex rounded-xl bg-slate-100 dark:bg-slate-800 p-1 border border-slate-200 dark:border-slate-700">
              <button
                type="button"
                onClick={() => setActiveTab('matrix')}
                className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold transition-colors cursor-pointer ${
                  activeTab === 'matrix'
                    ? 'bg-white dark:bg-slate-900 text-teal-700 dark:text-teal-400 shadow-xs'
                    : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
                }`}
              >
                <CalendarDays className="w-3.5 h-3.5" />
                <span>{isVi ? 'Bảng Chấm Công Tháng' : 'Monthly Grid'}</span>
              </button>
              <button
                type="button"
                onClick={() => setActiveTab('summary')}
                className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold transition-colors cursor-pointer ${
                  activeTab === 'summary'
                    ? 'bg-white dark:bg-slate-900 text-teal-700 dark:text-teal-400 shadow-xs'
                    : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
                }`}
              >
                <Clock className="w-3.5 h-3.5" />
                <span>{isVi ? 'Tổng Hợp OT & Đồng Bộ' : 'OT Summary & Sync'}</span>
              </button>
            </div>

            {onOpenPayrollStudio && (
              <button
                type="button"
                onClick={onOpenPayrollStudio}
                className="hidden sm:inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-blue-50 hover:bg-blue-100 dark:bg-blue-950/40 dark:hover:bg-blue-950/70 text-blue-700 dark:text-blue-300 border border-blue-200 dark:border-blue-800 text-xs font-semibold transition-colors cursor-pointer"
              >
                <RefreshCw className="w-3.5 h-3.5" />
                <span>{isVi ? 'Mở Bảng Lương' : 'Payroll Studio'}</span>
              </button>
            )}

            <button
              type="button"
              onClick={onClose}
              className="p-2 rounded-xl text-slate-500 hover:text-slate-900 dark:text-slate-400 dark:hover:text-white hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors cursor-pointer"
              title="Đóng (Esc)"
            >
              <X className="w-5 h-5" />
            </button>
          </div>
        </div>

        {/* Inline Feedback Banner */}
        {banner && (
          <div
            className={`px-5 py-2 text-xs font-medium flex items-center justify-between border-b shrink-0 ${
              banner.type === 'success'
                ? 'bg-emerald-50 text-emerald-900 border-emerald-200 dark:bg-emerald-950/50 dark:text-emerald-200 dark:border-emerald-800'
                : banner.type === 'warning'
                  ? 'bg-amber-50 text-amber-900 border-amber-200 dark:bg-amber-950/50 dark:text-amber-200 dark:border-amber-800'
                  : 'bg-sky-50 text-sky-900 border-sky-200 dark:bg-sky-950/50 dark:text-sky-200 dark:border-sky-800'
            }`}
          >
            <span className="flex items-center gap-2">
              <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />
              {banner.text}
            </span>
            <button
              type="button"
              onClick={() => setBanner(null)}
              className="text-current opacity-70 hover:opacity-100 cursor-pointer"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          </div>
        )}

        {/* Controls Bar + KPI Strip */}
        <div className="px-5 py-3 bg-white dark:bg-slate-900 border-b border-slate-200 dark:border-slate-800 space-y-3 shrink-0">
          <div className="flex flex-wrap items-center justify-between gap-2.5">
            {/* Left: Month Picker + Search + Dept */}
            <div className="flex flex-wrap items-center gap-2">
              <div className="inline-flex items-center rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 overflow-hidden">
                <button
                  type="button"
                  onClick={() => setSelectedMonth((m) => shiftMonthStr(m, -1))}
                  className="p-2 hover:bg-slate-200/70 dark:hover:bg-slate-700 text-slate-600 dark:text-slate-300 cursor-pointer"
                  title="Tháng trước"
                >
                  <ChevronLeft className="w-4 h-4" />
                </button>
                <input
                  type="month"
                  value={selectedMonth}
                  onChange={(e) => {
                    if (/^\d{4}-\d{2}$/.test(e.target.value)) setSelectedMonth(e.target.value);
                  }}
                  className="px-2 py-1.5 bg-transparent text-xs font-bold text-slate-900 dark:text-white outline-none tabular-nums"
                />
                <button
                  type="button"
                  onClick={() => setSelectedMonth((m) => shiftMonthStr(m, 1))}
                  className="p-2 hover:bg-slate-200/70 dark:hover:bg-slate-700 text-slate-600 dark:text-slate-300 cursor-pointer"
                  title="Tháng sau"
                >
                  <ChevronRight className="w-4 h-4" />
                </button>
              </div>

              <div className="relative">
                <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder="Tìm nhân viên, mã NV..."
                  className="pl-8 pr-3 py-1.5 rounded-xl bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-xs text-slate-900 dark:text-white w-48"
                />
              </div>

              <select
                value={deptFilter}
                onChange={(e) => setDeptFilter(e.target.value as 'ALL' | EmployeeDepartment)}
                className="px-2.5 py-1.5 rounded-xl bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-xs font-medium text-slate-700 dark:text-slate-200"
              >
                <option value="ALL">Tất cả bộ phận</option>
                {(Object.keys(EMPLOYEE_DEPARTMENT_META) as EmployeeDepartment[]).map((d) => (
                  <option key={d} value={d}>
                    {EMPLOYEE_DEPARTMENT_META[d].vi}
                  </option>
                ))}
              </select>
            </div>

            {/* Right: Actions */}
            <div className="flex flex-wrap items-center gap-2">
              {activeTab === 'matrix' && (
                <button
                  type="button"
                  onClick={() => setIsBulkConfirmOpen((v) => !v)}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-teal-600 hover:bg-teal-500 text-white text-xs font-semibold transition-colors cursor-pointer"
                >
                  <Sparkles className="w-3.5 h-3.5" />
                  <span>{isVi ? 'Chấm Công Đủ Ngày Thường' : 'Fill Weekdays'}</span>
                </button>
              )}

              <button
                type="button"
                onClick={handleExportExcel}
                disabled={isExporting || summaryRows.length === 0}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-white dark:bg-slate-800 hover:bg-slate-50 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-200 border border-slate-200 dark:border-slate-700 text-xs font-semibold transition-colors cursor-pointer disabled:opacity-50"
              >
                <FileSpreadsheet className="w-3.5 h-3.5 text-emerald-600" />
                <span>{isVi ? 'Xuất Excel' : 'Export Excel'}</span>
              </button>
            </div>
          </div>

          {/* Explicit Confirmation Strip for Bulk Fill */}
          {isBulkConfirmOpen && (
            <div className="p-3 rounded-xl bg-teal-50 dark:bg-teal-950/40 border border-teal-200 dark:border-teal-800 flex flex-wrap items-center justify-between gap-3 text-xs">
              <div className="flex flex-wrap items-center gap-4 text-teal-950 dark:text-teal-100">
                <span className="font-semibold">
                  Điền tự động 1.0 công cho các ô trống của {filteredEmployees.length} nhân sự tháng {monthNum}/{yearNum}:
                </span>
                <label className="inline-flex items-center gap-1.5 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={bulkIncludeSat}
                    onChange={(e) => setBulkIncludeSat(e.target.checked)}
                    className="rounded border-teal-400"
                  />
                  <span>Bao gồm Thứ 7</span>
                </label>
                <label className="inline-flex items-center gap-1.5 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={bulkOnlyToToday}
                    onChange={(e) => setBulkOnlyToToday(e.target.checked)}
                    className="rounded border-teal-400"
                  />
                  <span>Chỉ đến hôm nay</span>
                </label>
              </div>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => setIsBulkConfirmOpen(false)}
                  className="px-2.5 py-1 rounded-lg bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 font-medium cursor-pointer"
                >
                  Hủy
                </button>
                <button
                  type="button"
                  onClick={handleConfirmBulkFill}
                  className="px-3 py-1 rounded-lg bg-teal-600 hover:bg-teal-500 text-white font-semibold cursor-pointer"
                >
                  Xác nhận chấm công
                </button>
              </div>
            </div>
          )}

          {/* KPI Strip */}
          <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-2.5">
            <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-800/40 px-3 py-2">
              <div className="text-[11px] font-medium text-slate-500 dark:text-slate-400">Tổng ngày công</div>
              <div className="text-base font-bold text-slate-900 dark:text-white tabular-nums mt-0.5">
                {kpiTotals.totalWorkUnits}
              </div>
            </div>
            <div className="rounded-xl border border-blue-200/80 dark:border-blue-900/60 bg-blue-50/60 dark:bg-blue-950/30 px-3 py-2">
              <div className="text-[11px] font-medium text-blue-700 dark:text-blue-300">OT 150% (Thường)</div>
              <div className="text-base font-bold text-blue-900 dark:text-blue-200 tabular-nums mt-0.5">
                {kpiTotals.ot150}h
              </div>
            </div>
            <div className="rounded-xl border border-amber-200/80 dark:border-amber-900/60 bg-amber-50/60 dark:bg-amber-950/30 px-3 py-2">
              <div className="text-[11px] font-medium text-amber-700 dark:text-amber-300">OT 200% (Cuối tuần)</div>
              <div className="text-base font-bold text-amber-900 dark:text-amber-200 tabular-nums mt-0.5">
                {kpiTotals.ot200}h
              </div>
            </div>
            <div className="rounded-xl border border-violet-200/80 dark:border-violet-900/60 bg-violet-50/60 dark:bg-violet-950/30 px-3 py-2">
              <div className="text-[11px] font-medium text-violet-700 dark:text-violet-300">OT 300% (Lễ / Tết)</div>
              <div className="text-base font-bold text-violet-900 dark:text-violet-200 tabular-nums mt-0.5">
                {kpiTotals.ot300}h
              </div>
            </div>
            <div className="rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-100/70 dark:bg-slate-800/60 px-3 py-2">
              <div className="text-[11px] font-medium text-slate-600 dark:text-slate-300 flex items-center gap-1">
                <Moon className="w-3 h-3" /> Ca đêm (+30%)
              </div>
              <div className="text-base font-bold text-slate-900 dark:text-white tabular-nums mt-0.5">
                {kpiTotals.otNight}h
              </div>
            </div>
            <div className="rounded-xl border border-emerald-200/80 dark:border-emerald-900/60 bg-emerald-50/60 dark:bg-emerald-950/30 px-3 py-2">
              <div className="text-[11px] font-medium text-emerald-700 dark:text-emerald-300">Tạm tính tiền OT</div>
              <div className="text-base font-bold text-emerald-800 dark:text-emerald-200 tabular-nums mt-0.5">
                {formatNumberVND(kpiTotals.totalOtPay)} đ
              </div>
            </div>
          </div>
        </div>

        {/* Body Content */}
        <div className="flex-1 overflow-auto p-4 relative">
          {filteredEmployees.length === 0 ? (
            <div className="h-full flex flex-col items-center justify-center text-center p-8 bg-white dark:bg-slate-900 rounded-2xl border border-dashed border-slate-300 dark:border-slate-700">
              <Users className="w-10 h-10 text-slate-400 mb-3" />
              <h3 className="text-sm font-bold text-slate-800 dark:text-white">
                Chưa có hồ sơ nhân sự đang hoạt động
              </h3>
              <p className="text-xs text-slate-500 dark:text-slate-400 mt-1 max-w-md">
                Hãy mở Bảng Lương → tab "Hồ Sơ Lương Nhân Sự" để thêm nhân viên thực tế trước khi chấm công và tính tăng ca.
              </p>
              {onOpenPayrollStudio && (
                <button
                  type="button"
                  onClick={onOpenPayrollStudio}
                  className="mt-4 inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-blue-600 hover:bg-blue-500 text-white text-xs font-semibold cursor-pointer"
                >
                  <span>Mở Hồ Sơ Nhân Sự</span>
                </button>
              )}
            </div>
          ) : activeTab === 'matrix' ? (
            <div className="bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800 overflow-hidden flex flex-col">
              {/* Compact Legend Bar */}
              <div className="px-3.5 py-2 border-b border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-800/40 flex flex-wrap items-center justify-between gap-2 text-[11px]">
                <div className="flex flex-wrap items-center gap-3">
                  {(Object.keys(ATTENDANCE_STATUS_META) as AttendanceStatus[]).map((st) => (
                    <span key={st} className="inline-flex items-center gap-1.5 text-slate-600 dark:text-slate-300">
                      <span className={`w-2 h-2 rounded-full ${ATTENDANCE_STATUS_META[st].dotClass}`} />
                      <strong className="font-mono text-[10px]">{ATTENDANCE_STATUS_META[st].shortCode}</strong>
                      <span>{ATTENDANCE_STATUS_META[st].vi}</span>
                    </span>
                  ))}
                </div>
                <span className="text-slate-500 dark:text-slate-400">
                  Bấm vào từng ô ngày để chấm công & nhập giờ OT 150% / 200% / 300%
                </span>
              </div>

              <div className="overflow-x-auto">
                <table className="w-full border-collapse text-[11px]">
                  <thead>
                    <tr className="bg-slate-100 dark:bg-slate-800 border-b border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300">
                      <th className="sticky left-0 z-20 bg-slate-100 dark:bg-slate-800 px-3 py-2 text-left font-bold min-w-[190px] border-r border-slate-200 dark:border-slate-700">
                        Nhân Sự
                      </th>
                      {monthDates.map((d) => {
                        const dateObj = new Date(`${d}T12:00:00`);
                        const dow = isVi ? WEEKDAY_SHORT_VI[dateObj.getDay()] : WEEKDAY_SHORT_EN[dateObj.getDay()];
                        const dayNum = d.slice(8, 10);
                        const weekend = isWeekendDay(d);
                        const holiday = getVnHolidayLabel(d);
                        const isToday = d === todayIso;
                        return (
                          <th
                            key={d}
                            title={holiday ? `${d} — ${holiday}` : d}
                            className={`px-0.5 py-1.5 text-center font-semibold min-w-[34px] border-r border-slate-200/70 dark:border-slate-700/70 ${
                              holiday
                                ? 'bg-violet-100/80 dark:bg-violet-950/50 text-violet-800 dark:text-violet-300'
                                : weekend
                                  ? 'bg-slate-200/60 dark:bg-slate-900/70 text-slate-500 dark:text-slate-400'
                                  : isToday
                                    ? 'bg-teal-100 dark:bg-teal-950/60 text-teal-800 dark:text-teal-300'
                                    : ''
                            }`}
                          >
                            <div className="tabular-nums font-bold leading-tight">{dayNum}</div>
                            <div className="text-[9px] font-medium opacity-80 leading-tight">{dow}</div>
                          </th>
                        );
                      })}
                      <th className="sticky right-[64px] z-20 bg-slate-100 dark:bg-slate-800 px-2 py-2 text-center font-bold min-w-[54px] border-l border-slate-200 dark:border-slate-700">
                        Công
                      </th>
                      <th className="sticky right-0 z-20 bg-slate-100 dark:bg-slate-800 px-2 py-2 text-center font-bold min-w-[64px] border-l border-slate-200 dark:border-slate-700">
                        OT (h)
                      </th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                    {summaryRows.map(({ employee: emp, actualWorkUnits, ot }) => (
                      <tr key={emp.id} className="hover:bg-slate-50/70 dark:hover:bg-slate-800/30">
                        <td className="sticky left-0 z-10 bg-white dark:bg-slate-900 px-3 py-1.5 border-r border-slate-200 dark:border-slate-800">
                          <div className="font-bold text-slate-900 dark:text-white text-xs truncate max-w-[175px]">
                            {emp.fullName}
                          </div>
                          <div className="text-[10px] text-slate-500 dark:text-slate-400 truncate">
                            {emp.employeeCode} • {EMPLOYEE_DEPARTMENT_META[emp.department]?.vi}
                          </div>
                        </td>
                        {monthDates.map((d) => {
                          const rec = recordMap.get(`${emp.id}__${d}`);
                          const weekend = isWeekendDay(d);
                          const holiday = getVnHolidayLabel(d);
                          const totalDayOt = rec
                            ? (rec.otWeekdayHours || 0) + (rec.otWeekendHours || 0) + (rec.otHolidayHours || 0)
                            : 0;
                          const isSelected =
                            cellDraft?.employee.id === emp.id && cellDraft?.workDate === d;
                          const meta = rec ? ATTENDANCE_STATUS_META[rec.status] : null;
                          return (
                            <td
                              key={d}
                              className={`p-0.5 text-center border-r border-slate-100 dark:border-slate-800/80 ${
                                holiday
                                  ? 'bg-violet-50/40 dark:bg-violet-950/20'
                                  : weekend
                                    ? 'bg-slate-50 dark:bg-slate-800/40'
                                    : ''
                              }`}
                            >
                              <button
                                type="button"
                                onClick={() => openCellEditor(emp, d)}
                                title={
                                  rec
                                    ? `${d} • ${meta?.vi} (${rec.workUnit} công)${totalDayOt > 0 ? ` • OT: ${totalDayOt}h` : ''}`
                                    : `${d}${holiday ? ` (${holiday})` : ''} — Bấm để chấm công`
                                }
                                className={`w-full h-9 rounded-md border flex flex-col items-center justify-center transition-all cursor-pointer ${
                                  isSelected
                                    ? 'ring-2 ring-teal-500 border-teal-500 bg-teal-50 dark:bg-teal-950/50'
                                    : rec && meta
                                      ? `${meta.cellClass} hover:brightness-95`
                                      : 'border-transparent hover:border-slate-300 dark:hover:border-slate-600 text-slate-300 dark:text-slate-600 hover:bg-slate-100/70 dark:hover:bg-slate-800'
                                }`}
                              >
                                <span className="font-bold leading-none text-[10px]">
                                  {rec && meta ? meta.shortCode : '·'}
                                </span>
                                {totalDayOt > 0 && (
                                  <span className="text-[9px] font-bold leading-none mt-0.5 text-amber-700 dark:text-amber-300 tabular-nums">
                                    +{totalDayOt}
                                  </span>
                                )}
                              </button>
                            </td>
                          );
                        })}
                        <td className="sticky right-[64px] z-10 bg-white dark:bg-slate-900 px-2 py-1.5 text-center font-bold tabular-nums text-slate-900 dark:text-white border-l border-slate-200 dark:border-slate-800">
                          {actualWorkUnits}
                        </td>
                        <td className="sticky right-0 z-10 bg-white dark:bg-slate-900 px-2 py-1.5 text-center font-bold tabular-nums text-amber-700 dark:text-amber-400 border-l border-slate-200 dark:border-slate-800">
                          {ot.totalOtHours > 0 ? `${ot.totalOtHours}h` : '—'}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          ) : (
            /* Tab 2: OT Summary & Payroll Sync */
            <div className="space-y-4">
              {/* Sync Target Bar */}
              <div className="bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800 p-4 flex flex-wrap items-center justify-between gap-3">
                <div>
                  <h3 className="text-sm font-bold text-slate-900 dark:text-white">
                    Đồng bộ ngày công & tăng ca sang Bảng Lương
                  </h3>
                  <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                    Tự động cập nhật ngày công thực tế và tách chính xác tiền OT theo 3 bậc 150% / 200% / 300% + ca đêm 30% (không ghi đè nhân sự đã chi trả).
                  </p>
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  <select
                    value={targetRunId}
                    onChange={(e) => setTargetRunId(e.target.value)}
                    className="px-3 py-2 rounded-xl bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-xs font-semibold text-slate-900 dark:text-white min-w-[260px]"
                  >
                    {runs.length === 0 ? (
                      <option value="">Chưa có bảng lương nào</option>
                    ) : (
                      runs.map((r) => (
                        <option key={r.id} value={r.id}>
                          {r.runCode} — {r.title} ({r.status === 'PAID' ? 'Đã chi' : r.status === 'APPROVED' ? 'Đã duyệt' : 'Nháp'})
                        </option>
                      ))
                    )}
                  </select>
                  <button
                    type="button"
                    onClick={handleSyncToPayroll}
                    disabled={!targetRunId}
                    className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-blue-600 hover:bg-blue-500 text-white text-xs font-semibold transition-colors cursor-pointer disabled:opacity-50"
                  >
                    <RefreshCw className="w-3.5 h-3.5" />
                    <span>Đồng Bộ Sang Bảng Lương</span>
                  </button>
                </div>
              </div>

              {/* Breakdown Table */}
              <div className="bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800 overflow-hidden">
                <div className="overflow-x-auto">
                  <table className="w-full text-left border-collapse text-xs">
                    <thead>
                      <tr className="bg-slate-100 dark:bg-slate-800/80 border-b border-slate-200 dark:border-slate-800 text-[11px] font-bold uppercase text-slate-600 dark:text-slate-300">
                        <th className="px-3.5 py-2.5">Nhân Sự</th>
                        <th className="px-3 py-2.5 text-center">Ngày Công</th>
                        <th className="px-3 py-2.5 text-center">Phép / KL</th>
                        <th className="px-3 py-2.5 text-right">OT 150%</th>
                        <th className="px-3 py-2.5 text-right">OT 200%</th>
                        <th className="px-3 py-2.5 text-right">OT 300%</th>
                        <th className="px-3 py-2.5 text-right">Đêm +30%</th>
                        <th className="px-3 py-2.5 text-right">Đơn Giá / Giờ</th>
                        <th className="px-3.5 py-2.5 text-right">Tổng Tiền OT</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                      {summaryRows.map((row) => (
                        <tr
                          key={row.employee.id}
                          className="hover:bg-slate-50/70 dark:hover:bg-slate-800/30"
                        >
                          <td className="px-3.5 py-2.5">
                            <div className="font-bold text-slate-900 dark:text-white">
                              {row.employee.fullName}
                            </div>
                            <div className="text-[11px] text-slate-500">
                              {row.employee.employeeCode} • {EMPLOYEE_DEPARTMENT_META[row.employee.department]?.vi}
                            </div>
                          </td>
                          <td className="px-3 py-2.5 text-center font-bold tabular-nums text-slate-900 dark:text-white">
                            {row.actualWorkUnits}
                            <span className="block text-[10px] font-normal text-slate-500">
                              ({row.recordedDays} ngày ghi)
                            </span>
                          </td>
                          <td className="px-3 py-2.5 text-center tabular-nums text-slate-600 dark:text-slate-300">
                            {row.paidLeaveDays} / {row.unpaidLeaveDays}
                          </td>
                          <td className="px-3 py-2.5 text-right tabular-nums">
                            <div className="font-semibold text-blue-700 dark:text-blue-400">
                              {row.ot.otWeekdayHours}h
                            </div>
                            {row.ot.otWeekdayPay > 0 && (
                              <div className="text-[10px] text-slate-500">
                                {formatNumberVND(row.ot.otWeekdayPay)}đ
                              </div>
                            )}
                          </td>
                          <td className="px-3 py-2.5 text-right tabular-nums">
                            <div className="font-semibold text-amber-700 dark:text-amber-400">
                              {row.ot.otWeekendHours}h
                            </div>
                            {row.ot.otWeekendPay > 0 && (
                              <div className="text-[10px] text-slate-500">
                                {formatNumberVND(row.ot.otWeekendPay)}đ
                              </div>
                            )}
                          </td>
                          <td className="px-3 py-2.5 text-right tabular-nums">
                            <div className="font-semibold text-violet-700 dark:text-violet-400">
                              {row.ot.otHolidayHours}h
                            </div>
                            {row.ot.otHolidayPay > 0 && (
                              <div className="text-[10px] text-slate-500">
                                {formatNumberVND(row.ot.otHolidayPay)}đ
                              </div>
                            )}
                          </td>
                          <td className="px-3 py-2.5 text-right tabular-nums">
                            <div className="font-semibold text-slate-700 dark:text-slate-300">
                              {row.ot.otNightHours}h
                            </div>
                            {row.ot.otNightBonusPay > 0 && (
                              <div className="text-[10px] text-slate-500">
                                +{formatNumberVND(row.ot.otNightBonusPay)}đ
                              </div>
                            )}
                          </td>
                          <td className="px-3 py-2.5 text-right tabular-nums text-slate-600 dark:text-slate-300">
                            {formatNumberVND(row.ot.hourlyBaseRate)}đ/h
                          </td>
                          <td className="px-3.5 py-2.5 text-right font-bold tabular-nums text-emerald-700 dark:text-emerald-400">
                            {formatNumberVND(row.ot.totalOvertimePay)} đ
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>
            </div>
          )}
        </div>

        {/* Anchored Bottom Cell Editor Drawer (never clips off-screen) */}
        {cellDraft && (
          <form
            onSubmit={handleSaveCellDraft}
            className="px-5 py-4 bg-white dark:bg-slate-900 border-t-2 border-teal-500 shadow-[0_-10px_30px_rgba(0,0,0,0.1)] shrink-0"
          >
            <div className="flex flex-wrap items-start justify-between gap-3 mb-3">
              <div>
                <div className="flex items-center gap-2">
                  <span className="text-sm font-bold text-slate-900 dark:text-white">
                    {cellDraft.employee.fullName}
                  </span>
                  <span className="text-xs font-mono text-slate-500">
                    {cellDraft.workDate.split('-').reverse().join('/')}
                  </span>
                  {getVnHolidayLabel(cellDraft.workDate) && (
                    <span className="text-[11px] font-semibold px-2 py-0.5 rounded bg-violet-100 dark:bg-violet-950/60 text-violet-700 dark:text-violet-300">
                      {getVnHolidayLabel(cellDraft.workDate)}
                    </span>
                  )}
                </div>
                <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">
                  Lương cơ bản tháng: <strong className="tabular-nums">{formatNumberVND(cellDraft.employee.baseSalaryMonthly)} đ</strong>
                  {' • '}Đơn giá 1 giờ chuẩn (26 công × 8h):{' '}
                  <strong className="tabular-nums">{formatNumberVND(draftOtPreview?.hourlyBaseRate || 0)} đ/h</strong>
                </p>
              </div>

              <div className="flex items-center gap-2">
                {cellDraft.recordId && (
                  <button
                    type="button"
                    onClick={handleDeleteCellDraft}
                    className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg text-xs font-medium text-rose-600 hover:bg-rose-50 dark:hover:bg-rose-950/50 cursor-pointer"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                    <span>Xóa ngày này</span>
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => setCellDraft(null)}
                  className="p-1.5 rounded-lg text-slate-400 hover:text-slate-700 dark:hover:text-white hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
            </div>

            <div className="grid grid-cols-1 lg:grid-cols-12 gap-3 items-end">
              {/* Status Quick Selector */}
              <div className="lg:col-span-4">
                <label className="block text-[11px] font-semibold text-slate-600 dark:text-slate-300 mb-1">
                  Trạng thái ngày công
                </label>
                <div className="grid grid-cols-3 gap-1">
                  {(Object.keys(ATTENDANCE_STATUS_META) as AttendanceStatus[]).map((st) => {
                    const meta = ATTENDANCE_STATUS_META[st];
                    const active = cellDraft.status === st;
                    return (
                      <button
                        key={st}
                        type="button"
                        onClick={() =>
                          setCellDraft((prev) =>
                            prev ? { ...prev, status: st, workUnit: meta.defaultUnit } : prev
                          )
                        }
                        className={`px-2 py-1.5 rounded-lg border text-[11px] font-semibold transition-colors cursor-pointer truncate ${
                          active
                            ? `${meta.badgeClass} ring-1 ring-current`
                            : 'border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-400 hover:bg-slate-50 dark:hover:bg-slate-800'
                        }`}
                      >
                        {meta.shortCode} · {meta.vi.split(' (')[0]}
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* Work unit + Check in/out */}
              <div className="lg:col-span-3 grid grid-cols-3 gap-2">
                <div>
                  <label className="block text-[11px] font-semibold text-slate-600 dark:text-slate-300 mb-1">
                    Số công
                  </label>
                  <select
                    value={cellDraft.workUnit}
                    onChange={(e) =>
                      setCellDraft((prev) =>
                        prev ? { ...prev, workUnit: Number(e.target.value) as 1 | 0.5 | 0 } : prev
                      )
                    }
                    className="w-full px-2 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-xs font-bold tabular-nums"
                  >
                    <option value={1}>1.0</option>
                    <option value={0.5}>0.5</option>
                    <option value={0}>0</option>
                  </select>
                </div>
                <div>
                  <label className="block text-[11px] font-semibold text-slate-600 dark:text-slate-300 mb-1">
                    Giờ vào
                  </label>
                  <input
                    type="time"
                    value={cellDraft.checkIn}
                    onChange={(e) =>
                      setCellDraft((prev) => (prev ? { ...prev, checkIn: e.target.value } : prev))
                    }
                    className="w-full px-1.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-xs tabular-nums"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-semibold text-slate-600 dark:text-slate-300 mb-1">
                    Giờ ra
                  </label>
                  <input
                    type="time"
                    value={cellDraft.checkOut}
                    onChange={(e) =>
                      setCellDraft((prev) => (prev ? { ...prev, checkOut: e.target.value } : prev))
                    }
                    className="w-full px-1.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-xs tabular-nums"
                  />
                </div>
              </div>

              {/* Tiered OT Hours Inputs */}
              <div className="lg:col-span-5 grid grid-cols-4 gap-2">
                <div>
                  <label className="block text-[10px] font-bold text-blue-700 dark:text-blue-400 mb-1">
                    OT 150% (h)
                  </label>
                  <input
                    type="number"
                    min={0}
                    max={24}
                    step={0.5}
                    value={cellDraft.otWeekdayHours}
                    onChange={(e) =>
                      setCellDraft((prev) =>
                        prev ? { ...prev, otWeekdayHours: Number(e.target.value) || 0 } : prev
                      )
                    }
                    className="w-full px-2 py-1.5 rounded-lg border border-blue-200 dark:border-blue-800 bg-blue-50/40 dark:bg-blue-950/30 text-xs font-bold tabular-nums text-center"
                  />
                </div>
                <div>
                  <label className="block text-[10px] font-bold text-amber-700 dark:text-amber-400 mb-1">
                    OT 200% (h)
                  </label>
                  <input
                    type="number"
                    min={0}
                    max={24}
                    step={0.5}
                    value={cellDraft.otWeekendHours}
                    onChange={(e) =>
                      setCellDraft((prev) =>
                        prev ? { ...prev, otWeekendHours: Number(e.target.value) || 0 } : prev
                      )
                    }
                    className="w-full px-2 py-1.5 rounded-lg border border-amber-200 dark:border-amber-800 bg-amber-50/40 dark:bg-amber-950/30 text-xs font-bold tabular-nums text-center"
                  />
                </div>
                <div>
                  <label className="block text-[10px] font-bold text-violet-700 dark:text-violet-400 mb-1">
                    OT 300% (h)
                  </label>
                  <input
                    type="number"
                    min={0}
                    max={24}
                    step={0.5}
                    value={cellDraft.otHolidayHours}
                    onChange={(e) =>
                      setCellDraft((prev) =>
                        prev ? { ...prev, otHolidayHours: Number(e.target.value) || 0 } : prev
                      )
                    }
                    className="w-full px-2 py-1.5 rounded-lg border border-violet-200 dark:border-violet-800 bg-violet-50/40 dark:bg-violet-950/30 text-xs font-bold tabular-nums text-center"
                  />
                </div>
                <div>
                  <label className="block text-[10px] font-bold text-slate-600 dark:text-slate-300 mb-1">
                    Đêm +30%
                  </label>
                  <input
                    type="number"
                    min={0}
                    max={24}
                    step={0.5}
                    value={cellDraft.otNightHours}
                    onChange={(e) =>
                      setCellDraft((prev) =>
                        prev ? { ...prev, otNightHours: Number(e.target.value) || 0 } : prev
                      )
                    }
                    className="w-full px-2 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-xs font-bold tabular-nums text-center"
                  />
                </div>
              </div>
            </div>

            <div className="mt-3 flex flex-wrap items-center justify-between gap-3">
              <div className="flex-1 min-w-[220px]">
                <input
                  type="text"
                  value={cellDraft.note}
                  onChange={(e) =>
                    setCellDraft((prev) => (prev ? { ...prev, note: e.target.value } : prev))
                  }
                  placeholder="Ghi chú (VD: Trực làm hàng cont đêm cảng Cát Lái, họp khách trễ...)"
                  className="w-full px-3 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-xs"
                />
              </div>

              <div className="flex items-center gap-3">
                {draftOtPreview && draftOtPreview.totalOvertimePay > 0 && (
                  <div className="text-xs text-emerald-700 dark:text-emerald-400 font-semibold tabular-nums">
                    Tiền OT ngày này: +{formatNumberVND(draftOtPreview.totalOvertimePay)} đ
                    {draftOtPreview.breakdownSummaryVi && (
                      <span className="text-[11px] font-normal text-slate-500 ml-1.5">
                        ({draftOtPreview.breakdownSummaryVi})
                      </span>
                    )}
                  </div>
                )}
                <button
                  type="submit"
                  className="px-4 py-1.5 rounded-xl bg-teal-600 hover:bg-teal-500 text-white text-xs font-bold transition-colors cursor-pointer"
                >
                  Lưu Chấm Công
                </button>
              </div>
            </div>
          </form>
        )}
      </div>
    </div>
  );
};
