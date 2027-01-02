import {
  CheckCircle2,
  Download,
  Laptop,
  RefreshCw,
  Smartphone,
  WifiOff,
  X,
} from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { APP_VERSION_LABEL, APP_VERSION_SEMVER } from '../config/appVersion';
import { useOnlineStatus } from '../hooks/usePWAInstall';
import { makeL } from '../i18n';
import type { LangCode } from '../types';
import {
  flushPendingOfflineWrites,
  subscribePendingOffline,
  type PendingOfflineItem,
} from '../utils/offlineSync';
import { HishabDeskLogo } from './HishabDeskLogo';

const GITHUB_REPO = 'alaminsarkar-bsc/AB-Combo';
export const DIRECT_APK_DOWNLOAD_URL = `https://github.com/${GITHUB_REPO}/releases/latest/download/HishabDesk-Android.apk`;
export const DIRECT_EXE_DOWNLOAD_URL = `https://github.com/${GITHUB_REPO}/releases/latest/download/HishabDesk-Setup-${APP_VERSION_SEMVER}.exe`;
const LATEST_RELEASE_API_URL = `https://api.github.com/repos/${GITHUB_REPO}/releases/latest`;

interface LatestAssetsState {
  apkUrl: string;
  apkSizeMb: string | null;
  exeUrl: string;
  exeName: string;
  exeSizeMb: string | null;
  versionTag: string | null;
}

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

async function fetchLatestReleaseAssets(): Promise<{
  apkUrl?: string;
  apkSizeMb?: string;
  exeUrl?: string;
  exeName?: string;
  exeSizeMb?: string;
  versionTag?: string;
} | null> {
  try {
    const res = await fetch(LATEST_RELEASE_API_URL, {
      headers: { Accept: 'application/vnd.github+json' },
      cache: 'no-store',
    });
    if (!res.ok) return null;
    const data = (await res.json()) as {
      tag_name?: string;
      assets?: Array<{ name?: string; size?: number; browser_download_url?: string }>;
    };
    const assets = Array.isArray(data.assets) ? data.assets : [];
    const apk = assets.find(
      (a) =>
        typeof a.name === 'string' &&
        a.name.toLowerCase().endsWith('.apk') &&
        typeof a.browser_download_url === 'string'
    );
    const exe = assets.find(
      (a) =>
        typeof a.name === 'string' &&
        a.name.toLowerCase().endsWith('.exe') &&
        typeof a.browser_download_url === 'string'
    );
    return {
      apkUrl: apk?.browser_download_url,
      apkSizeMb: typeof apk?.size === 'number' ? (apk.size / (1024 * 1024)).toFixed(1) : undefined,
      exeUrl: exe?.browser_download_url,
      exeName: exe?.name,
      exeSizeMb: typeof exe?.size === 'number' ? (exe.size / (1024 * 1024)).toFixed(1) : undefined,
      versionTag: typeof data.tag_name === 'string' ? data.tag_name : undefined,
    };
  } catch {
    return null;
  }
}

export async function triggerApkDownload(onUnavailable?: () => void): Promise<boolean> {
  const latest = await fetchLatestReleaseAssets();
  if (latest?.apkUrl) {
    startFileDownload(latest.apkUrl, 'HishabDesk-Android.apk');
    return true;
  }
  if (latest === null) {
    startFileDownload(DIRECT_APK_DOWNLOAD_URL, 'HishabDesk-Android.apk');
    return true;
  }
  onUnavailable?.();
  return false;
}

export async function triggerExeDownload(onUnavailable?: () => void): Promise<boolean> {
  const latest = await fetchLatestReleaseAssets();
  if (latest?.exeUrl) {
    startFileDownload(latest.exeUrl, latest.exeName || `HishabDesk-Setup-${APP_VERSION_SEMVER}.exe`);
    return true;
  }
  if (latest === null) {
    startFileDownload(DIRECT_EXE_DOWNLOAD_URL, `HishabDesk-Setup-${APP_VERSION_SEMVER}.exe`);
    return true;
  }
  onUnavailable?.();
  return false;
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
    if (wasOfflineRef.current || pendingItems.length > 0) {
      wasOfflineRef.current = false;
      if (pendingItems.length > 0) {
        let active = true;
        const countBefore = pendingItems.length;
        setSyncing(true);
        flushPendingOfflineWrites()
          .then(async (ok) => {
            if (!active) return;
            if (ok) {
              setJustSyncedCount(countBefore);
              setTimeout(() => setJustSyncedCount(0), 4000);
              if (onSyncRefresh) {
                await onSyncRefresh().catch(() => {});
              }
            }
          })
          .finally(() => {
            if (active) setSyncing(false);
          });
        return () => {
          active = false;
        };
      }
    }
  }, [isOnline, pendingItems.length, onSyncRefresh]);

  const handleManualSync = async () => {
    if (!isOnline || syncing) return;
    const countBefore = pendingItems.length;
    setSyncing(true);
    try {
      const ok = await flushPendingOfflineWrites();
      if (ok && countBefore > 0) {
        setJustSyncedCount(countBefore);
        setTimeout(() => setJustSyncedCount(0), 4000);
      }
      if (onSyncRefresh) {
        await onSyncRefresh().catch(() => {});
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
                `অফলাইন মোড · ${pendingItems.length}টি হিসাব কিউতে জমা আছে`,
                `Offline mode · ${pendingItems.length} pending item(s) queued`,
                `ऑफ़लाइन मोड · ${pendingItems.length} एंट्री कतार में`,
                `آف لائن موڈ · ${pendingItems.length} اندراج قطار میں`
              )
            : L(
                'অফলাইন মোড — নেট ফিরলেই অটো সিঙ্ক হবে',
                'Offline mode — auto-syncs when online',
                'ऑफ़लाइन मोड — नेट आने पर ऑटो सिंक',
                'آف لائن موڈ — نیٹ بحال ہونے پر آٹو سنک'
              )}
        </span>
      </div>
    );
  }

  if (pendingItems.length > 0 || syncing) {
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
}

