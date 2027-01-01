import { GoogleAuthProvider, reauthenticateWithPopup } from 'firebase/auth';
import {
  doc,
  getDoc,
  getDocFromServer,
  serverTimestamp,
  setDoc,
  Timestamp,
} from 'firebase/firestore';
import { auth, db, handleFirestoreError, OperationType } from '../firebase';
import type { AutoLockMinutes } from '../utils/biometricAuth';

export interface CloudPasskeyEntry {
  id: string;
  deviceLabel: string;
  createdAt: string;
}

export interface UserSecurityRecord {
  uid: string;
  pinEnabled: boolean;
  pinLength: 0 | 4 | 6;
  pinSalt: string;
  pinHash: string;
  pinPromptDismissed: boolean;
  pinUpdatedAt?: Timestamp | Date | null;
  autoLockMinutes: AutoLockMinutes;
  passkeys: CloudPasskeyEntry[];
  updatedAt?: Timestamp | Date | null;
}

const FAIL_KEY_PREFIX = 'hishabdesk_pin_fails_v1_';
const MAX_PIN_ATTEMPTS = 5;
const LOCKOUT_MS = 2 * 60 * 1000;
const PBKDF2_ITERATIONS = 100000;

function bytesToHex(bytes: Uint8Array): string {
  return Array.from(bytes)
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('');
}

function hexToBytes(hex: string): Uint8Array {
  const clean = hex.length % 2 === 0 ? hex : `0${hex}`;
  const out = new Uint8Array(clean.length / 2);
  for (let i = 0; i < out.length; i++) {
    out[i] = parseInt(clean.slice(i * 2, i * 2 + 2), 16);
  }
  return out;
}

function constantTimeEqual(a: string, b: string): boolean {
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) {
    diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  }
  return diff === 0;
}

function generateSaltHex(byteLen = 16): string {
  const bytes = new Uint8Array(byteLen);
  crypto.getRandomValues(bytes);
  return bytesToHex(bytes);
}

export function isValidSecurityPinFormat(pin: string): pin is string {
  return /^\d{4}$/.test(pin) || /^\d{6}$/.test(pin);
}

export async function hashPinPbkdf2(pin: string, saltHex: string): Promise<string> {
  const enc = new TextEncoder();
  const pinBytes = enc.encode(pin);
  const saltBytes = hexToBytes(saltHex);
  const saltBuf = saltBytes.buffer.slice(saltBytes.byteOffset, saltBytes.byteOffset + saltBytes.byteLength) as ArrayBuffer;

  if (typeof crypto !== 'undefined' && crypto.subtle) {
    try {
      const keyMaterial = await crypto.subtle.importKey('raw', pinBytes, 'PBKDF2', false, ['deriveBits']);
      const derived = await crypto.subtle.deriveBits(
        {
          name: 'PBKDF2',
          salt: saltBuf,
          iterations: PBKDF2_ITERATIONS,
          hash: 'SHA-256',
        },
        keyMaterial,
        256
      );
      return bytesToHex(new Uint8Array(derived));
    } catch {
      const digest = await crypto.subtle.digest('SHA-256', enc.encode(`${saltHex}:${pin}`));
      return bytesToHex(new Uint8Array(digest));
    }
  }
  throw new Error('Secure cryptography is not available in this browser.');
}

function defaultSecurityRecord(uid: string): UserSecurityRecord {
  return {
    uid,
    pinEnabled: false,
    pinLength: 0,
    pinSalt: '',
    pinHash: '',
    pinPromptDismissed: false,
    autoLockMinutes: 5,
    passkeys: [],
  };
}

function normalizeSecurityDoc(uid: string, raw: Record<string, unknown> | undefined): UserSecurityRecord {
  if (!raw) return defaultSecurityRecord(uid);
  const pinLengthRaw = Number(raw.pinLength);
  const pinLength: 0 | 4 | 6 = pinLengthRaw === 4 ? 4 : pinLengthRaw === 6 ? 6 : 0;
  const autoRaw = Number(raw.autoLockMinutes);
  const autoLockMinutes: AutoLockMinutes = autoRaw === 0 ? 0 : autoRaw === 15 ? 15 : 5;
  const passkeysRaw = Array.isArray(raw.passkeys) ? raw.passkeys : [];
  const passkeys: CloudPasskeyEntry[] = passkeysRaw
    .filter((item): item is Record<string, unknown> => Boolean(item && typeof item === 'object'))
    .map((item) => ({
      id: String(item.id || ''),
      deviceLabel: String(item.deviceLabel || 'Passkey').slice(0, 80),
      createdAt: String(item.createdAt || new Date().toISOString()).slice(0, 40),
    }))
    .filter((item) => item.id.length >= 8)
    .slice(0, 10);

  return {
    uid,
    pinEnabled: Boolean(raw.pinEnabled && (pinLength === 4 || pinLength === 6) && raw.pinSalt && raw.pinHash),
    pinLength,
    pinSalt: String(raw.pinSalt || ''),
    pinHash: String(raw.pinHash || ''),
    pinPromptDismissed: Boolean(raw.pinPromptDismissed),
    pinUpdatedAt: (raw.pinUpdatedAt as Timestamp | Date | null | undefined) ?? null,
    autoLockMinutes,
    passkeys,
    updatedAt: (raw.updatedAt as Timestamp | Date | null | undefined) ?? null,
  };
}

