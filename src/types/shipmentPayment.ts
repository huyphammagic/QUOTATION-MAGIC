export type ShipmentPaymentPurpose =
  | 'FREIGHT_AND_SERVICES'    // Thanh toán tiền cước & dịch vụ báo giá
  | 'DEBIT_NOTE_SETTLEMENT'   // Thanh toán theo Debit Note
  | 'DISBURSEMENT_RECOVERY'   // Hoàn ứng các khoản chi hộ
  | 'BOOKING_DEPOSIT'         // Đặt cọc Booking / Giữ chỗ
  | 'BL_DO_RELEASE_PAYMENT'   // Thanh toán điều kiện thả B/L - Lệnh D/O
  | 'MIXED_SETTLEMENT';       // Thanh toán gộp (Cước + Chi hộ)

export type ShipmentPaymentMethod =
  | 'BANK_TRANSFER'     // Chuyển khoản ngân hàng (UNC)
  | 'VIETQR'            // Quét mã VietQR
  | 'CASH'              // Tiền mặt / Phiếu thu
  | 'LETTER_OF_CREDIT'  // Thư tín dụng (L/C)
  | 'OFFSET'            // Cấn trừ công nợ
  | 'OTHER';            // Phương thức khác

export type ShipmentPaymentStatus =
  | 'CONFIRMED'       // Đã xác nhận tiền vào tài khoản / quỹ
  | 'PENDING_VERIFY'  // Khách mới gửi UNC, chờ kế toán đối chiếu sao kê
  | 'REVERSED';       // Đã hủy / hoàn trả / điều chỉnh giảm

export interface ShipmentPaymentAuditEntry {
  at: string;
  by: string;
  action: 'CREATED' | 'UPDATED' | 'VERIFIED' | 'REVERSED' | 'DELETED';
  detail: string;
}

export interface ShipmentPaymentRecord {
  id: string;
  schemaVersion: number;
  companyId: string;
  shipmentId: string;
  shipmentNumber: string;
  quotationId?: string;
  quotationNumber?: string;
  customerId: string;
  customerName: string;

  // Payment details
  title: string;
  purpose: ShipmentPaymentPurpose;
  paymentMethod: ShipmentPaymentMethod;
  status: ShipmentPaymentStatus;

  amount: number;
  currency: 'VND' | 'USD';
  exchangeRate: number;
  amountVndEquivalent: number;
  amountUsdEquivalent: number;

  paymentDate: string;          // YYYY-MM-DD
  bankAccountName: string;      // e.g. Vietcombank - CN Tân Bình
  transactionRef: string;       // Số UNC / Mã FT / Số phiếu thu
  payerName?: string;           // Tên người/đơn vị chuyển tiền
  receivedBy: string;           // Kế toán / Sales xác nhận
  attachmentNote?: string;      // Ghi chú ảnh UNC / link chứng từ
  notes?: string;

  // 2-way linkage
  debitNoteId?: string;
  debitNoteNumber?: string;
  allocatedDisbursementIds?: string[];
  linkedQuotationPaymentReceiptId?: string;

  // Audit & Soft delete
  auditTrail: ShipmentPaymentAuditEntry[];
  createdBy: string;
  createdAt: string;
  updatedAt: string;
  _deleted?: boolean;
}

export type ReleaseGateStatus =
  | 'READY_TO_RELEASE'  // Đã thu đủ 100% (hoặc dư), an toàn thả B/L - D/O
  | 'PARTIAL_HOLD'      // Đã thu một phần, còn số dư cần thu trước khi thả/giao
  | 'UNPAID_HOLD'       // Chưa ghi nhận khoản thanh toán nào
  | 'NO_RECEIVABLE';    // Chưa có giá trị phải thu (chưa có báo giá / D/N / chi hộ)

export interface ShipmentPaymentSummary {
  totalPaymentsCount: number;
  confirmedCount: number;
  pendingVerifyCount: number;

  freightReceivableVnd: number;
  freightReceivableUsd: number;
  disbursementReceivableVnd: number;
  disbursementReceivableUsd: number;
  totalReceivableVnd: number;
  totalReceivableUsd: number;

  totalPaidVnd: number;
  totalPaidUsd: number;
  pendingVerifyVnd: number;
  pendingVerifyUsd: number;
  outstandingBalanceVnd: number;
  outstandingBalanceUsd: number;
  collectionRatePercent: number;

  releaseGateStatus: ReleaseGateStatus;
  needsPaymentAlert: boolean;
  alertReasonsVi: string[];
  alertReasonsEn: string[];
}

export interface ShipmentPaymentPreset {
  key: string;
  titleVi: string;
  titleEn: string;
  purpose: ShipmentPaymentPurpose;
  defaultMethod: ShipmentPaymentMethod;
}

