import React, { useState, useEffect, useMemo } from 'react';
import {
  QuoteData,
  TransportMode,
  ShipmentDetails,
} from '../../types/logistics';
import {
  SmartSurchargeAnalysis,
  SmartSurchargeSuggestion,
  SmartRouteAnalysis,
} from '../../types/smartSurcharge';
import { formatUSD, formatVND } from '../../utils/formatters';
import {
  BookOpen,
  Compass,
  ShieldCheck,
  TrendingUp,
  CheckCircle2,
  Check,
  X,
  ChevronLeft,
  ChevronRight,
  Calendar,
  MapPin,
  Calculator,
  Filter,
  AlertCircle,
  Fuel,
  Anchor,
  Plane,
  Truck,
  Box,
  Layers,
  Sparkles,
} from 'lucide-react';

export interface SmartSurchargeGuideOverlayProps {
  isOpen: boolean;
  onClose: () => void;
  quote: QuoteData;
  analysis: SmartSurchargeAnalysis;
  initialStep?: number;
  initialSelectedCode?: string;
  onApplyMandatoryOnly?: () => void;
  onSelectAllUnapplied?: () => void;
  autoDismissed?: boolean;
  onToggleAutoDismiss?: (dismissed: boolean) => void;
}

interface LaneTriggerExplanation {
  triggerCondition: string;
  laneMatchReason: string;
  calculationFormula: string;
  practicalTip: string;
}

const TRADE_LANE_LABELS: Record<SmartRouteAnalysis['tradeLane'], { name: string; summary: string }> = {
  TRANSPACIFIC: {
    name: 'Xuyên Thái Bình Dương (Transpacific)',
    summary: 'Tuyến kết nối cảng Việt Nam / Châu Á tới Bắc Mỹ (Mỹ & Canada). Chịu sự giám sát nghiêm ngặt của Hải quan Mỹ (US CBP) và biến động tải trọng cao điểm.',
  },
  ASIA_EUROPE: {
    name: 'Á – Âu (Asia – Europe)',
    summary: 'Tuyến hàng hải kết nối Châu Á đi Liên minh Châu Âu (EU). Áp dụng hạn ngạch phát thải Carbon (EU ETS) và phụ phí chuyển hướng tuyến an ninh hàng hải.',
  },
  INTRA_ASIA: {
    name: 'Nội Á (Intra-Asia)',
    summary: 'Tuyến vận tải khu vực Châu Á (Trung Quốc, Nhật, Hàn, ASEAN). Đặc thù quay vòng container nhanh, dễ phát sinh mất cân bằng vỏ rỗng tại cảng xuất.',
  },
  DOMESTIC_VN: {
    name: 'Nội địa Việt Nam (Domestic VN)',
    summary: 'Hành trình vận chuyển giữa các cảng hoặc khu công nghiệp trong lãnh thổ Việt Nam, chịu chi phí cầu đường, nâng hạ bãi và biến động nhiên liệu nội địa.',
  },
  TRANSATLANTIC: {
    name: 'Xuyên Đại Tây Dương (Transatlantic)',
    summary: 'Tuyến vận chuyển quốc tế giữa khu vực Châu Âu và Bắc Mỹ theo tiêu chuẩn khai báo hải quan song phương.',
  },
  GLOBAL: {
    name: 'Tuyến Quốc Tế Mở Rộng (Global Lane)',
    summary: 'Tuyến kết nối đa khu vực ngoài các hành lang chính. Động cơ tự động kích hoạt bộ phụ phí tiêu chuẩn theo phương thức vận tải và lịch mùa vụ.',
  },
};

const MODE_LABELS: Record<TransportMode, string> = {
  SEA_FCL: 'Đường biển nguyên cont (FCL)',
  SEA_LCL: 'Đường biển hàng lẻ (LCL)',
  AIR_FREIGHT: 'Đường hàng không (Air Freight)',
  INLAND_TRUCKING: 'Vận tải bộ (Trucking)',
  CUSTOMS_CLEARANCE: 'Khai báo Hải quan',
  WAREHOUSING: 'Kho bãi & Lưu trữ (Warehousing)',
  MULTIMODAL: 'Vận tải đa phương thức (Multimodal)',
};

const CATEGORY_TAG_LABELS: Record<SmartSurchargeSuggestion['categoryTag'], string> = {
  FUEL: 'Nhiên liệu & Dầu hàng hải/bay',
  PEAK_SEASON: 'Mùa cao điểm tải trọng',
  SECURITY: 'An ninh & Niêm phong',
  REGULATORY: 'Luật định & Hải quan quốc tế',
  TERMINAL: 'Kho bãi & Phục vụ cảng/sân bay',
  WAR_RISK: 'Rủi ro địa chính trị & Hải trình',
  EQUIPMENT: 'Điều chuyển vỏ Container',
  INLAND: 'Hạ tầng đường bộ & Trạm thu phí',
};

function getBasisMathDescription(
  sug: SmartSurchargeSuggestion,
  shipment: ShipmentDetails
): { multiplier: number; label: string } {
  switch (sug.basis) {
    case 'PER_CONTAINER':
      return {
        multiplier: shipment.quantity || 1,
        label: `${shipment.quantity || 1} container (${shipment.containerType || 'Tiêu chuẩn'})`,
      };
    case 'PER_CHARGEABLE_KG': {
      const cw = shipment.chargeableWeight || shipment.grossWeightKg || 1;
      return {
        multiplier: cw,
        label: `${cw} kg tính cước (Chargeable Weight)`,
      };
    }
    case 'PER_WM':
    case 'PER_CBM': {
      const cbm = shipment.volumeCbm || 1;
      return {
        multiplier: cbm,
        label: `${cbm} CBM / RT`,
      };
    }
    default:
      return {
        multiplier: 1,
        label: `1 ${sug.unit || 'lô/chứng từ'}`,
      };
  }
}

