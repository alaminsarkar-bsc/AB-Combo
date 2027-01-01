export type AutoLockMinutes = 0 | 5 | 15;
export type BiometricKind = 'platform' | 'passkey';

export interface BiometricConfig {
  uid: string;
  email: string;
  displayName: string;
  credentialId: string; // Base64URL-encoded WebAuthn public credential ID (no raw biometric ever stored)
  deviceLabel: string;
  kind?: BiometricKind;
  transports?: string[];
  enabled: boolean;
  autoLockMinutes: AutoLockMinutes;
  enrolledAt: string;
}

const STORAGE_PREFIX = 'hishabdesk_biometric_v1_';
const LAST_USER_KEY = 'hishabdesk_biometric_last_uid_v1';
const HIDDEN_AT_KEY = 'hishabdesk_biometric_hidden_at_v1';

function storageKey(uid: string): string {
  return `${STORAGE_PREFIX}${uid}`;
}

function bytesToBase64Url(bytes: Uint8Array): string {
  let binary = '';
  for (let i = 0; i < bytes.length; i++) {
    binary += String.fromCharCode(bytes[i]);
  }
  return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

function base64UrlToBytes(b64: string): Uint8Array {
  const padded = b64.replace(/-/g, '+').replace(/_/g, '/').padEnd(Math.ceil(b64.length / 4) * 4, '=');
  const binary = atob(padded);
  const out = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) {
    out[i] = binary.charCodeAt(i);
  }
  return out;
}

function randomChallenge(len = 32): ArrayBuffer {
  const arr = new Uint8Array(len);
  crypto.getRandomValues(arr);
  return arr.buffer.slice(arr.byteOffset, arr.byteOffset + arr.byteLength);
}

function toArrayBuffer(bytes: Uint8Array): ArrayBuffer {
  return bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength) as ArrayBuffer;
}

export function detectDeviceLabel(kind: BiometricKind = 'platform'): string {
  if (typeof navigator === 'undefined') return kind === 'passkey' ? 'Passkey' : 'This Device';
  const ua = navigator.userAgent || '';
  const suffix = kind === 'passkey' ? ' Passkey' : '';
  if (/Android/i.test(ua)) return `Android${suffix || ' Device'}`;
  if (/iPhone|iPad/i.test(ua)) return `iPhone / iPad${suffix}`;
  if (/Macintosh|Mac OS X/i.test(ua)) return `Mac${suffix || ' (Touch ID)'}`;
  if (/Windows/i.test(ua)) return `Windows PC${suffix || ' (Hello)'}`;
  return kind === 'passkey' ? 'Synced Passkey' : 'This Device';
}

export function isInEmbeddedFrame(): boolean {
  if (typeof window === 'undefined') return false;
  try {
    return window.self !== window.top;
  } catch {
    return true;
  }
}

export function isSecureContextForWebAuthn(): boolean {
  if (typeof window === 'undefined') return false;
  if (window.isSecureContext) return true;
  const host = window.location.hostname;
  return host === 'localhost' || host === '127.0.0.1';
}

export function isWebAuthnSupported(): boolean {
  return (
    typeof window !== 'undefined' &&
    typeof window.PublicKeyCredential !== 'undefined' &&
    typeof navigator !== 'undefined' &&
    Boolean(navigator.credentials?.create) &&
    Boolean(navigator.credentials?.get)
  );
}

export async function isPlatformBiometricAvailable(): Promise<boolean> {
  if (!isWebAuthnSupported()) return false;
  try {
    if (typeof window.PublicKeyCredential.isUserVerifyingPlatformAuthenticatorAvailable === 'function') {
      return await window.PublicKeyCredential.isUserVerifyingPlatformAuthenticatorAvailable();
    }
    return true;
  } catch {
    return false;
  }
}

export function getBiometricConfig(uid: string): BiometricConfig | null {
  if (typeof window === 'undefined' || !uid) return null;
  try {
    const raw = window.localStorage.getItem(storageKey(uid));
    if (!raw) return null;
    const parsed = JSON.parse(raw) as BiometricConfig;
    if (!parsed?.enabled || !parsed.credentialId) return null;
    return parsed;
  } catch {
    return null;
  }
}

export function isBiometricEnabled(uid?: string | null): boolean {
  if (!uid) return false;
  return Boolean(getBiometricConfig(uid)?.enabled);
}

