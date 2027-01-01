import {
  Delete,
  Fingerprint,
  KeyRound,
  Loader2,
  LogOut,
  MailCheck,
  ShieldCheck,
} from 'lucide-react';
import { useCallback, useEffect, useState } from 'react';
import { HishabDeskLogo } from './HishabDeskLogo';
import { makeL } from '../i18n';
import type { LangCode } from '../types';
import {
  getBiometricConfig,
  isInEmbeddedFrame,
  verifyBiometric,
} from '../utils/biometricAuth';
import {
  getPinLockoutRemainingSeconds,
  isValidSecurityPinFormat,
  removeUserSecurityPin,
  saveUserSecurityPin,
  verifyGmailOwnershipForPinReset,
  verifyPinAgainstFirebase,
  type UserSecurityRecord,
} from '../services/userSecurityService';

interface BiometricLockModalProps {
  open: boolean;
  lang: LangCode;
  uid: string;
  email: string;
  displayName: string;
  shopName?: string;
  security: UserSecurityRecord | null;
  onSecurityUpdated?: (next: UserSecurityRecord) => void;
  onUnlocked: () => void;
  onSignOut: () => void;
}

type LockView = 'pin' | 'biometric' | 'reset_pin';

function explainWebAuthnError(code: string, L: ReturnType<typeof makeL>): string {
  switch (code) {
    case 'IFRAME_BLOCKED':
      return L(
        'প্রিভিউ ফ্রেমে ব্রাউজার ফিঙ্গারপ্রিন্ট/Passkey ব্লক করে। লাইভ লিংক (alaminsarkar-bsc.github.io/AB-Combo/) বা নতুন ট্যাবে খুলে চেষ্টা করুন, অথবা নিচে PIN ব্যবহার করুন।',
        'Browser blocks Fingerprint/Passkey inside an embedded preview frame. Open the live HTTPS URL in a new tab, or use your PIN.',
        'एम्बेडेड फ़्रेम में ब्राउज़र फ़िंगरप्रिंट ब्लॉक करता है। लाइव HTTPS लिंक नए टैब में खोलें या PIN का उपयोग करें।',
        'ایمبیڈڈ فریم میں براؤزر فنگر پرنٹ بلاک کرتا ہے۔ لائیو HTTPS لنک نئے ٹیب میں کھولیں یا PIN استعمال کریں۔'
      );
    case 'INSECURE_CONTEXT':
      return L(
        'Passkey/ফিঙ্গারপ্রিন্টের জন্য HTTPS নিরাপদ সংযোগ প্রয়োজন।',
        'Passkey/Fingerprint requires a secure HTTPS connection.',
        'Passkey/फ़िंगरप्रिंट के लिए HTTPS कनेक्शन ज़रूरी है।',
        'Passkey/فنگر پرنٹ کے لیے محفوظ HTTPS کنکشن درکار ہے۔'
      );
    case 'UNSUPPORTED_BROWSER':
    case 'NO_AUTHENTICATOR':
      return L(
        'এই ডিভাইস বা ব্রাউজারে ফিঙ্গারপ্রিন্ট/Passkey পাওয়া যায়নি। Android Chrome/PWA, Windows Hello বা Safari ব্যবহার করুন।',
        'No Fingerprint or Passkey authenticator found in this browser. Try Android Chrome/PWA, Windows Hello, or Safari.',
        'इस ब्राउज़र में फ़िंगरप्रिंट या Passkey उपलब्ध नहीं है। Android Chrome, Windows Hello या Safari उपयोग करें।',
        'اس براؤزر میں فنگر پرنٹ یا Passkey دستیاب نہیں ہے۔ Android Chrome، Windows Hello یا Safari استعمال کریں۔'
      );
    default:
      return L(
        'যাচাই বাতিল হয়েছে। ফিঙ্গারপ্রিন্ট বাটনে চাপ দিয়ে আবার চেষ্টা করুন অথবা PIN দিন।',
        'Verification cancelled. Tap Fingerprint/Passkey to try again, or unlock with your PIN.',
        'सत्यापन रद्द हुआ। दोबारा प्रयास करें या PIN से खोलें।',
        'تصدیق منسوخ ہوئی۔ دوبارہ کوشش کریں یا PIN سے کھولیں۔'
      );
  }
}

