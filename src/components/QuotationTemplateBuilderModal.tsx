import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Check,
  CheckSquare,
  Copy,
  FileDown,
  Image as ImageIcon,
  Layout,
  Loader2,
  Minimize2,
  Palette,
  Plus,
  Sparkles,
  Stamp,
  Star,
  Trash2,
  Upload,
  X,
} from 'lucide-react';
import { QuoteCurrency, QuoteData } from '../types/logistics';
import {
  QuotationQrMode,
  QuotationTemplate,
  QuotationThemePresetId,
  QuotationWatermarkMode,
} from '../types/quotationDocument';
import {
  applyThemePresetToTemplate,
  compressImageFileToDataUrl,
  createTemplateFromPreset,
  estimateQuotationPageCount,
  QR_MODE_OPTIONS,
  QUOTATION_THEME_PRESETS,
  resolveTemplateStyles,
  WATERMARK_OPTIONS,
} from '../data/quotationThemes';
import {
  deleteQuotationTemplate,
  getCachedQuotationTemplates,
  getQuotationTemplates,
  saveQuotationTemplate,
  setDefaultTemplate,
} from '../services/quotation/quotationDocumentService';
import { exportQuoteToPdf } from '../utils/exportPdf';
import { exportQuoteToPng } from '../utils/exportQuoteImage';
import { QuotationA4Sheet } from './quotation/QuotationA4Sheet';

interface QuotationTemplateBuilderModalProps {
  isOpen: boolean;
  onClose: () => void;
  sampleQuote: QuoteData;
  onTemplatesUpdated?: () => void;
}

type StudioTab = 'design' | 'sections' | 'brand';

function cloneTemplate<T>(value: T | null | undefined): T | null {
  if (!value) return null;
  try {
    return JSON.parse(JSON.stringify(value)) as T;
  } catch {
    return value;
  }
}

