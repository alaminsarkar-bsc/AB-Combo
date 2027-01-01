import {
  AlertTriangle,
  CheckCircle2,
  Fingerprint,
  KeyRound,
  Lock,
  MailCheck,
  ShieldCheck,
  Smartphone,
  Trash2,
} from 'lucide-react';
import { useEffect, useState } from 'react';
import { makeL } from '../i18n';
import type { LangCode } from '../types';
import {
  disableBiometric,
  enrollBiometric,
  getBiometricConfig,
  isInEmbeddedFrame,
  isWebAuthnSupported,
  updateBiometricAutoLock,
  type AutoLockMinutes,
  type BiometricConfig,
  type BiometricKind,
} from '../utils/biometricAuth';
import {
  isValidSecurityPinFormat,
  registerCloudPasskey,
  removeCloudPasskey,
  removeUserSecurityPin,
  saveCloudAutoLock,
  saveUserSecurityPin,
  verifyGmailOwnershipForPinReset,
  type UserSecurityRecord,
} from '../services/userSecurityService';

interface BiometricSettingsCardProps {
  lang: LangCode;
  uid: string;
  email: string;
  displayName: string;
  security: UserSecurityRecord | null;
  onSecurityUpdated?: (next: UserSecurityRecord) => void;
  onChanged?: (enabled: boolean) => void;
  onLockNow?: () => void;
}

