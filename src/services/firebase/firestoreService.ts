import { 
  collection, 
  doc, 
  setDoc, 
  getDoc, 
  getDocs, 
  deleteDoc, 
  query, 
  where,
  orderBy, 
  onSnapshot,
  Timestamp,
  serverTimestamp,
  writeBatch
} from 'firebase/firestore';
import { db, auth } from './firebaseConfig';
import { QuoteData, CustomerRecord, SurchargeItem, CompanyProfile } from '../../types/logistics';
import { 
  RateMasterItem, 
  ChargeMasterItem, 
  RateHistoryItem,
  SupplierItem,
  CarrierItem,
  RateApprovalRequest,
  RateRequestItem,
  BulkImportJob,
  MissingRateEvent
} from '../../types/masterRate';
import { 
  loadSavedQuotes, 
  saveQuotesList, 
  loadSavedCustomers, 
  saveCustomersList, 
  loadSavedSurcharges, 
  saveSurchargesList, 
  loadCompanyProfile, 
  saveCompanyProfile,
  getSavedRateMasters,
  saveRateMasterItem,
  deleteRateMasterItem,
  getSavedChargeMasters,
  saveChargeMasterItem,
  deleteChargeMasterItem,
  getSavedRateHistories,
  addRateHistoryItem
} from '../../utils/storage';
import { syncQuotationDeadlines } from '../deadline/deadlineService';
import { syncHealthService } from '../integrity/syncHealthService';
import { moduleSyncMonitor } from '../integrity/moduleSyncMonitorService';
import { 
  saveCustomer as repoSaveCustomer, 
  fetchCustomers as repoFetchCustomers, 
  deleteCustomer as repoDeleteCustomer, 
  sanitizeCustomerRecord 
} from '../repository/customerRepository';
import {
  COLLECTION_SCHEMA_VERSIONS,
  normalizeDocumentOnRead,
  handleFirestoreError,
  OperationType,
} from './schemaMigrationService';
import {
  STRICT_REAL_DATA_ONLY,
  isSyntheticRecord,
  stampRealDataOrigin,
  createImmutableSnapshot,
  softDeleteRecord,
} from './dataVaultService';

export { handleFirestoreError, OperationType };

const COLLECTIONS = {
  QUOTES: 'quotes',
  CUSTOMERS: 'customers',
  SURCHARGES: 'surcharges',
  RATE_MASTERS: 'rateMasters',
  CHARGE_MASTERS: 'chargeMasters',
  RATE_HISTORIES: 'rateHistories',
  SETTINGS: 'settings',
  SUPPLIERS: 'suppliers',
  CARRIERS: 'carriers',
  RATE_APPROVALS: 'rateApprovals',
  RATE_REQUESTS: 'rateRequests',
  IMPORT_JOBS: 'importJobs',
  MISSING_RATE_EVENTS: 'missingRateEvents',
};

/**
 * =========================================================================
 * 1. QUOTES CRUD WITH FIRESTORE
 * =========================================================================
 */

export async function saveQuoteToFirestore(quote: QuoteData): Promise<void> {
  if (!db) throw new Error('Cơ sở dữ liệu Firestore chưa sẵn sàng (OFFLINE).');
  if (STRICT_REAL_DATA_ONLY && isSyntheticRecord(quote)) {
    throw new Error('STRICT_REAL_DATA_GUARD: Dữ liệu mẫu/giả lập không được phép lưu lên Firestore.');
  }

  try {
    const stamped = stampRealDataOrigin(quote);
    const nextRev = Math.max(Number((quote as any)._rev || 0), Number(quote.version || 1));
    const docRef = doc(db, COLLECTIONS.QUOTES, quote.id);
    await setDoc(docRef, {
      ...stamped,
      _deleted: false,
      _rev: nextRev,
      _schemaVersion: COLLECTION_SCHEMA_VERSIONS.quotes,
      _updatedAt: serverTimestamp(),
    }, { merge: true });

    // Non-blocking append-only snapshot
    createImmutableSnapshot(COLLECTIONS.QUOTES, quote.id, { ...stamped, _rev: nextRev }, 'UPDATE').catch(() => {});

    // Update in-memory cache only after confirmed write
    const localQuotes = loadSavedQuotes();
    const index = localQuotes.findIndex(q => q.id === quote.id);
    let updatedList: QuoteData[];
    if (index >= 0) {
      updatedList = [...localQuotes];
      updatedList[index] = quote;
    } else {
      updatedList = [quote, ...localQuotes];
    }
    saveQuotesList(updatedList);
    moduleSyncMonitor.setModuleSynced('quotes', updatedList.length);

    // Phase 44: Sync quotation validity deadline
    syncQuotationDeadlines(quote, { uid: (quote as any).creatorId || (quote as any).userId || 'operator' }).catch(err => {
      console.warn('[deadlineSync] Quotation sync warning:', err);
    });
  } catch (error) {
    console.error('Firestore quote save error:', error);
    moduleSyncMonitor.setModuleError('quotes', error);
    if (String((error as any)?.message || '').toLowerCase().includes('permission')) {
      handleFirestoreError(error, OperationType.WRITE, `${COLLECTIONS.QUOTES}/${quote.id}`);
    }
    throw error;
  }
}

export async function getQuotesFromFirestore(): Promise<QuoteData[]> {
  if (!db) {
    const local = loadSavedQuotes();
    moduleSyncMonitor.setModuleSynced('quotes', local.length);
    return local;
  }

  try {
    const q = query(collection(db, COLLECTIONS.QUOTES));
    const snapshot = await getDocs(q);
    if (!snapshot.empty) {
      const items: QuoteData[] = [];
      snapshot.forEach(docSnap => {
        const raw = docSnap.data() as Record<string, any>;
        if (raw?._deleted === true) return;
        if (STRICT_REAL_DATA_ONLY && isSyntheticRecord(raw)) return;
        const data = normalizeDocumentOnRead('quotes', { ...raw, id: docSnap.id }) as QuoteData;
        items.push(data);
      });
      // Sort by updatedDate or createdDate desc, secondary sort by id/quoteNumber desc
      items.sort((a, b) => {
        const dateA = a.updatedDate || a.createdDate || '';
        const dateB = b.updatedDate || b.createdDate || '';
        if (dateB !== dateA) return dateB.localeCompare(dateA);
        return (b.id || b.quoteNumber || '').localeCompare(a.id || a.quoteNumber || '');
      });
      saveQuotesList(items);
      moduleSyncMonitor.setModuleSynced('quotes', items.length);
      return items;
    }
  } catch (error) {
    console.warn('Firestore load quotes fallback to local storage:', error);
  }

  const local = loadSavedQuotes();
  moduleSyncMonitor.setModuleSynced('quotes', local.length);
  return local;
}

