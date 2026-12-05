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
import { QuoteData } from '../../types/logistics';
import { DebitNoteRecord, DebitNoteStatus } from '../../types/debitNote';
import { ShipmentRecord } from '../../types/shipment';
import { ShipmentDisbursementRecord } from '../../types/shipmentDisbursement';
import { DebitNoteService } from '../debitNote/debitNoteService';
import { ShipmentDisbursementService } from './shipmentDisbursementService';
import {
  QuotationPaymentService,
  registerQuotationPaymentHook,
} from '../payment/quotationPaymentService';
import { findCachedShipmentsByQuote } from './shipmentService';
import { PaymentMethod } from '../../types/quotationPayment';
import {
  ReleaseGateStatus,
  ShipmentPaymentAuditEntry,
  ShipmentPaymentMethod,
  ShipmentPaymentRecord,
  ShipmentPaymentStatus,
  ShipmentPaymentSummary,
} from '../../types/shipmentPayment';

const SHIPMENT_PAYMENTS_COLLECTION = 'shipmentPayments';
const CURRENT_SCHEMA_VERSION = 1;

let isApplyingRemoteSnapshot = false;
let isCrossSyncingWithQuotationHub = false;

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

function mapShipmentMethodToQuotationMethod(method: ShipmentPaymentMethod): PaymentMethod {
  switch (method) {
    case 'CASH':
      return 'CASH';
    case 'LETTER_OF_CREDIT':
      return 'LETTER_OF_CREDIT';
    case 'BANK_TRANSFER':
    case 'VIETQR':
      return 'BANK_TRANSFER';
    default:
      return 'OTHER';
  }
}

function mapQuotationMethodToShipmentMethod(method: PaymentMethod): ShipmentPaymentMethod {
  switch (method) {
    case 'CASH':
      return 'CASH';
    case 'LETTER_OF_CREDIT':
      return 'LETTER_OF_CREDIT';
    case 'BANK_TRANSFER':
      return 'BANK_TRANSFER';
    default:
      return 'OTHER';
  }
}

export function calculatePaymentEquivalents(
  amount: number,
  currency: 'VND' | 'USD',
  exchangeRate: number
): {
  amount: number;
  exchangeRate: number;
  amountVndEquivalent: number;
  amountUsdEquivalent: number;
} {
  const cleanAmount =
    currency === 'VND'
      ? Math.round(Math.max(0, Number(amount) || 0))
      : Math.round(Math.max(0, Number(amount) || 0) * 100) / 100;
  const ex = Number(exchangeRate) > 0 ? Number(exchangeRate) : 25400;

  return {
    amount: cleanAmount,
    exchangeRate: ex,
    amountVndEquivalent:
      currency === 'VND' ? cleanAmount : Math.round(cleanAmount * ex),
    amountUsdEquivalent:
      currency === 'USD' ? cleanAmount : Math.round((cleanAmount / ex) * 100) / 100,
  };
}

async function syncPaymentToFirestore(record: ShipmentPaymentRecord): Promise<void> {
  if (!db) return;
  if (STRICT_REAL_DATA_ONLY && isSyntheticRecord(record)) {
    throw new Error('STRICT_REAL_DATA_GUARD: Synthetic shipment payment cannot persist to Firestore.');
  }

  const docPath = `${SHIPMENT_PAYMENTS_COLLECTION}/${record.id}`;
  try {
    const cleanPayload = stripUndefinedDeep({
      ...record,
      schemaVersion: record.schemaVersion || CURRENT_SCHEMA_VERSION,
      _schemaVersion: CURRENT_SCHEMA_VERSION,
      _deleted: record._deleted === true,
      _updatedAt: serverTimestamp(),
    });
    await setDoc(doc(db, SHIPMENT_PAYMENTS_COLLECTION, record.id), cleanPayload, { merge: true });
  } catch (err) {
    console.warn('[ShipmentPaymentService] Background Firestore sync warning:', err);
    try {
      handleFirestoreError(err, OperationType.WRITE, docPath);
    } catch {
      // Non-blocking fallback so Cloud Vault workflow remains instant offline/online
    }
  }
}

