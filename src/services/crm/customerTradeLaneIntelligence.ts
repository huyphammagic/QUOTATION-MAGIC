import { CustomerInfo, CustomerRecord, QuoteData, TransportMode } from '../../types/logistics';
import { RateMasterItem } from '../../types/masterRate';
import {
  CustomerTradeLane,
  CustomerTradeLaneDraft,
  CustomerTradeLaneItem,
} from '../../types/customerTradeLane';
import { computeLaneEstimate, CustomerTradeLaneService } from './customerTradeLaneService';

export const LANE_STALE_DAYS = 30;
export const LANE_VERY_STALE_DAYS = 60;

export interface LaneFreshnessInfo {
  daysSinceUpdate: number;
  isStale: boolean;
  isVeryStale: boolean;
  status: 'FRESH' | 'STALE' | 'VERY_STALE';
  labelVi: string;
}

export interface SuggestedTradeLaneFromHistory {
  key: string;
  pol: string;
  pod: string;
  serviceMode: TransportMode;
  containerType: string;
  quoteCount: number;
  lastQuotedDate: string;
  lastQuoteNumber: string;
  latestTotalUsd: number;
  avgTotalUsd: number;
  draft: CustomerTradeLaneDraft;
}

export interface LaneRateMatchResult {
  laneId: string;
  matchedRate: RateMasterItem;
  freightItemIndex: number;
  oldFreightCost: number;
  oldFreightSell: number;
  newFreightCost: number;
  newFreightSell: number;
  recommendedSell: number;
  currency: 'USD' | 'VND';
  costDelta: number;
  preservedMarkupPercent: number | null;
  hasPriceChange: boolean;
  effectiveTo?: string;
}

function normalizeText(value?: string): string {
  return (value || '')
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-z0-9]+/g, ' ')
    .trim();
}

function portsLikelyMatch(lanePort?: string, ratePort?: string, rateCode?: string): boolean {
  const lp = normalizeText(lanePort);
  if (!lp) return false;
  const rp = normalizeText(ratePort);
  const rc = normalizeText(rateCode);
  if (rc && (lp === rc || lp.includes(rc))) return true;
  if (!rp) return false;
  if (lp === rp || lp.includes(rp) || rp.includes(lp)) return true;

  // Match first meaningful token (e.g. "cat lai port" vs "cat lai, tp hcm")
  const lpMain = lp.split(' ').slice(0, 2).join(' ');
  const rpMain = rp.split(' ').slice(0, 2).join(' ');
  if (lpMain.length >= 4 && rp.includes(lpMain)) return true;
  if (rpMain.length >= 4 && lp.includes(rpMain)) return true;
  return false;
}

function quoteBelongsToCustomer(
  quote: QuoteData,
  ref: Partial<Pick<CustomerRecord | CustomerInfo, 'id' | 'code' | 'taxId' | 'companyName' | 'customerName'>>
): boolean {
  const qc = quote.customer;
  if (!qc) return false;
  if (ref.id && qc.id && ref.id === qc.id) return true;
  if (ref.code && qc.code && ref.code.trim().toLowerCase() === qc.code.trim().toLowerCase()) {
    return true;
  }
  if (ref.taxId && qc.taxId && ref.taxId.replace(/\D/g, '') && ref.taxId.replace(/\D/g, '') === qc.taxId.replace(/\D/g, '')) {
    return true;
  }
  const refName = normalizeText(ref.companyName || ref.customerName);
  const qName = normalizeText(qc.companyName || qc.customerName);
  if (refName && qName && refName === qName) return true;
  return false;
}

/**
 * Evaluates whether a saved customer trade lane's pricing is fresh or stale (> 30 days)
 */
export function evaluateLaneFreshness(
  lane: Pick<CustomerTradeLane, 'updatedAt' | 'createdAt'>,
  nowMs = Date.now()
): LaneFreshnessInfo {
  const rawDate = lane.updatedAt || lane.createdAt;
  const parsed = rawDate ? Date.parse(rawDate) : NaN;
  if (!Number.isFinite(parsed)) {
    return {
      daysSinceUpdate: 0,
      isStale: false,
      isVeryStale: false,
      status: 'FRESH',
      labelVi: 'Mới lưu',
    };
  }

  const days = Math.max(0, Math.floor((nowMs - parsed) / 86400000));
  if (days >= LANE_VERY_STALE_DAYS) {
    return {
      daysSinceUpdate: days,
      isStale: true,
      isVeryStale: true,
      status: 'VERY_STALE',
      labelVi: `Giá cũ ${days} ngày`,
    };
  }
  if (days >= LANE_STALE_DAYS) {
    return {
      daysSinceUpdate: days,
      isStale: true,
      isVeryStale: false,
      status: 'STALE',
      labelVi: `Giá cũ ${days} ngày`,
    };
  }
  if (days === 0) {
    return {
      daysSinceUpdate: 0,
      isStale: false,
      isVeryStale: false,
      status: 'FRESH',
      labelVi: 'Cập nhật hôm nay',
    };
  }
  return {
    daysSinceUpdate: days,
    isStale: false,
    isVeryStale: false,
    status: 'FRESH',
    labelVi: `Cập nhật ${days} ngày trước`,
  };
}

