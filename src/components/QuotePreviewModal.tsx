import React, { useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  Coins,
  FileDown,
  FileSpreadsheet,
  Image as ImageIcon,
  Loader2,
  Minimize2,
  Package,
  Printer,
  Ship,
  Stamp,
  X,
} from 'lucide-react';
import { QuoteCurrency, QuoteData } from '../types/logistics';
import { QuotationTemplate, QuotationWatermarkMode } from '../types/quotationDocument';
import {
  applyThemePresetToTemplate,
  estimateQuotationPageCount,
  QUOTATION_THEME_PRESETS,
  WATERMARK_OPTIONS,
} from '../data/quotationThemes';
import {
  getCachedQuotationTemplates,
  getQuotationTemplates,
} from '../services/quotation/quotationDocumentService';
import { exportQuoteToPdf } from '../utils/exportPdf';
import { exportQuoteToExcel } from '../utils/exportExcel';
import { exportQuoteToPng } from '../utils/exportQuoteImage';
import { QuotationA4Sheet } from './quotation/QuotationA4Sheet';

interface QuotePreviewModalProps {
  quote: QuoteData;
  isOpen: boolean;
  onClose: () => void;
  onCurrencyChange?: (currency: QuoteCurrency) => void;
  onConvertToShipment?: (quote: QuoteData) => void;
}

