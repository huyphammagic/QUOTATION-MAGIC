import { EmployeeDepartment } from './payroll';

export type AttendanceStatus =
  | 'PRESENT'
  | 'LATE_EARLY'
  | 'ABSENT_PAID'
  | 'ABSENT_UNPAID'
  | 'WEEKEND'
  | 'HOLIDAY';

/**
 * Vietnam Labor Law (Article 98) Overtime Rate Multipliers
 * - Weekday OT: 150%
 * - Weekend OT (rest day): 200%
 * - Public Holiday / Tet OT: 300%
 * - Night-shift differential (22:00 - 06:00): +30% additional
 */
export const OT_MULTIPLIERS = {
  WEEKDAY: 1.5,
  WEEKEND: 2.0,
  HOLIDAY: 3.0,
  NIGHT_BONUS: 0.3,
} as const;

export const STANDARD_MONTHLY_WORK_UNITS = 26;
export const STANDARD_HOURS_PER_DAY = 8;

export interface AttendanceStatusMeta {
  vi: string;
  en: string;
  shortCode: string;
  defaultUnit: 1 | 0.5 | 0;
  cellClass: string;
  badgeClass: string;
  dotClass: string;
}

export const ATTENDANCE_STATUS_META: Record<AttendanceStatus, AttendanceStatusMeta> = {
  PRESENT: {
    vi: 'Đủ công',
    en: 'Present',
    shortCode: 'X',
    defaultUnit: 1,
    cellClass: 'bg-emerald-50 text-emerald-800 border-emerald-200 dark:bg-emerald-950/40 dark:text-emerald-300 dark:border-emerald-800/70',
    badgeClass: 'bg-emerald-50 text-emerald-700 border-emerald-200 dark:bg-emerald-950/50 dark:text-emerald-300 dark:border-emerald-800/70',
    dotClass: 'bg-emerald-500',
  },
  LATE_EARLY: {
    vi: 'Đi trễ / Về sớm',
    en: 'Late / Early',
    shortCode: 'T',
    defaultUnit: 0.5,
    cellClass: 'bg-amber-50 text-amber-800 border-amber-200 dark:bg-amber-950/40 dark:text-amber-300 dark:border-amber-800/70',
    badgeClass: 'bg-amber-50 text-amber-700 border-amber-200 dark:bg-amber-950/50 dark:text-amber-300 dark:border-amber-800/70',
    dotClass: 'bg-amber-500',
  },
  ABSENT_PAID: {
    vi: 'Nghỉ phép (có lương)',
    en: 'Paid Leave',
    shortCode: 'P',
    defaultUnit: 1,
    cellClass: 'bg-sky-50 text-sky-800 border-sky-200 dark:bg-sky-950/40 dark:text-sky-300 dark:border-sky-800/70',
    badgeClass: 'bg-sky-50 text-sky-700 border-sky-200 dark:bg-sky-950/50 dark:text-sky-300 dark:border-sky-800/70',
    dotClass: 'bg-sky-500',
  },
  ABSENT_UNPAID: {
    vi: 'Nghỉ không lương',
    en: 'Unpaid Leave',
    shortCode: 'KL',
    defaultUnit: 0,
    cellClass: 'bg-rose-50 text-rose-800 border-rose-200 dark:bg-rose-950/40 dark:text-rose-300 dark:border-rose-800/70',
    badgeClass: 'bg-rose-50 text-rose-700 border-rose-200 dark:bg-rose-950/50 dark:text-rose-300 dark:border-rose-800/70',
    dotClass: 'bg-rose-500',
  },
  WEEKEND: {
    vi: 'Cuối tuần',
    en: 'Weekend',
    shortCode: 'CN',
    defaultUnit: 0,
    cellClass: 'bg-slate-100 text-slate-500 border-slate-200 dark:bg-slate-800/60 dark:text-slate-400 dark:border-slate-700',
    badgeClass: 'bg-slate-100 text-slate-600 border-slate-200 dark:bg-slate-800 dark:text-slate-300 dark:border-slate-700',
    dotClass: 'bg-slate-400',
  },
  HOLIDAY: {
    vi: 'Nghỉ Lễ / Tết',
    en: 'Holiday',
    shortCode: 'L',
    defaultUnit: 1,
    cellClass: 'bg-violet-50 text-violet-800 border-violet-200 dark:bg-violet-950/40 dark:text-violet-300 dark:border-violet-800/70',
    badgeClass: 'bg-violet-50 text-violet-700 border-violet-200 dark:bg-violet-950/50 dark:text-violet-300 dark:border-violet-800/70',
    dotClass: 'bg-violet-500',
  },
};

export interface DailyAttendanceRecord {
  id: string; // Deterministic `${companyId}_${employeeId}_${workDate}`
  schemaVersion: number;
  companyId: string;
  employeeId: string;
  employeeCode: string;
  fullName: string;
  department: EmployeeDepartment;
  workDate: string; // YYYY-MM-DD
  checkIn?: string; // HH:mm
  checkOut?: string; // HH:mm
  status: AttendanceStatus;
  workUnit: 1 | 0.5 | 0;
  otWeekdayHours: number; // 150%
  otWeekendHours: number; // 200%
  otHolidayHours: number; // 300%
  otNightHours: number;   // +30% additional night differential
  note?: string;
  approvedBy?: string;
  approvedAt?: string;
  createdAt: string;
  updatedAt: string;
  _deleted?: boolean;
}

export interface OvertimePayBreakdown {
  hourlyBaseRate: number;
  otWeekdayHours: number;
  otWeekendHours: number;
  otHolidayHours: number;
  otNightHours: number;
  totalOtHours: number;
  otWeekdayPay: number;
  otWeekendPay: number;
  otHolidayPay: number;
  otNightBonusPay: number;
  totalOvertimePay: number;
  effectiveAverageHourlyRate: number;
  breakdownSummaryVi: string;
}

export interface AttendancePeriodSummary {
  employeeId: string;
  employeeCode: string;
  fullName: string;
  department: EmployeeDepartment;
  periodStart: string;
  periodEnd: string;
  recordedDays: number;
  presentDays: number;
  lateEarlyDays: number;
  paidLeaveDays: number;
  unpaidLeaveDays: number;
  holidayDays: number;
  actualWorkUnits: number;
  otWeekdayHours: number;
  otWeekendHours: number;
  otHolidayHours: number;
  otNightHours: number;
  totalOtHours: number;
}

/**
 * Common fixed Vietnam public holidays (MM-DD). Used as visual hints only.
 */
export const VN_FIXED_HOLIDAYS: Record<string, string> = {
  '01-01': 'Tết Dương Lịch',
  '04-30': 'Giải Phóng Miền Nam',
  '05-01': 'Quốc Tế Lao Động',
  '09-02': 'Quốc Khánh',
};

export function getVnHolidayLabel(workDate: string): string | null {
  if (!workDate || workDate.length < 10) return null;
  const mmdd = workDate.slice(5, 10);
  return VN_FIXED_HOLIDAYS[mmdd] || null;
}

export function isSunday(workDate: string): boolean {
  const d = new Date(`${workDate}T12:00:00`);
  if (isNaN(d.getTime())) return false;
  return d.getDay() === 0;
}

export function isWeekendDay(workDate: string): boolean {
  const d = new Date(`${workDate}T12:00:00`);
  if (isNaN(d.getTime())) return false;
  const day = d.getDay();
  return day === 0 || day === 6;
}
