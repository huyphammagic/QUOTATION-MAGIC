import React, { useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  ArrowRight,
  CheckCircle2,
  Pencil,
  Plus,
  RefreshCw,
  Route,
  Search,
  Sparkles,
  Star,
  Trash2,
  Zap,
} from 'lucide-react';
import { CustomerRecord, QuoteData } from '../../types/logistics';
import { RateMasterItem } from '../../types/masterRate';
import {
  CustomerTradeLane,
  CustomerTradeLaneApplyMode,
  CustomerTradeLaneDraft,
  TradeLaneDirection,
  TRADE_LANE_DIRECTION_META,
  TRANSPORT_MODE_SHORT_VI,
} from '../../types/customerTradeLane';
import { CustomerTradeLaneService } from '../../services/crm/customerTradeLaneService';
import {
  buildRefreshedLaneDraftFromMasterRate,
  detectSuggestedLanesFromHistory,
  evaluateLaneFreshness,
  findLatestMasterRateForLane,
  LaneRateMatchResult,
} from '../../services/crm/customerTradeLaneIntelligence';
import { CustomerTradeLaneModal } from './CustomerTradeLaneModal';
import { formatNumber, formatUSD, formatVND } from '../../utils/formatters';

interface CustomerTradeLanesTabProps {
  customer: CustomerRecord;
  companyId?: string;
  actorName?: string;
  quotes?: QuoteData[];
  rateMasters?: RateMasterItem[];
  onApplyLane?: (lane: CustomerTradeLane, mode: CustomerTradeLaneApplyMode) => void;
}

type DirectionFilter = 'ALL' | TradeLaneDirection | 'STALE';

function formatMoney(amount: number, currency: 'USD' | 'VND'): string {
  return currency === 'VND' ? `${formatNumber(Math.round(amount))} ₫` : formatUSD(amount);
}

