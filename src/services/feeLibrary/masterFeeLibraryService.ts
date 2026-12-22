import {
  IncotermCode,
  LineItem,
  QuoteData,
  SurchargeItem,
  SurchargeTransportMode,
  TransportMode,
} from '../../types/logistics';
import {
  CompletenessCheckResult,
  DuplicateMatchResult,
  FeeLibraryFilterState,
  FeeSmartSuggestion,
  IncotermPayerResolution,
  MasterFeeGroupMeta,
  MasterLogisticsFeeItem,
  MasterTransportMode,
  ModeIncotermFeePack,
  ResolvedOverrideResult,
} from '../../types/masterFeeLibrary';
import { MASTER_FEE_GROUPS, MASTER_LOGISTICS_FEE_LIBRARY } from '../../data/masterLogisticsFeeLibrary';
import { EXTENDED_FEE_GROUPS, EXTENDED_LOGISTICS_FEES } from '../../data/extendedTransportFees';
import { FEE_EQUIVALENT_GROUPS, MODE_INCOTERM_FEE_PACKS } from '../../data/modeIncotermFeePacks';
import { calculateLineItem } from '../../utils/formatters';

/**
 * Combined static reference catalog: 131 base fees + 84 extended multi-modal fees = 215 fees across 13 groups & 10 transport modes.
 */
export const ALL_MASTER_FEE_GROUPS: MasterFeeGroupMeta[] = [
  ...MASTER_FEE_GROUPS,
  ...EXTENDED_FEE_GROUPS,
];

export const ALL_MASTER_LOGISTICS_FEES: MasterLogisticsFeeItem[] = [
  ...MASTER_LOGISTICS_FEE_LIBRARY,
  ...EXTENDED_LOGISTICS_FEES,
];

export const ALL_MASTER_FEE_BY_CODE: Map<string, MasterLogisticsFeeItem> = new Map(
  ALL_MASTER_LOGISTICS_FEES.map((fee) => [fee.code.toUpperCase(), fee])
);

const EQUIVALENT_GROUP_BY_CODE: Map<string, { codes: Set<string>; noteVi: string }> = (() => {
  const map = new Map<string, { codes: Set<string>; noteVi: string }>();
  for (const grp of FEE_EQUIVALENT_GROUPS) {
    const codeSet = new Set(grp.codes.map((c) => c.toUpperCase()));
    for (const c of codeSet) {
      map.set(c, { codes: codeSet, noteVi: grp.noteVi });
    }
  }
  return map;
})();

/**
 * Normalize Vietnamese text for instant diacritic-insensitive search (0ms client-side).
 */
export function stripVietnameseDiacritics(input: string): string {
  if (!input) return '';
  return input
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/đ/g, 'd')
    .replace(/Đ/g, 'D')
    .toLowerCase()
    .trim();
}

/**
 * Check if a date-bounded override is expired relative to today (YYYY-MM-DD).
 */
export function isOverrideExpired(effectiveTo?: string): boolean {
  if (!effectiveTo) return false;
  const today = new Date().toISOString().slice(0, 10);
  return effectiveTo < today;
}

/**
 * Build fast code lookup map from company's saved Firestore surcharges (default/most recent per code).
 */
export function buildCompanySurchargeMap(companySurcharges: SurchargeItem[]): Map<string, SurchargeItem> {
  const map = new Map<string, SurchargeItem>();
  for (const s of companySurcharges) {
    if (!s.code) continue;
    const key = s.code.trim().toUpperCase();
    // Prefer default (non-carrier/non-port) override in simple map, else keep first
    const existing = map.get(key);
    if (!existing || (existing.carrier && !s.carrier && !s.portCode)) {
      map.set(key, s);
    }
  }
  return map;
}

/**
 * Find ALL company overrides matching a given fee code (including carrier/port variants).
 */
export function getAllOverridesForFee(
  feeCode: string,
  companySurcharges: SurchargeItem[]
): SurchargeItem[] {
  const target = feeCode.trim().toUpperCase();
  return companySurcharges.filter(
    (s) =>
      (s.sourceMasterCode && s.sourceMasterCode.trim().toUpperCase() === target) ||
      (s.code && s.code.trim().toUpperCase() === target)
  );
}

/**
 * Resolve the most specific company override for a fee against active quote's carrier & port context.
 * Priority: CARRIER+PORT > CARRIER > PORT > DEFAULT. Prefers non-expired rates.
 */
