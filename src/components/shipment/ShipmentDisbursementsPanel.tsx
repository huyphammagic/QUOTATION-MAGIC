import React, { useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  ArrowRight,
  Building2,
  Check,
  CheckCircle2,
  Clock,
  Edit3,
  ExternalLink,
  FileCheck2,
  FilePlus2,
  History,
  Landmark,
  Plus,
  Receipt,
  Search,
  Sparkles,
  Trash2,
  User,
  UserCheck,
  Wallet,
  X,
} from 'lucide-react';
import { CompanyProfile, QuoteData } from '../../types/logistics';
import { ShipmentRecord } from '../../types/shipment';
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
  PersonalReimbursementStatus,
  REIMBURSEMENT_STATUS_META,
  ShipmentDisbursementRecord,
} from '../../types/shipmentDisbursement';
import {
  resolveFundingSource,
  resolveInvoiceDocType,
  resolveReimbursementStatus,
  ShipmentDisbursementService,
} from '../../services/shipment/shipmentDisbursementService';
import { DebitNoteService } from '../../services/debitNote/debitNoteService';
import { DebitNoteRecord } from '../../types/debitNote';

interface ShipmentDisbursementsPanelProps {
  shipment: ShipmentRecord;
  linkedQuote?: QuoteData | null;
  companyProfile?: CompanyProfile;
  currentUser?: { uid: string; displayName?: string; email?: string };
  activeLanguage?: 'vi' | 'en';
  onOpenDebitNote?: (quote: QuoteData) => void;
  onOpenFundingHub?: () => void;
  onDisbursementsChanged?: () => void;
}

type StatusFilter = 'ALL' | DisbursementStatus;
type FundingFilter = 'ALL' | 'COMPANY_ACCOUNT' | 'PERSONAL_ACCOUNT' | 'PENDING_REIMBURSE';