/**
 * Detects repeated POL-POD routes (>= minCount quotes) from a customer's quote history
 * that have NOT yet been saved as a CustomerTradeLane.
 */
export function detectSuggestedLanesFromHistory(
  customer: Partial<CustomerRecord> | null | undefined,
  quotes: QuoteData[],
  existingLanes: CustomerTradeLane[],
  minCount = 2,
  exchangeRate = 25400
): SuggestedTradeLaneFromHistory[] {
  if (!customer || !Array.isArray(quotes) || quotes.length === 0) return [];
  if (!customer.id && !customer.code && !customer.taxId && !customer.companyName && !customer.customerName) {
    return [];
  }

  // Build normalized lookup set of already-saved lanes (POL|POD|MODE)
  const existingKeys = new Set<string>();
  for (const lane of existingLanes) {
    existingKeys.add(
      `${normalizeText(lane.pol)}|${normalizeText(lane.pod)}|${lane.serviceMode || ''}`
    );
  }

  const buckets = new Map<string, QuoteData[]>();
  for (const q of quotes) {
    if (!q || !quoteBelongsToCustomer(q, customer)) continue;
    const pol = normalizeText(q.shipment?.pol);
    const pod = normalizeText(q.shipment?.pod);
    if (!pol || !pod) continue;
    const mode = q.shipment?.mode || 'SEA_FCL';
    const baseKey = `${pol}|${pod}|${mode}`;
    if (existingKeys.has(baseKey)) continue;

    const existing = buckets.get(baseKey);
    if (existing) {
      existing.push(q);
    } else {
      buckets.set(baseKey, [q]);
    }
  }

  const suggestions: SuggestedTradeLaneFromHistory[] = [];
  buckets.forEach((group, key) => {
    if (group.length < minCount) return;

    const sorted = [...group].sort((a, b) => {
      const da = a.updatedDate || a.createdDate || '';
      const db = b.updatedDate || b.createdDate || '';
      return db.localeCompare(da);
    });

    const latest = sorted[0];
    let totalUsdSum = 0;
    for (const q of sorted) {
      totalUsdSum += Number(q.grandTotalUsd || q.subtotalUsd) || 0;
    }

    const draft = CustomerTradeLaneService.buildDraftFromQuote(latest, customer);
    draft.defaultTerms.validityDays = 14;
    if (draft.items.length > 0) {
      const est = computeLaneEstimate(draft.items, latest.exchangeRate || exchangeRate);
      draft.estimatedTotalUsd = est.estimatedTotalUsd;
      draft.estimatedTotalVnd = est.estimatedTotalVnd;
      draft.estimatedProfitUsd = est.estimatedProfitUsd;
      draft.estimatedMarginPercent = est.estimatedMarginPercent;
    }

    suggestions.push({
      key,
      pol: (latest.shipment?.pol || '').trim(),
      pod: (latest.shipment?.pod || '').trim(),
      serviceMode: latest.shipment?.mode || 'SEA_FCL',
      containerType: latest.shipment?.containerType || "40'HC",
      quoteCount: sorted.length,
      lastQuotedDate: latest.updatedDate || latest.createdDate || '',
      lastQuoteNumber: latest.quoteNumber || '',
      latestTotalUsd: Math.round((Number(latest.grandTotalUsd || latest.subtotalUsd) || 0) * 100) / 100,
      avgTotalUsd: Math.round((totalUsdSum / sorted.length) * 100) / 100,
      draft,
    });
  });

  return suggestions.sort((a, b) => {
    if (b.quoteCount !== a.quoteCount) return b.quoteCount - a.quoteCount;
    return b.lastQuotedDate.localeCompare(a.lastQuotedDate);
  });
}

