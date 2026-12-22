import React, { useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  ArrowUpRight,
  BookOpen,
  BookmarkCheck,
  Check,
  CheckCircle2,
  ChevronDown,
  ChevronRight,
  Download,
  Maximize2,
  Minimize2,
  PackageCheck,
  Plus,
  RotateCcw,
  Save,
  Search,
  SlidersHorizontal,
  Sparkles,
  Table2,
  X,
} from 'lucide-react';
import {
  ChargeLocation,
  Currency,
  IncotermCode,
  LineItem,
  QuoteData,
  SurchargeItem,
} from '../../types/logistics';
import {
  MASTER_TRANSPORT_MODE_OPTIONS,
  MasterFeeTab,
  MasterLogisticsFeeItem,
  MasterTransportMode,
  ModeIncotermFeePack,
  PassThroughFilter,
  PayerFilter,
  ResolvedOverrideResult,
} from '../../types/masterFeeLibrary';
import { MODE_INCOTERM_FEE_PACKS } from '../../data/modeIncotermFeePacks';
import {
  ALL_MASTER_FEE_BY_CODE,
  ALL_MASTER_FEE_GROUPS,
  ALL_MASTER_LOGISTICS_FEES,
  analyzeContextualFeeSuggestions,
  convertMasterFeeToLineItem,
  convertMasterFeeToSurchargeItem,
  detectDuplicateOrEquivalent,
  evaluatePackCompleteness,
  exportMasterFeeLibraryExcel,
  filterMasterFees,
  findBestPackForQuote,
  getAllOverridesForFee,
  resolveBestCompanyOverride,
  resolveIncotermPayer,
} from '../../services/feeLibrary/masterFeeLibraryService';

interface MasterFeeLibraryModalProps {
  isOpen: boolean;
  onClose: () => void;
  quote: QuoteData;
  companySurcharges: SurchargeItem[];
  onAddItemsToQuote: (items: LineItem[]) => void;
  onSaveSurchargesBatch: (items: SurchargeItem[]) => Promise<void> | void;
  onOpenExpenseHub?: () => void;
  activeLanguage?: 'vi' | 'en';
}

const ALL_INCOTERMS: IncotermCode[] = [
  'EXW',
  'FCA',
  'FOB',
  'CFR',
  'CIF',
  'CPT',
  'CIP',
  'DAP',
  'DPU',
  'DDP',
];

const LOCATION_LABELS: Record<ChargeLocation, string> = {
  POL: 'POL',
  FREIGHT: 'FREIGHT',
  POD: 'POD',
  OTHER: 'OTHER',
};

const MODE_SHORT_MAP = new Map(MASTER_TRANSPORT_MODE_OPTIONS.map((m) => [m.id, m.shortLabel]));

const formatFeePrice = (
  fee: MasterLogisticsFeeItem,
  resolved?: ResolvedOverrideResult
): string => {
  const override = resolved?.surcharge;
  const currency = override?.currency || fee.defaultCurrency;
  const amount = override
    ? currency === 'USD'
      ? override.priceUsd
      : override.priceVnd
    : currency === 'USD'
    ? fee.benchmarkUsd
    : fee.benchmarkVnd;

  if (!amount) return 'Theo thực tế';
  if (currency === 'USD') {
    return `$${amount.toLocaleString('en-US', {
      minimumFractionDigits: amount < 10 ? 2 : 0,
      maximumFractionDigits: 2,
    })}`;
  }
  return `${Math.round(amount).toLocaleString('vi-VN')} ₫`;
};

interface OverrideDraftState {
  fee: MasterLogisticsFeeItem;
  currency: Currency;
  priceUsd: string;
  priceVnd: string;
  vatRate: string;
  carrier: string;
  portCode: string;
  effectiveFrom: string;
  effectiveTo: string;
  notes: string;
}

