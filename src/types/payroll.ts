export type PayrollPeriodType = 'DAILY' | 'WEEKLY' | 'MONTHLY' | 'QUARTERLY' | 'CUSTOM';

export type EmployeeDepartment =
  | 'SALES'
  | 'OPS'
  | 'DOCUMENTATION'
  | 'ACCOUNTING'
  | 'DRIVER'
  | 'MANAGEMENT';

export type PayrollStatus = 'DRAFT' | 'APPROVED' | 'PAID';

export type PayslipPaymentStatus = 'PENDING' | 'PAID';

export interface PayrollBankOption {
  bankId: string;
  shortName: string;
  fullName: string;
}

export const VIETNAM_PAYROLL_BANKS: PayrollBankOption[] = [
  { bankId: 'VCB', shortName: 'Vietcombank', fullName: 'Ngân hàng TMCP Ngoại Thương Việt Nam (Vietcombank)' },
  { bankId: 'TCB', shortName: 'Techcombank', fullName: 'Ngân hàng TMCP Kỹ Thương Việt Nam (Techcombank)' },
  { bankId: 'ACB', shortName: 'ACB', fullName: 'Ngân hàng TMCP Á Châu (ACB)' },
  { bankId: 'MB', shortName: 'MB Bank', fullName: 'Ngân hàng TMCP Quân Đội (MB)' },
  { bankId: 'BIDV', shortName: 'BIDV', fullName: 'Ngân hàng TMCP Đầu tư và Phát triển Việt Nam (BIDV)' },
  { bankId: 'ICB', shortName: 'VietinBank', fullName: 'Ngân hàng TMCP Công Thương Việt Nam (VietinBank)' },
  { bankId: 'TPB', shortName: 'TPBank', fullName: 'Ngân hàng TMCP Tiên Phong (TPBank)' },
  { bankId: 'VPB', shortName: 'VPBank', fullName: 'Ngân hàng TMCP Việt Nam Thịnh Vượng (VPBank)' },
  { bankId: 'STB', shortName: 'Sacombank', fullName: 'Ngân hàng TMCP Sài Gòn Thương Tín (Sacombank)' },
  { bankId: 'VIB', shortName: 'VIB', fullName: 'Ngân hàng TMCP Quốc Tế Việt Nam (VIB)' },
  { bankId: 'SHB', shortName: 'SHB', fullName: 'Ngân hàng TMCP Sài Gòn - Hà Nội (SHB)' },
  { bankId: 'HDB', shortName: 'HDBank', fullName: 'Ngân hàng TMCP Phát triển TP.HCM (HDBank)' },
  { bankId: 'OCB', shortName: 'OCB', fullName: 'Ngân hàng TMCP Phương Đông (OCB)' },
  { bankId: 'MSB', shortName: 'MSB', fullName: 'Ngân hàng TMCP Hàng Hải Việt Nam (MSB)' },
];

export const PAYROLL_PERIOD_META: Record<
  PayrollPeriodType,
  { vi: string; en: string; badgeClass: string; defaultUnits: number }
> = {
  DAILY: {
    vi: 'Theo Ngày / Chuyến',
    en: 'Daily / Trip',
    badgeClass: 'bg-amber-50 text-amber-800 border-amber-200 dark:bg-amber-950/50 dark:text-amber-300 dark:border-amber-800/70',
    defaultUnits: 1,
  },
  WEEKLY: {
    vi: 'Theo Tuần',
    en: 'Weekly',
    badgeClass: 'bg-sky-50 text-sky-800 border-sky-200 dark:bg-sky-950/50 dark:text-sky-300 dark:border-sky-800/70',
    defaultUnits: 6,
  },
  MONTHLY: {
    vi: 'Theo Tháng',
    en: 'Monthly',
    badgeClass: 'bg-indigo-50 text-indigo-800 border-indigo-200 dark:bg-indigo-950/50 dark:text-indigo-300 dark:border-indigo-800/70',
    defaultUnits: 26,
  },
  QUARTERLY: {
    vi: 'Theo Quý',
    en: 'Quarterly',
    badgeClass: 'bg-violet-50 text-violet-800 border-violet-200 dark:bg-violet-950/50 dark:text-violet-300 dark:border-violet-800/70',
    defaultUnits: 78,
  },
  CUSTOM: {
    vi: 'Tùy Chọn Khoảng Ngày',
    en: 'Custom Range',
    badgeClass: 'bg-slate-100 text-slate-700 border-slate-200 dark:bg-slate-800 dark:text-slate-300 dark:border-slate-700',
    defaultUnits: 15,
  },
};

