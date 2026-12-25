import {
  collection,
  doc,
  limit,
  onSnapshot,
  query,
  serverTimestamp,
  setDoc,
} from 'firebase/firestore';
import { db } from '../firebase/firebaseConfig';
import { getModuleData, setModuleData } from '../firebase/cloudStorageVaultService';
import { isSyntheticRecord, STRICT_REAL_DATA_ONLY } from '../firebase/dataVaultService';
import { handleFirestoreError, OperationType } from '../firebase/schemaMigrationService';
import {
  CustomerInfo,
  CustomerRecord,
  LineItem,
  QuoteData,
  TransportMode,
} from '../../types/logistics';
import {
  CustomerTradeLane,
  CustomerTradeLaneApplyMode,
  CustomerTradeLaneDraft,
  CustomerTradeLaneItem,
  TradeLaneDirection,
} from '../../types/customerTradeLane';
import { calculateQuote } from '../pricing';

const COLLECTION_NAME = 'customerTradeLanes';
const VAULT_KEY = 'customer_trade_lanes' as const;
const CURRENT_SCHEMA_VERSION = 1;

let isApplyingRemoteSnapshot = false;

const VIETNAM_PORT_KEYWORDS = [
  'vietnam',
  'viet nam',
  'việt nam',
  'hcm',
  'ho chi minh',
  'hồ chí minh',
  'cat lai',
  'cát lái',
  'cai mep',
  'cái mép',
  'hai phong',
  'hải phòng',
  'da nang',
  'đà nẵng',
  'quy nhon',
  'quy nhơn',
  'hanoi',
  'hà nội',
  'noi bai',
  'nội bài',
  'tan son nhat',
  'tân sơn nhất',
  'binh duong',
  'bình dương',
  'dong nai',
  'đồng nai',
  'vung tau',
  'vũng tàu',
  'can tho',
  'cần thơ',
  'vnsgn',
  'vnhph',
  'vndad',
  'vnhan',
  'vncli',
  'vncmt',
  'sg n',
  'sgn',
  'hph',
  'dad',
  'han',
  'long an',
  'tây ninh',
  'bắc ninh',
  'hải dương',
  'hưng yên',
  'quảng ninh',
];

function stripUndefinedDeep<T>(value: T): T {
  if (Array.isArray(value)) {
    return value.map((v) => stripUndefinedDeep(v)) as unknown as T;
  }
  if (value && typeof value === 'object' && !(value instanceof Date)) {
    const out: Record<string, any> = {};
    for (const [k, v] of Object.entries(value as Record<string, any>)) {
      if (v !== undefined) {
        out[k] = stripUndefinedDeep(v);
      }
    }
    return out as T;
  }
  return value;
}

function normalizeKey(value?: string): string {
  return (value || '')
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-z0-9]+/g, ' ')
    .trim();
}

function isVietnamLocation(text?: string): boolean {
  const norm = normalizeKey(text);
  if (!norm) return false;
  return VIETNAM_PORT_KEYWORDS.some((kw) => {
    const nkw = normalizeKey(kw);
    return nkw && (norm === nkw || norm.includes(nkw));
  });
}

/**
 * Infers Export / Import / Domestic direction from POL, POD, and Transport Mode
 */
export function detectTradeLaneDirection(
  pol?: string,
  pod?: string,
  mode?: TransportMode
): TradeLaneDirection {
  if (mode === 'INLAND_TRUCKING' || mode === 'WAREHOUSING') {
    return 'DOMESTIC';
  }
  const polVn = isVietnamLocation(pol);
  const podVn = isVietnamLocation(pod);
  if (polVn && podVn) return 'DOMESTIC';
  if (!polVn && podVn) return 'IMPORT';
  return 'EXPORT';
}

function readAllRaw(): CustomerTradeLane[] {
  const data = getModuleData<CustomerTradeLane[]>(VAULT_KEY, []);
  return Array.isArray(data) ? data : [];
}

function writeAllRaw(
  list: CustomerTradeLane[],
  options?: { skipUpload?: boolean; immediate?: boolean }
): CustomerTradeLane[] {
  return setModuleData<CustomerTradeLane[]>(VAULT_KEY, list, options);
}