function readAllRaw(): ShipmentPaymentRecord[] {
  const list = getModuleData<ShipmentPaymentRecord[]>('shipment_payments', []);
  return Array.isArray(list) ? list : [];
}

function writeAllRaw(
  list: ShipmentPaymentRecord[],
  options?: { skipUpload?: boolean; immediate?: boolean }
): ShipmentPaymentRecord[] {
  return setModuleData<ShipmentPaymentRecord[]>('shipment_payments', list, options);
}

function notifyShipmentPaymentsUpdated(shipmentId?: string): void {
  if (typeof window !== 'undefined') {
    window.dispatchEvent(
      new CustomEvent('shipment-payments-updated', { detail: { shipmentId } })
    );
  }
}

/**
 * Recalculates paid amounts & status on a linked Debit Note based on all confirmed payments
 */
function syncLinkedDebitNoteFromPayments(debitNoteId: string, latestRef?: string, latestDate?: string): void {
  if (!debitNoteId) return;
  const dn = DebitNoteService.getDebitNoteById(debitNoteId);
  if (!dn) return;

  const confirmedPayments = readAllRaw().filter(
    (p) => !p._deleted && p.status === 'CONFIRMED' && p.debitNoteId === debitNoteId
  );

  const exRate = dn.exchangeRate > 0 ? dn.exchangeRate : 25400;
  let totalPaidVnd = 0;
  let totalPaidUsd = 0;
  let mostRecentDate = latestDate || dn.paidDate;
  let mostRecentRef = latestRef || dn.paymentReference;

  confirmedPayments.forEach((p) => {
    totalPaidVnd += p.amountVndEquivalent || 0;
    totalPaidUsd += p.amountUsdEquivalent || 0;
    if (!mostRecentDate || p.paymentDate > mostRecentDate) {
      mostRecentDate = p.paymentDate;
      if (p.transactionRef) mostRecentRef = p.transactionRef;
    }
  });

  const targetTotalVnd =
    dn.finalCurrency === 'VND'
      ? dn.finalAmountToPay
      : Math.round((dn.finalAmountToPay || 0) * exRate);
  const targetTotalUsd =
    dn.finalCurrency === 'USD'
      ? dn.finalAmountToPay
      : (dn.finalAmountToPay || 0) / exRate;

  let nextStatus: DebitNoteStatus = dn.status;
  if (totalPaidVnd <= 0) {
    if (dn.status === 'PAID' || dn.status === 'PARTIALLY_PAID') {
      nextStatus = 'ISSUED';
    }
  } else if (targetTotalVnd > 0 && totalPaidVnd >= targetTotalVnd * 0.995) {
    nextStatus = 'PAID';
  } else {
    nextStatus = 'PARTIALLY_PAID';
  }

  DebitNoteService.saveDebitNote({
    ...dn,
    status: nextStatus,
    paidAmountVnd: Math.round(totalPaidVnd),
    paidAmountUsd: Math.round(totalPaidUsd * 100) / 100,
    paidDate: totalPaidVnd > 0 ? mostRecentDate : undefined,
    paymentReference: totalPaidVnd > 0 ? mostRecentRef : undefined,
    updatedAt: new Date().toISOString(),
  });
}

