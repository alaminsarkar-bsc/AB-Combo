import {
  AlertTriangle,
  Check,
  CheckCircle2,
  CloudUpload,
  Copy,
  Download,
  ExternalLink,
  FilePlus2,
  HardDrive,
  RefreshCw,
  RotateCcw,
  Trash2,
  Upload,
  X,
} from 'lucide-react';
import { useCallback, useEffect, useRef, useState } from 'react';
import {
  clearGoogleAccessToken,
  getGoogleAccessToken,
  requestGoogleDriveAccessToken,
} from '../firebase';
import {
  deleteDriveBackupFile,
  downloadDriveBackupFile,
  DriveAuthExpiredError,
  fetchDriveBackupContent,
  findExistingShopBackup,
  listDriveBackups,
  uploadShopBackupToDrive,
  type DriveBackupFile,
} from '../services/driveBackupService';
import {
  downloadFullShopBackupJson,
  mergeAndDownloadShopBackupJson,
  type BackupFallbackSnapshot,
} from '../services/erpService';
import {
  inspectBackupPayload,
  restoreShopBackupToFirestore,
  type BackupPreviewInfo,
  type RestoreProgress,
} from '../services/restoreService';
import { makeL } from '../i18n';
import {
  formatLastBackupTime,
  getDailyBackupEnabled,
  getLastDriveBackupAt,
  markDriveBackupDone,
  setDailyBackupEnabled,
} from '../utils/dailyAutoBackup';
import { formatUserError } from '../utils/friendlyError';
import type { LangCode, StoreSettings } from '../types';

interface BackupCenterModalProps {
  open: boolean;
  onClose: () => void;
  lang: LangCode;
  orgId: string;
  userEmail: string;
  settings: StoreSettings;
  onRefreshSync: () => Promise<void>;
  fallbackSnapshot?: BackupFallbackSnapshot;
  onBackupDone?: () => void;
}

interface ReadyBackupDownload {
  filename: string;
  jsonString: string;
  blobUrl: string;
}

