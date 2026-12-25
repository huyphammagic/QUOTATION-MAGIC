import {
  ChargeBasis,
  ChargeLocation,
  ContainerType,
  Currency,
  FeeCategory,
  IncotermCode,
  TransportMode,
} from './logistics';

export type TradeLaneDirection = 'EXPORT' | 'IMPORT' | 'DOMESTIC';

export type CustomerTradeLaneApplyMode =
  | 'OVERWRITE_CURRENT'
  | 'APPEND_ITEMS_ONLY'
  | 'ROUTE_ONLY';

export interface CustomerTradeLaneItem {
  id: string;
  category: FeeCategory;
  location: ChargeLocation;
  code: string;
  description: string;
  basis?: ChargeBasis | string;
  quantity: number;
  unit: string;
  unitPrice: number;
  costPrice: number;
  currency: Currency;
  vatRate: number;
  note?: string;
}

export interface CustomerTradeLaneTerms {
  incoterm: IncotermCode;
  validityDays: number;
  paymentTerm: string;
  exclusionsNotes: string;
}

export interface CustomerTradeLane {
  id: string;
  schemaVersion: number;
  companyId?: string;

  // Customer link (id + code + display name for resilient matching)
  customerId: string;
  customerCode?: string;
  customerName: string;

  // Lane identity
  name: string;
  direction: TradeLaneDirection;
  serviceMode: TransportMode;
  incoterm: IncotermCode;

  // Route & Equipment
  pol: string;
  pod: string;
  doorAddress?: string;
  containerType: ContainerType;
  defaultQuantity: number;
  carrier?: string;
  transitTime?: string;
  freeTime?: string;

  // Cargo & Special requirements
  commodity?: string;
  hsCode?: string;
  specialNotes?: string;

  // Pricing snapshot & terms
  items: CustomerTradeLaneItem[];
  defaultTerms: CustomerTradeLaneTerms;
  estimatedTotalUsd: number;
  estimatedTotalVnd: number;
  estimatedProfitUsd: number;
  estimatedMarginPercent: number;

  // Usage & priority flags
  isDefault?: boolean;
  isActive: boolean;
  usageCount: number;
  lastUsedAt?: string;
  lastQuotedNumber?: string;

  // Audit & soft-delete
  createdBy?: string;
  createdAt: string;
  updatedAt: string;
  _deleted?: boolean;
}

export interface CustomerTradeLaneDraft {
  id?: string;
  companyId?: string;
  customerId: string;
  customerCode?: string;
  customerName: string;
  name: string;
  direction: TradeLaneDirection;
  serviceMode: TransportMode;
  incoterm: IncotermCode;
  pol: string;
  pod: string;
  doorAddress?: string;
  containerType: ContainerType;
  defaultQuantity: number;
  carrier?: string;
  transitTime?: string;
  freeTime?: string;
  commodity?: string;
  hsCode?: string;
  specialNotes?: string;
  items: CustomerTradeLaneItem[];
  defaultTerms: CustomerTradeLaneTerms;
  estimatedTotalUsd?: number;
  estimatedTotalVnd?: number;
  estimatedProfitUsd?: number;
  estimatedMarginPercent?: number;
  isDefault?: boolean;
  lastQuotedNumber?: string;
}

export const TRADE_LANE_DIRECTION_META: Record<
  TradeLaneDirection,
  { labelVi: string; shortVi: string; badgeClass: string; activeBtnClass: string }
> = {
  EXPORT: {
    labelVi: 'Xuất khẩu',
    shortVi: 'XK',
    badgeClass: 'text-blue-700 bg-blue-50 border-blue-200',
    activeBtnClass: 'bg-blue-600 text-white border-blue-600',
  },
  IMPORT: {
    labelVi: 'Nhập khẩu',
    shortVi: 'NK',
    badgeClass: 'text-emerald-700 bg-emerald-50 border-emerald-200',
    activeBtnClass: 'bg-emerald-600 text-white border-emerald-600',
  },
  DOMESTIC: {
    labelVi: 'Nội địa',
    shortVi: 'NĐ',
    badgeClass: 'text-amber-800 bg-amber-50 border-amber-200',
    activeBtnClass: 'bg-amber-600 text-white border-amber-600',
  },
};

export const TRANSPORT_MODE_SHORT_VI: Record<TransportMode, string> = {
  SEA_FCL: 'FCL',
  SEA_LCL: 'LCL',
  AIR_FREIGHT: 'Air',
  INLAND_TRUCKING: 'Truck',
  CUSTOMS_CLEARANCE: 'Hải quan',
  WAREHOUSING: 'Kho bãi',
  MULTIMODAL: 'Đa phương thức',
};