export const QuotePreviewModal: React.FC<QuotePreviewModalProps> = ({
  quote,
  isOpen,
  onClose,
  onCurrencyChange,
  onConvertToShipment,
}) => {
  const [selectedCurrency, setSelectedCurrency] = useState<QuoteCurrency>(quote.quoteCurrency || 'USD');
  const [templates, setTemplates] = useState<QuotationTemplate[]>(() => getCachedQuotationTemplates());
  const [activeTemplate, setActiveTemplate] = useState<QuotationTemplate | null>(() => {
    const cached = getCachedQuotationTemplates();
    return cached.find((t) => t.isDefault) || cached[0] || null;
  });
  const [isExportingPdf, setIsExportingPdf] = useState(false);
  const [isExportingPng, setIsExportingPng] = useState(false);
  const [feedback, setFeedback] = useState<{ type: 'error' | 'success'; text: string } | null>(null);

  useEffect(() => {
    if (!isOpen) return;
    if (quote.quoteCurrency) {
      setSelectedCurrency(quote.quoteCurrency);
    }
    setFeedback(null);

    let cancelled = false;
    getQuotationTemplates().then((list) => {
      if (cancelled || !list.length) return;
      setTemplates(list);
      setActiveTemplate((prev) => {
        if (prev && list.some((t) => t.id === prev.id)) return list.find((t) => t.id === prev.id) || prev;
        return list.find((t) => t.isDefault) || list[0];
      });
    });

    return () => {
      cancelled = true;
    };
  }, [quote.quoteCurrency, isOpen]);

  useEffect(() => {
    if (!isOpen) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        onClose();
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [isOpen, onClose]);

  const pageEstimate = useMemo(
    () =>
      estimateQuotationPageCount(
        quote.items.length,
        activeTemplate?.styles.fontSizeScale || 'standard',
        activeTemplate?.styles.showRouteStrip !== false
      ),
    [quote.items.length, activeTemplate?.styles.fontSizeScale, activeTemplate?.styles.showRouteStrip]
  );

  if (!isOpen) return null;

  const showFeedback = (type: 'error' | 'success', text: string) => {
    setFeedback({ type, text });
    if (type === 'success') {
      window.setTimeout(() => {
        setFeedback((curr) => (curr?.text === text ? null : curr));
      }, 3200);
    }
  };

  const handleSelectCurrency = (curr: QuoteCurrency) => {
    setSelectedCurrency(curr);
    onCurrencyChange?.(curr);
  };

  const handleExportPdf = async () => {
    setIsExportingPdf(true);
    setFeedback(null);
    try {
      await exportQuoteToPdf(quote, selectedCurrency, 'bilingual', activeTemplate);
      showFeedback('success', `Đã xuất PDF báo giá ${quote.quoteNumber} (${selectedCurrency}).`);
    } catch (err) {
      console.error('Lỗi khi xuất PDF:', err);
      showFeedback('error', 'Không thể tạo file PDF. Vui lòng thử lại hoặc kiểm tra kết nối font chữ.');
    } finally {
      setIsExportingPdf(false);
    }
  };

  const handleExportPng = async () => {
    setIsExportingPng(true);
    setFeedback(null);
    try {
      await exportQuoteToPng(quote, selectedCurrency, activeTemplate);
      showFeedback('success', `Đã tải ảnh PNG sắc nét (${selectedCurrency}) để gửi Zalo/WhatsApp.`);
    } catch (err) {
      console.error('Lỗi khi xuất PNG:', err);
      showFeedback('error', 'Không thể tạo ảnh PNG báo giá. Vui lòng thử lại.');
    } finally {
      setIsExportingPng(false);
    }
  };

  const handlePrint = () => {
    window.print();
  };

  const handleThemeSelect = (value: string) => {
    if (value.startsWith('preset:')) {
      const presetId = value.replace('preset:', '') as (typeof QUOTATION_THEME_PRESETS)[number]['id'];
      const base = activeTemplate || templates[0];
      if (base) {
        setActiveTemplate(applyThemePresetToTemplate(base, presetId));
      }
      return;
    }
    const found = templates.find((t) => t.id === value);
    if (found) {
      setActiveTemplate(JSON.parse(JSON.stringify(found)));
    }
  };

  const handleCycleWatermark = () => {
    if (!activeTemplate) return;
    const order: QuotationWatermarkMode[] = ['NONE', 'DRAFT', 'APPROVED', 'CONFIDENTIAL'];
    const current = activeTemplate.styles.watermark || 'NONE';
    const next = order[(order.indexOf(current) + 1) % order.length];
    setActiveTemplate({
      ...activeTemplate,
      styles: { ...activeTemplate.styles, watermark: next },
    });
  };

  const handleCompressOnePage = () => {
    if (!activeTemplate) return;
    setActiveTemplate({
      ...activeTemplate,
      styles: {
        ...activeTemplate.styles,
        fontSizeScale: 'compact',
        showAmountInWords: false,
      },
    });
    showFeedback('success', 'Đã nén gọn bố cục tối ưu về 1 trang A4.');
  };

  const activeWmLabel =
    WATERMARK_OPTIONS.find((w) => w.value === (activeTemplate?.styles.watermark || 'NONE'))?.value || 'NONE';

  return (
    <div
      className="fixed inset-0 z-50 bg-slate-950/85 backdrop-blur-xs flex items-center justify-center p-2 sm:p-4 overflow-y-auto print:bg-white print:p-0"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="bg-slate-200 text-slate-900 rounded-2xl shadow-2xl w-full max-w-5xl max-h-[94vh] flex flex-col border border-slate-700/40 overflow-hidden print:max-w-none print:max-h-none print:shadow-none print:border-0 print:rounded-none print:bg-white">
        {/* Top Control Bar */}
        <div className="bg-slate-900 text-white px-4 sm:px-5 py-3 flex flex-wrap items-center justify-between gap-2.5 border-b border-slate-800 print:hidden">
          <div className="flex items-center gap-2.5 min-w-0">
            <Ship className="w-4.5 h-4.5 text-cyan-400 shrink-0" />
            <span className="font-bold text-sm truncate">Xem Trước Báo Giá A4</span>
            <span
              className={`hidden sm:inline-flex items-center px-2 py-0.5 rounded-md text-[10px] font-bold border ${
                pageEstimate.pages === 1
                  ? 'bg-emerald-500/15 text-emerald-300 border-emerald-500/30'
                  : 'bg-amber-500/15 text-amber-300 border-amber-500/30'
              }`}
            >
              {pageEstimate.label}
            </span>
          </div>

          <div className="flex items-center flex-wrap gap-1.5">
            {/* Theme / Template Quick Switch */}
            <select
              value={activeTemplate?.id || ''}
              onChange={(e) => handleThemeSelect(e.target.value)}
              className="bg-slate-800 text-slate-100 text-xs font-medium px-2.5 py-1.5 rounded-lg border border-slate-700 focus:outline-none focus:border-cyan-400 max-w-[190px] cursor-pointer"
              title="Đổi nhanh mẫu báo giá & giao diện"
            >
              <optgroup label="Mẫu đã lưu">
                {templates.map((t) => (
                  <option key={t.id} value={t.id}>
                    {t.isDefault ? '★ ' : ''}
                    {t.name}
                  </option>
                ))}
              </optgroup>
              <optgroup label="Áp dụng nhanh 5 Theme">
                {QUOTATION_THEME_PRESETS.map((p) => (
                  <option key={p.id} value={`preset:${p.id}`}>
                    Theme: {p.name}
                  </option>
                ))}
              </optgroup>
            </select>

            {/* Watermark Quick Cycle */}
            <button
              type="button"
              onClick={handleCycleWatermark}
              className={`flex items-center gap-1 text-xs font-semibold px-2.5 py-1.5 rounded-lg border transition-colors cursor-pointer ${
                activeWmLabel !== 'NONE'
                  ? 'bg-amber-500/20 text-amber-200 border-amber-500/40 hover:bg-amber-500/30'
                  : 'bg-slate-800 text-slate-300 border-slate-700 hover:bg-slate-700'
              }`}
              title="Nhấn để chuyển đổi dấu mờ Watermark (NONE / DRAFT / APPROVED / CONFIDENTIAL)"
            >
              <Stamp className="w-3.5 h-3.5" />
              <span className="hidden md:inline">{activeWmLabel === 'NONE' ? 'Dấu mờ' : activeWmLabel}</span>
            </button>

            {/* 1-Click Compress to 1 Page */}
            {pageEstimate.canCompressToOnePage && (
              <button
                type="button"
                onClick={handleCompressOnePage}
                className="flex items-center gap-1 bg-amber-600 hover:bg-amber-500 text-white text-xs font-semibold px-2.5 py-1.5 rounded-lg transition-colors cursor-pointer"
                title="Thu gọn cỡ chữ & đệm dòng để vừa trọn 1 trang A4"
              >
                <Minimize2 className="w-3.5 h-3.5" />
                <span className="hidden md:inline">Nén 1 trang</span>
              </button>
            )}

            {/* Currency Switch */}
            <div className="flex items-center gap-0.5 bg-slate-800 p-0.5 rounded-lg border border-slate-700">
              <Coins className="w-3 h-3 text-cyan-400 ml-1.5 mr-0.5" />
              <button
                type="button"
                onClick={() => handleSelectCurrency('USD')}
                className={`px-2 py-1 rounded text-[11px] font-bold transition-colors cursor-pointer ${
                  selectedCurrency === 'USD'
                    ? 'bg-cyan-500 text-slate-950'
                    : 'text-slate-300 hover:text-white'
                }`}
              >
                USD
              </button>
              <button
                type="button"
                onClick={() => handleSelectCurrency('VND')}
                className={`px-2 py-1 rounded text-[11px] font-bold transition-colors cursor-pointer ${
                  selectedCurrency === 'VND'
                    ? 'bg-emerald-500 text-slate-950'
                    : 'text-slate-300 hover:text-white'
                }`}
              >
                VND
              </button>
            </div>

            <button
              type="button"
              onClick={handlePrint}
              className="flex items-center gap-1 bg-slate-800 hover:bg-slate-700 text-slate-200 text-xs font-semibold px-2.5 py-1.5 rounded-lg border border-slate-700 transition-colors cursor-pointer"
              title="In trực tiếp"
            >
              <Printer className="w-3.5 h-3.5" />
              <span className="hidden lg:inline">In</span>
            </button>

            <button
              type="button"
              onClick={handleExportPng}
              disabled={isExportingPng}
              className="flex items-center gap-1 bg-sky-600 hover:bg-sky-500 disabled:opacity-60 text-white text-xs font-semibold px-2.5 py-1.5 rounded-lg transition-colors cursor-pointer disabled:cursor-not-allowed"
              title="Xuất ảnh PNG độ nét cao gửi nhanh qua Zalo / WhatsApp"
            >
              {isExportingPng ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <ImageIcon className="w-3.5 h-3.5" />}
              <span>{isExportingPng ? 'Đang xuất...' : 'Ảnh Zalo'}</span>
            </button>

            <button
              type="button"
              onClick={handleExportPdf}
              disabled={isExportingPdf}
              className="flex items-center gap-1 bg-rose-600 hover:bg-rose-500 disabled:opacity-60 text-white text-xs font-semibold px-2.5 py-1.5 rounded-lg transition-colors cursor-pointer disabled:cursor-not-allowed"
              title={`Xuất PDF chuẩn Unicode theo mẫu hiện tại (${selectedCurrency})`}
            >
              {isExportingPdf ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <FileDown className="w-3.5 h-3.5" />}
              <span>{isExportingPdf ? 'Tạo PDF...' : 'PDF'}</span>
            </button>

            <button
              type="button"
              onClick={() => exportQuoteToExcel(quote, selectedCurrency)}
              className="flex items-center gap-1 bg-emerald-700 hover:bg-emerald-600 text-white text-xs font-semibold px-2.5 py-1.5 rounded-lg transition-colors cursor-pointer"
              title={`Xuất Excel (${selectedCurrency})`}
            >
              <FileSpreadsheet className="w-3.5 h-3.5" />
              <span className="hidden sm:inline">Excel</span>
            </button>

            {onConvertToShipment && (
              <button
                type="button"
                onClick={() => onConvertToShipment(quote)}
                className="flex items-center gap-1 bg-blue-600 hover:bg-blue-500 text-white text-xs font-semibold px-2.5 py-1.5 rounded-lg transition-colors cursor-pointer"
                title="Khởi tạo Lô Hàng từ báo giá này"
              >
                <Package className="w-3.5 h-3.5" />
                <span className="hidden xl:inline">Tạo Lô Hàng</span>
              </button>
            )}

            <button
              type="button"
              onClick={onClose}
              className="p-1.5 text-slate-400 hover:text-white hover:bg-slate-800 rounded-lg transition-colors cursor-pointer ml-0.5"
              aria-label="Đóng cửa sổ"
            >
              <X className="w-4.5 h-4.5" />
            </button>
          </div>
        </div>

        {/* Inline Feedback Banner (no window.alert) */}
        {feedback && (
          <div
            className={`px-4 py-2 text-xs font-semibold flex items-center justify-between gap-2 print:hidden ${
              feedback.type === 'error'
                ? 'bg-rose-600 text-white'
                : 'bg-emerald-600 text-white'
            }`}
          >
            <div className="flex items-center gap-2">
              {feedback.type === 'error' && <AlertTriangle className="w-3.5 h-3.5 shrink-0" />}
              <span>{feedback.text}</span>
            </div>
            <button
              type="button"
              onClick={() => setFeedback(null)}
              className="p-0.5 hover:bg-white/20 rounded cursor-pointer"
              aria-label="Đóng thông báo"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          </div>
        )}

        {/* A4 Sheet Canvas */}
        <div className="flex-1 overflow-y-auto p-4 sm:p-8 bg-slate-200/90 print:p-0 print:bg-white print:overflow-visible">
          <QuotationA4Sheet
            quote={quote}
            currency={selectedCurrency}
            template={activeTemplate}
          />
        </div>
      </div>
    </div>
  );
};
