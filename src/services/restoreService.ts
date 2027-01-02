import {
  collection,
  doc,
  getDocs,
  limit,
  query,
  serverTimestamp,
  setDoc,
  Timestamp,
  where,
  writeBatch,
} from 'firebase/firestore';
import { auth, db } from '../firebase';

export interface RestoreCollectionSpec {
  backupKey: string;
  collectionName: string;
  /** Collections with `allow update: if false` in firestore.rules */
  createOnly?: boolean;
}

export const RESTORE_COLLECTION_SPECS: RestoreCollectionSpec[] = [
  { backupKey: 'branches', collectionName: 'branches' },
  { backupKey: 'products', collectionName: 'products' },
  { backupKey: 'productBundles', collectionName: 'product_bundles' },
  { backupKey: 'dealers', collectionName: 'dealers' },
  { backupKey: 'suppliers', collectionName: 'suppliers' },
  { backupKey: 'sales', collectionName: 'sales' },
  { backupKey: 'saleReturns', collectionName: 'sale_returns' },
  { backupKey: 'quotations', collectionName: 'quotations' },
  { backupKey: 'shipments', collectionName: 'shipments' },
  { backupKey: 'rmaClaims', collectionName: 'rma_claims' },
  { backupKey: 'ledgerEntries', collectionName: 'ledger_entries' },
  { backupKey: 'purchases', collectionName: 'purchases' },
  { backupKey: 'purchaseReturns', collectionName: 'purchase_returns' },
  { backupKey: 'purchaseOrders', collectionName: 'purchase_orders' },
  { backupKey: 'payrolls', collectionName: 'payrolls' },
  { backupKey: 'cashClosings', collectionName: 'cash_closings' },
  { backupKey: 'stockTransfers', collectionName: 'stock_transfers' },
  { backupKey: 'stockAdjustments', collectionName: 'stock_adjustments', createOnly: true },
  { backupKey: 'stockMovements', collectionName: 'stock_movements', createOnly: true },
  { backupKey: 'recurringExpenses', collectionName: 'recurring_expenses' },
  { backupKey: 'partners', collectionName: 'partners' },
  { backupKey: 'partnerTransactions', collectionName: 'partner_transactions' },
  { backupKey: 'courierSettlements', collectionName: 'courier_settlements' },
  { backupKey: 'periodLocks', collectionName: 'period_locks' },
  { backupKey: 'pdcCheques', collectionName: 'pdc_cheques' },
  { backupKey: 'contraEntries', collectionName: 'contra_entries' },
  { backupKey: 'fxContracts', collectionName: 'fx_contracts' },
  { backupKey: 'commissionSlabs', collectionName: 'commission_slabs' },
  { backupKey: 'priceRules', collectionName: 'price_rules' },
];

export interface BackupPreviewInfo {
  shopName: string;
  sourceOrgId: string;
  exportedAt: string;
  totalRecords: number;
  counts: Record<string, number>;
  hasSettings: boolean;
  mergeCount: number;
}

export interface RestoreProgress {
  collectionName: string;
  processed: number;
  total: number;
}

export interface RestoreResult {
  createdCount: number;
  updatedCount: number;
  skippedCount: number;
  settingsRestored: boolean;
  failedCollections: string[];
}

const VALID_ID_REGEX = /^[a-zA-Z0-9_-]{1,128}$/;

function sanitizeDocId(rawId: unknown, prefix: string, index: number): string {
  if (typeof rawId === 'string') {
    const trimmed = rawId.trim();
    if (VALID_ID_REGEX.test(trimmed)) return trimmed;
    const cleaned = trimmed.replace(/[^a-zA-Z0-9_-]/g, '_').slice(0, 120);
    if (cleaned.length >= 1) return cleaned;
  }
  return `${prefix}_rst_${index}_${Date.now().toString(36).slice(-5)}`;
}

