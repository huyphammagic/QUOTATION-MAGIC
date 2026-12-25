import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  AlertCircle,
  Check,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Clock,
  Copy,
  Edit3,
  FileDown,
  FilePlus2,
  FileSpreadsheet,
  LayoutGrid,
  Lock,
  Plus,
  Receipt,
  RotateCcw,
  Search,
  ShieldCheck,
  Table2,
  Trash2,
  Wallet,
  X,
} from 'lucide-react';
import { CompanyProfile, QuoteData } from '../../types/logistics';
import {
  DISBURSEMENT_CATEGORY_LABELS,
  DISBURSEMENT_PRESETS,
  DISBURSEMENT_STATUS_META,
  DisbursementCategory,
  DisbursementFundingSource,
  DisbursementPreset,
  DisbursementStatus,
  ExpenseInvoiceDocType,
  FUNDING_SOURCE_META,
  INVOICE_DOC_TYPE_META,
  REIMBURSEMENT_STATUS_META,
  ShipmentDisbursementRecord,
} from '../../types/shipmentDisbursement';
import {
  ShipmentDisbursementService,
  resolveFundingSource,
  resolveInvoiceDocType,
  resolveReimbursementStatus,
} from '../../services/shipment/shipmentDisbursementService';
import {
  DebitNoteService,
  createSupplementaryDebitNoteFromQuote,
} from '../../services/debitNote/debitNoteService';
import {
  exportLocalDisbursementExcel,
  exportLocalDisbursementPdf,
} from '../../utils/exportLocalDisbursementReport';
import { formatUSD, formatVND } from '../../utils/formatters';

interface OrderLocalDisbursementSheetProps {
  quote: QuoteData;
  companyProfile?: CompanyProfile;
  onOpenDebitNote?: (quote: QuoteData, debitNoteId?: string, tab?: 'editor' | 'preview') => void;
  onBackToMainQuote?: () => void;
  onOpenExpenseFundingHub?: () => void;
}

type StatusFilter = 'ALL' | 'UNPAID' | 'PAID' | 'UNBILLED' | 'BILLED' | 'INTERNAL';
type ViewMode = 'CARDS' | 'TABLE';
type FundingFilter = 'ALL' | 'COMPANY_ACCOUNT' | 'PERSONAL_ACCOUNT';
type DocTypeFilter = 'ALL' | ExpenseInvoiceDocType;