export function resolveBestCompanyOverride(
  feeCode: string,
  companySurcharges: SurchargeItem[],
  carrier?: string,
  portHint?: string
): ResolvedOverrideResult | undefined {
  const candidates = getAllOverridesForFee(feeCode, companySurcharges);
  if (candidates.length === 0) return undefined;

  const carrierNorm = stripVietnameseDiacritics(carrier || '');
  const portNorm = stripVietnameseDiacritics(portHint || '');

  let bestScore = -1;
  let bestResult: ResolvedOverrideResult | undefined;

  for (const s of candidates) {
    const sc = stripVietnameseDiacritics(s.carrier || '');
    const sp = stripVietnameseDiacritics(s.portCode || '');
    const matchesCarrier = Boolean(sc && carrierNorm && (carrierNorm.includes(sc) || sc.includes(carrierNorm)));
    const matchesPort = Boolean(sp && portNorm && (portNorm.includes(sp) || sp.includes(portNorm)));
    const expired = isOverrideExpired(s.effectiveTo);

    // If override explicitly requires a carrier or port that doesn't match active quote, skip as specific override
    if (sc && !matchesCarrier && carrierNorm) continue;
    if (sp && !matchesPort && portNorm) continue;

    let matchScope: ResolvedOverrideResult['matchScope'] = 'DEFAULT';
    let score = 10;

    if (matchesCarrier && matchesPort) {
      matchScope = 'CARRIER_PORT';
      score = 100;
    } else if (matchesCarrier) {
      matchScope = 'CARRIER';
      score = 70;
    } else if (matchesPort) {
      matchScope = 'PORT';
      score = 50;
    } else if (sc || sp) {
      // Has scoping but quote doesn't specify carrier/port -> lower priority than generic default
      score = 5;
    }

    if (!expired) score += 1000;

    if (score > bestScore) {
      bestScore = score;
      bestResult = { surcharge: s, matchScope, isExpired: expired };
    }
  }

  return bestResult;
}

/**
 * Detect exact or semantically equivalent fee codes already present in the active quotation
 * to prevent accidental double-charging (e.g. THC + O-THC, MYC + FSC, ENS + ICS2).
 */
export function detectDuplicateOrEquivalent(
  fee: MasterLogisticsFeeItem,
  existingQuoteCodes: Set<string>
): DuplicateMatchResult | null {
  const upper = fee.code.trim().toUpperCase();
  if (existingQuoteCodes.has(upper)) {
    return {
      kind: 'EXACT',
      matchedCode: upper,
      reasonVi: `Mã [${upper}] đã có sẵn trong báo giá.`,
    };
  }

  // Check explicit equivalentCodes on fee
  if (fee.equivalentCodes?.length) {
    for (const eq of fee.equivalentCodes) {
      const eqUpper = eq.trim().toUpperCase();
      if (existingQuoteCodes.has(eqUpper)) {
        return {
          kind: 'EQUIVALENT',
          matchedCode: eqUpper,
          reasonVi: `Tương đương mã [${eqUpper}] đang có trong báo giá — kiểm tra tránh tính trùng.`,
        };
      }
    }
  }

  // Check global equivalent groups
  const grp = EQUIVALENT_GROUP_BY_CODE.get(upper);
  if (grp) {
    for (const otherCode of grp.codes) {
      if (otherCode !== upper && existingQuoteCodes.has(otherCode)) {
        return {
          kind: 'EQUIVALENT',
          matchedCode: otherCode,
          reasonVi: `Trùng nhóm với [${otherCode}] đã có. ${grp.noteVi}`,
        };
      }
    }
  }

  return null;
}

/**
 * Map QuoteData.shipment.mode (TransportMode) to MasterTransportMode.
 */
export function mapQuoteModeToMasterMode(mode?: TransportMode): MasterTransportMode {
  switch (mode) {
    case 'SEA_LCL':
      return 'SEA_LCL';
    case 'AIR_FREIGHT':
      return 'AIR';
    case 'INLAND_TRUCKING':
      return 'ROAD';
    case 'CUSTOMS_CLEARANCE':
      return 'CUSTOMS';
    case 'WAREHOUSING':
      return 'WAREHOUSING';
    case 'MULTIMODAL':
      return 'MULTIMODAL';
    case 'SEA_FCL':
    default:
      return 'SEA_FCL';
  }
}