export async function deleteQuoteFromFirestore(id: string): Promise<void> {
  if (!db) throw new Error('Cơ sở dữ liệu Firestore chưa sẵn sàng (OFFLINE).');

  try {
    const localMatch = loadSavedQuotes().find(q => q.id === id);
    const res = await softDeleteRecord(COLLECTIONS.QUOTES, id, localMatch);
    if (!res.success) {
      throw new Error(res.message);
    }
    const localQuotes = loadSavedQuotes().filter(q => q.id !== id);
    saveQuotesList(localQuotes);
    moduleSyncMonitor.setModuleSynced('quotes', localQuotes.length);
  } catch (error) {
    console.error('Firestore soft-delete quote error:', error);
    moduleSyncMonitor.setModuleError('quotes', error);
    throw error;
  }
}

/**
 * =========================================================================
 * 2. CUSTOMERS CRUD WITH FIRESTORE
 * =========================================================================
 */

export async function saveCustomerToFirestore(customer: CustomerRecord): Promise<void> {
  await repoSaveCustomer(customer);
}

export async function getCustomersFromFirestore(): Promise<CustomerRecord[]> {
  return await repoFetchCustomers(true);
}

export async function deleteCustomerFromFirestore(id: string): Promise<void> {
  await repoDeleteCustomer(id);
}

/**
 * =========================================================================
 * 3. SURCHARGES CATALOG CRUD WITH FIRESTORE
 * =========================================================================
 */

export async function saveSurchargeToFirestore(item: SurchargeItem): Promise<void> {
  if (!db) throw new Error('Cơ sở dữ liệu Firestore chưa sẵn sàng (OFFLINE).');
  if (STRICT_REAL_DATA_ONLY && isSyntheticRecord(item)) {
    throw new Error('STRICT_REAL_DATA_GUARD: Phụ phí mẫu không được phép ghi lên Firestore.');
  }

  try {
    const stamped = stampRealDataOrigin(item);
    const docRef = doc(db, COLLECTIONS.SURCHARGES, item.id);
    await setDoc(docRef, {
      ...stamped,
      _deleted: false,
      _schemaVersion: COLLECTION_SCHEMA_VERSIONS.surcharges,
      _updatedAt: serverTimestamp(),
    }, { merge: true });

    const local = loadSavedSurcharges();
    const idx = local.findIndex(s => s.id === item.id);
    const updated = idx >= 0 ? local.map((s, i) => i === idx ? item : s) : [item, ...local];
    saveSurchargesList(updated);
  } catch (error) {
    console.error('Firestore surcharge save error:', error);
    throw error;
  }
}

export async function getSurchargesFromFirestore(): Promise<SurchargeItem[]> {
  if (!db) {
    return loadSavedSurcharges();
  }

  try {
    const q = query(collection(db, COLLECTIONS.SURCHARGES));
    const snapshot = await getDocs(q);
    if (!snapshot.empty) {
      const items: SurchargeItem[] = [];
      snapshot.forEach(docSnap => {
        const raw = docSnap.data() as Record<string, any>;
        if (raw?._deleted === true) return;
        if (STRICT_REAL_DATA_ONLY && isSyntheticRecord(raw)) return;
        items.push(normalizeDocumentOnRead('surcharges', { ...raw, id: docSnap.id }) as SurchargeItem);
      });
      saveSurchargesList(items);
      return items;
    }
  } catch (error) {
    console.warn('Firestore load surcharges fallback to local:', error);
  }

  return loadSavedSurcharges();
}

export async function deleteSurchargeFromFirestore(id: string): Promise<void> {
  if (!db) throw new Error('Cơ sở dữ liệu Firestore chưa sẵn sàng (OFFLINE).');

  try {
    const localMatch = loadSavedSurcharges().find(s => s.id === id);
    const res = await softDeleteRecord(COLLECTIONS.SURCHARGES, id, localMatch);
    if (!res.success) {
      throw new Error(res.message);
    }
    const local = loadSavedSurcharges().filter(s => s.id !== id);
    saveSurchargesList(local);
  } catch (error) {
    console.error('Firestore soft-delete surcharge error:', error);
    throw error;
  }
}

/**
 * =========================================================================
 * 4. COMPANY PROFILE SETTINGS WITH FIRESTORE
 * =========================================================================
 */

export async function saveCompanyProfileToFirestore(profile: CompanyProfile): Promise<void> {
  if (!db) throw new Error('Cơ sở dữ liệu Firestore chưa sẵn sàng (OFFLINE).');

  try {
    const docRef = doc(db, COLLECTIONS.SETTINGS, 'company_profile');
    await setDoc(docRef, {
      ...profile,
      _deleted: false,
      _schemaVersion: COLLECTION_SCHEMA_VERSIONS.settings,
      _updatedAt: serverTimestamp(),
    }, { merge: true });

    createImmutableSnapshot(COLLECTIONS.SETTINGS, 'company_profile', profile, 'UPDATE', profile.salesRepName).catch(() => {});
    saveCompanyProfile(profile);
  } catch (error) {
    console.error('Firestore save company profile error:', error);
    throw error;
  }
}

