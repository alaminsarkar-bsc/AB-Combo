import {
  collection,
  getDocs,
  limit,
  query,
  Timestamp,
  where,
  type QueryConstraint,
} from 'firebase/firestore';
import { db } from '../firebase';

const DB_NAME = 'hishabdesk_delta_cache_v1';
const DB_VERSION = 1;
const STORE_NAME = 'collections';

export type SyncScope =
  | 'full'
  | 'boot'
  | 'dashboard'
  | 'pos'
  | 'inventory'
  | 'purchases'
  | 'shipments'
  | 'dealers'
  | 'rma'
  | 'reports'
  | 'settings';

export type CollectionKey =
  | 'products'
  | 'dealers'
  | 'sales'
  | 'shipments'
  | 'rma_claims'
  | 'ledger_entries'
  | 'suppliers'
  | 'purchases'
  | 'payrolls'
  | 'audit_logs'
  | 'users'
  | 'cash_closings'
  | 'branches'
  | 'stock_transfers'
  | 'purchase_returns'
  | 'stock_adjustments'
  | 'stock_movements'
  | 'purchase_orders'
  | 'product_bundles'
  | 'quotations'
  | 'staff_attendance'
  | 'staff_targets'
  | 'expense_budgets'
  | 'sale_returns'
  | 'recurring_expenses'
  | 'partners'
  | 'partner_transactions'
  | 'courier_settlements'
  | 'period_locks'
  | 'pdc_cheques'
  | 'contra_entries'
  | 'fx_contracts'
  | 'commission_slabs'
  | 'price_rules';

export interface CachedCollectionEntry<T = { id: string }> {
  cacheKey: string; // `${orgId}::${key}`
  orgId: string;
  key: CollectionKey;
  rows: T[];
  watermarkMs: number;
  lastFullSyncAt: number;
  lastDeltaSyncAt: number;
  deltaIndexUnsupported?: boolean;
}

const memoryCache = new Map<string, CachedCollectionEntry>();
let dbPromise: Promise<IDBDatabase | null> | null = null;

// Collections touched by each workspace tab so saving 1 POS memo only delta-syncs POS data
export const SCOPE_COLLECTIONS: Record<SyncScope, CollectionKey[] | 'ALL'> = {
  full: 'ALL',
  boot: 'ALL',
  dashboard: ['products', 'dealers', 'sales', 'shipments', 'rma_claims', 'ledger_entries'],
  pos: [
    'products',
    'dealers',
    'sales',
    'ledger_entries',
    'stock_movements',
    'quotations',
    'sale_returns',
    'period_locks',
    'price_rules',
  ],
  inventory: [
    'products',
    'branches',
    'stock_transfers',
    'purchases',
    'purchase_returns',
    'stock_adjustments',
    'stock_movements',
    'product_bundles',
    'suppliers',
  ],
  purchases: [
    'products',
    'suppliers',
    'purchases',
    'purchase_returns',
    'purchase_orders',
    'stock_movements',
    'ledger_entries',
  ],
  shipments: ['products', 'shipments', 'stock_movements', 'ledger_entries'],
  dealers: ['dealers', 'sales', 'ledger_entries'],
  rma: ['products', 'dealers', 'rma_claims', 'stock_movements'],
  reports: [
    'ledger_entries',
    'payrolls',
    'audit_logs',
    'users',
    'cash_closings',
    'stock_adjustments',
    'branches',
    'staff_attendance',
    'staff_targets',
    'expense_budgets',
    'recurring_expenses',
    'partners',
    'partner_transactions',
    'courier_settlements',
    'period_locks',
    'pdc_cheques',
    'contra_entries',
    'fx_contracts',
    'commission_slabs',
    'price_rules',
    'dealers',
    'suppliers',
    'products',
    'sales',
  ],
  settings: ['users', 'branches', 'audit_logs'],
};

const MINUTE = 60 * 1000;
const HOUR = 60 * MINUTE;

export const HOT_COOLDOWN_MS = 0; // Always delta-check active hot collections
export const WARM_COOLDOWN_MS = 10 * MINUTE;
export const COLD_COOLDOWN_MS = 30 * MINUTE;
export const DEFAULT_FULL_RECONCILE_MS = 6 * HOUR; // Periodically catches hard deletes from other devices
export const COLD_FULL_RECONCILE_MS = 12 * HOUR;

function getCacheKey(orgId: string, key: CollectionKey): string {
  return `${orgId}::${key}`;
}

