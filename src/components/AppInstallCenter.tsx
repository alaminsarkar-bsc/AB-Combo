import {
  CheckCircle2,
  Copy,
  Download,
  ExternalLink,
  Laptop,
  MonitorDown,
  Smartphone,
  WifiOff,
  X,
} from 'lucide-react';
import { useState } from 'react';
import { useOnlineStatus, usePWAInstall } from '../hooks/usePWAInstall';
import type { LangCode } from '../types';

const LIVE_GITHUB_PAGES_URL = 'https://alaminsarkar-bsc.github.io/AB-Combo/';
const RELEASES_DOWNLOAD_URL = 'https://github.com/alaminsarkar-bsc/AB-Combo/releases/latest';

export function OfflineIndicator({ lang = 'bn' }: { lang?: LangCode }) {
  const isOnline = useOnlineStatus();
  if (isOnline) return null;

  return (
    <div className="no-print fixed bottom-20 lg:bottom-4 left-4 z-50 flex items-center gap-2 rounded-xl bg-amber-600 px-3.5 py-2 text-xs font-semibold text-white shadow-lg">
      <WifiOff className="w-3.5 h-3.5 shrink-0" />
      <span>
        {lang === 'bn'
          ? 'অফলাইন মোড — সেভ করা অ্যাপ চলছে'
          : 'Offline Mode — Cached app active'}
      </span>
    </div>
  );
}

interface AppInstallModalProps {
  open: boolean;
  onClose: () => void;
  lang: LangCode;
}