export async function getCompanyProfileFromFirestore(): Promise<CompanyProfile> {
  if (!db) {
    return loadCompanyProfile();
  }

  try {
    const docRef = doc(db, COLLECTIONS.SETTINGS, 'company_profile');
    let docSnap = await getDoc(docRef);
    if (!docSnap.exists()) {
      const legacyRef = doc(db, 'system_settings', 'company_profile');
      docSnap = await getDoc(legacyRef);
    }
    if (docSnap.exists()) {
      const data = normalizeDocumentOnRead('settings', docSnap.data()) as CompanyProfile;
      saveCompanyProfile(data);
      return data;
    }
  } catch (error) {
    console.warn('Firestore load company profile fallback:', error);
  }

  return loadCompanyProfile();
}

/**
 * =========================================================================
 * 5. MASTER RATES CRUD WITH FIRESTORE
 * =========================================================================
 */

export async function saveRateMasterToFirestore(rate: RateMasterItem, actor: string = 'admin'): Promise<void> {
  if (STRICT_REAL_DATA_ONLY && isSyntheticRecord(rate)) {
    throw new Error('STRICT_REAL_DATA_GUARD: Biểu cước mẫu không được phép ghi lên Firestore.');
  }
  // Update local storage first
  saveRateMasterItem(rate);

  // Record audit history
  const historyItem: RateHistoryItem = {
    id: `hist-${Date.now()}-${Math.random().toString(36).substring(2, 6)}`,
    rateId: rate.id,
    rateCode: rate.rateCode,
    action: rate.version > 1 ? 'UPDATE' : 'CREATE',
    timestamp: new Date().toISOString(),
    actor: actor,
    snapshot: rate,
    note: `Saved rate ${rate.rateCode} (${rate.status})`,
  };
  if (!db) throw new Error('Cơ sở dữ liệu Firestore chưa sẵn sàng (OFFLINE).');

  moduleSyncMonitor.setModuleSyncing('rates');
  try {
    const stamped = stampRealDataOrigin(rate);
    const docRef = doc(db, COLLECTIONS.RATE_MASTERS, rate.id);
    await setDoc(docRef, {
      ...stamped,
      _deleted: false,
      _schemaVersion: COLLECTION_SCHEMA_VERSIONS.rateMasters,
      _updatedAt: serverTimestamp(),
    }, { merge: true });

    // Also persist audit log to Firestore
    const histDocRef = doc(db, COLLECTIONS.RATE_HISTORIES, historyItem.id);
    await setDoc(histDocRef, {
      ...historyItem,
      _createdAt: serverTimestamp(),
    }, { merge: true });

    addRateHistoryItem(historyItem);
    saveRateMasterItem(rate);
    moduleSyncMonitor.setModuleSynced('rates');
  } catch (error) {
    console.error('Firestore save rate master error:', error);
    moduleSyncMonitor.setModuleError('rates', error);
    throw error;
  }
}

export async function getRateMastersFromFirestore(): Promise<RateMasterItem[]> {
  if (!db) {
    return getSavedRateMasters();
  }

  moduleSyncMonitor.setModuleSyncing('rates');
  try {
    const q = query(collection(db, COLLECTIONS.RATE_MASTERS));
    const snapshot = await getDocs(q);
    if (!snapshot.empty) {
      const items: RateMasterItem[] = [];
      snapshot.forEach(docSnap => {
        const raw = docSnap.data() as Record<string, any>;
        if (raw?._deleted === true) return;
        if (STRICT_REAL_DATA_ONLY && isSyntheticRecord(raw)) return;
        items.push(normalizeDocumentOnRead('rateMasters', { ...raw, id: docSnap.id }) as RateMasterItem);
      });
      // Save to memory cache
      items.forEach(it => saveRateMasterItem(it));
      moduleSyncMonitor.setModuleSynced('rates', items.length);
      return items;
    }
    moduleSyncMonitor.setModuleSynced('rates', 0);
  } catch (error) {
    console.warn('Firestore load rate masters fallback to local:', error);
    moduleSyncMonitor.setModuleError('rates', error);
  }

  return getSavedRateMasters();
}

export async function deleteRateMasterFromFirestore(id: string, softDelete: boolean = true): Promise<void> {
  if (!db) throw new Error('Cơ sở dữ liệu Firestore chưa sẵn sàng (OFFLINE).');

  try {
    if (softDelete) {
      const docRef = doc(db, COLLECTIONS.RATE_MASTERS, id);
      await setDoc(docRef, {
        status: 'INACTIVE',
        _updatedAt: serverTimestamp(),
      }, { merge: true });
    } else {
      const localMatch = getSavedRateMasters().find(r => r.id === id);
      const res = await softDeleteRecord(COLLECTIONS.RATE_MASTERS, id, localMatch);
      if (!res.success) {
        throw new Error(res.message);
      }
    }
    deleteRateMasterItem(id, softDelete);
  } catch (error) {
    console.error('Firestore delete rate master error:', error);
    throw error;
  }
}

/**
 * =========================================================================
 * 6. CHARGE MASTERS CRUD WITH FIRESTORE
 * =========================================================================
 */

export async function saveChargeMasterToFirestore(charge: ChargeMasterItem): Promise<void> {
  if (!db) throw new Error('Cơ sở dữ liệu Firestore chưa sẵn sàng (OFFLINE).');
  if (STRICT_REAL_DATA_ONLY && isSyntheticRecord(charge)) {
    throw new Error('STRICT_REAL_DATA_GUARD: Danh mục phí mẫu không được phép ghi lên Firestore.');
  }

  try {
    const stamped = stampRealDataOrigin(charge);
    const docRef = doc(db, COLLECTIONS.CHARGE_MASTERS, charge.id);
    await setDoc(docRef, {
      ...stamped,
      _deleted: false,
      _schemaVersion: COLLECTION_SCHEMA_VERSIONS.chargeMasters,
      _updatedAt: serverTimestamp(),
    }, { merge: true });

    saveChargeMasterItem(charge);
  } catch (error) {
    console.error('Firestore save charge master error:', error);
    throw error;
  }
}

