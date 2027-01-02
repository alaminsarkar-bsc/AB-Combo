import {
  CheckCircle2,
  Copy,
  Download,
  ExternalLink,
  FileArchive,
  Laptop,
  MonitorDown,
  RefreshCw,
  Smartphone,
  Terminal,
  WifiOff,
  X,
} from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { useOnlineStatus, usePWAInstall } from '../hooks/usePWAInstall';
import { makeL } from '../i18n';
import type { LangCode } from '../types';
import {
  downloadNodeDesktopExeKit,
  downloadWindowsLauncherBat,
} from '../utils/desktopKitDownload';
import {
  flushPendingOfflineWrites,
  subscribePendingOffline,
  type PendingOfflineItem,
} from '../utils/offlineSync';
import { APP_VERSION_LABEL, APP_VERSION_SEMVER } from '../config/appVersion';
import { HishabDeskLogo } from './HishabDeskLogo';

const GITHUB_REPO = 'alaminsarkar-bsc/AB-Combo';
const LIVE_APP_URL = 'https://alaminsarkar-bsc.github.io/AB-Combo/';
const PWABUILDER_URL = 'https://www.pwabuilder.com/';
export const RELEASES_PAGE_URL = `https://github.com/${GITHUB_REPO}/releases/latest`;
export const DIRECT_APK_DOWNLOAD_URL = `https://github.com/${GITHUB_REPO}/releases/latest/download/HishabDesk-Android.apk`;
export const DIRECT_EXE_DOWNLOAD_URL = `https://github.com/${GITHUB_REPO}/releases/latest/download/HishabDesk-Setup-${APP_VERSION_SEMVER}.exe`;
const LATEST_RELEASE_API_URL = `https://api.github.com/repos/${GITHUB_REPO}/releases/latest`;

let lastReleaseAssetUnavailable = false;

function startFileDownload(url: string, filename: string) {
  if (typeof document === 'undefined') return;
  const link = document.createElement('a');
  link.href = url;
  link.setAttribute('download', filename);
  link.rel = 'noopener noreferrer';
  link.style.display = 'none';
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
}

async function triggerReleaseAssetDownload(
  extension: '.apk' | '.exe',
  fallbackUrl: string,
  fallbackName: string,
  onUnavailable?: () => void
): Promise<boolean> {
  if (typeof document === 'undefined') return false;
  try {
    const res = await fetch(LATEST_RELEASE_API_URL, {
      headers: { Accept: 'application/vnd.github+json' },
      cache: 'no-store',
    });
    if (res.status === 404) {
      lastReleaseAssetUnavailable = true;
      onUnavailable?.();
      return false;
    }
    if (res.ok) {
      const data = (await res.json()) as {
        assets?: Array<{ name?: string; browser_download_url?: string }>;
      };
      const matched = data.assets?.find(
        (asset) =>
          typeof asset.name === 'string' &&
          asset.name.toLowerCase().endsWith(extension) &&
          typeof asset.browser_download_url === 'string'
      );
      if (matched?.browser_download_url) {
        lastReleaseAssetUnavailable = false;
        startFileDownload(matched.browser_download_url, matched.name || fallbackName);
        return true;
      }
      lastReleaseAssetUnavailable = true;
      onUnavailable?.();
      return false;
    }
  } catch {
    // Fall through to direct latest-release URL on transient network or rate-limit errors.
  }
  lastReleaseAssetUnavailable = false;
  startFileDownload(fallbackUrl, fallbackName);
  return true;
}

export async function triggerApkDownload(onUnavailable?: () => void): Promise<boolean> {
  return triggerReleaseAssetDownload(
    '.apk',
    DIRECT_APK_DOWNLOAD_URL,
    'HishabDesk-Android.apk',
    onUnavailable
  );
}

export async function triggerExeDownload(onUnavailable?: () => void): Promise<boolean> {
  return triggerReleaseAssetDownload(
    '.exe',
    DIRECT_EXE_DOWNLOAD_URL,
    `HishabDesk-Setup-${APP_VERSION_SEMVER}.exe`,
    onUnavailable
  );
}