/**
 * Find the best matching Mode×Incoterm fee pack for the active quote.
 */
export function findBestPackForQuote(quote: QuoteData): ModeIncotermFeePack {
  const masterMode = mapQuoteModeToMasterMode(quote.shipment?.mode);
  const incoterm = quote.terms?.incoterm || 'FOB';

  const exact = MODE_INCOTERM_FEE_PACKS.find(
    (p) => p.mode === masterMode && p.incoterm === incoterm
  );
  if (exact) return exact;

  const sameMode = MODE_INCOTERM_FEE_PACKS.find((p) => p.mode === masterMode);
  if (sameMode) return sameMode;

  return MODE_INCOTERM_FEE_PACKS[0];
}

/**
 * Evaluate how complete the active quote is compared to a standard Mode×Incoterm pack.
 */
export function evaluatePackCompleteness(
  pack: ModeIncotermFeePack,
  existingQuoteCodes: Set<string>
): CompletenessCheckResult {
  const isCodeCovered = (code: string): boolean => {
    const fee = ALL_MASTER_FEE_BY_CODE.get(code.toUpperCase());
    if (!fee) return existingQuoteCodes.has(code.toUpperCase());
    return detectDuplicateOrEquivalent(fee, existingQuoteCodes) !== null;
  };

  const requiredFees = pack.requiredCodes
    .map((c) => ALL_MASTER_FEE_BY_CODE.get(c.toUpperCase()))
    .filter((f): f is MasterLogisticsFeeItem => Boolean(f));

  const recommendedFees = pack.recommendedCodes
    .map((c) => ALL_MASTER_FEE_BY_CODE.get(c.toUpperCase()))
    .filter((f): f is MasterLogisticsFeeItem => Boolean(f));

  const missingRequiredFees = requiredFees.filter((f) => !isCodeCovered(f.code));
  const missingRecommendedFees = recommendedFees.filter((f) => !isCodeCovered(f.code));

  const requiredTotal = requiredFees.length;
  const requiredPresent = requiredTotal - missingRequiredFees.length;
  const coveragePercent =
    requiredTotal > 0 ? Math.round((requiredPresent / requiredTotal) * 100) : 100;

  return {
    pack,
    requiredTotal,
    requiredPresent,
    missingRequiredFees,
    missingRecommendedFees,
    coveragePercent,
  };
}

/**
 * Resolve who pays a fee under the selected Incoterms 2020 rule.
 */
export function resolveIncotermPayer(
  fee: MasterLogisticsFeeItem,
  incoterm?: IncotermCode
): IncotermPayerResolution {
  const active: IncotermCode = incoterm || 'FOB';
  const sellerPays = fee.sellerPaysOn.includes(active);
  const buyerPays = fee.buyerPaysOn.includes(active);
  if (sellerPays && buyerPays) return 'SHARED';
  if (sellerPays) return 'SELLER';
  if (buyerPays) return 'BUYER';
  if (fee.location === 'POL') return active === 'EXW' ? 'BUYER' : 'SELLER';
  if (fee.location === 'POD') return ['DAP', 'DPU', 'DDP'].includes(active) ? 'SELLER' : 'BUYER';
  return ['EXW', 'FCA', 'FOB'].includes(active) ? 'BUYER' : 'SELLER';
}

/**
 * Filter master library synchronously with Vietnamese diacritic-insensitive matching.
 */
export function filterMasterFees(
  fees: MasterLogisticsFeeItem[],
  filters: FeeLibraryFilterState,
  activeIncoterm?: IncotermCode
): MasterLogisticsFeeItem[] {
  const query = stripVietnameseDiacritics(filters.search);

  return fees.filter((fee) => {
    if (
      filters.tab !== 'ALL' &&
      filters.tab !== 'SMART_SUGGEST' &&
      filters.tab !== 'PACKS' &&
      filters.tab !== 'INCOTERM_MATRIX' &&
      fee.group !== filters.tab
    ) {
      return false;
    }

    if (
      filters.transportMode !== 'ALL' &&
      !fee.transportModes.includes(filters.transportMode)
    ) {
      return false;
    }

    if (filters.location !== 'ALL' && fee.location !== filters.location) {
      return false;
    }

    if (filters.payerFilter !== 'ALL') {
      const payer = resolveIncotermPayer(fee, activeIncoterm);
      if (payer !== filters.payerFilter && payer !== 'SHARED') {
        return false;
      }
    }

    if (filters.passThroughFilter === 'PASS_THROUGH' && !fee.isPassThrough) {
      return false;
    }
    if (filters.passThroughFilter === 'SERVICE' && fee.isPassThrough) {
      return false;
    }

    if (query) {
      const haystack = stripVietnameseDiacritics(
        [
          fee.code,
          fee.nameVi,
          fee.nameEn,
          fee.descriptionVi,
          fee.descriptionEn,
          fee.keywords.join(' '),
          (fee.equivalentCodes || []).join(' '),
        ].join(' ')
      );
      return haystack.includes(query);
    }

    return true;
  });
}

