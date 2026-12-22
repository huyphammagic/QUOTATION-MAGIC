import React, { useState, useMemo, useRef, useEffect } from 'react';
import { LineItem, FeeCategory, ChargeLocation, ChargeBasis, Currency } from '../types/logistics';
import { PricingWarningItem } from '../types/pricingIntelligence';
import { PRESET_LOCAL_CHARGES } from '../data/presets';
import { calculateLineItem, formatUSD, formatVND, formatPercent } from '../utils/formatters';
import { AddFeeModal } from './AddFeeModal';
import { 
  Plus, 
  Trash2, 
  ListChecks, 
  Receipt, 
  MapPin, 
  Ship, 
  Anchor, 
  Compass, 
  Eye, 
  EyeOff, 
  Sparkles, 
  ShieldCheck, 
  ShieldAlert,
  ChevronDown,
  BarChart3,
  Copy,
  ArrowUp,
  ArrowDown,
  Search,
  Layers,
  HelpCircle,
  Swords,
  X,
  GripVertical,
  ChevronsUp,
  ChevronsDown,
  Zap,
  History,
  Check,
  CheckCheck,
  RefreshCw,
  BookOpen,
  ArrowUpDown,
  ChevronRight
} from 'lucide-react';
import { LineItemsTableSkeletonRows, LineItemsTableShimmerBanner } from './LineItemsTableSkeleton';
import { LEG_THEME, LEG_ORDER, LEG_ORDERED_LIST, getItemLocation } from '../utils/legTheme';

interface PopularLocalChargePreset {
  code: string;
  name: string;
  location: ChargeLocation;
  basis: ChargeBasis;
  basisLabel: string;
  unit: string;
  unitPrice: number;
  costPrice: number;
  currency: Currency;
  vatRate: number;
  category: FeeCategory;
  note?: string;
}

const POPULAR_LOCAL_CHARGES_QUICK: PopularLocalChargePreset[] = [
  {
    code: 'THC',
    name: 'Phụ phí xếp dỡ cảng (Terminal Handling Charge - THC)',
    location: 'POL',
    basis: 'PER_CONTAINER',
    basisLabel: 'Cont',
    unit: 'Cont',
    unitPrice: 120,
    costPrice: 95,
    currency: 'USD',
    vatRate: 8,
    category: 'LOCAL_CHARGE',
    note: 'Áp dụng cho cont 20/40 tại cảng xuất Hải Phòng / Cát Lái',
  },
  {
    code: 'B/L',
    name: 'Phí chứng từ phát hành vận đơn (Bill of Lading Fee)',
    location: 'POL',
    basis: 'PER_BL',
    basisLabel: 'Set / Bill',
    unit: 'Set',
    unitPrice: 40,
    costPrice: 25,
    currency: 'USD',
    vatRate: 8,
    category: 'LOCAL_CHARGE',
    note: 'Bao gồm 3 gốc + 3 bản copy',
  },
  {
    code: 'SEAL',
    name: 'Phí kẹp chì niêm phong container (Container Seal Fee)',
    location: 'POL',
    basis: 'PER_CONTAINER',
    basisLabel: 'Cont',
    unit: 'Cont',
    unitPrice: 10,
    costPrice: 7,
    currency: 'USD',
    vatRate: 8,
    category: 'LOCAL_CHARGE',
    note: 'Niêm chì an ninh chuẩn IMO / C-TPAT',
  },
  {
    code: 'TELEX',
    name: 'Phí điện tín giải phóng hàng (Telex Release / Surrender Fee)',
    location: 'POL',
    basis: 'PER_BL',
    basisLabel: 'Bill',
    unit: 'Bill',
    unitPrice: 35,
    costPrice: 20,
    currency: 'USD',
    vatRate: 8,
    category: 'LOCAL_CHARGE',
    note: 'Giải phóng hàng nhanh không cần vận đơn gốc',
  },
  {
    code: 'D/O',
    name: 'Lệnh giao hàng cảng đến (Delivery Order Fee)',
    location: 'POD',
    basis: 'PER_BL',
    basisLabel: 'Set / Bill',
    unit: 'Set',
    unitPrice: 45,
    costPrice: 30,
    currency: 'USD',
    vatRate: 8,
    category: 'LOCAL_CHARGE',
    note: 'Lệnh giao hàng cảng đích D/O',
  },
  {
    code: 'CLEAN',
    name: 'Phí vệ sinh container cảng đến (Cleaning Fee)',
    location: 'POD',
    basis: 'PER_CONTAINER',
    basisLabel: 'Cont',
    unit: 'Cont',
    unitPrice: 25,
    costPrice: 15,
    currency: 'USD',
    vatRate: 8,
    category: 'LOCAL_CHARGE',
    note: 'Vệ sinh rửa vỏ cont tiêu chuẩn',
  },
  {
    code: 'CFS',
    name: 'Phí bốc xếp kho hàng lẻ (Container Freight Station Fee)',
    location: 'POL',
    basis: 'PER_CBM',
    basisLabel: 'CBM / RT',
    unit: 'CBM',
    unitPrice: 16,
    costPrice: 12,
    currency: 'USD',
    vatRate: 8,
    category: 'LOCAL_CHARGE',
    note: 'Xếp dỡ hàng lẻ tại kho CFS cảng',
  },
  {
    code: 'CIC',
    name: 'Phụ phí mất cân bằng vỏ container (Container Imbalance Charge)',
    location: 'FREIGHT',
    basis: 'PER_CONTAINER',
    basisLabel: 'Cont',
    unit: 'Cont',
    unitPrice: 70,
    costPrice: 50,
    currency: 'USD',
    vatRate: 0,
    category: 'LOCAL_CHARGE',
    note: 'Bù đắp điều vỏ rỗng giữa các cảng',
  },
  {
    code: 'CUSTOMS',
    name: 'Phí dịch vụ khai báo thủ tục hải quan xuất nhập khẩu',
    location: 'POL',
    basis: 'PER_SHIPMENT',
    basisLabel: 'Tờ khai',
    unit: 'Tờ khai',
    unitPrice: 850000,
    costPrice: 600000,
    currency: 'VND',
    vatRate: 8,
    category: 'CUSTOMS',
    note: 'Lên tờ khai điện tử VNACCS và thông quan',
  },
];

interface LineItemsTableProps {
  items: LineItem[];
  exchangeRate: number;
  onUpdateItems: (items: LineItem[]) => void;
  pricingWarnings?: PricingWarningItem[];
  onOpenSurchargeCatalog?: () => void;
  onOpenRateSearch?: () => void;
  onOpenSmartAssistant?: () => void;
  onOpenFreightRateBenchmarking?: () => void;
  onCheckRateUpdates?: () => void;
  outdatedRatesCount?: number;
  onResolveContractPricing?: () => void;
  onOpenContracts?: () => void;
  onOpenCompetitorRadar?: () => void;
  onOpenRoutePresets?: () => void;
  onOpenHistoricalRateAdvisor?: () => void;
  onOpenSmartSurcharge?: () => void;
  smartSurchargesCount?: number;
  onOpenFeeLibrary?: () => void;
  // Perceived Performance Skeleton & Shimmer Props
  isLoading?: boolean;
  isReloading?: boolean;
  isRecomputing?: boolean;
  recomputeProgress?: number;
  loadingMessage?: string;
  onRefreshOrRecompute?: () => void;
}