function openDb(): Promise<IDBDatabase | null> {
  if (typeof window === 'undefined' || !('indexedDB' in window) || !window.indexedDB) {
    return Promise.resolve(null);
  }
  if (!dbPromise) {
    dbPromise = new Promise<IDBDatabase | null>((resolve) => {
      try {
        const req = window.indexedDB.open(DB_NAME, DB_VERSION);
        req.onupgradeneeded = () => {
          const idb = req.result;
          if (!idb.objectStoreNames.contains(STORE_NAME)) {
            const store = idb.createObjectStore(STORE_NAME, { keyPath: 'cacheKey' });
            store.createIndex('byOrg', 'orgId', { unique: false });
          }
        };
        req.onsuccess = () => resolve(req.result);
        req.onerror = () => resolve(null);
        req.onblocked = () => resolve(null);
      } catch {
        resolve(null);
      }
    });
  }
  return dbPromise;
}

/**
 * Rehydrates plain `{ seconds, nanoseconds }` objects (produced when Firestore Timestamps
 * pass through IndexedDB structured cloning) back into real Firestore `Timestamp` instances.
 */
export function rehydrateTimestamps<T>(value: T): T {
  if (value === null || value === undefined || typeof value !== 'object') {
    return value;
  }
  if (value instanceof Timestamp || value instanceof Date) {
    return value;
  }
  if (Array.isArray(value)) {
    return value.map((item) => rehydrateTimestamps(item)) as unknown as T;
  }
  const rec = value as Record<string, unknown>;
  const keys = Object.keys(rec);
  if (
    keys.length === 2 &&
    typeof rec.seconds === 'number' &&
    typeof rec.nanoseconds === 'number'
  ) {
    return new Timestamp(rec.seconds, rec.nanoseconds) as unknown as T;
  }
  // Firestore internal serialized form `_seconds`/`_nanoseconds`
  if (
    keys.length === 2 &&
    typeof rec._seconds === 'number' &&
    typeof rec._nanoseconds === 'number'
  ) {
    return new Timestamp(rec._seconds, rec._nanoseconds) as unknown as T;
  }
  const out: Record<string, unknown> = {};
  for (const k of keys) {
    out[k] = rehydrateTimestamps(rec[k]);
  }
  return out as T;
}

export function extractDocTimestampMs(
  docData: Record<string, unknown>,
  tsField: 'updatedAt' | 'createdAt'
): number {
  const candidates = [docData[tsField], docData.updatedAt, docData.createdAt];
  for (const raw of candidates) {
    if (!raw || typeof raw !== 'object') continue;
    const maybe = raw as { toMillis?: () => number; seconds?: number; nanoseconds?: number };
    if (typeof maybe.toMillis === 'function') {
      const ms = maybe.toMillis();
      if (Number.isFinite(ms) && ms > 0) return ms;
    }
    if (typeof maybe.seconds === 'number') {
      return maybe.seconds * 1000 + Math.floor((maybe.nanoseconds || 0) / 1e6);
    }
  }
  return 0;
}

export function computeMaxWatermarkMs<T extends { id: string }>(
  rows: T[],
  tsField: 'updatedAt' | 'createdAt'
): number {
  let max = 0;
  for (const row of rows) {
    const ms = extractDocTimestampMs(row as unknown as Record<string, unknown>, tsField);
    if (ms > max) max = ms;
  }
  return max;
}

export function mergeDeltaRows<T extends { id: string }>(
  existing: T[],
  deltas: T[],
  maxRows: number,
  sortFn: (a: T, b: T) => number
): T[] {
  const map = new Map<string, T>();
  for (const row of existing) map.set(row.id, row);
  for (const row of deltas) map.set(row.id, row);
  const merged = Array.from(map.values()).sort(sortFn);
  return maxRows > 0 && merged.length > maxRows ? merged.slice(0, maxRows) : merged;
}

async function readCacheEntry<T extends { id: string }>(
  orgId: string,
  key: CollectionKey
): Promise<CachedCollectionEntry<T> | null> {
  const cacheKey = getCacheKey(orgId, key);
  const mem = memoryCache.get(cacheKey);
  if (mem) {
    return mem as CachedCollectionEntry<T>;
  }
  const idb = await openDb();
  if (!idb) return null;
  return new Promise<CachedCollectionEntry<T> | null>((resolve) => {
    try {
      const tx = idb.transaction(STORE_NAME, 'readonly');
      const req = tx.objectStore(STORE_NAME).get(cacheKey);
      req.onsuccess = () => {
        const raw = req.result as CachedCollectionEntry<T> | undefined;
        if (!raw || !Array.isArray(raw.rows)) {
          resolve(null);
          return;
        }
        const rehydrated: CachedCollectionEntry<T> = {
          ...raw,
          rows: raw.rows.map((r) => rehydrateTimestamps(r)),
        };
        memoryCache.set(cacheKey, rehydrated as CachedCollectionEntry);
        resolve(rehydrated);
      };
      req.onerror = () => resolve(null);
    } catch {
      resolve(null);
    }
  });
}

