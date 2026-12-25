import React, { useEffect, useMemo, useState } from 'react';
import {
  X,
  ArrowRight,
  Star,
  Plus,
  Trash2,
  BookmarkPlus,
  Ship,
  Package,
  FileText,
} from 'lucide-react';
import {
  ContainerType,
  Currency,
  IncotermCode,
  TransportMode,
} from '../../types/logistics';
import {
  CustomerTradeLane,
  CustomerTradeLaneDraft,
  CustomerTradeLaneItem,
  TradeLaneDirection,
  TRADE_LANE_DIRECTION_META,
} from '../../types/customerTradeLane';
import {
  computeLaneEstimate,
  CustomerTradeLaneService,
  detectTradeLaneDirection,
} from '../../services/crm/customerTradeLaneService';
import { formatUSD, formatVND } from '../../utils/formatters';

const TRANSPORT_MODES: { value: TransportMode; label: string }[] = [
  { value: 'SEA_FCL', label: 'Sea FCL (Nguyên cont)' },
  { value: 'SEA_LCL', label: 'Sea LCL (Hàng lẻ)' },
  { value: 'AIR_FREIGHT', label: 'Air Freight (Hàng không)' },
  { value: 'INLAND_TRUCKING', label: 'Inland Trucking (Nội địa)' },
  { value: 'CUSTOMS_CLEARANCE', label: 'Customs (Hải quan)' },
  { value: 'WAREHOUSING', label: 'Warehousing (Kho bãi)' },
  { value: 'MULTIMODAL', label: 'Multimodal (Đa phương thức)' },
];

const CONTAINER_TYPES: ContainerType[] = [
  "20'GP",
  "40'GP",
  "40'HC",
  "45'HC",
  "20'RF",
  "40'RF",
  "20'OT",
  "40'OT",
  'LCL (CBM/KGS)',
  'AIR (KGS/CW)',
  'Xe Tải 1.25 Tấn',
  'Xe Tải 2.5 Tấn',
  'Xe Tải 5 Tấn',
  'Xe Tải 8 Tấn',
  'Xe Tải 15 Tấn',
  'Xe Đầu Kéo / Moóc',
];

const INCOTERMS: IncotermCode[] = [
  'FOB',
  'CIF',
  'EXW',
  'DDP',
  'DAP',
  'CFR',
  'FCA',
  'CPT',
  'CIP',
  'DPU',
];

interface CustomerTradeLaneModalProps {
  isOpen: boolean;
  onClose: () => void;
  initialDraft: CustomerTradeLaneDraft;
  isFromQuote?: boolean;
  actorName?: string;
  exchangeRate?: number;
  onSaved: (lane: CustomerTradeLane) => void;
}