// Route keyword detectors
const US_ROUTE_TOKENS = ['us', 'usa', 'lax', 'los angeles', 'long beach', 'nyc', 'new york', 'savannah', 'houston', 'oakland', 'seattle', 'chicago', 'miami', 'tacoma', 'charleston', 'norfolk', 'my', 'hoa ky'];
const EU_ROUTE_TOKENS = ['eu', 'rotterdam', 'hamburg', 'antwerp', 'felixstowe', 'le havre', 'genoa', 'valencia', 'barcelona', 'piraeus', 'fos', 'gdansk', 'bremerhaven', 'chau au', 'europe', 'germany', 'netherlands', 'france', 'italy', 'spain', 'uk'];
const JP_ROUTE_TOKENS = ['jp', 'japan', 'tokyo', 'yokohama', 'osaka', 'kobe', 'nagoya', 'hakata', 'nhat'];
const CA_ROUTE_TOKENS = ['ca', 'canada', 'vancouver', 'prince rupert', 'montreal', 'toronto'];
const CN_ROUTE_TOKENS = ['cn', 'china', 'shanghai', 'ningbo', 'shenzhen', 'yantian', 'qingdao', 'xiamen', 'guangzhou', 'shekou', 'tianjin', 'trung quoc'];
const KR_ROUTE_TOKENS = ['kr', 'korea', 'busan', 'incheon', 'gwangyang', 'han quoc'];
const HP_TOKENS = ['hai phong', 'haiphong', 'hph', 'vnhph', 'lach huyen', 'dinh vu'];
const HCM_TOKENS = ['ho chi minh', 'hcm', 'cat lai', 'cats lai', 'vnsgn', 'sai gon', 'saigon', 'vict', 'sp-itc', 'spitc', 'hiep phuoc', 'cai mep'];

function matchesAnyToken(text: string, tokens: string[]): boolean {
  const padded = ` ${text} `;
  return tokens.some((tok) => {
    if (tok.length <= 2) {
      return new RegExp(`\\b${tok}\\b`, 'i').test(text);
    }
    return padded.includes(tok);
  });
}

/**
 * Contextual Smart Auto-Suggest Engine inspecting the active QuoteData across ALL 215 fees.
 */