function explainSurchargeTrigger(
  sug: SmartSurchargeSuggestion,
  route: SmartRouteAnalysis,
  shipment: ShipmentDetails
): LaneTriggerExplanation {
  const code = (sug.code || '').toUpperCase();
  const { multiplier, label } = getBasisMathDescription(sug, shipment);
  const unitFormatted =
    sug.currency === 'USD'
      ? formatUSD(sug.suggestedUnitPrice)
      : formatVND(sug.suggestedUnitPrice);
  const totalFormatted =
    sug.currency === 'USD'
      ? formatUSD(sug.suggestedUnitPrice * multiplier)
      : formatVND(sug.suggestedUnitPrice * multiplier);

  const calculationFormula = `${unitFormatted} / ${sug.unit} × ${label} = ${totalFormatted}`;

  if (code === 'AMS') {
    return {
      triggerCondition: `Cảng đích thuộc Bắc Mỹ (${route.destinationCountry}) + ${shipment.mode}`,
      laneMatchReason:
        'Hệ thống nhận diện cảng dỡ hàng (POD) nằm tại khu vực Bắc Mỹ/Hoa Kỳ nên tự động bật phụ phí khai báo Manifest điện tử 24 giờ trước khi tàu xếp hàng.',
      calculationFormula,
      practicalTip:
        'Phí AMS tính theo mỗi vận đơn (Per B/L) và chịu VAT 8% tại đầu xuất. Cần chốt thông tin SI/Master Bill sớm để tránh phạt sửa manifest từ US CBP.',
    };
  }

  if (code === 'ETS') {
    return {
      triggerCondition: `Cảng đích thuộc Liên minh Châu Âu (${route.destinationCountry}) + ${shipment.mode}`,
      laneMatchReason:
        'POD được xác định thuộc hành lang Á – Âu. Theo chỉ thị EU Directive 2023/959, các chuyến tàu cập cảng EU bắt buộc đóng phụ phí hạn ngạch khí thải carbon.',
      calculationFormula,
      practicalTip:
        'Mức thu EU ETS tăng dần theo lộ trình cắt giảm phát thải của EU và thay đổi theo hãng tàu. Nên tách dòng riêng trên báo giá để minh bạch với khách hàng.',
    };
  }

  if (code === 'WRS') {
    return {
      triggerCondition: `Tuyến ${TRADE_LANE_LABELS[route.tradeLane].name} đi qua hành lang Biển Đỏ / Suez`,
      laneMatchReason:
        'Do tuyến Á – Âu chịu ảnh hưởng rủi ro an ninh khu vực Biển Đỏ, phần lớn tàu container phải chuyển hướng vòng qua Mũi Hảo Vọng, làm phát sinh phụ phí định tuyến & bảo hiểm chiến tranh.',
      calculationFormula,
      practicalTip:
        'Ngoài phụ phí WRS, hãy lưu ý khách hàng về thời gian vận chuyển (Transit Time) thực tế có thể kéo dài thêm 10–14 ngày.',
    };
  }

  if (code === 'CIC') {
    return {
      triggerCondition: `Tuyến Nội Á (${route.tradeLane}) + Container nguyên (SEA_FCL)`,
      laneMatchReason:
        'Luồng hàng khu vực Nội Á thường mất cân bằng giữa lượng cont nhập và cont xuất tại các cảng Việt Nam – Trung Quốc – Nhật/Hàn, khiến hãng tàu thu phí cân bằng vỏ rỗng.',
      calculationFormula,
      practicalTip:
        'Phí CIC có thể biến động nhanh khi các nhà máy tăng tốc xuất hàng cuối tháng. Hãy kiểm tra xem giá cước biển (O/F) đã bao gồm CIC hay tách rời.',
    };
  }

  if (code === 'PSS' || code === 'PSS_AIR') {
    return {
      triggerCondition: route.isPeakSeasonActive
        ? `Kích hoạt tự động theo lịch cao điểm: ${route.peakSeasonName}`
        : `Tuyến đường dài (${route.tradeLane}) thường thiếu tải trọng`,
      laneMatchReason:
        'Khi bước vào mùa cao điểm xuất nhập khẩu hoặc trên các tuyến có tỷ lệ lấp đầy tàu/bay trên 90%, hãng vận chuyển áp dụng PSS để ưu tiên giữ chỗ (space guarantee).',
      calculationFormula,
      practicalTip:
        'Nên đính kèm ghi chú hiệu lực "Subject to PSS at ETD" trong điều khoản báo giá để bảo vệ biên lợi nhuận nếu lịch tàu bị dời sang kỳ tăng giá mới.',
    };
  }

  if (code === 'BAF' || code === 'LSS' || code === 'FSC' || code === 'FUEL_TRUCK') {
    return {
      triggerCondition: `Phương thức ${MODE_LABELS[shipment.mode]} trên tuyến ${route.tradeLane}`,
      laneMatchReason:
        'Nhiên liệu là chi phí biến động liên tục theo giá dầu thế giới (VLSFO/Jet Fuel/Diesel). Hệ thống tự động đề xuất để tránh rủi ro đội chi phí sau khi phát hành báo giá.',
      calculationFormula,
      practicalTip:
        'Hãng tàu thường điều chỉnh BAF/LSS theo tháng hoặc quý, còn FSC hàng không cập nhật theo tuần/2 tuần. Đối chiếu ngày hiệu lực (Valid To) trước khi chốt đơn giá.',
    };
  }

  if (code === 'SSC' || code === 'XRAY' || code === 'SEAL') {
    return {
      triggerCondition: `Tiêu chuẩn an ninh bắt buộc cho ${MODE_LABELS[shipment.mode]}`,
      laneMatchReason:
        'Các quy định an ninh hàng không quốc tế (ICAO Annex 17) và niêm phong container tại cảng xuất yêu cầu phí kiểm tra/kẹp chì trước khi hàng được phép xếp lên phương tiện.',
      calculationFormula,
      practicalTip:
        'Các khoản phí đầu xuất (POL) thường phát sinh VAT nội địa 8%. Hệ thống đã tự động thiết lập sẵn thuế suất chuẩn cho từng mã phí.',
    };
  }

  if (code === 'CFS' || code === 'AIR_THC' || code === 'AWB' || code === 'LOLO_DEPOT') {
    return {
      triggerCondition: `Chi phí khai thác hạ tầng tại ${sug.location} cho ${MODE_LABELS[shipment.mode]}`,
      laneMatchReason:
        'Phản ánh chi phí bốc xếp, lưu kho hàng lẻ/hàng không hoặc nâng hạ container rỗng tại cảng/ICD tương ứng với quy cách đóng hàng hiện tại.',
      calculationFormula,
      practicalTip:
        'Kiểm tra điều kiện giao hàng (Incoterms: FOB, CIF, EXW, DDP) để xác nhận khoản phí tại POL hoặc POD thuộc trách nhiệm thanh toán của bên bán hay bên mua.',
    };
  }

  return {
    triggerCondition: `Áp dụng cho tuyến ${route.tradeLane} (${MODE_LABELS[shipment.mode]})`,
    laneMatchReason: sug.reasonVi,
    calculationFormula,
    practicalTip:
      sug.marketNoteVi ||
      'Kiểm tra đối chiếu với biểu phí của hãng tàu/đại lý cho lô hàng này trước khi gửi khách hàng.',
  };
}