export function OfflineIndicator({
  lang = 'bn',
  onSyncRefresh,
}: {
  lang?: LangCode;
  onSyncRefresh?: () => Promise<void>;
}) {
  const isOnline = useOnlineStatus();
  const L = makeL(lang);
  const [pendingItems, setPendingItems] = useState<PendingOfflineItem[]>([]);
  const [syncing, setSyncing] = useState(false);
  const [justSyncedCount, setJustSyncedCount] = useState(0);
  const wasOfflineRef = useRef(!isOnline);

  useEffect(() => {
    return subscribePendingOffline((items) => {
      setPendingItems(items);
    });
  }, []);

  useEffect(() => {
    if (!isOnline) {
      wasOfflineRef.current = true;
      return;
    }
    if (wasOfflineRef.current && pendingItems.length > 0) {
      wasOfflineRef.current = false;
      const count = pendingItems.length;
      setSyncing(true);
      flushPendingOfflineWrites()
        .then(async (ok) => {
          if (ok) {
            setJustSyncedCount(count);
            if (onSyncRefresh) await onSyncRefresh();
            window.setTimeout(() => setJustSyncedCount(0), 4500);
          }
        })
        .finally(() => setSyncing(false));
    } else if (wasOfflineRef.current) {
      wasOfflineRef.current = false;
    }
  }, [isOnline, pendingItems.length, onSyncRefresh]);

  const handleManualSync = async () => {
    if (!isOnline || syncing) return;
    const count = pendingItems.length;
    setSyncing(true);
    try {
      const ok = await flushPendingOfflineWrites();
      if (ok && onSyncRefresh) {
        await onSyncRefresh();
      }
      if (ok && count > 0) {
        setJustSyncedCount(count);
        window.setTimeout(() => setJustSyncedCount(0), 4500);
      }
    } finally {
      setSyncing(false);
    }
  };

  if (!isOnline) {
    return (
      <div className="no-print fixed bottom-20 lg:bottom-4 start-4 z-50 flex items-center gap-2 rounded-xl bg-amber-600 px-3.5 py-2 text-xs font-semibold text-white shadow-lg">
        <WifiOff className="w-3.5 h-3.5 shrink-0" />
        <span>
          {pendingItems.length > 0
            ? L(
                `অফলাইন POS চালু — ${pendingItems.length}টি ডাটা ডিভাইসে সেভ আছে, নেট এলে অটো সিংক হবে`,
                `Offline POS active — ${pendingItems.length} pending write(s) saved locally`,
                `ऑफ़लाइन POS चालू — ${pendingItems.length} डेटा डिवाइस पर सेव है`,
                `آف لائن POS فعال — ${pendingItems.length} ڈیٹا محفوظ ہے`
              )
            : L(
                'অফলাইন মোড — POS চালু আছে, সব বিল ডিভাইসে সেভ হবে',
                'Offline Mode — POS ready, bills save locally & auto-sync',
                'ऑफ़लाइन मोड — POS चालू है, बिल डिवाइस पर सेव होंगे',
                'آف لائن موڈ — POS تیار ہے، بل ڈیوائس پر محفوظ ہوں گے'
              )}
        </span>
      </div>
    );
  }

  if (syncing || pendingItems.length > 0) {
    return (
      <div className="no-print fixed bottom-20 lg:bottom-4 start-4 z-50 flex items-center gap-2 rounded-xl bg-blue-700 px-3.5 py-2 text-xs font-semibold text-white shadow-lg">
        <RefreshCw className={`w-3.5 h-3.5 shrink-0 ${syncing ? 'animate-spin' : ''}`} />
        <span>
          {L(
            `অটো সিংক হচ্ছে (${pendingItems.length}টি পেন্ডিং)...`,
            `Auto-syncing ${pendingItems.length} pending item(s)...`,
            `ऑटो सिंक हो रहा है (${pendingItems.length})...`,
            `آٹو سنک ہو رہا ہے (${pendingItems.length})...`
          )}
        </span>
        <button
          type="button"
          onClick={handleManualSync}
          disabled={syncing}
          className="ms-1 rounded-md bg-white/20 px-2 py-0.5 text-[11px] font-bold hover:bg-white/30"
        >
          {L('এখনই', 'Sync')}
        </button>
      </div>
    );
  }

  if (justSyncedCount > 0) {
    return (
      <div className="no-print fixed bottom-20 lg:bottom-4 start-4 z-50 flex items-center gap-2 rounded-xl bg-emerald-600 px-3.5 py-2 text-xs font-semibold text-white shadow-lg">
        <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />
        <span>
          {L(
            `ইন্টারনেট ফিরেছে — ${justSyncedCount}টি অফলাইন বিল অটো সিংক হয়েছে!`,
            `Back online — ${justSyncedCount} offline item(s) synced!`,
            `इंटरनेट वापस आया — ${justSyncedCount} ऑफ़लाइन बिल सिंक हो गए!`,
            `انٹرنیٹ بحال — ${justSyncedCount} آف لائن بل سنک ہو گئے!`
          )}
        </span>
      </div>
    );
  }

  return null;
}

interface AppInstallModalProps {
  open: boolean;
  onClose: () => void;
  lang: LangCode;
  isSuperAdmin?: boolean;
}

