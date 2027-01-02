import { Check, RefreshCw } from 'lucide-react';
import { useEffect, useState } from 'react';
import { makeL } from '../i18n';
import type { LangCode } from '../types';
import { HishabDeskLogo } from './HishabDeskLogo';

export type LoaderMode = 'boot' | 'profile' | 'workspace';

interface HishabDeskLoaderProps {
  lang: LangCode;
  mode: LoaderMode;
  email?: string | null;
  shopName?: string;
  progress?: { done: number; total: number };
  onSignOut?: () => void;
  signOutLabel?: string;
}

export function HishabDeskLoader({
  lang,
  mode,
  email,
  shopName,
  progress,
  onSignOut,
  signOutLabel,
}: HishabDeskLoaderProps) {
  const L = makeL(lang);
  const [takingLong, setTakingLong] = useState(false);

  useEffect(() => {
    setTakingLong(false);
    const timer = window.setTimeout(() => {
      setTakingLong(true);
    }, 7000);
    return () => window.clearTimeout(timer);
  }, [mode]);

  const stageIndex = mode === 'boot' ? 0 : mode === 'profile' ? 1 : 2;
  const hasRealProgress =
    mode === 'workspace' &&
    Boolean(progress && progress.total > 0 && progress.done >= 0);
  const percent = hasRealProgress
    ? Math.min(100, Math.round(((progress?.done ?? 0) / (progress?.total || 1)) * 100))
    : 0;

  const headline =
    mode === 'boot'
      ? L(
          'HishabDesk চালু হচ্ছে',
          'Starting HishabDesk',
          'HishabDesk शुरू हो रहा है',
          'HishabDesk شروع ہو رہا ہے'
        )
      : mode === 'profile'
      ? L(
          'স্টোর প্রোফাইল লোড হচ্ছে',
          'Loading Store Profile',
          'स्टोर प्रोफ़ाइल लोड हो रही है',
          'اسٹور پروفائل لوڈ ہو رہی ہے'
        )
      : L(
          'আপনার ব্যবসার ডাটা সিঙ্ক হচ্ছে',
          'Syncing Your Business Data',
          'आपके व्यवसाय का डेटा सिंक हो रहा है',
          'آپ کے کاروبار کا ڈیٹا سنک ہو رہا ہے'
        );

  const subtitle =
    mode === 'boot'
      ? L(
          'পস, ইনভেন্টরি ও ক্লাউড খাতা প্রস্তুত করা হচ্ছে...',
          'Preparing POS, inventory & cloud ledger...',
          'पॉस, इन्वेंट्री और क्लाउड खाता तैयार हो रहा है...',
          'پوس، انوینٹری اور کلاؤڈ کھاتہ تیار ہو رہا ہے...'
        )
      : mode === 'profile'
      ? L(
          'অ্যাকাউন্টের অনুমতি ও দোকানের সেটিংস মিলিয়ে নেওয়া হচ্ছে...',
          'Checking store access and settings...',
          'खाते की अनुमति और स्टोर सेटिंग्स की जांच हो रही है...',
          'اکاؤنٹ کی اجازت اور اسٹور سیٹنگز چیک ہو رہی ہیں...'
        )
      : shopName
      ? L(
          `${shopName} — পণ্য, ডিলার, মেমো ও ক্যাশবুক লোড হচ্ছে...`,
          `${shopName} — Loading products, dealers, memos & cashbook...`,
          `${shopName} — उत्पाद, डीलर, मेमो और कैशबुक लोड हो रहे हैं...`,
          `${shopName} — مصنوعات، ڈیلرز، میمو اور کیش بک لوڈ ہو رہے ہیں...`
        )
      : L(
          'পণ্য, ডিলার, মেমো ও ক্যাশবুক লোড হচ্ছে...',
          'Loading products, dealers, memos & cashbook...',
          'उत्पाद, डीलर, मेमो और कैशबुक लोड हो रहे हैं...',
          'مصنوعات، ڈیلرز، میمو اور کیش بک لوڈ ہو رہے ہیں...'
        );

  const steps = [
    L('সিকিউর সেশন যাচাই', 'Session check', 'सत्र जांच', 'سیشن چیک'),
    L('স্টোর প্রোফাইল', 'Store profile', 'स्टोर प्रोफ़ाइल', 'اسٹور پروفائل'),
    L('খাতা ও স্টক সিঙ্ক', 'Ledger & stock', 'खाता व स्टॉक', 'کھاتہ اور اسٹاک'),
  ];

  return (
    <div
      role="status"
      aria-live="polite"
      className="no-print min-h-[100dvh] w-full relative overflow-hidden bg-slate-50 dark:bg-slate-950 flex flex-col items-center justify-center p-5 sm:p-8 pt-[max(1.25rem,env(safe-area-inset-top,0px))] pb-[max(1.25rem,env(safe-area-inset-bottom,0px))]"
    >
      {/* Subtle architectural ledger-grid backdrop */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-0 hd-ledger-grid opacity-70 dark:opacity-50"
      />
      {/* Soft top brand glow */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute -top-32 left-1/2 -translate-x-1/2 w-[560px] h-[280px] rounded-full bg-blue-600/10 dark:bg-blue-500/15 blur-3xl"
      />

      <div className="relative z-10 w-full max-w-md hd-slide-in">
        <div className="bg-white/95 dark:bg-slate-900/95 backdrop-blur-sm border border-slate-200/90 dark:border-slate-800 rounded-2xl p-7 sm:p-8 shadow-sm text-center space-y-6">
          {/* Logo inside precision rotating arc */}
          <div className="relative mx-auto w-24 h-24 flex items-center justify-center">
            <svg
              aria-hidden="true"
              viewBox="0 0 100 100"
              className="absolute inset-0 w-full h-full hd-spin-slow"
            >
              <circle
                cx="50"
                cy="50"
                r="46"
                fill="none"
                stroke="currentColor"
                strokeWidth="2.5"
                className="text-slate-200 dark:text-slate-800"
              />
              <circle
                cx="50"
                cy="50"
                r="46"
                fill="none"
                stroke="currentColor"
                strokeWidth="3"
                strokeLinecap="round"
                strokeDasharray="78 220"
                className="text-blue-600 dark:text-blue-400"
              />
            </svg>
            <div className="relative flex items-center justify-center">
              <HishabDeskLogo size="xl" className="shadow-md border-slate-200 dark:border-slate-700" />
            </div>
          </div>

          {/* Brand wordmark & live heading */}
          <div className="space-y-1.5">
            <div className="text-[11px] font-semibold tracking-wider text-blue-600 dark:text-blue-400">
              HishabDesk Cloud ERP
            </div>
            <h1 className="text-xl font-bold text-slate-900 dark:text-white tracking-tight">
              {headline}
            </h1>
            <p className="text-xs text-slate-500 dark:text-slate-400 leading-relaxed max-w-xs mx-auto">
              {subtitle}
            </p>
          </div>

          {/* Smooth progress bar (real percentage during workspace sync) */}
          <div className="space-y-2">
            <div className="h-1.5 w-full rounded-full bg-slate-100 dark:bg-slate-800 overflow-hidden relative">
              {hasRealProgress ? (
                <div
                  className="h-full rounded-full bg-blue-600 dark:bg-blue-500 transition-[width] duration-300 ease-out"
                  style={{ width: `${Math.max(8, percent)}%` }}
                />
              ) : (
                <div className="h-full w-2/5 rounded-full bg-blue-600 dark:bg-blue-500 hd-bar-slide" />
              )}
            </div>
            {hasRealProgress && (
              <div className="flex items-center justify-between text-[11px] text-slate-500 dark:text-slate-400 font-mono tabular-nums">
                <span>
                  {progress?.done} / {progress?.total}
                </span>
                <span className="font-semibold text-slate-700 dark:text-slate-200">
                  {percent}%
                </span>
              </div>
            )}
          </div>

          {/* Quiet 3-step stage trail */}
          <div className="pt-4 border-t border-slate-100 dark:border-slate-800/80 grid grid-cols-3 gap-2">
            {steps.map((label, idx) => {
              const isDone = idx < stageIndex;
              const isCurrent = idx === stageIndex;
              return (
                <div
                  key={label}
                  className="flex flex-col items-center gap-1.5 text-center"
                >
                  <div
                    className={`w-5 h-5 rounded-full flex items-center justify-center text-[10px] font-bold transition-colors ${
                      isDone
                        ? 'bg-emerald-600 text-white'
                        : isCurrent
                        ? 'bg-blue-600 text-white'
                        : 'bg-slate-100 dark:bg-slate-800 text-slate-400 dark:text-slate-500'
                    }`}
                  >
                    {isDone ? <Check className="w-3 h-3" strokeWidth={3} /> : idx + 1}
                  </div>
                  <span
                    className={`text-[11px] leading-tight ${
                      isCurrent
                        ? 'font-semibold text-slate-900 dark:text-white'
                        : isDone
                        ? 'text-emerald-700 dark:text-emerald-400'
                        : 'text-slate-400 dark:text-slate-500'
                    }`}
                  >
                    {label}
                  </span>
                </div>
              );
            })}
          </div>

          {/* Safety reload escape when connection/WebView stalls */}
          {takingLong && (
            <div className="pt-3 border-t border-slate-100 dark:border-slate-800/80 space-y-2">
              <p className="text-[11px] text-amber-700 dark:text-amber-300">
                {L(
                  'লোড হতে স্বাভাবিকের চেয়ে একটু বেশি সময় লাগছে। ইন্টারনেট চেক করে রিলোড করুন।',
                  'Taking longer than usual. Check your connection or reload.',
                  'लोड होने में ज़्यादा समय लग रहा है। इंटरनेट जांचें या रीलोड करें।',
                  'لوڈ ہونے میں معمول سے زیادہ وقت لگ رہا ہے۔ انٹرنیٹ چیک کریں یا ری لوڈ کریں۔'
                )}
              </p>
              <button
                type="button"
                onClick={() => window.location.reload()}
                className="inline-flex items-center justify-center gap-1.5 px-4 py-2 rounded-lg bg-blue-600 hover:bg-blue-700 text-white text-xs font-semibold transition-colors"
              >
                <RefreshCw className="w-3.5 h-3.5" />
                <span>{L('আবার চেষ্টা করুন', 'Reload App', 'रीलोड करें', 'دوبارہ لوڈ کریں')}</span>
              </button>
            </div>
          )}

          {/* Account escape action during profile sync */}
          {email && (
            <div className="pt-3 border-t border-slate-100 dark:border-slate-800/80 space-y-1.5">
              <p className="text-[11px] font-mono text-slate-500 dark:text-slate-400 truncate">
                {email}
              </p>
              {onSignOut && signOutLabel && (
                <button
                  type="button"
                  onClick={onSignOut}
                  className="text-xs font-medium text-slate-500 hover:text-slate-900 dark:text-slate-400 dark:hover:text-white underline underline-offset-2 transition-colors"
                >
                  {signOutLabel}
                </button>
              )}
            </div>
          )}
        </div>

        {/* Clean brand footer */}
        <p className="mt-5 text-center text-[11px] text-slate-400 dark:text-slate-500">
          Al Amin Hardware Academy · RaheeliTbd
        </p>
      </div>
    </div>
  );
}

/** Subtle slim top bar shown during subsequent background refreshes */
export function TopSyncProgressBar({ active }: { active: boolean }) {
  if (!active) return null;
  return (
    <div
      aria-hidden="true"
      className="no-print h-[2px] w-full bg-blue-100/70 dark:bg-blue-950/60 overflow-hidden relative"
    >
      <div className="h-full w-1/3 bg-blue-600 dark:bg-blue-400 hd-bar-slide" />
    </div>
  );
}