function reviveFirestoreValue(value: unknown): unknown {
  if (value === undefined) return undefined;
  if (value === null) return null;
  if (typeof value !== 'object') return value;
  if (Array.isArray(value)) {
    return value
      .map((item) => reviveFirestoreValue(item))
      .filter((item) => item !== undefined);
  }
  const rec = value as Record<string, unknown>;
  const keys = Object.keys(rec);

  // Convert serialized Firestore Timestamp JSON back into a real Timestamp instance
  const sec =
    typeof rec.seconds === 'number'
      ? rec.seconds
      : typeof rec._seconds === 'number'
      ? rec._seconds
      : null;
  const nano =
    typeof rec.nanoseconds === 'number'
      ? rec.nanoseconds
      : typeof rec._nanoseconds === 'number'
      ? rec._nanoseconds
      : 0;
  if (sec !== null && keys.length <= 3 && keys.every((k) => ['seconds', 'nanoseconds', '_seconds', '_nanoseconds', 'type'].includes(k))) {
    try {
      return new Timestamp(Math.floor(sec), Math.floor(nano));
    } catch {
      return null;
    }
  }

  const out: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(rec)) {
    const cleaned = reviveFirestoreValue(v);
    if (cleaned !== undefined) {
      out[k] = cleaned;
    }
  }
  return out;
}

export function inspectBackupPayload(raw: unknown): BackupPreviewInfo {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
    throw new Error('Selected file is not a valid HishabDesk JSON backup.');
  }
  const obj = raw as Record<string, unknown>;
  const counts: Record<string, number> = {};
  let totalRecords = 0;

  for (const spec of RESTORE_COLLECTION_SPECS) {
    const list = Array.isArray(obj[spec.backupKey]) ? (obj[spec.backupKey] as unknown[]) : [];
    counts[spec.backupKey] = list.length;
    totalRecords += list.length;
  }

  const hasSettings = Boolean(obj.settings && typeof obj.settings === 'object' && !Array.isArray(obj.settings));
  if (totalRecords === 0 && !hasSettings) {
    throw new Error('No HishabDesk store data found inside this backup file.');
  }

  return {
    shopName: typeof obj.shopName === 'string' && obj.shopName.trim() ? obj.shopName.trim() : '—',
    sourceOrgId: typeof obj.orgId === 'string' ? obj.orgId : '',
    exportedAt: String(obj.lastMergedAt || obj.exportedAt || ''),
    totalRecords,
    counts,
    hasSettings,
    mergeCount: Number(obj.mergeCount) || 1,
  };
}

/**
 * Safely restores a HishabDesk JSON backup (from Google Drive or local file)
 * into the active shop's Firestore collections using batched safe-merge writes.
 *
 * - Never deletes existing newer records.
 * - Enforces active `orgId` and valid document IDs matching firestore.rules.
 * - Preserves immutable `createdBy`/`createdAt` fields and skips update-forbidden audit collections.
 */