export function analyzeContextualFeeSuggestions(
  quote: QuoteData,
  companySurcharges: SurchargeItem[]
): FeeSmartSuggestion[] {
  const suggestionsMap = new Map<string, FeeSmartSuggestion>();
  const companyMap = buildCompanySurchargeMap(companySurcharges);
  const existingCodes = new Set(
    (quote.items || []).map((i) => (i.code || '').trim().toUpperCase())
  );

  const mode = quote.shipment?.mode || 'SEA_FCL';
  const incoterm = quote.terms?.incoterm || 'FOB';
  const polNorm = stripVietnameseDiacritics(quote.shipment?.pol || '');
  const podNorm = stripVietnameseDiacritics(quote.shipment?.pod || '');
  const routeNorm = `${polNorm} ${podNorm}`;
  const cargoNorm = stripVietnameseDiacritics(
    `${quote.shipment?.commodity || ''} ${quote.shipment?.containerType || ''}`
  );

  const addSuggestion = (
    fee: MasterLogisticsFeeItem,
    reasonType: FeeSmartSuggestion['reasonType'],
    reasonVi: string,
    reasonEn: string,
    priority: FeeSmartSuggestion['priority']
  ) => {
    const existing = suggestionsMap.get(fee.id);
    if (existing) {
      if (priority === 'HIGH' && existing.priority !== 'HIGH') {
        existing.priority = 'HIGH';
      }
      return;
    }
    suggestionsMap.set(fee.id, {
      fee,
      reasonType,
      reasonVi,
      reasonEn,
      priority,
      payer: resolveIncotermPayer(fee, incoterm),
      alreadyInQuote: detectDuplicateOrEquivalent(fee, existingCodes) !== null,
      inCompanyCatalog: companyMap.has(fee.code.toUpperCase()),
    });
  };

  const detectedRoutes: { flag: 'US' | 'EU' | 'JP' | 'CA' | 'CN' | 'KR' | 'VN_HP' | 'VN_HCM'; matched: boolean; labelVi: string; labelEn: string }[] = [
    { flag: 'US', matched: matchesAnyToken(podNorm, US_ROUTE_TOKENS) || matchesAnyToken(polNorm, US_ROUTE_TOKENS), labelVi: 'tuyến Hoa Kỳ (US)', labelEn: 'US lane' },
    { flag: 'EU', matched: matchesAnyToken(podNorm, EU_ROUTE_TOKENS) || matchesAnyToken(polNorm, EU_ROUTE_TOKENS), labelVi: 'tuyến Châu Âu (EU)', labelEn: 'EU lane' },
    { flag: 'JP', matched: matchesAnyToken(podNorm, JP_ROUTE_TOKENS) || matchesAnyToken(polNorm, JP_ROUTE_TOKENS), labelVi: 'tuyến Nhật Bản (JP)', labelEn: 'Japan lane' },
    { flag: 'CA', matched: matchesAnyToken(podNorm, CA_ROUTE_TOKENS), labelVi: 'tuyến Canada', labelEn: 'Canada lane' },
    { flag: 'CN', matched: matchesAnyToken(routeNorm, CN_ROUTE_TOKENS), labelVi: 'tuyến Trung Quốc', labelEn: 'China lane' },
    { flag: 'KR', matched: matchesAnyToken(routeNorm, KR_ROUTE_TOKENS), labelVi: 'tuyến Hàn Quốc', labelEn: 'Korea lane' },
    { flag: 'VN_HP', matched: matchesAnyToken(routeNorm, HP_TOKENS), labelVi: 'cảng Hải Phòng', labelEn: 'Hai Phong port' },
    { flag: 'VN_HCM', matched: matchesAnyToken(routeNorm, HCM_TOKENS), labelVi: 'cảng TP.HCM / Cát Lái', labelEn: 'HCMC port' },
  ];

  for (const fee of ALL_MASTER_LOGISTICS_FEES) {
    if (fee.routeTriggers?.length) {
      for (const r of detectedRoutes) {
        if (r.matched && fee.routeTriggers.includes(r.flag)) {
          const isPortLocal = r.flag === 'VN_HP' || r.flag === 'VN_HCM';
          addSuggestion(
            fee,
            isPortLocal ? 'PORT_LOCAL' : 'ROUTE_SECURITY',
            isPortLocal
              ? `Hàng đi/đến ${r.labelVi} — cần rà soát phí hạ tầng địa phương.`
              : `Phát hiện ${r.labelVi} — khuyến nghị bổ sung theo quy định khai báo/tuyến.`,
            isPortLocal
              ? `Shipment routes via ${r.labelEn} — check mandatory local infrastructure fee.`
              : `Detected ${r.labelEn} — recommended regulatory/route surcharge.`,
            isPortLocal || ['AMS', 'ISF', 'ENS', 'ICS2', 'AFR', 'EU_ETS'].includes(fee.code)
              ? 'HIGH'
              : 'MEDIUM'
          );
        }
      }
    }

    if (fee.cargoTriggerKeywords?.length && cargoNorm) {
      const matchedKw = fee.cargoTriggerKeywords.find((kw) =>
        cargoNorm.includes(stripVietnameseDiacritics(kw))
      );
      if (matchedKw) {
        addSuggestion(
          fee,
          'CARGO_EQUIPMENT',
          `Phù hợp đặc tính hàng/cont ("${quote.shipment?.commodity || quote.shipment?.containerType}")`,
          `Matched cargo/equipment keyword "${matchedKw}".`,
          ['PLUGIN', 'PTI', 'FUMIGATION', 'DG_SURCHARGE', 'MSDS_FEE', 'DGC', 'OOG_SURCHARGE', 'EXP_LI_BATT'].includes(fee.code)
            ? 'HIGH'
            : 'MEDIUM'
        );
      }
    }

    if (fee.mandatoryForModes?.includes(mode as any)) {
      const isBaseFreight = fee.group === 'FREIGHT';
      const hasFreightLine = (quote.items || []).some((i) => i.category === 'FREIGHT');
      if (isBaseFreight && hasFreightLine) continue;

      if (mode === 'SEA_FCL' && fee.code === 'OF_40HC' && quote.shipment?.containerType?.includes('20')) {
        continue;
      }
      if (mode === 'SEA_FCL' && fee.code === 'OF_20GP' && !quote.shipment?.containerType?.includes('20')) {
        continue;
      }

      addSuggestion(
        fee,
        'ESSENTIAL_PAIR',
        `Hạng mục cốt lõi của phương thức ${mode.replace('_', ' ')} (${incoterm})`,
        `Core checklist item for ${mode.replace('_', ' ')} (${incoterm}).`,
        'HIGH'
      );
    }
  }

  // Also include missing required items from the matching Mode×Incoterm pack
  const bestPack = findBestPackForQuote(quote);
  const check = evaluatePackCompleteness(bestPack, existingCodes);
  for (const fee of check.missingRequiredFees) {
    addSuggestion(
      fee,
      'ESSENTIAL_PAIR',
      `Thiếu trong gói chuẩn ${bestPack.labelVi}`,
      `Missing from standard pack ${bestPack.labelEn}`,
      'HIGH'
    );
  }

  const priorityOrder = { HIGH: 0, MEDIUM: 1, LOW: 2 };
  const groupOrder = new Map(ALL_MASTER_FEE_GROUPS.map((g, idx) => [g.id, idx]));

  return Array.from(suggestionsMap.values()).sort((a, b) => {
    if (a.alreadyInQuote !== b.alreadyInQuote) return a.alreadyInQuote ? 1 : -1;
    if (priorityOrder[a.priority] !== priorityOrder[b.priority]) {
      return priorityOrder[a.priority] - priorityOrder[b.priority];
    }
    return (groupOrder.get(a.fee.group) ?? 99) - (groupOrder.get(b.fee.group) ?? 99);
  });
}

