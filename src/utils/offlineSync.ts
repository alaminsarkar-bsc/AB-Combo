import {
  getDoc,
  getDocFromCache,
  getDocs,
  getDocsFromCache,
  waitForPendingWrites,
  type DocumentData,
  type DocumentReference,
  type DocumentSnapshot,
  type Query,
  type QuerySnapshot,
  type WriteBatch,
} from 'firebase/firestore';
import { db } from '../firebase';
import type { ShopTenant, UserProfile } from '../types';

const PENDING_QUEUE_KEY = 'hishabdesk_offline_pending_v1';
const SESSION_SNAPSHOT_KEY = 'hishabdesk_offline_session_v1';

export interface PendingOfflineItem {
  id: string;
  kind: 'sale' | 'payment' | 'ledger' | 'sync';
  label: string;
  createdAt: number;
}

export interface OfflineAuthUser {
  uid: string;
  email: string;
  displayName: string;
  photoURL: string | null;
}

interface OfflineSessionSnapshot {
  uid: string;
  authUser?: OfflineAuthUser;
  profile: UserProfile;
  shop: ShopTenant | null;
  savedAt: number;
}

type Listener = (items: PendingOfflineItem[]) => void;
const listeners = new Set<Listener>();

function emitQueue(items: PendingOfflineItem[]) {
  listeners.forEach((fn) => {
    try {
      fn(items);
    } catch {
      // ignore subscriber errors
    }
  });
}

export function getPendingOfflineItems(): PendingOfflineItem[] {
  if (typeof window === 'undefined') return [];
  try {
    const raw = window.localStorage.getItem(PENDING_QUEUE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? (parsed as PendingOfflineItem[]) : [];
  } catch {
    return [];
  }
}

function savePendingItems(items: PendingOfflineItem[]): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(PENDING_QUEUE_KEY, JSON.stringify(items.slice(-200)));
  } catch {
    // ignore storage quota errors
  }
  emitQueue(items);
}

