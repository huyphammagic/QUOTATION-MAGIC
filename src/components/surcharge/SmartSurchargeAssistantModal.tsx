import React, { useState, useMemo, useEffect } from 'react';
import { QuoteData, LineItem, SurchargeItem } from '../../types/logistics';
import { SmartSurchargeEngine } from '../../services/surcharge/smartSurchargeEngine';
import { SmartSurchargeSuggestion } from '../../types/smartSurcharge';
import { formatUSD, formatVND, formatPercent } from '../../utils/formatters';
import { 
  Sparkles, 
  Plus, 
  Check, 
  X, 
  Fuel, 
  Calendar, 
  ShieldCheck, 
  AlertCircle, 
  Anchor, 
  Plane, 
  Truck, 
  Box, 
  Zap, 
  Info,
  Layers,
  ArrowRight,
  TrendingUp,
  FileCheck,
  CheckCircle2,
  BookOpen,
  HelpCircle
} from 'lucide-react';
import { SmartSurchargeGuideOverlay } from './SmartSurchargeGuideOverlay';
import { getUiPreferences, updateUiPreferences } from '../../services/firebase/cloudStorageVaultService';
import { saveUserPreferencesToFirestore, subscribeToUserPreferences } from '../../services/firebase/firestoreService';

interface SmartSurchargeAssistantModalProps {
  isOpen: boolean;
  onClose: () => void;
  quote: QuoteData;
  onApplySuggestions: (suggestions: SmartSurchargeSuggestion[]) => void;
  customSurcharges?: SurchargeItem[];
}

