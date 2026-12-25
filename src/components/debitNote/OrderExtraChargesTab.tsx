import React, { useMemo, useState } from 'react';
import {
  AlertCircle,
  Check,
  CheckCircle2,
  Edit3,
  FilePlus2,
  Lock,
  Plus,
  Receipt,
  Sparkles,
  Trash2,
  Wallet,
  X,
} from 'lucide-react';
import { LineItem, QuoteData } from '../../types/logistics';
import { DebitNoteItem, DebitNoteRecord } from '../../types/debitNote';
import {
  DISBURSEMENT_CATEGORY_LABELS,
  DISBURSEMENT_PRESETS,
  DISBURSEMENT_STATUS_META,
  DisbursementCategory,
  DisbursementFundingSource,
  DisbursementPreset,
  ShipmentDisbursementRecord,
} from '../../types/shipmentDisbursement';
import { ShipmentDisbursementService } from '../../services/shipment/shipmentDisbursementService';
import { formatUSD, formatVND } from '../../utils/formatters';

interface OrderExtraChargesTabProps {
  quote: QuoteData;
  currentDebitNote: DebitNoteRecord;
  allDebitNotesForQuote: DebitNoteRecord[];
  disbursements: ShipmentDisbursementRecord[];
  onRefreshDisbursements: () => void;
  onCreateSupplementaryDn: (params: {
    items: DebitNoteItem[];
    disbursementIds: string[];
    debitNoteType: 'DISBURSEMENT_ONLY' | 'SUPPLEMENTARY';
    reason: string;
  }) => void;
  onAppendToCurrentDn: (params: {
    items: DebitNoteItem[];
    disbursementIds: string[];
  }) => void;
}

type ChargeEntryType = 'DISBURSEMENT' | 'INCIDENTAL' | 'INTERNAL';
type LedgerFilter = 'ALL' | 'UNBILLED' | 'BILLED' | 'INTERNAL';

const EXTRA_INCIDENTAL_PRESETS: Array<{
  code: string;
  title: string;
  category: DisbursementCategory;
  unit: string;
  vatRate: number;
  payee: string;
  defaultPriceVnd: number;
}> = [
  { code: 'INC_OVERTIME', title: 'Phí làm hàng / giao nhận ngoài giờ', category: 'LABOR_HANDLING', unit: 'lô', vatRate: 8, payee: 'Hiện trường / Cảng', defaultPriceVnd: 600000 },
  { code: 'INC_TRUCK_WAIT', title: 'Phí neo xe / chờ đóng trả hàng', category: 'TRUCKING_ADVANCE', unit: 'giờ', vatRate: 8, payee: 'Nhà xe', defaultPriceVnd: 250000 },
  { code: 'INC_FUMIGATION', title: 'Phí hun trùng / kiểm dịch phát sinh', category: 'INSPECTION', unit: 'cont', vatRate: 8, payee: 'Đơn vị hun trùng', defaultPriceVnd: 450000 },
  { code: 'INC_VGM', title: 'Phí cân điện tử VGM phát sinh', category: 'PORT_LOLO', unit: 'cont', vatRate: 8, payee: 'Trạm cân cảng', defaultPriceVnd: 150000 },
  { code: 'INC_SEAL', title: 'Phí mua chì niêm phong bổ sung', category: 'DO_BL_FEE', unit: 'cái', vatRate: 8, payee: 'Hãng tàu', defaultPriceVnd: 220000 },
];

