import React, { useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  ArrowRight,
  Building2,
  Check,
  CheckCircle2,
  CreditCard,
  Edit3,
  ExternalLink,
  FileCheck2,
  History,
  Lock,
  Plus,
  Receipt,
  RotateCcw,
  Search,
  ShieldCheck,
  Sparkles,
  Trash2,
  Unlock,
  X,
} from 'lucide-react';
import { CompanyProfile, QuoteData } from '../../types/logistics';
import { ShipmentRecord } from '../../types/shipment';
import { DebitNoteRecord } from '../../types/debitNote';
import { ShipmentDisbursementRecord } from '../../types/shipmentDisbursement';
import {
  PAYMENT_METHOD_LABELS,
  PAYMENT_PURPOSE_LABELS,
  PAYMENT_RECORD_STATUS_META,
  ReleaseGateStatus,
  SHIPMENT_PAYMENT_PRESETS,
  ShipmentPaymentMethod,
  ShipmentPaymentPreset,
  ShipmentPaymentPurpose,
  ShipmentPaymentRecord,
  ShipmentPaymentStatus,
} from '../../types/shipmentPayment';
import { ShipmentPaymentService, calculatePaymentEquivalents } from '../../services/shipment/shipmentPaymentService';
import { ShipmentDisbursementService } from '../../services/shipment/shipmentDisbursementService';
import { DebitNoteService } from '../../services/debitNote/debitNoteService';

interface ShipmentPaymentsPanelProps {
  shipment: ShipmentRecord;
  linkedQuote?: QuoteData | null;
  companyProfile?: CompanyProfile;
  currentUser?: { uid: string; displayName?: string; email?: string };
  activeLanguage?: 'vi' | 'en';
  onOpenDebitNote?: (quote: QuoteData) => void;
  onOpenPaymentHub?: (quoteId: string) => void;
  onPaymentsChanged?: () => void;
}

type StatusFilter = 'ALL' | ShipmentPaymentStatus;

const RELEASE_GATE_META: Record<
  ReleaseGateStatus,
  { vi: string; en: string; descVi: string; descEn: string; className: string; icon: 'unlock' | 'lock' | 'neutral' }
> = {
  READY_TO_RELEASE: {
    vi: 'Đủ ĐK Thả B/L – D/O',
    en: 'Ready to Release',
    descVi: 'Khách đã thanh toán đủ công nợ lô hàng.',
    descEn: 'Customer balance settled.',
    className:
      'bg-emerald-50/80 dark:bg-emerald-950/30 border-emerald-200 dark:border-emerald-800/70 text-emerald-800 dark:text-emerald-200',
    icon: 'unlock',
  },
  PARTIAL_HOLD: {
    vi: 'Thu 1 Phần – Giữ B/L',
    en: 'Partial Paid – Hold',
    descVi: 'Đã thu một phần, còn số dư cần thu trước khi thả lệnh.',
    descEn: 'Partial payment received; remaining balance pending.',
    className:
      'bg-amber-50/80 dark:bg-amber-950/30 border-amber-200 dark:border-amber-800/70 text-amber-800 dark:text-amber-200',
    icon: 'lock',
  },
  UNPAID_HOLD: {
    vi: 'Chưa Thu – Chặn Thả Hàng',
    en: 'Unpaid – Hold B/L',
    descVi: 'Chưa ghi nhận khoản thanh toán nào xác nhận vào TK.',
    descEn: 'No confirmed payment recorded yet.',
    className:
      'bg-rose-50/80 dark:bg-rose-950/30 border-rose-200 dark:border-rose-800/70 text-rose-800 dark:text-rose-200',
    icon: 'lock',
  },
  NO_RECEIVABLE: {
    vi: 'Chưa Phát Sinh Phải Thu',
    en: 'No Receivable Yet',
    descVi: 'Chưa có báo giá, Debit Note hay chi hộ cho lô hàng này.',
    descEn: 'No quote, Debit Note, or disbursement balance yet.',
    className:
      'bg-slate-50/80 dark:bg-slate-800/50 border-slate-200 dark:border-slate-800 text-slate-700 dark:text-slate-300',
    icon: 'neutral',
  },
};