export function AppInstallModal({ open, onClose, lang }: AppInstallModalProps) {
  const { isInstallable, isInstalled, isIOS, isInIframe, install } = usePWAInstall();
  const [copiedUrl, setCopiedUrl] = useState(false);
  const [installDone, setInstallDone] = useState(false);

  if (!open) return null;

  const liveUrl =
    typeof window !== 'undefined' && !isInIframe
      ? window.location.origin + window.location.pathname
      : LIVE_GITHUB_PAGES_URL;

  const handleNativeInstall = async () => {
    const ok = await install();
    if (ok) {
      setInstallDone(true);
    }
  };

  const handleCopyUrl = () => {
    navigator.clipboard?.writeText(liveUrl);
    setCopiedUrl(true);
    setTimeout(() => setCopiedUrl(false), 1800);
  };

  return (
    <div className="no-print fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-slate-950/60 backdrop-blur-xs p-0 sm:p-4">
      <div className="w-full sm:max-w-lg bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-t-3xl sm:rounded-2xl p-6 space-y-5 max-h-[90vh] overflow-y-auto">
        {/* Drag handle on mobile */}
        <div className="w-10 h-1.5 bg-slate-300 dark:bg-slate-700 rounded-full mx-auto -mt-2 sm:hidden" />

        <div className="flex items-start justify-between gap-3">
          <div>
            <div className="text-xs font-bold text-blue-600 uppercase tracking-wider">
              HishabDesk App Center · RahelITbd
            </div>
            <h3 className="text-lg font-bold text-slate-900 dark:text-white mt-0.5">
              {lang === 'bn'
                ? 'মোবাইল অ্যাপ (APK) ও ডেস্কটপ EXE ইনস্টল'
                : 'Install Mobile App (Android/iOS) & Desktop App'}
            </h3>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="min-h-[40px] min-w-[40px] flex items-center justify-center rounded-xl border border-slate-200 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800"
            aria-label="Close"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {(isInstalled || installDone) && (
          <div className="p-3.5 rounded-xl bg-emerald-50 dark:bg-emerald-950/30 border border-emerald-200 dark:border-emerald-900 text-xs text-emerald-800 dark:text-emerald-200 flex items-center gap-2.5 font-medium">
            <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
            <span>
              {lang === 'bn'
                ? 'HishabDesk আপনার ডিভাইসে নেটিভ অ্যাপ হিসেবে ইনস্টল করা হয়েছে!'
                : 'HishabDesk is installed as a standalone app on this device!'}
            </span>
          </div>
        )}

        {/* Section 1: Instant Native Install (Mobile + Desktop) */}
        <div className="p-4 rounded-2xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 space-y-3">
          <div className="flex items-start gap-3">
            <div className="w-10 h-10 rounded-xl bg-blue-600 text-white flex items-center justify-center shrink-0">
              <Smartphone className="w-5 h-5" />
            </div>
            <div className="space-y-1 min-w-0">
              <div className="font-bold text-sm text-slate-900 dark:text-white">
                {lang === 'bn'
                  ? '১. ইনস্ট্যান্ট মোবাইল ও পিসি অ্যাপ (১-ক্লিকে ইনস্টল)'
                  : '1. Instant Native App Install (Android, iPhone & Windows/Mac)'}
              </div>
              <p className="text-xs text-slate-600 dark:text-slate-400">
                {lang === 'bn'
                  ? 'ব্রাউজার ছাড়াই সরাসরি ফোনের হোম-স্ক্রিন বা কম্পিউটারের ডেস্কটপে আসল অ্যাপের মতো ইনস্টল হবে এবং অফলাইনেও কাজ করবে।'
                  : 'Installs directly to your Android App Drawer, iPhone Home Screen, or Windows Desktop with full offline caching and no browser bar.'}
              </p>
            </div>
          </div>

          {isInstallable ? (
            <button
              type="button"
              onClick={handleNativeInstall}
              className="w-full min-h-[46px] inline-flex items-center justify-center gap-2 px-4 py-2.5 bg-blue-600 hover:bg-blue-700 text-white text-xs font-semibold rounded-xl active:scale-[0.98] transition-transform"
            >
              <Download className="w-4 h-4" />
              <span>
                {lang === 'bn'
                  ? 'এখনই HishabDesk অ্যাপ ইনস্টল করুন'
                  : 'Install HishabDesk App Now'}
              </span>
            </button>
          ) : isIOS ? (
            <div className="p-3 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 text-xs text-slate-700 dark:text-slate-300 space-y-1">
              <div className="font-semibold text-slate-900 dark:text-white">
                iPhone / iPad Safari:
              </div>
              <div>
                1. Safari এর নিচের <strong>Share (↑)</strong> বাটনে ট্যাপ করুন।
              </div>
              <div>
                2. নিচে স্ক্রল করে <strong>Add to Home Screen</strong> সিলেক্ট করুন।
              </div>
            </div>
          ) : (
            <div className="space-y-2.5 text-xs">
              <div className="p-3 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 text-slate-600 dark:text-slate-300 space-y-1">
                {isInIframe ? (
                  <div>
                    {lang === 'bn'
                      ? 'প্রিভিউ ফ্রেমের ভেতর থেকে সরাসরি অ্যাপ ইনস্টল করা যায় না। নিচের লাইভ লিংকটি Chrome বা Edge-এ খুলে "Install App" এ ট্যাপ করুন:'
                      : 'Preview iframes block native app installation. Open the live app link in Chrome or Edge to install in 1 click:'}
                  </div>
                ) : (
                  <div>
                    {lang === 'bn'
                      ? 'Chrome মেনু (⋮) → "Install app / Add to Home screen" অথবা কম্পিউটারের এড্রেস বারের ডানদিকে থাকা Install (⊕) আইকনে ক্লিক করুন।'
                      : 'In Chrome/Edge, click the Install icon (⊕) in the address bar or Menu (⋮) → Install HishabDesk.'}
                  </div>
                )}
              </div>

              <div className="flex flex-wrap gap-2">
                <a
                  href={liveUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="flex-1 min-h-[42px] inline-flex items-center justify-center gap-1.5 px-3 py-2 bg-blue-600 hover:bg-blue-700 text-white font-semibold rounded-xl"
                >
                  <ExternalLink className="w-3.5 h-3.5" />
                  <span>
                    {lang === 'bn' ? 'Chrome/Edge এ খুলুন' : 'Open App in Browser'}
                  </span>
                </a>
                <button
                  type="button"
                  onClick={handleCopyUrl}
                  className="min-h-[42px] inline-flex items-center justify-center gap-1.5 px-3 py-2 border border-slate-200 dark:border-slate-700 rounded-xl font-semibold hover:bg-slate-100 dark:hover:bg-slate-800"
                >
                  <Copy className="w-3.5 h-3.5" />
                  <span>{copiedUrl ? 'Copied' : 'Copy Link'}</span>
                </button>
              </div>
            </div>
          )}
        </div>

        {/* Section 2: Direct Android APK & Windows Desktop EXE Releases */}
        <div className="p-4 rounded-2xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 space-y-3">
          <div className="flex items-start gap-3">
            <div className="w-10 h-10 rounded-xl bg-slate-900 dark:bg-slate-800 text-white flex items-center justify-center shrink-0">
              <Laptop className="w-5 h-5" />
            </div>
            <div className="space-y-1 min-w-0">
              <div className="font-bold text-sm text-slate-900 dark:text-white">
                {lang === 'bn'
                  ? '২. অফিশিয়াল Android APK ও Windows Desktop EXE'
                  : '2. Official Android (.apk) & Windows Desktop (.exe)'}
              </div>
              <p className="text-xs text-slate-600 dark:text-slate-400">
                {lang === 'bn'
                  ? 'GitHub Releases থেকে সরাসরি Windows ইনস্টলার (.exe) ও Android (.apk) বিল্ড ডাউনলোড করুন।'
                  : 'Download compiled Windows Desktop (.exe) installer and Android (.apk) builds from GitHub Releases.'}
              </p>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 text-xs">
            <a
              href={RELEASES_DOWNLOAD_URL}
              target="_blank"
              rel="noopener noreferrer"
              className="min-h-[44px] inline-flex items-center justify-center gap-2 px-3.5 py-2.5 bg-slate-900 hover:bg-slate-800 dark:bg-slate-800 dark:hover:bg-slate-700 text-white font-semibold rounded-xl"
            >
              <MonitorDown className="w-4 h-4 text-blue-400" />
              <span>Desktop (.exe) Download</span>
            </a>
            <a
              href={RELEASES_DOWNLOAD_URL}
              target="_blank"
              rel="noopener noreferrer"
              className="min-h-[44px] inline-flex items-center justify-center gap-2 px-3.5 py-2.5 border border-slate-300 dark:border-slate-700 hover:bg-white dark:hover:bg-slate-900 text-slate-900 dark:text-white font-semibold rounded-xl"
            >
              <Download className="w-4 h-4 text-emerald-600" />
              <span>Android (.apk) Download</span>
            </a>
          </div>

          <p className="text-[11px] text-slate-500 leading-relaxed">
            {lang === 'bn'
              ? 'টিপস: GitHub Actions ট্যাব থেকে "Build Desktop EXE & Android APK" ওয়ার্কফ্লো রান করলে অটোমেটিক লেটেস্ট .exe এবং .apk ফাইল Releases পেজে যুক্ত হয়ে যাবে।'
              : 'Tip: Run "Build Desktop EXE & Android APK" in GitHub Actions to publish fresh .exe and .apk installers to Releases.'}
          </p>
        </div>

        <div className="text-[11px] text-center text-slate-400">
          © {new Date().getFullYear()} Al Amin Hardware Academy · Software by RahelITbd
        </div>
      </div>
    </div>
  );
}

interface PWAInstallButtonProps {
  lang: LangCode;
  variant?: 'compact' | 'full';
  onOpenCenter: () => void;
}

export function PWAInstallButton({
  lang,
  variant = 'compact',
  onOpenCenter,
}: PWAInstallButtonProps) {
  const { isInstallable, isInstalled, install } = usePWAInstall();

  const handleClick = async () => {
    if (isInstallable && !isInstalled) {
      await install();
      return;
    }
    onOpenCenter();
  };

  if (variant === 'full') {
    return (
      <button
        type="button"
        onClick={handleClick}
        className="w-full min-h-[44px] inline-flex items-center justify-center gap-2 px-4 py-2.5 bg-slate-900 hover:bg-slate-800 dark:bg-slate-800 dark:hover:bg-slate-700 text-white text-xs font-semibold rounded-xl transition-colors"
      >
        <Download className="w-4 h-4 text-blue-400 shrink-0" />
        <span>
          {isInstallable
            ? lang === 'bn'
              ? 'অ্যাপ ইনস্টল করুন (মোবাইল / ডেস্কটপ)'
              : 'Install App (Mobile / Desktop)'
            : lang === 'bn'
            ? 'মোবাইল অ্যাপ (APK) ও ডেস্কটপ EXE ডাউনলোড'
            : 'Download Mobile APK & Desktop EXE'}
        </span>
      </button>
    );
  }

  return (
    <button
      type="button"
      onClick={handleClick}
      className="min-h-[38px] inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold bg-blue-50 dark:bg-blue-950/50 text-blue-700 dark:text-blue-300 border border-blue-200 dark:border-blue-800 rounded-lg hover:bg-blue-100 dark:hover:bg-blue-900/50 whitespace-nowrap shrink-0"
    >
      <Download className="w-3.5 h-3.5 shrink-0" />
      <span>{lang === 'bn' ? 'অ্যাপ ইনস্টল' : 'Get App'}</span>
    </button>
  );
}