function findPrimaryFreightItemIndex(items: CustomerTradeLaneItem[]): number {
  if (!Array.isArray(items) || items.length === 0) return -1;
  const byCategory = items.findIndex((it) => it.category === 'FREIGHT');
  if (byCategory >= 0) return byCategory;
  const byLocation = items.findIndex((it) => it.location === 'FREIGHT');
  if (byLocation >= 0) return byLocation;
  return items.findIndex((it) => {
    const c = `${it.code || ''} ${it.description || ''}`.toLowerCase();
    return c.includes('ocean freight') || c.includes('air freight') || c.includes('o/f') || c.includes('ofr') || c.includes('cước');
  });
}

/**
 * Matches a saved customer trade lane against the live in-memory RateMasterItem list
 * to detect updated carrier/contract freight costs while preserving customer margin.
 */
export function findLatestMasterRateForLane(
  lane: CustomerTradeLane,
  rateMasters: RateMasterItem[],
  todayStr = new Date().toISOString().slice(0, 10)
): LaneRateMatchResult | null {
  if (!lane || !Array.isArray(rateMasters) || rateMasters.length === 0) return null;
  if (!lane.pol && !lane.pod) return null;

  const laneCarrier = normalizeText(lane.carrier);
  const laneContainer = normalizeText(lane.containerType);
  const laneCustId = lane.customerId || '';
  const laneCustName = normalizeText(lane.customerName);

  let bestRate: RateMasterItem | null = null;
  let bestScore = -1;

  for (const r of rateMasters) {
    if (!r) continue;
    // Skip inactive / expired / cancelled rates
    if (
      r.status === 'EXPIRED' ||
      r.status === 'CANCELLED' ||
      r.status === 'INACTIVE' ||
      r.status === 'SUSPENDED'
    ) {
      continue;
    }
    if (r.effectiveTo && r.effectiveTo < todayStr) continue;
    if (Number(r.costAmount) <= 0 && Number(r.sellingAmount) <= 0) continue;

    // Must be a freight/base rate
    const isFreight =
      r.category === 'FREIGHT' ||
      r.chargeType === 'BASE_FREIGHT' ||
      normalizeText(r.chargeCode) === 'ofr';
    if (!isFreight) continue;

    // Mode match
    if (r.transportMode && lane.serviceMode && r.transportMode !== lane.serviceMode) {
      continue;
    }

    // Both POL and POD must match
    const originMatch = portsLikelyMatch(lane.pol, r.pol || r.origin, r.originCode);
    const destMatch = portsLikelyMatch(lane.pod, r.pod || r.destination, r.destinationCode);
    if (!originMatch || !destMatch) continue;

    let score = 10;

    // Container / equipment match
    if (r.containerType && laneContainer) {
      if (normalizeText(r.containerType) === laneContainer) {
        score += 30;
      } else {
        continue; // Avoid matching 20'GP rate to 40'HC lane
      }
    }

    // Customer-specific contract rate priority
    if (
      (r.customerId && laneCustId && r.customerId === laneCustId) ||
      (r.customerName && laneCustName && normalizeText(r.customerName) === laneCustName)
    ) {
      score += 50;
    }

    // Preferred carrier match
    if (laneCarrier && r.carrier && normalizeText(r.carrier).includes(laneCarrier)) {
      score += 20;
    }

    // Active/Approved status bonus
    if (r.status === 'ACTIVE' || r.status === 'APPROVED') score += 10;
    if (r.isContractRate) score += 8;

    // Prefer higher explicit priority then newer updatedAt
    const existingBetter =
      score < bestScore ||
      (score === bestScore &&
        bestRate !== null &&
        ((r.priority || 0) < (bestRate.priority || 0) ||
          ((r.priority || 0) === (bestRate.priority || 0) &&
            (r.updatedAt || r.effectiveFrom || '') <=
              (bestRate.updatedAt || bestRate.effectiveFrom || ''))));

    if (!existingBetter) {
      bestScore = score;
      bestRate = r;
    }
  }

  if (!bestRate) return null;

  const freightIdx = findPrimaryFreightItemIndex(lane.items || []);
  const currentItem = freightIdx >= 0 ? lane.items[freightIdx] : null;
  const oldFreightCost = currentItem ? Number(currentItem.costPrice) || 0 : 0;
  const oldFreightSell = currentItem ? Number(currentItem.unitPrice) || 0 : 0;
  const newFreightCost = Number(bestRate.costAmount) || 0;
  const newFreightSell = Number(bestRate.sellingAmount) || 0;
  const currency: 'USD' | 'VND' = (bestRate.costCurrency || currentItem?.currency || 'USD') as
    | 'USD'
    | 'VND';

  // Preserve the customer's existing markup % when updating cost price
  let preservedMarkupPercent: number | null = null;
  let recommendedSell = newFreightSell > 0 ? newFreightSell : oldFreightSell;

  if (oldFreightCost > 0 && oldFreightSell > oldFreightCost && newFreightCost > 0) {
    const markupRatio = (oldFreightSell - oldFreightCost) / oldFreightCost;
    preservedMarkupPercent = Math.round(markupRatio * 1000) / 10;
    recommendedSell =
      currency === 'VND'
        ? Math.round((newFreightCost * (1 + markupRatio)) / 1000) * 1000
        : Math.round(newFreightCost * (1 + markupRatio) * 100) / 100;
  } else if (newFreightSell <= 0 && newFreightCost > 0) {
    recommendedSell = newFreightCost;
  }

  const costDelta = Math.round((newFreightCost - oldFreightCost) * 100) / 100;
  const hasPriceChange =
    freightIdx < 0 ||
    Math.abs(newFreightCost - oldFreightCost) >= (currency === 'VND' ? 1000 : 1) ||
    Math.abs(recommendedSell - oldFreightSell) >= (currency === 'VND' ? 1000 : 1);

  return {
    laneId: lane.id,
    matchedRate: bestRate,
    freightItemIndex: freightIdx,
    oldFreightCost,
    oldFreightSell,
    newFreightCost,
    newFreightSell,
    recommendedSell,
    currency,
    costDelta,
    preservedMarkupPercent,
    hasPriceChange,
    effectiveTo: bestRate.effectiveTo,
  };
}