function mapMasterModeToSurchargeMode(mode?: string): SurchargeTransportMode {
  switch (mode) {
    case 'SEA_FCL':
    case 'SEA_LCL':
    case 'AIR':
    case 'ROAD':
    case 'CUSTOMS':
    case 'ALL':
      return mode;
    case 'RAIL':
    case 'BREAKBULK':
    case 'MULTIMODAL':
    case 'WAREHOUSING':
      return 'ALL';
    case 'EXPRESS':
      return 'AIR';
    default:
      return 'ALL';
  }
}

export interface ConvertToSurchargeOptions {
  existingId?: string;
  currency?: 'USD' | 'VND';
  priceUsd?: number;
  priceVnd?: number;
  vatRate?: number;
  carrier?: string;
  portCode?: string;
  effectiveFrom?: string;
  effectiveTo?: string;
  notes?: string;
}

/**
 * Convert a Master Logistics Fee into a Firestore-safe SurchargeItem (zero undefined keys).
 */
export function convertMasterFeeToSurchargeItem(
  fee: MasterLogisticsFeeItem,
  options: ConvertToSurchargeOptions = {}
): SurchargeItem {
  const primaryMode = mapMasterModeToSurchargeMode(fee.transportModes[0]);
  const safeIdSuffix = [
    fee.code.toLowerCase().replace(/[^a-z0-9]/g, '-'),
    options.carrier ? options.carrier.toLowerCase().replace(/[^a-z0-9]/g, '').slice(0, 10) : '',
    options.portCode ? options.portCode.toLowerCase().replace(/[^a-z0-9]/g, '').slice(0, 8) : '',
  ]
    .filter(Boolean)
    .join('-');

  const item: SurchargeItem = {
    id: options.existingId || `sur-${safeIdSuffix}-${Date.now()}`,
    code: fee.code.toUpperCase().trim(),
    name: `${fee.nameVi} (${fee.nameEn})`,
    category: fee.category,
    transportMode: fee.transportModes.length > 2 ? 'ALL' : primaryMode,
    location: fee.location,
    unit: fee.unit,
    priceUsd: options.priceUsd !== undefined ? Number(options.priceUsd) || 0 : fee.benchmarkUsd,
    priceVnd: options.priceVnd !== undefined ? Number(options.priceVnd) || 0 : fee.benchmarkVnd,
    vatRate: options.vatRate !== undefined ? Number(options.vatRate) : fee.vatRate,
    currency: options.currency || fee.defaultCurrency,
    sourceMasterCode: fee.code.toUpperCase().trim(),
  };

  if (options.carrier?.trim()) item.carrier = options.carrier.trim();
  if (options.portCode?.trim()) item.portCode = options.portCode.trim().toUpperCase();
  if (options.effectiveFrom?.trim()) item.effectiveFrom = options.effectiveFrom.trim();
  if (options.effectiveTo?.trim()) item.effectiveTo = options.effectiveTo.trim();
  if (options.notes?.trim()) item.notes = options.notes.trim();

  return item;
}