export function BiometricSettingsCard({
  lang,
  uid,
  email,
  displayName,
  security,
  onSecurityUpdated,
  onChanged,
  onLockNow,
}: BiometricSettingsCardProps) {
  const L = makeL(lang);
  const embedded = isInEmbeddedFrame();
  const webAuthnOk = isWebAuthnSupported();
  const [localBio, setLocalBio] = useState<BiometricConfig | null>(() => getBiometricConfig(uid));
  const [autoLockMinutes, setAutoLockMinutes] = useState<AutoLockMinutes>(
    () => security?.autoLockMinutes ?? getBiometricConfig(uid)?.autoLockMinutes ?? 5
  );

  // PIN form state
  const [pinLen, setPinLen] = useState<4 | 6>(() => (security?.pinLength === 6 ? 6 : 4));
  const [pin1, setPin1] = useState('');
  const [pin2, setPin2] = useState('');
  const [pinFormOpen, setPinFormOpen] = useState(false);

  const [busy, setBusy] = useState(false);
  const [statusMsg, setStatusMsg] = useState('');
  const [errorMsg, setErrorMsg] = useState('');

  useEffect(() => {
    const nextLocal = getBiometricConfig(uid);
    setLocalBio(nextLocal);
    setAutoLockMinutes(security?.autoLockMinutes ?? nextLocal?.autoLockMinutes ?? 5);
    if (security?.pinLength === 4 || security?.pinLength === 6) {
      setPinLen(security.pinLength);
    }
  }, [uid, security]);

  const cloudPasskeys = security?.passkeys || [];
  const hasAnyLock = Boolean(security?.pinEnabled || localBio?.enabled || cloudPasskeys.length > 0);

  const explainEnrollError = (code: string): string => {
    if (code === 'IFRAME_BLOCKED') {
      return L(
        'এই উইন্ডোতে ফিঙ্গারপ্রিন্ট/Passkey চালু করা যাচ্ছে না। নতুন ব্রাউজার ট্যাবে অ্যাপটি খুলে সেট করুন।',
        'Fingerprint/Passkey cannot run inside this frame. Open the app in a new tab to enable it.',
        'इस विंडो में फ़िंगरप्रिंट/Passkey चालू नहीं हो सकता। नए टैब में ऐप खोलें।',
        'اس ونڈو میں فنگر پرنٹ/Passkey فعال نہیں ہو سکتا۔ نئے ٹیب میں ایپ کھولیں۔'
      );
    }
    if (code === 'INSECURE_CONTEXT') {
      return L(
        'Passkey/ফিঙ্গারপ্রিন্ট চালু করতে নিরাপদ HTTPS সংযোগ প্রয়োজন।',
        'A secure HTTPS connection is required to enable Passkey or Fingerprint.',
        'Passkey के लिए सुरक्षित HTTPS कनेक्शन आवश्यक है।',
        'Passkey کے لیے محفوظ HTTPS کنکشن درکار ہے۔'
      );
    }
    if (code === 'UNSUPPORTED_BROWSER' || code === 'NO_AUTHENTICATOR') {
      return L(
        'এই ডিভাইস বা ব্রাউজারে ফিঙ্গারপ্রিন্ট/Passkey পাওয়া যায়নি। চাইলে নিচে ৪ বা ৬ ডিজিটের PIN সেট করতে পারেন।',
        'No Fingerprint or Passkey authenticator detected here. You can set a 4 or 6-digit PIN below.',
        'इस ब्राउज़र में Passkey उपलब्ध नहीं है। आप नीचे 4 या 6 अंकों का PIN सेट कर सकते हैं।',
        'اس براؤزر میں Passkey دستیاب نہیں ہے۔ آپ نیچے 4 یا 6 ہندسوں کا PIN سیٹ کر سکتے ہیں۔'
      );
    }
    if (code === 'ALREADY_REGISTERED') {
      return L(
        'এই ডিভাইসের Passkey আগে থেকেই নিবন্ধিত আছে।',
        'A Passkey from this authenticator is already registered.',
        'इस डिवाइस की Passkey पहले से पंजीकृत है।',
        'اس ڈیوائس کی Passkey پہلے سے رجسٹرڈ ہے۔'
      );
    }
    return L(
      'Passkey/ফিঙ্গারপ্রিন্ট নিবন্ধন বাতিল হয়েছে। আবার চেষ্টা করুন।',
      'Passkey / biometric registration was cancelled. Please try again.',
      'पंजीकरण रद्द हुआ। पुनः प्रयास करें।',
      'رجسٹریشن منسوخ ہو گئی۔ دوبارہ کوشش کریں۔'
    );
  };

  const handleEnroll = async (mode: BiometricKind) => {
    setBusy(true);
    setStatusMsg('');
    setErrorMsg('');
    try {
      const saved = await enrollBiometric({ uid, email, displayName }, autoLockMinutes, mode);
      setLocalBio(saved);
      const updated = await registerCloudPasskey(
        uid,
        {
          id: saved.credentialId,
          deviceLabel: saved.deviceLabel,
          createdAt: saved.enrolledAt,
        },
        security
      );
      onSecurityUpdated?.(updated);
      onChanged?.(true);
      setStatusMsg(
        L(
          `Passkey / ফিঙ্গারপ্রিন্ট সফলভাবে যুক্ত হয়েছে (${saved.deviceLabel})।`,
          `Passkey / Fingerprint added (${saved.deviceLabel}).`,
          `Passkey / फ़िंगरप्रिंट जुड़ गया (${saved.deviceLabel})।`,
          `Passkey / فنگر پرنٹ شامل ہو گیا (${saved.deviceLabel})۔`
        )
      );
    } catch (err) {
      const code = err instanceof Error ? err.message : 'CANCELLED_OR_BLOCKED';
      setErrorMsg(explainEnrollError(code));
    } finally {
      setBusy(false);
    }
  };

  const handleRemovePasskey = async (credentialId: string) => {
    setBusy(true);
    setStatusMsg('');
    setErrorMsg('');
    try {
      const updated = await removeCloudPasskey(uid, credentialId, security);
      if (localBio?.credentialId === credentialId) {
        disableBiometric(uid);
        setLocalBio(null);
      }
      onSecurityUpdated?.(updated);
      const stillEnabled = Boolean(
        updated.pinEnabled || updated.passkeys.length > 0 || (localBio && localBio.credentialId !== credentialId)
      );
      onChanged?.(stillEnabled);
      setStatusMsg(
        L('Passkey সরানো হয়েছে।', 'Passkey removed.', 'Passkey हटाई गई।', 'Passkey ہٹا دی گئی۔')
      );
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Could not remove passkey.');
    } finally {
      setBusy(false);
    }
  };

  const handleSavePin = async () => {
    setStatusMsg('');
    setErrorMsg('');
    if (!isValidSecurityPinFormat(pin1) || pin1.length !== pinLen) {
      setErrorMsg(
        L(
          `সঠিক ${pinLen} ডিজিটের সংখ্যা লিখুন।`,
          `Enter a valid ${pinLen}-digit numeric PIN.`,
          `सही ${pinLen} अंकों का PIN दर्ज करें।`,
          `درست ${pinLen} ہندسوں کا PIN درج کریں۔`
        )
      );
      return;
    }
    if (pin1 !== pin2) {
      setErrorMsg(
        L('দুটি পিন মিলেনি।', 'PINs do not match.', 'दोनों PIN मेल नहीं खाते।', 'دونوں PIN میل نہیں کھاتے۔')
      );
      return;
    }
    setBusy(true);
    try {
      const updated = await saveUserSecurityPin(uid, pin1, security);
      onSecurityUpdated?.(updated);
      onChanged?.(true);
      setPin1('');
      setPin2('');
      setPinFormOpen(false);
      setStatusMsg(
        L(
          `${pinLen} ডিজিটের সিকিউরিটি পিন সফলভাবে চালু হয়েছে।`,
          `${pinLen}-digit security PIN saved successfully.`,
          `${pinLen} अंकों का सुरक्षा PIN सेव हो गया।`,
          `${pinLen} ہندسوں کا سیکیورٹی PIN محفوظ ہو گیا۔`
        )
      );
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Could not save PIN.');
    } finally {
      setBusy(false);
    }
  };

  const handleRemovePin = async () => {
    setBusy(true);
    setStatusMsg('');
    setErrorMsg('');
    try {
      const updated = await removeUserSecurityPin(uid, security);
      onSecurityUpdated?.(updated);
      onChanged?.(Boolean(updated.passkeys.length > 0 || localBio?.enabled));
      setPinFormOpen(false);
      setStatusMsg(
        L('সিকিউরিটি পিন বন্ধ করা হয়েছে।', 'Security PIN disabled.', 'PIN बंद किया गया।', 'PIN بند کر دیا گیا۔')
      );
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Could not remove PIN.');
    } finally {
      setBusy(false);
    }
  };

  const handleGmailResetInSettings = async () => {
    setBusy(true);
    setStatusMsg('');
    setErrorMsg('');
    try {
      await verifyGmailOwnershipForPinReset(email);
      setPinFormOpen(true);
      setPin1('');
      setPin2('');
      setStatusMsg(
        L(
          'Gmail যাচাই সম্পন্ন! এখন নতুন পিন লিখুন অথবা পিন বন্ধ করুন।',
          'Gmail verified! Enter a new PIN below or disable it.',
          'Gmail सत्यापित! अब नया PIN दर्ज करें।',
          'Gmail کی تصدیق ہو گئی! اب نیا PIN درج کریں۔'
        )
      );
    } catch (err) {
      const code = err instanceof Error ? err.message : '';
      setErrorMsg(
        code === 'EMAIL_MISMATCH'
          ? L(`মূল Gmail (${email}) দিয়েই যাচাই করুন।`, `Verify with ${email}.`, `${email} से सत्यापित करें।`, `${email} سے تصدیق کریں۔`)
          : L('Gmail যাচাই বাতিল হয়েছে।', 'Gmail verification cancelled.', 'Gmail सत्यापन रद्द हुआ।', 'Gmail تصدیق منسوخ ہوئی۔')
      );
    } finally {
      setBusy(false);
    }
  };

  const handleAutoLockChange = async (minutes: AutoLockMinutes) => {
    setAutoLockMinutes(minutes);
    const updatedLocal = updateBiometricAutoLock(uid, minutes);
    if (updatedLocal) setLocalBio(updatedLocal);
    try {
      const updated = await saveCloudAutoLock(uid, minutes, security);
      onSecurityUpdated?.(updated);
      setStatusMsg(
        L('অটো-লক সময় আপডেট হয়েছে।', 'Auto-lock timing updated.', 'ऑटो-लॉक समय अपडेट हुआ।', 'آٹو لاک وقت اپ ڈیٹ ہوا۔')
      );
    } catch {
      // local setting still kept
    }
  };

  return (
    <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-4 sm:p-5 space-y-4 text-xs">
      {/* Header */}
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div className="space-y-0.5 min-w-0">
          <div className="flex items-center gap-2 text-sm font-semibold text-slate-900 dark:text-white">
            <ShieldCheck className="w-4 h-4 text-blue-600 dark:text-blue-400 shrink-0" />
            <span>
              {L(
                'নিরাপত্তা লক: Passkey, ফিঙ্গারপ্রিন্ট ও ৪/৬ ডিজিট PIN',
                'Security Lock: Passkey, Fingerprint & 4/6-Digit PIN',
                'सुरक्षा लॉक: Passkey, फ़िंगरप्रिंट और 4/6-अंक PIN',
                'سیکیورٹی لاک: Passkey، فنگر پرنٹ اور 4/6 ہندسوں کا PIN'
              )}
            </span>
          </div>
          <p className="text-[11px] text-slate-500 dark:text-slate-400">
            {L(
              'মূল অ্যাকাউন্ট Gmail-এর মাধ্যমে সুরক্ষিত ও ব্যাকআপকৃত। অতিরিক্ত নিরাপত্তার জন্য ঐচ্ছিক ৪/৬ ডিজিট পিন বা Passkey চালু করুন।',
              'Your account stays synced with Gmail. Optionally enable a 4/6-digit PIN or Passkey for quick unlock.',
              'आपका खाता Gmail से सुरक्षित है। अतिरिक्त सुरक्षा के लिए 4/6-अंक PIN या Passkey चालू करें।',
              'آپ کا اکاؤنٹ Gmail سے محفوظ ہے۔ اضافی تحفظ کے لیے 4/6 ہندسوں کا PIN یا Passkey فعال کریں۔'
            )}
          </p>
        </div>

        <span
          className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[11px] font-semibold shrink-0 ${
            hasAnyLock
              ? 'bg-emerald-50 dark:bg-emerald-950/50 text-emerald-700 dark:text-emerald-300 border border-emerald-200 dark:border-emerald-900'
              : 'bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-400'
          }`}
        >
          {hasAnyLock ? <CheckCircle2 className="w-3 h-3" /> : <Lock className="w-3 h-3" />}
          {hasAnyLock
            ? [
                security?.pinEnabled ? `${security.pinLength}-PIN` : '',
                cloudPasskeys.length > 0 || localBio?.enabled ? 'Passkey' : '',
              ]
                .filter(Boolean)
                .join(' + ')
            : L('বন্ধ', 'Off', 'बंद', 'بند')}
        </span>
      </div>

      {/* Section 1: Firebase 4 or 6-Digit Security PIN */}
      <div className="p-3.5 rounded-xl bg-slate-50 dark:bg-slate-950/70 border border-slate-200 dark:border-slate-800 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2 font-semibold text-slate-800 dark:text-slate-100">
            <KeyRound className="w-4 h-4 text-blue-600 dark:text-blue-400" />
            <span>
              {L(
                '৪ বা ৬ ডিজিটের সিকিউরিটি PIN (ঐচ্ছিক)',
                '4 or 6-Digit Security PIN (Optional)',
                '4 या 6 अंकों का सुरक्षा PIN (वैकल्पिक)',
                '4 یا 6 ہندسوں کا سیکیورٹی PIN (اختیاری)'
              )}
            </span>
          </div>
          {security?.pinEnabled && (
            <span className="text-[11px] font-semibold text-emerald-700 dark:text-emerald-400">
              {L(`${security.pinLength} ডিজিট চালু`, `${security.pinLength}-digit active`, `${security.pinLength} अंक सक्रिय`, `${security.pinLength} ہندسے فعال`)}
            </span>
          )}
        </div>

        {!pinFormOpen ? (
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              disabled={busy}
              onClick={() => {
                setPinFormOpen(true);
                setPin1('');
                setPin2('');
                setErrorMsg('');
              }}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-blue-600 hover:bg-blue-700 text-white font-semibold"
            >
              <KeyRound className="w-3.5 h-3.5" />
              <span>
                {security?.pinEnabled
                  ? L('পিন পরিবর্তন করুন', 'Change PIN', 'PIN बदलें', 'PIN تبدیل کریں')
                  : L('নতুন পিন সেট করুন', 'Set 4/6-Digit PIN', 'PIN सेट करें', 'PIN سیٹ کریں')}
              </span>
            </button>
            {security?.pinEnabled && (
              <>
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => void handleGmailResetInSettings()}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-blue-200 dark:border-blue-900 text-blue-700 dark:text-blue-300 hover:bg-blue-50 dark:hover:bg-blue-950/30 font-semibold"
                >
                  <MailCheck className="w-3.5 h-3.5" />
                  <span>{L('ভুলে গেলে Gmail যাচাই', 'Forgot PIN (Gmail)', 'PIN भूल गए (Gmail)', 'PIN بھول گئے (Gmail)')}</span>
                </button>
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => void handleRemovePin()}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-red-200 dark:border-red-900 text-red-600 dark:text-red-400 hover:bg-red-50 dark:hover:bg-red-950/30 font-semibold"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                  <span>{L('পিন বাদ দিন', 'Remove PIN', 'PIN हटाएँ', 'PIN ہٹائیں')}</span>
                </button>
              </>
            )}
          </div>
        ) : (
          <div className="space-y-2.5 max-w-sm">
            <div className="grid grid-cols-2 gap-2">
              {([4, 6] as const).map((len) => (
                <button
                  key={len}
                  type="button"
                  onClick={() => {
                    setPinLen(len);
                    setPin1('');
                    setPin2('');
                  }}
                  className={`py-1.5 rounded-lg border text-[11px] font-semibold ${
                    pinLen === len
                      ? 'bg-blue-50 dark:bg-blue-950/40 border-blue-500 text-blue-700 dark:text-blue-300'
                      : 'border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-400'
                  }`}
                >
                  {len} {L('ডিজিট পিন', 'Digits', 'अंक', 'ہندسے')}
                </button>
              ))}
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
              <input
                type="password"
                inputMode="numeric"
                maxLength={pinLen}
                value={pin1}
                onChange={(e) => setPin1(e.target.value.replace(/\D/g, '').slice(0, pinLen))}
                placeholder={L(`নতুন ${pinLen} ডিজিট`, `New ${pinLen} digits`, `नया ${pinLen} अंक`, `نیا ${pinLen} ہندسے`)}
                className="px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 font-bold tracking-[0.3em] text-center"
              />
              <input
                type="password"
                inputMode="numeric"
                maxLength={pinLen}
                value={pin2}
                onChange={(e) => setPin2(e.target.value.replace(/\D/g, '').slice(0, pinLen))}
                placeholder={L('পিন নিশ্চিত করুন', 'Confirm PIN', 'PIN पुष्टि करें', 'PIN تصدیق کریں')}
                className="px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 font-bold tracking-[0.3em] text-center"
              />
            </div>
            <p className="text-[10px] text-slate-500 dark:text-slate-400 leading-snug">
              {L('দুটো ঘরেই একই সংখ্যার পিন দিন। ভুলে গেলে Gmail যাচাই করে রিসেট করা যাবে।', 'Enter matching digits in both fields. Reset anytime with Gmail.')}
            </p>
            <div className="flex flex-wrap gap-2">
              <button
                type="button"
                disabled={busy}
                onClick={() => void handleSavePin()}
                className="px-3.5 py-1.5 rounded-lg bg-blue-600 hover:bg-blue-700 disabled:opacity-50 text-white font-semibold"
              >
                {busy ? L('সেভ হচ্ছে...', 'Saving...', 'सेव हो रहा है...', 'محفوظ ہو رہا ہے...') : L('পিন সেভ করুন', 'Save PIN', 'PIN सेव करें', 'PIN محفوظ کریں')}
              </button>
              <button
                type="button"
                onClick={() => {
                  setPinFormOpen(false);
                  setPin1('');
                  setPin2('');
                }}
                className="px-3 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 font-semibold text-slate-600 dark:text-slate-300"
              >
                {L('বাতিল', 'Cancel', 'रद्द करें', 'منسوخ')}
              </button>
            </div>
          </div>
        )}
      </div>

      {/* Section 2: WebAuthn Passkey & Fingerprint */}
      <div className="p-3.5 rounded-xl bg-slate-50 dark:bg-slate-950/70 border border-slate-200 dark:border-slate-800 space-y-3">
        <div className="flex items-center gap-2 font-semibold text-slate-800 dark:text-slate-100">
          <Fingerprint className="w-4 h-4 text-blue-600 dark:text-blue-400" />
          <span>
            {L(
              'Passkey ও ডিভাইস ফিঙ্গারপ্রিন্ট',
              'Passkey & Device Fingerprint',
              'Passkey और डिवाइस फ़िंगरप्रिंट',
              'Passkey اور ڈیوائس فنگر پرنٹ'
            )}
          </span>
        </div>

        {embedded && (
          <div className="flex items-start gap-2 text-[11px] text-amber-800 dark:text-amber-300 bg-amber-50 dark:bg-amber-950/40 border border-amber-200 dark:border-amber-900 rounded-lg px-3 py-2">
            <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
            <span>
              {L(
                'নোট: এই ফ্রেমে ব্রাউজার ফিঙ্গারপ্রিন্ট/Passkey চালু হতে দেয় না। নতুন ট্যাবে অ্যাপটি খুলে নিবন্ধন করুন।',
                'Note: Embedded frames restrict biometric prompts. Open the app in a new tab to enroll.',
                'नोट: एम्बेडेड फ़्रेम में बायोमेट्रिक प्रतिबंधित है। नए टैब में ऐप खोलकर जोड़ें।',
                'نوٹ: ایمبیڈڈ فریم میں بایومیٹرک محدود ہے۔ نئے ٹیب میں ایپ کھول کر شامل کریں۔'
              )}
            </span>
          </div>
        )}

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            disabled={busy || !webAuthnOk}
            onClick={() => void handleEnroll('passkey')}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-blue-600 hover:bg-blue-700 disabled:opacity-50 text-white font-semibold"
          >
            <Fingerprint className="w-4 h-4" />
            <span>
              {L('Passkey যুক্ত করুন (Google / Device)', 'Add Passkey (Google / Device)', 'Passkey जोड़ें (Google / डिवाइस)', 'Passkey شامل کریں (Google / ڈیوائس)')}
            </span>
          </button>
          <button
            type="button"
            disabled={busy || !webAuthnOk}
            onClick={() => void handleEnroll('platform')}
            className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg border border-blue-200 dark:border-blue-800 bg-white dark:bg-slate-900 hover:bg-blue-50 dark:hover:bg-blue-950/30 disabled:opacity-50 text-blue-700 dark:text-blue-300 font-semibold"
          >
            <Smartphone className="w-3.5 h-3.5" />
            <span>
              {L('ডিভাইস ফিঙ্গারপ্রিন্ট / Face', 'Device Fingerprint / Face', 'डिवाइस फ़िंगरप्रिंट / Face', 'ڈیوائس فنگر پرنٹ / Face')}
            </span>
          </button>
        </div>

        {/* Registered Cloud Passkeys list */}
        {cloudPasskeys.length > 0 && (
          <div className="space-y-1.5 pt-1">
            <div className="text-[11px] font-medium text-slate-500 dark:text-slate-400">
              {L('নিবন্ধিত ডিভাইসসমূহ:', 'Registered Devices:', 'पंजीकृत डिवाइस:', 'رجسٹرڈ ڈیوائسز:')}
            </div>
            {cloudPasskeys.map((pk) => (
              <div
                key={pk.id}
                className="flex items-center justify-between gap-2 px-3 py-2 rounded-lg bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800"
              >
                <div className="min-w-0">
                  <div className="font-semibold text-slate-800 dark:text-slate-100 truncate">
                    {pk.deviceLabel}
                    {localBio?.credentialId === pk.id && (
                      <span className="ml-1.5 text-[10px] font-semibold text-emerald-600 dark:text-emerald-400">
                        ({L('এই ডিভাইস', 'This device', 'यह डिवाइस', 'یہ ڈیوائس')})
                      </span>
                    )}
                  </div>
                  <div className="text-[10px] text-slate-500 dark:text-slate-400 truncate">
                    {pk.createdAt ? new Date(pk.createdAt).toLocaleDateString() : ''}
                  </div>
                </div>
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => void handleRemovePasskey(pk.id)}
                  className="p-1.5 rounded-lg text-red-600 dark:text-red-400 hover:bg-red-50 dark:hover:bg-red-950/30"
                  title={L('মুছুন', 'Remove', 'हटाएँ', 'ہٹائیں')}
                >
                  <Trash2 className="w-3.5 h-3.5" />
                </button>
              </div>
            ))}
          </div>
        )}
      </div>

      {/* Section 3: Auto-lock timing + Test Lock */}
      <div className="space-y-2">
        <label className="block text-[11px] font-medium text-slate-600 dark:text-slate-300">
          {L('কখন অটো লক হবে?', 'When should ERP auto-lock?', 'ऑटो लॉक कब हो?', 'آٹو لاک کب ہو؟')}
        </label>
        <div className="grid grid-cols-3 gap-2">
          {(
            [
              { val: 0 as AutoLockMinutes, label: L('শুধু অ্যাপ ওপেনে', 'On App Open', 'ऐप खुलने पर', 'ایپ کھلنے پر') },
              { val: 5 as AutoLockMinutes, label: L('৫ মিনিট পর', 'After 5 min', '5 मिनट बाद', '5 منٹ بعد') },
              { val: 15 as AutoLockMinutes, label: L('১৫ মিনিট পর', 'After 15 min', '15 मिनट बाद', '15 منٹ بعد') },
            ]
          ).map((opt) => (
            <button
              key={opt.val}
              type="button"
              onClick={() => void handleAutoLockChange(opt.val)}
              className={`py-2 px-2 rounded-lg border text-[11px] font-semibold transition-colors ${
                autoLockMinutes === opt.val
                  ? 'bg-blue-50 dark:bg-blue-950/40 border-blue-500 text-blue-700 dark:text-blue-300'
                  : 'bg-slate-50 dark:bg-slate-950 border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800'
              }`}
            >
              {opt.label}
            </button>
          ))}
        </div>

        {hasAnyLock && onLockNow && (
          <button
            type="button"
            onClick={onLockNow}
            className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800 font-semibold text-slate-700 dark:text-slate-200 mt-1"
          >
            <Lock className="w-3.5 h-3.5" />
            <span>{L('এখনই টেস্ট লক করুন', 'Test Lock Now', 'अभी लॉक टेस्ट करें', 'ابھی لاک ٹیسٹ کریں')}</span>
          </button>
        )}
      </div>

      {errorMsg && (
        <p className="text-[11px] text-red-600 dark:text-red-400 font-medium bg-red-50 dark:bg-red-950/30 border border-red-200 dark:border-red-900 rounded-lg px-3 py-2">
          {errorMsg}
        </p>
      )}
      {statusMsg && (
        <p className="text-[11px] text-emerald-700 dark:text-emerald-300 font-medium bg-emerald-50 dark:bg-emerald-950/30 border border-emerald-200 dark:border-emerald-900 rounded-lg px-3 py-2">
          {statusMsg}
        </p>
      )}

      <div className="flex items-start gap-1.5 text-[10px] text-slate-400 dark:text-slate-500 pt-1 border-t border-slate-100 dark:border-slate-800">
        <ShieldCheck className="w-3.5 h-3.5 shrink-0 mt-0.5 text-emerald-600 dark:text-emerald-400" />
        <span>
          {L(
            'আপনার বায়োমেট্রিক তথ্য সবসময় আপনার ডিভাইসেই এনক্রিপ্টেড অবস্থায় সুরক্ষিত থাকে।',
            'Your biometric information stays securely protected on your own device.',
            'आपकी बायोमेट्रिक जानकारी हमेशा आपके डिवाइस पर सुरक्षित रहती है।',
            'آپ کی بایومیٹرک معلومات ہمیشہ آپ کی ڈیوائس پر محفوظ رہتی ہیں۔'
          )}
        </span>
      </div>
    </div>
  );
}