export async function getChargeMastersFromFirestore(): Promise<ChargeMasterItem[]> {
  if (!db) {
    return getSavedChargeMasters();
  }

  try {
    const q = query(collection(db, COLLECTIONS.CHARGE_MASTERS));
    const snapshot = await getDocs(q);
    if (!snapshot.empty) {
      const items: ChargeMasterItem[] = [];
      snapshot.forEach(docSnap => {
        const raw = docSnap.data() as Record<string, any>;
        if (raw?._deleted === true) return;
        if (STRICT_REAL_DATA_ONLY && isSyntheticRecord(raw)) return;
        items.push(normalizeDocumentOnRead('chargeMasters', { ...raw, id: docSnap.id }) as ChargeMasterItem);
      });
      items.forEach(it => saveChargeMasterItem(it));
      return items;
    }
  } catch (error) {
    console.warn('Firestore load charge masters fallback:', error);
  }

  return getSavedChargeMasters();
}

export async function deleteChargeMasterFromFirestore(id: string): Promise<void> {
  if (!db) throw new Error('Cơ sở dữ liệu Firestore chưa sẵn sàng (OFFLINE).');

  try {
    const docRef = doc(db, COLLECTIONS.CHARGE_MASTERS, id);
    await setDoc(docRef, {
      status: 'INACTIVE',
      _updatedAt: serverTimestamp(),
    }, { merge: true });
    deleteChargeMasterItem(id);
  } catch (error) {
    console.error('Firestore delete charge master error:', error);
    throw error;
  }
}

/**
 * =========================================================================
 * 7. RATE HISTORIES & AUDIT TRAIL
 * =========================================================================
 */

export async function getRateHistoriesFromFirestore(): Promise<RateHistoryItem[]> {
  if (!db) {
    return getSavedRateHistories();
  }

  try {
    const q = query(collection(db, COLLECTIONS.RATE_HISTORIES));
    const snapshot = await getDocs(q);
    if (!snapshot.empty) {
      const items: RateHistoryItem[] = [];
      snapshot.forEach(docSnap => {
        items.push({ ...docSnap.data() as RateHistoryItem, id: docSnap.id });
      });
      items.sort((a, b) => b.timestamp.localeCompare(a.timestamp));
      items.forEach(it => addRateHistoryItem(it));
      return items;
    }
  } catch (error) {
    console.warn('Firestore load rate histories fallback:', error);
  }

  return getSavedRateHistories();
}

/**
 * =========================================================================
 * 8. SUPPLIERS CRUD WITH FIRESTORE
 * =========================================================================
 */

export async function saveSupplierToFirestore(supplier: SupplierItem): Promise<void> {
  if (!db) throw new Error('Cơ sở dữ liệu Firestore chưa sẵn sàng (OFFLINE).');
  try {
    const docRef = doc(db, COLLECTIONS.SUPPLIERS, supplier.id);
    await setDoc(docRef, {
      ...supplier,
      _updatedAt: serverTimestamp(),
    }, { merge: true });
  } catch (error) {
    console.error('Firestore save supplier error:', error);
    throw error;
  }
}

export async function getSuppliersFromFirestore(): Promise<SupplierItem[]> {
  if (!db) return [];
  try {
    const q = query(collection(db, COLLECTIONS.SUPPLIERS));
    const snapshot = await getDocs(q);
    if (!snapshot.empty) {
      const items: SupplierItem[] = [];
      snapshot.forEach(docSnap => {
        items.push({ ...docSnap.data() as SupplierItem, id: docSnap.id });
      });
      return items;
    }
  } catch (error) {
    console.warn('Firestore load suppliers error:', error);
  }
  return [];
}

export async function deleteSupplierFromFirestore(id: string): Promise<void> {
  if (!db) throw new Error('Cơ sở dữ liệu Firestore chưa sẵn sàng (OFFLINE).');
  try {
    const docRef = doc(db, COLLECTIONS.SUPPLIERS, id);
    await setDoc(docRef, { status: 'INACTIVE', _updatedAt: serverTimestamp() }, { merge: true });
  } catch (error) {
    console.error('Firestore delete supplier error:', error);
    throw error;
  }
}

/**
 * =========================================================================
 * 9. CARRIERS CRUD WITH FIRESTORE
 * =========================================================================
 */

export async function saveCarrierToFirestore(carrier: CarrierItem): Promise<void> {
  if (!db) throw new Error('Cơ sở dữ liệu Firestore chưa sẵn sàng (OFFLINE).');
  try {
    const docRef = doc(db, COLLECTIONS.CARRIERS, carrier.id);
    await setDoc(docRef, {
      ...carrier,
      _updatedAt: serverTimestamp(),
    }, { merge: true });
  } catch (error) {
    console.error('Firestore save carrier error:', error);
    throw error;
  }
}

export async function getCarriersFromFirestore(): Promise<CarrierItem[]> {
  if (!db) return [];
  try {
    const q = query(collection(db, COLLECTIONS.CARRIERS));
    const snapshot = await getDocs(q);
    if (!snapshot.empty) {
      const items: CarrierItem[] = [];
      snapshot.forEach(docSnap => {
        items.push({ ...docSnap.data() as CarrierItem, id: docSnap.id });
      });
      return items;
    }
  } catch (error) {
    console.warn('Firestore load carriers error:', error);
  }
  return [];
}

export async function deleteCarrierFromFirestore(id: string): Promise<void> {
  if (!db) return;
  try {
    const docRef = doc(db, COLLECTIONS.CARRIERS, id);
    await setDoc(docRef, { status: 'INACTIVE', _updatedAt: serverTimestamp() }, { merge: true });
  } catch (error) {
    console.warn('Firestore delete carrier error:', error);
  }
}

/**
 * =========================================================================
 * 10. RATE APPROVALS CRUD WITH FIRESTORE
 * =========================================================================
 */

export async function saveRateApprovalToFirestore(approval: RateApprovalRequest): Promise<void> {
  if (!db) return;
  try {
    const docRef = doc(db, COLLECTIONS.RATE_APPROVALS, approval.id);
    await setDoc(docRef, {
      ...approval,
      _updatedAt: serverTimestamp(),
    }, { merge: true });
  } catch (error) {
    console.warn('Firestore save rate approval error:', error);
  }
}