export const CustomerTradeLaneModal: React.FC<CustomerTradeLaneModalProps> = ({
  isOpen,
  onClose,
  initialDraft,
  isFromQuote = false,
  actorName = 'Sales Logistics',
  exchangeRate = 25400,
  onSaved,
}) => {
  const [form, setForm] = useState<CustomerTradeLaneDraft>(initialDraft);
  const [errorMsg, setErrorMsg] = useState<string>('');
  const [showTerms, setShowTerms] = useState<boolean>(false);

  useEffect(() => {
    if (isOpen) {
      setForm({
        ...initialDraft,
        items: (initialDraft.items || []).map((it) => ({ ...it })),
        defaultTerms: { ...initialDraft.defaultTerms },
      });
      setErrorMsg('');
      setShowTerms(Boolean(initialDraft.id));
    }
  }, [isOpen, initialDraft]);

  const estimate = useMemo(
    () => computeLaneEstimate(form.items || [], exchangeRate),
    [form.items, exchangeRate]
  );

  if (!isOpen) return null;

  const isEdit = Boolean(form.id);

  const handleField = <K extends keyof CustomerTradeLaneDraft>(
    key: K,
    value: CustomerTradeLaneDraft[K]
  ) => {
    setForm((prev) => ({ ...prev, [key]: value }));
    if (errorMsg) setErrorMsg('');
  };

  const handleAutoDirection = () => {
    const detected = detectTradeLaneDirection(form.pol, form.pod, form.serviceMode);
    handleField('direction', detected);
  };

  const handleAddBlankItem = () => {
    const nextItem: CustomerTradeLaneItem = {
      id: `ctli_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
      category: 'LOCAL_CHARGE',
      location: form.direction === 'IMPORT' ? 'POD' : 'POL',
      code: '',
      description: '',
      basis: 'PER_CONTAINER',
      quantity: form.defaultQuantity || 1,
      unit: 'Container',
      unitPrice: 0,
      costPrice: 0,
      currency: 'USD',
      vatRate: 0,
    };
    setForm((prev) => ({ ...prev, items: [...(prev.items || []), nextItem] }));
  };

  const handleUpdateItem = (
    idx: number,
    patch: Partial<CustomerTradeLaneItem>
  ) => {
    setForm((prev) => {
      const next = [...(prev.items || [])];
      next[idx] = { ...next[idx], ...patch };
      return { ...prev, items: next };
    });
  };

  const handleRemoveItem = (idx: number) => {
    setForm((prev) => ({
      ...prev,
      items: (prev.items || []).filter((_, i) => i !== idx),
    }));
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!form.customerName.trim()) {
      setErrorMsg('Chưa có thông tin khách hàng để gắn tuyến.');
      return;
    }
    if (!form.pol.trim() && !form.pod.trim()) {
      setErrorMsg('Vui lòng nhập ít nhất Cảng đi (POL) hoặc Cảng đến (POD).');
      return;
    }

    const cleanedItems = (form.items || []).filter(
      (it) => it.code.trim() || it.description.trim() || it.unitPrice > 0
    );

    const saved = CustomerTradeLaneService.upsertLane(
      {
        ...form,
        items: cleanedItems,
        defaultTerms: {
          ...form.defaultTerms,
          incoterm: form.incoterm,
        },
        ...computeLaneEstimate(cleanedItems, exchangeRate),
      },
      actorName
    );
    onSaved(saved);
    onClose();
  };

  return (
    <div
      className="fixed inset-0 z-[120] flex items-center justify-center bg-slate-900/50 backdrop-blur-[2px] p-4"
      onClick={onClose}
    >
      <form
        onSubmit={handleSubmit}
        onClick={(e) => e.stopPropagation()}
        className="w-full max-w-3xl max-h-[90vh] bg-white rounded-2xl border border-slate-200 shadow-2xl flex flex-col overflow-hidden"
      >
        {/* Header */}
        <div className="px-5 py-4 border-b border-slate-200 flex items-center justify-between gap-4 shrink-0">
          <div className="min-w-0">
            <h2 className="text-base font-bold text-slate-900 tracking-tight flex items-center gap-2">
              <BookmarkPlus className="w-4 h-4 text-blue-600 shrink-0" />
              <span className="truncate">
                {isEdit
                  ? 'Chỉnh sửa tuyến vận chuyển'
                  : isFromQuote
                  ? 'Lưu báo giá thành tuyến quen'
                  : 'Tạo tuyến vận chuyển cho khách hàng'}
              </span>
            </h2>
            <p className="text-xs text-slate-500 mt-0.5 truncate">
              {form.customerName || 'Khách hàng'}
              {form.customerCode ? ` · ${form.customerCode}` : ''}
              <span className="mx-1.5 text-slate-300">·</span>
              Lưu riêng trên Cloud Firestore, không ảnh hưởng tuyến mẫu dùng chung
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-2 rounded-lg text-slate-400 hover:text-slate-700 hover:bg-slate-100 transition-colors cursor-pointer shrink-0"
            aria-label="Đóng"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Body */}
        <div className="flex-1 overflow-y-auto px-5 py-4 space-y-5">
          {errorMsg && (
            <div className="px-3 py-2 rounded-lg border border-rose-200 bg-rose-50 text-xs font-medium text-rose-700">
              {errorMsg}
            </div>
          )}

          {/* Direction selector + Default star */}
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-1 p-1 bg-slate-100 rounded-lg">
              {(['EXPORT', 'IMPORT', 'DOMESTIC'] as TradeLaneDirection[]).map((dir) => {
                const meta = TRADE_LANE_DIRECTION_META[dir];
                const active = form.direction === dir;
                return (
                  <button
                    key={dir}
                    type="button"
                    onClick={() => handleField('direction', dir)}
                    className={`px-3 py-1.5 text-xs font-semibold rounded-md transition-colors cursor-pointer whitespace-nowrap ${
                      active
                        ? 'bg-white text-slate-900 shadow-xs'
                        : 'text-slate-600 hover:text-slate-900'
                    }`}
                  >
                    {meta.labelVi} ({meta.shortVi})
                  </button>
                );
              })}
            </div>

            <button
              type="button"
              onClick={() => handleField('isDefault', !form.isDefault)}
              className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border text-xs font-semibold transition-colors cursor-pointer whitespace-nowrap ${
                form.isDefault
                  ? 'border-amber-300 bg-amber-50 text-amber-800'
                  : 'border-slate-200 bg-white text-slate-600 hover:bg-slate-50'
              }`}
            >
              <Star
                className={`w-3.5 h-3.5 ${
                  form.isDefault ? 'text-amber-500 fill-amber-400' : 'text-slate-400'
                }`}
              />
              <span>{form.isDefault ? 'Tuyến mặc định' : 'Đặt làm mặc định'}</span>
            </button>
          </div>

          {/* Route core info */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
            <div className="sm:col-span-2">
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                Tên gợi nhớ tuyến
              </label>
              <input
                type="text"
                value={form.name}
                onChange={(e) => handleField('name', e.target.value)}
                placeholder="VD: Cát Lái → Los Angeles (40HC FOB ONE)"
                className="w-full px-3 py-2 rounded-lg border border-slate-200 bg-slate-50/60 focus:bg-white text-xs text-slate-900 focus:outline-none focus:ring-2 focus:ring-blue-600/20 focus:border-blue-600"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                Cảng đi / Điểm lấy hàng (POL) *
              </label>
              <input
                type="text"
                value={form.pol}
                onChange={(e) => handleField('pol', e.target.value)}
                onBlur={handleAutoDirection}
                placeholder="VD: Cát Lái, TP.HCM"
                className="w-full px-3 py-2 rounded-lg border border-slate-200 bg-slate-50/60 focus:bg-white text-xs text-slate-900 focus:outline-none focus:ring-2 focus:ring-blue-600/20 focus:border-blue-600"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                Cảng đến / Điểm trả hàng (POD) *
              </label>
              <input
                type="text"
                value={form.pod}
                onChange={(e) => handleField('pod', e.target.value)}
                onBlur={handleAutoDirection}
                placeholder="VD: Los Angeles, USA"
                className="w-full px-3 py-2 rounded-lg border border-slate-200 bg-slate-50/60 focus:bg-white text-xs text-slate-900 focus:outline-none focus:ring-2 focus:ring-blue-600/20 focus:border-blue-600"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                Phương thức vận chuyển
              </label>
              <select
                value={form.serviceMode}
                onChange={(e) => handleField('serviceMode', e.target.value as TransportMode)}
                className="w-full px-3 py-2 rounded-lg border border-slate-200 bg-slate-50/60 focus:bg-white text-xs text-slate-900 focus:outline-none focus:ring-2 focus:ring-blue-600/20 focus:border-blue-600"
              >
                {TRANSPORT_MODES.map((m) => (
                  <option key={m.value} value={m.value}>
                    {m.label}
                  </option>
                ))}
              </select>
            </div>

            <div className="grid grid-cols-2 gap-2.5">
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  Incoterm
                </label>
                <select
                  value={form.incoterm}
                  onChange={(e) => handleField('incoterm', e.target.value as IncotermCode)}
                  className="w-full px-3 py-2 rounded-lg border border-slate-200 bg-slate-50/60 focus:bg-white text-xs text-slate-900 focus:outline-none focus:ring-2 focus:ring-blue-600/20 focus:border-blue-600"
                >
                  {INCOTERMS.map((code) => (
                    <option key={code} value={code}>
                      {code}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  SL mặc định
                </label>
                <input
                  type="number"
                  min={1}
                  value={form.defaultQuantity}
                  onChange={(e) =>
                    handleField('defaultQuantity', Math.max(1, Number(e.target.value) || 1))
                  }
                  className="w-full px-3 py-2 rounded-lg border border-slate-200 bg-slate-50/60 focus:bg-white text-xs font-mono tabular-nums text-slate-900 focus:outline-none focus:ring-2 focus:ring-blue-600/20 focus:border-blue-600"
                />
              </div>
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                Loại Container / Xe mặc định
              </label>
              <select
                value={form.containerType}
                onChange={(e) => handleField('containerType', e.target.value as ContainerType)}
                className="w-full px-3 py-2 rounded-lg border border-slate-200 bg-slate-50/60 focus:bg-white text-xs text-slate-900 focus:outline-none focus:ring-2 focus:ring-blue-600/20 focus:border-blue-600"
              >
                {CONTAINER_TYPES.map((ct) => (
                  <option key={ct} value={ct}>
                    {ct}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                Hãng tàu / Hãng bay ưu tiên
              </label>
              <input
                type="text"
                value={form.carrier || ''}
                onChange={(e) => handleField('carrier', e.target.value)}
                placeholder="VD: ONE, Maersk, Cosco..."
                className="w-full px-3 py-2 rounded-lg border border-slate-200 bg-slate-50/60 focus:bg-white text-xs text-slate-900 focus:outline-none focus:ring-2 focus:ring-blue-600/20 focus:border-blue-600"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                Transit time
              </label>
              <input
                type="text"
                value={form.transitTime || ''}
                onChange={(e) => handleField('transitTime', e.target.value)}
                placeholder="VD: 16-18 ngày"
                className="w-full px-3 py-2 rounded-lg border border-slate-200 bg-slate-50/60 focus:bg-white text-xs text-slate-900 focus:outline-none focus:ring-2 focus:ring-blue-600/20 focus:border-blue-600"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                Free time (DEM/DET)
              </label>
              <input
                type="text"
                value={form.freeTime || ''}
                onChange={(e) => handleField('freeTime', e.target.value)}
                placeholder="VD: 14 days combined"
                className="w-full px-3 py-2 rounded-lg border border-slate-200 bg-slate-50/60 focus:bg-white text-xs text-slate-900 focus:outline-none focus:ring-2 focus:ring-blue-600/20 focus:border-blue-600"
              />
            </div>
          </div>

          {/* Cargo & Door details */}
          <div className="pt-4 border-t border-slate-100 space-y-3">
            <div className="flex items-center gap-2 text-xs font-bold text-slate-800">
              <Package className="w-3.5 h-3.5 text-slate-500" />
              <span>Hàng hóa & lưu ý vận hành riêng</span>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <div className="sm:col-span-2">
                <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                  Tên hàng thường đi
                </label>
                <input
                  type="text"
                  value={form.commodity || ''}
                  onChange={(e) => handleField('commodity', e.target.value)}
                  placeholder="VD: Nội thất gỗ, May mặc, Linh kiện điện tử..."
                  className="w-full px-3 py-1.5 rounded-lg border border-slate-200 bg-slate-50/60 focus:bg-white text-xs text-slate-900 focus:outline-none focus:ring-2 focus:ring-blue-600/20 focus:border-blue-600"
                />
              </div>
              <div>
                <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                  Mã HS (nếu có)
                </label>
                <input
                  type="text"
                  value={form.hsCode || ''}
                  onChange={(e) => handleField('hsCode', e.target.value)}
                  placeholder="VD: 9403.60"
                  className="w-full px-3 py-1.5 rounded-lg border border-slate-200 bg-slate-50/60 focus:bg-white text-xs font-mono text-slate-900 focus:outline-none focus:ring-2 focus:ring-blue-600/20 focus:border-blue-600"
                />
              </div>
              <div className="sm:col-span-3">
                <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                  Địa chỉ kho lấy/trả hàng (Door)
                </label>
                <input
                  type="text"
                  value={form.doorAddress || ''}
                  onChange={(e) => handleField('doorAddress', e.target.value)}
                  placeholder="VD: KCN Sóng Thần 2, Dĩ An, Bình Dương"
                  className="w-full px-3 py-1.5 rounded-lg border border-slate-200 bg-slate-50/60 focus:bg-white text-xs text-slate-900 focus:outline-none focus:ring-2 focus:ring-blue-600/20 focus:border-blue-600"
                />
              </div>
              <div className="sm:col-span-3">
                <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                  Ghi chú đặc thù (C/O, hun trùng, kiểm dịch, giờ kéo cont...)
                </label>
                <textarea
                  rows={2}
                  value={form.specialNotes || ''}
                  onChange={(e) => handleField('specialNotes', e.target.value)}
                  placeholder="Lưu ý giúp báo giá nhanh và không sót phụ phí..."
                  className="w-full px-3 py-1.5 rounded-lg border border-slate-200 bg-slate-50/60 focus:bg-white text-xs text-slate-900 focus:outline-none focus:ring-2 focus:ring-blue-600/20 focus:border-blue-600 resize-none"
                />
              </div>
            </div>
          </div>

          {/* Attached default fees */}
          <div className="pt-4 border-t border-slate-100 space-y-2.5">
            <div className="flex items-center justify-between gap-2 flex-wrap">
              <div className="flex items-center gap-2 text-xs font-bold text-slate-800">
                <Ship className="w-3.5 h-3.5 text-slate-500" />
                <span>Rổ phí mặc định đi kèm ({form.items?.length || 0} dòng)</span>
                {(form.items?.length || 0) > 0 && (
                  <span className="text-[11px] font-normal text-slate-500 font-mono tabular-nums">
                    · Ước tính {formatUSD(estimate.estimatedTotalUsd)} ({formatVND(estimate.estimatedTotalVnd)})
                  </span>
                )}
              </div>
              <button
                type="button"
                onClick={handleAddBlankItem}
                className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg border border-slate-200 bg-white hover:bg-slate-50 text-xs font-semibold text-slate-700 transition-colors cursor-pointer"
              >
                <Plus className="w-3 h-3" />
                <span>Thêm dòng phí</span>
              </button>
            </div>

            {(form.items?.length || 0) === 0 ? (
              <div className="py-5 text-center text-xs text-slate-500 border border-dashed border-slate-200 rounded-xl">
                Chưa gắn dòng phí mặc định. Bạn vẫn có thể lưu tuyến trước và bổ sung phí sau.
              </div>
            ) : (
              <div className="border border-slate-200 rounded-xl overflow-x-auto">
                <table className="w-full text-xs">
                  <thead className="bg-slate-50 text-slate-600 border-b border-slate-200">
                    <tr>
                      <th className="text-left font-semibold px-2.5 py-2 w-24">Mã phí</th>
                      <th className="text-left font-semibold px-2.5 py-2 min-w-[170px]">Diễn giải</th>
                      <th className="text-right font-semibold px-2 py-2 w-16">SL</th>
                      <th className="text-right font-semibold px-2 py-2 w-24">Giá bán</th>
                      <th className="text-right font-semibold px-2 py-2 w-24">Giá mua</th>
                      <th className="text-center font-semibold px-2 py-2 w-20">Tiền tệ</th>
                      <th className="w-9 px-1" />
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {form.items.map((item, idx) => (
                      <tr key={item.id || idx} className="hover:bg-slate-50/60">
                        <td className="px-2 py-1.5">
                          <input
                            type="text"
                            value={item.code}
                            onChange={(e) => handleUpdateItem(idx, { code: e.target.value })}
                            placeholder="O/F"
                            className="w-full px-1.5 py-1 rounded border border-slate-200 text-xs font-mono"
                          />
                        </td>
                        <td className="px-2 py-1.5">
                          <input
                            type="text"
                            value={item.description}
                            onChange={(e) => handleUpdateItem(idx, { description: e.target.value })}
                            placeholder="Ocean Freight..."
                            className="w-full px-1.5 py-1 rounded border border-slate-200 text-xs"
                          />
                        </td>
                        <td className="px-1.5 py-1.5">
                          <input
                            type="number"
                            min={0}
                            step="any"
                            value={item.quantity}
                            onChange={(e) =>
                              handleUpdateItem(idx, { quantity: Number(e.target.value) || 0 })
                            }
                            className="w-full px-1.5 py-1 rounded border border-slate-200 text-xs font-mono text-right tabular-nums"
                          />
                        </td>
                        <td className="px-1.5 py-1.5">
                          <input
                            type="number"
                            min={0}
                            step="any"
                            value={item.unitPrice}
                            onChange={(e) =>
                              handleUpdateItem(idx, { unitPrice: Number(e.target.value) || 0 })
                            }
                            className="w-full px-1.5 py-1 rounded border border-slate-200 text-xs font-mono text-right tabular-nums"
                          />
                        </td>
                        <td className="px-1.5 py-1.5">
                          <input
                            type="number"
                            min={0}
                            step="any"
                            value={item.costPrice}
                            onChange={(e) =>
                              handleUpdateItem(idx, { costPrice: Number(e.target.value) || 0 })
                            }
                            className="w-full px-1.5 py-1 rounded border border-slate-200 text-xs font-mono text-right tabular-nums"
                          />
                        </td>
                        <td className="px-1.5 py-1.5">
                          <select
                            value={item.currency}
                            onChange={(e) =>
                              handleUpdateItem(idx, { currency: e.target.value as Currency })
                            }
                            className="w-full px-1 py-1 rounded border border-slate-200 text-xs font-mono"
                          >
                            <option value="USD">USD</option>
                            <option value="VND">VND</option>
                          </select>
                        </td>
                        <td className="px-1 py-1.5 text-center">
                          <button
                            type="button"
                            onClick={() => handleRemoveItem(idx)}
                            className="p-1 text-slate-400 hover:text-rose-600 rounded transition-colors cursor-pointer"
                            title="Xóa dòng phí"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>

          {/* Optional Terms */}
          <div className="pt-3 border-t border-slate-100">
            <button
              type="button"
              onClick={() => setShowTerms((v) => !v)}
              className="inline-flex items-center gap-1.5 text-xs font-semibold text-slate-600 hover:text-slate-900 cursor-pointer"
            >
              <FileText className="w-3.5 h-3.5" />
              <span>{showTerms ? 'Ẩn điều khoản mặc định' : 'Điều khoản mặc định đi kèm (hiệu lực, thanh toán)'}</span>
            </button>

            {showTerms && (
              <div className="mt-3 grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div>
                  <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                    Số ngày hiệu lực
                  </label>
                  <input
                    type="number"
                    min={1}
                    max={180}
                    value={form.defaultTerms.validityDays}
                    onChange={(e) =>
                      setForm((prev) => ({
                        ...prev,
                        defaultTerms: {
                          ...prev.defaultTerms,
                          validityDays: Math.max(1, Number(e.target.value) || 14),
                        },
                      }))
                    }
                    className="w-full px-3 py-1.5 rounded-lg border border-slate-200 bg-slate-50/60 focus:bg-white text-xs font-mono tabular-nums"
                  />
                </div>
                <div className="sm:col-span-2">
                  <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                    Điều khoản thanh toán
                  </label>
                  <input
                    type="text"
                    value={form.defaultTerms.paymentTerm}
                    onChange={(e) =>
                      setForm((prev) => ({
                        ...prev,
                        defaultTerms: {
                          ...prev.defaultTerms,
                          paymentTerm: e.target.value,
                        },
                      }))
                    }
                    className="w-full px-3 py-1.5 rounded-lg border border-slate-200 bg-slate-50/60 focus:bg-white text-xs"
                  />
                </div>
                <div className="sm:col-span-3">
                  <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                    Ngoại trừ & ghi chú trên báo giá
                  </label>
                  <textarea
                    rows={2}
                    value={form.defaultTerms.exclusionsNotes}
                    onChange={(e) =>
                      setForm((prev) => ({
                        ...prev,
                        defaultTerms: {
                          ...prev.defaultTerms,
                          exclusionsNotes: e.target.value,
                        },
                      }))
                    }
                    className="w-full px-3 py-1.5 rounded-lg border border-slate-200 bg-slate-50/60 focus:bg-white text-xs resize-none"
                  />
                </div>
              </div>
            )}
          </div>
        </div>

        {/* Footer */}
        <div className="px-5 py-3.5 border-t border-slate-200 bg-slate-50 flex items-center justify-between gap-3 shrink-0">
          <div className="text-xs text-slate-500 flex items-center gap-1.5 min-w-0 truncate">
            <span className="truncate font-medium text-slate-700">{form.pol || 'POL'}</span>
            <ArrowRight className="w-3 h-3 text-slate-400 shrink-0" />
            <span className="truncate font-medium text-slate-700">{form.pod || 'POD'}</span>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2 rounded-lg border border-slate-200 bg-white hover:bg-slate-100 text-xs font-semibold text-slate-700 transition-colors cursor-pointer"
            >
              Hủy
            </button>
            <button
              type="submit"
              className="px-4 py-2 rounded-lg bg-blue-600 hover:bg-blue-700 text-xs font-semibold text-white transition-colors cursor-pointer whitespace-nowrap"
            >
              {isEdit ? 'Cập nhật tuyến' : 'Lưu tuyến cho khách'}
            </button>
          </div>
        </div>
      </form>
    </div>
  );
};