export async function fetchUserSecurity(uid: string, preferServer = false): Promise<UserSecurityRecord> {
  if (!uid) return defaultSecurityRecord('');
  const ref = doc(db, 'userSecurity', uid);
  try {
    const snap = preferServer
      ? await getDocFromServer(ref).catch(() => getDoc(ref))
      : await getDoc(ref);
    if (!snap.exists()) return defaultSecurityRecord(uid);
    return normalizeSecurityDoc(uid, snap.data() as Record<string, unknown>);
  } catch (err) {
    // Allow graceful offline/cold-start fallback if server unreachable
    try {
      const cached = await getDoc(ref);
      if (cached.exists()) {
        return normalizeSecurityDoc(uid, cached.data() as Record<string, unknown>);
      }
      return defaultSecurityRecord(uid);
    } catch {
      handleFirestoreError(err, OperationType.GET, `userSecurity/${uid}`);
    }
  }
}

async function writeSecurityRecord(
  uid: string,
  next: Omit<UserSecurityRecord, 'updatedAt' | 'pinUpdatedAt'>,
  markPinUpdated = false
): Promise<UserSecurityRecord> {
  const ref = doc(db, 'userSecurity', uid);
  const cleanPasskeys = next.passkeys.slice(0, 10).map((pk) => ({
    id: pk.id.slice(0, 512),
    deviceLabel: pk.deviceLabel.slice(0, 80),
    createdAt: pk.createdAt.slice(0, 40),
  }));
  const payload: Record<string, unknown> = {
    uid,
    pinEnabled: next.pinEnabled,
    pinLength: next.pinEnabled ? next.pinLength : 0,
    pinSalt: next.pinEnabled ? next.pinSalt : '',
    pinHash: next.pinEnabled ? next.pinHash : '',
    pinPromptDismissed: next.pinPromptDismissed,
    autoLockMinutes: next.autoLockMinutes,
    passkeys: cleanPasskeys,
    updatedAt: serverTimestamp(),
  };
  if (markPinUpdated) {
    payload.pinUpdatedAt = serverTimestamp();
  }
  try {
    await setDoc(ref, payload);
    return {
      ...next,
      passkeys: cleanPasskeys,
      updatedAt: new Date(),
      ...(markPinUpdated ? { pinUpdatedAt: new Date() } : {}),
    };
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, `userSecurity/${uid}`);
  }
}

export async function saveUserSecurityPin(
  uid: string,
  pin: string,
  current?: UserSecurityRecord | null
): Promise<UserSecurityRecord> {
  if (!isValidSecurityPinFormat(pin)) {
    throw new Error('INVALID_PIN_FORMAT');
  }
  const base = current || (await fetchUserSecurity(uid));
  const salt = generateSaltHex(16);
  const hash = await hashPinPbkdf2(pin, salt);
  clearPinFailures(uid);
  return writeSecurityRecord(
    uid,
    {
      ...base,
      uid,
      pinEnabled: true,
      pinLength: pin.length as 4 | 6,
      pinSalt: salt,
      pinHash: hash,
      pinPromptDismissed: true,
    },
    true
  );
}

export async function removeUserSecurityPin(
  uid: string,
  current?: UserSecurityRecord | null
): Promise<UserSecurityRecord> {
  const base = current || (await fetchUserSecurity(uid));
  clearPinFailures(uid);
  return writeSecurityRecord(
    uid,
    {
      ...base,
      uid,
      pinEnabled: false,
      pinLength: 0,
      pinSalt: '',
      pinHash: '',
      pinPromptDismissed: true,
    },
    true
  );
}

export async function dismissPinPrompt(
  uid: string,
  current?: UserSecurityRecord | null
): Promise<UserSecurityRecord> {
  const base = current || (await fetchUserSecurity(uid));
  return writeSecurityRecord(uid, {
    ...base,
    uid,
    pinPromptDismissed: true,
  });
}

export async function registerCloudPasskey(
  uid: string,
  entry: CloudPasskeyEntry,
  current?: UserSecurityRecord | null
): Promise<UserSecurityRecord> {
  const base = current || (await fetchUserSecurity(uid));
  const filtered = base.passkeys.filter((p) => p.id !== entry.id);
  const nextPasskeys = [entry, ...filtered].slice(0, 10);
  return writeSecurityRecord(uid, {
    ...base,
    uid,
    passkeys: nextPasskeys,
  });
}

