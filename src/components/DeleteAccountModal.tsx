import { AlertTriangle, CheckCircle2, Download, Loader2, Trash2, X } from 'lucide-react';
import { useState } from 'react';
import { makeL } from '../i18n';
import {
  deleteAccountAndAllData,
  downloadFullShopBackupJson,
  type AccountDeletionStep,
} from '../services/erpService';
import type { LangCode, StoreSettings } from '../types';

interface DeleteAccountModalProps {
  open: boolean;
  onClose: () => void;
  lang: LangCode;
  orgId: string;
  uid: string;
  email: string;
  shopName?: string;
  settings?: StoreSettings;
  isOwner: boolean;
  onDeleted: () => void;
}

export function DeleteAccountModal({
  open,
  onClose,
  lang,
  orgId,
  uid,
  email,
  shopName,
  settings,
  isOwner,
  onDeleted,
}: DeleteAccountModalProps) {
  const L = makeL(lang);
  const [confirmText, setConfirmText] = useState('');
  const [deleting, setDeleting] = useState(false);
  const [step, setStep] = useState<AccountDeletionStep | null>(null);
  const [error, setError] = useState('');
  const [backingUp, setBackingUp] = useState(false);

  if (!open) return null;

  const canConfirm = confirmText.trim().toUpperCase() === 'DELETE' && !deleting;

  const stepLabel = (current: AccountDeletionStep | null): string => {
    switch (current) {
      case 'reauth':
        return L(
          'Google অ্যাকাউন্ট যাচাই করা হচ্ছে...',
          'Verifying your Google account...',
          'Google खाता सत्यापित किया जा रहा है...',
          'Google اکاؤنٹ کی تصدیق ہو رہی ہے...'
        );
      case 'deleting_data':
        return L(
          'দোকানের সব ডাটা স্থায়ীভাবে মুছে ফেলা হচ্ছে...',
          'Permanently deleting all store data...',
          'दुकान का सारा डेटा स्थायी रूप से हटाया जा रहा है...',
          'دکان کا تمام ڈیٹا مستقل طور پر حذف ہو رہا ہے...'
        );
      case 'deleting_shop':
        return L(
          'স্টোর প্রোফাইল ও সেটিংস মুছে ফেলা হচ্ছে...',
          'Removing store profile & settings...',
          'स्टोर प्रोफ़ाइल और सेटिंग्स हटाई जा रही हैं...',
          'اسٹور پروفائل اور سیٹنگز حذف ہو رہی ہیں...'
        );
      case 'deleting_auth':
        return L(
          'অ্যাকাউন্ট বাতিল করা হচ্ছে...',
          'Deleting login account...',
          'लॉगिन खाता हटाया जा रहा है...',
          'لاگ ان اکاؤنٹ حذف ہو رہا ہے...'
        );
      default:
        return L('প্রস্তুত হচ্ছে...', 'Preparing...', 'तैयारी हो रही है...', 'تیاری ہو رہی ہے...');
    }
  };

  const handleBackupFirst = async () => {
    if (!settings) return;
    setBackingUp(true);
    setError('');
    try {
      await downloadFullShopBackupJson(orgId, settings);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Backup download failed');
    } finally {
      setBackingUp(false);
    }
  };

  const handleConfirmDelete = async () => {
    if (!canConfirm) return;
    setDeleting(true);
    setError('');
    try {
      await deleteAccountAndAllData(orgId, uid, (s) => setStep(s));
      setConfirmText('');
      onDeleted();
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      if (msg.includes('popup-closed-by-user') || msg.includes('cancelled-popup-request')) {
        setError(
          L(
            'Google যাচাই পপআপ বন্ধ করা হয়েছিল — কোনো ডাটা মুছে ফেলা হয়নি।',
            'Google verification was cancelled — no data was deleted.',
            'Google सत्यापन रद्द हो गया — कोई डेटा नहीं हटाया गया।',
            'Google تصدیق منسوخ کر دی گئی — کوئی ڈیٹا حذف نہیں ہوا۔'
          )
        );
      } else if (msg.includes('popup-blocked')) {
        setError(
          L(
            'ব্রাউজার পপআপ ব্লক করেছে। পপআপ অ্যালাউ করে আবার চেষ্টা করুন।',
            'Browser blocked the verification popup. Please allow popups and retry.',
            'ब्राउज़र ने पॉपअप ब्लॉक कर दिया। कृपया पॉपअप अनुमति देकर पुनः प्रयास करें।',
            'براؤزر نے پاپ اپ بلاک کر دیا۔ پاپ اپ اجازت دے کر دوبارہ کوشش کریں۔'
          )
        );
      } else {
        setError(msg.slice(0, 220));
      }
      setStep(null);
    } finally {
      setDeleting(false);
    }
  };

  return (
    <div className="no-print fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-slate-950/70 backdrop-blur-xs p-0 sm:p-4">
      <div className="w-full sm:max-w-lg bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-t-3xl sm:rounded-2xl p-6 space-y-5 max-h-[90vh] overflow-y-auto">
        <div className="w-10 h-1.5 bg-slate-300 dark:bg-slate-700 rounded-full mx-auto -mt-2 sm:hidden" />

        <div className="flex items-start justify-between gap-3">
          <div className="flex items-start gap-3">
            <div className="w-10 h-10 rounded-xl bg-red-100 dark:bg-red-950/50 text-red-600 dark:text-red-400 flex items-center justify-center shrink-0">
              <AlertTriangle className="w-5 h-5" />
            </div>
            <div>
              <h3 className="text-base font-bold text-slate-900 dark:text-white">
                {isOwner
                  ? L(
                      'সব ডাটাসহ অ্যাকাউন্ট বাতিল করুন',
                      'Delete Account & All Store Data',
                      'सारे डेटा सहित खाता हटाएँ',
                      'تمام ڈیٹا سمیت اکاؤنٹ حذف کریں'
                    )
                  : L(
                      'আপনার অ্যাকাউন্ট বাতিল করুন',
                      'Delete My Account',
                      'मेरा खाता हटाएँ',
                      'میرا اکاؤنٹ حذف کریں'
                    )}
              </h3>
              <p className="text-xs font-mono text-slate-500 dark:text-slate-400 mt-0.5 break-all">
                {email}
              </p>
            </div>
          </div>
          <button
            type="button"
            disabled={deleting}
            onClick={onClose}
            className="min-h-[38px] min-w-[38px] flex items-center justify-center rounded-xl border border-slate-200 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800 disabled:opacity-50"
            aria-label="Close"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-3.5 rounded-xl bg-red-50 dark:bg-red-950/30 border border-red-200 dark:border-red-900 text-xs text-red-900 dark:text-red-200 space-y-2 leading-relaxed">
          <p className="font-semibold">
            {isOwner
              ? L(
                  `সতর্কতা: এই কাজটি পূর্বাবস্থায় ফেরানো যাবে না! "${shopName || orgId}"-এর নিচের সবকিছু ডাটাবেস থেকে স্থায়ীভাবে মুছে যাবে:`,
                  `Warning: This cannot be undone! Everything in "${shopName || orgId}" will be permanently deleted:`,
                  `चेतावनी: यह वापस नहीं हो सकता! "${shopName || orgId}" का सब कुछ स्थायी रूप से हट जाएगा:`,
                  `انتباہ: یہ عمل واپس نہیں ہو سکتا! "${shopName || orgId}" کا سب کچھ مستقل طور پر حذف ہو جائے گا:`
                )
              : L(
                  'সতর্কতা: আপনার ব্যক্তিগত প্রোফাইল ও লগইন অ্যাকাউন্ট স্থায়ীভাবে মুছে যাবে (মূল দোকানের ডাটা সুরক্ষিত থাকবে)।',
                  'Warning: Your user profile and login account will be permanently deleted. The main store data will remain safe.',
                  'चेतावनी: आपकी प्रोफ़ाइल और लॉगिन खाता स्थायी रूप से हट जाएगा (मुख्य दुकान का डेटा सुरक्षित रहेगा)।',
                  'انتباہ: آپ کا پروفائل اور لاگ ان اکاؤنٹ مستقل طور پر حذف ہو جائے گا (مرکزی دکان کا ڈیٹا محفوظ رہے گا)۔'
                )}
          </p>
          {isOwner && (
            <ul className="list-disc ps-5 space-y-0.5 text-[11px]">
              <li>
                {L(
                  'সকল প্রোডাক্ট, স্টক, ব্যাচ ও বারকোড রেকর্ড',
                  'All products, stock, batches & barcode records',
                  'सभी उत्पाद, स्टॉक और बारकोड रिकॉर्ड',
                  'تمام مصنوعات، اسٹاک اور بارکوڈ ریکارڈز'
                )}
              </li>
              <li>
                {L(
                  'ডিলার/কাস্টমার, সাপ্লায়ার, মেমো, কেনাকাটা ও ক্যাশবুক',
                  'All dealers, suppliers, memos, purchases & cashbook',
                  'सभी डीलर, सप्लायर, मेमो, खरीद और कैशबुक',
                  'تمام ڈیلرز، سپلائرز، میمو، خریداری اور کیش بک'
                )}
              </li>
              <li>
                {L(
                  'স্টোর সেটিংস, স্টাফ ইনভাইট, স্টাফ অ্যাকাউন্ট লিংক ও লগইন অ্যাকাউন্ট',
                  'Store settings, staff invites, linked staff profiles & login account',
                  'स्टोर सेटिंग्स, स्टाफ लिंक और लॉगिन खाता',
                  'اسٹور سیٹنگز، اسٹاف لنکس اور لاگ ان اکاؤنٹ'
                )}
              </li>
            </ul>
          )}
        </div>

        <div className="p-3 rounded-xl bg-emerald-50 dark:bg-emerald-950/30 border border-emerald-200 dark:border-emerald-900 text-xs text-emerald-800 dark:text-emerald-200 flex items-start gap-2">
          <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0 mt-0.5" />
          <span>
            {L(
              'অ্যাকাউন্ট বাতিলের পর আপনি চাইলে যেকোনো সময় এই একই Gmail দিয়ে আবার একদম নতুন অ্যাকাউন্ট ও দোকান খুলতে পারবেন।',
              'After deletion, you can sign in again anytime using the exact same Gmail to create a brand-new account and store.',
              'हटाने के बाद आप किसी भी समय इसी Gmail से फिर से नया खाता और दुकान बना सकते हैं।',
              'حذف کرنے کے بعد آپ کسی بھی وقت اسی Gmail سے دوبارہ بالکل نیا اکاؤنٹ اور دکان بنا سکتے ہیں۔'
            )}
          </span>
        </div>

        {isOwner && settings && (
          <button
            type="button"
            disabled={backingUp || deleting}
            onClick={handleBackupFirst}
            className="w-full min-h-[42px] inline-flex items-center justify-center gap-2 px-4 py-2 border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 hover:bg-slate-100 dark:hover:bg-slate-800 text-slate-900 dark:text-white text-xs font-semibold rounded-xl disabled:opacity-60"
          >
            {backingUp ? <Loader2 className="w-4 h-4 animate-spin" /> : <Download className="w-4 h-4 text-blue-600" />}
            <span>
              {L(
                'আগে সম্পূর্ণ ডাটার ব্যাকআপ (JSON) ডাউনলোড করুন',
                'Download Full JSON Backup First',
                'पहले पूर्ण JSON बैकअप डाउनलोड करें',
                'پہلے مکمل JSON بیک اپ ڈاؤن لوڈ کریں'
              )}
            </span>
          </button>
        )}

        <div className="space-y-2">
          <label className="block text-xs font-medium text-slate-700 dark:text-slate-300">
            {L(
              'নিশ্চিত করতে নিচের ঘরে DELETE লিখুন:',
              'Type DELETE below to confirm permanent removal:',
              'पुष्टि करने के लिए नीचे DELETE लिखें:',
              'تصدیق کے لیے نیچے DELETE لکھیں:'
            )}
          </label>
          <input
            type="text"
            value={confirmText}
            onChange={(e) => setConfirmText(e.target.value)}
            disabled={deleting}
            placeholder="DELETE"
            autoComplete="off"
            dir="ltr"
            className="w-full px-3.5 py-2.5 text-sm font-mono uppercase tracking-widest bg-white dark:bg-slate-950 border border-slate-300 dark:border-slate-700 rounded-xl focus:outline-none focus:ring-2 focus:ring-red-500/40"
          />
          <p className="text-[11px] text-slate-500">
            {L(
              'সুরক্ষার জন্য ডাটা মুছার আগে Google দিয়ে একবার পুনঃযাচাই (Re-verify) চাওয়া হবে।',
              'For security, a quick Google re-verification popup will appear before anything is deleted.',
              'सुरक्षा के लिए डेटा हटाने से पहले Google से पुनः सत्यापन मांगा जाएगा।',
              'حفاظت کے لیے ڈیٹا حذف کرنے سے پہلے Google سے دوبارہ تصدیق مانگی جائے گی۔'
            )}
          </p>
        </div>

        {deleting && step && (
          <div className="p-3 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 text-xs text-slate-700 dark:text-slate-200 flex items-center gap-2.5 font-medium">
            <Loader2 className="w-4 h-4 text-red-600 animate-spin shrink-0" />
            <span>{stepLabel(step)}</span>
          </div>
        )}

        {error && (
          <div className="p-3 rounded-xl bg-red-50 dark:bg-red-950/40 border border-red-200 dark:border-red-900 text-xs text-red-700 dark:text-red-300 break-words">
            {error}
          </div>
        )}

        <div className="flex flex-wrap items-center justify-end gap-2.5 pt-2 border-t border-slate-100 dark:border-slate-800">
          <button
            type="button"
            disabled={deleting}
            onClick={onClose}
            className="min-h-[42px] px-4 py-2 text-xs font-semibold rounded-xl border border-slate-200 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800 disabled:opacity-50"
          >
            {L('বাতিল', 'Cancel', 'रद्द करें', 'منسوخ کریں')}
          </button>
          <button
            type="button"
            disabled={!canConfirm}
            onClick={handleConfirmDelete}
            className="min-h-[42px] inline-flex items-center gap-2 px-4 py-2 text-xs font-semibold rounded-xl bg-red-600 hover:bg-red-700 disabled:opacity-45 disabled:cursor-not-allowed text-white transition-colors"
          >
            {deleting ? <Loader2 className="w-4 h-4 animate-spin" /> : <Trash2 className="w-4 h-4" />}
            <span>
              {deleting
                ? L('মুছে ফেলা হচ্ছে...', 'Deleting...', 'हटाया जा रहा है...', 'حذف ہو رہا ہے...')
                : L('হ্যাঁ, স্থায়ীভাবে মুছুন', 'Permanently Delete', 'स्थायी रूप से हटाएँ', 'مستقل طور پر حذف کریں')}
            </span>
          </button>
        </div>
      </div>
    </div>
  );
}
