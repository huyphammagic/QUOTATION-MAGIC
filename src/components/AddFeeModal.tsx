import React, { useState, useMemo, useEffect, useRef } from 'react';
import {
  LineItem,
  FeeCategory,
  ChargeLocation,
  ChargeBasis,
  Currency,
  SurchargeItem,
} from '../types/logistics';
import { PRESET_LOCAL_CHARGES } from '../data/presets';
import { getSavedSurcharges, getSavedChargeMasters, saveSurchargeItem } from '../utils/storage';
import { calculateLineItem, formatUSD, formatVND, formatPercent } from '../utils/formatters';
import { LEG_THEME, LEG_ORDERED_LIST } from '../utils/legTheme';
import {
  Search,
  Plus,
  X,
  Receipt,
  Check,
  ChevronDown,
  RotateCcw,
  CheckCircle2,
  ChevronUp,
  Anchor,
  Ship,
  MapPin,
  Compass,
  AlertTriangle,
} from 'lucide-react';

interface AddFeeModalProps {
  isOpen: boolean;
  onClose: () => void;
  onAddItem: (item: LineItem) => void;
  exchangeRate: number;
  initialLocation?: ChargeLocation;
  initialCategory?: FeeCategory;
}

export interface UnifiedSurchargeOption {
  id: string;
  code: string;
  nameVi: string;
  nameEn?: string;
  category: FeeCategory;
  location: ChargeLocation;
  basis: ChargeBasis;
  unit: string;
  priceUsd: number;
  priceVnd: number;
  costUsd?: number;
  costVnd?: number;
  vatRate: number;
  currency: Currency;
  source: 'PRESET' | 'SAVED' | 'MASTER';
}

const COMMON_UNITS = [
  'Container',
  'Bill',
  'Set',
  'CBM',
  'KGS',
  'Tờ khai',
  'Trip',
  'Shipment',
  'Pallet',
  'Gói',
];

const BASIS_OPTIONS: { value: ChargeBasis; label: string }[] = [
  { value: 'PER_CONTAINER', label: 'Theo Container (/Container)' },
  { value: 'PER_BL', label: 'Theo Vận Đơn (/B/L)' },
  { value: 'PER_WM', label: 'Theo Cước W/M (/CBM hoặc Tấn)' },
  { value: 'PER_KG', label: 'Theo Trọng Lượng (/KG)' },
  { value: 'PER_CHARGEABLE_KG', label: 'Theo Chargeable Weight (/CW)' },
  { value: 'PER_CBM', label: 'Theo Thể Tích (/CBM)' },
  { value: 'PER_SHIPMENT', label: 'Trọn Gói Theo Lô (/Shipment)' },
  { value: 'PER_TRIP', label: 'Theo Chuyến Xe (/Trip)' },
  { value: 'PER_DOCUMENT', label: 'Theo Bộ Chứng Từ (/Set)' },
  { value: 'FIXED', label: 'Cố Định (Lump-sum)' },
];

const VAT_OPTIONS = [0, 5, 8, 10] as const;

const LEG_SEGMENT_LABELS: Record<ChargeLocation, string> = {
  POL: '1. POL · Xuất',
  FREIGHT: '2. FREIGHT',
  POD: '3. POD · Nhập',
  OTHER: '4. OTHER · Khác',
};

function LegIcon({ location, className }: { location: ChargeLocation; className?: string }) {
  if (location === 'POL') return <Anchor className={className} />;
  if (location === 'FREIGHT') return <Ship className={className} />;
  if (location === 'POD') return <MapPin className={className} />;
  return <Compass className={className} />;
}

