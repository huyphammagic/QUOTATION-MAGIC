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
import { CompanyProfile, FeeCategory, QuoteData } from '../../types/logistics';
import { DebitNoteItem, DebitNoteRecord } from '../../types/debitNote';
import { ShipmentRecord, ShipmentStatus } from '../../types/shipment';
import {
  createDebitNoteFromQuote,
  DEFAULT_DEBIT_NOTE_BANKS,
  DebitNoteService,
  recalculateDebitNote,
  registerDebitNoteSavedHook,
} from '../debitNote/debitNoteService';
import {
  CompanyAccountBreakdownGroup,
  DisbursementAuditEntry,
  DisbursementCategory,
  DisbursementFundingSource,
  DisbursementStatus,
  DisbursementSummaryMetrics,
  ExpenseInvoiceDocType,
  PersonalReimbursementQueueGroup,
  PersonalReimbursementStatus,
  ShipmentDisbursementRecord,
} from '../../types/shipmentDisbursement';
import { loadCompanyProfile } from '../../utils/storage';

const DISBURSEMENTS_COLLECTION = 'shipmentDisbursements';
const CURRENT_SCHEMA_VERSION = 2;

// Prevent feedback loops when applying remote snapshots
let isApplyingRemoteSnapshot = false;

/**
 * Recursively removes undefined keys so Firestore never rejects payloads
 */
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

function mapCategoryToFeeCategory(category: DisbursementCategory): FeeCategory {
  switch (category) {
    case 'CUSTOMS_TAX_FEE':
    case 'INSPECTION':
      return 'CUSTOMS';
    case 'PORT_LOLO':
    case 'DO_BL_FEE':
      return 'LOCAL_CHARGE';
    case 'DEM_DET_STORAGE':
      return 'SURCHARGE';
    case 'TRUCKING_ADVANCE':
      return 'TRUCKING';
    case 'LABOR_HANDLING':
      return 'HANDLING';
    default:
      return 'OTHER';
  }
}

export function recalculateDisbursementTotals<
  T extends Pick<
    ShipmentDisbursementRecord,
    'quantity' | 'unitPrice' | 'currency' | 'vatRate' | 'exchangeRate'
  >
>(
  input: T
): T & {
  amount: number;
  vatAmount: number;
  totalAmount: number;
  totalVndEquivalent: number;
  totalUsdEquivalent: number;
} {
  const qty = Math.max(0, Number(input.quantity) || 0);
  const price = Math.max(0, Number(input.unitPrice) || 0);
  const vatRate = Math.max(0, Number(input.vatRate) || 0);
  const exRate = Number(input.exchangeRate) > 0 ? Number(input.exchangeRate) : 25400;

  const amount =
    input.currency === 'VND' ? Math.round(qty * price) : Math.round(qty * price * 100) / 100;
  const vatAmount =
    input.currency === 'VND'
      ? Math.round((amount * vatRate) / 100)
      : Math.round(((amount * vatRate) / 100) * 100) / 100;
  const totalAmount =
    input.currency === 'VND'
      ? Math.round(amount + vatAmount)
      : Math.round((amount + vatAmount) * 100) / 100;

  const totalVndEquivalent =
    input.currency === 'VND' ? totalAmount : Math.round(totalAmount * exRate);
  const totalUsdEquivalent =
    input.currency === 'USD'
      ? totalAmount
      : Math.round((totalAmount / exRate) * 100) / 100;

  return {
    ...input,
    quantity: qty,
    unitPrice: price,
    vatRate,
    exchangeRate: exRate,
    amount,
    vatAmount,
    totalAmount,
    totalVndEquivalent,
    totalUsdEquivalent,
  };
}

/**
 * Non-blocking Firestore persistence mirror (writes in background, preserves 0ms UI speed)
 */
async function syncDisbursementToFirestore(record: ShipmentDisbursementRecord): Promise<void> {
  if (!db) return;
  if (STRICT_REAL_DATA_ONLY && isSyntheticRecord(record)) {
    throw new Error('STRICT_REAL_DATA_GUARD: Synthetic disbursement cannot persist to Firestore.');
  }

  const docPath = `${DISBURSEMENTS_COLLECTION}/${record.id}`;
  try {
    const cleanPayload = stripUndefinedDeep({
      ...record,
      schemaVersion: record.schemaVersion || CURRENT_SCHEMA_VERSION,
      _schemaVersion: CURRENT_SCHEMA_VERSION,
      _deleted: record._deleted === true,
      _updatedAt: serverTimestamp(),
    });
    await setDoc(doc(db, DISBURSEMENTS_COLLECTION, record.id), cleanPayload, { merge: true });
  } catch (err) {
    console.warn('[ShipmentDisbursementService] Background Firestore sync warning:', err);
    try {
      handleFirestoreError(err, OperationType.WRITE, docPath);
    } catch {
      // Swallowed intentionally after diagnostic log so offline/local Cloud Vault workflow remains non-blocking
    }
  }
}

function readAllRaw(): ShipmentDisbursementRecord[] {
  const list = getModuleData<ShipmentDisbursementRecord[]>('shipment_disbursements', []);
  return Array.isArray(list) ? list : [];
}

function writeAllRaw(
  list: ShipmentDisbursementRecord[],
  options?: { skipUpload?: boolean; immediate?: boolean }
): ShipmentDisbursementRecord[] {
  return setModuleData<ShipmentDisbursementRecord[]>('shipment_disbursements', list, options);
}

/**
 * Dispatches lightweight custom event so UI badges update immediately without polling
 */
function notifyDisbursementsUpdated(shipmentId?: string): void {
  if (typeof window !== 'undefined') {
    window.dispatchEvent(
      new CustomEvent('shipment-disbursements-updated', { detail: { shipmentId } })
    );
  }
}

export function resolveFundingSource(
  r: Partial<ShipmentDisbursementRecord>
): DisbursementFundingSource {
  if (r.fundingSource === 'COMPANY_ACCOUNT' || r.fundingSource === 'PERSONAL_ACCOUNT') {
    return r.fundingSource;
  }
  const adv = (r.advancedBy || '').toLowerCase();
  if (
    adv.includes('công ty') ||
    adv.includes('cong ty') ||
    adv.includes('company') ||
    adv.includes('quỹ') ||
    adv.includes('quy ') ||
    adv.includes('vcb') ||
    adv.includes('vietcombank') ||
    adv.includes('acb') ||
    adv.includes('techcombank') ||
    adv.includes('bidv')
  ) {
    return 'COMPANY_ACCOUNT';
  }
  return 'PERSONAL_ACCOUNT';
}