export const ShipmentPaymentsPanel: React.FC<ShipmentPaymentsPanelProps> = ({
  shipment,
  linkedQuote,
  companyProfile,
  currentUser = { uid: 'user_operator', displayName: 'Kế toán / Sales' },
  activeLanguage = 'vi',
  onOpenDebitNote,
  onOpenPaymentHub,
  onPaymentsChanged,
}) => {
  const actorName = currentUser.displayName || currentUser.email || 'Kế toán / Sales';
  const defaultExchangeRate =
    shipment.quotationSnapshot?.exchangeRate || linkedQuote?.exchangeRate || 25400;
  const defaultBankName = companyProfile?.bankName
    ? `${companyProfile.bankName}${companyProfile.bankAccountNo ? ` (${companyProfile.bankAccountNo})` : ''}`
    : 'Vietcombank - TK Công ty';

  const [payments, setPayments] = useState<ShipmentPaymentRecord[]>(() =>
    ShipmentPaymentService.getPaymentsForShipment(shipment.id)
  );
  const [disbursements, setDisbursements] = useState<ShipmentDisbursementRecord[]>(() =>
    ShipmentDisbursementService.getDisbursementsForShipment(shipment.id)
  );
  const [debitNotesForContext, setDebitNotesForContext] = useState<DebitNoteRecord[]>(() =>
    DebitNoteService.getDebitNotesForShipment(shipment.id, shipment.quotationId)
  );

  // Filters
  const [statusFilter, setStatusFilter] = useState<StatusFilter>('ALL');
  const [searchTerm, setSearchTerm] = useState('');

  // Form state
  const [isFormOpen, setIsFormOpen] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [title, setTitle] = useState('');
  const [purpose, setPurpose] = useState<ShipmentPaymentPurpose>('FREIGHT_AND_SERVICES');
  const [paymentMethod, setPaymentMethod] = useState<ShipmentPaymentMethod>('BANK_TRANSFER');
  const [status, setStatus] = useState<ShipmentPaymentStatus>('CONFIRMED');
  const [currency, setCurrency] = useState<'VND' | 'USD'>('VND');
  const [amount, setAmount] = useState<number>(0);
  const [exchangeRate, setExchangeRate] = useState<number>(defaultExchangeRate);
  const [paymentDate, setPaymentDate] = useState<string>(
    new Date().toISOString().split('T')[0]
  );
  const [bankAccountName, setBankAccountName] = useState<string>(defaultBankName);
  const [transactionRef, setTransactionRef] = useState<string>('');
  const [payerName, setPayerName] = useState<string>(shipment.customerName || '');
  const [receivedBy, setReceivedBy] = useState<string>(actorName);
  const [attachmentNote, setAttachmentNote] = useState<string>('');
  const [notes, setNotes] = useState<string>('');
  const [selectedDebitNoteId, setSelectedDebitNoteId] = useState<string>('');
  const [allocatedDisbIds, setAllocatedDisbIds] = useState<string[]>([]);
  const [formError, setFormError] = useState<string | null>(null);

  // UI feedback states
  const [bannerMessage, setBannerMessage] = useState<{
    type: 'success' | 'error';
    text: string;
  } | null>(null);
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const [expandedAuditId, setExpandedAuditId] = useState<string | null>(null);

  const reloadLocalState = () => {
    setPayments(ShipmentPaymentService.getPaymentsForShipment(shipment.id));
    setDisbursements(ShipmentDisbursementService.getDisbursementsForShipment(shipment.id));
    setDebitNotesForContext(
      DebitNoteService.getDebitNotesForShipment(shipment.id, shipment.quotationId)
    );
    onPaymentsChanged?.();
  };

  useEffect(() => {
    reloadLocalState();

    const handleEvent = () => reloadLocalState();
    window.addEventListener('shipment-payments-updated', handleEvent);
    window.addEventListener('shipment-disbursements-updated', handleEvent);
    window.addEventListener('cloud-vault-module-updated', handleEvent);
    return () => {
      window.removeEventListener('shipment-payments-updated', handleEvent);
      window.removeEventListener('shipment-disbursements-updated', handleEvent);
      window.removeEventListener('cloud-vault-module-updated', handleEvent);
    };
  }, [shipment.id, shipment.quotationId]);

  const summary = useMemo(
    () =>
      ShipmentPaymentService.computePaymentSummary({
        shipment,
        payments,
        disbursements,
        debitNotes: debitNotesForContext,
        linkedQuote,
      }),
    [shipment, payments, disbursements, debitNotesForContext, linkedQuote]
  );

  const activeDebitNotes = useMemo(
    () => debitNotesForContext.filter((d) => d.status !== 'CANCELLED'),
    [debitNotesForContext]
  );

  const unrecoveredDisbursements = useMemo(
    () => disbursements.filter((d) => d.isReimbursable && d.status !== 'RECOVERED'),
    [disbursements]
  );

  const filteredPayments = useMemo(() => {
    const q = searchTerm.toLowerCase().trim();
    return payments.filter((p) => {
      if (statusFilter !== 'ALL' && p.status !== statusFilter) return false;
      if (q) {
        const hit =
          p.title.toLowerCase().includes(q) ||
          (p.transactionRef || '').toLowerCase().includes(q) ||
          (p.bankAccountName || '').toLowerCase().includes(q) ||
          (p.debitNoteNumber || '').toLowerCase().includes(q) ||
          (p.payerName || '').toLowerCase().includes(q) ||
          (p.receivedBy || '').toLowerCase().includes(q) ||
          (p.notes || '').toLowerCase().includes(q);
        if (!hit) return false;
      }
      return true;
    });
  }, [payments, statusFilter, searchTerm]);

  const previewEquivalents = useMemo(
    () => calculatePaymentEquivalents(amount, currency, exchangeRate),
    [amount, currency, exchangeRate]
  );

  const resetForm = () => {
    setEditingId(null);
    setTitle('');
    setPurpose('FREIGHT_AND_SERVICES');
    setPaymentMethod('BANK_TRANSFER');
    setStatus('CONFIRMED');
    setCurrency('VND');
    setAmount(0);
    setExchangeRate(defaultExchangeRate);
    setPaymentDate(new Date().toISOString().split('T')[0]);
    setBankAccountName(defaultBankName);
    setTransactionRef('');
    setPayerName(shipment.customerName || '');
    setReceivedBy(actorName);
    setAttachmentNote('');
    setNotes('');
    setSelectedDebitNoteId('');
    setAllocatedDisbIds([]);
    setFormError(null);
  };

  const applyPreset = (preset: ShipmentPaymentPreset) => {
    setTitle(activeLanguage === 'vi' ? preset.titleVi : preset.titleEn);
    setPurpose(preset.purpose);
    setPaymentMethod(preset.defaultMethod);
    setFormError(null);

    if (preset.key === 'FINAL_BALANCE' && summary.outstandingBalanceVnd > 0) {
      setCurrency('VND');
      setAmount(summary.outstandingBalanceVnd);
    } else if (preset.key === 'ADVANCE_DISB' && unrecoveredDisbursements.length > 0) {
      const totalUnrec = unrecoveredDisbursements.reduce(
        (sum, d) => sum + (d.totalVndEquivalent || 0),
        0
      );
      if (totalUnrec > 0) {
        setCurrency('VND');
        setAmount(Math.round(totalUnrec));
      }
      setAllocatedDisbIds(unrecoveredDisbursements.map((d) => d.id));
    } else if (preset.key === 'DN_SETTLE' && activeDebitNotes.length > 0) {
      const targetDn = activeDebitNotes.find((d) => d.status !== 'PAID') || activeDebitNotes[0];
      if (targetDn) {
        setSelectedDebitNoteId(targetDn.id);
        const rem = Math.max(
          0,
          (targetDn.finalAmountToPay || 0) -
            (targetDn.finalCurrency === 'USD'
              ? targetDn.paidAmountUsd || 0
              : targetDn.paidAmountVnd || 0)
        );
        setCurrency(targetDn.finalCurrency === 'USD' ? 'USD' : 'VND');
        setAmount(rem > 0 ? rem : targetDn.finalAmountToPay || 0);
      }
    }
  };

  const handleOpenQuickBalancePayment = () => {
    resetForm();
    setTitle(
      activeLanguage === 'vi'
        ? `Thanh toán công nợ còn lại lô ${shipment.shipmentNumber}`
        : `Remaining Balance Payment (${shipment.shipmentNumber})`
    );
    setPurpose(
      shipment.status === 'ARRIVED' || shipment.status === 'CUSTOMS_CLEARANCE'
        ? 'BL_DO_RELEASE_PAYMENT'
        : 'MIXED_SETTLEMENT'
    );
    setCurrency('VND');
    setAmount(summary.outstandingBalanceVnd);
    if (unrecoveredDisbursements.length > 0) {
      setAllocatedDisbIds(unrecoveredDisbursements.map((d) => d.id));
    }
    const openDn = activeDebitNotes.find((d) => d.status !== 'PAID');
    if (openDn) {
      setSelectedDebitNoteId(openDn.id);
    }
    setIsFormOpen(true);
  };

  const handleEditPayment = (p: ShipmentPaymentRecord) => {
    setEditingId(p.id);
    setTitle(p.title);
    setPurpose(p.purpose);
    setPaymentMethod(p.paymentMethod);
    setStatus(p.status);
    setCurrency(p.currency);
    setAmount(p.amount);
    setExchangeRate(p.exchangeRate || defaultExchangeRate);
    setPaymentDate(p.paymentDate);
    setBankAccountName(p.bankAccountName || defaultBankName);
    setTransactionRef(p.transactionRef || '');
    setPayerName(p.payerName || shipment.customerName || '');
    setReceivedBy(p.receivedBy || actorName);
    setAttachmentNote(p.attachmentNote || '');
    setNotes(p.notes || '');
    setSelectedDebitNoteId(p.debitNoteId || '');
    setAllocatedDisbIds(p.allocatedDisbursementIds || []);
    setFormError(null);
    setIsFormOpen(true);
  };

  const handleFillBalance = () => {
    if (currency === 'USD') {
      setAmount(summary.outstandingBalanceUsd);
    } else {
      setAmount(summary.outstandingBalanceVnd);
    }
  };

  const handleFillFromDebitNote = (dnId: string) => {
    const dn = activeDebitNotes.find((d) => d.id === dnId);
    if (!dn) return;
    const paidInDnCurr =
      dn.finalCurrency === 'USD' ? dn.paidAmountUsd || 0 : dn.paidAmountVnd || 0;
    const rem = Math.max(0, (dn.finalAmountToPay || 0) - paidInDnCurr);
    setCurrency(dn.finalCurrency === 'USD' ? 'USD' : 'VND');
    setAmount(rem > 0 ? rem : dn.finalAmountToPay || 0);
    if (!title.trim()) {
      setTitle(
        activeLanguage === 'vi'
          ? `Thanh toán theo Debit Note ${dn.debitNoteNumber}`
          : `Settlement for Debit Note ${dn.debitNoteNumber}`
      );
      setPurpose('DEBIT_NOTE_SETTLEMENT');
    }
  };

  const toggleDisbursementAllocation = (disbId: string) => {
    setAllocatedDisbIds((prev) =>
      prev.includes(disbId) ? prev.filter((id) => id !== disbId) : [...prev, disbId]
    );
  };

  const handleSaveForm = (e: React.FormEvent) => {
    e.preventDefault();
    if (!title.trim()) {
      setFormError(
        activeLanguage === 'vi'
          ? 'Vui lòng nhập nội dung / tên đợt thanh toán.'
          : 'Please enter payment description.'
      );
      return;
    }
    if (!amount || Number(amount) <= 0) {
      setFormError(
        activeLanguage === 'vi'
          ? 'Số tiền khách thanh toán phải lớn hơn 0.'
          : 'Payment amount must be greater than 0.'
      );
      return;
    }

    const linkedDn = selectedDebitNoteId
      ? activeDebitNotes.find((d) => d.id === selectedDebitNoteId)
      : undefined;

    const saved = ShipmentPaymentService.upsertPayment(
      {
        id: editingId || undefined,
        companyId: shipment.companyId || 'company_profile',
        shipmentId: shipment.id,
        shipmentNumber: shipment.shipmentNumber,
        quotationId: shipment.quotationId,
        quotationNumber: shipment.quotationNumber,
        customerId: shipment.customerId,
        customerName: shipment.customerName,
        title: title.trim(),
        purpose,
        paymentMethod,
        status,
        amount: Number(amount),
        currency,
        exchangeRate: Number(exchangeRate) || defaultExchangeRate,
        paymentDate,
        bankAccountName: bankAccountName.trim() || defaultBankName,
        transactionRef: transactionRef.trim() || 'Chưa nhập số UNC',
        payerName: payerName.trim() || shipment.customerName,
        receivedBy: receivedBy.trim() || actorName,
        attachmentNote: attachmentNote.trim() || undefined,
        notes: notes.trim() || undefined,
        debitNoteId: linkedDn?.id || undefined,
        debitNoteNumber: linkedDn?.debitNoteNumber || undefined,
        allocatedDisbursementIds:
          allocatedDisbIds.length > 0 ? allocatedDisbIds : undefined,
        createdBy: actorName,
      },
      actorName
    );

    reloadLocalState();
    setIsFormOpen(false);
    resetForm();
    setBannerMessage({
      type: 'success',
      text:
        activeLanguage === 'vi'
          ? `Đã ghi nhận thanh toán "${saved.title}" (${saved.amount.toLocaleString()} ${saved.currency}) & đồng bộ đa thiết bị.`
          : `Saved payment "${saved.title}" (${saved.amount.toLocaleString()} ${saved.currency}).`,
    });
  };

  const handleOpenDebitNoteUi = (dn?: DebitNoteRecord) => {
    if (!onOpenDebitNote) return;
    if (linkedQuote) {
      onOpenDebitNote(linkedQuote);
      return;
    }
    const sourceDn = dn || activeDebitNotes[0];
    if (!sourceDn) return;
    const fallbackQuote: QuoteData = {
      id: sourceDn.quotationId || shipment.id,
      quoteNumber: sourceDn.quotationNumber || shipment.shipmentNumber,
      createdDate: sourceDn.issueDate,
      updatedDate: sourceDn.updatedAt,
      quoteCurrency: sourceDn.finalCurrency === 'USD' ? 'USD' : 'VND',
      exchangeRate: sourceDn.exchangeRate || defaultExchangeRate,
      status: 'ACCEPTED',
      customer: sourceDn.customer,
      company: sourceDn.company,
      shipment: {
        mode: (shipment.serviceMode as any) || 'SEA_FCL',
        pol: shipment.origin,
        pod: shipment.destination,
        carrier: shipment.carrierName || '',
        containerType: (shipment.containers?.[0]?.containerType as any) || "40'HC",
        quantity: shipment.containers?.length || shipment.packageQuantity || 1,
        commodity: shipment.commodity || 'General Cargo',
        grossWeightKg: shipment.grossWeightKg || 0,
        volumeCbm: shipment.volumeCbm || 0,
        chargeableWeight: shipment.chargeableWeightKg || shipment.grossWeightKg || 0,
        etd: shipment.etdActual || shipment.etdPlanned,
        eta: shipment.etaActual || shipment.etaPlanned,
      },
      items: [],
      terms: {
        incoterm: (shipment.incoterm as any) || 'FOB',
        validityDate: sourceDn.dueDate,
        paymentTerm: sourceDn.paymentTerms || 'Thanh toán theo Debit Note',
        exclusionsNotes: sourceDn.specialNotes || '',
        bankAccountInfo: sourceDn.bankAccountVnd?.accountNumber || '',
      },
      subtotalUsd: sourceDn.subtotalUsd,
      subtotalVnd: sourceDn.subtotalVnd,
      vatTotalUsd: sourceDn.vatTotalUsd,
      vatTotalVnd: sourceDn.vatTotalVnd,
      grandTotalUsd: sourceDn.grandTotalUsd,
      grandTotalVnd: sourceDn.grandTotalVnd,
    };
    onOpenDebitNote(fallbackQuote);
  };

  const gateMeta = RELEASE_GATE_META[summary.releaseGateStatus];

  return (
    <div className="space-y-4">
      <div className="bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800 p-4 sm:p-5 space-y-4">
        {/* Header Row */}
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="flex items-start gap-3">
            <div className="w-10 h-10 rounded-xl bg-emerald-600/10 dark:bg-emerald-500/20 border border-emerald-200 dark:border-emerald-800/60 text-emerald-600 dark:text-emerald-400 flex items-center justify-center shrink-0">
              <CreditCard className="w-5 h-5" />
            </div>
            <div>
              <div className="flex items-center gap-2 flex-wrap">
                <h4 className="text-sm font-bold text-slate-900 dark:text-slate-100">
                  {activeLanguage === 'vi'
                    ? 'Sổ Ghi Nhận Khách Đã Thanh Toán (Customer Payment Ledger)'
                    : 'Shipment Customer Payment Ledger'}
                </h4>
                <span className="px-2 py-0.5 rounded text-[11px] font-semibold bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300 border border-slate-200 dark:border-slate-700 tabular-nums">
                  {summary.totalPaymentsCount} {activeLanguage === 'vi' ? 'đợt thu' : 'receipts'}
                </span>
              </div>
              <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                {activeLanguage === 'vi'
                  ? 'Ghi nhận đặt cọc, tiền hàng, hoàn ứng chi hộ, số UNC ngân hàng — liên thông 2 chiều Debit Note & Payment Hub.'
                  : 'Log customer deposits, UNC bank transfers, and release-gate payments synced 2-way with Debit Notes & Payment Hub.'}
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2 shrink-0 flex-wrap">
            {onOpenPaymentHub && (shipment.quotationId || linkedQuote?.id) && (
              <button
                type="button"
                onClick={() => onOpenPaymentHub(shipment.quotationId || linkedQuote!.id)}
                className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-700 text-xs font-semibold transition cursor-pointer"
              >
                <ExternalLink className="w-3.5 h-3.5" />
                <span>{activeLanguage === 'vi' ? 'Mở Payment Hub' : 'Payment Hub'}</span>
              </button>
            )}

            {summary.outstandingBalanceVnd > 1000 && !isFormOpen && (
              <button
                type="button"
                onClick={handleOpenQuickBalancePayment}
                className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl border border-emerald-200 dark:border-emerald-800 bg-emerald-50 dark:bg-emerald-950/50 text-emerald-700 dark:text-emerald-300 hover:bg-emerald-100 dark:hover:bg-emerald-900/60 text-xs font-semibold transition cursor-pointer"
              >
                <ShieldCheck className="w-3.5 h-3.5" />
                <span>
                  {activeLanguage === 'vi' ? 'Thu Nhanh Phần Còn Nợ' : 'Settle Balance'}
                </span>
              </button>
            )}

            <button
              type="button"
              onClick={() => {
                if (isFormOpen) {
                  setIsFormOpen(false);
                  resetForm();
                } else {
                  resetForm();
                  setIsFormOpen(true);
                }
              }}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-xs font-semibold shadow-xs transition cursor-pointer"
            >
              {isFormOpen ? <X className="w-3.5 h-3.5" /> : <Plus className="w-3.5 h-3.5" />}
              <span>
                {isFormOpen
                  ? activeLanguage === 'vi'
                    ? 'Đóng Biểu Mẫu'
                    : 'Close Form'
                  : activeLanguage === 'vi'
                  ? 'Ghi Khoản Khách Thanh Toán'
                  : 'Log Customer Payment'}
              </span>
            </button>
          </div>
        </div>

        {/* Part 4: 4-Card Cashflow & Release Gate KPI Strip */}
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
          <div className="p-3.5 rounded-xl bg-slate-50/80 dark:bg-slate-800/50 border border-slate-200 dark:border-slate-800">
            <span className="text-[11px] font-medium text-slate-500 dark:text-slate-400 block">
              {activeLanguage === 'vi' ? 'Tổng Phải Thu (Cước + Chi Hộ)' : 'Total Receivable'}
            </span>
            <div className="text-base font-bold text-slate-900 dark:text-slate-100 font-mono tabular-nums mt-1">
              {summary.totalReceivableVnd.toLocaleString()} đ
            </div>
            <span className="text-[11px] text-slate-500 dark:text-slate-400 font-mono tabular-nums block truncate">
              Cước: {summary.freightReceivableVnd.toLocaleString()} • Chi hộ:{' '}
              {summary.disbursementReceivableVnd.toLocaleString()}
            </span>
          </div>

          <div className="p-3.5 rounded-xl bg-emerald-50/60 dark:bg-emerald-950/25 border border-emerald-200/80 dark:border-emerald-800/60">
            <span className="text-[11px] font-medium text-emerald-700 dark:text-emerald-300 block">
              {activeLanguage === 'vi' ? 'Khách Đã Thanh Toán (Vào TK)' : 'Total Collected'}
            </span>
            <div className="text-base font-bold text-emerald-700 dark:text-emerald-300 font-mono tabular-nums mt-1">
              {summary.totalPaidVnd.toLocaleString()} đ
            </div>
            <span className="text-[11px] text-emerald-700/80 dark:text-emerald-400 font-mono tabular-nums">
              {summary.confirmedCount} đợt xác nhận
              {summary.pendingVerifyCount > 0
                ? ` • ${summary.pendingVerifyCount} chờ duyệt`
                : ''}
            </span>
          </div>

          <div
            className={`p-3.5 rounded-xl border ${
              summary.outstandingBalanceVnd > 1000
                ? 'bg-amber-50/70 dark:bg-amber-950/30 border-amber-200 dark:border-amber-800/70'
                : 'bg-slate-50/80 dark:bg-slate-800/50 border-slate-200 dark:border-slate-800'
            }`}
          >
            <span className="text-[11px] font-medium text-amber-800 dark:text-amber-300 block">
              {activeLanguage === 'vi' ? 'Còn Phải Thu (Balance Due)' : 'Outstanding Balance'}
            </span>
            <div className="text-base font-bold text-amber-800 dark:text-amber-200 font-mono tabular-nums mt-1">
              {summary.outstandingBalanceVnd.toLocaleString()} đ
            </div>
            <span className="text-[11px] text-amber-700/80 dark:text-amber-400 font-mono tabular-nums">
              ≈ ${summary.outstandingBalanceUsd.toLocaleString()} USD
            </span>
          </div>

          <div className={`p-3.5 rounded-xl border ${gateMeta.className}`}>
            <div className="flex items-center justify-between gap-1">
              <span className="text-[11px] font-medium block">
                {activeLanguage === 'vi' ? 'Điều Kiện Thả B/L – D/O' : 'B/L & D/O Release Gate'}
              </span>
              {gateMeta.icon === 'unlock' ? (
                <Unlock className="w-3.5 h-3.5 shrink-0" />
              ) : gateMeta.icon === 'lock' ? (
                <Lock className="w-3.5 h-3.5 shrink-0" />
              ) : (
                <ShieldCheck className="w-3.5 h-3.5 shrink-0" />
              )}
            </div>
            <div className="text-xs font-bold mt-1 flex items-center justify-between gap-2">
              <span>{activeLanguage === 'vi' ? gateMeta.vi : gateMeta.en}</span>
              <span className="font-mono tabular-nums">{summary.collectionRatePercent}%</span>
            </div>
            <div className="w-full h-1.5 rounded-full bg-black/10 dark:bg-white/10 mt-2 overflow-hidden">
              <div
                className={`h-full rounded-full transition-all ${
                  summary.releaseGateStatus === 'READY_TO_RELEASE'
                    ? 'bg-emerald-600'
                    : summary.releaseGateStatus === 'PARTIAL_HOLD'
                    ? 'bg-amber-500'
                    : 'bg-rose-500'
                }`}
                style={{ width: `${Math.min(100, Math.max(0, summary.collectionRatePercent))}%` }}
              />
            </div>
          </div>
        </div>

        {/* Release Gate & Pending UNC Verification Banner */}
        {summary.needsPaymentAlert && (
          <div className="p-3.5 rounded-xl border border-amber-300 dark:border-amber-800 bg-amber-50/80 dark:bg-amber-950/40 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div className="flex items-start gap-2.5">
              <AlertTriangle className="w-4 h-4 text-amber-600 dark:text-amber-400 shrink-0 mt-0.5" />
              <div className="text-xs text-amber-900 dark:text-amber-200 space-y-0.5">
                <div className="font-bold">
                  {activeLanguage === 'vi'
                    ? 'Cảnh Báo Công Nợ & Xác Nhận Thanh Toán Trước Khi Thả Hàng'
                    : 'Payment & Release Gate Alert'}
                </div>
                {(activeLanguage === 'vi' ? summary.alertReasonsVi : summary.alertReasonsEn).map(
                  (reason, idx) => (
                    <p key={idx} className="text-[11px] text-amber-800 dark:text-amber-300">
                      • {reason}
                    </p>
                  )
                )}
              </div>
            </div>
            <div className="flex items-center gap-2 shrink-0">
              {summary.pendingVerifyCount > 0 && (
                <button
                  type="button"
                  onClick={() => setStatusFilter('PENDING_VERIFY')}
                  className="px-2.5 py-1.5 rounded-lg bg-white dark:bg-slate-900 border border-amber-300 dark:border-amber-700 text-amber-800 dark:text-amber-200 text-xs font-semibold cursor-pointer"
                >
                  {activeLanguage === 'vi' ? 'Lọc UNC Chờ Duyệt' : 'View Pending'}
                </button>
              )}
              {summary.outstandingBalanceVnd > 1000 && (
                <button
                  type="button"
                  onClick={handleOpenQuickBalancePayment}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-amber-600 hover:bg-amber-700 text-white text-xs font-semibold transition cursor-pointer"
                >
                  <span>
                    {activeLanguage === 'vi' ? 'Ghi Thu Nốt Công Nợ' : 'Log Balance'}
                  </span>
                  <ArrowRight className="w-3.5 h-3.5" />
                </button>
              )}
            </div>
          </div>
        )}

        {/* Operation Feedback Banner */}
        {bannerMessage && (
          <div
            className={`p-3 rounded-xl border flex items-center justify-between gap-2 text-xs ${
              bannerMessage.type === 'success'
                ? 'bg-emerald-50 dark:bg-emerald-950/30 border-emerald-200 dark:border-emerald-800 text-emerald-800 dark:text-emerald-200'
                : 'bg-rose-50 dark:bg-rose-950/30 border-rose-200 dark:border-rose-800 text-rose-800 dark:text-rose-200'
            }`}
          >
            <div className="flex items-center gap-2">
              <CheckCircle2 className="w-4 h-4 shrink-0" />
              <span className="font-medium">{bannerMessage.text}</span>
            </div>
            <button
              type="button"
              onClick={() => setBannerMessage(null)}
              className="p-1 rounded hover:bg-black/5 dark:hover:bg-white/10 cursor-pointer"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          </div>
        )}

        {/* Quick-Add / Edit Form */}
        {isFormOpen && (
          <form
            onSubmit={handleSaveForm}
            className="p-4 rounded-xl border border-emerald-200 dark:border-emerald-800/70 bg-slate-50/70 dark:bg-slate-950/60 space-y-4"
          >
            <div className="flex items-center justify-between border-b border-slate-200 dark:border-slate-800 pb-2.5 flex-wrap gap-2">
              <div className="flex items-center gap-2">
                <Sparkles className="w-4 h-4 text-emerald-600 dark:text-emerald-400" />
                <h5 className="text-xs font-bold text-slate-900 dark:text-slate-100">
                  {editingId
                    ? activeLanguage === 'vi'
                      ? 'Chỉnh Sửa Khoản Khách Thanh Toán'
                      : 'Edit Customer Payment'
                    : activeLanguage === 'vi'
                    ? 'Ghi Nhanh Khoản Khách Đã Thanh Toán'
                    : 'Log New Customer Payment'}
                </h5>
              </div>
              <span className="text-[11px] text-slate-500 font-mono tabular-nums">
                Tỷ giá quy đổi: {exchangeRate.toLocaleString()} VND/USD
              </span>
            </div>

            {/* 1-Click Presets */}
            {!editingId && (
              <div className="space-y-1.5">
                <span className="text-[11px] font-semibold text-slate-500 dark:text-slate-400 block">
                  {activeLanguage === 'vi'
                    ? 'Chọn nhanh tình huống thu tiền thường gặp:'
                    : 'Quick payment templates:'}
                </span>
                <div className="flex flex-wrap gap-1.5">
                  {SHIPMENT_PAYMENT_PRESETS.map((preset) => (
                    <button
                      key={preset.key}
                      type="button"
                      onClick={() => applyPreset(preset)}
                      className={`px-2.5 py-1 rounded-lg text-[11px] font-medium border transition cursor-pointer ${
                        title === preset.titleVi
                          ? 'bg-emerald-600 text-white border-emerald-600'
                          : 'bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-300 border-slate-200 dark:border-slate-700 hover:border-emerald-400'
                      }`}
                    >
                      {activeLanguage === 'vi' ? preset.titleVi : preset.titleEn}
                    </button>
                  ))}
                </div>
              </div>
            )}

            {formError && (
              <div className="p-2.5 rounded-lg bg-rose-50 dark:bg-rose-950/40 border border-rose-200 dark:border-rose-800 text-xs text-rose-700 dark:text-rose-300 font-medium">
                {formError}
              </div>
            )}

            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3 text-xs">
              <div className="sm:col-span-2">
                <label className="block text-[11px] font-semibold text-slate-600 dark:text-slate-300 mb-1">
                  {activeLanguage === 'vi' ? 'Nội Dung Thanh Toán *' : 'Payment Description *'}
                </label>
                <input
                  type="text"
                  value={title}
                  onChange={(e) => setTitle(e.target.value)}
                  placeholder="VD: Khách chuyển khoản đặt cọc Booking đợt 1 / Tất toán B/L..."
                  className="w-full px-3 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100"
                />
              </div>

              <div>
                <label className="block text-[11px] font-semibold text-slate-600 dark:text-slate-300 mb-1">
                  {activeLanguage === 'vi' ? 'Mục Đích Thu Tiền' : 'Purpose'}
                </label>
                <select
                  value={purpose}
                  onChange={(e) => setPurpose(e.target.value as ShipmentPaymentPurpose)}
                  className="w-full px-2.5 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100"
                >
                  {Object.entries(PAYMENT_PURPOSE_LABELS).map(([k, lbl]) => (
                    <option key={k} value={k}>
                      {activeLanguage === 'vi' ? lbl.vi : lbl.en}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="block text-[11px] font-semibold text-slate-600 dark:text-slate-300 mb-1">
                  {activeLanguage === 'vi' ? 'Trạng Thái Tiền Về' : 'Verification Status'}
                </label>
                <select
                  value={status}
                  onChange={(e) => setStatus(e.target.value as ShipmentPaymentStatus)}
                  className="w-full px-2.5 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 font-semibold"
                >
                  <option value="CONFIRMED">
                    {activeLanguage === 'vi'
                      ? 'Đã vào tài khoản (Xác nhận ngay)'
                      : 'Confirmed in Bank'}
                  </option>
                  <option value="PENDING_VERIFY">
                    {activeLanguage === 'vi'
                      ? 'Khách mới gửi UNC (Chờ kiểm tra sao kê)'
                      : 'Pending Bank Verification'}
                  </option>
                  {editingId && (
                    <option value="REVERSED">
                      {activeLanguage === 'vi' ? 'Đã hủy / Điều chỉnh giảm' : 'Reversed'}
                    </option>
                  )}
                </select>
              </div>

              <div>
                <div className="flex items-center justify-between mb-1">
                  <label className="text-[11px] font-semibold text-slate-600 dark:text-slate-300">
                    {activeLanguage === 'vi' ? 'Số Tiền Khách Trả *' : 'Amount Paid *'}
                  </label>
                  {summary.outstandingBalanceVnd > 0 && (
                    <button
                      type="button"
                      onClick={handleFillBalance}
                      className="text-[10px] font-semibold text-emerald-600 dark:text-emerald-400 hover:underline cursor-pointer"
                    >
                      {activeLanguage === 'vi' ? 'Điền số còn nợ' : 'Fill Balance'}
                    </button>
                  )}
                </div>
                <div className="flex gap-1.5">
                  <select
                    value={currency}
                    onChange={(e) => setCurrency(e.target.value as 'VND' | 'USD')}
                    className="w-20 px-2 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 font-semibold"
                  >
                    <option value="VND">VND</option>
                    <option value="USD">USD</option>
                  </select>
                  <input
                    type="number"
                    min="0"
                    step="any"
                    value={amount || ''}
                    onChange={(e) => setAmount(Number(e.target.value))}
                    placeholder="VD: 15000000"
                    className="flex-1 min-w-0 px-2.5 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 font-mono font-bold tabular-nums"
                  />
                </div>
              </div>

              <div>
                <label className="block text-[11px] font-semibold text-slate-600 dark:text-slate-300 mb-1">
                  {activeLanguage === 'vi' ? 'Quy Đổi & Tỷ Giá' : 'FX & Equivalent'}
                </label>
                <div className="flex gap-1.5 items-center">
                  <input
                    type="number"
                    min="1"
                    step="any"
                    value={exchangeRate}
                    onChange={(e) => setExchangeRate(Number(e.target.value))}
                    title="Tỷ giá VND/USD"
                    className="w-20 px-2 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 font-mono tabular-nums"
                  />
                  <div className="flex-1 min-w-0 px-2.5 py-1.5 rounded-lg bg-emerald-50/70 dark:bg-emerald-950/30 border border-emerald-200 dark:border-emerald-800 font-mono text-[11px] font-semibold text-emerald-700 dark:text-emerald-300 truncate tabular-nums">
                    {currency === 'VND'
                      ? `≈ $${previewEquivalents.amountUsdEquivalent.toLocaleString()}`
                      : `≈ ${previewEquivalents.amountVndEquivalent.toLocaleString()}đ`}
                  </div>
                </div>
              </div>

              <div>
                <label className="block text-[11px] font-semibold text-slate-600 dark:text-slate-300 mb-1">
                  {activeLanguage === 'vi' ? 'Hình Thức & Ngày Thu' : 'Method & Date'}
                </label>
                <div className="flex gap-1.5">
                  <select
                    value={paymentMethod}
                    onChange={(e) => setPaymentMethod(e.target.value as ShipmentPaymentMethod)}
                    className="flex-1 min-w-0 px-2 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100"
                  >
                    {Object.entries(PAYMENT_METHOD_LABELS).map(([k, lbl]) => (
                      <option key={k} value={k}>
                        {activeLanguage === 'vi' ? lbl.vi : lbl.en}
                      </option>
                    ))}
                  </select>
                  <input
                    type="date"
                    value={paymentDate}
                    onChange={(e) => setPaymentDate(e.target.value)}
                    className="w-32 px-2 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 text-[11px]"
                  />
                </div>
              </div>

              <div>
                <label className="block text-[11px] font-semibold text-slate-600 dark:text-slate-300 mb-1">
                  {activeLanguage === 'vi' ? 'Số UNC / Mã FT / Phiếu Thu' : 'UNC / Transaction Ref'}
                </label>
                <input
                  type="text"
                  value={transactionRef}
                  onChange={(e) => setTransactionRef(e.target.value)}
                  placeholder="VD: FT26120499812 / PT-0045"
                  className="w-full px-2.5 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 font-mono"
                />
              </div>

              <div>
                <label className="block text-[11px] font-semibold text-slate-600 dark:text-slate-300 mb-1">
                  {activeLanguage === 'vi' ? 'Tài Khoản Ngân Hàng Nhận' : 'Receiving Bank Account'}
                </label>
                <input
                  type="text"
                  value={bankAccountName}
                  onChange={(e) => setBankAccountName(e.target.value)}
                  placeholder="Vietcombank / Techcombank / Quỹ tiền mặt..."
                  className="w-full px-2.5 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100"
                />
              </div>

              <div>
                <label className="block text-[11px] font-semibold text-slate-600 dark:text-slate-300 mb-1">
                  {activeLanguage === 'vi' ? 'Đơn Vị / Người Chuyển Tiền' : 'Payer Name'}
                </label>
                <input
                  type="text"
                  value={payerName}
                  onChange={(e) => setPayerName(e.target.value)}
                  placeholder="Tên công ty khách hàng hoặc cá nhân..."
                  className="w-full px-2.5 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100"
                />
              </div>

              <div>
                <label className="block text-[11px] font-semibold text-slate-600 dark:text-slate-300 mb-1">
                  {activeLanguage === 'vi' ? 'Người Xác Nhận Thu' : 'Recorded / Verified By'}
                </label>
                <input
                  type="text"
                  value={receivedBy}
                  onChange={(e) => setReceivedBy(e.target.value)}
                  placeholder="Kế toán / Sales..."
                  className="w-full px-2.5 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100"
                />
              </div>

              <div>
                <label className="block text-[11px] font-semibold text-slate-600 dark:text-slate-300 mb-1">
                  {activeLanguage === 'vi' ? 'Khớp Với Debit Note (Tùy chọn)' : 'Link Debit Note (Optional)'}
                </label>
                <div className="flex gap-1">
                  <select
                    value={selectedDebitNoteId}
                    onChange={(e) => {
                      const val = e.target.value;
                      setSelectedDebitNoteId(val);
                      if (val && (!amount || amount === 0)) {
                        handleFillFromDebitNote(val);
                      }
                    }}
                    className="flex-1 min-w-0 px-2 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 font-mono"
                  >
                    <option value="">
                      {activeDebitNotes.length === 0
                        ? '-- Chưa có Debit Note --'
                        : '-- Không gắn D/N cụ thể --'}
                    </option>
                    {activeDebitNotes.map((dn) => (
                      <option key={dn.id} value={dn.id}>
                        {dn.debitNoteNumber} ({dn.finalAmountToPay?.toLocaleString()}{' '}
                        {dn.finalCurrency}) [{dn.status}]
                      </option>
                    ))}
                  </select>
                  {selectedDebitNoteId && (
                    <button
                      type="button"
                      onClick={() => handleFillFromDebitNote(selectedDebitNoteId)}
                      className="px-2 py-1 rounded-lg bg-blue-50 dark:bg-blue-950/50 border border-blue-200 dark:border-blue-800 text-blue-700 dark:text-blue-300 text-[10px] font-semibold shrink-0 cursor-pointer"
                      title="Lấy số tiền còn lại của Debit Note này"
                    >
                      Lấy tiền
                    </button>
                  )}
                </div>
              </div>

              <div className="sm:col-span-2">
                <label className="block text-[11px] font-semibold text-slate-600 dark:text-slate-300 mb-1">
                  {activeLanguage === 'vi'
                    ? 'Lưu Vết Chứng Từ UNC (Zalo, Email, Drive...)'
                    : 'UNC Proof / Attachment Note'}
                </label>
                <input
                  type="text"
                  value={attachmentNote}
                  onChange={(e) => setAttachmentNote(e.target.value)}
                  placeholder="VD: Khách gửi ảnh UNC qua Zalo lúc 10h15, đã khớp sao kê..."
                  className="w-full px-3 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100"
                />
              </div>

              <div className="sm:col-span-2">
                <label className="block text-[11px] font-semibold text-slate-600 dark:text-slate-300 mb-1">
                  {activeLanguage === 'vi' ? 'Ghi Chú Kế Toán / Điều Hành' : 'Notes'}
                </label>
                <input
                  type="text"
                  value={notes}
                  onChange={(e) => setNotes(e.target.value)}
                  placeholder="VD: Thu trước để làm lệnh D/O, phần phụ phí phát sinh tính sau..."
                  className="w-full px-3 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100"
                />
              </div>
            </div>

            {/* 2-Way Allocation to Unrecovered Customer Advances */}
            {unrecoveredDisbursements.length > 0 && (
              <div className="p-3 rounded-xl border border-blue-200 dark:border-blue-800/70 bg-blue-50/50 dark:bg-blue-950/25 space-y-2">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-[11px] font-bold text-blue-900 dark:text-blue-200">
                    {activeLanguage === 'vi'
                      ? 'Phân bổ cấn trừ khoản Chi hộ chưa thu hồi (tự động chuyển sang Đã thu hồi khi xác nhận):'
                      : 'Allocate to unrecovered disbursements (auto-marks RECOVERED on confirm):'}
                  </span>
                  <button
                    type="button"
                    onClick={() =>
                      setAllocatedDisbIds(
                        allocatedDisbIds.length === unrecoveredDisbursements.length
                          ? []
                          : unrecoveredDisbursements.map((d) => d.id)
                      )
                    }
                    className="text-[11px] font-semibold text-blue-700 dark:text-blue-300 hover:underline cursor-pointer shrink-0"
                  >
                    {allocatedDisbIds.length === unrecoveredDisbursements.length
                      ? 'Bỏ chọn hết'
                      : `Chọn tất cả (${unrecoveredDisbursements.length})`}
                  </button>
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-1.5 max-h-36 overflow-y-auto">
                  {unrecoveredDisbursements.map((d) => {
                    const checked = allocatedDisbIds.includes(d.id);
                    return (
                      <label
                        key={d.id}
                        className={`flex items-center justify-between gap-2 px-2.5 py-1.5 rounded-lg border text-[11px] cursor-pointer transition ${
                          checked
                            ? 'bg-blue-100/80 dark:bg-blue-900/50 border-blue-400 dark:border-blue-600 text-blue-950 dark:text-blue-100'
                            : 'bg-white dark:bg-slate-900 border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-300'
                        }`}
                      >
                        <span className="flex items-center gap-2 min-w-0">
                          <input
                            type="checkbox"
                            checked={checked}
                            onChange={() => toggleDisbursementAllocation(d.id)}
                            className="rounded border-slate-300 text-blue-600 focus:ring-blue-500"
                          />
                          <span className="truncate font-medium">{d.title}</span>
                        </span>
                        <span className="font-mono font-semibold shrink-0 tabular-nums">
                          {d.totalAmount.toLocaleString()} {d.currency}
                        </span>
                      </label>
                    );
                  })}
                </div>
              </div>
            )}

            <div className="flex items-center justify-end gap-2 pt-1">
              <button
                type="button"
                onClick={() => {
                  setIsFormOpen(false);
                  resetForm();
                }}
                className="px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 text-xs font-medium text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
              >
                {activeLanguage === 'vi' ? 'Hủy' : 'Cancel'}
              </button>
              <button
                type="submit"
                className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold shadow-xs cursor-pointer"
              >
                <Check className="w-3.5 h-3.5" />
                <span>
                  {editingId
                    ? activeLanguage === 'vi'
                      ? 'Cập Nhật Thanh Toán'
                      : 'Update Payment'
                    : activeLanguage === 'vi'
                    ? 'Lưu Khoản Thanh Toán'
                    : 'Save Payment'}
                </span>
              </button>
            </div>
          </form>
        )}

        {/* Filter & Search Bar */}
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
          <div className="flex items-center gap-1 overflow-x-auto pb-1 sm:pb-0">
            {(
              [
                { id: 'ALL', vi: `Tất cả (${payments.length})`, en: `All (${payments.length})` },
                {
                  id: 'CONFIRMED',
                  vi: `Đã vào TK (${summary.confirmedCount})`,
                  en: `Confirmed (${summary.confirmedCount})`,
                },
                {
                  id: 'PENDING_VERIFY',
                  vi: `Chờ kiểm tra (${summary.pendingVerifyCount})`,
                  en: `Pending (${summary.pendingVerifyCount})`,
                },
                {
                  id: 'REVERSED',
                  vi: `Đã hủy (${payments.filter((p) => p.status === 'REVERSED').length})`,
                  en: `Reversed (${payments.filter((p) => p.status === 'REVERSED').length})`,
                },
              ] as const
            ).map((tab) => (
              <button
                key={tab.id}
                type="button"
                onClick={() => setStatusFilter(tab.id as StatusFilter)}
                className={`px-2.5 py-1.5 rounded-lg text-[11px] font-semibold whitespace-nowrap transition cursor-pointer ${
                  statusFilter === tab.id
                    ? 'bg-slate-900 dark:bg-blue-600 text-white'
                    : 'bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300 hover:bg-slate-200 dark:hover:bg-slate-700'
                }`}
              >
                {activeLanguage === 'vi' ? tab.vi : tab.en}
              </button>
            ))}
          </div>

          <div className="relative w-full sm:w-64">
            <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-2" />
            <input
              type="text"
              value={searchTerm}
              onChange={(e) => setSearchTerm(e.target.value)}
              placeholder={
                activeLanguage === 'vi'
                  ? 'Tìm nội dung, số UNC, ngân hàng, D/N...'
                  : 'Search ref, UNC, bank, D/N...'
              }
              className="w-full pl-8 pr-3 py-1.5 text-xs rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-800 dark:text-slate-200"
            />
          </div>
        </div>

        {/* Payments Ledger Table */}
        {filteredPayments.length === 0 ? (
          <div className="p-8 text-center rounded-xl border border-dashed border-slate-300 dark:border-slate-700 bg-slate-50/40 dark:bg-slate-900/40 space-y-2">
            <CreditCard className="w-8 h-8 text-slate-400 mx-auto" />
            <p className="text-xs font-semibold text-slate-700 dark:text-slate-300">
              {payments.length === 0
                ? activeLanguage === 'vi'
                  ? 'Lô hàng này chưa ghi nhận khoản thanh toán nào từ khách hàng.'
                  : 'No customer payments recorded for this shipment yet.'
                : activeLanguage === 'vi'
                ? 'Không tìm thấy khoản thanh toán khớp bộ lọc.'
                : 'No matching payments.'}
            </p>
            {payments.length === 0 && (
              <button
                type="button"
                onClick={() => {
                  resetForm();
                  setIsFormOpen(true);
                }}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-blue-600 hover:bg-blue-700 text-white text-xs font-semibold cursor-pointer"
              >
                <Plus className="w-3.5 h-3.5" />
                <span>
                  {activeLanguage === 'vi'
                    ? 'Ghi Khoản Thanh Toán Đầu Tiên'
                    : 'Log First Payment'}
                </span>
              </button>
            )}
          </div>
        ) : (
          <div className="overflow-x-auto rounded-xl border border-slate-200 dark:border-slate-800">
            <table className="w-full text-left text-xs">
              <thead className="bg-slate-50 dark:bg-slate-800/70 text-slate-600 dark:text-slate-300 border-b border-slate-200 dark:border-slate-800">
                <tr>
                  <th className="py-2.5 px-3">
                    {activeLanguage === 'vi' ? 'Đợt Thanh Toán & Mục Đích' : 'Payment & Purpose'}
                  </th>
                  <th className="py-2.5 px-3">
                    {activeLanguage === 'vi' ? 'Chứng Từ UNC / Tài Khoản' : 'UNC Ref & Bank'}
                  </th>
                  <th className="py-2.5 px-3 text-right">
                    {activeLanguage === 'vi' ? 'Số Tiền Khách Trả' : 'Amount'}
                  </th>
                  <th className="py-2.5 px-3">
                    {activeLanguage === 'vi' ? 'Trạng Thái' : 'Status'}
                  </th>
                  <th className="py-2.5 px-3 text-right">
                    {activeLanguage === 'vi' ? 'Thao Tác' : 'Actions'}
                  </th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800 bg-white dark:bg-slate-900">
                {filteredPayments.map((p) => {
                  const statusMeta =
                    PAYMENT_RECORD_STATUS_META[p.status] || PAYMENT_RECORD_STATUS_META.CONFIRMED;
                  const purposeMeta =
                    PAYMENT_PURPOSE_LABELS[p.purpose] || PAYMENT_PURPOSE_LABELS.FREIGHT_AND_SERVICES;
                  const methodMeta =
                    PAYMENT_METHOD_LABELS[p.paymentMethod] || PAYMENT_METHOD_LABELS.BANK_TRANSFER;

                  return (
                    <React.Fragment key={p.id}>
                      <tr
                        className={`hover:bg-slate-50/80 dark:hover:bg-slate-800/40 transition-colors ${
                          p.status === 'REVERSED' ? 'opacity-65' : ''
                        }`}
                      >
                        <td className="py-2.5 px-3 align-top">
                          <div className="font-semibold text-slate-900 dark:text-slate-100">
                            {p.title}
                          </div>
                          <div className="flex flex-wrap items-center gap-1.5 mt-1 text-[11px] text-slate-500 dark:text-slate-400">
                            <span className="px-1.5 py-0.5 rounded bg-blue-50 dark:bg-blue-950/50 text-blue-700 dark:text-blue-300 border border-blue-200/70 dark:border-blue-800/70 font-medium">
                              {activeLanguage === 'vi' ? purposeMeta.vi : purposeMeta.en}
                            </span>
                            <span>• {p.paymentDate}</span>
                            <span>• {activeLanguage === 'vi' ? methodMeta.vi : methodMeta.en}</span>
                          </div>
                          {p.payerName && (
                            <div className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">
                              Người chuyển: <span className="font-medium">{p.payerName}</span> • Thu
                              bởi: <span className="font-medium">{p.receivedBy}</span>
                            </div>
                          )}
                          {(p.attachmentNote || p.notes) && (
                            <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-1 italic">
                              {p.attachmentNote || p.notes}
                            </p>
                          )}
                        </td>

                        <td className="py-2.5 px-3 align-top text-[11px]">
                          <div className="inline-flex items-center gap-1 font-mono font-semibold text-slate-800 dark:text-slate-200">
                            <Receipt className="w-3 h-3 text-slate-400 shrink-0" />
                            <span>{p.transactionRef || '—'}</span>
                          </div>
                          <div className="flex items-center gap-1 text-slate-500 dark:text-slate-400 mt-0.5">
                            <Building2 className="w-3 h-3 shrink-0" />
                            <span>{p.bankAccountName}</span>
                          </div>
                          {p.debitNoteNumber && (
                            <div className="mt-1 flex items-center gap-1 font-mono text-blue-600 dark:text-blue-400">
                              <FileCheck2 className="w-3 h-3" />
                              <span>{p.debitNoteNumber}</span>
                              {onOpenDebitNote && (
                                <button
                                  type="button"
                                  onClick={() =>
                                    handleOpenDebitNoteUi(
                                      DebitNoteService.getDebitNoteById(p.debitNoteId || '') ||
                                        undefined
                                    )
                                  }
                                  className="hover:underline cursor-pointer"
                                  title="Mở Debit Note"
                                >
                                  <ExternalLink className="w-3 h-3" />
                                </button>
                              )}
                            </div>
                          )}
                          {p.allocatedDisbursementIds && p.allocatedDisbursementIds.length > 0 && (
                            <div className="mt-0.5 text-[10px] text-teal-700 dark:text-teal-300 font-medium">
                              Đã cấn trừ {p.allocatedDisbursementIds.length} khoản chi hộ
                            </div>
                          )}
                        </td>

                        <td className="py-2.5 px-3 text-right align-top font-mono tabular-nums">
                          <div
                            className={`font-bold ${
                              p.status === 'REVERSED'
                                ? 'line-through text-slate-400'
                                : 'text-emerald-700 dark:text-emerald-300'
                            }`}
                          >
                            {p.amount.toLocaleString()} {p.currency}
                          </div>
                          <div className="text-[10px] text-slate-400">
                            {p.currency === 'VND'
                              ? `≈ $${p.amountUsdEquivalent.toLocaleString()} USD`
                              : `≈ ${p.amountVndEquivalent.toLocaleString()} VND`}
                          </div>
                        </td>

                        <td className="py-2.5 px-3 align-top">
                          <span
                            className={`inline-flex items-center gap-1.5 px-2 py-0.5 rounded-md border text-[11px] font-semibold ${statusMeta.badgeClass}`}
                          >
                            <span className={`w-1.5 h-1.5 rounded-full ${statusMeta.dotClass}`} />
                            {activeLanguage === 'vi' ? statusMeta.vi : statusMeta.en}
                          </span>
                          {p.linkedQuotationPaymentReceiptId && (
                            <div className="text-[10px] text-slate-400 mt-1">
                              Synced Payment Hub
                            </div>
                          )}
                        </td>

                        <td className="py-2.5 px-3 text-right align-top">
                          <div className="inline-flex items-center justify-end gap-1 flex-wrap">
                            {p.status === 'PENDING_VERIFY' && (
                              <button
                                type="button"
                                onClick={() => {
                                  ShipmentPaymentService.updatePaymentStatus(
                                    p.id,
                                    'CONFIRMED',
                                    actorName
                                  );
                                  reloadLocalState();
                                }}
                                className="px-2 py-1 rounded-md bg-emerald-50 dark:bg-emerald-950/50 border border-emerald-200 dark:border-emerald-800 text-emerald-700 dark:text-emerald-300 hover:bg-emerald-100 text-[11px] font-semibold cursor-pointer"
                                title="Xác nhận tiền đã vào tài khoản"
                              >
                                Xác nhận vào TK
                              </button>
                            )}

                            <button
                              type="button"
                              onClick={() => handleEditPayment(p)}
                              className="p-1.5 rounded-md text-slate-500 hover:text-blue-600 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
                              title="Chỉnh sửa"
                            >
                              <Edit3 className="w-3.5 h-3.5" />
                            </button>

                            {p.status !== 'REVERSED' && (
                              <button
                                type="button"
                                onClick={() => {
                                  ShipmentPaymentService.updatePaymentStatus(
                                    p.id,
                                    'REVERSED',
                                    actorName
                                  );
                                  reloadLocalState();
                                }}
                                className="p-1.5 rounded-md text-slate-500 hover:text-amber-600 hover:bg-amber-50 dark:hover:bg-amber-950/40 cursor-pointer"
                                title="Đảo ngược / Hủy hiệu lực khoản thu"
                              >
                                <RotateCcw className="w-3.5 h-3.5" />
                              </button>
                            )}

                            <button
                              type="button"
                              onClick={() =>
                                setExpandedAuditId(expandedAuditId === p.id ? null : p.id)
                              }
                              className="p-1.5 rounded-md text-slate-500 hover:text-slate-800 dark:hover:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
                              title="Xem lịch sử xác nhận & chỉnh sửa"
                            >
                              <History className="w-3.5 h-3.5" />
                            </button>

                            {confirmDeleteId === p.id ? (
                              <button
                                type="button"
                                onClick={() => {
                                  ShipmentPaymentService.softDeletePayment(p.id, actorName);
                                  setConfirmDeleteId(null);
                                  reloadLocalState();
                                }}
                                className="px-2 py-1 rounded-md bg-rose-600 text-white text-[11px] font-semibold cursor-pointer"
                              >
                                Xóa?
                              </button>
                            ) : (
                              <button
                                type="button"
                                onClick={() => setConfirmDeleteId(p.id)}
                                className="p-1.5 rounded-md text-slate-400 hover:text-rose-600 hover:bg-rose-50 dark:hover:bg-rose-950/40 cursor-pointer"
                                title="Xóa mềm khoản thanh toán"
                              >
                                <Trash2 className="w-3.5 h-3.5" />
                              </button>
                            )}
                          </div>
                        </td>
                      </tr>

                      {expandedAuditId === p.id && (
                        <tr className="bg-slate-50/70 dark:bg-slate-950/50">
                          <td colSpan={5} className="px-4 py-2.5">
                            <div className="text-[11px] space-y-1">
                              <div className="font-semibold text-slate-700 dark:text-slate-300">
                                Nhật ký kiểm tra & đối chiếu chứng từ ({p.auditTrail?.length || 0}):
                              </div>
                              {(p.auditTrail || []).map((entry, idx) => (
                                <div
                                  key={idx}
                                  className="flex items-center justify-between text-slate-500 dark:text-slate-400 border-b border-slate-200/60 dark:border-slate-800/60 pb-1 last:border-0"
                                >
                                  <span>
                                    <strong className="text-slate-700 dark:text-slate-300">
                                      {entry.by}
                                    </strong>
                                    : {entry.detail}
                                  </span>
                                  <span className="font-mono text-[10px]">
                                    {new Date(entry.at).toLocaleString()}
                                  </span>
                                </div>
                              ))}
                            </div>
                          </td>
                        </tr>
                      )}
                    </React.Fragment>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
};