function formatFileSize(sizeStr?: string): string {
  const bytes = Number(sizeStr || 0);
  if (!bytes) return '—';
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

export function BackupCenterModal({
  open,
  onClose,
  lang,
  orgId,
  userEmail,
  settings,
  onRefreshSync,
  fallbackSnapshot,
  onBackupDone,
}: BackupCenterModalProps) {
  const L = makeL(lang);
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const restoreFileInputRef = useRef<HTMLInputElement | null>(null);

  // Google Drive State
  const [connected, setConnected] = useState<boolean>(Boolean(getGoogleAccessToken()));
  const [dailyEnabled, setDailyEnabled] = useState<boolean>(() => getDailyBackupEnabled(orgId));
  const [lastBackupAt, setLastBackupAt] = useState<string | null>(() => getLastDriveBackupAt(orgId));
  const [backups, setBackups] = useState<DriveBackupFile[]>([]);
  const [loadingList, setLoadingList] = useState(false);
  const [uploadingDrive, setUploadingDrive] = useState(false);
  const [busyFileId, setBusyFileId] = useState<string | null>(null);
  const [confirmMergeFile, setConfirmMergeFile] = useState<DriveBackupFile | null>(null);
  const [confirmDeleteFile, setConfirmDeleteFile] = useState<DriveBackupFile | null>(null);

  // Restore State (Google Drive or Local JSON)
  const [pendingRestore, setPendingRestore] = useState<{
    source: 'drive' | 'local';
    fileName: string;
    preview: BackupPreviewInfo;
    data: Record<string, unknown>;
  } | null>(null);
  const [restoreSettingsToo, setRestoreSettingsToo] = useState(false);
  const [restoring, setRestoring] = useState(false);
  const [restoreProgress, setRestoreProgress] = useState<RestoreProgress | null>(null);

  // Local / Fallback JSON State
  const [localBusy, setLocalBusy] = useState<'download' | 'merge' | 'sync' | 'restore' | null>(null);
  const [copiedJson, setCopiedJson] = useState(false);
  const [readyFile, setReadyFile] = useState<ReadyBackupDownload | null>(null);

  // Feedback State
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
      setErrorMsg(
        formatUserError(
          err,
          lang,
          L('ক্লাউড ব্যাকআপ তালিকা লোড করা যায়নি।', 'Failed to load cloud backups.', 'क्लाउड बैकअप सूची लोड नहीं हो सकी।', 'کلاؤڈ بیک اپ فہرست لوڈ نہیں ہو سکی۔')
        )
      );
    } finally {
      setLoadingList(false);
    }
  }, [lang]);

  useEffect(() => {
    if (!open) return;
    setStatusMsg('');
    setErrorMsg('');
    setConfirmMergeFile(null);
    setConfirmDeleteFile(null);
    setPendingRestore(null);
    setRestoreSettingsToo(false);
    setRestoreProgress(null);
    setCopiedJson(false);
    setDailyEnabled(getDailyBackupEnabled(orgId));
    setLastBackupAt(getLastDriveBackupAt(orgId));
    const token = getGoogleAccessToken();
    setConnected(Boolean(token));
    if (token) {
      void loadDriveList(token);
    }
  }, [open, orgId, loadDriveList]);

  useEffect(() => {
    return () => {
      if (readyFile?.blobUrl) {
        URL.revokeObjectURL(readyFile.blobUrl);
      }
    };
  }, [readyFile]);

  if (!open) return null;

  const setPreparedDownload = (filename: string, jsonString: string) => {
    const blob = new Blob([jsonString], { type: 'application/json;charset=utf-8' });
    const blobUrl = URL.createObjectURL(blob);
    setReadyFile({ filename, jsonString, blobUrl });
  };

  const ensureToken = async (forcePrompt = false): Promise<string> => {
    const token = await requestGoogleDriveAccessToken(forcePrompt);
    setConnected(true);
    return token;
  };

  const formatDriveError = (err: unknown, fallbackBn: string, fallbackEn: string, fallbackHi?: string, fallbackUr?: string): string => {
    const raw = err instanceof Error ? err.message : '';
    if (raw.includes('user-mismatch')) {
      return L(
        `অনুগ্রহ করে আপনার বর্তমান লগইন করা Gmail (${userEmail}) দিয়েই ড্রাইভ অনুমোদন দিন।`,
        `Please select your signed-in Gmail (${userEmail}) in the verification window.`,
        `कृपया सत्यापन विंडो में अपना वर्तमान Gmail (${userEmail}) चुनें।`,
        `براہ کرم تصدیق ونڈو میں اپنا موجودہ Gmail (${userEmail}) منتخب کریں۔`
      );
    }
    return formatUserError(err, lang, L(fallbackBn, fallbackEn, fallbackHi, fallbackUr));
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

  const executeDriveUpload = async (authToken: string, existingFileId?: string) => {
    const result = await uploadShopBackupToDrive({
      accessToken: authToken,
      orgId,
      settings,
      existingFileId,
      fallback: fallbackSnapshot,
    });
    const { file, counts, merged, addedRecords, updatedRecords, mergeCount } = result;
    if (merged) {
      setStatusMsg(
        L(
          `আগের Drive ব্যাকআপ "${file.name}"-এর সাথে মার্জ সম্পন্ন! (নতুন ${addedRecords}টি যোগ, ${updatedRecords}টি আপডেট · মোট ${counts.products} SKU, ${counts.dealers} ডিলার, ${counts.sales} মেমো · মার্জ #${mergeCount})`,
          `Merged into "${file.name}" (+${addedRecords} new, ${updatedRecords} updated · Total: ${counts.products} SKUs, ${counts.dealers} dealers, ${counts.sales} memos · Merge #${mergeCount}).`,
          `"${file.name}" में मर्ज पूरा (+${addedRecords} नए, ${updatedRecords} अपडेट · कुल: ${counts.products} SKU, ${counts.dealers} डीलर, ${counts.sales} मेमो)।`,
          `"${file.name}" میں مرج مکمل (+${addedRecords} نئے، ${updatedRecords} اپ ڈیٹ · کل: ${counts.products} SKU، ${counts.dealers} ڈیلر، ${counts.sales} میمو)۔`
        )
      );
    } else {
      setStatusMsg(
        L(
          `প্রথম মাস্টার ব্যাকআপ "${file.name}" আপনার Google Drive ("HishabDesk Backups" ফোল্ডার)-এ সেভ হয়েছে! (${counts.products} SKU, ${counts.dealers} ডিলার, ${counts.sales} মেমো)`,
          `Saved master backup "${file.name}" in your Google Drive ("HishabDesk Backups" folder) with ${counts.products} SKUs, ${counts.dealers} dealers & ${counts.sales} memos.`,
          `मास्टर बैकअप "${file.name}" आपके Google Drive में सेव हो गया (${counts.products} SKU, ${counts.dealers} डीलर, ${counts.sales} मेमो)।`,
          `ماسٹر بیک اپ "${file.name}" آپ کے Google Drive میں محفوظ ہو گیا (${counts.products} SKU، ${counts.dealers} ڈیلر، ${counts.sales} میمو)۔`
        )
      );
    }
    const iso = markDriveBackupDone(orgId);
    setLastBackupAt(iso);
    onBackupDone?.();
    await loadDriveList(authToken);
  };

  const handleDriveBackupClick = async () => {
    setUploadingDrive(true);
    setErrorMsg('');
    setStatusMsg('');
    setConfirmMergeFile(null);
    try {
      let token = getGoogleAccessToken();
      if (!token) {
        token = await ensureToken(false);
      }

      let existingFile: DriveBackupFile | null = null;
      try {
        existingFile = await findExistingShopBackup(token, orgId);
      } catch (err) {
        if (err instanceof DriveAuthExpiredError) {
          token = await ensureToken(true);
          existingFile = await findExistingShopBackup(token, orgId);
        } else {
          throw err;
        }
      }

      if (existingFile) {
        setConfirmMergeFile(existingFile);
        return;
      }

      try {
        await executeDriveUpload(token);
      } catch (err) {
        if (err instanceof DriveAuthExpiredError) {
          const freshToken = await ensureToken(true);
          await executeDriveUpload(freshToken);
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
      setUploadingDrive(false);
    }
  };

  const handleConfirmDriveMerge = async () => {
    if (!confirmMergeFile) return;
    const targetFileId = confirmMergeFile.id;
    setUploadingDrive(true);
    setErrorMsg('');
    setStatusMsg('');
    try {
      let token = getGoogleAccessToken();
      if (!token) {
        token = await ensureToken(false);
      }
      try {
        await executeDriveUpload(token, targetFileId);
      } catch (err) {
        if (err instanceof DriveAuthExpiredError) {
          const freshToken = await ensureToken(true);
          await executeDriveUpload(freshToken, targetFileId);
        } else {
          throw err;
        }
      }
      setConfirmMergeFile(null);
    } catch (err) {
      setErrorMsg(
        formatDriveError(
          err,
          'আগের Drive ব্যাকআপের সাথে মার্জ করা যায়নি।',
          'Failed to merge with existing Google Drive backup.'
        )
      );
    } finally {
      setUploadingDrive(false);
    }
  };

  const handleDownloadDriveFile = async (file: DriveBackupFile) => {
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
      setErrorMsg(
        formatUserError(
          err,
          lang,
          L('ডাউনলোড করা যায়নি।', 'Download failed.', 'डाउनलोड विफल रहा।', 'ڈاؤن لوڈ ناکام رہا۔')
        )
      );
    } finally {
      setBusyFileId(null);
    }
  };

  const handlePrepareDriveRestore = async (file: DriveBackupFile) => {
    setBusyFileId(file.id);
    setErrorMsg('');
    setStatusMsg('');
    setConfirmMergeFile(null);
    setConfirmDeleteFile(null);
    try {
      let token = getGoogleAccessToken();
      if (!token) {
        token = await ensureToken(false);
      }
      let data: Record<string, unknown>;
      try {
        data = await fetchDriveBackupContent(token, file.id);
      } catch (err) {
        if (err instanceof DriveAuthExpiredError) {
          token = await ensureToken(true);
          data = await fetchDriveBackupContent(token, file.id);
        } else {
          throw err;
        }
      }
      const preview = inspectBackupPayload(data);
      setRestoreSettingsToo(false);
      setPendingRestore({
        source: 'drive',
        fileName: file.name,
        preview,
        data,
      });
    } catch (err) {
      if (err instanceof DriveAuthExpiredError) {
        clearGoogleAccessToken();
        setConnected(false);
      }
      setErrorMsg(
        formatDriveError(
          err,
          'Google Drive ব্যাকআপ ফাইলটি পড়া যায়নি।',
          'Could not read the selected Google Drive backup file.'
        )
      );
    } finally {
      setBusyFileId(null);
    }
  };

  const handleSelectLocalRestoreFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    setLocalBusy('restore');
    setErrorMsg('');
    setStatusMsg('');
    setConfirmMergeFile(null);
    setConfirmDeleteFile(null);
    try {
      const text = await file.text();
      const parsed = JSON.parse(text) as unknown;
      if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
        throw new Error('Selected file is not a valid HishabDesk JSON backup.');
      }
      const data = parsed as Record<string, unknown>;
      const preview = inspectBackupPayload(data);
      setRestoreSettingsToo(false);
      setPendingRestore({
        source: 'local',
        fileName: file.name,
        preview,
        data,
      });
    } catch (err) {
      setErrorMsg(
        formatUserError(
          err,
          lang,
          L(
            'নির্বাচিত JSON ব্যাকআপ ফাইলটি সঠিক নয়।',
            'Selected file is not a valid HishabDesk backup JSON.',
            'चुनी गई फ़ाइल मान्य HishabDesk बैकअप नहीं है।',
            'منتخب فائل درست HishabDesk بیک اپ نہیں ہے۔'
          )
        )
      );
    } finally {
      setLocalBusy(null);
    }
  };

  const handleExecuteRestore = async () => {
    if (!pendingRestore || restoring) return;
    setRestoring(true);
    setErrorMsg('');
    setStatusMsg('');
    setRestoreProgress({ collectionName: '', processed: 0, total: pendingRestore.preview.totalRecords });
    try {
      const result = await restoreShopBackupToFirestore({
        orgId,
        backupData: pendingRestore.data,
        restoreSettings: restoreSettingsToo,
        onProgress: (prog) => setRestoreProgress(prog),
      });
      await onRefreshSync().catch(() => {});
      const sourceName = pendingRestore.fileName;
      setPendingRestore(null);
      setRestoreProgress(null);
      const partialNote =
        result.failedCollections.length > 0
          ? L(
              ` (কিছু রেকর্ড স্কিপ: ${result.skippedCount})`,
              ` (${result.skippedCount} skipped)`,
              ` (${result.skippedCount} स्किप)`,
              ` (${result.skippedCount} سکپ)`
            )
          : '';
      setStatusMsg(
        L(
          `"${sourceName}" থেকে রিস্টোর সম্পন্ন! নতুন ${result.createdCount}টি যোগ ও ${result.updatedCount}টি আপডেট হয়েছে${result.settingsRestored ? ' (সেটিংস সহ)' : ''}${partialNote}।`,
          `Restored from "${sourceName}"! Added ${result.createdCount} & updated ${result.updatedCount} record(s)${result.settingsRestored ? ' (including settings)' : ''}${partialNote}.`,
          `"${sourceName}" से रीस्टोर पूरा! ${result.createdCount} नए और ${result.updatedCount} अपडेट हुए${partialNote}।`,
          `"${sourceName}" سے بحالی مکمل! ${result.createdCount} نئے اور ${result.updatedCount} اپ ڈیٹ ہوئے${partialNote}۔`
        )
      );
    } catch (err) {
      setErrorMsg(
        formatUserError(
          err,
          lang,
          L(
            'ব্যাকআপ রিস্টোর করা যায়নি। ইন্টারনেট চেক করে আবার চেষ্টা করুন।',
            'Backup restore failed. Please check your connection and try again.',
            'बैकअप रीस्टोर विफल रहा।',
            'بیک اپ بحال نہیں ہو سکا۔'
          )
        )
      );
    } finally {
      setRestoring(false);
    }
  };

  const handleConfirmDriveDelete = async () => {
    if (!confirmDeleteFile) return;
    const target = confirmDeleteFile;
    setBusyFileId(target.id);
    setErrorMsg('');
    try {
      const token = await ensureToken(false);
      await deleteDriveBackupFile(token, target.id);
      setConfirmDeleteFile(null);
      setStatusMsg(
        L(
          `"${target.name}" Google Drive থেকে মুছে ফেলা হয়েছে।`,
          `Deleted "${target.name}" from Google Drive.`,
          `Google Drive से "${target.name}" हटा दिया गया।`,
          `Google Drive سے "${target.name}" حذف کر دیا گیا۔`
        )
      );
      await loadDriveList(token);
    } catch (err) {
      if (err instanceof DriveAuthExpiredError) {
        clearGoogleAccessToken();
        setConnected(false);
      }
      setErrorMsg(
        formatUserError(
          err,
          lang,
          L('ফাইল মুছে ফেলা যায়নি।', 'Delete failed.', 'फ़ाइल नहीं हटाई जा सकी।', 'فائل حذف نہیں ہو سکی۔')
        )
      );
    } finally {
      setBusyFileId(null);
    }
  };

  const handleFreshLocalDownload = async () => {
    setLocalBusy('download');
    setStatusMsg('');
    setErrorMsg('');
    setCopiedJson(false);
    try {
      const { filename, counts, jsonString } = await downloadFullShopBackupJson(
        orgId,
        settings,
        fallbackSnapshot
      );
      setPreparedDownload(filename, jsonString);
      setStatusMsg(
        L(
          `মাস্টার ব্যাকআপ "${filename}" তৈরি ও ডাউনলোড হয়েছে (${counts.products} SKU, ${counts.dealers} ডিলার, ${counts.sales} মেমো)।`,
          `Master backup "${filename}" downloaded (${counts.products} SKUs, ${counts.dealers} dealers, ${counts.sales} memos).`,
          `मास्टर बैकअप "${filename}" डाउनलोड हुआ (${counts.products} SKU, ${counts.dealers} डीलर, ${counts.sales} मेमो)।`,
          `ماسٹر بیک اپ "${filename}" ڈاؤن لوڈ ہو گیا (${counts.products} SKU، ${counts.dealers} ڈیلر، ${counts.sales} میمو)۔`
        )
      );
    } catch (err) {
      setErrorMsg(
        formatUserError(
          err,
          lang,
          L('ব্যাকআপ ডাউনলোড করা যায়নি।', 'Backup download failed.', 'बैकअप डाउनलोड नहीं हो सका।', 'بیک اپ ڈاؤن لوڈ نہیں ہو سکا۔')
        )
      );
    } finally {
      setLocalBusy(null);
    }
  };

  const handleMergePreviousLocalFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;

    setLocalBusy('merge');
    setStatusMsg('');
    setErrorMsg('');
    setCopiedJson(false);
    try {
      const res = await mergeAndDownloadShopBackupJson({
        orgId,
        settings,
        previousFile: file,
        fallback: fallbackSnapshot,
      });
      setPreparedDownload(res.filename, res.jsonString);
      setStatusMsg(
        L(
          `আগের ফাইল "${file.name}"-এর সাথে মার্জ সম্পন্ন! (নতুন ${res.addedRecords}টি যোগ, ${res.updatedRecords}টি আপডেট · মোট ${res.counts.products} SKU, ${res.counts.dealers} ডিলার, ${res.counts.sales} মেমো)`,
          `Merged with "${file.name}" (+${res.addedRecords} new, ${res.updatedRecords} updated · Total: ${res.counts.products} SKUs, ${res.counts.dealers} dealers, ${res.counts.sales} memos).`,
          `"${file.name}" के साथ मर्ज पूरा (+${res.addedRecords} नए, ${res.updatedRecords} अपडेट)।`,
          `"${file.name}" کے ساتھ مرج مکمل (+${res.addedRecords} نئے، ${res.updatedRecords} اپ ڈیٹ)۔`
        )
      );
    } catch (err) {
      setErrorMsg(
        formatUserError(
          err,
          lang,
          L(
            'আগের ব্যাকআপ ফাইলের সাথে মার্জ করা যায়নি।',
            'Failed to merge with the selected backup file.',
            'चुनी गई बैकअप फ़ाइल से मर्ज विफल रहा।',
            'منتخب کردہ بیک اپ فائل کے ساتھ مرج نہیں ہو سکا۔'
          )
        )
      );
    } finally {
      setLocalBusy(null);
    }
  };

  const handleCopyJson = async () => {
    if (!readyFile) return;
    try {
      await navigator.clipboard.writeText(readyFile.jsonString);
      setCopiedJson(true);
      window.setTimeout(() => setCopiedJson(false), 2000);
    } catch {
      setErrorMsg(
        L(
          'ক্লিপবোর্ডে কপি করা যায়নি। নিচের ফাইল সেভ লিংক ব্যবহার করুন।',
          'Could not copy to clipboard. Use the Save File link below.',
          'क्लिपबोर्ड पर कॉपी नहीं हो सका। नीचे Save File लिंक उपयोग करें।',
          'کلپ بورڈ پر کاپی نہیں ہو سکا۔ نیچے Save File لنک استعمال کریں۔'
        )
      );
    }
  };

  const handleSyncNow = async () => {
    setLocalBusy('sync');
    setStatusMsg('');
    setErrorMsg('');
    try {
      await onRefreshSync();
      setStatusMsg(
        L(
          `আপনার লগইন করা Gmail (${userEmail})-এর ক্লাউড ডাটাবেজের সাথে সব হিসাব সিঙ্ক হয়েছে।`,
          `Synced latest store data with your cloud account (${userEmail}).`,
          `आपके क्लाउड खाते (${userEmail}) के साथ डेटा सिंक हो गया।`,
          `آپ کے کلاؤڈ اکاؤنٹ (${userEmail}) کے ساتھ ڈیٹا سنک ہو گیا۔`
        )
      );
    } catch (err) {
      setErrorMsg(
        formatUserError(
          err,
          lang,
          L('সিঙ্ক করা যায়নি।', 'Sync failed.', 'सिंक विफल रहा।', 'سنک ناکام رہا۔')
        )
      );
    } finally {
      setLocalBusy(null);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 bg-slate-950/75 backdrop-blur-xs flex items-center justify-center p-4 overflow-y-auto"
      role="dialog"
      aria-modal="true"
      aria-label="Google Drive & Cloud Backup Center"
    >
      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl w-full max-w-2xl overflow-hidden shadow-2xl my-6">
        <div className="px-5 py-4 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between gap-3">
          <div className="flex items-center gap-3 min-w-0">
            <div className="w-10 h-10 rounded-xl bg-blue-600 text-white flex items-center justify-center shrink-0">
              <CloudUpload className="w-5 h-5" />
            </div>
            <div className="min-w-0">
              <h3 className="text-sm sm:text-base font-bold text-slate-900 dark:text-white truncate">
                {L(
                  'Google Drive ও মাস্টার ডাটা ব্যাকআপ',
                  'Google Drive & Master Backup',
                  'Google Drive व मास्टर डेटा बैकअप',
                  'Google Drive اور ماسٹر ڈیٹا بیک اپ'
                )}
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
          {/* Google Drive Master Merge Section */}
          <div className="p-4 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <div className="font-semibold text-slate-900 dark:text-white">
                  {L(
                    'Google Drive-এ এক ফাইলে মার্জ করে ব্যাকআপ রাখুন',
                    'Merge & Save Master Backup in Google Drive',
                    'Google Drive में एक फ़ाइल में मर्ज कर बैकअप रखें',
                    'Google Drive میں ایک فائل میں مرج کر کے بیک اپ محفوظ کریں'
                  )}
                </div>
                <p className="text-[11px] text-slate-500 mt-0.5">
                  {L(
                    'নতুন ফাইল তৈরি না করে আপনার লগইন করা Gmail-এর Drive-এ আগের ব্যাকআপের সাথে নতুন ডাটা মার্জ করে সেভ হবে।',
                    'Automatically merges new & updated store data into one master backup file inside your Google Drive.',
                    'नई फ़ाइल बनाए बिना Google Drive में पुराने बैकअप के साथ नया डेटा मर्ज होता है।',
                    'نئی فائل بنائے بغیر آپ کے Google Drive میں پرانے بیک اپ کے ساتھ نیا ڈیٹا مرج ہوتا ہے۔'
                  )}
                </p>
              </div>
              <span className="text-[11px] font-mono font-semibold text-slate-600 dark:text-slate-300">
                {connected
                  ? L('Drive সংযুক্ত', 'Drive Connected', 'Drive जुड़ा है', 'Drive منسلک')
                  : L('অনুমতি প্রয়োজন', 'Permission Needed', 'अनुमति आवश्यक', 'اجازت درکار')}
              </span>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-2 p-2.5 rounded-lg bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800">
              <div className="min-w-0">
                <div className="text-[11px] font-semibold text-slate-800 dark:text-slate-100">
                  {L(
                    'দৈনিক অটো ব্যাকআপ রিমাইন্ডার',
                    'Daily Auto-Backup Check',
                    'दैनिक ऑटो-बैकअप जांच',
                    'روزانہ آٹو بیک اپ چیک'
                  )}
                </div>
                <div className="text-[10px] text-slate-500 dark:text-slate-400 mt-0.5">
                  {L('সর্বশেষ Drive ব্যাকআপ:', 'Last Drive backup:', 'अंतिम Drive बैकअप:', 'آخری Drive بیک اپ:')}{' '}
                  <span className="font-medium text-slate-700 dark:text-slate-300">
                    {formatLastBackupTime(lastBackupAt, lang)}
                  </span>
                </div>
              </div>
              <button
                type="button"
                role="switch"
                aria-checked={dailyEnabled}
                onClick={() => {
                  const next = !dailyEnabled;
                  setDailyEnabled(next);
                  setDailyBackupEnabled(orgId, next);
                  onBackupDone?.();
                }}
                className={`relative inline-flex h-6 w-11 shrink-0 items-center rounded-full transition-colors ${
                  dailyEnabled ? 'bg-blue-600' : 'bg-slate-300 dark:bg-slate-700'
                }`}
              >
                <span
                  className={`inline-block h-4 w-4 transform rounded-full bg-white transition-transform ${
                    dailyEnabled ? 'translate-x-6' : 'translate-x-1'
                  }`}
                />
              </button>
            </div>

            <div className="flex flex-wrap items-center gap-2.5">
              <button
                type="button"
                onClick={handleDriveBackupClick}
                disabled={uploadingDrive || localBusy !== null}
                className="min-h-[42px] inline-flex items-center gap-2 px-4 py-2 bg-blue-600 hover:bg-blue-700 disabled:opacity-50 text-white font-semibold rounded-xl whitespace-nowrap shrink-0"
              >
                <CloudUpload className="w-4 h-4" />
                <span>
                  {uploadingDrive
                    ? L('Drive-এ মার্জ হচ্ছে...', 'Merging to Drive...', 'Drive में मर्ज हो रहा है...', 'Drive میں مرج ہو رہا ہے...')
                    : L('Google Drive-এ মার্জ ও ব্যাকআপ', 'Backup & Merge to Google Drive', 'Google Drive में बैकअप व मर्ज', 'Google Drive میں بیک اپ اور مرج')}
                </span>
              </button>

              {!connected && (
                <button
                  type="button"
                  onClick={handleConnectDrive}
                  disabled={uploadingDrive}
                  className="min-h-[42px] inline-flex items-center gap-2 px-4 py-2 border border-slate-300 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800 font-semibold rounded-xl whitespace-nowrap shrink-0"
                >
                  <HardDrive className="w-4 h-4 text-blue-600" />
                  <span>
                    {L('Google Drive সংযুক্ত করুন', 'Connect Google Drive', 'Google Drive जोड़ें', 'Google Drive منسلک کریں')}
                  </span>
                </button>
              )}

              <button
                type="button"
                onClick={handleSyncNow}
                disabled={localBusy !== null}
                className="min-h-[42px] inline-flex items-center gap-1.5 px-3.5 py-2 border border-slate-200 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800 font-medium rounded-xl"
              >
                <RefreshCw className={`w-3.5 h-3.5 ${localBusy === 'sync' ? 'animate-spin' : ''}`} />
                <span>{L('ডাটা সিঙ্ক', 'Cloud Sync', 'डेटा सिंक', 'ڈیٹا سنک')}</span>
              </button>
            </div>
          </div>

          {/* Local Master JSON, Merge & Restore Section */}
          <div className="p-3.5 rounded-xl border border-slate-200 dark:border-slate-800 flex flex-wrap items-center justify-between gap-2.5">
            <div className="text-[11px] text-slate-600 dark:text-slate-400">
              {L(
                'অথবা ডিভাইসে মাস্টার JSON ফাইল ডাউনলোড, মার্জ বা রিস্টোর করুন:',
                'Or export, merge, or restore from a local JSON backup:',
                'या डिवाइस में JSON बैकअप डाउनलोड, मर्ज या रीस्टोर करें:',
                'یا ڈیوائس پر JSON بیک اپ ڈاؤن لوڈ، مرج یا بحال کریں:'
              )}
            </div>
            <input
              ref={fileInputRef}
              type="file"
              accept=".json,application/json"
              onChange={handleMergePreviousLocalFile}
              className="hidden"
            />
            <input
              ref={restoreFileInputRef}
              type="file"
              accept=".json,application/json"
              onChange={handleSelectLocalRestoreFile}
              className="hidden"
            />
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={handleFreshLocalDownload}
                disabled={localBusy !== null || uploadingDrive || restoring}
                className="min-h-[38px] inline-flex items-center gap-1.5 px-3 py-1.5 border border-slate-200 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800 font-semibold rounded-lg disabled:opacity-50"
              >
                <Download className="w-3.5 h-3.5" />
                <span>
                  {localBusy === 'download'
                    ? '...'
                    : L('মাস্টার JSON ডাউনলোড', 'Download JSON', 'JSON डाउनलोड', 'JSON ڈاؤن لوڈ')}
                </span>
              </button>
              <button
                type="button"
                onClick={() => fileInputRef.current?.click()}
                disabled={localBusy !== null || uploadingDrive || restoring}
                className="min-h-[38px] inline-flex items-center gap-1.5 px-3 py-1.5 bg-slate-900 dark:bg-slate-800 hover:bg-slate-800 text-white font-semibold rounded-lg disabled:opacity-50"
              >
                <FilePlus2 className="w-3.5 h-3.5" />
                <span>
                  {localBusy === 'merge'
                    ? '...'
                    : L('আগের JSON মার্জ', 'Merge JSON File', 'JSON फ़ाइल मर्ज', 'JSON فائل مرج')}
                </span>
              </button>
              <button
                type="button"
                onClick={() => restoreFileInputRef.current?.click()}
                disabled={localBusy !== null || uploadingDrive || restoring}
                className="min-h-[38px] inline-flex items-center gap-1.5 px-3 py-1.5 bg-emerald-600 hover:bg-emerald-700 text-white font-semibold rounded-lg disabled:opacity-50"
              >
                <Upload className="w-3.5 h-3.5" />
                <span>
                  {localBusy === 'restore'
                    ? '...'
                    : L('JSON থেকে রিস্টোর', 'Restore JSON', 'JSON रीस्टोर', 'JSON بحال کریں')}
                </span>
              </button>
            </div>
          </div>

          {statusMsg && (
            <div className="p-3 rounded-xl bg-emerald-50 dark:bg-emerald-950/30 border border-emerald-200 dark:border-emerald-800 text-emerald-700 dark:text-emerald-300 space-y-2.5">
              <div className="flex items-start gap-2">
                <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5" />
                <span>{statusMsg}</span>
              </div>
              {readyFile && (
                <div className="flex flex-wrap items-center gap-2 pt-1 border-t border-emerald-200/70 dark:border-emerald-800/70">
                  <a
                    href={readyFile.blobUrl}
                    download={readyFile.filename}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 bg-emerald-600 hover:bg-emerald-700 text-white rounded-lg font-semibold"
                  >
                    <Download className="w-3.5 h-3.5" />
                    <span>
                      {L('ফাইল সেভ করুন', 'Save File', 'फ़ाइल सेव करें', 'فائل محفوظ کریں')} ({readyFile.filename})
                    </span>
                  </a>
                  <button
                    type="button"
                    onClick={handleCopyJson}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 bg-white dark:bg-slate-900 border border-emerald-300 dark:border-emerald-700 text-emerald-800 dark:text-emerald-200 rounded-lg font-semibold"
                  >
                    {copiedJson ? (
                      <Check className="w-3.5 h-3.5" />
                    ) : (
                      <Copy className="w-3.5 h-3.5" />
                    )}
                    <span>
                      {copiedJson
                        ? L('কপি হয়েছে!', 'Copied!', 'कॉपी हो गया!', 'کاپی ہو گیا!')
                        : L('JSON কপি করুন', 'Copy JSON', 'JSON कॉपी करें', 'JSON کاپی کریں')}
                    </span>
                  </button>
                </div>
              )}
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
                {L('পুনরায় চেষ্টা', 'Retry', 'पुनः प्रयास', 'دوبارہ کوشش')}
              </button>
            </div>
          )}

          {/* Explicit Confirmation Before Merging/Updating Existing Drive Backup */}
          {confirmMergeFile && (
            <div className="p-4 rounded-xl bg-amber-50 dark:bg-amber-950/40 border border-amber-300 dark:border-amber-800 space-y-3">
              <div className="flex items-start gap-2.5 text-amber-900 dark:text-amber-200">
                <CloudUpload className="w-4 h-4 text-amber-600 shrink-0 mt-0.5" />
                <div>
                  <div className="font-bold">
                    {L(
                      'আগের Drive ব্যাকআপ ফাইলের সাথে মার্জ করে আপডেট করবেন?',
                      'Merge and update your existing Google Drive backup file?',
                      'मौजूदा Google Drive बैकअप फ़ाइल के साथ मर्ज करें?',
                      'موجودہ Google Drive بیک اپ فائل کے ساتھ مرج کریں؟'
                    )}
                  </div>
                  <p className="text-[11px] mt-0.5 leading-relaxed">
                    {L(
                      `আপনার Drive-এ আগের ব্যাকআপ ফাইল "${confirmMergeFile.name}" পাওয়া গেছে। নতুন ফাইল না বানিয়ে আগের সব ডাটা সুরক্ষিত রেখে বর্তমান দোকানের নতুন ডাটা এই ফাইলের সাথে মার্জ করে আপডেট করা হবে।`,
                      `Existing backup "${confirmMergeFile.name}" was found in your Drive. Confirm to preserve previous records and merge the latest store data into this same file.`,
                      `Drive में "${confirmMergeFile.name}" मिला। पुराना डेटा सुरक्षित रखते हुए नया डेटा इसी फ़ाइल में मर्ज किया जाएगा।`,
                      `Drive میں "${confirmMergeFile.name}" موجود ہے۔ پرانا ڈیٹا محفوظ رکھتے ہوئے نیا ڈیٹا اسی فائل میں مرج کیا جائے گا۔`
                    )}
                  </p>
                </div>
              </div>
              <div className="flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setConfirmMergeFile(null)}
                  disabled={uploadingDrive}
                  className="px-3.5 py-1.5 border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 rounded-lg font-medium"
                >
                  {L('বাতিল', 'Cancel', 'रद्द करें', 'منسوخ')}
                </button>
                <button
                  type="button"
                  onClick={handleConfirmDriveMerge}
                  disabled={uploadingDrive}
                  className="px-3.5 py-1.5 bg-blue-600 hover:bg-blue-700 text-white rounded-lg font-semibold disabled:opacity-50"
                >
                  {uploadingDrive
                    ? L('মার্জ হচ্ছে...', 'Merging...', 'मर्ज हो रहा है...', 'مرج ہو رہا ہے...')
                    : L('হ্যাঁ, মার্জ করে আপডেট করুন', 'Confirm Merge & Update', 'मर्ज व अपडेट करें', 'مرج اور اپ ڈیٹ کریں')}
                </button>
              </div>
            </div>
          )}

          {/* Explicit Destructive Delete Confirmation Dialog */}
          {confirmDeleteFile && (
            <div className="p-4 rounded-xl bg-red-50 dark:bg-red-950/40 border border-red-300 dark:border-red-800 space-y-3">
              <div className="flex items-start gap-2.5 text-red-800 dark:text-red-200">
                <AlertTriangle className="w-4 h-4 text-red-600 shrink-0 mt-0.5" />
                <div>
                  <div className="font-bold">
                    {L(
                      'Google Drive থেকে ব্যাকআপ ফাইল মুছে ফেলবেন?',
                      'Delete backup file from Google Drive?',
                      'Google Drive से बैकअप फ़ाइल हटाएं?',
                      'Google Drive سے بیک اپ فائل حذف کریں؟'
                    )}
                  </div>
                  <p className="text-[11px] mt-0.5">
                    {L(
                      `"${confirmDeleteFile.name}" ফাইলটি আপনার Google Drive থেকে স্থায়ীভাবে মুছে ফেলা হবে। এটি আর ফিরিয়ে আনা যাবে না।`,
                      `Are you sure you want to delete "${confirmDeleteFile.name}" from your Google Drive? This action cannot be undone.`,
                      `क्या आप वाकई Google Drive से "${confirmDeleteFile.name}" स्थायी रूप से हटाना चाहते हैं?`,
                      `کیا آپ واقعی Google Drive سے "${confirmDeleteFile.name}" مستقل طور پر حذف کرنا چاہتے ہیں؟`
                    )}
                  </p>
                </div>
              </div>
              <div className="flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setConfirmDeleteFile(null)}
                  className="px-3.5 py-1.5 border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 rounded-lg font-medium"
                >
                  {L('বাতিল', 'Cancel', 'रद्द करें', 'منسوخ')}
                </button>
                <button
                  type="button"
                  onClick={handleConfirmDriveDelete}
                  disabled={busyFileId === confirmDeleteFile.id}
                  className="px-3.5 py-1.5 bg-red-600 hover:bg-red-700 text-white rounded-lg font-semibold disabled:opacity-50"
                >
                  {busyFileId === confirmDeleteFile.id
                    ? '...'
                    : L('হ্যাঁ, মুছে ফেলুন', 'Confirm Delete', 'हटाएं', 'حذف کریں')}
                </button>
              </div>
            </div>
          )}

          {/* Explicit Safe Restore Preview & Progress Card */}
          {pendingRestore && (
            <div className="p-4 rounded-xl bg-emerald-50 dark:bg-emerald-950/35 border border-emerald-300 dark:border-emerald-800 space-y-3">
              <div className="flex items-start gap-2.5 text-emerald-950 dark:text-emerald-100">
                <RotateCcw className="w-4 h-4 text-emerald-600 shrink-0 mt-0.5" />
                <div className="min-w-0 flex-1 space-y-1.5">
                  <div className="font-bold">
                    {L(
                      'ব্যাকআপ থেকে ডাটা রিস্টোর নিশ্চিত করুন (Safe Merge)',
                      'Confirm Backup Restore (Safe Merge)',
                      'बैकअप रीस्टोर की पुष्टि करें (Safe Merge)',
                      'بیک اپ بحالی کی تصدیق کریں (Safe Merge)'
                    )}
                  </div>
                  <div className="text-[11px] font-mono text-emerald-800 dark:text-emerald-200 break-all">
                    {pendingRestore.source === 'drive' ? 'Google Drive: ' : 'File: '}
                    {pendingRestore.fileName}
                    {pendingRestore.preview.exportedAt
                      ? ` · ${new Date(pendingRestore.preview.exportedAt).toLocaleString('en-GB')}`
                      : ''}
                  </div>
                  <div className="grid grid-cols-2 sm:grid-cols-4 gap-1.5 pt-1 text-[11px]">
                    <div className="rounded-lg bg-white/80 dark:bg-slate-900/70 border border-emerald-200/80 dark:border-emerald-900 px-2.5 py-1.5">
                      <span className="text-slate-500 block">{L('মোট রেকর্ড', 'Total', 'कुल', 'کل')}</span>
                      <span className="font-bold font-mono text-slate-900 dark:text-white">
                        {pendingRestore.preview.totalRecords}
                      </span>
                    </div>
                    <div className="rounded-lg bg-white/80 dark:bg-slate-900/70 border border-emerald-200/80 dark:border-emerald-900 px-2.5 py-1.5">
                      <span className="text-slate-500 block">{L('পণ্য (SKU)', 'Products', 'उत्पाद', 'مصنوعات')}</span>
                      <span className="font-bold font-mono text-slate-900 dark:text-white">
                        {pendingRestore.preview.counts.products || 0}
                      </span>
                    </div>
                    <div className="rounded-lg bg-white/80 dark:bg-slate-900/70 border border-emerald-200/80 dark:border-emerald-900 px-2.5 py-1.5">
                      <span className="text-slate-500 block">{L('বিক্রয় মেমো', 'Sales', 'बिक्री', 'فروخت')}</span>
                      <span className="font-bold font-mono text-slate-900 dark:text-white">
                        {pendingRestore.preview.counts.sales || 0}
                      </span>
                    </div>
                    <div className="rounded-lg bg-white/80 dark:bg-slate-900/70 border border-emerald-200/80 dark:border-emerald-900 px-2.5 py-1.5">
                      <span className="text-slate-500 block">{L('ডিলার/কাস্টমার', 'Dealers', 'डीलर', 'ڈیلرز')}</span>
                      <span className="font-bold font-mono text-slate-900 dark:text-white">
                        {pendingRestore.preview.counts.dealers || 0}
                      </span>
                    </div>
                  </div>
                  <p className="text-[11px] text-emerald-800 dark:text-emerald-200 leading-relaxed pt-0.5">
                    {L(
                      'নিরাপদ মার্জ মোড: আপনার বর্তমান নতুন কোনো ডাটা মুছে যাবে না—শুধু ব্যাকআপের রেকর্ডগুলো ফিরিয়ে আনা বা আপডেট করা হবে।',
                      'Safe Merge Mode: Existing newer records will NOT be deleted—backup records will be safely added or updated.',
                      'सुरक्षित मर्ज मोड: आपका नया डेटा नहीं मिटेगा, केवल बैकअप रिकॉर्ड वापस आएंगे।',
                      'محفوظ مرج موڈ: موجودہ نیا ڈیٹا حذف نہیں ہوگا، صرف بیک اپ ریکارڈز واپس آئیں گے۔'
                    )}
                  </p>
                  {pendingRestore.preview.hasSettings && (
                    <label className="inline-flex items-center gap-2 pt-1 cursor-pointer text-[11px] font-medium text-emerald-900 dark:text-emerald-100">
                      <input
                        type="checkbox"
                        checked={restoreSettingsToo}
                        disabled={restoring}
                        onChange={(e) => setRestoreSettingsToo(e.target.checked)}
                        className="rounded border-emerald-400 text-emerald-600 focus:ring-emerald-500"
                      />
                      <span>
                        {L(
                          'ব্যাকআপ থেকে দোকানের সেটিংসও রিস্টোর করুন (দোকানের নাম/মেমো ফরম্যাট)',
                          'Also restore store settings (shop name, invoice format, etc.)',
                          'दुकान की सेटिंग्स भी रीस्टोर करें',
                          'دکان کی سیٹنگز بھی بحال کریں'
                        )}
                      </span>
                    </label>
                  )}
                  {restoring && restoreProgress && (
                    <div className="pt-2 space-y-1">
                      <div className="flex justify-between text-[11px] font-mono text-emerald-800 dark:text-emerald-200">
                        <span>{restoreProgress.collectionName || L('প্রস্তুত হচ্ছে...', 'Preparing...')}</span>
                        <span>
                          {restoreProgress.processed}/{restoreProgress.total}
                        </span>
                      </div>
                      <div className="h-2 w-full rounded-full bg-emerald-200/70 dark:bg-emerald-900 overflow-hidden">
                        <div
                          className="h-full bg-emerald-600 transition-all duration-200"
                          style={{
                            width: `${
                              restoreProgress.total > 0
                                ? Math.min(100, Math.round((restoreProgress.processed / restoreProgress.total) * 100))
                                : 10
                            }%`,
                          }}
                        />
                      </div>
                    </div>
                  )}
                </div>
              </div>
              <div className="flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => {
                    setPendingRestore(null);
                    setRestoreProgress(null);
                  }}
                  disabled={restoring}
                  className="px-3.5 py-1.5 border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 rounded-lg font-medium disabled:opacity-50"
                >
                  {L('বাতিল', 'Cancel', 'रद्द करें', 'منسوخ')}
                </button>
                <button
                  type="button"
                  onClick={handleExecuteRestore}
                  disabled={restoring}
                  className="inline-flex items-center gap-1.5 px-4 py-1.5 bg-emerald-600 hover:bg-emerald-700 text-white rounded-lg font-semibold disabled:opacity-50"
                >
                  <RotateCcw className={`w-3.5 h-3.5 ${restoring ? 'animate-spin' : ''}`} />
                  <span>
                    {restoring
                      ? L('রিস্টোর হচ্ছে...', 'Restoring...', 'रीस्टोर हो रहा है...', 'بحال ہو رہا ہے...')
                      : L('হ্যাঁ, এখনই রিস্টোর করুন', 'Restore Now', 'अभी रीस्टोर करें', 'ابھی بحال کریں')}
                  </span>
                </button>
              </div>
            </div>
          )}

          {/* Stored Google Drive Backups List */}
          <div className="border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden">
            <div className="px-4 py-3 bg-slate-50 dark:bg-slate-950/60 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between">
              <span className="font-semibold text-slate-900 dark:text-white">
                {L(
                  `Google Drive-এ সংরক্ষিত ব্যাকআপ (${backups.length})`,
                  `Saved Google Drive Backups (${backups.length})`,
                  `Google Drive में सहेजे बैकअप (${backups.length})`,
                  `Google Drive میں محفوظ بیک اپ (${backups.length})`
                )}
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
                  <span>{L('রিফ্রেশ', 'Refresh List', 'रिफ्रेश', 'ریفریش')}</span>
                </button>
              )}
            </div>

            {loadingList ? (
              <div className="p-6 space-y-2">
                <div className="h-9 bg-slate-100 dark:bg-slate-800 rounded-lg animate-pulse" />
                <div className="h-9 bg-slate-100 dark:bg-slate-800 rounded-lg animate-pulse" />
              </div>
            ) : !connected ? (
              <div className="p-5 text-center text-slate-500">
                {L(
                  'Google Drive-এ সংরক্ষিত ফাইল দেখতে বা নতুন ব্যাকআপ মার্জ করতে "Google Drive সংযুক্ত করুন" বাটনে ক্লিক করুন।',
                  'Click "Connect Google Drive" or "Backup & Merge to Google Drive" to access your Drive backups.',
                  'बैकअप देखने के लिए "Google Drive जोड़ें" पर क्लिक करें।',
                  'بیک اپ دیکھنے کے لیے "Google Drive منسلک کریں" پر کلک کریں۔'
                )}
              </div>
            ) : backups.length === 0 ? (
              <div className="p-5 text-center text-slate-500">
                {L(
                  'এখনো আপনার Google Drive-এ কোনো HishabDesk ব্যাকআপ নেই। উপরের বাটনে ক্লিক করে প্রথম মাস্টার ব্যাকআপ তৈরি করুন।',
                  'No HishabDesk backups found in your Google Drive yet. Click above to create your master backup.',
                  'अभी कोई HishabDesk बैकअप नहीं है। ऊपर से पहला बैकअप बनाएं।',
                  'ابھی کوئی HishabDesk بیک اپ موجود نہیں۔ اوپر سے پہلا بیک اپ بنائیں۔'
                )}
              </div>
            ) : (
              <div className="divide-y divide-slate-100 dark:divide-slate-800 max-h-52 overflow-y-auto">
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
                        onClick={() => handlePrepareDriveRestore(f)}
                        disabled={busyFileId === f.id || restoring}
                        className="inline-flex items-center gap-1 px-2.5 py-1 bg-emerald-600 hover:bg-emerald-700 text-white rounded-lg font-semibold disabled:opacity-50"
                        title={L('এই ব্যাকআপ থেকে রিস্টোর করুন', 'Restore from this backup')}
                      >
                        <RotateCcw className="w-3 h-3" />
                        <span>{L('রিস্টোর', 'Restore', 'रीस्टोर', 'بحال')}</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => handleDownloadDriveFile(f)}
                        disabled={busyFileId === f.id || restoring}
                        className="inline-flex items-center gap-1 px-2.5 py-1 border border-slate-200 dark:border-slate-700 rounded-lg hover:bg-slate-100 dark:hover:bg-slate-800 font-medium"
                      >
                        <Download className="w-3 h-3" />
                        <span>{L('ডাউনলোড', 'Download', 'डाउनलोड', 'ڈاؤن لوڈ')}</span>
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
                        className="p-1.5 text-red-600 hover:bg-red-50 dark:hover:bg-red-950/40 rounded-lg"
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