export const MasterFeeLibraryModal: React.FC<MasterFeeLibraryModalProps> = ({
  isOpen,
  onClose,
  quote,
  companySurcharges,
  onAddItemsToQuote,
  onSaveSurchargesBatch,
  onOpenExpenseHub,
  activeLanguage = 'vi',
}) => {
  // All React hooks strictly BEFORE any conditional return
  const [isFullscreen, setIsFullscreen] = useState(true);
  const [activeTab, setActiveTab] = useState<MasterFeeTab>('ALL');
  const [searchTerm, setSearchTerm] = useState('');
  const [transportMode, setTransportMode] = useState<MasterTransportMode | 'ALL'>('ALL');
  const [locationFilter, setLocationFilter] = useState<ChargeLocation | 'ALL'>('ALL');
  const [payerFilter, setPayerFilter] = useState<PayerFilter>('ALL');
  const [passThroughFilter, setPassThroughFilter] = useState<PassThroughFilter>('ALL');
  const [packModeFilter, setPackModeFilter] = useState<MasterTransportMode | 'ALL'>('ALL');
  const [selectedIds, setSelectedIds] = useState<Set<string>>(new Set());
  const [expandedId, setExpandedId] = useState<string | null>(null);
  const [overrideDraft, setOverrideDraft] = useState<OverrideDraftState | null>(null);
  const [isExporting, setIsExporting] = useState(false);
  const [isSavingBatch, setIsSavingBatch] = useState(false);
  const [feedback, setFeedback] = useState<{
    type: 'success' | 'info' | 'error';
    text: string;
  } | null>(null);

  const activeIncoterm: IncotermCode = quote.terms?.incoterm || 'FOB';
  const activeCarrierHint = quote.shipment?.carrier || '';
  const activePortHint = `${quote.shipment?.pol || ''} ${quote.shipment?.pod || ''}`.trim();

  const existingQuoteCodes = useMemo(
    () => new Set((quote.items || []).map((i) => (i.code || '').trim().toUpperCase())),
    [quote.items]
  );

  const activePackCheck = useMemo(() => {
    const pack = findBestPackForQuote(quote);
    return evaluatePackCompleteness(pack, existingQuoteCodes);
  }, [quote, existingQuoteCodes]);

  const smartSuggestions = useMemo(
    () => analyzeContextualFeeSuggestions(quote, companySurcharges),
    [quote, companySurcharges]
  );

  const suggestionById = useMemo(
    () => new Map(smartSuggestions.map((s) => [s.fee.id, s])),
    [smartSuggestions]
  );

  const unappliedSuggestionCount = useMemo(
    () => smartSuggestions.filter((s) => !s.alreadyInQuote).length,
    [smartSuggestions]
  );

  const groupCounts = useMemo(() => {
    const counts: Record<string, number> = {};
    for (const fee of ALL_MASTER_LOGISTICS_FEES) {
      counts[fee.group] = (counts[fee.group] || 0) + 1;
    }
    return counts;
  }, []);

  const groupShortLabelMap = useMemo(
    () => new Map(ALL_MASTER_FEE_GROUPS.map((g) => [g.id, g.shortLabelVi])),
    []
  );

  const resolvedOverrideMap = useMemo(() => {
    const map = new Map<string, ResolvedOverrideResult>();
    for (const fee of ALL_MASTER_LOGISTICS_FEES) {
      const res = resolveBestCompanyOverride(
        fee.code,
        companySurcharges,
        activeCarrierHint,
        activePortHint
      );
      if (res) map.set(fee.id, res);
    }
    return map;
  }, [companySurcharges, activeCarrierHint, activePortHint]);

  const visibleFees = useMemo(() => {
    const baseList =
      activeTab === 'SMART_SUGGEST'
        ? smartSuggestions.map((s) => s.fee)
        : ALL_MASTER_LOGISTICS_FEES;

    return filterMasterFees(
      baseList,
      {
        search: searchTerm,
        tab: activeTab,
        transportMode,
        location: locationFilter,
        payerFilter,
        passThroughFilter,
      },
      activeIncoterm
    );
  }, [
    activeTab,
    smartSuggestions,
    searchTerm,
    transportMode,
    locationFilter,
    payerFilter,
    passThroughFilter,
    activeIncoterm,
  ]);

  const visiblePacks = useMemo(() => {
    return MODE_INCOTERM_FEE_PACKS.filter(
      (p) => packModeFilter === 'ALL' || p.mode === packModeFilter
    );
  }, [packModeFilter]);

  const activeModeFormulaHint = useMemo(() => {
    if (transportMode === 'ALL') return null;
    return MASTER_TRANSPORT_MODE_OPTIONS.find((m) => m.id === transportMode)?.formulaHintVi || null;
  }, [transportMode]);

  useEffect(() => {
    if (!isOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        if (overrideDraft) setOverrideDraft(null);
        else onClose();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [isOpen, onClose, overrideDraft]);

  useEffect(() => {
    if (!feedback) return;
    const timer = window.setTimeout(() => setFeedback(null), 5000);
    return () => window.clearTimeout(timer);
  }, [feedback]);

  if (!isOpen) return null;

  const isVi = activeLanguage === 'vi';
  const isTableView = activeTab !== 'PACKS' && activeTab !== 'INCOTERM_MATRIX';
  const hasActiveFilters =
    searchTerm.trim() !== '' ||
    transportMode !== 'ALL' ||
    locationFilter !== 'ALL' ||
    payerFilter !== 'ALL' ||
    passThroughFilter !== 'ALL';

  const resetFilters = () => {
    setSearchTerm('');
    setTransportMode('ALL');
    setLocationFilter('ALL');
    setPayerFilter('ALL');
    setPassThroughFilter('ALL');
  };

  const toggleSelect = (id: string) => {
    setSelectedIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  const allVisibleSelected =
    visibleFees.length > 0 && visibleFees.every((f) => selectedIds.has(f.id));

  const toggleSelectAllVisible = () => {
    setSelectedIds((prev) => {
      const next = new Set(prev);
      if (allVisibleSelected) visibleFees.forEach((f) => next.delete(f.id));
      else visibleFees.forEach((f) => next.add(f.id));
      return next;
    });
  };

  const buildLineItem = (fee: MasterLogisticsFeeItem) => {
    const resolved = resolvedOverrideMap.get(fee.id);
    return convertMasterFeeToLineItem(fee, quote, resolved?.surcharge, resolved?.matchScope);
  };

  const handleAddSingleToQuote = (fee: MasterLogisticsFeeItem) => {
    const dup = detectDuplicateOrEquivalent(fee, existingQuoteCodes);
    const item = buildLineItem(fee);
    onAddItemsToQuote([item]);
    if (dup) {
      setFeedback({
        type: 'info',
        text: isVi
          ? `Đã thêm [${fee.code}]. Lưu ý: ${dup.reasonVi}`
          : `Added [${fee.code}]. Note: similar code [${dup.matchedCode}] already exists.`,
      });
    } else {
      setFeedback({
        type: 'success',
        text: isVi
          ? `Đã thêm [${fee.code}] (${item.quantity} ${item.unit}) vào báo giá.`
          : `Added [${fee.code}] (${item.quantity} ${item.unit}) to quote.`,
      });
    }
  };

  const handleAddSelectedToQuote = () => {
    const selectedFees = ALL_MASTER_LOGISTICS_FEES.filter((f) => selectedIds.has(f.id));
    if (selectedFees.length === 0) return;

    const lineItems = selectedFees.map((f) => buildLineItem(f));
    const dupCount = selectedFees.filter((f) =>
      detectDuplicateOrEquivalent(f, existingQuoteCodes)
    ).length;

    onAddItemsToQuote(lineItems);
    setSelectedIds(new Set());
    setFeedback({
      type: dupCount > 0 ? 'info' : 'success',
      text: isVi
        ? `Đã thêm ${lineItems.length} mã phí vào báo giá${
            dupCount > 0 ? ` (${dupCount} mã cần kiểm tra trùng nhóm)` : ''
          }.`
        : `Added ${lineItems.length} fees to active quotation.`,
    });
  };

  const handleApplyPackFees = (pack: ModeIncotermFeePack, mode: 'MISSING_REQUIRED' | 'ALL_MISSING') => {
    const check = evaluatePackCompleteness(pack, existingQuoteCodes);
    const targets =
      mode === 'MISSING_REQUIRED'
        ? check.missingRequiredFees
        : [...check.missingRequiredFees, ...check.missingRecommendedFees];

    if (targets.length === 0) {
      setFeedback({
        type: 'info',
        text: isVi
          ? `Báo giá đã có đủ toàn bộ mã phí trong gói [${pack.labelVi}].`
          : `Active quote already covers all fees in [${pack.labelEn}].`,
      });
      return;
    }

    const lineItems = targets.map((f) => buildLineItem(f));
    onAddItemsToQuote(lineItems);
    setFeedback({
      type: 'success',
      text: isVi
        ? `Đã bổ sung ${lineItems.length} phí từ gói [${pack.labelVi}] vào báo giá.`
        : `Applied ${lineItems.length} fees from [${pack.labelEn}].`,
    });
  };

  const handleOpenOverrideEditor = (fee: MasterLogisticsFeeItem) => {
    const existing = resolvedOverrideMap.get(fee.id)?.surcharge;
    setOverrideDraft({
      fee,
      currency: existing?.currency || fee.defaultCurrency,
      priceUsd: String(existing ? existing.priceUsd : fee.benchmarkUsd),
      priceVnd: String(existing ? existing.priceVnd : fee.benchmarkVnd),
      vatRate: String(existing?.vatRate ?? fee.vatRate),
      carrier: existing?.carrier || activeCarrierHint || '',
      portCode: existing?.portCode || '',
      effectiveFrom: existing?.effectiveFrom || new Date().toISOString().slice(0, 10),
      effectiveTo: existing?.effectiveTo || '',
      notes: existing?.notes || '',
    });
  };

  const handleSaveOverrideDraft = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!overrideDraft) return;
    const { fee } = overrideDraft;

    // Match existing ID only if same carrier & port scope to allow multiple carrier/port variants cleanly
    const existingVariants = getAllOverridesForFee(fee.code, companySurcharges);
    const normCarrier = overrideDraft.carrier.trim().toLowerCase();
    const normPort = overrideDraft.portCode.trim().toUpperCase();
    const matchingVariant = existingVariants.find(
      (v) =>
        (v.carrier || '').trim().toLowerCase() === normCarrier &&
        (v.portCode || '').trim().toUpperCase() === normPort
    );

    const payload = convertMasterFeeToSurchargeItem(fee, {
      existingId: matchingVariant?.id,
      currency: overrideDraft.currency,
      priceUsd: Number(overrideDraft.priceUsd) || 0,
      priceVnd: Number(overrideDraft.priceVnd) || 0,
      vatRate: Number(overrideDraft.vatRate),
      carrier: overrideDraft.carrier,
      portCode: overrideDraft.portCode,
      effectiveFrom: overrideDraft.effectiveFrom,
      effectiveTo: overrideDraft.effectiveTo,
      notes: overrideDraft.notes,
    });

    setIsSavingBatch(true);
    try {
      await onSaveSurchargesBatch([payload]);
      setOverrideDraft(null);
      setFeedback({
        type: 'success',
        text: isVi
          ? `Đã lưu giá nội bộ [${fee.code}]${
              payload.carrier || payload.portCode
                ? ` (${[payload.carrier, payload.portCode].filter(Boolean).join(' · ')})`
                : ''
            }.`
          : `Saved company override for [${fee.code}].`,
      });
    } catch {
      setFeedback({
        type: 'error',
        text: isVi ? 'Không thể lưu giá nội bộ. Vui lòng thử lại.' : 'Failed to save override.',
      });
    } finally {
      setIsSavingBatch(false);
    }
  };

  const handleSaveSelectedToCatalog = async () => {
    const selectedFees = ALL_MASTER_LOGISTICS_FEES.filter((f) => selectedIds.has(f.id));
    if (selectedFees.length === 0) return;

    const payloads = selectedFees.map((fee) => {
      const existing = resolvedOverrideMap.get(fee.id)?.surcharge;
      return convertMasterFeeToSurchargeItem(fee, { existingId: existing?.id });
    });

    setIsSavingBatch(true);
    try {
      await onSaveSurchargesBatch(payloads);
      setSelectedIds(new Set());
      setFeedback({
        type: 'success',
        text: isVi
          ? `Đã đồng bộ ${payloads.length} mã phí vào Danh mục Phụ phí công ty.`
          : `Synced ${payloads.length} fees to company catalog.`,
      });
    } catch {
      setFeedback({
        type: 'error',
        text: isVi ? 'Lỗi khi đồng bộ danh mục phụ phí.' : 'Sync failed.',
      });
    } finally {
      setIsSavingBatch(false);
    }
  };

  const handleExportExcel = async () => {
    setIsExporting(true);
    try {
      await exportMasterFeeLibraryExcel(
        visibleFees,
        companySurcharges,
        activeIncoterm,
        activeCarrierHint,
        activePortHint
      );
      setFeedback({
        type: 'success',
        text: isVi
          ? `Đã xuất Excel ${visibleFees.length} mã phí song ngữ.`
          : `Exported ${visibleFees.length} bilingual fees to Excel.`,
      });
    } catch {
      setFeedback({
        type: 'error',
        text: isVi ? 'Không thể xuất file Excel.' : 'Export failed.',
      });
    } finally {
      setIsExporting(false);
    }
  };

  const activeRouteText = [quote.shipment?.pol, quote.shipment?.pod]
    .filter(Boolean)
    .join(' → ');

  return (
    <div
      className={
        isFullscreen
          ? 'fixed inset-0 z-50 flex flex-col w-screen h-screen bg-slate-950/80'
          : 'fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/75 backdrop-blur-xs'
      }
    >
      <div
        className={
          isFullscreen
            ? 'flex flex-col w-screen h-screen bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100 overflow-hidden'
            : 'flex flex-col w-full max-w-7xl h-[92vh] bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100 rounded-xl border border-slate-200 dark:border-slate-800 shadow-2xl overflow-hidden'
        }
      >
        {/* Top Bar Contract */}
        <header className="flex items-center justify-between gap-4 px-5 py-3 border-b border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-950 shrink-0">
          <div className="flex items-center gap-3 min-w-0">
            <div className="w-8 h-8 rounded-lg bg-slate-900 dark:bg-slate-100 text-white dark:text-slate-900 flex items-center justify-center shrink-0">
              <BookOpen className="w-4 h-4" />
            </div>
            <div className="min-w-0">
              <div className="flex items-center gap-2 text-[11px] font-medium text-slate-500 dark:text-slate-400">
                <span>{isVi ? 'Biểu Cước & Phí' : 'Pricing & Tariffs'}</span>
                <span>/</span>
                <span className="text-slate-900 dark:text-slate-200">
                  {isVi ? 'Thư Viện Phí Logistics Quốc Tế' : 'Master Logistics Fee Library'}
                </span>
              </div>
              <h2 className="text-sm font-semibold tracking-tight text-slate-900 dark:text-slate-100 truncate">
                {isVi
                  ? `${ALL_MASTER_LOGISTICS_FEES.length} phí chuẩn · 10 phương thức vận tải · 13 nhóm nghiệp vụ`
                  : `${ALL_MASTER_LOGISTICS_FEES.length} standard fees · 10 transport modes · 13 categories`}
              </h2>
            </div>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={handleExportExcel}
              disabled={isExporting || visibleFees.length === 0}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 hover:bg-slate-50 dark:hover:bg-slate-800 text-xs font-medium text-slate-700 dark:text-slate-200 transition-colors cursor-pointer disabled:opacity-50 whitespace-nowrap shrink-0"
            >
              <Download className="w-3.5 h-3.5" />
              <span>
                {isExporting
                  ? isVi ? 'Đang xuất...' : 'Exporting...'
                  : isVi ? 'Xuất Excel Song Ngữ' : 'Export Excel'}
              </span>
            </button>

            <button
              type="button"
              onClick={() => setIsFullscreen((v) => !v)}
              className="p-1.5 rounded-lg border border-slate-200 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800 text-slate-600 dark:text-slate-300 transition-colors cursor-pointer"
              title={isFullscreen ? 'Thu nhỏ' : 'Toàn màn hình'}
            >
              {isFullscreen ? <Minimize2 className="w-4 h-4" /> : <Maximize2 className="w-4 h-4" />}
            </button>

            <button
              type="button"
              onClick={onClose}
              className="p-1.5 rounded-lg border border-slate-200 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800 text-slate-600 dark:text-slate-300 transition-colors cursor-pointer"
              title="Đóng (ESC)"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </header>

        {/* Active Quote Context + Missing-Fee Completeness Guard */}
        <div className="flex flex-wrap items-center justify-between gap-2 px-5 py-2 border-b border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-900/60 text-xs shrink-0">
          <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-slate-600 dark:text-slate-400">
            <span className="font-semibold text-slate-900 dark:text-slate-100 tabular-nums">
              {quote.quoteNumber || 'DRAFT'}
            </span>
            <span className="text-slate-300 dark:text-slate-700">·</span>
            <span>{quote.shipment?.mode?.replace('_', ' ') || 'SEA FCL'}</span>
            <span className="text-slate-300 dark:text-slate-700">·</span>
            <span>
              Incoterm{' '}
              <strong className="text-slate-900 dark:text-slate-100 font-semibold">
                {activeIncoterm}
              </strong>
            </span>
            {activeCarrierHint && (
              <>
                <span className="text-slate-300 dark:text-slate-700">·</span>
                <span>{activeCarrierHint}</span>
              </>
            )}
            {activeRouteText && (
              <>
                <span className="text-slate-300 dark:text-slate-700">·</span>
                <span className="truncate max-w-[220px]">{activeRouteText}</span>
              </>
            )}
          </div>

          {/* Live Completeness Guard */}
          <div className="flex flex-wrap items-center gap-3 tabular-nums">
            <div className="flex items-center gap-1.5">
              {activePackCheck.missingRequiredFees.length === 0 ? (
                <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400" />
              ) : (
                <AlertTriangle className="w-3.5 h-3.5 text-amber-600 dark:text-amber-400" />
              )}
              <span className="text-slate-700 dark:text-slate-300">
                {isVi ? 'Độ phủ gói chuẩn:' : 'Pack coverage:'}{' '}
                <strong className="text-slate-900 dark:text-slate-100">
                  {activePackCheck.requiredPresent}/{activePackCheck.requiredTotal}
                </strong>{' '}
                <span className="text-slate-500 dark:text-slate-400">
                  ({activePackCheck.coveragePercent}%)
                </span>
              </span>
            </div>

            {activePackCheck.missingRequiredFees.length > 0 && (
              <button
                type="button"
                onClick={() => handleApplyPackFees(activePackCheck.pack, 'MISSING_REQUIRED')}
                className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md bg-slate-900 dark:bg-slate-100 text-white dark:text-slate-900 text-[11px] font-medium hover:opacity-90 transition-opacity cursor-pointer whitespace-nowrap"
              >
                <Plus className="w-3 h-3" />
                <span>
                  {isVi
                    ? `Bổ sung ${activePackCheck.missingRequiredFees.length} phí thiếu`
                    : `Add ${activePackCheck.missingRequiredFees.length} missing`}
                </span>
              </button>
            )}
          </div>
        </div>

        {/* Inline Toast Feedback */}
        {feedback && (
          <div
            className={`px-5 py-2 text-xs font-medium border-b shrink-0 flex items-center justify-between ${
              feedback.type === 'success'
                ? 'bg-emerald-50 dark:bg-emerald-950/40 text-emerald-800 dark:text-emerald-200 border-emerald-200 dark:border-emerald-900'
                : feedback.type === 'error'
                ? 'bg-red-50 dark:bg-red-950/40 text-red-800 dark:text-red-200 border-red-200 dark:border-red-900'
                : 'bg-amber-50 dark:bg-amber-950/40 text-amber-900 dark:text-amber-200 border-amber-200 dark:border-amber-900'
            }`}
          >
            <span>{feedback.text}</span>
            <button
              type="button"
              onClick={() => setFeedback(null)}
              className="opacity-70 hover:opacity-100 cursor-pointer"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          </div>
        )}

        {/* Primary View & 13 Category Tabs */}
        <nav className="flex items-center gap-1 px-5 border-b border-slate-200 dark:border-slate-800 overflow-x-auto bg-white dark:bg-slate-950 shrink-0">
          <button
            type="button"
            onClick={() => setActiveTab('SMART_SUGGEST')}
            className={`inline-flex items-center gap-1.5 px-2.5 py-2.5 text-xs font-medium border-b-2 transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
              activeTab === 'SMART_SUGGEST'
                ? 'border-blue-600 text-blue-700 dark:text-blue-400'
                : 'border-transparent text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
            }`}
          >
            <Sparkles className="w-3.5 h-3.5" />
            <span>{isVi ? 'Gợi ý lô hàng' : 'Smart'}</span>
            <span className="tabular-nums text-[11px] font-semibold text-blue-600 dark:text-blue-400">
              {unappliedSuggestionCount}
            </span>
          </button>

          <button
            type="button"
            onClick={() => setActiveTab('PACKS')}
            className={`inline-flex items-center gap-1.5 px-2.5 py-2.5 text-xs font-medium border-b-2 transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
              activeTab === 'PACKS'
                ? 'border-emerald-600 text-emerald-700 dark:text-emerald-400'
                : 'border-transparent text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
            }`}
          >
            <PackageCheck className="w-3.5 h-3.5" />
            <span>{isVi ? 'Gói chuẩn & Đủ phí' : 'Fee Packs'}</span>
          </button>

          <button
            type="button"
            onClick={() => setActiveTab('INCOTERM_MATRIX')}
            className={`inline-flex items-center gap-1.5 px-2.5 py-2.5 text-xs font-medium border-b-2 transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
              activeTab === 'INCOTERM_MATRIX'
                ? 'border-slate-900 dark:border-slate-100 text-slate-900 dark:text-slate-100'
                : 'border-transparent text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
            }`}
          >
            <Table2 className="w-3.5 h-3.5" />
            <span>{isVi ? 'Ma trận Incoterms' : 'Incoterms Matrix'}</span>
          </button>

          <span className="h-4 w-px bg-slate-200 dark:bg-slate-800 mx-1 shrink-0" />

          <button
            type="button"
            onClick={() => setActiveTab('ALL')}
            className={`inline-flex items-center gap-1.5 px-2.5 py-2.5 text-xs font-medium border-b-2 transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
              activeTab === 'ALL'
                ? 'border-slate-900 dark:border-slate-100 text-slate-900 dark:text-slate-100'
                : 'border-transparent text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
            }`}
          >
            <span>{isVi ? 'Tất cả' : 'All'}</span>
            <span className="tabular-nums text-[11px] text-slate-400 dark:text-slate-500">
              {ALL_MASTER_LOGISTICS_FEES.length}
            </span>
          </button>

          {ALL_MASTER_FEE_GROUPS.map((group) => (
            <button
              key={group.id}
              type="button"
              onClick={() => setActiveTab(group.id)}
              className={`inline-flex items-center gap-1.5 px-2 py-2.5 text-xs font-medium border-b-2 transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                activeTab === group.id
                  ? 'border-slate-900 dark:border-slate-100 text-slate-900 dark:text-slate-100'
                  : 'border-transparent text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
              }`}
              title={group.descriptionVi}
            >
              <span>{isVi ? group.shortLabelVi : group.labelEn}</span>
              <span className="tabular-nums text-[11px] text-slate-400 dark:text-slate-500">
                {groupCounts[group.id] || 0}
              </span>
            </button>
          ))}
        </nav>

        {/* Filter Row (Shown on table & matrix views) */}
        {activeTab !== 'PACKS' && (
          <div className="flex flex-wrap items-center gap-2 px-5 py-2.5 border-b border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-950 shrink-0">
            <div className="relative flex-1 min-w-[220px] max-w-sm">
              <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                type="text"
                value={searchTerm}
                onChange={(e) => setSearchTerm(e.target.value)}
                placeholder={
                  isVi
                    ? 'Tìm không dấu: thc, smgs, dhl, stevedoring, pick pack...'
                    : 'Search code, English or Vietnamese fee name...'
                }
                className="w-full pl-8 pr-8 py-1.5 text-xs rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 text-slate-900 dark:text-slate-100 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-blue-500/40 focus:border-blue-500"
              />
              {searchTerm && (
                <button
                  type="button"
                  onClick={() => setSearchTerm('')}
                  className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 cursor-pointer"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              )}
            </div>

            <select
              value={transportMode}
              onChange={(e) => setTransportMode(e.target.value as MasterTransportMode | 'ALL')}
              className="px-2.5 py-1.5 text-xs rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-200 focus:outline-none focus:ring-2 focus:ring-blue-500/40 cursor-pointer"
            >
              <option value="ALL">{isVi ? 'Tất cả 10 phương thức' : 'All 10 modes'}</option>
              {MASTER_TRANSPORT_MODE_OPTIONS.map((opt) => (
                <option key={opt.id} value={opt.id}>
                  {opt.labelVi}
                </option>
              ))}
            </select>

            <select
              value={locationFilter}
              onChange={(e) => setLocationFilter(e.target.value as ChargeLocation | 'ALL')}
              className="px-2.5 py-1.5 text-xs rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-200 focus:outline-none focus:ring-2 focus:ring-blue-500/40 cursor-pointer"
            >
              <option value="ALL">{isVi ? 'Mọi chặng' : 'All legs'}</option>
              <option value="POL">POL (Đầu xuất)</option>
              <option value="FREIGHT">FREIGHT (Chặng chính)</option>
              <option value="POD">POD (Đầu nhập)</option>
              <option value="OTHER">OTHER (Khác)</option>
            </select>

            {isTableView && (
              <>
                <select
                  value={payerFilter}
                  onChange={(e) => setPayerFilter(e.target.value as PayerFilter)}
                  className="px-2.5 py-1.5 text-xs rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-200 focus:outline-none focus:ring-2 focus:ring-blue-500/40 cursor-pointer"
                >
                  <option value="ALL">
                    {isVi ? `Bên chịu (${activeIncoterm}): Tất cả` : `Payer (${activeIncoterm}): All`}
                  </option>
                  <option value="SELLER">
                    {isVi ? `Người bán (${activeIncoterm})` : `Seller pays (${activeIncoterm})`}
                  </option>
                  <option value="BUYER">
                    {isVi ? `Người mua (${activeIncoterm})` : `Buyer pays (${activeIncoterm})`}
                  </option>
                </select>

                <select
                  value={passThroughFilter}
                  onChange={(e) => setPassThroughFilter(e.target.value as PassThroughFilter)}
                  className="px-2.5 py-1.5 text-xs rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-200 focus:outline-none focus:ring-2 focus:ring-blue-500/40 cursor-pointer"
                >
                  <option value="ALL">{isVi ? 'Thu hộ & Dịch vụ' : 'All billing types'}</option>
                  <option value="PASS_THROUGH">{isVi ? 'Chỉ Chi hộ / Thu hộ' : 'Pass-through only'}</option>
                  <option value="SERVICE">{isVi ? 'Chỉ phí dịch vụ' : 'Service fees only'}</option>
                </select>
              </>
            )}

            {hasActiveFilters && (
              <button
                type="button"
                onClick={resetFilters}
                className="inline-flex items-center gap-1 px-2 py-1.5 text-xs font-medium text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white cursor-pointer"
              >
                <RotateCcw className="w-3 h-3" />
                <span>{isVi ? 'Đặt lại' : 'Reset'}</span>
              </button>
            )}

            {activeModeFormulaHint && (
              <span className="ml-auto text-[11px] text-slate-500 dark:text-slate-400">
                {isVi ? 'Quy tắc tính:' : 'Rule:'}{' '}
                <strong className="font-medium text-slate-700 dark:text-slate-200">
                  {activeModeFormulaHint}
                </strong>
              </span>
            )}
          </div>
        )}

        {/* Main View Area */}
        <div className="flex-1 overflow-auto bg-white dark:bg-slate-950">
          {activeTab === 'PACKS' ? (
            /* ========================================================= */
            /* VIEW: MODE × INCOTERM 2020 STANDARD FEE PACKS (1-CLICK)   */
            /* ========================================================= */
            <div className="p-5 space-y-4 max-w-6xl mx-auto">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div>
                  <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                    {isVi
                      ? 'Gói Phí Chuẩn 1-Chạm (Phương thức × Incoterms 2020)'
                      : '1-Click Standard Fee Packs (Mode × Incoterms 2020)'}
                  </h3>
                  <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                    {isVi
                      ? 'Tự động đối soát với báo giá hiện tại để phát hiện các mã phí bắt buộc còn thiếu và bổ sung tức thì.'
                      : 'Compares each bundle against your active quote to flag and add missing mandatory charges.'}
                  </p>
                </div>

                <select
                  value={packModeFilter}
                  onChange={(e) => setPackModeFilter(e.target.value as MasterTransportMode | 'ALL')}
                  className="px-3 py-1.5 text-xs rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-200 cursor-pointer"
                >
                  <option value="ALL">{isVi ? 'Tất cả phương thức' : 'All modes'}</option>
                  {MASTER_TRANSPORT_MODE_OPTIONS.map((m) => (
                    <option key={m.id} value={m.id}>
                      {m.labelVi}
                    </option>
                  ))}
                </select>
              </div>

              <div className="divide-y divide-slate-200 dark:divide-slate-800 border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden">
                {visiblePacks.map((pack) => {
                  const check = evaluatePackCompleteness(pack, existingQuoteCodes);
                  const isActiveMatch = pack.id === activePackCheck.pack.id;
                  const totalMissing =
                    check.missingRequiredFees.length + check.missingRecommendedFees.length;

                  return (
                    <div
                      key={pack.id}
                      className={`p-4 flex flex-col lg:flex-row lg:items-center justify-between gap-4 ${
                        isActiveMatch
                          ? 'bg-blue-50/40 dark:bg-blue-950/20'
                          : 'bg-white dark:bg-slate-950'
                      }`}
                    >
                      <div className="min-w-0 flex-1 space-y-1.5">
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                            {isVi ? pack.labelVi : pack.labelEn}
                          </span>
                          {isActiveMatch && (
                            <span className="text-[11px] font-medium text-blue-700 dark:text-blue-400">
                              · {isVi ? 'Khớp báo giá hiện tại' : 'Matches active quote'}
                            </span>
                          )}
                          <span className="text-[11px] tabular-nums text-slate-500 dark:text-slate-400">
                            · {check.requiredPresent}/{check.requiredTotal} {isVi ? 'bắt buộc' : 'required'} ({check.coveragePercent}%)
                          </span>
                        </div>

                        <p className="text-xs text-slate-600 dark:text-slate-400">
                          {pack.descriptionVi}
                        </p>

                        <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-[11px]">
                          <span className="text-slate-500 dark:text-slate-400 font-medium">
                            {isVi ? 'Bắt buộc:' : 'Required:'}
                          </span>
                          {pack.requiredCodes.map((code) => {
                            const fee = ALL_MASTER_FEE_BY_CODE.get(code.toUpperCase());
                            const present = fee
                              ? detectDuplicateOrEquivalent(fee, existingQuoteCodes) !== null
                              : existingQuoteCodes.has(code.toUpperCase());
                            return (
                              <span
                                key={code}
                                className={`font-mono ${
                                  present
                                    ? 'text-emerald-700 dark:text-emerald-400 line-through opacity-75'
                                    : 'text-slate-900 dark:text-slate-100 font-semibold'
                                }`}
                              >
                                {code}
                              </span>
                            );
                          })}
                          <span className="text-slate-300 dark:text-slate-700">|</span>
                          <span className="text-slate-500 dark:text-slate-400 font-medium">
                            {isVi ? 'Khuyến nghị:' : 'Optional:'}
                          </span>
                          <span className="font-mono text-slate-500 dark:text-slate-400">
                            {pack.recommendedCodes.join(', ')}
                          </span>
                        </div>
                      </div>

                      <div className="flex items-center gap-2 shrink-0">
                        <button
                          type="button"
                          onClick={() => handleApplyPackFees(pack, 'MISSING_REQUIRED')}
                          disabled={check.missingRequiredFees.length === 0}
                          className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-slate-900 dark:bg-slate-100 text-white dark:text-slate-900 text-xs font-medium hover:opacity-90 transition-opacity cursor-pointer disabled:opacity-40 whitespace-nowrap"
                        >
                          <Plus className="w-3.5 h-3.5" />
                          <span>
                            {check.missingRequiredFees.length === 0
                              ? isVi ? 'Đã đủ bắt buộc' : 'Complete'
                              : isVi
                              ? `Thêm ${check.missingRequiredFees.length} phí thiếu`
                              : `Add ${check.missingRequiredFees.length} missing`}
                          </span>
                        </button>

                        <button
                          type="button"
                          onClick={() => handleApplyPackFees(pack, 'ALL_MISSING')}
                          disabled={totalMissing === 0}
                          className="px-3 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800 text-xs font-medium text-slate-700 dark:text-slate-200 transition-colors cursor-pointer disabled:opacity-40 whitespace-nowrap"
                        >
                          {isVi ? 'Thêm cả khuyến nghị' : 'Add all'}
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          ) : activeTab === 'INCOTERM_MATRIX' ? (
            /* ========================================================= */
            /* VIEW: HORIZONTAL INCOTERMS 2020 RESPONSIBILITY MATRIX     */
            /* ========================================================= */
            <table className="w-full border-collapse text-left text-xs">
              <thead className="sticky top-0 z-10 bg-slate-50 dark:bg-slate-900 border-b border-slate-200 dark:border-slate-800 text-[11px] font-semibold text-slate-600 dark:text-slate-400">
                <tr>
                  <th className="px-4 py-2.5 min-w-[260px] sticky left-0 bg-slate-50 dark:bg-slate-900 border-r border-slate-200 dark:border-slate-800">
                    {isVi ? 'Mã & Tên khoản phí' : 'Fee Code & Name'}
                  </th>
                  <th className="w-20 px-2 py-2.5">{isVi ? 'Chặng' : 'Leg'}</th>
                  {ALL_INCOTERMS.map((term) => {
                    const isActive = term === activeIncoterm;
                    return (
                      <th
                        key={term}
                        className={`w-16 px-2 py-2.5 text-center font-mono ${
                          isActive
                            ? 'bg-blue-50 dark:bg-blue-950/60 text-blue-700 dark:text-blue-300 font-bold'
                            : ''
                        }`}
                      >
                        {term}
                      </th>
                    );
                  })}
                  <th className="w-24 px-3 py-2.5 text-right">{isVi ? 'Thao tác' : 'Add'}</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800/80">
                {visibleFees.map((fee) => (
                  <tr
                    key={fee.id}
                    className="hover:bg-slate-50/80 dark:hover:bg-slate-900/50 transition-colors"
                  >
                    <td className="px-4 py-2 sticky left-0 bg-white dark:bg-slate-950 border-r border-slate-100 dark:border-slate-800">
                      <div className="font-mono font-semibold text-slate-900 dark:text-slate-100">
                        {fee.code}
                      </div>
                      <div className="text-[11px] text-slate-500 dark:text-slate-400 truncate max-w-[280px]">
                        {fee.nameVi}
                      </div>
                    </td>
                    <td className="px-2 py-2 font-mono text-[11px] text-slate-500 dark:text-slate-400">
                      {LOCATION_LABELS[fee.location]}
                    </td>
                    {ALL_INCOTERMS.map((term) => {
                      const payer = resolveIncotermPayer(fee, term);
                      const isActive = term === activeIncoterm;
                      return (
                        <td
                          key={term}
                          className={`px-2 py-2 text-center text-[11px] font-medium ${
                            isActive ? 'bg-blue-50/60 dark:bg-blue-950/30' : ''
                          } ${
                            payer === 'SELLER'
                              ? 'text-emerald-700 dark:text-emerald-400'
                              : payer === 'BUYER'
                              ? 'text-slate-500 dark:text-slate-400'
                              : 'text-amber-700 dark:text-amber-400'
                          }`}
                        >
                          {payer === 'SELLER'
                            ? isVi ? 'Bán' : 'S'
                            : payer === 'BUYER'
                            ? isVi ? 'Mua' : 'B'
                            : 'T/T'}
                        </td>
                      );
                    })}
                    <td className="px-3 py-2 text-right">
                      <button
                        type="button"
                        onClick={() => handleAddSingleToQuote(fee)}
                        className="inline-flex items-center gap-0.5 px-2 py-1 rounded border border-slate-200 dark:border-slate-700 hover:border-blue-500 hover:text-blue-700 dark:hover:text-blue-400 text-[11px] font-medium cursor-pointer"
                      >
                        <Plus className="w-3 h-3" />
                        <span>{isVi ? 'Thêm' : 'Add'}</span>
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          ) : visibleFees.length === 0 ? (
            <div className="flex flex-col items-center justify-center py-20 px-6 text-center">
              <p className="text-sm font-medium text-slate-700 dark:text-slate-300">
                {isVi
                  ? 'Không tìm thấy mã phí nào khớp bộ lọc hiện tại.'
                  : 'No matching logistics fees found.'}
              </p>
              <button
                type="button"
                onClick={() => {
                  resetFilters();
                  setActiveTab('ALL');
                }}
                className="mt-4 px-3.5 py-1.5 rounded-lg bg-slate-900 dark:bg-slate-100 text-white dark:text-slate-900 text-xs font-medium cursor-pointer"
              >
                {isVi ? 'Xem toàn bộ thư viện' : 'Show full library'}
              </button>
            </div>
          ) : (
            /* ========================================================= */
            /* VIEW: HIGH-DENSITY FEE DIRECTORY TABLE (215 FEES)         */
            /* ========================================================= */
            <table className="w-full border-collapse text-left">
              <thead className="sticky top-0 z-10 bg-slate-50 dark:bg-slate-900 border-b border-slate-200 dark:border-slate-800 text-[11px] font-semibold uppercase tracking-wide text-slate-500 dark:text-slate-400">
                <tr>
                  <th className="w-10 px-4 py-2.5">
                    <input
                      type="checkbox"
                      checked={allVisibleSelected}
                      onChange={toggleSelectAllVisible}
                      aria-label="Chọn tất cả"
                      className="w-3.5 h-3.5 rounded border-slate-300 dark:border-slate-600 accent-blue-600 cursor-pointer"
                    />
                  </th>
                  <th className="w-36 px-2 py-2.5">{isVi ? 'Mã phí' : 'Code'}</th>
                  <th className="px-3 py-2.5 min-w-[260px]">
                    {isVi ? 'Tên phí song ngữ & ngữ cảnh' : 'Fee Name & Context'}
                  </th>
                  <th className="w-20 px-2 py-2.5">{isVi ? 'Chặng' : 'Leg'}</th>
                  <th className="w-28 px-2 py-2.5">{isVi ? 'Đơn vị' : 'Unit'}</th>
                  <th className="w-36 px-3 py-2.5 text-right">{isVi ? 'Đơn giá' : 'Rate'}</th>
                  <th className="w-14 px-2 py-2.5 text-right">VAT</th>
                  <th className="w-24 px-3 py-2.5">{activeIncoterm}</th>
                  <th className="w-36 px-4 py-2.5 text-right">{isVi ? 'Thao tác' : 'Actions'}</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800/80 text-xs">
                {visibleFees.map((fee) => {
                  const resolved = resolvedOverrideMap.get(fee.id);
                  const custom = resolved?.surcharge;
                  const isSelected = selectedIds.has(fee.id);
                  const isExpanded = expandedId === fee.id;
                  const payer = resolveIncotermPayer(fee, activeIncoterm);
                  const suggestion = suggestionById.get(fee.id);
                  const dupMatch = detectDuplicateOrEquivalent(fee, existingQuoteCodes);

                  return (
                    <React.Fragment key={fee.id}>
                      <tr
                        className={`transition-colors ${
                          isSelected
                            ? 'bg-blue-50/70 dark:bg-blue-950/30'
                            : 'hover:bg-slate-50/90 dark:hover:bg-slate-900/60'
                        }`}
                      >
                        <td className="px-4 py-2.5 align-top">
                          <input
                            type="checkbox"
                            checked={isSelected}
                            onChange={() => toggleSelect(fee.id)}
                            aria-label={`Chọn ${fee.code}`}
                            className="mt-0.5 w-3.5 h-3.5 rounded border-slate-300 dark:border-slate-600 accent-blue-600 cursor-pointer"
                          />
                        </td>

                        <td className="px-2 py-2.5 align-top">
                          <button
                            type="button"
                            onClick={() => setExpandedId(isExpanded ? null : fee.id)}
                            className="inline-flex items-center gap-1 font-mono font-semibold text-slate-900 dark:text-slate-100 hover:text-blue-600 dark:hover:text-blue-400 cursor-pointer"
                          >
                            {isExpanded ? (
                              <ChevronDown className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                            ) : (
                              <ChevronRight className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                            )}
                            <span>{fee.code}</span>
                          </button>
                          <div className="pl-4.5 mt-0.5 text-[11px] text-slate-500 dark:text-slate-400">
                            {groupShortLabelMap.get(fee.group)}
                          </div>
                        </td>

                        <td className="px-3 py-2.5 align-top">
                          <div className="font-medium text-slate-900 dark:text-slate-100 leading-snug">
                            {fee.nameVi}
                          </div>
                          <div className="mt-0.5 flex flex-wrap items-center gap-x-1.5 gap-y-0.5 text-[11px] text-slate-500 dark:text-slate-400">
                            <span>{fee.nameEn}</span>
                            <span className="text-slate-300 dark:text-slate-700">·</span>
                            <span>
                              {fee.transportModes
                                .map((m) => MODE_SHORT_MAP.get(m as MasterTransportMode) || m)
                                .join('/')}
                            </span>
                            {fee.isPassThrough && (
                              <>
                                <span className="text-slate-300 dark:text-slate-700">·</span>
                                <span className="font-medium text-amber-700 dark:text-amber-400">
                                  {isVi ? 'Chi hộ / Thu hộ' : 'Pass-through'}
                                </span>
                              </>
                            )}
                            {custom && (
                              <>
                                <span className="text-slate-300 dark:text-slate-700">·</span>
                                <span
                                  className={`font-medium inline-flex items-center gap-0.5 ${
                                    resolved?.isExpired
                                      ? 'text-red-600 dark:text-red-400'
                                      : 'text-emerald-700 dark:text-emerald-400'
                                  }`}
                                >
                                  <BookmarkCheck className="w-3 h-3" />
                                  {resolved?.isExpired
                                    ? isVi ? 'Giá nội bộ hết hạn' : 'Expired rate'
                                    : [custom.carrier, custom.portCode].filter(Boolean).join(' · ') ||
                                      (isVi ? 'Giá nội bộ' : 'Company rate')}
                                </span>
                              </>
                            )}
                            {dupMatch && (
                              <>
                                <span className="text-slate-300 dark:text-slate-700">·</span>
                                <span
                                  className={`font-medium ${
                                    dupMatch.kind === 'EXACT'
                                      ? 'text-blue-700 dark:text-blue-400'
                                      : 'text-amber-700 dark:text-amber-400'
                                  }`}
                                  title={dupMatch.reasonVi}
                                >
                                  {dupMatch.kind === 'EXACT'
                                    ? isVi ? 'Đã có trong BG' : 'In quote'
                                    : isVi ? `Trùng nhóm ${dupMatch.matchedCode}` : `Alias of ${dupMatch.matchedCode}`}
                                </span>
                              </>
                            )}
                          </div>
                          {activeTab === 'SMART_SUGGEST' && suggestion && (
                            <div className="mt-1 text-[11px] text-blue-700 dark:text-blue-300">
                              {isVi ? suggestion.reasonVi : suggestion.reasonEn}
                            </div>
                          )}
                        </td>

                        <td className="px-2 py-2.5 align-top font-mono text-[11px] font-medium text-slate-700 dark:text-slate-300">
                          {LOCATION_LABELS[fee.location]}
                        </td>

                        <td className="px-2 py-2.5 align-top text-slate-600 dark:text-slate-400">
                          {fee.unit}
                        </td>

                        <td className="px-3 py-2.5 align-top text-right tabular-nums">
                          <div className="font-semibold text-slate-900 dark:text-slate-100">
                            {formatFeePrice(fee, resolved)}
                          </div>
                          <div className="mt-0.5 text-[10px] text-slate-400 dark:text-slate-500">
                            {custom
                              ? resolved?.isExpired
                                ? isVi ? 'Cần gia hạn' : 'Expired'
                                : custom.effectiveTo
                                ? `HL: ${custom.effectiveTo}`
                                : isVi ? 'Giá nội bộ' : 'Custom'
                              : isVi ? 'Tham khảo VN' : 'Benchmark'}
                          </div>
                        </td>

                        <td className="px-2 py-2.5 align-top text-right tabular-nums font-medium text-slate-700 dark:text-slate-300">
                          {custom?.vatRate ?? fee.vatRate}%
                        </td>

                        <td className="px-3 py-2.5 align-top">
                          <span
                            className={`text-[11px] font-medium ${
                              payer === 'SELLER'
                                ? 'text-emerald-700 dark:text-emerald-400'
                                : payer === 'BUYER'
                                ? 'text-slate-700 dark:text-slate-300'
                                : 'text-amber-700 dark:text-amber-400'
                            }`}
                          >
                            {payer === 'SELLER'
                              ? isVi ? 'Người bán' : 'Seller'
                              : payer === 'BUYER'
                              ? isVi ? 'Người mua' : 'Buyer'
                              : isVi ? 'Thỏa thuận' : 'Shared'}
                          </span>
                        </td>

                        <td className="px-4 py-2.5 align-top text-right">
                          <div className="inline-flex items-center justify-end gap-1">
                            <button
                              type="button"
                              onClick={() => handleAddSingleToQuote(fee)}
                              className="inline-flex items-center gap-1 px-2 py-1 rounded-md border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 hover:border-blue-500 hover:text-blue-700 dark:hover:text-blue-400 text-[11px] font-medium text-slate-700 dark:text-slate-200 transition-colors cursor-pointer whitespace-nowrap"
                              title={isVi ? 'Thêm vào báo giá hiện tại' : 'Add to active quote'}
                            >
                              <Plus className="w-3 h-3" />
                              <span>{isVi ? 'Báo giá' : 'Add'}</span>
                            </button>
                            <button
                              type="button"
                              onClick={() => handleOpenOverrideEditor(fee)}
                              className="p-1 rounded-md border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 hover:border-emerald-500 hover:text-emerald-700 dark:hover:text-emerald-400 text-slate-500 dark:text-slate-400 transition-colors cursor-pointer"
                              title={
                                isVi
                                  ? 'Cấu hình giá nội bộ theo Hãng / Cảng & ngày hiệu lực'
                                  : 'Set carrier/port/effective-date override'
                              }
                            >
                              {custom ? (
                                <Check className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400" />
                              ) : (
                                <SlidersHorizontal className="w-3.5 h-3.5" />
                              )}
                            </button>
                          </div>
                        </td>
                      </tr>

                      {isExpanded && (
                        <tr className="bg-slate-50/80 dark:bg-slate-900/50">
                          <td
                            colSpan={9}
                            className="px-12 py-3 text-xs border-b border-slate-200 dark:border-slate-800"
                          >
                            <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                              <div>
                                <div className="text-[10px] font-semibold uppercase tracking-wide text-slate-400 dark:text-slate-500">
                                  {isVi ? 'Nghiệp vụ & Quy tắc tính' : 'Definition & Billing Rule'}
                                </div>
                                <p className="mt-1 text-slate-700 dark:text-slate-300 leading-relaxed">
                                  {isVi ? fee.descriptionVi : fee.descriptionEn}
                                </p>
                                <p className="mt-1 text-[11px] text-slate-500 dark:text-slate-400">
                                  {isVi ? 'Dải giá tham khảo:' : 'Market range:'}{' '}
                                  <span className="tabular-nums font-medium text-slate-700 dark:text-slate-300">
                                    {fee.benchmarkRangeText}
                                  </span>
                                </p>
                                {(fee.calculationRuleVi || fee.pricingTierHint) && (
                                  <p className="mt-1 text-[11px] text-blue-700 dark:text-blue-300">
                                    {fee.calculationRuleVi || fee.pricingTierHint}
                                  </p>
                                )}
                              </div>

                              <div>
                                <div className="text-[10px] font-semibold uppercase tracking-wide text-slate-400 dark:text-slate-500">
                                  {isVi ? 'Hướng dẫn thuế GTGT (VN)' : 'Vietnam VAT Guidance'}
                                </div>
                                <p className="mt-1 text-slate-700 dark:text-slate-300 leading-relaxed">
                                  {fee.vatGuidanceVi}
                                </p>
                                {fee.isPassThrough && onOpenExpenseHub && (
                                  <button
                                    type="button"
                                    onClick={onOpenExpenseHub}
                                    className="mt-1.5 inline-flex items-center gap-1 text-[11px] font-medium text-blue-700 dark:text-blue-400 hover:underline cursor-pointer"
                                  >
                                    <span>
                                      {isVi
                                        ? 'Mở Sổ Quỹ Chi (TK Công ty / Cá nhân)'
                                        : 'Open Expense Funding Hub'}
                                    </span>
                                    <ArrowUpRight className="w-3 h-3" />
                                  </button>
                                )}
                              </div>

                              <div>
                                <div className="text-[10px] font-semibold uppercase tracking-wide text-slate-400 dark:text-slate-500">
                                  {isVi ? 'Phân bổ Incoterms 2020' : 'Incoterms 2020 Allocation'}
                                </div>
                                <p className="mt-1 text-slate-700 dark:text-slate-300 leading-relaxed">
                                  {fee.incotermNotes}
                                </p>
                                <div className="mt-1.5 space-y-0.5 text-[11px] text-slate-500 dark:text-slate-400">
                                  <div>
                                    {isVi ? 'Người bán:' : 'Seller:'}{' '}
                                    <span className="font-mono text-slate-700 dark:text-slate-300">
                                      {fee.sellerPaysOn.length ? fee.sellerPaysOn.join(', ') : '—'}
                                    </span>
                                  </div>
                                  <div>
                                    {isVi ? 'Người mua:' : 'Buyer:'}{' '}
                                    <span className="font-mono text-slate-700 dark:text-slate-300">
                                      {fee.buyerPaysOn.length ? fee.buyerPaysOn.join(', ') : '—'}
                                    </span>
                                  </div>
                                </div>
                              </div>
                            </div>
                          </td>
                        </tr>
                      )}
                    </React.Fragment>
                  );
                })}
              </tbody>
            </table>
          )}
        </div>

        {/* Sticky Bulk Selection Bar */}
        {selectedIds.size > 0 && isTableView && (
          <footer className="flex flex-wrap items-center justify-between gap-3 px-5 py-3 border-t border-slate-200 dark:border-slate-800 bg-slate-900 text-white shrink-0">
            <div className="flex items-center gap-3 text-xs">
              <span className="tabular-nums font-semibold">
                {isVi ? `Đã chọn ${selectedIds.size} mã phí` : `${selectedIds.size} selected`}
              </span>
              <button
                type="button"
                onClick={() => setSelectedIds(new Set())}
                className="text-slate-300 hover:text-white underline underline-offset-2 cursor-pointer"
              >
                {isVi ? 'Bỏ chọn' : 'Clear'}
              </button>
            </div>

            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={handleSaveSelectedToCatalog}
                disabled={isSavingBatch}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-slate-600 hover:bg-slate-800 text-xs font-medium text-white transition-colors cursor-pointer disabled:opacity-50"
              >
                <Save className="w-3.5 h-3.5" />
                <span>
                  {isSavingBatch
                    ? isVi ? 'Đang lưu...' : 'Saving...'
                    : isVi ? 'Lưu vào Danh mục nội bộ' : 'Save to catalog'}
                </span>
              </button>

              <button
                type="button"
                onClick={handleAddSelectedToQuote}
                className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg bg-blue-600 hover:bg-blue-500 text-xs font-semibold text-white transition-colors cursor-pointer"
              >
                <Plus className="w-3.5 h-3.5" />
                <span>
                  {isVi
                    ? `Thêm ${selectedIds.size} phí vào Báo giá`
                    : `Add ${selectedIds.size} to Quote`}
                </span>
              </button>
            </div>
          </footer>
        )}

        {/* Inline Carrier / Port / Effective-Date Override Dialog */}
        {overrideDraft && (
          <div className="fixed inset-0 z-60 flex items-center justify-center bg-slate-950/60 p-4">
            <form
              onSubmit={handleSaveOverrideDraft}
              className="w-full max-w-lg rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100 shadow-2xl overflow-hidden"
            >
              <div className="flex items-center justify-between px-5 py-3.5 border-b border-slate-200 dark:border-slate-800">
                <div>
                  <h3 className="text-sm font-semibold">
                    {isVi
                      ? `Cấu hình giá nội bộ [${overrideDraft.fee.code}]`
                      : `Company Override [${overrideDraft.fee.code}]`}
                  </h3>
                  <p className="text-xs text-slate-500 dark:text-slate-400">
                    {overrideDraft.fee.nameVi}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => setOverrideDraft(null)}
                  className="p-1 rounded hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>

              <div className="p-5 space-y-3 text-xs">
                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label className="block font-medium text-slate-600 dark:text-slate-400 mb-1">
                      {isVi ? 'Hãng tàu / Bay / CPN (tùy chọn)' : 'Carrier / Vendor (optional)'}
                    </label>
                    <input
                      type="text"
                      value={overrideDraft.carrier}
                      onChange={(e) =>
                        setOverrideDraft({ ...overrideDraft, carrier: e.target.value })
                      }
                      placeholder="VD: Maersk, ONE, DHL"
                      className="w-full px-3 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900"
                    />
                  </div>
                  <div>
                    <label className="block font-medium text-slate-600 dark:text-slate-400 mb-1">
                      {isVi ? 'Mã cảng / sân bay (tùy chọn)' : 'Port / Airport Code'}
                    </label>
                    <input
                      type="text"
                      value={overrideDraft.portCode}
                      onChange={(e) =>
                        setOverrideDraft({ ...overrideDraft, portCode: e.target.value.toUpperCase() })
                      }
                      placeholder="VD: VNSGN, VNHPH, HAN"
                      className="w-full px-3 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 font-mono"
                    />
                  </div>
                </div>

                <div className="grid grid-cols-3 gap-3">
                  <div>
                    <label className="block font-medium text-slate-600 dark:text-slate-400 mb-1">
                      {isVi ? 'Tiền tệ' : 'Currency'}
                    </label>
                    <select
                      value={overrideDraft.currency}
                      onChange={(e) =>
                        setOverrideDraft({
                          ...overrideDraft,
                          currency: e.target.value as Currency,
                        })
                      }
                      className="w-full px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900"
                    >
                      <option value="USD">USD</option>
                      <option value="VND">VND</option>
                    </select>
                  </div>
                  <div>
                    <label className="block font-medium text-slate-600 dark:text-slate-400 mb-1">
                      {isVi ? 'Giá USD' : 'Price USD'}
                    </label>
                    <input
                      type="number"
                      step="any"
                      value={overrideDraft.priceUsd}
                      onChange={(e) =>
                        setOverrideDraft({ ...overrideDraft, priceUsd: e.target.value })
                      }
                      className="w-full px-3 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 tabular-nums"
                    />
                  </div>
                  <div>
                    <label className="block font-medium text-slate-600 dark:text-slate-400 mb-1">
                      {isVi ? 'Giá VND' : 'Price VND'}
                    </label>
                    <input
                      type="number"
                      step="any"
                      value={overrideDraft.priceVnd}
                      onChange={(e) =>
                        setOverrideDraft({ ...overrideDraft, priceVnd: e.target.value })
                      }
                      className="w-full px-3 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 tabular-nums"
                    />
                  </div>
                </div>

                <div className="grid grid-cols-3 gap-3">
                  <div>
                    <label className="block font-medium text-slate-600 dark:text-slate-400 mb-1">
                      VAT (%)
                    </label>
                    <select
                      value={overrideDraft.vatRate}
                      onChange={(e) =>
                        setOverrideDraft({ ...overrideDraft, vatRate: e.target.value })
                      }
                      className="w-full px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 tabular-nums"
                    >
                      <option value="0">0%</option>
                      <option value="5">5%</option>
                      <option value="8">8%</option>
                      <option value="10">10%</option>
                    </select>
                  </div>
                  <div>
                    <label className="block font-medium text-slate-600 dark:text-slate-400 mb-1">
                      {isVi ? 'Hiệu lực từ' : 'Effective From'}
                    </label>
                    <input
                      type="date"
                      value={overrideDraft.effectiveFrom}
                      onChange={(e) =>
                        setOverrideDraft({ ...overrideDraft, effectiveFrom: e.target.value })
                      }
                      className="w-full px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 tabular-nums"
                    />
                  </div>
                  <div>
                    <label className="block font-medium text-slate-600 dark:text-slate-400 mb-1">
                      {isVi ? 'Hiệu lực đến' : 'Effective To'}
                    </label>
                    <input
                      type="date"
                      value={overrideDraft.effectiveTo}
                      onChange={(e) =>
                        setOverrideDraft({ ...overrideDraft, effectiveTo: e.target.value })
                      }
                      className="w-full px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 tabular-nums"
                    />
                  </div>
                </div>

                <div>
                  <label className="block font-medium text-slate-600 dark:text-slate-400 mb-1">
                    {isVi ? 'Ghi chú áp dụng' : 'Notes'}
                  </label>
                  <input
                    type="text"
                    value={overrideDraft.notes}
                    onChange={(e) =>
                      setOverrideDraft({ ...overrideDraft, notes: e.target.value })
                    }
                    placeholder="VD: Áp dụng theo hợp đồng quý Q1, chưa bao gồm phí PSS"
                    className="w-full px-3 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900"
                  />
                </div>
              </div>

              <div className="flex items-center justify-end gap-2 px-5 py-3 border-t border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-900/50">
                <button
                  type="button"
                  onClick={() => setOverrideDraft(null)}
                  className="px-3 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 text-xs font-medium cursor-pointer"
                >
                  {isVi ? 'Hủy' : 'Cancel'}
                </button>
                <button
                  type="submit"
                  disabled={isSavingBatch}
                  className="inline-flex items-center gap-1.5 px-4 py-1.5 rounded-lg bg-slate-900 dark:bg-slate-100 text-white dark:text-slate-900 text-xs font-semibold cursor-pointer disabled:opacity-50"
                >
                  <Save className="w-3.5 h-3.5" />
                  <span>{isSavingBatch ? (isVi ? 'Đang lưu...' : 'Saving...') : (isVi ? 'Lưu giá nội bộ' : 'Save override')}</span>
                </button>
              </div>
            </form>
          </div>
        )}
      </div>
    </div>
  );
};