/**
 * Clean, minimal App Download modal for ALL users.
 * Only exposes direct Android (.apk) and Windows (.exe) installer downloads —
 * zero source code links, kits, scripts, or repository pages.
 */
export function AppInstallModal({ open, onClose, lang }: AppInstallModalProps) {
  const L = makeL(lang);
  const [assets, setAssets] = useState<LatestAssetsState>({
    apkUrl: DIRECT_APK_DOWNLOAD_URL,
    apkSizeMb: null,
    exeUrl: DIRECT_EXE_DOWNLOAD_URL,
    exeName: `HishabDesk-Setup-${APP_VERSION_SEMVER}.exe`,
    exeSizeMb: null,
    versionTag: null,
  });
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    if (!open) return;
    let active = true;
    setLoading(true);
    void fetchLatestReleaseAssets()
      .then((latest) => {
        if (!active || !latest) return;
        setAssets((prev) => ({
          apkUrl: latest.apkUrl || prev.apkUrl,
          apkSizeMb: latest.apkSizeMb || prev.apkSizeMb,
          exeUrl: latest.exeUrl || prev.exeUrl,
          exeName: latest.exeName || prev.exeName,
          exeSizeMb: latest.exeSizeMb || prev.exeSizeMb,
          versionTag: latest.versionTag || prev.versionTag,
        }));
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [open]);

  if (!open) return null;

  const displayVersion = assets.versionTag || APP_VERSION_LABEL;

  return (
    <div
      className="no-print fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-slate-950/60 backdrop-blur-xs p-0 sm:p-4"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="w-full sm:max-w-md bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-t-3xl sm:rounded-2xl p-6 space-y-5 shadow-2xl">
        <div className="w-10 h-1.5 bg-slate-300 dark:bg-slate-700 rounded-full mx-auto -mt-2 sm:hidden" />

        <div className="flex items-start justify-between gap-3">
          <div className="flex items-center gap-3 min-w-0">
            <HishabDeskLogo size="md" />
            <div className="min-w-0">
              <div className="text-[11px] font-bold text-blue-600 dark:text-blue-400 uppercase tracking-wider">
                HishabDesk · {displayVersion}
              </div>
              <h3 className="text-lg font-bold text-slate-900 dark:text-white leading-snug">
                {L(
                  'অ্যাপ ডাউনলোড করুন',
                  'Download HishabDesk',
                  'HishabDesk डाउनलोड करें',
                  'HishabDesk ڈاؤن لوڈ کریں'
                )}
              </h3>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="min-h-[40px] min-w-[40px] flex items-center justify-center rounded-xl border border-slate-200 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800 text-slate-600 dark:text-slate-300"
            aria-label="Close"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <p className="text-xs text-slate-600 dark:text-slate-400 leading-relaxed">
          {L(
            'আপনার ডিভাইস অনুযায়ী নিচ থেকে সরাসরি অফিসিয়াল অ্যাপ ডাউনলোড করে ইনস্টল করুন।',
            'Choose your device below to download the official HishabDesk installer directly.',
            'अपने डिवाइस के अनुसार नीचे से ऑफ़िशियल ऐप डाउनलोड करके इंस्टॉल करें।',
            'اپنے ڈیوائس کے مطابق نیچے سے آفیشل ایپ ڈاؤن لوڈ اور انسٹال کریں۔'
          )}
        </p>

        <div className="space-y-3">
          <a
            href={assets.apkUrl}
            download="HishabDesk-Android.apk"
            rel="noopener noreferrer"
            className="w-full min-h-[56px] flex items-center justify-between gap-3 px-4 py-3 bg-blue-600 hover:bg-blue-700 active:scale-[0.99] text-white rounded-xl transition-all"
          >
            <div className="flex items-center gap-3 min-w-0">
              <div className="w-9 h-9 rounded-lg bg-white/15 flex items-center justify-center shrink-0">
                <Smartphone className="w-5 h-5" />
              </div>
              <div className="text-start min-w-0">
                <div className="text-sm font-bold leading-tight">
                  {L('Android অ্যাপ (.apk)', 'Android App (.apk)', 'Android ऐप (.apk)', 'Android ایپ (.apk)')}
                </div>
                <div className="text-[11px] text-blue-100 leading-tight mt-0.5">
                  {loading
                    ? L('ভার্সন যাচাই হচ্ছে...', 'Checking latest...', 'जांच हो रही है...', 'چیک ہو رہا ہے...')
                    : assets.apkSizeMb
                    ? `${displayVersion} · ${assets.apkSizeMb} MB`
                    : `${displayVersion} · HishabDesk-Android.apk`}
                </div>
              </div>
            </div>
            <Download className="w-5 h-5 shrink-0" />
          </a>

          <a
            href={assets.exeUrl}
            download={assets.exeName}
            rel="noopener noreferrer"
            className="w-full min-h-[56px] flex items-center justify-between gap-3 px-4 py-3 bg-slate-900 hover:bg-slate-800 dark:bg-slate-800 dark:hover:bg-slate-700 active:scale-[0.99] text-white rounded-xl transition-all"
          >
            <div className="flex items-center gap-3 min-w-0">
              <div className="w-9 h-9 rounded-lg bg-white/10 flex items-center justify-center shrink-0">
                <Laptop className="w-5 h-5" />
              </div>
              <div className="text-start min-w-0">
                <div className="text-sm font-bold leading-tight">
                  {L('Windows সফটওয়্যার (.exe)', 'Windows Desktop (.exe)', 'Windows डेस्कटॉप (.exe)', 'Windows ڈیسک ٹاپ (.exe)')}
                </div>
                <div className="text-[11px] text-slate-300 leading-tight mt-0.5">
                  {loading
                    ? L('ভার্সন যাচাই হচ্ছে...', 'Checking latest...', 'जांच हो रही है...', 'چیک ہو رہا ہے...')
                    : assets.exeSizeMb
                    ? `${displayVersion} · ${assets.exeSizeMb} MB`
                    : `${displayVersion} · Windows 10/11 (64-bit)`}
                </div>
              </div>
            </div>
            <Download className="w-5 h-5 shrink-0" />
          </a>
        </div>

        <div className="text-[11px] text-center text-slate-500 dark:text-slate-400">
          © {new Date().getFullYear()} RaheeliTbd · Al Amin Hardware Academy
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
  const L = makeL(lang);

  if (variant === 'full') {
    return (
      <button
        type="button"
        onClick={onOpenCenter}
        className="w-full min-h-[44px] inline-flex items-center justify-center gap-2 px-4 py-2.5 bg-slate-900 hover:bg-slate-800 dark:bg-slate-800 dark:hover:bg-slate-700 text-white text-xs font-semibold rounded-xl transition-colors"
      >
        <Download className="w-4 h-4 text-blue-400 shrink-0" />
        <span>
          {L(
            'অ্যাপ ডাউনলোড (APK / EXE)',
            'Download App (APK / EXE)',
            'ऐप डाउनलोड (APK / EXE)',
            'ایپ ڈاؤن لوڈ (APK / EXE)'
          )}
        </span>
      </button>
    );
  }

  return (
    <button
      type="button"
      onClick={onOpenCenter}
      aria-label={L('অ্যাপ ডাউনলোড (APK / EXE)', 'Download App (APK / EXE)', 'ऐप डाउनलोड (APK / EXE)', 'ایپ ڈاؤن لوڈ (APK / EXE)')}
      title={L('অ্যাপ ডাউনলোড (APK / EXE)', 'Download App (APK / EXE)', 'ऐप डाउनलोड (APK / EXE)', 'ایپ ڈاؤن لوڈ (APK / EXE)')}
      className="min-h-[36px] min-w-[36px] inline-flex items-center justify-center gap-1.5 px-2 sm:px-3 py-1.5 text-xs font-semibold bg-blue-50 dark:bg-blue-950/50 text-blue-700 dark:text-blue-300 border border-blue-200 dark:border-blue-800 rounded-lg hover:bg-blue-100 dark:hover:bg-blue-900/50 whitespace-nowrap shrink-0"
    >
      <Download className="w-3.5 h-3.5 shrink-0" />
      <span className="hidden sm:inline">
        {L('APK / EXE', 'APK / EXE', 'APK / EXE', 'APK / EXE')}
      </span>
    </button>
  );
}
