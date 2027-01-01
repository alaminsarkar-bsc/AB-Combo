import { Fingerprint, Loader2, LogOut, ShieldCheck } from 'lucide-react';
import { useCallback, useEffect, useState } from 'react';
import { HishabDeskLogo } from './HishabDeskLogo';
import { makeL } from '../i18n';
import type { LangCode } from '../types';
import { getBiometricConfig, verifyBiometric } from '../utils/biometricAuth';

interface BiometricLockModalProps {
  open: boolean;
  lang: LangCode;
  uid: string;
  email: string;
  displayName: string;
  shopName?: string;
  onUnlocked: () => void;
  onSignOut: () => void;
}

export function BiometricLockModal({
  open,
  lang,
  uid,
  email,
  displayName,
  shopName,
  onUnlocked,
  onSignOut,
}: BiometricLockModalProps) {
  const L = makeL(lang);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [autoPrompted, setAutoPrompted] = useState(false);

  const cfg = getBiometricConfig(uid);

  const handleUnlock = useCallback(async () => {
    setBusy(true);
    setError('');
    try {
      const ok = await verifyBiometric(uid);
      if (ok) {
        onUnlocked();
      } else {
        setError(
          L(
            'ফিঙ্গারপ্রিন্ট যাচাই হয়নি। আবার চেষ্টা করুন।',
            'Biometric verification failed. Please try again.',
            'बायोमेट्रिक सत्यापन विफल रहा। पुनः प्रयास करें।',
            'بایومیٹرک تصدیق ناکام رہی۔ دوبارہ کوشش کریں۔'
          )
        );
      }
    } catch (err) {
      const msg = err instanceof Error ? err.message : '';
      if (msg === 'UNSUPPORTED_BROWSER') {
        setError(
          L(
            'এই ব্রাউজারে ফিঙ্গারপ্রিন্ট সাপোর্ট নেই। Gmail দিয়ে সাইন-আউট করে ঢুকুন।',
            'Biometric unlock is not supported in this browser. Sign out to continue with Gmail.',
            'इस ब्राउज़र में फ़िंगरप्रिंट समर्थित नहीं है। Gmail से आगे बढ़ें।',
            'اس براؤزر میں فنگر پرنٹ سپورٹ نہیں ہے۔ Gmail سے آگے بڑھیں۔'
          )
        );
      } else {
        setError(
          L(
            'যাচাই বাতিল হয়েছে। ফিঙ্গারপ্রিন্ট বাটনে চাপ দিয়ে আবার চেষ্টা করুন।',
            'Verification cancelled. Tap the fingerprint button to try again.',
            'सत्यापन रद्द हुआ। पुनः प्रयास करने के लिए फ़िंगरप्रिंट बटन दबाएं।',
            'تصدیق منسوخ ہوئی۔ دوبارہ کوشش کے لیے فنگر پرنٹ بٹن دبائیں۔'
          )
        );
      }
    } finally {
      setBusy(false);
    }
  }, [uid, onUnlocked, L]);

  useEffect(() => {
    if (!open) {
      setAutoPrompted(false);
      setError('');
      return;
    }
    if (!autoPrompted) {
      setAutoPrompted(true);
      const t = window.setTimeout(() => {
        void handleUnlock();
      }, 250);
      return () => window.clearTimeout(t);
    }
  }, [open, autoPrompted, handleUnlock]);

  if (!open) return null;

  return (
    <div className="fixed inset-0 z-[100] bg-slate-950/95 dark:bg-slate-950 text-slate-900 dark:text-white flex items-center justify-center p-4">
      <div className="w-full max-w-sm bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-6 shadow-2xl text-center space-y-5">
        <div className="flex flex-col items-center gap-2.5">
          <HishabDeskLogo size="lg" />
          <div>
            <h1 className="text-base font-bold text-slate-900 dark:text-white">
              {shopName || 'HishabDesk ERP'}
            </h1>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5 truncate max-w-[260px]">
              {displayName} · {email}
            </p>
          </div>
        </div>

        <div className="space-y-2">
          <div className="inline-flex items-center gap-1.5 text-[11px] font-semibold text-blue-700 dark:text-blue-300 bg-blue-50 dark:bg-blue-950/50 border border-blue-200 dark:border-blue-900 rounded-full px-3 py-1">
            <ShieldCheck className="w-3.5 h-3.5" />
            <span>
              {L(
                'সিকিউরিটি লক চালু আছে',
                'ERP Security Lock Active',
                'ERP सुरक्षा लॉक सक्रिय',
                'ERP سیکیورٹی لاک فعال'
              )}
            </span>
          </div>
          <p className="text-xs text-slate-500 dark:text-slate-400">
            {L(
              'আপনার ফিঙ্গারপ্রিন্ট / ফেস লক / Windows Hello দিয়ে সরাসরি ERP আনলক করুন।',
              'Unlock your ERP directly using Fingerprint, Face Unlock, or Windows Hello.',
              'फ़िंगरप्रिंट, फेस अनलॉक या Windows Hello से सीधे ERP अनलॉक करें।',
              'فنگر پرنٹ، فیس ان لاک یا Windows Hello سے براہِ راست ERP ان لاک کریں۔'
            )}
          </p>
        </div>

        <button
          type="button"
          onClick={() => void handleUnlock()}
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
                  'ফিঙ্গারপ্রিন্ট দিয়ে আনলক করুন',
                  'Unlock with Fingerprint',
                  'फ़िंगरप्रिंट से अनलॉक करें',
                  'فنگر پرنٹ سے ان لاک کریں'
                )}
          </span>
        </button>

        {error && (
          <p className="text-xs text-red-600 dark:text-red-400 font-medium bg-red-50 dark:bg-red-950/30 border border-red-200 dark:border-red-900 rounded-lg px-3 py-2">
            {error}
          </p>
        )}

        <div className="pt-2 border-t border-slate-100 dark:border-slate-800 space-y-2.5">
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
              `আপনার ফিঙ্গারপ্রিন্ট শুধু এই ডিভাইসেই (${cfg?.deviceLabel || 'Secure Chip'}) সুরক্ষিত থাকে—কোনো সার্ভারে আপলোড হয় না।`,
              `Your fingerprint stays encrypted on ${cfg?.deviceLabel || 'this device'} and is never uploaded to any server.`,
              `आपका फ़िंगरप्रिंट केवल ${cfg?.deviceLabel || 'इस डिवाइस'} में सुरक्षित रहता है—किसी सर्वर पर नहीं जाता।`,
              `آپ کا فنگر پرنٹ صرف ${cfg?.deviceLabel || 'اس ڈیوائس'} میں محفوظ رہتا ہے—کسی سرور پر اپ لوڈ نہیں ہوتا۔`
            )}
          </p>
        </div>
      </div>
    </div>
  );
}