/**
 * Compute mode-aware standard quantity (W/M, CW/6000, CW/5000, Cont, Trip).
 */
export function computeSmartQuantity(fee: MasterLogisticsFeeItem, quote: QuoteData): number {
  const qty = Number(quote.shipment?.quantity) || 1;
  const gw = Number(quote.shipment?.grossWeightKg) || 0;
  const cbm = Number(quote.shipment?.volumeCbm) || 0;
  const cw = Number(quote.shipment?.chargeableWeight) || 0;

  if (fee.basis === 'PER_CONTAINER' || fee.basis === 'PER_TRIP' || fee.basis === 'PER_TRUCK') {
    return Math.max(1, qty);
  }
  if (fee.basis === 'PER_WM') {
    // Ocean LCL & Breakbulk W/M = max(CBM, Metric Ton), min 1 W/M
    const wm = Math.max(cbm, gw / 1000);
    return Math.max(1, Math.round(wm * 100) / 100);
  }
  if (fee.basis === 'PER_CBM') {
    return Math.max(1, Math.round((cbm || 1) * 100) / 100);
  }
  if (fee.basis === 'PER_CHARGEABLE_KG') {
    // Express uses /5000 (1 CBM = 200 kg); Air/Sea-Air uses /6000 (1 CBM = 166.67 kg)
    const isExpress = fee.transportModes.includes('EXPRESS') && fee.group === 'EXPRESS_COURIER';
    const volWeight = isExpress ? cbm * 200 : cbm * 166.67;
    const computedCw = Math.max(cw, gw, volWeight);
    return Math.max(isExpress ? 0.5 : 1, Math.round(computedCw * 10) / 10);
  }
  if (fee.basis === 'PER_KG') {
    return Math.max(1, gw || cw || 1);
  }
  return 1;
}

/**
 * Convert a Master Logistics Fee into a calculated Quote LineItem.
 * Prioritizes the best matching active company override (Carrier+Port > Carrier > Port > Default).
 */