export async function removeCloudPasskey(
  uid: string,
  credentialId: string,
  current?: UserSecurityRecord | null
): Promise<UserSecurityRecord> {
  const base = current || (await fetchUserSecurity(uid));
  const nextPasskeys = base.passkeys.filter((p) => p.id !== credentialId);
  return writeSecurityRecord(uid, {
    ...base,
    uid,
    passkeys: nextPasskeys,
  });
}

export async function saveCloudAutoLock(
  uid: string,
  autoLockMinutes: AutoLockMinutes,
  current?: UserSecurityRecord | null
): Promise<UserSecurityRecord> {
  const base = current || (await fetchUserSecurity(uid));
  return writeSecurityRecord(uid, {
    ...base,
    uid,
    autoLockMinutes,
  });
}

interface PinFailState {
  count: number;
  lockedUntil: number;
}

function readFailState(uid: string): PinFailState {
  try {
    const raw = window.localStorage.getItem(`${FAIL_KEY_PREFIX}${uid}`);
    if (!raw) return { count: 0, lockedUntil: 0 };
    const parsed = JSON.parse(raw) as PinFailState;
    return {
      count: Number(parsed.count) || 0,
      lockedUntil: Number(parsed.lockedUntil) || 0,
    };
  } catch {
    return { count: 0, lockedUntil: 0 };
  }
}

export function getPinLockoutRemainingSeconds(uid: string): number {
  const state = readFailState(uid);
  const diff = state.lockedUntil - Date.now();
  return diff > 0 ? Math.ceil(diff / 1000) : 0;
}

export function clearPinFailures(uid: string): void {
  try {
    window.localStorage.removeItem(`${FAIL_KEY_PREFIX}${uid}`);
  } catch {
    // ignore
  }
}

function recordPinFailure(uid: string): { count: number; lockedUntil: number } {
  const prev = readFailState(uid);
  const nextCount = prev.lockedUntil > Date.now() ? prev.count : prev.count + 1;
  const lockedUntil = nextCount >= MAX_PIN_ATTEMPTS ? Date.now() + LOCKOUT_MS : 0;
  const next = { count: lockedUntil ? 0 : nextCount, lockedUntil };
  try {
    window.localStorage.setItem(`${FAIL_KEY_PREFIX}${uid}`, JSON.stringify(next));
  } catch {
    // ignore
  }
  return next;
}

export interface VerifyPinResult {
  ok: boolean;
  reason?: 'WRONG_PIN' | 'LOCKED_OUT' | 'NOT_CONFIGURED';
  remainingAttempts?: number;
  lockoutSeconds?: number;
  security?: UserSecurityRecord;
}

export async function verifyPinAgainstFirebase(uid: string, enteredPin: string): Promise<VerifyPinResult> {
  const lockedSec = getPinLockoutRemainingSeconds(uid);
  if (lockedSec > 0) {
    return { ok: false, reason: 'LOCKED_OUT', lockoutSeconds: lockedSec };
  }

  const security = await fetchUserSecurity(uid, true);
  if (!security.pinEnabled || !security.pinSalt || !security.pinHash) {
    return { ok: false, reason: 'NOT_CONFIGURED', security };
  }

  const computed = await hashPinPbkdf2(enteredPin, security.pinSalt);
  if (constantTimeEqual(computed, security.pinHash)) {
    clearPinFailures(uid);
    return { ok: true, security };
  }

  const fail = recordPinFailure(uid);
  if (fail.lockedUntil > Date.now()) {
    return {
      ok: false,
      reason: 'LOCKED_OUT',
      lockoutSeconds: Math.ceil((fail.lockedUntil - Date.now()) / 1000),
      security,
    };
  }
  return {
    ok: false,
    reason: 'WRONG_PIN',
    remainingAttempts: Math.max(0, MAX_PIN_ATTEMPTS - fail.count),
    security,
  };
}

export async function verifyGmailOwnershipForPinReset(expectedEmail: string): Promise<boolean> {
  const currentUser = auth.currentUser;
  if (!currentUser) {
    throw new Error('NOT_SIGNED_IN');
  }
  const provider = new GoogleAuthProvider();
  provider.setCustomParameters({
    login_hint: expectedEmail || currentUser.email || '',
    prompt: 'select_account',
  });
  const result = await reauthenticateWithPopup(currentUser, provider);
  const signedEmail = (result.user.email || '').toLowerCase();
  const targetEmail = (expectedEmail || currentUser.email || '').toLowerCase();
  if (!signedEmail || signedEmail !== targetEmail) {
    throw new Error('EMAIL_MISMATCH');
  }
  return true;
}