export function AppInstallModal({
  open,
  onClose,
  lang,
  isSuperAdmin = false,
}: AppInstallModalProps) {
  const L = makeL(lang);
  const { isInstallable, isInstalled, isIOS, isInIframe, install } = usePWAInstall();
  const [copiedUrl, setCopiedUrl] = useState(false);
  const [copiedApkCmd, setCopiedApkCmd] = useState(false);
  const [installDone, setInstallDone] = useState(false);
  const [kitDownloaded, setKitDownloaded] = useState(false);
  const [exeStarted, setExeStarted] = useState(false);
  const [exeChecking, setExeChecking] = useState(false);
  const [releaseUnavailable, setReleaseUnavailable] = useState(false);

  if (!open) return null;

  const showUnavailableNotice = releaseUnavailable || lastReleaseAssetUnavailable;

  const liveUrl =
    typeof window !== 'undefined' && !isInIframe
      ? window.location.origin + window.location.pathname
      : LIVE_APP_URL;

  const apkCmd = `npx @bubblewrap/cli init --manifest=${liveUrl.replace(/\/$/, '')}/manifest.webmanifest && npx @bubblewrap/cli build`;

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

  const handleCopyApkCmd = () => {
    navigator.clipboard?.writeText(apkCmd);
    setCopiedApkCmd(true);
    setTimeout(() => setCopiedApkCmd(false), 1800);
  };

  if (!isSuperAdmin) {
    return (
      <div className="no-print fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-slate-950/60 backdrop-blur-xs p-0 sm:p-4">
        <div className="w-full sm:max-w-md bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-t-3xl sm:rounded-2xl p-6 space-y-5">
          <div className="w-10 h-1.5 bg-slate-300 dark:bg-slate-700 rounded-full mx-auto -mt-2 sm:hidden" />

          <div className="flex items-center justify-between gap-3">
            <div className="flex items-center gap-3 min-w-0">
              <HishabDeskLogo size="md" className="shrink-0" />
              <div className="min-w-0">
                <h3 className="text-base font-bold text-slate-900 dark:text-white truncate">
                  {L('Android অ্যাপ ডাউনলোড', 'Android App Download', 'Android ऐप डाउनलोड', 'Android ایپ ڈاؤن لوڈ')}
                </h3>
                <p className="text-xs text-slate-500 dark:text-slate-400 truncate">
                  HishabDesk · APK
                </p>
              </div>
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
            <div className="p-3 rounded-xl bg-emerald-50 dark:bg-emerald-950/30 border border-emerald-200 dark:border-emerald-900 text-xs text-emerald-800 dark:text-emerald-200 flex items-center gap-2 font-medium">
              <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
              <span>
                {L(
                  'অ্যাপটি আপনার ডিভাইসে ইনস্টল করা হয়েছে।',
                  'HishabDesk is installed on this device.',
                  'ऐप आपके डिवाइस पर इंस्टॉल हो गया है।',
                  'ایپ آپ کے ڈیوائس پر انسٹال ہو گئی ہے۔'
                )}
              </span>
            </div>
          )}

          <div className="space-y-3">
            {showUnavailableNotice && (
              <div className="p-3 rounded-xl bg-amber-50 dark:bg-amber-950/30 border border-amber-200 dark:border-amber-900 text-xs text-amber-800 dark:text-amber-200 leading-relaxed">
                {L(
                  'APK/EXE ফাইলটি এখনো GitHub রিলিজে আপলোড হয়নি। চাইলে নিচে থেকে সরাসরি ফোনে ইনস্টল করুন অথবা GitHub Releases পেজে চেক করুন।',
                  'The latest APK/EXE installer is not published on GitHub Releases yet. You can install directly from your browser below or check the Releases page.',
                  'APK/EXE फ़ाइल अभी GitHub Releases पर अपलोड नहीं हुई है। आप नीचे से सीधे इंस्टॉल कर सकते हैं।',
                  'APK/EXE فائل ابھی GitHub Releases پر اپ لوڈ نہیں ہوئی۔ آپ نیچے سے براہ راست انسٹال کر سکتے ہیں۔'
                )}
              </div>
            )}

            <a
              href={DIRECT_APK_DOWNLOAD_URL}
              target="_blank"
              rel="noopener noreferrer"
              download="HishabDesk-Android.apk"
              className="w-full min-h-[48px] inline-flex items-center justify-center gap-2 px-5 py-3 bg-blue-600 hover:bg-blue-700 text-white text-sm font-semibold rounded-xl transition-colors"
            >
              <Smartphone className="w-4 h-4 shrink-0" />
              <span>
                {L('Android APK ডাউনলোড করুন', 'Download Android APK', 'Android APK डाउनलोड करें', 'Android APK ڈاؤن لوڈ کریں')}
              </span>
            </a>

            <button
              type="button"
              disabled={exeChecking}
              onClick={async () => {
                setExeChecking(true);
                setReleaseUnavailable(false);
                const started = await triggerExeDownload(() => {
                  setReleaseUnavailable(true);
                });
                setExeChecking(false);
                if (started) {
                  setExeStarted(true);
                  setTimeout(() => setExeStarted(false), 3000);
                }
              }}
              className="w-full min-h-[44px] inline-flex items-center justify-center gap-2 px-4 py-2.5 bg-slate-900 hover:bg-slate-800 dark:bg-slate-800 dark:hover:bg-slate-700 disabled:opacity-70 text-white text-xs font-semibold rounded-xl transition-colors"
            >
              <Laptop className="w-4 h-4 shrink-0" />
              <span>
                {exeChecking
                  ? L('চেক করা হচ্ছে...', 'Checking...', 'जांच हो रही है...', 'چیک ہو رہا ہے...')
                  : exeStarted
                  ? L('Windows EXE ডাউনলোড শুরু হয়েছে...', 'EXE Download Started...', 'EXE डाउनलोड शुरू...', 'EXE ڈاؤن لوڈ شروع...')
                  : L('Windows ডেস্কটপ (.exe) ডাউনলোড', 'Download Windows Desktop (.exe)', 'Windows (.exe) डाउनलोड करें', 'Windows (.exe) ڈاؤن لوڈ کریں')}
              </span>
            </button>

            <a
              href={RELEASES_PAGE_URL}
              target="_blank"
              rel="noopener noreferrer"
              className="w-full min-h-[40px] inline-flex items-center justify-center gap-1.5 px-4 py-2 border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 text-xs font-semibold rounded-xl transition-colors"
            >
              <ExternalLink className="w-3.5 h-3.5 shrink-0" />
              <span>{L('GitHub রিলিজ পেজ দেখুন (সব ফাইল)', 'Open GitHub Releases Page', 'GitHub Releases पेज खोलें', 'GitHub Releases صفحہ کھولیں')}</span>
            </a>

            {isInstallable && (
              <button
                type="button"
                onClick={handleNativeInstall}
                className="w-full min-h-[44px] inline-flex items-center justify-center gap-2 px-4 py-2.5 border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 hover:bg-slate-100 dark:hover:bg-slate-800 text-slate-900 dark:text-white text-xs font-semibold rounded-xl transition-colors"
              >
                <Smartphone className="w-4 h-4 text-blue-600 shrink-0" />
                <span>
                  {L('সরাসরি ফোনে ইনস্টল করুন', 'Install App Directly', 'सीधे डिवाइस पर इंस्टॉल करें', 'براہ راست ڈیوائس پر انسٹال کریں')}
                </span>
              </button>
            )}

            {isIOS && (
              <div className="p-3 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 text-xs text-slate-600 dark:text-slate-300 space-y-1">
                <div className="font-semibold text-slate-900 dark:text-white">
                  iPhone / iPad Safari
                </div>
                <div>
                  {L(
                    'Share (↑) ট্যাপ করে Add to Home Screen সিলেক্ট করুন।',
                    'Tap Share (↑) and select Add to Home Screen.',
                    'Share (↑) टैप करें और Add to Home Screen चुनें।',
                    'Share (↑) ٹیپ کریں اور Add to Home Screen منتخب کریں۔'
                  )}
                </div>
              </div>
            )}
          </div>

          <div className="text-[11px] text-center text-slate-500 dark:text-slate-400">
            © {new Date().getFullYear()} Al Amin Hardware Academy · RaheeliTbd
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="no-print fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-slate-950/60 backdrop-blur-xs p-0 sm:p-4">
      <div className="w-full sm:max-w-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-t-3xl sm:rounded-2xl p-6 space-y-5 max-h-[90vh] overflow-y-auto">
        <div className="w-10 h-1.5 bg-slate-300 dark:bg-slate-700 rounded-full mx-auto -mt-2 sm:hidden" />

        <div className="flex items-start justify-between gap-3">
          <div className="flex items-center gap-3 min-w-0">
            <HishabDeskLogo size="md" />
            <div className="min-w-0">
              <div className="text-xs font-bold text-blue-600 uppercase tracking-wider">
                HishabDesk App Center · RaheeliTbd
              </div>
              <h3 className="text-lg font-bold text-slate-900 dark:text-white mt-0.5 truncate">
                {L(
                  'মোবাইল অ্যাপ (Android APK) ও ডেস্কটপ EXE ডাউনলোড',
                  'Mobile App (Android APK) & Desktop EXE Downloads',
                  'मोबाइल ऐप (Android APK) व डेस्कटॉप EXE डाउनलोड',
                  'موبائل ایپ (Android APK) اور ڈیسک ٹاپ EXE ڈاؤن لوڈ'
                )}
              </h3>
            </div>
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
              {L(
                'HishabDesk আপনার ডিভাইসে নেটিভ অ্যাপ হিসেবে ইনস্টল করা হয়েছে!',
                'HishabDesk is installed as a standalone app on this device!',
                'HishabDesk आपके डिवाइस पर स्टैंडअलोन ऐप के रूप में इंस्टॉल है!',
                'HishabDesk آپ کے ڈیوائس پر ایک مکمل ایپ کے طور پر انسٹال ہے!'
              )}
            </span>
          </div>
        )}

        {/* 0. Direct Latest GitHub Releases Downloads (Android APK + Windows EXE) */}
        <div className="p-4 rounded-2xl bg-blue-50/70 dark:bg-blue-950/25 border border-blue-200 dark:border-blue-900/70 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <div className="font-bold text-sm text-slate-900 dark:text-white">
                {L(
                  'লেটেস্ট অফিসিয়াল রিলিজ ডাউনলোড (অটো-বিল্ড)',
                  'Latest Official Releases (Auto-Built)',
                  'लेटेस्ट ऑफ़िशियल रिलीज़ डाउनलोड',
                  'تازہ ترین آفیشل ریلیز ڈاؤن لوڈ'
                )}
              </div>
              <p className="text-[11px] text-slate-600 dark:text-slate-400">
                {L(
                  'প্রতিটি GitHub পুশের পর Android (.apk) ও Windows (.exe) অটোমেটিক এই রিলিজ লিংকে আপডেট হয়।',
                  'Automatically rebuilt and published to GitHub Releases on every push to main.',
                  'हर GitHub पुश के बाद Android (.apk) और Windows (.exe) ऑटोमेटिक अपडेट होते हैं।',
                  'ہر GitHub پش کے بعد Android (.apk) اور Windows (.exe) خودکار اپ ڈیٹ ہوتے ہیں۔'
                )}
              </p>
            </div>
            <a
              href={RELEASES_PAGE_URL}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-1 text-[11px] font-bold text-blue-700 dark:text-blue-300 hover:underline whitespace-nowrap"
            >
              <ExternalLink className="w-3.5 h-3.5" />
              <span>{L('রিলিজ পেজ', 'Releases Page')}</span>
            </a>
          </div>
          {showUnavailableNotice && (
            <div className="p-2.5 rounded-lg bg-amber-50 dark:bg-amber-950/40 border border-amber-200 dark:border-amber-800 text-[11px] text-amber-800 dark:text-amber-200">
              {L(
                'রিলিজ ফাইলটি এখনো পাওয়া যায়নি। GitHub-এ পুশ হলেই অ্যাকশন বিল্ড শেষ করে ফাইলগুলো এখানে চলে আসবে।',
                'Release asset not found yet. Once pushed to main, GitHub Actions will publish both installers here.'
              )}
            </div>
          )}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 text-xs">
            <a
              href={DIRECT_APK_DOWNLOAD_URL}
              target="_blank"
              rel="noopener noreferrer"
              download="HishabDesk-Android.apk"
              className="min-h-[42px] inline-flex items-center justify-center gap-2 px-3.5 py-2 bg-blue-600 hover:bg-blue-700 text-white font-semibold rounded-xl"
            >
              <Smartphone className="w-4 h-4 shrink-0" />
              <span>{L('লেটেস্ট Android (.apk)', 'Latest Android (.apk)')}</span>
            </a>
            <button
              type="button"
              disabled={exeChecking}
              onClick={async () => {
                setExeChecking(true);
                setReleaseUnavailable(false);
                const started = await triggerExeDownload(() => setReleaseUnavailable(true));
                setExeChecking(false);
                if (started) {
                  setExeStarted(true);
                  setTimeout(() => setExeStarted(false), 3000);
                }
              }}
              className="min-h-[42px] inline-flex items-center justify-center gap-2 px-3.5 py-2 bg-slate-900 hover:bg-slate-800 dark:bg-slate-800 dark:hover:bg-slate-700 disabled:opacity-70 text-white font-semibold rounded-xl"
            >
              <Laptop className="w-4 h-4 shrink-0" />
              <span>
                {exeChecking
                  ? L('চেক হচ্ছে...', 'Checking...')
                  : exeStarted
                  ? L('EXE শুরু হয়েছে...', 'EXE Started...')
                  : L('লেটেস্ট Windows (.exe)', 'Latest Windows (.exe)')}
              </span>
            </button>
          </div>
        </div>

        {/* 1. Android / Mobile Native App (No Git needed) */}
        <div className="p-4 rounded-2xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 space-y-3">
          <div className="flex items-start gap-3">
            <div className="w-10 h-10 rounded-xl bg-blue-600 text-white flex items-center justify-center shrink-0">
              <Smartphone className="w-5 h-5" />
            </div>
            <div className="space-y-1 min-w-0">
              <div className="font-bold text-sm text-slate-900 dark:text-white">
                {L(
                  '১. মোবাইল অ্যাপ ইনস্টল ও সরাসরি APK তৈরি (Git ছাড়াই)',
                  '1. Mobile App Install & Direct Android APK (No Git)',
                  '1. मोबाइल ऐप इंस्टॉल व सीधा Android APK (बिना Git)',
                  '1. موبائل ایپ انسٹال اور براہ راست Android APK (بغیر Git)'
                )}
              </div>
              <p className="text-xs text-slate-600 dark:text-slate-400">
                {L(
                  'GitHub Actions ছাড়াই সরাসরি ফোনে নেটিভ WebAPK ইনস্টল করুন অথবা PWABuilder দিয়ে ৩০ সেকেন্ডে .apk ফাইল ডাউনলোড করুন।',
                  'Install natively in Android Chrome (WebAPK) or generate a signed .apk file directly via PWABuilder or Node.js.',
                  'Android Chrome में सीधे इंस्टॉल करें या PWABuilder/Node.js से .apk फ़ाइल बनाएं।',
                  'Android Chrome میں براہ راست انسٹال کریں یا PWABuilder/Node.js سے .apk فائل بنائیں۔'
                )}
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
                {L(
                  'এখনই ফোনে ইনস্টল করুন (Native App)',
                  'Install App on This Device',
                  'इस डिवाइस पर ऐप इंस्टॉल करें',
                  'اس ڈیوائس پر ایپ انسٹال کریں'
                )}
              </span>
            </button>
          ) : isIOS ? (
            <div className="p-3 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 text-xs text-slate-700 dark:text-slate-300 space-y-1">
              <div className="font-semibold text-slate-900 dark:text-white">
                iPhone / iPad Safari:
              </div>
              <div>
                {L(
                  '1. Safari এর নিচের Share (↑) বাটনে ট্যাপ করুন।',
                  '1. Tap the Share (↑) button in Safari.',
                  '1. Safari में नीचे Share (↑) बटन पर टैप करें।',
                  '1. Safari میں نیچے Share (↑) بٹن پر ٹیپ کریں۔'
                )}
              </div>
              <div>
                {L(
                  '2. নিচে স্ক্রল করে Add to Home Screen সিলেক্ট করুন।',
                  '2. Scroll down and select Add to Home Screen.',
                  '2. नीचे स्क्रॉल करें और Add to Home Screen चुनें।',
                  '2. نیچے اسکرول کر کے Add to Home Screen منتخب کریں۔'
                )}
              </div>
            </div>
          ) : (
            <div className="flex flex-wrap gap-2 text-xs">
              <a
                href={liveUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="flex-1 min-h-[42px] inline-flex items-center justify-center gap-1.5 px-3 py-2 bg-blue-600 hover:bg-blue-700 text-white font-semibold rounded-xl"
              >
                <ExternalLink className="w-3.5 h-3.5" />
                <span>
                  {isInIframe
                    ? L(
                        'Chrome-এ খুলে ১-ক্লিকে ইনস্টল করুন',
                        'Open in Chrome to Install',
                        'इंस्टॉल हेतु Chrome में खोलें',
                        'انسٹال کے لیے Chrome میں کھولیں'
                      )
                    : L('লাইভ অ্যাপ ওপেন করুন', 'Open Live App', 'लाइव ऐप खोलें', 'لائیو ایپ کھولیں')}
                </span>
              </a>
              <button
                type="button"
                onClick={handleCopyUrl}
                className="min-h-[42px] inline-flex items-center justify-center gap-1.5 px-3 py-2 border border-slate-200 dark:border-slate-700 rounded-xl font-semibold hover:bg-slate-100 dark:hover:bg-slate-800"
              >
                <Copy className="w-3.5 h-3.5" />
                <span>
                  {copiedUrl
                    ? L('কপি হয়েছে', 'Copied', 'कॉपी हो गया', 'کاپی ہو گیا')
                    : L('লিংক কপি', 'Copy Link', 'लिंक कॉपी', 'لنک کاپی')}
                </span>
              </button>
            </div>
          )}

          {/* Direct APK Generation without Git */}
          <div className="p-3 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 space-y-2 text-xs">
            <div className="font-semibold text-slate-900 dark:text-white">
              {L(
                'সরাসরি .apk ফাইল ডাউনলোড করতে চাইলে (Git ছাড়া):',
                'Generate Direct .apk File (No Git Needed):',
                'सीधी .apk फ़ाइल बनाएं (बिना Git):',
                'براہ راست .apk فائل بنائیں (بغیر Git):'
              )}
            </div>
            <div className="flex flex-wrap gap-2">
              <a
                href={PWABUILDER_URL}
                target="_blank"
                rel="noopener noreferrer"
                className="min-h-[40px] inline-flex items-center gap-1.5 px-3.5 py-2 bg-emerald-600 hover:bg-emerald-700 text-white font-semibold rounded-lg"
              >
                <Download className="w-3.5 h-3.5" />
                <span>
                  {L(
                    'PWABuilder দিয়ে APK বানান (Online)',
                    'Create APK Online (PWABuilder)',
                    'ऑनलाइन APK बनाएं (PWABuilder)',
                    'آن لائن APK بنائیں (PWABuilder)'
                  )}
                </span>
              </a>
              <button
                type="button"
                onClick={handleCopyApkCmd}
                className="min-h-[40px] inline-flex items-center gap-1.5 px-3 py-2 border border-slate-200 dark:border-slate-700 rounded-lg font-medium hover:bg-slate-50 dark:hover:bg-slate-800"
              >
                <Terminal className="w-3.5 h-3.5 text-slate-500" />
                <span>
                  {copiedApkCmd
                    ? L('কমান্ড কপি হয়েছে!', 'Command Copied!', 'कमांड कॉपी हो गया!', 'کمانڈ کاپی ہو گئی!')
                    : L(
                        'Node.js APK কমান্ড কপি',
                        'Copy Node.js APK Command',
                        'Node.js APK कमांड कॉपी',
                        'Node.js APK کمانڈ کاپی'
                      )}
                </span>
              </button>
            </div>
            <p className="text-[11px] text-slate-500">
              {L(
                'PWABuilder-এ গিয়ে উপরের কপি করা লিংকটি দিয়ে Start → Package for Stores → Android ক্লিক করলেই সরাসরি .apk ডাউনলোড হবে।',
                'Paste the copied URL into PWABuilder → Start → Package for Stores → Android to download a signed .apk immediately.',
                'PWABuilder में लिंक पेस्ट करें → Start → Package for Stores → Android चुनकर .apk डाउनलोड करें।',
                'PWABuilder میں لنک پیسٹ کریں → Start → Package for Stores → Android منتخب کر کے .apk ڈاؤن لوڈ کریں۔'
              )}
            </p>
          </div>
        </div>

        {/* 2. Windows Desktop EXE Kit & Instant Launcher Download */}
        <div className="p-4 rounded-2xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 space-y-3">
          <div className="flex items-start gap-3">
            <div className="w-10 h-10 rounded-xl bg-slate-900 dark:bg-slate-800 text-white flex items-center justify-center shrink-0">
              <Laptop className="w-5 h-5" />
            </div>
            <div className="space-y-1 min-w-0">
              <div className="font-bold text-sm text-slate-900 dark:text-white">
                {L(
                  '২. Windows ডেস্কটপ (.exe) ফাইল ও Node.js বিল্ড কিট ডাউনলোড',
                  '2. Windows Desktop (.exe) Node.js Kit & Instant Launcher',
                  '2. Windows डेस्कटॉप (.exe) Node.js किट व इंस्टेंट लॉन्चर',
                  '2. Windows ڈیسک ٹاپ (.exe) Node.js کٹ اور انسٹنٹ لانچر'
                )}
              </div>
              <p className="text-xs text-slate-600 dark:text-slate-400">
                {L(
                  'নিচের Node.js কিটটি ডাউনলোড করে আপনার পিসিতে ১ ক্লিকেই HishabDesk Setup .exe তৈরি করুন, অথবা সরাসরি Desktop Launcher নামিয়ে চালান।',
                  'Download the ready-to-compile Node.js Electron Kit (.zip) to build HishabDesk-Setup.exe on your PC, or download the instant Desktop Launcher.',
                  'PC पर HishabDesk-Setup.exe बनाने के लिए Node.js किट (.zip) या इंस्टेंट डेस्कटॉप लॉन्चर डाउनलोड करें।',
                  'PC پر HishabDesk-Setup.exe بنانے کے لیے Node.js کٹ (.zip) یا انسٹنٹ ڈیسک ٹاپ لانچر ڈاؤن لوڈ کریں۔'
                )}
              </p>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 text-xs">
            <button
              type="button"
              onClick={async () => {
                await downloadNodeDesktopExeKit(liveUrl);
                setKitDownloaded(true);
              }}
              className="min-h-[44px] inline-flex items-center justify-center gap-2 px-3.5 py-2.5 bg-slate-900 hover:bg-slate-800 dark:bg-blue-600 dark:hover:bg-blue-700 text-white font-semibold rounded-xl"
            >
              <FileArchive className="w-4 h-4 shrink-0" />
              <span>
                {L(
                  'Node.js EXE বিল্ড কিট (.zip)',
                  'Download Node.js EXE Kit (.zip)',
                  'Node.js EXE किट (.zip)',
                  'Node.js EXE کٹ (.zip)'
                )}
              </span>
            </button>
            <button
              type="button"
              onClick={() => downloadWindowsLauncherBat(liveUrl)}
              className="min-h-[44px] inline-flex items-center justify-center gap-2 px-3.5 py-2.5 border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 hover:bg-slate-100 dark:hover:bg-slate-800 text-slate-900 dark:text-white font-semibold rounded-xl"
            >
              <MonitorDown className="w-4 h-4 text-emerald-600 shrink-0" />
              <span>
                {L(
                  'ইনস্ট্যান্ট Windows অ্যাপ (.bat)',
                  'Instant Desktop Launcher (.bat)',
                  'इंस्टेंट डेस्कटॉप लॉन्चर (.bat)',
                  'انسٹنٹ ڈیسک ٹاپ لانچر (.bat)'
                )}
              </span>
            </button>
          </div>

          {kitDownloaded && (
            <div className="p-2.5 rounded-lg bg-emerald-50 dark:bg-emerald-950/30 border border-emerald-200 dark:border-emerald-900 text-[11px] text-emerald-800 dark:text-emerald-200 font-medium">
              {L(
                'ডাউনলোড হয়েছে! ZIP ফোল্ডার Extract করে BUILD-EXE.bat এ ডাবল ক্লিক করলেই output ফোল্ডারে .exe তৈরি হয়ে যাবে।',
                'Downloaded! Extract the ZIP and double-click BUILD-EXE.bat to build HishabDesk Setup.exe.',
                'डाउनलोड हो गया! ZIP Extract कर BUILD-EXE.bat पर डबल-क्लिक करें।',
                'ڈاؤن لوڈ ہو گیا! ZIP Extract کر کے BUILD-EXE.bat پر ڈبل کلک کریں۔'
              )}
            </div>
          )}

          {/* Exact Node.js Build Instructions */}
          <div className="p-3 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 space-y-1.5 text-[11px] text-slate-600 dark:text-slate-300">
            <div className="font-semibold text-slate-900 dark:text-white">
              {L(
                'Node.js দিয়ে .exe বানানোর ৩টি সহজ ধাপ:',
                'How to Build Desktop .exe with Node.js:',
                'Node.js से .exe बनाने के 3 आसान चरण:',
                'Node.js سے .exe بنانے کے 3 آسان مراحل:'
              )}
            </div>
            <div>
              {L(
                '1. পিসিতে Node.js ইনস্টল থাকা অবস্থায় উপরের ZIP ফাইলটি Extract করুন।',
                '1. Extract the downloaded ZIP on a Windows PC with Node.js installed.',
                '1. Node.js इंस्टॉल किए हुए Windows PC पर ZIP Extract करें।',
                '1. Node.js والے Windows PC پر ZIP Extract کریں۔'
              )}
            </div>
            <div>
              {L(
                '2. ফোল্ডারের ভেতরের BUILD-EXE.bat এ ডাবল-ক্লিক করুন অথবা টার্মিনালে লিখুন:',
                '2. Double-click BUILD-EXE.bat inside the folder, or run in CMD/PowerShell:',
                '2. BUILD-EXE.bat पर डबल-क्लिक करें या CMD/PowerShell में चलाएं:',
                '2. BUILD-EXE.bat پر ڈبل کلک کریں یا CMD/PowerShell میں چلائیں:'
              )}
            </div>
            <pre dir="ltr" className="p-2 rounded bg-slate-100 dark:bg-slate-950 font-mono text-[11px] text-slate-800 dark:text-slate-200 overflow-x-auto text-left">
              npm install &amp;&amp; npm run build:exe
            </pre>
            <div>
              {L(
                `3. ১-২ মিনিটের মধ্যেই output ফোল্ডারে HishabDesk-Setup-${APP_VERSION_SEMVER}.exe তৈরি হয়ে যাবে।`,
                `3. Your HishabDesk-Setup-${APP_VERSION_SEMVER}.exe & portable .exe will appear in the output/ folder.`,
                `3. 1–2 मिनट में output/ फ़ोल्डर में HishabDesk-Setup-${APP_VERSION_SEMVER}.exe बन जाएगा।`,
                `3. 1 سے 2 منٹ میں output/ فولڈر میں HishabDesk-Setup-${APP_VERSION_SEMVER}.exe تیار ہو جائے گا۔`
              )}
            </div>
          </div>
        </div>

        <div className="text-[11px] text-center text-slate-500 dark:text-slate-400">
          © {new Date().getFullYear()} Al Amin Hardware Academy · Software by RaheeliTbd · {APP_VERSION_LABEL}
        </div>
      </div>
    </div>
  );
}

