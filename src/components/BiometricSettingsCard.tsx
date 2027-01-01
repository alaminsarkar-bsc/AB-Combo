import { CheckCircle2, Fingerprint, Lock, ShieldCheck, Trash2 } from 'lucide-react';
import { useEffect, useState } from 'react';
import { makeL } from '../i18n';
import type { LangCode } from '../types';
import {
  disableBiometric,
  enrollBiometric,
  getBiometricConfig,
  isPlatformBiometricAvailable,
  isWebAuthnSupported,
  updateBiometricAutoLock,
  type AutoLockMinutes,
  type BiometricConfig,
} from '../utils/biometricAuth';

interface BiometricSettingsCardProps {
  lang: LangCode;
  uid: string;
  email: string;
  displayName: string;
  onChanged?: (enabled: boolean) => void;
  onLockNow?: () => void;
}

export function BiometricSettingsCard({
  lang,
  uid,
  email,
  displayName,
  onChanged,
  onLockNow,
}: BiometricSettingsCardProps) {
  const L = makeL(lang);
  const [supported, setSupported] = useState<boolean | null>(null);
  const [config, setConfig] = useState<BiometricConfig | null>(() => getBiometricConfig(uid));
  const [autoLockMinutes, setAutoLockMinutes] = useState<AutoLockMinutes>(
    () => getBiometricConfig(uid)?.autoLockMinutes ?? 5
  );
  const [busy, setBusy] = useState(false);
  const [statusMsg, setStatusMsg] = useState('');
  const [errorMsg, setErrorMsg] = useState('');

  useEffect(() => {
    let active = true;
    const check = async () => {
      if (!isWebAuthnSupported()) {
        if (active) setSupported(false);
        return;
      }
      const ok = await isPlatformBiometricAvailable();
      if (active) setSupported(ok);
    };
    void check();
    return () => {
      active = false;
    };
  }, []);

  useEffect(() => {
    const next = getBiometricConfig(uid);
    setConfig(next);
    setAutoLockMinutes(next?.autoLockMinutes ?? 5);
  }, [uid]);

  const handleEnroll = async () => {
    setBusy(true);
    setStatusMsg('');
    setErrorMsg('');
    try {
      const saved = await enrollBiometric({ uid, email, displayName }, autoLockMinutes);
      setConfig(saved);
      onChanged?.(true);
      setStatusMsg(
        L(
          `ফিঙ্গারপ্রিন্ট লক চালু হয়েছে (${saved.deviceLabel})! এখন থেকে সরাসরি ফিঙ্গারপ্রিন্ট দিয়ে ERP আনলক করতে পারবেন।`,
          `Fingerprint lock enabled on ${saved.deviceLabel}! You can now unlock ERP directly with your biometric.`,
          `${saved.deviceLabel} पर फ़िंगरप्रिंट लॉक चालू हो गया! अब सीधे फ़िंगरप्रिंट से ERP खोलें।`,
          `${saved.deviceLabel} پر فنگر پرنٹ لاک فعال ہو گیا! اب براہِ راست فنگر پرنٹ سے ERP کھولیں۔`
        )
      );
    } catch (err) {
      const code = err instanceof Error ? err.message : '';
      if (code === 'UNSUPPORTED_BROWSER' || code === 'NO_PLATFORM_AUTHENTICATOR') {
        setErrorMsg(
          L(
            'এই ডিভাইস/ব্রাউজারে ফিঙ্গারপ্রিন্ট সেন্সর পাওয়া যায়নি। Android Chrome/PWA, Windows Hello (Edge/Chrome) বা iPhone Touch/Face ID ব্যবহার করুন।',
            'No platform biometric sensor detected in this browser. Use Android Chrome/PWA, Windows Hello (Edge/Chrome), or Touch/Face ID.',
            'इस डिवाइस/ब्राउज़र में फ़िंगरप्रिंट सेंसर उपलब्ध नहीं है। Android Chrome, Windows Hello या Touch/Face ID उपयोग करें।',
            'اس ڈیوائس/براؤزر میں فنگر پرنٹ سینسر دستیاب نہیں ہے۔ Android Chrome، Windows Hello یا Touch/Face ID استعمال کریں۔'
          )
        );
      } else {
        setErrorMsg(
          L(
            'ফিঙ্গারপ্রিন্ট নিবন্ধন বাতিল বা সম্পন্ন হয়নি। আবার চেষ্টা করুন।',
            'Biometric registration was cancelled or could not be completed. Please try again.',
            'बायोमेट्रिक पंजीकरण रद्द हुआ। कृपया पुनः प्रयास करें।',
            'بایومیٹرک رجسٹریشن منسوخ ہو گئی۔ براہ کرم دوبارہ کوشش کریں۔'
          )
        );
      }
    } finally {
      setBusy(false);
    }
  };

  const handleAutoLockChange = (minutes: AutoLockMinutes) => {
    setAutoLockMinutes(minutes);
    const updated = updateBiometricAutoLock(uid, minutes);
    if (updated) {
      setConfig(updated);
      setStatusMsg(
        L(
          'অটো-লক সময় আপডেট হয়েছে।',
          'Auto-lock timing updated.',
          'ऑटो-लॉक समय अपडेट हो गया।',
          'آٹو لاک وقت اپ ڈیٹ ہو گیا۔'
        )
      );
    }
  };

  const handleDisable = () => {
    disableBiometric(uid);
    setConfig(null);
    setStatusMsg(
      L(
        'এই ডিভাইস থেকে ফিঙ্গারপ্রিন্ট লক বন্ধ করা হয়েছে।',
        'Fingerprint lock removed from this device.',
        'इस डिवाइस से फ़िंगरप्रिंट लॉक हटाया गया।',
        'اس ڈیوائس سے فنگر پرنٹ لاک ہٹا دیا گیا۔'
      )
    );
    setErrorMsg('');
    onChanged?.(false);
  };

  return (
    <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-4 sm:p-5 space-y-3.5 text-xs">
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div className="space-y-0.5 min-w-0">
          <div className="flex items-center gap-2 text-sm font-semibold text-slate-900 dark:text-white">
            <Fingerprint className="w-4 h-4 text-blue-600 dark:text-blue-400 shrink-0" />
            <span>
              {L(
                'ফিঙ্গারপ্রিন্ট / বায়োমেট্রিক লক',
                'Fingerprint / Biometric App Lock',
                'फ़िंगरप्रिंट / बायोमेट्रिक लॉक',
                'فنگر پرنٹ / بایومیٹرک لاک'
              )}
            </span>
          </div>
          <p className="text-[11px] text-slate-500 dark:text-slate-400">
            {L(
              'প্রথমবার Gmail দিয়ে লগইন ও Google Drive ব্যাকআপ সেটআপ করুন—এরপর প্রতিদিন সরাসরি ফিঙ্গারপ্রিন্ট / Face Lock / Windows Hello দিয়ে ERP-তে ঢুকুন।',
              'First sign in with Gmail for cloud sync & Drive backups—then unlock ERP directly with Fingerprint, Face Unlock, or Windows Hello.',
              'पहली बार Gmail से लॉगिन करें—फिर हर बार सीधे फ़िंगरप्रिंट, फेस अनलॉक या Windows Hello से ERP खोलें।',
              'پہلی بار Gmail سے لاگ ان کریں—پھر ہر بار براہِ راست فنگر پرنٹ، فیس ان لاک یا Windows Hello سے ERP کھولیں۔'
            )}
          </p>
        </div>

        {config?.enabled ? (
          <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[11px] font-semibold bg-emerald-50 dark:bg-emerald-950/50 text-emerald-700 dark:text-emerald-300 border border-emerald-200 dark:border-emerald-900 shrink-0">
            <CheckCircle2 className="w-3 h-3" />
            {L('চালু', 'Active', 'सक्रिय', 'فعال')} · {config.deviceLabel}
          </span>
        ) : (
          <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[11px] font-semibold bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-400 shrink-0">
            <Lock className="w-3 h-3" />
            {L('বন্ধ', 'Off', 'बंद', 'بند')}
          </span>
        )}
      </div>

      {/* Auto-lock timing selector */}
      <div className="space-y-1.5">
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
              onClick={() => handleAutoLockChange(opt.val)}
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
      </div>

      {/* Action buttons */}
      <div className="flex flex-wrap items-center gap-2 pt-0.5">
        <button
          type="button"
          onClick={() => void handleEnroll()}
          disabled={busy || supported === false}
          className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-blue-600 hover:bg-blue-700 disabled:opacity-50 text-white font-semibold"
        >
          <Fingerprint className="w-4 h-4" />
          <span>
            {busy
              ? L('নিবন্ধন হচ্ছে...', 'Registering...', 'पंजीकरण हो रहा है...', 'رجسٹریشن ہو رہی ہے...')
              : config?.enabled
              ? L('পুনরায় ফিঙ্গারপ্রিন্ট সেট করুন', 'Re-register Fingerprint', 'फ़िंगरप्रिंट पुनः सेट करें', 'فنگر پرنٹ دوبارہ سیٹ کریں')
              : L('ফিঙ্গারপ্রিন্ট লক চালু করুন', 'Enable Fingerprint Lock', 'फ़िंगरप्रिंट लॉक चालू करें', 'فنگر پرنٹ لاک فعال کریں')}
          </span>
        </button>

        {config?.enabled && onLockNow && (
          <button
            type="button"
            onClick={onLockNow}
            className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800 font-semibold text-slate-700 dark:text-slate-200"
          >
            <Lock className="w-3.5 h-3.5" />
            <span>{L('এখনই টেস্ট লক করুন', 'Test Lock Now', 'अभी लॉक टेस्ट करें', 'ابھی لاک ٹیسٹ کریں')}</span>
          </button>
        )}

        {config?.enabled && (
          <button
            type="button"
            onClick={handleDisable}
            className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg border border-red-200 dark:border-red-900 text-red-600 dark:text-red-400 hover:bg-red-50 dark:hover:bg-red-950/30 font-semibold"
          >
            <Trash2 className="w-3.5 h-3.5" />
            <span>{L('বন্ধ করুন', 'Disable', 'बंद करें', 'بند کریں')}</span>
          </button>
        )}
      </div>

      {supported === false && (
        <p className="text-[11px] text-amber-700 dark:text-amber-300 bg-amber-50 dark:bg-amber-950/30 border border-amber-200 dark:border-amber-900 rounded-lg px-3 py-2">
          {L(
            'এই ব্রাউজারে হার্ডওয়্যার ফিঙ্গারপ্রিন্ট সাপোর্ট নেই। Android Chrome/PWA অথবা Windows Edge/Chrome (Windows Hello)-এ এটি সরাসরি কাজ করবে।',
            'Platform biometric authentication is not available in this browser context. It works directly on Android Chrome/PWA, Windows Hello (Edge/Chrome), and Touch/Face ID.',
            'इस ब्राउज़र में हार्डवेयर फ़िंगरप्रिंट उपलब्ध नहीं है। Android Chrome/PWA या Windows Hello पर यह सीधे काम करेगा।',
            'اس براؤزر میں ہارڈ ویئر فنگر پرنٹ دستیاب نہیں ہے۔ Android Chrome/PWA یا Windows Hello پر یہ براہِ راست کام کرے گا۔'
          )}
        </p>
      )}

      {errorMsg && (
        <p className="text-[11px] text-red-600 dark:text-red-400 font-medium">{errorMsg}</p>
      )}
      {statusMsg && (
        <p className="text-[11px] text-emerald-600 dark:text-emerald-400 font-medium">{statusMsg}</p>
      )}

      <div className="flex items-start gap-1.5 text-[10px] text-slate-400 dark:text-slate-500 pt-1 border-t border-slate-100 dark:border-slate-800">
        <ShieldCheck className="w-3.5 h-3.5 shrink-0 mt-0.5 text-emerald-600 dark:text-emerald-400" />
        <span>
          {L(
            'গোপনীয়তা নিরাপত্তা: আপনার আসল ফিঙ্গারপ্রিন্ট বা ফেস ডাটা কখনোই আমাদের সার্ভারে বা ইন্টারনেটে পাঠানো হয় না—এটি শুধু আপনার ফোনের/পিসির সিকিউরিটি চিপে থাকে।',
            'Privacy guarantee: Your raw fingerprint or face data never leaves your phone/PC security chip and is never uploaded to any database.',
            'गोपनीयता सुरक्षा: आपका असली फ़िंगरप्रिंट डेटा कभी भी किसी सर्वर पर नहीं भेजा जाता—यह केवल आपके डिवाइस की सुरक्षा चिप में रहता है।',
            'پرائیویسی تحفظ: آپ کا اصل فنگر پرنٹ ڈیٹا کبھی کسی سرور پر اپ لوڈ نہیں ہوتا—یہ صرف آپ کی ڈیوائس کی سیکیورٹی چپ میں محفوظ رہتا ہے۔'
          )}
        </span>
      </div>
    </div>
  );
}