const LOCAL_EXTRA_PRESETS: Array<{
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

const TODAY_ISO = () => new Date().toISOString().split('T')[0];

export const OrderLocalDisbursementSheet: React.FC<OrderLocalDisbursementSheetProps> = ({
  quote,
  companyProfile,
  onOpenDebitNote,
  onBackToMainQuote,
  onOpenExpenseFundingHub,
}) => {
  const effectiveCompany = companyProfile || quote.company;
  const effectiveExchangeRate = quote.exchangeRate || 25400;
  const effectiveShipmentId = `ORDER_${quote.id}`;
  const effectiveShipmentNumber = quote.quoteNumber;
  const actorName = quote.customer?.salesPerson || effectiveCompany?.salesRepName || 'OPS / Kế toán';

  const companyBankOptions = useMemo(
    () => ShipmentDisbursementService.getCompanyBankOptions(effectiveCompany),
    [effectiveCompany]
  );

  // Live synced records strictly for this order/quotation
  const [records, setRecords] = useState<ShipmentDisbursementRecord[]>(() =>
    ShipmentDisbursementService.getDisbursementsForContext({
      quotationId: quote.id,
      quotationNumber: quote.quoteNumber,
    })
  );

  const loadRecords = useCallback(() => {
    const fresh = ShipmentDisbursementService.getDisbursementsForContext({
      quotationId: quote.id,
      quotationNumber: quote.quoteNumber,
    });
    setRecords(fresh);
  }, [quote.id, quote.quoteNumber]);

  useEffect(() => {
    loadRecords();
  }, [loadRecords]);

  useEffect(() => {
    const handleSync = (evt: Event) => {
      const detail = (evt as CustomEvent<{ key?: string }>)?.detail;
      if (evt.type === 'cloud-vault-module-updated' && detail?.key && detail.key !== 'shipment_disbursements') {
        return;
      }
      loadRecords();
    };
    window.addEventListener('shipment-disbursements-updated', handleSync);
    window.addEventListener('cloud-vault-module-updated', handleSync);
    window.addEventListener('cloud-vault-hydrated', handleSync);
    return () => {
      window.removeEventListener('shipment-disbursements-updated', handleSync);
      window.removeEventListener('cloud-vault-module-updated', handleSync);
      window.removeEventListener('cloud-vault-hydrated', handleSync);
    };
  }, [loadRecords]);

  // Existing Debit Notes for this quotation (for linking & anti-double-billing)
  const linkedDebitNotes = useMemo(() => {
    if (!quote.id) return [];
    return DebitNoteService.getDebitNotesForQuote(quote.id);
  }, [quote.id, records.length]);

  // Form visibility & editing state
  const [isFormExpanded, setIsFormExpanded] = useState<boolean>(true);
  const [showBreakdown, setShowBreakdown] = useState<boolean>(true);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [isReimbursable, setIsReimbursable] = useState<boolean>(true);
  const [code, setCode] = useState<string>('DISB');
  const [title, setTitle] = useState<string>('');
  const [category, setCategory] = useState<DisbursementCategory>('PORT_LOLO');
  const [unit, setUnit] = useState<string>('lô');
  const [quantity, setQuantity] = useState<number>(1);
  const [unitPrice, setUnitPrice] = useState<number>(0);
  const [currency, setCurrency] = useState<'VND' | 'USD'>('VND');
  const [vatRate, setVatRate] = useState<number>(8);
  const [disbursementDate, setDisbursementDate] = useState<string>(TODAY_ISO);
  const [expectedRecoveryDate, setExpectedRecoveryDate] = useState<string>('');
  const [fundingSource, setFundingSource] = useState<DisbursementFundingSource>('COMPANY_ACCOUNT');
  const [fundingAccountName, setFundingAccountName] = useState<string>(
    companyBankOptions[0]?.name || 'Tài khoản Công ty'
  );
  const [payerPersonName, setPayerPersonName] = useState<string>(actorName);
  const [personalBankInfo, setPersonalBankInfo] = useState<string>('');
  const [invoiceDocType, setInvoiceDocType] = useState<ExpenseInvoiceDocType>('VAT_INVOICE');
  const [payeeName, setPayeeName] = useState<string>('');
  const [receiptRef, setReceiptRef] = useState<string>('');
  const [attachmentNote, setAttachmentNote] = useState<string>('');
  const [notes, setNotes] = useState<string>('');

  // Ledger controls
  const [searchQuery, setSearchQuery] = useState<string>('');
  const [statusFilter, setStatusFilter] = useState<StatusFilter>('ALL');
  const [viewMode, setViewMode] = useState<ViewMode>('CARDS');
  const [fundingFilter, setFundingFilter] = useState<FundingFilter>('ALL');
  const [categoryFilter, setCategoryFilter] = useState<string>('ALL');
  const [docTypeFilter, setDocTypeFilter] = useState<DocTypeFilter>('ALL');
  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const [isExportingPdf, setIsExportingPdf] = useState<boolean>(false);
  const [isExportingExcel, setIsExportingExcel] = useState<boolean>(false);
  const [dnIssueReason, setDnIssueReason] = useState<string>('');
  const [issuedDnBanner, setIssuedDnBanner] = useState<{ id: string; number: string; count: number } | null>(null);
  const [feedback, setFeedback] = useState<{ type: 'success' | 'error'; text: string } | null>(null);

  const notify = (text: string, type: 'success' | 'error' = 'success') => {
    setFeedback({ type, text });
    window.setTimeout(() => {
      setFeedback((prev) => (prev?.text === text ? null : prev));
    }, 3500);
  };

  // Summary metrics
  const metrics = useMemo(() => {
    const base = ShipmentDisbursementService.computeDisbursementSummary(records);
    let vatInvoiceVnd = 0;
    let nonVatVnd = 0;
    let noReceiptVnd = 0;
    const categoryTotals = new Map<
      DisbursementCategory,
      { count: number; totalVnd: number; reimbursableVnd: number; internalVnd: number }
    >();

    for (const r of records) {
      const vnd = r.totalVndEquivalent || 0;
      const dt = resolveInvoiceDocType(r);
      if (dt === 'VAT_INVOICE') vatInvoiceVnd += vnd;
      else if (dt === 'NON_VAT_RECEIPT') nonVatVnd += vnd;
      else noReceiptVnd += vnd;

      const prev = categoryTotals.get(r.category) || {
        count: 0,
        totalVnd: 0,
        reimbursableVnd: 0,
        internalVnd: 0,
      };
      prev.count += 1;
      prev.totalVnd += vnd;
      if (!r.isReimbursable || r.status === 'INTERNAL_ABSORBED') prev.internalVnd += vnd;
      else prev.reimbursableVnd += vnd;
      categoryTotals.set(r.category, prev);
    }

    const totalReimbursableVnd = base.unbilledVnd + base.pendingPaymentVnd + base.recoveredVnd;
    const unpaidCount = base.unbilledCount + base.billedPendingCount;
    const unpaidVnd = base.unbilledVnd + base.pendingPaymentVnd;
    const paidCount = base.recoveredCount;
    const paidVnd = base.recoveredVnd;
    const recoveryPct =
      totalReimbursableVnd > 0 ? Math.round((paidVnd / totalReimbursableVnd) * 100) : 0;

    return {
      ...base,
      totalReimbursableVnd,
      unpaidCount,
      unpaidVnd,
      paidCount,
      paidVnd,
      recoveryPct,
      vatInvoiceVnd,
      nonVatVnd,
      noReceiptVnd,
      categoryRows: Array.from(categoryTotals.entries()).sort((a, b) => b[1].totalVnd - a[1].totalVnd),
    };
  }, [records]);

  // Filtered ledger
  const filteredRecords = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return records.filter((r) => {
      const isInternal = !r.isReimbursable || r.status === 'INTERNAL_ABSORBED';
      const isPaid = r.status === 'RECOVERED' || r.status === 'OFFSET';
      const isUnpaid = !isInternal && !isPaid;

      if (statusFilter === 'UNPAID' && !isUnpaid) return false;
      if (statusFilter === 'PAID' && !isPaid) return false;
      if (statusFilter === 'UNBILLED' && !(r.isReimbursable && r.status === 'UNBILLED')) return false;
      if (statusFilter === 'BILLED' && r.status !== 'BILLED_ON_DEBIT_NOTE') return false;
      if (statusFilter === 'INTERNAL' && !isInternal) return false;

      if (fundingFilter !== 'ALL' && resolveFundingSource(r) !== fundingFilter) return false;
      if (categoryFilter !== 'ALL' && r.category !== categoryFilter) return false;
      if (docTypeFilter !== 'ALL' && resolveInvoiceDocType(r) !== docTypeFilter) return false;

      if (!q) return true;
      return (
        (r.title || '').toLowerCase().includes(q) ||
        (r.code || '').toLowerCase().includes(q) ||
        (r.receiptRef || '').toLowerCase().includes(q) ||
        (r.payeeName || '').toLowerCase().includes(q) ||
        (r.debitNoteNumber || '').toLowerCase().includes(q) ||
        (r.payerPersonName || '').toLowerCase().includes(q) ||
        (r.fundingAccountName || '').toLowerCase().includes(q) ||
        (r.notes || '').toLowerCase().includes(q)
      );
    });
  }, [records, searchQuery, statusFilter, fundingFilter, categoryFilter, docTypeFilter]);

  // Filtered totals
  const filteredTotals = useMemo(() => {
    return filteredRecords.reduce(
      (acc, r) => ({
        vnd: acc.vnd + (r.totalVndEquivalent || 0),
        usd: acc.usd + (r.totalUsdEquivalent || 0),
      }),
      { vnd: 0, usd: 0 }
    );
  }, [filteredRecords]);

  // Live form preview calculation
  const formPreview = useMemo(() => {
    const qty = Math.max(0, Number(quantity) || 0);
    const price = Math.max(0, Number(unitPrice) || 0);
    const vat = Math.max(0, Number(vatRate) || 0);
    const base = qty * price;
    const vatAmt = (base * vat) / 100;
    const total = base + vatAmt;
    const vndEquiv = currency === 'VND' ? Math.round(total) : Math.round(total * effectiveExchangeRate);
    const usdEquiv = currency === 'USD' ? total : total / (effectiveExchangeRate || 25400);
    return { base, vatAmt, total, vndEquiv, usdEquiv };
  }, [quantity, unitPrice, vatRate, currency, effectiveExchangeRate]);

  // Selectable unbilled records
  const unbilledFiltered = useMemo(
    () => filteredRecords.filter((r) => r.isReimbursable && r.status === 'UNBILLED'),
    [filteredRecords]
  );

  const selectedRecords = useMemo(
    () => records.filter((r) => selectedIds.includes(r.id) && r.isReimbursable && r.status === 'UNBILLED'),
    [records, selectedIds]
  );

  const selectedTotalVnd = useMemo(
    () => selectedRecords.reduce((sum, r) => sum + (r.totalVndEquivalent || 0), 0),
    [selectedRecords]
  );

  const allUnbilledSelected =
    unbilledFiltered.length > 0 && unbilledFiltered.every((r) => selectedIds.includes(r.id));

  const resetForm = () => {
    setEditingId(null);
    setIsReimbursable(true);
    setCode('DISB');
    setTitle('');
    setCategory('PORT_LOLO');
    setUnit('lô');
    setQuantity(1);
    setUnitPrice(0);
    setCurrency('VND');
    setVatRate(8);
    setDisbursementDate(TODAY_ISO());
    setExpectedRecoveryDate('');
    setFundingSource('COMPANY_ACCOUNT');
    setFundingAccountName(companyBankOptions[0]?.name || 'Tài khoản Công ty');
    setPayerPersonName(actorName);
    setPersonalBankInfo('');
    setInvoiceDocType('VAT_INVOICE');
    setPayeeName('');
    setReceiptRef('');
    setAttachmentNote('');
    setNotes('');
  };

  const applyPreset = (preset: DisbursementPreset) => {
    setIsFormExpanded(true);
    setEditingId(null);
    setIsReimbursable(true);
    setCode(preset.code);
    setTitle(preset.titleVi);
    setCategory(preset.category);
    setUnit(preset.unit);
    setCurrency(preset.defaultCurrency);
    setVatRate(preset.defaultVatRate);
    setInvoiceDocType(preset.defaultVatRate > 0 ? 'VAT_INVOICE' : 'NON_VAT_RECEIPT');
    setPayeeName(preset.defaultPayee);
  };

  const applyExtraPreset = (preset: (typeof LOCAL_EXTRA_PRESETS)[number]) => {
    setIsFormExpanded(true);
    setEditingId(null);
    setIsReimbursable(true);
    setCode(preset.code);
    setTitle(preset.title);
    setCategory(preset.category);
    setUnit(preset.unit);
    setCurrency('VND');
    setVatRate(preset.vatRate);
    setInvoiceDocType(preset.vatRate > 0 ? 'VAT_INVOICE' : 'NON_VAT_RECEIPT');
    setPayeeName(preset.payee);
    setUnitPrice(preset.defaultPriceVnd);
  };

  const handleEdit = (rec: ShipmentDisbursementRecord) => {
    setIsFormExpanded(true);
    setEditingId(rec.id);
    setIsReimbursable(rec.isReimbursable && rec.status !== 'INTERNAL_ABSORBED');
    setCode(rec.code || 'DISB');
    setTitle(rec.title || '');
    setCategory(rec.category);
    setUnit(rec.unit || 'lô');
    setQuantity(rec.quantity || 1);
    setUnitPrice(rec.unitPrice || 0);
    setCurrency(rec.currency);
    setVatRate(rec.vatRate || 0);
    setDisbursementDate(rec.disbursementDate || TODAY_ISO());
    setExpectedRecoveryDate(rec.expectedRecoveryDate || '');
    const src = resolveFundingSource(rec);
    setFundingSource(src);
    setFundingAccountName(rec.fundingAccountName || companyBankOptions[0]?.name || 'Tài khoản Công ty');
    setPayerPersonName(rec.payerPersonName || rec.advancedBy || actorName);
    setPersonalBankInfo(rec.personalBankInfo || '');
    setInvoiceDocType(resolveInvoiceDocType(rec));
    setPayeeName(rec.payeeName || '');
    setReceiptRef(rec.receiptRef || '');
    setAttachmentNote(rec.attachmentNote || '');
    setNotes(rec.notes || '');
  };

  const handleDuplicate = (rec: ShipmentDisbursementRecord) => {
    handleEdit(rec);
    setEditingId(null);
    setReceiptRef('');
    setDisbursementDate(TODAY_ISO());
    notify('Đã sao chép thông tin khoản chi — vui lòng nhập số chứng từ mới và bấm Lưu.');
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!title.trim()) {
      notify('Vui lòng nhập tên khoản phí chi ngoài.', 'error');
      return;
    }
    if (!Number.isFinite(Number(unitPrice)) || Number(unitPrice) <= 0) {
      notify('Đơn giá phải lớn hơn 0.', 'error');
      return;
    }

    const matchedBank = companyBankOptions.find((b) => b.name === fundingAccountName);
    const saved = ShipmentDisbursementService.upsertDisbursement(
      {
        id: editingId || undefined,
        companyId: effectiveCompany?.name || 'company_profile',
        expenseScope: 'SHIPMENT',
        shipmentId: effectiveShipmentId,
        shipmentNumber: effectiveShipmentNumber,
        quotationId: quote.id,
        quotationNumber: quote.quoteNumber,
        customerId: quote.customer?.id || quote.customer?.companyName || 'customer',
        customerName: quote.customer?.companyName || quote.customer?.customerName || 'Khách hàng',
        code: (code.trim() || 'DISB').toUpperCase(),
        title: title.trim(),
        category,
        unit: unit.trim() || 'lô',
        quantity: Math.max(0.01, Number(quantity) || 1),
        unitPrice: Math.max(0, Number(unitPrice) || 0),
        currency,
        vatRate: Number(vatRate) || 0,
        exchangeRate: effectiveExchangeRate,
        disbursementDate: disbursementDate || TODAY_ISO(),
        expectedRecoveryDate: expectedRecoveryDate || undefined,
        advancedBy: fundingSource === 'PERSONAL_ACCOUNT' ? payerPersonName.trim() || actorName : fundingAccountName.trim() || 'Tài khoản Công ty',
        payeeName: payeeName.trim() || 'Đơn vị dịch vụ / Cảng',
        receiptRef: receiptRef.trim(),
        attachmentNote: attachmentNote.trim() || undefined,
        notes: notes.trim() || undefined,
        fundingSource,
        fundingAccountName: fundingSource === 'COMPANY_ACCOUNT' ? fundingAccountName.trim() || 'Tài khoản Công ty' : undefined,
        fundingAccountNumber: fundingSource === 'COMPANY_ACCOUNT' ? matchedBank?.accountNumber : undefined,
        payerPersonName: fundingSource === 'PERSONAL_ACCOUNT' ? payerPersonName.trim() || actorName : undefined,
        personalBankInfo: fundingSource === 'PERSONAL_ACCOUNT' ? personalBankInfo.trim() || undefined : undefined,
        invoiceDocType,
        isReimbursable,
        createdBy: actorName,
      },
      actorName
    );

    loadRecords();
    if (!editingId && saved.isReimbursable && saved.status === 'UNBILLED') {
      setSelectedIds((prev) => Array.from(new Set([...prev, saved.id])));
    }
    notify(
      editingId
        ? `Đã cập nhật khoản chi ngoài "${saved.title}".`
        : `Đã lưu "${saved.title}" vào sổ chi ngoài tách biệt.`
    );
    resetForm();
  };

  const handleStatusChange = (rec: ShipmentDisbursementRecord, nextStatus: DisbursementStatus) => {
    const updated = ShipmentDisbursementService.updateDisbursementStatus(rec.id, nextStatus, actorName);
    if (updated) {
      loadRecords();
      notify(`Đã chuyển "${rec.title}" sang trạng thái ${DISBURSEMENT_STATUS_META[nextStatus].vi}.`);
    }
  };

  const handleMarkPersonalReimbursed = (rec: ShipmentDisbursementRecord) => {
    const updated = ShipmentDisbursementService.markPersonalExpensesReimbursed(
      [rec.id],
      {
        reimbursedAt: TODAY_ISO(),
        reimbursedFromAccount: companyBankOptions[0]?.name || 'Tài khoản Công ty',
        status: 'REIMBURSED',
        note: `Hoàn ứng nhanh từ biểu mẫu chi ngoài đơn ${quote.quoteNumber}`,
      },
      actorName
    );
    if (updated.length > 0) {
      loadRecords();
      notify(`Đã đánh dấu hoàn ứng cá nhân cho "${rec.title}".`);
    }
  };

  const handleConfirmDelete = (id: string) => {
    const ok = ShipmentDisbursementService.softDeleteDisbursement(id, actorName);
    setConfirmDeleteId(null);
    if (ok) {
      setSelectedIds((prev) => prev.filter((x) => x !== id));
      loadRecords();
      notify('Đã xóa mềm khoản chi ngoài khỏi đơn hàng.');
    }
  };

  const toggleSelect = (id: string) => {
    setSelectedIds((prev) => (prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]));
  };

  const toggleSelectAllUnbilled = () => {
    if (allUnbilledSelected) {
      const visibleSet = new Set(unbilledFiltered.map((r) => r.id));
      setSelectedIds((prev) => prev.filter((id) => !visibleSet.has(id)));
    } else {
      setSelectedIds((prev) => Array.from(new Set([...prev, ...unbilledFiltered.map((r) => r.id)])));
    }
  };

  const handleCreateSeparateDebitNote = () => {
    if (selectedRecords.length === 0) {
      notify('Vui lòng chọn ít nhất 1 khoản chi ngoài chưa lập D/N.', 'error');
      return;
    }

    const parentDn = linkedDebitNotes.find((d) => d.status !== 'CANCELLED') || null;
    const items = selectedRecords.map((r) => ShipmentDisbursementService.toDebitNoteItem(r));
    const draft = createSupplementaryDebitNoteFromQuote(quote, {
      items,
      debitNoteType: 'DISBURSEMENT_ONLY',
      parentDebitNote: parentDn,
      shipmentId: effectiveShipmentId,
      shipmentNumber: effectiveShipmentNumber,
      reason:
        dnIssueReason.trim() ||
        `Tổng hợp ${selectedRecords.length} khoản chi ngoài (local expense disbursement) tách biệt với báo giá chính ${quote.quoteNumber}`,
      existingCountForQuote: linkedDebitNotes.length,
    });
    const saved = DebitNoteService.saveDebitNote(draft);

    ShipmentDisbursementService.markDisbursementsAsBilledToDebitNote(
      selectedRecords.map((r) => r.id),
      saved,
      actorName
    );

    setSelectedIds([]);
    setDnIssueReason('');
    setIssuedDnBanner({ id: saved.id, number: saved.debitNoteNumber, count: selectedRecords.length });
    loadRecords();
    notify(`Đã phát hành Debit Note chi ngoài riêng ${saved.debitNoteNumber} (${selectedRecords.length} khoản).`);
  };

  const activeFilterLabel = useMemo(() => {
    const parts: string[] = [];
    if (statusFilter !== 'ALL') {
      const map: Record<StatusFilter, string> = {
        ALL: 'Tất cả',
        UNPAID: 'Chưa thanh toán',
        PAID: 'Đã thanh toán',
        UNBILLED: 'Chưa lập D/N',
        BILLED: 'Chờ thu D/N',
        INTERNAL: 'Nội bộ tự chịu',
      };
      parts.push(map[statusFilter]);
    }
    if (fundingFilter !== 'ALL') parts.push(FUNDING_SOURCE_META[fundingFilter].shortVi);
    if (categoryFilter !== 'ALL') {
      parts.push(DISBURSEMENT_CATEGORY_LABELS[categoryFilter as DisbursementCategory]?.vi || categoryFilter);
    }
    if (docTypeFilter !== 'ALL') parts.push(INVOICE_DOC_TYPE_META[docTypeFilter].shortVi);
    return parts.length > 0 ? parts.join(' · ') : 'Tất cả khoản chi ngoài';
  }, [statusFilter, fundingFilter, categoryFilter, docTypeFilter]);

  const handleExportPdf = async () => {
    if (filteredRecords.length === 0) {
      notify('Chưa có khoản chi ngoài nào để xuất PDF.', 'error');
      return;
    }
    setIsExportingPdf(true);
    try {
      await exportLocalDisbursementPdf({
        quote,
        records: filteredRecords,
        filterLabel: activeFilterLabel,
        preparedBy: actorName,
      });
      notify('Đã xuất bảng kê chi ngoài PDF thành công.');
    } catch {
      notify('Không thể xuất file PDF lúc này. Vui lòng thử lại.', 'error');
    } finally {
      setIsExportingPdf(false);
    }
  };

  const handleExportExcel = async () => {
    if (filteredRecords.length === 0) {
      notify('Chưa có khoản chi ngoài nào để xuất Excel.', 'error');
      return;
    }
    setIsExportingExcel(true);
    try {
      await exportLocalDisbursementExcel({
        quote,
        records: filteredRecords,
        filterLabel: activeFilterLabel,
      });
      notify('Đã xuất bảng kê chi ngoài Excel thành công.');
    } catch {
      notify('Không thể xuất file Excel lúc này. Vui lòng thử lại.', 'error');
    } finally {
      setIsExportingExcel(false);
    }
  };

  const hasActiveFilters =
    searchQuery.trim() !== '' ||
    statusFilter !== 'ALL' ||
    fundingFilter !== 'ALL' ||
    categoryFilter !== 'ALL' ||
    docTypeFilter !== 'ALL';

  const resetFilters = () => {
    setSearchQuery('');
    setStatusFilter('ALL');
    setFundingFilter('ALL');
    setCategoryFilter('ALL');
    setDocTypeFilter('ALL');
  };

  const mainQuoteGrandVnd = quote.grandTotalVnd || 0;
  const combinedEstimateVnd = mainQuoteGrandVnd + metrics.totalDisbursedVnd;

  return (
    <div className="space-y-4">
      {/* Header & Separation Guarantee */}
      <section className="bg-white border border-slate-200 rounded-xl p-4 sm:p-5">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
          <div className="space-y-1 min-w-0">
            <h2 className="text-base sm:text-lg font-bold text-slate-900 tracking-tight">
              Bảng Kê &amp; Quản Lý Phí Chi Ngoài (Local Expense Disbursement)
            </h2>
            <p className="text-xs text-slate-500 flex flex-wrap items-center gap-x-2 gap-y-0.5">
              <span>Đơn hàng {quote.quoteNumber}</span>
              <span aria-hidden="true">·</span>
              <span>{quote.customer?.companyName || quote.customer?.customerName || 'Chưa chọn khách hàng'}</span>
              <span aria-hidden="true">·</span>
              <span className="font-mono tabular-nums">1 USD = {formatVND(effectiveExchangeRate)}</span>
              <span aria-hidden="true">·</span>
              <span className="text-slate-700 font-medium inline-flex items-center gap-1">
                <ShieldCheck className="w-3.5 h-3.5 text-emerald-600 shrink-0" />
                Tách biệt hoàn toàn khỏi Báo giá chính
              </span>
            </p>
          </div>

          <div className="flex items-center gap-2 flex-wrap shrink-0">
            {onBackToMainQuote && (
              <button
                type="button"
                onClick={onBackToMainQuote}
                className="h-9 px-3 text-xs font-medium text-slate-700 bg-white hover:bg-slate-50 border border-slate-200 rounded-lg transition-colors cursor-pointer whitespace-nowrap shrink-0"
              >
                Về báo giá chính
              </button>
            )}
            {onOpenExpenseFundingHub && (
              <button
                type="button"
                onClick={onOpenExpenseFundingHub}
                className="h-9 px-3 text-xs font-medium text-slate-700 bg-white hover:bg-slate-50 border border-slate-200 rounded-lg transition-colors cursor-pointer inline-flex items-center gap-1.5 whitespace-nowrap shrink-0"
              >
                <Wallet className="w-3.5 h-3.5 text-slate-500" />
                <span>Sổ nguồn tiền</span>
              </button>
            )}
            <button
              type="button"
              onClick={handleExportExcel}
              disabled={isExportingExcel || filteredRecords.length === 0}
              className="h-9 px-3 text-xs font-semibold text-emerald-800 bg-emerald-50 hover:bg-emerald-100 border border-emerald-200 rounded-lg transition-colors cursor-pointer inline-flex items-center gap-1.5 disabled:opacity-50 whitespace-nowrap shrink-0"
            >
              <FileSpreadsheet className="w-3.5 h-3.5" />
              <span>{isExportingExcel ? 'Đang xuất...' : 'Xuất Excel'}</span>
            </button>
            <button
              type="button"
              onClick={handleExportPdf}
              disabled={isExportingPdf || filteredRecords.length === 0}
              className="h-9 px-3.5 text-xs font-semibold text-white bg-slate-900 hover:bg-slate-800 rounded-lg transition-colors cursor-pointer inline-flex items-center gap-1.5 disabled:opacity-50 whitespace-nowrap shrink-0"
            >
              <FileDown className="w-3.5 h-3.5" />
              <span>{isExportingPdf ? 'Đang xuất...' : 'Xuất PDF'}</span>
            </button>
          </div>
        </div>

        {/* Clean Reference Comparison Bar (Explicitly non-mutating) */}
        <div className="mt-4 pt-3.5 border-t border-slate-100 flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-xs text-slate-600">
          <div className="flex flex-wrap items-center gap-x-4 gap-y-1">
            <span>
              Báo giá chính (giữ nguyên):{' '}
              <strong className="font-mono tabular-nums text-slate-900">
                {formatVND(mainQuoteGrandVnd)}
              </strong>
            </span>
            <span className="text-slate-300 hidden sm:inline">|</span>
            <span>
              Sổ chi ngoài tách biệt:{' '}
              <strong className="font-mono tabular-nums text-blue-700">
                {formatVND(metrics.totalDisbursedVnd)}
              </strong>
            </span>
            <span className="text-slate-300 hidden sm:inline">|</span>
            <span>
              Tổng tham chiếu dự kiến:{' '}
              <strong className="font-mono tabular-nums text-slate-900">
                {formatVND(combinedEstimateVnd)}
              </strong>
            </span>
          </div>
          <span className="text-[11px] text-slate-500">
            Mọi khoản nhập tại đây không cộng vào bảng cước, lợi nhuận hay PDF báo giá chính.
          </span>
        </div>
      </section>

      {/* Inline Feedback / Newly Issued Debit Note Banner */}
      {feedback && (
        <div
          className={`flex items-center justify-between gap-3 px-4 py-2.5 rounded-lg border text-xs font-medium ${
            feedback.type === 'success'
              ? 'bg-emerald-50 border-emerald-200 text-emerald-800'
              : 'bg-rose-50 border-rose-200 text-rose-800'
          }`}
        >
          <span className="inline-flex items-center gap-2">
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
            className="text-current/70 hover:text-current cursor-pointer"
            aria-label="Đóng thông báo"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      )}

      {issuedDnBanner && (
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 px-4 py-3 rounded-xl border border-blue-200 bg-blue-50/70 text-xs text-blue-950">
          <div className="flex items-center gap-2.5">
            <Receipt className="w-4 h-4 text-blue-700 shrink-0" />
            <span>
              Đã tạo thành công Debit Note chi ngoài{' '}
              <strong className="font-mono">{issuedDnBanner.number}</strong> gồm{' '}
              <strong>{issuedDnBanner.count} khoản</strong> và đã khóa chống tính trùng.
            </span>
          </div>
          <div className="flex items-center gap-2 shrink-0">
            {onOpenDebitNote && (
              <button
                type="button"
                onClick={() => onOpenDebitNote(quote, issuedDnBanner.id, 'preview')}
                className="h-8 px-3 rounded-lg bg-blue-600 hover:bg-blue-700 text-white font-semibold cursor-pointer whitespace-nowrap"
              >
                Xem &amp; Gửi Debit Note (VietQR)
              </button>
            )}
            <button
              type="button"
              onClick={() => setIssuedDnBanner(null)}
              className="h-8 px-2 text-blue-700 hover:bg-blue-100 rounded-lg cursor-pointer"
              aria-label="Ẩn"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          </div>
        </div>
      )}

      {/* 4 Interactive KPI Summary Cards (Click to Filter Paid / Unpaid / All / Internal) */}
      <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-3">
        <button
          type="button"
          onClick={() => setStatusFilter('ALL')}
          className={`text-left border rounded-xl p-4 transition-colors cursor-pointer ${
            statusFilter === 'ALL'
              ? 'bg-slate-900 text-white border-slate-900'
              : 'bg-white border-slate-200 hover:border-slate-300 text-slate-900'
          }`}
        >
          <div className="flex items-center justify-between gap-2">
            <span className={`text-xs font-medium ${statusFilter === 'ALL' ? 'text-slate-300' : 'text-slate-500'}`}>
              Tổng chi ngoài đơn hàng
            </span>
            {statusFilter === 'ALL' && (
              <span className="text-[11px] font-semibold text-white/90">Đang lọc</span>
            )}
          </div>
          <div className="mt-1.5 text-xl font-bold font-mono tabular-nums">
            {formatVND(metrics.totalDisbursedVnd)}
          </div>
          <div className={`mt-1.5 text-[11px] font-mono tabular-nums ${statusFilter === 'ALL' ? 'text-slate-300' : 'text-slate-500'}`}>
            {metrics.totalCount} khoản · ~ {formatUSD(metrics.totalDisbursedUsd)}
          </div>
        </button>

        <button
          type="button"
          onClick={() => setStatusFilter(statusFilter === 'UNPAID' ? 'ALL' : 'UNPAID')}
          className={`text-left border rounded-xl p-4 transition-colors cursor-pointer ${
            statusFilter === 'UNPAID'
              ? 'bg-amber-50 border-amber-500 ring-1 ring-amber-500/25'
              : metrics.unpaidCount > 0
              ? 'bg-amber-50/40 border-amber-200 hover:border-amber-300'
              : 'bg-white border-slate-200 hover:border-slate-300'
          }`}
        >
          <div className="flex items-center justify-between gap-2">
            <span className="text-xs font-medium text-amber-900 inline-flex items-center gap-1.5">
              <Clock className="w-3.5 h-3.5 text-amber-600 shrink-0" />
              Chưa thanh toán
            </span>
            <span className="text-[11px] font-semibold text-amber-800 font-mono tabular-nums">
              {statusFilter === 'UNPAID' ? 'Đang lọc' : `${metrics.unpaidCount} khoản`}
            </span>
          </div>
          <div className={`mt-1.5 text-xl font-bold font-mono tabular-nums ${metrics.unpaidCount > 0 ? 'text-amber-900' : 'text-slate-900'}`}>
            {formatVND(metrics.unpaidVnd)}
          </div>
          <div className="mt-1.5 text-[11px] text-amber-900/75 font-mono tabular-nums">
            {metrics.unbilledCount} chưa D/N · {metrics.billedPendingCount} chờ thu D/N
          </div>
        </button>

        <button
          type="button"
          onClick={() => setStatusFilter(statusFilter === 'PAID' ? 'ALL' : 'PAID')}
          className={`text-left border rounded-xl p-4 transition-colors cursor-pointer ${
            statusFilter === 'PAID'
              ? 'bg-emerald-50 border-emerald-500 ring-1 ring-emerald-500/25'
              : 'bg-white border-slate-200 hover:border-emerald-300'
          }`}
        >
          <div className="flex items-center justify-between gap-2">
            <span className="text-xs font-medium text-emerald-900 inline-flex items-center gap-1.5">
              <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600 shrink-0" />
              Đã thanh toán
            </span>
            <span className="text-[11px] font-semibold text-emerald-800 font-mono tabular-nums">
              {statusFilter === 'PAID' ? 'Đang lọc' : `${metrics.paidCount} khoản`}
            </span>
          </div>
          <div className="mt-1.5 text-xl font-bold font-mono tabular-nums text-emerald-900">
            {formatVND(metrics.paidVnd)}
          </div>
          <div className="mt-2 space-y-1">
            <div className="h-1.5 w-full bg-slate-100 rounded-full overflow-hidden">
              <div
                className="h-full bg-emerald-600 rounded-full transition-all duration-200"
                style={{ width: `${Math.min(100, Math.max(0, metrics.recoveryPct))}%` }}
              />
            </div>
            <div className="text-[11px] text-slate-500 font-mono tabular-nums">
              Hoàn tất thu hồi {metrics.recoveryPct}% tổng thu hộ
            </div>
          </div>
        </button>

        <button
          type="button"
          onClick={() => setStatusFilter(statusFilter === 'INTERNAL' ? 'ALL' : 'INTERNAL')}
          className={`text-left border rounded-xl p-4 transition-colors cursor-pointer ${
            statusFilter === 'INTERNAL'
              ? 'bg-slate-100 border-slate-500 ring-1 ring-slate-500/20'
              : 'bg-white border-slate-200 hover:border-slate-300'
          }`}
        >
          <div className="flex items-center justify-between gap-2">
            <span className="text-xs font-medium text-slate-600 inline-flex items-center gap-1.5">
              <Wallet className="w-3.5 h-3.5 text-slate-500 shrink-0" />
              Nội bộ &amp; Nguồn tạm ứng
            </span>
            {statusFilter === 'INTERNAL' && (
              <span className="text-[11px] font-semibold text-slate-700">Đang lọc</span>
            )}
          </div>
          <div className="mt-1.5 text-xl font-bold font-mono tabular-nums text-slate-900">
            {formatVND(metrics.internalAbsorbedVnd)}
          </div>
          <div className="mt-1.5 text-[11px] text-slate-500 font-mono tabular-nums">
            TK Cty {formatVND(metrics.companyFundedVnd)} · TK CN {formatVND(metrics.personalFundedVnd)}
          </div>
        </button>
      </div>

      {/* Collapsible Breakdown by Category / Funding Source / Invoice Type */}
      {records.length > 0 && (
        <section className="bg-white border border-slate-200 rounded-xl overflow-hidden">
          <button
            type="button"
            onClick={() => setShowBreakdown((v) => !v)}
            className="w-full flex items-center justify-between px-4 py-3 text-left hover:bg-slate-50/70 transition-colors cursor-pointer"
          >
            <span className="text-xs font-semibold text-slate-800">
              Tổng hợp chi ngoài theo nhóm phí, nguồn tiền &amp; hóa đơn chứng từ
            </span>
            <span className="inline-flex items-center gap-2 text-xs text-slate-500">
              <span className="font-mono tabular-nums hidden sm:inline">
                HĐ VAT: {formatVND(metrics.vatInvoiceVnd)} · Chờ hoàn ứng CN: {formatVND(metrics.pendingReimburseVnd)}
              </span>
              {showBreakdown ? <ChevronUp className="w-4 h-4" /> : <ChevronDown className="w-4 h-4" />}
            </span>
          </button>

          {showBreakdown && (
            <div className="px-4 pb-4 pt-1 border-t border-slate-100 grid grid-cols-1 lg:grid-cols-12 gap-5">
              {/* Category Distribution */}
              <div className="lg:col-span-7 space-y-2.5">
                <div className="text-[11px] font-semibold text-slate-500">Phân bổ theo nhóm chi phí</div>
                <div className="space-y-2">
                  {metrics.categoryRows.map(([cat, stats]) => {
                    const pct =
                      metrics.totalDisbursedVnd > 0
                        ? Math.round((stats.totalVnd / metrics.totalDisbursedVnd) * 100)
                        : 0;
                    return (
                      <div key={cat} className="space-y-1">
                        <div className="flex items-center justify-between text-xs gap-2">
                          <span className="text-slate-700 font-medium truncate">
                            {DISBURSEMENT_CATEGORY_LABELS[cat]?.vi || cat}
                            <span className="text-slate-400 font-normal"> · {stats.count} khoản</span>
                          </span>
                          <span className="font-mono tabular-nums text-slate-900 font-semibold whitespace-nowrap">
                            {formatVND(stats.totalVnd)}{' '}
                            <span className="text-slate-400 font-normal">({pct}%)</span>
                          </span>
                        </div>
                        <div className="h-1.5 w-full bg-slate-100 rounded-full overflow-hidden">
                          <div
                            className="h-full bg-slate-800 rounded-full transition-all duration-200"
                            style={{ width: `${Math.max(2, pct)}%` }}
                          />
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>

              {/* Funding & Document Split */}
              <div className="lg:col-span-5 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-1 gap-3 lg:border-l lg:border-slate-100 lg:pl-5">
                <div className="space-y-1.5 text-xs">
                  <div className="text-[11px] font-semibold text-slate-500">Nguồn chi tiền</div>
                  <div className="flex items-center justify-between py-1 border-b border-slate-100">
                    <span className="text-slate-600">Tài khoản Công ty ({metrics.companyFundedCount})</span>
                    <span className="font-mono tabular-nums font-semibold text-slate-900">
                      {formatVND(metrics.companyFundedVnd)}
                    </span>
                  </div>
                  <div className="flex items-center justify-between py-1 border-b border-slate-100">
                    <span className="text-slate-600">Tài khoản Cá nhân ({metrics.personalFundedCount})</span>
                    <span className="font-mono tabular-nums font-semibold text-slate-900">
                      {formatVND(metrics.personalFundedVnd)}
                    </span>
                  </div>
                  <div className="flex items-center justify-between py-1">
                    <span className="text-rose-700 font-medium">Chờ hoàn ứng cá nhân ({metrics.pendingReimburseCount})</span>
                    <span className="font-mono tabular-nums font-semibold text-rose-700">
                      {formatVND(metrics.pendingReimburseVnd)}
                    </span>
                  </div>
                </div>

                <div className="space-y-1.5 text-xs">
                  <div className="text-[11px] font-semibold text-slate-500">Phân loại chứng từ</div>
                  <div className="flex items-center justify-between py-1 border-b border-slate-100">
                    <span className="text-slate-600">Có hóa đơn VAT đầu vào</span>
                    <span className="font-mono tabular-nums font-semibold text-slate-900">
                      {formatVND(metrics.vatInvoiceVnd)}
                    </span>
                  </div>
                  <div className="flex items-center justify-between py-1 border-b border-slate-100">
                    <span className="text-slate-600">Biên lai / Phiếu thu (Non-VAT)</span>
                    <span className="font-mono tabular-nums font-semibold text-slate-900">
                      {formatVND(metrics.nonVatVnd)}
                    </span>
                  </div>
                  <div className="flex items-center justify-between py-1">
                    <span className="text-slate-600">Không chứng từ / Nội bộ</span>
                    <span className="font-mono tabular-nums font-semibold text-slate-900">
                      {formatVND(metrics.noReceiptVnd)}
                    </span>
                  </div>
                </div>
              </div>
            </div>
          )}
        </section>
      )}

      {/* Dedicated Entry / Edit Form */}
      <section className="bg-white border border-slate-200 rounded-xl overflow-hidden">
        <div className="flex items-center justify-between px-4 sm:px-5 py-3.5 border-b border-slate-100">
          <div className="flex items-center gap-2 min-w-0">
            <h3 className="text-sm font-bold text-slate-900 truncate">
              {editingId ? 'Chỉnh sửa khoản chi ngoài' : 'Ghi nhận khoản chi ngoài mới'}
            </h3>
            {editingId && (
              <span className="text-xs text-slate-500 font-normal">· Đang sửa</span>
            )}
          </div>
          <div className="flex items-center gap-2 shrink-0">
            {editingId && (
              <button
                type="button"
                onClick={resetForm}
                className="h-8 px-2.5 text-xs font-medium text-slate-600 hover:bg-slate-100 rounded-lg cursor-pointer inline-flex items-center gap-1"
              >
                <RotateCcw className="w-3.5 h-3.5" />
                <span>Hủy sửa</span>
              </button>
            )}
            <button
              type="button"
              onClick={() => setIsFormExpanded((v) => !v)}
              className="h-8 px-2.5 text-xs font-medium text-slate-600 hover:bg-slate-100 rounded-lg cursor-pointer inline-flex items-center gap-1 whitespace-nowrap"
            >
              {isFormExpanded ? (
                <>
                  <ChevronUp className="w-3.5 h-3.5" />
                  <span>Thu gọn biểu mẫu</span>
                </>
              ) : (
                <>
                  <Plus className="w-3.5 h-3.5" />
                  <span>Mở biểu mẫu nhập</span>
                </>
              )}
            </button>
          </div>
        </div>

        {isFormExpanded && (
          <form onSubmit={handleSubmit} className="p-4 sm:p-5 space-y-4">
            {/* Quick 1-click presets */}
            <div className="space-y-2">
              <div className="text-[11px] font-medium text-slate-500">
                Chọn nhanh khoản chi hộ / phát sinh phổ biến
              </div>
              <div className="flex flex-wrap gap-1.5">
                {DISBURSEMENT_PRESETS.map((preset) => (
                  <button
                    key={preset.code}
                    type="button"
                    onClick={() => applyPreset(preset)}
                    className="px-2.5 py-1 text-[11px] font-medium text-slate-700 bg-slate-50 hover:bg-slate-100 border border-slate-200 rounded-md transition-colors cursor-pointer whitespace-nowrap"
                  >
                    {preset.titleVi.replace(' chi hộ', '')}
                  </button>
                ))}
                {LOCAL_EXTRA_PRESETS.map((preset) => (
                  <button
                    key={preset.code}
                    type="button"
                    onClick={() => applyExtraPreset(preset)}
                    className="px-2.5 py-1 text-[11px] font-medium text-blue-800 bg-blue-50/60 hover:bg-blue-50 border border-blue-200/80 rounded-md transition-colors cursor-pointer whitespace-nowrap"
                  >
                    {preset.title}
                  </button>
                ))}
              </div>
            </div>

            {/* Accounting Mode & Funding Source */}
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4 pt-1">
              <div className="space-y-1.5">
                <label className="text-xs font-semibold text-slate-700 block">Loại hạch toán</label>
                <div className="inline-flex items-center bg-slate-100 p-1 rounded-lg w-full sm:w-auto">
                  <button
                    type="button"
                    onClick={() => setIsReimbursable(true)}
                    className={`flex-1 sm:flex-none px-3 py-1.5 text-xs font-semibold rounded-md transition-colors cursor-pointer whitespace-nowrap ${
                      isReimbursable
                        ? 'bg-white text-slate-900 shadow-xs'
                        : 'text-slate-600 hover:text-slate-900'
                    }`}
                  >
                    Thu lại khách (Chi hộ)
                  </button>
                  <button
                    type="button"
                    onClick={() => setIsReimbursable(false)}
                    className={`flex-1 sm:flex-none px-3 py-1.5 text-xs font-semibold rounded-md transition-colors cursor-pointer whitespace-nowrap ${
                      !isReimbursable
                        ? 'bg-white text-slate-900 shadow-xs'
                        : 'text-slate-600 hover:text-slate-900'
                    }`}
                  >
                    Chi phí nội bộ tự chịu
                  </button>
                </div>
              </div>

              <div className="space-y-1.5">
                <label className="text-xs font-semibold text-slate-700 block">Nguồn chi tiền</label>
                <div className="inline-flex items-center bg-slate-100 p-1 rounded-lg w-full sm:w-auto">
                  <button
                    type="button"
                    onClick={() => setFundingSource('COMPANY_ACCOUNT')}
                    className={`flex-1 sm:flex-none px-3 py-1.5 text-xs font-semibold rounded-md transition-colors cursor-pointer whitespace-nowrap ${
                      fundingSource === 'COMPANY_ACCOUNT'
                        ? 'bg-white text-slate-900 shadow-xs'
                        : 'text-slate-600 hover:text-slate-900'
                    }`}
                  >
                    Tài khoản Công ty
                  </button>
                  <button
                    type="button"
                    onClick={() => setFundingSource('PERSONAL_ACCOUNT')}
                    className={`flex-1 sm:flex-none px-3 py-1.5 text-xs font-semibold rounded-md transition-colors cursor-pointer whitespace-nowrap ${
                      fundingSource === 'PERSONAL_ACCOUNT'
                        ? 'bg-white text-slate-900 shadow-xs'
                        : 'text-slate-600 hover:text-slate-900'
                    }`}
                  >
                    Tài khoản Cá nhân
                  </button>
                </div>
              </div>
            </div>

            {/* Core Line Item Fields */}
            <div className="grid grid-cols-1 md:grid-cols-12 gap-3">
              <div className="md:col-span-5 space-y-1">
                <label className="text-xs font-medium text-slate-700 block">
                  Tên khoản chi ngoài <span className="text-rose-500">*</span>
                </label>
                <input
                  type="text"
                  value={title}
                  onChange={(e) => setTitle(e.target.value)}
                  placeholder="VD: Phí nâng hạ container (LOLO) tại cảng Cát Lái"
                  className="w-full h-9 px-3 text-xs border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-slate-900/10 focus:border-slate-400"
                />
              </div>

              <div className="md:col-span-3 space-y-1">
                <label className="text-xs font-medium text-slate-700 block">Nhóm chi phí</label>
                <select
                  value={category}
                  onChange={(e) => setCategory(e.target.value as DisbursementCategory)}
                  className="w-full h-9 px-2.5 text-xs border border-slate-200 rounded-lg bg-white focus:outline-none focus:ring-2 focus:ring-slate-900/10 focus:border-slate-400"
                >
                  {(Object.keys(DISBURSEMENT_CATEGORY_LABELS) as DisbursementCategory[]).map((key) => (
                    <option key={key} value={key}>
                      {DISBURSEMENT_CATEGORY_LABELS[key].vi}
                    </option>
                  ))}
                </select>
              </div>

              <div className="md:col-span-2 space-y-1">
                <label className="text-xs font-medium text-slate-700 block">Mã phí</label>
                <input
                  type="text"
                  value={code}
                  onChange={(e) => setCode(e.target.value.toUpperCase())}
                  placeholder="DISB"
                  className="w-full h-9 px-2.5 text-xs font-mono border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-slate-900/10 focus:border-slate-400"
                />
              </div>

              <div className="md:col-span-2 space-y-1">
                <label className="text-xs font-medium text-slate-700 block">Ngày chi</label>
                <input
                  type="date"
                  value={disbursementDate}
                  onChange={(e) => setDisbursementDate(e.target.value)}
                  className="w-full h-9 px-2.5 text-xs font-mono tabular-nums border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-slate-900/10 focus:border-slate-400"
                />
              </div>
            </div>

            {/* Pricing Row */}
            <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-12 gap-3">
              <div className="lg:col-span-2 space-y-1">
                <label className="text-xs font-medium text-slate-700 block">Số lượng</label>
                <input
                  type="number"
                  step="any"
                  min="0.01"
                  value={quantity}
                  onChange={(e) => setQuantity(Number(e.target.value))}
                  className="w-full h-9 px-2.5 text-xs font-mono tabular-nums text-right border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-slate-900/10 focus:border-slate-400"
                />
              </div>

              <div className="lg:col-span-2 space-y-1">
                <label className="text-xs font-medium text-slate-700 block">Đơn vị tính</label>
                <input
                  type="text"
                  value={unit}
                  onChange={(e) => setUnit(e.target.value)}
                  placeholder="lô / cont / tờ khai"
                  className="w-full h-9 px-2.5 text-xs border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-slate-900/10 focus:border-slate-400"
                />
              </div>

              <div className="lg:col-span-3 space-y-1">
                <label className="text-xs font-medium text-slate-700 block">
                  Đơn giá <span className="text-rose-500">*</span>
                </label>
                <input
                  type="number"
                  step="any"
                  min="0"
                  value={unitPrice || ''}
                  onChange={(e) => setUnitPrice(Number(e.target.value))}
                  placeholder="0"
                  className="w-full h-9 px-2.5 text-xs font-mono tabular-nums text-right border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-slate-900/10 focus:border-slate-400"
                />
              </div>

              <div className="lg:col-span-2 space-y-1">
                <label className="text-xs font-medium text-slate-700 block">Tiền tệ</label>
                <select
                  value={currency}
                  onChange={(e) => setCurrency(e.target.value as 'VND' | 'USD')}
                  className="w-full h-9 px-2.5 text-xs font-mono border border-slate-200 rounded-lg bg-white focus:outline-none focus:ring-2 focus:ring-slate-900/10 focus:border-slate-400"
                >
                  <option value="VND">VND</option>
                  <option value="USD">USD</option>
                </select>
              </div>

              <div className="lg:col-span-3 space-y-1">
                <label className="text-xs font-medium text-slate-700 block">Thuế VAT (%)</label>
                <select
                  value={vatRate}
                  onChange={(e) => {
                    const nextVat = Number(e.target.value);
                    setVatRate(nextVat);
                    if (nextVat > 0 && invoiceDocType === 'NON_VAT_RECEIPT') {
                      setInvoiceDocType('VAT_INVOICE');
                    }
                  }}
                  className="w-full h-9 px-2.5 text-xs font-mono border border-slate-200 rounded-lg bg-white focus:outline-none focus:ring-2 focus:ring-slate-900/10 focus:border-slate-400"
                >
                  <option value={0}>0% (Không chịu VAT)</option>
                  <option value={5}>5%</option>
                  <option value={8}>8%</option>
                  <option value={10}>10%</option>
                </select>
              </div>
            </div>

            {/* Proof & Payment Account Details */}
            <div className="grid grid-cols-1 md:grid-cols-12 gap-3">
              <div className="md:col-span-3 space-y-1">
                <label className="text-xs font-medium text-slate-700 block">Loại chứng từ</label>
                <select
                  value={invoiceDocType}
                  onChange={(e) => setInvoiceDocType(e.target.value as ExpenseInvoiceDocType)}
                  className="w-full h-9 px-2.5 text-xs border border-slate-200 rounded-lg bg-white focus:outline-none focus:ring-2 focus:ring-slate-900/10 focus:border-slate-400"
                >
                  <option value="VAT_INVOICE">Có hóa đơn VAT đầu vào</option>
                  <option value="NON_VAT_RECEIPT">Biên lai / Phiếu thu (Non-VAT)</option>
                  <option value="NO_RECEIPT">Không chứng từ / Nội bộ</option>
                </select>
              </div>

              <div className="md:col-span-3 space-y-1">
                <label className="text-xs font-medium text-slate-700 block">Số HĐ / Biên lai / UNC</label>
                <input
                  type="text"
                  value={receiptRef}
                  onChange={(e) => setReceiptRef(e.target.value)}
                  placeholder="VD: HD 0012345 / BL-88"
                  className="w-full h-9 px-2.5 text-xs font-mono border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-slate-900/10 focus:border-slate-400"
                />
              </div>

              <div className="md:col-span-3 space-y-1">
                <label className="text-xs font-medium text-slate-700 block">Đơn vị nhận tiền</label>
                <input
                  type="text"
                  value={payeeName}
                  onChange={(e) => setPayeeName(e.target.value)}
                  placeholder="VD: Cảng Cát Lái / Hãng tàu ONE"
                  className="w-full h-9 px-2.5 text-xs border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-slate-900/10 focus:border-slate-400"
                />
              </div>

              <div className="md:col-span-3 space-y-1">
                <label className="text-xs font-medium text-slate-700 block">
                  {fundingSource === 'COMPANY_ACCOUNT' ? 'Tài khoản công ty chi' : 'Cá nhân đã ứng tiền'}
                </label>
                {fundingSource === 'COMPANY_ACCOUNT' ? (
                  <select
                    value={fundingAccountName}
                    onChange={(e) => setFundingAccountName(e.target.value)}
                    className="w-full h-9 px-2.5 text-xs border border-slate-200 rounded-lg bg-white focus:outline-none focus:ring-2 focus:ring-slate-900/10 focus:border-slate-400"
                  >
                    {companyBankOptions.map((opt) => (
                      <option key={opt.name} value={opt.name}>
                        {opt.name}
                      </option>
                    ))}
                  </select>
                ) : (
                  <input
                    type="text"
                    value={payerPersonName}
                    onChange={(e) => setPayerPersonName(e.target.value)}
                    placeholder="Tên nhân viên / OPS ứng tiền"
                    className="w-full h-9 px-2.5 text-xs border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-slate-900/10 focus:border-slate-400"
                  />
                )}
              </div>
            </div>

            {/* Secondary optional fields */}
            <div className="grid grid-cols-1 md:grid-cols-12 gap-3">
              {fundingSource === 'PERSONAL_ACCOUNT' && (
                <div className="md:col-span-4 space-y-1">
                  <label className="text-xs font-medium text-slate-700 block">STK cá nhân nhận hoàn ứng</label>
                  <input
                    type="text"
                    value={personalBankInfo}
                    onChange={(e) => setPersonalBankInfo(e.target.value)}
                    placeholder="VD: TPBank 0123456 - Nguyễn Văn A"
                    className="w-full h-9 px-2.5 text-xs border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-slate-900/10 focus:border-slate-400"
                  />
                </div>
              )}
              <div className={`${fundingSource === 'PERSONAL_ACCOUNT' ? 'md:col-span-2' : 'md:col-span-3'} space-y-1`}>
                <label className="text-xs font-medium text-slate-700 block">Hạn thu hồi dự kiến</label>
                <input
                  type="date"
                  value={expectedRecoveryDate}
                  onChange={(e) => setExpectedRecoveryDate(e.target.value)}
                  className="w-full h-9 px-2.5 text-xs font-mono tabular-nums border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-slate-900/10 focus:border-slate-400"
                />
              </div>
              <div className={`${fundingSource === 'PERSONAL_ACCOUNT' ? 'md:col-span-3' : 'md:col-span-4'} space-y-1`}>
                <label className="text-xs font-medium text-slate-700 block">Nơi lưu chứng từ (Link / Ghi chú)</label>
                <input
                  type="text"
                  value={attachmentNote}
                  onChange={(e) => setAttachmentNote(e.target.value)}
                  placeholder="VD: Ảnh biên lai gửi nhóm Zalo / Drive"
                  className="w-full h-9 px-2.5 text-xs border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-slate-900/10 focus:border-slate-400"
                />
              </div>
              <div className={`${fundingSource === 'PERSONAL_ACCOUNT' ? 'md:col-span-3' : 'md:col-span-5'} space-y-1`}>
                <label className="text-xs font-medium text-slate-700 block">Ghi chú chi tiết</label>
                <input
                  type="text"
                  value={notes}
                  onChange={(e) => setNotes(e.target.value)}
                  placeholder="Lý do phát sinh, số cont liên quan..."
                  className="w-full h-9 px-2.5 text-xs border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-slate-900/10 focus:border-slate-400"
                />
              </div>
            </div>

            {/* Form Footer: Live Total Preview + Submit */}
            <div className="pt-3 border-t border-slate-100 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div className="text-xs text-slate-600 flex flex-wrap items-center gap-x-3 gap-y-1 font-mono tabular-nums">
                <span>
                  Tạm tính:{' '}
                  <strong className="text-slate-900">
                    {currency === 'USD' ? formatUSD(formPreview.base) : formatVND(formPreview.base)}
                  </strong>
                </span>
                <span>·</span>
                <span>
                  VAT ({vatRate}%):{' '}
                  <strong className="text-slate-900">
                    {currency === 'USD' ? formatUSD(formPreview.vatAmt) : formatVND(formPreview.vatAmt)}
                  </strong>
                </span>
                <span>·</span>
                <span>
                  Tổng cộng:{' '}
                  <strong className="text-blue-700 text-sm">{formatVND(formPreview.vndEquiv)}</strong>
                  <span className="text-slate-400"> (~ {formatUSD(formPreview.usdEquiv)})</span>
                </span>
              </div>

              <div className="flex items-center gap-2 shrink-0">
                <button
                  type="button"
                  onClick={resetForm}
                  className="h-9 px-3.5 text-xs font-medium text-slate-700 bg-white hover:bg-slate-50 border border-slate-200 rounded-lg transition-colors cursor-pointer whitespace-nowrap"
                >
                  Làm mới
                </button>
                <button
                  type="submit"
                  className="h-9 px-4 text-xs font-semibold text-white bg-blue-600 hover:bg-blue-700 rounded-lg transition-colors cursor-pointer inline-flex items-center gap-1.5 whitespace-nowrap"
                >
                  {editingId ? <Check className="w-3.5 h-3.5" /> : <Plus className="w-3.5 h-3.5" />}
                  <span>{editingId ? 'Lưu thay đổi' : 'Thêm khoản chi ngoài'}</span>
                </button>
              </div>
            </div>
          </form>
        )}
      </section>

      {/* Filter Bar & Ledger Table */}
      <section className="bg-white border border-slate-200 rounded-xl overflow-hidden">
        {/* Toolbar */}
        <div className="p-4 border-b border-slate-100 space-y-3">
          <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
            {/* Search + View Mode Switcher */}
            <div className="relative flex-1 max-w-md">
              <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Tìm tên khoản chi, số hóa đơn/UNC, đơn vị nhận, số D/N..."
                className="w-full h-9 pl-8.5 pr-3 text-xs border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-slate-900/10 focus:border-slate-400"
              />
            </div>

            <div className="flex items-center gap-2 flex-wrap">
              {/* Quick Paid / Unpaid Filter Bar */}
              <div className="inline-flex items-center bg-slate-100 p-1 rounded-lg overflow-x-auto max-w-full">
                {([
                  { id: 'ALL', label: `Tất cả (${records.length})` },
                  { id: 'UNPAID', label: `Chưa thanh toán (${metrics.unpaidCount})` },
                  { id: 'PAID', label: `Đã thanh toán (${metrics.paidCount})` },
                  { id: 'UNBILLED', label: `Chưa D/N (${metrics.unbilledCount})` },
                  { id: 'BILLED', label: `Chờ thu D/N (${metrics.billedPendingCount})` },
                  { id: 'INTERNAL', label: `Nội bộ (${metrics.internalAbsorbedCount})` },
                ] as Array<{ id: StatusFilter; label: string }>).map((tab) => {
                  const isActive = statusFilter === tab.id;
                  const activeTone =
                    tab.id === 'PAID'
                      ? 'bg-emerald-600 text-white shadow-xs font-semibold'
                      : tab.id === 'UNPAID'
                      ? 'bg-amber-500 text-white shadow-xs font-semibold'
                      : 'bg-white text-slate-900 shadow-xs font-semibold';
                  return (
                    <button
                      key={tab.id}
                      type="button"
                      onClick={() => setStatusFilter(tab.id)}
                      className={`px-2.5 py-1 text-xs font-medium rounded-md transition-colors cursor-pointer whitespace-nowrap shrink-0 ${
                        isActive ? activeTone : 'text-slate-600 hover:text-slate-900'
                      }`}
                    >
                      {tab.label}
                    </button>
                  );
                })}
              </div>

              {/* Cards / Table View Toggle */}
              <div className="inline-flex items-center bg-slate-100 p-1 rounded-lg shrink-0" role="group" aria-label="Chế độ hiển thị">
                <button
                  type="button"
                  onClick={() => setViewMode('CARDS')}
                  className={`inline-flex items-center gap-1.5 px-2.5 py-1 text-xs font-medium rounded-md transition-colors cursor-pointer whitespace-nowrap ${
                    viewMode === 'CARDS'
                      ? 'bg-white text-slate-900 shadow-xs font-semibold'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                  title="Xem dạng thẻ trực quan"
                >
                  <LayoutGrid className="w-3.5 h-3.5" />
                  <span>Thẻ</span>
                </button>
                <button
                  type="button"
                  onClick={() => setViewMode('TABLE')}
                  className={`inline-flex items-center gap-1.5 px-2.5 py-1 text-xs font-medium rounded-md transition-colors cursor-pointer whitespace-nowrap ${
                    viewMode === 'TABLE'
                      ? 'bg-white text-slate-900 shadow-xs font-semibold'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                  title="Xem dạng bảng chi tiết"
                >
                  <Table2 className="w-3.5 h-3.5" />
                  <span>Bảng</span>
                </button>
              </div>
            </div>
          </div>

          {/* Secondary Filter Dropdowns + Select All Unbilled */}
          <div className="flex flex-wrap items-center gap-2">
            {unbilledFiltered.length > 0 && (
              <label className="h-8 px-2.5 text-xs font-medium text-slate-700 border border-slate-200 rounded-lg bg-slate-50/70 inline-flex items-center gap-2 cursor-pointer select-none whitespace-nowrap">
                <input
                  type="checkbox"
                  checked={allUnbilledSelected}
                  onChange={toggleSelectAllUnbilled}
                  className="rounded border-slate-300 cursor-pointer"
                />
                <span>Chọn {unbilledFiltered.length} khoản chưa D/N</span>
              </label>
            )}

            <select
              value={categoryFilter}
              onChange={(e) => setCategoryFilter(e.target.value)}
              className="h-8 px-2.5 text-xs border border-slate-200 rounded-lg bg-white text-slate-700"
            >
              <option value="ALL">Tất cả nhóm phí</option>
              {(Object.keys(DISBURSEMENT_CATEGORY_LABELS) as DisbursementCategory[]).map((k) => (
                <option key={k} value={k}>
                  {DISBURSEMENT_CATEGORY_LABELS[k].vi}
                </option>
              ))}
            </select>

            <select
              value={fundingFilter}
              onChange={(e) => setFundingFilter(e.target.value as FundingFilter)}
              className="h-8 px-2.5 text-xs border border-slate-200 rounded-lg bg-white text-slate-700"
            >
              <option value="ALL">Mọi nguồn chi</option>
              <option value="COMPANY_ACCOUNT">Tài khoản Công ty</option>
              <option value="PERSONAL_ACCOUNT">Tài khoản Cá nhân</option>
            </select>

            <select
              value={docTypeFilter}
              onChange={(e) => setDocTypeFilter(e.target.value as DocTypeFilter)}
              className="h-8 px-2.5 text-xs border border-slate-200 rounded-lg bg-white text-slate-700"
            >
              <option value="ALL">Mọi loại chứng từ</option>
              <option value="VAT_INVOICE">Có hóa đơn VAT</option>
              <option value="NON_VAT_RECEIPT">Biên lai (Non-VAT)</option>
              <option value="NO_RECEIPT">Không chứng từ</option>
            </select>

            {hasActiveFilters && (
              <button
                type="button"
                onClick={resetFilters}
                className="h-8 px-2.5 text-xs font-medium text-blue-700 hover:bg-blue-50 rounded-lg cursor-pointer whitespace-nowrap"
              >
                Xóa bộ lọc
              </button>
            )}

            <div className="ml-auto text-xs text-slate-500 font-mono tabular-nums">
              Hiển thị {filteredRecords.length}/{records.length} khoản ·{' '}
              <strong className="text-slate-900">{formatVND(filteredTotals.vnd)}</strong>
            </div>
          </div>

          {/* Bulk Action Bar when unbilled items are selected */}
          {selectedRecords.length > 0 && (
            <div className="p-3 rounded-lg bg-slate-900 text-white flex flex-col lg:flex-row lg:items-center justify-between gap-3">
              <div className="text-xs flex flex-wrap items-center gap-x-2 gap-y-1">
                <span>
                  Đã chọn <strong>{selectedRecords.length} khoản</strong> chưa lập D/N
                </span>
                <span aria-hidden="true" className="text-slate-500">·</span>
                <span className="font-mono tabular-nums font-bold text-amber-300">
                  {formatVND(selectedTotalVnd)}
                </span>
              </div>

              <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2">
                <input
                  type="text"
                  value={dnIssueReason}
                  onChange={(e) => setDnIssueReason(e.target.value)}
                  placeholder="Lý do xuất D/N chi ngoài (tùy chọn)..."
                  className="h-8 px-2.5 text-xs bg-slate-800 border border-slate-700 rounded-md text-white placeholder:text-slate-400 focus:outline-none focus:border-slate-500 sm:w-64"
                />
                <button
                  type="button"
                  onClick={handleCreateSeparateDebitNote}
                  className="h-8 px-3.5 text-xs font-semibold bg-amber-400 hover:bg-amber-300 text-slate-950 rounded-md cursor-pointer inline-flex items-center justify-center gap-1.5 whitespace-nowrap shrink-0"
                >
                  <FilePlus2 className="w-3.5 h-3.5" />
                  <span>Tạo Debit Note Chi Ngoài Riêng</span>
                </button>
                <button
                  type="button"
                  onClick={() => setSelectedIds([])}
                  className="h-8 px-2.5 text-xs text-slate-300 hover:text-white cursor-pointer whitespace-nowrap"
                >
                  Bỏ chọn
                </button>
              </div>
            </div>
          )}
        </div>

        {/* Empty State */}
        {filteredRecords.length === 0 ? (
          <div className="px-6 py-12 text-center space-y-2.5">
            <Receipt className="w-8 h-8 text-slate-300 mx-auto" />
            <div className="text-sm font-semibold text-slate-800">
              {records.length === 0
                ? 'Chưa có khoản phí chi ngoài nào cho đơn hàng này'
                : 'Không tìm thấy khoản chi ngoài phù hợp bộ lọc'}
            </div>
            <p className="text-xs text-slate-500 max-w-md mx-auto">
              {records.length === 0
                ? 'Hãy chọn nhanh một khoản phổ biến hoặc điền biểu mẫu phía trên để tách biệt chi hộ, thuế nộp hộ và phát sinh thực tế khỏi báo giá chính.'
                : 'Thử xóa từ khóa tìm kiếm hoặc chuyển về chế độ xem Tất cả.'}
            </p>
            {records.length === 0 && !isFormExpanded && (
              <button
                type="button"
                onClick={() => setIsFormExpanded(true)}
                className="h-9 px-4 text-xs font-semibold text-white bg-slate-900 hover:bg-slate-800 rounded-lg cursor-pointer inline-flex items-center gap-1.5"
              >
                <Plus className="w-3.5 h-3.5" />
                <span>Ghi nhận khoản chi đầu tiên</span>
              </button>
            )}
          </div>
        ) : viewMode === 'CARDS' ? (
          /* Visual Card Layout (Default) */
          <div className="p-4 bg-slate-50/50 space-y-4">
            <div className="grid grid-cols-1 md:grid-cols-2 2xl:grid-cols-3 gap-3.5">
              {filteredRecords.map((rec) => {
                const isInternal = !rec.isReimbursable || rec.status === 'INTERNAL_ABSORBED';
                const isPaid = rec.status === 'RECOVERED' || rec.status === 'OFFSET';
                const isUnbilled = rec.isReimbursable && rec.status === 'UNBILLED';
                const isSelected = selectedIds.includes(rec.id);
                const src = resolveFundingSource(rec);
                const docType = resolveInvoiceDocType(rec);
                const reimbStatus = resolveReimbursementStatus(rec);

                return (
                  <article
                    key={rec.id}
                    className={`bg-white border rounded-xl p-4 flex flex-col justify-between gap-3 transition-colors ${
                      isSelected
                        ? 'border-blue-500 ring-1 ring-blue-500/20'
                        : 'border-slate-200 hover:border-slate-300'
                    }`}
                  >
                    <div className="space-y-3">
                      {/* Card Header: Checkbox + Title + Paid/Unpaid Status */}
                      <div className="flex items-start justify-between gap-2.5">
                        <div className="flex items-start gap-2.5 min-w-0">
                          {isUnbilled ? (
                            <input
                              type="checkbox"
                              checked={isSelected}
                              onChange={() => toggleSelect(rec.id)}
                              aria-label={`Chọn ${rec.title}`}
                              className="rounded border-slate-300 cursor-pointer mt-1 shrink-0"
                            />
                          ) : (
                            <Lock
                              className="w-3.5 h-3.5 text-slate-300 mt-1 shrink-0"
                              aria-label="Đã khóa hoặc nội bộ"
                            />
                          )}
                          <div className="min-w-0">
                            <h4 className="text-sm font-semibold text-slate-900 leading-snug line-clamp-2">
                              {rec.title}
                            </h4>
                            <div className="mt-1 text-[11px] text-slate-500 flex flex-wrap items-center gap-x-1.5 gap-y-0.5">
                              <span className="font-mono text-slate-600">{rec.code}</span>
                              <span aria-hidden="true">·</span>
                              <span>{DISBURSEMENT_CATEGORY_LABELS[rec.category]?.vi || rec.category}</span>
                              <span aria-hidden="true">·</span>
                              <span className="font-mono tabular-nums">{rec.disbursementDate || '—'}</span>
                            </div>
                          </div>
                        </div>

                        {/* Clear Paid / Unpaid / Internal semantic label with icon (no pill clutter) */}
                        <div
                          className={`text-[11px] font-semibold inline-flex items-center gap-1 whitespace-nowrap shrink-0 mt-0.5 ${
                            isInternal
                              ? 'text-slate-600'
                              : isPaid
                              ? 'text-emerald-700'
                              : rec.status === 'BILLED_ON_DEBIT_NOTE'
                              ? 'text-blue-700'
                              : 'text-amber-700'
                          }`}
                        >
                          {isInternal ? (
                            <Wallet className="w-3.5 h-3.5 shrink-0" />
                          ) : isPaid ? (
                            <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />
                          ) : (
                            <Clock className="w-3.5 h-3.5 shrink-0" />
                          )}
                          <span>
                            {isInternal
                              ? 'Nội bộ'
                              : isPaid
                              ? 'Đã thanh toán'
                              : rec.status === 'BILLED_ON_DEBIT_NOTE'
                              ? 'Chờ thu D/N'
                              : 'Chưa thanh toán'}
                          </span>
                        </div>
                      </div>

                      {/* Shaded Amount Band (Borderless inner surface to avoid card-in-card) */}
                      <div className="bg-slate-50 rounded-lg px-3 py-2.5 flex items-center justify-between gap-3">
                        <div className="text-[11px] text-slate-600 font-mono tabular-nums">
                          <div>
                            {rec.quantity} {rec.unit} ×{' '}
                            {rec.currency === 'USD' ? formatUSD(rec.unitPrice) : formatVND(rec.unitPrice)}
                          </div>
                          <div className="text-slate-500 mt-0.5">VAT {rec.vatRate}%</div>
                        </div>
                        <div className="text-right font-mono tabular-nums">
                          <div className="text-base font-bold text-slate-900">
                            {formatVND(rec.totalVndEquivalent || 0)}
                          </div>
                          <div className="text-[11px] text-slate-500">
                            ~ {formatUSD(rec.totalUsdEquivalent || 0)}
                          </div>
                        </div>
                      </div>

                      {/* Clean 2-Column Metadata Details */}
                      <dl className="grid grid-cols-2 gap-x-3 gap-y-2 text-[11px]">
                        <div className="min-w-0">
                          <dt className="text-slate-400">Chứng từ / HĐ</dt>
                          <dd className="text-slate-800 font-medium truncate mt-0.5">
                            <span className="font-mono">{rec.receiptRef || 'Chưa nhập'}</span>
                            <span className="text-slate-400 font-normal"> · {INVOICE_DOC_TYPE_META[docType].shortVi}</span>
                          </dd>
                        </div>

                        <div className="min-w-0">
                          <dt className="text-slate-400">Đơn vị nhận</dt>
                          <dd className="text-slate-800 font-medium truncate mt-0.5">
                            {rec.payeeName || '—'}
                          </dd>
                        </div>

                        <div className="min-w-0">
                          <dt className="text-slate-400">Nguồn chi</dt>
                          <dd className="text-slate-800 font-medium truncate mt-0.5">
                            {FUNDING_SOURCE_META[src].shortVi}
                            <span className="text-slate-500 font-normal">
                              {' · '}
                              {src === 'PERSONAL_ACCOUNT'
                                ? rec.payerPersonName || rec.advancedBy
                                : rec.fundingAccountName || 'Quỹ Cty'}
                            </span>
                          </dd>
                        </div>

                        <div className="min-w-0">
                          <dt className="text-slate-400">
                            {rec.debitNoteNumber ? 'Debit Note' : src === 'PERSONAL_ACCOUNT' ? 'Hoàn ứng CN' : 'Hạn thu hồi'}
                          </dt>
                          <dd className="mt-0.5 truncate font-medium">
                            {rec.debitNoteNumber ? (
                              <button
                                type="button"
                                onClick={() => onOpenDebitNote?.(quote, rec.debitNoteId, 'preview')}
                                className="font-mono text-blue-700 hover:underline cursor-pointer"
                              >
                                {rec.debitNoteNumber}
                              </button>
                            ) : src === 'PERSONAL_ACCOUNT' ? (
                              <span className={reimbStatus === 'PENDING_REIMBURSE' ? 'text-rose-700' : 'text-emerald-700'}>
                                {REIMBURSEMENT_STATUS_META[reimbStatus].vi}
                              </span>
                            ) : (
                              <span className="font-mono tabular-nums text-slate-600">
                                {rec.expectedRecoveryDate || '—'}
                              </span>
                            )}
                          </dd>
                        </div>
                      </dl>

                      {rec.notes && (
                        <p className="text-[11px] text-slate-500 line-clamp-2 pt-0.5">
                          {rec.notes}
                        </p>
                      )}
                    </div>

                    {/* Card Footer Actions */}
                    <div className="pt-2.5 border-t border-slate-100 flex items-center justify-between gap-2">
                      <div className="flex items-center gap-1.5 flex-wrap">
                        {!isInternal && !isPaid && (
                          <button
                            type="button"
                            onClick={() => handleStatusChange(rec, 'RECOVERED')}
                            className="h-7 px-2.5 text-[11px] font-semibold text-emerald-800 bg-emerald-50 hover:bg-emerald-100 rounded-md transition-colors cursor-pointer inline-flex items-center gap-1 whitespace-nowrap"
                          >
                            <Check className="w-3 h-3" />
                            <span>Đánh dấu đã thanh toán</span>
                          </button>
                        )}
                        {!isInternal && isPaid && (
                          <button
                            type="button"
                            onClick={() =>
                              handleStatusChange(
                                rec,
                                rec.debitNoteId ? 'BILLED_ON_DEBIT_NOTE' : 'UNBILLED'
                              )
                            }
                            className="h-7 px-2.5 text-[11px] font-medium text-slate-600 bg-slate-100 hover:bg-slate-200 rounded-md transition-colors cursor-pointer inline-flex items-center gap-1 whitespace-nowrap"
                          >
                            <RotateCcw className="w-3 h-3" />
                            <span>Chưa thanh toán</span>
                          </button>
                        )}
                        {src === 'PERSONAL_ACCOUNT' && reimbStatus === 'PENDING_REIMBURSE' && (
                          <button
                            type="button"
                            onClick={() => handleMarkPersonalReimbursed(rec)}
                            className="h-7 px-2 text-[11px] font-medium text-violet-700 hover:bg-violet-50 rounded-md cursor-pointer whitespace-nowrap"
                          >
                            Hoàn ứng CN
                          </button>
                        )}
                      </div>

                      {confirmDeleteId === rec.id ? (
                        <div className="inline-flex items-center gap-1 shrink-0">
                          <button
                            type="button"
                            onClick={() => handleConfirmDelete(rec.id)}
                            className="h-7 px-2 text-[11px] font-semibold text-white bg-rose-600 hover:bg-rose-700 rounded cursor-pointer"
                          >
                            Xóa
                          </button>
                          <button
                            type="button"
                            onClick={() => setConfirmDeleteId(null)}
                            className="h-7 px-2 text-[11px] font-medium text-slate-600 hover:bg-slate-100 rounded cursor-pointer"
                          >
                            Hủy
                          </button>
                        </div>
                      ) : (
                        <div className="inline-flex items-center gap-0.5 shrink-0">
                          <button
                            type="button"
                            onClick={() => handleEdit(rec)}
                            title="Chỉnh sửa"
                            className="p-1.5 text-slate-500 hover:text-slate-900 hover:bg-slate-100 rounded cursor-pointer"
                          >
                            <Edit3 className="w-3.5 h-3.5" />
                          </button>
                          <button
                            type="button"
                            onClick={() => handleDuplicate(rec)}
                            title="Nhân bản nhanh"
                            className="p-1.5 text-slate-500 hover:text-slate-900 hover:bg-slate-100 rounded cursor-pointer"
                          >
                            <Copy className="w-3.5 h-3.5" />
                          </button>
                          <button
                            type="button"
                            onClick={() => setConfirmDeleteId(rec.id)}
                            title="Xóa mềm khoản chi"
                            className="p-1.5 text-slate-400 hover:text-rose-600 hover:bg-rose-50 rounded cursor-pointer"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      )}
                    </div>
                  </article>
                );
              })}
            </div>

            {/* Cards Summary Footer */}
            <div className="pt-3 border-t border-slate-200 flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-xs">
              <div className="text-slate-600">
                Tổng cộng đang hiển thị ({filteredRecords.length} khoản — tách biệt khỏi Báo giá chính):{' '}
                <strong className="font-mono tabular-nums text-slate-900 ml-1">
                  {formatVND(filteredTotals.vnd)}
                </strong>
                <span className="font-mono tabular-nums text-slate-500 ml-1.5">
                  (~ {formatUSD(filteredTotals.usd)})
                </span>
              </div>
              {onOpenDebitNote && linkedDebitNotes.length > 0 && (
                <button
                  type="button"
                  onClick={() => onOpenDebitNote(quote)}
                  className="text-xs font-semibold text-blue-700 hover:underline cursor-pointer whitespace-nowrap self-start sm:self-auto"
                >
                  Quản lý {linkedDebitNotes.length} Debit Note →
                </button>
              )}
            </div>
          </div>
        ) : (
          /* High-Density Spreadsheet Table View */
          <div className="overflow-x-auto">
            <table className="w-full text-xs text-left border-collapse">
              <thead>
                <tr className="bg-slate-50 border-b border-slate-200 text-slate-600 font-semibold">
                  <th className="w-9 px-3 py-2.5 text-center">
                    <input
                      type="checkbox"
                      checked={allUnbilledSelected}
                      onChange={toggleSelectAllUnbilled}
                      disabled={unbilledFiltered.length === 0}
                      title="Chọn tất cả khoản chưa lập D/N"
                      className="rounded border-slate-300 cursor-pointer disabled:opacity-40"
                    />
                  </th>
                  <th className="px-3 py-2.5 whitespace-nowrap">Ngày chi</th>
                  <th className="px-3 py-2.5 min-w-[230px]">Khoản chi ngoài &amp; Nhóm phí</th>
                  <th className="px-3 py-2.5 whitespace-nowrap">Chứng từ &amp; Đơn vị nhận</th>
                  <th className="px-3 py-2.5 whitespace-nowrap">Nguồn chi</th>
                  <th className="px-3 py-2.5 text-right whitespace-nowrap">SL × Đơn giá</th>
                  <th className="px-3 py-2.5 text-right whitespace-nowrap">Thành tiền (VND)</th>
                  <th className="px-3 py-2.5 whitespace-nowrap">Trạng thái thanh toán</th>
                  <th className="px-3 py-2.5 text-right whitespace-nowrap">Thao tác</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {filteredRecords.map((rec) => {
                  const isInternal = !rec.isReimbursable || rec.status === 'INTERNAL_ABSORBED';
                  const isPaid = rec.status === 'RECOVERED' || rec.status === 'OFFSET';
                  const isUnbilled = rec.isReimbursable && rec.status === 'UNBILLED';
                  const isSelected = selectedIds.includes(rec.id);
                  const src = resolveFundingSource(rec);
                  const docType = resolveInvoiceDocType(rec);
                  const reimbStatus = resolveReimbursementStatus(rec);
                  const statusMeta = DISBURSEMENT_STATUS_META[rec.status];

                  return (
                    <tr
                      key={rec.id}
                      className={`hover:bg-slate-50/80 transition-colors ${isSelected ? 'bg-blue-50/40' : ''}`}
                    >
                      <td className="px-3 py-2.5 text-center align-top">
                        {isUnbilled ? (
                          <input
                            type="checkbox"
                            checked={isSelected}
                            onChange={() => toggleSelect(rec.id)}
                            className="rounded border-slate-300 cursor-pointer mt-0.5"
                          />
                        ) : (
                          <Lock
                            className="w-3.5 h-3.5 text-slate-300 mx-auto mt-0.5"
                            aria-label="Đã khóa hoặc nội bộ"
                          />
                        )}
                      </td>

                      <td className="px-3 py-2.5 font-mono tabular-nums text-slate-600 align-top whitespace-nowrap">
                        {rec.disbursementDate || '—'}
                      </td>

                      <td className="px-3 py-2.5 align-top">
                        <div className="font-semibold text-slate-900 leading-snug">{rec.title}</div>
                        <div className="mt-0.5 text-[11px] text-slate-500 flex flex-wrap items-center gap-x-1.5">
                          <span className="font-mono">{rec.code}</span>
                          <span aria-hidden="true">·</span>
                          <span>{DISBURSEMENT_CATEGORY_LABELS[rec.category]?.vi || rec.category}</span>
                          {isInternal && (
                            <>
                              <span aria-hidden="true">·</span>
                              <span className="text-slate-600 font-medium">Nội bộ tự chịu</span>
                            </>
                          )}
                        </div>
                        {rec.notes && (
                          <div className="mt-0.5 text-[11px] text-slate-400 line-clamp-1">{rec.notes}</div>
                        )}
                      </td>

                      <td className="px-3 py-2.5 align-top">
                        <div className="font-mono text-slate-800 whitespace-nowrap">
                          {rec.receiptRef || '—'}
                        </div>
                        <div className="mt-0.5 text-[11px] text-slate-500">
                          {INVOICE_DOC_TYPE_META[docType].shortVi} · {rec.payeeName || '—'}
                        </div>
                      </td>

                      <td className="px-3 py-2.5 align-top whitespace-nowrap">
                        <div className="text-slate-800 font-medium">
                          {FUNDING_SOURCE_META[src].shortVi}
                        </div>
                        <div className="mt-0.5 text-[11px] text-slate-500">
                          {src === 'PERSONAL_ACCOUNT' ? (
                            <span>
                              {rec.payerPersonName || rec.advancedBy}
                              {reimbStatus === 'PENDING_REIMBURSE' ? (
                                <span className="text-rose-600 font-medium"> · Chờ hoàn</span>
                              ) : (
                                <span className="text-emerald-700"> · {REIMBURSEMENT_STATUS_META[reimbStatus].vi}</span>
                              )}
                            </span>
                          ) : (
                            <span>{rec.fundingAccountName || 'Quỹ công ty'}</span>
                          )}
                        </div>
                      </td>

                      <td className="px-3 py-2.5 text-right font-mono tabular-nums align-top whitespace-nowrap">
                        <div className="text-slate-800">
                          {rec.quantity} {rec.unit} ×{' '}
                          {rec.currency === 'USD' ? formatUSD(rec.unitPrice) : formatVND(rec.unitPrice)}
                        </div>
                        <div className="mt-0.5 text-[11px] text-slate-500">
                          VAT {rec.vatRate}%
                        </div>
                      </td>

                      <td className="px-3 py-2.5 text-right font-mono tabular-nums align-top whitespace-nowrap">
                        <div className="font-bold text-slate-900">{formatVND(rec.totalVndEquivalent || 0)}</div>
                        <div className="mt-0.5 text-[11px] text-slate-500">
                          ~ {formatUSD(rec.totalUsdEquivalent || 0)}
                        </div>
                      </td>

                      <td className="px-3 py-2.5 align-top whitespace-nowrap">
                        <div
                          className={`text-xs font-semibold inline-flex items-center gap-1 ${
                            isInternal
                              ? 'text-slate-600'
                              : isPaid
                              ? 'text-emerald-700'
                              : rec.status === 'BILLED_ON_DEBIT_NOTE'
                              ? 'text-blue-700'
                              : 'text-amber-700'
                          }`}
                        >
                          {isPaid ? 'Đã thanh toán' : isInternal ? statusMeta.vi : `Chưa TT · ${statusMeta.vi}`}
                        </div>
                        {rec.debitNoteNumber && (
                          <button
                            type="button"
                            onClick={() => onOpenDebitNote?.(quote, rec.debitNoteId, 'preview')}
                            className="mt-0.5 text-[11px] font-mono text-blue-700 hover:underline cursor-pointer block"
                          >
                            {rec.debitNoteNumber}
                          </button>
                        )}
                      </td>

                      <td className="px-3 py-2.5 text-right align-top whitespace-nowrap">
                        {confirmDeleteId === rec.id ? (
                          <div className="inline-flex items-center gap-1">
                            <button
                              type="button"
                              onClick={() => handleConfirmDelete(rec.id)}
                              className="px-2 py-1 text-[11px] font-semibold text-white bg-rose-600 hover:bg-rose-700 rounded cursor-pointer"
                            >
                              Xóa
                            </button>
                            <button
                              type="button"
                              onClick={() => setConfirmDeleteId(null)}
                              className="px-2 py-1 text-[11px] font-medium text-slate-600 hover:bg-slate-100 rounded cursor-pointer"
                            >
                              Hủy
                            </button>
                          </div>
                        ) : (
                          <div className="inline-flex items-center gap-1">
                            {!isInternal && !isPaid && (
                              <button
                                type="button"
                                onClick={() => handleStatusChange(rec, 'RECOVERED')}
                                title="Đánh dấu đã thanh toán"
                                className="px-2 py-1 text-[11px] font-semibold text-emerald-700 hover:bg-emerald-50 rounded cursor-pointer"
                              >
                                Đã TT
                              </button>
                            )}
                            {!isInternal && isPaid && (
                              <button
                                type="button"
                                onClick={() =>
                                  handleStatusChange(
                                    rec,
                                    rec.debitNoteId ? 'BILLED_ON_DEBIT_NOTE' : 'UNBILLED'
                                  )
                                }
                                title="Chuyển lại chưa thanh toán"
                                className="px-2 py-1 text-[11px] font-medium text-slate-600 hover:bg-slate-100 rounded cursor-pointer"
                              >
                                Mở lại
                              </button>
                            )}
                            {src === 'PERSONAL_ACCOUNT' && reimbStatus === 'PENDING_REIMBURSE' && (
                              <button
                                type="button"
                                onClick={() => handleMarkPersonalReimbursed(rec)}
                                title="Đánh dấu công ty đã hoàn ứng cá nhân"
                                className="px-2 py-1 text-[11px] font-medium text-violet-700 hover:bg-violet-50 rounded cursor-pointer"
                              >
                                Hoàn CN
                              </button>
                            )}
                            <button
                              type="button"
                              onClick={() => handleEdit(rec)}
                              title="Chỉnh sửa"
                              className="p-1.5 text-slate-500 hover:text-slate-900 hover:bg-slate-100 rounded cursor-pointer"
                            >
                              <Edit3 className="w-3.5 h-3.5" />
                            </button>
                            <button
                              type="button"
                              onClick={() => handleDuplicate(rec)}
                              title="Nhân bản nhanh"
                              className="p-1.5 text-slate-500 hover:text-slate-900 hover:bg-slate-100 rounded cursor-pointer"
                            >
                              <Copy className="w-3.5 h-3.5" />
                            </button>
                            <button
                              type="button"
                              onClick={() => setConfirmDeleteId(rec.id)}
                              title="Xóa mềm khoản chi"
                              className="p-1.5 text-slate-400 hover:text-rose-600 hover:bg-rose-50 rounded cursor-pointer"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          </div>
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
              <tfoot>
                <tr className="bg-slate-50 border-t border-slate-200 font-semibold text-slate-900">
                  <td colSpan={6} className="px-3 py-3 text-right text-xs">
                    Tổng cộng chi ngoài ({filteredRecords.length} khoản — tách biệt khỏi Báo giá chính):
                  </td>
                  <td className="px-3 py-3 text-right font-mono tabular-nums whitespace-nowrap">
                    <div>{formatVND(filteredTotals.vnd)}</div>
                    <div className="text-[11px] font-normal text-slate-500">
                      ~ {formatUSD(filteredTotals.usd)}
                    </div>
                  </td>
                  <td colSpan={2} className="px-3 py-3 text-right">
                    {onOpenDebitNote && linkedDebitNotes.length > 0 && (
                      <button
                        type="button"
                        onClick={() => onOpenDebitNote(quote)}
                        className="text-xs font-semibold text-blue-700 hover:underline cursor-pointer whitespace-nowrap"
                      >
                        Quản lý {linkedDebitNotes.length} Debit Note →
                      </button>
                    )}
                  </td>
                </tr>
              </tfoot>
            </table>
          </div>
        )}
      </section>
    </div>
  );
};