export const SHIPMENT_PAYMENT_PRESETS: ShipmentPaymentPreset[] = [
  {
    key: 'DEPOSIT',
    titleVi: 'Khách đặt cọc Booking lô hàng',
    titleEn: 'Customer Booking Deposit',
    purpose: 'BOOKING_DEPOSIT',
    defaultMethod: 'BANK_TRANSFER',
  },
  {
    key: 'ADVANCE_DISB',
    titleVi: 'Khách tạm ứng tiền thuế & chi phí chi hộ',
    titleEn: 'Customer Advance for Taxes & Disbursements',
    purpose: 'DISBURSEMENT_RECOVERY',
    defaultMethod: 'BANK_TRANSFER',
  },
  {
    key: 'BL_RELEASE',
    titleVi: 'Thanh toán cước trước khi thả B/L – Lệnh D/O',
    titleEn: 'Freight Payment for B/L & D/O Release',
    purpose: 'BL_DO_RELEASE_PAYMENT',
    defaultMethod: 'BANK_TRANSFER',
  },
  {
    key: 'DN_SETTLE',
    titleVi: 'Thanh toán theo Giấy báo nợ (Debit Note)',
    titleEn: 'Debit Note Settlement',
    purpose: 'DEBIT_NOTE_SETTLEMENT',
    defaultMethod: 'VIETQR',
  },
  {
    key: 'FINAL_BALANCE',
    titleVi: 'Tất toán phần công nợ còn lại của lô hàng',
    titleEn: 'Final Remaining Balance Settlement',
    purpose: 'MIXED_SETTLEMENT',
    defaultMethod: 'BANK_TRANSFER',
  },
  {
    key: 'CASH_RECEIPT',
    titleVi: 'Thu tiền mặt trực tiếp tại văn phòng / hiện trường',
    titleEn: 'Direct Cash Receipt',
    purpose: 'FREIGHT_AND_SERVICES',
    defaultMethod: 'CASH',
  },
];

export const PAYMENT_PURPOSE_LABELS: Record<ShipmentPaymentPurpose, { vi: string; en: string }> = {
  FREIGHT_AND_SERVICES: { vi: 'Cước & Dịch vụ', en: 'Freight & Services' },
  DEBIT_NOTE_SETTLEMENT: { vi: 'Theo Debit Note', en: 'Per Debit Note' },
  DISBURSEMENT_RECOVERY: { vi: 'Hoàn ứng Chi hộ', en: 'Disbursement Recovery' },
  BOOKING_DEPOSIT: { vi: 'Đặt cọc Booking', en: 'Booking Deposit' },
  BL_DO_RELEASE_PAYMENT: { vi: 'Điều kiện thả B/L - D/O', en: 'B/L & D/O Release' },
  MIXED_SETTLEMENT: { vi: 'Gộp Cước + Chi hộ', en: 'Freight + Advances' },
};

export const PAYMENT_METHOD_LABELS: Record<ShipmentPaymentMethod, { vi: string; en: string }> = {
  BANK_TRANSFER: { vi: 'Chuyển khoản (UNC)', en: 'Bank Transfer' },
  VIETQR: { vi: 'VietQR nhanh', en: 'VietQR' },
  CASH: { vi: 'Tiền mặt', en: 'Cash' },
  LETTER_OF_CREDIT: { vi: 'Thư tín dụng (L/C)', en: 'L/C' },
  OFFSET: { vi: 'Đối trừ công nợ', en: 'Offset' },
  OTHER: { vi: 'Khác', en: 'Other' },
};

export const PAYMENT_RECORD_STATUS_META: Record<
  ShipmentPaymentStatus,
  { vi: string; en: string; badgeClass: string; dotClass: string }
> = {
  CONFIRMED: {
    vi: 'Đã vào tài khoản',
    en: 'Confirmed',
    badgeClass: 'bg-emerald-50 text-emerald-700 border-emerald-200 dark:bg-emerald-950/50 dark:text-emerald-300 dark:border-emerald-800/70',
    dotClass: 'bg-emerald-500',
  },
  PENDING_VERIFY: {
    vi: 'Chờ kiểm tra sao kê',
    en: 'Pending Verify',
    badgeClass: 'bg-amber-50 text-amber-800 border-amber-200 dark:bg-amber-950/50 dark:text-amber-300 dark:border-amber-800/70',
    dotClass: 'bg-amber-500',
  },
  REVERSED: {
    vi: 'Đã hủy / Điều chỉnh',
    en: 'Reversed',
    badgeClass: 'bg-slate-100 text-slate-600 border-slate-200 dark:bg-slate-800 dark:text-slate-400 dark:border-slate-700',
    dotClass: 'bg-slate-400',
  },
};
