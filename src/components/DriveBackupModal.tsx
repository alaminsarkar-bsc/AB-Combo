import {
  AlertTriangle,
  CheckCircle2,
  CloudUpload,
  Download,
  ExternalLink,
  HardDrive,
  RefreshCw,
  Trash2,
  X,
} from 'lucide-react';
import { useCallback, useEffect, useState } from 'react';
import {
  clearGoogleAccessToken,
  getGoogleAccessToken,
  requestGoogleDriveAccessToken,
} from '../firebase';
import {
  deleteDriveBackupFile,
  downloadDriveBackupFile,
  DriveAuthExpiredError,
  listDriveBackups,
  uploadShopBackupToDrive,
  type DriveBackupFile,
} from '../services/driveBackupService';
import { downloadFullShopBackupJson } from '../services/erpService';
import type { LangCode, StoreSettings } from '../types';

interface DriveBackupModalProps {
  open: boolean;
  onClose: () => void;
  lang: LangCode;
  orgId: string;
  userEmail: string;
  settings: StoreSettings;
}

function formatFileSize(sizeStr?: string): string {
  const bytes = Number(sizeStr || 0);
  if (!bytes) return '—';
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

export function DriveBackupModal({
  open,
  onClose,
  lang,
  orgId,
  userEmail,
  settings,
}: DriveBackupModalProps) {
  const [connected, setConnected] = useState<boolean>(Boolean(getGoogleAccessToken()));
  const [backups, setBackups] = useState<DriveBackupFile[]>([]);
  const [loadingList, setLoadingList] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [downloadingLocal, setDownloadingLocal] = useState(false);
  const [busyFileId, setBusyFileId] = useState<string | null>(null);
  const [confirmDeleteFile, setConfirmDeleteFile] = useState<DriveBackupFile | null>(null);
  const [statusMsg, setStatusMsg] = useState('');
  const [errorMsg, setErrorMsg] = useState('');

  const loadDriveList = useCallback(async (token: string) => {
    setLoadingList(true);
    setErrorMsg('');
    try {
      const files = await listDriveBackups(token);
      setBackups(files);
      setConnected(true);
    } catch (err) {
      if (err instanceof DriveAuthExpiredError) {
        setConnected(false);
        setBackups([]);
      }
      setErrorMsg(err instanceof Error ? err.message : 'Failed to load Google Drive backups');
    } finally {
      setLoadingList(false);
    }
  }, []);

  useEffect(() => {
    if (!open) return;
    setStatusMsg('');
    setErrorMsg('');
    setConfirmDeleteFile(null);
    const token = getGoogleAccessToken();
    setConnected(Boolean(token));
    if (token) {
      void loadDriveList(token);
    }
  }, [open, loadDriveList]);

  if (!open) return null;

  const ensureToken = async (forcePrompt = false): Promise<string> => {
    const token = await requestGoogleDriveAccessToken(forcePrompt);
    setConnected(true);
    return token;
  };

  const formatDriveError = (err: unknown, fallbackBn: string, fallbackEn: string): string => {
    const raw = err instanceof Error ? err.message : '';
    if (
      raw.includes('access_denied') ||
      raw.includes('verification') ||
      raw.includes('popup-closed-by-user') ||
      raw.includes('cancelled-popup-request')
    ) {
      return lang === 'bn'
        ? 'Google Drive অনুমোদন সম্পন্ন হয়নি বা এই Gmail অ্যাকাউন্টটি Google Cloud Testing তালিকায় নেই। Google Cloud Console (OAuth Audience)-এ Publish App অথবা Test User যোগ করুন, অথবা আপাতত নিচের "Download Local JSON" ব্যবহার করুন।'
        : 'Google Drive authorization was cancelled or blocked because the OAuth app is still in Testing mode for this Gmail. Publish the OAuth app (or add this email under Test Users) in Google Cloud Console, or use "Download Local JSON" anytime.';
    }
    return raw || (lang === 'bn' ? fallbackBn : fallbackEn);
  };

  const handleConnectDrive = async () => {
    setErrorMsg('');
    setStatusMsg('');
    try {
      const token = await ensureToken(true);
      await loadDriveList(token);
    } catch (err) {
      setErrorMsg(
        formatDriveError(
          err,
          'Google Drive সংযোগ অনুমোদন সম্পন্ন হয়নি।',
          'Google Drive permission was not granted.'
        )
      );
    }
  };

  const handleBackupNow = async () => {
    setUploading(true);
    setErrorMsg('');
    setStatusMsg('');
    try {
      let token = getGoogleAccessToken();
      if (!token) {
        token = await ensureToken(false);
      }

      const uploadAndRefresh = async (authToken: string) => {
        const { file, counts } = await uploadShopBackupToDrive({
          accessToken: authToken,
          orgId,
          settings,
        });
        setStatusMsg(
          lang === 'bn'
            ? `"${file.name}" আপনার Google Drive (HishabDesk Backups ফোল্ডার)-এ সেভ হয়েছে! (${counts.products} SKU, ${counts.dealers} ডিলার, ${counts.sales} মেমো)`
            : `Saved "${file.name}" to your Google Drive ("HishabDesk Backups" folder) with ${counts.products} SKUs, ${counts.dealers} dealers & ${counts.sales} memos.`
        );
        await loadDriveList(authToken);
      };

      try {
        await uploadAndRefresh(token);
      } catch (err) {
        if (err instanceof DriveAuthExpiredError) {
          const freshToken = await ensureToken(true);
          await uploadAndRefresh(freshToken);
        } else {
          throw err;
        }
      }
    } catch (err) {
      setErrorMsg(
        formatDriveError(
          err,
          'Google Drive-এ ব্যাকআপ আপলোড করা যায়নি।',
          'Failed to back up store data to Google Drive.'
        )
      );
    } finally {
      setUploading(false);
    }
  };

  const handleDownloadFile = async (file: DriveBackupFile) => {
    setBusyFileId(file.id);
    setErrorMsg('');
    try {
      const token = await ensureToken(false);
      await downloadDriveBackupFile(token, file.id, file.name);
    } catch (err) {
      if (err instanceof DriveAuthExpiredError) {
        clearGoogleAccessToken();
        setConnected(false);
      }
      setErrorMsg(err instanceof Error ? err.message : 'Download failed');
    } finally {
      setBusyFileId(null);
    }
  };

  const handleConfirmDelete = async () => {
    if (!confirmDeleteFile) return;
    const target = confirmDeleteFile;
    setBusyFileId(target.id);
    setErrorMsg('');
    try {
      const token = await ensureToken(false);
      await deleteDriveBackupFile(token, target.id);
      setConfirmDeleteFile(null);
      setStatusMsg(
        lang === 'bn'
          ? `"${target.name}" Google Drive থেকে মুছে ফেলা হয়েছে।`
          : `Deleted "${target.name}" from Google Drive.`
      );
      await loadDriveList(token);
    } catch (err) {
      if (err instanceof DriveAuthExpiredError) {
        clearGoogleAccessToken();
        setConnected(false);
      }
      setErrorMsg(err instanceof Error ? err.message : 'Delete failed');
    } finally {
      setBusyFileId(null);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 bg-slate-950/75 backdrop-blur-xs flex items-center justify-center p-4 overflow-y-auto"
      role="dialog"
      aria-modal="true"
      aria-label="Google Drive Cloud Backup"
    >
      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl w-full max-w-2xl overflow-hidden shadow-2xl my-6">
        {/* Header */}
        <div className="px-5 py-4 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between gap-3">
          <div className="flex items-center gap-3 min-w-0">
            <div className="w-10 h-10 rounded-xl bg-blue-600 text-white flex items-center justify-center shrink-0">
              <CloudUpload className="w-5 h-5" />
            </div>
            <div className="min-w-0">
              <h3 className="text-sm sm:text-base font-bold text-slate-900 dark:text-white truncate">
                {lang === 'bn'
                  ? 'লগইন করা Gmail / Google Drive ব্যাকআপ'
                  : 'Google Account Cloud Backup (Drive)'}
              </h3>
              <p className="text-[11px] font-mono text-slate-500 truncate">{userEmail}</p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="min-h-[38px] min-w-[38px] flex items-center justify-center rounded-xl hover:bg-slate-100 dark:hover:bg-slate-800"
            aria-label="Close"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-5 space-y-4 text-xs">
          {/* Action Summary Card */}
          <div className="p-4 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <div className="font-semibold text-slate-900 dark:text-white">
                  {lang === 'bn'
                    ? 'আপনার দোকানের সম্পূর্ণ ডাটা সরাসরি Google Drive-এ সংরক্ষণ করুন'
                    : 'Save a full snapshot of your store directly to your Google Drive'}
                </div>
                <p className="text-[11px] text-slate-500 mt-0.5">
                  {lang === 'bn'
                    ? 'প্রোডাক্ট, ডিলার খাতা, সাপ্লায়ার, মেমো, ক্যাশ ক্লোজিং ও সেটিংসসহ সবকিছু JSON ফাইলে সেভ হবে।'
                    : 'Includes products, dealers, memos, China shipments, suppliers, cash closings & store settings.'}
                </p>
              </div>
              <span className="text-[11px] font-mono font-semibold text-slate-600 dark:text-slate-300">
                {connected
                  ? lang === 'bn'
                    ? 'Drive সংযুক্ত'
                    : 'Drive Connected'
                  : lang === 'bn'
                  ? 'অনুমতি প্রয়োজন'
                  : 'Permission Needed'}
              </span>
            </div>

            <div className="flex flex-wrap items-center gap-2.5">
              <button
                type="button"
                onClick={handleBackupNow}
                disabled={uploading}
                className="min-h-[42px] inline-flex items-center gap-2 px-4 py-2 bg-blue-600 hover:bg-blue-700 disabled:opacity-50 text-white font-semibold rounded-xl whitespace-nowrap shrink-0"
              >
                <CloudUpload className="w-4 h-4" />
                <span>
                  {uploading
                    ? lang === 'bn'
                      ? 'ব্যাকআপ আপলোড হচ্ছে...'
                      : 'Backing up to Drive...'
                    : lang === 'bn'
                    ? 'এখনই Google Drive-এ ব্যাকআপ রাখুন'
                    : 'Back Up Now to Google Drive'}
                </span>
              </button>

              {!connected && (
                <button
                  type="button"
                  onClick={handleConnectDrive}
                  className="min-h-[42px] inline-flex items-center gap-2 px-4 py-2 border border-slate-300 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800 font-semibold rounded-xl whitespace-nowrap shrink-0"
                >
                  <HardDrive className="w-4 h-4 text-blue-600" />
                  <span>
                    {lang === 'bn' ? 'Google Drive সংযুক্ত করুন' : 'Connect Google Drive'}
                  </span>
                </button>
              )}

              <button
                type="button"
                onClick={async () => {
                  setDownloadingLocal(true);
                  try {
                    await downloadFullShopBackupJson(orgId, settings);
                  } finally {
                    setDownloadingLocal(false);
                  }
                }}
                disabled={downloadingLocal}
                className="min-h-[42px] inline-flex items-center gap-2 px-4 py-2 border border-slate-200 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800 font-medium rounded-xl whitespace-nowrap shrink-0"
              >
                <Download className="w-4 h-4" />
                <span>
                  {downloadingLocal
                    ? '...'
                    : lang === 'bn'
                    ? 'ডিভাইসে JSON ডাউনলোড'
                    : 'Download Local JSON'}
                </span>
              </button>
            </div>
          </div>

          {statusMsg && (
            <div className="p-3 rounded-xl bg-emerald-50 dark:bg-emerald-950/30 border border-emerald-200 dark:border-emerald-800 text-emerald-700 dark:text-emerald-300 flex items-start gap-2">
              <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5" />
              <span>{statusMsg}</span>
            </div>
          )}

          {errorMsg && (
            <div className="p-3 rounded-xl bg-red-50 dark:bg-red-950/30 border border-red-200 dark:border-red-900 text-red-700 dark:text-red-300 flex items-center justify-between gap-3">
              <span>{errorMsg}</span>
              <button
                type="button"
                onClick={handleConnectDrive}
                className="px-3 py-1 bg-red-600 hover:bg-red-700 text-white rounded-lg font-semibold shrink-0"
              >
                {lang === 'bn' ? 'আবার সংযুক্ত করুন' : 'Reconnect'}
              </button>
            </div>
          )}

          {/* Explicit Destructive Delete Confirmation Dialog */}
          {confirmDeleteFile && (
            <div className="p-4 rounded-xl bg-rose-50 dark:bg-rose-950/40 border border-rose-300 dark:border-rose-800 space-y-3">
              <div className="flex items-start gap-2.5 text-rose-800 dark:text-rose-200">
                <AlertTriangle className="w-4 h-4 text-rose-600 shrink-0 mt-0.5" />
                <div>
                  <div className="font-bold">
                    {lang === 'bn'
                      ? 'Google Drive থেকে ব্যাকআপ ফাইল মুছে ফেলবেন?'
                      : 'Delete backup file from Google Drive?'}
                  </div>
                  <p className="text-[11px] mt-0.5">
                    {lang === 'bn'
                      ? `"${confirmDeleteFile.name}" ফাইলটি আপনার Google Drive থেকে স্থায়ীভাবে মুছে ফেলা হবে। এটি আর ফিরিয়ে আনা যাবে না।`
                      : `Are you sure you want to delete "${confirmDeleteFile.name}" from your Google Drive? This action cannot be undone.`}
                  </p>
                </div>
              </div>
              <div className="flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setConfirmDeleteFile(null)}
                  className="px-3.5 py-1.5 border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 rounded-lg font-medium"
                >
                  {lang === 'bn' ? 'বাতিল' : 'Cancel'}
                </button>
                <button
                  type="button"
                  onClick={handleConfirmDelete}
                  disabled={busyFileId === confirmDeleteFile.id}
                  className="px-3.5 py-1.5 bg-rose-600 hover:bg-rose-700 text-white rounded-lg font-semibold disabled:opacity-50"
                >
                  {busyFileId === confirmDeleteFile.id
                    ? '...'
                    : lang === 'bn'
                    ? 'হ্যাঁ, মুছে ফেলুন'
                    : 'Confirm Delete'}
                </button>
              </div>
            </div>
          )}

          {/* Stored Backups List */}
          <div className="border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden">
            <div className="px-4 py-3 bg-slate-50 dark:bg-slate-950/60 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between">
              <span className="font-semibold text-slate-900 dark:text-white">
                {lang === 'bn'
                  ? `Google Drive-এ সংরক্ষিত ব্যাকআপসমূহ (${backups.length})`
                  : `Saved Google Drive Backups (${backups.length})`}
              </span>
              {connected && (
                <button
                  type="button"
                  onClick={() => {
                    const token = getGoogleAccessToken();
                    if (token) void loadDriveList(token);
                  }}
                  disabled={loadingList}
                  className="inline-flex items-center gap-1 text-blue-600 hover:underline font-medium"
                >
                  <RefreshCw className={`w-3.5 h-3.5 ${loadingList ? 'animate-spin' : ''}`} />
                  <span>{lang === 'bn' ? 'রিফ্রেশ' : 'Refresh List'}</span>
                </button>
              )}
            </div>

            {loadingList ? (
              <div className="p-6 space-y-2">
                <div className="h-9 bg-slate-100 dark:bg-slate-800 rounded-lg animate-pulse" />
                <div className="h-9 bg-slate-100 dark:bg-slate-800 rounded-lg animate-pulse" />
              </div>
            ) : !connected ? (
              <div className="p-6 text-center text-slate-500 space-y-2">
                <p>
                  {lang === 'bn'
                    ? 'আগের ব্যাকআপ তালিকা দেখতে বা নতুন ব্যাকআপ রাখতে "Google Drive সংযুক্ত করুন" বাটনে ক্লিক করুন।'
                    : 'Click "Connect Google Drive" or "Back Up Now" to authorize Google Drive access and view your backups.'}
                </p>
              </div>
            ) : backups.length === 0 ? (
              <div className="p-6 text-center text-slate-500">
                {lang === 'bn'
                  ? 'এখনো আপনার Google Drive-এ কোনো HishabDesk ব্যাকআপ পাওয়া যায়নি। ওপরের বাটনে ক্লিক করে প্রথম ব্যাকআপ সেভ করুন।'
                  : 'No HishabDesk backups found in your Google Drive yet. Click "Back Up Now" above to create your first snapshot.'}
              </div>
            ) : (
              <div className="divide-y divide-slate-100 dark:divide-slate-800 max-h-64 overflow-y-auto">
                {backups.map((f) => (
                  <div
                    key={f.id}
                    className="px-4 py-2.5 flex flex-wrap items-center justify-between gap-2 hover:bg-slate-50 dark:hover:bg-slate-800/40"
                  >
                    <div className="min-w-0">
                      <div className="font-mono font-semibold text-slate-900 dark:text-white truncate">
                        {f.name}
                      </div>
                      <div className="text-[11px] text-slate-500 font-mono tabular-nums">
                        {f.modifiedTime ? new Date(f.modifiedTime).toLocaleString('en-GB') : '—'}
                        {' · '}
                        {formatFileSize(f.size)}
                      </div>
                    </div>

                    <div className="flex items-center gap-1.5 shrink-0">
                      <button
                        type="button"
                        onClick={() => handleDownloadFile(f)}
                        disabled={busyFileId === f.id}
                        className="inline-flex items-center gap-1 px-2.5 py-1 border border-slate-200 dark:border-slate-700 rounded-lg hover:bg-slate-100 dark:hover:bg-slate-800 font-medium"
                      >
                        <Download className="w-3 h-3" />
                        <span>{lang === 'bn' ? 'ডাউনলোড' : 'Download'}</span>
                      </button>
                      {f.webViewLink && (
                        <a
                          href={f.webViewLink}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="p-1.5 border border-slate-200 dark:border-slate-700 rounded-lg hover:bg-slate-100 dark:hover:bg-slate-800 text-slate-600 dark:text-slate-300"
                          title="Open in Google Drive"
                        >
                          <ExternalLink className="w-3.5 h-3.5" />
                        </a>
                      )}
                      <button
                        type="button"
                        onClick={() => setConfirmDeleteFile(f)}
                        disabled={busyFileId === f.id}
                        className="p-1.5 text-rose-600 hover:bg-rose-50 dark:hover:bg-rose-950/40 rounded-lg"
                        title="Delete Backup"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