export function addPendingOfflineItem(kind: PendingOfflineItem['kind'], label: string): string {
  const id = `off_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;
  const items = getPendingOfflineItems();
  items.push({ id, kind, label: label.slice(0, 120), createdAt: Date.now() });
  savePendingItems(items);
  return id;
}

export function removePendingOfflineItem(id: string): void {
  const items = getPendingOfflineItems().filter((it) => it.id !== id);
  savePendingItems(items);
}

export function clearPendingOfflineItems(): void {
  savePendingItems([]);
}

export function subscribePendingOffline(listener: Listener): () => void {
  listeners.add(listener);
  try {
    listener(getPendingOfflineItems());
  } catch {
    // ignore
  }
  return () => {
    listeners.delete(listener);
  };
}

/**
 * Saves non-sensitive user profile, auth display identity & shop status locally
 * so closing and reopening the installed desktop/mobile app offline enters POS
 * instantly without waiting on network login checks.
 */
export function saveOfflineSessionSnapshot(
  uid: string,
  profile: UserProfile | null,
  shop: ShopTenant | null,
  authUser?: Partial<OfflineAuthUser>
): void {
  if (typeof window === 'undefined' || !profile) return;
  try {
    const payload: OfflineSessionSnapshot = {
      uid,
      authUser: {
        uid,
        email: authUser?.email ?? profile.email ?? '',
        displayName: authUser?.displayName ?? profile.displayName ?? 'Store User',
        photoURL: authUser?.photoURL ?? profile.photoUrl ?? null,
      },
      profile: {
        uid: profile.uid,
        email: profile.email,
        displayName: profile.displayName,
        role: profile.role,
        active: profile.active,
        orgId: profile.orgId,
        ...(profile.designation ? { designation: profile.designation } : {}),
        ...(profile.phone ? { phone: profile.phone } : {}),
        ...(profile.photoUrl ? { photoUrl: profile.photoUrl } : {}),
        ...(profile.assignedBranchId ? { assignedBranchId: profile.assignedBranchId } : {}),
        ...(profile.assignedBranchName ? { assignedBranchName: profile.assignedBranchName } : {}),
      },
      shop: shop ? { ...shop } : null,
      savedAt: Date.now(),
    };
    window.localStorage.setItem(SESSION_SNAPSHOT_KEY, JSON.stringify(payload));
  } catch {
    // ignore storage errors
  }
}

export function loadOfflineSessionSnapshot(
  uid: string
): { profile: UserProfile; shop: ShopTenant | null; authUser: OfflineAuthUser } | null {
  if (typeof window === 'undefined') return null;
  try {
    const raw = window.localStorage.getItem(SESSION_SNAPSHOT_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as OfflineSessionSnapshot;
    if (!parsed || parsed.uid !== uid || !parsed.profile?.orgId) return null;
    return {
      profile: parsed.profile,
      shop: parsed.shop || null,
      authUser: parsed.authUser || {
        uid: parsed.uid,
        email: parsed.profile.email || '',
        displayName: parsed.profile.displayName || 'Store User',
        photoURL: parsed.profile.photoUrl || null,
      },
    };
  } catch {
    return null;
  }
}

/**
 * Loads the last signed-in session snapshot on this device (cleared on explicit sign-out).
 * Used when booting offline before Firebase Auth finishes restoring IndexedDB state.
 */
export function loadAnyOfflineSessionSnapshot():
  | { uid: string; profile: UserProfile; shop: ShopTenant | null; authUser: OfflineAuthUser }
  | null {
  if (typeof window === 'undefined') return null;
  try {
    const raw = window.localStorage.getItem(SESSION_SNAPSHOT_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as OfflineSessionSnapshot;
    if (!parsed || !parsed.uid || !parsed.profile?.orgId || !parsed.profile.active) return null;
    return {
      uid: parsed.uid,
      profile: parsed.profile,
      shop: parsed.shop || null,
      authUser: parsed.authUser || {
        uid: parsed.uid,
        email: parsed.profile.email || '',
        displayName: parsed.profile.displayName || 'Store User',
        photoURL: parsed.profile.photoUrl || null,
      },
    };
  } catch {
    return null;
  }
}

export function clearOfflineSessionSnapshot(): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.removeItem(SESSION_SNAPSHOT_KEY);
  } catch {
    // ignore
  }
}

/**
 * Instant cache-first document reader:
 * - When offline: reads straight from IndexedDB cache in milliseconds (never waits for server timeout).
 * - When online: races server read against timeoutMs (default 4s), falling back to IndexedDB cache on flaky Wi-Fi.
 */
export async function getDocOfflineFirst<T = DocumentData>(
  ref: DocumentReference<T>,
  timeoutMs = 4000
): Promise<DocumentSnapshot<T>> {
  const isOffline = typeof navigator !== 'undefined' && !navigator.onLine;
  if (isOffline) {
    try {
      return await getDocFromCache(ref);
    } catch {
      // Cache miss while offline; fall through to standard getDoc (which throws fast when offline)
      return await getDoc(ref);
    }
  }

  return new Promise<DocumentSnapshot<T>>((resolve, reject) => {
    let done = false;
    const timer = window.setTimeout(async () => {
      if (done) return;
      try {
        const cached = await getDocFromCache(ref);
        if (!done) {
          done = true;
          resolve(cached);
        }
      } catch {
        // No cache entry; keep waiting for server result
      }
    }, timeoutMs);

    getDoc(ref)
      .then((snap) => {
        window.clearTimeout(timer);
        if (!done) {
          done = true;
          resolve(snap);
        }
      })
      .catch(async (err) => {
        window.clearTimeout(timer);
        if (done) return;
        try {
          const cached = await getDocFromCache(ref);
          done = true;
          resolve(cached);
        } catch {
          done = true;
          reject(err);
        }
      });
  });
}

/**
 * Instant cache-first query reader:
 * - When offline: reads straight from IndexedDB cache in milliseconds (never hangs on buffering).
 * - When online: races server query against timeoutMs (default 4s), falling back to cached rows on dead Wi-Fi.
 */
export async function getDocsOfflineFirst<T = DocumentData>(
  q: Query<T>,
  timeoutMs = 4000
): Promise<QuerySnapshot<T>> {
  const isOffline = typeof navigator !== 'undefined' && !navigator.onLine;
  if (isOffline) {
    try {
      return await getDocsFromCache(q);
    } catch {
      return await getDocs(q);
    }
  }

  return new Promise<QuerySnapshot<T>>((resolve, reject) => {
    let done = false;
    const timer = window.setTimeout(async () => {
      if (done) return;
      try {
        const cached = await getDocsFromCache(q);
        if (!done) {
          done = true;
          resolve(cached);
        }
      } catch {
        // No cache entry; keep waiting
      }
    }, timeoutMs);

    getDocs(q)
      .then((snap) => {
        window.clearTimeout(timer);
        if (!done) {
          done = true;
          resolve(snap);
        }
      })
      .catch(async (err) => {
        window.clearTimeout(timer);
        if (done) return;
        try {
          const cached = await getDocsFromCache(q);
          done = true;
          resolve(cached);
        } catch {
          done = true;
          reject(err);
        }
      });
  });
}

/**
 * Ask the browser / OS to mark device IndexedDB storage as persistent so
 * cached inventory, dealers, and offline bills are never auto-evicted.
 */
export async function requestPersistentDeviceStorage(): Promise<boolean> {
  try {
    if (typeof navigator !== 'undefined' && navigator.storage?.persist) {
      return await navigator.storage.persist();
    }
  } catch {
    // unsupported browser
  }
  return false;
}

/**
 * Commits a Firestore WriteBatch in an offline-first way:
 * - Firestore writes the batch into IndexedDB immediately before server ACK.
 * - While offline (or on slow >3.5s mobile connections), resolves right away as
 *   queued so POS checkout & receipt printing never freeze.
 * - Tracks pending items and automatically clears them once Firestore confirms sync.
 */
export async function commitBatchOfflineSafe(
  batch: WriteBatch,
  options: {
    kind: PendingOfflineItem['kind'];
    label: string;
    timeoutMs?: number;
  }
): Promise<{ queuedOffline: boolean }> {
  const timeoutMs = options.timeoutMs ?? 3500;
  const isOfflineNow = typeof navigator !== 'undefined' && !navigator.onLine;
  const commitPromise = batch.commit();

  if (isOfflineNow) {
    const pendingId = addPendingOfflineItem(options.kind, options.label);
    commitPromise
      .then(() => {
        removePendingOfflineItem(pendingId);
      })
      .catch(() => {
        // Firestore retries automatically; keep item until manual sync / reconnect confirms
      });
    return { queuedOffline: true };
  }

  let settled = false;
  let pendingId: string | null = null;

  return new Promise<{ queuedOffline: boolean }>((resolve, reject) => {
    const timer = window.setTimeout(() => {
      if (settled) return;
      settled = true;
      pendingId = addPendingOfflineItem(options.kind, options.label);
      resolve({ queuedOffline: true });
    }, timeoutMs);

    commitPromise
      .then(() => {
        window.clearTimeout(timer);
        if (pendingId) {
          removePendingOfflineItem(pendingId);
        }
        if (!settled) {
          settled = true;
          resolve({ queuedOffline: false });
        }
      })
      .catch((err) => {
        window.clearTimeout(timer);
        if (pendingId) {
          removePendingOfflineItem(pendingId);
        }
        if (!settled) {
          settled = true;
          reject(err);
        }
      });
  });
}

/**
 * Waits for Firestore's IndexedDB offline queue to flush to the cloud server.
 * Resolves true once all pending local writes have been acknowledged.
 */
export async function flushPendingOfflineWrites(): Promise<boolean> {
  if (typeof navigator !== 'undefined' && !navigator.onLine) return false;
  try {
    await waitForPendingWrites(db);
    clearPendingOfflineItems();
    return true;
  } catch {
    return false;
  }
}

export function isLikelyOfflineError(err: unknown): boolean {
  const msg = err instanceof Error ? err.message.toLowerCase() : String(err).toLowerCase();
  return (
    msg.includes('offline') ||
    msg.includes('unavailable') ||
    msg.includes('network') ||
    msg.includes('failed to fetch') ||
    msg.includes('connection problem')
  );
}