export const ShipmentPaymentService = {
  /**
   * 0ms synchronous RAM read from Cloud Vault
   */
  getAllPayments(companyId?: string): ShipmentPaymentRecord[] {
    const raw = readAllRaw();
    const effectiveCompany = (companyId || '').trim();
    return raw
      .filter((r) => {
        if (!r || r._deleted === true) return false;
        if (STRICT_REAL_DATA_ONLY && isSyntheticRecord(r)) return false;
        if (effectiveCompany && r.companyId && r.companyId !== effectiveCompany && effectiveCompany !== 'company_profile') {
          return true;
        }
        return true;
      })
      .sort((a, b) => (b.paymentDate || b.createdAt).localeCompare(a.paymentDate || a.createdAt));
  },

  getPaymentsForShipment(shipmentId: string): ShipmentPaymentRecord[] {
    if (!shipmentId) return [];
    return this.getAllPayments().filter((p) => p.shipmentId === shipmentId);
  },

  /**
   * Log or update a customer payment record for a shipment with 2-way sync
   */
  upsertPayment(
    draft: Omit<
      ShipmentPaymentRecord,
      | 'id'
      | 'schemaVersion'
      | 'amountVndEquivalent'
      | 'amountUsdEquivalent'
      | 'auditTrail'
      | 'createdAt'
      | 'updatedAt'
    > & {
      id?: string;
      auditTrail?: ShipmentPaymentAuditEntry[];
      createdAt?: string;
      updatedAt?: string;
    },
    actorName = 'Kế toán / Sales',
    options?: { skipQuotationHubSync?: boolean }
  ): ShipmentPaymentRecord {
    const list = readAllRaw();
    const existingIdx = draft.id ? list.findIndex((p) => p.id === draft.id) : -1;
    const existing = existingIdx >= 0 ? list[existingIdx] : null;
    const nowIso = new Date().toISOString();

    const calc = calculatePaymentEquivalents(draft.amount, draft.currency, draft.exchangeRate);

    const auditEntry: ShipmentPaymentAuditEntry = {
      at: nowIso,
      by: actorName,
      action: existing ? 'UPDATED' : 'CREATED',
      detail: existing
        ? `Cập nhật thanh toán "${draft.title}" (${calc.amount.toLocaleString()} ${draft.currency})`
        : `Ghi nhận khách thanh toán "${draft.title}" (${calc.amount.toLocaleString()} ${draft.currency})`,
    };

    let nextRecord: ShipmentPaymentRecord = {
      ...existing,
      ...draft,
      ...calc,
      id: existing?.id || draft.id || `spay_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
      schemaVersion: CURRENT_SCHEMA_VERSION,
      auditTrail: [auditEntry, ...(existing?.auditTrail || draft.auditTrail || [])].slice(0, 30),
      createdBy: existing?.createdBy || draft.createdBy || actorName,
      createdAt: existing?.createdAt || draft.createdAt || nowIso,
      updatedAt: nowIso,
      _deleted: false,
    };

    // 2-Way Sync A: Mirror confirmed payment into QuotationPaymentService if quote linked
    if (
      !options?.skipQuotationHubSync &&
      !isCrossSyncingWithQuotationHub &&
      nextRecord.status === 'CONFIRMED' &&
      (nextRecord.quotationId || nextRecord.quotationNumber) &&
      !nextRecord.linkedQuotationPaymentReceiptId
    ) {
      const quoteKey = nextRecord.quotationId || nextRecord.quotationNumber!;
      try {
        isCrossSyncingWithQuotationHub = true;
        const existingQuoteRec = QuotationPaymentService.getPaymentRecordByQuoteId(quoteKey);
        const alreadyLinked = existingQuoteRec?.receipts.find(
          (rec) => rec.shipmentPaymentId === nextRecord.id
        );
        if (alreadyLinked) {
          nextRecord = { ...nextRecord, linkedQuotationPaymentReceiptId: alreadyLinked.id };
        } else {
          const updatedQuoteRec = QuotationPaymentService.recordPaymentTranche(quoteKey, {
            quotationId: nextRecord.quotationId || quoteKey,
            quoteNumber: nextRecord.quotationNumber || nextRecord.shipmentNumber,
            amount: nextRecord.amount,
            currency: nextRecord.currency,
            exchangeRate: nextRecord.exchangeRate,
            amountVndEquivalent: nextRecord.amountVndEquivalent,
            amountUsdEquivalent: nextRecord.amountUsdEquivalent,
            paymentDate: nextRecord.paymentDate,
            paymentMethod: mapShipmentMethodToQuotationMethod(nextRecord.paymentMethod),
            bankTransactionRef: nextRecord.transactionRef,
            bankAccountName: nextRecord.bankAccountName,
            recordedBy: nextRecord.receivedBy || actorName,
            notes: `[${nextRecord.shipmentNumber}] ${nextRecord.title}${nextRecord.notes ? ` — ${nextRecord.notes}` : ''}`,
            attachmentName: nextRecord.attachmentNote,
            shipmentPaymentId: nextRecord.id,
          });
          const newReceipt = updatedQuoteRec.receipts.find(
            (r) => r.shipmentPaymentId === nextRecord.id
          );
          if (newReceipt) {
            nextRecord = { ...nextRecord, linkedQuotationPaymentReceiptId: newReceipt.id };
          }
        }
      } catch (err) {
        console.warn('[ShipmentPaymentService] QuotationPaymentHub sync notice:', err);
      } finally {
        isCrossSyncingWithQuotationHub = false;
      }
    }

    const nextList = [...list];
    if (existingIdx >= 0) {
      nextList[existingIdx] = nextRecord;
    } else {
      nextList.unshift(nextRecord);
    }

    writeAllRaw(nextList);

    // 2-Way Sync B: Linked Debit Note status & paid totals
    if (nextRecord.debitNoteId) {
      syncLinkedDebitNoteFromPayments(
        nextRecord.debitNoteId,
        nextRecord.transactionRef,
        nextRecord.paymentDate
      );
    }
    if (existing?.debitNoteId && existing.debitNoteId !== nextRecord.debitNoteId) {
      syncLinkedDebitNoteFromPayments(existing.debitNoteId);
    }

    // 2-Way Sync C: Allocated Customer Advance Disbursements -> mark RECOVERED
    if (
      nextRecord.status === 'CONFIRMED' &&
      nextRecord.allocatedDisbursementIds &&
      nextRecord.allocatedDisbursementIds.length > 0
    ) {
      for (const disbId of nextRecord.allocatedDisbursementIds) {
        ShipmentDisbursementService.updateDisbursementStatus(
          disbId,
          'RECOVERED',
          actorName,
          {
            paymentReference: nextRecord.transactionRef || nextRecord.debitNoteNumber,
            note: `Khách hoàn ứng qua thanh toán "${nextRecord.title}" (${nextRecord.transactionRef || nextRecord.paymentDate})`,
          }
        );
      }
    }

    notifyShipmentPaymentsUpdated(nextRecord.shipmentId);
    syncPaymentToFirestore(nextRecord).catch(() => {});

    return nextRecord;
  },

  /**
   * Quick status change: Verify UNC (CONFIRMED) or Reverse (REVERSED)
   */
  updatePaymentStatus(
    id: string,
    nextStatus: ShipmentPaymentStatus,
    actorName = 'Kế toán'
  ): ShipmentPaymentRecord | null {
    const list = readAllRaw();
    const idx = list.findIndex((r) => r.id === id);
    if (idx < 0) return null;

    const existing = list[idx];
    const nowIso = new Date().toISOString();
    const action: ShipmentPaymentAuditEntry['action'] =
      nextStatus === 'CONFIRMED' ? 'VERIFIED' : 'REVERSED';
    const detail =
      nextStatus === 'CONFIRMED'
        ? `Xác nhận tiền đã vào tài khoản (${existing.amount.toLocaleString()} ${existing.currency})`
        : `Điều chỉnh / hủy hiệu lực khoản thanh toán`;

    const updated = this.upsertPayment(
      {
        ...existing,
        status: nextStatus,
        receivedBy: nextStatus === 'CONFIRMED' ? actorName : existing.receivedBy,
        auditTrail: [
          { at: nowIso, by: actorName, action, detail },
          ...(existing.auditTrail || []),
        ].slice(0, 30),
      },
      actorName
    );

    // If reversed, remove from QuotationPaymentHub if mirrored
    if (
      nextStatus === 'REVERSED' &&
      updated.linkedQuotationPaymentReceiptId &&
      (updated.quotationId || updated.quotationNumber)
    ) {
      try {
        isCrossSyncingWithQuotationHub = true;
        QuotationPaymentService.deletePaymentTranche(
          updated.quotationId || updated.quotationNumber!,
          updated.linkedQuotationPaymentReceiptId
        );
      } catch {
        // ignore
      } finally {
        isCrossSyncingWithQuotationHub = false;
      }
    }

    return updated;
  },

  /**
   * Mandatory soft-delete + cleanup linked QuotationPaymentHub tranche & Debit Note recalc
   */
  softDeletePayment(id: string, actorName = 'Kế toán'): boolean {
    const list = readAllRaw();
    const idx = list.findIndex((r) => r.id === id);
    if (idx < 0) return false;

    const existing = list[idx];
    const nowIso = new Date().toISOString();
    const deletedEntry: ShipmentPaymentAuditEntry = {
      at: nowIso,
      by: actorName,
      action: 'DELETED',
      detail: `Xóa mềm khoản thanh toán "${existing.title}" (${existing.amount.toLocaleString()} ${existing.currency})`,
    };

    const softDeleted: ShipmentPaymentRecord = {
      ...existing,
      _deleted: true,
      updatedAt: nowIso,
      auditTrail: [deletedEntry, ...(existing.auditTrail || [])].slice(0, 30),
    };

    const nextList = [...list];
    nextList[idx] = softDeleted;
    writeAllRaw(nextList);

    if (existing.debitNoteId) {
      syncLinkedDebitNoteFromPayments(existing.debitNoteId);
    }

    if (
      existing.linkedQuotationPaymentReceiptId &&
      (existing.quotationId || existing.quotationNumber)
    ) {
      try {
        isCrossSyncingWithQuotationHub = true;
        QuotationPaymentService.deletePaymentTranche(
          existing.quotationId || existing.quotationNumber!,
          existing.linkedQuotationPaymentReceiptId
        );
      } catch {
        // ignore
      } finally {
        isCrossSyncingWithQuotationHub = false;
      }
    }

    notifyShipmentPaymentsUpdated(existing.shipmentId);
    syncPaymentToFirestore(softDeleted).catch(() => {});

    return true;
  },

  /**
   * Computes receivable vs paid vs release-gate status cleanly without double counting
   */
  computePaymentSummary(params: {
    shipment: ShipmentRecord;
    payments: ShipmentPaymentRecord[];
    disbursements: ShipmentDisbursementRecord[];
    debitNotes?: DebitNoteRecord[];
    linkedQuote?: QuoteData | null;
  }): ShipmentPaymentSummary {
    const { shipment, payments, disbursements, debitNotes = [], linkedQuote } = params;
    const exRate =
      shipment.quotationSnapshot?.exchangeRate ||
      linkedQuote?.exchangeRate ||
      debitNotes[0]?.exchangeRate ||
      25400;

    // 1. Freight & Services Receivable (from quotationSnapshot or linkedQuote or non-disbursement D/N items)
    let freightReceivableUsd = 0;
    let freightReceivableVnd = 0;

    if (shipment.quotationSnapshot && shipment.quotationSnapshot.totalSellingUsd > 0) {
      freightReceivableUsd = shipment.quotationSnapshot.totalSellingUsd;
      freightReceivableVnd =
        shipment.quotationSnapshot.totalSellingVnd > 0
          ? shipment.quotationSnapshot.totalSellingVnd
          : Math.round(freightReceivableUsd * exRate);
    } else if (linkedQuote && (linkedQuote.grandTotalUsd > 0 || linkedQuote.grandTotalVnd > 0)) {
      freightReceivableUsd = linkedQuote.grandTotalUsd || Math.round((linkedQuote.grandTotalVnd / exRate) * 100) / 100;
      freightReceivableVnd = linkedQuote.grandTotalVnd || Math.round(linkedQuote.grandTotalUsd * exRate);
    } else if (debitNotes.length > 0) {
      // Fallback for manual shipments with standalone Debit Notes: sum non-disbursement D/N items
      for (const dn of debitNotes) {
        if (dn.status === 'CANCELLED') continue;
        for (const it of dn.items || []) {
          if (it.disbursementId) continue;
          const totalAmt = Number(it.totalAmount) || 0;
          if (it.currency === 'USD') {
            freightReceivableUsd += totalAmt;
            freightReceivableVnd += Math.round(totalAmt * (dn.exchangeRate || exRate));
          } else {
            freightReceivableVnd += totalAmt;
            freightReceivableUsd += totalAmt / (dn.exchangeRate || exRate);
          }
        }
      }
    }

    // 2. Reimbursable Customer Advances (Disbursements)
    const disbSummary = ShipmentDisbursementService.computeDisbursementSummary(
      disbursements,
      shipment.status
    );
    const disbursementReceivableVnd = disbSummary.totalDisbursedVnd;
    const disbursementReceivableUsd = disbSummary.totalDisbursedUsd;

    // Combined Receivable
    let totalReceivableVnd = Math.round(freightReceivableVnd + disbursementReceivableVnd);
    let totalReceivableUsd = Math.round((freightReceivableUsd + disbursementReceivableUsd) * 100) / 100;

    // Ensure any standalone Debit Note total isn't understated if manually edited higher
    const activeDnsTotalVnd = debitNotes
      .filter((d) => d.status !== 'CANCELLED')
      .reduce((acc, dn) => {
        const rate = dn.exchangeRate || exRate;
        const vndVal =
          dn.finalCurrency === 'VND' ? dn.finalAmountToPay : Math.round(dn.finalAmountToPay * rate);
        return acc + (vndVal || 0);
      }, 0);

    if (totalReceivableVnd === 0 && activeDnsTotalVnd > 0) {
      totalReceivableVnd = Math.round(activeDnsTotalVnd);
      totalReceivableUsd = Math.round((totalReceivableVnd / exRate) * 100) / 100;
    }

    // 3. Paid Amounts
    let confirmedCount = 0;
    let pendingVerifyCount = 0;
    let totalPaidVnd = 0;
    let totalPaidUsd = 0;
    let pendingVerifyVnd = 0;
    let pendingVerifyUsd = 0;

    for (const p of payments) {
      if (!p || p._deleted || p.status === 'REVERSED') continue;
      if (p.status === 'CONFIRMED') {
        confirmedCount++;
        totalPaidVnd += p.amountVndEquivalent || 0;
        totalPaidUsd += p.amountUsdEquivalent || 0;
      } else if (p.status === 'PENDING_VERIFY') {
        pendingVerifyCount++;
        pendingVerifyVnd += p.amountVndEquivalent || 0;
        pendingVerifyUsd += p.amountUsdEquivalent || 0;
      }
    }

    totalPaidVnd = Math.round(totalPaidVnd);
    totalPaidUsd = Math.round(totalPaidUsd * 100) / 100;

    const outstandingBalanceVnd = Math.max(0, totalReceivableVnd - totalPaidVnd);
    const outstandingBalanceUsd =
      Math.max(0, Math.round((totalReceivableUsd - totalPaidUsd) * 100) / 100);

    const collectionRatePercent =
      totalReceivableVnd > 0
        ? Math.min(100, Math.round((totalPaidVnd / totalReceivableVnd) * 1000) / 10)
        : totalPaidVnd > 0
        ? 100
        : 0;

    // 4. Release Gate Status & Warnings
    let releaseGateStatus: ReleaseGateStatus = 'NO_RECEIVABLE';
    if (totalReceivableVnd <= 0 && totalPaidVnd <= 0) {
      releaseGateStatus = 'NO_RECEIVABLE';
    } else if (outstandingBalanceVnd <= 1000 && (totalPaidVnd > 0 || totalReceivableVnd <= 1000)) {
      releaseGateStatus = 'READY_TO_RELEASE';
    } else if (totalPaidVnd > 0) {
      releaseGateStatus = 'PARTIAL_HOLD';
    } else {
      releaseGateStatus = 'UNPAID_HOLD';
    }

    const alertReasonsVi: string[] = [];
    const alertReasonsEn: string[] = [];
    const isNearOrPostArrival =
      shipment.status === 'ARRIVED' ||
      shipment.status === 'CUSTOMS_CLEARANCE' ||
      shipment.status === 'DELIVERING' ||
      shipment.status === 'DELIVERED' ||
      shipment.status === 'COMPLETED';

    if (
      isNearOrPostArrival &&
      (releaseGateStatus === 'UNPAID_HOLD' || releaseGateStatus === 'PARTIAL_HOLD')
    ) {
      alertReasonsVi.push(
        `Lô hàng đang ở giai đoạn ${shipment.status === 'DELIVERED' || shipment.status === 'COMPLETED' ? 'Đã giao / Hoàn tất' : 'Cập cảng / Thông quan / Giao hàng'} nhưng khách còn nợ ${outstandingBalanceVnd.toLocaleString()} đ — kiểm tra điều kiện thanh toán trước khi thả B/L & D/O.`
      );
      alertReasonsEn.push(
        `Shipment is at ${shipment.status} stage with ${outstandingBalanceVnd.toLocaleString()} VND balance due. Verify payment before B/L or D/O release.`
      );
    }

    if (pendingVerifyCount > 0) {
      alertReasonsVi.push(
        `Có ${pendingVerifyCount} khoản thanh toán (${Math.round(pendingVerifyVnd).toLocaleString()} đ) đang chờ kế toán xác nhận sao kê.`
      );
      alertReasonsEn.push(
        `${pendingVerifyCount} payment receipt(s) pending bank verification.`
      );
    }

    return {
      totalPaymentsCount: confirmedCount + pendingVerifyCount,
      confirmedCount,
      pendingVerifyCount,
      freightReceivableVnd: Math.round(freightReceivableVnd),
      freightReceivableUsd: Math.round(freightReceivableUsd * 100) / 100,
      disbursementReceivableVnd: Math.round(disbursementReceivableVnd),
      disbursementReceivableUsd: Math.round(disbursementReceivableUsd * 100) / 100,
      totalReceivableVnd,
      totalReceivableUsd,
      totalPaidVnd,
      totalPaidUsd,
      pendingVerifyVnd: Math.round(pendingVerifyVnd),
      pendingVerifyUsd: Math.round(pendingVerifyUsd * 100) / 100,
      outstandingBalanceVnd,
      outstandingBalanceUsd,
      collectionRatePercent,
      releaseGateStatus,
      needsPaymentAlert: alertReasonsVi.length > 0,
      alertReasonsVi,
      alertReasonsEn,
    };
  },

  /**
   * Single-pass O(N) summary map across all shipments for workspace list/Kanban indicators
   */
  getPaymentMapByShipment(
    shipments: ShipmentRecord[],
    quotes: QuoteData[] = []
  ): Map<string, ShipmentPaymentSummary> {
    const allPayments = this.getAllPayments();
    const allDisbs = ShipmentDisbursementService.getAllDisbursements();
    const allDns = DebitNoteService.getAllDebitNotes();

    const paymentsByShp = new Map<string, ShipmentPaymentRecord[]>();
    for (const p of allPayments) {
      const arr = paymentsByShp.get(p.shipmentId);
      if (arr) arr.push(p);
      else paymentsByShp.set(p.shipmentId, [p]);
    }

    const disbsByShp = new Map<string, ShipmentDisbursementRecord[]>();
    for (const d of allDisbs) {
      const arr = disbsByShp.get(d.shipmentId);
      if (arr) arr.push(d);
      else disbsByShp.set(d.shipmentId, [d]);
    }

    const quoteMap = new Map<string, QuoteData>();
    for (const q of quotes) {
      if (q.id) quoteMap.set(q.id, q);
      if (q.quoteNumber) quoteMap.set(q.quoteNumber, q);
    }

    const result = new Map<string, ShipmentPaymentSummary>();
    for (const s of shipments) {
      const shpPayments = paymentsByShp.get(s.id) || [];
      const shpDisbs = disbsByShp.get(s.id) || [];
      const shpDns = allDns.filter(
        (dn) =>
          dn.shipmentId === s.id ||
          (s.quotationId && dn.quotationId === s.quotationId) ||
          (s.quotationNumber && dn.quotationNumber === s.quotationNumber)
      );
      const linkedQ =
        (s.quotationId ? quoteMap.get(s.quotationId) : undefined) ||
        (s.quotationNumber ? quoteMap.get(s.quotationNumber) : undefined) ||
        null;

      result.set(
        s.id,
        this.computePaymentSummary({
          shipment: s,
          payments: shpPayments,
          disbursements: shpDisbs,
          debitNotes: shpDns,
          linkedQuote: linkedQ,
        })
      );
    }
    return result;
  },

  /**
   * Lightweight single real-time Firestore subscription at workspace/modal level
   */
  subscribeToPaymentsSync(
    onSynced?: (records: ShipmentPaymentRecord[]) => void
  ): () => void {
    if (!db) return () => {};

    try {
      const q = query(collection(db, SHIPMENT_PAYMENTS_COLLECTION), limit(250));
      const unsubscribe = onSnapshot(
        q,
        (snap) => {
          if (isApplyingRemoteSnapshot) return;
          isApplyingRemoteSnapshot = true;
          try {
            const localList = readAllRaw();
            const mapById = new Map<string, ShipmentPaymentRecord>();
            for (const item of localList) {
              if (item && item.id) {
                mapById.set(item.id, item);
              }
            }

            let anyChanged = false;
            snap.forEach((docSnap) => {
              const rawData = docSnap.data() as ShipmentPaymentRecord;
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
              notifyShipmentPaymentsUpdated();
            }

            if (onSynced) {
              onSynced(this.getAllPayments());
            }
          } finally {
            isApplyingRemoteSnapshot = false;
          }
        },
        (error) => {
          console.warn('[ShipmentPaymentService] Firestore realtime listener notice:', error);
        }
      );
      return unsubscribe;
    } catch (err) {
      console.warn('[ShipmentPaymentService] Unable to attach realtime listener:', err);
      return () => {};
    }
  },
};

// 2-Way Hook: When PaymentHub records/deletes a tranche for a Quote, sync matching cached Shipments automatically
registerQuotationPaymentHook(({ action, record, receiptId, receipt }) => {
  if (isCrossSyncingWithQuotationHub) return;
  try {
    isCrossSyncingWithQuotationHub = true;

    if (action === 'ADDED' && receipt) {
      // Avoid duplicate if receipt already came from ShipmentPaymentService
      if (receipt.shipmentPaymentId) return;

      const matchingShipments = findCachedShipmentsByQuote(
        record.quotationId,
        record.quoteNumber
      );
      if (matchingShipments.length === 0) return;

      const targetShipment = matchingShipments[0];
      const alreadyExists = readAllRaw().some(
        (p) => !p._deleted && p.linkedQuotationPaymentReceiptId === receipt.id
      );
      if (alreadyExists) return;

      ShipmentPaymentService.upsertPayment(
        {
          companyId: targetShipment.companyId || record.companyId || 'company_profile',
          shipmentId: targetShipment.id,
          shipmentNumber: targetShipment.shipmentNumber,
          quotationId: targetShipment.quotationId || record.quotationId,
          quotationNumber: targetShipment.quotationNumber || record.quoteNumber,
          customerId: targetShipment.customerId,
          customerName: targetShipment.customerName || record.customerName,
          title: `Thu tiền từ Payment Hub (${record.quoteNumber})`,
          purpose: 'FREIGHT_AND_SERVICES',
          paymentMethod: mapQuotationMethodToShipmentMethod(receipt.paymentMethod),
          status: 'CONFIRMED',
          amount: receipt.amount,
          currency: receipt.currency,
          exchangeRate: receipt.exchangeRate,
          paymentDate: receipt.paymentDate,
          bankAccountName: receipt.bankAccountName || 'Tài khoản công ty',
          transactionRef: receipt.bankTransactionRef || receipt.id,
          receivedBy: receipt.recordedBy || 'Kế toán thu',
          attachmentNote: receipt.attachmentName,
          notes: receipt.notes,
          linkedQuotationPaymentReceiptId: receipt.id,
          createdBy: receipt.recordedBy || 'Payment Hub Sync',
        },
        receipt.recordedBy || 'Payment Hub Sync',
        { skipQuotationHubSync: true }
      );
    } else if (action === 'DELETED') {
      const linked = readAllRaw().find(
        (p) => !p._deleted && p.linkedQuotationPaymentReceiptId === receiptId
      );
      if (linked) {
        ShipmentPaymentService.softDeletePayment(linked.id, 'Payment Hub Sync');
      }
    }
  } finally {
    isCrossSyncingWithQuotationHub = false;
  }
});