export const LineItemsTable: React.FC<LineItemsTableProps> = ({ 
  items, 
  exchangeRate, 
  onUpdateItems, 
  pricingWarnings = [],
  onOpenSurchargeCatalog,
  onOpenRateSearch,
  onOpenSmartAssistant,
  onOpenFreightRateBenchmarking,
  onCheckRateUpdates,
  outdatedRatesCount = 0,
  onResolveContractPricing,
  onOpenContracts,
  onOpenCompetitorRadar,
  onOpenRoutePresets,
  onOpenHistoricalRateAdvisor,
  onOpenSmartSurcharge,
  smartSurchargesCount = 0,
  onOpenFeeLibrary,
  isLoading = false,
  isReloading = false,
  isRecomputing = false,
  recomputeProgress,
  loadingMessage,
  onRefreshOrRecompute,
}) => {
  // Toggle Cost & Profit margin column
  const [showCostAndProfit, setShowCostAndProfit] = useState(true);
  const [isPresetDropdownOpen, setIsPresetDropdownOpen] = useState(false);
  const [isQuickCopyOpen, setIsQuickCopyOpen] = useState(false);
  const [isMarketMenuOpen, setIsMarketMenuOpen] = useState(false);
  const [isUtilitiesMenuOpen, setIsUtilitiesMenuOpen] = useState(false);
  const [copiedItemSuccessId, setCopiedItemSuccessId] = useState<string | null>(null);
  const [searchQuery, setSearchQuery] = useState('');
  const [viewMode, setViewMode] = useState<'grouped' | 'flat'>('flat');
  const [activeLegFilter, setActiveLegFilter] = useState<ChargeLocation | 'ALL'>('ALL');
  const [collapsedLegs, setCollapsedLegs] = useState<Record<ChargeLocation, boolean>>({
    POL: false,
    FREIGHT: false,
    POD: false,
    OTHER: false,
  });
  const presetDropdownRef = useRef<HTMLDivElement>(null);
  const quickCopyDropdownRef = useRef<HTMLDivElement>(null);
  const marketMenuRef = useRef<HTMLDivElement>(null);
  const utilitiesMenuRef = useRef<HTMLDivElement>(null);

  // Perceived Performance & Shimmer Skeleton State (Non-blocking background recomputation)
  const [internalRecomputing, setInternalRecomputing] = useState(false);
  const [internalProgress, setInternalProgress] = useState<number | undefined>(undefined);
  const recomputeIntervalRef = useRef<any>(null);

  const isBusy = Boolean(isLoading || isReloading || isRecomputing || internalRecomputing);
  const effectiveProgress = recomputeProgress !== undefined ? recomputeProgress : internalProgress;
  const effectiveLoadingMessage = loadingMessage || (
    isRecomputing || internalRecomputing 
      ? 'Đang tái tính toán biểu cước & đối soát phụ phí...' 
      : 'Đang làm mới dữ liệu bảng cước...'
  );

  // Hiệu ứng 5: Ánh quang nhận diện cập nhật giá (Diff Luminescence Ripple State)
  const [diffGlowCells, setDiffGlowCells] = useState<Record<string, 'emerald' | 'amber' | 'cyan'>>({});
  const [diffGlowRows, setDiffGlowRows] = useState<Record<string, boolean>>({});
  const cellTimersRef = useRef<Record<string, any>>({});
  const isFirstMountRef = useRef(true);
  const prevItemsRef = useRef<LineItem[]>(items);
  const prevExchangeRateRef = useRef<number>(exchangeRate);

  useEffect(() => {
    return () => {
      // Cleanup all active timers on unmount
      Object.values(cellTimersRef.current).forEach((t) => clearTimeout(t));
      if (recomputeIntervalRef.current) clearInterval(recomputeIntervalRef.current);
    };
  }, []);

  // Automated Diff Luminescence Ripple Detection Engine (Tự động nhận diện khi hệ thống đổi giá hoặc thông số)
  useEffect(() => {
    // Bỏ qua lần render đầu tiên khi khởi tạo component
    if (isFirstMountRef.current) {
      isFirstMountRef.current = false;
      prevItemsRef.current = items;
      prevExchangeRateRef.current = exchangeRate;
      return;
    }

    const prevItems = prevItemsRef.current;
    const prevRate = prevExchangeRateRef.current;
    const rateChanged = prevRate !== exchangeRate;

    const changedRows: Record<string, boolean> = {};
    const changedCells: Record<string, 'emerald' | 'amber' | 'cyan'> = {};

    items.forEach((item) => {
      const old = prevItems.find((p) => p.id === item.id);
      if (!old) {
        // Dòng mới được hệ thống thêm tự động (như từ Preset, Smart Surcharges, AI)
        changedRows[item.id] = true;
        changedCells[`${item.id}:unitPrice`] = 'emerald';
        changedCells[`${item.id}:amountUsd`] = 'emerald';
      } else {
        const oldPrice = Number(old.unitPrice || 0);
        const newPrice = Number(item.unitPrice || 0);
        const oldCost = Number(old.costPrice || 0);
        const newCost = Number(item.costPrice || 0);
        const oldQty = Number(old.quantity || 0);
        const newQty = Number(item.quantity || 0);
        const oldCurr = old.currency;
        const newCurr = item.currency;
        const oldAmountUsd = Number(old.amountUsd || 0);
        const newAmountUsd = Number(item.amountUsd || 0);

        const priceChanged = oldPrice !== newPrice;
        const costChanged = oldCost !== newCost;
        const qtyChanged = oldQty !== newQty;
        const currChanged = oldCurr !== newCurr;
        const amountChanged = Math.abs(oldAmountUsd - newAmountUsd) > 0.01;

        if (priceChanged || costChanged || qtyChanged || currChanged || (rateChanged && amountChanged)) {
          changedRows[item.id] = true;

          if (priceChanged) {
            changedCells[`${item.id}:unitPrice`] = newPrice >= oldPrice ? 'emerald' : 'amber';
          }
          if (costChanged) {
            changedCells[`${item.id}:costPrice`] = newCost <= oldCost ? 'emerald' : 'amber';
          }
          if (qtyChanged) {
            changedCells[`${item.id}:quantity`] = 'cyan';
          }
          if (currChanged) {
            changedCells[`${item.id}:currency`] = 'cyan';
          }
          if (amountChanged) {
            changedCells[`${item.id}:amountUsd`] = newAmountUsd >= oldAmountUsd ? 'emerald' : 'cyan';
          }
        }
      }
    });

    if (Object.keys(changedRows).length > 0) {
      setDiffGlowRows((prev) => ({ ...prev, ...changedRows }));
      setDiffGlowCells((prev) => ({ ...prev, ...changedCells }));

      const timeoutId = setTimeout(() => {
        setDiffGlowRows((prev) => {
          const next = { ...prev };
          Object.keys(changedRows).forEach((k) => delete next[k]);
          return next;
        });
        setDiffGlowCells((prev) => {
          const next = { ...prev };
          Object.keys(changedCells).forEach((k) => delete next[k]);
          return next;
        });
      }, 2200);

      prevItemsRef.current = items;
      prevExchangeRateRef.current = exchangeRate;
      return () => clearTimeout(timeoutId);
    }

    prevItemsRef.current = items;
    prevExchangeRateRef.current = exchangeRate;
  }, [items, exchangeRate]);

  // Global event listener for explicitly triggering luminescence ripple from outside
  useEffect(() => {
    const handleGlobalTrigger = (e: any) => {
      const targetIds: string[] = Array.isArray(e.detail?.itemIds) && e.detail.itemIds.length > 0
        ? e.detail.itemIds 
        : items.map((i) => i.id);

      if (targetIds.length === 0) return;

      const newRows: Record<string, boolean> = {};
      const newCells: Record<string, 'emerald' | 'amber' | 'cyan'> = {};

      targetIds.forEach((id) => {
        newRows[id] = true;
        newCells[`${id}:unitPrice`] = 'emerald';
        newCells[`${id}:amountUsd`] = 'emerald';
      });

      setDiffGlowRows((prev) => ({ ...prev, ...newRows }));
      setDiffGlowCells((prev) => ({ ...prev, ...newCells }));

      setTimeout(() => {
        setDiffGlowRows((prev) => {
          const next = { ...prev };
          targetIds.forEach((k) => delete next[k]);
          return next;
        });
        setDiffGlowCells((prev) => {
          const next = { ...prev };
          targetIds.forEach((k) => {
            delete next[`${k}:unitPrice`];
            delete next[`${k}:amountUsd`];
          });
          return next;
        });
      }, 2200);
    };

    window.addEventListener('TRIGGER_LUMINESCENCE_RIPPLE', handleGlobalTrigger);
    return () => window.removeEventListener('TRIGGER_LUMINESCENCE_RIPPLE', handleGlobalTrigger);
  }, [items]);

  // Hàm kích hoạt demo hiệu ứng ánh quang nhận diện cập nhật
  const triggerLuminescenceDemo = () => {
    const allRows: Record<string, boolean> = {};
    const allCells: Record<string, 'emerald' | 'amber' | 'cyan'> = {};
    items.forEach((item, idx) => {
      allRows[item.id] = true;
      allCells[`${item.id}:unitPrice`] = idx % 2 === 0 ? 'emerald' : 'cyan';
      allCells[`${item.id}:amountUsd`] = 'emerald';
    });
    setDiffGlowRows(allRows);
    setDiffGlowCells(allCells);
    setTimeout(() => {
      setDiffGlowRows({});
      setDiffGlowCells({});
    }, 2200);
  };

  // Kích hoạt mô phỏng tái tính toán cước với Shimmer Skeleton (Non-blocking)
  const handleTriggerRecomputeShimmer = () => {
    if (onRefreshOrRecompute) {
      onRefreshOrRecompute();
    }
    setInternalRecomputing(true);
    setInternalProgress(15);

    if (recomputeIntervalRef.current) clearInterval(recomputeIntervalRef.current);

    let current = 15;
    recomputeIntervalRef.current = setInterval(() => {
      current += Math.floor(Math.random() * 20) + 18;
      if (current >= 100) {
        clearInterval(recomputeIntervalRef.current);
        setInternalProgress(100);
        setTimeout(() => {
          setInternalRecomputing(false);
          setInternalProgress(undefined);
          triggerLuminescenceDemo();
        }, 320);
      } else {
        setInternalProgress(current);
      }
    }, 220);
  };

  const handleCancelRecompute = () => {
    if (recomputeIntervalRef.current) clearInterval(recomputeIntervalRef.current);
    setInternalRecomputing(false);
    setInternalProgress(undefined);
  };

  // Add Fee Search & Custom Modal State
  const [isAddFeeModalOpen, setIsAddFeeModalOpen] = useState(false);
  const [addFeeLocation, setAddFeeLocation] = useState<ChargeLocation>('POL');
  const [addFeeCategory, setAddFeeCategory] = useState<FeeCategory>('LOCAL_CHARGE');

  const handleOpenAddFeeModal = (category: FeeCategory = 'LOCAL_CHARGE', location: ChargeLocation = 'POL') => {
    setAddFeeCategory(category);
    setAddFeeLocation(location);
    setIsAddFeeModalOpen(true);
  };

  const handleAddLineItemFromModal = (newItem: LineItem) => {
    onUpdateItems([...items, newItem]);
  };

  // Listen to mobile bottom bar or global action to open Add Fee Modal
  useEffect(() => {
    const handleOpenEvent = (e: any) => {
      const loc = e.detail?.location || (activeLegFilter !== 'ALL' ? activeLegFilter : 'POL');
      const cat = e.detail?.category || 'LOCAL_CHARGE';
      handleOpenAddFeeModal(cat, loc);
    };
    window.addEventListener('OPEN_ADD_FEE_MODAL', handleOpenEvent);
    return () => window.removeEventListener('OPEN_ADD_FEE_MODAL', handleOpenEvent);
  }, [activeLegFilter]);

  // Close toolbar dropdowns on click outside or Escape
  useEffect(() => {
    const handleClickOutside = (e: MouseEvent) => {
      if (presetDropdownRef.current && !presetDropdownRef.current.contains(e.target as Node)) {
        setIsPresetDropdownOpen(false);
      }
      if (quickCopyDropdownRef.current && !quickCopyDropdownRef.current.contains(e.target as Node)) {
        setIsQuickCopyOpen(false);
      }
      if (marketMenuRef.current && !marketMenuRef.current.contains(e.target as Node)) {
        setIsMarketMenuOpen(false);
      }
      if (utilitiesMenuRef.current && !utilitiesMenuRef.current.contains(e.target as Node)) {
        setIsUtilitiesMenuOpen(false);
      }
    };
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setIsPresetDropdownOpen(false);
        setIsQuickCopyOpen(false);
        setIsMarketMenuOpen(false);
        setIsUtilitiesMenuOpen(false);
      }
    };
    if (isPresetDropdownOpen || isQuickCopyOpen || isMarketMenuOpen || isUtilitiesMenuOpen) {
      document.addEventListener('mousedown', handleClickOutside);
      document.addEventListener('keydown', handleKeyDown);
    }
    return () => {
      document.removeEventListener('mousedown', handleClickOutside);
      document.removeEventListener('keydown', handleKeyDown);
    };
  }, [isPresetDropdownOpen, isQuickCopyOpen, isMarketMenuOpen, isUtilitiesMenuOpen]);

  // Rate traceability & risk stats
  const rateTraceabilityAlerts = useMemo(() => {
    const now = new Date();
    let expired = 0;
    let expiring = 0;
    let lossCount = 0;

    items.forEach(item => {
      if (item.effectiveTo) {
        const exp = new Date(item.effectiveTo);
        if (exp < now) {
          expired++;
        } else {
          const diffDays = Math.ceil((exp.getTime() - now.getTime()) / (1000 * 60 * 60 * 24));
          if (diffDays <= 7) expiring++;
        }
      }
      if (item.costPrice !== undefined && item.costPrice > 0 && item.unitPrice < item.costPrice) {
        lossCount++;
      }
    });

    return { expired, expiring, lossCount };
  }, [items]);

  // Add line item
  const handleAddItem = (category: FeeCategory = 'LOCAL_CHARGE', defaultLocation: ChargeLocation = 'POL') => {
    const newItem: LineItem = {
      id: `item-${Date.now()}`,
      category,
      location: defaultLocation,
      code: defaultLocation === 'FREIGHT' ? 'O/F' : 'CHARGE',
      description: defaultLocation === 'FREIGHT' ? 'Cước Vận Chuyển Quốc Tế (Ocean/Air Freight)' : 'Phí dịch vụ mới / Phụ phí',
      basis: 'PER_CONTAINER',
      quantity: 1,
      unit: defaultLocation === 'FREIGHT' ? 'Container' : 'Bill',
      unitPrice: defaultLocation === 'FREIGHT' ? 850 : 50,
      costPrice: defaultLocation === 'FREIGHT' ? 750 : 40,
      currency: 'USD',
      vatRate: defaultLocation === 'FREIGHT' ? 0 : 8,
      amountUsd: 0,
      amountVnd: 0,
      costTotalUsd: 0,
      costTotalVnd: 0,
      profitUsd: 0,
      profitVnd: 0,
      marginPercent: 0,
      note: '',
    };
    const calculated = calculateLineItem(newItem, exchangeRate);
    onUpdateItems([...items, calculated]);
  };

  // Add preset local charges
  const handleAddPreset = (preset: typeof PRESET_LOCAL_CHARGES[0]) => {
    const price = preset.currency === 'USD' ? preset.priceUsd : preset.priceVnd;
    const cost = Math.round(price * 0.8 * 100) / 100;

    const newItem: LineItem = {
      id: `item-${Date.now()}-${Math.random().toString(36).substring(2, 7)}`,
      category: preset.category,
      location: preset.location || (preset.category === 'FREIGHT' ? 'FREIGHT' : 'POL'),
      code: preset.code,
      description: preset.name,
      basis: 'PER_CONTAINER',
      quantity: 1,
      unit: preset.unit,
      unitPrice: price,
      costPrice: cost,
      currency: preset.currency,
      vatRate: preset.vat,
      amountUsd: 0,
      amountVnd: 0,
      note: '',
    };
    const calculated = calculateLineItem(newItem, exchangeRate);
    onUpdateItems([...items, calculated]);
    setIsPresetDropdownOpen(false);
  };

  // Update line item with Diff Luminescence Ripple Trigger (Hiệu ứng 5)
  const handleItemChange = (id: string, field: keyof LineItem, value: any) => {
    const oldItem = items.find((i) => i.id === id);

    // Hiệu ứng 5: Nhận diện biến động giá bán, giá vốn, số lượng hoặc tiền tệ
    if (oldItem && (field === 'unitPrice' || field === 'costPrice' || field === 'quantity' || field === 'currency')) {
      let glow: 'emerald' | 'amber' | 'cyan' = 'cyan';
      if (field === 'unitPrice') {
        const oldP = Number(oldItem.unitPrice || 0);
        const newP = Number(value || 0);
        glow = newP >= oldP ? 'emerald' : 'amber';
      } else if (field === 'costPrice') {
        const oldC = Number(oldItem.costPrice || 0);
        const newC = Number(value || 0);
        // Cost giảm là tin tốt (emerald), cost tăng là cảnh báo (amber)
        glow = newC <= oldC ? 'emerald' : 'amber';
      } else if (field === 'currency') {
        glow = 'cyan';
      } else if (field === 'quantity') {
        glow = 'cyan';
      }

      const cellKey = `${id}:${String(field)}`;
      const rowKey = id;

      if (cellTimersRef.current[cellKey]) clearTimeout(cellTimersRef.current[cellKey]);
      if (cellTimersRef.current[rowKey]) clearTimeout(cellTimersRef.current[rowKey]);

      setDiffGlowCells((prev) => ({ ...prev, [cellKey]: glow }));
      setDiffGlowRows((prev) => ({ ...prev, [rowKey]: true }));

      cellTimersRef.current[cellKey] = setTimeout(() => {
        setDiffGlowCells((prev) => {
          const next = { ...prev };
          delete next[cellKey];
          return next;
        });
      }, 1800);

      cellTimersRef.current[rowKey] = setTimeout(() => {
        setDiffGlowRows((prev) => {
          const next = { ...prev };
          delete next[rowKey];
          return next;
        });
      }, 1800);
    }

    const updated = items.map((item) => {
      if (item.id === id) {
        let itemCopy: LineItem = { ...item, [field]: value };
        if ((field === 'unitPrice' || field === 'costPrice') && item.rateId) {
          if (!itemCopy.isOverridden) {
            itemCopy.isOverridden = true;
            itemCopy.originalUnitPrice = item.unitPrice;
            itemCopy.originalCostPrice = item.costPrice;
            itemCopy.overrideReason = 'Điều chỉnh giá trực tiếp trong Báo giá';
            itemCopy.overriddenAt = new Date().toISOString();
          }
        }
        return calculateLineItem(itemCopy, exchangeRate);
      }
      return item;
    });
    onUpdateItems(updated);
  };

  // Duplicate item - inserts directly beneath source item with luminescence ripple
  const handleDuplicateItem = (
    itemToDup: LineItem, 
    options?: { targetLocation?: ChargeLocation; currencySwitch?: boolean }
  ) => {
    const sourceIndex = items.findIndex(i => i.id === itemToDup.id);
    const targetLoc = options?.targetLocation || itemToDup.location || 'POL';
    
    let targetCurr = itemToDup.currency;
    let targetPrice = itemToDup.unitPrice;
    let targetCost = itemToDup.costPrice;

    if (options?.currencySwitch) {
      if (itemToDup.currency === 'USD') {
        targetCurr = 'VND';
        targetPrice = Math.round(itemToDup.unitPrice * exchangeRate);
        if (targetCost) targetCost = Math.round(targetCost * exchangeRate);
      } else {
        targetCurr = 'USD';
        targetPrice = Number((itemToDup.unitPrice / exchangeRate).toFixed(2));
        if (targetCost) targetCost = Number((targetCost / exchangeRate).toFixed(2));
      }
    }

    const newId = `item-${Date.now()}-${Math.random().toString(36).substring(2, 7)}`;
    let suffix = '(Sao chép)';
    if (options?.targetLocation && options.targetLocation !== itemToDup.location) {
      suffix = `(${options.targetLocation})`;
    } else if (options?.currencySwitch) {
      suffix = `(${targetCurr})`;
    }

    const duplicated: LineItem = {
      ...itemToDup,
      id: newId,
      description: `${itemToDup.description} ${suffix}`,
      location: targetLoc,
      currency: targetCurr,
      unitPrice: targetPrice,
      costPrice: targetCost,
    };

    const calculated = calculateLineItem(duplicated, exchangeRate);
    const newItems = [...items];
    if (sourceIndex >= 0) {
      newItems.splice(sourceIndex + 1, 0, calculated);
    } else {
      newItems.push(calculated);
    }

    onUpdateItems(newItems);
    setCopiedItemSuccessId(itemToDup.id);
    setTimeout(() => setCopiedItemSuccessId(null), 1500);

    // Trigger luminescence wave for the new duplicate row
    setTimeout(() => {
      window.dispatchEvent(new CustomEvent('TRIGGER_LUMINESCENCE_RIPPLE', {
        detail: { itemIds: [newId] }
      }));
    }, 50);
  };

  // Fast duplicate all POL local charges to POD
  const handleDuplicatePolToPod = () => {
    const polItems = items.filter(i => (i.location || 'POL') === 'POL');
    if (polItems.length === 0) return;

    const newIds: string[] = [];
    const duplicatedItems: LineItem[] = polItems.map((item) => {
      const newId = `item-${Date.now()}-${Math.random().toString(36).substring(2, 7)}`;
      newIds.push(newId);
      return calculateLineItem({
        ...item,
        id: newId,
        location: 'POD',
        description: item.description.replace(/\(POL\)/gi, '').trim() + ' (POD)',
      }, exchangeRate);
    });

    onUpdateItems([...items, ...duplicatedItems]);
    setIsQuickCopyOpen(false);

    setTimeout(() => {
      window.dispatchEvent(new CustomEvent('TRIGGER_LUMINESCENCE_RIPPLE', {
        detail: { itemIds: newIds }
      }));
    }, 50);
  };

  // Fast insert single popular preset
  const handleQuickInsertPreset = (preset: PopularLocalChargePreset) => {
    const newId = `item-${Date.now()}-${Math.random().toString(36).substring(2, 7)}`;
    const newItem: LineItem = {
      id: newId,
      category: preset.category,
      location: preset.location,
      code: preset.code,
      description: preset.name,
      basis: preset.basis,
      quantity: 1,
      unit: preset.unit,
      unitPrice: preset.unitPrice,
      costPrice: preset.costPrice,
      currency: preset.currency,
      vatRate: preset.vatRate,
      amountUsd: 0,
      amountVnd: 0,
      note: preset.note || '',
    };
    const calculated = calculateLineItem(newItem, exchangeRate);
    onUpdateItems([...items, calculated]);

    setTimeout(() => {
      window.dispatchEvent(new CustomEvent('TRIGGER_LUMINESCENCE_RIPPLE', {
        detail: { itemIds: [newId] }
      }));
    }, 50);
  };

  // Fast insert standard bundle of 4-5 VN port local charges
  const handleBatchInsertPopularSet = () => {
    const defaultCodes = ['THC', 'B/L', 'SEAL', 'TELEX'];
    const toInsert = POPULAR_LOCAL_CHARGES_QUICK.filter(p => defaultCodes.includes(p.code) && p.location === 'POL');
    const newIds: string[] = [];

    const newItems: LineItem[] = toInsert.map((preset) => {
      const newId = `item-${Date.now()}-${Math.random().toString(36).substring(2, 7)}`;
      newIds.push(newId);
      return calculateLineItem({
        id: newId,
        category: preset.category,
        location: preset.location,
        code: preset.code,
        description: preset.name,
        basis: preset.basis,
        quantity: 1,
        unit: preset.unit,
        unitPrice: preset.unitPrice,
        costPrice: preset.costPrice,
        currency: preset.currency,
        vatRate: preset.vatRate,
        amountUsd: 0,
        amountVnd: 0,
        note: 'Local charges tiêu chuẩn tại cảng xuất Việt Nam',
      }, exchangeRate);
    });

    onUpdateItems([...items, ...newItems]);

    setTimeout(() => {
      window.dispatchEvent(new CustomEvent('TRIGGER_LUMINESCENCE_RIPPLE', {
        detail: { itemIds: newIds }
      }));
    }, 50);
  };

  // Remove item
  const handleRemoveItem = (id: string) => {
    onUpdateItems(items.filter((item) => item.id !== id));
  };

  // Reorder items by ID (handles Up, Down, Top, Bottom)
  const handleMoveItemById = (itemId: string, direction: 'up' | 'down' | 'top' | 'bottom') => {
    const currentIndex = items.findIndex((i) => i.id === itemId);
    if (currentIndex === -1) return;

    let targetIndex = currentIndex;
    if (direction === 'up') targetIndex = currentIndex - 1;
    else if (direction === 'down') targetIndex = currentIndex + 1;
    else if (direction === 'top') targetIndex = 0;
    else if (direction === 'bottom') targetIndex = items.length - 1;

    if (targetIndex < 0 || targetIndex >= items.length || targetIndex === currentIndex) return;

    const newItems = [...items];
    const [moved] = newItems.splice(currentIndex, 1);
    newItems.splice(targetIndex, 0, moved);
    onUpdateItems(newItems);
  };

  // Drag and Drop state for reordering items
  const [draggedItemId, setDraggedItemId] = useState<string | null>(null);
  const [dragOverItemId, setDragOverItemId] = useState<string | null>(null);
  const [dragOverPosition, setDragOverPosition] = useState<'top' | 'bottom' | null>(null);

  const handleDragStart = (e: React.DragEvent, id: string) => {
    setDraggedItemId(id);
    e.dataTransfer.effectAllowed = 'move';
    e.dataTransfer.setData('text/plain', id);
  };

  const handleDragOver = (e: React.DragEvent, id: string) => {
    e.preventDefault();
    if (draggedItemId === id) return;
    e.dataTransfer.dropEffect = 'move';

    const rect = e.currentTarget.getBoundingClientRect();
    const midY = rect.top + rect.height / 2;
    const position = e.clientY < midY ? 'top' : 'bottom';

    if (dragOverItemId !== id || dragOverPosition !== position) {
      setDragOverItemId(id);
      setDragOverPosition(position);
    }
  };

  const handleDrop = (e: React.DragEvent, targetId: string) => {
    e.preventDefault();
    const sourceId = draggedItemId || e.dataTransfer.getData('text/plain');
    if (!sourceId || sourceId === targetId) {
      setDraggedItemId(null);
      setDragOverItemId(null);
      setDragOverPosition(null);
      return;
    }

    const sourceIndex = items.findIndex(i => i.id === sourceId);
    if (sourceIndex === -1) return;

    const newItems = [...items];
    const [movedItem] = newItems.splice(sourceIndex, 1);

    let targetIndex = newItems.findIndex(i => i.id === targetId);
    if (targetIndex === -1) {
      newItems.push(movedItem);
    } else {
      if (dragOverPosition === 'bottom') {
        targetIndex += 1;
      }
      newItems.splice(targetIndex, 0, movedItem);
    }

    onUpdateItems(newItems);
    setDraggedItemId(null);
    setDragOverItemId(null);
    setDragOverPosition(null);
  };

  const handleDragEnd = () => {
    setDraggedItemId(null);
    setDragOverItemId(null);
    setDragOverPosition(null);
  };

  // Grouped breakdown metrics (memoized single-pass friendly)
  const itemIndexMap = useMemo(() => {
    const map = new Map<string, number>();
    items.forEach((item, idx) => map.set(item.id, idx));
    return map;
  }, [items]);

  const itemsByLocation = useMemo(() => {
    const grouped: Record<ChargeLocation, LineItem[]> = {
      POL: [],
      FREIGHT: [],
      POD: [],
      OTHER: [],
    };
    items.forEach((item) => {
      grouped[getItemLocation(item)].push(item);
    });
    return grouped;
  }, [items]);

  const polItems = itemsByLocation.POL;
  const freightItems = itemsByLocation.FREIGHT;
  const podItems = itemsByLocation.POD;
  const otherItems = itemsByLocation.OTHER;

  const isSortedByLeg = useMemo(() => {
    if (items.length <= 1) return true;
    for (let i = 1; i < items.length; i++) {
      if (LEG_ORDER[getItemLocation(items[i])] < LEG_ORDER[getItemLocation(items[i - 1])]) {
        return false;
      }
    }
    return true;
  }, [items]);

  const handleSortByLeg = () => {
    if (items.length <= 1 || isSortedByLeg) return;
    const sorted = items
      .map((item, idx) => ({ item, idx, order: LEG_ORDER[getItemLocation(item)] }))
      .sort((a, b) => a.order - b.order || a.idx - b.idx)
      .map((entry) => entry.item);
    onUpdateItems(sorted);
  };

  const toggleLegCollapse = (loc: ChargeLocation) => {
    setCollapsedLegs((prev) => ({ ...prev, [loc]: !prev[loc] }));
  };

  const sumLocationUsd = (list: LineItem[]) => list.reduce((acc, i) => acc + (i.amountUsd || 0), 0);
  const sumLocationVnd = (list: LineItem[]) => list.reduce((acc, i) => acc + (i.amountVnd || 0), 0);
  const sumLocationProfitUsd = (list: LineItem[]) => list.reduce((acc, i) => acc + (i.profitUsd || 0), 0);

  // Filtered items based on search and active leg filter
  const displayedItems = useMemo(() => {
    return items.filter(item => {
      // Leg filter
      if (activeLegFilter !== 'ALL') {
        if (getItemLocation(item) !== activeLegFilter) return false;
      }
      // Search query
      if (searchQuery.trim()) {
        const q = searchQuery.toLowerCase().trim();
        const desc = (item.description || '').toLowerCase();
        const code = (item.code || '').toLowerCase();
        const note = (item.note || '').toLowerCase();
        return desc.includes(q) || code.includes(q) || note.includes(q);
      }
      return true;
    });
  }, [items, activeLegFilter, searchQuery]);

  // Helper render for single table row
  const renderRow = (item: LineItem, index: number, isGroupedView: boolean = false) => {
    const isLoss = item.costPrice !== undefined && item.costPrice > 0 && item.unitPrice < item.costPrice;
    const itemLocation = getItemLocation(item);
    const legTheme = LEG_THEME[itemLocation];
    const realIndex = itemIndexMap.get(item.id) ?? index;
    const isFirst = realIndex === 0;
    const isLast = realIndex === items.length - 1;
    const isBeingDragged = draggedItemId === item.id;
    const isDragTarget = dragOverItemId === item.id;
    const isRowDiffGlowing = Boolean(diffGlowRows[item.id]);
    const leadingCellTint = !isGroupedView && !isLoss && !isBeingDragged && !isDragTarget ? legTheme.cellTint : '';

    return (
      <tr 
        key={item.id} 
        onDragOver={(e) => handleDragOver(e, item.id)}
        onDrop={(e) => handleDrop(e, item.id)}
        className={`group transition-colors border-b border-slate-100 ${legTheme.rowHover} ${
          isLoss ? 'bg-rose-50/25' : ''
        } ${isBeingDragged ? 'opacity-30 bg-slate-100 border-dashed border-slate-400' : ''} ${
          isDragTarget && dragOverPosition === 'top' ? 'border-t-2 border-t-blue-600 bg-blue-50/30' : ''
        } ${
          isDragTarget && dragOverPosition === 'bottom' ? 'border-b-2 border-b-blue-600 bg-blue-50/30' : ''
        } ${isRowDiffGlowing ? 'diff-row-ripple' : ''}`}
      >
        {/* Col 1: Thứ Tự, Dải Màu Nhận Diện Chặng & Kéo Thả */}
        <td className={`py-2 px-1 text-center align-middle w-[74px] text-slate-400 select-none relative ${leadingCellTint}`}>
          {/* Semantic 3px leg bar along left edge (yields to diff glow when updated) */}
          <div
            aria-hidden="true"
            className={`absolute left-0 top-0 bottom-0 pointer-events-none transition-colors ${
              isRowDiffGlowing
                ? 'w-1 bg-gradient-to-b from-blue-600 to-teal-500 rounded-r'
                : `w-[3px] ${legTheme.barBg}`
            }`}
          />
          <div className="flex items-center justify-center gap-0.5 pl-0.5">
            {/* Drag Handle */}
            <div
              draggable
              onDragStart={(e) => handleDragStart(e, item.id)}
              onDragEnd={handleDragEnd}
              className="p-1 text-slate-300 group-hover:text-slate-600 hover:!text-slate-900 hover:bg-white/80 rounded cursor-grab active:cursor-grabbing transition-colors"
              title="Kéo & thả để đổi vị trí dòng phí này lên/xuống"
            >
              <GripVertical className="w-3.5 h-3.5" />
            </div>

            {/* STT, Short Leg Code & Up/Down Arrows */}
            <div className="flex flex-col items-center">
              <button
                type="button"
                onClick={() => handleMoveItemById(item.id, 'up')}
                disabled={isFirst}
                className="p-0.5 text-slate-300 group-hover:text-slate-600 hover:!text-blue-600 hover:bg-white/80 rounded disabled:opacity-20 disabled:hover:bg-transparent disabled:cursor-not-allowed cursor-pointer transition-colors"
                title="Di chuyển lên trên (1 dòng)"
              >
                <ArrowUp className="w-3 h-3" />
              </button>

              <span className="font-mono tabular-nums text-xs font-bold text-slate-700 leading-none py-0.5" title={`Vị trí hiện tại: ${realIndex + 1} · Chặng ${itemLocation}`}>
                {realIndex + 1}
              </span>
              <span className={`font-mono text-[9px] font-bold tracking-wider leading-none ${legTheme.codeText}`}>
                {legTheme.shortCode}
              </span>

              <button
                type="button"
                onClick={() => handleMoveItemById(item.id, 'down')}
                disabled={isLast}
                className="p-0.5 text-slate-300 group-hover:text-slate-600 hover:!text-blue-600 hover:bg-white/80 rounded disabled:opacity-20 disabled:hover:bg-transparent disabled:cursor-not-allowed cursor-pointer transition-colors"
                title="Di chuyển xuống dưới (1 dòng)"
              >
                <ArrowDown className="w-3 h-3" />
              </button>
            </div>
          </div>
        </td>

        {/* Col 2: Diễn Giải / Tên Phí & Ghi Chú (Can wrap / break lines freely) */}
        <td className={`py-2.5 px-3 align-top min-w-[280px] ${leadingCellTint}`}>
          <div className="space-y-1.5 w-full">
            {/* Auto-wrapping multiline description */}
            <div className="relative">
              <textarea
                value={item.description}
                onChange={(e) => handleItemChange(item.id, 'description', e.target.value)}
                placeholder="Nhập tên phí dịch vụ / mô tả chi tiết..."
                rows={Math.max(1, Math.min(4, Math.ceil((item.description || '').length / 42)))}
                className="w-full px-2.5 py-1.5 text-xs font-semibold text-slate-900 bg-white/90 hover:bg-white focus:bg-white rounded-lg border border-slate-200 focus:border-slate-800 focus:ring-1 focus:ring-slate-800 focus:outline-none transition-all resize-y min-h-[32px] leading-relaxed break-words"
              />
            </div>

            {/* Sub-row: Note / Terms and Tags */}
            <div className="flex flex-wrap items-center gap-1.5 text-[11px]">
              <input
                type="text"
                value={item.note || ''}
                onChange={(e) => handleItemChange(item.id, 'note', e.target.value)}
                placeholder="+ Ghi chú phụ (free-time, điều kiện, tàu...)"
                className="flex-1 min-w-[140px] px-2 py-0.5 text-[11px] text-slate-600 bg-transparent hover:bg-slate-50 focus:bg-white rounded border border-transparent hover:border-slate-200 focus:border-slate-300 focus:outline-none placeholder:text-slate-400"
              />

              {/* Code Pill */}
              <input
                type="text"
                value={item.code || ''}
                onChange={(e) => handleItemChange(item.id, 'code', e.target.value.toUpperCase())}
                placeholder="MÃ"
                title="Mã phụ phí (Code)"
                className="w-16 px-1.5 py-0.5 text-[10px] font-mono font-bold text-center text-slate-700 bg-slate-100 border border-slate-200 rounded uppercase focus:outline-none focus:border-slate-400"
              />

              {isRowDiffGlowing && (
                <span className="inline-flex items-center gap-1 text-[10px] font-bold text-emerald-800 bg-emerald-100 border border-emerald-300 px-2 py-0.5 rounded-full shrink-0">
                  <Zap className="w-2.5 h-2.5 text-emerald-600 fill-emerald-500" />
                  <span>Tự Động Cập Nhật</span>
                </span>
              )}

              {item.priceSource === 'CUSTOMER_CONTRACT' && (
                <span className="shrink-0 text-[10px] font-bold text-teal-800 bg-teal-50 border border-teal-200 px-1.5 py-0.5 rounded" title="Giá chuẩn từ Hợp Đồng Khách Hàng">
                  HĐ KH
                </span>
              )}
              {item.isOverridden && (
                <span className="shrink-0 text-[10px] font-bold text-amber-700 bg-amber-50 border border-amber-200 px-1.5 py-0.5 rounded" title="Giá đã được chỉnh sửa thủ công">
                  Đã Sửa
                </span>
              )}
            </div>
          </div>
        </td>

        {/* Col 3: Chặng (Location) & Cách Tính (Basis) - Stacked to save horizontal space without overlap */}
        <td className={`py-2.5 px-2.5 align-top w-[145px] ${leadingCellTint}`}>
          <div className="space-y-1.5">
            {/* Chặng Selector */}
            <select
              value={itemLocation}
              onChange={(e) => handleItemChange(item.id, 'location', e.target.value as ChargeLocation)}
              className={`w-full px-2 py-1 text-[11px] font-bold rounded-lg border focus:outline-none cursor-pointer transition-colors ${legTheme.selectClass}`}
            >
              <option value="POL">1. POL (Xuất)</option>
              <option value="FREIGHT">2. FREIGHT (Chính)</option>
              <option value="POD">3. POD (Nhập)</option>
              <option value="OTHER">4. OTHER (Khác)</option>
            </select>

            {/* Cách tính (Basis) */}
            <select
              value={item.basis || 'PER_CONTAINER'}
              onChange={(e) => handleItemChange(item.id, 'basis', e.target.value as ChargeBasis)}
              className="w-full px-2 py-1 text-[11px] text-slate-700 bg-slate-50 border border-slate-200 rounded-lg focus:outline-none focus:bg-white cursor-pointer"
            >
              <option value="PER_CONTAINER">Cont (Container)</option>
              <option value="PER_SHIPMENT">Set / Lô hàng</option>
              <option value="PER_CBM">CBM (Khối)</option>
              <option value="PER_KG">KGS / Tấn</option>
              <option value="PER_BL">B/L (Vận đơn)</option>
              <option value="PER_TRUCK">Chuyến xe</option>
              <option value="PERCENTAGE">% Tỷ lệ cước</option>
              <option value="FIXED">Trọn gói</option>
            </select>
          </div>
        </td>

        {/* Col 4: Số Lượng & Đơn Vị Tính (Quantity & Unit) */}
        <td className="py-2.5 px-2.5 align-top w-[110px]">
          <div className="space-y-1.5">
            <input
              type="number"
              min="0"
              step="any"
              value={item.quantity}
              onChange={(e) => handleItemChange(item.id, 'quantity', Number(e.target.value) || 0)}
              className={`w-full px-2 py-1 text-xs font-mono font-bold text-right text-slate-900 bg-slate-50 border border-slate-200 rounded-lg focus:bg-white focus:outline-none focus:border-slate-800 transition-all ${
                diffGlowCells[`${item.id}:quantity`] === 'cyan' ? 'diff-luminescence-cyan ring-1 ring-sky-400' : ''
              }`}
            />
            <input
              type="text"
              value={item.unit || 'Cont'}
              onChange={(e) => handleItemChange(item.id, 'unit', e.target.value)}
              placeholder="ĐVT"
              className="w-full px-2 py-0.5 text-[10px] text-center font-medium text-slate-600 bg-white border border-slate-200 rounded focus:outline-none"
            />
          </div>
        </td>

        {/* Col 5: Đơn Giá Bán & Tiền Tệ & VAT */}
        <td className={`py-2.5 px-2.5 align-top w-[170px] ${isLoss ? 'bg-rose-50/40' : 'bg-blue-50/15'}`}>
          <div className="space-y-1.5">
            {/* Input price + currency toggle group */}
            <div className={`flex items-center rounded-lg border border-blue-200 bg-white overflow-hidden shadow-2xs focus-within:border-blue-500 focus-within:ring-1 focus-within:ring-blue-500 transition-all ${
              diffGlowCells[`${item.id}:unitPrice`] === 'emerald'
                ? 'diff-luminescence-emerald ring-2 ring-emerald-500/80'
                : diffGlowCells[`${item.id}:unitPrice`] === 'amber'
                ? 'diff-luminescence-amber ring-2 ring-amber-500/80'
                : diffGlowCells[`${item.id}:currency`]
                ? 'diff-luminescence-cyan ring-2 ring-sky-500/80'
                : ''
            }`}>
              <input
                type="number"
                min="0"
                step="any"
                value={item.unitPrice}
                onChange={(e) => handleItemChange(item.id, 'unitPrice', Number(e.target.value) || 0)}
                className={`w-full px-2 py-1 text-xs font-mono font-bold text-right focus:outline-none ${
                  isLoss ? 'text-rose-700 bg-rose-50/50' : 'text-blue-900'
                }`}
              />
              <button
                type="button"
                onClick={() => handleItemChange(item.id, 'currency', item.currency === 'USD' ? 'VND' : 'USD')}
                className={`px-2 py-1 text-[11px] font-mono font-bold border-l shrink-0 transition-colors cursor-pointer ${
                  item.currency === 'USD' 
                    ? 'bg-blue-50 text-blue-700 border-blue-200 hover:bg-blue-100' 
                    : 'bg-emerald-50 text-emerald-700 border-emerald-200 hover:bg-emerald-100'
                }`}
                title="Chuyển đổi loại tiền tệ bán (USD / VND)"
              >
                {item.currency}
              </button>
            </div>

            {/* VAT selector */}
            <div className="flex items-center justify-between gap-1 text-[11px] text-slate-500">
              <span className="text-[10px] font-medium text-slate-500 shrink-0">Thuế VAT:</span>
              <select
                value={item.vatRate}
                onChange={(e) => handleItemChange(item.id, 'vatRate', Number(e.target.value))}
                className="px-1.5 py-0.5 text-[11px] font-bold text-slate-700 bg-slate-50 border border-slate-200 rounded focus:outline-none cursor-pointer"
              >
                <option value={0}>0%</option>
                <option value={5}>5%</option>
                <option value={8}>8%</option>
                <option value={10}>10%</option>
              </select>
            </div>
          </div>
        </td>

        {/* Col 6: Giá Vốn & Lợi Nhuận Margin (When enabled) */}
        {showCostAndProfit && (
          <td className="py-2.5 px-2.5 align-top w-[155px] bg-amber-50/25 border-l border-r border-amber-100">
            <div className="space-y-1.5">
              {/* Cost input */}
              <div className={`flex items-center rounded-lg border border-amber-200 bg-white overflow-hidden shadow-2xs focus-within:border-amber-400 transition-all ${
                diffGlowCells[`${item.id}:costPrice`] === 'emerald'
                  ? 'diff-luminescence-emerald ring-2 ring-emerald-500/80'
                  : diffGlowCells[`${item.id}:costPrice`] === 'amber'
                  ? 'diff-luminescence-amber ring-2 ring-amber-500/80'
                  : ''
              }`}>
                <input
                  type="number"
                  min="0"
                  step="any"
                  value={item.costPrice !== undefined ? item.costPrice : ''}
                  onChange={(e) => handleItemChange(item.id, 'costPrice', e.target.value === '' ? 0 : Number(e.target.value))}
                  placeholder="0"
                  className="w-full px-2 py-1 text-xs font-mono font-bold text-right text-amber-950 focus:outline-none"
                />
                <span className="px-1.5 py-1 text-[10px] font-mono text-amber-800 bg-amber-50/80 border-l border-amber-200 shrink-0">
                  {item.currency}
                </span>
              </div>

              {/* Profit & Margin Subtext */}
              <div className="flex items-center justify-between text-[11px] pt-0.5 font-mono">
                <span className={`font-semibold ${
                  (item.profitUsd || 0) < 0 
                    ? 'text-rose-700 font-bold' 
                    : 'text-emerald-700'
                }`}>
                  Lãi: {formatUSD(item.profitUsd || 0)}
                </span>
                <span className={`px-1 rounded text-[10px] font-bold ${
                  (item.marginPercent || 0) >= 15
                    ? 'bg-emerald-100 text-emerald-800'
                    : (item.marginPercent || 0) > 0
                    ? 'bg-blue-100 text-blue-800'
                    : 'bg-rose-100 text-rose-800'
                }`}>
                  {formatPercent(item.marginPercent || 0, 1)}
                </span>
              </div>
            </div>
          </td>
        )}

        {/* Col 7: Thành Tiền (USD & VND Stacked cleanly without column clutter) */}
        <td className="py-2.5 px-3 align-top text-right w-[155px]">
          <div className="space-y-1 pt-1">
            <div className={`font-mono font-bold text-slate-900 text-sm tracking-tight transition-all rounded px-2 py-0.5 inline-block ${
              isRowDiffGlowing 
                ? 'diff-luminescence-emerald ring-2 ring-emerald-400/80 text-emerald-950 font-extrabold shadow-[0_0_12px_rgba(16,185,129,0.4)]' 
                : ''
            }`}>
              {formatUSD(item.amountUsd)}
            </div>
            <div className={`font-mono text-[11px] transition-all rounded px-1 ${
              isRowDiffGlowing ? 'text-emerald-700 font-semibold' : 'text-slate-500 font-normal'
            }`}>
              ≈ {formatVND(item.amountVnd)}
            </div>
          </div>
        </td>

        {/* Col 8: Thao tác (Di chuyển lên đầu/cuối, Duplicate & Delete) */}
        <td className="py-2.5 px-2 text-center align-top w-20">
          <div className="flex items-center justify-center gap-0.5 pt-1">
            {/* Quick Move to Top / Bottom */}
            <div className="flex flex-col opacity-0 group-hover:opacity-100 transition-opacity">
              <button
                type="button"
                onClick={() => handleMoveItemById(item.id, 'top')}
                disabled={isFirst}
                className="p-0.5 text-slate-400 hover:text-blue-600 hover:bg-blue-50 rounded disabled:opacity-20 disabled:hover:bg-transparent disabled:cursor-not-allowed cursor-pointer transition-colors"
                title="Chuyển lên đầu danh sách"
              >
                <ChevronsUp className="w-3 h-3" />
              </button>
              <button
                type="button"
                onClick={() => handleMoveItemById(item.id, 'bottom')}
                disabled={isLast}
                className="p-0.5 text-slate-400 hover:text-blue-600 hover:bg-blue-50 rounded disabled:opacity-20 disabled:hover:bg-transparent disabled:cursor-not-allowed cursor-pointer transition-colors"
                title="Chuyển xuống cuối danh sách"
              >
                <ChevronsDown className="w-3 h-3" />
              </button>
            </div>

            <button
              type="button"
              onClick={() => handleDuplicateItem(item)}
              className={`p-1.5 rounded-lg transition-all cursor-pointer relative group/copy ${
                copiedItemSuccessId === item.id 
                  ? 'bg-emerald-100 text-emerald-700 ring-1 ring-emerald-400' 
                  : 'text-blue-600 hover:text-blue-800 hover:bg-blue-50'
              }`}
              title="Sao chép nhanh dòng phí này (Chèn ngay bên dưới)"
            >
              {copiedItemSuccessId === item.id ? (
                <Check className="w-3.5 h-3.5 animate-bounce text-emerald-600" />
              ) : (
                <Copy className="w-3.5 h-3.5 transition-transform group-hover/copy:scale-110" />
              )}
            </button>
            <button
              type="button"
              onClick={() => handleRemoveItem(item.id)}
              className="p-1.5 text-slate-400 hover:text-rose-600 hover:bg-rose-50 rounded-lg transition-colors cursor-pointer"
              title="Xóa dòng phí"
            >
              <Trash2 className="w-3.5 h-3.5" />
            </button>
          </div>
        </td>
      </tr>
    );
  };

  return (
    <div className="bg-white rounded-2xl border border-slate-200/90 shadow-2xs space-y-3.5 overflow-hidden">
      
      {/* 1. Header Toolbar Bar (Dual-Tier Professional Architecture) */}
      <div className="border-b border-slate-200/90">
        
        {/* Tier 1: Primary Command Bar */}
        <div className="p-3 md:px-4 md:py-3.5 bg-white flex flex-col lg:flex-row lg:items-center justify-between gap-3">
          {/* Left: Title, Counter & View Mode Switcher */}
          <div className="flex flex-wrap items-center gap-2.5 sm:gap-3.5">
            <div className="flex items-center gap-2">
              <div className="w-7 h-7 rounded-lg bg-slate-900 text-white flex items-center justify-center shadow-xs shrink-0">
                <ListChecks className="w-4 h-4" />
              </div>
              <div className="flex items-center gap-2">
                <h3 className="text-xs md:text-sm font-bold text-slate-900 tracking-tight">
                  Bảng Tính Giá Cước & Phụ Phí
                </h3>
                <span className="text-slate-300 font-normal">|</span>
                <span className="text-xs font-semibold text-slate-500 font-mono">
                  {items.length} mục
                </span>
              </div>
            </div>

            {/* View mode toggle: Flat vs Grouped */}
            <div className="flex items-center rounded-lg border border-slate-200 bg-slate-50 p-0.5 text-xs">
              <button
                type="button"
                onClick={() => setViewMode('flat')}
                className={`flex items-center gap-1.5 px-2.5 py-1 rounded-md font-semibold transition-all cursor-pointer ${
                  viewMode === 'flat' 
                    ? 'bg-white text-slate-900 shadow-2xs font-bold' 
                    : 'text-slate-600 hover:text-slate-900'
                }`}
                title="Hiển thị danh sách cuộn liên tục (phẳng)"
              >
                <Layers className="w-3.5 h-3.5" />
                <span>Danh sách phẳng</span>
              </button>
              <button
                type="button"
                onClick={() => setViewMode('grouped')}
                className={`flex items-center gap-1.5 px-2.5 py-1 rounded-md font-semibold transition-all cursor-pointer ${
                  viewMode === 'grouped' 
                    ? 'bg-white text-slate-900 shadow-2xs font-bold' 
                    : 'text-slate-600 hover:text-slate-900'
                }`}
                title="Phân nhóm tự động 4 chặng: POL - Chặng Chính - POD - Nội Địa"
              >
                <MapPin className="w-3.5 h-3.5" />
                <span>Nhóm 4 Chặng</span>
              </button>
            </div>

            {/* 1-Click Sort by Leg Sequence: POL -> FREIGHT -> POD -> OTHER */}
            {items.length > 1 && (
              <button
                type="button"
                onClick={handleSortByLeg}
                disabled={isSortedByLeg}
                className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg text-xs font-semibold border transition-colors whitespace-nowrap shrink-0 ${
                  isSortedByLeg
                    ? 'bg-slate-50 text-slate-400 border-slate-200 cursor-default'
                    : 'bg-white hover:bg-slate-50 text-slate-700 border-slate-200 hover:border-slate-300 cursor-pointer'
                }`}
                title={
                  isSortedByLeg
                    ? 'Các dòng phí đã xếp đúng thứ tự POL → FREIGHT → POD → OTHER'
                    : 'Sắp xếp tự động các dòng phí theo thứ tự POL → FREIGHT → POD → OTHER'
                }
              >
                <ArrowUpDown className="w-3.5 h-3.5" />
                <span>{isSortedByLeg ? 'Đã xếp chặng' : 'Xếp theo chặng'}</span>
              </button>
            )}

            {/* Quick Toggle: Internal vs Client Presentation Mode */}
            <button
              type="button"
              onClick={() => setShowCostAndProfit(!showCostAndProfit)}
              className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg text-xs font-semibold border transition-all cursor-pointer ${
                showCostAndProfit 
                  ? 'bg-slate-50 hover:bg-slate-100 text-slate-700 border-slate-200' 
                  : 'bg-amber-50 hover:bg-amber-100 text-amber-900 border-amber-300 font-bold shadow-2xs ring-1 ring-amber-300'
              }`}
              title={showCostAndProfit ? "Đang hiện giá vốn nội bộ. Bấm để chuyển sang chế độ trình chiếu khách hàng (Ẩn vốn)" : "Đang ở chế độ trình chiếu khách hàng an toàn. Bấm để hiện lại giá vốn & biên lãi"}
            >
              {showCostAndProfit ? (
                <>
                  <Eye className="w-3.5 h-3.5 text-slate-500" />
                  <span className="hidden sm:inline">Hiện Vốn & Lãi</span>
                  <span className="sm:hidden">Vốn</span>
                </>
              ) : (
                <>
                  <EyeOff className="w-3.5 h-3.5 text-amber-600" />
                  <span className="hidden sm:inline">Chế Độ Trình Chiếu Khách (Ẩn Vốn)</span>
                  <span className="sm:hidden">Ẩn Vốn</span>
                </>
              )}
            </button>
          </div>

          {/* Right: Quick Search, Presets Dropdown & Primary Add Split Button */}
          <div className="flex flex-wrap items-center gap-2 sm:gap-2.5">
            {/* Quick Search inside Table */}
            <div className="relative min-w-[190px] sm:min-w-[220px]">
              <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Tìm mã cước, tên phí..."
                className="w-full pl-8 pr-7 py-1.5 text-xs bg-slate-50/80 hover:bg-slate-50 border border-slate-200 rounded-lg focus:outline-none focus:bg-white focus:border-slate-800 placeholder:text-slate-400 transition-colors"
              />
              {searchQuery && (
                <button
                  type="button"
                  onClick={() => setSearchQuery('')}
                  className="absolute right-2 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600 p-0.5 rounded cursor-pointer"
                  title="Xóa tìm kiếm"
                >
                  <X className="w-3 h-3" />
                </button>
              )}
            </div>

            {/* 1-Click Route & Service Presets */}
            {onOpenRoutePresets && (
              <button
                type="button"
                onClick={onOpenRoutePresets}
                className="inline-flex items-center gap-1.5 bg-blue-50 hover:bg-blue-100 text-blue-900 border border-blue-200 font-bold text-xs px-2.5 py-1.5 rounded-lg transition-colors cursor-pointer shadow-2xs"
                title="Áp dụng gói mẫu cước & trọn bộ phụ phí theo tuyến (1-Click Route & Service Presets)"
              >
                <Zap className="w-3.5 h-3.5 text-amber-500 fill-amber-500" />
                <span>Gói Tuyến 1-Click</span>
              </button>
            )}

            {/* Quick Copy / Duplicate Dropdown (Sao Chép Nhanh Dòng Phí & Local Charges) */}
            <div className="relative" ref={quickCopyDropdownRef}>
              <button
                type="button"
                onClick={() => setIsQuickCopyOpen(!isQuickCopyOpen)}
                className="inline-flex items-center gap-1.5 bg-blue-50 hover:bg-blue-100 text-blue-800 border border-blue-200/90 font-bold text-xs px-2.5 py-1.5 rounded-lg transition-all cursor-pointer shadow-2xs"
                title="Sao chép nhanh các dòng phí phổ biến (Local Charges) hoặc nhân bản phí theo chặng (POL sang POD)"
                id="btn-quick-copy-line-items"
              >
                <Copy className="w-3.5 h-3.5 text-blue-600" />
                <span>Sao Chép Nhanh</span>
                <ChevronDown className={`w-3 h-3 text-blue-500 transition-transform duration-150 ${isQuickCopyOpen ? 'rotate-180' : ''}`} />
              </button>

              {isQuickCopyOpen && (
                <div className="absolute right-0 top-full mt-1.5 w-80 sm:w-88 bg-white border border-slate-200 rounded-2xl shadow-xl z-40 p-2.5 space-y-2.5 animate-in fade-in zoom-in-95 duration-100">
                  {/* Dropdown Header */}
                  <div className="px-1 py-1 border-b border-slate-100 flex items-center justify-between">
                    <div className="flex items-center gap-1.5 text-xs font-bold text-slate-800">
                      <Copy className="w-3.5 h-3.5 text-blue-600" />
                      <span>Sao Chép Nhanh Dòng Phí</span>
                    </div>
                    <button
                      type="button"
                      onClick={() => setIsQuickCopyOpen(false)}
                      className="text-slate-400 hover:text-slate-600 p-0.5 rounded cursor-pointer"
                    >
                      <X className="w-3 h-3" />
                    </button>
                  </div>

                  {/* Section 1: Thông minh từ các dòng hiện có trong báo giá */}
                  {items.length > 0 && (
                    <div className="space-y-1">
                      <div className="px-1 text-[10px] font-bold text-slate-400 uppercase tracking-wider flex items-center justify-between">
                        <span>Nhân bản từ báo giá hiện tại:</span>
                        <span className="text-[10px] text-blue-600 font-mono font-semibold">{items.length} dòng có sẵn</span>
                      </div>

                      {/* Clone POL Local Charges to POD */}
                      <button
                        type="button"
                        onClick={handleDuplicatePolToPod}
                        className="w-full text-left px-2.5 py-1.5 text-xs font-medium text-slate-700 hover:text-blue-700 hover:bg-blue-50 rounded-lg flex items-center justify-between transition cursor-pointer group"
                        title="Tự động sao chép toàn bộ các dòng phí POL sang cảng đến POD"
                      >
                        <div className="flex items-center gap-2">
                          <MapPin className="w-3.5 h-3.5 text-blue-600 group-hover:scale-110 transition-transform" />
                          <span>Nhân bản phí POL sang POD (Xuất → Nhập)</span>
                        </div>
                        <span className="text-[10px] font-mono font-bold text-blue-700 bg-blue-100/80 px-1.5 py-0.5 rounded">
                          {items.filter(i => (i.location || 'POL') === 'POL').length} dòng
                        </span>
                      </button>

                      {/* Duplicate last item */}
                      <button
                        type="button"
                        onClick={() => {
                          if (items.length > 0) {
                            handleDuplicateItem(items[items.length - 1]);
                            setIsQuickCopyOpen(false);
                          }
                        }}
                        className="w-full text-left px-2.5 py-1.5 text-xs font-medium text-slate-700 hover:text-blue-700 hover:bg-blue-50 rounded-lg flex items-center justify-between transition cursor-pointer group"
                        title="Nhân bản ngay dòng phí cuối cùng trong danh sách"
                      >
                        <div className="flex items-center gap-2 truncate">
                          <Layers className="w-3.5 h-3.5 text-blue-600 group-hover:scale-110 transition-transform shrink-0" />
                          <span className="truncate">Nhân bản dòng phí cuối: {items[items.length - 1].code || items[items.length - 1].description}</span>
                        </div>
                        <span className="text-[10px] text-blue-600 font-mono font-bold shrink-0">+1 dòng</span>
                      </button>
                    </div>
                  )}

                  {/* Section 2: Popular Local Charges Quick Insert */}
                  <div className="space-y-1 pt-1.5 border-t border-slate-100">
                    <div className="px-1 text-[10px] font-bold text-slate-400 uppercase tracking-wider flex items-center justify-between">
                      <span>Phụ phí Local Charges phổ biến:</span>
                      <span className="text-[9px] text-emerald-600 font-semibold">1-Click chèn</span>
                    </div>

                    <div className="max-h-56 overflow-y-auto space-y-0.5 pr-0.5">
                      {POPULAR_LOCAL_CHARGES_QUICK.map((preset) => (
                        <button
                          key={preset.code + preset.location}
                          type="button"
                          onClick={() => {
                            handleQuickInsertPreset(preset);
                            setIsQuickCopyOpen(false);
                          }}
                          className="w-full text-left px-2.5 py-1.5 text-xs hover:bg-slate-50 hover:border-slate-200 border border-transparent rounded-lg flex items-center justify-between transition cursor-pointer group"
                        >
                          <div className="min-w-0 pr-2">
                            <div className="flex items-center gap-1.5 flex-wrap">
                              <span className="font-bold text-slate-900 font-mono text-xs group-hover:text-blue-600 transition-colors">
                                {preset.code}
                              </span>
                              <span className={`text-[9px] font-bold px-1 py-0.2 rounded ${LEG_THEME[preset.location].tagClass}`}>
                                {preset.location}
                              </span>
                              <span className="text-slate-600 text-[11px] truncate">
                                {preset.name}
                              </span>
                            </div>
                            <div className="text-[10px] text-slate-400 font-normal mt-0.5">
                              {preset.basisLabel} · VAT {preset.vatRate}%
                            </div>
                          </div>
                          <div className="text-right shrink-0">
                            <div className="font-mono text-xs font-bold text-slate-800">
                              {preset.currency === 'USD' ? `$${preset.unitPrice}` : formatVND(preset.unitPrice)}
                            </div>
                            <span className="text-[9px] text-blue-600 font-medium group-hover:underline">
                              + Chèn
                            </span>
                          </div>
                        </button>
                      ))}
                    </div>
                  </div>

                  {/* Section 3: Batch Action - 1-Click Common Standard Set */}
                  <div className="pt-2 border-t border-slate-100">
                    <button
                      type="button"
                      onClick={() => {
                        handleBatchInsertPopularSet();
                        setIsQuickCopyOpen(false);
                      }}
                      className="w-full py-1.5 px-3 bg-blue-600 hover:bg-blue-700 text-white rounded-xl text-xs font-bold flex items-center justify-center gap-1.5 transition-all shadow-xs cursor-pointer"
                    >
                      <Plus className="w-3.5 h-3.5" />
                      <span>Chèn Bộ 4 Phí Chuẩn (THC, B/L, Seal, Telex)</span>
                    </button>
                  </div>
                </div>
              )}
            </div>

            {/* Presets Quick Dropdown */}
            <div className="relative" ref={presetDropdownRef}>
              <button
                type="button"
                onClick={() => setIsPresetDropdownOpen(!isPresetDropdownOpen)}
                className="inline-flex items-center gap-1.5 bg-white hover:bg-slate-50 text-slate-700 border border-slate-200 font-semibold text-xs px-2.5 py-1.5 rounded-lg transition-colors cursor-pointer shadow-2xs"
                title="Chọn nhanh phụ phí xuất nhập khẩu thông dụng tại cảng Việt Nam"
              >
                <Receipt className="w-3.5 h-3.5 text-slate-600" />
                <span>+ Mẫu Phí Chuẩn</span>
                <ChevronDown className={`w-3 h-3 text-slate-400 transition-transform duration-150 ${isPresetDropdownOpen ? 'rotate-180' : ''}`} />
              </button>

              {isPresetDropdownOpen && (
                <div className="absolute right-0 top-full mt-1.5 w-72 bg-white border border-slate-200 rounded-xl shadow-xl z-30 p-1.5 space-y-1 animate-in fade-in zoom-in-95 duration-100">
                  <div className="px-2.5 py-1 text-[11px] font-bold text-slate-400 uppercase tracking-wider flex items-center justify-between">
                    <span>Phụ phí chuẩn Forwarder VN</span>
                    <span className="text-[10px] text-slate-400 font-normal">Click để thêm</span>
                  </div>
                  <div className="max-h-64 overflow-y-auto space-y-0.5 pr-0.5">
                    {PRESET_LOCAL_CHARGES.map((preset) => (
                      <button
                        key={preset.code}
                        type="button"
                        onClick={() => {
                          handleAddPreset(preset);
                          setIsPresetDropdownOpen(false);
                        }}
                        className="w-full text-left px-2.5 py-1.5 text-xs hover:bg-slate-100 rounded-lg flex items-center justify-between transition cursor-pointer group"
                      >
                        <div className="min-w-0 pr-2">
                          <span className="font-bold text-slate-800 group-hover:text-blue-600 transition-colors">{preset.code}</span>
                          <span className="text-slate-500 text-[11px] ml-1.5 truncate block">{preset.name}</span>
                        </div>
                        <span className="font-mono text-xs font-semibold text-slate-700 shrink-0">
                          {preset.currency === 'USD' ? `$${preset.priceUsd}` : `${formatVND(preset.priceVnd)}`}
                        </span>
                      </button>
                    ))}
                  </div>
                </div>
              )}
            </div>

            {/* Add Line Item Primary Split Button */}
            <div className="inline-flex items-center rounded-lg bg-[#0B1324] text-white overflow-hidden shadow-xs border border-[#0B1324]">
              <button
                type="button"
                onClick={() => handleOpenAddFeeModal('LOCAL_CHARGE', activeLegFilter !== 'ALL' ? activeLegFilter : 'POL')}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 font-bold text-xs hover:bg-[#111C33] transition-colors cursor-pointer"
                title="Mở hộp thoại tìm kiếm và thêm phí / Local charge mới"
                id="btn-open-add-fee-modal"
              >
                <Plus className="w-3.5 h-3.5 text-emerald-400" />
                <span>+ Thêm Phí</span>
              </button>
              <div className="w-[1px] h-4 bg-white/15" />
              <button
                type="button"
                onClick={() => handleOpenAddFeeModal('FREIGHT', 'FREIGHT')}
                className="px-2.5 py-1.5 text-xs font-semibold text-blue-300 hover:bg-[#111C33] hover:text-white transition-colors cursor-pointer"
                title="+ Thêm Cước Biển / Cước Bay Quốc Tế (FREIGHT)"
              >
                + Cước Chặng Chính
              </button>
            </div>
          </div>
        </div>

        {/* Tier 2: Intelligence & Logistics Utilities Ribbon */}
        <div className="px-3.5 py-2 md:px-4 md:py-2 bg-slate-50/80 border-t border-slate-200/70 flex flex-wrap items-center justify-between gap-2.5 text-xs">
          {/* Left: Core Quotation Actions + Compact Menus */}
          <div className="flex flex-wrap items-center gap-1.5 sm:gap-2">
            {/* Core Primary Lookup Buttons */}
            {onOpenFeeLibrary && (
              <button
                type="button"
                onClick={onOpenFeeLibrary}
                className="inline-flex items-center gap-1.5 bg-slate-900 hover:bg-slate-800 text-white border border-slate-900 font-semibold text-xs px-2.5 py-1 rounded-md transition-colors cursor-pointer"
                title="Mở Thư Viện 215 Phí Logistics Quốc Tế (10 phương thức, gói chuẩn 1-chạm & ma trận Incoterms 2020)"
                id="btn-open-master-fee-library"
              >
                <BookOpen className="w-3.5 h-3.5" />
                <span>Thư Viện Phí Chuẩn</span>
              </button>
            )}

            {onOpenRateSearch && (
              <button
                type="button"
                onClick={onOpenRateSearch}
                className="inline-flex items-center gap-1.5 bg-white hover:bg-slate-50 text-slate-700 border border-slate-200 font-medium text-xs px-2.5 py-1 rounded-md transition-colors cursor-pointer shadow-2xs"
                title="Tra cứu từ Biểu Cước Master"
              >
                <Ship className="w-3.5 h-3.5 text-slate-500" />
                <span>Biểu Cước Master</span>
              </button>
            )}

            {onOpenSmartSurcharge && (
              <button
                type="button"
                onClick={onOpenSmartSurcharge}
                className="press-physics-subtle inline-flex items-center gap-1.5 bg-blue-50 hover:bg-blue-100 text-blue-800 border border-blue-200 font-bold text-xs px-2.5 py-1 rounded-md transition-colors cursor-pointer shadow-2xs"
                title="Gợi ý phụ phí thông minh theo tuyến & mùa vận tải (Smart Surcharges)"
                id="btn-open-smart-surcharges"
              >
                <Sparkles className="w-3.5 h-3.5 text-blue-600" />
                <span>Smart Surcharges</span>
                {smartSurchargesCount > 0 && (
                  <span className="w-4 h-4 rounded-full bg-blue-600 text-white text-[10px] font-mono font-bold flex items-center justify-center">
                    {smartSurchargesCount}
                  </span>
                )}
              </button>
            )}

            {onResolveContractPricing && (
              <button
                type="button"
                onClick={onResolveContractPricing}
                className="inline-flex items-center gap-1.5 bg-white hover:bg-emerald-50 text-emerald-800 border border-emerald-300/80 font-semibold text-xs px-2.5 py-1 rounded-md transition-colors cursor-pointer shadow-2xs"
                title="Khớp giá ưu đãi từ hợp đồng khách hàng đã ký"
              >
                <ShieldCheck className="w-3.5 h-3.5 text-emerald-600" />
                <span>Khớp Giá HĐ</span>
              </button>
            )}

            {/* Subtle Divider */}
            <div className="h-3.5 w-px bg-slate-300 mx-0.5 hidden sm:block" />

            {/* Grouped Menu 1: Trợ Lý & Thị Trường */}
            {(onOpenSmartAssistant || onOpenFreightRateBenchmarking || onOpenHistoricalRateAdvisor || onOpenCompetitorRadar) && (
              <div className="relative" ref={marketMenuRef}>
                <button
                  type="button"
                  onClick={() => {
                    setIsMarketMenuOpen((v) => !v);
                    setIsUtilitiesMenuOpen(false);
                  }}
                  className={`inline-flex items-center gap-1.5 border font-semibold text-xs px-2.5 py-1 rounded-md transition-colors cursor-pointer shadow-2xs ${
                    isMarketMenuOpen
                      ? 'bg-blue-50 text-blue-800 border-blue-300'
                      : 'bg-white hover:bg-slate-50 text-slate-700 border-slate-200'
                  }`}
                  title="Smart Rates, Đối soát thị trường, Gợi ý giá lịch sử & Phân tích đối thủ"
                >
                  <BarChart3 className="w-3.5 h-3.5 text-blue-600" />
                  <span>Trợ Lý & Thị Trường</span>
                  <ChevronDown className={`w-3 h-3 text-slate-400 transition-transform duration-150 ${isMarketMenuOpen ? 'rotate-180' : ''}`} />
                </button>

                {isMarketMenuOpen && (
                  <div className="absolute left-0 top-full mt-1.5 w-64 bg-white border border-slate-200 rounded-xl shadow-xl z-40 p-1.5 space-y-0.5">
                    <div className="px-2.5 py-1 text-[10px] font-bold text-slate-400 uppercase tracking-wider">
                      Trí Tuệ Giá & Thị Trường
                    </div>
                    {onOpenSmartAssistant && (
                      <button
                        type="button"
                        onClick={() => {
                          setIsMarketMenuOpen(false);
                          onOpenSmartAssistant();
                        }}
                        className="w-full text-left px-2.5 py-2 rounded-lg hover:bg-amber-50 flex items-start gap-2.5 transition-colors cursor-pointer"
                        id="btn-open-smart-assistant"
                      >
                        <Sparkles className="w-4 h-4 text-amber-600 shrink-0 mt-0.5" />
                        <div className="min-w-0">
                          <div className="font-semibold text-slate-800">Smart Rates</div>
                          <div className="text-[11px] text-slate-500">Tự động tìm & ghép giá theo tuyến</div>
                        </div>
                      </button>
                    )}
                    {onOpenFreightRateBenchmarking && (
                      <button
                        type="button"
                        onClick={() => {
                          setIsMarketMenuOpen(false);
                          onOpenFreightRateBenchmarking();
                        }}
                        className="w-full text-left px-2.5 py-2 rounded-lg hover:bg-blue-50 flex items-start gap-2.5 transition-colors cursor-pointer"
                        id="btn-open-freight-benchmarking"
                      >
                        <BarChart3 className="w-4 h-4 text-blue-600 shrink-0 mt-0.5" />
                        <div className="min-w-0">
                          <div className="font-semibold text-slate-800">Đối Soát Cước AI</div>
                          <div className="text-[11px] text-slate-500">So sánh SCFI/Drewry & tỷ lệ thắng</div>
                        </div>
                      </button>
                    )}
                    {onOpenHistoricalRateAdvisor && (
                      <button
                        type="button"
                        onClick={() => {
                          setIsMarketMenuOpen(false);
                          onOpenHistoricalRateAdvisor();
                        }}
                        className="w-full text-left px-2.5 py-2 rounded-lg hover:bg-emerald-50 flex items-start gap-2.5 transition-colors cursor-pointer"
                        id="btn-open-historical-rate-advisor"
                      >
                        <History className="w-4 h-4 text-emerald-600 shrink-0 mt-0.5" />
                        <div className="min-w-0">
                          <div className="font-semibold text-slate-800">Gợi Ý Giá Lịch Sử (3 Tháng)</div>
                          <div className="text-[11px] text-slate-500">Tham chiếu lịch sử tuyến POL-POD</div>
                        </div>
                      </button>
                    )}
                    {onOpenCompetitorRadar && (
                      <button
                        type="button"
                        onClick={() => {
                          setIsMarketMenuOpen(false);
                          onOpenCompetitorRadar();
                        }}
                        className="w-full text-left px-2.5 py-2 rounded-lg hover:bg-slate-100 flex items-start gap-2.5 transition-colors cursor-pointer"
                        id="btn-open-competitor-radar"
                      >
                        <Swords className="w-4 h-4 text-slate-600 shrink-0 mt-0.5" />
                        <div className="min-w-0">
                          <div className="font-semibold text-slate-800">Đối Thủ & SWOT FWD</div>
                          <div className="text-[11px] text-slate-500">Phân tích SWOT & kịch bản chốt đơn</div>
                        </div>
                      </button>
                    )}
                  </div>
                )}
              </div>
            )}

            {/* Grouped Menu 2: Tiện Ích */}
            <div className="relative" ref={utilitiesMenuRef}>
              <button
                type="button"
                onClick={() => {
                  setIsUtilitiesMenuOpen((v) => !v);
                  setIsMarketMenuOpen(false);
                }}
                className={`inline-flex items-center gap-1.5 border font-semibold text-xs px-2.5 py-1 rounded-md transition-colors cursor-pointer shadow-2xs ${
                  isUtilitiesMenuOpen
                    ? 'bg-slate-100 text-slate-900 border-slate-300'
                    : 'bg-white hover:bg-slate-50 text-slate-700 border-slate-200'
                }`}
                title="Thư viện phụ phí, Tái tính toán & Hiệu ứng ánh quang"
              >
                <Zap className="w-3.5 h-3.5 text-slate-500" />
                <span>{isBusy ? 'Đang Tính...' : 'Tiện Ích'}</span>
                <ChevronDown className={`w-3 h-3 text-slate-400 transition-transform duration-150 ${isUtilitiesMenuOpen ? 'rotate-180' : ''}`} />
              </button>

              {isUtilitiesMenuOpen && (
                <div className="absolute left-0 top-full mt-1.5 w-60 bg-white border border-slate-200 rounded-xl shadow-xl z-40 p-1.5 space-y-0.5">
                  <div className="px-2.5 py-1 text-[10px] font-bold text-slate-400 uppercase tracking-wider">
                    Tiện Ích Bảng Báo Giá
                  </div>
                  {onOpenSurchargeCatalog && (
                    <button
                      type="button"
                      onClick={() => {
                        setIsUtilitiesMenuOpen(false);
                        onOpenSurchargeCatalog();
                      }}
                      className="w-full text-left px-2.5 py-2 rounded-lg hover:bg-slate-100 flex items-center gap-2.5 transition-colors cursor-pointer"
                    >
                      <Receipt className="w-4 h-4 text-slate-500 shrink-0" />
                      <span className="font-medium text-slate-800">Thư Viện Phụ Phí</span>
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => {
                      setIsUtilitiesMenuOpen(false);
                      triggerLuminescenceDemo();
                    }}
                    className="w-full text-left px-2.5 py-2 rounded-lg hover:bg-emerald-50 flex items-center gap-2.5 transition-colors cursor-pointer"
                    id="btn-test-luminescence-ripple"
                  >
                    <Zap className="w-4 h-4 text-emerald-600 shrink-0" />
                    <span className="font-medium text-slate-800">Ánh Quang Cập Nhật Giá</span>
                  </button>
                  <button
                    type="button"
                    disabled={isBusy}
                    onClick={() => {
                      setIsUtilitiesMenuOpen(false);
                      handleTriggerRecomputeShimmer();
                    }}
                    className="w-full text-left px-2.5 py-2 rounded-lg hover:bg-blue-50 flex items-center gap-2.5 transition-colors cursor-pointer disabled:opacity-50"
                    id="btn-test-shimmer-skeleton"
                  >
                    <RefreshCw className={`w-4 h-4 text-blue-600 shrink-0 ${isBusy ? 'animate-spin' : ''}`} />
                    <span className="font-medium text-slate-800">
                      {isBusy ? 'Đang Tái Tính Toán...' : 'Tái Tính Toán & Shimmer'}
                    </span>
                  </button>
                </div>
              )}
            </div>
          </div>

          {/* Right: Security & Privacy View Controls */}
          <div className="flex items-center gap-2 ml-auto">
            {/* Outdated rates alert badge */}
            {outdatedRatesCount > 0 && onCheckRateUpdates && (
              <button
                type="button"
                onClick={onCheckRateUpdates}
                className="inline-flex items-center gap-1 px-2 py-0.5 rounded text-[11px] font-semibold bg-rose-50 text-rose-700 border border-rose-200 hover:bg-rose-100 transition-colors cursor-pointer"
                title="Có giá cước đã hết hạn hoặc thay đổi so với Master Rate"
              >
                <ShieldAlert className="w-3 h-3 text-rose-600" />
                <span>{outdatedRatesCount} cước đổi</span>
              </button>
            )}

            {/* Toggle Cost & Profit view */}
            <button
              type="button"
              onClick={() => setShowCostAndProfit(!showCostAndProfit)}
              className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md border text-xs font-semibold transition-colors cursor-pointer shadow-2xs ${
                showCostAndProfit
                  ? 'bg-slate-900 text-white border-slate-900 hover:bg-slate-800'
                  : 'bg-amber-100 text-amber-900 border-amber-300 hover:bg-amber-200'
              }`}
              title={showCostAndProfit 
                ? "Đang hiển thị giá vốn & lợi nhuận. Bấm để ẩn khi gặp khách hàng" 
                : "Đã ẩn giá vốn & lợi nhuận an toàn. Bấm để hiển thị lại"}
            >
              {showCostAndProfit ? (
                <>
                  <Eye className="w-3.5 h-3.5 text-emerald-400" />
                  <span>Hiện Giá Vốn & Lãi</span>
                </>
              ) : (
                <>
                  <EyeOff className="w-3.5 h-3.5 text-amber-700" />
                  <span>Đã Ẩn Giá Vốn (An Toàn)</span>
                </>
              )}
            </button>
          </div>
        </div>

      </div>

      {/* 2. Modern 4-Leg Interactive Summary Ribbon (Unified semantic colors: POL Emerald, FREIGHT Blue, POD Violet, OTHER Amber) */}
      <div className="px-4 grid grid-cols-2 lg:grid-cols-4 gap-2.5 text-xs">
        {LEG_ORDERED_LIST.map((loc) => {
          const theme = LEG_THEME[loc];
          const locItems = itemsByLocation[loc];
          const isActive = activeLegFilter === loc;
          const LegIcon =
            loc === 'POL' ? Anchor : loc === 'FREIGHT' ? Ship : loc === 'POD' ? MapPin : Compass;

          return (
            <button
              key={loc}
              type="button"
              onClick={() => setActiveLegFilter(isActive ? 'ALL' : loc)}
              className={`text-left rounded-xl p-2.5 border transition-colors cursor-pointer ${
                isActive ? theme.cardActive : theme.cardInactive
              }`}
              title={`Lọc nhanh chỉ hiển thị các phí chặng ${theme.cardLabel}`}
            >
              <div className="flex items-center justify-between mb-1 gap-2">
                <div className="flex items-center gap-1.5 min-w-0">
                  <LegIcon className={`w-3.5 h-3.5 shrink-0 ${isActive ? theme.cardIconActive : theme.cardIconInactive}`} />
                  <span className="font-bold text-[11px] truncate">{theme.cardLabel}</span>
                </div>
                <span className={`text-[10px] font-mono tabular-nums px-1.5 py-0.5 rounded shrink-0 ${
                  isActive ? theme.cardCountActive : theme.cardCountInactive
                }`}>
                  {locItems.length} mục
                </span>
              </div>
              <div className="flex items-baseline justify-between gap-2">
                {isBusy ? (
                  <div className="h-4 w-20 rounded bg-slate-200/80 skeleton-shimmer my-0.5" />
                ) : (
                  <div className="font-mono tabular-nums font-bold text-xs sm:text-sm">
                    {formatUSD(sumLocationUsd(locItems))}
                  </div>
                )}
                {showCostAndProfit && (
                  isBusy ? (
                    <div className="h-3.5 w-16 rounded bg-emerald-100/70 skeleton-shimmer my-0.5" />
                  ) : (
                    <div className={`font-mono tabular-nums text-[10px] ${
                      isActive ? 'text-white/90 font-medium' : 'text-emerald-700 font-semibold'
                    }`}>
                      Lãi: +{formatUSD(sumLocationProfitUsd(locItems))}
                    </div>
                  )
                )}
              </div>
            </button>
          );
        })}
      </div>

      {/* Warnings & Traceability Alert Ribbon */}
      {(rateTraceabilityAlerts.expired > 0 || rateTraceabilityAlerts.lossCount > 0 || pricingWarnings.length > 0) && (
        <div className="mx-4 p-2.5 bg-amber-50 border border-amber-200 rounded-xl flex flex-wrap items-center justify-between gap-2 text-xs">
          <div className="flex items-center gap-2">
            <ShieldAlert className="w-4 h-4 text-amber-700 shrink-0" />
            <div className="text-slate-800 font-medium">
              <span className="font-semibold text-amber-950">Cảnh báo kiểm định cước: </span>
              {rateTraceabilityAlerts.lossCount > 0 && (
                <span className="font-bold text-rose-700 mr-2 bg-rose-100 px-1.5 py-0.5 rounded">
                  {rateTraceabilityAlerts.lossCount} dòng bán dưới giá vốn (Lỗ)
                </span>
              )}
              {rateTraceabilityAlerts.expired > 0 && (
                <span className="font-bold text-rose-700 mr-2 bg-rose-100 px-1.5 py-0.5 rounded">
                  {rateTraceabilityAlerts.expired} cước hết hạn hiệu lực
                </span>
              )}
              {rateTraceabilityAlerts.expiring > 0 && (
                <span className="font-bold text-amber-800 mr-2 bg-amber-100 px-1.5 py-0.5 rounded">
                  {rateTraceabilityAlerts.expiring} cước sắp hết hạn (trong 7 ngày)
                </span>
              )}
            </div>
          </div>

          {onCheckRateUpdates && (
            <button
              type="button"
              onClick={onCheckRateUpdates}
              className="px-2.5 py-1 rounded-lg bg-white border border-amber-300 text-amber-900 font-semibold text-[11px] hover:bg-amber-50 transition cursor-pointer"
            >
              Đối chiếu biểu cước Master
            </button>
          )}
        </div>
      )}

      {/* Mobile horizontal swipe helper */}
      <div className="md:hidden px-3.5 py-1.5 bg-slate-50 border-t border-slate-200 flex items-center justify-between text-[11px] text-slate-500">
        <span className="flex items-center gap-1 font-medium">
          <span className="text-blue-600">👉</span>
          <span>Vuốt ngang bảng để xem đủ ĐVT, giá Bán, giá Vốn & Lãi</span>
        </span>
        <span className="text-[10px] font-mono text-slate-400 bg-white px-1.5 py-0.5 rounded border border-slate-200">
          {displayedItems.length} mục
        </span>
      </div>

      {/* Non-blocking Shimmer Progress Banner when data is reloading or recomputing */}
      {isBusy && (
        <LineItemsTableShimmerBanner
          message={effectiveLoadingMessage}
          progressPercent={effectiveProgress}
          onCancel={handleCancelRecompute}
        />
      )}

      {/* 3. The Redesigned Quotation Table: No overlapping, multiline wrapping, proportional full-width distribution */}
      <div className="w-full overflow-x-auto border-t border-slate-200/80 [-webkit-overflow-scrolling:touch]">
        <table className="w-full text-left border-collapse text-xs">
          <thead>
            <tr className="bg-slate-100/90 border-b border-slate-200 text-slate-700 font-bold uppercase text-[10px] tracking-wider">
              {/* STT & Kéo Thả / Di Chuyển */}
              <th className="py-3 px-1 text-center w-[74px] shrink-0" title="Kéo thả hoặc bấm mũi tên để đổi vị trí thứ tự các dòng phí">
                <div className="flex items-center justify-center gap-1">
                  <GripVertical className="w-3.5 h-3.5 text-slate-400" />
                  <span>STT</span>
                </div>
              </th>
              
              {/* Diễn Giải / Tên Phí - Proportional flex-1 so there is NO blank void */}
              <th className="py-3 px-3 min-w-[280px]">
                Diễn Giải / Tên Phí Dịch Vụ
              </th>

              {/* Chặng & Cách Tính */}
              <th className="py-3 px-2.5 w-[145px]">
                Chặng & Tính (Basis)
              </th>

              {/* Số Lượng & ĐVT */}
              <th className="py-3 px-2.5 w-[110px] text-right">
                SL & ĐVT
              </th>

              {/* Giá Bán & Tiền Tệ & VAT */}
              <th className="py-3 px-2.5 w-[170px] text-right bg-blue-100/60 text-blue-950">
                Giá Bán & VAT
              </th>

              {/* Giá Vốn & Lợi Nhuận (Optional) */}
              {showCostAndProfit && (
                <th className="py-3 px-2.5 w-[155px] text-right bg-amber-100/60 text-amber-950 border-l border-r border-amber-200">
                  Giá Vốn & Lãi Margin
                </th>
              )}

              {/* Thành Tiền ($ & ₫ Stacked) */}
              <th className="py-3 px-3 w-[155px] text-right">
                Thành Tiền ($ / ₫)
              </th>

              {/* Thao Tác */}
              <th className="py-3 px-2 text-center w-20">
                Thao Tác
              </th>
            </tr>
          </thead>

          <tbody className="divide-y divide-slate-100 bg-white">
            {/* Case A: Shimmer Skeleton rows when reloading or recomputing */}
            {isBusy ? (
              <LineItemsTableSkeletonRows
                rowsCount={displayedItems.length > 0 ? Math.min(displayedItems.length, 6) : 5}
                showCostAndProfit={showCostAndProfit}
                viewMode={viewMode}
                activeLegFilter={activeLegFilter}
              />
            ) : viewMode === 'grouped' ? (
              <>
                {LEG_ORDERED_LIST.map((loc) => {
                  const groupItems = displayedItems.filter((i) => getItemLocation(i) === loc);
                  if (activeLegFilter !== 'ALL' && activeLegFilter !== loc) return null;

                  const theme = LEG_THEME[loc];
                  const isCollapsed = collapsedLegs[loc];
                  const subtotalUsd = sumLocationUsd(groupItems);
                  const subtotalVnd = sumLocationVnd(groupItems);
                  const subtotalProfitUsd = sumLocationProfitUsd(groupItems);

                  return (
                    <React.Fragment key={loc}>
                      {/* Collapsible Section Header Row */}
                      <tr
                        onClick={() => toggleLegCollapse(loc)}
                        className={`${theme.groupHeaderClass} font-bold border-y cursor-pointer transition-colors select-none`}
                        title={isCollapsed ? `Mở rộng nhóm ${theme.cardLabel}` : `Thu gọn nhóm ${theme.cardLabel}`}
                      >
                        <td colSpan={showCostAndProfit ? 4 : 3} className="py-2 px-3 text-[11px] relative">
                          <div aria-hidden="true" className={`absolute left-0 top-0 bottom-0 w-[3px] ${theme.barBg}`} />
                          <div className="flex items-center gap-2 pl-1">
                            <ChevronRight className={`w-3.5 h-3.5 shrink-0 transition-transform duration-150 ${theme.groupMetaClass} ${isCollapsed ? '' : 'rotate-90'}`} />
                            <span className="tracking-wide">{theme.groupTitle}</span>
                            <span aria-hidden="true" className="opacity-40 font-normal">·</span>
                            <span className={`font-mono tabular-nums text-[11px] font-semibold ${theme.groupMetaClass}`}>
                              {groupItems.length} mục
                            </span>
                            {isCollapsed && (
                              <span className="text-[10px] font-normal text-slate-500 ml-1">
                                (Đã thu gọn)
                              </span>
                            )}
                          </div>
                        </td>
                        <td className="py-2 px-2.5 text-right font-mono text-[11px]" onClick={(e) => e.stopPropagation()}>
                          <button
                            type="button"
                            onClick={() => handleOpenAddFeeModal(loc === 'FREIGHT' ? 'FREIGHT' : 'LOCAL_CHARGE', loc)}
                            className="inline-flex items-center gap-1 text-[10px] font-bold px-2 py-0.5 rounded bg-white/90 hover:bg-white text-slate-800 border border-slate-300 shadow-2xs transition cursor-pointer whitespace-nowrap"
                          >
                            <Plus className="w-3 h-3" />
                            <span>Thêm vào chặng này</span>
                          </button>
                        </td>
                        <td colSpan={showCostAndProfit ? 2 : 1} className="py-2 px-3 text-right font-mono tabular-nums text-xs">
                          <div className="flex flex-col items-end leading-tight">
                            <div className="flex items-baseline gap-2">
                              <span className="font-bold">{formatUSD(subtotalUsd)}</span>
                              <span className="opacity-75 font-normal text-[11px]">({formatVND(subtotalVnd)})</span>
                            </div>
                            {showCostAndProfit && groupItems.length > 0 && (
                              <span className="text-[10px] font-semibold text-emerald-700">
                                Lãi nhóm: +{formatUSD(subtotalProfitUsd)}
                              </span>
                            )}
                          </div>
                        </td>
                        <td className="py-2 px-2 text-center" />
                      </tr>

                      {/* Items inside this leg */}
                      {!isCollapsed && groupItems.map((item, idx) => renderRow(item, idx, true))}

                      {!isCollapsed && groupItems.length === 0 && (
                        <tr>
                          <td colSpan={showCostAndProfit ? 8 : 7} className="py-3 px-4 text-center text-slate-400 italic text-[11px] bg-slate-50/30">
                            Chưa có dòng cước nào trong chặng này. Nhấp &quot;Thêm vào chặng này&quot; để thêm.
                          </td>
                        </tr>
                      )}
                    </React.Fragment>
                  );
                })}
              </>
            ) : (
              /* Case B: Unified Flat List with responsive multiline entries */
              <>
                {displayedItems.map((item, index) => renderRow(item, index, false))}
              </>
            )}

            {/* Empty State when no items exist or search returns 0 */}
            {!isBusy && displayedItems.length === 0 && (
              <tr>
                <td colSpan={showCostAndProfit ? 8 : 7} className="py-12 px-4 text-center">
                  <div className="max-w-md mx-auto space-y-3">
                    <div className="w-12 h-12 rounded-full bg-slate-100 flex items-center justify-center mx-auto text-slate-400">
                      <ListChecks className="w-6 h-6" />
                    </div>
                    <div>
                      <h4 className="text-sm font-bold text-slate-800">
                        {searchQuery ? 'Không tìm thấy dòng cước phù hợp' : 'Chưa có dòng cước báo giá nào'}
                      </h4>
                      <p className="text-xs text-slate-500 mt-1">
                        {searchQuery 
                          ? `Thử xóa từ khóa "${searchQuery}" hoặc chọn Tất Cả chặng để xem đầy đủ.` 
                          : 'Bắt đầu thêm các chi phí vận chuyển, phụ phí cảng POL, POD hoặc cước chính cho khách hàng.'}
                      </p>
                    </div>

                    {!searchQuery && (
                      <div className="flex items-center justify-center gap-2 pt-2">
                        <button
                          type="button"
                          onClick={() => handleOpenAddFeeModal('FREIGHT', 'FREIGHT')}
                          className="px-3 py-1.5 bg-blue-600 hover:bg-blue-700 text-white font-bold rounded-lg text-xs shadow-2xs transition cursor-pointer"
                        >
                          + Thêm Cước Biển/Air (FREIGHT)
                        </button>
                        <button
                          type="button"
                          onClick={() => handleOpenAddFeeModal('LOCAL_CHARGE', 'POL')}
                          className="px-3 py-1.5 bg-slate-900 hover:bg-slate-800 text-white font-bold rounded-lg text-xs shadow-2xs transition cursor-pointer"
                        >
                          + Thêm Phí POL
                        </button>
                      </div>
                    )}
                  </div>
                </td>
              </tr>
            )}
          </tbody>

          {/* Table Footer with Clean Column Totals */}
          {items.length > 0 && (
            <tfoot className="bg-slate-100/90 border-t-2 border-slate-300 font-bold text-xs text-slate-800">
              <tr>
                <td colSpan={3} className="py-3 px-3 text-[11px] uppercase tracking-wider text-slate-600">
                  Tổng Cộng Bảng Cước ({items.length} hạng mục)
                </td>
                <td className="py-3 px-2.5 text-right font-mono text-xs">
                  {isBusy ? (
                    <div className="h-4 w-12 ml-auto rounded bg-slate-200 skeleton-shimmer" />
                  ) : (
                    `${items.reduce((acc, i) => acc + (Number(i.quantity) || 0), 0)} ĐVT`
                  )}
                </td>
                <td className="py-3 px-2.5 text-right bg-blue-100/40 text-blue-950 font-mono text-xs">
                  -
                </td>
                {showCostAndProfit && (
                  <td className="py-3 px-2.5 text-right bg-amber-100/40 text-amber-950 font-mono text-xs border-l border-r border-amber-200">
                    <div className="text-[10px] text-amber-800">Tổng vốn:</div>
                    {isBusy ? (
                      <div className="h-4 w-16 ml-auto rounded bg-amber-200/70 skeleton-shimmer mt-0.5" />
                    ) : (
                      <div>{formatUSD(items.reduce((acc, i) => acc + (i.costTotalUsd || 0), 0))}</div>
                    )}
                  </td>
                )}
                <td className="py-3 px-3 text-right font-mono font-bold text-slate-900">
                  {isBusy ? (
                    <div className="space-y-1 flex flex-col items-end">
                      <div className="h-4.5 w-24 rounded bg-slate-300 skeleton-shimmer" />
                      <div className="h-3 w-28 rounded bg-slate-200 skeleton-shimmer" />
                    </div>
                  ) : (
                    <>
                      <div className="text-sm">{formatUSD(items.reduce((acc, i) => acc + (i.amountUsd || 0), 0))}</div>
                      <div className="text-[11px] text-slate-500 font-normal">
                        ≈ {formatVND(items.reduce((acc, i) => acc + (i.amountVnd || 0), 0))}
                      </div>
                    </>
                  )}
                </td>
                <td className="py-3 px-2 text-center" />
              </tr>
            </tfoot>
          )}
        </table>
      </div>

      {/* Quick Footer Helper Tips */}
      <div className="px-4 py-2.5 bg-slate-50 border-t border-slate-100 flex flex-wrap items-center justify-between gap-2 text-[11px] text-slate-500">
        <div className="flex items-center gap-2">
          <HelpCircle className="w-3.5 h-3.5 text-slate-400" />
          <span>Mẹo: Tên phí hỗ trợ xuống dòng tự động; giá cước hỗ trợ đổi tức thì giữa USD và VND.</span>
        </div>
        <div className="flex flex-wrap items-center gap-3 font-medium">
          {LEG_ORDERED_LIST.map((loc) => (
            <span key={loc} className="flex items-center gap-1.5">
              <span className={`w-2 h-2 rounded-full ${LEG_THEME[loc].dotBg} inline-block`} />
              {LEG_THEME[loc].legendLabel}
            </span>
          ))}
        </div>
      </div>

      {/* Add Fee Modal with Search & Custom Form */}
      <AddFeeModal
        isOpen={isAddFeeModalOpen}
        onClose={() => setIsAddFeeModalOpen(false)}
        onAddItem={handleAddLineItemFromModal}
        exchangeRate={exchangeRate}
        initialLocation={addFeeLocation}
        initialCategory={addFeeCategory}
      />
    </div>
  );
};