export function resolveInvoiceDocType(
  r: Partial<ShipmentDisbursementRecord>
): ExpenseInvoiceDocType {
  if (
    r.invoiceDocType === 'VAT_INVOICE' ||
    r.invoiceDocType === 'NON_VAT_RECEIPT' ||
    r.invoiceDocType === 'NO_RECEIPT'
  ) {
    return r.invoiceDocType;
  }
  return (Number(r.vatRate) || 0) > 0 ? 'VAT_INVOICE' : 'NON_VAT_RECEIPT';
}

export function resolveReimbursementStatus(
  r: Partial<ShipmentDisbursementRecord>
): PersonalReimbursementStatus {
  if (r.reimbursementStatus) {
    return r.reimbursementStatus;
  }
  if (r.fundingSource === 'PERSONAL_ACCOUNT') {
    return 'PENDING_REIMBURSE';
  }
  return 'NOT_APPLICABLE';
}

export const ShipmentDisbursementService = {
  /**
   * 0ms synchronous RAM read from Cloud Vault
   */
  getAllDisbursements(companyId?: string): ShipmentDisbursementRecord[] {
    const raw = readAllRaw();
    const effectiveCompany = (companyId || '').trim();
    return raw
      .filter((r) => {
        if (!r || r._deleted === true) return false;
        if (STRICT_REAL_DATA_ONLY && isSyntheticRecord(r)) return false;
        if (effectiveCompany && r.companyId && r.companyId !== effectiveCompany && effectiveCompany !== 'company_profile') {
          return true; // Allow cross-company visibility when workspace shares company_profile
        }
        return true;
      })
      .sort((a, b) => (b.disbursementDate || b.createdAt).localeCompare(a.disbursementDate || a.createdAt));
  },

  getDisbursementsForShipment(shipmentId: string): ShipmentDisbursementRecord[] {
    if (!shipmentId) return [];
    return this.getAllDisbursements().filter((r) => r.shipmentId === shipmentId);
  },

  getDisbursementsForContext(params: {
    shipmentId?: string;
    quotationId?: string;
    quotationNumber?: string;
  }): ShipmentDisbursementRecord[] {
    const all = this.getAllDisbursements();
    return all.filter((r) => {
      if (params.shipmentId && r.shipmentId === params.shipmentId) return true;
      if (params.quotationId && r.quotationId === params.quotationId) return true;
      if (params.quotationNumber && r.quotationNumber === params.quotationNumber) return true;
      return false;
    });
  },

  getUnbilledDisbursementsForContext(params: {
    shipmentId?: string;
    quotationId?: string;
    quotationNumber?: string;
  }): ShipmentDisbursementRecord[] {
    return this.getDisbursementsForContext(params).filter(
      (r) => r.isReimbursable && r.status === 'UNBILLED'
    );
  },

  /**
   * Creates or updates a single disbursement record with full audit trail & zero-slowdown sync
   */
  upsertDisbursement(
    draft: Omit<
      ShipmentDisbursementRecord,
      | 'id'
      | 'schemaVersion'
      | 'status'
      | 'amount'
      | 'vatAmount'
      | 'totalAmount'
      | 'totalVndEquivalent'
      | 'totalUsdEquivalent'
      | 'auditTrail'
      | 'createdAt'
      | 'updatedAt'
    > & {
      id?: string;
      status?: DisbursementStatus;
      auditTrail?: DisbursementAuditEntry[];
      createdAt?: string;
      updatedAt?: string;
    },
    actorName = 'Logistics Operator'
  ): ShipmentDisbursementRecord {
    const list = readAllRaw();
    const existingIdx = draft.id ? list.findIndex((r) => r.id === draft.id) : -1;
    const existing = existingIdx >= 0 ? list[existingIdx] : null;
    const nowIso = new Date().toISOString();

    const calculated = recalculateDisbursementTotals({
      quantity: draft.quantity,
      unitPrice: draft.unitPrice,
      currency: draft.currency,
      vatRate: draft.vatRate,
      exchangeRate: draft.exchangeRate,
    });

    // Enforce consistent status with reimbursable flag
    let resolvedStatus: DisbursementStatus = draft.status || existing?.status || 'UNBILLED';
    if (!draft.isReimbursable) {
      resolvedStatus = 'INTERNAL_ABSORBED';
    } else if (resolvedStatus === 'INTERNAL_ABSORBED') {
      resolvedStatus = 'UNBILLED';
    }

    const resolvedSource: DisbursementFundingSource =
      draft.fundingSource || existing?.fundingSource || resolveFundingSource(draft);

    let resolvedReimbStatus: PersonalReimbursementStatus;
    if (resolvedSource === 'COMPANY_ACCOUNT') {
      resolvedReimbStatus = 'NOT_APPLICABLE';
    } else {
      const candidate =
        draft.reimbursementStatus || existing?.reimbursementStatus || 'PENDING_REIMBURSE';
      resolvedReimbStatus = candidate === 'NOT_APPLICABLE' ? 'PENDING_REIMBURSE' : candidate;
    }

    const resolvedDocType: ExpenseInvoiceDocType =
      draft.invoiceDocType ||
      existing?.invoiceDocType ||
      ((Number(draft.vatRate) || 0) > 0 ? 'VAT_INVOICE' : 'NON_VAT_RECEIPT');

    const sourceTag =
      resolvedSource === 'COMPANY_ACCOUNT'
        ? `TK Công ty${draft.fundingAccountName ? `: ${draft.fundingAccountName}` : ''}`
        : `TK Cá nhân${draft.payerPersonName || draft.advancedBy ? `: ${draft.payerPersonName || draft.advancedBy}` : ''}`;

    const auditEntry: DisbursementAuditEntry = {
      at: nowIso,
      by: actorName,
      action: existing ? 'UPDATED' : 'CREATED',
      detail: existing
        ? `Cập nhật chi phí "${draft.title}" (${calculated.totalAmount.toLocaleString()} ${draft.currency} • ${sourceTag})`
        : `Ghi nhận chi phí "${draft.title}" (${calculated.totalAmount.toLocaleString()} ${draft.currency} • ${sourceTag})`,
    };

    const nextRecord: ShipmentDisbursementRecord = {
      ...existing,
      ...draft,
      ...calculated,
      id: existing?.id || draft.id || `disb_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
      schemaVersion: CURRENT_SCHEMA_VERSION,
      expenseScope: draft.expenseScope || existing?.expenseScope || 'SHIPMENT',
      fundingSource: resolvedSource,
      fundingAccountName:
        resolvedSource === 'COMPANY_ACCOUNT'
          ? (draft.fundingAccountName || existing?.fundingAccountName || 'Tài khoản Công ty').trim()
          : undefined,
      fundingAccountNumber:
        resolvedSource === 'COMPANY_ACCOUNT'
          ? (draft.fundingAccountNumber ?? existing?.fundingAccountNumber)?.trim() || undefined
          : undefined,
      payerPersonName:
        resolvedSource === 'PERSONAL_ACCOUNT'
          ? (draft.payerPersonName || draft.advancedBy || existing?.payerPersonName || actorName).trim()
          : undefined,
      personalBankInfo:
        resolvedSource === 'PERSONAL_ACCOUNT'
          ? (draft.personalBankInfo ?? existing?.personalBankInfo)?.trim() || undefined
          : undefined,
      invoiceDocType: resolvedDocType,
      reimbursementStatus: resolvedReimbStatus,
      reimbursedAt:
        resolvedReimbStatus === 'REIMBURSED' || resolvedReimbStatus === 'OFFSET_ADVANCE'
          ? draft.reimbursedAt || existing?.reimbursedAt || nowIso.split('T')[0]
          : undefined,
      reimbursementRef:
        resolvedReimbStatus === 'REIMBURSED' || resolvedReimbStatus === 'OFFSET_ADVANCE'
          ? draft.reimbursementRef ?? existing?.reimbursementRef
          : undefined,
      reimbursedFromAccount:
        resolvedReimbStatus === 'REIMBURSED' || resolvedReimbStatus === 'OFFSET_ADVANCE'
          ? draft.reimbursedFromAccount ?? existing?.reimbursedFromAccount
          : undefined,
      reimbursedBy:
        resolvedReimbStatus === 'REIMBURSED' || resolvedReimbStatus === 'OFFSET_ADVANCE'
          ? draft.reimbursedBy || existing?.reimbursedBy || actorName
          : undefined,
      status: resolvedStatus,
      auditTrail: [auditEntry, ...(existing?.auditTrail || draft.auditTrail || [])].slice(0, 30),
      createdBy: existing?.createdBy || draft.createdBy || actorName,
      createdAt: existing?.createdAt || draft.createdAt || nowIso,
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
    notifyDisbursementsUpdated(nextRecord.shipmentId);
    syncDisbursementToFirestore(nextRecord).catch(() => {});

    return nextRecord;
  },

  /**
   * Quick status change (Mark Recovered, Offset, Reopen Unbilled)
   */
  updateDisbursementStatus(
    id: string,
    nextStatus: DisbursementStatus,
    actorName = 'Logistics Operator',
    extra?: { paymentReference?: string; note?: string }
  ): ShipmentDisbursementRecord | null {
    const list = readAllRaw();
    const idx = list.findIndex((r) => r.id === id);
    if (idx < 0) return null;

    const existing = list[idx];
    const nowIso = new Date().toISOString();
    const auditAction: DisbursementAuditEntry['action'] =
      nextStatus === 'RECOVERED'
        ? 'RECOVERED'
        : nextStatus === 'OFFSET'
        ? 'OFFSET'
        : nextStatus === 'BILLED_ON_DEBIT_NOTE'
        ? 'BILLED_TO_DN'
        : 'REOPENED';

    const detailMsg =
      extra?.note ||
      (nextStatus === 'RECOVERED'
        ? `Xác nhận đã thu hồi hoàn ứng${extra?.paymentReference ? ` (Ref: ${extra.paymentReference})` : ''}`
        : nextStatus === 'OFFSET'
        ? 'Đã đối trừ vào công nợ / quyết toán với khách'
        : nextStatus === 'UNBILLED'
        ? 'Chuyển lại trạng thái Chưa xuất Debit Note'
        : `Chuyển trạng thái sang ${nextStatus}`);

    const updated: ShipmentDisbursementRecord = {
      ...existing,
      status: nextStatus,
      isReimbursable: nextStatus === 'INTERNAL_ABSORBED' ? false : true,
      recoveredAt:
        nextStatus === 'RECOVERED' || nextStatus === 'OFFSET'
          ? existing.recoveredAt || nowIso
          : undefined,
      paymentReference: extra?.paymentReference ?? existing.paymentReference,
      auditTrail: [
        { at: nowIso, by: actorName, action: auditAction, detail: detailMsg },
        ...(existing.auditTrail || []),
      ].slice(0, 30),
      updatedAt: nowIso,
    };

    const nextList = [...list];
    nextList[idx] = updated;
    writeAllRaw(nextList);
    notifyDisbursementsUpdated(updated.shipmentId);
    syncDisbursementToFirestore(updated).catch(() => {});

    return updated;
  },

  /**
   * Mandatory soft-delete (never hard-delete on Firestore)
   */
  softDeleteDisbursement(id: string, actorName = 'Logistics Operator'): boolean {
    const list = readAllRaw();
    const idx = list.findIndex((r) => r.id === id);
    if (idx < 0) return false;

    const existing = list[idx];
    const nowIso = new Date().toISOString();
    const deletedEntry: DisbursementAuditEntry = {
      at: nowIso,
      by: actorName,
      action: 'DELETED',
      detail: `Xóa mềm khoản chi hộ "${existing.title}"`,
    };
    const softDeleted: ShipmentDisbursementRecord = {
      ...existing,
      _deleted: true,
      updatedAt: nowIso,
      auditTrail: [deletedEntry, ...(existing.auditTrail || [])].slice(0, 30),
    };

    const nextList = [...list];
    nextList[idx] = softDeleted;
    writeAllRaw(nextList);
    notifyDisbursementsUpdated(existing.shipmentId);
    syncDisbursementToFirestore(softDeleted).catch(() => {});

    return true;
  },

  /**
   * Converts a disbursement record into a DebitNoteItem linked 1-to-1 via disbursementId
   */
  toDebitNoteItem(d: ShipmentDisbursementRecord): DebitNoteItem {
    const noteParts: string[] = [];
    if (d.receiptRef) noteParts.push(`Chứng từ: ${d.receiptRef}`);
    if (d.payeeName) noteParts.push(`Chi cho: ${d.payeeName}`);
    if (d.notes) noteParts.push(d.notes);

    return {
      id: `dni_disb_${d.id}`,
      code: d.code || 'DISB',
      description: d.title,
      descriptionEn: d.title,
      category: mapCategoryToFeeCategory(d.category),
      unit: d.unit || 'lô',
      quantity: d.quantity || 1,
      currency: d.currency,
      unitPrice: d.unitPrice,
      amount: d.amount,
      vatRate: d.vatRate,
      vatAmount: d.vatAmount,
      totalAmount: d.totalAmount,
      exchangeRate: d.exchangeRate,
      isCustomCharge: true,
      chargeKind: d.category === 'OTHER' || d.code?.startsWith('INC_') ? 'INCIDENTAL' : 'DISBURSEMENT',
      disbursementId: d.id,
      receiptRef: d.receiptRef,
      notes: noteParts.join(' • ') || undefined,
    };
  },

  /**
   * Part 3: 1-Click Push selected unbilled disbursements into an existing or new Debit Note
   */
  pushDisbursementsToDebitNote(params: {
    shipment: ShipmentRecord;
    quote?: QuoteData | null;
    disbursementIds: string[];
    targetDebitNoteId?: string;
    createMode?: 'APPEND_EXISTING' | 'NEW_DISBURSEMENT_ONLY' | 'NEW_FROM_QUOTE_AND_DISBURSEMENTS';
    exchangeRate?: number;
    companyProfile?: CompanyProfile;
    actorName?: string;
  }): {
    debitNote: DebitNoteRecord;
    pushedCount: number;
    updatedDisbursements: ShipmentDisbursementRecord[];
  } {
    const {
      shipment,
      quote,
      disbursementIds,
      targetDebitNoteId,
      createMode = targetDebitNoteId ? 'APPEND_EXISTING' : 'NEW_DISBURSEMENT_ONLY',
      exchangeRate = shipment.quotationSnapshot?.exchangeRate || quote?.exchangeRate || 25400,
      companyProfile,
      actorName = 'Kế toán / OPS',
    } = params;

    const all = readAllRaw();
    const idSet = new Set(disbursementIds);
    const targets = all.filter(
      (r) =>
        !r._deleted &&
        r.shipmentId === shipment.id &&
        idSet.has(r.id) &&
        r.isReimbursable &&
        r.status === 'UNBILLED'
    );

    if (targets.length === 0) {
      throw new Error('Không có khoản chi hộ hợp lệ (Chưa xuất D/N) nào được chọn.');
    }

    const newDnItems = targets.map((d) => this.toDebitNoteItem(d));
    let targetDn: DebitNoteRecord | null = null;

    if (targetDebitNoteId) {
      targetDn = DebitNoteService.getDebitNoteById(targetDebitNoteId);
    }

    if (targetDn && createMode === 'APPEND_EXISTING') {
      const existingDisbIds = new Set(
        targetDn.items.map((it) => it.disbursementId).filter(Boolean)
      );
      const uniqueNewItems = newDnItems.filter(
        (it) => !it.disbursementId || !existingDisbIds.has(it.disbursementId)
      );
      targetDn = DebitNoteService.saveDebitNote({
        ...targetDn,
        shipmentId: targetDn.shipmentId || shipment.id,
        shipmentNumber: targetDn.shipmentNumber || shipment.shipmentNumber,
        items: [...targetDn.items, ...uniqueNewItems],
      });
    } else {
      const existingForContext = DebitNoteService.getDebitNotesForShipment(
        shipment.id,
        shipment.quotationId
      );
      const nextSuffix = String(existingForContext.length + 1).padStart(2, '0');

      if (quote) {
        const baseDn = createDebitNoteFromQuote(quote, nextSuffix);
        const items =
          createMode === 'NEW_FROM_QUOTE_AND_DISBURSEMENTS'
            ? [...baseDn.items, ...newDnItems]
            : newDnItems;
        targetDn = DebitNoteService.saveDebitNote({
          ...baseDn,
          shipmentId: shipment.id,
          shipmentNumber: shipment.shipmentNumber,
          debitNoteNumber:
            createMode === 'NEW_DISBURSEMENT_ONLY'
              ? `DN-CHIHO-${shipment.shipmentNumber.replace(/^SHP-/, '')}-${nextSuffix}`
              : baseDn.debitNoteNumber,
          shipment: {
            ...baseDn.shipment,
            blNumber: shipment.blAwbNumber || baseDn.shipment.blNumber,
            bookingNumber: shipment.bookingNumber || baseDn.shipment.bookingNumber,
            vesselVoyage: shipment.vesselFlightName
              ? `${shipment.vesselFlightName}${shipment.voyageFlightNumber ? ` / ${shipment.voyageFlightNumber}` : ''}`
              : baseDn.shipment.vesselVoyage,
            pol: shipment.origin || baseDn.shipment.pol,
            pod: shipment.destination || baseDn.shipment.pod,
            carrier: shipment.carrierName || baseDn.shipment.carrier,
          },
          items,
          specialNotes:
            createMode === 'NEW_DISBURSEMENT_ONLY'
              ? `Giấy báo nợ thu hoàn ứng chi phí chi hộ cho lô hàng ${shipment.shipmentNumber}. ${baseDn.specialNotes || ''}`
              : baseDn.specialNotes,
        });
      } else {
        // Shipment created manually without a Quote: construct full standalone DebitNoteRecord
        const now = new Date();
        const issueDate = now.toISOString().split('T')[0];
        const dueDate = new Date(now.getTime() + 3 * 86400000).toISOString().split('T')[0];
        const profile = companyProfile || loadCompanyProfile();
        const debitNoteNumber = `DN-CHIHO-${shipment.shipmentNumber.replace(/^SHP-/, '')}-${nextSuffix}`;

        const standaloneDraft: DebitNoteRecord = {
          id: `dn_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
          debitNoteNumber,
          quotationId: shipment.quotationId || shipment.id,
          quotationNumber: shipment.quotationNumber || shipment.shipmentNumber,
          shipmentId: shipment.id,
          shipmentNumber: shipment.shipmentNumber,
          version: 1,
          issueDate,
          dueDate,
          status: 'ISSUED',
          currency: 'VND',
          exchangeRate,
          exchangeRateSource: 'Tỷ giá quy đổi theo thời điểm xuất Debit Note chi hộ',
          customer: {
            id: shipment.customerId,
            customerName: shipment.customerName,
            companyName: shipment.customerName,
            taxId: '',
            contactPerson: shipment.customerName,
            email: '',
            phone: '',
            address: '',
            salesPerson: shipment.assignedToName || actorName,
          },
          company: profile,
          shipment: {
            mode: shipment.serviceMode,
            pol: shipment.origin,
            pod: shipment.destination,
            carrier: shipment.carrierName || '',
            vesselVoyage: shipment.vesselFlightName
              ? `${shipment.vesselFlightName}${shipment.voyageFlightNumber ? ` / ${shipment.voyageFlightNumber}` : ''}`
              : '',
            blNumber: shipment.blAwbNumber || '',
            bookingNumber: shipment.bookingNumber || '',
            containerSealNo:
              shipment.containers?.map((c) => c.containerNumber).filter(Boolean).join(', ') || '',
            cargoDescription: shipment.commodity || 'General Cargo',
            grossWeightKg: shipment.grossWeightKg,
            volumeCbm: shipment.volumeCbm,
            packages: `${shipment.packageQuantity || shipment.containers?.length || 1} ${shipment.packageType || 'Pkgs'}`,
            etd: shipment.etdActual || shipment.etdPlanned,
            eta: shipment.etaActual || shipment.etaPlanned,
          },
          items: newDnItems,
          subtotalUsd: 0,
          subtotalVnd: 0,
          vatTotalUsd: 0,
          vatTotalVnd: 0,
          grandTotalUsd: 0,
          grandTotalVnd: 0,
          finalAmountToPay: 0,
          finalCurrency: 'VND',
          amountInWordsVi: '',
          amountInWordsEn: '',
          bankAccountVnd: DEFAULT_DEBIT_NOTE_BANKS.vnd,
          bankAccountUsd: DEFAULT_DEBIT_NOTE_BANKS.usd,
          paymentTerms:
            'Thanh toán hoàn ứng chi phí chi hộ trong vòng 03 ngày làm việc kể từ ngày phát hành Debit Note.',
          specialNotes: `Nội dung chuyển khoản: "${debitNoteNumber} ${shipment.customerName}".`,
          bankChargeClause:
            "Mọi chi phí chuyển tiền ngân hàng do bên thanh toán chịu (OUR) / All banking charges are for payer's account (OUR).",
          preparedBy: actorName,
          approvedBy: 'Kế toán trưởng (Chief Accountant)',
          createdAt: now.toISOString(),
          updatedAt: now.toISOString(),
        };
        targetDn = DebitNoteService.saveDebitNote(recalculateDebitNote(standaloneDraft));
      }
    }

    // Update all pushed disbursement records -> BILLED_ON_DEBIT_NOTE
    const nowIso = new Date().toISOString();
    const updatedRecords: ShipmentDisbursementRecord[] = [];
    const nextAll = all.map((r) => {
      if (!idSet.has(r.id) || r._deleted || r.shipmentId !== shipment.id) return r;
      if (!r.isReimbursable || r.status !== 'UNBILLED') return r;

      const billedEntry: DisbursementAuditEntry = {
        at: nowIso,
        by: actorName,
        action: 'BILLED_TO_DN',
        detail: `Đã đẩy sang Debit Note ${targetDn!.debitNoteNumber}`,
      };
      const updated: ShipmentDisbursementRecord = {
        ...r,
        status: 'BILLED_ON_DEBIT_NOTE',
        debitNoteId: targetDn!.id,
        debitNoteNumber: targetDn!.debitNoteNumber,
        billedAt: nowIso,
        updatedAt: nowIso,
        auditTrail: [billedEntry, ...(r.auditTrail || [])].slice(0, 30),
      };
      updatedRecords.push(updated);
      syncDisbursementToFirestore(updated).catch(() => {});
      return updated;
    });

    writeAllRaw(nextAll);
    notifyDisbursementsUpdated(shipment.id);

    return {
      debitNote: targetDn!,
      pushedCount: updatedRecords.length,
      updatedDisbursements: updatedRecords,
    };
  },

  /**
   * Marks disbursements attached to a Debit Note as BILLED_ON_DEBIT_NOTE when pulled directly from DebitNoteModal
   */
  markDisbursementsAsBilledToDebitNote(
    disbursementIds: string[],
    debitNote: DebitNoteRecord,
    actorName = 'Kế toán'
  ): number {
    if (disbursementIds.length === 0) return 0;
    const all = readAllRaw();
    const idSet = new Set(disbursementIds);
    const nowIso = new Date().toISOString();
    let count = 0;

    const nextAll = all.map((r) => {
      if (!idSet.has(r.id) || r._deleted) return r;
      if (r.status === 'BILLED_ON_DEBIT_NOTE' && r.debitNoteId === debitNote.id) return r;
      count++;
      const entryAction: DisbursementAuditEntry['action'] =
        debitNote.status === 'PAID' ? 'RECOVERED' : 'BILLED_TO_DN';
      const linkEntry: DisbursementAuditEntry = {
        at: nowIso,
        by: actorName,
        action: entryAction,
        detail: `Liên kết vào Debit Note ${debitNote.debitNoteNumber}`,
      };
      const updated: ShipmentDisbursementRecord = {
        ...r,
        status: debitNote.status === 'PAID' ? 'RECOVERED' : 'BILLED_ON_DEBIT_NOTE',
        debitNoteId: debitNote.id,
        debitNoteNumber: debitNote.debitNoteNumber,
        billedAt: r.billedAt || nowIso,
        recoveredAt: debitNote.status === 'PAID' ? r.recoveredAt || nowIso : r.recoveredAt,
        updatedAt: nowIso,
        auditTrail: [linkEntry, ...(r.auditTrail || [])].slice(0, 30),
      };
      syncDisbursementToFirestore(updated).catch(() => {});
      return updated;
    });

    if (count > 0) {
      writeAllRaw(nextAll);
      notifyDisbursementsUpdated();
    }
    return count;
  },

  /**
   * Auto-syncs linked disbursements when a Debit Note is marked PAID
   */
  syncDisbursementsOnDebitNoteSaved(dn: DebitNoteRecord): number {
    if (dn.status !== 'PAID') return 0;

    const linkedItemDisbIds = new Set(
      (dn.items || []).map((it) => it.disbursementId).filter(Boolean) as string[]
    );
    const all = readAllRaw();
    const nowIso = new Date().toISOString();
    let changed = 0;

    const nextAll = all.map((r) => {
      if (r._deleted || !r.isReimbursable) return r;
      const matchesDn = r.debitNoteId === dn.id || linkedItemDisbIds.has(r.id);
      if (!matchesDn) return r;
      if (r.status === 'RECOVERED' || r.status === 'OFFSET') return r;

      changed++;
      const paidEntry: DisbursementAuditEntry = {
        at: nowIso,
        by: 'Tự động từ Debit Note',
        action: 'RECOVERED',
        detail: `Tự động hoàn ứng vì Debit Note ${dn.debitNoteNumber} đã chuyển sang PAID`,
      };
      const updated: ShipmentDisbursementRecord = {
        ...r,
        status: 'RECOVERED',
        debitNoteId: dn.id,
        debitNoteNumber: dn.debitNoteNumber,
        recoveredAt: dn.paidDate || nowIso,
        paymentReference: dn.paymentReference || dn.debitNoteNumber,
        updatedAt: nowIso,
        auditTrail: [paidEntry, ...(r.auditTrail || [])].slice(0, 30),
      };
      syncDisbursementToFirestore(updated).catch(() => {});
      return updated;
    });

    if (changed > 0) {
      writeAllRaw(nextAll);
      notifyDisbursementsUpdated();
    }
    return changed;
  },

  /**
   * Batch reimburse personal account expenses from a Company bank/cash account
   */
  markPersonalExpensesReimbursed(
    ids: string[],
    details: {
      reimbursedAt?: string;
      reimbursementRef?: string;
      reimbursedFromAccount?: string;
      status?: 'REIMBURSED' | 'OFFSET_ADVANCE';
      note?: string;
    },
    actorName = 'Kế toán'
  ): ShipmentDisbursementRecord[] {
    if (!ids || ids.length === 0) return [];
    const list = readAllRaw();
    const idSet = new Set(ids);
    const nowIso = new Date().toISOString();
    const paidDate = details.reimbursedAt || nowIso.split('T')[0];
    const targetStatus: PersonalReimbursementStatus = details.status || 'REIMBURSED';
    const updatedItems: ShipmentDisbursementRecord[] = [];

    const nextList = list.map((r) => {
      if (!r || r._deleted || !idSet.has(r.id)) return r;
      const actionLabel =
        targetStatus === 'OFFSET_ADVANCE'
          ? 'Cấn trừ tạm ứng cá nhân'
          : `Công ty đã hoàn trả tiền cho cá nhân${details.reimbursedFromAccount ? ` từ ${details.reimbursedFromAccount}` : ''}`;
      const refText = details.reimbursementRef ? ` • UNC/Ref: ${details.reimbursementRef}` : '';
      const entry: DisbursementAuditEntry = {
        at: nowIso,
        by: actorName,
        action: 'REIMBURSED',
        detail: `${actionLabel}${refText}${details.note ? ` • ${details.note}` : ''}`,
      };
      const updated: ShipmentDisbursementRecord = {
        ...r,
        fundingSource: 'PERSONAL_ACCOUNT',
        reimbursementStatus: targetStatus,
        reimbursedAt: paidDate,
        reimbursementRef: details.reimbursementRef?.trim() || r.reimbursementRef,
        reimbursedFromAccount:
          details.reimbursedFromAccount?.trim() || r.reimbursedFromAccount || 'Tài khoản Công ty',
        reimbursedBy: actorName,
        updatedAt: nowIso,
        auditTrail: [entry, ...(r.auditTrail || [])].slice(0, 30),
      };
      updatedItems.push(updated);
      syncDisbursementToFirestore(updated).catch(() => {});
      return updated;
    });

    if (updatedItems.length > 0) {
      writeAllRaw(nextList);
      notifyDisbursementsUpdated();
    }
    return updatedItems;
  },

  /**
   * Returns distinct Company bank / cash account options from CompanyProfile + historical entries
   */
  getCompanyBankOptions(companyProfile?: CompanyProfile): { name: string; accountNumber?: string }[] {
    const options: { name: string; accountNumber?: string }[] = [];
    const seen = new Set<string>();

    const addOption = (name?: string, accountNumber?: string) => {
      const cleanName = (name || '').trim();
      if (!cleanName) return;
      const key = cleanName.toLowerCase();
      if (seen.has(key)) return;
      seen.add(key);
      options.push({ name: cleanName, accountNumber: accountNumber?.trim() || undefined });
    };

    if (companyProfile?.bankName) {
      addOption(`${companyProfile.bankName} (TK Công ty)`, companyProfile.bankAccountNo);
    }
    if (DEFAULT_DEBIT_NOTE_BANKS?.vnd?.bankName) {
      addOption(
        `${DEFAULT_DEBIT_NOTE_BANKS.vnd.bankName} (VND)`,
        DEFAULT_DEBIT_NOTE_BANKS.vnd.accountNumber
      );
    }
    if (DEFAULT_DEBIT_NOTE_BANKS?.usd?.bankName) {
      addOption(
        `${DEFAULT_DEBIT_NOTE_BANKS.usd.bankName} (USD)`,
        DEFAULT_DEBIT_NOTE_BANKS.usd.accountNumber
      );
    }

    addOption('Vietcombank Công ty');
    addOption('ACB Công ty');
    addOption('Techcombank Công ty');
    addOption('Quỹ Tiền Mặt Công Ty (Petty Cash)');

    const all = this.getAllDisbursements();
    for (const r of all) {
      if (r.fundingSource === 'COMPANY_ACCOUNT' && r.fundingAccountName) {
        addOption(r.fundingAccountName, r.fundingAccountNumber);
      }
      if (r.reimbursedFromAccount) {
        addOption(r.reimbursedFromAccount);
      }
    }

    return options;
  },

  /**
   * Groups all Personal-Account disbursements/expenses by individual for Reimbursement Queue
   */
  getPersonalReimbursementQueue(
    records?: ShipmentDisbursementRecord[]
  ): PersonalReimbursementQueueGroup[] {
    const sourceList = records || this.getAllDisbursements();
    const groups = new Map<string, PersonalReimbursementQueueGroup>();

    for (const r of sourceList) {
      if (!r || r._deleted) continue;
      if (resolveFundingSource(r) !== 'PERSONAL_ACCOUNT') continue;

      const payerName = (r.payerPersonName || r.advancedBy || 'Cá nhân khác').trim();
      const key = payerName.toLowerCase();
      const vnd = Number(r.totalVndEquivalent) || 0;
      const usd = Number(r.totalUsdEquivalent) || 0;
      const reimbStatus = resolveReimbursementStatus(r);

      let g = groups.get(key);
      if (!g) {
        g = {
          payerName,
          personalBankInfo: r.personalBankInfo || '',
          totalSpentVnd: 0,
          totalSpentUsd: 0,
          pendingVnd: 0,
          pendingUsd: 0,
          pendingCount: 0,
          reimbursedVnd: 0,
          reimbursedCount: 0,
          items: [],
        };
        groups.set(key, g);
      }

      if (!g.personalBankInfo && r.personalBankInfo) {
        g.personalBankInfo = r.personalBankInfo;
      }

      g.totalSpentVnd += vnd;
      g.totalSpentUsd += usd;
      if (reimbStatus === 'PENDING_REIMBURSE') {
        g.pendingVnd += vnd;
        g.pendingUsd += usd;
        g.pendingCount++;
      } else if (reimbStatus === 'REIMBURSED' || reimbStatus === 'OFFSET_ADVANCE') {
        g.reimbursedVnd += vnd;
        g.reimbursedCount++;
      }
      g.items.push(r);
    }

    return Array.from(groups.values())
      .map((g) => ({
        ...g,
        totalSpentVnd: Math.round(g.totalSpentVnd),
        totalSpentUsd: Math.round(g.totalSpentUsd * 100) / 100,
        pendingVnd: Math.round(g.pendingVnd),
        pendingUsd: Math.round(g.pendingUsd * 100) / 100,
        reimbursedVnd: Math.round(g.reimbursedVnd),
      }))
      .sort((a, b) => b.pendingVnd - a.pendingVnd || b.totalSpentVnd - a.totalSpentVnd);
  },

  /**
   * Groups all Company-Account disbursements/expenses by bank account / petty cash
   */
  getCompanyAccountBreakdown(
    records?: ShipmentDisbursementRecord[]
  ): CompanyAccountBreakdownGroup[] {
    const sourceList = records || this.getAllDisbursements();
    const groups = new Map<string, CompanyAccountBreakdownGroup>();

    for (const r of sourceList) {
      if (!r || r._deleted) continue;
      if (resolveFundingSource(r) !== 'COMPANY_ACCOUNT') continue;

      const accountName = (
        r.fundingAccountName ||
        r.advancedBy ||
        'Tài khoản Công ty (Mặc định)'
      ).trim();
      const key = accountName.toLowerCase();
      const vnd = Number(r.totalVndEquivalent) || 0;
      const usd = Number(r.totalUsdEquivalent) || 0;
      const docType = resolveInvoiceDocType(r);

      let g = groups.get(key);
      if (!g) {
        g = {
          accountName,
          accountNumber: r.fundingAccountNumber || '',
          totalSpentVnd: 0,
          totalSpentUsd: 0,
          vatInvoiceVnd: 0,
          nonVatVnd: 0,
          itemCount: 0,
          items: [],
        };
        groups.set(key, g);
      }

      if (!g.accountNumber && r.fundingAccountNumber) {
        g.accountNumber = r.fundingAccountNumber;
      }
      g.totalSpentVnd += vnd;
      g.totalSpentUsd += usd;
      if (docType === 'VAT_INVOICE') {
        g.vatInvoiceVnd += vnd;
      } else {
        g.nonVatVnd += vnd;
      }
      g.itemCount++;
      g.items.push(r);
    }

    return Array.from(groups.values())
      .map((g) => ({
        ...g,
        totalSpentVnd: Math.round(g.totalSpentVnd),
        totalSpentUsd: Math.round(g.totalSpentUsd * 100) / 100,
        vatInvoiceVnd: Math.round(g.vatInvoiceVnd),
        nonVatVnd: Math.round(g.nonVatVnd),
      }))
      .sort((a, b) => b.totalSpentVnd - a.totalSpentVnd);
  },

  /**
   * Part 4: Compute KPI totals + funding source breakdown + overdue / unbilled alerts
   */
  computeDisbursementSummary(
    records: ShipmentDisbursementRecord[],
    shipmentStatus?: ShipmentStatus
  ): DisbursementSummaryMetrics {
    const todayStr = new Date().toISOString().split('T')[0];

    let reimbursableCount = 0;
    let internalAbsorbedCount = 0;
    let unbilledCount = 0;
    let billedPendingCount = 0;
    let recoveredCount = 0;
    let overdueCount = 0;

    let totalDisbursedVnd = 0;
    let totalDisbursedUsd = 0;
    let unbilledVnd = 0;
    let unbilledUsd = 0;
    let pendingPaymentVnd = 0;
    let pendingPaymentUsd = 0;
    let recoveredVnd = 0;
    let recoveredUsd = 0;
    let internalAbsorbedVnd = 0;
    let internalAbsorbedUsd = 0;

    // Funding source & Tax invoice breakdown
    let companyFundedVnd = 0;
    let companyFundedUsd = 0;
    let companyFundedCount = 0;
    let personalFundedVnd = 0;
    let personalFundedUsd = 0;
    let personalFundedCount = 0;
    let pendingReimburseVnd = 0;
    let pendingReimburseUsd = 0;
    let pendingReimburseCount = 0;
    let reimbursedToPersonVnd = 0;
    let reimbursedToPersonCount = 0;
    let vatInvoiceVnd = 0;
    let vatInvoiceCount = 0;
    let nonVatVnd = 0;
    let nonVatCount = 0;

    for (const r of records) {
      if (!r || r._deleted) continue;
      const vnd = Number(r.totalVndEquivalent) || 0;
      const usd = Number(r.totalUsdEquivalent) || 0;

      // Funding Source tally (includes both reimbursable advances and internal expenses)
      const source = resolveFundingSource(r);
      if (source === 'COMPANY_ACCOUNT') {
        companyFundedCount++;
        companyFundedVnd += vnd;
        companyFundedUsd += usd;
      } else {
        personalFundedCount++;
        personalFundedVnd += vnd;
        personalFundedUsd += usd;

        const reimbStatus = resolveReimbursementStatus(r);
        if (reimbStatus === 'PENDING_REIMBURSE') {
          pendingReimburseCount++;
          pendingReimburseVnd += vnd;
          pendingReimburseUsd += usd;
        } else if (reimbStatus === 'REIMBURSED' || reimbStatus === 'OFFSET_ADVANCE') {
          reimbursedToPersonCount++;
          reimbursedToPersonVnd += vnd;
        }
      }

      const docType = resolveInvoiceDocType(r);
      if (docType === 'VAT_INVOICE') {
        vatInvoiceCount++;
        vatInvoiceVnd += vnd;
      } else {
        nonVatCount++;
        nonVatVnd += vnd;
      }

      if (!r.isReimbursable || r.status === 'INTERNAL_ABSORBED') {
        internalAbsorbedCount++;
        internalAbsorbedVnd += vnd;
        internalAbsorbedUsd += usd;
        continue;
      }

      reimbursableCount++;
      totalDisbursedVnd += vnd;
      totalDisbursedUsd += usd;

      if (r.status === 'UNBILLED') {
        unbilledCount++;
        unbilledVnd += vnd;
        unbilledUsd += usd;
      } else if (r.status === 'BILLED_ON_DEBIT_NOTE') {
        billedPendingCount++;
        pendingPaymentVnd += vnd;
        pendingPaymentUsd += usd;
      } else if (r.status === 'RECOVERED' || r.status === 'OFFSET') {
        recoveredCount++;
        recoveredVnd += vnd;
        recoveredUsd += usd;
      }

      if (
        (r.status === 'UNBILLED' || r.status === 'BILLED_ON_DEBIT_NOTE') &&
        r.expectedRecoveryDate &&
        r.expectedRecoveryDate < todayStr
      ) {
        overdueCount++;
      }
    }

    const alertReasonsVi: string[] = [];
    const alertReasonsEn: string[] = [];
    const isPostDelivery =
      shipmentStatus === 'DELIVERED' ||
      shipmentStatus === 'COMPLETED' ||
      shipmentStatus === 'DELIVERING';

    if (unbilledCount > 0 && isPostDelivery) {
      alertReasonsVi.push(
        `Lô hàng đã ở trạng thái giao hàng/hoàn tất nhưng vẫn còn ${unbilledCount} khoản chi hộ (${Math.round(unbilledVnd).toLocaleString()} VND) chưa xuất Debit Note thu hồi.`
      );
      alertReasonsEn.push(
        `Shipment is delivered/completed with ${unbilledCount} unbilled reimbursable advance(s) (${Math.round(unbilledVnd).toLocaleString()} VND).`
      );
    }

    if (overdueCount > 0) {
      alertReasonsVi.push(
        `Có ${overdueCount} khoản chi hộ đã quá hạn dự kiến thu hồi (${todayStr}).`
      );
      alertReasonsEn.push(`${overdueCount} advance(s) passed expected recovery date.`);
    }

    if (pendingReimburseCount > 0) {
      alertReasonsVi.push(
        `Có ${pendingReimburseCount} khoản chi bằng Tài khoản Cá nhân (${Math.round(pendingReimburseVnd).toLocaleString()} VND) đang chờ công ty hoàn ứng lại.`
      );
      alertReasonsEn.push(
        `${pendingReimburseCount} personal-account expense(s) (${Math.round(pendingReimburseVnd).toLocaleString()} VND) awaiting company reimbursement.`
      );
    }

    return {
      totalCount: reimbursableCount + internalAbsorbedCount,
      reimbursableCount,
      internalAbsorbedCount,
      unbilledCount,
      billedPendingCount,
      recoveredCount,
      overdueCount,
      totalDisbursedVnd: Math.round(totalDisbursedVnd),
      totalDisbursedUsd: Math.round(totalDisbursedUsd * 100) / 100,
      unbilledVnd: Math.round(unbilledVnd),
      unbilledUsd: Math.round(unbilledUsd * 100) / 100,
      pendingPaymentVnd: Math.round(pendingPaymentVnd),
      pendingPaymentUsd: Math.round(pendingPaymentUsd * 100) / 100,
      recoveredVnd: Math.round(recoveredVnd),
      recoveredUsd: Math.round(recoveredUsd * 100) / 100,
      internalAbsorbedVnd: Math.round(internalAbsorbedVnd),
      internalAbsorbedUsd: Math.round(internalAbsorbedUsd * 100) / 100,
      companyFundedVnd: Math.round(companyFundedVnd),
      companyFundedUsd: Math.round(companyFundedUsd * 100) / 100,
      companyFundedCount,
      personalFundedVnd: Math.round(personalFundedVnd),
      personalFundedUsd: Math.round(personalFundedUsd * 100) / 100,
      personalFundedCount,
      pendingReimburseVnd: Math.round(pendingReimburseVnd),
      pendingReimburseUsd: Math.round(pendingReimburseUsd * 100) / 100,
      pendingReimburseCount,
      reimbursedToPersonVnd: Math.round(reimbursedToPersonVnd),
      reimbursedToPersonCount,
      vatInvoiceVnd: Math.round(vatInvoiceVnd),
      vatInvoiceCount,
      nonVatVnd: Math.round(nonVatVnd),
      nonVatCount,
      needsAttentionAlert: alertReasonsVi.length > 0,
      alertReasonsVi,
      alertReasonsEn,
    };
  },

  /**
   * Single-pass O(N) map for workspace list/kanban indicators (zero N+1 queries)
   */
  getDisbursementMapByShipment(
    shipments: ShipmentRecord[]
  ): Map<string, DisbursementSummaryMetrics> {
    const grouped = new Map<string, ShipmentDisbursementRecord[]>();
    const all = this.getAllDisbursements();

    for (const r of all) {
      const arr = grouped.get(r.shipmentId);
      if (arr) {
        arr.push(r);
      } else {
        grouped.set(r.shipmentId, [r]);
      }
    }

    const result = new Map<string, DisbursementSummaryMetrics>();
    for (const s of shipments) {
      const list = grouped.get(s.id) || [];
      if (list.length > 0) {
        result.set(s.id, this.computeDisbursementSummary(list, s.status));
      }
    }
    return result;
  },

  /**
   * Part 5: Lightweight single real-time Firestore subscription at workspace/modal level
   * Merges newer remote records into Cloud Vault RAM cache without redundant upload loops.
   */
  subscribeToDisbursementsSync(
    onSynced?: (records: ShipmentDisbursementRecord[]) => void
  ): () => void {
    if (!db) return () => {};

    try {
      const q = query(collection(db, DISBURSEMENTS_COLLECTION), limit(500));
      const unsubscribe = onSnapshot(
        q,
        (snap) => {
          if (isApplyingRemoteSnapshot) return;
          isApplyingRemoteSnapshot = true;
          try {
            const localList = readAllRaw();
            const mapById = new Map<string, ShipmentDisbursementRecord>();
            for (const item of localList) {
              if (item && item.id) {
                mapById.set(item.id, item);
              }
            }

            let anyChanged = false;
            snap.forEach((docSnap) => {
              const rawData = docSnap.data() as ShipmentDisbursementRecord;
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
              const merged = Array.from(mapById.values());
              writeAllRaw(merged, { skipUpload: true });
              notifyDisbursementsUpdated();
            }

            if (onSynced) {
              onSynced(this.getAllDisbursements());
            }
          } finally {
            isApplyingRemoteSnapshot = false;
          }
        },
        (error) => {
          console.warn('[ShipmentDisbursementService] Firestore realtime listener notice:', error);
        }
      );
      return unsubscribe;
    } catch (err) {
      console.warn('[ShipmentDisbursementService] Unable to attach realtime listener:', err);
      return () => {};
    }
  },
};

// Register auto-recovery hook once at module initialization
registerDebitNoteSavedHook((dn) => {
  if (dn.status === 'PAID') {
    ShipmentDisbursementService.syncDisbursementsOnDebitNoteSaved(dn);
  }
});