export const EMPLOYEE_DEPARTMENT_META: Record<
  EmployeeDepartment,
  { vi: string; en: string }
> = {
  SALES: { vi: 'Kinh Doanh (Sales)', en: 'Sales & Commercial' },
  OPS: { vi: 'Hiện Trường (OPS)', en: 'Field Operations' },
  DOCUMENTATION: { vi: 'Chứng Từ / Khai Báo (Docs)', en: 'Documentation & Customs' },
  ACCOUNTING: { vi: 'Kế Toán & Công Nợ', en: 'Accounting & Finance' },
  DRIVER: { vi: 'Tài Xế / Vận Tải', en: 'Driver & Trucking' },
  MANAGEMENT: { vi: 'Ban Quản Lý', en: 'Management' },
};

export const PAYROLL_STATUS_META: Record<
  PayrollStatus,
  { vi: string; en: string; badgeClass: string }
> = {
  DRAFT: {
    vi: 'Bản nháp',
    en: 'Draft',
    badgeClass: 'bg-slate-100 text-slate-700 border-slate-200 dark:bg-slate-800 dark:text-slate-300 dark:border-slate-700',
  },
  APPROVED: {
    vi: 'Đã duyệt chi',
    en: 'Approved',
    badgeClass: 'bg-blue-50 text-blue-700 border-blue-200 dark:bg-blue-950/50 dark:text-blue-300 dark:border-blue-800/70',
  },
  PAID: {
    vi: 'Đã trả lương',
    en: 'Paid',
    badgeClass: 'bg-emerald-50 text-emerald-700 border-emerald-200 dark:bg-emerald-950/50 dark:text-emerald-300 dark:border-emerald-800/70',
  },
};

export interface EmployeePayrollProfile {
  id: string;
  schemaVersion: number;
  companyId: string;
  employeeCode: string;
  fullName: string;
  department: EmployeeDepartment;
  jobTitle: string;
  email?: string;
  phone?: string;

  // Bank details for salary transfer & VietQR
  bankId?: string;
  bankName?: string;
  bankAccountNo?: string;
  bankAccountHolder?: string;

  // Compensation configuration (VND)
  baseSalaryMonthly: number;       // Lương cơ bản tháng chuẩn 26 công
  dailyRateOverride?: number;      // Đơn giá công nhật (nếu nhân viên thời vụ / tài xế khoán ngày)
  mealAllowance: number;           // Phụ cấp cơm trưa / tháng
  phoneAllowance: number;          // Phụ cấp điện thoại / tháng
  fuelAllowance: number;           // Phụ cấp xăng xe / đi cảng / tháng
  commissionRatePercent: number;   // % Hoa hồng trên Lợi nhuận gộp báo giá Sales
  perShipmentBonusVnd: number;     // Thưởng khoán mỗi lô hàng hoàn thành (OPS / Chứng từ)

  // Statutory insurance & Tax setup
  insuranceBaseSalary: number;     // Mức lương đóng BHXH/BHYT/BHTN (10.5% NLĐ) - 0 nếu chưa đóng
  dependentsCount: number;         // Số người phụ thuộc giảm trừ gia cảnh (4.4tr/người)
  applyPitTax: boolean;            // Có khấu trừ thuế TNCN lũy tiến hay không

  status: 'ACTIVE' | 'INACTIVE';
  notes?: string;
  createdAt: string;
  updatedAt: string;
  _deleted?: boolean;
}