function notifyUpdated(customerId?: string): void {
  if (typeof window !== 'undefined') {
    window.dispatchEvent(
      new CustomEvent('customer-trade-lanes-updated', { detail: { customerId } })
    );
  }
}

async function syncLaneToFirestore(record: CustomerTradeLane): Promise<void> {
  if (!db) return;
  if (STRICT_REAL_DATA_ONLY && isSyntheticRecord(record)) {
    throw new Error('STRICT_REAL_DATA_GUARD: Synthetic trade lane cannot persist to Firestore.');
  }

  const docPath = `${COLLECTION_NAME}/${record.id}`;
  try {
    const cleanPayload = stripUndefinedDeep({
      ...record,
      schemaVersion: record.schemaVersion || CURRENT_SCHEMA_VERSION,
      _deleted: record._deleted === true,
      _updatedAt: serverTimestamp(),
    });
    await setDoc(doc(db, COLLECTION_NAME, record.id), cleanPayload, { merge: true });
  } catch (err) {
    console.warn('[CustomerTradeLaneService] Background Firestore sync warning:', err);
    try {
      handleFirestoreError(err, OperationType.WRITE, docPath);
    } catch {
      // Keep UI non-blocking when offline while logging structured diagnostics
    }
  }
}

export function computeLaneEstimate(
  items: CustomerTradeLaneItem[],
  exchangeRate = 25400
): {
  estimatedTotalUsd: number;
  estimatedTotalVnd: number;
  estimatedProfitUsd: number;
  estimatedMarginPercent: number;
} {
  const rate = exchangeRate > 0 ? exchangeRate : 25400;
  let totalUsd = 0;
  let costUsd = 0;

  for (const it of items || []) {
    const qty = Number(it.quantity) || 0;
    const sell = Number(it.unitPrice) || 0;
    const cost = Number(it.costPrice) || 0;
    const vatFactor = 1 + (Number(it.vatRate) || 0) / 100;
    const lineSell = qty * sell * vatFactor;
    const lineCost = qty * cost;

    if (it.currency === 'VND') {
      totalUsd += lineSell / rate;
      costUsd += lineCost / rate;
    } else {
      totalUsd += lineSell;
      costUsd += lineCost;
    }
  }

  const profitUsd = totalUsd - costUsd;
  const margin = totalUsd > 0 ? (profitUsd / totalUsd) * 100 : 0;

  return {
    estimatedTotalUsd: Math.round(totalUsd * 100) / 100,
    estimatedTotalVnd: Math.round(totalUsd * rate),
    estimatedProfitUsd: Math.round(profitUsd * 100) / 100,
    estimatedMarginPercent: Math.round(margin * 10) / 10,
  };
}

function laneMatchesCustomer(
  lane: CustomerTradeLane,
  ref: { id?: string; code?: string; companyName?: string; customerName?: string }
): boolean {
  if (ref.id && lane.customerId && lane.customerId === ref.id) return true;
  if (
    ref.code &&
    lane.customerCode &&
    ref.code.trim().toLowerCase() === lane.customerCode.trim().toLowerCase()
  ) {
    return true;
  }
  const refName = normalizeKey(ref.companyName || ref.customerName);
  const laneName = normalizeKey(lane.customerName);
  if (refName && laneName && refName === laneName) return true;
  return false;
}

function sortLanes(lanes: CustomerTradeLane[]): CustomerTradeLane[] {
  return [...lanes].sort((a, b) => {
    if (Boolean(a.isDefault) !== Boolean(b.isDefault)) {
      return a.isDefault ? -1 : 1;
    }
    if ((b.usageCount || 0) !== (a.usageCount || 0)) {
      return (b.usageCount || 0) - (a.usageCount || 0);
    }
    const bTime = b.lastUsedAt || b.updatedAt || b.createdAt || '';
    const aTime = a.lastUsedAt || a.updatedAt || a.createdAt || '';
    return bTime.localeCompare(aTime);
  });
}

function shortPortLabel(port?: string): string {
  const clean = (port || '').trim();
  if (!clean) return '—';
  const firstPart = clean.split(',')[0].trim();
  return firstPart.length > 26 ? `${firstPart.slice(0, 24)}…` : firstPart;
}