export function getLastBiometricDeviceHint(): { email: string; displayName: string; deviceLabel: string } | null {
  if (typeof window === 'undefined') return null;
  try {
    const uid = window.localStorage.getItem(LAST_USER_KEY);
    if (!uid) return null;
    const cfg = getBiometricConfig(uid);
    if (!cfg) return null;
    return {
      email: cfg.email,
      displayName: cfg.displayName,
      deviceLabel: cfg.deviceLabel,
    };
  } catch {
    return null;
  }
}

export function mapWebAuthnErrorCode(err: unknown): string {
  if (err instanceof Error && [
    'UNSUPPORTED_BROWSER',
    'INSECURE_CONTEXT',
    'IFRAME_BLOCKED',
    'CANCELLED_OR_BLOCKED',
    'ALREADY_REGISTERED',
    'NO_AUTHENTICATOR',
    'ENROLL_CANCELLED',
  ].includes(err.message)) {
    return err.message;
  }
  const name = err && typeof err === 'object' && 'name' in err ? String((err as { name?: unknown }).name) : '';
  const msg = err instanceof Error ? err.message.toLowerCase() : '';
  if (name === 'SecurityError' || msg.includes('permissions policy') || msg.includes('feature is not enabled')) {
    return isInEmbeddedFrame() ? 'IFRAME_BLOCKED' : 'INSECURE_CONTEXT';
  }
  if (name === 'NotSupportedError' || name === 'ConstraintError') {
    return 'NO_AUTHENTICATOR';
  }
  if (name === 'InvalidStateError') {
    return 'ALREADY_REGISTERED';
  }
  if (name === 'NotAllowedError' || name === 'AbortError') {
    return isInEmbeddedFrame() ? 'IFRAME_BLOCKED' : 'CANCELLED_OR_BLOCKED';
  }
  return 'CANCELLED_OR_BLOCKED';
}

async function createWebAuthnCredential(
  user: { uid: string; email: string; displayName: string },
  mode: BiometricKind
): Promise<PublicKeyCredential | null> {
  const userBytes = new TextEncoder().encode(user.uid);
  const rpId = window.location.hostname;
  const authenticatorSelection: AuthenticatorSelectionCriteria =
    mode === 'platform'
      ? {
          authenticatorAttachment: 'platform',
          userVerification: 'preferred',
          residentKey: 'preferred',
        }
      : {
          userVerification: 'preferred',
          residentKey: 'preferred',
        };

  return (await navigator.credentials.create({
    publicKey: {
      challenge: randomChallenge(32),
      rp: {
        name: 'HishabDesk ERP',
        ...(rpId ? { id: rpId } : {}),
      },
      user: {
        id: toArrayBuffer(userBytes),
        name: user.email || user.uid,
        displayName: user.displayName || user.email || 'HishabDesk User',
      },
      pubKeyCredParams: [
        { type: 'public-key', alg: -7 },   // ES256
        { type: 'public-key', alg: -257 }, // RS256
      ],
      authenticatorSelection,
      timeout: 60000,
      attestation: 'none',
    },
  })) as PublicKeyCredential | null;
}

export async function enrollBiometric(
  user: { uid: string; email: string; displayName: string },
  autoLockMinutes: AutoLockMinutes = 5,
  preferredMode: BiometricKind = 'passkey'
): Promise<BiometricConfig> {
  if (!isWebAuthnSupported()) {
    throw new Error('UNSUPPORTED_BROWSER');
  }
  if (!isSecureContextForWebAuthn()) {
    throw new Error('INSECURE_CONTEXT');
  }

  let effectiveKind: BiometricKind = preferredMode;
  let credential: PublicKeyCredential | null = null;

  try {
    credential = await createWebAuthnCredential(user, preferredMode);
  } catch (err) {
    const code = mapWebAuthnErrorCode(err);
    // Automatically fallback from strict platform biometric to universal Passkey (Google Password Manager / device lock / QR)
    if (preferredMode === 'platform' && (code === 'NO_AUTHENTICATOR' || code === 'CANCELLED_OR_BLOCKED')) {
      try {
        effectiveKind = 'passkey';
        credential = await createWebAuthnCredential(user, 'passkey');
      } catch (fallbackErr) {
        throw new Error(mapWebAuthnErrorCode(fallbackErr));
      }
    } else {
      throw new Error(code);
    }
  }

  if (!credential) {
    throw new Error('ENROLL_CANCELLED');
  }

  const resp = credential.response as AuthenticatorAttestationResponse & {
    getTransports?: () => string[];
  };
  let transports: string[] | undefined;
  try {
    if (typeof resp.getTransports === 'function') {
      transports = resp.getTransports();
    }
  } catch {
    transports = undefined;
  }

  const cfg: BiometricConfig = {
    uid: user.uid,
    email: user.email,
    displayName: user.displayName,
    credentialId: bytesToBase64Url(new Uint8Array(credential.rawId)),
    deviceLabel: detectDeviceLabel(effectiveKind),
    kind: effectiveKind,
    ...(transports && transports.length > 0 ? { transports } : {}),
    enabled: true,
    autoLockMinutes,
    enrolledAt: new Date().toISOString(),
  };

  window.localStorage.setItem(storageKey(user.uid), JSON.stringify(cfg));
  window.localStorage.setItem(LAST_USER_KEY, user.uid);
  return cfg;
}

