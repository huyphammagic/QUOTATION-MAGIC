export type DisbursementStatus =
  | 'UNBILLED'              // Mới ứng tiền, chưa đưa vào Debit Note
  | 'BILLED_ON_DEBIT_NOTE'  // Đã đẩy sang Debit Note, chờ khách thanh toán
  | 'RECOVERED'             // Khách đã hoàn ứng / Đã thu tiền xong
  | 'OFFSET'                // Đã cấn trừ công nợ / quyết toán
  | 'INTERNAL_ABSORBED';    // Chi phí nội bộ tự chịu (không thu lại khách)

export type DisbursementCategory =
  | 'CUSTOMS_TAX_FEE'   // Thuế NK/VAT, lệ phí hải quan nộp hộ
  | 'PORT_LOLO'         // Nâng hạ LOLO, cược cont, phí hạ tầng cảng
  | 'DO_BL_FEE'         // Phí D/O, Telex, sửa B/L hãng tàu
  | 'INSPECTION'        // Kiểm hóa thực tế, kiểm dịch, hun trùng
  | 'DEM_DET_STORAGE'   // Lưu cont, lưu bãi DEM/DET, lưu kho CFS
  | 'TRUCKING_ADVANCE'  // Tiền mặt ứng tài xế, cầu đường, chờ giờ
  | 'LABOR_HANDLING'    // Bốc xếp, xe nâng, đóng gói phát sinh
  | 'OTHER';            // Chi hộ phát sinh khác

export interface DisbursementAuditEntry {
  at: string;
  by: string;
  action: 'CREATED' | 'UPDATED' | 'BILLED_TO_DN' | 'RECOVERED' | 'OFFSET' | 'REOPENED' | 'DELETED';
  detail: string;
}

export interface ShipmentDisbursementRecord {
  id: string;
  schemaVersion: number;
  companyId: string;
  shipmentId: string;
  shipmentNumber: string;
  quotationId?: string;
  quotationNumber?: string;
  customerId: string;
  customerName: string;

  // Expense classification & description
  code: string;
  title: string;
  category: DisbursementCategory;
  unit: string;
  quantity: number;
  unitPrice: number;
  amount: number;                 // quantity * unitPrice
  currency: 'VND' | 'USD';
  vatRate: number;                // 0, 5, 8, 10
  vatAmount: number;
  totalAmount: number;            // amount + vatAmount

  // Normalized conversion at entry / quote exchange rate
  exchangeRate: number;
  totalVndEquivalent: number;
  totalUsdEquivalent: number;

  // Operational responsibility & proof
  disbursementDate: string;       // YYYY-MM-DD
  expectedRecoveryDate?: string;  // YYYY-MM-DD
  advancedBy: string;             // Người tạm ứng: e.g. 'OPS Hiện trường', 'Sales', 'Quỹ công ty'
  payeeName: string;              // Đơn vị nhận tiền: e.g. 'Chi cục HQ', 'Hãng tàu ONE', 'Cảng Cát Lái', 'Tài xế'
  receiptRef: string;             // Số biên lai / Hóa đơn / Mã giao dịch / Số phiếu thu
  attachmentNote?: string;        // Ghi chú chứng từ đính kèm (Zalo, Email, Drive...)
  notes?: string;

  // Recovery & Debit Note link
  isReimbursable: boolean;        // true = Thu lại từ khách hàng; false = Chi phí nội bộ tự chịu
  status: DisbursementStatus;
  debitNoteId?: string;
  debitNoteNumber?: string;
  billedAt?: string;
  recoveredAt?: string;
  paymentReference?: string;

  // Audit & Soft delete
  auditTrail: DisbursementAuditEntry[];
  createdBy: string;
  createdAt: string;
  updatedAt: string;
  _deleted?: boolean;
}

export interface DisbursementSummaryMetrics {
  totalCount: number;
  reimbursableCount: number;
  internalAbsorbedCount: number;
  unbilledCount: number;
  billedPendingCount: number;
  recoveredCount: number;
  overdueCount: number;

  totalDisbursedVnd: number;
  totalDisbursedUsd: number;
  unbilledVnd: number;
  unbilledUsd: number;
  pendingPaymentVnd: number;
  pendingPaymentUsd: number;
  recoveredVnd: number;
  recoveredUsd: number;
  internalAbsorbedVnd: number;
  internalAbsorbedUsd: number;

  needsAttentionAlert: boolean;
  alertReasonsVi: string[];
  alertReasonsEn: string[];
}

export interface DisbursementPreset {
  code: string;
  titleVi: string;
  titleEn: string;
  category: DisbursementCategory;
  unit: string;
  defaultCurrency: 'VND' | 'USD';
  defaultVatRate: number;
  defaultPayee: string;
}