export async function getRateApprovalsFromFirestore(): Promise<RateApprovalRequest[]> {
  if (!db) return [];
  try {
    const q = query(collection(db, COLLECTIONS.RATE_APPROVALS));
    const snapshot = await getDocs(q);
    if (!snapshot.empty) {
      const items: RateApprovalRequest[] = [];
      snapshot.forEach(docSnap => {
        items.push({ ...docSnap.data() as RateApprovalRequest, id: docSnap.id });
      });
      items.sort((a, b) => b.submittedAt.localeCompare(a.submittedAt));
      return items;
    }
  } catch (error) {
    console.warn('Firestore load rate approvals error:', error);
  }
  return [];
}

/**
 * =========================================================================
 * 11. RATE REQUESTS (SALES -> PRICING) CRUD WITH FIRESTORE
 * =========================================================================
 */

export async function saveRateRequestToFirestore(request: RateRequestItem): Promise<void> {
  if (!db) return;
  try {
    const docRef = doc(db, COLLECTIONS.RATE_REQUESTS, request.id);
    await setDoc(docRef, {
      ...request,
      _updatedAt: serverTimestamp(),
    }, { merge: true });
  } catch (error) {
    console.warn('Firestore save rate request error:', error);
  }
}

export async function getRateRequestsFromFirestore(): Promise<RateRequestItem[]> {
  if (!db) return [];
  try {
    const q = query(collection(db, COLLECTIONS.RATE_REQUESTS));
    const snapshot = await getDocs(q);
    if (!snapshot.empty) {
      const items: RateRequestItem[] = [];
      snapshot.forEach(docSnap => {
        items.push({ ...docSnap.data() as RateRequestItem, id: docSnap.id });
      });
      items.sort((a, b) => b.createdAt.localeCompare(a.createdAt));
      return items;
    }
  } catch (error) {
    console.warn('Firestore load rate requests error:', error);
  }
  return [];
}

export async function deleteRateRequestFromFirestore(id: string): Promise<void> {
  if (!db) return;
  try {
    await softDeleteRecord(COLLECTIONS.RATE_REQUESTS, id);
  } catch (error) {
    console.warn('Firestore soft-delete rate request error:', error);
  }
}

/**
 * =========================================================================
 * 12. PHASE 13: BATCH SAVE MASTER RATES & IMPORT JOBS
 * =========================================================================
 */

/**
 * Batch saves multiple master rates using Firestore writeBatch (chunks of 400 docs)
 */
export async function batchSaveMasterRatesToFirestore(
  rates: RateMasterItem[],
  importJobId?: string,
  actor: string = 'BULK_IMPORT'
): Promise<void> {
  const realRates = (rates || []).filter((r) => !(STRICT_REAL_DATA_ONLY && isSyntheticRecord(r)));
  if (realRates.length === 0) return;

  // 1. Update memory cache immediately for responsive UI
  realRates.forEach(r => saveRateMasterItem(r));

  // 2. Persist to Firestore in safe chunks
  if (!db) return;

  const CHUNK_SIZE = 400; // Well below 500 Firestore limit
  for (let i = 0; i < realRates.length; i += CHUNK_SIZE) {
    const chunk = realRates.slice(i, i + CHUNK_SIZE);
    const batch = writeBatch(db);

    for (const rate of chunk) {
      const rateId = rate.id || `rate-imp-${Date.now()}-${Math.random().toString(36).substring(2, 7)}`;
      const docRef = doc(db, COLLECTIONS.RATE_MASTERS, rateId);
      const nowIso = new Date().toISOString();
      const stamped = stampRealDataOrigin(rate, 'IMPORTED');
      batch.set(docRef, {
        ...stamped,
        id: rateId,
        _deleted: false,
        _schemaVersion: COLLECTION_SCHEMA_VERSIONS.rateMasters,
        updatedAt: rate.updatedAt || nowIso,
        createdAt: rate.createdAt || nowIso,
        importJobId: importJobId || rate.importJobId || null,
        _updatedAt: serverTimestamp(),
      }, { merge: true });
    }

    try {
      await batch.commit();
    } catch (error) {
      console.warn(`Firestore batch commit chunk ${i / CHUNK_SIZE + 1} error:`, error);
    }
  }

  // 3. Log bulk import audit record
  const bulkHistoryItem: RateHistoryItem = {
    id: `hist-bulk-${Date.now()}-${Math.random().toString(36).substring(2, 6)}`,
    rateId: importJobId || 'BULK_IMPORT',
    rateCode: `BATCH_${rates.length}_ITEMS`,
    action: 'RATE_IMPORTED',
    timestamp: new Date().toISOString(),
    actor: actor,
    snapshot: {},
    note: `Đã import thành công ${rates.length} bảng giá cước (Job: ${importJobId || 'N/A'})`,
  };
  addRateHistoryItem(bulkHistoryItem);

  try {
    const histDocRef = doc(db, COLLECTIONS.RATE_HISTORIES, bulkHistoryItem.id);
    await setDoc(histDocRef, {
      ...bulkHistoryItem,
      _createdAt: serverTimestamp(),
    }, { merge: true });
  } catch (err) {
    console.warn('Firestore log bulk import history error:', err);
  }
}

// In-memory cache for import jobs (NO LOCAL STORAGE - PHASE 17)
let memoryImportJobs: BulkImportJob[] = [];

/**
 * Saves Bulk Import Job metadata
 */
export async function saveBulkImportJobToFirestore(job: BulkImportJob): Promise<void> {
  // Save memory cache
  const idx = memoryImportJobs.findIndex(j => j.id === job.id);
  if (idx >= 0) memoryImportJobs[idx] = job;
  else memoryImportJobs.unshift(job);
  memoryImportJobs = memoryImportJobs.slice(0, 50);

  if (!db) return;
  try {
    const docRef = doc(db, COLLECTIONS.IMPORT_JOBS, job.id);
    await setDoc(docRef, {
      ...job,
      _updatedAt: serverTimestamp(),
    }, { merge: true });
  } catch (error) {
    console.warn('Firestore save import job error:', error);
  }
}