export const CustomerTradeLanesTab: React.FC<CustomerTradeLanesTabProps> = ({
  customer,
  companyId = 'company_profile',
  actorName = 'Sales Logistics',
  quotes = [],
  rateMasters = [],
  onApplyLane,
}) => {
  const [lanes, setLanes] = useState<CustomerTradeLane[]>(() =>
    CustomerTradeLaneService.getLanesForCustomer(customer)
  );
  const [filter, setFilter] = useState<DirectionFilter>('ALL');
  const [searchText, setSearchText] = useState('');
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const [modalDraft, setModalDraft] = useState<CustomerTradeLaneDraft | null>(null);
  const [noticeText, setNoticeText] = useState<string>('');

  const reloadLanes = () => {
    setLanes(CustomerTradeLaneService.getLanesForCustomer(customer));
  };

  const flashNotice = (msg: string) => {
    setNoticeText(msg);
    setTimeout(() => {
      setNoticeText((prev) => (prev === msg ? '' : prev));
    }, 3500);
  };

  useEffect(() => {
    reloadLanes();
    const handler = () => reloadLanes();
    window.addEventListener('customer-trade-lanes-updated', handler);
    return () => window.removeEventListener('customer-trade-lanes-updated', handler);
  }, [customer.id, customer.code, customer.companyName]);

  // 0ms memoized freshness & live Master Rate matching
  const freshnessMap = useMemo(() => {
    const map = new Map<string, ReturnType<typeof evaluateLaneFreshness>>();
    const now = Date.now();
    for (const lane of lanes) {
      map.set(lane.id, evaluateLaneFreshness(lane, now));
    }
    return map;
  }, [lanes]);

  const rateMatchMap = useMemo(() => {
    const map = new Map<string, LaneRateMatchResult>();
    if (!rateMasters || rateMasters.length === 0) return map;
    const today = new Date().toISOString().slice(0, 10);
    for (const lane of lanes) {
      const m = findLatestMasterRateForLane(lane, rateMasters, today);
      if (m) map.set(lane.id, m);
    }
    return map;
  }, [lanes, rateMasters]);

  // Auto-detect repeated unsaved lanes from quote history
  const suggestedLanes = useMemo(
    () => detectSuggestedLanesFromHistory(customer, quotes, lanes, 2),
    [customer, quotes, lanes]
  );

  const counts = useMemo(() => {
    let exp = 0;
    let imp = 0;
    let dom = 0;
    let stale = 0;
    for (const l of lanes) {
      if (l.direction === 'EXPORT') exp++;
      else if (l.direction === 'IMPORT') imp++;
      else dom++;
      if (freshnessMap.get(l.id)?.isStale) stale++;
    }
    return { all: lanes.length, EXPORT: exp, IMPORT: imp, DOMESTIC: dom, STALE: stale };
  }, [lanes, freshnessMap]);

  const filteredLanes = useMemo(() => {
    const q = searchText.trim().toLowerCase();
    return lanes.filter((lane) => {
      if (filter === 'STALE') {
        if (!freshnessMap.get(lane.id)?.isStale) return false;
      } else if (filter !== 'ALL' && lane.direction !== filter) {
        return false;
      }
      if (!q) return true;
      return (
        lane.name.toLowerCase().includes(q) ||
        lane.pol.toLowerCase().includes(q) ||
        lane.pod.toLowerCase().includes(q) ||
        (lane.carrier || '').toLowerCase().includes(q) ||
        (lane.commodity || '').toLowerCase().includes(q)
      );
    });
  }, [lanes, filter, searchText, freshnessMap]);

  const openCreateModal = (direction: TradeLaneDirection = 'EXPORT') => {
    setModalDraft({
      companyId,
      customerId: customer.id,
      customerCode: customer.code,
      customerName: customer.companyName || customer.customerName,
      name: '',
      direction,
      serviceMode: 'SEA_FCL',
      incoterm: 'FOB',
      pol: direction === 'EXPORT' ? 'Cát Lái, TP.HCM' : '',
      pod: direction === 'IMPORT' ? 'Cát Lái, TP.HCM' : '',
      containerType: "40'HC",
      defaultQuantity: 1,
      carrier: '',
      transitTime: '',
      freeTime: '7 days Dem/Det',
      commodity: '',
      items: [],
      defaultTerms: {
        incoterm: 'FOB',
        validityDays: 14,
        paymentTerm: 'Thanh toán 100% trước khi phát hành B/L.',
        exclusionsNotes: '',
      },
      isDefault: lanes.length === 0,
    });
  };

  const openEditModal = (lane: CustomerTradeLane) => {
    setModalDraft({
      id: lane.id,
      companyId: lane.companyId || companyId,
      customerId: lane.customerId,
      customerCode: lane.customerCode,
      customerName: lane.customerName,
      name: lane.name,
      direction: lane.direction,
      serviceMode: lane.serviceMode,
      incoterm: lane.incoterm,
      pol: lane.pol,
      pod: lane.pod,
      doorAddress: lane.doorAddress,
      containerType: lane.containerType,
      defaultQuantity: lane.defaultQuantity,
      carrier: lane.carrier,
      transitTime: lane.transitTime,
      freeTime: lane.freeTime,
      commodity: lane.commodity,
      hsCode: lane.hsCode,
      specialNotes: lane.specialNotes,
      items: lane.items || [],
      defaultTerms: { ...lane.defaultTerms },
      estimatedTotalUsd: lane.estimatedTotalUsd,
      estimatedTotalVnd: lane.estimatedTotalVnd,
      estimatedProfitUsd: lane.estimatedProfitUsd,
      estimatedMarginPercent: lane.estimatedMarginPercent,
      isDefault: lane.isDefault,
      lastQuotedNumber: lane.lastQuotedNumber,
    });
  };

  const handleRefreshFromMasterRate = (lane: CustomerTradeLane, match: LaneRateMatchResult) => {
    const refreshedDraft = buildRefreshedLaneDraftFromMasterRate(lane, match);
    CustomerTradeLaneService.upsertLane(refreshedDraft, actorName);
    reloadLanes();
    flashNotice(
      `Đã cập nhật giá cước nền mới (${formatMoney(match.newFreightCost, match.currency)}) cho tuyến ${lane.pol} → ${lane.pod}.`
    );
  };

  const handleQuickSaveSuggestion = (draft: CustomerTradeLaneDraft) => {
    const saved = CustomerTradeLaneService.upsertLane(draft, actorName);
    reloadLanes();
    flashNotice(`Đã lưu tuyến gợi ý "${saved.name}" vào hồ sơ khách hàng.`);
  };

  return (
    <div className="space-y-4">
      {noticeText && (
        <div className="px-3.5 py-2.5 rounded-xl border border-emerald-200 bg-emerald-50 text-xs font-semibold text-emerald-800 flex items-center gap-2">
          <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
          <span>{noticeText}</span>
        </div>
      )}

      {/* Top Toolbar */}
      <div className="bg-white rounded-xl border border-slate-200 p-4 flex flex-col lg:flex-row lg:items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-3">
          <div className="flex items-center gap-1 p-1 bg-slate-100 rounded-lg overflow-x-auto">
            {(
              [
                { key: 'ALL', label: `Tất cả (${counts.all})` },
                { key: 'EXPORT', label: `Xuất khẩu (${counts.EXPORT})` },
                { key: 'IMPORT', label: `Nhập khẩu (${counts.IMPORT})` },
                { key: 'DOMESTIC', label: `Nội địa (${counts.DOMESTIC})` },
                ...(counts.STALE > 0
                  ? [{ key: 'STALE', label: `Cần cập nhật (${counts.STALE})` }]
                  : []),
              ] as { key: DirectionFilter; label: string }[]
            ).map((tab) => (
              <button
                key={tab.key}
                type="button"
                onClick={() => setFilter(tab.key)}
                className={`px-3 py-1.5 text-xs font-semibold rounded-md transition-colors cursor-pointer whitespace-nowrap ${
                  filter === tab.key
                    ? tab.key === 'STALE'
                      ? 'bg-amber-600 text-white shadow-xs'
                      : 'bg-white text-slate-900 shadow-xs'
                    : tab.key === 'STALE'
                    ? 'text-amber-800 hover:bg-amber-50'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                {tab.label}
              </button>
            ))}
          </div>

          <div className="relative">
            <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="text"
              value={searchText}
              onChange={(e) => setSearchText(e.target.value)}
              placeholder="Tìm cảng, hãng tàu, hàng hóa..."
              className="pl-8 pr-3 py-1.5 rounded-lg border border-slate-200 bg-slate-50 focus:bg-white text-xs text-slate-900 w-52 focus:outline-none focus:ring-2 focus:ring-blue-600/20 focus:border-blue-600"
            />
          </div>
        </div>

        <button
          type="button"
          onClick={() =>
            openCreateModal(
              filter === 'IMPORT' ? 'IMPORT' : filter === 'DOMESTIC' ? 'DOMESTIC' : 'EXPORT'
            )
          }
          className="inline-flex items-center justify-center gap-1.5 px-3.5 py-2 rounded-lg bg-blue-600 hover:bg-blue-700 text-xs font-semibold text-white transition-colors cursor-pointer whitespace-nowrap shrink-0"
        >
          <Plus className="w-3.5 h-3.5" />
          <span>Tạo tuyến mới</span>
        </button>
      </div>

      {/* Auto-detected repeated routes from quote history */}
      {suggestedLanes.length > 0 && (
        <div className="bg-white rounded-xl border border-indigo-200/80 p-4 space-y-3">
          <div className="flex items-center justify-between gap-2 flex-wrap">
            <div className="flex items-center gap-2 text-xs font-bold text-slate-900">
              <Sparkles className="w-4 h-4 text-indigo-600 shrink-0" />
              <span>
                Phát hiện {suggestedLanes.length} tuyến lặp lại từ lịch sử báo giá (chưa lưu thành tuyến quen)
              </span>
            </div>
            <span className="text-[11px] text-slate-500">
              Tự động gom các hành trình khách đã báo giá ≥ 2 lần
            </span>
          </div>

          <div className="divide-y divide-slate-100">
            {suggestedLanes.map((s) => (
              <div
                key={s.key}
                className="py-2.5 flex flex-col sm:flex-row sm:items-center justify-between gap-2"
              >
                <div className="min-w-0">
                  <div className="text-xs font-bold text-slate-900 flex items-center gap-1.5 flex-wrap">
                    <span>{s.pol}</span>
                    <ArrowRight className="w-3 h-3 text-slate-400 shrink-0" />
                    <span>{s.pod}</span>
                  </div>
                  <div className="text-[11px] text-slate-500 flex items-center gap-1.5 flex-wrap mt-0.5 font-mono tabular-nums">
                    <span className="font-sans">{TRANSPORT_MODE_SHORT_VI[s.serviceMode]}</span>
                    <span>·</span>
                    <span className="font-sans">{s.containerType}</span>
                    <span>·</span>
                    <span>{s.quoteCount} báo giá</span>
                    {s.lastQuotedDate && (
                      <>
                        <span>·</span>
                        <span>Gần nhất {s.lastQuotedDate}</span>
                      </>
                    )}
                    {s.avgTotalUsd > 0 && (
                      <>
                        <span>·</span>
                        <span>TB {formatUSD(s.avgTotalUsd)}</span>
                      </>
                    )}
                  </div>
                </div>

                <div className="flex items-center gap-1.5 shrink-0">
                  <button
                    type="button"
                    onClick={() => handleQuickSaveSuggestion(s.draft)}
                    className="px-2.5 py-1.5 rounded-lg bg-indigo-600 hover:bg-indigo-700 text-white text-[11px] font-semibold transition-colors cursor-pointer whitespace-nowrap"
                  >
                    Lưu thành tuyến quen
                  </button>
                  <button
                    type="button"
                    onClick={() => setModalDraft(s.draft)}
                    className="px-2.5 py-1.5 rounded-lg border border-slate-200 bg-white hover:bg-slate-50 text-slate-700 text-[11px] font-semibold transition-colors cursor-pointer whitespace-nowrap"
                  >
                    Xem & sửa
                  </button>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Saved Lane List */}
      {filteredLanes.length === 0 ? (
        <div className="bg-white rounded-xl border border-dashed border-slate-300 py-14 px-6 text-center space-y-2.5">
          <Route className="w-8 h-8 text-slate-300 mx-auto" />
          <p className="text-sm font-semibold text-slate-800">
            {lanes.length === 0
              ? 'Chưa có tuyến vận chuyển quen thuộc nào cho khách hàng này'
              : 'Không tìm thấy tuyến phù hợp với bộ lọc'}
          </p>
          <p className="text-xs text-slate-500 max-w-md mx-auto">
            Tạo sẵn các tuyến khách hàng thường xuyên Xuất khẩu hoặc Nhập khẩu để báo giá lại chỉ với 1 cú bấm.
          </p>
          {lanes.length === 0 && (
            <div className="pt-2 flex items-center justify-center gap-2">
              <button
                type="button"
                onClick={() => openCreateModal('EXPORT')}
                className="px-3.5 py-1.5 rounded-lg bg-blue-600 hover:bg-blue-700 text-xs font-semibold text-white cursor-pointer"
              >
                + Tuyến Xuất khẩu
              </button>
              <button
                type="button"
                onClick={() => openCreateModal('IMPORT')}
                className="px-3.5 py-1.5 rounded-lg border border-slate-200 bg-white hover:bg-slate-50 text-xs font-semibold text-slate-700 cursor-pointer"
              >
                + Tuyến Nhập khẩu
              </button>
            </div>
          )}
        </div>
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-3.5">
          {filteredLanes.map((lane) => {
            const meta = TRADE_LANE_DIRECTION_META[lane.direction];
            const freshness = freshnessMap.get(lane.id) || evaluateLaneFreshness(lane);
            const rateMatch = rateMatchMap.get(lane.id);
            const isDeleting = confirmDeleteId === lane.id;

            return (
              <div
                key={lane.id}
                className={`bg-white rounded-xl border p-4 flex flex-col justify-between gap-3 transition-colors ${
                  freshness.isStale
                    ? 'border-amber-300/90 hover:border-amber-400'
                    : 'border-slate-200 hover:border-slate-300'
                }`}
              >
                <div className="space-y-2">
                  {/* Top line: direction & metadata as quiet text */}
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <div className="text-[11px] text-slate-500 flex items-center gap-1.5 flex-wrap">
                        <span
                          className={`font-bold ${
                            lane.direction === 'EXPORT'
                              ? 'text-blue-700'
                              : lane.direction === 'IMPORT'
                              ? 'text-emerald-700'
                              : 'text-amber-700'
                          }`}
                        >
                          {meta.labelVi}
                        </span>
                        <span>·</span>
                        <span>{TRANSPORT_MODE_SHORT_VI[lane.serviceMode]}</span>
                        <span>·</span>
                        <span>{lane.containerType}</span>
                        <span>·</span>
                        <span>{lane.incoterm}</span>
                        {lane.usageCount > 0 && (
                          <>
                            <span>·</span>
                            <span className="font-mono tabular-nums">
                              Dùng {lane.usageCount} lần
                            </span>
                          </>
                        )}
                      </div>
                      <h4 className="text-sm font-bold text-slate-900 mt-1 flex items-center gap-1.5 flex-wrap">
                        {lane.isDefault && (
                          <Star className="w-3.5 h-3.5 text-amber-500 fill-amber-400 shrink-0" />
                        )}
                        <span>{lane.pol || 'POL'}</span>
                        <ArrowRight className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                        <span>{lane.pod || 'POD'}</span>
                      </h4>
                      {lane.name && (
                        <p className="text-xs text-slate-500 truncate mt-0.5">{lane.name}</p>
                      )}
                    </div>

                    <button
                      type="button"
                      onClick={() => {
                        CustomerTradeLaneService.toggleDefaultLane(lane.id);
                        reloadLanes();
                      }}
                      className="p-1.5 rounded-lg hover:bg-amber-50 text-slate-400 hover:text-amber-600 transition-colors cursor-pointer shrink-0"
                      title={lane.isDefault ? 'Bỏ ghim mặc định' : 'Đặt làm tuyến mặc định'}
                    >
                      <Star
                        className={`w-4 h-4 ${
                          lane.isDefault ? 'text-amber-500 fill-amber-400' : ''
                        }`}
                      />
                    </button>
                  </div>

                  {/* Specs */}
                  <div className="text-xs text-slate-600 space-y-1 pt-2 border-t border-slate-100">
                    <div className="flex flex-wrap gap-x-3 gap-y-0.5">
                      {lane.carrier && (
                        <span>
                          Hãng: <strong className="text-slate-800">{lane.carrier}</strong>
                        </span>
                      )}
                      {lane.transitTime && (
                        <span>
                          T/T: <strong className="text-slate-800">{lane.transitTime}</strong>
                        </span>
                      )}
                      {lane.freeTime && (
                        <span>
                          Free: <strong className="text-slate-800">{lane.freeTime}</strong>
                        </span>
                      )}
                      <span>
                        SL:{' '}
                        <strong className="font-mono tabular-nums text-slate-800">
                          {lane.defaultQuantity}
                        </strong>
                      </span>
                    </div>
                    {lane.commodity && (
                      <p className="truncate">
                        Hàng: <span className="text-slate-800">{lane.commodity}</span>
                        {lane.hsCode ? ` · HS ${lane.hsCode}` : ''}
                      </p>
                    )}
                    {lane.doorAddress && (
                      <p className="truncate">
                        Kho: <span className="text-slate-800">{lane.doorAddress}</span>
                      </p>
                    )}
                    {lane.specialNotes && (
                      <p className="text-[11px] text-slate-500 line-clamp-2">{lane.specialNotes}</p>
                    )}
                  </div>

                  {/* Freshness warning & live Master Rate sync prompt */}
                  {freshness.isStale && (
                    <div className="flex items-center gap-1.5 text-[11px] font-medium text-amber-800 bg-amber-50/80 border border-amber-200/80 rounded-lg px-2.5 py-1.5">
                      <AlertTriangle className="w-3.5 h-3.5 text-amber-600 shrink-0" />
                      <span>
                        {freshness.labelVi} — nên kiểm tra lại giá mua trước khi gửi khách.
                      </span>
                    </div>
                  )}

                  {rateMatch && rateMatch.hasPriceChange && (
                    <div className="flex items-center justify-between gap-2 flex-wrap bg-sky-50/80 border border-sky-200/80 rounded-lg px-2.5 py-1.5">
                      <div className="text-[11px] text-sky-900 min-w-0">
                        <span className="font-semibold">Biểu cước nền mới:</span>{' '}
                        <span className="font-mono tabular-nums font-bold">
                          {formatMoney(rateMatch.newFreightCost, rateMatch.currency)}
                        </span>
                        {rateMatch.oldFreightCost > 0 && (
                          <span className="text-sky-700 font-mono tabular-nums">
                            {' '}
                            (cũ {formatMoney(rateMatch.oldFreightCost, rateMatch.currency)},{' '}
                            {rateMatch.costDelta > 0 ? '+' : ''}
                            {formatMoney(rateMatch.costDelta, rateMatch.currency)})
                          </span>
                        )}
                        {rateMatch.preservedMarkupPercent !== null && (
                          <span className="text-sky-800">
                            {' '}
                            · Giữ lãi {rateMatch.preservedMarkupPercent}% → bán{' '}
                            <strong className="font-mono tabular-nums">
                              {formatMoney(rateMatch.recommendedSell, rateMatch.currency)}
                            </strong>
                          </span>
                        )}
                      </div>
                      <button
                        type="button"
                        onClick={() => handleRefreshFromMasterRate(lane, rateMatch)}
                        className="inline-flex items-center gap-1 px-2 py-1 rounded-md bg-sky-600 hover:bg-sky-700 text-white text-[11px] font-semibold transition-colors cursor-pointer whitespace-nowrap shrink-0"
                      >
                        <RefreshCw className="w-3 h-3" />
                        <span>Cập nhật giá nền</span>
                      </button>
                    </div>
                  )}

                  {!freshness.isStale && rateMatch && !rateMatch.hasPriceChange && (
                    <div className="text-[11px] text-slate-500 flex items-center gap-1">
                      <CheckCircle2 className="w-3 h-3 text-emerald-600 shrink-0" />
                      <span>
                        {freshness.labelVi} · Khớp giá cước nền hiện hành
                        {rateMatch.effectiveTo ? ` (HL đến ${rateMatch.effectiveTo})` : ''}
                      </span>
                    </div>
                  )}
                </div>

                {/* Footer metrics + actions */}
                <div className="pt-2.5 border-t border-slate-100 flex items-center justify-between gap-2 flex-wrap">
                  <div className="text-xs font-mono tabular-nums text-slate-700">
                    {lane.items.length > 0 ? (
                      <>
                        <span className="font-bold text-slate-900">
                          {formatUSD(lane.estimatedTotalUsd)}
                        </span>
                        <span className="text-slate-400 mx-1">·</span>
                        <span className="text-slate-500 text-[11px]">
                          {lane.items.length} phí · {formatVND(lane.estimatedTotalVnd)}
                        </span>
                      </>
                    ) : (
                      <span className="text-slate-400 font-sans text-[11px]">
                        Chưa gắn phí mặc định
                      </span>
                    )}
                  </div>

                  <div className="flex items-center gap-1.5 shrink-0">
                    {isDeleting ? (
                      <>
                        <button
                          type="button"
                          onClick={() => {
                            CustomerTradeLaneService.softDeleteLane(lane.id);
                            setConfirmDeleteId(null);
                            reloadLanes();
                          }}
                          className="px-2 py-1 rounded-md bg-rose-600 text-white text-[11px] font-semibold cursor-pointer"
                        >
                          Xác nhận xóa
                        </button>
                        <button
                          type="button"
                          onClick={() => setConfirmDeleteId(null)}
                          className="px-2 py-1 rounded-md bg-slate-100 text-slate-700 text-[11px] font-semibold cursor-pointer"
                        >
                          Hủy
                        </button>
                      </>
                    ) : (
                      <>
                        {onApplyLane && (
                          <button
                            type="button"
                            onClick={() => onApplyLane(lane, 'OVERWRITE_CURRENT')}
                            className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-blue-600 hover:bg-blue-700 text-white text-[11px] font-semibold transition-colors cursor-pointer whitespace-nowrap"
                          >
                            <Zap className="w-3 h-3" />
                            <span>Báo giá ngay</span>
                          </button>
                        )}
                        <button
                          type="button"
                          onClick={() => openEditModal(lane)}
                          className="p-1.5 rounded-lg border border-slate-200 hover:bg-slate-100 text-slate-600 transition-colors cursor-pointer"
                          title="Chỉnh sửa tuyến"
                        >
                          <Pencil className="w-3.5 h-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={() => setConfirmDeleteId(lane.id)}
                          className="p-1.5 rounded-lg border border-slate-200 hover:bg-rose-50 text-slate-500 hover:text-rose-600 transition-colors cursor-pointer"
                          title="Xóa mềm tuyến"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </>
                    )}
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      )}

      {modalDraft && (
        <CustomerTradeLaneModal
          isOpen={Boolean(modalDraft)}
          onClose={() => setModalDraft(null)}
          initialDraft={modalDraft}
          actorName={actorName}
          onSaved={() => reloadLanes()}
        />
      )}
    </div>
  );
};
