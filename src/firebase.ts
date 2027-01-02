import { initializeApp } from 'firebase/app';
import {
  getAuth,
  GoogleAuthProvider,
  onAuthStateChanged,
  reauthenticateWithPopup,
  signInWithPopup,
} from 'firebase/auth';
import {
  doc,
  getDocFromServer,
  getFirestore,
  initializeFirestore,
  persistentLocalCache,
  persistentMultipleTabManager,
  persistentSingleTabManager,
  type Firestore,
} from 'firebase/firestore';
import firebaseConfig from '../firebase-applet-config.json';
import { isNativeAppShell } from './utils/platform';

const app = initializeApp(firebaseConfig);

const firestoreDbId =
  (firebaseConfig as { firestoreDatabaseId?: string }).firestoreDatabaseId ||
  'ai-studio-74123437-197e-430c-b94c-dd64b8721cdd';

function createSyncedFirestore(): Firestore {
  try {
    if (typeof window !== 'undefined' && 'indexedDB' in window && window.indexedDB) {
      // Android WebView / single-window native shells can hang on multi-tab IndexedDB locks.
      const tabManager = isNativeAppShell()
        ? persistentSingleTabManager({ forceOwnership: true })
        : persistentMultipleTabManager();
      return initializeFirestore(
        app,
        {
          localCache: persistentLocalCache({ tabManager }),
        },
        firestoreDbId
      );
    }
  } catch {
    // Fallback to standard Firestore instance when persistent cache is unavailable
  }
  return firestoreDbId ? getFirestore(app, firestoreDbId) : getFirestore(app);
}

export const db = createSyncedFirestore();
export const auth = getAuth(app);
export const DRIVE_BACKUP_SCOPE = 'https://www.googleapis.com/auth/drive.file';
// Keep primary login scope minimal so unverified OAuth testing mode never blocks subscriber sign-in;
// Drive permission is requested incrementally via requestGoogleDriveAccessToken().
export const googleProvider = new GoogleAuthProvider();
googleProvider.setCustomParameters({ prompt: 'select_account' });

// Strict in-memory cache only for Google Workspace OAuth access token (never localStorage/sessionStorage)
let cachedGoogleAccessToken: string | null = null;

onAuthStateChanged(auth, (user) => {
  if (!user) {
    cachedGoogleAccessToken = null;
  }
});

export function getGoogleAccessToken(): string | null {
  return cachedGoogleAccessToken;
}

export function clearGoogleAccessToken(): void {
  cachedGoogleAccessToken = null;
}

export async function requestGoogleDriveAccessToken(forcePrompt = false): Promise<string> {
  if (!forcePrompt && cachedGoogleAccessToken) {
    return cachedGoogleAccessToken;
  }

  const driveProvider = new GoogleAuthProvider();
  driveProvider.addScope(DRIVE_BACKUP_SCOPE);
  if (auth.currentUser?.email) {
    driveProvider.setCustomParameters({
      login_hint: auth.currentUser.email,
      ...(forcePrompt ? { prompt: 'consent' } : {}),
    });
  } else {
    driveProvider.setCustomParameters({ prompt: 'select_account' });
  }

  const result = auth.currentUser
    ? await reauthenticateWithPopup(auth.currentUser, driveProvider)
    : await signInWithPopup(auth, driveProvider);

  const credential = GoogleAuthProvider.credentialFromResult(result);
  const accessToken = credential?.accessToken;
  if (!accessToken) {
    throw new Error('Could not obtain Google Drive access permission. Please try again.');
  }

  cachedGoogleAccessToken = accessToken;
  return accessToken;
}

export const BOOTSTRAPPED_ADMIN_EMAIL = 'alaminsarkar.softwarelab@gmail.com';
export const SUPER_ADMIN_EMAILS = [
  'alaminsarkar.softwarelab@gmail.com',
  'alaminsarkar.bsc@gmail.com',
] as const;

export enum OperationType {
  CREATE = 'create',
  UPDATE = 'update',
  DELETE = 'delete',
  LIST = 'list',
  GET = 'get',
  WRITE = 'write',
}

export interface FirestoreErrorInfo {
  error: string;
  operationType: OperationType;
  path: string | null;
  authInfo: {
    userId?: string | null;
    email?: string | null;
    emailVerified?: boolean | null;
    isAnonymous?: boolean | null;
    tenantId?: string | null;
    providerInfo?: {
      providerId?: string | null;
      email?: string | null;
    }[];
  };
}

export function handleFirestoreError(
  error: unknown,
  operationType: OperationType,
  path: string | null
): never {
  const errInfo: FirestoreErrorInfo = {
    error: error instanceof Error ? error.message : String(error),
    authInfo: {
      userId: auth.currentUser?.uid,
      email: auth.currentUser?.email,
      emailVerified: auth.currentUser?.emailVerified,
      isAnonymous: auth.currentUser?.isAnonymous,
      tenantId: auth.currentUser?.tenantId,
      providerInfo:
        auth.currentUser?.providerData?.map((provider) => ({
          providerId: provider.providerId,
          email: provider.email,
        })) || [],
    },
    operationType,
    path,
  };
  console.error('[CloudService]', errInfo);
  const rawMsg = error instanceof Error ? error.message : String(error);
  const lower = rawMsg.toLowerCase();
  let safeMessage = 'Could not complete your request right now. Please try again.';
  if (lower.includes('permission') || lower.includes('insufficient')) {
    safeMessage = 'You do not have permission for this action right now. Please sign in again or contact your shop admin.';
  } else if (lower.includes('offline') || lower.includes('unavailable') || lower.includes('network')) {
    safeMessage = 'Connection problem detected. Please check your internet and try again.';
  } else if (lower.includes('quota') || lower.includes('resource-exhausted')) {
    safeMessage = 'The service is temporarily busy. Please wait a moment and try again.';
  } else if (lower.includes('unauthenticated') || lower.includes('expired')) {
    safeMessage = 'Your session has expired. Please sign in again.';
  } else if (lower.includes('not-found')) {
    safeMessage = 'The requested record could not be found.';
  }
  const safeErr = new Error(safeMessage);
  const rawCode =
    error && typeof error === 'object' && 'code' in error && typeof (error as { code?: unknown }).code === 'string'
      ? (error as { code: string }).code
      : '';
  if (rawCode) {
    (safeErr as Error & { code?: string }).code = rawCode;
  }
  throw safeErr;
}

async function testConnection() {
  if (typeof navigator !== 'undefined' && !navigator.onLine) return;
  try {
    await getDocFromServer(doc(db, 'test', 'connection'));
  } catch (error) {
    if (error instanceof Error && error.message.includes('the client is offline')) {
      console.warn('[HishabDesk] Connection offline.');
    }
  }
}
if (typeof window !== 'undefined' && !isNativeAppShell()) {
  window.setTimeout(() => {
    void testConnection();
  }, 1500);
}
