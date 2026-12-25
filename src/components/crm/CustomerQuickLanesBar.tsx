import React, { useMemo, useState } from 'react';
import {
  AlertTriangle,
  ArrowRight,
  BookmarkPlus,
  ChevronDown,
  RefreshCw,
  Route,
  Settings2,
  Sparkles,
  Star,
} from 'lucide-react';
import {
  CustomerTradeLane,
  CustomerTradeLaneApplyMode,
  CustomerTradeLaneDraft,
  TradeLaneDirection,
  TRADE_LANE_DIRECTION_META,
  TRANSPORT_MODE_SHORT_VI,
} from '../../types/customerTradeLane';
import {
  evaluateLaneFreshness,
  LaneRateMatchResult,
  SuggestedTradeLaneFromHistory,
} from '../../services/crm/customerTradeLaneIntelligence';

type FilterKey = 'ALL' | TradeLaneDirection;

interface CustomerQuickLanesBarProps {
  customerName: string;
  lanes: CustomerTradeLane[];
  suggestedLanes?: SuggestedTradeLaneFromHistory[];
  laneRateMatches?: Map<string, LaneRateMatchResult>;
  canSaveCurrentQuote?: boolean;
  onApplyLane: (lane: CustomerTradeLane, mode: CustomerTradeLaneApplyMode) => void;
  onSaveCurrentQuoteAsLane?: () => void;
  onQuickSaveSuggestedLane?: (draft: CustomerTradeLaneDraft) => void;
  onRefreshLaneRate?: (lane: CustomerTradeLane, match: LaneRateMatchResult) => void;
  onOpenManager?: () => void;
}

function shortPort(port?: string): string {
  const clean = (port || '').trim();
  if (!clean) return '—';
  const main = clean.split(',')[0].trim();
  return main.length > 20 ? `${main.slice(0, 18)}…` : main;
}