/**
 * Retrieves Import Jobs from Firestore
 */
export async function getBulkImportJobsFromFirestore(): Promise<BulkImportJob[]> {
  if (!db) {
    return memoryImportJobs;
  }

  try {
    const q = query(collection(db, COLLECTIONS.IMPORT_JOBS));
    const snapshot = await getDocs(q);
    if (!snapshot.empty) {
      const items: BulkImportJob[] = [];
      snapshot.forEach(docSnap => {
        items.push({ ...docSnap.data() as BulkImportJob, id: docSnap.id });
      });
      items.sort((a, b) => b.createdAt.localeCompare(a.createdAt));
      memoryImportJobs = items;
      return items;
    }
  } catch (error) {
    console.warn('Firestore load import jobs error:', error);
  }

  return memoryImportJobs;
}

/**
 * Saves a missing rate event to Firestore
 */
export async function saveMissingRateEventToFirestore(event: MissingRateEvent): Promise<void> {
  if (!db) return;
  try {
    const docRef = doc(db, COLLECTIONS.MISSING_RATE_EVENTS, event.id);
    await setDoc(docRef, {
      ...event,
      _updatedAt: serverTimestamp(),
    }, { merge: true });
  } catch (error) {
    console.warn('Firestore save missing rate event error:', error);
  }
}

/**
 * Retrieves missing rate events from Firestore
 */
export async function getMissingRateEventsFromFirestore(): Promise<MissingRateEvent[]> {
  if (!db) return [];
  try {
    const q = query(collection(db, COLLECTIONS.MISSING_RATE_EVENTS));
    const snapshot = await getDocs(q);
    if (!snapshot.empty) {
      const items: MissingRateEvent[] = [];
      snapshot.forEach(docSnap => {
        items.push({ ...docSnap.data() as MissingRateEvent, id: docSnap.id });
      });
      items.sort((a, b) => b.lastRequestedAt.localeCompare(a.lastRequestedAt));
      return items;
    }
  } catch (error) {
    console.warn('Firestore load missing rate events error:', error);
  }
  return [];
}

/**
 * =========================================================================
 * 14. REAL-TIME SYNCHRONIZATION SUBSCRIBERS (100% CROSS-DEVICE SYNC)
 * =========================================================================
 */

/**
 * Subscribes to real-time changes in Quotes collection across all devices
 */
export function subscribeToQuotations(onUpdate: (quotes: QuoteData[]) => void, _companyId?: string): () => void {
  if (!db) return () => {};
  const listenerId = 'quotes_listener';
  syncHealthService.registerListener(listenerId, 'Báo Giá Thời Gian Thực', COLLECTIONS.QUOTES);
  try {
    const collRef = collection(db, COLLECTIONS.QUOTES);
    const q = query(collRef);

    return onSnapshot(q, (snapshot) => {
      const items: QuoteData[] = [];
      snapshot.forEach(docSnap => {
        const raw = docSnap.data() as Record<string, any>;
        if (raw?._deleted === true) return;
        if (STRICT_REAL_DATA_ONLY && isSyntheticRecord(raw)) return;
        items.push(normalizeDocumentOnRead('quotes', { ...raw, id: docSnap.id }) as QuoteData);
      });
      items.sort((a, b) => {
        const dateA = a.updatedDate || a.createdDate || '';
        const dateB = b.updatedDate || b.createdDate || '';
        if (dateB !== dateA) return dateB.localeCompare(dateA);
        return (b.id || b.quoteNumber || '').localeCompare(a.id || a.quoteNumber || '');
      });
      saveQuotesList(items);
      syncHealthService.reportListenerEvent(listenerId, 'Quotation', items.length);
      moduleSyncMonitor.setModuleSynced('quotes', items.length);
      onUpdate(items);
    }, (err) => {
      console.warn('[firestoreService] Live quotes snapshot notice:', err?.message || err);
      syncHealthService.reportListenerError(listenerId, err);
      moduleSyncMonitor.setModuleError('quotes', err);
    });
  } catch (err) {
    console.warn('[firestoreService] Could not attach listener to quotes:', err);
    syncHealthService.reportListenerError(listenerId, err);
    moduleSyncMonitor.setModuleError('quotes', err);
    return () => {};
  }
}

/**
 * Subscribes to real-time changes in Customers collection across all devices
 */
export function subscribeToCustomers(onUpdate: (customers: CustomerRecord[]) => void, _companyId?: string): () => void {
  if (!db) return () => {};
  const listenerId = 'customers_listener';
  syncHealthService.registerListener(listenerId, 'Khách Hàng Thời Gian Thực', COLLECTIONS.CUSTOMERS);
  try {
    const collRef = collection(db, COLLECTIONS.CUSTOMERS);
    const q = query(collRef);

    return onSnapshot(q, (snapshot) => {
      const items: CustomerRecord[] = [];
      snapshot.forEach(docSnap => {
        const raw = docSnap.data() as Record<string, any>;
        if (raw?._deleted === true) return;
        if (STRICT_REAL_DATA_ONLY && isSyntheticRecord(raw)) return;
        items.push(sanitizeCustomerRecord({ ...raw, id: docSnap.id }));
      });
      items.sort((a, b) => (a.customerName || a.companyName || '').localeCompare(b.customerName || b.companyName || ''));
      saveCustomersList(items);
      syncHealthService.reportListenerEvent(listenerId, 'Customer', items.length);
      moduleSyncMonitor.setModuleSynced('customers', items.length);
      onUpdate(items);
    }, (err) => {
      console.warn('[firestoreService] Live customers snapshot notice:', err?.message || err);
      syncHealthService.reportListenerError(listenerId, err);
      moduleSyncMonitor.setModuleError('customers', err);
    });
  } catch (err) {
    console.warn('[firestoreService] Could not attach listener to customers:', err);
    syncHealthService.reportListenerError(listenerId, err);
    moduleSyncMonitor.setModuleError('customers', err);
    return () => {};
  }
}