export interface PayrollCommissionLineItem {
  refNumber: string;
  customerName: string;
  grossProfitVnd: number;
  internalCostVnd: number;
  commissionAmountVnd: number;
  type: 'QUOTE_PROFIT' | 'SHIPMENT_BONUS';
}

export interface PayrollPayslipEntry {
  id: string;
  payslipCode: string;
  employeeId: string;
  employeeCode: string;
  fullName: string;
  department: EmployeeDepartment;
  jobTitle: string;
  email?: string;
  phone?: string;
  bankId?: string;
  bankName?: string;
  bankAccountNo?: string;
  bankAccountHolder?: string;

  // Work & Operational metrics for this period
  baseSalaryMonthly: number;
  dailyRateOverride?: number;
  standardWorkUnits: number;
  actualWorkUnits: number;
  overtimeHours: number;
  overtimeHourlyRate: number;
  // Optional Vietnam Labor Law tiered OT breakdown synced from daily timesheet
  otWeekdayHours?: number; // 150%
  otWeekendHours?: number; // 200%
  otHolidayHours?: number; // 300%
  otNightHours?: number;   // +30% night-shift differential
  otNightPay?: number;
  otBreakdownNote?: string;
  otSyncedFromTimesheet?: boolean;
  quotesWonCount: number;
  shipmentsHandledCount: number;
  commissionRatePercent: number;
  perShipmentBonusVnd: number;
  insuranceBaseSalary: number;
  dependentsCount: number;
  applyPitTax: boolean;

  // Earnings (Thu nhập tính lương)
  baseSalaryProrated: number;
  mealAllowance: number;
  phoneAllowance: number;
  fuelAllowance: number;
  overtimePay: number;
  salesCommissionPay: number;
  shipmentBonusPay: number;
  otherBonusPay: number;
  grossSalary: number;             // Tổng thu nhập lương trước khấu trừ

  // Deductions (Khấu trừ)
  socialInsuranceEmployee: number; // 10.5% BHXH + BHYT + BHTN
  personalIncomeTax: number;       // Thuế TNCN lũy tiến
  salaryAdvanceDeduction: number;  // Tạm ứng lương giữa kỳ
  otherDeduction: number;          // Phạt / Khấu trừ khác
  totalDeductions: number;

  // Net Salary & Non-Taxable Personal Reimbursement Settlement
  netSalary: number;               // Lương thực lĩnh = grossSalary - totalDeductions
  personalReimbursementPay: number;// Cộng hoàn ứng chi phí đã trả bằng TK Cá nhân
  includedDisbursementIds: string[];
  netTransferAmount: number;       // Tổng tiền chuyển khoản cho nhân viên = netSalary + personalReimbursementPay
  netTransferInWordsVi: string;

  commissionBreakdown?: PayrollCommissionLineItem[];
  notes?: string;

  paymentStatus: PayslipPaymentStatus;
  paidAt?: string;
  paymentRef?: string;
  paidFromCompanyAccount?: string;
  sentAt?: string;
  sentChannel?: 'PDF_DOWNLOAD' | 'ZALO_COPY' | 'EMAIL';
}

export interface PayrollRunRecord {
  id: string;
  schemaVersion: number;
  companyId: string;
  runCode: string;
  title: string;
  periodType: PayrollPeriodType;
  periodStart: string; // YYYY-MM-DD
  periodEnd: string;   // YYYY-MM-DD
  periodLabel: string;
  standardWorkUnits: number;
  status: PayrollStatus;
  entries: PayrollPayslipEntry[];

  // Summary Totals (cached for 0ms dashboard & list rendering)
  totalGrossSalary: number;
  totalAllowancesAndBonuses: number;
  totalCommission: number;
  totalDeductions: number;
  totalPersonalReimbursements: number;
  totalNetTransfer: number;
  employeeCount: number;
  paidCount: number;

  approvedBy?: string;
  approvedAt?: string;
  paidAt?: string;
  paidFromAccount?: string;
  batchPaymentRef?: string;
  notes?: string;

  createdBy: string;
  createdAt: string;
  updatedAt: string;
  _deleted?: boolean;
}