export const ShipmentDisbursementsPanel: React.FC<ShipmentDisbursementsPanelProps> = ({
  shipment,
  linkedQuote,
  companyProfile,
  currentUser = { uid: 'user_operator', displayName: 'Logistics Operator' },
  activeLanguage = 'vi',
  onOpenDebitNote,
  onOpenFundingHub,
  onDisbursementsChanged,
}) => {
  const actorName = currentUser.displayName || currentUser.email || 'Logistics Operator';
  const defaultExchangeRate =
    shipment.quotationSnapshot?.exchangeRate || linkedQuote?.exchangeRate || 25400;

  const companyBankOptions = useMemo(
    () => ShipmentDisbursementService.getCompanyBankOptions(companyProfile),
    [companyProfile]
  );

  const [records, setRecords] = useState<ShipmentDisbursementRecord[]>(() =>
    ShipmentDisbursementService.getDisbursementsForShipment(shipment.id)
  );
  const [debitNotesForContext, setDebitNotesForContext] = useState<DebitNoteRecord[]>(() =>
    DebitNoteService.getDebitNotesForShipment(shipment.id, shipment.quotationId)
  );

  // Filters & Selection
  const [statusFilter, setStatusFilter] = useState<StatusFilter>('ALL');
  const [fundingFilter, setFundingFilter] = useState<FundingFilter>('ALL');
  const [searchTerm, setSearchTerm] = useState('');
  const [selectedIds, setSelectedIds] = useState<string[]>([]);

  // Form state
  const [isFormOpen, setIsFormOpen] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [title, setTitle] = useState('');
  const [code, setCode] = useState('DISB');
  const [category, setCategory] = useState<DisbursementCategory>('PORT_LOLO');
  const [unit, setUnit] = useState('lô');
  const [quantity, setQuantity] = useState<number>(1);
  const [unitPrice, setUnitPrice] = useState<number>(0);
  const [currency, setCurrency] = useState<'VND' | 'USD'>('VND');
  const [vatRate, setVatRate] = useState<number>(0);
  const [exchangeRate, setExchangeRate] = useState<number>(defaultExchangeRate);
  const [disbursementDate, setDisbursementDate] = useState<string>(
    new Date().toISOString().split('T')[0]
  );
  const [expectedRecoveryDate, setExpectedRecoveryDate] = useState<string>(() => {
    const d = new Date(Date.now() + 7 * 86400000);
    return d.toISOString().split('T')[0];
  });
  const [advancedBy, setAdvancedBy] = useState<string>(actorName);
  const [payeeName, setPayeeName] = useState<string>('');
  const [receiptRef, setReceiptRef] = useState<string>('');
  const [attachmentNote, setAttachmentNote] = useState<string>('');
  const [notes, setNotes] = useState<string>('');
  const [isReimbursable, setIsReimbursable] = useState<boolean>(true);
  const [fundingSource, setFundingSource] = useState<DisbursementFundingSource>('COMPANY_ACCOUNT');
  const [fundingAccountName, setFundingAccountName] = useState<string>(
    () => companyBankOptions[0]?.name || 'Vietcombank Công ty'
  );
  const [fundingAccountNumber, setFundingAccountNumber] = useState<string>(
    () => companyBankOptions[0]?.accountNumber || ''
  );
  const [payerPersonName, setPayerPersonName] = useState<string>(actorName);
  const [personalBankInfo, setPersonalBankInfo] = useState<string>('');
  const [invoiceDocType, setInvoiceDocType] = useState<ExpenseInvoiceDocType>('NON_VAT_RECEIPT');
  const [reimbursementStatus, setReimbursementStatus] =
    useState<PersonalReimbursementStatus>('NOT_APPLICABLE');
  const [reimbursementRef, setReimbursementRef] = useState<string>('');
  const [reimbursedFromAccount, setReimbursedFromAccount] = useState<string>(
    () => companyBankOptions[0]?.name || 'Vietcombank Công ty'
  );
  const [formError, setFormError] = useState<string | null>(null);

  // Inline quick personal reimbursement confirmation state
  const [quickReimburseTarget, setQuickReimburseTarget] = useState<ShipmentDisbursementRecord | null>(
    null
  );
  const [quickReimburseBank, setQuickReimburseBank] = useState<string>(
    () => companyBankOptions[0]?.name || 'Vietcombank Công ty'
  );
  const [quickReimburseRef, setQuickReimburseRef] = useState<string>('');
  const [quickReimburseDate, setQuickReimburseDate] = useState<string>(
    new Date().toISOString().split('T')[0]
  );

  // Debit Note push state
  const [pushMode, setPushMode] = useState<
    'APPEND_EXISTING' | 'NEW_DISBURSEMENT_ONLY' | 'NEW_FROM_QUOTE_AND_DISBURSEMENTS'
  >(() =>
    debitNotesForContext.some((d) => d.status !== 'PAID' && d.status !== 'CANCELLED')
      ? 'APPEND_EXISTING'
      : 'NEW_DISBURSEMENT_ONLY'
  );
  const [selectedTargetDnId, setSelectedTargetDnId] = useState<string>(() => {
    const openDn = debitNotesForContext.find(
      (d) => d.status !== 'PAID' && d.status !== 'CANCELLED'
    );
    return openDn?.id || '';
  });

  // UI feedback & inline confirm states
  const [bannerMessage, setBannerMessage] = useState<{
    type: 'success' | 'error';
    text: string;
    pushedDebitNote?: DebitNoteRecord;
  } | null>(null);
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const [expandedAuditId, setExpandedAuditId] = useState<string | null>(null);

  const reloadLocalState = () => {
    const fresh = ShipmentDisbursementService.getDisbursementsForShipment(shipment.id);
    setRecords(fresh);
    const dns = DebitNoteService.getDebitNotesForShipment(shipment.id, shipment.quotationId);
    setDebitNotesForContext(dns);
    onDisbursementsChanged?.();
  };

  useEffect(() => {
    reloadLocalState();

    const handleEvent = () => reloadLocalState();
    window.addEventListener('shipment-disbursements-updated', handleEvent);
    window.addEventListener('cloud-vault-module-updated', handleEvent);
    return () => {
      window.removeEventListener('shipment-disbursements-updated', handleEvent);
      window.removeEventListener('cloud-vault-module-updated', handleEvent);
    };
  }, [shipment.id, shipment.quotationId]);

  const summary = useMemo(
    () => ShipmentDisbursementService.computeDisbursementSummary(records, shipment.status),
    [records, shipment.status]
  );

  const filteredRecords = useMemo(() => {
    const q = searchTerm.toLowerCase().trim();
    return records.filter((r) => {
      if (statusFilter !== 'ALL' && r.status !== statusFilter) return false;
      const src = resolveFundingSource(r);
      const reimb = resolveReimbursementStatus(r);
      if (fundingFilter === 'COMPANY_ACCOUNT' && src !== 'COMPANY_ACCOUNT') return false;
      if (fundingFilter === 'PERSONAL_ACCOUNT' && src !== 'PERSONAL_ACCOUNT') return false;
      if (
        fundingFilter === 'PENDING_REIMBURSE' &&
        !(src === 'PERSONAL_ACCOUNT' && reimb === 'PENDING_REIMBURSE')
      ) {
        return false;
      }
      if (q) {
        const hit =
          r.title.toLowerCase().includes(q) ||
          r.code.toLowerCase().includes(q) ||
          r.payeeName.toLowerCase().includes(q) ||
          r.advancedBy.toLowerCase().includes(q) ||
          (r.fundingAccountName || '').toLowerCase().includes(q) ||
          (r.payerPersonName || '').toLowerCase().includes(q) ||
          r.receiptRef.toLowerCase().includes(q) ||
          (r.debitNoteNumber || '').toLowerCase().includes(q);
        if (!hit) return false;
      }
      return true;
    });
  }, [records, statusFilter, fundingFilter, searchTerm]);

  const unbilledRecords = useMemo(
    () => records.filter((r) => r.isReimbursable && r.status === 'UNBILLED'),
    [records]
  );

  const openDebitNotes = useMemo(
    () => debitNotesForContext.filter((d) => d.status !== 'CANCELLED'),
    [debitNotesForContext]
  );

  useEffect(() => {
    if (openDebitNotes.length > 0 && !selectedTargetDnId) {
      const preferred =
        openDebitNotes.find((d) => d.status !== 'PAID') || openDebitNotes[0];
      if (preferred) {
        setSelectedTargetDnId(preferred.id);
        setPushMode('APPEND_EXISTING');
      }
    }
  }, [openDebitNotes.length]);

  const resetForm = () => {
    setEditingId(null);
    setTitle('');
    setCode('DISB');
    setCategory('PORT_LOLO');
    setUnit('lô');
    setQuantity(1);
    setUnitPrice(0);
    setCurrency('VND');
    setVatRate(0);
    setExchangeRate(defaultExchangeRate);
    setDisbursementDate(new Date().toISOString().split('T')[0]);
    setExpectedRecoveryDate(
      new Date(Date.now() + 7 * 86400000).toISOString().split('T')[0]
    );
    setAdvancedBy(actorName);
    setPayeeName('');
    setReceiptRef('');
    setAttachmentNote('');
    setNotes('');
    setIsReimbursable(true);
    setFundingSource('COMPANY_ACCOUNT');
    setFundingAccountName(companyBankOptions[0]?.name || 'Vietcombank Công ty');
    setFundingAccountNumber(companyBankOptions[0]?.accountNumber || '');
    setPayerPersonName(actorName);
    setPersonalBankInfo('');
    setInvoiceDocType('NON_VAT_RECEIPT');
    setReimbursementStatus('NOT_APPLICABLE');
    setReimbursementRef('');
    setReimbursedFromAccount(companyBankOptions[0]?.name || 'Vietcombank Công ty');
    setFormError(null);
  };

  const applyPreset = (preset: DisbursementPreset) => {
    setTitle(activeLanguage === 'vi' ? preset.titleVi : preset.titleEn);
    setCode(preset.code);
    setCategory(preset.category);
    setUnit(preset.unit);
    setCurrency(preset.defaultCurrency);
    setVatRate(preset.defaultVatRate);
    setInvoiceDocType(preset.defaultVatRate > 0 ? 'VAT_INVOICE' : 'NON_VAT_RECEIPT');
    setPayeeName(preset.defaultPayee);
    setFormError(null);
  };

  const handleEditRecord = (r: ShipmentDisbursementRecord) => {
    const resolvedSrc = resolveFundingSource(r);
    setEditingId(r.id);
    setTitle(r.title);
    setCode(r.code);
    setCategory(r.category);
    setUnit(r.unit);
    setQuantity(r.quantity);
    setUnitPrice(r.unitPrice);
    setCurrency(r.currency);
    setVatRate(r.vatRate);
    setExchangeRate(r.exchangeRate || defaultExchangeRate);
    setDisbursementDate(r.disbursementDate);
    setExpectedRecoveryDate(r.expectedRecoveryDate || '');
    setAdvancedBy(r.advancedBy);
    setPayeeName(r.payeeName);
    setReceiptRef(r.receiptRef);
    setAttachmentNote(r.attachmentNote || '');
    setNotes(r.notes || '');
    setIsReimbursable(r.isReimbursable);
    setFundingSource(resolvedSrc);
    setFundingAccountName(
      r.fundingAccountName || companyBankOptions[0]?.name || 'Vietcombank Công ty'
    );
    setFundingAccountNumber(r.fundingAccountNumber || '');
    setPayerPersonName(r.payerPersonName || r.advancedBy || actorName);
    setPersonalBankInfo(r.personalBankInfo || '');
    setInvoiceDocType(resolveInvoiceDocType(r));
    setReimbursementStatus(
      resolvedSrc === 'PERSONAL_ACCOUNT'
        ? r.reimbursementStatus || 'PENDING_REIMBURSE'
        : 'NOT_APPLICABLE'
    );
    setReimbursementRef(r.reimbursementRef || '');
    setReimbursedFromAccount(
      r.reimbursedFromAccount || companyBankOptions[0]?.name || 'Vietcombank Công ty'
    );
    setFormError(null);
    setIsFormOpen(true);
  };

  const previewTotals = useMemo(() => {
    const qty = Math.max(0, Number(quantity) || 0);
    const price = Math.max(0, Number(unitPrice) || 0);
    const amt = currency === 'VND' ? Math.round(qty * price) : Math.round(qty * price * 100) / 100;
    const vat =
      currency === 'VND'
        ? Math.round((amt * vatRate) / 100)
        : Math.round(((amt * vatRate) / 100) * 100) / 100;
    const total = currency === 'VND' ? Math.round(amt + vat) : Math.round((amt + vat) * 100) / 100;
    const ex = exchangeRate > 0 ? exchangeRate : 25400;
    return {
      amount: amt,
      vatAmount: vat,
      totalAmount: total,
      vndEq: currency === 'VND' ? total : Math.round(total * ex),
      usdEq: currency === 'USD' ? total : Math.round((total / ex) * 100) / 100,
    };
  }, [quantity, unitPrice, currency, vatRate, exchangeRate]);

  const handleSaveForm = (e: React.FormEvent) => {
    e.preventDefault();
    if (!title.trim()) {
      setFormError(
        activeLanguage === 'vi'
          ? 'Vui lòng nhập tên khoản chi phí ứng trước.'
          : 'Please enter an expense title.'
      );
      return;
    }
    if (Number(unitPrice) <= 0 || Number(quantity) <= 0) {
      setFormError(
        activeLanguage === 'vi'
          ? 'Số lượng và đơn giá phải lớn hơn 0.'
          : 'Quantity and unit price must be greater than 0.'
      );
      return;
    }
    if (fundingSource === 'COMPANY_ACCOUNT' && !fundingAccountName.trim()) {
      setFormError(
        activeLanguage === 'vi'
          ? 'Vui lòng chọn hoặc nhập tên Tài khoản / Quỹ Công ty chi tiền.'
          : 'Please specify the company bank/cash account.'
      );
      return;
    }
    if (fundingSource === 'PERSONAL_ACCOUNT' && !payerPersonName.trim() && !advancedBy.trim()) {
      setFormError(
        activeLanguage === 'vi'
          ? 'Vui lòng nhập tên cá nhân đã chi tiền bằng tài khoản cá nhân.'
          : 'Please specify the person who paid using a personal account.'
      );
      return;
    }

    const effectiveAdvancedBy =
      fundingSource === 'COMPANY_ACCOUNT'
        ? fundingAccountName.trim() || advancedBy.trim() || 'Tài khoản Công ty'
        : payerPersonName.trim() || advancedBy.trim() || actorName;

    const saved = ShipmentDisbursementService.upsertDisbursement(
      {
        id: editingId || undefined,
        companyId: shipment.companyId || 'company_profile',
        expenseScope: 'SHIPMENT',
        shipmentId: shipment.id,
        shipmentNumber: shipment.shipmentNumber,
        quotationId: shipment.quotationId,
        quotationNumber: shipment.quotationNumber,
        customerId: shipment.customerId,
        customerName: shipment.customerName,
        code: code.trim().toUpperCase() || 'DISB',
        title: title.trim(),
        category,
        unit: unit.trim() || 'lô',
        quantity: Number(quantity),
        unitPrice: Number(unitPrice),
        currency,
        vatRate: Number(vatRate),
        exchangeRate: Number(exchangeRate) || defaultExchangeRate,
        disbursementDate,
        expectedRecoveryDate: expectedRecoveryDate || undefined,
        advancedBy: effectiveAdvancedBy,
        payeeName: payeeName.trim() || 'Chưa ghi rõ đơn vị nhận',
        receiptRef: receiptRef.trim() || 'Chưa có số biên lai',
        attachmentNote: attachmentNote.trim() || undefined,
        notes: notes.trim() || undefined,
        fundingSource,
        fundingAccountName:
          fundingSource === 'COMPANY_ACCOUNT' ? fundingAccountName.trim() : undefined,
        fundingAccountNumber:
          fundingSource === 'COMPANY_ACCOUNT' ? fundingAccountNumber.trim() || undefined : undefined,
        payerPersonName:
          fundingSource === 'PERSONAL_ACCOUNT' ? payerPersonName.trim() || effectiveAdvancedBy : undefined,
        personalBankInfo:
          fundingSource === 'PERSONAL_ACCOUNT' ? personalBankInfo.trim() || undefined : undefined,
        invoiceDocType,
        reimbursementStatus:
          fundingSource === 'COMPANY_ACCOUNT' ? 'NOT_APPLICABLE' : reimbursementStatus,
        reimbursementRef:
          fundingSource === 'PERSONAL_ACCOUNT' &&
          (reimbursementStatus === 'REIMBURSED' || reimbursementStatus === 'OFFSET_ADVANCE')
            ? reimbursementRef.trim() || undefined
            : undefined,
        reimbursedFromAccount:
          fundingSource === 'PERSONAL_ACCOUNT' &&
          (reimbursementStatus === 'REIMBURSED' || reimbursementStatus === 'OFFSET_ADVANCE')
            ? reimbursedFromAccount.trim() || undefined
            : undefined,
        isReimbursable,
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
          ? `Đã lưu khoản chi "${saved.title}" (${saved.totalAmount.toLocaleString()} ${saved.currency} • ${
              saved.fundingSource === 'COMPANY_ACCOUNT'
                ? `TK Công ty: ${saved.fundingAccountName}`
                : `TK Cá nhân: ${saved.payerPersonName}`
            }) lên Cloud.`
          : `Saved expense "${saved.title}" (${saved.totalAmount.toLocaleString()} ${saved.currency}).`,
    });
  };

  const handleConfirmQuickReimburse = () => {
    if (!quickReimburseTarget) return;
    const updated = ShipmentDisbursementService.markPersonalExpensesReimbursed(
      [quickReimburseTarget.id],
      {
        reimbursedAt: quickReimburseDate,
        reimbursementRef: quickReimburseRef.trim(),
        reimbursedFromAccount: quickReimburseBank.trim() || 'Tài khoản Công ty',
        status: 'REIMBURSED',
      },
      actorName
    );
    setQuickReimburseTarget(null);
    setQuickReimburseRef('');
    reloadLocalState();
    if (updated.length > 0) {
      setBannerMessage({
        type: 'success',
        text:
          activeLanguage === 'vi'
            ? `Đã xác nhận hoàn ứng ${updated[0].totalAmount.toLocaleString()} ${updated[0].currency} cho ${
                updated[0].payerPersonName || updated[0].advancedBy
              } từ ${updated[0].reimbursedFromAccount}.`
            : `Marked reimbursed for ${updated[0].payerPersonName || updated[0].advancedBy}.`,
      });
    }
  };

  const toggleSelect = (id: string) => {
    setSelectedIds((prev) =>
      prev.includes(id) ? prev.filter((item) => item !== id) : [...prev, id]
    );
  };

  const handleSelectAllUnbilled = () => {
    const allUnbilledIds = unbilledRecords.map((r) => r.id);
    if (allUnbilledIds.length === 0) return;
    const allSelected = allUnbilledIds.every((id) => selectedIds.includes(id));
    setSelectedIds(allSelected ? [] : allUnbilledIds);
  };

  const handlePushToDebitNote = (idsToPush?: string[]) => {
    const targetIds =
      idsToPush && idsToPush.length > 0
        ? idsToPush
        : selectedIds.length > 0
        ? selectedIds
        : unbilledRecords.map((r) => r.id);

    if (targetIds.length === 0) {
      setBannerMessage({
        type: 'error',
        text:
          activeLanguage === 'vi'
            ? 'Không có khoản chi hộ chưa xuất Debit Note nào được chọn.'
            : 'No unbilled disbursements selected.',
      });
      return;
    }

    try {
      const effectiveMode =
        pushMode === 'APPEND_EXISTING' && !selectedTargetDnId
          ? 'NEW_DISBURSEMENT_ONLY'
          : pushMode;

      const result = ShipmentDisbursementService.pushDisbursementsToDebitNote({
        shipment,
        quote: linkedQuote || null,
        disbursementIds: targetIds,
        targetDebitNoteId:
          effectiveMode === 'APPEND_EXISTING' ? selectedTargetDnId : undefined,
        createMode: effectiveMode,
        exchangeRate: defaultExchangeRate,
        companyProfile,
        actorName,
      });

      setSelectedIds([]);
      reloadLocalState();
      setBannerMessage({
        type: 'success',
        text:
          activeLanguage === 'vi'
            ? `Đã đẩy ${result.pushedCount} khoản chi hộ sang Debit Note ${result.debitNote.debitNoteNumber} thành công!`
            : `Pushed ${result.pushedCount} disbursement(s) to Debit Note ${result.debitNote.debitNoteNumber}.`,
        pushedDebitNote: result.debitNote,
      });
    } catch (err: any) {
      setBannerMessage({
        type: 'error',
        text: err?.message || 'Không thể đẩy sang Debit Note.',
      });
    }
  };

  const handleOpenDebitNoteUi = (dn?: DebitNoteRecord) => {
    if (!onOpenDebitNote) return;
    if (linkedQuote) {
      onOpenDebitNote(linkedQuote);
      return;
    }
    // Build lightweight fallback QuoteData wrapper from DebitNote or Shipment
    const sourceDn = dn || openDebitNotes[0];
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

  return (
    <div className="space-y-4">
      {/* Header Row */}
      <div className="bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800 p-4 sm:p-5 space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="flex items-start gap-3">
            <div className="w-10 h-10 rounded-xl bg-blue-600/10 dark:bg-blue-500/20 border border-blue-200 dark:border-blue-800/60 text-blue-600 dark:text-blue-400 flex items-center justify-center shrink-0">
              <Wallet className="w-5 h-5" />
            </div>
            <div>
              <div className="flex items-center gap-2 flex-wrap">
                <h4 className="text-sm font-bold text-slate-900 dark:text-slate-100">
                  {activeLanguage === 'vi'
                    ? 'Sổ Ghi Chú Chi Phí Ứng Trước Cho Khách (Disbursement Ledger)'
                    : 'Customer Advance & Disbursement Ledger'}
                </h4>
                <span className="px-2 py-0.5 rounded text-[11px] font-semibold bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300 border border-slate-200 dark:border-slate-700 tabular-nums">
                  {records.length} {activeLanguage === 'vi' ? 'khoản' : 'items'}
                </span>
              </div>
              <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                {activeLanguage === 'vi'
                  ? 'Ghi nhận chi hộ hải quan, LOLO, D/O, kiểm hóa, DEM/DET, ứng tài xế — đẩy 1-click sang Debit Note & đồng bộ thời gian thực.'
                  : 'Track advances paid on behalf of the customer, attach receipt refs, and push 1-click to Debit Notes.'}
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2 shrink-0 flex-wrap">
            {onOpenFundingHub && (
              <button
                type="button"
                onClick={onOpenFundingHub}
                className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl border border-violet-200 dark:border-violet-800/70 bg-violet-50/80 dark:bg-violet-950/40 text-violet-700 dark:text-violet-300 hover:bg-violet-100 dark:hover:bg-violet-900/50 text-xs font-semibold transition cursor-pointer"
              >
                <Landmark className="w-3.5 h-3.5" />
                <span>
                  {activeLanguage === 'vi' ? 'Quỹ TK Công Ty & Cá Nhân' : 'Funding Hub'}
                </span>
              </button>
            )}

            {unbilledRecords.length > 0 && (
              <button
                type="button"
                onClick={() => handlePushToDebitNote(unbilledRecords.map((r) => r.id))}
                className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl border border-teal-200 dark:border-teal-800 bg-teal-50 dark:bg-teal-950/50 text-teal-700 dark:text-teal-300 hover:bg-teal-100 dark:hover:bg-teal-900/60 text-xs font-semibold transition cursor-pointer"
              >
                <FilePlus2 className="w-3.5 h-3.5" />
                <span>
                  {activeLanguage === 'vi'
                    ? `Đẩy ${unbilledRecords.length} khoản sang D/N`
                    : `Bill ${unbilledRecords.length} Unbilled`}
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
                  ? 'Ghi Chi Phí / Nguồn Chi'
                  : 'Log Expense'}
              </span>
            </button>
          </div>
        </div>

        {/* 4-Card Cashflow KPI Strip */}
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
          <div className="p-3.5 rounded-xl bg-slate-50/80 dark:bg-slate-800/50 border border-slate-200 dark:border-slate-800">
            <span className="text-[11px] font-medium text-slate-500 dark:text-slate-400 block">
              {activeLanguage === 'vi' ? 'Tổng Đã Ứng (Thu Hồi)' : 'Total Disbursed'}
            </span>
            <div className="text-base font-bold text-slate-900 dark:text-slate-100 font-mono tabular-nums mt-1">
              {summary.totalDisbursedVnd.toLocaleString()} đ
            </div>
            <span className="text-[11px] text-slate-500 dark:text-slate-400 font-mono tabular-nums">
              ≈ ${summary.totalDisbursedUsd.toLocaleString()} USD ({summary.reimbursableCount} khoản)
            </span>
          </div>

          <div
            className={`p-3.5 rounded-xl border ${
              summary.unbilledCount > 0
                ? 'bg-amber-50/70 dark:bg-amber-950/30 border-amber-200 dark:border-amber-800/70'
                : 'bg-slate-50/80 dark:bg-slate-800/50 border-slate-200 dark:border-slate-800'
            }`}
          >
            <span className="text-[11px] font-medium text-amber-700 dark:text-amber-300 block">
              {activeLanguage === 'vi' ? 'Chưa Xuất Debit Note' : 'Unbilled Advances'}
            </span>
            <div className="text-base font-bold text-amber-800 dark:text-amber-200 font-mono tabular-nums mt-1">
              {summary.unbilledVnd.toLocaleString()} đ
            </div>
            <span className="text-[11px] text-amber-700/80 dark:text-amber-400 font-mono tabular-nums">
              {summary.unbilledCount} khoản chưa lên D/N
            </span>
          </div>

          <div className="p-3.5 rounded-xl bg-blue-50/60 dark:bg-blue-950/25 border border-blue-200/80 dark:border-blue-800/60">
            <span className="text-[11px] font-medium text-blue-700 dark:text-blue-300 block">
              {activeLanguage === 'vi' ? 'Đã Lên D/N (Chờ Thu)' : 'Billed & Pending'}
            </span>
            <div className="text-base font-bold text-blue-800 dark:text-blue-200 font-mono tabular-nums mt-1">
              {summary.pendingPaymentVnd.toLocaleString()} đ
            </div>
            <span className="text-[11px] text-blue-600/80 dark:text-blue-400 font-mono tabular-nums">
              {summary.billedPendingCount} khoản chờ thanh toán
            </span>
          </div>

          <div className="p-3.5 rounded-xl bg-emerald-50/60 dark:bg-emerald-950/25 border border-emerald-200/80 dark:border-emerald-800/60">
            <span className="text-[11px] font-medium text-emerald-700 dark:text-emerald-300 block">
              {activeLanguage === 'vi' ? 'Đã Thu Hồi / Đối Trừ' : 'Recovered'}
            </span>
            <div className="text-base font-bold text-emerald-700 dark:text-emerald-300 font-mono tabular-nums mt-1">
              {summary.recoveredVnd.toLocaleString()} đ
            </div>
            <span className="text-[11px] text-emerald-700/80 dark:text-emerald-400 font-mono tabular-nums">
              {summary.recoveredCount} khoản hoàn tất
              {summary.internalAbsorbedVnd > 0
                ? ` • Nội bộ: ${summary.internalAbsorbedVnd.toLocaleString()} đ`
                : ''}
            </span>
          </div>
        </div>

        {/* Funding Source Mini Breakdown Strip: Company Account vs Personal Account */}
        {records.length > 0 && (
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5 text-xs">
            <div className="px-3.5 py-2.5 rounded-xl border border-sky-200 dark:border-sky-800/60 bg-sky-50/50 dark:bg-sky-950/20 flex items-center justify-between gap-2">
              <div className="flex items-center gap-2 min-w-0">
                <Building2 className="w-4 h-4 text-sky-600 dark:text-sky-400 shrink-0" />
                <span className="font-semibold text-sky-900 dark:text-sky-200 truncate">
                  {activeLanguage === 'vi' ? 'Chi từ TK Công Ty' : 'Company Account'}
                </span>
              </div>
              <span className="font-mono font-bold text-sky-800 dark:text-sky-300 tabular-nums shrink-0">
                {summary.companyFundedVnd.toLocaleString()} đ ({summary.companyFundedCount})
              </span>
            </div>

            <div className="px-3.5 py-2.5 rounded-xl border border-violet-200 dark:border-violet-800/60 bg-violet-50/50 dark:bg-violet-950/20 flex items-center justify-between gap-2">
              <div className="flex items-center gap-2 min-w-0">
                <User className="w-4 h-4 text-violet-600 dark:text-violet-400 shrink-0" />
                <span className="font-semibold text-violet-900 dark:text-violet-200 truncate">
                  {activeLanguage === 'vi' ? 'Chi từ TK Cá Nhân' : 'Personal Account'}
                </span>
              </div>
              <span className="font-mono font-bold text-violet-800 dark:text-violet-300 tabular-nums shrink-0">
                {summary.personalFundedVnd.toLocaleString()} đ ({summary.personalFundedCount})
              </span>
            </div>

            <div
              className={`px-3.5 py-2.5 rounded-xl border flex items-center justify-between gap-2 ${
                summary.pendingReimburseCount > 0
                  ? 'border-rose-200 dark:border-rose-800/70 bg-rose-50/60 dark:bg-rose-950/25'
                  : 'border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-800/40'
              }`}
            >
              <span
                className={`font-semibold truncate ${
                  summary.pendingReimburseCount > 0
                    ? 'text-rose-800 dark:text-rose-200'
                    : 'text-slate-600 dark:text-slate-400'
                }`}
              >
                {activeLanguage === 'vi' ? 'Chờ hoàn ứng Cá nhân' : 'Pending Reimburse'}
              </span>
              <span
                className={`font-mono font-bold tabular-nums shrink-0 ${
                  summary.pendingReimburseCount > 0
                    ? 'text-rose-700 dark:text-rose-300'
                    : 'text-slate-600 dark:text-slate-400'
                }`}
              >
                {summary.pendingReimburseVnd.toLocaleString()} đ ({summary.pendingReimburseCount})
              </span>
            </div>
          </div>
        )}

        {/* Part 4: Smart Unbilled / Overdue Alert Banner */}
        {summary.needsAttentionAlert && (
          <div className="p-3.5 rounded-xl border border-amber-300 dark:border-amber-800 bg-amber-50/80 dark:bg-amber-950/40 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div className="flex items-start gap-2.5">
              <AlertTriangle className="w-4 h-4 text-amber-600 dark:text-amber-400 shrink-0 mt-0.5" />
              <div className="text-xs text-amber-900 dark:text-amber-200 space-y-0.5">
                <div className="font-bold">
                  {activeLanguage === 'vi'
                    ? 'Cảnh Báo Chống Bỏ Sót Tiền Ứng Chi Hộ'
                    : 'Disbursement Leakage Warning'}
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
            {unbilledRecords.length > 0 && (
              <button
                type="button"
                onClick={() => handlePushToDebitNote(unbilledRecords.map((r) => r.id))}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-amber-600 hover:bg-amber-700 text-white text-xs font-semibold shrink-0 transition cursor-pointer"
              >
                <span>
                  {activeLanguage === 'vi' ? 'Xuất Debit Note Thu Ngay' : 'Push to Debit Note'}
                </span>
                <ArrowRight className="w-3.5 h-3.5" />
              </button>
            )}
          </div>
        )}

        {/* Operation Feedback Banner */}
        {bannerMessage && (
          <div
            className={`p-3 rounded-xl border flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-xs ${
              bannerMessage.type === 'success'
                ? 'bg-emerald-50 dark:bg-emerald-950/30 border-emerald-200 dark:border-emerald-800 text-emerald-800 dark:text-emerald-200'
                : 'bg-rose-50 dark:bg-rose-950/30 border-rose-200 dark:border-rose-800 text-rose-800 dark:text-rose-200'
            }`}
          >
            <div className="flex items-center gap-2">
              <CheckCircle2 className="w-4 h-4 shrink-0" />
              <span className="font-medium">{bannerMessage.text}</span>
            </div>
            <div className="flex items-center gap-2 shrink-0">
              {bannerMessage.pushedDebitNote && onOpenDebitNote && (
                <button
                  type="button"
                  onClick={() => handleOpenDebitNoteUi(bannerMessage.pushedDebitNote)}
                  className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-[11px] font-semibold cursor-pointer"
                >
                  <ExternalLink className="w-3 h-3" />
                  <span>
                    {activeLanguage === 'vi'
                      ? `Mở ${bannerMessage.pushedDebitNote.debitNoteNumber}`
                      : 'Open Debit Note'}
                  </span>
                </button>
              )}
              <button
                type="button"
                onClick={() => setBannerMessage(null)}
                className="p-1 rounded hover:bg-black/5 dark:hover:bg-white/10 cursor-pointer"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            </div>
          </div>
        )}

        {/* Quick-Add / Edit Form */}
        {isFormOpen && (
          <form
            onSubmit={handleSaveForm}
            className="p-4 rounded-xl border border-blue-200 dark:border-blue-800/70 bg-slate-50/70 dark:bg-slate-950/60 space-y-4"
          >
            <div className="flex items-center justify-between border-b border-slate-200 dark:border-slate-800 pb-2.5">
              <div className="flex items-center gap-2">
                <Sparkles className="w-4 h-4 text-blue-600 dark:text-blue-400" />
                <h5 className="text-xs font-bold text-slate-900 dark:text-slate-100">
                  {editingId
                    ? activeLanguage === 'vi'
                      ? 'Chỉnh Sửa Khoản Chi Hộ'
                      : 'Edit Disbursement Entry'
                    : activeLanguage === 'vi'
                    ? 'Ghi Nhanh Khoản Chi Phí Ứng Trước'
                    : 'Quick Log Advance Cost'}
                </h5>
              </div>
              <span className="text-[11px] text-slate-500">
                Tỷ giá quy đổi: {exchangeRate.toLocaleString()} VND/USD
              </span>
            </div>

            {/* 1-Click Logistics Disbursement Presets */}
            {!editingId && (
              <div className="space-y-1.5">
                <span className="text-[11px] font-semibold text-slate-500 dark:text-slate-400 block">
                  {activeLanguage === 'vi'
                    ? 'Chọn nhanh mẫu chi hộ phổ biến:'
                    : 'Quick preset templates:'}
                </span>
                <div className="flex flex-wrap gap-1.5">
                  {DISBURSEMENT_PRESETS.map((preset) => (
                    <button
                      key={preset.code}
                      type="button"
                      onClick={() => applyPreset(preset)}
                      className={`px-2.5 py-1 rounded-lg text-[11px] font-medium border transition cursor-pointer ${
                        code === preset.code && title === preset.titleVi
                          ? 'bg-blue-600 text-white border-blue-600'
                          : 'bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-300 border-slate-200 dark:border-slate-700 hover:border-blue-400'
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

            {/* 1-Tap Funding Source Toggle: Company Account vs Personal Account */}
            <div className="p-3.5 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 space-y-3">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                <span className="text-xs font-bold text-slate-800 dark:text-slate-100">
                  {activeLanguage === 'vi'
                    ? 'Nguồn Tiền Chi Trả (Tài Khoản Công Ty vs. Tài Khoản Cá Nhân)'
                    : 'Funding Source (Company vs. Personal Account)'}
                </span>
                <div className="inline-flex rounded-xl p-1 bg-slate-100 dark:bg-slate-800 border border-slate-200 dark:border-slate-700">
                  <button
                    type="button"
                    onClick={() => {
                      setFundingSource('COMPANY_ACCOUNT');
                      setReimbursementStatus('NOT_APPLICABLE');
                    }}
                    className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold transition cursor-pointer ${
                      fundingSource === 'COMPANY_ACCOUNT'
                        ? 'bg-sky-600 text-white shadow-xs'
                        : 'text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white'
                    }`}
                  >
                    <Building2 className="w-3.5 h-3.5" />
                    <span>{activeLanguage === 'vi' ? 'Tài Khoản Công Ty' : 'Company Account'}</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setFundingSource('PERSONAL_ACCOUNT');
                      if (reimbursementStatus === 'NOT_APPLICABLE') {
                        setReimbursementStatus('PENDING_REIMBURSE');
                      }
                    }}
                    className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold transition cursor-pointer ${
                      fundingSource === 'PERSONAL_ACCOUNT'
                        ? 'bg-violet-600 text-white shadow-xs'
                        : 'text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white'
                    }`}
                  >
                    <User className="w-3.5 h-3.5" />
                    <span>{activeLanguage === 'vi' ? 'Tài Khoản Cá Nhân' : 'Personal Account'}</span>
                  </button>
                </div>
              </div>

              {fundingSource === 'COMPANY_ACCOUNT' ? (
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 text-xs pt-1">
                  <div>
                    <label className="block text-[11px] font-semibold text-slate-600 dark:text-slate-300 mb-1">
                      {activeLanguage === 'vi' ? 'Tài Khoản / Quỹ Công Ty Chi *' : 'Company Account *'}
                    </label>
                    <select
                      value={
                        companyBankOptions.some((o) => o.name === fundingAccountName)
                          ? fundingAccountName
                          : '__CUSTOM__'
                      }
                      onChange={(e) => {
                        const val = e.target.value;
                        if (val === '__CUSTOM__') {
                          setFundingAccountName('');
                          setFundingAccountNumber('');
                        } else {
                          const found = companyBankOptions.find((o) => o.name === val);
                          setFundingAccountName(val);
                          if (found?.accountNumber) setFundingAccountNumber(found.accountNumber);
                        }
                      }}
                      className="w-full px-2.5 py-1.5 rounded-lg border border-sky-200 dark:border-sky-800 bg-sky-50/40 dark:bg-slate-800 text-slate-900 dark:text-slate-100 font-medium"
                    >
                      {companyBankOptions.map((opt) => (
                        <option key={opt.name} value={opt.name}>
                          {opt.name}
                          {opt.accountNumber ? ` (${opt.accountNumber})` : ''}
                        </option>
                      ))}
                      <option value="__CUSTOM__">
                        {activeLanguage === 'vi' ? '+ Nhập tên TK / Quỹ khác...' : '+ Custom account...'}
                      </option>
                    </select>
                    {!companyBankOptions.some((o) => o.name === fundingAccountName) && (
                      <input
                        type="text"
                        value={fundingAccountName}
                        onChange={(e) => setFundingAccountName(e.target.value)}
                        placeholder="VD: BIDV Công ty / Quỹ tiền mặt VP..."
                        className="mt-1.5 w-full px-2.5 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100"
                      />
                    )}
                  </div>

                  <div>
                    <label className="block text-[11px] font-semibold text-slate-600 dark:text-slate-300 mb-1">
                      {activeLanguage === 'vi' ? 'Số TK Công Ty (Tuỳ chọn)' : 'Account Number'}
                    </label>
                    <input
                      type="text"
                      value={fundingAccountNumber}
                      onChange={(e) => setFundingAccountNumber(e.target.value)}
                      placeholder="VD: 0071001234567"
                      className="w-full px-2.5 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 font-mono"
                    />
                  </div>

                  <div>
                    <label className="block text-[11px] font-semibold text-slate-600 dark:text-slate-300 mb-1">
                      {activeLanguage === 'vi' ? 'Loại Chứng Từ Thuế' : 'Tax Doc Type'}
                    </label>
                    <select
                      value={invoiceDocType}
                      onChange={(e) => setInvoiceDocType(e.target.value as ExpenseInvoiceDocType)}
                      className="w-full px-2.5 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100"
                    >
                      <option value="VAT_INVOICE">Có hóa đơn VAT đầu vào</option>
                      <option value="NON_VAT_RECEIPT">Biên lai / Phiếu thu (Không VAT)</option>
                      <option value="NO_RECEIPT">Chi không chứng từ</option>
                    </select>
                  </div>
                </div>
              ) : (
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3 text-xs pt-1">
                  <div>
                    <label className="block text-[11px] font-semibold text-slate-600 dark:text-slate-300 mb-1">
                      {activeLanguage === 'vi' ? 'Cá Nhân Chi Tiền *' : 'Paid By Person *'}
                    </label>
                    <input
                      type="text"
                      value={payerPersonName}
                      onChange={(e) => {
                        setPayerPersonName(e.target.value);
                        setAdvancedBy(e.target.value);
                      }}
                      placeholder="VD: Nguyễn Văn A (OPS) / Giám Đốc..."
                      className="w-full px-2.5 py-1.5 rounded-lg border border-violet-300 dark:border-violet-800 bg-violet-50/40 dark:bg-slate-800 text-slate-900 dark:text-slate-100 font-medium"
                    />
                  </div>

                  <div>
                    <label className="block text-[11px] font-semibold text-slate-600 dark:text-slate-300 mb-1">
                      {activeLanguage === 'vi' ? 'TK Cá Nhân Nhận Hoàn Tiền' : 'Personal Bank Info'}
                    </label>
                    <input
                      type="text"
                      value={personalBankInfo}
                      onChange={(e) => setPersonalBankInfo(e.target.value)}
                      placeholder="VD: TPBank 0987654 - Nguyễn Văn A"
                      className="w-full px-2.5 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100"
                    />
                  </div>

                  <div>
                    <label className="block text-[11px] font-semibold text-slate-600 dark:text-slate-300 mb-1">
                      {activeLanguage === 'vi' ? 'Công Ty Hoàn Lại Cá Nhân' : 'Reimbursement Status'}
                    </label>
                    <select
                      value={reimbursementStatus}
                      onChange={(e) =>
                        setReimbursementStatus(e.target.value as PersonalReimbursementStatus)
                      }
                      className="w-full px-2.5 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 font-medium"
                    >
                      <option value="PENDING_REIMBURSE">Chờ công ty hoàn ứng</option>
                      <option value="REIMBURSED">Công ty đã chuyển hoàn trả</option>
                      <option value="OFFSET_ADVANCE">Đã cấn trừ tạm ứng nhân viên</option>
                    </select>
                  </div>

                  <div>
                    <label className="block text-[11px] font-semibold text-slate-600 dark:text-slate-300 mb-1">
                      {activeLanguage === 'vi' ? 'Loại Chứng Từ Thuế' : 'Tax Doc Type'}
                    </label>
                    <select
                      value={invoiceDocType}
                      onChange={(e) => setInvoiceDocType(e.target.value as ExpenseInvoiceDocType)}
                      className="w-full px-2.5 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100"
                    >
                      <option value="VAT_INVOICE">Có hóa đơn VAT đầu vào</option>
                      <option value="NON_VAT_RECEIPT">Biên lai / Phiếu thu (Không VAT)</option>
                      <option value="NO_RECEIPT">Chi không chứng từ</option>
                    </select>
                  </div>

                  {(reimbursementStatus === 'REIMBURSED' ||
                    reimbursementStatus === 'OFFSET_ADVANCE') && (
                    <>
                      <div className="sm:col-span-2">
                        <label className="block text-[11px] font-semibold text-slate-600 dark:text-slate-300 mb-1">
                          {activeLanguage === 'vi'
                            ? 'Từ Tài Khoản Công Ty Hoàn Trả'
                            : 'Reimbursed From Company Account'}
                        </label>
                        <select
                          value={reimbursedFromAccount}
                          onChange={(e) => setReimbursedFromAccount(e.target.value)}
                          className="w-full px-2.5 py-1.5 rounded-lg border border-emerald-200 dark:border-emerald-800 bg-emerald-50/40 dark:bg-slate-800 text-slate-900 dark:text-slate-100"
                        >
                          {companyBankOptions.map((opt) => (
                            <option key={opt.name} value={opt.name}>
                              {opt.name}
                            </option>
                          ))}
                        </select>
                      </div>
                      <div className="sm:col-span-2">
                        <label className="block text-[11px] font-semibold text-slate-600 dark:text-slate-300 mb-1">
                          {activeLanguage === 'vi'
                            ? 'Mã UNC / Phiếu Chi Hoàn Ứng'
                            : 'Reimbursement Ref / UNC'}
                        </label>
                        <input
                          type="text"
                          value={reimbursementRef}
                          onChange={(e) => setReimbursementRef(e.target.value)}
                          placeholder="VD: UNC-HOANUNG-2026-01"
                          className="w-full px-2.5 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 font-mono"
                        />
                      </div>
                    </>
                  )}
                </div>
              )}
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3 text-xs">
              <div className="sm:col-span-2">
                <label className="block text-[11px] font-semibold text-slate-600 dark:text-slate-300 mb-1">
                  {activeLanguage === 'vi' ? 'Tên Chi Phí Ứng Trước *' : 'Expense Title *'}
                </label>
                <input
                  type="text"
                  value={title}
                  onChange={(e) => setTitle(e.target.value)}
                  placeholder="VD: Thuế NK nộp hộ tờ khai 10688..., Phí nâng hạ LOLO cảng Cát Lái..."
                  className="w-full px-3 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100"
                />
              </div>

              <div>
                <label className="block text-[11px] font-semibold text-slate-600 dark:text-slate-300 mb-1">
                  {activeLanguage === 'vi' ? 'Nhóm Chi Phí' : 'Category'}
                </label>
                <select
                  value={category}
                  onChange={(e) => setCategory(e.target.value as DisbursementCategory)}
                  className="w-full px-2.5 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100"
                >
                  {Object.entries(DISBURSEMENT_CATEGORY_LABELS).map(([k, lbl]) => (
                    <option key={k} value={k}>
                      {activeLanguage === 'vi' ? lbl.vi : lbl.en}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="block text-[11px] font-semibold text-slate-600 dark:text-slate-300 mb-1">
                  {activeLanguage === 'vi' ? 'Mã Phí (Code)' : 'Charge Code'}
                </label>
                <input
                  type="text"
                  value={code}
                  onChange={(e) => setCode(e.target.value)}
                  placeholder="LOLO / CUSTOMS_TAX / DO"
                  className="w-full px-2.5 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 font-mono uppercase"
                />
              </div>

              <div>
                <label className="block text-[11px] font-semibold text-slate-600 dark:text-slate-300 mb-1">
                  {activeLanguage === 'vi' ? 'Số Lượng & ĐVT' : 'Qty & Unit'}
                </label>
                <div className="flex gap-1.5">
                  <input
                    type="number"
                    min="0.01"
                    step="any"
                    value={quantity}
                    onChange={(e) => setQuantity(Number(e.target.value))}
                    className="w-20 px-2.5 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 font-mono tabular-nums"
                  />
                  <input
                    type="text"
                    value={unit}
                    onChange={(e) => setUnit(e.target.value)}
                    placeholder="cont / lô"
                    className="flex-1 min-w-0 px-2.5 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100"
                  />
                </div>
              </div>

              <div>
                <label className="block text-[11px] font-semibold text-slate-600 dark:text-slate-300 mb-1">
                  {activeLanguage === 'vi' ? 'Đơn Giá *' : 'Unit Price *'}
                </label>
                <input
                  type="number"
                  min="0"
                  step="any"
                  value={unitPrice || ''}
                  onChange={(e) => setUnitPrice(Number(e.target.value))}
                  placeholder="VD: 1500000"
                  className="w-full px-2.5 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 font-mono font-semibold tabular-nums"
                />
              </div>

              <div>
                <label className="block text-[11px] font-semibold text-slate-600 dark:text-slate-300 mb-1">
                  {activeLanguage === 'vi' ? 'Tiền Tệ & VAT %' : 'Currency & VAT'}
                </label>
                <div className="flex gap-1.5">
                  <select
                    value={currency}
                    onChange={(e) => setCurrency(e.target.value as 'VND' | 'USD')}
                    className="w-24 px-2 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 font-semibold"
                  >
                    <option value="VND">VND</option>
                    <option value="USD">USD</option>
                  </select>
                  <select
                    value={vatRate}
                    onChange={(e) => setVatRate(Number(e.target.value))}
                    className="flex-1 px-2 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100"
                  >
                    <option value={0}>VAT 0%</option>
                    <option value={5}>VAT 5%</option>
                    <option value={8}>VAT 8%</option>
                    <option value={10}>VAT 10%</option>
                  </select>
                </div>
              </div>

              <div>
                <label className="block text-[11px] font-semibold text-slate-600 dark:text-slate-300 mb-1">
                  {activeLanguage === 'vi' ? 'Tổng Cộng Sau Thuế' : 'Total (Incl. VAT)'}
                </label>
                <div className="px-3 py-1.5 rounded-lg bg-blue-50 dark:bg-blue-950/40 border border-blue-200 dark:border-blue-800 font-mono font-bold text-blue-700 dark:text-blue-300 tabular-nums">
                  {previewTotals.totalAmount.toLocaleString()} {currency}
                  <span className="block text-[10px] font-normal text-slate-500 dark:text-slate-400">
                    {currency === 'VND'
                      ? `≈ $${previewTotals.usdEq.toLocaleString()} USD`
                      : `≈ ${previewTotals.vndEq.toLocaleString()} VND`}
                  </span>
                </div>
              </div>

              <div>
                <label className="block text-[11px] font-semibold text-slate-600 dark:text-slate-300 mb-1">
                  {activeLanguage === 'vi' ? 'Đơn Vị Nhận Tiền (Payee)' : 'Paid To (Payee)'}
                </label>
                <input
                  type="text"
                  value={payeeName}
                  onChange={(e) => setPayeeName(e.target.value)}
                  placeholder="Hải quan, Cảng, Hãng tàu, Tài xế..."
                  className="w-full px-2.5 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100"
                />
              </div>

              <div>
                <label className="block text-[11px] font-semibold text-slate-600 dark:text-slate-300 mb-1">
                  {activeLanguage === 'vi' ? 'Người Thực Hiện / Tạm Ứng' : 'Handled / Advanced By'}
                </label>
                <input
                  type="text"
                  value={advancedBy}
                  onChange={(e) => setAdvancedBy(e.target.value)}
                  placeholder="OPS / Sales / Kế toán..."
                  className="w-full px-2.5 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100"
                />
              </div>

              <div>
                <label className="block text-[11px] font-semibold text-slate-600 dark:text-slate-300 mb-1">
                  {activeLanguage === 'vi' ? 'Số Biên Lai / Hóa Đơn / UNC' : 'Receipt / Invoice Ref'}
                </label>
                <input
                  type="text"
                  value={receiptRef}
                  onChange={(e) => setReceiptRef(e.target.value)}
                  placeholder="VD: BL-009812 / HĐĐT-123"
                  className="w-full px-2.5 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 font-mono"
                />
              </div>

              <div>
                <label className="block text-[11px] font-semibold text-slate-600 dark:text-slate-300 mb-1">
                  {activeLanguage === 'vi' ? 'Ngày Chi / Hạn Thu Dự Kiến' : 'Expense / Due Date'}
                </label>
                <div className="flex gap-1.5">
                  <input
                    type="date"
                    value={disbursementDate}
                    onChange={(e) => setDisbursementDate(e.target.value)}
                    title="Ngày ứng tiền"
                    className="flex-1 min-w-0 px-2 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 text-[11px]"
                  />
                  <input
                    type="date"
                    value={expectedRecoveryDate}
                    onChange={(e) => setExpectedRecoveryDate(e.target.value)}
                    title="Hạn dự kiến thu hồi"
                    className="flex-1 min-w-0 px-2 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 text-[11px]"
                  />
                </div>
              </div>

              <div className="sm:col-span-2">
                <label className="block text-[11px] font-semibold text-slate-600 dark:text-slate-300 mb-1">
                  {activeLanguage === 'vi'
                    ? 'Lưu Vết Chứng Từ / Ghi Chú (Zalo, Email, Drive...)'
                    : 'Proof Link & Notes'}
                </label>
                <input
                  type="text"
                  value={notes}
                  onChange={(e) => setNotes(e.target.value)}
                  placeholder="VD: Đã gửi ảnh biên lai qua nhóm Zalo khách hàng lúc 14h30..."
                  className="w-full px-3 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100"
                />
              </div>

              <div className="sm:col-span-2 flex items-end justify-between gap-3 pt-1 flex-wrap">
                <label className="inline-flex items-center gap-2 cursor-pointer select-none px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900">
                  <input
                    type="checkbox"
                    checked={isReimbursable}
                    onChange={(e) => setIsReimbursable(e.target.checked)}
                    className="rounded border-slate-300 text-blue-600 focus:ring-blue-500"
                  />
                  <span className="text-xs font-semibold text-slate-800 dark:text-slate-200">
                    {isReimbursable
                      ? activeLanguage === 'vi'
                        ? 'Chi hộ — Thu lại từ khách hàng (Reimbursable)'
                        : 'Reimbursable by Customer'
                      : activeLanguage === 'vi'
                      ? 'Chi phí nội bộ tự chịu (Không đòi khách)'
                      : 'Internal Absorbed Cost'}
                  </span>
                </label>

                <div className="flex items-center gap-2">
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
                    className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-blue-600 hover:bg-blue-700 text-white text-xs font-semibold shadow-xs cursor-pointer"
                  >
                    <Check className="w-3.5 h-3.5" />
                    <span>
                      {editingId
                        ? activeLanguage === 'vi'
                          ? 'Cập Nhật'
                          : 'Update'
                        : activeLanguage === 'vi'
                        ? 'Lưu Khoản Chi'
                        : 'Save Expense'}
                    </span>
                  </button>
                </div>
              </div>
            </div>
          </form>
        )}

        {/* Inline Quick Personal Reimbursement Drawer (when clicking "Hoàn tiền cá nhân") */}
        {quickReimburseTarget && (
          <div className="p-3.5 rounded-xl border border-violet-300 dark:border-violet-800 bg-violet-50/70 dark:bg-violet-950/30 space-y-3">
            <div className="flex items-center justify-between gap-2">
              <div className="text-xs font-bold text-violet-900 dark:text-violet-200">
                Xác nhận Công ty hoàn ứng lại cho {quickReimburseTarget.payerPersonName || quickReimburseTarget.advancedBy} —{' '}
                <span className="font-mono">
                  {quickReimburseTarget.totalAmount.toLocaleString()} {quickReimburseTarget.currency}
                </span>
              </div>
              <button
                type="button"
                onClick={() => setQuickReimburseTarget(null)}
                className="p-1 rounded hover:bg-black/5 cursor-pointer"
              >
                <X className="w-4 h-4 text-slate-500" />
              </button>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-4 gap-2.5 text-xs">
              <div>
                <label className="block text-[10px] font-semibold text-slate-600 dark:text-slate-300 mb-1">
                  Từ Tài Khoản Công Ty
                </label>
                <select
                  value={quickReimburseBank}
                  onChange={(e) => setQuickReimburseBank(e.target.value)}
                  className="w-full px-2.5 py-1.5 rounded-lg border border-violet-200 dark:border-violet-700 bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100"
                >
                  {companyBankOptions.map((opt) => (
                    <option key={opt.name} value={opt.name}>
                      {opt.name}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block text-[10px] font-semibold text-slate-600 dark:text-slate-300 mb-1">
                  Ngày Hoàn Tiền
                </label>
                <input
                  type="date"
                  value={quickReimburseDate}
                  onChange={(e) => setQuickReimburseDate(e.target.value)}
                  className="w-full px-2.5 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100"
                />
              </div>
              <div>
                <label className="block text-[10px] font-semibold text-slate-600 dark:text-slate-300 mb-1">
                  Mã UNC / Số Phiếu Chi
                </label>
                <input
                  type="text"
                  value={quickReimburseRef}
                  onChange={(e) => setQuickReimburseRef(e.target.value)}
                  placeholder="VD: UNC-2026-088"
                  className="w-full px-2.5 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 font-mono"
                />
              </div>
              <div className="flex items-end gap-2">
                <button
                  type="button"
                  onClick={handleConfirmQuickReimburse}
                  className="flex-1 inline-flex items-center justify-center gap-1.5 px-3 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white font-semibold cursor-pointer"
                >
                  <Check className="w-3.5 h-3.5" />
                  <span>Xác Nhận Đã Hoàn</span>
                </button>
              </div>
            </div>
          </div>
        )}

        {/* Part 3: 1-Click Batch Push to Debit Note Toolbar */}
        {unbilledRecords.length > 0 && (
          <div className="p-3.5 rounded-xl border border-teal-200 dark:border-teal-800/70 bg-teal-50/50 dark:bg-teal-950/25 flex flex-col lg:flex-row lg:items-center justify-between gap-3">
            <div className="flex items-center gap-2.5 flex-wrap text-xs">
              <button
                type="button"
                onClick={handleSelectAllUnbilled}
                className="px-2.5 py-1 rounded-lg bg-white dark:bg-slate-900 border border-teal-200 dark:border-teal-800 text-teal-800 dark:text-teal-200 font-semibold hover:bg-teal-50 cursor-pointer"
              >
                {unbilledRecords.every((r) => selectedIds.includes(r.id))
                  ? activeLanguage === 'vi'
                    ? 'Bỏ chọn tất cả'
                    : 'Deselect All'
                  : activeLanguage === 'vi'
                  ? `Chọn tất cả (${unbilledRecords.length})`
                  : `Select All (${unbilledRecords.length})`}
              </button>
              <span className="text-slate-700 dark:text-slate-300 font-medium">
                {selectedIds.length > 0
                  ? `${selectedIds.length} khoản đang chọn để đẩy sang Debit Note`
                  : `${unbilledRecords.length} khoản chưa xuất Debit Note (Tổng ${summary.unbilledVnd.toLocaleString()} đ)`}
              </span>
            </div>

            <div className="flex items-center gap-2 flex-wrap">
              <select
                value={pushMode}
                onChange={(e) => setPushMode(e.target.value as any)}
                className="text-xs rounded-lg border border-teal-300 dark:border-teal-800 bg-white dark:bg-slate-900 px-2.5 py-1.5 text-slate-800 dark:text-slate-200 font-medium"
              >
                {openDebitNotes.length > 0 && (
                  <option value="APPEND_EXISTING">
                    Ghép vào Debit Note hiện có
                  </option>
                )}
                <option value="NEW_DISBURSEMENT_ONLY">
                  Tạo Debit Note mới (chỉ chi phí chi hộ)
                </option>
                {linkedQuote && (
                  <option value="NEW_FROM_QUOTE_AND_DISBURSEMENTS">
                    Tạo Debit Note mới (Cước báo giá + Chi hộ)
                  </option>
                )}
              </select>

              {pushMode === 'APPEND_EXISTING' && openDebitNotes.length > 0 && (
                <select
                  value={selectedTargetDnId}
                  onChange={(e) => setSelectedTargetDnId(e.target.value)}
                  className="text-xs rounded-lg border border-teal-300 dark:border-teal-800 bg-white dark:bg-slate-900 px-2.5 py-1.5 text-slate-800 dark:text-slate-200 font-mono"
                >
                  {openDebitNotes.map((dn) => (
                    <option key={dn.id} value={dn.id}>
                      {dn.debitNoteNumber} ({dn.status})
                    </option>
                  ))}
                </select>
              )}

              <button
                type="button"
                onClick={() => handlePushToDebitNote()}
                className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg bg-teal-600 hover:bg-teal-700 text-white text-xs font-semibold shadow-xs transition cursor-pointer"
              >
                <FilePlus2 className="w-3.5 h-3.5" />
                <span>
                  {activeLanguage === 'vi' ? 'Đẩy 1-Click Sang D/N' : 'Push to D/N'}
                </span>
              </button>
            </div>
          </div>
        )}

        {/* Filter & Search Bar */}
        <div className="space-y-2">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
            <div className="flex items-center gap-1 overflow-x-auto pb-1 sm:pb-0">
              {(
                [
                  { id: 'ALL', vi: `Tất cả (${records.length})`, en: `All (${records.length})` },
                  {
                    id: 'UNBILLED',
                    vi: `Chưa lên D/N (${summary.unbilledCount})`,
                    en: `Unbilled (${summary.unbilledCount})`,
                  },
                  {
                    id: 'BILLED_ON_DEBIT_NOTE',
                    vi: `Đã lên D/N (${summary.billedPendingCount})`,
                    en: `On D/N (${summary.billedPendingCount})`,
                  },
                  {
                    id: 'RECOVERED',
                    vi: `Đã thu hồi (${summary.recoveredCount})`,
                    en: `Recovered (${summary.recoveredCount})`,
                  },
                  {
                    id: 'INTERNAL_ABSORBED',
                    vi: `Nội bộ chịu (${summary.internalAbsorbedCount})`,
                    en: `Internal (${summary.internalAbsorbedCount})`,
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
                    ? 'Tìm tên phí, TK, người chi, biên lai...'
                    : 'Search item, account, ref...'
                }
                className="w-full pl-8 pr-3 py-1.5 text-xs rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-800 dark:text-slate-200"
              />
            </div>
          </div>

          {/* Funding Source Filter Strip */}
          <div className="flex items-center gap-1.5 flex-wrap">
            <span className="text-[11px] font-semibold text-slate-500 dark:text-slate-400 mr-1">
              {activeLanguage === 'vi' ? 'Nguồn chi:' : 'Source:'}
            </span>
            {(
              [
                { id: 'ALL', vi: 'Tất cả nguồn', en: 'All Sources' },
                {
                  id: 'COMPANY_ACCOUNT',
                  vi: `TK Công ty (${summary.companyFundedCount})`,
                  en: `Company (${summary.companyFundedCount})`,
                },
                {
                  id: 'PERSONAL_ACCOUNT',
                  vi: `TK Cá nhân (${summary.personalFundedCount})`,
                  en: `Personal (${summary.personalFundedCount})`,
                },
                {
                  id: 'PENDING_REIMBURSE',
                  vi: `Chờ hoàn cá nhân (${summary.pendingReimburseCount})`,
                  en: `Pending Reimburse (${summary.pendingReimburseCount})`,
                },
              ] as const
            ).map((f) => (
              <button
                key={f.id}
                type="button"
                onClick={() => setFundingFilter(f.id)}
                className={`px-2.5 py-1 rounded-lg text-[11px] font-semibold border transition cursor-pointer ${
                  fundingFilter === f.id
                    ? f.id === 'COMPANY_ACCOUNT'
                      ? 'bg-sky-600 text-white border-sky-600'
                      : f.id === 'PERSONAL_ACCOUNT'
                      ? 'bg-violet-600 text-white border-violet-600'
                      : f.id === 'PENDING_REIMBURSE'
                      ? 'bg-rose-600 text-white border-rose-600'
                      : 'bg-slate-800 text-white border-slate-800 dark:bg-slate-200 dark:text-slate-900'
                    : 'bg-white dark:bg-slate-900 text-slate-600 dark:text-slate-300 border-slate-200 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800'
                }`}
              >
                {activeLanguage === 'vi' ? f.vi : f.en}
              </button>
            ))}
          </div>
        </div>

        {/* Disbursements Ledger Table */}
        {filteredRecords.length === 0 ? (
          <div className="p-8 text-center rounded-xl border border-dashed border-slate-300 dark:border-slate-700 bg-slate-50/40 dark:bg-slate-900/40 space-y-2">
            <Receipt className="w-8 h-8 text-slate-400 mx-auto" />
            <p className="text-xs font-semibold text-slate-700 dark:text-slate-300">
              {records.length === 0
                ? activeLanguage === 'vi'
                  ? 'Lô hàng này chưa ghi nhận khoản chi phí ứng trước nào.'
                  : 'No advance disbursements recorded for this shipment yet.'
                : activeLanguage === 'vi'
                ? 'Không tìm thấy khoản chi phí khớp bộ lọc.'
                : 'No matching disbursements.'}
            </p>
            {records.length === 0 && (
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
                    ? 'Ghi Khoản Chi Đầu Tiên'
                    : 'Log First Expense'}
                </span>
              </button>
            )}
          </div>
        ) : (
          <div className="overflow-x-auto rounded-xl border border-slate-200 dark:border-slate-800">
            <table className="w-full text-left text-xs">
              <thead className="bg-slate-50 dark:bg-slate-800/70 text-slate-600 dark:text-slate-300 border-b border-slate-200 dark:border-slate-800">
                <tr>
                  <th className="py-2.5 px-3 w-8 text-center">
                    <span className="sr-only">Select</span>
                  </th>
                  <th className="py-2.5 px-3">
                    {activeLanguage === 'vi' ? 'Khoản Chi & Chứng Từ' : 'Expense & Ref'}
                  </th>
                  <th className="py-2.5 px-3">
                    {activeLanguage === 'vi' ? 'Nguồn Chi (TK Công Ty / Cá Nhân)' : 'Funding Source'}
                  </th>
                  <th className="py-2.5 px-3 text-right">
                    {activeLanguage === 'vi' ? 'Số Tiền (Sau VAT)' : 'Total Amount'}
                  </th>
                  <th className="py-2.5 px-3">
                    {activeLanguage === 'vi' ? 'Thu Hồi Khách & Hoàn Ứng' : 'Recovery & Reimburse'}
                  </th>
                  <th className="py-2.5 px-3 text-right">
                    {activeLanguage === 'vi' ? 'Thao Tác' : 'Actions'}
                  </th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800 bg-white dark:bg-slate-900">
                {filteredRecords.map((r) => {
                  const statusMeta = DISBURSEMENT_STATUS_META[r.status] || DISBURSEMENT_STATUS_META.UNBILLED;
                  const catMeta = DISBURSEMENT_CATEGORY_LABELS[r.category] || DISBURSEMENT_CATEGORY_LABELS.OTHER;
                  const src = resolveFundingSource(r);
                  const srcMeta = FUNDING_SOURCE_META[src];
                  const docType = resolveInvoiceDocType(r);
                  const docMeta = INVOICE_DOC_TYPE_META[docType];
                  const reimbStatus = resolveReimbursementStatus(r);
                  const reimbMeta = REIMBURSEMENT_STATUS_META[reimbStatus];
                  const canSelect = r.isReimbursable && r.status === 'UNBILLED';
                  const isChecked = selectedIds.includes(r.id);
                  const isOverdue =
                    (r.status === 'UNBILLED' || r.status === 'BILLED_ON_DEBIT_NOTE') &&
                    r.expectedRecoveryDate &&
                    r.expectedRecoveryDate < new Date().toISOString().split('T')[0];

                  return (
                    <React.Fragment key={r.id}>
                      <tr className="hover:bg-slate-50/80 dark:hover:bg-slate-800/40 transition-colors">
                        <td className="py-2.5 px-3 text-center align-top">
                          {canSelect ? (
                            <input
                              type="checkbox"
                              checked={isChecked}
                              onChange={() => toggleSelect(r.id)}
                              className="rounded border-slate-300 text-blue-600 focus:ring-blue-500 mt-1 cursor-pointer"
                            />
                          ) : (
                            <CheckCircle2 className="w-3.5 h-3.5 text-slate-300 dark:text-slate-600 mx-auto mt-1" />
                          )}
                        </td>

                        <td className="py-2.5 px-3 align-top">
                          <div className="font-semibold text-slate-900 dark:text-slate-100">
                            {r.title}
                          </div>
                          <div className="flex flex-wrap items-center gap-1.5 mt-1 text-[11px] text-slate-500 dark:text-slate-400">
                            <span className="font-mono px-1.5 py-0.5 rounded bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300">
                              {r.code}
                            </span>
                            <span>• {activeLanguage === 'vi' ? catMeta.vi : catMeta.en}</span>
                            <span>• {r.disbursementDate}</span>
                          </div>
                          <div className="flex flex-wrap items-center gap-1.5 mt-1 text-[11px]">
                            <span className="inline-flex items-center gap-1 text-slate-600 dark:text-slate-300 font-mono">
                              <Receipt className="w-3 h-3 text-slate-400" />
                              {r.receiptRef}
                            </span>
                            <span
                              className={`px-1.5 py-0.5 rounded border text-[10px] font-semibold ${docMeta.badgeClass}`}
                            >
                              {activeLanguage === 'vi' ? docMeta.shortVi : docMeta.shortEn}
                            </span>
                            {isOverdue && (
                              <span className="inline-flex items-center gap-1 text-rose-600 dark:text-rose-400 font-semibold">
                                <Clock className="w-3 h-3" />
                                Quá hạn ({r.expectedRecoveryDate})
                              </span>
                            )}
                          </div>
                          {r.notes && (
                            <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-1 italic">
                              {r.notes}
                            </p>
                          )}
                        </td>

                        <td className="py-2.5 px-3 align-top text-[11px] space-y-1">
                          <span
                            className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-md border font-semibold ${srcMeta.badgeClass}`}
                          >
                            {src === 'COMPANY_ACCOUNT' ? (
                              <Building2 className="w-3 h-3" />
                            ) : (
                              <User className="w-3 h-3" />
                            )}
                            <span>{activeLanguage === 'vi' ? srcMeta.shortVi : srcMeta.shortEn}</span>
                          </span>
                          <div className="font-medium text-slate-800 dark:text-slate-200">
                            {src === 'COMPANY_ACCOUNT'
                              ? r.fundingAccountName || r.advancedBy
                              : r.payerPersonName || r.advancedBy}
                          </div>
                          {src === 'COMPANY_ACCOUNT' && r.fundingAccountNumber && (
                            <div className="text-[10px] font-mono text-slate-500">
                              STK: {r.fundingAccountNumber}
                            </div>
                          )}
                          {src === 'PERSONAL_ACCOUNT' && r.personalBankInfo && (
                            <div className="text-[10px] text-slate-500">
                              TK hoàn: {r.personalBankInfo}
                            </div>
                          )}
                          <div className="text-slate-500 dark:text-slate-400">
                            Chi cho: {r.payeeName}
                          </div>
                        </td>

                        <td className="py-2.5 px-3 text-right align-top font-mono tabular-nums">
                          <div className="font-bold text-slate-900 dark:text-slate-100">
                            {r.totalAmount.toLocaleString()} {r.currency}
                          </div>
                          <div className="text-[10px] text-slate-500 dark:text-slate-400">
                            {r.quantity} {r.unit} × {r.unitPrice.toLocaleString()}
                            {r.vatRate > 0 ? ` (+VAT ${r.vatRate}%)` : ''}
                          </div>
                          <div className="text-[10px] text-slate-400">
                            {r.currency === 'VND'
                              ? `≈ $${r.totalUsdEquivalent.toLocaleString()} USD`
                              : `≈ ${r.totalVndEquivalent.toLocaleString()} VND`}
                          </div>
                        </td>

                        <td className="py-2.5 px-3 align-top space-y-1.5">
                          <div>
                            <span
                              className={`inline-flex items-center gap-1.5 px-2 py-0.5 rounded-md border text-[11px] font-semibold ${statusMeta.badgeClass}`}
                            >
                              {activeLanguage === 'vi' ? statusMeta.vi : statusMeta.en}
                            </span>
                          </div>
                          {src === 'PERSONAL_ACCOUNT' && (
                            <div>
                              <span
                                className={`inline-flex items-center px-2 py-0.5 rounded-md border text-[10px] font-semibold ${reimbMeta.badgeClass}`}
                              >
                                {activeLanguage === 'vi' ? reimbMeta.vi : reimbMeta.en}
                              </span>
                              {(reimbStatus === 'REIMBURSED' || reimbStatus === 'OFFSET_ADVANCE') &&
                                r.reimbursedAt && (
                                  <div className="text-[10px] text-emerald-700 dark:text-emerald-400 mt-0.5 font-mono">
                                    {r.reimbursedAt}
                                    {r.reimbursementRef ? ` • ${r.reimbursementRef}` : ''}
                                  </div>
                                )}
                            </div>
                          )}
                          {r.debitNoteNumber && (
                            <div className="flex items-center gap-1 text-[11px] font-mono text-blue-600 dark:text-blue-400">
                              <FileCheck2 className="w-3 h-3" />
                              <span>{r.debitNoteNumber}</span>
                              {onOpenDebitNote && (
                                <button
                                  type="button"
                                  onClick={() =>
                                    handleOpenDebitNoteUi(
                                      DebitNoteService.getDebitNoteById(r.debitNoteId || '') ||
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
                        </td>

                        <td className="py-2.5 px-3 text-right align-top">
                          <div className="inline-flex items-center justify-end gap-1 flex-wrap">
                            {src === 'PERSONAL_ACCOUNT' && reimbStatus === 'PENDING_REIMBURSE' && (
                              <button
                                type="button"
                                onClick={() => {
                                  setQuickReimburseTarget(r);
                                  setQuickReimburseDate(new Date().toISOString().split('T')[0]);
                                  setQuickReimburseRef('');
                                }}
                                className="px-2 py-1 rounded-md bg-violet-50 dark:bg-violet-950/50 border border-violet-200 dark:border-violet-800 text-violet-700 dark:text-violet-300 hover:bg-violet-100 text-[11px] font-semibold cursor-pointer"
                                title="Xác nhận Công ty hoàn tiền lại cho cá nhân"
                              >
                                Hoàn tiền CN
                              </button>
                            )}

                            {r.isReimbursable &&
                              (r.status === 'UNBILLED' ||
                                r.status === 'BILLED_ON_DEBIT_NOTE') && (
                                <button
                                  type="button"
                                  onClick={() => {
                                    ShipmentDisbursementService.updateDisbursementStatus(
                                      r.id,
                                      'RECOVERED',
                                      actorName
                                    );
                                    reloadLocalState();
                                  }}
                                  className="px-2 py-1 rounded-md bg-emerald-50 dark:bg-emerald-950/50 border border-emerald-200 dark:border-emerald-800 text-emerald-700 dark:text-emerald-300 hover:bg-emerald-100 text-[11px] font-semibold cursor-pointer"
                                  title="Đánh dấu khách đã hoàn ứng"
                                >
                                  Thu xong
                                </button>
                              )}

                            {r.isReimbursable && r.status === 'UNBILLED' && (
                              <button
                                type="button"
                                onClick={() => handlePushToDebitNote([r.id])}
                                className="px-2 py-1 rounded-md bg-teal-50 dark:bg-teal-950/50 border border-teal-200 dark:border-teal-800 text-teal-700 dark:text-teal-300 hover:bg-teal-100 text-[11px] font-semibold cursor-pointer"
                                title="Đẩy riêng khoản này sang Debit Note"
                              >
                                + D/N
                              </button>
                            )}

                            <button
                              type="button"
                              onClick={() => handleEditRecord(r)}
                              className="p-1.5 rounded-md text-slate-500 hover:text-blue-600 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
                              title="Chỉnh sửa"
                            >
                              <Edit3 className="w-3.5 h-3.5" />
                            </button>

                            <button
                              type="button"
                              onClick={() =>
                                setExpandedAuditId(expandedAuditId === r.id ? null : r.id)
                              }
                              className="p-1.5 rounded-md text-slate-500 hover:text-slate-800 dark:hover:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
                              title="Xem lịch sử thao tác"
                            >
                              <History className="w-3.5 h-3.5" />
                            </button>

                            {confirmDeleteId === r.id ? (
                              <button
                                type="button"
                                onClick={() => {
                                  ShipmentDisbursementService.softDeleteDisbursement(
                                    r.id,
                                    actorName
                                  );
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
                                onClick={() => setConfirmDeleteId(r.id)}
                                className="p-1.5 rounded-md text-slate-400 hover:text-rose-600 hover:bg-rose-50 dark:hover:bg-rose-950/40 cursor-pointer"
                                title="Xóa mềm khoản chi hộ"
                              >
                                <Trash2 className="w-3.5 h-3.5" />
                              </button>
                            )}
                          </div>
                        </td>
                      </tr>

                      {expandedAuditId === r.id && (
                        <tr className="bg-slate-50/70 dark:bg-slate-950/50">
                          <td colSpan={6} className="px-4 py-2.5">
                            <div className="text-[11px] space-y-1">
                              <div className="font-semibold text-slate-700 dark:text-slate-300">
                                Nhật ký chứng từ & chỉnh sửa ({r.auditTrail?.length || 0}):
                              </div>
                              {(r.auditTrail || []).map((entry, idx) => (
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