export const SmartSurchargeAssistantModal: React.FC<SmartSurchargeAssistantModalProps> = ({
  isOpen,
  onClose,
  quote,
  onApplySuggestions,
  customSurcharges = [],
}) => {
  const [selectedIds, setSelectedIds] = useState<Set<string>>(new Set());
  const [filterCategory, setFilterCategory] = useState<string>('ALL');
  const [isGuideOpen, setIsGuideOpen] = useState(false);
  const [guideInitialStep, setGuideInitialStep] = useState(0);
  const [guideSelectedCode, setGuideSelectedCode] = useState<string | undefined>(undefined);
  const [guideBannerDismissed, setGuideBannerDismissed] = useState<boolean>(() => {
    return Boolean(getUiPreferences().smartSurchargeGuideDismissed);
  });

  const analysis = useMemo(() => {
    return SmartSurchargeEngine.analyzeQuote(quote, customSurcharges);
  }, [quote, customSurcharges]);

  // Keep guide dismissal synced with Firestore/Cloud Vault across devices
  useEffect(() => {
    const unsub = subscribeToUserPreferences((prefs) => {
      if (typeof prefs.smartSurchargeGuideDismissed === 'boolean') {
        setGuideBannerDismissed(prefs.smartSurchargeGuideDismissed);
        updateUiPreferences({ smartSurchargeGuideDismissed: prefs.smartSurchargeGuideDismissed });
      }
    });
    return () => unsub();
  }, []);

  // Default select all unapplied suggestions when modal opens
  useEffect(() => {
    if (isOpen) {
      const initialIds = new Set(
        analysis.suggestions.filter(s => !s.isAlreadyAdded).map(s => s.id)
      );
      setSelectedIds(initialIds);
    } else {
      setIsGuideOpen(false);
    }
  }, [isOpen, analysis]);

  useEffect(() => {
    if (!isOpen) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !isGuideOpen) onClose();
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [isOpen, isGuideOpen, onClose]);

  if (!isOpen) return null;

  const openGuide = (stepIndex = 0, surchargeCode?: string) => {
    setGuideInitialStep(stepIndex);
    setGuideSelectedCode(surchargeCode);
    setIsGuideOpen(true);
  };

  const handleToggleAutoDismissGuide = (dismissed: boolean) => {
    setGuideBannerDismissed(dismissed);
    updateUiPreferences({ smartSurchargeGuideDismissed: dismissed });
    saveUserPreferencesToFirestore({ smartSurchargeGuideDismissed: dismissed });
  };

  const toggleSelect = (id: string) => {
    setSelectedIds(prev => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  const handleApplySelected = () => {
    const toApply = analysis.suggestions.filter(s => selectedIds.has(s.id));
    if (toApply.length > 0) {
      onApplySuggestions(toApply);
    }
    onClose();
  };

  const filteredSuggestions = analysis.suggestions.filter(s => {
    if (filterCategory === 'ALL') return true;
    return s.categoryTag === filterCategory;
  });

  const isVnd = quote.quoteCurrency === 'VND';

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-5 bg-[#0B1324]/80 backdrop-blur-xs animate-in fade-in duration-200">
      <div 
        className="w-full max-w-4xl bg-white rounded-2xl border border-slate-200/90 shadow-2xl flex flex-col max-h-[90vh] overflow-hidden"
        role="dialog"
        aria-modal="true"
      >
        {/* Modal Header */}
        <div className="px-5 py-4 border-b border-white/10 bg-[#0B1324] text-white flex items-center justify-between shrink-0">
          <div className="flex items-center gap-3">
            <div className="w-9 h-9 rounded-xl bg-blue-600/20 border border-blue-500/30 text-blue-300 flex items-center justify-center">
              <Sparkles className="w-5 h-5" />
            </div>
            <div>
              <div className="flex items-center gap-2">
                <h3 className="text-sm font-bold text-white tracking-tight">
                  Động Cơ Smart Surcharge - Phân Tích & Gợi Ý Phụ Phí Tuyến Đường
                </h3>
                <span className="text-slate-500">·</span>
                <span className="text-xs font-mono font-semibold text-teal-200 bg-teal-500/20 border border-teal-400/30 px-2 py-0.5 rounded">
                  {quote.shipment.mode}
                </span>
              </div>
              <p className="text-xs text-slate-300 mt-0.5">
                Hải trình: <strong className="text-white">{quote.shipment.pol}</strong> → <strong className="text-white">{quote.shipment.pod}</strong>
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => openGuide(0)}
              className="press-physics-subtle inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold text-blue-200 hover:text-white bg-[#16233F] hover:bg-[#1D2D50] border border-white/15 transition-colors cursor-pointer whitespace-nowrap"
              title="Mở hướng dẫn sử dụng & giải thích lý do gợi ý theo tuyến"
            >
              <HelpCircle className="w-3.5 h-3.5 text-blue-400" />
              <span>Hướng dẫn</span>
            </button>

            <button
              type="button"
              onClick={onClose}
              className="press-physics-subtle p-2 text-slate-400 hover:text-white rounded-lg hover:bg-[#16233F] transition-colors cursor-pointer"
              aria-label="Đóng"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        {/* Route & Seasonality Insights Banner */}
        <div className="px-5 py-3 bg-[#F4F6FA] border-b border-slate-200 flex flex-wrap items-center justify-between gap-3 text-xs">
          <div className="flex items-center gap-3 text-slate-600">
            <div>
              <span className="text-slate-400 text-[11px] uppercase tracking-wider block">Trade Lane:</span>
              <strong className="text-slate-900 font-semibold">{analysis.routeAnalysis.tradeLane}</strong>
            </div>
            <span className="text-slate-300">·</span>
            <div>
              <span className="text-slate-400 text-[11px] uppercase tracking-wider block">Quy cách tải:</span>
              <span className="font-mono text-slate-900 font-semibold">
                {quote.shipment.quantity} {quote.shipment.mode === 'SEA_FCL' ? 'cont' : 'kiện'} ({quote.shipment.containerType})
              </span>
            </div>
            {analysis.routeAnalysis.isPeakSeasonActive && (
              <>
                <span className="text-slate-300">·</span>
                <div className="text-amber-800 font-medium flex items-center gap-1">
                  <Calendar className="w-3.5 h-3.5 text-amber-600" />
                  <span>{analysis.routeAnalysis.peakSeasonName}</span>
                </div>
              </>
            )}
          </div>

          <div className="flex items-center gap-1.5 bg-white border border-slate-200 px-3 py-1 rounded-xl text-xs font-mono">
            <span className="text-slate-500">Ước tính doanh thu bổ sung:</span>
            <strong className="text-emerald-700 font-bold tabular-nums">
              +{formatUSD(analysis.totalPotentialRevenueUsd)}
            </strong>
          </div>
        </div>

        {/* Dismissible Contextual Lane Guide Strip */}
        {!guideBannerDismissed && (
          <div className="px-5 py-2.5 bg-blue-50/80 border-b border-blue-200/70 flex flex-wrap items-center justify-between gap-2.5 text-xs shrink-0">
            <div className="flex items-center gap-2 text-blue-950 min-w-0">
              <BookOpen className="w-4 h-4 text-blue-600 shrink-0" />
              <span className="leading-snug">
                Muốn hiểu vì sao các phụ phí này được đề xuất cho tuyến{' '}
                <strong className="font-mono">{analysis.routeAnalysis.tradeLane}</strong>?
              </span>
            </div>

            <div className="flex items-center gap-2 shrink-0">
              <button
                type="button"
                onClick={() => openGuide(1)}
                className="press-physics-subtle px-2.5 py-1 rounded-lg bg-white hover:bg-blue-100/70 text-blue-800 border border-blue-200 font-semibold transition-colors cursor-pointer whitespace-nowrap"
              >
                Giải thích từng phí
              </button>
              <button
                type="button"
                onClick={() => openGuide(0)}
                className="press-physics-subtle px-2.5 py-1 rounded-lg bg-blue-600 hover:bg-blue-700 text-white font-semibold transition-colors cursor-pointer whitespace-nowrap"
              >
                Xem hướng dẫn 4 bước
              </button>
              <button
                type="button"
                onClick={() => handleToggleAutoDismissGuide(true)}
                className="p-1 text-blue-500 hover:text-blue-800 rounded hover:bg-blue-100/80 transition-colors cursor-pointer"
                title="Ẩn thanh nhắc này"
                aria-label="Ẩn thanh nhắc hướng dẫn"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            </div>
          </div>
        )}

        {/* Filter Pills */}
        <div className="px-5 py-2.5 bg-white border-b border-slate-100 flex items-center gap-2 overflow-x-auto text-xs shrink-0">
          <span className="text-[11px] font-semibold text-slate-500 uppercase tracking-wider shrink-0">Lọc theo:</span>
          {[
            { id: 'ALL', label: 'Tất cả' },
            { id: 'FUEL', label: 'Nhiên liệu (BAF/FSC/LSS)' },
            { id: 'PEAK_SEASON', label: 'Mùa cao điểm (PSS)' },
            { id: 'REGULATORY', label: 'Quy định quốc tế (AMS/ETS)' },
            { id: 'SECURITY', label: 'An ninh & Soi chiếu' },
            { id: 'WAR_RISK', label: 'Vùng rủi ro (WRS)' },
            { id: 'EQUIPMENT', label: 'Vỏ container (CIC)' },
          ].map(f => (
            <button
              key={f.id}
              type="button"
              onClick={() => setFilterCategory(f.id)}
              className={`press-physics-subtle px-2.5 py-1 rounded-lg text-xs font-medium whitespace-nowrap transition-colors cursor-pointer ${
                filterCategory === f.id
                  ? 'bg-[#0B1324] text-white font-semibold'
                  : 'bg-slate-100 text-slate-600 hover:bg-slate-200'
              }`}
            >
              {f.label}
            </button>
          ))}
        </div>

        {/* Scrollable Surcharges List */}
        <div className="flex-1 overflow-y-auto p-5 space-y-3 custom-scrollbar">
          {filteredSuggestions.length === 0 ? (
            <div className="text-center py-12 text-slate-400">
              <CheckCircle2 className="w-10 h-10 mx-auto text-emerald-500 mb-2" />
              <p className="text-sm font-semibold text-slate-700">Không có phụ phí nào trong danh mục này</p>
              <p className="text-xs text-slate-500 mt-1">Toàn bộ phụ phí đã được rà soát hoặc không áp dụng cho cấu hình vận tải hiện tại.</p>
            </div>
          ) : (
            filteredSuggestions.map(sug => {
              const isSelected = selectedIds.has(sug.id);
              const isAlreadyAdded = sug.isAlreadyAdded;
              const isMandatory = sug.confidence === 'MANDATORY';

              return (
                <div
                  key={sug.id}
                  onClick={() => !isAlreadyAdded && toggleSelect(sug.id)}
                  className={`p-4 rounded-xl border transition-all flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4 ${
                    isAlreadyAdded
                      ? 'bg-slate-50/70 border-slate-200/60 opacity-65 cursor-not-allowed'
                      : isSelected
                      ? 'bg-blue-50/60 border-blue-300 ring-1 ring-blue-200 cursor-pointer shadow-2xs'
                      : 'bg-white border-slate-200 hover:border-slate-300 cursor-pointer'
                  }`}
                >
                  {/* Left: Checkbox & Info */}
                  <div className="flex items-start gap-3 min-w-0 flex-1">
                    <input
                      type="checkbox"
                      checked={isSelected || isAlreadyAdded}
                      disabled={isAlreadyAdded}
                      onChange={() => {}}
                      className="mt-1 w-4 h-4 text-blue-600 rounded border-slate-300 focus:ring-blue-500 cursor-pointer shrink-0"
                    />

                    <div className="min-w-0">
                      <div className="flex items-center gap-2 flex-wrap">
                        <span className="font-mono font-bold text-xs bg-[#0B1324] text-white px-2 py-0.5 rounded">
                          {sug.code}
                        </span>
                        <h4 className="text-xs font-bold text-slate-900 truncate">
                          {sug.nameVi}
                        </h4>
                        <span className="text-slate-300">·</span>
                        <span className="text-[11px] text-slate-500 font-mono">
                          {sug.location}
                        </span>
                        {isAlreadyAdded && (
                          <span className="inline-flex items-center gap-1 text-[10px] font-semibold text-emerald-700 bg-emerald-100 px-1.5 py-0.5 rounded">
                            <Check className="w-3 h-3" /> Đã có trong báo giá
                          </span>
                        )}
                        {isMandatory && !isAlreadyAdded && (
                          <span className="text-[10px] font-bold text-rose-600 bg-rose-50 border border-rose-200 px-1.5 py-0.5 rounded">
                            Bắt buộc theo luật
                          </span>
                        )}
                      </div>

                      <p className="text-xs text-slate-600 mt-1 leading-relaxed">
                        {sug.reasonVi}
                      </p>

                      <div className="mt-1.5 flex items-center gap-3 flex-wrap">
                        {sug.regulatoryRef && (
                          <div className="flex items-center gap-1 text-[11px] text-blue-700 font-mono">
                            <BookOpen className="w-3 h-3 text-blue-500" />
                            <span>Căn cứ pháp lý: {sug.regulatoryRef}</span>
                          </div>
                        )}
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            openGuide(1, sug.code);
                          }}
                          className="inline-flex items-center gap-1 text-[11px] font-semibold text-blue-700 hover:text-blue-900 hover:underline cursor-pointer"
                        >
                          <HelpCircle className="w-3 h-3" />
                          <span>Vì sao gợi ý phí này?</span>
                        </button>
                      </div>
                    </div>
                  </div>

                  {/* Right: Pricing & Basis */}
                  <div className="text-left sm:text-right shrink-0 min-w-32">
                    <div className="font-mono font-bold text-sm text-slate-900">
                      {sug.currency === 'USD' ? formatUSD(sug.suggestedUnitPrice) : formatVND(sug.suggestedUnitPrice)}
                      <span className="text-xs text-slate-400 font-normal"> / {sug.unit}</span>
                    </div>
                    <div className="text-[11px] text-slate-500 font-mono mt-0.5">
                      Đơn vị tính: {sug.basis}
                    </div>
                    <div className="text-xs font-mono font-bold text-emerald-600 mt-1">
                      Tổng: +{isVnd ? formatVND(sug.estimatedTotalVnd) : formatUSD(sug.estimatedTotalUsd)}
                    </div>
                  </div>

                </div>
              );
            })
          )}
        </div>

        {/* Modal Footer */}
        <div className="px-5 py-3.5 border-t border-slate-200 bg-slate-50 flex items-center justify-between gap-3 shrink-0">
          <div className="text-xs text-slate-600 font-medium">
            Đã chọn <strong className="text-blue-900 font-bold">{selectedIds.size}</strong> phụ phí khuyến nghị
          </div>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={onClose}
              className="press-physics-subtle px-3.5 py-1.5 text-xs font-semibold text-slate-700 hover:text-slate-900 bg-white hover:bg-slate-100 border border-slate-200 rounded-xl transition-colors cursor-pointer"
            >
              Hủy Bỏ
            </button>

            <button
              type="button"
              onClick={handleApplySelected}
              disabled={selectedIds.size === 0}
              className="press-physics inline-flex items-center gap-1.5 bg-blue-600 hover:bg-blue-700 disabled:opacity-50 text-white text-xs font-bold px-4 py-1.5 rounded-xl shadow-xs transition-colors cursor-pointer"
            >
              <Plus className="w-3.5 h-3.5" />
              <span>Thêm {selectedIds.size} Phụ Phí Đã Chọn</span>
            </button>
          </div>
        </div>

      </div>

      {/* Interactive Tutorial & Lane Guide Overlay */}
      <SmartSurchargeGuideOverlay
        isOpen={isGuideOpen}
        onClose={() => setIsGuideOpen(false)}
        quote={quote}
        analysis={analysis}
        initialStep={guideInitialStep}
        initialSelectedCode={guideSelectedCode}
        onApplyMandatoryOnly={() => {
          const mandatoryUnapplied = analysis.suggestions.filter(
            s => s.confidence === 'MANDATORY' && !s.isAlreadyAdded
          );
          if (mandatoryUnapplied.length > 0) {
            onApplySuggestions(mandatoryUnapplied);
          }
          onClose();
        }}
        onSelectAllUnapplied={() => {
          const allUnapplied = new Set(
            analysis.suggestions.filter(s => !s.isAlreadyAdded).map(s => s.id)
          );
          setSelectedIds(allUnapplied);
        }}
        autoDismissed={guideBannerDismissed}
        onToggleAutoDismiss={handleToggleAutoDismissGuide}
      />
    </div>
  );
};
