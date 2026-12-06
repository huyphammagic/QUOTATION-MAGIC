import React, { useEffect, useMemo, useState } from 'react';
import {
  Building2,
  Calendar,
  Check,
  CheckCircle2,
  Download,
  Edit3,
  FileSpreadsheet,
  FileText,
  Filter,
  Landmark,
  Layers,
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
import { CompanyProfile } from '../../types/logistics';
import { ShipmentRecord } from '../../types/shipment';
import { getShipments } from '../../services/shipment/shipmentService';
import {
  DISBURSEMENT_CATEGORY_LABELS,
  DISBURSEMENT_PRESETS,
  DISBURSEMENT_STATUS_META,
  DisbursementCategory,
  DisbursementFundingSource,
  ExpenseInvoiceDocType,
  ExpenseScope,
  FUNDING_SOURCE_META,
  GENERAL_EXPENSE_SHIPMENT_ID,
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
import {
  exportExpenseFundingExcel,
  exportPersonalReimbursementPdf,
} from '../../utils/exportExpenseFundingReport';

interface ExpenseFundingHubModalProps {
  isOpen: boolean;
  onClose: () => void;
  shipments?: ShipmentRecord[];
  companyProfile?: CompanyProfile;
  currentUser?: { uid: string; displayName?: string; email?: string };
  activeLanguage?: 'vi' | 'en';
  initialTab?: HubTab;
  onOpenShipment?: (shipmentId: string) => void;
}

type HubTab = 'ledger' | 'reimbursement' | 'company_accounts';
type PeriodFilter = 'this_month' | 'last_month' | 'this_quarter' | 'all' | 'custom';
type SourceFilter = 'ALL' | DisbursementFundingSource;
type ReimbFilter = 'ALL' | PersonalReimbursementStatus;
type DocTypeFilter = 'ALL' | ExpenseInvoiceDocType;

const GENERAL_OVERHEAD_PRESETS: Array<{
  code: string;
  titleVi: string;
  titleEn: string;
  category: DisbursementCategory;
  defaultPayee: string;
  defaultDocType: ExpenseInvoiceDocType;
}> = [
  {
    code: 'CLIENT_DINNER',
    titleVi: 'Tiếp khách / Chi phí giao dịch đối tác',
    titleEn: 'Client Entertainment / Business Meal',
    category: 'OTHER',
    defaultPayee: 'Nhà hàng / Đối tác',
    defaultDocType: 'VAT_INVOICE',
  },
  {
    code: 'OFFICE_COURIER',
    titleVi: 'Chuyển phát nhanh chứng từ / B/L gốc',
    titleEn: 'Courier / Original B/L Express',
    category: 'DO_BL_FEE',
    defaultPayee: 'DHL / FedEx / Viettel Post',
    defaultDocType: 'VAT_INVOICE',
  },
  {
    code: 'OPS_FUEL_TOLL',
    titleVi: 'Xăng xe đi cảng / Giao nhận chứng từ',
    titleEn: 'OPS Field Fuel / Port Errands',
    category: 'TRUCKING_ADVANCE',
    defaultPayee: 'Trạm xăng / Phí cầu đường',
    defaultDocType: 'NON_VAT_RECEIPT',
  },
  {
    code: 'OFFICE_SOFTWARE',
    titleVi: 'Phí phần mềm / Văn phòng phẩm / Chi chung',
    titleEn: 'Software / Office Supplies / General',
    category: 'OTHER',
    defaultPayee: 'Nhà cung cấp dịch vụ',
    defaultDocType: 'VAT_INVOICE',
  },
];

function getPeriodBounds(
  period: PeriodFilter,
  customFrom: string,
  customTo: string
): { from: string; to: string; label: string } {
  const now = new Date();
  const y = now.getFullYear();
  const m = now.getMonth();
  const pad = (n: number) => String(n).padStart(2, '0');
  const fmt = (d: Date) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;

  if (period === 'this_month') {
    const start = new Date(y, m, 1);
    const end = new Date(y, m + 1, 0);
    return { from: fmt(start), to: fmt(end), label: `Tháng ${m + 1}/${y}` };
  }
  if (period === 'last_month') {
    const start = new Date(y, m - 1, 1);
    const end = new Date(y, m, 0);
    return {
      from: fmt(start),
      to: fmt(end),
      label: `Tháng ${start.getMonth() + 1}/${start.getFullYear()}`,
    };
  }
  if (period === 'this_quarter') {
    const qStartMonth = Math.floor(m / 3) * 3;
    const start = new Date(y, qStartMonth, 1);
    const end = new Date(y, qStartMonth + 3, 0);
    return { from: fmt(start), to: fmt(end), label: `Quý ${Math.floor(m / 3) + 1}/${y}` };
  }
  if (period === 'custom') {
    return {
      from: customFrom || '2000-01-01',
      to: customTo || '2099-12-31',
      label: `${customFrom || '...'} → ${customTo || '...'}`,
    };
  }
  return { from: '2000-01-01', to: '2099-12-31', label: 'Toàn bộ lịch sử' };
}

export const ExpenseFundingHubModal: React.FC<ExpenseFundingHubModalProps> = ({
  isOpen,
  onClose,
  shipments: propShipments,
  companyProfile,
  currentUser = { uid: 'user_operator', displayName: 'Logistics Operator' },
  activeLanguage = 'vi',
  initialTab = 'ledger',
  onOpenShipment,
}) => {
  const isVi = activeLanguage === 'vi';
  const actorName = currentUser.displayName || currentUser.email || 'Logistics Operator';

  // All hooks MUST reside unconditionally before any early return
  const [activeTab, setActiveTab] = useState<HubTab>(initialTab);
  const [dataVersion, setDataVersion] = useState(0);
  const [loadedShipments, setLoadedShipments] = useState<ShipmentRecord[]>(propShipments || []);

  // Filters
  const [period, setPeriod] = useState<PeriodFilter>('all');
  const [customFrom, setCustomFrom] = useState<string>('');
  const [customTo, setCustomTo] = useState<string>('');
  const [searchTerm, setSearchTerm] = useState('');
  const [sourceFilter, setSourceFilter] = useState<SourceFilter>('ALL');
  const [reimbFilter, setReimbFilter] = useState<ReimbFilter>('ALL');
  const [docTypeFilter, setDocTypeFilter] = useState<DocTypeFilter>('ALL');
  const [selectedCompanyAccountFilter, setSelectedCompanyAccountFilter] = useState<string>('ALL');

  // Inline Create / Edit Drawer State
  const [isFormOpen, setIsFormOpen] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [expenseScope, setExpenseScope] = useState<ExpenseScope>('SHIPMENT');
  const [selectedShipmentId, setSelectedShipmentId] = useState<string>('');
  const [title, setTitle] = useState('');
  const [code, setCode] = useState('EXP');
  const [category, setCategory] = useState<DisbursementCategory>('PORT_LOLO');
  const [unit, setUnit] = useState('lô');
  const [quantity, setQuantity] = useState<number>(1);
  const [unitPrice, setUnitPrice] = useState<number>(0);
  const [currency, setCurrency] = useState<'VND' | 'USD'>('VND');
  const [vatRate, setVatRate] = useState<number>(0);
  const [exchangeRate, setExchangeRate] = useState<number>(25400);
  const [disbursementDate, setDisbursementDate] = useState<string>(
    new Date().toISOString().split('T')[0]
  );
  const [payeeName, setPayeeName] = useState('');
  const [receiptRef, setReceiptRef] = useState('');
  const [notes, setNotes] = useState('');
  const [isReimbursable, setIsReimbursable] = useState<boolean>(false);

  // Funding Source fields in form
  const [fundingSource, setFundingSource] = useState<DisbursementFundingSource>('COMPANY_ACCOUNT');
  const [fundingAccountName, setFundingAccountName] = useState<string>('');
  const [fundingAccountNumber, setFundingAccountNumber] = useState<string>('');
  const [payerPersonName, setPayerPersonName] = useState<string>(actorName);
  const [personalBankInfo, setPersonalBankInfo] = useState<string>('');
  const [invoiceDocType, setInvoiceDocType] = useState<ExpenseInvoiceDocType>('VAT_INVOICE');
  const [reimbursementStatus, setReimbursementStatus] =
    useState<PersonalReimbursementStatus>('NOT_APPLICABLE');
  const [reimbursedFromAccount, setReimbursedFromAccount] = useState<string>('');
  const [reimbursementRef, setReimbursementRef] = useState<string>('');

  // Batch Reimbursement Selection & Controls
  const [selectedPendingIds, setSelectedPendingIds] = useState<string[]>([]);
  const [batchFromAccount, setBatchFromAccount] = useState<string>('');
  const [batchDate, setBatchDate] = useState<string>(new Date().toISOString().split('T')[0]);
  const [batchRef, setBatchRef] = useState<string>('');
  const [batchMode, setBatchMode] = useState<'REIMBURSED' | 'OFFSET_ADVANCE'>('REIMBURSED');

  // Inline Delete Confirm & Status Feedback Banner
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const [feedbackBanner, setFeedbackBanner] = useState<{
    type: 'success' | 'error';
    text: string;
  } | null>(null);
  const [isExporting, setIsExporting] = useState(false);

  const companyBankOptions = useMemo(
    () => ShipmentDisbursementService.getCompanyBankOptions(companyProfile),
    [companyProfile, dataVersion]
  );

  // Default account options initialization when opening
  useEffect(() => {
    if (companyBankOptions.length > 0) {
      if (!fundingAccountName) {
        setFundingAccountName(companyBankOptions[0].name);
        setFundingAccountNumber(companyBankOptions[0].accountNumber || '');
      }
      if (!batchFromAccount) {
        setBatchFromAccount(companyBankOptions[0].name);
      }
    }
  }, [companyBankOptions]);

  useEffect(() => {
    if (propShipments && propShipments.length > 0) {
      setLoadedShipments(propShipments);
    }
  }, [propShipments]);

  useEffect(() => {
    if (!isOpen) return;
    setActiveTab(initialTab);

    if (!propShipments || propShipments.length === 0) {
      getShipments(companyProfile?.companyId || 'company_profile', { pageLimit: 100 })
        .then((res) => {
          if (res?.shipments) setLoadedShipments(res.shipments);
        })
        .catch(() => {});
    }

    const bump = () => setDataVersion((v) => v + 1);
    const unsub = ShipmentDisbursementService.subscribeToDisbursementsSync(() => bump());
    window.addEventListener('shipment-disbursements-updated', bump);
    window.addEventListener('cloud-vault-module-updated', bump);
    return () => {
      unsub();
      window.removeEventListener('shipment-disbursements-updated', bump);
      window.removeEventListener('cloud-vault-module-updated', bump);
    };
  }, [isOpen, initialTab]);

  useEffect(() => {
    if (!feedbackBanner) return;
    const t = setTimeout(() => setFeedbackBanner(null), 4500);
    return () => clearTimeout(t);
  }, [feedbackBanner]);

  const allRecords = useMemo(() => {
    return ShipmentDisbursementService.getAllDisbursements(companyProfile?.companyId);
  }, [dataVersion, companyProfile?.companyId, isOpen]);

  const periodInfo = useMemo(
    () => getPeriodBounds(period, customFrom, customTo),
    [period, customFrom, customTo]
  );

  const filteredRecords = useMemo(() => {
    const q = searchTerm.toLowerCase().trim();
    return allRecords.filter((r) => {
      const dateStr = (r.disbursementDate || r.createdAt || '').slice(0, 10);
      if (dateStr && (dateStr < periodInfo.from || dateStr > periodInfo.to)) return false;

      const source = resolveFundingSource(r);
      const reimb = resolveReimbursementStatus(r);
      const docType = resolveInvoiceDocType(r);

      if (sourceFilter !== 'ALL' && source !== sourceFilter) return false;
      if (reimbFilter !== 'ALL' && reimb !== reimbFilter) return false;
      if (docTypeFilter !== 'ALL' && docType !== docTypeFilter) return false;

      if (q) {
        const hay = [
          r.title,
          r.shipmentNumber,
          r.customerName,
          r.payeeName,
          r.receiptRef,
          r.fundingAccountName,
          r.payerPersonName,
          r.advancedBy,
          r.reimbursementRef,
        ]
          .filter(Boolean)
          .join(' ')
          .toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [allRecords, periodInfo, sourceFilter, reimbFilter, docTypeFilter, searchTerm]);

  const summary = useMemo(() => {
    return ShipmentDisbursementService.computeDisbursementSummary(filteredRecords);
  }, [filteredRecords]);

  const reimbursementQueue = useMemo(() => {
    return ShipmentDisbursementService.getPersonalReimbursementQueue(filteredRecords);
  }, [filteredRecords]);

  const companyAccountGroups = useMemo(() => {
    return ShipmentDisbursementService.getCompanyAccountBreakdown(filteredRecords);
  }, [filteredRecords]);

  const visibleCompanyAccountItems = useMemo(() => {
    if (selectedCompanyAccountFilter === 'ALL') {
      return filteredRecords.filter((r) => resolveFundingSource(r) === 'COMPANY_ACCOUNT');
    }
    const matched = companyAccountGroups.find(
      (g) => g.accountName.toLowerCase() === selectedCompanyAccountFilter.toLowerCase()
    );
    return matched ? matched.items : [];
  }, [filteredRecords, companyAccountGroups, selectedCompanyAccountFilter]);

  const selectedPendingTotalVnd = useMemo(() => {
    const idSet = new Set(selectedPendingIds);
    return filteredRecords
      .filter((r) => idSet.has(r.id))
      .reduce((acc, r) => acc + (Number(r.totalVndEquivalent) || 0), 0);
  }, [filteredRecords, selectedPendingIds]);

  const calculatedFormPreview = useMemo(() => {
    const qty = Math.max(0, Number(quantity) || 0);
    const price = Math.max(0, Number(unitPrice) || 0);
    const vat = Math.max(0, Number(vatRate) || 0);
    const amt = currency === 'VND' ? Math.round(qty * price) : Math.round(qty * price * 100) / 100;
    const vatAmt =
      currency === 'VND'
        ? Math.round((amt * vat) / 100)
        : Math.round(((amt * vat) / 100) * 100) / 100;
    const total = amt + vatAmt;
    const vndEq = currency === 'VND' ? total : Math.round(total * (Number(exchangeRate) || 25400));
    return { total, vndEq };
  }, [quantity, unitPrice, vatRate, currency, exchangeRate]);

  if (!isOpen) return null;

  const resetForm = (scope: ExpenseScope = 'GENERAL_OVERHEAD') => {
    setEditingId(null);
    setExpenseScope(scope);
    setSelectedShipmentId(
      scope === 'SHIPMENT' && loadedShipments[0] ? loadedShipments[0].id : ''
    );
    setTitle('');
    setCode(scope === 'GENERAL_OVERHEAD' ? 'OVERHEAD' : 'DISB');
    setCategory(scope === 'GENERAL_OVERHEAD' ? 'OTHER' : 'PORT_LOLO');
    setUnit('lần');
    setQuantity(1);
    setUnitPrice(0);
    setCurrency('VND');
    setVatRate(0);
    setExchangeRate(25400);
    setDisbursementDate(new Date().toISOString().split('T')[0]);
    setPayeeName('');
    setReceiptRef('');
    setNotes('');
    setIsReimbursable(scope === 'SHIPMENT');
    setFundingSource('COMPANY_ACCOUNT');
    if (companyBankOptions[0]) {
      setFundingAccountName(companyBankOptions[0].name);
      setFundingAccountNumber(companyBankOptions[0].accountNumber || '');
    }
    setPayerPersonName(actorName);
    setPersonalBankInfo('');
    setInvoiceDocType('VAT_INVOICE');
    setReimbursementStatus('NOT_APPLICABLE');
    setReimbursedFromAccount(companyBankOptions[0]?.name || '');
    setReimbursementRef('');
  };

  const handleOpenCreate = (scope: ExpenseScope = 'GENERAL_OVERHEAD') => {
    resetForm(scope);
    setIsFormOpen(true);
  };

  const handleEditRecord = (r: ShipmentDisbursementRecord) => {
    setEditingId(r.id);
    const scope: ExpenseScope =
      r.expenseScope === 'GENERAL_OVERHEAD' || r.shipmentId === GENERAL_EXPENSE_SHIPMENT_ID
        ? 'GENERAL_OVERHEAD'
        : 'SHIPMENT';
    setExpenseScope(scope);
    setSelectedShipmentId(scope === 'SHIPMENT' ? r.shipmentId : '');
    setTitle(r.title);
    setCode(r.code || 'EXP');
    setCategory(r.category);
    setUnit(r.unit || 'lần');
    setQuantity(r.quantity || 1);
    setUnitPrice(r.unitPrice || 0);
    setCurrency(r.currency);
    setVatRate(r.vatRate || 0);
    setExchangeRate(r.exchangeRate || 25400);
    setDisbursementDate(r.disbursementDate || new Date().toISOString().split('T')[0]);
    setPayeeName(r.payeeName || '');
    setReceiptRef(r.receiptRef || '');
    setNotes(r.notes || '');
    setIsReimbursable(r.isReimbursable);

    const src = resolveFundingSource(r);
    setFundingSource(src);
    setFundingAccountName(r.fundingAccountName || companyBankOptions[0]?.name || 'Tài khoản Công ty');
    setFundingAccountNumber(r.fundingAccountNumber || '');
    setPayerPersonName(r.payerPersonName || r.advancedBy || actorName);
    setPersonalBankInfo(r.personalBankInfo || '');
    setInvoiceDocType(resolveInvoiceDocType(r));
    setReimbursementStatus(resolveReimbursementStatus(r));
    setReimbursedFromAccount(r.reimbursedFromAccount || companyBankOptions[0]?.name || '');
    setReimbursementRef(r.reimbursementRef || '');
    setIsFormOpen(true);
    setActiveTab('ledger');
  };

  const handleSwitchFundingInForm = (src: DisbursementFundingSource) => {
    setFundingSource(src);
    if (src === 'COMPANY_ACCOUNT') {
      setReimbursementStatus('NOT_APPLICABLE');
      if (!fundingAccountName && companyBankOptions[0]) {
        setFundingAccountName(companyBankOptions[0].name);
        setFundingAccountNumber(companyBankOptions[0].accountNumber || '');
      }
    } else {
      if (reimbursementStatus === 'NOT_APPLICABLE') {
        setReimbursementStatus('PENDING_REIMBURSE');
      }
      if (!payerPersonName.trim()) {
        setPayerPersonName(actorName);
      }
    }
  };

  const handleSaveExpense = (e: React.FormEvent) => {
    e.preventDefault();
    if (!title.trim()) {
      setFeedbackBanner({ type: 'error', text: 'Vui lòng nhập nội dung chi phí.' });
      return;
    }
    if ((Number(unitPrice) || 0) <= 0) {
      setFeedbackBanner({ type: 'error', text: 'Vui lòng nhập đơn giá lớn hơn 0.' });
      return;
    }

    const matchedShipment =
      expenseScope === 'SHIPMENT'
        ? loadedShipments.find((s) => s.id === selectedShipmentId)
        : undefined;

    if (expenseScope === 'SHIPMENT' && !matchedShipment && !editingId) {
      setFeedbackBanner({
        type: 'error',
        text: 'Vui lòng chọn lô hàng hoặc chuyển sang chế độ Chi vận hành chung công ty.',
      });
      return;
    }

    const existing = editingId ? allRecords.find((x) => x.id === editingId) : undefined;
    const effectiveShipmentId =
      expenseScope === 'GENERAL_OVERHEAD'
        ? GENERAL_EXPENSE_SHIPMENT_ID
        : matchedShipment?.id || existing?.shipmentId || GENERAL_EXPENSE_SHIPMENT_ID;
    const effectiveShipmentNumber =
      expenseScope === 'GENERAL_OVERHEAD'
        ? 'CHI CHUNG CTY'
        : matchedShipment?.shipmentNumber || existing?.shipmentNumber || 'CHI CHUNG CTY';
    const effectiveCustomerId =
      expenseScope === 'GENERAL_OVERHEAD'
        ? 'INTERNAL_COMPANY'
        : matchedShipment?.customerId || existing?.customerId || 'INTERNAL_COMPANY';
    const effectiveCustomerName =
      expenseScope === 'GENERAL_OVERHEAD'
        ? 'Chi phí vận hành Công ty'
        : matchedShipment?.customerName || existing?.customerName || 'Chi phí vận hành Công ty';

    const effectiveIsReimbursable =
      expenseScope === 'GENERAL_OVERHEAD' ? false : isReimbursable;

    ShipmentDisbursementService.upsertDisbursement(
      {
        id: editingId || undefined,
        companyId: companyProfile?.companyId || existing?.companyId || 'company_profile',
        expenseScope,
        shipmentId: effectiveShipmentId,
        shipmentNumber: effectiveShipmentNumber,
        quotationId: matchedShipment?.quotationId || existing?.quotationId,
        quotationNumber: matchedShipment?.quotationNumber || existing?.quotationNumber,
        customerId: effectiveCustomerId,
        customerName: effectiveCustomerName,
        code: code.trim() || 'EXP',
        title: title.trim(),
        category,
        unit: unit.trim() || 'lần',
        quantity: Number(quantity) || 1,
        unitPrice: Number(unitPrice) || 0,
        currency,
        vatRate: Number(vatRate) || 0,
        exchangeRate: Number(exchangeRate) || 25400,
        disbursementDate,
        advancedBy:
          fundingSource === 'COMPANY_ACCOUNT'
            ? fundingAccountName.trim() || 'Tài khoản Công ty'
            : payerPersonName.trim() || actorName,
        payeeName: payeeName.trim() || 'Nhà cung cấp',
        receiptRef: receiptRef.trim(),
        notes: notes.trim() || undefined,
        isReimbursable: effectiveIsReimbursable,
        fundingSource,
        fundingAccountName:
          fundingSource === 'COMPANY_ACCOUNT' ? fundingAccountName.trim() : undefined,
        fundingAccountNumber:
          fundingSource === 'COMPANY_ACCOUNT' ? fundingAccountNumber.trim() : undefined,
        payerPersonName:
          fundingSource === 'PERSONAL_ACCOUNT'
            ? payerPersonName.trim() || actorName
            : undefined,
        personalBankInfo:
          fundingSource === 'PERSONAL_ACCOUNT' ? personalBankInfo.trim() : undefined,
        invoiceDocType,
        reimbursementStatus:
          fundingSource === 'COMPANY_ACCOUNT' ? 'NOT_APPLICABLE' : reimbursementStatus,
        reimbursedFromAccount:
          fundingSource === 'PERSONAL_ACCOUNT' &&
          (reimbursementStatus === 'REIMBURSED' || reimbursementStatus === 'OFFSET_ADVANCE')
            ? reimbursedFromAccount.trim() || companyBankOptions[0]?.name
            : undefined,
        reimbursementRef:
          fundingSource === 'PERSONAL_ACCOUNT' &&
          (reimbursementStatus === 'REIMBURSED' || reimbursementStatus === 'OFFSET_ADVANCE')
            ? reimbursementRef.trim()
            : undefined,
        createdBy: existing?.createdBy || actorName,
      },
      actorName
    );

    setIsFormOpen(false);
    setDataVersion((v) => v + 1);
    setFeedbackBanner({
      type: 'success',
      text: editingId
        ? 'Đã cập nhật khoản chi & đồng bộ Cloud thành công.'
        : 'Đã ghi nhận khoản chi vào sổ theo dõi Công ty / Cá nhân.',
    });
  };

  const handleBatchReimburse = () => {
    if (selectedPendingIds.length === 0) return;
    const updated = ShipmentDisbursementService.markPersonalExpensesReimbursed(
      selectedPendingIds,
      {
        reimbursedAt: batchDate,
        reimbursementRef: batchRef.trim() || undefined,
        reimbursedFromAccount: batchFromAccount || companyBankOptions[0]?.name || 'Tài khoản Công ty',
        status: batchMode,
      },
      actorName
    );
    setSelectedPendingIds([]);
    setBatchRef('');
    setDataVersion((v) => v + 1);
    setFeedbackBanner({
      type: 'success',
      text: `Đã hoàn tất quyết toán ${updated.length} khoản chi từ Tài khoản Cá nhân!`,
    });
  };

  const handleToggleSelectPending = (id: string) => {
    setSelectedPendingIds((prev) =>
      prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]
    );
  };

  const handleSelectAllForPerson = (items: ShipmentDisbursementRecord[]) => {
    const pendingIds = items
      .filter((r) => resolveReimbursementStatus(r) === 'PENDING_REIMBURSE')
      .map((r) => r.id);
    if (pendingIds.length === 0) return;
    const allSelected = pendingIds.every((id) => selectedPendingIds.includes(id));
    if (allSelected) {
      setSelectedPendingIds((prev) => prev.filter((id) => !pendingIds.includes(id)));
    } else {
      setSelectedPendingIds((prev) => Array.from(new Set([...prev, ...pendingIds])));
    }
  };

  const handleExportPdfForPerson = async (group: (typeof reimbursementQueue)[number]) => {
    try {
      setIsExporting(true);
      await exportPersonalReimbursementPdf({
        items: group.items,
        payerName: group.payerName,
        personalBankInfo: group.personalBankInfo,
        companyProfile,
        periodLabel: periodInfo.label,
        totalVnd: group.totalSpentVnd,
        pendingVnd: group.pendingVnd,
        reimbursedVnd: group.reimbursedVnd,
      });
      setFeedbackBanner({
        type: 'success',
        text: `Đã xuất Bảng Kê Đề Nghị Hoàn Ứng PDF cho ${group.payerName}.`,
      });
    } catch (err) {
      console.error(err);
      setFeedbackBanner({ type: 'error', text: 'Không thể xuất file PDF đề nghị hoàn ứng.' });
    } finally {
      setIsExporting(false);
    }
  };

  const handleExportExcel = async (
    items: ShipmentDisbursementRecord[],
    mode: 'ALL_LEDGER' | 'PERSONAL_REIMBURSEMENT' | 'COMPANY_ACCOUNT',
    titleLabel: string,
    filenamePrefix: string
  ) => {
    try {
      setIsExporting(true);
      await exportExpenseFundingExcel({ items, mode, titleLabel, filenamePrefix });
      setFeedbackBanner({
        type: 'success',
        text: `Đã xuất file Excel (${items.length} bút toán).`,
      });
    } catch (err) {
      console.error(err);
      setFeedbackBanner({ type: 'error', text: 'Lỗi khi xuất file Excel.' });
    } finally {
      setIsExporting(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 bg-slate-950/65 backdrop-blur-xs flex items-center justify-center p-2 sm:p-4"
      role="dialog"
      aria-modal="true"
      aria-label="Trung tâm quản lý chi phí Tài khoản Công ty và Tài khoản Cá nhân"
    >
      <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 shadow-2xl w-full max-w-7xl max-h-[94vh] flex flex-col overflow-hidden">
        {/* TOP HEADER */}
        <div className="px-5 py-4 border-b border-slate-200 dark:border-slate-800 bg-slate-900 text-white flex flex-col sm:flex-row sm:items-center justify-between gap-3 shrink-0">
          <div className="flex items-center gap-3 min-w-0">
            <div className="w-10 h-10 rounded-xl bg-blue-600/20 border border-blue-400/40 text-blue-300 flex items-center justify-center shrink-0">
              <Landmark className="w-5 h-5" />
            </div>
            <div className="min-w-0">
              <h2 className="text-base font-bold tracking-tight truncate">
                {isVi
                  ? 'Trung Tâm Quản Lý Nguồn Chi: Tài Khoản Công Ty & Tài Khoản Cá Nhân'
                  : 'Company & Personal Account Expense Hub'}
              </h2>
              <p className="text-xs text-slate-300 truncate">
                {isVi
                  ? 'Tách bạch dòng tiền chi trả từ TK Công ty vs TK Cá nhân, quản lý hóa đơn VAT đầu vào và công nợ hoàn ứng'
                  : 'Separate Company Bank/Cash vs Personal Account disbursements, VAT receipts & reimbursement queue'}
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2 shrink-0 flex-wrap">
            <button
              type="button"
              onClick={() => handleOpenCreate('GENERAL_OVERHEAD')}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-blue-600 hover:bg-blue-500 text-white text-xs font-semibold transition cursor-pointer"
            >
              <Plus className="w-3.5 h-3.5" />
              <span>{isVi ? 'Ghi Khoản Chi Mới' : 'New Expense'}</span>
            </button>

            <button
              type="button"
              disabled={isExporting || filteredRecords.length === 0}
              onClick={() =>
                handleExportExcel(
                  filteredRecords,
                  'ALL_LEDGER',
                  `Sổ Chi Tiết Tài Khoản Công Ty & Cá Nhân (${periodInfo.label})`,
                  'SoChiPhi_CongTy_CaNhan'
                )
              }
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 border border-slate-700 text-slate-100 text-xs font-semibold transition cursor-pointer disabled:opacity-50"
            >
              <FileSpreadsheet className="w-3.5 h-3.5 text-emerald-400" />
              <span>{isVi ? 'Xuất Excel' : 'Export Excel'}</span>
            </button>

            <button
              type="button"
              onClick={onClose}
              className="p-1.5 rounded-lg text-slate-300 hover:text-white hover:bg-slate-800 transition cursor-pointer"
              aria-label="Đóng"
            >
              <X className="w-5 h-5" />
            </button>
          </div>
        </div>

        {/* FEEDBACK BANNER */}
        {feedbackBanner && (
          <div
            className={`px-5 py-2 text-xs font-medium flex items-center justify-between border-b shrink-0 ${
              feedbackBanner.type === 'success'
                ? 'bg-emerald-50 dark:bg-emerald-950/50 text-emerald-800 dark:text-emerald-200 border-emerald-200 dark:border-emerald-800'
                : 'bg-rose-50 dark:bg-rose-950/50 text-rose-800 dark:text-rose-200 border-rose-200 dark:border-rose-800'
            }`}
          >
            <span className="flex items-center gap-2">
              <CheckCircle2 className="w-4 h-4 shrink-0" />
              {feedbackBanner.text}
            </span>
            <button
              type="button"
              onClick={() => setFeedbackBanner(null)}
              className="p-0.5 hover:opacity-75 cursor-pointer"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          </div>
        )}

        {/* SCROLLABLE BODY */}
        <div className="flex-1 overflow-y-auto p-4 sm:p-5 space-y-4 bg-slate-50/70 dark:bg-slate-950/40">
          {/* FILTER BAR */}
          <div className="p-3 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 flex flex-wrap items-center justify-between gap-2.5">
            <div className="flex items-center gap-2 flex-wrap">
              <div className="inline-flex items-center gap-1.5 text-xs text-slate-500 dark:text-slate-400 font-medium">
                <Calendar className="w-3.5 h-3.5" />
                <span>{isVi ? 'Kỳ:' : 'Period:'}</span>
              </div>
              <select
                value={period}
                onChange={(e) => setPeriod(e.target.value as PeriodFilter)}
                className="text-xs rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-2.5 py-1.5 text-slate-800 dark:text-slate-200 font-medium"
              >
                <option value="all">{isVi ? 'Tất cả thời gian' : 'All time'}</option>
                <option value="this_month">{isVi ? 'Tháng này' : 'This month'}</option>
                <option value="last_month">{isVi ? 'Tháng trước' : 'Last month'}</option>
                <option value="this_quarter">{isVi ? 'Quý này' : 'This quarter'}</option>
                <option value="custom">{isVi ? 'Tùy chọn ngày...' : 'Custom dates...'}</option>
              </select>

              {period === 'custom' && (
                <div className="flex items-center gap-1.5">
                  <input
                    type="date"
                    value={customFrom}
                    onChange={(e) => setCustomFrom(e.target.value)}
                    className="text-xs rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-2 py-1 text-slate-800 dark:text-slate-200"
                  />
                  <span className="text-xs text-slate-400">→</span>
                  <input
                    type="date"
                    value={customTo}
                    onChange={(e) => setCustomTo(e.target.value)}
                    className="text-xs rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-2 py-1 text-slate-800 dark:text-slate-200"
                  />
                </div>
              )}

              <select
                value={sourceFilter}
                onChange={(e) => setSourceFilter(e.target.value as SourceFilter)}
                className="text-xs rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-2.5 py-1.5 text-slate-800 dark:text-slate-200"
              >
                <option value="ALL">Tất cả nguồn chi</option>
                <option value="COMPANY_ACCOUNT">Chỉ Tài khoản Công ty</option>
                <option value="PERSONAL_ACCOUNT">Chỉ Tài khoản Cá nhân</option>
              </select>

              <select
                value={reimbFilter}
                onChange={(e) => setReimbFilter(e.target.value as ReimbFilter)}
                className="text-xs rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-2.5 py-1.5 text-slate-800 dark:text-slate-200"
              >
                <option value="ALL">Mọi trạng thái hoàn ứng</option>
                <option value="PENDING_REIMBURSE">Chờ Cty hoàn cá nhân</option>
                <option value="REIMBURSED">Cty đã hoàn trả</option>
                <option value="OFFSET_ADVANCE">Đã cấn trừ tạm ứng</option>
                <option value="NOT_APPLICABLE">Chi trực tiếp TK Công ty</option>
              </select>

              <select
                value={docTypeFilter}
                onChange={(e) => setDocTypeFilter(e.target.value as DocTypeFilter)}
                className="text-xs rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-2.5 py-1.5 text-slate-800 dark:text-slate-200"
              >
                <option value="ALL">Mọi loại hóa đơn</option>
                <option value="VAT_INVOICE">Có hóa đơn VAT đầu vào</option>
                <option value="NON_VAT_RECEIPT">Biên lai / Phiếu thu (Không VAT)</option>
                <option value="NO_RECEIPT">Không chứng từ / Nội bộ</option>
              </select>
            </div>

            <div className="relative min-w-[220px] flex-1 sm:flex-initial">
              <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-2.5" />
              <input
                type="text"
                value={searchTerm}
                onChange={(e) => setSearchTerm(e.target.value)}
                placeholder="Tìm nội dung, số lô, tên cá nhân, TK, UNC..."
                className="w-full text-xs pl-8 pr-3 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-slate-900 dark:text-slate-100"
              />
            </div>
          </div>

          {/* 4 KPI CARDS */}
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
            {/* KPI 1: Company Account */}
            <div className="p-3.5 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800">
              <div className="flex items-center justify-between text-xs text-sky-700 dark:text-sky-400 font-semibold">
                <span>Tổng Chi Từ TK Công Ty</span>
                <Building2 className="w-4 h-4" />
              </div>
              <div className="mt-1.5 text-xl font-bold font-mono tabular-nums text-slate-900 dark:text-slate-100">
                {summary.companyFundedVnd.toLocaleString('vi-VN')} ₫
              </div>
              <div className="mt-1 text-[11px] text-slate-500 dark:text-slate-400 flex items-center justify-between font-mono tabular-nums">
                <span>≈ ${summary.companyFundedUsd.toLocaleString()}</span>
                <span>{summary.companyFundedCount} khoản</span>
              </div>
            </div>

            {/* KPI 2: Personal Account */}
            <div className="p-3.5 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800">
              <div className="flex items-center justify-between text-xs text-violet-700 dark:text-violet-400 font-semibold">
                <span>Tổng Chi Từ TK Cá Nhân</span>
                <User className="w-4 h-4" />
              </div>
              <div className="mt-1.5 text-xl font-bold font-mono tabular-nums text-slate-900 dark:text-slate-100">
                {summary.personalFundedVnd.toLocaleString('vi-VN')} ₫
              </div>
              <div className="mt-1 text-[11px] text-slate-500 dark:text-slate-400 flex items-center justify-between font-mono tabular-nums">
                <span>Đã hoàn: {summary.reimbursedToPersonVnd.toLocaleString('vi-VN')} ₫</span>
                <span>{summary.personalFundedCount} khoản</span>
              </div>
            </div>

            {/* KPI 3: Pending Company -> Personal Reimbursement */}
            <div
              onClick={() => setActiveTab('reimbursement')}
              className={`p-3.5 rounded-xl border cursor-pointer transition ${
                summary.pendingReimburseCount > 0
                  ? 'bg-rose-50/70 dark:bg-rose-950/30 border-rose-300 dark:border-rose-800 hover:border-rose-400'
                  : 'bg-white dark:bg-slate-900 border-slate-200 dark:border-slate-800 hover:border-slate-300'
              }`}
            >
              <div
                className={`flex items-center justify-between text-xs font-semibold ${
                  summary.pendingReimburseCount > 0
                    ? 'text-rose-700 dark:text-rose-300'
                    : 'text-emerald-700 dark:text-emerald-400'
                }`}
              >
                <span>Công Ty Đang Nợ Hoàn Cá Nhân</span>
                <Wallet className="w-4 h-4" />
              </div>
              <div
                className={`mt-1.5 text-xl font-bold font-mono tabular-nums ${
                  summary.pendingReimburseCount > 0
                    ? 'text-rose-700 dark:text-rose-300'
                    : 'text-emerald-700 dark:text-emerald-400'
                }`}
              >
                {summary.pendingReimburseVnd.toLocaleString('vi-VN')} ₫
              </div>
              <div className="mt-1 text-[11px] text-slate-600 dark:text-slate-400 flex items-center justify-between">
                <span>
                  {summary.pendingReimburseCount > 0
                    ? `${summary.pendingReimburseCount} khoản chờ quyết toán`
                    : 'Đã hoàn ứng sạch 100%'}
                </span>
                <span className="text-blue-600 dark:text-blue-400 font-semibold">
                  Xem hàng đợi →
                </span>
              </div>
            </div>

            {/* KPI 4: VAT Input Invoices */}
            <div className="p-3.5 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800">
              <div className="flex items-center justify-between text-xs text-emerald-700 dark:text-emerald-400 font-semibold">
                <span>Chứng Từ Hóa Đơn VAT Đầu Vào</span>
                <Receipt className="w-4 h-4" />
              </div>
              <div className="mt-1.5 text-xl font-bold font-mono tabular-nums text-slate-900 dark:text-slate-100">
                {summary.vatInvoiceVnd.toLocaleString('vi-VN')} ₫
              </div>
              <div className="mt-1 text-[11px] text-slate-500 dark:text-slate-400 flex items-center justify-between font-mono tabular-nums">
                <span>Có VAT: {summary.vatInvoiceCount}</span>
                <span>Không VAT: {summary.nonVatCount}</span>
              </div>
            </div>
          </div>

          {/* 3-TAB NAVIGATION */}
          <div className="flex items-center gap-2 border-b border-slate-200 dark:border-slate-800 pb-2 flex-wrap">
            <button
              type="button"
              onClick={() => setActiveTab('ledger')}
              className={`px-3.5 py-2 rounded-lg text-xs font-semibold inline-flex items-center gap-2 transition cursor-pointer ${
                activeTab === 'ledger'
                  ? 'bg-slate-900 dark:bg-blue-600 text-white shadow-2xs'
                  : 'bg-white dark:bg-slate-900 text-slate-600 dark:text-slate-300 border border-slate-200 dark:border-slate-800 hover:bg-slate-100 dark:hover:bg-slate-800'
              }`}
            >
              <Layers className="w-3.5 h-3.5" />
              <span>Sổ Chi Tiết Công Ty & Cá Nhân ({filteredRecords.length})</span>
            </button>

            <button
              type="button"
              onClick={() => setActiveTab('reimbursement')}
              className={`px-3.5 py-2 rounded-lg text-xs font-semibold inline-flex items-center gap-2 transition cursor-pointer ${
                activeTab === 'reimbursement'
                  ? 'bg-violet-700 text-white shadow-2xs'
                  : 'bg-white dark:bg-slate-900 text-slate-600 dark:text-slate-300 border border-slate-200 dark:border-slate-800 hover:bg-slate-100 dark:hover:bg-slate-800'
              }`}
            >
              <UserCheck className="w-3.5 h-3.5" />
              <span>Công Nợ Hoàn Ứng Cá Nhân</span>
              {summary.pendingReimburseCount > 0 && (
                <span className="px-1.5 py-0.2 rounded bg-rose-500 text-white text-[10px] font-bold">
                  {summary.pendingReimburseCount}
                </span>
              )}
            </button>

            <button
              type="button"
              onClick={() => setActiveTab('company_accounts')}
              className={`px-3.5 py-2 rounded-lg text-xs font-semibold inline-flex items-center gap-2 transition cursor-pointer ${
                activeTab === 'company_accounts'
                  ? 'bg-sky-700 text-white shadow-2xs'
                  : 'bg-white dark:bg-slate-900 text-slate-600 dark:text-slate-300 border border-slate-200 dark:border-slate-800 hover:bg-slate-100 dark:hover:bg-slate-800'
              }`}
            >
              <Landmark className="w-3.5 h-3.5" />
              <span>Đối Soát Tài Khoản Công Ty ({companyAccountGroups.length})</span>
            </button>
          </div>

          {/* COLLAPSIBLE ADD / EDIT EXPENSE FORM */}
          {isFormOpen && (
            <form
              onSubmit={handleSaveExpense}
              className="p-4 rounded-xl bg-white dark:bg-slate-900 border border-blue-200 dark:border-blue-800/70 space-y-4 shadow-xs"
            >
              <div className="flex items-center justify-between border-b border-slate-100 dark:border-slate-800 pb-2.5">
                <h3 className="text-sm font-bold text-slate-900 dark:text-slate-100 flex items-center gap-2">
                  <Sparkles className="w-4 h-4 text-blue-600" />
                  <span>
                    {editingId
                      ? 'Chỉnh Sửa Khoản Chi'
                      : 'Ghi Khoản Chi Mới (Tài Khoản Công Ty hoặc Cá Nhân)'}
                  </span>
                </h3>
                <button
                  type="button"
                  onClick={() => setIsFormOpen(false)}
                  className="text-xs text-slate-500 hover:text-slate-800 dark:hover:text-slate-200 cursor-pointer"
                >
                  Đóng biểu mẫu
                </button>
              </div>

              {/* Quick Presets */}
              {!editingId && (
                <div className="space-y-1.5">
                  <span className="text-[11px] font-semibold text-slate-500 dark:text-slate-400">
                    Mẫu chi nhanh (Nhấp để điền):
                  </span>
                  <div className="flex flex-wrap gap-1.5">
                    {GENERAL_OVERHEAD_PRESETS.map((p) => (
                      <button
                        key={p.code}
                        type="button"
                        onClick={() => {
                          setExpenseScope('GENERAL_OVERHEAD');
                          setTitle(p.titleVi);
                          setCode(p.code);
                          setCategory(p.category);
                          setPayeeName(p.defaultPayee);
                          setInvoiceDocType(p.defaultDocType);
                          setVatRate(p.defaultDocType === 'VAT_INVOICE' ? 8 : 0);
                          setIsReimbursable(false);
                        }}
                        className="px-2.5 py-1 rounded-lg bg-slate-100 dark:bg-slate-800 hover:bg-blue-50 dark:hover:bg-blue-950/50 border border-slate-200 dark:border-slate-700 text-[11px] text-slate-700 dark:text-slate-200 cursor-pointer transition"
                      >
                        + {p.titleVi}
                      </button>
                    ))}
                    {DISBURSEMENT_PRESETS.slice(0, 4).map((p) => (
                      <button
                        key={p.code}
                        type="button"
                        onClick={() => {
                          setExpenseScope('SHIPMENT');
                          setTitle(p.titleVi);
                          setCode(p.code);
                          setCategory(p.category);
                          setUnit(p.unit);
                          setVatRate(p.defaultVatRate);
                          setPayeeName(p.defaultPayee);
                          setInvoiceDocType(
                            p.defaultVatRate > 0 ? 'VAT_INVOICE' : 'NON_VAT_RECEIPT'
                          );
                          setIsReimbursable(true);
                        }}
                        className="px-2.5 py-1 rounded-lg bg-blue-50/70 dark:bg-blue-950/30 hover:bg-blue-100 border border-blue-200 dark:border-blue-800 text-[11px] text-blue-800 dark:text-blue-200 cursor-pointer transition"
                      >
                        + {p.titleVi}
                      </button>
                    ))}
                  </div>
                </div>
              )}

              {/* Row 1: Scope & Shipment Link + 1-Tap Funding Source */}
              <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
                <div className="p-3 rounded-xl bg-slate-50 dark:bg-slate-800/50 border border-slate-200 dark:border-slate-700 space-y-2.5">
                  <label className="text-[11px] font-bold uppercase tracking-wider text-slate-600 dark:text-slate-300 block">
                    1. Phạm vi khoản chi
                  </label>
                  <div className="grid grid-cols-2 gap-2">
                    <button
                      type="button"
                      onClick={() => {
                        setExpenseScope('GENERAL_OVERHEAD');
                        setIsReimbursable(false);
                      }}
                      className={`py-2 px-3 rounded-lg text-xs font-semibold border transition cursor-pointer ${
                        expenseScope === 'GENERAL_OVERHEAD'
                          ? 'bg-slate-900 dark:bg-blue-600 text-white border-slate-900 dark:border-blue-600'
                          : 'bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-300 border-slate-200 dark:border-slate-700'
                      }`}
                    >
                      Chi vận hành chung Cty
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setExpenseScope('SHIPMENT');
                        setIsReimbursable(true);
                        if (!selectedShipmentId && loadedShipments[0]) {
                          setSelectedShipmentId(loadedShipments[0].id);
                        }
                      }}
                      className={`py-2 px-3 rounded-lg text-xs font-semibold border transition cursor-pointer ${
                        expenseScope === 'SHIPMENT'
                          ? 'bg-slate-900 dark:bg-blue-600 text-white border-slate-900 dark:border-blue-600'
                          : 'bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-300 border-slate-200 dark:border-slate-700'
                      }`}
                    >
                      Gắn theo Lô hàng (Shipment)
                    </button>
                  </div>

                  {expenseScope === 'SHIPMENT' && (
                    <div>
                      <label className="text-[11px] text-slate-500 dark:text-slate-400 block mb-1">
                        Chọn lô hàng phát sinh:
                      </label>
                      <select
                        value={selectedShipmentId}
                        onChange={(e) => setSelectedShipmentId(e.target.value)}
                        className="w-full text-xs rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-2.5 py-1.5 text-slate-900 dark:text-slate-100"
                      >
                        <option value="">-- Chọn lô hàng --</option>
                        {loadedShipments.map((s) => (
                          <option key={s.id} value={s.id}>
                            {s.shipmentNumber} — {s.customerName} ({s.origin} → {s.destination})
                          </option>
                        ))}
                      </select>
                    </div>
                  )}
                </div>

                {/* 1-Tap Funding Source Switcher */}
                <div className="p-3 rounded-xl bg-slate-50 dark:bg-slate-800/50 border border-slate-200 dark:border-slate-700 space-y-2.5">
                  <label className="text-[11px] font-bold uppercase tracking-wider text-slate-600 dark:text-slate-300 block">
                    2. Nguồn tiền đã chi trả (Bắt buộc)
                  </label>
                  <div className="grid grid-cols-2 gap-2">
                    <button
                      type="button"
                      onClick={() => handleSwitchFundingInForm('COMPANY_ACCOUNT')}
                      className={`py-2 px-3 rounded-lg text-xs font-semibold border inline-flex items-center justify-center gap-1.5 transition cursor-pointer ${
                        fundingSource === 'COMPANY_ACCOUNT'
                          ? 'bg-sky-700 text-white border-sky-700 shadow-2xs'
                          : 'bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-300 border-slate-200 dark:border-slate-700'
                      }`}
                    >
                      <Building2 className="w-3.5 h-3.5" />
                      <span>Tài Khoản Công Ty</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => handleSwitchFundingInForm('PERSONAL_ACCOUNT')}
                      className={`py-2 px-3 rounded-lg text-xs font-semibold border inline-flex items-center justify-center gap-1.5 transition cursor-pointer ${
                        fundingSource === 'PERSONAL_ACCOUNT'
                          ? 'bg-violet-700 text-white border-violet-700 shadow-2xs'
                          : 'bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-300 border-slate-200 dark:border-slate-700'
                      }`}
                    >
                      <User className="w-3.5 h-3.5" />
                      <span>Tài Khoản Cá Nhân</span>
                    </button>
                  </div>

                  {fundingSource === 'COMPANY_ACCOUNT' ? (
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                      <div>
                        <label className="text-[11px] text-slate-500 block mb-0.5">
                          Tên TK Công ty / Quỹ chi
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
                              setFundingAccountNumber(found?.accountNumber || '');
                            }
                          }}
                          className="w-full text-xs rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-2 py-1.5"
                        >
                          {companyBankOptions.map((opt) => (
                            <option key={opt.name} value={opt.name}>
                              {opt.name}
                            </option>
                          ))}
                          <option value="__CUSTOM__">Nhập tên tài khoản khác...</option>
                        </select>
                        {!companyBankOptions.some((o) => o.name === fundingAccountName) && (
                          <input
                            type="text"
                            value={fundingAccountName}
                            onChange={(e) => setFundingAccountName(e.target.value)}
                            placeholder="VD: BIDV Công ty"
                            className="mt-1 w-full text-xs rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-2 py-1"
                          />
                        )}
                      </div>
                      <div>
                        <label className="text-[11px] text-slate-500 block mb-0.5">
                          Số tài khoản (tùy chọn)
                        </label>
                        <input
                          type="text"
                          value={fundingAccountNumber}
                          onChange={(e) => setFundingAccountNumber(e.target.value)}
                          placeholder="007100..."
                          className="w-full text-xs rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-2 py-1.5 font-mono"
                        />
                      </div>
                    </div>
                  ) : (
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                      <div>
                        <label className="text-[11px] text-slate-500 block mb-0.5">
                          Họ tên cá nhân đã xuất tiền *
                        </label>
                        <input
                          type="text"
                          value={payerPersonName}
                          onChange={(e) => setPayerPersonName(e.target.value)}
                          placeholder="VD: Nguyễn Văn A (OPS)"
                          className="w-full text-xs rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-2 py-1.5"
                        />
                      </div>
                      <div>
                        <label className="text-[11px] text-slate-500 block mb-0.5">
                          TK cá nhân nhận hoàn lại
                        </label>
                        <input
                          type="text"
                          value={personalBankInfo}
                          onChange={(e) => setPersonalBankInfo(e.target.value)}
                          placeholder="TPBank 0123456 - Nguyễn Văn A"
                          className="w-full text-xs rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-2 py-1.5"
                        />
                      </div>
                    </div>
                  )}
                </div>
              </div>

              {/* Row 2: Details & Amounts */}
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
                <div className="sm:col-span-2">
                  <label className="text-[11px] font-semibold text-slate-600 dark:text-slate-300 block mb-1">
                    Nội dung chi phí *
                  </label>
                  <input
                    type="text"
                    required
                    value={title}
                    onChange={(e) => setTitle(e.target.value)}
                    placeholder="VD: Phí nâng hạ cont, tiếp khách, lệ phí hải quan..."
                    className="w-full text-xs rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-2.5 py-1.5"
                  />
                </div>

                <div>
                  <label className="text-[11px] font-semibold text-slate-600 dark:text-slate-300 block mb-1">
                    Nhóm chi phí
                  </label>
                  <select
                    value={category}
                    onChange={(e) => setCategory(e.target.value as DisbursementCategory)}
                    className="w-full text-xs rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-2.5 py-1.5"
                  >
                    {Object.entries(DISBURSEMENT_CATEGORY_LABELS).map(([k, lbl]) => (
                      <option key={k} value={k}>
                        {lbl.vi}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="text-[11px] font-semibold text-slate-600 dark:text-slate-300 block mb-1">
                    Ngày chi tiền
                  </label>
                  <input
                    type="date"
                    value={disbursementDate}
                    onChange={(e) => setDisbursementDate(e.target.value)}
                    className="w-full text-xs rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-2.5 py-1.5"
                  />
                </div>

                <div>
                  <label className="text-[11px] font-semibold text-slate-600 dark:text-slate-300 block mb-1">
                    Đơn giá ({currency}) *
                  </label>
                  <input
                    type="number"
                    min={0}
                    step="any"
                    required
                    value={unitPrice}
                    onChange={(e) => setUnitPrice(Number(e.target.value))}
                    className="w-full text-xs rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-2.5 py-1.5 font-mono"
                  />
                </div>

                <div className="grid grid-cols-3 gap-1.5">
                  <div>
                    <label className="text-[11px] font-semibold text-slate-600 dark:text-slate-300 block mb-1">
                      SL
                    </label>
                    <input
                      type="number"
                      min={1}
                      step="any"
                      value={quantity}
                      onChange={(e) => setQuantity(Number(e.target.value))}
                      className="w-full text-xs rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-2 py-1.5 font-mono"
                    />
                  </div>
                  <div>
                    <label className="text-[11px] font-semibold text-slate-600 dark:text-slate-300 block mb-1">
                      Tiền tệ
                    </label>
                    <select
                      value={currency}
                      onChange={(e) => setCurrency(e.target.value as 'VND' | 'USD')}
                      className="w-full text-xs rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-1.5 py-1.5"
                    >
                      <option value="VND">VND</option>
                      <option value="USD">USD</option>
                    </select>
                  </div>
                  <div>
                    <label className="text-[11px] font-semibold text-slate-600 dark:text-slate-300 block mb-1">
                      VAT %
                    </label>
                    <select
                      value={vatRate}
                      onChange={(e) => setVatRate(Number(e.target.value))}
                      className="w-full text-xs rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-1.5 py-1.5"
                    >
                      <option value={0}>0%</option>
                      <option value={5}>5%</option>
                      <option value={8}>8%</option>
                      <option value={10}>10%</option>
                    </select>
                  </div>
                </div>

                <div>
                  <label className="text-[11px] font-semibold text-slate-600 dark:text-slate-300 block mb-1">
                    Chứng từ thuế / Hóa đơn
                  </label>
                  <select
                    value={invoiceDocType}
                    onChange={(e) => setInvoiceDocType(e.target.value as ExpenseInvoiceDocType)}
                    className="w-full text-xs rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-2.5 py-1.5"
                  >
                    <option value="VAT_INVOICE">Có hóa đơn VAT đầu vào</option>
                    <option value="NON_VAT_RECEIPT">Biên lai / Phiếu thu (Non-VAT)</option>
                    <option value="NO_RECEIPT">Không có chứng từ</option>
                  </select>
                </div>

                <div>
                  <label className="text-[11px] font-semibold text-slate-600 dark:text-slate-300 block mb-1">
                    Số Hóa đơn / Biên lai / UNC
                  </label>
                  <input
                    type="text"
                    value={receiptRef}
                    onChange={(e) => setReceiptRef(e.target.value)}
                    placeholder="Số HĐ / Mã GD"
                    className="w-full text-xs rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-2.5 py-1.5"
                  />
                </div>

                <div>
                  <label className="text-[11px] font-semibold text-slate-600 dark:text-slate-300 block mb-1">
                    Đơn vị nhận tiền
                  </label>
                  <input
                    type="text"
                    value={payeeName}
                    onChange={(e) => setPayeeName(e.target.value)}
                    placeholder="Cảng, Hải quan, NCC..."
                    className="w-full text-xs rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-2.5 py-1.5"
                  />
                </div>

                {fundingSource === 'PERSONAL_ACCOUNT' && (
                  <div>
                    <label className="text-[11px] font-semibold text-slate-600 dark:text-slate-300 block mb-1">
                      Trạng thái hoàn ứng Cá nhân
                    </label>
                    <select
                      value={reimbursementStatus}
                      onChange={(e) =>
                        setReimbursementStatus(e.target.value as PersonalReimbursementStatus)
                      }
                      className="w-full text-xs rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-2.5 py-1.5"
                    >
                      <option value="PENDING_REIMBURSE">Chờ Công ty hoàn ứng</option>
                      <option value="REIMBURSED">Công ty đã hoàn trả</option>
                      <option value="OFFSET_ADVANCE">Đã cấn trừ tạm ứng</option>
                    </select>
                  </div>
                )}

                <div className="sm:col-span-2">
                  <label className="text-[11px] font-semibold text-slate-600 dark:text-slate-300 block mb-1">
                    Ghi chú kế toán / Vận hành
                  </label>
                  <input
                    type="text"
                    value={notes}
                    onChange={(e) => setNotes(e.target.value)}
                    placeholder="Ghi chú thêm..."
                    className="w-full text-xs rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-2.5 py-1.5"
                  />
                </div>
              </div>

              {/* Footer Row */}
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pt-2 border-t border-slate-100 dark:border-slate-800">
                <div className="flex items-center gap-4 flex-wrap">
                  {expenseScope === 'SHIPMENT' && (
                    <label className="inline-flex items-center gap-2 text-xs text-slate-700 dark:text-slate-300 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={isReimbursable}
                        onChange={(e) => setIsReimbursable(e.target.checked)}
                        className="rounded border-slate-300"
                      />
                      <span>Khoản chi hộ thu lại từ Khách hàng (xuất Debit Note)</span>
                    </label>
                  )}
                  <span className="text-xs font-mono font-bold text-slate-900 dark:text-slate-100">
                    Thành tiền sau VAT:{' '}
                    {calculatedFormPreview.total.toLocaleString('vi-VN')} {currency}{' '}
                    {currency === 'USD' &&
                      `(${calculatedFormPreview.vndEq.toLocaleString('vi-VN')} đ)`}
                  </span>
                </div>

                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => setIsFormOpen(false)}
                    className="px-3 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 text-xs font-semibold text-slate-600 dark:text-slate-300 cursor-pointer"
                  >
                    Hủy
                  </button>
                  <button
                    type="submit"
                    className="px-4 py-1.5 rounded-lg bg-blue-600 hover:bg-blue-700 text-white text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer"
                  >
                    <Check className="w-3.5 h-3.5" />
                    <span>{editingId ? 'Lưu Cập Nhật' : 'Lưu Khoản Chi'}</span>
                  </button>
                </div>
              </div>
            </form>
          )}

          {/* TAB 1: UNIFIED LEDGER */}
          {activeTab === 'ledger' && (
            <div className="bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800 overflow-hidden">
              <div className="px-4 py-3 border-b border-slate-100 dark:border-slate-800 flex items-center justify-between gap-2 flex-wrap">
                <div className="text-xs font-bold text-slate-800 dark:text-slate-100 flex items-center gap-2">
                  <FileText className="w-4 h-4 text-blue-600" />
                  <span>
                    Bảng Kê Chi Phí Chi Tiết ({filteredRecords.length} khoản • Kỳ: {periodInfo.label})
                  </span>
                </div>
                <span className="text-[11px] text-slate-500 dark:text-slate-400">
                  Đồng bộ thời gian thực giữa Chi hộ lô hàng & Chi chung Công ty
                </span>
              </div>

              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs">
                  <thead className="bg-slate-50 dark:bg-slate-800/70 text-[11px] font-bold uppercase text-slate-500 dark:text-slate-400 border-b border-slate-200 dark:border-slate-800">
                    <tr>
                      <th className="py-2.5 px-3">Ngày chi</th>
                      <th className="py-2.5 px-3">Phạm vi / Số lô</th>
                      <th className="py-2.5 px-3">Nội dung & NCC</th>
                      <th className="py-2.5 px-3">Nguồn tiền & Tài khoản</th>
                      <th className="py-2.5 px-3">Chứng từ VAT</th>
                      <th className="py-2.5 px-3 text-right">Số tiền (VND)</th>
                      <th className="py-2.5 px-3 text-center">Hoàn ứng Cá nhân</th>
                      <th className="py-2.5 px-3 text-center">Thu hồi Khách</th>
                      <th className="py-2.5 px-3 text-right">Thao tác</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                    {filteredRecords.length === 0 ? (
                      <tr>
                        <td colSpan={9} className="py-10 text-center text-slate-400 text-xs">
                          Chưa có khoản chi nào khớp bộ lọc. Nhấn “Ghi Khoản Chi Mới” để thêm.
                        </td>
                      </tr>
                    ) : (
                      filteredRecords.map((r) => {
                        const source = resolveFundingSource(r);
                        const docType = resolveInvoiceDocType(r);
                        const reimbStatus = resolveReimbursementStatus(r);
                        const isGeneral =
                          r.expenseScope === 'GENERAL_OVERHEAD' ||
                          r.shipmentId === GENERAL_EXPENSE_SHIPMENT_ID;
                        const statusMeta = DISBURSEMENT_STATUS_META[r.status];

                        return (
                          <tr
                            key={r.id}
                            className="hover:bg-slate-50/80 dark:hover:bg-slate-800/40 transition-colors"
                          >
                            <td className="py-2.5 px-3 font-mono text-[11px] text-slate-600 dark:text-slate-400 whitespace-nowrap">
                              {r.disbursementDate || r.createdAt.slice(0, 10)}
                            </td>

                            <td className="py-2.5 px-3">
                              {isGeneral ? (
                                <span className="inline-flex items-center px-2 py-0.5 rounded bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300 text-[10px] font-bold">
                                  CHI CHUNG CTY
                                </span>
                              ) : (
                                <button
                                  type="button"
                                  onClick={() => onOpenShipment && onOpenShipment(r.shipmentId)}
                                  className="text-left group cursor-pointer"
                                >
                                  <div className="font-mono font-bold text-blue-700 dark:text-blue-400 group-hover:underline">
                                    {r.shipmentNumber}
                                  </div>
                                  <div className="text-[10px] text-slate-500 truncate max-w-[140px]">
                                    {r.customerName}
                                  </div>
                                </button>
                              )}
                            </td>

                            <td className="py-2.5 px-3 max-w-[230px]">
                              <div className="font-semibold text-slate-900 dark:text-slate-100 truncate">
                                {r.title}
                              </div>
                              <div className="text-[10px] text-slate-500 dark:text-slate-400 truncate">
                                {r.payeeName || '—'}
                                {r.receiptRef ? ` • CT: ${r.receiptRef}` : ''}
                              </div>
                            </td>

                            <td className="py-2.5 px-3">
                              <span
                                className={`inline-flex items-center gap-1 px-2 py-0.5 rounded border text-[10px] font-bold ${FUNDING_SOURCE_META[source].badgeClass}`}
                              >
                                {source === 'COMPANY_ACCOUNT' ? (
                                  <Building2 className="w-3 h-3" />
                                ) : (
                                  <User className="w-3 h-3" />
                                )}
                                {FUNDING_SOURCE_META[source].shortVi}
                              </span>
                              <div className="text-[11px] text-slate-600 dark:text-slate-400 mt-0.5 truncate max-w-[175px]">
                                {source === 'COMPANY_ACCOUNT'
                                  ? r.fundingAccountName || 'Tài khoản Công ty'
                                  : r.payerPersonName || r.advancedBy || 'Cá nhân'}
                              </div>
                            </td>

                            <td className="py-2.5 px-3">
                              <span
                                className={`inline-flex items-center px-2 py-0.5 rounded border text-[10px] font-semibold ${INVOICE_DOC_TYPE_META[docType].badgeClass}`}
                              >
                                {INVOICE_DOC_TYPE_META[docType].shortVi}
                              </span>
                            </td>

                            <td className="py-2.5 px-3 text-right font-mono tabular-nums whitespace-nowrap">
                              <div className="font-bold text-slate-900 dark:text-slate-100">
                                {Math.round(r.totalVndEquivalent).toLocaleString('vi-VN')} đ
                              </div>
                              {r.currency === 'USD' && (
                                <div className="text-[10px] text-slate-500">
                                  ${r.totalAmount.toLocaleString()}
                                </div>
                              )}
                            </td>

                            <td className="py-2.5 px-3 text-center">
                              <span
                                className={`inline-flex items-center px-2 py-0.5 rounded border text-[10px] font-semibold ${REIMBURSEMENT_STATUS_META[reimbStatus].badgeClass}`}
                              >
                                {reimbStatus === 'NOT_APPLICABLE'
                                  ? 'TK Cty trực tiếp'
                                  : REIMBURSEMENT_STATUS_META[reimbStatus].vi}
                              </span>
                              {r.reimbursementRef && (
                                <div className="text-[10px] text-slate-500 font-mono mt-0.5">
                                  {r.reimbursementRef}
                                </div>
                              )}
                            </td>

                            <td className="py-2.5 px-3 text-center">
                              {isGeneral ? (
                                <span className="text-[10px] text-slate-400">Vận hành Cty</span>
                              ) : (
                                <span
                                  className={`inline-flex items-center px-2 py-0.5 rounded border text-[10px] font-semibold ${statusMeta.badgeClass}`}
                                >
                                  {statusMeta.vi}
                                </span>
                              )}
                            </td>

                            <td className="py-2.5 px-3 text-right whitespace-nowrap">
                              <div className="inline-flex items-center gap-1">
                                {source === 'PERSONAL_ACCOUNT' &&
                                  reimbStatus === 'PENDING_REIMBURSE' && (
                                    <button
                                      type="button"
                                      onClick={() => {
                                        setSelectedPendingIds([r.id]);
                                        setActiveTab('reimbursement');
                                      }}
                                      className="px-2 py-1 rounded bg-violet-600 hover:bg-violet-700 text-white text-[10px] font-semibold cursor-pointer"
                                      title="Chuyển sang duyệt hoàn ứng"
                                    >
                                      Hoàn tiền
                                    </button>
                                  )}
                                <button
                                  type="button"
                                  onClick={() => handleEditRecord(r)}
                                  className="p-1 rounded hover:bg-slate-100 dark:hover:bg-slate-800 text-slate-500 hover:text-blue-600 cursor-pointer"
                                  title="Chỉnh sửa"
                                >
                                  <Edit3 className="w-3.5 h-3.5" />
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
                                      setDataVersion((v) => v + 1);
                                      setFeedbackBanner({
                                        type: 'success',
                                        text: `Đã xóa mềm khoản chi "${r.title}".`,
                                      });
                                    }}
                                    className="px-2 py-0.5 rounded bg-rose-600 text-white text-[10px] font-bold cursor-pointer"
                                  >
                                    Xác nhận xóa
                                  </button>
                                ) : (
                                  <button
                                    type="button"
                                    onClick={() => setConfirmDeleteId(r.id)}
                                    className="p-1 rounded hover:bg-rose-50 dark:hover:bg-rose-950/40 text-slate-400 hover:text-rose-600 cursor-pointer"
                                    title="Xóa"
                                  >
                                    <Trash2 className="w-3.5 h-3.5" />
                                  </button>
                                )}
                              </div>
                            </td>
                          </tr>
                        );
                      })
                    )}
                  </tbody>
                </table>
              </div>
            </div>
          )}

          {/* TAB 2: PERSONAL REIMBURSEMENT QUEUE */}
          {activeTab === 'reimbursement' && (
            <div className="space-y-4">
              {/* Batch Reimbursement Drawer */}
              {selectedPendingIds.length > 0 && (
                <div className="p-4 rounded-xl bg-violet-50 dark:bg-violet-950/40 border border-violet-300 dark:border-violet-800 flex flex-col lg:flex-row lg:items-end justify-between gap-3">
                  <div className="space-y-1">
                    <div className="text-xs font-bold text-violet-900 dark:text-violet-200 flex items-center gap-2">
                      <CheckCircle2 className="w-4 h-4 text-violet-600" />
                      <span>
                        Đang chọn {selectedPendingIds.length} khoản hoàn ứng cá nhân • Tổng tiền:{' '}
                        <span className="font-mono text-sm">
                          {Math.round(selectedPendingTotalVnd).toLocaleString('vi-VN')} ₫
                        </span>
                      </span>
                    </div>
                    <p className="text-[11px] text-violet-700 dark:text-violet-300">
                      Chọn tài khoản Công ty xuất tiền trả lại cá nhân và nhập mã UNC / Phiếu chi
                    </p>
                  </div>

                  <div className="flex flex-wrap items-end gap-2">
                    <div>
                      <label className="text-[10px] font-semibold text-violet-800 dark:text-violet-300 block mb-0.5">
                        Hình thức
                      </label>
                      <select
                        value={batchMode}
                        onChange={(e) => setBatchMode(e.target.value as any)}
                        className="text-xs rounded-lg border border-violet-300 dark:border-violet-700 bg-white dark:bg-slate-900 px-2 py-1.5"
                      >
                        <option value="REIMBURSED">Chuyển khoản / Tiền mặt hoàn trả</option>
                        <option value="OFFSET_ADVANCE">Cấn trừ vào tạm ứng nhân viên</option>
                      </select>
                    </div>

                    <div>
                      <label className="text-[10px] font-semibold text-violet-800 dark:text-violet-300 block mb-0.5">
                        Chi hoàn từ TK Công ty
                      </label>
                      <select
                        value={batchFromAccount}
                        onChange={(e) => setBatchFromAccount(e.target.value)}
                        className="text-xs rounded-lg border border-violet-300 dark:border-violet-700 bg-white dark:bg-slate-900 px-2 py-1.5"
                      >
                        {companyBankOptions.map((opt) => (
                          <option key={opt.name} value={opt.name}>
                            {opt.name}
                          </option>
                        ))}
                      </select>
                    </div>

                    <div>
                      <label className="text-[10px] font-semibold text-violet-800 dark:text-violet-300 block mb-0.5">
                        Ngày hoàn
                      </label>
                      <input
                        type="date"
                        value={batchDate}
                        onChange={(e) => setBatchDate(e.target.value)}
                        className="text-xs rounded-lg border border-violet-300 dark:border-violet-700 bg-white dark:bg-slate-900 px-2 py-1.5"
                      />
                    </div>

                    <div>
                      <label className="text-[10px] font-semibold text-violet-800 dark:text-violet-300 block mb-0.5">
                        Mã UNC / Số phiếu chi
                      </label>
                      <input
                        type="text"
                        value={batchRef}
                        onChange={(e) => setBatchRef(e.target.value)}
                        placeholder="VD: UNC-2026-088"
                        className="text-xs rounded-lg border border-violet-300 dark:border-violet-700 bg-white dark:bg-slate-900 px-2.5 py-1.5"
                      />
                    </div>

                    <button
                      type="button"
                      onClick={handleBatchReimburse}
                      className="px-3.5 py-1.5 rounded-lg bg-violet-700 hover:bg-violet-800 text-white text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer"
                    >
                      <Check className="w-3.5 h-3.5" />
                      <span>Xác Nhận Hoàn Tiền Hàng Loạt</span>
                    </button>
                  </div>
                </div>
              )}

              {reimbursementQueue.length === 0 ? (
                <div className="p-10 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 text-center text-xs text-slate-400">
                  Không có khoản chi nào từ Tài khoản Cá nhân trong bộ lọc hiện tại.
                </div>
              ) : (
                reimbursementQueue.map((group) => {
                  const pendingIds = group.items
                    .filter((it) => resolveReimbursementStatus(it) === 'PENDING_REIMBURSE')
                    .map((it) => it.id);
                  const allChecked =
                    pendingIds.length > 0 &&
                    pendingIds.every((id) => selectedPendingIds.includes(id));

                  return (
                    <div
                      key={group.payerName}
                      className="rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 overflow-hidden"
                    >
                      {/* Person Card Header */}
                      <div className="px-4 py-3 bg-slate-50 dark:bg-slate-800/60 border-b border-slate-200 dark:border-slate-800 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                        <div className="flex items-center gap-3">
                          <div className="w-9 h-9 rounded-lg bg-violet-100 dark:bg-violet-950/60 text-violet-700 dark:text-violet-300 flex items-center justify-center shrink-0">
                            <User className="w-4.5 h-4.5" />
                          </div>
                          <div>
                            <div className="text-sm font-bold text-slate-900 dark:text-slate-100 flex items-center gap-2 flex-wrap">
                              <span>{group.payerName}</span>
                              {group.pendingCount > 0 ? (
                                <span className="px-2 py-0.5 rounded bg-rose-100 dark:bg-rose-950 text-rose-700 dark:text-rose-300 text-[10px] font-bold">
                                  Chờ hoàn: {group.pendingVnd.toLocaleString('vi-VN')} đ ({group.pendingCount} khoản)
                                </span>
                              ) : (
                                <span className="px-2 py-0.5 rounded bg-emerald-100 dark:bg-emerald-950 text-emerald-700 dark:text-emerald-300 text-[10px] font-bold">
                                  Đã hoàn tất 100%
                                </span>
                              )}
                            </div>
                            <div className="text-[11px] text-slate-500 dark:text-slate-400 font-mono">
                              TK nhận hoàn: {group.personalBankInfo || 'Chưa lưu số TK cá nhân'} • Tổng chi:{' '}
                              {group.totalSpentVnd.toLocaleString('vi-VN')} đ
                            </div>
                          </div>
                        </div>

                        <div className="flex items-center gap-2 flex-wrap">
                          {pendingIds.length > 0 && (
                            <button
                              type="button"
                              onClick={() => handleSelectAllForPerson(group.items)}
                              className={`px-2.5 py-1.5 rounded-lg text-xs font-semibold border transition cursor-pointer ${
                                allChecked
                                  ? 'bg-violet-700 text-white border-violet-700'
                                  : 'bg-white dark:bg-slate-900 text-violet-700 dark:text-violet-300 border-violet-300 dark:border-violet-800 hover:bg-violet-50'
                              }`}
                            >
                              {allChecked
                                ? `Bỏ chọn (${pendingIds.length})`
                                : `Chọn tất cả chờ hoàn (${pendingIds.length})`}
                            </button>
                          )}

                          <button
                            type="button"
                            disabled={isExporting}
                            onClick={() => handleExportPdfForPerson(group)}
                            className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg bg-slate-900 dark:bg-slate-800 hover:bg-slate-800 text-white text-xs font-semibold cursor-pointer"
                          >
                            <Download className="w-3.5 h-3.5" />
                            <span>Xuất Đề Nghị PDF</span>
                          </button>

                          <button
                            type="button"
                            disabled={isExporting}
                            onClick={() =>
                              handleExportExcel(
                                group.items,
                                'PERSONAL_REIMBURSEMENT',
                                `Bảng Kê Hoàn Ứng Cá Nhân - ${group.payerName} (${periodInfo.label})`,
                                `HoanUng_${group.payerName.replace(/\s+/g, '_')}`
                              )
                            }
                            className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-200 text-xs font-semibold cursor-pointer"
                          >
                            <FileSpreadsheet className="w-3.5 h-3.5 text-emerald-600" />
                            <span>Excel</span>
                          </button>
                        </div>
                      </div>

                      {/* Person Items Table */}
                      <div className="overflow-x-auto">
                        <table className="w-full text-left text-xs">
                          <thead className="bg-slate-50/70 dark:bg-slate-900 text-[10px] font-bold uppercase text-slate-500 border-b border-slate-100 dark:border-slate-800">
                            <tr>
                              <th className="py-2 px-3 w-8 text-center">Chọn</th>
                              <th className="py-2 px-3">Ngày chi</th>
                              <th className="py-2 px-3">Lô hàng / Phạm vi</th>
                              <th className="py-2 px-3">Nội dung chi</th>
                              <th className="py-2 px-3">VAT</th>
                              <th className="py-2 px-3 text-right">Số tiền (VND)</th>
                              <th className="py-2 px-3 text-center">Trạng thái hoàn ứng</th>
                              <th className="py-2 px-3">Thông tin UNC / Ngày hoàn</th>
                            </tr>
                          </thead>
                          <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                            {group.items.map((item) => {
                              const reimb = resolveReimbursementStatus(item);
                              const isPending = reimb === 'PENDING_REIMBURSE';
                              const docType = resolveInvoiceDocType(item);
                              return (
                                <tr
                                  key={item.id}
                                  className="hover:bg-slate-50 dark:hover:bg-slate-800/40"
                                >
                                  <td className="py-2 px-3 text-center">
                                    {isPending ? (
                                      <input
                                        type="checkbox"
                                        checked={selectedPendingIds.includes(item.id)}
                                        onChange={() => handleToggleSelectPending(item.id)}
                                        className="rounded border-slate-300"
                                      />
                                    ) : (
                                      <CheckCircle2 className="w-3.5 h-3.5 text-emerald-500 mx-auto" />
                                    )}
                                  </td>
                                  <td className="py-2 px-3 font-mono text-[11px]">
                                    {item.disbursementDate}
                                  </td>
                                  <td className="py-2 px-3 font-mono text-[11px] font-semibold text-blue-700 dark:text-blue-400">
                                    {item.shipmentId === GENERAL_EXPENSE_SHIPMENT_ID
                                      ? 'CHI CHUNG CTY'
                                      : item.shipmentNumber}
                                  </td>
                                  <td className="py-2 px-3">
                                    <div className="font-semibold text-slate-900 dark:text-slate-100">
                                      {item.title}
                                    </div>
                                    <div className="text-[10px] text-slate-500">
                                      {item.payeeName}
                                      {item.receiptRef ? ` • CT: ${item.receiptRef}` : ''}
                                    </div>
                                  </td>
                                  <td className="py-2 px-3">
                                    <span
                                      className={`px-1.5 py-0.5 rounded border text-[10px] font-semibold ${INVOICE_DOC_TYPE_META[docType].badgeClass}`}
                                    >
                                      {INVOICE_DOC_TYPE_META[docType].shortVi}
                                    </span>
                                  </td>
                                  <td className="py-2 px-3 text-right font-mono font-bold tabular-nums">
                                    {Math.round(item.totalVndEquivalent).toLocaleString('vi-VN')} đ
                                  </td>
                                  <td className="py-2 px-3 text-center">
                                    <span
                                      className={`px-2 py-0.5 rounded border text-[10px] font-semibold ${REIMBURSEMENT_STATUS_META[reimb].badgeClass}`}
                                    >
                                      {REIMBURSEMENT_STATUS_META[reimb].vi}
                                    </span>
                                  </td>
                                  <td className="py-2 px-3 text-[11px] text-slate-600 dark:text-slate-400 font-mono">
                                    {item.reimbursedAt
                                      ? `${item.reimbursedAt}${
                                          item.reimbursementRef ? ` • ${item.reimbursementRef}` : ''
                                        }${
                                          item.reimbursedFromAccount
                                            ? ` (${item.reimbursedFromAccount})`
                                            : ''
                                        }`
                                      : '—'}
                                  </td>
                                </tr>
                              );
                            })}
                          </tbody>
                        </table>
                      </div>
                    </div>
                  );
                })
              )}
            </div>
          )}

          {/* TAB 3: COMPANY ACCOUNTS RECONCILIATION */}
          {activeTab === 'company_accounts' && (
            <div className="space-y-4">
              <div className="flex items-center justify-between gap-3 flex-wrap">
                <div className="text-xs text-slate-600 dark:text-slate-400">
                  Tổng hợp chi tiêu theo từng tài khoản ngân hàng Công ty & Quỹ tiền mặt để đối chiếu sao kê
                </div>
                <button
                  type="button"
                  disabled={isExporting || visibleCompanyAccountItems.length === 0}
                  onClick={() =>
                    handleExportExcel(
                      visibleCompanyAccountItems,
                      'COMPANY_ACCOUNT',
                      `Sổ Đối Soát Chi Phí Tài Khoản Công Ty (${periodInfo.label})`,
                      'DoiSoat_TaiKhoanCongTy'
                    )
                  }
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-sky-700 hover:bg-sky-800 text-white text-xs font-semibold cursor-pointer disabled:opacity-50"
                >
                  <FileSpreadsheet className="w-3.5 h-3.5" />
                  <span>Xuất Sổ Tài Khoản Công Ty (Excel)</span>
                </button>
              </div>

              {companyAccountGroups.length === 0 ? (
                <div className="p-10 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 text-center text-xs text-slate-400">
                  Chưa có giao dịch chi từ Tài khoản Công ty trong bộ lọc hiện tại.
                </div>
              ) : (
                <>
                  <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
                    {companyAccountGroups.map((g) => {
                      const isSelected =
                        selectedCompanyAccountFilter.toLowerCase() ===
                        g.accountName.toLowerCase();
                      return (
                        <div
                          key={g.accountName}
                          onClick={() =>
                            setSelectedCompanyAccountFilter(isSelected ? 'ALL' : g.accountName)
                          }
                          className={`p-4 rounded-xl border cursor-pointer transition ${
                            isSelected
                              ? 'bg-sky-50 dark:bg-sky-950/40 border-sky-400 ring-1 ring-sky-400'
                              : 'bg-white dark:bg-slate-900 border-slate-200 dark:border-slate-800 hover:border-sky-300'
                          }`}
                        >
                          <div className="flex items-start justify-between gap-2">
                            <div>
                              <div className="text-xs font-bold text-slate-900 dark:text-slate-100">
                                {g.accountName}
                              </div>
                              <div className="text-[11px] text-slate-500 font-mono">
                                {g.accountNumber || 'Chưa gắn STK'} • {g.itemCount} bút toán
                              </div>
                            </div>
                            <Landmark className="w-4 h-4 text-sky-600 shrink-0" />
                          </div>

                          <div className="mt-2.5 text-lg font-bold font-mono tabular-nums text-sky-800 dark:text-sky-300">
                            {g.totalSpentVnd.toLocaleString('vi-VN')} ₫
                          </div>

                          <div className="mt-2 pt-2 border-t border-slate-100 dark:border-slate-800 flex items-center justify-between text-[11px] font-mono tabular-nums">
                            <span className="text-emerald-700 dark:text-emerald-400">
                              Có HĐ VAT: {g.vatInvoiceVnd.toLocaleString('vi-VN')} đ
                            </span>
                            <span className="text-slate-500">
                              Non-VAT: {g.nonVatVnd.toLocaleString('vi-VN')} đ
                            </span>
                          </div>
                        </div>
                      );
                    })}
                  </div>

                  {/* Filtered Company Account Ledger */}
                  <div className="bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800 overflow-hidden">
                    <div className="px-4 py-2.5 border-b border-slate-100 dark:border-slate-800 flex items-center justify-between text-xs font-bold text-slate-800 dark:text-slate-100">
                      <span>
                        Sao Kê Chi Tiết:{' '}
                        {selectedCompanyAccountFilter === 'ALL'
                          ? 'Tất cả Tài khoản Công ty'
                          : selectedCompanyAccountFilter}{' '}
                        ({visibleCompanyAccountItems.length} dòng)
                      </span>
                      {selectedCompanyAccountFilter !== 'ALL' && (
                        <button
                          type="button"
                          onClick={() => setSelectedCompanyAccountFilter('ALL')}
                          className="text-[11px] text-blue-600 hover:underline cursor-pointer"
                        >
                          Xem tất cả tài khoản
                        </button>
                      )}
                    </div>

                    <div className="overflow-x-auto">
                      <table className="w-full text-left text-xs">
                        <thead className="bg-slate-50 dark:bg-slate-800/70 text-[10px] font-bold uppercase text-slate-500 border-b border-slate-200 dark:border-slate-800">
                          <tr>
                            <th className="py-2 px-3">Ngày chi</th>
                            <th className="py-2 px-3">Tài khoản Công ty</th>
                            <th className="py-2 px-3">Lô hàng / Chi chung</th>
                            <th className="py-2 px-3">Nội dung & Đơn vị nhận</th>
                            <th className="py-2 px-3">Loại chứng từ VAT</th>
                            <th className="py-2 px-3 text-right">Số tiền (VND)</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                          {visibleCompanyAccountItems.map((r) => {
                            const docType = resolveInvoiceDocType(r);
                            return (
                              <tr
                                key={r.id}
                                className="hover:bg-slate-50 dark:hover:bg-slate-800/40"
                              >
                                <td className="py-2 px-3 font-mono text-[11px]">
                                  {r.disbursementDate}
                                </td>
                                <td className="py-2 px-3 font-semibold text-sky-800 dark:text-sky-300">
                                  {r.fundingAccountName || 'Tài khoản Công ty'}
                                </td>
                                <td className="py-2 px-3 font-mono text-[11px]">
                                  {r.shipmentId === GENERAL_EXPENSE_SHIPMENT_ID
                                    ? 'CHI CHUNG CTY'
                                    : `${r.shipmentNumber} (${r.customerName})`}
                                </td>
                                <td className="py-2 px-3">
                                  <div className="font-semibold text-slate-900 dark:text-slate-100">
                                    {r.title}
                                  </div>
                                  <div className="text-[10px] text-slate-500">
                                    {r.payeeName}
                                    {r.receiptRef ? ` • CT: ${r.receiptRef}` : ''}
                                  </div>
                                </td>
                                <td className="py-2 px-3">
                                  <span
                                    className={`px-2 py-0.5 rounded border text-[10px] font-semibold ${INVOICE_DOC_TYPE_META[docType].badgeClass}`}
                                  >
                                    {INVOICE_DOC_TYPE_META[docType].shortVi}
                                  </span>
                                </td>
                                <td className="py-2 px-3 text-right font-mono font-bold tabular-nums">
                                  {Math.round(r.totalVndEquivalent).toLocaleString('vi-VN')} đ
                                </td>
                              </tr>
                            );
                          })}
                        </tbody>
                      </table>
                    </div>
                  </div>
                </>
              )}
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