async function writeCacheEntry<T extends { id: string }>(
  entry: CachedCollectionEntry<T>
): Promise<void> {
  memoryCache.set(entry.cacheKey, entry as CachedCollectionEntry);
  const idb = await openDb();
  if (!idb) return;
  await new Promise<void>((resolve) => {
    try {
      const tx = idb.transaction(STORE_NAME, 'readwrite');
      tx.objectStore(STORE_NAME).put(entry);
      tx.oncomplete = () => resolve();
      tx.onerror = () => resolve();
    } catch {
      resolve();
    }
  });
}

export async function readCachedCollection<T extends { id: string }>(
  orgId: string,
  key: CollectionKey
): Promise<T[] | null> {
  const entry = await readCacheEntry<T>(orgId, key);
  return entry ? entry.rows : null;
}

/**
 * Removes a single deleted doc from the local delta cache immediately (0 extra Firestore reads).
 * Works across org caches for the matching collection key so existing delete helpers keep their signatures.
 */
export function removeDocByIdFromDeltaCache(key: CollectionKey, docId: string): void {
  if (!docId) return;
  for (const [cacheKey, entry] of memoryCache.entries()) {
    if (entry.key !== key) continue;
    const nextRows = entry.rows.filter((r) => r.id !== docId);
    if (nextRows.length !== entry.rows.length) {
      const updated: CachedCollectionEntry = { ...entry, rows: nextRows };
      memoryCache.set(cacheKey, updated);
      void writeCacheEntry(updated);
    }
  }
}

export async function clearDeltaCacheForOrg(orgId: string): Promise<void> {
  for (const [cacheKey, entry] of memoryCache.entries()) {
    if (entry.orgId === orgId) {
      memoryCache.delete(cacheKey);
    }
  }
  const idb = await openDb();
  if (!idb) return;
  await new Promise<void>((resolve) => {
    try {
      const tx = idb.transaction(STORE_NAME, 'readwrite');
      const store = tx.objectStore(STORE_NAME);
      const index = store.index('byOrg');
      const req = index.getAllKeys(orgId);
      req.onsuccess = () => {
        const keys = req.result || [];
        for (const k of keys) store.delete(k);
      };
      tx.oncomplete = () => resolve();
      tx.onerror = () => resolve();
    } catch {
      resolve();
    }
  });
}

export function clearMemoryDeltaCache(): void {
  memoryCache.clear();
}

export function isCollectionInScope(key: CollectionKey, scope: SyncScope): boolean {
  const allowed = SCOPE_COLLECTIONS[scope];
  return allowed === 'ALL' || allowed.includes(key);
}

function isMissingIndexError(err: unknown): boolean {
  const code =
    err && typeof err === 'object' && 'code' in err
      ? String((err as { code?: unknown }).code || '')
      : '';
  const msg = err instanceof Error ? err.message.toLowerCase() : String(err).toLowerCase();
  return code === 'failed-precondition' || msg.includes('requires an index');
}

export interface SyncCollectionOptions<T extends { id: string }> {
  orgId: string;
  key: CollectionKey;
  /** Actual Firestore collection name (usually same as key). */
  collectionName?: string;
  /** Field used for incremental delta cursor (`updatedAt` for mutable docs, `createdAt` for append-only). */
  tsField: 'updatedAt' | 'createdAt';
  maxRows: number;
  /** If true, forces a fresh full fetch (e.g., manual Sync button, backup restore, demo reset). */
  forceFull?: boolean;
  /** Whether this collection is actively targeted by the current refresh scope. */
  inScope?: boolean;
  /** Minimum ms between server delta checks when NOT forced full and NOT invalidated by scope. */
  cooldownMs?: number;
  /** Max age of last full fetch before doing a periodic full reconcile (catches hard deletes from other devices). */
  fullReconcileMs?: number;
  /** Existing fetcher from erpService.ts used for full loads and initial hydration. */
  fullFetcher: () => Promise<T[]>;
  /** Sort comparator matching the collection's original fetcher. */
  sortFn: (a: T, b: T) => number;
}

/**
 * Smart Delta Sync fetcher:
 * 1. Offline -> returns local IndexedDB cache immediately (0 Firestore reads).
 * 2. Cached + out of scope or within cooldown -> returns cache immediately (0 Firestore reads).
 * 3. Cached + within fullReconcileMs -> runs incremental Firestore delta query (`tsField > watermark - 2s`)
 *    fetching ONLY newly created or updated documents (typically 0-5 reads instead of 250-1000!).
 * 4. If Firestore lacks a composite index for delta query -> gracefully records that fact and uses
 *    cache + cooldown instead of failing or throwing.
 * 5. First run on device / forceFull / periodic 6h reconcile -> fullFetcher() + updates watermark.
 */
