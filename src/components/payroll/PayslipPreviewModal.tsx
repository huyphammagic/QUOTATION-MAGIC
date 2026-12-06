import React, { useMemo, useState } from 'react';
import {
  Building2,
  Check,
  CheckCircle2,
  Copy,
  Download,
  Mail,
  Printer,
  QrCode,
  Receipt,
  User,
  X,
} from 'lucide-react';
import { CompanyProfile } from '../../types/logistics';
import {
  EMPLOYEE_DEPARTMENT_META,
  PAYROLL_PERIOD_META,
  PayrollPayslipEntry,
  PayrollRunRecord,
} from '../../types/payroll';
import { generateVietQrUrl } from '../../services/debitNote/debitNoteService';
import { formatNumberVND } from '../../utils/formatters';
import { exportPayslipPdf } from '../../utils/exportPayrollReport';

export interface PayslipPreviewModalProps {
  isOpen: boolean;
  onClose: () => void;
  run: PayrollRunRecord | null;
  entry: PayrollPayslipEntry | null;
  companyProfile?: CompanyProfile;
  onMarkPaid?: (entryId: string) => void;
  onRecordSentChannel?: (
    entryId: string,
    channel: 'PDF_DOWNLOAD' | 'ZALO_COPY' | 'EMAIL'
  ) => void;
  activeLanguage?: 'vi' | 'en';
}

export function buildZaloPayslipMessage(
  run: PayrollRunRecord,
  entry: PayrollPayslipEntry,
  companyProfile?: CompanyProfile
): string {
  const companyName = companyProfile?.shortName || companyProfile?.name || 'Công ty Logistics';
  const lines = [
    `[PHIẾU LƯƠNG ${run.periodLabel.toUpperCase()}] - ${companyName}`,
    `Nhân sự: ${entry.fullName} (${entry.employeeCode}) - ${EMPLOYEE_DEPARTMENT_META[entry.department]?.vi || entry.department}`,
    `Ngày công: ${entry.actualWorkUnits}/${entry.standardWorkUnits} công${entry.overtimeHours > 0 ? ` | OT: ${entry.overtimeHours}h` : ''}`,
    `--------------------------------`,
    `+ Lương ngày công: ${formatNumberVND(entry.baseSalaryProrated)} đ`,
    `+ Phụ cấp (Cơm/ĐT/Xăng): ${formatNumberVND(entry.mealAllowance + entry.phoneAllowance + entry.fuelAllowance)} đ`,
  ];

  if (entry.overtimePay > 0) {
    lines.push(`+ Làm thêm giờ (OT): ${formatNumberVND(entry.overtimePay)} đ`);
  }
  if (entry.salesCommissionPay > 0) {
    lines.push(
      `+ Hoa hồng Sales (${entry.quotesWonCount} deal): ${formatNumberVND(entry.salesCommissionPay)} đ`
    );
  }
  if (entry.shipmentBonusPay > 0) {
    lines.push(
      `+ Thưởng lô hàng OPS (${entry.shipmentsHandledCount} lô): ${formatNumberVND(entry.shipmentBonusPay)} đ`
    );
  }
  if (entry.otherBonusPay > 0) {
    lines.push(`+ Thưởng khác: ${formatNumberVND(entry.otherBonusPay)} đ`);
  }
  lines.push(`= Tổng Thu Nhập (Gross): ${formatNumberVND(entry.grossSalary)} đ`);

  if (entry.totalDeductions > 0) {
    lines.push(`- Khấu trừ (BHXH 10.5% / TNCN / Tạm ứng): -${formatNumberVND(entry.totalDeductions)} đ`);
  }
  lines.push(`= Lương Thực Lĩnh (Net): ${formatNumberVND(entry.netSalary)} đ`);

  if (entry.personalReimbursementPay > 0) {
    lines.push(
      `+ Hoàn ứng chi phí TK Cá nhân (${entry.includedDisbursementIds?.length || 0} khoản): ${formatNumberVND(entry.personalReimbursementPay)} đ`
    );
  }

  lines.push(`--------------------------------`);
  lines.push(`=> TỔNG THỰC CHUYỂN: ${formatNumberVND(entry.netTransferAmount)} VND`);
  if (entry.bankAccountNo) {
    lines.push(
      `Tài khoản nhận: ${entry.bankName || entry.bankId || ''} - ${entry.bankAccountNo}`
    );
  }
  lines.push(
    `Trạng thái: ${entry.paymentStatus === 'PAID' ? `Đã chi trả (${entry.paidAt || ''})` : 'Chờ chuyển khoản'}`
  );
  lines.push(`(Mã phiếu: ${entry.payslipCode})`);
  return lines.join('\n');
}

