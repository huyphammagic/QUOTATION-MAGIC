import {
  FeeCategory,
  SurchargeTransportMode,
  SurchargeItem,
  ChargeLocation,
  ChargeBasis,
  Currency,
  IncotermCode,
} from './logistics';

/**
 * Full 10 international logistics transport modes supported by the Master Fee Library.
 */
export type MasterTransportMode =
  | 'SEA_FCL'
  | 'SEA_LCL'
  | 'AIR'
  | 'ROAD'
  | 'RAIL'
  | 'EXPRESS'
  | 'BREAKBULK'
  | 'MULTIMODAL'
  | 'WAREHOUSING'
  | 'CUSTOMS';

export type MasterFeeGroupId =
  | 'FREIGHT'
  | 'SEA_LOCAL'
  | 'DOCS_REGULATORY'
  | 'AIR_CARGO'
  | 'TERMINAL_CONTAINER'
  | 'CUSTOMS_INSPECTION'
  | 'TRUCKING_WAREHOUSE'
  | 'FINANCE_SPECIAL'
  | 'RAIL_INTERMODAL'
  | 'EXPRESS_COURIER'
  | 'BREAKBULK_PROJECT'
  | 'MULTIMODAL_CROSSBORDER'
  | 'WAREHOUSING_3PL';

export type MasterFeeGroupMeta = {
  id: MasterFeeGroupId;
  shortLabelVi: string;
  labelVi: string;
  labelEn: string;
  descriptionVi: string;
};

export interface MasterLogisticsFeeItem {
  id: string;
  code: string;
  nameVi: string;
  nameEn: string;
  group: MasterFeeGroupId;
  category: FeeCategory;
  transportModes: (SurchargeTransportMode | MasterTransportMode)[];
  location: ChargeLocation;
  basis: ChargeBasis;
  unit: string;
  defaultCurrency: Currency;
  benchmarkUsd: number;
  benchmarkVnd: number;
  benchmarkRangeText: string;
  vatRate: number; // 0 | 8 | 10
  vatGuidanceVi: string;
  isPassThrough: boolean; // Thu hộ / Chi hộ (Disbursement)
  incotermNotes: string;
  sellerPaysOn: IncotermCode[];
  buyerPaysOn: IncotermCode[];
  keywords: string[];
  descriptionVi: string;
  descriptionEn: string;
  routeTriggers?: ('US' | 'EU' | 'JP' | 'CA' | 'CN' | 'KR' | 'VN_HP' | 'VN_HCM')[];
  cargoTriggerKeywords?: string[];
  mandatoryForModes?: ('SEA_FCL' | 'SEA_LCL' | 'AIR_FREIGHT' | 'INLAND_TRUCKING' | 'CUSTOMS_CLEARANCE' | 'WAREHOUSING' | 'MULTIMODAL')[];
  // Extended v2 metadata (optional so all 131 base fees stay clean)
  equivalentCodes?: string[];
  minimumChargeUsd?: number;
  minimumChargeVnd?: number;
  pricingTierHint?: string;
  calculationRuleVi?: string;
}

export interface ModeIncotermFeePack {
  id: string;
  mode: MasterTransportMode;
  incoterm: IncotermCode | 'ALL';
  labelVi: string;
  labelEn: string;
  descriptionVi: string;
  requiredCodes: string[];
  recommendedCodes: string[];
}

export interface CompletenessCheckResult {
  pack: ModeIncotermFeePack;
  requiredTotal: number;
  requiredPresent: number;
  missingRequiredFees: MasterLogisticsFeeItem[];
  missingRecommendedFees: MasterLogisticsFeeItem[];
  coveragePercent: number;
}

export interface DuplicateMatchResult {
  kind: 'EXACT' | 'EQUIVALENT';
  matchedCode: string;
  reasonVi: string;
}

export interface ResolvedOverrideResult {
  surcharge: SurchargeItem;
  matchScope: 'CARRIER_PORT' | 'CARRIER' | 'PORT' | 'DEFAULT';
  isExpired: boolean;
}

export type IncotermPayerResolution = 'SELLER' | 'BUYER' | 'SHARED';

export type SuggestionReasonType =
  | 'ROUTE_SECURITY'
  | 'CARGO_EQUIPMENT'
  | 'ESSENTIAL_PAIR'
  | 'REGULATORY_COMPLIANCE'
  | 'PORT_LOCAL';

export interface FeeSmartSuggestion {
  fee: MasterLogisticsFeeItem;
  reasonType: SuggestionReasonType;
  reasonVi: string;
  reasonEn: string;
  priority: 'HIGH' | 'MEDIUM' | 'LOW';
  payer: IncotermPayerResolution;
  alreadyInQuote: boolean;
  inCompanyCatalog: boolean;
}

export type MasterFeeTab =
  | 'ALL'
  | 'SMART_SUGGEST'
  | 'PACKS'
  | 'INCOTERM_MATRIX'
  | MasterFeeGroupId;

export type PayerFilter = 'ALL' | 'SELLER' | 'BUYER';
export type PassThroughFilter = 'ALL' | 'PASS_THROUGH' | 'SERVICE';

export interface FeeLibraryFilterState {
  search: string;
  tab: MasterFeeTab;
  transportMode: MasterTransportMode | 'ALL';
  location: ChargeLocation | 'ALL';
  payerFilter: PayerFilter;
  passThroughFilter: PassThroughFilter;
}

export const MASTER_TRANSPORT_MODE_OPTIONS: {
  id: MasterTransportMode;
  labelVi: string;
  shortLabel: string;
  formulaHintVi: string;
}[] = [
  { id: 'SEA_FCL', labelVi: 'Đường biển FCL', shortLabel: 'FCL', formulaHintVi: 'Theo số Container (20GP/40HC/40RF)' },
  { id: 'SEA_LCL', labelVi: 'Đường biển LCL', shortLabel: 'LCL', formulaHintVi: 'W/M = max(CBM, Tấn), tối thiểu 1 W/M' },
  { id: 'AIR', labelVi: 'Hàng không (Air)', shortLabel: 'Air', formulaHintVi: 'CW = max(GW, Thể tích cm/6000)' },
  { id: 'ROAD', labelVi: 'Đường bộ & Cửa khẩu', shortLabel: 'Road', formulaHintVi: 'Theo chuyến / xe / km / tấn' },
  { id: 'RAIL', labelVi: 'Đường sắt liên vận', shortLabel: 'Rail', formulaHintVi: 'Theo container / toa / vận đơn SMGS' },
  { id: 'EXPRESS', labelVi: 'Chuyển phát nhanh', shortLabel: 'Express', formulaHintVi: 'CW = max(GW, Thể tích cm/5000)' },
  { id: 'BREAKBULK', labelVi: 'Hàng rời & Dự án', shortLabel: 'Breakbulk', formulaHintVi: 'Theo FRT = max(CBM, MT) hoặc tấn hàng' },
  { id: 'MULTIMODAL', labelVi: 'Đa phương thức / Sea-Air', shortLabel: 'Multi', formulaHintVi: 'Kết hợp Through B/L nhiều chặng' },
  { id: 'WAREHOUSING', labelVi: 'Kho bãi & 3PL', shortLabel: '3PL', formulaHintVi: 'Theo Pallet·ngày, CBM·tháng hoặc đơn' },
  { id: 'CUSTOMS', labelVi: 'Hải quan & Chuyên ngành', shortLabel: 'Customs', formulaHintVi: 'Theo tờ khai, dòng HS hoặc chứng thư' },
];