export async function syncCollectionDelta<T extends { id: string }>(
  opts: SyncCollectionOptions<T>
): Promise<T[]> {
  const {
    orgId,
    key,
    collectionName = key,
    tsField,
    maxRows,
    forceFull = false,
    inScope = true,
    cooldownMs = HOT_COOLDOWN_MS,
    fullReconcileMs = DEFAULT_FULL_RECONCILE_MS,
    fullFetcher,
    sortFn,
  } = opts;

  const now = Date.now();
  const isOffline = typeof navigator !== 'undefined' && !navigator.onLine;
  const cached = await readCacheEntry<T>(orgId, key);

  // Offline: serve instant local cache (0 reads, 0ms hang)
  if (isOffline) {
    return cached ? cached.rows : await fullFetcher();
  }

  // If we already have cached rows and this collection isn't in the active mutation scope,
  // skip the network read completely (biggest read saver across 34 collections!)
  if (!forceFull && cached && !inScope) {
    return cached.rows;
  }

  // Respect cooldown for warm/cold collections unless forced full
  if (
    !forceFull &&
    cached &&
    cooldownMs > 0 &&
    now - cached.lastDeltaSyncAt < cooldownMs
  ) {
    return cached.rows;
  }

  // Avoid re-querying verified-empty collections repeatedly during rapid POS actions
  // (keeps watermarkMs=0 so future writes are never skipped due to device clock skew).
  if (
    !forceFull &&
    cached &&
    cached.rows.length === 0 &&
    now - cached.lastDeltaSyncAt < 2 * MINUTE
  ) {
    return cached.rows;
  }

  const needsFullReconcile =
    forceFull ||
    !cached ||
    cached.watermarkMs <= 0 ||
    now - cached.lastFullSyncAt >= fullReconcileMs;

  if (needsFullReconcile) {
    const rows = await fullFetcher();
    const watermarkMs = computeMaxWatermarkMs(rows, tsField);
    await writeCacheEntry<T>({
      cacheKey: getCacheKey(orgId, key),
      orgId,
      key,
      rows,
      watermarkMs,
      lastFullSyncAt: now,
      lastDeltaSyncAt: now,
      deltaIndexUnsupported: cached?.deltaIndexUnsupported,
    });
    return rows;
  }

  // If Firestore previously reported no composite index for delta query on this collection,
  // fall back cleanly to cache with periodic full refresh (never loops or errors).
  if (cached.deltaIndexUnsupported) {
    if (now - cached.lastDeltaSyncAt < Math.max(cooldownMs, 2 * MINUTE)) {
      return cached.rows;
    }
    const rows = await fullFetcher();
    const watermarkMs = computeMaxWatermarkMs(rows, tsField);
    await writeCacheEntry<T>({
      cacheKey: getCacheKey(orgId, key),
      orgId,
      key,
      rows,
      watermarkMs,
      lastFullSyncAt: now,
      lastDeltaSyncAt: now,
      deltaIndexUnsupported: true,
    });
    return rows;
  }

  // Run true incremental delta query (2s overlap protects against clock skew; deduped by doc id)
  try {
    const cursorTs = Timestamp.fromMillis(Math.max(0, cached.watermarkMs - 2000));
    const constraints: QueryConstraint[] = [
      where('orgId', '==', orgId),
      where(tsField, '>', cursorTs),
      limit(Math.max(100, Math.min(maxRows, 300))),
    ];
    const snap = await getDocs(query(collection(db, collectionName), ...constraints));
    if (snap.empty) {
      await writeCacheEntry<T>({
        ...cached,
        lastDeltaSyncAt: now,
      });
      return cached.rows;
    }

    const deltas = snap.docs.map((d) => ({ id: d.id, ...d.data() } as T));
    const merged = mergeDeltaRows(cached.rows, deltas, maxRows, sortFn);
    const nextWatermark = Math.max(
      cached.watermarkMs,
      computeMaxWatermarkMs(deltas, tsField)
    );
    await writeCacheEntry<T>({
      cacheKey: getCacheKey(orgId, key),
      orgId,
      key,
      rows: merged,
      watermarkMs: nextWatermark,
      lastFullSyncAt: cached.lastFullSyncAt,
      lastDeltaSyncAt: now,
    });
    return merged;
  } catch (err) {
    if (isMissingIndexError(err)) {
      // Remember gracefully so we never waste failed queries again on this device
      await writeCacheEntry<T>({
        ...cached,
        lastDeltaSyncAt: now,
        deltaIndexUnsupported: true,
      });
      return cached.rows;
    }
    // Transient network hiccup: safely return cached data instead of blanking the screen
    return cached.rows;
  }
}