interface PWAInstallButtonProps {
  lang: LangCode;
  variant?: 'compact' | 'full';
  isSuperAdmin?: boolean;
  onOpenCenter: () => void;
}

export function PWAInstallButton({
  lang,
  variant = 'compact',
  isSuperAdmin = false,
  onOpenCenter,
}: PWAInstallButtonProps) {
  const L = makeL(lang);
  const { isIOS } = usePWAInstall();
  const useDirectApkLink = !isSuperAdmin && !isIOS;

  if (variant === 'full') {
    if (useDirectApkLink) {
      return (
        <a
          href={DIRECT_APK_DOWNLOAD_URL}
          target="_blank"
          rel="noopener noreferrer"
          download="HishabDesk-Android.apk"
          className="w-full min-h-[44px] inline-flex items-center justify-center gap-2 px-4 py-2.5 bg-slate-900 hover:bg-slate-800 dark:bg-slate-800 dark:hover:bg-slate-700 text-white text-xs font-semibold rounded-xl transition-colors"
        >
          <Download className="w-4 h-4 text-blue-400 shrink-0" />
          <span>
            {L(
              'Android অ্যাপ (APK) ডাউনলোড',
              'Download Android APK',
              'Android APK डाउनलोड',
              'Android APK ڈاؤن لوڈ'
            )}
          </span>
        </a>
      );
    }

    return (
      <button
        type="button"
        onClick={onOpenCenter}
        className="w-full min-h-[44px] inline-flex items-center justify-center gap-2 px-4 py-2.5 bg-slate-900 hover:bg-slate-800 dark:bg-slate-800 dark:hover:bg-slate-700 text-white text-xs font-semibold rounded-xl transition-colors"
      >
        <Download className="w-4 h-4 text-blue-400 shrink-0" />
        <span>
          {isSuperAdmin
            ? L(
                'অ্যাপ বিল্ড ও ডাউনলোড (APK / EXE)',
                'App Builder & Downloads (APK / EXE)',
                'ऐप बिल्डर व डाउनलोड (APK / EXE)',
                'ایپ بلڈر اور ڈاؤن لوڈ (APK / EXE)'
              )
            : L(
                'Android অ্যাপ (APK) ডাউনলোড',
                'Download Android APK',
                'Android APK डाउनलोड',
                'Android APK ڈاؤن لوڈ'
              )}
        </span>
      </button>
    );
  }

  if (useDirectApkLink) {
    return (
      <a
        href={DIRECT_APK_DOWNLOAD_URL}
        target="_blank"
        rel="noopener noreferrer"
        download="HishabDesk-Android.apk"
        aria-label={L('APK ডাউনলোড', 'Download APK', 'APK डाउनलोड', 'APK ڈاؤن لوڈ')}
        title={L('APK ডাউনলোড', 'Download APK', 'APK डाउनलोड', 'APK ڈاؤن لوڈ')}
        className="min-h-[36px] min-w-[36px] inline-flex items-center justify-center gap-1.5 px-2 sm:px-3 py-1.5 text-xs font-semibold bg-blue-50 dark:bg-blue-950/50 text-blue-700 dark:text-blue-300 border border-blue-200 dark:border-blue-800 rounded-lg hover:bg-blue-100 dark:hover:bg-blue-900/50 whitespace-nowrap shrink-0"
      >
        <Download className="w-3.5 h-3.5 shrink-0" />
        <span className="hidden sm:inline">
          {L('APK ডাউনলোড', 'Download APK', 'APK डाउनलोड', 'APK')}
        </span>
      </a>
    );
  }

  return (
    <button
      type="button"
      onClick={onOpenCenter}
      aria-label={isSuperAdmin ? L('অ্যাপ সেন্টার', 'App Center', 'ऐप सेंटर', 'ایپ سینٹر') : L('APK ডাউনলোড', 'Download APK', 'APK डाउनलोड', 'APK ڈاؤن لوڈ')}
      title={isSuperAdmin ? L('অ্যাপ সেন্টার', 'App Center', 'ऐप सेंटर', 'ایپ سینٹر') : L('APK ডাউনলোড', 'Download APK', 'APK डाउनलोड', 'APK ڈاؤن لوڈ')}
      className="min-h-[36px] min-w-[36px] inline-flex items-center justify-center gap-1.5 px-2 sm:px-3 py-1.5 text-xs font-semibold bg-blue-50 dark:bg-blue-950/50 text-blue-700 dark:text-blue-300 border border-blue-200 dark:border-blue-800 rounded-lg hover:bg-blue-100 dark:hover:bg-blue-900/50 whitespace-nowrap shrink-0"
    >
      <Download className="w-3.5 h-3.5 shrink-0" />
      <span className="hidden sm:inline">
        {isSuperAdmin
          ? L('অ্যাপ / EXE', 'App / EXE', 'ऐप / EXE', 'ایپ / EXE')
          : L('APK ডাউনলোড', 'Download APK', 'APK डाउनलोड', 'APK')}
      </span>
    </button>
  );
}