export const DISBURSEMENT_PRESETS: DisbursementPreset[] = [
  {
    code: 'CUSTOMS_TAX',
    titleVi: 'Thuế NK / VAT nộp hộ hải quan',
    titleEn: 'Customs Import Duty / VAT Advance',
    category: 'CUSTOMS_TAX_FEE',
    unit: 'tờ khai',
    defaultCurrency: 'VND',
    defaultVatRate: 0,
    defaultPayee: 'Kho bạc Nhà nước / Hải quan',
  },
  {
    code: 'CUSTOMS_FEE',
    titleVi: 'Lệ phí hải quan & mở tờ khai chi hộ',
    titleEn: 'Customs Clearance Fee Advance',
    category: 'CUSTOMS_TAX_FEE',
    unit: 'tờ khai',
    defaultCurrency: 'VND',
    defaultVatRate: 0,
    defaultPayee: 'Chi cục Hải quan',
  },
  {
    code: 'LOLO_PORT',
    titleVi: 'Phí nâng hạ container (LOLO) chi hộ',
    titleEn: 'Container Lift On/Off (LOLO) Advance',
    category: 'PORT_LOLO',
    unit: 'cont',
    defaultCurrency: 'VND',
    defaultVatRate: 8,
    defaultPayee: 'Cảng / Depot',
  },
  {
    code: 'CONT_DEPOSIT',
    titleVi: 'Tiền cược vỏ container tạm thời',
    titleEn: 'Container Security Deposit Advance',
    category: 'PORT_LOLO',
    unit: 'cont',
    defaultCurrency: 'VND',
    defaultVatRate: 0,
    defaultPayee: 'Hãng tàu',
  },
  {
    code: 'DO_BL_FEE',
    titleVi: 'Phí Lệnh giao hàng (D/O) / Telex / Sửa B/L',
    titleEn: 'D/O / Telex Release / B/L Amendment Fee',
    category: 'DO_BL_FEE',
    unit: 'lô',
    defaultCurrency: 'VND',
    defaultVatRate: 8,
    defaultPayee: 'Hãng tàu / Đại lý',
  },
  {
    code: 'INSPECTION',
    titleVi: 'Phí kiểm hóa thực tế / lấy mẫu kiểm dịch',
    titleEn: 'Physical Inspection / Quarantine Advance',
    category: 'INSPECTION',
    unit: 'lô',
    defaultCurrency: 'VND',
    defaultVatRate: 8,
    defaultPayee: 'Đội kiểm hóa / Trung tâm kiểm định',
  },
  {
    code: 'DEM_DET',
    titleVi: 'Phí lưu container / lưu bãi (DEM/DET)',
    titleEn: 'Demurrage / Detention / Storage Advance',
    category: 'DEM_DET_STORAGE',
    unit: 'ngày',
    defaultCurrency: 'VND',
    defaultVatRate: 8,
    defaultPayee: 'Hãng tàu / Bãi cảng',
  },
  {
    code: 'DRIVER_CASH',
    titleVi: 'Tiền mặt ứng tài xế / neo xe / cầu đường',
    titleEn: 'Driver Cash / Detention / Toll Advance',
    category: 'TRUCKING_ADVANCE',
    unit: 'chuyến',
    defaultCurrency: 'VND',
    defaultVatRate: 0,
    defaultPayee: 'Tài xế / Nhà xe',
  },
  {
    code: 'LABOR_CFS',
    titleVi: 'Phí bốc xếp / xe nâng tại kho CFS',
    titleEn: 'CFS Labor / Forklift Handling Advance',
    category: 'LABOR_HANDLING',
    unit: 'lô',
    defaultCurrency: 'VND',
    defaultVatRate: 8,
    defaultPayee: 'Đội bốc xếp / Kho CFS',
  },
];

export const DISBURSEMENT_CATEGORY_LABELS: Record<DisbursementCategory, { vi: string; en: string }> = {
  CUSTOMS_TAX_FEE: { vi: 'Thuế & Lệ phí HQ', en: 'Customs & Tax' },
  PORT_LOLO: { vi: 'Nâng hạ & Cược cont', en: 'Port LOLO & Deposit' },
  DO_BL_FEE: { vi: 'Phí D/O & B/L', en: 'D/O & B/L Fee' },
  INSPECTION: { vi: 'Kiểm hóa & Kiểm dịch', en: 'Inspection' },
  DEM_DET_STORAGE: { vi: 'Lưu cont / Lưu bãi', en: 'DEM/DET & Storage' },
  TRUCKING_ADVANCE: { vi: 'Ứng tài xế & Đường bộ', en: 'Trucking Cash' },
  LABOR_HANDLING: { vi: 'Bốc xếp & Kho CFS', en: 'Labor & CFS' },
  OTHER: { vi: 'Chi hộ khác', en: 'Other Advance' },
};

export const DISBURSEMENT_STATUS_META: Record<
  DisbursementStatus,
  { vi: string; en: string; badgeClass: string; dotClass: string }
> = {
  UNBILLED: {
    vi: 'Chưa xuất D/N',
    en: 'Unbilled',
    badgeClass: 'bg-amber-50 text-amber-800 border-amber-200 dark:bg-amber-950/50 dark:text-amber-300 dark:border-amber-800/70',
    dotClass: 'bg-amber-500',
  },
  BILLED_ON_DEBIT_NOTE: {
    vi: 'Đã lên Debit Note',
    en: 'Billed on D/N',
    badgeClass: 'bg-blue-50 text-blue-700 border-blue-200 dark:bg-blue-950/50 dark:text-blue-300 dark:border-blue-800/70',
    dotClass: 'bg-blue-600',
  },
  RECOVERED: {
    vi: 'Khách đã hoàn ứng',
    en: 'Recovered',
    badgeClass: 'bg-emerald-50 text-emerald-700 border-emerald-200 dark:bg-emerald-950/50 dark:text-emerald-300 dark:border-emerald-800/70',
    dotClass: 'bg-emerald-500',
  },
  OFFSET: {
    vi: 'Đã đối trừ công nợ',
    en: 'Offset',
    badgeClass: 'bg-teal-50 text-teal-700 border-teal-200 dark:bg-teal-950/50 dark:text-teal-300 dark:border-teal-800/70',
    dotClass: 'bg-teal-500',
  },
  INTERNAL_ABSORBED: {
    vi: 'Nội bộ tự chịu',
    en: 'Internal Cost',
    badgeClass: 'bg-slate-100 text-slate-700 border-slate-200 dark:bg-slate-800 dark:text-slate-300 dark:border-slate-700',
    dotClass: 'bg-slate-500',
  },
};