export const QuotationTemplateBuilderModal: React.FC<QuotationTemplateBuilderModalProps> = ({
  isOpen,
  onClose,
  sampleQuote,
  onTemplatesUpdated,
}) => {
  const [templates, setTemplates] = useState<QuotationTemplate[]>(() => getCachedQuotationTemplates());
  const [selectedTemplate, setSelectedTemplate] = useState<QuotationTemplate | null>(() => {
    const cached = getCachedQuotationTemplates();
    return cloneTemplate(cached.find((t) => t.isDefault) || cached[0]);
  });
  const [activeTab, setActiveTab] = useState<StudioTab>('design');
  const [previewCurrency, setPreviewCurrency] = useState<QuoteCurrency>(sampleQuote.quoteCurrency || 'USD');
  const [previewZoom, setPreviewZoom] = useState<number>(0.78);
  const [isSaving, setIsSaving] = useState(false);
  const [isExportingPdf, setIsExportingPdf] = useState(false);
  const [isExportingPng, setIsExportingPng] = useState(false);
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const [toast, setToast] = useState<{ type: 'success' | 'error'; text: string } | null>(null);

  const logoInputRef = useRef<HTMLInputElement>(null);
  const sigInputRef = useRef<HTMLInputElement>(null);
  const stampInputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (!isOpen) return;
    setConfirmDeleteId(null);
    let cancelled = false;
    getQuotationTemplates().then((list) => {
      if (cancelled || list.length === 0) return;
      setTemplates(list);
      setSelectedTemplate((prev) => {
        if (prev && list.some((t) => t.id === prev.id)) return prev;
        return cloneTemplate(list.find((t) => t.isDefault) || list[0]);
      });
    });
    return () => {
      cancelled = true;
    };
  }, [isOpen]);

  useEffect(() => {
    if (!isOpen) return;
    const handleKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', handleKey);
    return () => window.removeEventListener('keydown', handleKey);
  }, [isOpen, onClose]);

  const resolvedStyles = useMemo(() => resolveTemplateStyles(selectedTemplate), [selectedTemplate]);

  const pageEstimate = useMemo(
    () =>
      estimateQuotationPageCount(
        sampleQuote.items.length,
        resolvedStyles.fontSizeScale,
        resolvedStyles.showRouteStrip
      ),
    [sampleQuote.items.length, resolvedStyles.fontSizeScale, resolvedStyles.showRouteStrip]
  );

  if (!isOpen) return null;

  const showToast = (text: string, type: 'success' | 'error' = 'success') => {
    setToast({ text, type });
    window.setTimeout(() => {
      setToast((curr) => (curr?.text === text ? null : curr));
    }, 3200);
  };

  const handleSelectTemplate = (t: QuotationTemplate) => {
    setConfirmDeleteId(null);
    setSelectedTemplate(cloneTemplate(t));
  };

  const handleCreateNew = () => {
    const newTmpl = createTemplateFromPreset('EXECUTIVE_NAVY');
    setTemplates((prev) => [newTmpl, ...prev]);
    setSelectedTemplate(newTmpl);
    setActiveTab('design');
    showToast('Đã tạo mẫu mới — hãy chọn Theme và nhấn "Lưu Mẫu".');
  };

  const handleDuplicate = (t: QuotationTemplate) => {
    const baseClone = cloneTemplate(t) || t;
    const clone: QuotationTemplate = {
      ...baseClone,
      id: `tmpl-${Date.now()}`,
      name: `${t.name} (Bản sao)`,
      code: `${t.code}_COPY`.slice(0, 24),
      isDefault: false,
      version: 1,
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
    };
    setTemplates((prev) => [clone, ...prev]);
    setSelectedTemplate(clone);
    showToast(`Đã nhân bản mẫu "${t.name}".`);
  };

  const handleConfirmDelete = async (id: string) => {
    if (templates.length <= 1) {
      showToast('Cần giữ lại ít nhất 1 mẫu báo giá trong hệ thống.', 'error');
      setConfirmDeleteId(null);
      return;
    }
    const ok = await deleteQuotationTemplate(id);
    if (!ok) {
      showToast('Không thể xóa mẫu báo giá này.', 'error');
      setConfirmDeleteId(null);
      return;
    }
    const refreshed = await getQuotationTemplates();
    setTemplates(refreshed);
    setSelectedTemplate(cloneTemplate(refreshed[0]));
    setConfirmDeleteId(null);
    onTemplatesUpdated?.();
    showToast('Đã xóa mẫu báo giá.');
  };

  const handleApplyPreset = (presetId: QuotationThemePresetId) => {
    if (!selectedTemplate) return;
    setSelectedTemplate(applyThemePresetToTemplate(selectedTemplate, presetId));
    const presetName = QUOTATION_THEME_PRESETS.find((p) => p.id === presetId)?.name || presetId;
    showToast(`Đã áp dụng giao diện ${presetName}.`);
  };

  const handleSave = async () => {
    if (!selectedTemplate) return;
    setIsSaving(true);
    try {
      const updated: QuotationTemplate = {
        ...selectedTemplate,
        version: selectedTemplate.version + 1,
        updatedAt: new Date().toISOString(),
      };
      await saveQuotationTemplate(updated);
      const list = await getQuotationTemplates();
      setTemplates(list);
      setSelectedTemplate(updated);
      onTemplatesUpdated?.();
      showToast(`Đã lưu mẫu "${updated.name}" (v${updated.version}) lên đám mây!`);
    } catch (error) {
      console.error(error);
      showToast('Có lỗi khi lưu mẫu báo giá.', 'error');
    } finally {
      setIsSaving(false);
    }
  };

  const handleSetDefault = async (tmpl: QuotationTemplate) => {
    await setDefaultTemplate(tmpl.id);
    const list = await getQuotationTemplates();
    setTemplates(list);
    if (selectedTemplate?.id === tmpl.id) {
      setSelectedTemplate({ ...selectedTemplate, isDefault: true });
    }
    onTemplatesUpdated?.();
    showToast(`Đã đặt "${tmpl.name}" làm Mẫu Mặc Định.`);
  };

  const handleImageUpload = async (
    file: File | undefined,
    field: 'logoDataUrl' | 'signatureDataUrl' | 'stampDataUrl',
    maxDim: number,
    label: string
  ) => {
    if (!file || !selectedTemplate) return;
    try {
      const dataUrl = await compressImageFileToDataUrl(file, maxDim, 0.82);
      setSelectedTemplate({
        ...selectedTemplate,
        styles: { ...selectedTemplate.styles, [field]: dataUrl },
      });
      showToast(`Đã tải lên ${label} (đã tối ưu dung lượng).`);
    } catch (err) {
      showToast(err instanceof Error ? err.message : `Không thể tải ${label}.`, 'error');
    }
  };

  const handleTestPdf = async () => {
    if (!selectedTemplate) return;
    setIsExportingPdf(true);
    try {
      await exportQuoteToPdf(sampleQuote, previewCurrency, 'bilingual', selectedTemplate);
      showToast('Đã xuất thử PDF theo mẫu hiện tại.');
    } catch (err) {
      console.error(err);
      showToast('Không thể xuất thử PDF.', 'error');
    } finally {
      setIsExportingPdf(false);
    }
  };

  const handleTestPng = async () => {
    if (!selectedTemplate) return;
    setIsExportingPng(true);
    try {
      await exportQuoteToPng(sampleQuote, previewCurrency, selectedTemplate);
      showToast('Đã xuất thử ảnh PNG cho Zalo/WhatsApp.');
    } catch (err) {
      console.error(err);
      showToast('Không thể xuất thử ảnh PNG.', 'error');
    } finally {
      setIsExportingPng(false);
    }
  };

  const handleCompressToOnePage = () => {
    if (!selectedTemplate) return;
    setSelectedTemplate({
      ...selectedTemplate,
      styles: {
        ...selectedTemplate.styles,
        fontSizeScale: 'compact',
        showAmountInWords: false,
      },
    });
    showToast('Đã nén gọn bố cục tối ưu về 1 trang A4.');
  };

  const updateStyle = (patch: Partial<QuotationTemplate['styles']>) => {
    if (!selectedTemplate) return;
    setSelectedTemplate({
      ...selectedTemplate,
      styles: { ...selectedTemplate.styles, ...patch },
    });
  };

  return (
    <div
      className="fixed inset-0 z-50 bg-slate-950/85 backdrop-blur-xs flex items-center justify-center p-2 sm:p-3 overflow-hidden"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="bg-white text-slate-900 rounded-2xl shadow-2xl w-full max-w-[1440px] h-[94vh] flex flex-col border border-slate-700/30 overflow-hidden">
        {/* Studio Top Header */}
        <div className="px-4 sm:px-5 py-3 bg-slate-900 text-white flex items-center justify-between gap-3 border-b border-slate-800 shrink-0">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="p-2 bg-cyan-500/20 text-cyan-400 rounded-xl border border-cyan-500/30 shrink-0">
              <Layout className="w-4.5 h-4.5" />
            </div>
            <div className="min-w-0">
              <h3 className="font-bold text-sm sm:text-base truncate">
                Studio Thiết Kế Mẫu Xuất Báo Giá A4
              </h3>
              <p className="text-[11px] text-slate-400 truncate hidden sm:block">
                Chọn 1 chạm 5 Executive Theme • Brand Kit (Logo/Chữ ký/Con dấu) • Xem trực tiếp A4 tức thì
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            {selectedTemplate && !selectedTemplate.isDefault && (
              <button
                type="button"
                onClick={() => handleSetDefault(selectedTemplate)}
                className="hidden sm:flex items-center gap-1.5 px-3 py-1.5 bg-slate-800 hover:bg-slate-700 text-amber-300 border border-slate-700 text-xs font-semibold rounded-lg transition-colors cursor-pointer"
              >
                <Star className="w-3.5 h-3.5" />
                <span>Đặt Mặc Định</span>
              </button>
            )}
            <button
              type="button"
              disabled={isSaving || !selectedTemplate}
              onClick={handleSave}
              className="flex items-center gap-1.5 px-4 py-1.5 bg-cyan-600 hover:bg-cyan-500 disabled:opacity-50 text-white text-xs font-bold rounded-lg transition-colors shadow-xs cursor-pointer"
            >
              {isSaving ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Check className="w-3.5 h-3.5" />}
              <span>{isSaving ? 'Đang lưu...' : 'Lưu Mẫu'}</span>
            </button>
            <button
              type="button"
              onClick={onClose}
              className="p-1.5 text-slate-400 hover:text-white hover:bg-slate-800 rounded-lg transition-colors cursor-pointer"
              aria-label="Đóng Studio"
            >
              <X className="w-5 h-5" />
            </button>
          </div>
        </div>

        {/* Inline Toast Banner */}
        {toast && (
          <div
            className={`px-4 py-1.5 text-xs font-semibold text-center shrink-0 ${
              toast.type === 'error' ? 'bg-rose-600 text-white' : 'bg-emerald-600 text-white'
            }`}
          >
            {toast.text}
          </div>
        )}

        {/* Saved Templates Horizontal Strip */}
        <div className="px-4 py-2 bg-slate-50 border-b border-slate-200 flex items-center gap-2 overflow-x-auto shrink-0">
          <span className="text-[11px] font-bold text-slate-500 uppercase tracking-wider shrink-0 mr-1">
            Mẫu ({templates.length}):
          </span>
          {templates.map((tmpl) => {
            const isSel = selectedTemplate?.id === tmpl.id;
            return (
              <div
                key={tmpl.id}
                onClick={() => handleSelectTemplate(tmpl)}
                className={`group flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg border text-xs cursor-pointer shrink-0 transition-all ${
                  isSel
                    ? 'bg-slate-900 text-white border-slate-900 shadow-xs'
                    : 'bg-white text-slate-700 border-slate-200 hover:border-slate-300'
                }`}
              >
                <span
                  className="w-2.5 h-2.5 rounded-full shrink-0 border border-white/30"
                  style={{ backgroundColor: tmpl.styles.primaryColor }}
                />
                <span className="font-semibold max-w-[160px] truncate">{tmpl.name}</span>
                {tmpl.isDefault && (
                  <Star className={`w-3 h-3 shrink-0 ${isSel ? 'text-amber-400 fill-amber-400' : 'text-amber-500 fill-amber-500'}`} />
                )}
                {isSel && (
                  <div className="flex items-center gap-0.5 ml-1 pl-1 border-l border-slate-700" onClick={(e) => e.stopPropagation()}>
                    <button
                      type="button"
                      onClick={() => handleDuplicate(tmpl)}
                      className="p-0.5 text-slate-300 hover:text-cyan-300 cursor-pointer"
                      title="Nhân bản mẫu"
                    >
                      <Copy className="w-3 h-3" />
                    </button>
                    {templates.length > 1 && (
                      <button
                        type="button"
                        onClick={() => setConfirmDeleteId(confirmDeleteId === tmpl.id ? null : tmpl.id)}
                        className="p-0.5 text-slate-300 hover:text-rose-400 cursor-pointer"
                        title="Xóa mẫu"
                      >
                        <Trash2 className="w-3 h-3" />
                      </button>
                    )}
                  </div>
                )}
              </div>
            );
          })}
          <button
            type="button"
            onClick={handleCreateNew}
            className="flex items-center gap-1 px-2.5 py-1.5 bg-cyan-700 hover:bg-cyan-800 text-white text-xs font-bold rounded-lg shrink-0 transition-colors cursor-pointer ml-auto"
          >
            <Plus className="w-3.5 h-3.5" />
            <span>Tạo Mới</span>
          </button>
        </div>

        {/* Inline Delete Confirmation (no window.confirm) */}
        {confirmDeleteId && selectedTemplate && confirmDeleteId === selectedTemplate.id && (
          <div className="px-4 py-2 bg-rose-50 border-b border-rose-200 flex items-center justify-between gap-3 text-xs text-rose-900 shrink-0">
            <span>
              Bạn chắc chắn muốn xóa mẫu <strong>{selectedTemplate.name}</strong>?
            </span>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => setConfirmDeleteId(null)}
                className="px-2.5 py-1 bg-white border border-slate-300 rounded-md font-semibold text-slate-700 hover:bg-slate-50 cursor-pointer"
              >
                Hủy
              </button>
              <button
                type="button"
                onClick={() => handleConfirmDelete(confirmDeleteId)}
                className="px-2.5 py-1 bg-rose-600 text-white rounded-md font-bold hover:bg-rose-700 cursor-pointer"
              >
                Xác nhận xóa
              </button>
            </div>
          </div>
        )}

        {/* Main Split-Screen Studio Body */}
        {selectedTemplate ? (
          <div className="flex-1 min-h-0 grid grid-cols-1 lg:grid-cols-12 overflow-hidden">
            {/* LEFT PANEL (5 cols): Controls */}
            <div className="lg:col-span-5 flex flex-col min-h-0 border-r border-slate-200 bg-white">
              {/* Control Tabs */}
              <div className="grid grid-cols-3 border-b border-slate-200 bg-slate-50/70 shrink-0">
                <button
                  type="button"
                  onClick={() => setActiveTab('design')}
                  className={`py-2.5 px-2 text-xs font-bold border-b-2 flex items-center justify-center gap-1.5 transition-colors cursor-pointer ${
                    activeTab === 'design'
                      ? 'border-cyan-700 text-cyan-800 bg-white'
                      : 'border-transparent text-slate-500 hover:text-slate-900'
                  }`}
                >
                  <Palette className="w-3.5 h-3.5" />
                  <span>Theme & Bố cục</span>
                </button>
                <button
                  type="button"
                  onClick={() => setActiveTab('sections')}
                  className={`py-2.5 px-2 text-xs font-bold border-b-2 flex items-center justify-center gap-1.5 transition-colors cursor-pointer ${
                    activeTab === 'sections'
                      ? 'border-cyan-700 text-cyan-800 bg-white'
                      : 'border-transparent text-slate-500 hover:text-slate-900'
                  }`}
                >
                  <CheckSquare className="w-3.5 h-3.5" />
                  <span>Khối nội dung</span>
                </button>
                <button
                  type="button"
                  onClick={() => setActiveTab('brand')}
                  className={`py-2.5 px-2 text-xs font-bold border-b-2 flex items-center justify-center gap-1.5 transition-colors cursor-pointer ${
                    activeTab === 'brand'
                      ? 'border-cyan-700 text-cyan-800 bg-white'
                      : 'border-transparent text-slate-500 hover:text-slate-900'
                  }`}
                >
                  <Stamp className="w-3.5 h-3.5" />
                  <span>Logo & Con dấu</span>
                </button>
              </div>

              {/* Tab Content (Scrollable) */}
              <div className="flex-1 overflow-y-auto p-4 space-y-5">
                {activeTab === 'design' && (
                  <>
                    {/* 5 One-Click Executive Themes */}
                    <section className="space-y-2">
                      <div className="flex items-center gap-1.5 text-[11px] font-extrabold uppercase tracking-wider text-slate-700">
                        <Sparkles className="w-3.5 h-3.5 text-cyan-600" />
                        <span>5 Bộ Theme 1 Chạm (Executive Presets)</span>
                      </div>
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                        {QUOTATION_THEME_PRESETS.map((preset) => {
                          const isActive = resolvedStyles.themePreset === preset.id;
                          return (
                            <button
                              key={preset.id}
                              type="button"
                              onClick={() => handleApplyPreset(preset.id)}
                              className={`text-left p-2.5 rounded-xl border transition-all cursor-pointer ${
                                isActive
                                  ? 'border-cyan-600 bg-cyan-50/50 ring-1 ring-cyan-500/40'
                                  : 'border-slate-200 hover:border-slate-300 bg-white'
                              }`}
                            >
                              <div className="flex items-center justify-between gap-2">
                                <div className="flex items-center gap-1.5 min-w-0">
                                  <span
                                    className="w-3 h-3 rounded-full shrink-0"
                                    style={{ backgroundColor: preset.styles.primaryColor }}
                                  />
                                  <span
                                    className="w-2.5 h-2.5 rounded-full shrink-0 -ml-2 border border-white"
                                    style={{ backgroundColor: preset.styles.accentColor }}
                                  />
                                  <span className="text-xs font-bold text-slate-900 truncate">
                                    {preset.name}
                                  </span>
                                </div>
                                <span className="text-[9px] font-bold px-1.5 py-0.5 rounded bg-slate-100 text-slate-600 shrink-0">
                                  {preset.badge}
                                </span>
                              </div>
                              <p className="text-[10.5px] text-slate-500 mt-1 line-clamp-2 leading-snug">
                                {preset.description}
                              </p>
                            </button>
                          );
                        })}
                      </div>
                    </section>

                    {/* Colors */}
                    <section className="grid grid-cols-2 gap-3">
                      <div>
                        <label className="block text-[11px] font-bold text-slate-700 mb-1">Màu chủ đạo</label>
                        <div className="flex items-center gap-2">
                          <input
                            type="color"
                            value={resolvedStyles.primaryColor}
                            onChange={(e) => updateStyle({ primaryColor: e.target.value })}
                            className="w-9 h-9 rounded-lg border border-slate-300 cursor-pointer shrink-0"
                          />
                          <input
                            type="text"
                            value={resolvedStyles.primaryColor}
                            onChange={(e) => updateStyle({ primaryColor: e.target.value })}
                            className="w-full px-2.5 py-1.5 text-xs font-mono border border-slate-300 rounded-lg"
                          />
                        </div>
                      </div>
                      <div>
                        <label className="block text-[11px] font-bold text-slate-700 mb-1">Màu nhấn (Accent)</label>
                        <div className="flex items-center gap-2">
                          <input
                            type="color"
                            value={resolvedStyles.accentColor}
                            onChange={(e) => updateStyle({ accentColor: e.target.value })}
                            className="w-9 h-9 rounded-lg border border-slate-300 cursor-pointer shrink-0"
                          />
                          <input
                            type="text"
                            value={resolvedStyles.accentColor}
                            onChange={(e) => updateStyle({ accentColor: e.target.value })}
                            className="w-full px-2.5 py-1.5 text-xs font-mono border border-slate-300 rounded-lg"
                          />
                        </div>
                      </div>
                    </section>

                    {/* Density / Table / Watermark */}
                    <section className="grid grid-cols-2 gap-3">
                      <div>
                        <label className="block text-[11px] font-bold text-slate-700 mb-1">Mật độ dòng A4</label>
                        <select
                          value={resolvedStyles.fontSizeScale}
                          onChange={(e) =>
                            updateStyle({ fontSizeScale: e.target.value as 'compact' | 'standard' | 'spacious' })
                          }
                          className="w-full px-2.5 py-2 text-xs border border-slate-300 rounded-lg bg-white"
                        >
                          <option value="spacious">Thoáng (Spacious)</option>
                          <option value="standard">Chuẩn (Standard)</option>
                          <option value="compact">Gọn 1 trang (Compact)</option>
                        </select>
                      </div>
                      <div>
                        <label className="block text-[11px] font-bold text-slate-700 mb-1">Kiểu bảng phí</label>
                        <select
                          value={resolvedStyles.tableTheme}
                          onChange={(e) =>
                            updateStyle({ tableTheme: e.target.value as 'grid' | 'striped' | 'plain' })
                          }
                          className="w-full px-2.5 py-2 text-xs border border-slate-300 rounded-lg bg-white"
                        >
                          <option value="striped">Sọc xen kẽ (Striped)</option>
                          <option value="grid">Kẻ ô đầy đủ (Grid)</option>
                          <option value="plain">Tối giản mảnh (Plain)</option>
                        </select>
                      </div>
                      <div>
                        <label className="block text-[11px] font-bold text-slate-700 mb-1">Đóng dấu mờ (Watermark)</label>
                        <select
                          value={resolvedStyles.watermark}
                          onChange={(e) => updateStyle({ watermark: e.target.value as QuotationWatermarkMode })}
                          className="w-full px-2.5 py-2 text-xs border border-slate-300 rounded-lg bg-white"
                        >
                          {WATERMARK_OPTIONS.map((w) => (
                            <option key={w.value} value={w.value}>
                              {w.label}
                            </option>
                          ))}
                        </select>
                      </div>
                      <div>
                        <label className="block text-[11px] font-bold text-slate-700 mb-1">Bo góc & Header</label>
                        <select
                          value={resolvedStyles.headerStyle}
                          onChange={(e) =>
                            updateStyle({
                              headerStyle: e.target.value as 'corporate' | 'gradient' | 'minimal' | 'split',
                            })
                          }
                          className="w-full px-2.5 py-2 text-xs border border-slate-300 rounded-lg bg-white"
                        >
                          <option value="corporate">Corporate (Song sắc)</option>
                          <option value="gradient">Gradient (Hiện đại)</option>
                          <option value="minimal">Minimal (Tối giản)</option>
                          <option value="split">Split (Chia khối)</option>
                        </select>
                      </div>
                    </section>

                    {/* Identity Fields */}
                    <section className="space-y-2.5 pt-3 border-t border-slate-200">
                      <div className="text-[11px] font-extrabold uppercase tracking-wider text-slate-700">
                        Tên mẫu & Tiêu đề văn bản
                      </div>
                      <div className="grid grid-cols-3 gap-2">
                        <div className="col-span-2">
                          <label className="block text-[10.5px] font-semibold text-slate-600 mb-0.5">Tên mẫu</label>
                          <input
                            type="text"
                            value={selectedTemplate.name}
                            onChange={(e) => setSelectedTemplate({ ...selectedTemplate, name: e.target.value })}
                            className="w-full px-2.5 py-1.5 text-xs border border-slate-300 rounded-lg"
                          />
                        </div>
                        <div>
                          <label className="block text-[10.5px] font-semibold text-slate-600 mb-0.5">Mã code</label>
                          <input
                            type="text"
                            value={selectedTemplate.code}
                            onChange={(e) =>
                              setSelectedTemplate({ ...selectedTemplate, code: e.target.value.toUpperCase() })
                            }
                            className="w-full px-2.5 py-1.5 text-xs font-mono border border-slate-300 rounded-lg"
                          />
                        </div>
                      </div>
                      <div>
                        <label className="block text-[10.5px] font-semibold text-slate-600 mb-0.5">Tiêu đề Tiếng Việt</label>
                        <input
                          type="text"
                          value={selectedTemplate.sections.header.titleVi}
                          onChange={(e) =>
                            setSelectedTemplate({
                              ...selectedTemplate,
                              sections: {
                                ...selectedTemplate.sections,
                                header: { ...selectedTemplate.sections.header, titleVi: e.target.value },
                              },
                            })
                          }
                          className="w-full px-2.5 py-1.5 text-xs border border-slate-300 rounded-lg"
                        />
                      </div>
                      <div>
                        <label className="block text-[10.5px] font-semibold text-slate-600 mb-0.5">Tiêu đề Tiếng Anh</label>
                        <input
                          type="text"
                          value={selectedTemplate.sections.header.titleEn}
                          onChange={(e) =>
                            setSelectedTemplate({
                              ...selectedTemplate,
                              sections: {
                                ...selectedTemplate.sections,
                                header: { ...selectedTemplate.sections.header, titleEn: e.target.value },
                              },
                            })
                          }
                          className="w-full px-2.5 py-1.5 text-xs border border-slate-300 rounded-lg"
                        />
                      </div>
                      <div>
                        <label className="block text-[10.5px] font-semibold text-slate-600 mb-0.5">Ghi chú chân trang (Footer)</label>
                        <input
                          type="text"
                          value={selectedTemplate.sections.footer.customFooterText || ''}
                          onChange={(e) =>
                            setSelectedTemplate({
                              ...selectedTemplate,
                              sections: {
                                ...selectedTemplate.sections,
                                footer: { ...selectedTemplate.sections.footer, customFooterText: e.target.value },
                              },
                            })
                          }
                          className="w-full px-2.5 py-1.5 text-xs border border-slate-300 rounded-lg"
                        />
                      </div>
                    </section>
                  </>
                )}

                {activeTab === 'sections' && (
                  <div className="space-y-4">
                    {/* Executive Visual Elements */}
                    <section className="p-3.5 rounded-xl bg-slate-50 border border-slate-200 space-y-2.5">
                      <div className="text-[11px] font-extrabold uppercase tracking-wider text-slate-800">
                        Điểm nhấn trực quan cao cấp
                      </div>
                      <label className="flex items-center justify-between text-xs text-slate-700 cursor-pointer">
                        <span>Thanh hành trình Route Strip (POL → POD)</span>
                        <input
                          type="checkbox"
                          checked={resolvedStyles.showRouteStrip}
                          onChange={(e) => updateStyle({ showRouteStrip: e.target.checked })}
                          className="rounded text-cyan-700"
                        />
                      </label>
                      <label className="flex items-center justify-between text-xs text-slate-700 cursor-pointer">
                        <span>Dải màu phân biệt 4 chặng (POL / FRT / POD / OTH)</span>
                        <input
                          type="checkbox"
                          checked={resolvedStyles.showLegAccentBars}
                          onChange={(e) => updateStyle({ showLegAccentBars: e.target.checked })}
                          className="rounded text-cyan-700"
                        />
                      </label>
                      <label className="flex items-center justify-between text-xs text-slate-700 cursor-pointer">
                        <span>Hiển thị số tiền bằng chữ (VND)</span>
                        <input
                          type="checkbox"
                          checked={resolvedStyles.showAmountInWords}
                          onChange={(e) => updateStyle({ showAmountInWords: e.target.checked })}
                          className="rounded text-cyan-700"
                        />
                      </label>
                      <div className="pt-1 border-t border-slate-200 space-y-2">
                        <label className="flex items-center justify-between text-xs text-slate-700 cursor-pointer">
                          <span>Mã QR thông minh ở góc cuối báo giá</span>
                          <input
                            type="checkbox"
                            checked={resolvedStyles.showQrCode}
                            onChange={(e) => updateStyle({ showQrCode: e.target.checked })}
                            className="rounded text-cyan-700"
                          />
                        </label>
                        {resolvedStyles.showQrCode && (
                          <select
                            value={resolvedStyles.qrMode}
                            onChange={(e) => updateStyle({ qrMode: e.target.value as QuotationQrMode })}
                            className="w-full px-2.5 py-1.5 text-xs border border-slate-300 rounded-lg bg-white"
                          >
                            {QR_MODE_OPTIONS.map((q) => (
                              <option key={q.value} value={q.value}>
                                Nội dung QR: {q.label}
                              </option>
                            ))}
                          </select>
                        )}
                      </div>
                    </section>

                    {/* Charges Table */}
                    <section className="p-3.5 rounded-xl bg-slate-50 border border-slate-200 space-y-2.5">
                      <div className="text-[11px] font-extrabold uppercase tracking-wider text-slate-800">
                        Bảng cước phí
                      </div>
                      <select
                        value={selectedTemplate.sections.charges.groupBy}
                        onChange={(e) =>
                          setSelectedTemplate({
                            ...selectedTemplate,
                            sections: {
                              ...selectedTemplate.sections,
                              charges: {
                                ...selectedTemplate.sections.charges,
                                groupBy: e.target.value as 'LOCATION' | 'CATEGORY' | 'NONE',
                              },
                            },
                          })
                        }
                        className="w-full px-2.5 py-1.5 text-xs border border-slate-300 rounded-lg bg-white"
                      >
                        <option value="LOCATION">Nhóm theo 4 chặng POL / Freight / POD / Other</option>
                        <option value="CATEGORY">Nhóm theo danh mục phí</option>
                        <option value="NONE">Bảng phẳng không phân nhóm</option>
                      </select>
                      <div className="grid grid-cols-2 gap-2 pt-1">
                        {[
                          { label: 'Cột ĐVT', key: 'showUnitColumn' as const },
                          { label: 'Cột tiền gốc', key: 'showCurrencyColumn' as const },
                          { label: 'Cột VAT %', key: 'showVatColumn' as const },
                          { label: 'Ghi chú dòng phí', key: 'showNotes' as const },
                        ].map((item) => (
                          <label key={item.key} className="flex items-center gap-2 text-xs text-slate-700 cursor-pointer">
                            <input
                              type="checkbox"
                              checked={selectedTemplate.sections.charges[item.key]}
                              onChange={(e) =>
                                setSelectedTemplate({
                                  ...selectedTemplate,
                                  sections: {
                                    ...selectedTemplate.sections,
                                    charges: {
                                      ...selectedTemplate.sections.charges,
                                      [item.key]: e.target.checked,
                                    },
                                  },
                                })
                              }
                              className="rounded text-cyan-700"
                            />
                            <span>{item.label}</span>
                          </label>
                        ))}
                      </div>
                    </section>

                    {/* Shipment / Terms / Signature */}
                    <section className="p-3.5 rounded-xl bg-slate-50 border border-slate-200 space-y-2">
                      <div className="text-[11px] font-extrabold uppercase tracking-wider text-slate-800">
                        Lô hàng, Ngân hàng & Chữ ký
                      </div>
                      <div className="grid grid-cols-2 gap-2">
                        <label className="flex items-center gap-2 text-xs text-slate-700 cursor-pointer">
                          <input
                            type="checkbox"
                            checked={selectedTemplate.sections.shipment.showTransitTime}
                            onChange={(e) =>
                              setSelectedTemplate({
                                ...selectedTemplate,
                                sections: {
                                  ...selectedTemplate.sections,
                                  shipment: { ...selectedTemplate.sections.shipment, showTransitTime: e.target.checked },
                                },
                              })
                            }
                            className="rounded text-cyan-700"
                          />
                          <span>Transit Time</span>
                        </label>
                        <label className="flex items-center gap-2 text-xs text-slate-700 cursor-pointer">
                          <input
                            type="checkbox"
                            checked={selectedTemplate.sections.shipment.showFreeTime}
                            onChange={(e) =>
                              setSelectedTemplate({
                                ...selectedTemplate,
                                sections: {
                                  ...selectedTemplate.sections,
                                  shipment: { ...selectedTemplate.sections.shipment, showFreeTime: e.target.checked },
                                },
                              })
                            }
                            className="rounded text-cyan-700"
                          />
                          <span>Free Time (DEM/DET)</span>
                        </label>
                        <label className="flex items-center gap-2 text-xs text-slate-700 cursor-pointer">
                          <input
                            type="checkbox"
                            checked={selectedTemplate.sections.terms.showBankInfo}
                            onChange={(e) =>
                              setSelectedTemplate({
                                ...selectedTemplate,
                                sections: {
                                  ...selectedTemplate.sections,
                                  terms: { ...selectedTemplate.sections.terms, showBankInfo: e.target.checked },
                                },
                              })
                            }
                            className="rounded text-cyan-700"
                          />
                          <span>Tài khoản ngân hàng</span>
                        </label>
                        <label className="flex items-center gap-2 text-xs text-slate-700 cursor-pointer">
                          <input
                            type="checkbox"
                            checked={selectedTemplate.sections.signature.showCustomerSignature}
                            onChange={(e) =>
                              setSelectedTemplate({
                                ...selectedTemplate,
                                sections: {
                                  ...selectedTemplate.sections,
                                  signature: {
                                    ...selectedTemplate.sections.signature,
                                    showCustomerSignature: e.target.checked,
                                  },
                                },
                              })
                            }
                            className="rounded text-cyan-700"
                          />
                          <span>Chữ ký khách hàng</span>
                        </label>
                        <label className="flex items-center gap-2 text-xs text-slate-700 cursor-pointer">
                          <input
                            type="checkbox"
                            checked={selectedTemplate.sections.signature.showCompanySignature}
                            onChange={(e) =>
                              setSelectedTemplate({
                                ...selectedTemplate,
                                sections: {
                                  ...selectedTemplate.sections,
                                  signature: {
                                    ...selectedTemplate.sections.signature,
                                    showCompanySignature: e.target.checked,
                                  },
                                },
                              })
                            }
                            className="rounded text-cyan-700"
                          />
                          <span>Chữ ký công ty</span>
                        </label>
                        <label className="flex items-center gap-2 text-xs text-slate-700 cursor-pointer">
                          <input
                            type="checkbox"
                            checked={selectedTemplate.sections.footer.showPageNumbers}
                            onChange={(e) =>
                              setSelectedTemplate({
                                ...selectedTemplate,
                                sections: {
                                  ...selectedTemplate.sections,
                                  footer: { ...selectedTemplate.sections.footer, showPageNumbers: e.target.checked },
                                },
                              })
                            }
                            className="rounded text-cyan-700"
                          />
                          <span>Số trang (Page X/Y)</span>
                        </label>
                      </div>
                    </section>
                  </div>
                )}

                {activeTab === 'brand' && (
                  <div className="space-y-4">
                    <p className="text-[11px] text-slate-600 bg-cyan-50/70 border border-cyan-200 rounded-xl p-3 leading-relaxed">
                      Ảnh tải lên được tự động nén gọn ngay trên trình duyệt để đồng bộ nhanh lên đám mây mà không làm chậm hệ thống. Nên dùng ảnh PNG nền trong suốt cho chữ ký và con dấu tròn.
                    </p>

                    {[
                      {
                        label: 'Logo Công Ty',
                        desc: 'Hiển thị trên đầu trang A4, PDF và ảnh Zalo PNG.',
                        field: 'logoDataUrl' as const,
                        maxDim: 320,
                        inputRef: logoInputRef,
                      },
                      {
                        label: 'Chữ Ký Số (Sales / Giám Đốc)',
                        desc: 'Đặt tự động phía trên tên người đại diện ký báo giá.',
                        field: 'signatureDataUrl' as const,
                        maxDim: 300,
                        inputRef: sigInputRef,
                      },
                      {
                        label: 'Con Dấu Tròn Doanh Nghiệp',
                        desc: 'Đóng đè tinh tế bên trái khung chữ ký công ty.',
                        field: 'stampDataUrl' as const,
                        maxDim: 260,
                        inputRef: stampInputRef,
                      },
                    ].map((asset) => {
                      const currentUrl = selectedTemplate.styles[asset.field];
                      return (
                        <div
                          key={asset.field}
                          className="p-3.5 rounded-xl border border-slate-200 bg-slate-50/60 flex items-center gap-3"
                        >
                          <div className="w-16 h-16 rounded-lg bg-white border border-dashed border-slate-300 flex items-center justify-center overflow-hidden shrink-0">
                            {currentUrl ? (
                              <img src={currentUrl} alt={asset.label} className="max-w-full max-h-full object-contain" />
                            ) : (
                              <Upload className="w-5 h-5 text-slate-300" />
                            )}
                          </div>
                          <div className="flex-1 min-w-0">
                            <div className="text-xs font-bold text-slate-800">{asset.label}</div>
                            <div className="text-[10.5px] text-slate-500 leading-snug">{asset.desc}</div>
                            <div className="flex items-center gap-2 mt-2">
                              <input
                                ref={asset.inputRef}
                                type="file"
                                accept="image/*"
                                className="hidden"
                                onChange={(e) => {
                                  handleImageUpload(e.target.files?.[0], asset.field, asset.maxDim, asset.label);
                                  e.target.value = '';
                                }}
                              />
                              <button
                                type="button"
                                onClick={() => asset.inputRef.current?.click()}
                                className="px-2.5 py-1 bg-slate-900 hover:bg-slate-800 text-white text-[11px] font-semibold rounded-md cursor-pointer"
                              >
                                {currentUrl ? 'Đổi ảnh' : 'Tải ảnh lên'}
                              </button>
                              {currentUrl && (
                                <button
                                  type="button"
                                  onClick={() => updateStyle({ [asset.field]: undefined })}
                                  className="px-2 py-1 bg-white hover:bg-rose-50 text-rose-600 border border-rose-200 text-[11px] font-semibold rounded-md cursor-pointer"
                                >
                                  Gỡ bỏ
                                </button>
                              )}
                            </div>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>
            </div>

            {/* RIGHT PANEL (7 cols): Live Split-Screen A4 Preview */}
            <div className="lg:col-span-7 flex flex-col min-h-0 bg-slate-800">
              {/* Preview Toolbar */}
              <div className="px-4 py-2 bg-slate-900/80 border-b border-slate-700 flex flex-wrap items-center justify-between gap-2 shrink-0 text-white">
                <div className="flex items-center gap-2">
                  <span className="text-[11px] font-bold text-slate-300 uppercase tracking-wider">
                    Xem trực tiếp A4
                  </span>
                  <span
                    className={`px-2 py-0.5 rounded text-[10px] font-bold border ${
                      pageEstimate.pages === 1
                        ? 'bg-emerald-500/20 text-emerald-300 border-emerald-500/30'
                        : 'bg-amber-500/20 text-amber-300 border-amber-500/30'
                    }`}
                  >
                    {pageEstimate.label}
                  </span>
                  {pageEstimate.canCompressToOnePage && (
                    <button
                      type="button"
                      onClick={handleCompressToOnePage}
                      className="flex items-center gap-1 px-2 py-0.5 bg-amber-600 hover:bg-amber-500 text-white text-[10px] font-bold rounded cursor-pointer"
                    >
                      <Minimize2 className="w-3 h-3" />
                      <span>Tự nén về 1 trang</span>
                    </button>
                  )}
                </div>

                <div className="flex items-center gap-1.5">
                  <div className="flex items-center bg-slate-800 rounded-md p-0.5 border border-slate-700">
                    {(['USD', 'VND'] as const).map((curr) => (
                      <button
                        key={curr}
                        type="button"
                        onClick={() => setPreviewCurrency(curr)}
                        className={`px-2 py-0.5 text-[10px] font-bold rounded cursor-pointer ${
                          previewCurrency === curr ? 'bg-cyan-500 text-slate-950' : 'text-slate-300'
                        }`}
                      >
                        {curr}
                      </button>
                    ))}
                  </div>

                  <select
                    value={previewZoom}
                    onChange={(e) => setPreviewZoom(Number(e.target.value))}
                    className="bg-slate-800 text-slate-200 text-[10.5px] font-mono px-2 py-1 rounded-md border border-slate-700 cursor-pointer"
                  >
                    <option value={0.6}>60%</option>
                    <option value={0.78}>78%</option>
                    <option value={0.9}>90%</option>
                    <option value={1}>100%</option>
                  </select>

                  <button
                    type="button"
                    onClick={handleTestPng}
                    disabled={isExportingPng}
                    className="flex items-center gap-1 px-2.5 py-1 bg-sky-600 hover:bg-sky-500 disabled:opacity-60 text-white text-[11px] font-semibold rounded-md cursor-pointer"
                    title="Xuất thử ảnh PNG Zalo"
                  >
                    {isExportingPng ? <Loader2 className="w-3 h-3 animate-spin" /> : <ImageIcon className="w-3 h-3" />}
                    <span>PNG</span>
                  </button>

                  <button
                    type="button"
                    onClick={handleTestPdf}
                    disabled={isExportingPdf}
                    className="flex items-center gap-1 px-2.5 py-1 bg-rose-600 hover:bg-rose-500 disabled:opacity-60 text-white text-[11px] font-semibold rounded-md cursor-pointer"
                    title="Xuất thử file PDF"
                  >
                    {isExportingPdf ? <Loader2 className="w-3 h-3 animate-spin" /> : <FileDown className="w-3 h-3" />}
                    <span>PDF</span>
                  </button>
                </div>
              </div>

              {/* Scrollable Desk Area */}
              <div className="flex-1 overflow-auto p-4 sm:p-6 flex justify-center items-start">
                <div
                  style={{
                    transform: `scale(${previewZoom})`,
                    transformOrigin: 'top center',
                    width: '794px',
                    flexShrink: 0,
                  }}
                >
                  <QuotationA4Sheet
                    quote={sampleQuote}
                    currency={previewCurrency}
                    template={selectedTemplate}
                  />
                </div>
              </div>
            </div>
          </div>
        ) : (
          <div className="flex-1 flex items-center justify-center text-slate-400 p-8 italic text-sm">
            Vui lòng chọn hoặc tạo mới một mẫu báo giá để bắt đầu thiết kế.
          </div>
        )}
      </div>
    </div>
  );
};