export const AddFeeModal: React.FC<AddFeeModalProps> = ({
  isOpen,
  onClose,
  onAddItem,
  exchangeRate,
  initialLocation = 'POL',
  initialCategory = 'LOCAL_CHARGE',
}) => {
  const [isDropdownOpen, setIsDropdownOpen] = useState(false);
  const [dropdownLocationFilter, setDropdownLocationFilter] = useState<ChargeLocation | 'ALL'>('ALL');
  const [highlightedIndex, setHighlightedIndex] = useState(-1);
  const dropdownRef = useRef<HTMLDivElement>(null);
  const nameInputRef = useRef<HTMLInputElement>(null);
  const codeInputRef = useRef<HTMLInputElement>(null);

  const [selectedPresetNotice, setSelectedPresetNotice] = useState<string | null>(null);

  const [formData, setFormData] = useState<{
    code: string;
    description: string;
    category: FeeCategory;
    location: ChargeLocation;
    basis: ChargeBasis;
    unit: string;
    quantity: number;
    currency: Currency;
    unitPrice: number;
    costPrice: number;
    vatRate: number;
    note: string;
    saveToCatalog: boolean;
  }>({
    code: '',
    description: '',
    category: initialCategory,
    location: initialLocation,
    basis: initialLocation === 'FREIGHT' ? 'PER_CONTAINER' : 'PER_BL',
    unit: initialLocation === 'FREIGHT' ? 'Container' : 'Bill',
    quantity: 1,
    currency: 'USD',
    unitPrice: initialLocation === 'FREIGHT' ? 850 : 50,
    costPrice: initialLocation === 'FREIGHT' ? 700 : 35,
    vatRate: initialLocation === 'FREIGHT' ? 0 : 8,
    note: '',
    saveToCatalog: false,
  });

  useEffect(() => {
    if (isOpen) {
      setIsDropdownOpen(false);
      setHighlightedIndex(-1);
      setDropdownLocationFilter(initialLocation || 'ALL');
      setSelectedPresetNotice(null);
      setFormData({
        code: '',
        description: '',
        category: initialCategory,
        location: initialLocation,
        basis: initialLocation === 'FREIGHT' ? 'PER_CONTAINER' : 'PER_BL',
        unit: initialLocation === 'FREIGHT' ? 'Container' : 'Bill',
        quantity: 1,
        currency: 'USD',
        unitPrice: initialLocation === 'FREIGHT' ? 850 : 50,
        costPrice: initialLocation === 'FREIGHT' ? 700 : 35,
        vatRate: initialLocation === 'FREIGHT' ? 0 : 8,
        note: '',
        saveToCatalog: false,
      });
    }
  }, [isOpen, initialLocation, initialCategory]);

  // Close dropdown on click outside
  useEffect(() => {
    const handleClickOutside = (e: MouseEvent) => {
      if (dropdownRef.current && !dropdownRef.current.contains(e.target as Node)) {
        setIsDropdownOpen(false);
      }
    };
    if (isDropdownOpen) {
      document.addEventListener('mousedown', handleClickOutside);
    }
    return () => {
      document.removeEventListener('mousedown', handleClickOutside);
    };
  }, [isDropdownOpen]);

  // Close modal with Escape when suggestion dropdown is closed
  useEffect(() => {
    if (!isOpen) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !isDropdownOpen) {
        onClose();
      }
    };
    document.addEventListener('keydown', handleKeyDown);
    return () => document.removeEventListener('keydown', handleKeyDown);
  }, [isOpen, isDropdownOpen, onClose]);

  // Aggregate all known surcharges from storage and presets
  const allSurcharges = useMemo<UnifiedSurchargeOption[]>(() => {
    const list: UnifiedSurchargeOption[] = [];
    const seenCodes = new Set<string>();

    const saved = getSavedSurcharges() || [];
    saved.forEach((s) => {
      const codeUpper = (s.code || '').trim().toUpperCase();
      if (!codeUpper || seenCodes.has(codeUpper)) return;
      seenCodes.add(codeUpper);

      list.push({
        id: s.id || `saved-${codeUpper}`,
        code: codeUpper,
        nameVi: s.name,
        category: s.category || 'LOCAL_CHARGE',
        location: s.location || 'POL',
        basis: 'PER_CONTAINER',
        unit: s.unit || 'Container',
        priceUsd: Number(s.priceUsd) || 0,
        priceVnd: Number(s.priceVnd) || 0,
        vatRate: Number(s.vatRate) ?? 8,
        currency: s.currency || 'USD',
        source: 'SAVED',
      });
    });

    const masters = getSavedChargeMasters() || [];
    masters.forEach((m) => {
      if (m.status === 'INACTIVE') return;
      const codeUpper = (m.chargeCode || '').trim().toUpperCase();
      if (!codeUpper || seenCodes.has(codeUpper)) return;
      seenCodes.add(codeUpper);

      list.push({
        id: m.id || `master-${codeUpper}`,
        code: codeUpper,
        nameVi: m.chargeName,
        nameEn: m.chargeNameEn,
        category: m.category || 'LOCAL_CHARGE',
        location: m.location || 'POL',
        basis: m.defaultBasis || 'PER_CONTAINER',
        unit: m.defaultUnit || 'Container',
        priceUsd: m.defaultCurrency === 'USD' ? 50 : 0,
        priceVnd: m.defaultCurrency === 'VND' ? 1250000 : 0,
        vatRate: m.taxable ? (m.defaultVatRate ?? 8) : 0,
        currency: m.defaultCurrency || 'USD',
        source: 'MASTER',
      });
    });

    PRESET_LOCAL_CHARGES.forEach((preset, idx) => {
      const codeUpper = (preset.code || '').trim().toUpperCase();
      if (!codeUpper || seenCodes.has(codeUpper)) return;
      seenCodes.add(codeUpper);

      list.push({
        id: `preset-${codeUpper}-${idx}`,
        code: codeUpper,
        nameVi: preset.name,
        category: preset.category,
        location: preset.location || 'POL',
        basis: preset.category === 'FREIGHT' ? 'PER_CONTAINER' : 'PER_BL',
        unit: preset.unit,
        priceUsd: preset.priceUsd,
        priceVnd: preset.priceVnd,
        vatRate: preset.vat,
        currency: preset.currency,
        source: 'PRESET',
      });
    });

    return list;
  }, [isOpen]);

  const filteredDropdownOptions = useMemo(() => {
    const q = formData.description.trim().toLowerCase();

    return allSurcharges.filter((item) => {
      if (dropdownLocationFilter !== 'ALL' && item.location !== dropdownLocationFilter) {
        return false;
      }
      if (!q) return true;

      const matchCode = item.code.toLowerCase().includes(q);
      const matchNameVi = item.nameVi.toLowerCase().includes(q);
      const matchNameEn = item.nameEn?.toLowerCase().includes(q);
      const matchUnit = item.unit.toLowerCase().includes(q);
      const matchCategory = item.category.toLowerCase().includes(q);

      return matchCode || matchNameVi || matchNameEn || matchUnit || matchCategory;
    });
  }, [allSurcharges, formData.description, dropdownLocationFilter]);

  const isExactMatch = useMemo(() => {
    const desc = formData.description.trim().toLowerCase();
    if (!desc) return false;
    return allSurcharges.some(
      (s) => s.code.toLowerCase() === desc || s.nameVi.toLowerCase() === desc
    );
  }, [allSurcharges, formData.description]);

  const handleNameKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.key === 'ArrowDown') {
      if (!isDropdownOpen) {
        setIsDropdownOpen(true);
        return;
      }
      e.preventDefault();
      setHighlightedIndex((prev) =>
        prev < filteredDropdownOptions.length - 1 ? prev + 1 : 0
      );
    } else if (e.key === 'ArrowUp') {
      if (!isDropdownOpen) return;
      e.preventDefault();
      setHighlightedIndex((prev) =>
        prev > 0 ? prev - 1 : filteredDropdownOptions.length - 1
      );
    } else if (e.key === 'Enter') {
      if (isDropdownOpen) {
        if (highlightedIndex >= 0 && highlightedIndex < filteredDropdownOptions.length) {
          e.preventDefault();
          handleSelectFromDropdown(filteredDropdownOptions[highlightedIndex]);
          return;
        }
        e.preventDefault();
        setIsDropdownOpen(false);
        codeInputRef.current?.focus();
      }
    } else if (e.key === 'Escape') {
      if (isDropdownOpen) {
        e.preventDefault();
        e.stopPropagation();
        setIsDropdownOpen(false);
      }
    }
  };

  const handleSelectFromDropdown = (item: UnifiedSurchargeOption) => {
    const isUsd = item.currency === 'USD';
    const unitPrice = isUsd ? item.priceUsd : item.priceVnd;
    const costPrice =
      item.costUsd !== undefined
        ? isUsd
          ? item.costUsd
          : item.costVnd || 0
        : Math.round(unitPrice * 0.8 * 100) / 100;

    setFormData({
      code: item.code,
      description: item.nameVi,
      category: item.category,
      location: item.location,
      basis: item.basis,
      unit: item.unit,
      quantity: 1,
      currency: item.currency,
      unitPrice,
      costPrice,
      vatRate: item.vatRate,
      note: item.nameEn ? `English: ${item.nameEn}` : '',
      saveToCatalog: false,
    });

    setIsDropdownOpen(false);
    setHighlightedIndex(-1);
    setSelectedPresetNotice(`Đã điền tự động "${item.code} · ${item.nameVi}"`);
    setTimeout(() => setSelectedPresetNotice(null), 3200);
  };

  const handleResetToManual = () => {
    setFormData({
      code: '',
      description: '',
      category: initialCategory,
      location: initialLocation,
      basis: initialLocation === 'FREIGHT' ? 'PER_CONTAINER' : 'PER_BL',
      unit: initialLocation === 'FREIGHT' ? 'Container' : 'Bill',
      quantity: 1,
      currency: 'USD',
      unitPrice: initialLocation === 'FREIGHT' ? 850 : 50,
      costPrice: initialLocation === 'FREIGHT' ? 700 : 35,
      vatRate: initialLocation === 'FREIGHT' ? 0 : 8,
      note: '',
      saveToCatalog: false,
    });
    setSelectedPresetNotice('Đã làm mới biểu mẫu.');
    setTimeout(() => setSelectedPresetNotice(null), 2400);
  };

  const handleSubmit = (keepOpen = false) => {
    const finalDescription = (formData.description || '').trim() || 'Phí dịch vụ mới';
    const finalCode = (formData.code || '').trim().toUpperCase() || 'CHARGE';

    const newItem: LineItem = {
      id: `item-${Date.now()}-${Math.random().toString(36).substring(2, 7)}`,
      code: finalCode,
      description: finalDescription,
      category: formData.category,
      location: formData.location,
      basis: formData.basis,
      unit: formData.unit || 'Container',
      quantity: Number(formData.quantity) > 0 ? Number(formData.quantity) : 1,
      currency: formData.currency,
      unitPrice: Number(formData.unitPrice) || 0,
      costPrice: Number(formData.costPrice) || 0,
      vatRate: Number(formData.vatRate) || 0,
      amountUsd: 0,
      amountVnd: 0,
      note: formData.note.trim(),
    };

    const calculated = calculateLineItem(newItem, exchangeRate);
    onAddItem(calculated);

    if (formData.saveToCatalog) {
      try {
        const catalogItem: SurchargeItem = {
          id: `surcharge-${Date.now()}`,
          code: finalCode,
          name: finalDescription,
          category: formData.category,
          transportMode: 'ALL',
          location: formData.location,
          unit: formData.unit,
          priceUsd:
            formData.currency === 'USD'
              ? Number(formData.unitPrice)
              : Math.round((Number(formData.unitPrice) / exchangeRate) * 100) / 100,
          priceVnd:
            formData.currency === 'VND'
              ? Number(formData.unitPrice)
              : Math.round(Number(formData.unitPrice) * exchangeRate),
          vatRate: Number(formData.vatRate) || 0,
          currency: formData.currency,
        };
        saveSurchargeItem(catalogItem);
      } catch (err) {
        console.warn('Could not auto-save to surcharge catalog:', err);
      }
    }

    if (keepOpen) {
      setFormData((prev) => ({
        ...prev,
        code: '',
        description: '',
        unitPrice: prev.currency === 'USD' ? 50 : 1250000,
        costPrice: prev.currency === 'USD' ? 40 : 1000000,
        note: '',
        saveToCatalog: false,
      }));
      setSelectedPresetNotice(`Đã thêm "${finalCode}" vào báo giá. Sẵn sàng nhập dòng tiếp theo.`);
      setTimeout(() => setSelectedPresetNotice(null), 2800);
      nameInputRef.current?.focus();
    } else {
      onClose();
    }
  };

  const previewCalculation = useMemo(() => {
    const qty = Number(formData.quantity) || 0;
    const sellUnit = Number(formData.unitPrice) || 0;
    const costUnit = Number(formData.costPrice) || 0;
    const vat = Number(formData.vatRate) || 0;
    const isUsd = formData.currency === 'USD';
    const safeRate = exchangeRate > 0 ? exchangeRate : 25400;

    const subtotalSelling = qty * sellUnit;
    const subtotalCost = qty * costUnit;
    const vatAmount = subtotalSelling * (vat / 100);
    const totalWithVat = subtotalSelling + vatAmount;
    const profit = subtotalSelling - subtotalCost;
    const marginPercent = subtotalSelling > 0 ? (profit / subtotalSelling) * 100 : 0;

    const amountUsd = isUsd ? subtotalSelling : subtotalSelling / safeRate;
    const amountVnd = isUsd ? subtotalSelling * safeRate : subtotalSelling;
    const totalWithVatUsd = isUsd ? totalWithVat : totalWithVat / safeRate;
    const totalWithVatVnd = isUsd ? totalWithVat * safeRate : totalWithVat;
    const profitUsd = isUsd ? profit : profit / safeRate;
    const profitVnd = isUsd ? profit * safeRate : profit;

    return {
      subtotalSelling,
      subtotalCost,
      vatAmount,
      totalWithVat,
      profit,
      marginPercent,
      amountUsd,
      amountVnd,
      totalWithVatUsd,
      totalWithVatVnd,
      profitUsd,
      profitVnd,
    };
  }, [formData, exchangeRate]);

  if (!isOpen) return null;

  const activeLegTheme = LEG_THEME[formData.location];
  const isUsd = formData.currency === 'USD';
  const formatPrimary = (val: number) => (isUsd ? formatUSD(val) : formatVND(val));
  const isLoss = previewCalculation.profit < 0;

  const marginStatus =
    previewCalculation.subtotalSelling <= 0
      ? { label: 'Chưa có giá bán', bar: 'bg-slate-300', text: 'text-slate-500' }
      : previewCalculation.marginPercent >= 20
      ? { label: 'Biên lãi tốt', bar: 'bg-emerald-500', text: 'text-emerald-700' }
      : previewCalculation.marginPercent >= 10
      ? { label: 'Ổn định', bar: 'bg-blue-600', text: 'text-blue-700' }
      : previewCalculation.marginPercent >= 0
      ? { label: 'Biên mỏng', bar: 'bg-amber-500', text: 'text-amber-700' }
      : { label: 'Đang bán lỗ', bar: 'bg-rose-500', text: 'text-rose-700' };

  const clampedMarginWidth = Math.max(0, Math.min(100, previewCalculation.marginPercent * 2));

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-2 sm:p-4 bg-slate-950/60 backdrop-blur-[2px] animate-in fade-in duration-150"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div
        className="bg-white rounded-2xl shadow-2xl border border-slate-200 w-full max-w-4xl max-h-[95vh] sm:max-h-[92vh] flex flex-col overflow-hidden animate-in zoom-in-95 duration-150"
        role="dialog"
        aria-modal="true"
        aria-labelledby="modal-add-fee-title"
      >
        {/* Crisp 3px top semantic accent bar synced to selected leg */}
        <div aria-hidden="true" className={`h-[3px] w-full shrink-0 transition-colors duration-200 ${activeLegTheme.barBg}`} />

        {/* Clean Single-Elevation Header */}
        <div className="px-5 py-4 sm:px-6 bg-white border-b border-slate-200/80 flex items-center justify-between gap-3 shrink-0">
          <div className="flex items-center gap-3 min-w-0">
            <div className={`w-9 h-9 rounded-xl flex items-center justify-center shrink-0 transition-colors ${activeLegTheme.tagClass}`}>
              <Receipt className="w-4.5 h-4.5" />
            </div>
            <div className="min-w-0">
              <h3 id="modal-add-fee-title" className="text-[15px] sm:text-base font-bold text-slate-900 tracking-tight truncate">
                Điền Thông Tin Chi Phí Báo Giá
              </h3>
              <p className="text-xs text-slate-500 mt-0.5 flex items-center gap-1.5 truncate">
                <span className={`font-semibold ${activeLegTheme.codeText}`}>{activeLegTheme.cardLabel}</span>
                <span aria-hidden="true" className="text-slate-300">·</span>
                <span className="tabular-nums">{allSurcharges.length} phụ phí mẫu</span>
                <span aria-hidden="true" className="text-slate-300 hidden sm:inline">·</span>
                <span className="hidden sm:inline">Chọn gợi ý hoặc nhập tự do</span>
              </p>
            </div>
          </div>

          <div className="flex items-center gap-1.5 shrink-0">
            <button
              type="button"
              onClick={handleResetToManual}
              className="inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-medium text-slate-600 hover:text-slate-900 hover:bg-slate-100 rounded-lg transition-colors cursor-pointer whitespace-nowrap"
              title="Xóa trắng biểu mẫu để nhập phí mới"
            >
              <RotateCcw className="w-3.5 h-3.5" />
              <span className="hidden sm:inline">Làm mới</span>
            </button>
            <button
              type="button"
              onClick={onClose}
              className="p-1.5 text-slate-400 hover:text-slate-700 hover:bg-slate-100 rounded-lg transition-colors cursor-pointer"
              aria-label="Đóng cửa sổ"
            >
              <X className="w-5 h-5" />
            </button>
          </div>
        </div>

        {/* Transient Feedback Banner */}
        {selectedPresetNotice && (
          <div className="bg-emerald-50 border-b border-emerald-200/80 px-5 sm:px-6 py-2 flex items-center justify-between gap-2 text-xs text-emerald-900 shrink-0">
            <div className="flex items-center gap-2 min-w-0">
              <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
              <span className="font-medium truncate">{selectedPresetNotice}</span>
            </div>
            <button
              type="button"
              onClick={() => setSelectedPresetNotice(null)}
              className="text-emerald-700 hover:text-emerald-950 p-0.5 rounded cursor-pointer"
              aria-label="Ẩn thông báo"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          </div>
        )}

        {/* Split Body: Left Form (White) | Right Financial Summary (Soft Slate) */}
        <div className="flex-1 overflow-y-auto grid grid-cols-1 md:grid-cols-12 md:divide-x md:divide-slate-200/80">
          {/* Left Column: Clean Grouped Inputs (Zero nested cards) */}
          <div className="md:col-span-8 p-5 sm:p-6 space-y-5 bg-white">
            {/* 1. Chặng tính phí (1-Click Segmented Selector synced to LEG_THEME) */}
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-2">
                Chặng tính phí
              </label>
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-1.5 p-1 bg-slate-100/90 rounded-xl border border-slate-200/70">
                {LEG_ORDERED_LIST.map((loc) => {
                  const theme = LEG_THEME[loc];
                  const isSelected = formData.location === loc;
                  return (
                    <button
                      key={loc}
                      type="button"
                      onClick={() => setFormData({ ...formData, location: loc })}
                      className={`inline-flex items-center justify-center gap-1.5 px-2.5 py-2 rounded-lg text-xs font-semibold transition-colors cursor-pointer whitespace-nowrap ${
                        isSelected
                          ? `${theme.barBg} text-white shadow-xs`
                          : 'text-slate-600 hover:text-slate-900 hover:bg-white/80'
                      }`}
                    >
                      <LegIcon location={loc} className="w-3.5 h-3.5 shrink-0" />
                      <span>{LEG_SEGMENT_LABELS[loc]}</span>
                    </button>
                  );
                })}
              </div>
            </div>

            {/* 2. Tên chi phí (Smart Combobox) & Mã chi phí */}
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3.5">
              <div className="sm:col-span-2 relative" ref={dropdownRef}>
                <label className="flex items-center justify-between text-xs font-semibold text-slate-700 mb-1.5">
                  <span>
                    Tên chi phí / Diễn giải <span className="text-rose-500">*</span>
                  </span>
                  <span className="text-[11px] font-normal text-slate-400 hidden sm:inline">
                    {isDropdownOpen ? 'Đang mở gợi ý' : 'Gõ tìm hoặc nhập mới'}
                  </span>
                </label>

                <div className="relative flex items-center">
                  <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                  <input
                    ref={nameInputRef}
                    type="text"
                    value={formData.description}
                    onChange={(e) => {
                      setFormData({ ...formData, description: e.target.value });
                      setIsDropdownOpen(true);
                      setHighlightedIndex(-1);
                    }}
                    onFocus={() => setIsDropdownOpen(true)}
                    onClick={() => setIsDropdownOpen(true)}
                    onKeyDown={handleNameKeyDown}
                    placeholder="Chọn nhanh (THC, B/L, D/O, CFS...) hoặc gõ tên phí mới"
                    className={`w-full pl-9 pr-16 py-2.5 text-sm bg-white border rounded-xl focus:outline-none text-slate-900 font-medium placeholder:text-slate-400 placeholder:font-normal transition-colors ${
                      isDropdownOpen
                        ? 'border-slate-900 ring-2 ring-slate-900/10'
                        : 'border-slate-300 hover:border-slate-400 focus:border-slate-900 focus:ring-2 focus:ring-slate-900/10'
                    }`}
                    required
                  />

                  <div className="absolute right-2 top-1/2 -translate-y-1/2 flex items-center gap-0.5">
                    {formData.description && (
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          setFormData({ ...formData, description: '' });
                          setIsDropdownOpen(true);
                          nameInputRef.current?.focus();
                        }}
                        className="p-1 text-slate-400 hover:text-slate-700 rounded-md hover:bg-slate-100 transition-colors cursor-pointer"
                        title="Xóa nội dung"
                      >
                        <X className="w-3.5 h-3.5" />
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        setIsDropdownOpen(!isDropdownOpen);
                        if (!isDropdownOpen) nameInputRef.current?.focus();
                      }}
                      className="p-1 text-slate-500 hover:text-slate-900 rounded-md hover:bg-slate-100 transition-colors cursor-pointer"
                      title={isDropdownOpen ? 'Đóng danh sách gợi ý' : 'Mở danh sách gợi ý'}
                    >
                      {isDropdownOpen ? (
                        <ChevronUp className="w-4 h-4" />
                      ) : (
                        <ChevronDown className="w-4 h-4" />
                      )}
                    </button>
                  </div>
                </div>

                {/* Smart Autocomplete Dropdown */}
                {isDropdownOpen && (
                  <div className="absolute left-0 top-full mt-1.5 w-full sm:min-w-[500px] md:min-w-[540px] max-w-[calc(100vw-2.5rem)] bg-white border border-slate-200 rounded-xl shadow-xl z-50 overflow-hidden animate-in fade-in zoom-in-95 duration-100">
                    {/* Filter Bar */}
                    <div className="px-3 py-2 bg-slate-50 border-b border-slate-200 flex flex-wrap items-center justify-between gap-2">
                      <div className="flex items-center gap-1 overflow-x-auto">
                        {(['ALL', ...LEG_ORDERED_LIST] as const).map((loc) => {
                          const active = dropdownLocationFilter === loc;
                          const label = loc === 'ALL' ? 'Tất cả' : loc;
                          const activeStyle =
                            loc === 'ALL'
                              ? 'bg-slate-900 text-white'
                              : `${LEG_THEME[loc].barBg} text-white`;
                          return (
                            <button
                              key={loc}
                              type="button"
                              onClick={(e) => {
                                e.stopPropagation();
                                setDropdownLocationFilter(loc);
                              }}
                              className={`px-2 py-1 rounded-md text-[11px] font-semibold transition-colors cursor-pointer whitespace-nowrap ${
                                active
                                  ? activeStyle
                                  : 'bg-white text-slate-600 hover:bg-slate-200/70 border border-slate-200'
                              }`}
                            >
                              {label}
                            </button>
                          );
                        })}
                      </div>
                      <span className="text-[11px] text-slate-500 tabular-nums">
                        {filteredDropdownOptions.length} kết quả
                      </span>
                    </div>

                    {/* New Custom Fee Row */}
                    {formData.description.trim() && !isExactMatch && (
                      <button
                        type="button"
                        onClick={() => {
                          setIsDropdownOpen(false);
                          codeInputRef.current?.focus();
                        }}
                        className="w-full px-3.5 py-2.5 border-b border-slate-100 bg-slate-900 text-white flex items-center justify-between gap-3 text-left cursor-pointer hover:bg-slate-800 transition-colors"
                      >
                        <div className="flex items-center gap-2.5 min-w-0">
                          <Plus className="w-4 h-4 text-emerald-400 shrink-0" />
                          <div className="truncate text-xs">
                            <span className="text-slate-300">Tạo phí mới: </span>
                            <span className="font-semibold text-white">&ldquo;{formData.description.trim()}&rdquo;</span>
                          </div>
                        </div>
                        <span className="text-[11px] font-mono text-slate-300 shrink-0">Enter →</span>
                      </button>
                    )}

                    {/* Options List */}
                    <div className="max-h-60 overflow-y-auto divide-y divide-slate-100">
                      {filteredDropdownOptions.length > 0 ? (
                        filteredDropdownOptions.map((opt, idx) => {
                          const displayPrice =
                            opt.currency === 'USD' ? formatUSD(opt.priceUsd) : formatVND(opt.priceVnd);
                          const isHighlighted = highlightedIndex === idx;
                          const optTheme = LEG_THEME[opt.location];

                          return (
                            <button
                              key={opt.id}
                              type="button"
                              onClick={() => handleSelectFromDropdown(opt)}
                              onMouseEnter={() => setHighlightedIndex(idx)}
                              className={`w-full text-left px-3.5 py-2.5 flex items-center justify-between gap-3 transition-colors cursor-pointer ${
                                isHighlighted ? 'bg-slate-100' : 'hover:bg-slate-50'
                              }`}
                            >
                              <div className="min-w-0 flex-1">
                                <div className="flex items-center gap-2 flex-wrap">
                                  <span className="font-mono text-xs font-bold text-slate-900">
                                    {opt.code}
                                  </span>
                                  <span className={`font-mono text-[10px] font-bold ${optTheme.codeText}`}>
                                    {opt.location}
                                  </span>
                                  <span aria-hidden="true" className="text-slate-300">·</span>
                                  <span className="text-xs font-medium text-slate-800 truncate">
                                    {opt.nameVi}
                                  </span>
                                  {opt.source === 'SAVED' && (
                                    <span className="text-[10px] text-emerald-700 font-medium">
                                      · Tự lưu
                                    </span>
                                  )}
                                </div>
                                {opt.nameEn && (
                                  <p className="text-[11px] text-slate-400 truncate mt-0.5">
                                    {opt.nameEn}
                                  </p>
                                )}
                              </div>

                              <div className="text-right shrink-0">
                                <div className="font-mono tabular-nums text-xs font-bold text-slate-900">
                                  {displayPrice}
                                </div>
                                <div className="text-[10px] text-slate-400 tabular-nums">
                                  /{opt.unit} · VAT {opt.vatRate}%
                                </div>
                              </div>
                            </button>
                          );
                        })
                      ) : (
                        <div className="p-5 text-center space-y-2 bg-slate-50/50">
                          <Search className="w-5 h-5 text-slate-300 mx-auto" />
                          <p className="text-xs font-medium text-slate-700">
                            Không có phụ phí mẫu khớp với &ldquo;{formData.description}&rdquo;
                          </p>
                          <p className="text-[11px] text-slate-500">
                            Giữ nguyên tên này và nhập mã chi phí, đơn vị tính, đơn giá bên dưới.
                          </p>
                        </div>
                      )}
                    </div>

                    <div className="px-3.5 py-1.5 bg-slate-50 border-t border-slate-100 flex items-center justify-between text-[10px] text-slate-400">
                      <span>↑ ↓ duyệt danh sách · Enter chọn</span>
                      <span>Esc đóng gợi ý</span>
                    </div>
                  </div>
                )}
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                  Mã chi phí <span className="text-rose-500">*</span>
                </label>
                <input
                  ref={codeInputRef}
                  type="text"
                  value={formData.code}
                  onChange={(e) => setFormData({ ...formData, code: e.target.value.toUpperCase() })}
                  placeholder="VD: THC, SEAL"
                  className="w-full px-3 py-2.5 text-sm font-mono uppercase font-bold bg-white border border-slate-300 rounded-xl focus:outline-none focus:border-slate-900 focus:ring-2 focus:ring-slate-900/10 text-slate-900 placeholder:font-normal placeholder:text-slate-400"
                  required
                />
              </div>
            </div>

            {/* 3. Phân loại & Cách tính */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                  Phân loại chi phí
                </label>
                <select
                  value={formData.category}
                  onChange={(e) => setFormData({ ...formData, category: e.target.value as FeeCategory })}
                  className="w-full px-3 py-2 text-xs bg-white border border-slate-300 rounded-xl focus:outline-none focus:border-slate-900 focus:ring-2 focus:ring-slate-900/10 text-slate-800 font-medium cursor-pointer"
                >
                  <option value="LOCAL_CHARGE">Phụ phí địa phương / cảng (LOCAL_CHARGE)</option>
                  <option value="FREIGHT">Cước vận chuyển quốc tế (FREIGHT)</option>
                  <option value="SURCHARGE">Phụ phí theo tuyến / mùa (SURCHARGE)</option>
                  <option value="CUSTOMS">Thủ tục hải quan (CUSTOMS)</option>
                  <option value="TRUCKING">Kéo container / xe tải (TRUCKING)</option>
                  <option value="HANDLING">Phí dịch vụ xử lý (HANDLING)</option>
                  <option value="OTHER">Chi phí khác (OTHER)</option>
                </select>
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                  Cách tính cước (Basis)
                </label>
                <select
                  value={formData.basis}
                  onChange={(e) => setFormData({ ...formData, basis: e.target.value as ChargeBasis })}
                  className="w-full px-3 py-2 text-xs bg-white border border-slate-300 rounded-xl focus:outline-none focus:border-slate-900 focus:ring-2 focus:ring-slate-900/10 text-slate-800 font-medium cursor-pointer"
                >
                  {BASIS_OPTIONS.map((opt) => (
                    <option key={opt.value} value={opt.value}>
                      {opt.label}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            {/* Hairline Section Divider */}
            <div className="pt-4 border-t border-slate-100 space-y-4">
              {/* 4. Số lượng, ĐVT, Tiền tệ */}
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3.5">
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                    Số lượng
                  </label>
                  <input
                    type="number"
                    min="0.01"
                    step="any"
                    value={formData.quantity}
                    onChange={(e) =>
                      setFormData({ ...formData, quantity: parseFloat(e.target.value) || 0 })
                    }
                    className="w-full px-3 py-2 text-sm font-mono tabular-nums font-bold text-right bg-white border border-slate-300 rounded-xl focus:outline-none focus:border-slate-900 focus:ring-2 focus:ring-slate-900/10 text-slate-900"
                  />
                </div>

                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                    Đơn vị tính (ĐVT)
                  </label>
                  <input
                    list="add-fee-units"
                    type="text"
                    value={formData.unit}
                    onChange={(e) => setFormData({ ...formData, unit: e.target.value })}
                    placeholder="Container, Bill, CBM..."
                    className="w-full px-3 py-2 text-sm bg-white border border-slate-300 rounded-xl focus:outline-none focus:border-slate-900 focus:ring-2 focus:ring-slate-900/10 text-slate-900 font-medium"
                  />
                  <datalist id="add-fee-units">
                    {COMMON_UNITS.map((u) => (
                      <option key={u} value={u} />
                    ))}
                  </datalist>
                </div>

                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                    Loại tiền tệ
                  </label>
                  <div className="grid grid-cols-2 gap-1 p-1 bg-slate-100 rounded-xl border border-slate-200/70">
                    {(['USD', 'VND'] as Currency[]).map((curr) => (
                      <button
                        key={curr}
                        type="button"
                        onClick={() => setFormData({ ...formData, currency: curr })}
                        className={`py-1.5 text-xs font-bold rounded-lg transition-colors cursor-pointer ${
                          formData.currency === curr
                            ? 'bg-white text-slate-900 shadow-xs'
                            : 'text-slate-500 hover:text-slate-900'
                        }`}
                      >
                        {curr === 'USD' ? 'USD ($)' : 'VND (₫)'}
                      </button>
                    ))}
                  </div>
                </div>
              </div>

              {/* 5. Đơn giá Bán, Đơn giá Vốn, VAT Quick Selector */}
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3.5">
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                    Đơn giá bán ({formData.currency}) <span className="text-rose-500">*</span>
                  </label>
                  <div className="relative">
                    <span className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400 font-mono font-semibold text-xs">
                      {isUsd ? '$' : '₫'}
                    </span>
                    <input
                      type="number"
                      min="0"
                      step="any"
                      value={formData.unitPrice}
                      onChange={(e) =>
                        setFormData({ ...formData, unitPrice: parseFloat(e.target.value) || 0 })
                      }
                      className="w-full pl-7 pr-3 py-2 text-sm font-mono tabular-nums font-bold text-right bg-white border border-blue-300 rounded-xl focus:outline-none focus:border-blue-600 focus:ring-2 focus:ring-blue-500/15 text-blue-950"
                      required
                    />
                  </div>
                </div>

                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                    Đơn giá vốn ({formData.currency})
                  </label>
                  <div className="relative">
                    <span className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400 font-mono font-semibold text-xs">
                      {isUsd ? '$' : '₫'}
                    </span>
                    <input
                      type="number"
                      min="0"
                      step="any"
                      value={formData.costPrice}
                      onChange={(e) =>
                        setFormData({ ...formData, costPrice: parseFloat(e.target.value) || 0 })
                      }
                      className="w-full pl-7 pr-3 py-2 text-sm font-mono tabular-nums font-bold text-right bg-white border border-amber-300 rounded-xl focus:outline-none focus:border-amber-500 focus:ring-2 focus:ring-amber-500/15 text-amber-950"
                    />
                  </div>
                </div>

                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                    Thuế suất VAT
                  </label>
                  <div className="grid grid-cols-4 gap-1 p-1 bg-slate-100 rounded-xl border border-slate-200/70">
                    {VAT_OPTIONS.map((rate) => (
                      <button
                        key={rate}
                        type="button"
                        onClick={() => setFormData({ ...formData, vatRate: rate })}
                        className={`py-1.5 text-xs font-mono tabular-nums font-bold rounded-lg transition-colors cursor-pointer ${
                          formData.vatRate === rate
                            ? 'bg-white text-slate-900 shadow-xs'
                            : 'text-slate-500 hover:text-slate-900'
                        }`}
                      >
                        {rate}%
                      </button>
                    ))}
                  </div>
                </div>
              </div>
            </div>

            {/* 6. Ghi chú & Lưu danh mục */}
            <div className="pt-4 border-t border-slate-100 space-y-3">
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                  Ghi chú điều kiện / Diễn giải bổ sung
                </label>
                <input
                  type="text"
                  value={formData.note}
                  onChange={(e) => setFormData({ ...formData, note: e.target.value })}
                  placeholder="VD: Áp dụng trong giờ hành chính, chưa gồm bốc xếp tại kho..."
                  className="w-full px-3 py-2 text-xs bg-white border border-slate-300 rounded-xl focus:outline-none focus:border-slate-900 focus:ring-2 focus:ring-slate-900/10 text-slate-900 placeholder:text-slate-400"
                />
              </div>

              <label className="inline-flex items-start gap-2.5 cursor-pointer select-none group">
                <input
                  type="checkbox"
                  checked={formData.saveToCatalog}
                  onChange={(e) => setFormData({ ...formData, saveToCatalog: e.target.checked })}
                  className="mt-0.5 w-4 h-4 text-slate-900 rounded border-slate-300 focus:ring-slate-900 cursor-pointer"
                />
                <span className="text-xs text-slate-600 group-hover:text-slate-900 transition-colors leading-relaxed">
                  Lưu phí này vào <strong className="font-semibold text-slate-800">Danh mục phụ phí</strong> để chọn nhanh cho các báo giá sau
                </span>
              </label>
            </div>
          </div>

          {/* Right Column: Clean Executive Financial Ledger (No Nested Boxes) */}
          <div className="md:col-span-4 p-5 sm:p-6 bg-slate-50/80 flex flex-col justify-between gap-6">
            <div className="space-y-5">
              {/* Top Heading & Exchange Rate */}
              <div className="flex items-baseline justify-between gap-2">
                <h4 className="text-xs font-bold text-slate-900 tracking-tight">
                  Dự toán dòng phí
                </h4>
                <span className="text-[11px] font-mono tabular-nums text-slate-500">
                  1 USD = {formatVND(exchangeRate)}
                </span>
              </div>

              {/* Dominant Total Readout */}
              <div className="pb-4 border-b border-slate-200/80">
                <div className="text-[11px] font-medium text-slate-500 mb-1">
                  Tổng tiền gồm VAT ({formData.vatRate}%)
                </div>
                <div className="text-2xl font-mono tabular-nums font-bold text-slate-900 tracking-tight">
                  {formatPrimary(previewCalculation.totalWithVat)}
                </div>
                <div className="text-xs font-mono tabular-nums text-slate-500 mt-1">
                  ≈ {isUsd ? formatVND(previewCalculation.totalWithVatVnd) : formatUSD(previewCalculation.totalWithVatUsd)}
                </div>
              </div>

              {/* Breakdown Rows */}
              <div className="space-y-2.5 text-xs">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-slate-600">
                    Bán ({formData.quantity} × {formatPrimary(formData.unitPrice)})
                  </span>
                  <span className="font-mono tabular-nums font-semibold text-slate-900">
                    {formatPrimary(previewCalculation.subtotalSelling)}
                  </span>
                </div>
                <div className="flex items-center justify-between gap-2">
                  <span className="text-slate-600">Thuế VAT ({formData.vatRate}%)</span>
                  <span className="font-mono tabular-nums text-slate-700">
                    {formatPrimary(previewCalculation.vatAmount)}
                  </span>
                </div>
                <div className="flex items-center justify-between gap-2">
                  <span className="text-slate-600">Tổng giá vốn (Cost)</span>
                  <span className="font-mono tabular-nums font-semibold text-amber-800">
                    {formatPrimary(previewCalculation.subtotalCost)}
                  </span>
                </div>
              </div>

              {/* Profit & Margin Gauge */}
              <div className="pt-4 border-t border-slate-200/80 space-y-2.5">
                <div className="flex items-center justify-between gap-2 text-xs">
                  <span className="text-slate-600 font-medium">Lợi nhuận gộp</span>
                  <span
                    className={`font-mono tabular-nums font-bold ${
                      isLoss ? 'text-rose-700' : 'text-emerald-700'
                    }`}
                  >
                    {previewCalculation.profit > 0 ? '+' : ''}
                    {formatPrimary(previewCalculation.profit)}
                  </span>
                </div>

                <div className="space-y-1.5">
                  <div className="flex items-center justify-between gap-2 text-[11px]">
                    <span className={`font-semibold inline-flex items-center gap-1 ${marginStatus.text}`}>
                      {isLoss && <AlertTriangle className="w-3 h-3 shrink-0" />}
                      {marginStatus.label}
                    </span>
                    <span className={`font-mono tabular-nums font-bold ${marginStatus.text}`}>
                      {formatPercent(previewCalculation.marginPercent)}
                    </span>
                  </div>
                  <div className="w-full h-1.5 rounded-full bg-slate-200 overflow-hidden">
                    <div
                      className={`h-full rounded-full transition-all duration-200 ${marginStatus.bar}`}
                      style={{ width: `${isLoss ? 100 : clampedMarginWidth}%` }}
                    />
                  </div>
                </div>
              </div>
            </div>

            {/* Bottom Dual-Currency Reference (Unboxed Hairline) */}
            <div className="pt-4 border-t border-slate-200/80 space-y-1.5 text-[11px]">
              <div className="text-slate-400 font-medium mb-1">
                Quy đổi chưa VAT
              </div>
              <div className="flex items-center justify-between font-mono tabular-nums text-slate-600">
                <span>USD</span>
                <span className="font-semibold text-slate-900">{formatUSD(previewCalculation.amountUsd)}</span>
              </div>
              <div className="flex items-center justify-between font-mono tabular-nums text-slate-600">
                <span>VND</span>
                <span className="font-semibold text-slate-900">{formatVND(previewCalculation.amountVnd)}</span>
              </div>
              <div className="flex items-center justify-between font-mono tabular-nums text-slate-600 pt-1">
                <span>Lãi (USD)</span>
                <span className={`font-semibold ${isLoss ? 'text-rose-700' : 'text-emerald-700'}`}>
                  {previewCalculation.profitUsd > 0 ? '+' : ''}
                  {formatUSD(previewCalculation.profitUsd)}
                </span>
              </div>
            </div>
          </div>
        </div>

        {/* Clean Action Footer */}
        <div className="px-5 py-3.5 sm:px-6 bg-white border-t border-slate-200/80 flex flex-col sm:flex-row items-center justify-between gap-3 shrink-0">
          <p className="text-[11px] text-slate-400 hidden sm:block">
            Nhấn <span className="font-mono text-slate-600">Esc</span> để đóng · Dùng <span className="font-medium text-slate-600">Thêm &amp; Tiếp Tục</span> khi nhập nhiều dòng
          </p>

          <div className="flex items-center gap-2 w-full sm:w-auto justify-end">
            <button
              type="button"
              onClick={onClose}
              className="flex-1 sm:flex-none px-4 py-2 text-xs font-medium text-slate-600 hover:text-slate-900 hover:bg-slate-100 rounded-xl transition-colors cursor-pointer whitespace-nowrap"
            >
              Hủy
            </button>

            <button
              type="button"
              onClick={() => handleSubmit(true)}
              className="flex-1 sm:flex-none inline-flex items-center justify-center gap-1.5 px-4 py-2 text-xs font-semibold text-slate-800 bg-white hover:bg-slate-50 border border-slate-300 rounded-xl transition-colors cursor-pointer whitespace-nowrap"
              title="Thêm chi phí này và giữ cửa sổ để nhập tiếp"
            >
              <Plus className="w-3.5 h-3.5 shrink-0" />
              <span>Thêm &amp; Tiếp Tục</span>
            </button>

            <button
              type="button"
              onClick={() => handleSubmit(false)}
              className="flex-1 sm:flex-none inline-flex items-center justify-center gap-1.5 px-5 py-2 text-xs font-semibold text-white bg-slate-900 hover:bg-slate-800 rounded-xl transition-colors cursor-pointer whitespace-nowrap"
              title="Thêm chi phí này vào báo giá và đóng cửa sổ"
            >
              <Check className="w-4 h-4 shrink-0" />
              <span>Thêm Vào Báo Giá</span>
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