export async function verifyBiometric(uid: string, cloudPasskeyIds: string[] = []): Promise<boolean> {
  if (!isWebAuthnSupported()) {
    throw new Error('UNSUPPORTED_BROWSER');
  }
  if (!isSecureContextForWebAuthn()) {
    throw new Error('INSECURE_CONTEXT');
  }

  const cfg = getBiometricConfig(uid);
  const candidateIds = Array.from(
    new Set([
      ...(cfg?.credentialId ? [cfg.credentialId] : []),
      ...cloudPasskeyIds.filter((id) => typeof id === 'string' && id.length >= 8),
    ])
  );

  const allowCredentials: PublicKeyCredentialDescriptor[] = candidateIds.map((id) => ({
    type: 'public-key',
    id: toArrayBuffer(base64UrlToBytes(id)),
    // Intentionally omit strict transports filter so Passkey / Google Password Manager / hybrid / internal all prompt properly
  }));

  try {
    const assertion = await navigator.credentials.get({
      publicKey: {
        challenge: randomChallenge(32),
        ...(allowCredentials.length > 0 ? { allowCredentials } : {}),
        userVerification: 'preferred',
        timeout: 60000,
      },
    });

    if (!assertion) return false;
    try {
      window.sessionStorage.removeItem(HIDDEN_AT_KEY);
    } catch {
      // ignore
    }
    return true;
  } catch (err) {
    throw new Error(mapWebAuthnErrorCode(err));
  }
}

export function updateBiometricAutoLock(uid: string, autoLockMinutes: AutoLockMinutes): BiometricConfig | null {
  const cfg = getBiometricConfig(uid);
  if (!cfg) return null;
  const next: BiometricConfig = { ...cfg, autoLockMinutes };
  try {
    window.localStorage.setItem(storageKey(uid), JSON.stringify(next));
  } catch {
    // ignore
  }
  return next;
}

export function disableBiometric(uid: string): void {
  if (typeof window === 'undefined' || !uid) return;
  try {
    window.localStorage.removeItem(storageKey(uid));
    if (window.localStorage.getItem(LAST_USER_KEY) === uid) {
      window.localStorage.removeItem(LAST_USER_KEY);
    }
    window.sessionStorage.removeItem(HIDDEN_AT_KEY);
  } catch {
    // ignore
  }
}

export function recordAppHidden(): void {
  if (typeof window === 'undefined') return;
  try {
    window.sessionStorage.setItem(HIDDEN_AT_KEY, String(Date.now()));
  } catch {
    // ignore
  }
}

export function shouldAutoLockAfterResume(uid?: string | null, overrideMinutes?: AutoLockMinutes): boolean {
  if (typeof window === 'undefined' || !uid) return false;
  const cfg = getBiometricConfig(uid);
  const minutes = overrideMinutes ?? cfg?.autoLockMinutes ?? 0;
  if (minutes === 0) return false;
  try {
    const raw = window.sessionStorage.getItem(HIDDEN_AT_KEY);
    window.sessionStorage.removeItem(HIDDEN_AT_KEY);
    if (!raw) return false;
    const elapsedMs = Date.now() - Number(raw);
    return Number.isFinite(elapsedMs) && elapsedMs >= minutes * 60 * 1000;
  } catch {
    return false;
  }
}