const GUIDE_STEPS = [
  { id: 0, shortTitle: '01. Phân tích tuyến', title: 'Cách nhận diện tuyến đường' },
  { id: 1, shortTitle: '02. Lý do từng phí', title: 'Giải mã phụ phí theo tuyến' },
  { id: 2, shortTitle: '03. Quy trình & Lọc', title: 'Thao tác chọn & tính doanh thu' },
  { id: 3, shortTitle: '04. Kiểm tra trước gửi', title: 'Checklist chuẩn chuyên gia' },
];

export const SmartSurchargeGuideOverlay: React.FC<SmartSurchargeGuideOverlayProps> = ({
  isOpen,
  onClose,
  quote,
  analysis,
  initialStep = 0,
  initialSelectedCode,
  onApplyMandatoryOnly,
  onSelectAllUnapplied,
  autoDismissed = false,
  onToggleAutoDismiss,
}) => {
  const [step, setStep] = useState<number>(initialStep);
  const [selectedCode, setSelectedCode] = useState<string>(
    initialSelectedCode || analysis.suggestions[0]?.code || ''
  );

  // Sync initialStep & initialSelectedCode whenever opened
  useEffect(() => {
    if (isOpen) {
      setStep(initialStep);
      if (initialSelectedCode) {
        setSelectedCode(initialSelectedCode);
      } else if (analysis.suggestions.length > 0) {
        setSelectedCode(prev =>
          analysis.suggestions.some(s => s.code === prev) ? prev : analysis.suggestions[0].code
        );
      }
    }
  }, [isOpen, initialStep, initialSelectedCode, analysis.suggestions]);

  // Keyboard navigation: Escape closes only this guide overlay; Left/Right changes step
  useEffect(() => {
    if (!isOpen) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.stopPropagation();
        e.preventDefault();
        onClose();
      } else if (e.key === 'ArrowRight') {
        const target = e.target as HTMLElement | null;
        if (target && ['INPUT', 'TEXTAREA', 'SELECT'].includes(target.tagName)) return;
        setStep(prev => Math.min(GUIDE_STEPS.length - 1, prev + 1));
      } else if (e.key === 'ArrowLeft') {
        const target = e.target as HTMLElement | null;
        if (target && ['INPUT', 'TEXTAREA', 'SELECT'].includes(target.tagName)) return;
        setStep(prev => Math.max(0, prev - 1));
      }
    };
    window.addEventListener('keydown', handleKeyDown, true);
    return () => window.removeEventListener('keydown', handleKeyDown, true);
  }, [isOpen, onClose]);

  const activeSuggestion = useMemo(() => {
    return (
      analysis.suggestions.find(s => s.code === selectedCode) ||
      analysis.suggestions[0] ||
      null
    );
  }, [analysis.suggestions, selectedCode]);

  const activeExplanation = useMemo(() => {
    if (!activeSuggestion) return null;
    return explainSurchargeTrigger(
      activeSuggestion,
      analysis.routeAnalysis,
      quote.shipment
    );
  }, [activeSuggestion, analysis.routeAnalysis, quote.shipment]);

  const laneMeta = TRADE_LANE_LABELS[analysis.routeAnalysis.tradeLane];
  const isVnd = quote.quoteCurrency === 'VND';

  const mandatorySuggestions = useMemo(
    () => analysis.suggestions.filter(s => s.confidence === 'MANDATORY' && !s.isAlreadyAdded),
    [analysis.suggestions]
  );

  const modeIcon = () => {
    switch (quote.shipment.mode) {
      case 'AIR_FREIGHT':
        return <Plane className="w-4 h-4 text-sky-400" />;
      case 'INLAND_TRUCKING':
        return <Truck className="w-4 h-4 text-amber-400" />;
      case 'SEA_LCL':
        return <Box className="w-4 h-4 text-teal-400" />;
      default:
        return <Anchor className="w-4 h-4 text-blue-400" />;
    }
  };

  if (!isOpen) return null;

  return (
    <div
      className="fixed inset-0 z-60 flex items-center justify-center p-3 sm:p-5 bg-[#0B1324]/85 backdrop-blur-xs animate-in fade-in duration-150"
      onClick={onClose}
      role="dialog"
      aria-modal="true"
      aria-label="Hướng dẫn sử dụng Smart Surcharge"
    >
      <div
        className="w-full max-w-4xl bg-white rounded-2xl border border-slate-200 shadow-2xl flex flex-col max-h-[90vh] overflow-hidden"
        onClick={e => e.stopPropagation()}
      >
        {/* Top Header (Maritime Navy) */}
        <div className="px-5 py-4 bg-[#0B1324] border-b border-white/10 text-white flex items-start sm:items-center justify-between gap-4 shrink-0">
          <div className="flex items-start sm:items-center gap-3 min-w-0">
            <div className="w-9 h-9 rounded-xl bg-[#16233F] border border-white/10 text-blue-400 flex items-center justify-center shrink-0">
              {modeIcon()}
            </div>
            <div className="min-w-0">
              <div className="flex items-center gap-2 flex-wrap">
                <h3 className="text-sm sm:text-base font-bold text-white tracking-tight">
                  Hướng Dẫn Sử Dụng Smart Surcharge
                </h3>
              </div>
              <div className="text-xs text-slate-300 mt-0.5 flex items-center gap-2 flex-wrap">
                <span className="truncate max-w-[200px] sm:max-w-xs font-medium text-white">
                  {quote.shipment.pol || 'POL'}
                </span>
                <span className="text-slate-500">→</span>
                <span className="truncate max-w-[200px] sm:max-w-xs font-medium text-white">
                  {quote.shipment.pod || 'POD'}
                </span>
                <span className="text-slate-500" aria-hidden="true">·</span>
                <span className="font-mono text-teal-300">{analysis.routeAnalysis.tradeLane}</span>
                <span className="text-slate-500" aria-hidden="true">·</span>
                <span className="font-mono text-slate-300">{quote.shipment.mode}</span>
              </div>
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            className="press-physics-subtle p-2 text-slate-400 hover:text-white rounded-lg hover:bg-[#16233F] transition-colors cursor-pointer shrink-0"
            title="Đóng hướng dẫn (Esc)"
            aria-label="Đóng hướng dẫn"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Interactive 4-Step Segmented Navigation */}
        <div className="px-5 py-2.5 bg-[#F4F6FA] border-b border-slate-200 flex items-center gap-1.5 overflow-x-auto shrink-0">
          {GUIDE_STEPS.map((item, idx) => {
            const isActive = step === idx;
            const isCompleted = idx < step;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => setStep(idx)}
                className={`press-physics-subtle flex items-center gap-2 px-3 py-1.5 rounded-lg text-xs font-semibold whitespace-nowrap shrink-0 transition-colors cursor-pointer ${
                  isActive
                    ? 'bg-blue-600 text-white shadow-2xs'
                    : isCompleted
                    ? 'bg-white text-slate-800 border border-slate-200 hover:bg-slate-50'
                    : 'text-slate-600 hover:text-slate-900 hover:bg-white/70'
                }`}
              >
                {isCompleted && !isActive ? (
                  <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600 shrink-0" />
                ) : null}
                <span>{item.shortTitle}</span>
              </button>
            );
          })}
        </div>

        {/* Scrollable Step Body */}
        <div className="flex-1 overflow-y-auto p-5 sm:p-6 space-y-5 custom-scrollbar bg-white">
          {/* STEP 1: HOW YOUR CURRENT LANE IS ANALYZED */}
          {step === 0 && (
            <div className="space-y-5">
              <div>
                <h4 className="text-base font-bold text-slate-900">
                  Smart Surcharge đang phân tích tuyến đường thực tế của bạn như thế nào?
                </h4>
                <p className="text-sm text-slate-600 mt-1 leading-relaxed">
                  Thay vì liệt kê danh sách phụ phí chung chung, hệ thống đọc trực tiếp{' '}
                  <strong className="text-slate-900">Cảng đi (POL)</strong>,{' '}
                  <strong className="text-slate-900">Cảng đến (POD)</strong>,{' '}
                  <strong className="text-slate-900">Phương thức vận tải</strong> và{' '}
                  <strong className="text-slate-900">Chu kỳ mùa vụ hiện tại</strong> để tự động sàng lọc đúng những khoản phí áp dụng cho lô hàng này.
                </p>
              </div>

              {/* 4-Column Structured Lane Telemetry Strip */}
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 border border-slate-200 rounded-xl divide-y sm:divide-y-0 sm:divide-x divide-slate-200 bg-[#F4F6FA]">
                <div className="p-3.5">
                  <div className="text-[11px] font-semibold text-slate-500 uppercase tracking-wider">
                    1. Cảng xuất (POL)
                  </div>
                  <div className="text-sm font-bold text-slate-900 mt-1 truncate" title={quote.shipment.pol}>
                    {quote.shipment.pol || 'Chưa nhập POL'}
                  </div>
                  <div className="text-xs text-slate-600 mt-0.5">
                    Khu vực: {analysis.routeAnalysis.originCountry} ({analysis.routeAnalysis.originRegion})
                  </div>
                </div>

                <div className="p-3.5">
                  <div className="text-[11px] font-semibold text-slate-500 uppercase tracking-wider">
                    2. Cảng nhập (POD)
                  </div>
                  <div className="text-sm font-bold text-slate-900 mt-1 truncate" title={quote.shipment.pod}>
                    {quote.shipment.pod || 'Chưa nhập POD'}
                  </div>
                  <div className="text-xs text-slate-600 mt-0.5">
                    Khu vực: {analysis.routeAnalysis.destinationCountry} ({analysis.routeAnalysis.destinationRegion})
                  </div>
                </div>

                <div className="p-3.5">
                  <div className="text-[11px] font-semibold text-slate-500 uppercase tracking-wider">
                    3. Hành lang tuyến
                  </div>
                  <div className="text-sm font-bold text-blue-700 font-mono mt-1">
                    {analysis.routeAnalysis.tradeLane}
                  </div>
                  <div className="text-xs text-slate-600 mt-0.5">
                    {MODE_LABELS[quote.shipment.mode]}
                  </div>
                </div>

                <div className="p-3.5">
                  <div className="text-[11px] font-semibold text-slate-500 uppercase tracking-wider">
                    4. Bối cảnh mùa vụ
                  </div>
                  <div className={`text-sm font-bold mt-1 ${analysis.routeAnalysis.isPeakSeasonActive ? 'text-amber-700' : 'text-emerald-700'}`}>
                    {analysis.routeAnalysis.isPeakSeasonActive ? 'Đang mùa cao điểm' : 'Mùa thấp / Bình ổn'}
                  </div>
                  <div className="text-xs text-slate-600 mt-0.5 line-clamp-1" title={analysis.routeAnalysis.peakSeasonName || 'Không phát sinh phụ thu cao điểm theo tháng'}>
                    {analysis.routeAnalysis.peakSeasonName || 'Không kích hoạt cao điểm theo tháng'}
                  </div>
                </div>
              </div>

              {/* How Signals Activate Surcharges */}
              <div className="border border-slate-200 rounded-xl divide-y divide-slate-200">
                <div className="px-4 py-3 bg-slate-50/70 flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2 text-xs font-bold text-slate-900 uppercase tracking-wider">
                    <Compass className="w-4 h-4 text-blue-600" />
                    <span>3 tín hiệu đã kích hoạt gợi ý trên tuyến {analysis.routeAnalysis.tradeLane}</span>
                  </div>
                  <span className="text-xs font-mono text-slate-600 tabular-nums">
                    {analysis.suggestions.length} phụ phí khớp
                  </span>
                </div>

                <div className="p-4 flex items-start gap-3">
                  <MapPin className="w-4 h-4 text-blue-600 mt-0.5 shrink-0" />
                  <div className="min-w-0">
                    <div className="text-xs font-bold text-slate-900">
                      Tín hiệu địa lý: {laneMeta.name}
                    </div>
                    <p className="text-xs text-slate-600 mt-1 leading-relaxed">
                      {laneMeta.summary}
                    </p>
                  </div>
                </div>

                <div className="p-4 flex items-start gap-3">
                  <Layers className="w-4 h-4 text-teal-600 mt-0.5 shrink-0" />
                  <div className="min-w-0">
                    <div className="text-xs font-bold text-slate-900">
                      Tín hiệu phương thức & quy cách tải: {quote.shipment.mode} ({quote.shipment.quantity}{' '}
                      {quote.shipment.mode === 'SEA_FCL' ? `× ${quote.shipment.containerType}` : 'kiện'})
                    </div>
                    <p className="text-xs text-slate-600 mt-1 leading-relaxed">
                      Mỗi phương thức vận tải có bộ đơn vị tính (Basis) khác nhau: nguyên cont nhân theo{' '}
                      <span className="font-mono text-slate-800">PER_CONTAINER</span>, hàng lẻ nhân theo{' '}
                      <span className="font-mono text-slate-800">CBM</span>, đường bay nhân theo{' '}
                      <span className="font-mono text-slate-800">Chargeable Weight</span>, còn chứng từ hải quan tính cố định theo{' '}
                      <span className="font-mono text-slate-800">PER_BL</span>.
                    </p>
                  </div>
                </div>

                <div className="p-4 flex items-start gap-3">
                  <Calendar className={`w-4 h-4 mt-0.5 shrink-0 ${analysis.routeAnalysis.isPeakSeasonActive ? 'text-amber-600' : 'text-emerald-600'}`} />
                  <div className="min-w-0">
                    <div className="text-xs font-bold text-slate-900">
                      Tín hiệu lịch vận tải:{' '}
                      {analysis.routeAnalysis.isPeakSeasonActive
                        ? analysis.routeAnalysis.peakSeasonName
                        : 'Giai đoạn vận hành tiêu chuẩn'}
                    </div>
                    <p className="text-xs text-slate-600 mt-1 leading-relaxed">
                      {analysis.routeAnalysis.isPeakSeasonActive
                        ? 'Tháng hiện tại nằm trong khung cao điểm giao hàng, vì vậy hệ thống tự động bổ sung Phụ phí Mùa Cao Điểm (PSS) để bạn khóa giá trước với khách.'
                        : 'Hiện chưa vào khung cao điểm cuối năm/cận Tết, tuy nhiên các tuyến dài như Bắc Mỹ hoặc Châu Âu vẫn có thể phát sinh phụ phí giữ chỗ tùy hãng tàu.'}
                    </p>
                  </div>
                </div>
              </div>
            </div>
          )}

          {/* STEP 2: INTERACTIVE LANE-SPECIFIC SURCHARGE EXPLAINER */}
          {step === 1 && (
            <div className="space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <h4 className="text-base font-bold text-slate-900">
                    Tại sao từng phụ phí này được đề xuất cho tuyến của bạn?
                  </h4>
                  <p className="text-xs text-slate-600 mt-0.5">
                    Chọn bất kỳ mã phụ phí nào bên dưới để xem điều kiện kích hoạt trên tuyến{' '}
                    <strong className="font-mono text-slate-900">{analysis.routeAnalysis.tradeLane}</strong> và công thức quy đổi.
                  </p>
                </div>

                {onApplyMandatoryOnly && mandatorySuggestions.length > 0 && (
                  <button
                    type="button"
                    onClick={() => {
                      onApplyMandatoryOnly();
                      onClose();
                    }}
                    className="press-physics-subtle inline-flex items-center gap-1.5 bg-rose-600 hover:bg-rose-700 text-white text-xs font-bold px-3.5 py-2 rounded-lg transition-colors cursor-pointer whitespace-nowrap shrink-0"
                  >
                    <ShieldCheck className="w-3.5 h-3.5" />
                    <span>Áp dụng {mandatorySuggestions.length} phí bắt buộc</span>
                  </button>
                )}
              </div>

              {analysis.suggestions.length === 0 ? (
                <div className="p-6 border border-slate-200 rounded-xl text-center bg-[#F4F6FA]">
                  <CheckCircle2 className="w-8 h-8 text-emerald-600 mx-auto mb-2" />
                  <p className="text-sm font-semibold text-slate-900">
                    Chưa có phụ phí bổ sung cho cấu hình tuyến này
                  </p>
                  <p className="text-xs text-slate-600 mt-1">
                    Hãy kiểm tra lại POL, POD hoặc phương thức vận tải để động cơ phân tích gợi ý phù hợp.
                  </p>
                </div>
              ) : (
                <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 items-stretch">
                  {/* Left Selector List */}
                  <div className="lg:col-span-5 border border-slate-200 rounded-xl divide-y divide-slate-200 overflow-hidden bg-white max-h-[360px] overflow-y-auto custom-scrollbar">
                    {analysis.suggestions.map(sug => {
                      const isCurrent = activeSuggestion?.id === sug.id;
                      const isMandatory = sug.confidence === 'MANDATORY';
                      return (
                        <button
                          key={sug.id}
                          type="button"
                          onClick={() => setSelectedCode(sug.code)}
                          className={`w-full text-left px-3.5 py-2.5 flex items-center justify-between gap-2.5 transition-colors cursor-pointer ${
                            isCurrent
                              ? 'bg-blue-50 text-blue-950'
                              : 'bg-white hover:bg-slate-50 text-slate-800'
                          }`}
                        >
                          <div className="min-w-0">
                            <div className="flex items-center gap-2">
                              <span
                                className={`font-mono font-bold text-xs px-1.5 py-0.5 rounded ${
                                  isCurrent
                                    ? 'bg-blue-600 text-white'
                                    : 'bg-[#0B1324] text-white'
                                }`}
                              >
                                {sug.code}
                              </span>
                              <span className="text-xs font-semibold truncate">
                                {sug.nameEn}
                              </span>
                            </div>
                            <div className="text-[11px] text-slate-500 mt-1 flex items-center gap-1.5">
                              <span className={isMandatory ? 'text-rose-700 font-semibold' : 'text-slate-600'}>
                                {isMandatory
                                  ? 'Bắt buộc theo luật'
                                  : sug.confidence === 'HIGH'
                                  ? 'Ưu tiên cao'
                                  : 'Khuyến nghị'}
                              </span>
                              <span aria-hidden="true">·</span>
                              <span className="font-mono">{sug.location}</span>
                              {sug.isAlreadyAdded && (
                                <>
                                  <span aria-hidden="true">·</span>
                                  <span className="text-emerald-700 font-semibold">Đã có</span>
                                </>
                              )}
                            </div>
                          </div>

                          <span className="font-mono text-xs font-bold text-slate-900 tabular-nums shrink-0">
                            {sug.currency === 'USD'
                              ? formatUSD(sug.suggestedUnitPrice)
                              : formatVND(sug.suggestedUnitPrice)}
                          </span>
                        </button>
                      );
                    })}
                  </div>

                  {/* Right Lane Reason Inspector */}
                  {activeSuggestion && activeExplanation && (
                    <div className="lg:col-span-7 border border-slate-200 rounded-xl bg-[#F4F6FA] p-4 flex flex-col justify-between space-y-4">
                      <div className="space-y-3.5">
                        <div className="flex items-start justify-between gap-3">
                          <div>
                            <div className="flex items-center gap-2 text-xs text-slate-500 flex-wrap">
                              <span className="font-mono font-bold text-blue-700">
                                {activeSuggestion.code}
                              </span>
                              <span aria-hidden="true">·</span>
                              <span>{CATEGORY_TAG_LABELS[activeSuggestion.categoryTag]}</span>
                              <span aria-hidden="true">·</span>
                              <span className="font-mono">Chặng {activeSuggestion.location}</span>
                            </div>
                            <h5 className="text-sm font-bold text-slate-900 mt-1">
                              {activeSuggestion.nameVi}
                            </h5>
                          </div>

                          <span
                            className={`text-xs font-semibold shrink-0 flex items-center gap-1 ${
                              activeSuggestion.isAlreadyAdded
                                ? 'text-emerald-700'
                                : activeSuggestion.confidence === 'MANDATORY'
                                ? 'text-rose-700'
                                : 'text-blue-700'
                            }`}
                          >
                            {activeSuggestion.isAlreadyAdded ? (
                              <>
                                <Check className="w-3.5 h-3.5" /> Đã có trong báo giá
                              </>
                            ) : activeSuggestion.confidence === 'MANDATORY' ? (
                              <>
                                <AlertCircle className="w-3.5 h-3.5" /> Bắt buộc áp dụng
                              </>
                            ) : (
                              <>
                                <Fuel className="w-3.5 h-3.5" /> Đề xuất theo tuyến
                              </>
                            )}
                          </span>
                        </div>

                        <div className="border-t border-slate-200 pt-3 space-y-2.5 text-xs">
                          <div>
                            <div className="font-semibold text-slate-500 uppercase tracking-wider text-[11px]">
                              Điều kiện kích hoạt trên tuyến hiện tại
                            </div>
                            <div className="text-slate-900 font-semibold mt-0.5">
                              {activeExplanation.triggerCondition}
                            </div>
                          </div>

                          <div>
                            <div className="font-semibold text-slate-500 uppercase tracking-wider text-[11px]">
                              Vì sao cần thu khoản phí này?
                            </div>
                            <p className="text-slate-700 mt-0.5 leading-relaxed">
                              {activeExplanation.laneMatchReason}
                            </p>
                          </div>

                          {activeSuggestion.regulatoryRef && (
                            <div className="flex items-center gap-1.5 text-blue-800 font-mono">
                              <BookOpen className="w-3.5 h-3.5 text-blue-600 shrink-0" />
                              <span>Căn cứ pháp lý: {activeSuggestion.regulatoryRef}</span>
                            </div>
                          )}

                          <div>
                            <div className="font-semibold text-slate-500 uppercase tracking-wider text-[11px] flex items-center gap-1">
                              <Calculator className="w-3.5 h-3.5 text-teal-600" />
                              <span>Công thức tính cho lô hàng này</span>
                            </div>
                            <div className="font-mono font-bold text-slate-900 mt-0.5 tabular-nums">
                              {activeExplanation.calculationFormula}
                            </div>
                          </div>
                        </div>
                      </div>

                      <div className="border-t border-slate-200 pt-3 text-xs text-slate-700 leading-relaxed">
                        <strong className="text-slate-900">Lưu ý nghiệp vụ:</strong>{' '}
                        {activeExplanation.practicalTip}
                      </div>
                    </div>
                  )}
                </div>
              )}
            </div>
          )}

          {/* STEP 3: HOW TO USE WORKFLOW & REVENUE IMPACT */}
          {step === 2 && (
            <div className="space-y-5">
              <div>
                <h4 className="text-base font-bold text-slate-900">
                  Quy trình 3 bước sử dụng nhanh & bảo vệ doanh thu báo giá
                </h4>
                <p className="text-xs text-slate-600 mt-1 leading-relaxed">
                  Smart Surcharge giúp bạn rà soát đầy đủ phụ phí trước khi gửi khách hàng, đồng thời tính ngay phần doanh thu gia tăng và tự động khóa các khoản đã có sẵn.
                </p>
              </div>

              {/* 3-Step Workflow Table/List */}
              <div className="border border-slate-200 rounded-xl divide-y divide-slate-200">
                <div className="p-4 flex items-start gap-3">
                  <span className="w-6 h-6 rounded-lg bg-blue-600 text-white font-mono text-xs font-bold flex items-center justify-center shrink-0">
                    1
                  </span>
                  <div className="min-w-0">
                    <div className="text-xs font-bold text-slate-900 flex items-center gap-1.5">
                      <Filter className="w-3.5 h-3.5 text-blue-600" />
                      <span>Lọc nhanh theo nhóm rủi ro hoặc xem toàn bộ</span>
                    </div>
                    <p className="text-xs text-slate-600 mt-1 leading-relaxed">
                      Dùng thanh lọc phía trên danh sách (Nhiên liệu, Mùa cao điểm, Quy định quốc tế, An ninh, Vùng rủi ro, Vỏ container) để kiểm tra từng nhóm chi phí chuyên biệt cho tuyến{' '}
                      <span className="font-mono text-slate-800">{analysis.routeAnalysis.tradeLane}</span>.
                    </p>
                  </div>
                </div>

                <div className="p-4 flex items-start gap-3">
                  <span className="w-6 h-6 rounded-lg bg-teal-600 text-white font-mono text-xs font-bold flex items-center justify-center shrink-0">
                    2
                  </span>
                  <div className="min-w-0">
                    <div className="text-xs font-bold text-slate-900">
                      Tự động phát hiện trùng lặp (Smart Deduplication)
                    </div>
                    <p className="text-xs text-slate-600 mt-1 leading-relaxed">
                      Hệ thống đối chiếu mã phí và diễn giải trong bảng chi phí hiện tại của bạn. Các mục hiển thị{' '}
                      <strong className="text-emerald-700">"Đã có trong báo giá"</strong> được tự động vô hiệu hóa để tránh tính trùng lặp cho khách hàng.
                    </p>
                  </div>
                </div>

                <div className="p-4 flex items-start gap-3">
                  <span className="w-6 h-6 rounded-lg bg-[#0B1324] text-white font-mono text-xs font-bold flex items-center justify-center shrink-0">
                    3
                  </span>
                  <div className="min-w-0">
                    <div className="text-xs font-bold text-slate-900">
                      Tích chọn & Chuyển thành dòng chi phí chuẩn hóa
                    </div>
                    <p className="text-xs text-slate-600 mt-1 leading-relaxed">
                      Mặc định hệ thống chọn sẵn tất cả các phụ phí chưa thêm. Khi bấm nút thêm, mỗi phụ phí được tự động quy đổi đủ Đơn giá bán, Giá vốn ước tính, Thuế VAT và Ghi chú căn cứ tuyến để bạn chỉnh sửa linh hoạt trong bảng báo giá.
                    </p>
                  </div>
                </div>
              </div>

              {/* Live Impact Strip for Current Quote */}
              <div className="border border-slate-200 rounded-xl bg-[#F4F6FA] p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                <div className="space-y-1">
                  <div className="text-xs font-bold text-slate-900 flex items-center gap-1.5">
                    <TrendingUp className="w-4 h-4 text-emerald-600" />
                    <span>Tổng hợp tác động cho báo giá hiện tại</span>
                  </div>
                  <div className="text-xs text-slate-600 flex items-center gap-2 flex-wrap tabular-nums">
                    <span>
                      <strong className="font-mono text-slate-900">{analysis.unappliedCount}</strong> phụ phí chưa thêm
                    </span>
                    <span aria-hidden="true">·</span>
                    <span>
                      <strong className="font-mono text-rose-700">{analysis.mandatoryCount}</strong> khoản bắt buộc theo luật
                    </span>
                    <span aria-hidden="true">·</span>
                    <span>
                      Doanh thu bổ sung:{' '}
                      <strong className="font-mono text-emerald-700">
                        +{isVnd ? formatVND(analysis.totalPotentialRevenueVnd) : formatUSD(analysis.totalPotentialRevenueUsd)}
                      </strong>
                    </span>
                  </div>
                </div>

                {onSelectAllUnapplied && analysis.unappliedCount > 0 && (
                  <button
                    type="button"
                    onClick={() => {
                      onSelectAllUnapplied();
                      onClose();
                    }}
                    className="press-physics-subtle inline-flex items-center gap-1.5 bg-blue-600 hover:bg-blue-700 text-white text-xs font-bold px-3.5 py-2 rounded-lg transition-colors cursor-pointer whitespace-nowrap shrink-0"
                  >
                    <Sparkles className="w-3.5 h-3.5" />
                    <span>Quay lại & Chọn tất cả ({analysis.unappliedCount})</span>
                  </button>
                )}
              </div>
            </div>
          )}

          {/* STEP 4: PRE-SEND VERIFICATION CHECKLIST */}
          {step === 3 && (
            <div className="space-y-5">
              <div>
                <h4 className="text-base font-bold text-slate-900">
                  Danh sách kiểm tra trước khi xuất báo giá cho khách hàng
                </h4>
                <p className="text-xs text-slate-600 mt-1 leading-relaxed">
                  Đảm bảo độ chính xác thương mại và giảm thiểu tranh chấp phát sinh sau khi tàu/bay khởi hành.
                </p>
              </div>

              <div className="border border-slate-200 rounded-xl divide-y divide-slate-200">
                <div className="p-4 flex items-start gap-3">
                  <CheckCircle2 className="w-4 h-4 text-emerald-600 mt-0.5 shrink-0" />
                  <div>
                    <div className="text-xs font-bold text-slate-900">
                      1. Đối chiếu điều kiện Incoterms (FOB / CIF / EXW / DDP)
                    </div>
                    <p className="text-xs text-slate-600 mt-1 leading-relaxed">
                      Mỗi phụ phí được gắn nhãn chặng <span className="font-mono">POL</span>,{' '}
                      <span className="font-mono">FREIGHT</span> hoặc <span className="font-mono">POD</span>. Nếu báo giá theo FOB, chỉ giữ lại các phụ phí đầu xuất (POL) hoặc cước chính theo đúng phạm vi hợp đồng.
                    </p>
                  </div>
                </div>

                <div className="p-4 flex items-start gap-3">
                  <CheckCircle2 className="w-4 h-4 text-emerald-600 mt-0.5 shrink-0" />
                  <div>
                    <div className="text-xs font-bold text-slate-900">
                      2. Cập nhật đơn giá theo hiệu lực hãng tàu & biến động thị trường
                    </div>
                    <p className="text-xs text-slate-600 mt-1 leading-relaxed">
                      Mức giá Smart Surcharge đưa ra là mức tham chiếu thị trường theo tuyến{' '}
                      <span className="font-mono">{analysis.routeAnalysis.tradeLane}</span>. Sau khi thêm vào bảng chi phí, bạn có thể sửa trực tiếp đơn giá bán và giá vốn khớp với báo giá hãng tàu thực tế.
                    </p>
                  </div>
                </div>

                <div className="p-4 flex items-start gap-3">
                  <CheckCircle2 className="w-4 h-4 text-emerald-600 mt-0.5 shrink-0" />
                  <div>
                    <div className="text-xs font-bold text-slate-900">
                      3. Kiểm tra thuế suất VAT cho từng chặng (0% vs 8%)
                    </div>
                    <p className="text-xs text-slate-600 mt-1 leading-relaxed">
                      Phụ phí gắn theo cước vận tải quốc tế (<span className="font-mono">FREIGHT</span>) thường áp dụng VAT 0%, trong khi phí địa phương tại Việt Nam (<span className="font-mono">POL</span> như SEAL, AMS, CFS, LOLO) áp dụng VAT 8%.
                    </p>
                  </div>
                </div>

                <div className="p-4 flex items-start gap-3">
                  <CheckCircle2 className="w-4 h-4 text-emerald-600 mt-0.5 shrink-0" />
                  <div>
                    <div className="text-xs font-bold text-slate-900">
                      4. Mở lại hướng dẫn bất cứ lúc nào
                    </div>
                    <p className="text-xs text-slate-600 mt-1 leading-relaxed">
                      Khi thay đổi cặp cảng POL/POD hoặc chuyển phương thức vận tải, nhấn nút{' '}
                      <strong className="text-slate-900">"Hướng dẫn"</strong> ở góc trên bên phải để xem lại giải thích chi tiết cho tuyến đường mới.
                    </p>
                  </div>
                </div>
              </div>

              {onToggleAutoDismiss && (
                <label className="flex items-center gap-2.5 p-3.5 rounded-xl border border-slate-200 bg-[#F4F6FA] text-xs text-slate-700 cursor-pointer select-none">
                  <input
                    type="checkbox"
                    checked={autoDismissed}
                    onChange={e => onToggleAutoDismiss(e.target.checked)}
                    className="w-4 h-4 text-blue-600 rounded border-slate-300 focus:ring-blue-500 cursor-pointer"
                  />
                  <span>
                    Ẩn thanh nhắc hướng dẫn nhanh trong cửa sổ Smart Surcharge (vẫn luôn mở lại được bằng nút <strong>Hướng dẫn</strong>).
                  </span>
                </label>
              )}
            </div>
          )}
        </div>

        {/* Footer Controls */}
        <div className="px-5 py-3.5 border-t border-slate-200 bg-slate-50 flex items-center justify-between gap-3 shrink-0">
          <div className="text-xs text-slate-500 font-mono tabular-nums">
            Bước {step + 1} / {GUIDE_STEPS.length}
          </div>

          <div className="flex items-center gap-2">
            {step > 0 && (
              <button
                type="button"
                onClick={() => setStep(prev => Math.max(0, prev - 1))}
                className="press-physics-subtle inline-flex items-center gap-1 px-3.5 py-2 text-xs font-semibold text-slate-700 hover:text-slate-900 bg-white hover:bg-slate-100 border border-slate-200 rounded-lg transition-colors cursor-pointer whitespace-nowrap"
              >
                <ChevronLeft className="w-3.5 h-3.5" />
                <span>Quay lại</span>
              </button>
            )}

            {step < GUIDE_STEPS.length - 1 ? (
              <button
                type="button"
                onClick={() => setStep(prev => Math.min(GUIDE_STEPS.length - 1, prev + 1))}
                className="press-physics inline-flex items-center gap-1 bg-blue-600 hover:bg-blue-700 text-white text-xs font-bold px-4 py-2 rounded-lg shadow-2xs transition-colors cursor-pointer whitespace-nowrap"
              >
                <span>Tiếp theo</span>
                <ChevronRight className="w-3.5 h-3.5" />
              </button>
            ) : (
              <button
                type="button"
                onClick={onClose}
                className="press-physics inline-flex items-center gap-1.5 bg-blue-600 hover:bg-blue-700 text-white text-xs font-bold px-4 py-2 rounded-lg shadow-2xs transition-colors cursor-pointer whitespace-nowrap"
              >
                <Check className="w-3.5 h-3.5" />
                <span>Bắt đầu chọn phụ phí</span>
              </button>
            )}
          </div>
        </div>
      </div>
    </div>
  );
};
