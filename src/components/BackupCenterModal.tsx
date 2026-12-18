import {
  Check,
  CheckCircle2,
  CloudCheck,
  Copy,
  Download,
  FilePlus2,
  RefreshCw,
  ShieldCheck,
  X,
} from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import {
  downloadFullShopBackupJson,
  mergeAndDownloadShopBackupJson,
  type BackupFallbackSnapshot,
} from '../services/erpService';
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
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const [busy, setBusy] = useState<'download' | 'merge' | 'sync' | null>(null);
  const [statusMsg, setStatusMsg] = useState('');
  const [errorMsg, setErrorMsg] = useState('');
  const [copiedJson, setCopiedJson] = useState(false);
  const [readyFile, setReadyFile] = useState<ReadyBackupDownload | null>(null);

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

  const handleFreshDownload = async () => {
    setBusy('download');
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
        lang === 'bn'
          ? `মাস্টার ব্যাকআপ "${filename}" তৈরি ও ডাউনলোড হয়েছে (${counts.products} SKU, ${counts.dealers} ডিলার, ${counts.sales} মেমো)।`
          : `Master backup "${filename}" is ready & downloaded (${counts.products} SKUs, ${counts.dealers} dealers, ${counts.sales} memos).`
      );
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Backup download failed');
    } finally {
      setBusy(null);
    }
  };

  const handleMergePreviousFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;

    setBusy('merge');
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
        lang === 'bn'
          ? `আগের ফাইল "${file.name}"-এর সাথে মার্জ সম্পন্ন! (নতুন ${res.addedRecords}টি যোগ, ${res.updatedRecords}টি আপডেট · মোট ${res.counts.products} SKU, ${res.counts.dealers} ডিলার, ${res.counts.sales} মেমো · মার্জ #${res.mergeCount})`
          : `Merged with "${file.name}" (+${res.addedRecords} new, ${res.updatedRecords} updated · Total: ${res.counts.products} SKUs, ${res.counts.dealers} dealers, ${res.counts.sales} memos · Merge #${res.mergeCount}).`
      );
    } catch (err) {
      setErrorMsg(
        err instanceof Error
          ? err.message
          : lang === 'bn'
          ? 'আগের ব্যাকআপ ফাইলের সাথে মার্জ করা যায়নি।'
          : 'Failed to merge with the selected backup file.'
      );
    } finally {
      setBusy(null);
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
        lang === 'bn'
          ? 'ক্লিপবোর্ডে কপি করা যায়নি। নিচের ডাউনলোড বাটন ব্যবহার করুন।'
          : 'Could not copy to clipboard. Use the direct download link below.'
      );
    }
  };

  const handleSyncNow = async () => {
    setBusy('sync');
    setStatusMsg('');
    setErrorMsg('');
    try {
      await onRefreshSync();
      setStatusMsg(
        lang === 'bn'
          ? `আপনার লগইন করা Gmail (${userEmail})-এর ক্লাউড ডাটাবেজের সাথে সব হিসাব সিঙ্ক হয়েছে।`
          : `Synced latest store data with your cloud account (${userEmail}).`
      );
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Sync failed');
    } finally {
      setBusy(null);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 bg-slate-950/75 backdrop-blur-xs flex items-center justify-center p-4 overflow-y-auto"
      role="dialog"
      aria-modal="true"
      aria-label="Cloud & Backup Center"
    >
      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl w-full max-w-xl overflow-hidden shadow-2xl my-6">
        <div className="px-5 py-4 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between gap-3">
          <div className="flex items-center gap-3 min-w-0">
            <div className="w-10 h-10 rounded-xl bg-emerald-600 text-white flex items-center justify-center shrink-0">
              <CloudCheck className="w-5 h-5" />
            </div>
            <div className="min-w-0">
              <h3 className="text-sm sm:text-base font-bold text-slate-900 dark:text-white truncate">
                {lang === 'bn'
                  ? 'ক্লাউড সিঙ্ক ও ডাটা ব্যাকআপ (Merge)'
                  : 'Cloud Sync & Master Backup (Merge)'}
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
          {/* Live Cloud Sync Info */}
          <div className="p-4 rounded-xl bg-emerald-50 dark:bg-emerald-950/30 border border-emerald-200 dark:border-emerald-800/70 space-y-2">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2 font-bold text-emerald-900 dark:text-emerald-200">
                <ShieldCheck className="w-4 h-4 text-emerald-600 shrink-0" />
                <span>
                  {lang === 'bn'
                    ? 'আপনার Gmail অ্যাকাউন্টে অটোমেটিক ক্লাউড ব্যাকআপ চালু আছে'
                    : 'Automatic Cloud Sync Active on Your Gmail Account'}
                </span>
              </div>
              <button
                type="button"
                onClick={handleSyncNow}
                disabled={busy !== null}
                className="inline-flex items-center gap-1 px-2.5 py-1 bg-white dark:bg-slate-900 border border-emerald-300 dark:border-emerald-700 rounded-lg font-semibold text-emerald-700 dark:text-emerald-300"
              >
                <RefreshCw className={`w-3 h-3 ${busy === 'sync' ? 'animate-spin' : ''}`} />
                <span>{lang === 'bn' ? 'সিঙ্ক' : 'Sync'}</span>
              </button>
            </div>
            <p className="text-[11px] text-emerald-800 dark:text-emerald-300 leading-relaxed">
              {lang === 'bn'
                ? `আপনার সব প্রোডাক্ট, ডিলার খাতা, মেমো ও শিপমেন্ট রিয়েল-টাইমে ${userEmail} অ্যাকাউন্টের সুরক্ষিত ক্লাউড ডাটাবেজে সেভ থাকে—ফোন বা পিসি বদলালেও কোনো ডাটা হারাবে না।`
                : `All products, dealer ledgers, memos & shipments stay safely synced to your ${userEmail} cloud account across all phones and PCs.`}
            </p>
          </div>

          {/* Master Backup & Merge Actions */}
          <div className="p-4 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 space-y-3">
            <div>
              <div className="font-semibold text-slate-900 dark:text-white">
                {lang === 'bn'
                  ? 'অফলাইন / ড্রাইভে রাখার জন্য মাস্টার ব্যাকআপ ও মার্জ'
                  : 'Offline / Master JSON Backup & Merge'}
              </div>
              <p className="text-[11px] text-slate-500 mt-0.5 leading-relaxed">
                {lang === 'bn'
                  ? 'আগের ব্যাকআপ ফাইল সিলেক্ট করে মার্জ করলে পুরোনো সব ডাটা ঠিক রেখে শুধু নতুন ও আপডেট হওয়া ডাটা একসাথে একটি মাস্টার ফাইলে সেভ হবে।'
                  : 'Download a fresh master JSON snapshot, or select your previous backup file to merge all new & updated records into one combined file.'}
              </p>
            </div>

            <input
              ref={fileInputRef}
              type="file"
              accept=".json,application/json"
              onChange={handleMergePreviousFile}
              className="hidden"
            />

            <div className="flex flex-wrap gap-2.5">
              <button
                type="button"
                onClick={handleFreshDownload}
                disabled={busy !== null}
                className="min-h-[42px] inline-flex items-center gap-2 px-4 py-2 bg-blue-600 hover:bg-blue-700 disabled:opacity-50 text-white font-semibold rounded-xl"
              >
                <Download className="w-4 h-4" />
                <span>
                  {busy === 'download'
                    ? lang === 'bn'
                      ? 'তৈরি হচ্ছে...'
                      : 'Preparing...'
                    : lang === 'bn'
                    ? 'নতুন মাস্টার ব্যাকআপ (JSON)'
                    : 'Download Master Backup'}
                </span>
              </button>

              <button
                type="button"
                onClick={() => fileInputRef.current?.click()}
                disabled={busy !== null}
                className="min-h-[42px] inline-flex items-center gap-2 px-4 py-2 bg-slate-900 dark:bg-slate-800 hover:bg-slate-800 dark:hover:bg-slate-700 disabled:opacity-50 text-white font-semibold rounded-xl"
              >
                <FilePlus2 className="w-4 h-4" />
                <span>
                  {busy === 'merge'
                    ? lang === 'bn'
                      ? 'মার্জ হচ্ছে...'
                      : 'Merging...'
                    : lang === 'bn'
                    ? 'আগের ব্যাকআপের সাথে মার্জ করুন'
                    : 'Merge with Previous Backup'}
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
                      {lang === 'bn' ? 'ফাইল সেভ করুন' : 'Save File'} ({readyFile.filename})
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
                        ? lang === 'bn'
                          ? 'কপি হয়েছে!'
                          : 'Copied!'
                        : lang === 'bn'
                        ? 'JSON কপি করুন'
                        : 'Copy JSON'}
                    </span>
                  </button>
                </div>
              )}
            </div>
          )}

          {errorMsg && (
            <div className="p-3 rounded-xl bg-red-50 dark:bg-red-950/30 border border-red-200 dark:border-red-900 text-red-700 dark:text-red-300">
              {errorMsg}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