export async function restoreShopBackupToFirestore(params: {
  orgId: string;
  backupData: Record<string, unknown>;
  restoreSettings?: boolean;
  onProgress?: (progress: RestoreProgress) => void;
}): Promise<RestoreResult> {
  const { orgId, backupData, restoreSettings = false, onProgress } = params;
  const currentUid = auth.currentUser?.uid;
  if (!currentUid) {
    throw new Error('Please sign in first before restoring a backup.');
  }

  const preview = inspectBackupPayload(backupData);
  const totalWork = preview.totalRecords + (restoreSettings && preview.hasSettings ? 1 : 0);
  let processed = 0;
  let createdCount = 0;
  let updatedCount = 0;
  let skippedCount = 0;
  let settingsRestored = false;
  const failedCollections: string[] = [];

  const emitProgress = (collectionName: string) => {
    onProgress?.({ collectionName, processed, total: totalWork });
  };

  // Optional settings restore (never overwrites adminOverridePinHash)
  if (restoreSettings && preview.hasSettings) {
    try {
      const rawSettings = reviveFirestoreValue(backupData.settings) as Record<string, unknown>;
      delete rawSettings.adminOverridePinHash;
      delete rawSettings.createdAt;
      delete rawSettings.createdBy;
      const cleanSettings: Record<string, unknown> = {
        ...rawSettings,
        orgId,
        updatedAt: serverTimestamp(),
      };
      await setDoc(doc(db, 'settings', orgId), cleanSettings, { merge: true });
      settingsRestored = true;
    } catch {
      failedCollections.push('settings');
    }
    processed += 1;
    emitProgress('settings');
  }

  const BATCH_CHUNK = 300;

  for (const spec of RESTORE_COLLECTION_SPECS) {
    const rawList = Array.isArray(backupData[spec.backupKey])
      ? (backupData[spec.backupKey] as unknown[])
      : [];
    if (rawList.length === 0) continue;

    // Fetch existing document IDs for this org so create vs update obeys firestore.rules
    const existingIds = new Set<string>();
    try {
      const existingSnap = await getDocs(
        query(collection(db, spec.collectionName), where('orgId', '==', orgId), limit(5000))
      );
      existingSnap.forEach((d) => existingIds.add(d.id));
    } catch {
      // If listing fails, proceed cautiously and fall back to per-item error capture
    }

    const pendingOps: Array<{ id: string; isCreate: boolean; data: Record<string, unknown> }> = [];
    for (let i = 0; i < rawList.length; i += 1) {
      const entry = rawList[i];
      if (!entry || typeof entry !== 'object' || Array.isArray(entry)) {
        skippedCount += 1;
        processed += 1;
        continue;
      }

      const revived = reviveFirestoreValue(entry) as Record<string, unknown>;
      const docId = sanitizeDocId(revived.id, spec.backupKey.slice(0, 6), i);
      const existsAlready = existingIds.has(docId);

      // Immutable create-only collections cannot be updated once written
      if (spec.createOnly && existsAlready) {
        skippedCount += 1;
        processed += 1;
        continue;
      }

      const payload: Record<string, unknown> = {
        ...revived,
        id: docId,
        orgId,
      };

      if (existsAlready) {
        // Never overwrite immutable audit fields on update
        delete payload.createdBy;
        delete payload.createdAt;
        payload.updatedAt = serverTimestamp();
      } else {
        payload.createdBy = currentUid;
        payload.createdAt = serverTimestamp();
        if (spec.createOnly) {
          delete payload.updatedAt;
        } else {
          payload.updatedAt = serverTimestamp();
        }
      }

      pendingOps.push({ id: docId, isCreate: !existsAlready, data: payload });
    }

    // Write in batches; if a batch fails due to a single invalid record, fall back to individual writes
    for (let offset = 0; offset < pendingOps.length; offset += BATCH_CHUNK) {
      const chunk = pendingOps.slice(offset, offset + BATCH_CHUNK);
      try {
        const batch = writeBatch(db);
        for (const op of chunk) {
          const ref = doc(db, spec.collectionName, op.id);
          if (op.isCreate) {
            batch.set(ref, op.data);
          } else {
            batch.set(ref, op.data, { merge: true });
          }
        }
        await batch.commit();
        for (const op of chunk) {
          if (op.isCreate) createdCount += 1;
          else updatedCount += 1;
        }
      } catch {
        let colHadError = false;
        for (const op of chunk) {
          try {
            const ref = doc(db, spec.collectionName, op.id);
            if (op.isCreate) {
              await setDoc(ref, op.data);
            } else {
              await setDoc(ref, op.data, { merge: true });
            }
            if (op.isCreate) createdCount += 1;
            else updatedCount += 1;
          } catch {
            skippedCount += 1;
            colHadError = true;
          }
        }
        if (colHadError && !failedCollections.includes(spec.collectionName)) {
          failedCollections.push(spec.collectionName);
        }
      }
      processed += chunk.length;
      emitProgress(spec.collectionName);
    }
  }

  return {
    createdCount,
    updatedCount,
    skippedCount,
    settingsRestored,
    failedCollections,
  };
}