export const OrderExtraChargesTab: React.FC<OrderExtraChargesTabProps> = ({
  quote,
  currentDebitNote,
  allDebitNotesForQuote,
  disbursements,
  onRefreshDisbursements,
  onCreateSupplementaryDn,
  onAppendToCurrentDn,
}) => {
  const effectiveExchangeRate = currentDebitNote.exchangeRate || quote.exchangeRate || 25400;
  const effectiveShipmentId = currentDebitNote.shipmentId || `ORDER_${quote.id}`;
  const effectiveShipmentNumber = currentDebitNote.shipmentNumber || quote.quoteNumber;
  const actorName = currentDebitNote.preparedBy || quote.customer?.salesPerson || 'Kế toán / Sales';

  // Form state
  const [entryType, setEntryType] = useState<ChargeEntryType>('DISBURSEMENT');
  const [editingId, setEditingId] = useState<string | null>(null);
  const [title, setTitle] = useState('');
  const [code, setCode] = useState('DISB');
  const [category, setCategory] = useState<DisbursementCategory>('PORT_LOLO');
  const [unit, setUnit] = useState('lô');
  const [quantity, setQuantity] = useState<number>(1);
  const [unitPrice, setUnitPrice] = useState<number>(0);
  const [currency, setCurrency] = useState<'VND' | 'USD'>('VND');
  const [vatRate, setVatRate] = useState<number>(8);
  const [fundingSource, setFundingSource] = useState<DisbursementFundingSource>('COMPANY_ACCOUNT');
  const [payeeName, setPayeeName] = useState('');
  const [receiptRef, setReceiptRef] = useState('');
  const [disbursementDate, setDisbursementDate] = useState(() => new Date().toISOString().split('T')[0]);
  const [notes, setNotes] = useState('');
  const [supplementaryReason, setSupplementaryReason] = useState('');

  // Ledger state
  const [filter, setFilter] = useState<LedgerFilter>('ALL');
  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<{ type: 'success' | 'error'; text: string } | null>(null);

  const notify = (text: string, type: 'success' | 'error' = 'success') => {
    setFeedback({ type, text });
    window.setTimeout(() => {
      setFeedback((curr) => (curr?.text === text ? null : curr));
    }, 3200);
  };

  // Metrics
  const metrics = useMemo(() => {
    let unbilledVnd = 0;
    let unbilledCount = 0;
    let billedVnd = 0;
    let billedCount = 0;
    let internalVnd = 0;
    let internalCount = 0;

    for (const r of disbursements) {
      if (!r.isReimbursable || r.status === 'INTERNAL_ABSORBED') {
        internalVnd += r.totalVndEquivalent || 0;
        internalCount++;
      } else if (r.status === 'UNBILLED') {
        unbilledVnd += r.totalVndEquivalent || 0;
        unbilledCount++;
      } else {
        billedVnd += r.totalVndEquivalent || 0;
        billedCount++;
      }
    }
    return { unbilledVnd, unbilledCount, billedVnd, billedCount, internalVnd, internalCount };
  }, [disbursements]);

  // Filtered ledger list
  const filteredRecords = useMemo(() => {
    return disbursements.filter((r) => {
      if (filter === 'UNBILLED') return r.isReimbursable && r.status === 'UNBILLED';
      if (filter === 'BILLED') return r.isReimbursable && r.status !== 'UNBILLED' && r.status !== 'INTERNAL_ABSORBED';
      if (filter === 'INTERNAL') return !r.isReimbursable || r.status === 'INTERNAL_ABSORBED';
      return true;
    });
  }, [disbursements, filter]);

  // Anti-double-billing scan: find base quote items never included in any active Debit Note
  const missedQuoteItems = useMemo(() => {
    const activeDns = allDebitNotesForQuote.filter((dn) => dn.status !== 'CANCELLED');
    const billedIds = new Set<string>();
    const billedSignatures = new Set<string>();

    for (const dn of activeDns) {
      for (const it of dn.items || []) {
        if (it.sourceQuoteItemId) billedIds.add(it.sourceQuoteItemId);
        const sig = `${(it.code || '').trim().toUpperCase()}::${(it.description || '').trim().toLowerCase()}`;
        billedSignatures.add(sig);
      }
    }

    return (quote.items || []).filter((item) => {
      if (item.id && billedIds.has(item.id)) return false;
      const sig = `${(item.code || '').trim().toUpperCase()}::${(item.description || '').trim().toLowerCase()}`;
      return !billedSignatures.has(sig);
    });
  }, [quote.items, allDebitNotesForQuote]);

  const unbilledRecords = useMemo(
    () => disbursements.filter((r) => r.isReimbursable && r.status === 'UNBILLED'),
    [disbursements]
  );

  const selectedRecords = useMemo(
    () => unbilledRecords.filter((r) => selectedIds.includes(r.id)),
    [unbilledRecords, selectedIds]
  );

  const selectedTotalVnd = useMemo(
    () => selectedRecords.reduce((sum, r) => sum + (r.totalVndEquivalent || 0), 0),
    [selectedRecords]
  );

  const resetForm = () => {
    setEditingId(null);
    setEntryType('DISBURSEMENT');
    setTitle('');
    setCode('DISB');
    setCategory('PORT_LOLO');
    setUnit('lô');
    setQuantity(1);
    setUnitPrice(0);
    setCurrency('VND');
    setVatRate(8);
    setPayeeName('');
    setReceiptRef('');
    setNotes('');
  };

  const handleApplyDisbPreset = (preset: DisbursementPreset) => {
    setEditingId(null);
    setEntryType('DISBURSEMENT');
    setCode(preset.code);
    setTitle(preset.titleVi);
    setCategory(preset.category);
    setUnit(preset.unit);
    setCurrency(preset.defaultCurrency);
    setVatRate(preset.defaultVatRate);
    setPayeeName(preset.defaultPayee);
  };

  const handleApplyIncPreset = (preset: (typeof EXTRA_INCIDENTAL_PRESETS)[number]) => {
    setEditingId(null);
    setEntryType('INCIDENTAL');
    setCode(preset.code);
    setTitle(preset.title);
    setCategory(preset.category);
    setUnit(preset.unit);
    setCurrency('VND');
    setVatRate(preset.vatRate);
    setPayeeName(preset.payee);
    setUnitPrice(preset.defaultPriceVnd);
  };

  const handleEditRecord = (rec: ShipmentDisbursementRecord) => {
    setEditingId(rec.id);
    if (!rec.isReimbursable || rec.status === 'INTERNAL_ABSORBED') {
      setEntryType('INTERNAL');
    } else if (rec.code?.startsWith('INC_')) {
      setEntryType('INCIDENTAL');
    } else {
      setEntryType('DISBURSEMENT');
    }
    setTitle(rec.title);
    setCode(rec.code);
    setCategory(rec.category);
    setUnit(rec.unit);
    setQuantity(rec.quantity);
    setUnitPrice(rec.unitPrice);
    setCurrency(rec.currency);
    setVatRate(rec.vatRate);
    setFundingSource(rec.fundingSource || 'COMPANY_ACCOUNT');
    setPayeeName(rec.payeeName || '');
    setReceiptRef(rec.receiptRef || '');
    setDisbursementDate(rec.disbursementDate || new Date().toISOString().split('T')[0]);
    setNotes(rec.notes || '');
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!title.trim()) {
      notify('Vui lòng nhập tên khoản chi ngoài hoặc phát sinh.', 'error');
      return;
    }
    if (!Number.isFinite(Number(unitPrice)) || Number(unitPrice) <= 0) {
      notify('Đơn giá phải lớn hơn 0.', 'error');
      return;
    }

    const normalizedCode =
      entryType === 'INCIDENTAL' && !code.trim().startsWith('INC_')
        ? `INC_${(code.trim() || 'EXTRA').toUpperCase()}`
        : (code.trim() || (entryType === 'INCIDENTAL' ? 'INC_EXTRA' : 'DISB')).toUpperCase();

    const saved = ShipmentDisbursementService.upsertDisbursement(
      {
        id: editingId || undefined,
        companyId: quote.company?.name || 'company_profile',
        expenseScope: 'SHIPMENT',
        shipmentId: effectiveShipmentId,
        shipmentNumber: effectiveShipmentNumber,
        quotationId: quote.id,
        quotationNumber: quote.quoteNumber,
        customerId: quote.customer?.id || quote.customer?.companyName || 'customer',
        customerName: quote.customer?.companyName || quote.customer?.customerName || 'Khách hàng',
        code: normalizedCode,
        title: title.trim(),
        category,
        unit: unit.trim() || 'lô',
        quantity: Math.max(0.01, Number(quantity) || 1),
        unitPrice: Math.max(0, Number(unitPrice) || 0),
        currency,
        vatRate: Number(vatRate) || 0,
        exchangeRate: effectiveExchangeRate,
        disbursementDate: disbursementDate || new Date().toISOString().split('T')[0],
        advancedBy: actorName,
        payeeName: payeeName.trim() || 'Đơn vị dịch vụ / Cảng',
        receiptRef: receiptRef.trim(),
        notes: notes.trim() || undefined,
        fundingSource,
        payerPersonName: fundingSource === 'PERSONAL_ACCOUNT' ? actorName : undefined,
        isReimbursable: entryType !== 'INTERNAL',
        createdBy: actorName,
      },
      actorName
    );

    onRefreshDisbursements();
    if (!editingId && saved.isReimbursable && saved.status === 'UNBILLED') {
      setSelectedIds((prev) => Array.from(new Set([...prev, saved.id])));
    }
    notify(editingId ? `Đã cập nhật khoản "${saved.title}".` : `Đã thêm "${saved.title}" vào danh sách riêng của đơn hàng.`);
    resetForm();
  };

  const handleConfirmDelete = (id: string) => {
    const ok = ShipmentDisbursementService.softDeleteDisbursement(id, actorName);
    setConfirmDeleteId(null);
    if (ok) {
      setSelectedIds((prev) => prev.filter((sid) => sid !== id));
      onRefreshDisbursements();
      notify('Đã xóa mềm khoản chi khỏi đơn hàng.');
    }
  };

  const toggleSelect = (id: string) => {
    setSelectedIds((prev) => (prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]));
  };

  const toggleSelectAllUnbilled = () => {
    if (selectedIds.length === unbilledRecords.length && unbilledRecords.length > 0) {
      setSelectedIds([]);
    } else {
      setSelectedIds(unbilledRecords.map((r) => r.id));
    }
  };

  const handleCreateSeparateDebitNote = () => {
    if (selectedRecords.length === 0) return;
    const dnItems = selectedRecords.map((d) => ShipmentDisbursementService.toDebitNoteItem(d));
    const hasDisb = selectedRecords.some((r) => !r.code?.startsWith('INC_'));
    onCreateSupplementaryDn({
      items: dnItems,
      disbursementIds: selectedRecords.map((r) => r.id),
      debitNoteType: hasDisb ? 'DISBURSEMENT_ONLY' : 'SUPPLEMENTARY',
      reason: supplementaryReason.trim() || 'Thu hồi riêng các khoản phí chi ngoài & phát sinh thực tế của đơn hàng',
    });
    setSelectedIds([]);
    setSupplementaryReason('');
  };

  const handleAppendSelectedToCurrent = () => {
    if (selectedRecords.length === 0) return;
    const dnItems = selectedRecords.map((d) => ShipmentDisbursementService.toDebitNoteItem(d));
    onAppendToCurrentDn({
      items: dnItems,
      disbursementIds: selectedRecords.map((r) => r.id),
    });
    setSelectedIds([]);
    notify(`Đã gộp ${dnItems.length} phí vào Debit Note đang mở (${currentDebitNote.debitNoteNumber}).`);
  };

  const handleBillMissedQuoteItems = (items: LineItem[]) => {
    const mapped: DebitNoteItem[] = items.map((it) => {
      const qty = it.quantity || 1;
      const price = it.unitPrice || 0;
      const curr = (it.currency === 'VND' ? 'VND' : 'USD') as 'USD' | 'VND';
      const amount = (curr === 'VND' ? it.amountVnd : it.amountUsd) || qty * price;
      const vr = Number(it.vatRate) || 0;
      const vatAmt = Math.round(((amount * vr) / 100) * 100) / 100;
      return {
        id: `dni_miss_${it.id || Math.random().toString(36).slice(2, 8)}`,
        code: it.code || 'CHG',
        description: it.description || 'Phí bổ sung từ báo giá gốc',
        category: it.category || 'OTHER',
        unit: it.unit || 'lô',
        quantity: qty,
        currency: curr,
        unitPrice: price,
        amount,
        vatRate: vr,
        vatAmount: vatAmt,
        totalAmount: amount + vatAmt,
        exchangeRate: effectiveExchangeRate,
        isCustomCharge: false,
        chargeKind: 'QUOTE_BASE',
        sourceQuoteItemId: it.id,
        notes: 'Khoản phí còn sót trong báo giá gốc chưa xuất Debit Note',
      };
    });
    onCreateSupplementaryDn({
      items: mapped,
      disbursementIds: [],
      debitNoteType: 'SUPPLEMENTARY',
      reason: 'Thu bổ sung các hạng mục còn sót lại trên báo giá gốc',
    });
  };

  const previewAmount = (Number(quantity) || 0) * (Number(unitPrice) || 0);
  const previewTotal = previewAmount + (previewAmount * (Number(vatRate) || 0)) / 100;

  return (
    <div className="space-y-4">
      {/* Inline Feedback Toast */}
      {feedback && (
        <div
          className={`flex items-center justify-between gap-2 px-3.5 py-2 rounded-xl border text-xs font-medium ${
            feedback.type === 'success'
              ? 'bg-emerald-50 border-emerald-200 text-emerald-800'
              : 'bg-rose-50 border-rose-200 text-rose-800'
          }`}
        >
          <span className="flex items-center gap-2">
            {feedback.type === 'success' ? (
              <CheckCircle2 className="w-4 h-4 shrink-0" />
            ) : (
              <AlertCircle className="w-4 h-4 shrink-0" />
            )}
            {feedback.text}
          </span>
          <button
            type="button"
            onClick={() => setFeedback(null)}
            className="text-current opacity-60 hover:opacity-100 cursor-pointer"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      )}

      {/* KPI Summary Strip */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
        <div className="bg-amber-50/70 border border-amber-200 rounded-xl p-3.5 flex items-center justify-between">
          <div>
            <p className="text-[11px] font-semibold uppercase tracking-wide text-amber-800">
              Chưa lập D/N (Cần thu)
            </p>
            <p className="text-lg font-extrabold text-amber-900 font-mono tabular-nums mt-0.5">
              {formatVND(metrics.unbilledVnd)}
            </p>
          </div>
          <span className="px-2 py-1 rounded-lg bg-amber-100 text-amber-800 text-xs font-bold tabular-nums">
            {metrics.unbilledCount} mục
          </span>
        </div>

        <div className="bg-blue-50/70 border border-blue-200 rounded-xl p-3.5 flex items-center justify-between">
          <div>
            <p className="text-[11px] font-semibold uppercase tracking-wide text-blue-800">
              Đã đưa lên Debit Note
            </p>
            <p className="text-lg font-extrabold text-blue-900 font-mono tabular-nums mt-0.5">
              {formatVND(metrics.billedVnd)}
            </p>
          </div>
          <span className="px-2 py-1 rounded-lg bg-blue-100 text-blue-800 text-xs font-bold tabular-nums">
            {metrics.billedCount} mục
          </span>
        </div>

        <div className="bg-slate-50 border border-slate-200 rounded-xl p-3.5 flex items-center justify-between">
          <div>
            <p className="text-[11px] font-semibold uppercase tracking-wide text-slate-600">
              Chi nội bộ (Không thu khách)
            </p>
            <p className="text-lg font-extrabold text-slate-800 font-mono tabular-nums mt-0.5">
              {formatVND(metrics.internalVnd)}
            </p>
          </div>
          <span className="px-2 py-1 rounded-lg bg-slate-200/80 text-slate-700 text-xs font-bold tabular-nums">
            {metrics.internalCount} mục
          </span>
        </div>
      </div>

      {/* Missed Base Quote Fees Banner */}
      {missedQuoteItems.length > 0 && (
        <div className="bg-violet-50 border border-violet-200 rounded-xl p-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="space-y-0.5">
            <div className="flex items-center gap-1.5 text-xs font-bold text-violet-900">
              <Sparkles className="w-4 h-4 text-violet-600" />
              <span>Phát hiện {missedQuoteItems.length} phí trong báo giá gốc chưa xuất Debit Note nào</span>
            </div>
            <p className="text-[11px] text-violet-700">
              {missedQuoteItems.slice(0, 3).map((i) => i.description).join(' • ')}
              {missedQuoteItems.length > 3 ? ` (+${missedQuoteItems.length - 3} phí khác)` : ''}
            </p>
          </div>
          <button
            type="button"
            onClick={() => handleBillMissedQuoteItems(missedQuoteItems)}
            className="shrink-0 inline-flex items-center gap-1.5 px-3 py-1.5 bg-violet-600 hover:bg-violet-700 text-white text-xs font-semibold rounded-lg transition-colors cursor-pointer"
          >
            <FilePlus2 className="w-3.5 h-3.5" />
            <span>Tạo D/N Bổ Sung Cho Phí Sót</span>
          </button>
        </div>
      )}

      {/* Dedicated Form: Create / Edit Out-of-Pocket & Incidental Charge */}
      <form onSubmit={handleSubmit} className="bg-white border border-slate-200 rounded-xl p-4 space-y-3.5 shadow-xs">
        <div className="flex flex-wrap items-center justify-between gap-2 pb-2.5 border-b border-slate-100">
          <div className="flex items-center gap-2">
            <Wallet className="w-4 h-4 text-blue-600" />
            <h3 className="text-xs font-bold uppercase tracking-wide text-slate-900">
              {editingId ? 'Chỉnh Sửa Khoản Phí Chi Ngoài / Phát Sinh' : 'Thêm Riêng Phí Chi Ngoài & Phát Sinh Cho Đơn Hàng'}
            </h3>
          </div>

          <div className="inline-flex rounded-lg bg-slate-100 p-0.5 text-[11px] font-semibold">
            <button
              type="button"
              onClick={() => setEntryType('DISBURSEMENT')}
              className={`px-2.5 py-1 rounded-md transition-colors cursor-pointer ${
                entryType === 'DISBURSEMENT'
                  ? 'bg-white text-blue-700 shadow-xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              Chi ngoài / Chi hộ
            </button>
            <button
              type="button"
              onClick={() => setEntryType('INCIDENTAL')}
              className={`px-2.5 py-1 rounded-md transition-colors cursor-pointer ${
                entryType === 'INCIDENTAL'
                  ? 'bg-white text-violet-700 shadow-xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              Phát sinh thực tế
            </button>
            <button
              type="button"
              onClick={() => setEntryType('INTERNAL')}
              className={`px-2.5 py-1 rounded-md transition-colors cursor-pointer ${
                entryType === 'INTERNAL'
                  ? 'bg-white text-slate-900 shadow-xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              Nội bộ tự chịu
            </button>
          </div>
        </div>

        {/* 1-Click Preset Chips */}
        <div className="flex flex-wrap items-center gap-1.5">
          <span className="text-[10.5px] font-semibold text-slate-400 mr-1">Chọn nhanh:</span>
          {(entryType === 'INCIDENTAL' ? EXTRA_INCIDENTAL_PRESETS : DISBURSEMENT_PRESETS.slice(0, 6)).map((p: any) => {
            const label = p.title || p.titleVi;
            return (
              <button
                key={p.code}
                type="button"
                onClick={() => (entryType === 'INCIDENTAL' ? handleApplyIncPreset(p) : handleApplyDisbPreset(p))}
                className="px-2 py-1 text-[10.5px] font-medium rounded-md border border-slate-200 bg-slate-50 hover:bg-blue-50 hover:border-blue-300 hover:text-blue-700 text-slate-700 transition-colors cursor-pointer"
              >
                + {label.replace(' chi hộ', '').replace(' phát sinh', '')}
              </button>
            );
          })}
        </div>

        {/* Form Inputs */}
        <div className="grid grid-cols-1 sm:grid-cols-12 gap-2.5">
          <div className="sm:col-span-5">
            <label className="block text-[10.5px] font-semibold text-slate-500 mb-0.5">
              Tên khoản phí *
            </label>
            <input
              type="text"
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder="VD: Phí nâng hạ LOLO / Kiểm hóa phát sinh / Lưu bãi..."
              className="w-full px-2.5 py-1.5 text-xs border border-slate-200 rounded-lg focus:outline-none focus:ring-1 focus:ring-blue-500"
            />
          </div>

          <div className="sm:col-span-2">
            <label className="block text-[10.5px] font-semibold text-slate-500 mb-0.5">Mã phí</label>
            <input
              type="text"
              value={code}
              onChange={(e) => setCode(e.target.value)}
              placeholder="LOLO / DEM"
              className="w-full px-2.5 py-1.5 text-xs font-mono border border-slate-200 rounded-lg focus:outline-none focus:ring-1 focus:ring-blue-500"
            />
          </div>

          <div className="sm:col-span-3">
            <label className="block text-[10.5px] font-semibold text-slate-500 mb-0.5">Nhóm chi phí</label>
            <select
              value={category}
              onChange={(e) => setCategory(e.target.value as DisbursementCategory)}
              className="w-full px-2 py-1.5 text-xs bg-white border border-slate-200 rounded-lg focus:outline-none focus:ring-1 focus:ring-blue-500"
            >
              {(Object.keys(DISBURSEMENT_CATEGORY_LABELS) as DisbursementCategory[]).map((cat) => (
                <option key={cat} value={cat}>
                  {DISBURSEMENT_CATEGORY_LABELS[cat].vi}
                </option>
              ))}
            </select>
          </div>

          <div className="sm:col-span-2">
            <label className="block text-[10.5px] font-semibold text-slate-500 mb-0.5">Ngày chi</label>
            <input
              type="date"
              value={disbursementDate}
              onChange={(e) => setDisbursementDate(e.target.value)}
              className="w-full px-2 py-1.5 text-xs border border-slate-200 rounded-lg focus:outline-none focus:ring-1 focus:ring-blue-500"
            />
          </div>

          <div className="sm:col-span-2">
            <label className="block text-[10.5px] font-semibold text-slate-500 mb-0.5">SL</label>
            <input
              type="number"
              min="0.01"
              step="any"
              value={quantity}
              onChange={(e) => setQuantity(Number(e.target.value))}
              className="w-full px-2.5 py-1.5 text-xs font-mono tabular-nums border border-slate-200 rounded-lg focus:outline-none focus:ring-1 focus:ring-blue-500"
            />
          </div>

          <div className="sm:col-span-2">
            <label className="block text-[10.5px] font-semibold text-slate-500 mb-0.5">ĐVT</label>
            <input
              type="text"
              value={unit}
              onChange={(e) => setUnit(e.target.value)}
              placeholder="cont / lô / ngày"
              className="w-full px-2.5 py-1.5 text-xs border border-slate-200 rounded-lg focus:outline-none focus:ring-1 focus:ring-blue-500"
            />
          </div>

          <div className="sm:col-span-3">
            <label className="block text-[10.5px] font-semibold text-slate-500 mb-0.5">Đơn giá *</label>
            <input
              type="number"
              min="0"
              step="any"
              value={unitPrice || ''}
              onChange={(e) => setUnitPrice(Number(e.target.value))}
              placeholder="0"
              className="w-full px-2.5 py-1.5 text-xs font-mono font-semibold tabular-nums border border-slate-200 rounded-lg focus:outline-none focus:ring-1 focus:ring-blue-500"
            />
          </div>

          <div className="sm:col-span-2">
            <label className="block text-[10.5px] font-semibold text-slate-500 mb-0.5">Tiền tệ</label>
            <select
              value={currency}
              onChange={(e) => setCurrency(e.target.value as 'VND' | 'USD')}
              className="w-full px-2 py-1.5 text-xs font-semibold bg-white border border-slate-200 rounded-lg focus:outline-none focus:ring-1 focus:ring-blue-500"
            >
              <option value="VND">VND</option>
              <option value="USD">USD</option>
            </select>
          </div>

          <div className="sm:col-span-1">
            <label className="block text-[10.5px] font-semibold text-slate-500 mb-0.5">VAT</label>
            <select
              value={vatRate}
              onChange={(e) => setVatRate(Number(e.target.value))}
              className="w-full px-1.5 py-1.5 text-xs bg-white border border-slate-200 rounded-lg focus:outline-none focus:ring-1 focus:ring-blue-500"
            >
              <option value={0}>0%</option>
              <option value={5}>5%</option>
              <option value={8}>8%</option>
              <option value={10}>10%</option>
            </select>
          </div>

          <div className="sm:col-span-2">
            <label className="block text-[10.5px] font-semibold text-slate-500 mb-0.5">Nguồn chi</label>
            <select
              value={fundingSource}
              onChange={(e) => setFundingSource(e.target.value as DisbursementFundingSource)}
              className="w-full px-2 py-1.5 text-xs bg-white border border-slate-200 rounded-lg focus:outline-none focus:ring-1 focus:ring-blue-500"
            >
              <option value="COMPANY_ACCOUNT">TK Công ty</option>
              <option value="PERSONAL_ACCOUNT">TK Cá nhân</option>
            </select>
          </div>

          <div className="sm:col-span-4">
            <label className="block text-[10.5px] font-semibold text-slate-500 mb-0.5">Đơn vị nhận tiền</label>
            <input
              type="text"
              value={payeeName}
              onChange={(e) => setPayeeName(e.target.value)}
              placeholder="Hãng tàu / Cảng / Chi cục HQ / Nhà xe"
              className="w-full px-2.5 py-1.5 text-xs border border-slate-200 rounded-lg focus:outline-none focus:ring-1 focus:ring-blue-500"
            />
          </div>

          <div className="sm:col-span-3">
            <label className="block text-[10.5px] font-semibold text-slate-500 mb-0.5">Số biên lai / Hóa đơn</label>
            <input
              type="text"
              value={receiptRef}
              onChange={(e) => setReceiptRef(e.target.value)}
              placeholder="VD: HD-002193 / UNC..."
              className="w-full px-2.5 py-1.5 text-xs font-mono border border-slate-200 rounded-lg focus:outline-none focus:ring-1 focus:ring-blue-500"
            />
          </div>

          <div className="sm:col-span-5">
            <label className="block text-[10.5px] font-semibold text-slate-500 mb-0.5">Ghi chú gửi khách (tùy chọn)</label>
            <input
              type="text"
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              placeholder="Giải thích ngắn để khách duyệt thanh toán nhanh..."
              className="w-full px-2.5 py-1.5 text-xs border border-slate-200 rounded-lg focus:outline-none focus:ring-1 focus:ring-blue-500"
            />
          </div>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-slate-100">
          <div className="text-xs text-slate-600">
            Thành tiền gồm VAT:{' '}
            <strong className="font-mono text-slate-900 tabular-nums">
              {currency === 'USD' ? formatUSD(previewTotal) : formatVND(previewTotal)}
            </strong>
          </div>

          <div className="flex items-center gap-2">
            {editingId && (
              <button
                type="button"
                onClick={resetForm}
                className="px-3 py-1.5 text-xs font-semibold text-slate-600 bg-slate-100 hover:bg-slate-200 rounded-lg cursor-pointer"
              >
                Hủy sửa
              </button>
            )}
            <button
              type="submit"
              className="inline-flex items-center gap-1.5 px-3.5 py-1.5 bg-slate-900 hover:bg-slate-800 text-white text-xs font-bold rounded-lg transition-colors cursor-pointer"
            >
              <Plus className="w-3.5 h-3.5" />
              <span>{editingId ? 'Lưu Cập Nhật' : 'Thêm Vào Sổ Chi Ngoài'}</span>
            </button>
          </div>
        </div>
      </form>

      {/* Ledger Filter + Bulk Supplementary D/N Bar */}
      <div className="bg-white border border-slate-200 rounded-xl overflow-hidden shadow-xs">
        <div className="px-4 py-3 border-b border-slate-200 flex flex-wrap items-center justify-between gap-3 bg-slate-50/70">
          <div className="flex items-center gap-1.5 flex-wrap">
            {([
              { id: 'ALL', label: `Tất cả (${disbursements.length})` },
              { id: 'UNBILLED', label: `Chưa lập D/N (${metrics.unbilledCount})` },
              { id: 'BILLED', label: `Đã lên D/N (${metrics.billedCount})` },
              { id: 'INTERNAL', label: `Nội bộ (${metrics.internalCount})` },
            ] as const).map((tab) => (
              <button
                key={tab.id}
                type="button"
                onClick={() => setFilter(tab.id)}
                className={`px-2.5 py-1 rounded-lg text-[11px] font-semibold transition-colors cursor-pointer ${
                  filter === tab.id
                    ? 'bg-slate-900 text-white'
                    : 'bg-white border border-slate-200 text-slate-600 hover:text-slate-900'
                }`}
              >
                {tab.label}
              </button>
            ))}
          </div>

          {unbilledRecords.length > 0 && (
            <button
              type="button"
              onClick={toggleSelectAllUnbilled}
              className="text-[11px] font-semibold text-blue-700 hover:text-blue-900 cursor-pointer"
            >
              {selectedIds.length === unbilledRecords.length ? 'Bỏ chọn tất cả' : `Chọn tất cả ${unbilledRecords.length} phí chưa lập D/N`}
            </button>
          )}
        </div>

        {/* Sticky Bulk Action Bar */}
        {selectedRecords.length > 0 && (
          <div className="px-4 py-3 bg-blue-50 border-b border-blue-200 flex flex-col lg:flex-row lg:items-center justify-between gap-3">
            <div className="flex flex-wrap items-center gap-2 text-xs text-blue-900">
              <Check className="w-4 h-4 text-blue-600" />
              <span>
                Đang chọn <strong>{selectedRecords.length}</strong> khoản phí chưa thu (~
                <strong className="font-mono tabular-nums">{formatVND(selectedTotalVnd)}</strong>)
              </span>
              <input
                type="text"
                value={supplementaryReason}
                onChange={(e) => setSupplementaryReason(e.target.value)}
                placeholder="Lý do phát sinh (ghi lên Debit Note)..."
                className="px-2.5 py-1 text-xs bg-white border border-blue-200 rounded-md w-full sm:w-64 focus:outline-none focus:ring-1 focus:ring-blue-500"
              />
            </div>

            <div className="flex items-center gap-2 shrink-0 flex-wrap">
              <button
                type="button"
                onClick={handleAppendSelectedToCurrent}
                className="px-3 py-1.5 bg-white hover:bg-blue-100 text-blue-700 border border-blue-300 text-xs font-semibold rounded-lg transition-colors cursor-pointer"
              >
                Gộp vào D/N Đang Mở
              </button>
              <button
                type="button"
                onClick={handleCreateSeparateDebitNote}
                className="inline-flex items-center gap-1.5 px-3.5 py-1.5 bg-blue-600 hover:bg-blue-700 text-white text-xs font-bold rounded-lg shadow-xs transition-colors cursor-pointer"
              >
                <FilePlus2 className="w-3.5 h-3.5" />
                <span>Tạo Debit Note Chi Ngoài / Bổ Sung Riêng</span>
              </button>
            </div>
          </div>
        )}

        {/* Table */}
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse text-xs">
            <thead>
              <tr className="bg-slate-50 border-b border-slate-200 text-[10.5px] font-bold uppercase tracking-wide text-slate-500">
                <th className="px-3 py-2.5 w-9 text-center">Chọn</th>
                <th className="px-3 py-2.5">Khoản phí & Chứng từ</th>
                <th className="px-3 py-2.5">Phân loại</th>
                <th className="px-3 py-2.5 text-right">SL × Đơn giá</th>
                <th className="px-3 py-2.5 text-right">VAT</th>
                <th className="px-3 py-2.5 text-right">Tổng tiền</th>
                <th className="px-3 py-2.5">Trạng thái thu</th>
                <th className="px-3 py-2.5 text-right w-24">Thao tác</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {filteredRecords.length === 0 ? (
                <tr>
                  <td colSpan={8} className="py-10 px-4 text-center text-slate-400">
                    <Receipt className="w-8 h-8 mx-auto mb-2 text-slate-300" />
                    <p className="text-xs font-medium text-slate-500">
                      Chưa có khoản phí chi ngoài hoặc phát sinh nào trong mục này.
                    </p>
                    <p className="text-[11px] mt-0.5">
                      Chọn nhanh mẫu phí phía trên để ghi nhận và tách thành Debit Note riêng gửi khách.
                    </p>
                  </td>
                </tr>
              ) : (
                filteredRecords.map((rec) => {
                  const isUnbilled = rec.isReimbursable && rec.status === 'UNBILLED';
                  const isChecked = selectedIds.includes(rec.id);
                  const isIncidental = rec.code?.startsWith('INC_');
                  const statusMeta = DISBURSEMENT_STATUS_META[rec.status];

                  return (
                    <tr
                      key={rec.id}
                      className={`hover:bg-slate-50/80 transition-colors ${isChecked ? 'bg-blue-50/40' : ''}`}
                    >
                      <td className="px-3 py-2.5 text-center">
                        {isUnbilled ? (
                          <input
                            type="checkbox"
                            checked={isChecked}
                            onChange={() => toggleSelect(rec.id)}
                            className="w-4 h-4 rounded border-slate-300 text-blue-600 focus:ring-blue-500 cursor-pointer"
                          />
                        ) : (
                          <span title="Đã khóa chống thu trùng" className="inline-flex text-slate-300">
                            <Lock className="w-3.5 h-3.5" />
                          </span>
                        )}
                      </td>

                      <td className="px-3 py-2.5">
                        <div className="flex items-center gap-1.5 flex-wrap">
                          <span className="font-semibold text-slate-900">{rec.title}</span>
                          <span className="font-mono text-[10px] text-slate-400">{rec.code}</span>
                        </div>
                        <div className="text-[10.5px] text-slate-500 mt-0.5 flex flex-wrap gap-x-2">
                          <span>{rec.disbursementDate}</span>
                          {rec.payeeName && <span>• {rec.payeeName}</span>}
                          {rec.receiptRef && <span className="font-mono text-slate-700">• CT: {rec.receiptRef}</span>}
                        </div>
                      </td>

                      <td className="px-3 py-2.5">
                        <span
                          className={`inline-flex px-2 py-0.5 rounded-md text-[10.5px] font-semibold border ${
                            !rec.isReimbursable
                              ? 'bg-slate-100 text-slate-600 border-slate-200'
                              : isIncidental
                              ? 'bg-violet-50 text-violet-700 border-violet-200'
                              : 'bg-sky-50 text-sky-700 border-sky-200'
                          }`}
                        >
                          {!rec.isReimbursable ? 'Nội bộ' : isIncidental ? 'Phát sinh' : 'Chi ngoài'}
                        </span>
                      </td>

                      <td className="px-3 py-2.5 text-right font-mono tabular-nums text-slate-700">
                        {rec.quantity} × {rec.currency === 'USD' ? formatUSD(rec.unitPrice) : formatVND(rec.unitPrice)}
                      </td>

                      <td className="px-3 py-2.5 text-right font-mono tabular-nums text-slate-500">
                        {rec.vatRate}%
                      </td>

                      <td className="px-3 py-2.5 text-right font-mono font-bold tabular-nums text-slate-900">
                        {rec.currency === 'USD' ? formatUSD(rec.totalAmount) : formatVND(rec.totalAmount)}
                        {rec.currency === 'USD' && (
                          <div className="text-[10px] font-normal text-slate-400">
                            ≈ {formatVND(rec.totalVndEquivalent)}
                          </div>
                        )}
                      </td>

                      <td className="px-3 py-2.5">
                        <span className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-[10.5px] font-semibold border ${statusMeta.badgeClass}`}>
                          <span className={`w-1.5 h-1.5 rounded-full ${statusMeta.dotClass}`} />
                          {statusMeta.vi}
                        </span>
                        {rec.debitNoteNumber && (
                          <div className="text-[10px] font-mono text-blue-700 mt-0.5">
                            {rec.debitNoteNumber}
                          </div>
                        )}
                      </td>

                      <td className="px-3 py-2.5 text-right">
                        {confirmDeleteId === rec.id ? (
                          <div className="inline-flex items-center gap-1">
                            <button
                              type="button"
                              onClick={() => handleConfirmDelete(rec.id)}
                              className="px-2 py-0.5 bg-rose-600 text-white text-[10px] font-bold rounded cursor-pointer"
                            >
                              Xóa
                            </button>
                            <button
                              type="button"
                              onClick={() => setConfirmDeleteId(null)}
                              className="px-1.5 py-0.5 bg-slate-200 text-slate-700 text-[10px] font-semibold rounded cursor-pointer"
                            >
                              Hủy
                            </button>
                          </div>
                        ) : (
                          <div className="inline-flex items-center gap-1">
                            <button
                              type="button"
                              onClick={() => handleEditRecord(rec)}
                              className="p-1 text-slate-400 hover:text-blue-600 rounded cursor-pointer"
                              title="Chỉnh sửa"
                            >
                              <Edit3 className="w-3.5 h-3.5" />
                            </button>
                            <button
                              type="button"
                              onClick={() => setConfirmDeleteId(rec.id)}
                              className="p-1 text-slate-400 hover:text-rose-600 rounded cursor-pointer"
                              title="Xóa mềm"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          </div>
                        )}
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
};