export const CustomerQuickLanesBar: React.FC<CustomerQuickLanesBarProps> = ({
  customerName,
  lanes,
  suggestedLanes = [],
  laneRateMatches,
  canSaveCurrentQuote = false,
  onApplyLane,
  onSaveCurrentQuoteAsLane,
  onQuickSaveSuggestedLane,
  onRefreshLaneRate,
  onOpenManager,
}) => {
  const [filter, setFilter] = useState<FilterKey>('ALL');
  const [openMenuId, setOpenMenuId] = useState<string | null>(null);

  const counts = useMemo(() => {
    let exp = 0;
    let imp = 0;
    let dom = 0;
    for (const l of lanes) {
      if (l.direction === 'EXPORT') exp++;
      else if (l.direction === 'IMPORT') imp++;
      else dom++;
    }
    return { all: lanes.length, EXPORT: exp, IMPORT: imp, DOMESTIC: dom };
  }, [lanes]);

  const filteredLanes = useMemo(() => {
    if (filter === 'ALL') return lanes;
    return lanes.filter((l) => l.direction === filter);
  }, [lanes, filter]);

  const topSuggestions = suggestedLanes.slice(0, 2);

  if (!customerName.trim()) return null;

  return (
    <div className="px-4 py-3 border-t border-slate-100 bg-slate-50/70 rounded-b-2xl space-y-2.5">
      {/* Header Row */}
      <div className="flex items-center justify-between gap-2 flex-wrap">
        <div className="flex items-center gap-2 min-w-0 flex-wrap">
          <div className="flex items-center gap-1.5 text-xs font-bold text-slate-800 whitespace-nowrap">
            <Route className="w-3.5 h-3.5 text-blue-600 shrink-0" />
            <span>Tuyến quen của khách</span>
            <span className="font-mono font-medium text-slate-500 tabular-nums">
              · {lanes.length}
            </span>
          </div>

          {lanes.length > 0 && (
            <div className="flex items-center gap-1 p-0.5 bg-slate-200/70 rounded-lg">
              {(
                [
                  { key: 'ALL', label: `Tất cả (${counts.all})` },
                  ...(counts.EXPORT > 0 ? [{ key: 'EXPORT', label: `Xuất (${counts.EXPORT})` }] : []),
                  ...(counts.IMPORT > 0 ? [{ key: 'IMPORT', label: `Nhập (${counts.IMPORT})` }] : []),
                  ...(counts.DOMESTIC > 0 ? [{ key: 'DOMESTIC', label: `Nội địa (${counts.DOMESTIC})` }] : []),
                ] as { key: FilterKey; label: string }[]
              ).map((tab) => (
                <button
                  key={tab.key}
                  type="button"
                  onClick={() => setFilter(tab.key)}
                  className={`px-2 py-0.5 text-[11px] font-semibold rounded-md transition-colors cursor-pointer whitespace-nowrap ${
                    filter === tab.key
                      ? 'bg-white text-slate-900 shadow-xs'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  {tab.label}
                </button>
              ))}
            </div>
          )}
        </div>

        <div className="flex items-center gap-1.5 shrink-0">
          {onSaveCurrentQuoteAsLane && canSaveCurrentQuote && (
            <button
              type="button"
              onClick={onSaveCurrentQuoteAsLane}
              className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg border border-blue-200 bg-white hover:bg-blue-50 text-[11px] font-semibold text-blue-700 transition-colors cursor-pointer whitespace-nowrap"
              title="Lưu tuyến đường và bộ phí đang lập thành tuyến quen của khách hàng này"
            >
              <BookmarkPlus className="w-3.5 h-3.5 shrink-0" />
              <span>Lưu tuyến này</span>
            </button>
          )}
          {onOpenManager && (
            <button
              type="button"
              onClick={onOpenManager}
              className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg border border-slate-200 bg-white hover:bg-slate-100 text-[11px] font-semibold text-slate-700 transition-colors cursor-pointer whitespace-nowrap"
              title="Mở quản lý toàn bộ tuyến thường xuyên trong Khách hàng 360°"
            >
              <Settings2 className="w-3 h-3 shrink-0" />
              <span>Quản lý</span>
            </button>
          )}
        </div>
      </div>

      {/* Saved Lane Chips / Cards */}
      {lanes.length === 0 ? (
        <p className="text-[11px] text-slate-500">
          Khách hàng này chưa có tuyến quen. Bấm <span className="font-semibold text-slate-700">Lưu tuyến này</span> sau khi nhập POL/POD hoặc mở <span className="font-semibold text-slate-700">Quản lý</span> để tạo sẵn các tuyến Xuất/Nhập khẩu.
        </p>
      ) : (
        <div className="flex flex-wrap gap-2">
          {filteredLanes.map((lane) => {
            const meta = TRADE_LANE_DIRECTION_META[lane.direction];
            const freshness = evaluateLaneFreshness(lane);
            const rateMatch = laneRateMatches?.get(lane.id);
            const hasNewRate = Boolean(rateMatch && rateMatch.hasPriceChange);
            const isMenuOpen = openMenuId === lane.id;

            return (
              <div
                key={lane.id}
                className={`relative flex items-center gap-2 pl-2.5 pr-1.5 py-1.5 rounded-xl border bg-white transition-colors max-w-full ${
                  freshness.isStale
                    ? 'border-amber-300/90 hover:border-amber-400'
                    : hasNewRate
                    ? 'border-sky-300/90 hover:border-sky-400'
                    : 'border-slate-200 hover:border-blue-300'
                }`}
              >
                <div className="min-w-0">
                  <div className="flex items-center gap-1.5 text-xs font-semibold text-slate-900">
                    {lane.isDefault && (
                      <Star className="w-3 h-3 text-amber-500 fill-amber-400 shrink-0" />
                    )}
                    <span
                      className={`text-[10px] font-bold shrink-0 ${
                        lane.direction === 'EXPORT'
                          ? 'text-blue-700'
                          : lane.direction === 'IMPORT'
                          ? 'text-emerald-700'
                          : 'text-amber-700'
                      }`}
                    >
                      {meta.shortVi}
                    </span>
                    <span className="truncate max-w-[140px]" title={lane.pol}>
                      {shortPort(lane.pol)}
                    </span>
                    <ArrowRight className="w-3 h-3 text-slate-400 shrink-0" />
                    <span className="truncate max-w-[140px]" title={lane.pod}>
                      {shortPort(lane.pod)}
                    </span>
                  </div>
                  <div className="text-[11px] text-slate-500 flex items-center gap-1 mt-0.5 flex-wrap">
                    <span>{TRANSPORT_MODE_SHORT_VI[lane.serviceMode]}</span>
                    <span>·</span>
                    <span>{lane.containerType}</span>
                    <span>·</span>
                    <span>{lane.incoterm}</span>
                    {lane.carrier && (
                      <>
                        <span>·</span>
                        <span className="truncate max-w-[80px]">{lane.carrier}</span>
                      </>
                    )}
                    {lane.items.length > 0 && (
                      <>
                        <span>·</span>
                        <span className="font-mono tabular-nums">{lane.items.length} phí</span>
                      </>
                    )}
                    {freshness.isStale && (
                      <>
                        <span>·</span>
                        <span
                          className="inline-flex items-center gap-0.5 text-amber-700 font-medium"
                          title="Tuyến đã lâu chưa cập nhật — nên kiểm tra lại giá mua trước khi gửi khách"
                        >
                          <AlertTriangle className="w-2.5 h-2.5 shrink-0" />
                          {freshness.labelVi}
                        </span>
                      </>
                    )}
                    {hasNewRate && rateMatch && (
                      <>
                        <span>·</span>
                        <span className="text-sky-700 font-semibold">
                          Có giá nền mới
                        </span>
                      </>
                    )}
                  </div>
                </div>

                <div className="flex items-center shrink-0 pl-1 border-l border-slate-100">
                  <button
                    type="button"
                    onClick={() => {
                      setOpenMenuId(null);
                      onApplyLane(lane, 'OVERWRITE_CURRENT');
                    }}
                    className="px-2 py-1 rounded-l-md bg-blue-50 hover:bg-blue-600 text-blue-700 hover:text-white text-[11px] font-semibold transition-colors cursor-pointer whitespace-nowrap"
                    title="Áp dụng toàn bộ tuyến, điều khoản và bộ phí của khách"
                  >
                    Áp dụng
                  </button>
                  <button
                    type="button"
                    onClick={() => setOpenMenuId(isMenuOpen ? null : lane.id)}
                    className="px-1 py-1 rounded-r-md bg-blue-50 hover:bg-blue-100 text-blue-700 transition-colors cursor-pointer border-l border-blue-200/70"
                    title="Tùy chọn áp dụng"
                    aria-label="Tùy chọn áp dụng"
                  >
                    <ChevronDown className="w-3 h-3" />
                  </button>
                </div>

                {isMenuOpen && (
                  <div
                    className="absolute right-0 top-full mt-1 z-40 w-56 bg-white rounded-xl border border-slate-200 shadow-xl py-1 text-xs"
                    onMouseLeave={() => setOpenMenuId(null)}
                  >
                    <button
                      type="button"
                      onClick={() => {
                        setOpenMenuId(null);
                        onApplyLane(lane, 'OVERWRITE_CURRENT');
                      }}
                      className="w-full text-left px-3 py-1.5 hover:bg-slate-50 text-slate-800 font-medium cursor-pointer"
                    >
                      Ghi đè tuyến & bộ phí
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setOpenMenuId(null);
                        onApplyLane(lane, 'ROUTE_ONLY');
                      }}
                      className="w-full text-left px-3 py-1.5 hover:bg-slate-50 text-slate-700 cursor-pointer"
                    >
                      Chỉ nạp tuyến (giữ phí cũ)
                    </button>
                    {lane.items.length > 0 && (
                      <button
                        type="button"
                        onClick={() => {
                          setOpenMenuId(null);
                          onApplyLane(lane, 'APPEND_ITEMS_ONLY');
                        }}
                        className="w-full text-left px-3 py-1.5 hover:bg-slate-50 text-slate-700 cursor-pointer"
                      >
                        Cộng thêm {lane.items.length} dòng phí
                      </button>
                    )}
                    {hasNewRate && rateMatch && onRefreshLaneRate && (
                      <button
                        type="button"
                        onClick={() => {
                          setOpenMenuId(null);
                          onRefreshLaneRate(lane, rateMatch);
                        }}
                        className="w-full text-left px-3 py-1.5 hover:bg-sky-50 text-sky-700 font-semibold border-t border-slate-100 flex items-center gap-1.5 cursor-pointer"
                      >
                        <RefreshCw className="w-3 h-3 shrink-0" />
                        <span>Cập nhật giá cước nền mới</span>
                      </button>
                    )}
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}

      {/* Auto-detected repeated routes from quote history */}
      {topSuggestions.length > 0 && onQuickSaveSuggestedLane && (
        <div className="pt-2 border-t border-slate-200/70 flex items-center justify-between gap-2 flex-wrap">
          <div className="flex items-center gap-2 flex-wrap min-w-0 text-[11px] text-slate-600">
            <span className="inline-flex items-center gap-1 font-semibold text-indigo-700 shrink-0">
              <Sparkles className="w-3 h-3 shrink-0" />
              <span>Gợi ý từ lịch sử:</span>
            </span>
            {topSuggestions.map((s) => (
              <div
                key={s.key}
                className="inline-flex items-center gap-1.5 pl-2 pr-1 py-0.5 rounded-lg border border-indigo-200/80 bg-indigo-50/50 text-slate-800"
              >
                <span className="truncate max-w-[115px] font-medium">{shortPort(s.pol)}</span>
                <ArrowRight className="w-2.5 h-2.5 text-indigo-400 shrink-0" />
                <span className="truncate max-w-[115px] font-medium">{shortPort(s.pod)}</span>
                <span className="text-slate-500 font-mono tabular-nums">
                  · {s.quoteCount} BG
                </span>
                <button
                  type="button"
                  onClick={() => onQuickSaveSuggestedLane(s.draft)}
                  className="ml-0.5 px-1.5 py-0.5 rounded bg-indigo-600 hover:bg-indigo-700 text-white font-semibold text-[10px] transition-colors cursor-pointer whitespace-nowrap"
                >
                  + Lưu
                </button>
              </div>
            ))}
          </div>
          {suggestedLanes.length > 2 && onOpenManager && (
            <button
              type="button"
              onClick={onOpenManager}
              className="text-[11px] font-semibold text-indigo-700 hover:underline cursor-pointer shrink-0"
            >
              +{suggestedLanes.length - 2} gợi ý khác
            </button>
          )}
        </div>
      )}
    </div>
  );
};
