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
  Trash2,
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
import { makeL } from '../i18n';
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
}: BackupCenterModalProps) {
  const L = makeL(lang);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  // Google Drive State
  const [connected, setConnected] = useState<boolean>(Boolean(getGoogleAccessToken()));
  const [backups, setBackups] = useState<DriveBackupFile[]>([]);
  const [loadingList, setLoadingList] = useState(false);
  const [uploadingDrive, setUploadingDrive] = useState(false);
  const [busyFileId, setBusyFileId] = useState<string | null>(null);
  const [confirmMergeFile, setConfirmMergeFile] = useState<DriveBackupFile | null>(null);
  const [confirmDeleteFile, setConfirmDeleteFile] = useState<DriveBackupFile | null>(null);

  // Local / Fallback JSON State
  const [localBusy, setLocalBusy] = useState<'download' | 'merge' | 'sync' | null>(null);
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
      setErrorMsg(err instanceof Error ? err.message : 'Failed to load Google Drive backups');
    } finally {
      setLoadingList(false);
    }
  }, []);

  useEffect(() => {
    if (!open) return;
    setStatusMsg('');
    setErrorMsg('');
    setConfirmMergeFile(null);
    setConfirmDeleteFile(null);
    setCopiedJson(false);
    const token = getGoogleAccessToken();
    setConnected(Boolean(token));
    if (token) {
      void loadDriveList(token);
    }
  }, [open, loadDriveList]);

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
    if (raw.includes('popup-blocked')) {
      return L(
        'ব্রাউজার Google Drive পপ-আপ ব্লক করেছে। পপ-আপ Allow করে আবার চেষ্টা করুন।',
        'Browser blocked the Google Drive popup. Please allow popups and try again.',
        'ब्राउज़र ने Google Drive पॉप-अप ब्लॉक किया है। पॉप-अप अनुमति देकर पुनः प्रयास करें।',
        'براؤزر نے Google Drive پاپ اپ بلاک کر دیا ہے۔ پاپ اپ کی اجازت دے کر دوبارہ کوشش کریں۔'
      );
    }
    if (raw.includes('user-mismatch')) {
      return L(
        `অনুগ্রহ করে আপনার বর্তমান লগইন করা Gmail (${userEmail}) দিয়েই Google Drive অনুমোদন দিন।`,
        `Please select your signed-in Gmail (${userEmail}) in the Google Drive popup.`,
        `कृपया Google Drive पॉप-अप में अपना वर्तमान Gmail (${userEmail}) चुनें।`,
        `براہ کرم Google Drive پاپ اپ میں اپنا موجودہ Gmail (${userEmail}) منتخب کریں۔`
      );
    }
    if (raw.includes('access_denied') || raw.includes('verification')) {
      return L(
        `এই Gmail অ্যাকাউন্টটি (${userEmail}) এখনো Google Cloud Testing-এ অনুমোদিত নয়। নিচের "মাস্টার ব্যাকআপ (JSON)" ব্যবহার করুন অথবা Test User যোগ করুন।`,
        `This Gmail (${userEmail}) is blocked by Google Cloud OAuth Testing mode. Use "Master Backup (JSON)" below, or Publish App / add Test User in Google Cloud Console.`,
        `यह Gmail (${userEmail}) OAuth Testing मोड में है। नीचे "Master Backup (JSON)" उपयोग करें।`,
        `یہ Gmail (${userEmail}) OAuth Testing موڈ میں ہے۔ نیچے "Master Backup (JSON)" استعمال کریں۔`
      );
    }
    if (raw.includes('popup-closed-by-user') || raw.includes('cancelled-popup-request')) {
      return L(
        'Google Drive অনুমোদন সম্পন্ন হওয়ার আগেই পপ-আপ বন্ধ হয়েছে।',
        'Google Drive popup closed before authorization completed.',
        'अनुमति पूरी होने से पहले Google Drive पॉप-अप बंद हो गया।',
        'اجازت مکمل ہونے سے پہلے Google Drive پاپ اپ بند ہو گیا۔'
      );
    }
    return raw || L(fallbackBn, fallbackEn, fallbackHi, fallbackUr);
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
      setErrorMsg(err instanceof Error ? err.message : 'Download failed');
    } finally {
      setBusyFileId(null);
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
      setErrorMsg(err instanceof Error ? err.message : 'Delete failed');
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
      setErrorMsg(err instanceof Error ? err.message : 'Backup download failed');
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
        err instanceof Error
          ? err.message
          : L(
              'আগের ব্যাকআপ ফাইলের সাথে মার্জ করা যায়নি।',
              'Failed to merge with the selected backup file.',
              'चुनी गई बैकअप फ़ाइल से मर्ज विफल रहा।',
              'منتخب کردہ بیک اپ فائل کے ساتھ مرج نہیں ہو سکا۔'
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
      setErrorMsg(err instanceof Error ? err.message : 'Sync failed');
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

          {/* Local Master JSON & Merge Section */}
          <div className="p-3.5 rounded-xl border border-slate-200 dark:border-slate-800 flex flex-wrap items-center justify-between gap-2.5">
            <div className="text-[11px] text-slate-600 dark:text-slate-400">
              {L(
                'অথবা ডিভাইসে মাস্টার JSON ফাইল ডাউনলোড / আগের ফাইলের সাথে মার্জ করুন:',
                'Or export / merge locally as a Master JSON file:',
                'या डिवाइस में मास्टर JSON फ़ाइल डाउनलोड / मर्ज करें:',
                'یا ڈیوائس پر ماسٹر JSON فائل ڈاؤن لوڈ / مرج کریں:'
              )}
            </div>
            <input
              ref={fileInputRef}
              type="file"
              accept=".json,application/json"
              onChange={handleMergePreviousLocalFile}
              className="hidden"
            />
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={handleFreshLocalDownload}
                disabled={localBusy !== null || uploadingDrive}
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
                disabled={localBusy !== null || uploadingDrive}
                className="min-h-[38px] inline-flex items-center gap-1.5 px-3 py-1.5 bg-slate-900 dark:bg-slate-800 hover:bg-slate-800 text-white font-semibold rounded-lg disabled:opacity-50"
              >
                <FilePlus2 className="w-3.5 h-3.5" />
                <span>
                  {localBusy === 'merge'
                    ? '...'
                    : L('আগের JSON মার্জ', 'Merge JSON File', 'JSON फ़ाइल मर्ज', 'JSON فائل مرج')}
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
            <div className="p-4 rounded-xl bg-rose-50 dark:bg-rose-950/40 border border-rose-300 dark:border-rose-800 space-y-3">
              <div className="flex items-start gap-2.5 text-rose-800 dark:text-rose-200">
                <AlertTriangle className="w-4 h-4 text-rose-600 shrink-0 mt-0.5" />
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
                  className="px-3.5 py-1.5 bg-rose-600 hover:bg-rose-700 text-white rounded-lg font-semibold disabled:opacity-50"
                >
                  {busyFileId === confirmDeleteFile.id
                    ? '...'
                    : L('হ্যাঁ, মুছে ফেলুন', 'Confirm Delete', 'हटाएं', 'حذف کریں')}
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
                        onClick={() => handleDownloadDriveFile(f)}
                        disabled={busyFileId === f.id}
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