export const CustomerTradeLaneService = {
  /**
   * 0ms synchronous RAM read from Cloud Vault
   */
  getAllLanes(): CustomerTradeLane[] {
    const raw = readAllRaw();
    return sortLanes(
      raw.filter((r) => {
        if (!r || r._deleted === true || r.isActive === false) return false;
        if (STRICT_REAL_DATA_ONLY && isSyntheticRecord(r)) return false;
        return true;
      })
    );
  },

  /**
   * Fast customer-scoped read with resilient id / code / normalized name matching
   */
  getLanesForCustomer(
    ref?: Partial<Pick<CustomerRecord | CustomerInfo, 'id' | 'code' | 'companyName' | 'customerName'>> | null
  ): CustomerTradeLane[] {
    if (!ref) return [];
    if (!ref.id && !ref.code && !ref.companyName && !ref.customerName) return [];
    return this.getAllLanes().filter((lane) => laneMatchesCustomer(lane, ref));
  },

  /**
   * Builds a clean draft from the current active quotation
   */
  buildDraftFromQuote(
    quote: QuoteData,
    customerRef?: Partial<CustomerRecord> | null
  ): CustomerTradeLaneDraft {
    const customerId =
      customerRef?.id ||
      quote.customer?.id ||
      `cust_name_${normalizeKey(customerRef?.companyName || quote.customer?.companyName || quote.customer?.customerName).replace(/\s+/g, '_')}`;
    const customerCode = customerRef?.code || quote.customer?.code || undefined;
    const customerName = (
      customerRef?.companyName ||
      quote.customer?.companyName ||
      customerRef?.customerName ||
      quote.customer?.customerName ||
      ''
    ).trim();

    const pol = (quote.shipment?.pol || '').trim();
    const pod = (quote.shipment?.pod || '').trim();
    const direction = detectTradeLaneDirection(pol, pod, quote.shipment?.mode);

    const items: CustomerTradeLaneItem[] = (quote.items || []).map((it, idx) => ({
      id: `ctli_${Date.now()}_${idx + 1}`,
      category: it.category || 'OTHER',
      location: it.location || 'FREIGHT',
      code: it.code || `FEE_${idx + 1}`,
      description: it.description || '',
      basis: it.basis || 'PER_CONTAINER',
      quantity: Number(it.quantity) || 1,
      unit: it.unit || 'Container',
      unitPrice: Number(it.unitPrice) || 0,
      costPrice: Number(it.costPrice) || 0,
      currency: it.currency || 'USD',
      vatRate: Number(it.vatRate) || 0,
      note: it.note || '',
    }));

    const estimate = computeLaneEstimate(items, quote.exchangeRate || 25400);
    const defaultName =
      pol || pod
        ? `${shortPortLabel(pol)} → ${shortPortLabel(pod)} (${quote.shipment?.containerType || quote.shipment?.mode || 'FCL'})`
        : `Tuyến ${direction === 'EXPORT' ? 'Xuất khẩu' : direction === 'IMPORT' ? 'Nhập khẩu' : 'Nội địa'} mới`;

    return {
      companyId: quote.companyId || 'company_profile',
      customerId,
      customerCode,
      customerName,
      name: defaultName,
      direction,
      serviceMode: quote.shipment?.mode || 'SEA_FCL',
      incoterm: quote.terms?.incoterm || 'FOB',
      pol,
      pod,
      containerType: quote.shipment?.containerType || "40'HC",
      defaultQuantity: Number(quote.shipment?.quantity) || 1,
      carrier: (quote.shipment?.carrier || '').trim(),
      transitTime: (quote.shipment?.transitTime || '').trim(),
      freeTime: (quote.shipment?.freeTime || '').trim(),
      commodity: (quote.shipment?.commodity || '').trim(),
      items,
      defaultTerms: {
        incoterm: quote.terms?.incoterm || 'FOB',
        validityDays: 14,
        paymentTerm: quote.terms?.paymentTerm || 'Thanh toán 100% trước khi phát hành B/L.',
        exclusionsNotes: quote.terms?.exclusionsNotes || '',
      },
      ...estimate,
      isDefault: false,
      lastQuotedNumber: quote.quoteNumber || undefined,
    };
  },

  /**
   * Instant local save + non-blocking Firestore persistence
   */
  upsertLane(draft: CustomerTradeLaneDraft, actorName = 'Sales Logistics'): CustomerTradeLane {
    const list = readAllRaw();
    const existingIdx = draft.id ? list.findIndex((r) => r.id === draft.id) : -1;
    const existing = existingIdx >= 0 ? list[existingIdx] : null;
    const nowIso = new Date().toISOString();

    const cleanItems: CustomerTradeLaneItem[] = (draft.items || []).map((it, idx) => ({
      ...it,
      id: it.id || `ctli_${Date.now()}_${idx + 1}`,
      quantity: Math.max(0, Number(it.quantity) || 0),
      unitPrice: Math.max(0, Number(it.unitPrice) || 0),
      costPrice: Math.max(0, Number(it.costPrice) || 0),
      vatRate: Math.max(0, Number(it.vatRate) || 0),
    }));

    const estimate = computeLaneEstimate(cleanItems);
    const id =
      existing?.id ||
      draft.id ||
      `ctl_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;

    const nextRecord: CustomerTradeLane = {
      id,
      schemaVersion: CURRENT_SCHEMA_VERSION,
      companyId: draft.companyId || existing?.companyId || 'company_profile',
      customerId: draft.customerId || existing?.customerId || '',
      customerCode: draft.customerCode || existing?.customerCode,
      customerName: (draft.customerName || existing?.customerName || '').trim(),
      name:
        (draft.name || '').trim() ||
        `${shortPortLabel(draft.pol)} → ${shortPortLabel(draft.pod)}`,
      direction: draft.direction || 'EXPORT',
      serviceMode: draft.serviceMode || 'SEA_FCL',
      incoterm: draft.incoterm || draft.defaultTerms?.incoterm || 'FOB',
      pol: (draft.pol || '').trim(),
      pod: (draft.pod || '').trim(),
      doorAddress: (draft.doorAddress || '').trim() || undefined,
      containerType: draft.containerType || "40'HC",
      defaultQuantity: Math.max(1, Number(draft.defaultQuantity) || 1),
      carrier: (draft.carrier || '').trim() || undefined,
      transitTime: (draft.transitTime || '').trim() || undefined,
      freeTime: (draft.freeTime || '').trim() || undefined,
      commodity: (draft.commodity || '').trim() || undefined,
      hsCode: (draft.hsCode || '').trim() || undefined,
      specialNotes: (draft.specialNotes || '').trim() || undefined,
      items: cleanItems,
      defaultTerms: {
        incoterm: draft.defaultTerms?.incoterm || draft.incoterm || 'FOB',
        validityDays: Math.max(1, Number(draft.defaultTerms?.validityDays) || 14),
        paymentTerm:
          draft.defaultTerms?.paymentTerm || 'Thanh toán 100% trước khi phát hành B/L.',
        exclusionsNotes: draft.defaultTerms?.exclusionsNotes || '',
      },
      estimatedTotalUsd:
        draft.estimatedTotalUsd !== undefined ? draft.estimatedTotalUsd : estimate.estimatedTotalUsd,
      estimatedTotalVnd:
        draft.estimatedTotalVnd !== undefined ? draft.estimatedTotalVnd : estimate.estimatedTotalVnd,
      estimatedProfitUsd:
        draft.estimatedProfitUsd !== undefined ? draft.estimatedProfitUsd : estimate.estimatedProfitUsd,
      estimatedMarginPercent:
        draft.estimatedMarginPercent !== undefined
          ? draft.estimatedMarginPercent
          : estimate.estimatedMarginPercent,
      isDefault: Boolean(draft.isDefault),
      isActive: true,
      usageCount: existing?.usageCount || 0,
      lastUsedAt: existing?.lastUsedAt,
      lastQuotedNumber: draft.lastQuotedNumber || existing?.lastQuotedNumber,
      createdBy: existing?.createdBy || actorName,
      createdAt: existing?.createdAt || nowIso,
      updatedAt: nowIso,
      _deleted: false,
    };

    const nextList = [...list];
    if (existingIdx >= 0) {
      nextList[existingIdx] = nextRecord;
    } else {
      nextList.unshift(nextRecord);
    }

    writeAllRaw(nextList);
    notifyUpdated(nextRecord.customerId);
    syncLaneToFirestore(nextRecord).catch(() => {});

    return nextRecord;
  },

  toggleDefaultLane(laneId: string): CustomerTradeLane | null {
    const list = readAllRaw();
    const idx = list.findIndex((r) => r.id === laneId);
    if (idx < 0) return null;

    const existing = list[idx];
    const updated: CustomerTradeLane = {
      ...existing,
      isDefault: !existing.isDefault,
      updatedAt: new Date().toISOString(),
    };

    const nextList = [...list];
    nextList[idx] = updated;
    writeAllRaw(nextList);
    notifyUpdated(updated.customerId);
    syncLaneToFirestore(updated).catch(() => {});
    return updated;
  },

  softDeleteLane(laneId: string): boolean {
    const list = readAllRaw();
    const idx = list.findIndex((r) => r.id === laneId);
    if (idx < 0) return false;

    const existing = list[idx];
    const deleted: CustomerTradeLane = {
      ...existing,
      isActive: false,
      _deleted: true,
      updatedAt: new Date().toISOString(),
    };

    const nextList = [...list];
    nextList[idx] = deleted;
    writeAllRaw(nextList);
    notifyUpdated(existing.customerId);
    syncLaneToFirestore(deleted).catch(() => {});
    return true;
  },

  recordLaneUsage(laneId: string, quoteNumber?: string): void {
    const list = readAllRaw();
    const idx = list.findIndex((r) => r.id === laneId);
    if (idx < 0) return;

    const existing = list[idx];
    const nowIso = new Date().toISOString();
    const updated: CustomerTradeLane = {
      ...existing,
      usageCount: (existing.usageCount || 0) + 1,
      lastUsedAt: nowIso,
      lastQuotedNumber: quoteNumber || existing.lastQuotedNumber,
      updatedAt: nowIso,
    };

    const nextList = [...list];
    nextList[idx] = updated;
    writeAllRaw(nextList);
    notifyUpdated(updated.customerId);
    syncLaneToFirestore(updated).catch(() => {});
  },

  /**
   * 1-click apply a customer trade lane onto the active quotation
   */
  applyLaneToQuote(
    currentQuote: QuoteData,
    lane: CustomerTradeLane,
    mode: CustomerTradeLaneApplyMode = 'OVERWRITE_CURRENT',
    customerOverride?: CustomerRecord | null
  ): QuoteData {
    const freshCustomer: CustomerInfo = customerOverride
      ? {
          id: customerOverride.id,
          code: customerOverride.code,
          companyId: customerOverride.companyId,
          segment: customerOverride.segment,
          customerName: customerOverride.customerName || customerOverride.companyName,
          companyName: customerOverride.companyName,
          taxId: customerOverride.taxId || '',
          address: customerOverride.address || '',
          email: customerOverride.email || '',
          phone: customerOverride.phone || '',
          contactPerson: customerOverride.contactPerson || '',
          salesPerson: customerOverride.salesPerson,
          creditLimitVnd: customerOverride.creditLimitVnd,
          creditTermDays: customerOverride.creditTermDays,
          creditStatus: customerOverride.creditStatus,
        }
      : currentQuote.customer;

    const laneItemsAsLineItems: LineItem[] = (lane.items || []).map((it, idx) => ({
      id: `item-${Date.now()}-${idx + 1}-${Math.floor(Math.random() * 1000)}`,
      category: it.category,
      location: it.location,
      code: it.code,
      description: it.description,
      basis: (it.basis as any) || 'PER_CONTAINER',
      quantity: it.quantity || 1,
      unit: it.unit,
      unitPrice: it.unitPrice,
      costPrice: it.costPrice,
      currency: it.currency,
      vatRate: it.vatRate,
      amountUsd: 0,
      amountVnd: 0,
      note: it.note || '',
    }));

    const nextShipment = {
      ...currentQuote.shipment,
      mode: lane.serviceMode || currentQuote.shipment.mode,
      pol: lane.pol || currentQuote.shipment.pol,
      pod: lane.pod || currentQuote.shipment.pod,
      carrier: lane.carrier || currentQuote.shipment.carrier,
      commodity: lane.commodity || currentQuote.shipment.commodity,
      containerType: lane.containerType || currentQuote.shipment.containerType,
      quantity: lane.defaultQuantity || currentQuote.shipment.quantity || 1,
      transitTime: lane.transitTime || currentQuote.shipment.transitTime,
      freeTime: lane.freeTime || currentQuote.shipment.freeTime,
    };

    const nextValidityDate = new Date(
      Date.now() + (lane.defaultTerms?.validityDays || 14) * 86400000
    )
      .toISOString()
      .slice(0, 10);

    const nextTerms = {
      ...currentQuote.terms,
      incoterm: lane.defaultTerms?.incoterm || lane.incoterm || currentQuote.terms.incoterm,
      validityDate: mode === 'ROUTE_ONLY' ? currentQuote.terms.validityDate : nextValidityDate,
      paymentTerm: lane.defaultTerms?.paymentTerm || currentQuote.terms.paymentTerm,
      exclusionsNotes: lane.defaultTerms?.exclusionsNotes || currentQuote.terms.exclusionsNotes,
    };

    let nextItems: LineItem[];
    if (mode === 'ROUTE_ONLY') {
      nextItems = currentQuote.items || [];
    } else if (mode === 'APPEND_ITEMS_ONLY') {
      nextItems = [...(currentQuote.items || []), ...laneItemsAsLineItems];
    } else {
      nextItems = laneItemsAsLineItems.length > 0 ? laneItemsAsLineItems : currentQuote.items || [];
    }

    const updatedQuote: QuoteData = {
      ...currentQuote,
      updatedDate: new Date().toISOString().slice(0, 10),
      customer: freshCustomer,
      shipment: mode === 'APPEND_ITEMS_ONLY' ? currentQuote.shipment : nextShipment,
      terms: mode === 'APPEND_ITEMS_ONLY' ? currentQuote.terms : nextTerms,
      items: nextItems,
    };

    const { calculatedQuote } = calculateQuote(updatedQuote);
    return calculatedQuote;
  },

  /**
   * Single bounded real-time Firestore subscription at workspace level.
   * Zero N+1 queries; merges newer remote records without triggering upload loops.
   */
  subscribeToCustomerTradeLanesSync(
    onSynced?: (lanes: CustomerTradeLane[]) => void
  ): () => void {
    if (!db) return () => {};

    try {
      const q = query(collection(db, COLLECTION_NAME), limit(300));
      const unsubscribe = onSnapshot(
        q,
        (snap) => {
          if (isApplyingRemoteSnapshot) return;
          isApplyingRemoteSnapshot = true;
          try {
            const localList = readAllRaw();
            const mapById = new Map<string, CustomerTradeLane>();
            for (const item of localList) {
              if (item && item.id) {
                mapById.set(item.id, item);
              }
            }

            let anyChanged = false;
            snap.forEach((docSnap) => {
              const rawData = docSnap.data() as CustomerTradeLane;
              if (!rawData || !rawData.id) return;
              if (STRICT_REAL_DATA_ONLY && isSyntheticRecord(rawData)) return;

              const existing = mapById.get(rawData.id);
              const remoteUpdated = rawData.updatedAt || '';
              const localUpdated = existing?.updatedAt || '';

              if (!existing || remoteUpdated > localUpdated) {
                mapById.set(rawData.id, rawData);
                anyChanged = true;
              }
            });

            if (anyChanged) {
              writeAllRaw(Array.from(mapById.values()), { skipUpload: true });
              notifyUpdated();
            }

            if (onSynced) {
              onSynced(this.getAllLanes());
            }
          } finally {
            isApplyingRemoteSnapshot = false;
          }
        },
        (error) => {
          console.warn('[CustomerTradeLaneService] Firestore realtime listener notice:', error);
        }
      );
      return unsubscribe;
    } catch (err) {
      console.warn('[CustomerTradeLaneService] Unable to attach realtime listener:', err);
      return () => {};
    }
  },
};