/**
 * Subscribes to real-time changes in Master Rates across all devices
 */
export function subscribeToRateMasters(onUpdate: (rates: RateMasterItem[]) => void, _companyId?: string): () => void {
  if (!db) return () => {};
  const listenerId = 'rates_listener';
  syncHealthService.registerListener(listenerId, 'Biểu Cước Master Thời Gian Thực', COLLECTIONS.RATE_MASTERS);
  try {
    const collRef = collection(db, COLLECTIONS.RATE_MASTERS);
    const q = query(collRef);

    return onSnapshot(q, (snapshot) => {
      const items: RateMasterItem[] = [];
      snapshot.forEach(docSnap => {
        const raw = docSnap.data() as Record<string, any>;
        if (raw?._deleted === true) return;
        if (STRICT_REAL_DATA_ONLY && isSyntheticRecord(raw)) return;
        items.push(normalizeDocumentOnRead('rateMasters', { ...raw, id: docSnap.id }) as RateMasterItem);
      });
      items.sort((a, b) => (b.updatedAt || b.createdAt || '').localeCompare(a.updatedAt || a.createdAt || ''));
      items.forEach(it => saveRateMasterItem(it));
      syncHealthService.reportListenerEvent(listenerId, 'Rate', items.length);
      moduleSyncMonitor.setModuleSynced('rates', items.length);
      onUpdate(items);
    }, (err) => {
      console.warn('[firestoreService] Live rates snapshot notice:', err?.message || err);
      syncHealthService.reportListenerError(listenerId, err);
      moduleSyncMonitor.setModuleError('rates', err);
    });
  } catch (err) {
    console.warn('[firestoreService] Could not attach listener to rates:', err);
    syncHealthService.reportListenerError(listenerId, err);
    moduleSyncMonitor.setModuleError('rates', err);
    return () => {};
  }
}

/**
 * Subscribes to real-time changes in Surcharges across all devices
 */
export function subscribeToSurcharges(onUpdate: (surcharges: SurchargeItem[]) => void, _companyId?: string): () => void {
  if (!db) return () => {};
  const listenerId = 'surcharges_listener';
  syncHealthService.registerListener(listenerId, 'Phụ Phí Thời Gian Thực', COLLECTIONS.SURCHARGES);
  try {
    const collRef = collection(db, COLLECTIONS.SURCHARGES);
    const q = query(collRef);

    return onSnapshot(q, (snapshot) => {
      const items: SurchargeItem[] = [];
      snapshot.forEach(docSnap => {
        const raw = docSnap.data() as Record<string, any>;
        if (raw?._deleted === true) return;
        if (STRICT_REAL_DATA_ONLY && isSyntheticRecord(raw)) return;
        items.push(normalizeDocumentOnRead('surcharges', { ...raw, id: docSnap.id }) as SurchargeItem);
      });
      saveSurchargesList(items);
      syncHealthService.reportListenerEvent(listenerId, 'Surcharge', items.length);
      onUpdate(items);
    }, (err) => {
      console.warn('[firestoreService] Live surcharges snapshot notice:', err?.message || err);
      syncHealthService.reportListenerError(listenerId, err);
    });
  } catch (err) {
    console.warn('[firestoreService] Could not attach listener to surcharges:', err);
    syncHealthService.reportListenerError(listenerId, err);
    return () => {};
  }
}

/**
 * Subscribes to real-time changes in Charge Masters across all devices
 */
export function subscribeToChargeMasters(onUpdate: (charges: ChargeMasterItem[]) => void): () => void {
  if (!db) return () => {};
  const listenerId = 'charges_listener';
  syncHealthService.registerListener(listenerId, 'Danh Mục Phụ Phí Chuẩn', COLLECTIONS.CHARGE_MASTERS);
  try {
    const q = query(collection(db, COLLECTIONS.CHARGE_MASTERS));
    return onSnapshot(q, (snapshot) => {
      const items: ChargeMasterItem[] = [];
      snapshot.forEach(docSnap => {
        const raw = docSnap.data() as Record<string, any>;
        if (raw?._deleted === true) return;
        if (STRICT_REAL_DATA_ONLY && isSyntheticRecord(raw)) return;
        items.push(normalizeDocumentOnRead('chargeMasters', { ...raw, id: docSnap.id }) as ChargeMasterItem);
      });
      items.forEach(it => saveChargeMasterItem(it));
      syncHealthService.reportListenerEvent(listenerId, undefined, items.length);
      onUpdate(items);
    }, (err) => {
      console.warn('[firestoreService] Live charge masters snapshot notice:', err);
      syncHealthService.reportListenerError(listenerId, err);
    });
  } catch (err) {
    console.warn('[firestoreService] Could not attach listener to charge masters:', err);
    syncHealthService.reportListenerError(listenerId, err);
    return () => {};
  }
}

/**
 * Subscribes to real-time changes in Company Profile across all devices
 */
export function subscribeToCompanyProfile(onUpdate: (company: CompanyProfile) => void): () => void {
  if (!db) return () => {};
  const listenerId = 'company_listener';
  syncHealthService.registerListener(listenerId, 'Hồ Sơ Doanh Nghiệp Thời Gian Thực', COLLECTIONS.SETTINGS);
  try {
    const docRef = doc(db, COLLECTIONS.SETTINGS, 'company_profile');
    return onSnapshot(docRef, (docSnap) => {
      if (docSnap.exists()) {
        const data = normalizeDocumentOnRead('settings', docSnap.data()) as CompanyProfile;
        saveCompanyProfile(data);
        syncHealthService.reportListenerEvent(listenerId, 'Company', 1);
        syncHealthService.updateEntityHealth('Company', {
          version: data.version || 1,
          updatedBy: data.salesRepName || 'Admin',
          status: 'HEALTHY',
        });
        onUpdate(data);
      }
    }, (err) => {
      console.warn('[firestoreService] Live company profile snapshot notice:', err);
      syncHealthService.reportListenerError(listenerId, err);
    });
  } catch (err) {
    console.warn('[firestoreService] Could not attach listener to company profile:', err);
    syncHealthService.reportListenerError(listenerId, err);
    return () => {};
  }
}

