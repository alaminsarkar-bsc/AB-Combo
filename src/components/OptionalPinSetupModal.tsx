import { KeyRound, Loader2, ShieldCheck, X } from 'lucide-react';
import { useState } from 'react';
import { makeL } from '../i18n';
import type { LangCode } from '../types';
import {
  dismissPinPrompt,
  isValidSecurityPinFormat,
  saveUserSecurityPin,
  type UserSecurityRecord,
} from '../services/userSecurityService';

interface OptionalPinSetupModalProps {
  open: boolean;
  lang: LangCode;
  uid: string;
  security: UserSecurityRecord | null;
  onSaved: (next: UserSecurityRecord) => void;
  onSkipped: (next: UserSecurityRecord) => void;
}

export function OptionalPinSetupModal({
  open,
  lang,
  uid,
  security,
  onSaved,
  onSkipped,
}: OptionalPinSetupModalProps) {
  const L = makeL(lang);
  const [pinLen, setPinLen] = useState<4 | 6>(4);
  const [pin1, setPin1] = useState('');
  const [pin2, setPin2] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  if (!open) return null;

  const handleSave = async () => {
    setError('');
    if (!isValidSecurityPinFormat(pin1) || pin1.length !== pinLen) {
      setError(
        L(
          `সঠিক ${pinLen} ডিজিটের সংখ্যা দিন।`,
          `Please enter a valid ${pinLen}-digit PIN.`,
          `कृपया सही ${pinLen} अंकों का PIN दर्ज करें।`,
          `براہ کرم درست ${pinLen} ہندسوں کا PIN درج کریں۔`
        )
      );
      return;
    }
    if (pin1 !== pin2) {
      setError(
        L('দুটি পিন মিলেনি।', 'PINs do not match.', 'दोनों PIN मेल नहीं खाते।', 'دونوں PIN میل نہیں کھاتے۔')
      );
      return;
    }
    setBusy(true);
    try {
      const updated = await saveUserSecurityPin(uid, pin1, security);
      setPin1('');
      setPin2('');
      onSaved(updated);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not save PIN.');
    } finally {
      setBusy(false);
    }
  };

  const handleSkip = async () => {
    setBusy(true);
    try {
      const updated = await dismissPinPrompt(uid, security);
      onSkipped(updated);
    } catch {
      onSkipped(
        security || {
          uid,
          pinEnabled: false,
          pinLength: 0,
          pinSalt: '',
          pinHash: '',
          pinPromptDismissed: true,
          autoLockMinutes: 5,
          passkeys: [],
        }
      );
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="fixed inset-0 z-[90] bg-slate-950/65 flex items-center justify-center p-4">
      <div className="w-full max-w-sm bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-5 shadow-2xl space-y-4">
        <div className="flex items-start justify-between gap-2">
          <div className="flex items-center gap-2.5">
            <div className="w-9 h-9 rounded-xl bg-blue-50 dark:bg-blue-950/50 border border-blue-200 dark:border-blue-900 flex items-center justify-center text-blue-600 dark:text-blue-400 shrink-0">
              <KeyRound className="w-5 h-5" />
            </div>
            <div>
              <h2 className="text-sm font-bold text-slate-900 dark:text-white">
                {L('নিরাপত্তা পিন সেট করুন (ঐচ্ছিক)', 'Set Security PIN (Optional)', 'सुरक्षा PIN सेट करें (वैकल्पिक)', 'سیکیورٹی PIN سیٹ کریں (اختیاری)')}
              </h2>
              <p className="text-[11px] text-slate-500 dark:text-slate-400">
                {L('চাইলে ৪/৬ ডিজিটের পিন দিন অথবা স্কিপ করুন।', 'Set a 4/6-digit PIN or skip for now.', 'चाहें तो 4/6 अंकों का PIN सेट करें या स्किप करें।', 'چاہیں تو 4/6 ہندسوں کا PIN سیٹ کریں یا چھوڑ دیں۔')}
              </p>
            </div>
          </div>
          <button
            type="button"
            disabled={busy}
            onClick={() => void handleSkip()}
            className="p-1 rounded-lg text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800"
            aria-label="Close"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="grid grid-cols-2 gap-2">
          {([4, 6] as const).map((len) => (
            <button
              key={len}
              type="button"
              onClick={() => {
                setPinLen(len);
                setPin1('');
                setPin2('');
                setError('');
              }}
              className={`py-2 rounded-xl border text-xs font-semibold ${
                pinLen === len
                  ? 'bg-blue-50 dark:bg-blue-950/40 border-blue-500 text-blue-700 dark:text-blue-300'
                  : 'border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-400'
              }`}
            >
              {len} {L('ডিজিট পিন', 'Digits PIN', 'अंक PIN', 'ہندسے PIN')}
            </button>
          ))}
        </div>

        <div className="space-y-2">
          <input
            type="password"
            inputMode="numeric"
            maxLength={pinLen}
            value={pin1}
            onChange={(e) => setPin1(e.target.value.replace(/\D/g, '').slice(0, pinLen))}
            placeholder={L(`নতুন ${pinLen} ডিজিটের পিন`, `New ${pinLen}-digit PIN`, `नया ${pinLen}-अंक PIN`, `نیا ${pinLen} ہندسوں کا PIN`)}
            className="w-full px-3 py-2.5 rounded-xl border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-center text-base font-bold tracking-[0.4em]"
          />
          <input
            type="password"
            inputMode="numeric"
            maxLength={pinLen}
            value={pin2}
            onChange={(e) => setPin2(e.target.value.replace(/\D/g, '').slice(0, pinLen))}
            placeholder={L('পিনটি আবার লিখুন', 'Confirm PIN', 'PIN पुष्टि करें', 'PIN دوبارہ لکھیں')}
            className="w-full px-3 py-2.5 rounded-xl border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-center text-base font-bold tracking-[0.4em]"
          />
          <p className="text-[10px] text-slate-500 dark:text-slate-400 leading-snug text-center">
            {L('দুটো ঘরেই একই সংখ্যার পিন দিন (সহজ যেমন 1234 এড়িয়ে চলুন)। চাইলে স্কিপ করতে পারবেন।', 'Enter matching digits in both boxes. You can skip and enable anytime in Settings.')}
          </p>
        </div>

        {error && (
          <p className="text-[11px] text-red-600 dark:text-red-400 font-medium">{error}</p>
        )}

        <div className="flex items-center gap-2 pt-1">
          <button
            type="button"
            disabled={busy}
            onClick={() => void handleSkip()}
            className="flex-1 py-2.5 rounded-xl border border-slate-300 dark:border-slate-700 text-xs font-semibold text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800"
          >
            {L('এখন না / স্কিপ', 'Skip for Now', 'अभी नहीं / स्किप', 'ابھی نہیں / چھوڑیں')}
          </button>
          <button
            type="button"
            disabled={busy}
            onClick={() => void handleSave()}
            className="flex-1 py-2.5 rounded-xl bg-blue-600 hover:bg-blue-700 disabled:opacity-60 text-white text-xs font-semibold inline-flex items-center justify-center gap-1.5"
          >
            {busy && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
            <span>{L('পিন সেভ করুন', 'Save PIN', 'PIN सेव करें', 'PIN محفوظ کریں')}</span>
          </button>
        </div>

        <div className="flex items-start gap-1.5 text-[10px] text-slate-400 dark:text-slate-500">
          <ShieldCheck className="w-3.5 h-3.5 shrink-0 mt-0.5 text-emerald-600 dark:text-emerald-400" />
          <span>
            {L(
              'অতিরিক্ত নিরাপত্তার জন্য পিনটি সুরক্ষিত থাকবে। ভুলে গেলে Gmail দিয়েই রিসেট করা যাবে।',
              'Your PIN stays protected for extra account security. Reset anytime with Gmail.',
              'अतिरिक्त सुरक्षा के लिए आपका PIN सुरक्षित रहेगा। भूल जाने पर Gmail से रीसेट करें।',
              'اضافی تحفظ کے لیے آپ کا PIN محفوظ رہے گا۔ بھولنے پر Gmail سے ری سیٹ کریں۔'
            )}
          </span>
        </div>
      </div>
    </div>
  );
}