export function BiometricLockModal({
  open,
  lang,
  uid,
  email,
  displayName,
  shopName,
  security,
  onSecurityUpdated,
  onUnlocked,
  onSignOut,
}: BiometricLockModalProps) {
  const L = makeL(lang);
  const localBio = getBiometricConfig(uid);
  const cloudPasskeys = security?.passkeys || [];
  const hasBiometric = Boolean(localBio?.enabled || cloudPasskeys.length > 0);
  const hasPin = Boolean(security?.pinEnabled && (security.pinLength === 4 || security.pinLength === 6));
  const pinLen = hasPin ? (security!.pinLength as 4 | 6) : 4;

  const [view, setView] = useState<LockView>('pin');
  const [pinInput, setPinInput] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [info, setInfo] = useState('');
  const [lockoutSec, setLockoutSec] = useState(0);

  // Forgot PIN reset state (after Gmail ownership verified)
  const [resetLen, setResetLen] = useState<4 | 6>(4);
  const [resetPin1, setResetPin1] = useState('');
  const [resetPin2, setResetPin2] = useState('');

  useEffect(() => {
    if (!open) {
      setPinInput('');
      setError('');
      setInfo('');
      setResetPin1('');
      setResetPin2('');
      return;
    }
    const sec = getPinLockoutRemainingSeconds(uid);
    setLockoutSec(sec);
    if (hasPin && (!hasBiometric || isInEmbeddedFrame())) {
      setView('pin');
    } else if (hasBiometric) {
      setView('biometric');
    } else {
      setView('pin');
    }
  }, [open, uid, hasPin, hasBiometric]);

  useEffect(() => {
    if (lockoutSec <= 0) return;
    const id = window.setInterval(() => {
      setLockoutSec(getPinLockoutRemainingSeconds(uid));
    }, 1000);
    return () => window.clearInterval(id);
  }, [lockoutSec, uid]);

  const handleBiometricUnlock = useCallback(async () => {
    setBusy(true);
    setError('');
    setInfo('');
    try {
      const ok = await verifyBiometric(
        uid,
        cloudPasskeys.map((p) => p.id)
      );
      if (ok) {
        onUnlocked();
      } else {
        setError(
          L(
            'ফিঙ্গারপ্রিন্ট / Passkey যাচাই হয়নি। আবার চেষ্টা করুন।',
            'Biometric / Passkey verification failed. Please try again.',
            'बायोमेट्रिक / Passkey सत्यापन विफल रहा।',
            'بایومیٹرک / Passkey تصدیق ناکام رہی۔'
          )
        );
      }
    } catch (err) {
      const code = err instanceof Error ? err.message : 'CANCELLED_OR_BLOCKED';
      setError(explainWebAuthnError(code, L));
    } finally {
      setBusy(false);
    }
  }, [uid, cloudPasskeys, onUnlocked, L]);

  const submitPin = useCallback(
    async (value: string) => {
      if (!hasPin || busy) return;
      const rem = getPinLockoutRemainingSeconds(uid);
      if (rem > 0) {
        setLockoutSec(rem);
        return;
      }
      setBusy(true);
      setError('');
      setInfo('');
      try {
        const res = await verifyPinAgainstFirebase(uid, value);
        if (res.ok) {
          setPinInput('');
          if (res.security) onSecurityUpdated?.(res.security);
          onUnlocked();
          return;
        }
        setPinInput('');
        if (res.reason === 'LOCKED_OUT') {
          setLockoutSec(res.lockoutSeconds || 120);
          setError(
            L(
              'অনেকবার ভুল পিন দিয়েছেন। ২ মিনিট অপেক্ষা করুন বা Gmail দিয়ে যাচাই করুন।',
              'Too many wrong attempts. Wait 2 minutes or verify with Gmail to reset.',
              'कई बार गलत PIN। 2 मिनट प्रतीक्षा करें या Gmail से रीसेट करें।',
              'کئی بار غلط PIN۔ 2 منٹ انتظار کریں یا Gmail سے ری سیٹ کریں۔'
            )
          );
        } else if (res.reason === 'NOT_CONFIGURED') {
          if (res.security) onSecurityUpdated?.(res.security);
          onUnlocked();
        } else {
          setError(
            L(
              `ভুল পিন। বাকি চেষ্টা: ${res.remainingAttempts ?? 0}`,
              `Incorrect PIN. Attempts remaining: ${res.remainingAttempts ?? 0}`,
              `गलत PIN। शेष प्रयास: ${res.remainingAttempts ?? 0}`,
              `غلط PIN۔ باقی کوششیں: ${res.remainingAttempts ?? 0}`
            )
          );
        }
      } catch (err) {
        setError(
          err instanceof Error
            ? err.message
            : L('পিন যাচাই করা যায়নি।', 'Could not verify PIN.', 'PIN सत्यापित नहीं हो सका।', 'PIN کی تصدیق نہ ہو سکی۔')
        );
        setPinInput('');
      } finally {
        setBusy(false);
      }
    },
    [uid, hasPin, busy, onUnlocked, onSecurityUpdated, L]
  );

  const appendDigit = useCallback(
    (d: string) => {
      if (busy || lockoutSec > 0) return;
      setError('');
      setPinInput((prev) => {
        if (prev.length >= pinLen) return prev;
        const next = `${prev}${d}`;
        if (next.length === pinLen) {
          void submitPin(next);
        }
        return next;
      });
    },
    [busy, lockoutSec, pinLen, submitPin]
  );

  useEffect(() => {
    if (!open || view !== 'pin' || !hasPin) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.ctrlKey || e.metaKey || e.altKey) return;
      if (/^[0-9]$/.test(e.key)) {
        e.preventDefault();
        appendDigit(e.key);
      } else if (e.key === 'Backspace') {
        e.preventDefault();
        setPinInput((prev) => prev.slice(0, -1));
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [open, view, hasPin, appendDigit]);

  const handleForgotPinVerifyGmail = async () => {
    setBusy(true);
    setError('');
    setInfo('');
    try {
      await verifyGmailOwnershipForPinReset(email);
      setResetLen(pinLen);
      setResetPin1('');
      setResetPin2('');
      setView('reset_pin');
      setInfo(
        L(
          'Gmail সফলভাবে যাচাই হয়েছে! এখন নতুন পিন সেট করুন বা পিন মুছে ফেলুন।',
          'Gmail verified! Set a new PIN below or remove your PIN.',
          'Gmail सत्यापित हो गया! अब नया PIN सेट करें या हटाएं।',
          'Gmail کی تصدیق ہو گئی! اب نیا PIN سیٹ کریں یا ہٹا دیں۔'
        )
      );
    } catch (err) {
      const msg = err instanceof Error ? err.message : '';
      if (msg === 'EMAIL_MISMATCH') {
        setError(
          L(
            `দয়া করে এই অ্যাকাউন্টের মূল Gmail (${email}) দিয়েই যাচাই করুন।`,
            `Please verify using your exact account Gmail (${email}).`,
            `कृपया अपने मूल Gmail (${email}) से ही सत्यापन करें।`,
            `براہ کرم اپنے اصل Gmail (${email}) سے تصدیق کریں۔`
          )
        );
      } else {
        setError(
          L(
            'Gmail যাচাই বাতিল হয়েছে। আবার চেষ্টা করুন।',
            'Gmail verification was cancelled. Please try again.',
            'Gmail सत्यापन रद्द हुआ। पुनः प्रयास करें।',
            'Gmail کی تصدیق منسوخ ہوئی۔ دوبارہ کوشش کریں۔'
          )
        );
      }
    } finally {
      setBusy(false);
    }
  };

  const handleSaveResetPin = async () => {
    if (!isValidSecurityPinFormat(resetPin1) || resetPin1.length !== resetLen) {
      setError(
        L(
          `সঠিক ${resetLen} ডিজিটের সংখ্যা দিন।`,
          `Please enter a valid ${resetLen}-digit PIN.`,
          `कृपया सही ${resetLen} अंकों का PIN दर्ज करें।`,
          `براہ کرم درست ${resetLen} ہندسوں کا PIN درج کریں۔`
        )
      );
      return;
    }
    if (resetPin1 !== resetPin2) {
      setError(
        L(
          'দুটি পিন মিলেনি। আবার লিখুন।',
          'PINs do not match.',
          'दोनों PIN मेल नहीं खाते।',
          'دونوں PIN میل نہیں کھاتے۔'
        )
      );
      return;
    }
    setBusy(true);
    setError('');
    try {
      const updated = await saveUserSecurityPin(uid, resetPin1, security);
      onSecurityUpdated?.(updated);
      onUnlocked();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to save new PIN.');
    } finally {
      setBusy(false);
    }
  };

  const handleRemovePinAfterGmail = async () => {
    setBusy(true);
    setError('');
    try {
      const updated = await removeUserSecurityPin(uid, security);
      onSecurityUpdated?.(updated);
      onUnlocked();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to remove PIN.');
    } finally {
      setBusy(false);
    }
  };

  if (!open) return null;

  return (
    <div className="fixed inset-0 z-[100] bg-slate-950/95 text-slate-900 dark:text-white flex items-center justify-center p-4 overflow-y-auto">
      <div className="w-full max-w-sm bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-5 sm:p-6 shadow-2xl text-center space-y-4 my-auto">
        <div className="flex flex-col items-center gap-2">
          <HishabDeskLogo size="lg" />
          <div>
            <h1 className="text-base font-bold text-slate-900 dark:text-white">
              {shopName || 'HishabDesk ERP'}
            </h1>
            <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5 truncate max-w-[270px]">
              {displayName} · {email}
            </p>
          </div>
          <div className="inline-flex items-center gap-1.5 text-[11px] font-semibold text-blue-700 dark:text-blue-300 bg-blue-50 dark:bg-blue-950/50 border border-blue-200 dark:border-blue-900 rounded-full px-3 py-0.5">
            <ShieldCheck className="w-3.5 h-3.5" />
            <span>{L('সিকিউরিটি লক চালু', 'ERP Security Lock', 'ERP सुरक्षा लॉक', 'ERP سیکیورٹی لاک')}</span>
          </div>
        </div>

        {/* Mode toggle when both PIN & Biometric/Passkey are configured */}
        {view !== 'reset_pin' && hasPin && hasBiometric && (
          <div className="grid grid-cols-2 gap-1.5 p-1 bg-slate-100 dark:bg-slate-800 rounded-xl">
            <button
              type="button"
              onClick={() => {
                setView('pin');
                setError('');
              }}
              className={`py-1.5 rounded-lg text-xs font-semibold inline-flex items-center justify-center gap-1.5 transition-colors ${
                view === 'pin'
                  ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-white shadow-xs'
                  : 'text-slate-500 dark:text-slate-400'
              }`}
            >
              <KeyRound className="w-3.5 h-3.5" />
              <span>{L('PIN কোড', 'PIN', 'PIN', 'PIN')}</span>
            </button>
            <button
              type="button"
              onClick={() => {
                setView('biometric');
                setError('');
              }}
              className={`py-1.5 rounded-lg text-xs font-semibold inline-flex items-center justify-center gap-1.5 transition-colors ${
                view === 'biometric'
                  ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-white shadow-xs'
                  : 'text-slate-500 dark:text-slate-400'
              }`}
            >
              <Fingerprint className="w-3.5 h-3.5" />
              <span>{L('Passkey / আঙুল', 'Passkey', 'Passkey', 'Passkey')}</span>
            </button>
          </div>
        )}

        {/* PIN View */}
        {view === 'pin' && hasPin && (
          <div className="space-y-3.5">
            <p className="text-xs text-slate-500 dark:text-slate-400">
              {L(
                `আপনার ${pinLen} ডিজিটের সিকিউরিটি পিন দিন`,
                `Enter your ${pinLen}-digit security PIN`,
                `अपना ${pinLen} अंकों का सुरक्षा PIN दर्ज करें`,
                `اپنا ${pinLen} ہندسوں کا سیکیورٹی PIN درج کریں`
              )}
            </p>

            {/* PIN Dots */}
            <div className="flex items-center justify-center gap-3 py-1">
              {Array.from({ length: pinLen }).map((_, idx) => {
                const filled = idx < pinInput.length;
                return (
                  <span
                    key={idx}
                    className={`w-3.5 h-3.5 rounded-full border-2 transition-all ${
                      filled
                        ? 'bg-blue-600 border-blue-600 scale-110'
                        : 'border-slate-300 dark:border-slate-600 bg-transparent'
                    }`}
                  />
                );
              })}
            </div>

            {lockoutSec > 0 && (
              <p className="text-[11px] font-semibold text-amber-700 dark:text-amber-300 bg-amber-50 dark:bg-amber-950/30 border border-amber-200 dark:border-amber-900 rounded-lg px-2.5 py-1.5">
                {L(
                  `পিন সাময়িক লক: ${lockoutSec} সেকেন্ড অপেক্ষা করুন`,
                  `PIN locked: wait ${lockoutSec}s or reset with Gmail`,
                  `PIN लॉक: ${lockoutSec} सेकंड प्रतीक्षा करें`,
                  `PIN لاک: ${lockoutSec} سیکنڈ انتظار کریں`
                )}
              </p>
            )}

            {/* Touch Keypad */}
            <div className="grid grid-cols-3 gap-2 max-w-[240px] mx-auto">
              {['1', '2', '3', '4', '5', '6', '7', '8', '9'].map((digit) => (
                <button
                  key={digit}
                  type="button"
                  disabled={busy || lockoutSec > 0}
                  onClick={() => appendDigit(digit)}
                  className="h-12 rounded-xl bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 active:scale-95 disabled:opacity-50 text-base font-bold text-slate-900 dark:text-white transition-all"
                >
                  {digit}
                </button>
              ))}
              <button
                type="button"
                disabled={busy}
                onClick={() => {
                  setPinInput('');
                  setError('');
                }}
                className="h-12 rounded-xl bg-slate-50 dark:bg-slate-800/50 hover:bg-slate-200 dark:hover:bg-slate-700 text-[11px] font-semibold text-slate-500 dark:text-slate-400"
              >
                {L('মুছুন', 'Clear', 'साफ़', 'صاف')}
              </button>
              <button
                type="button"
                disabled={busy || lockoutSec > 0}
                onClick={() => appendDigit('0')}
                className="h-12 rounded-xl bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 active:scale-95 disabled:opacity-50 text-base font-bold text-slate-900 dark:text-white transition-all"
              >
                0
              </button>
              <button
                type="button"
                disabled={busy || pinInput.length === 0}
                onClick={() => setPinInput((p) => p.slice(0, -1))}
                className="h-12 rounded-xl bg-slate-50 dark:bg-slate-800/50 hover:bg-slate-200 dark:hover:bg-slate-700 disabled:opacity-40 flex items-center justify-center text-slate-600 dark:text-slate-300"
                aria-label="Backspace"
              >
                <Delete className="w-5 h-5" />
              </button>
            </div>

            {busy && (
              <div className="inline-flex items-center gap-1.5 text-xs text-blue-600 dark:text-blue-400 font-medium">
                <Loader2 className="w-3.5 h-3.5 animate-spin" />
                <span>{L('Firebase থেকে যাচাই হচ্ছে...', 'Verifying with Firebase...', 'सत्यापित हो रहा है...', 'تصدیق ہو رہی ہے...')}</span>
              </div>
            )}

            <button
              type="button"
              disabled={busy}
              onClick={() => void handleForgotPinVerifyGmail()}
              className="text-xs font-semibold text-blue-600 dark:text-blue-400 hover:underline inline-flex items-center gap-1"
            >
              <MailCheck className="w-3.5 h-3.5" />
              <span>
                {L(
                  'পিন ভুলে গেছেন? Gmail দিয়ে যাচাই করুন',
                  'Forgot PIN? Verify with Gmail',
                  'PIN भूल गए? Gmail से सत्यापित करें',
                  'PIN بھول گئے؟ Gmail سے تصدیق کریں'
                )}
              </span>
            </button>
          </div>
        )}

        {/* Biometric / Passkey View */}
        {view === 'biometric' && hasBiometric && (
          <div className="space-y-3">
            <p className="text-xs text-slate-500 dark:text-slate-400">
              {L(
                'আপনার ফিঙ্গারপ্রিন্ট, Face Unlock, Passkey বা Windows Hello দিয়ে আনলক করুন।',
                'Unlock using your Fingerprint, Face Unlock, Passkey, or Windows Hello.',
                'फ़िंगरप्रिंट, फेस अनलॉक, Passkey या Windows Hello से अनलॉक करें।',
                'فنگر پرنٹ، فیس ان لاک، Passkey یا Windows Hello سے ان لاک کریں۔'
              )}
            </p>
            <button
              type="button"
              onClick={() => void handleBiometricUnlock()}
              disabled={busy}
              className="w-full py-4 px-5 rounded-xl bg-blue-600 hover:bg-blue-700 active:scale-[0.99] disabled:opacity-60 text-white font-semibold text-sm inline-flex flex-col items-center justify-center gap-2 transition-all shadow-sm"
            >
              {busy ? (
                <Loader2 className="w-8 h-8 animate-spin" />
              ) : (
                <Fingerprint className="w-9 h-9" />
              )}
              <span>
                {busy
                  ? L('যাচাই হচ্ছে...', 'Verifying...', 'सत्यापित हो रहा है...', 'تصدیق ہو رہی ہے...')
                  : L(
                      'ফিঙ্গারপ্রিন্ট / Passkey দিয়ে আনলক করুন',
                      'Unlock with Fingerprint / Passkey',
                      'फ़िंगरप्रिंट / Passkey से अनलॉक करें',
                      'فنگر پرنٹ / Passkey سے ان لاک کریں'
                    )}
              </span>
            </button>
          </div>
        )}

        {/* Reset PIN View (unlocked after live Gmail ownership check) */}
        {view === 'reset_pin' && (
          <div className="space-y-3 text-left">
            <div className="grid grid-cols-2 gap-1.5">
              {([4, 6] as const).map((len) => (
                <button
                  key={len}
                  type="button"
                  onClick={() => {
                    setResetLen(len);
                    setResetPin1('');
                    setResetPin2('');
                  }}
                  className={`py-1.5 rounded-lg border text-xs font-semibold ${
                    resetLen === len
                      ? 'bg-blue-50 dark:bg-blue-950/40 border-blue-500 text-blue-700 dark:text-blue-300'
                      : 'border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-400'
                  }`}
                >
                  {len} {L('ডিজিট পিন', 'Digits', 'अंक', 'ہندسے')}
                </button>
              ))}
            </div>
            <input
              type="password"
              inputMode="numeric"
              maxLength={resetLen}
              value={resetPin1}
              onChange={(e) => setResetPin1(e.target.value.replace(/\D/g, '').slice(0, resetLen))}
              placeholder={L(`নতুন ${resetLen} ডিজিটের পিন`, `New ${resetLen}-digit PIN`, `नया ${resetLen}-अंक PIN`, `نیا ${resetLen} ہندسوں کا PIN`)}
              className="w-full px-3 py-2.5 rounded-xl border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-center text-base font-bold tracking-[0.4em]"
            />
            <input
              type="password"
              inputMode="numeric"
              maxLength={resetLen}
              value={resetPin2}
              onChange={(e) => setResetPin2(e.target.value.replace(/\D/g, '').slice(0, resetLen))}
              placeholder={L('পিনটি আবার লিখুন', 'Confirm new PIN', 'नया PIN फिर लिखें', 'نیا PIN دوبارہ لکھیں')}
              className="w-full px-3 py-2.5 rounded-xl border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-center text-base font-bold tracking-[0.4em]"
            />
            <button
              type="button"
              disabled={busy}
              onClick={() => void handleSaveResetPin()}
              className="w-full py-2.5 rounded-xl bg-blue-600 hover:bg-blue-700 disabled:opacity-60 text-white text-xs font-semibold"
            >
              {busy
                ? L('সংরক্ষণ হচ্ছে...', 'Saving...', 'सेव हो रहा है...', 'محفوظ ہو رہا ہے...')
                : L('নতুন পিন সেভ করে ঢুকুন', 'Save New PIN & Unlock', 'नया PIN सेव कर खोलें', 'نیا PIN محفوظ کر کے کھولیں')}
            </button>
            <button
              type="button"
              disabled={busy}
              onClick={() => void handleRemovePinAfterGmail()}
              className="w-full py-2 rounded-xl border border-slate-300 dark:border-slate-700 text-xs font-medium text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800"
            >
              {L('পিন বাদ দিয়ে সরাসরি ঢুকুন', 'Remove PIN & Unlock', 'PIN हटाकर खोलें', 'PIN ہٹا کر کھولیں')}
            </button>
          </div>
        )}

        {info && (
          <p className="text-[11px] text-emerald-700 dark:text-emerald-300 font-medium bg-emerald-50 dark:bg-emerald-950/30 border border-emerald-200 dark:border-emerald-900 rounded-lg px-3 py-2">
            {info}
          </p>
        )}

        {error && (
          <p className="text-[11px] text-red-600 dark:text-red-400 font-medium bg-red-50 dark:bg-red-950/30 border border-red-200 dark:border-red-900 rounded-lg px-3 py-2">
            {error}
          </p>
        )}

        <div className="pt-2 border-t border-slate-100 dark:border-slate-800 space-y-2">
          <button
            type="button"
            onClick={onSignOut}
            className="w-full py-2 px-3 rounded-lg border border-slate-200 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800 text-xs font-medium text-slate-600 dark:text-slate-300 inline-flex items-center justify-center gap-1.5"
          >
            <LogOut className="w-3.5 h-3.5" />
            <span>
              {L(
                'Gmail দিয়ে আবার লগইন / সাইন-আউট',
                'Use Gmail Instead / Sign Out',
                'Gmail से साइन इन / साइन आउट',
                'Gmail استعمال کریں / سائن آؤٹ'
              )}
            </span>
          </button>
          <p className="text-[10px] text-slate-400 dark:text-slate-500">
            {L(
              'পিন Firebase-এ নিরাপদ PBKDF2-SHA256 হ্যাশ হিসেবে থাকে; আসল ফিঙ্গারপ্রিন্ট কখনোই সার্ভারে যায় না।',
              'PIN is verified via salted PBKDF2-SHA256 hash in Firebase; raw fingerprint never leaves your device.',
              'PIN Firebase में सुरक्षित हैश के रूप में रहता है; असली फ़िंगरप्रिंट कभी सर्वर पर नहीं जाता।',
              'PIN فائر بیس میں محفوظ ہیش کے طور پر رہتا ہے؛ اصل فنگر پرنٹ کبھی سرور پر نہیں جاتا۔'
            )}
          </p>
        </div>
      </div>
    </div>
  );
}