/**
 * Restores full system backup data to Firestore so all other devices receive it
 */
export async function batchRestoreSystemDataToFirestore(data: {
  quotes?: QuoteData[];
  companySettings?: CompanyProfile;
  customers?: CustomerRecord[];
  surcharges?: SurchargeItem[];
  rateMasters?: RateMasterItem[];
  chargeMasters?: ChargeMasterItem[];
  contracts?: any[];
  shipments?: any[];
  pricingPolicies?: any[];
  communications?: any[];
  followUps?: any[];
}): Promise<void> {
  if (!db) return;

  const commitCollectionChunked = async (
    collectionName: string,
    records: any[],
    schemaVersion?: number
  ) => {
    const clean = (records || []).filter((r) => r && r.id && !isSyntheticRecord(r) && !r._deleted);
    if (clean.length === 0) return;
    const CHUNK_SIZE = 400;
    for (let i = 0; i < clean.length; i += CHUNK_SIZE) {
      const chunk = clean.slice(i, i + CHUNK_SIZE);
      const batch = writeBatch(db);
      for (const item of chunk) {
        const stamped = stampRealDataOrigin(item, 'IMPORTED');
        const payload: Record<string, any> = {
          ...stamped,
          _deleted: false,
          _updatedAt: serverTimestamp(),
        };
        if (schemaVersion !== undefined) {
          payload._schemaVersion = schemaVersion;
        }
        batch.set(doc(db, collectionName, String(item.id)), payload, { merge: true });
      }
      try {
        await batch.commit();
      } catch (e) {
        console.warn(`Restore ${collectionName} batch notice:`, e);
      }
    }
  };

  // 1. Batch quotes (reject synthetic records)
  await commitCollectionChunked(COLLECTIONS.QUOTES, data.quotes || [], COLLECTION_SCHEMA_VERSIONS.quotes);

  // 2. Batch customers (reject synthetic records)
  await commitCollectionChunked(COLLECTIONS.CUSTOMERS, data.customers || [], COLLECTION_SCHEMA_VERSIONS.customers);

  // 3. Batch surcharges (reject synthetic records)
  await commitCollectionChunked(COLLECTIONS.SURCHARGES, data.surcharges || [], COLLECTION_SCHEMA_VERSIONS.surcharges);

  // 4. Batch rate masters & charge masters
  const realRates = (data.rateMasters || []).filter((r) => !isSyntheticRecord(r));
  if (realRates.length > 0) {
    await batchSaveMasterRatesToFirestore(realRates, 'BACKUP_RESTORE', 'BACKUP_RESTORE');
  }
  await commitCollectionChunked(COLLECTIONS.CHARGE_MASTERS, data.chargeMasters || [], COLLECTION_SCHEMA_VERSIONS.chargeMasters);

  // 5. Batch contracts, shipments, pricingPolicies, communications, and followUps
  await Promise.all([
    commitCollectionChunked('contracts', data.contracts || []),
    commitCollectionChunked('shipments', data.shipments || []),
    commitCollectionChunked('pricingPolicies', data.pricingPolicies || []),
    commitCollectionChunked('quotationCommunications', data.communications || []),
    commitCollectionChunked('quotationFollowUps', data.followUps || []),
  ]);

  // 6. Company settings
  if (data.companySettings) {
    await saveCompanyProfileToFirestore(data.companySettings);
  }
}

/**
 * =========================================================================
 * 12. USER UI PREFERENCES (PINNED FAVORITES, EXPANDED GROUPS, SIDEBAR)
 * =========================================================================
 */

export interface UserUiPreferences {
  pinnedNavIds?: string[];
  expandedGroups?: Record<string, boolean>;
  sidebarCollapsed?: boolean;
  sidebarMinimalMode?: boolean;
  workbenchLayout?: 'SPLIT' | 'STACKED';
  salesHudCollapsed?: boolean;
  smartSurchargeGuideDismissed?: boolean;
  hiddenRoutePresetIds?: string[];
  activeCompanyId?: string;
  _updatedAt?: any;
}

/**
 * Persists user UI preferences (such as pinned favorites) to Firestore
 */
export async function saveUserPreferencesToFirestore(prefs: Partial<UserUiPreferences>): Promise<void> {
  if (!db) return;
  try {
    const docRef = doc(db, COLLECTIONS.SETTINGS, 'ui_preferences');
    await setDoc(docRef, {
      ...prefs,
      _updatedAt: serverTimestamp(),
    }, { merge: true });
  } catch (error) {
    console.warn('[firestoreService] Save user preferences notice:', error);
  }
}

/**
 * Retrieves user UI preferences from Firestore
 */
export async function getUserPreferencesFromFirestore(): Promise<UserUiPreferences | null> {
  if (!db) return null;
  try {
    const docRef = doc(db, COLLECTIONS.SETTINGS, 'ui_preferences');
    const docSnap = await getDoc(docRef);
    if (docSnap.exists()) {
      return docSnap.data() as UserUiPreferences;
    }
    return null;
  } catch (error) {
    console.warn('[firestoreService] Get user preferences notice:', error);
    return null;
  }
}

/**
 * Subscribes to real-time changes in user UI preferences across all devices
 */
export function subscribeToUserPreferences(onUpdate: (prefs: UserUiPreferences) => void): () => void {
  if (!db) return () => {};
  try {
    const docRef = doc(db, COLLECTIONS.SETTINGS, 'ui_preferences');
    return onSnapshot(docRef, (docSnap) => {
      if (docSnap.exists()) {
        const data = docSnap.data() as UserUiPreferences;
        onUpdate(data);
      }
    }, (err) => {
      console.warn('[firestoreService] Live user preferences listener notice:', err);
    });
  } catch (error) {
    console.warn('[firestoreService] Could not attach listener to ui_preferences:', error);
    return () => {};
  }
}