export const PayslipPreviewModal: React.FC<PayslipPreviewModalProps> = ({
  isOpen,
  onClose,
  run,
  entry,
  companyProfile,
  onMarkPaid,
  onRecordSentChannel,
  activeLanguage = 'vi',
}) => {
  const [isExporting, setIsExporting] = useState(false);
  const [copiedSuccess, setCopiedSuccess] = useState(false);
  const [qrLoadError, setQrLoadError] = useState(false);

  const vietQrUrl = useMemo(() => {
    if (!run || !entry || !entry.bankId || !entry.bankAccountNo || entry.netTransferAmount <= 0) {
      return '';
    }
    return generateVietQrUrl(
      entry.bankId,
      entry.bankAccountNo,
      entry.netTransferAmount,
      `Luong ${run.runCode} ${entry.employeeCode}`,
      entry.bankAccountHolder || entry.fullName
    );
  }, [run, entry]);

  const mailtoHref = useMemo(() => {
    if (!run || !entry) return '#';
    const subject = encodeURIComponent(
      `[Phiếu Lương ${run.periodLabel}] ${entry.fullName} (${entry.employeeCode})`
    );
    const body = encodeURIComponent(buildZaloPayslipMessage(run, entry, companyProfile));
    return `mailto:${entry.email || ''}?subject=${subject}&body=${body}`;
  }, [run, entry, companyProfile]);

  if (!isOpen || !run || !entry) return null;

  const isVi = activeLanguage === 'vi';
  const deptLabel = EMPLOYEE_DEPARTMENT_META[entry.department]?.vi || entry.department;
  const periodMeta = PAYROLL_PERIOD_META[run.periodType];

  const handleDownloadPdf = async () => {
    setIsExporting(true);
    try {
      await exportPayslipPdf({ run, entry, companyProfile });
      onRecordSentChannel?.(entry.id, 'PDF_DOWNLOAD');
    } finally {
      setIsExporting(false);
    }
  };

  const handleCopyZalo = async () => {
    const text = buildZaloPayslipMessage(run, entry, companyProfile);
    try {
      await navigator.clipboard.writeText(text);
      setCopiedSuccess(true);
      onRecordSentChannel?.(entry.id, 'ZALO_COPY');
      setTimeout(() => setCopiedSuccess(false), 2400);
    } catch {
      // Clipboard fallback via hidden textarea
      const ta = document.createElement('textarea');
      ta.value = text;
      ta.style.position = 'fixed';
      ta.style.opacity = '0';
      document.body.appendChild(ta);
      ta.select();
      document.execCommand('copy');
      document.body.removeChild(ta);
      setCopiedSuccess(true);
      onRecordSentChannel?.(entry.id, 'ZALO_COPY');
      setTimeout(() => setCopiedSuccess(false), 2400);
    }
  };

  return (
    <div className="fixed inset-0 z-[70] flex items-center justify-center bg-slate-950/75 backdrop-blur-xs p-3 sm:p-5 overflow-y-auto print:bg-white print:p-0">
      <div className="relative w-full max-w-4xl bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 shadow-2xl overflow-hidden flex flex-col max-h-[94vh] print:max-h-none print:shadow-none print:border-0">
        {/* Top Action Toolbar (Hidden in print) */}
        <div className="flex flex-wrap items-center justify-between gap-2 px-5 py-3.5 bg-slate-900 text-white border-b border-slate-800 shrink-0 print:hidden">
          <div className="flex items-center gap-2.5 min-w-0">
            <Receipt className="w-5 h-5 text-emerald-400 shrink-0" />
            <div className="min-w-0">
              <div className="text-sm font-bold truncate">
                {isVi ? 'Phiếu Lương Điện Tử (E-Payslip A4)' : 'Electronic Payslip (A4)'}
              </div>
              <div className="text-[11px] text-slate-400 truncate">
                {entry.payslipCode} • {entry.fullName}
              </div>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={handleCopyZalo}
              className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold transition-colors cursor-pointer ${
                copiedSuccess
                  ? 'bg-emerald-600 text-white'
                  : 'bg-slate-800 hover:bg-slate-700 text-slate-100 border border-slate-700'
              }`}
            >
              {copiedSuccess ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
              <span>{copiedSuccess ? 'Đã sao chép gửi Zalo!' : 'Copy gửi Zalo / Chat'}</span>
            </button>

            <a
              href={mailtoHref}
              onClick={() => onRecordSentChannel?.(entry.id, 'EMAIL')}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold bg-slate-800 hover:bg-slate-700 text-slate-100 border border-slate-700 transition-colors"
            >
              <Mail className="w-3.5 h-3.5 text-sky-400" />
              <span>{isVi ? 'Gửi Email' : 'Send Email'}</span>
            </a>

            <button
              type="button"
              onClick={() => window.print()}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold bg-slate-800 hover:bg-slate-700 text-slate-100 border border-slate-700 transition-colors cursor-pointer"
            >
              <Printer className="w-3.5 h-3.5" />
              <span>{isVi ? 'In A4' : 'Print'}</span>
            </button>

            <button
              type="button"
              onClick={handleDownloadPdf}
              disabled={isExporting}
              className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg text-xs font-semibold bg-blue-600 hover:bg-blue-500 disabled:opacity-60 text-white transition-colors cursor-pointer"
            >
              <Download className="w-3.5 h-3.5" />
              <span>{isExporting ? 'Đang xuất PDF...' : 'Tải PDF Unicode'}</span>
            </button>

            {entry.paymentStatus !== 'PAID' && onMarkPaid && (
              <button
                type="button"
                onClick={() => onMarkPaid(entry.id)}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold bg-emerald-600 hover:bg-emerald-500 text-white transition-colors cursor-pointer"
              >
                <CheckCircle2 className="w-3.5 h-3.5" />
                <span>{isVi ? 'Xác nhận đã trả' : 'Mark Paid'}</span>
              </button>
            )}

            <button
              type="button"
              onClick={onClose}
              className="p-1.5 rounded-lg text-slate-400 hover:text-white hover:bg-slate-800 transition-colors cursor-pointer"
              aria-label="Đóng"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        {/* Scrollable A4 Sheet Content */}
        <div className="flex-1 overflow-y-auto p-5 sm:p-8 bg-slate-100 dark:bg-slate-950/60 print:bg-white print:p-0">
          <div className="mx-auto bg-white text-slate-900 rounded-xl border border-slate-200 shadow-sm p-6 sm:p-8 space-y-5 print:border-0 print:shadow-none">
            {/* Top Maritime Bar */}
            <div className="h-1.5 w-full bg-slate-900 rounded-full" />

            {/* Company Header + Payslip Badge */}
            <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-4 pb-4 border-b border-slate-200">
              <div className="flex items-start gap-3">
                {companyProfile?.logoUrl ? (
                  <img
                    src={companyProfile.logoUrl}
                    alt={companyProfile.name}
                    className="w-12 h-12 rounded-lg object-contain border border-slate-200 p-1 bg-white shrink-0"
                  />
                ) : (
                  <div className="w-12 h-12 rounded-lg bg-slate-100 border border-slate-200 flex items-center justify-center shrink-0">
                    <Building2 className="w-6 h-6 text-slate-600" />
                  </div>
                )}
                <div>
                  <h2 className="text-base font-bold text-slate-900">
                    {companyProfile?.name || 'CÔNG TY TNHH GIAO NHẬN VẬN TẢI LOGISTICS'}
                  </h2>
                  {companyProfile?.englishName && (
                    <p className="text-xs italic text-slate-500">{companyProfile.englishName}</p>
                  )}
                  <p className="text-xs text-slate-600 mt-1">
                    {companyProfile?.address || 'TP. Hồ Chí Minh, Việt Nam'}
                  </p>
                  <p className="text-xs text-slate-500">
                    MST: {companyProfile?.taxId || '—'} • ĐT: {companyProfile?.phone || '—'} • Email:{' '}
                    {companyProfile?.email || '—'}
                  </p>
                </div>
              </div>

              <div className="sm:w-64 rounded-xl bg-slate-50 border border-slate-200 p-3.5 text-left sm:text-right shrink-0">
                <div className="text-xs font-bold tracking-wider uppercase text-blue-900">
                  PHIẾU LƯƠNG / PAYSLIP
                </div>
                <div className="text-xs font-mono text-slate-600 mt-1">{entry.payslipCode}</div>
                <div className="text-xs font-semibold text-slate-800 mt-1">
                  {periodMeta?.vi}: {run.periodLabel}
                </div>
                <div className="text-[11px] text-slate-500 tabular-nums">
                  {run.periodStart} → {run.periodEnd}
                </div>
              </div>
            </div>

            {/* Employee Metadata Card */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 rounded-xl bg-slate-50 border border-slate-200 p-4">
              <div className="space-y-1.5 text-xs">
                <div className="flex items-center gap-1.5 font-bold text-slate-900 text-sm">
                  <User className="w-4 h-4 text-blue-700" />
                  <span>{entry.fullName}</span>
                  <span className="text-xs font-mono text-slate-500">({entry.employeeCode})</span>
                </div>
                <div className="text-slate-600">
                  Bộ phận: <span className="font-semibold text-slate-800">{deptLabel}</span> •{' '}
                  {entry.jobTitle}
                </div>
                <div className="text-slate-600">
                  Ngân hàng nhận:{' '}
                  <span className="font-semibold text-slate-800">
                    {entry.bankName || entry.bankId || 'Chưa cập nhật'}
                  </span>{' '}
                  • STK: <span className="font-mono font-semibold">{entry.bankAccountNo || '—'}</span>
                </div>
              </div>

              <div className="space-y-1.5 text-xs sm:text-right tabular-nums">
                <div className="text-slate-600">
                  Ngày công thực tế:{' '}
                  <span className="font-bold text-slate-900">
                    {entry.actualWorkUnits} / {entry.standardWorkUnits} công
                  </span>{' '}
                  {entry.overtimeHours > 0 && (
                    <span className="text-blue-700 font-semibold">(+{entry.overtimeHours}h OT)</span>
                  )}
                </div>
                <div className="text-slate-600">
                  Lương cơ bản tháng:{' '}
                  <span className="font-semibold text-slate-900">
                    {formatNumberVND(entry.baseSalaryMonthly)} đ
                  </span>
                </div>
                <div className="text-slate-600">
                  Hiệu suất ghi nhận:{' '}
                  <span className="font-semibold text-slate-900">
                    {entry.quotesWonCount} deal Sales • {entry.shipmentsHandledCount} lô OPS
                  </span>
                </div>
              </div>
            </div>

            {/* 2-Column Earnings vs Deductions */}
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              {/* Earnings Table */}
              <div className="rounded-xl border border-slate-200 overflow-hidden">
                <div className="px-3.5 py-2.5 bg-slate-900 text-white text-xs font-bold uppercase tracking-wide flex justify-between">
                  <span>I. Các khoản thu nhập</span>
                  <span>VND</span>
                </div>
                <div className="divide-y divide-slate-100 text-xs">
                  {[
                    {
                      label: `Lương theo ngày công (${entry.actualWorkUnits}/${entry.standardWorkUnits})`,
                      val: entry.baseSalaryProrated,
                    },
                    { label: 'Phụ cấp cơm trưa', val: entry.mealAllowance },
                    { label: 'Phụ cấp điện thoại', val: entry.phoneAllowance },
                    { label: 'Phụ cấp xăng xe / đi cảng', val: entry.fuelAllowance },
                    {
                      label: `Lương làm thêm giờ (${entry.overtimeHours}h OT)`,
                      val: entry.overtimePay,
                    },
                    {
                      label: `Hoa hồng doanh số (${entry.quotesWonCount} deal • ${entry.commissionRatePercent}%)`,
                      val: entry.salesCommissionPay,
                    },
                    {
                      label: `Thưởng hoàn thành lô hàng (${entry.shipmentsHandledCount} lô)`,
                      val: entry.shipmentBonusPay,
                    },
                    { label: 'Thưởng KPI / Thưởng khác', val: entry.otherBonusPay },
                  ].map((row) => (
                    <div key={row.label} className="flex items-center justify-between px-3.5 py-2">
                      <span className="text-slate-600">{row.label}</span>
                      <span className="font-semibold text-slate-900 tabular-nums">
                        {formatNumberVND(row.val)} đ
                      </span>
                    </div>
                  ))}
                  <div className="flex items-center justify-between px-3.5 py-2.5 bg-blue-50 font-bold text-blue-900">
                    <span>TỔNG THU NHẬP (GROSS)</span>
                    <span className="tabular-nums">{formatNumberVND(entry.grossSalary)} đ</span>
                  </div>
                </div>
              </div>

              {/* Deductions & Net Breakdown */}
              <div className="flex flex-col justify-between gap-4">
                <div className="rounded-xl border border-slate-200 overflow-hidden">
                  <div className="px-3.5 py-2.5 bg-slate-700 text-white text-xs font-bold uppercase tracking-wide flex justify-between">
                    <span>II. Các khoản khấu trừ</span>
                    <span>VND</span>
                  </div>
                  <div className="divide-y divide-slate-100 text-xs">
                    {[
                      {
                        label: 'BHXH (8%) + BHYT (1.5%) + BHTN (1%)',
                        val: entry.socialInsuranceEmployee,
                      },
                      {
                        label: `Thuế TNCN (${entry.applyPitTax ? `${entry.dependentsCount} NPT` : 'Miễn/Chưa áp'})`,
                        val: entry.personalIncomeTax,
                      },
                      { label: 'Trừ tạm ứng lương giữa kỳ', val: entry.salaryAdvanceDeduction },
                      { label: 'Khấu trừ / Phạt khác', val: entry.otherDeduction },
                    ].map((row) => (
                      <div key={row.label} className="flex items-center justify-between px-3.5 py-2">
                        <span className="text-slate-600">{row.label}</span>
                        <span className="font-semibold text-rose-700 tabular-nums">
                          -{formatNumberVND(row.val)} đ
                        </span>
                      </div>
                    ))}
                    <div className="flex items-center justify-between px-3.5 py-2.5 bg-rose-50 font-bold text-rose-800">
                      <span>TỔNG KHẤU TRỪ</span>
                      <span className="tabular-nums">-{formatNumberVND(entry.totalDeductions)} đ</span>
                    </div>
                  </div>
                </div>

                {/* Settlement + Personal Reimbursement */}
                <div className="rounded-xl border border-emerald-200 bg-emerald-50/70 p-4 space-y-2 text-xs">
                  <div className="flex items-center justify-between text-slate-700">
                    <span>Lương thực lĩnh (Net Salary = Gross - Khấu trừ):</span>
                    <span className="font-bold text-slate-900 tabular-nums">
                      {formatNumberVND(entry.netSalary)} đ
                    </span>
                  </div>
                  <div className="flex items-center justify-between text-amber-800">
                    <span>
                      (+) Hoàn ứng TK Cá nhân ({entry.includedDisbursementIds?.length || 0} khoản - Không tính thuế):
                    </span>
                    <span className="font-bold tabular-nums">
                      +{formatNumberVND(entry.personalReimbursementPay)} đ
                    </span>
                  </div>
                  <div className="pt-2 border-t border-emerald-200 flex items-center justify-between">
                    <span className="font-bold text-emerald-950 uppercase">
                      Tổng thực chuyển khoản:
                    </span>
                    <span className="text-lg font-extrabold text-emerald-800 tabular-nums">
                      {formatNumberVND(entry.netTransferAmount)} VND
                    </span>
                  </div>
                  <div className="text-[11px] italic text-slate-600">
                    Bằng chữ: {entry.netTransferInWordsVi}
                  </div>
                </div>
              </div>
            </div>

            {/* Commission Breakdown + Dynamic VietQR */}
            <div className="grid grid-cols-1 md:grid-cols-3 gap-4 items-stretch">
              <div className="md:col-span-2 rounded-xl border border-slate-200 p-3.5 space-y-2">
                <div className="text-xs font-bold text-slate-800">
                  Chi tiết Deal / Lô hàng & Ghi chú kỳ lương
                </div>
                {entry.commissionBreakdown && entry.commissionBreakdown.length > 0 ? (
                  <div className="max-h-28 overflow-y-auto space-y-1 text-[11px]">
                    {entry.commissionBreakdown.map((c, idx) => (
                      <div
                        key={`${c.refNumber}-${idx}`}
                        className="flex items-center justify-between text-slate-600 border-b border-slate-100 pb-1 last:border-0"
                      >
                        <span className="truncate pr-2">
                          <span className="font-mono font-semibold text-slate-800">
                            {c.refNumber}
                          </span>{' '}
                          • {c.customerName}
                        </span>
                        <span className="font-semibold text-emerald-700 tabular-nums shrink-0">
                          +{formatNumberVND(c.commissionAmountVnd)} đ
                        </span>
                      </div>
                    ))}
                  </div>
                ) : (
                  <p className="text-xs text-slate-500">
                    Không phát sinh hoa hồng / thưởng lô hàng tự động trong kỳ này.
                  </p>
                )}
                {entry.notes && (
                  <div className="text-xs text-slate-700 bg-slate-50 rounded-lg px-2.5 py-1.5 border border-slate-200">
                    Ghi chú: {entry.notes}
                  </div>
                )}
                {entry.paymentStatus === 'PAID' && (
                  <div className="text-xs font-semibold text-emerald-700">
                    Đã chi trả ngày {entry.paidAt || '—'}
                    {entry.paymentRef ? ` • Mã UNC: ${entry.paymentRef}` : ''}
                    {entry.paidFromCompanyAccount ? ` • Từ: ${entry.paidFromCompanyAccount}` : ''}
                  </div>
                )}
              </div>

              <div className="rounded-xl border border-slate-200 bg-slate-50 p-3 flex flex-col items-center justify-center text-center">
                {vietQrUrl && !qrLoadError ? (
                  <>
                    <img
                      src={vietQrUrl}
                      alt="VietQR Chi Lương"
                      onError={() => setQrLoadError(true)}
                      className="w-28 h-28 object-contain rounded-lg bg-white border border-slate-200 p-1"
                    />
                    <span className="text-[11px] font-semibold text-slate-700 mt-1.5">
                      Quét VietQR trả lương nhanh
                    </span>
                    <span className="text-[10px] text-slate-500 font-mono">
                      {entry.bankId} • {entry.bankAccountNo}
                    </span>
                  </>
                ) : (
                  <div className="py-4 text-slate-400 flex flex-col items-center gap-1.5">
                    <QrCode className="w-8 h-8" />
                    <span className="text-[11px] text-slate-500">
                      Cập nhật Mã ngân hàng & STK để hiển thị VietQR
                    </span>
                  </div>
                )}
              </div>
            </div>

            {/* 4-Column Signature Row */}
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-4 pt-4 border-t border-slate-200 text-center text-xs">
              <div>
                <div className="font-bold text-slate-900">NGƯỜI LẬP BIỂU</div>
                <div className="text-[11px] italic text-slate-500">(HR / C&B)</div>
                <div className="mt-8 font-semibold text-slate-700">{run.createdBy || '—'}</div>
              </div>
              <div>
                <div className="font-bold text-slate-900">KẾ TOÁN TRƯỞNG</div>
                <div className="text-[11px] italic text-slate-500">(Kiểm soát chi)</div>
                <div className="mt-8 text-slate-400">(Ký, ghi rõ họ tên)</div>
              </div>
              <div>
                <div className="font-bold text-slate-900">BAN GIÁM ĐỐC</div>
                <div className="text-[11px] italic text-slate-500">(Phê duyệt)</div>
                <div className="mt-8 font-semibold text-slate-700">
                  {run.approvedBy || '(Ký, đóng dấu)'}
                </div>
              </div>
              <div>
                <div className="font-bold text-slate-900">NHÂN VIÊN NHẬN</div>
                <div className="text-[11px] italic text-slate-500">(Xác nhận đủ)</div>
                <div className="mt-8 font-semibold text-slate-700">{entry.fullName}</div>
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