export function convertMasterFeeToLineItem(
  fee: MasterLogisticsFeeItem,
  quote: QuoteData,
  companyOverride?: SurchargeItem,
  overrideScope?: ResolvedOverrideResult['matchScope']
): LineItem {
  const currency = companyOverride?.currency || fee.defaultCurrency;
  const sellPrice = companyOverride
    ? currency === 'USD'
      ? companyOverride.priceUsd
      : companyOverride.priceVnd
    : currency === 'USD'
    ? fee.benchmarkUsd
    : fee.benchmarkVnd;

  const costPrice = fee.isPassThrough
    ? sellPrice
    : Math.round(sellPrice * 0.82 * 100) / 100;

  const quantity = computeSmartQuantity(fee, quote);

  const noteParts: string[] = [];
  if (fee.isPassThrough) noteParts.push('Chi hộ / Thu hộ');
  if (companyOverride) {
    if (overrideScope === 'CARRIER_PORT') {
      noteParts.push(`Giá nội bộ (${companyOverride.carrier} · ${companyOverride.portCode})`);
    } else if (overrideScope === 'CARRIER' && companyOverride.carrier) {
      noteParts.push(`Giá nội bộ hãng ${companyOverride.carrier}`);
    } else if (overrideScope === 'PORT' && companyOverride.portCode) {
      noteParts.push(`Giá nội bộ cảng ${companyOverride.portCode}`);
    } else {
      noteParts.push('Đơn giá nội bộ công ty');
    }
  } else if (fee.benchmarkRangeText) {
    noteParts.push(`Tham khảo: ${fee.benchmarkRangeText}`);
  }
  if (fee.calculationRuleVi) noteParts.push(fee.calculationRuleVi);

  const rawItem: LineItem = {
    id: `item-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
    category: companyOverride?.category || fee.category,
    location: companyOverride?.location || fee.location,
    code: fee.code,
    description: `${fee.nameVi} (${fee.nameEn})`,
    basis: fee.basis,
    quantity,
    unit: companyOverride?.unit || fee.unit,
    unitPrice: sellPrice,
    costPrice,
    currency,
    vatRate: companyOverride?.vatRate ?? fee.vatRate,
    amountUsd: 0,
    amountVnd: 0,
    minimumAmount: currency === 'USD' ? fee.minimumChargeUsd : fee.minimumChargeVnd,
    carrier: companyOverride?.carrier || undefined,
    note: noteParts.join(' · '),
  };

  return calculateLineItem(rawItem, quote.exchangeRate, quote.shipment);
}

/**
 * Dynamic xlsx export (zero impact on main bundle size) covering all filtered fees & overrides.
 */
export async function exportMasterFeeLibraryExcel(
  fees: MasterLogisticsFeeItem[],
  companySurcharges: SurchargeItem[],
  activeIncoterm: IncotermCode = 'FOB',
  carrierHint?: string,
  portHint?: string
): Promise<void> {
  const XLSX = await import('xlsx');
  const groupLabelMap = new Map(ALL_MASTER_FEE_GROUPS.map((g) => [g.id, g.labelVi]));

  const rows = fees.map((fee, idx) => {
    const resolved = resolveBestCompanyOverride(fee.code, companySurcharges, carrierHint, portHint);
    const custom = resolved?.surcharge;
    const payer = resolveIncotermPayer(fee, activeIncoterm);
    const payerLabel =
      payer === 'SELLER' ? 'Người bán (Seller)' : payer === 'BUYER' ? 'Người mua (Buyer)' : 'Thỏa thuận';

    return {
      STT: idx + 1,
      'Mã phí': fee.code,
      'Tên tiếng Việt': fee.nameVi,
      'English Name': fee.nameEn,
      'Nhóm phí': groupLabelMap.get(fee.group) || fee.group,
      'Chặng': fee.location,
      'Phương thức': fee.transportModes.join(', '),
      'Đơn vị tính': fee.unit,
      'Tiền tệ': custom?.currency || fee.defaultCurrency,
      'Giá USD': custom ? custom.priceUsd : fee.benchmarkUsd,
      'Giá VND': custom ? custom.priceVnd : fee.benchmarkVnd,
      'Khoảng giá thị trường': fee.benchmarkRangeText,
      'Hãng / Cảng override': custom ? [custom.carrier, custom.portCode].filter(Boolean).join(' · ') || 'Chung' : 'Chuẩn thị trường',
      'Hiệu lực đến': custom?.effectiveTo || '—',
      'Thuế VAT (%)': custom?.vatRate ?? fee.vatRate,
      'Thu/Chi hộ': fee.isPassThrough ? 'Có (Pass-through)' : 'Dịch vụ',
      [`Bên chịu (${activeIncoterm})`]: payerLabel,
      'Công thức / Quy tắc': fee.calculationRuleVi || fee.pricingTierHint || '',
      'Ghi chú VAT': fee.vatGuidanceVi,
      'Mô tả nghiệp vụ': fee.descriptionVi,
    };
  });

  const ws = XLSX.utils.json_to_sheet(rows);
  ws['!cols'] = [
    { wch: 5 },
    { wch: 16 },
    { wch: 40 },
    { wch: 36 },
    { wch: 30 },
    { wch: 10 },
    { wch: 24 },
    { wch: 15 },
    { wch: 9 },
    { wch: 13 },
    { wch: 15 },
    { wch: 32 },
    { wch: 22 },
    { wch: 13 },
    { wch: 12 },
    { wch: 18 },
    { wch: 20 },
    { wch: 34 },
    { wch: 40 },
    { wch: 48 },
  ];

  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, ws, 'MasterFeeLibrary');
  const today = new Date().toISOString().slice(0, 10);
  XLSX.writeFile(wb, `Thu-Vien-Phi-Logistics-Quoc-Te-${today}.xlsx`);
}