/**
 * Builds an updated CustomerTradeLaneDraft applying the matched live Master Rate
 * while keeping all other local charges, notes, and customer markup intact.
 */
export function buildRefreshedLaneDraftFromMasterRate(
  lane: CustomerTradeLane,
  match: LaneRateMatchResult,
  exchangeRate = 25400
): CustomerTradeLaneDraft {
  const nextItems: CustomerTradeLaneItem[] = (lane.items || []).map((it) => ({ ...it }));
  const r = match.matchedRate;

  if (match.freightItemIndex >= 0 && nextItems[match.freightItemIndex]) {
    const existing = nextItems[match.freightItemIndex];
    nextItems[match.freightItemIndex] = {
      ...existing,
      costPrice: match.newFreightCost,
      unitPrice: match.recommendedSell,
      currency: match.currency,
      note: existing.note
        ? `${existing.note} (Cập nhật giá nền ${r.rateCode || r.carrier || ''})`.trim()
        : `Cập nhật từ biểu cước ${r.rateCode || r.carrier || ''}`.trim(),
    };
  } else {
    nextItems.unshift({
      id: `ctli_rate_${Date.now()}`,
      category: 'FREIGHT',
      location: 'FREIGHT',
      code: r.chargeCode || 'OFR',
      description: r.rateName || r.chargeName || `Cước vận chuyển ${lane.pol} → ${lane.pod}`,
      basis: r.basis || 'PER_CONTAINER',
      quantity: lane.defaultQuantity || 1,
      unit: r.unit || lane.containerType || 'Container',
      unitPrice: match.recommendedSell,
      costPrice: match.newFreightCost,
      currency: match.currency,
      vatRate: Number(r.vatRate) || 0,
      note: `Đồng bộ từ biểu cước ${r.rateCode || r.carrier || ''}`.trim(),
    });
  }

  const estimate = computeLaneEstimate(nextItems, exchangeRate);

  return {
    id: lane.id,
    companyId: lane.companyId,
    customerId: lane.customerId,
    customerCode: lane.customerCode,
    customerName: lane.customerName,
    name: lane.name,
    direction: lane.direction,
    serviceMode: lane.serviceMode,
    incoterm: lane.incoterm,
    pol: lane.pol,
    pod: lane.pod,
    doorAddress: lane.doorAddress,
    containerType: lane.containerType,
    defaultQuantity: lane.defaultQuantity,
    carrier: lane.carrier || r.carrier,
    transitTime: r.transitTime || lane.transitTime,
    freeTime: r.freeTime || lane.freeTime,
    commodity: lane.commodity,
    hsCode: lane.hsCode,
    specialNotes: lane.specialNotes,
    items: nextItems,
    defaultTerms: { ...lane.defaultTerms },
    ...estimate,
    isDefault: lane.isDefault,
    lastQuotedNumber: lane.lastQuotedNumber,
  };
}
