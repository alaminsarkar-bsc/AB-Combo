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
  type Firestore,
} from 'firebase/firestore';
import firebaseConfig from '../firebase-applet-config.json';

const app = initializeApp(firebaseConfig);

const firestoreDbId =
  (firebaseConfig as { firestoreDatabaseId?: string }).firestoreDatabaseId ||
  'ai-studio-74123437-197e-430c-b94c-dd64b8721cdd';

function createSyncedFirestore(): Firestore {
  try {
    if (typeof window !== 'undefined' && 'indexedDB' in window && window.indexedDB) {
      return initializeFirestore(
        app,
        {
          localCache: persistentLocalCache({
            tabManager: persistentMultipleTabManager(),
          }),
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
// Keep primary login scope minimal (profile/email) so Google OAuth Testing mode never blocks subscriber sign-in;
// Drive scope is requested incrementally via requestGoogleDriveAccessToken() when user opens Drive Backup.
export const googleProvider = new GoogleAuthProvider();
googleProvider.setCustomParameters({ prompt: 'select_account' });

// In-memory cache only for Google Workspace OAuth access token (never stored in localStorage/sessionStorage)
let cachedGoogleAccessToken: string | null = null;

onAuthStateChanged(auth, (user) => {
  if (!user) {
    cachedGoogleAccessToken = null;
  }
});

export function setGoogleAccessToken(token: string | null): void {
  cachedGoogleAccessToken = token || null;
}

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
    driveProvider.setCustomParameters({ login_hint: auth.currentUser.email });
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
  console.error('Firestore Error: ', JSON.stringify(errInfo));
  throw new Error(JSON.stringify(errInfo));
}

async function testConnection() {
  try {
    await getDocFromServer(doc(db, 'test', 'connection'));
  } catch (error) {
    if (error instanceof Error && error.message.includes('the client is offline')) {
      console.error('Please check your Firebase configuration.');
    }
  }
}
testConnection();
