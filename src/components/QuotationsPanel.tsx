import {
  ArrowRightCircle,
  CheckCircle2,
  ClipboardList,
  MessageCircle,
  Printer,
  Search,
  Trash2,
  Truck,
  X,
} from 'lucide-react';
import { useMemo, useState } from 'react';
import { makeL } from '../i18n';
import { useBackHandler } from '../hooks/useMobileBack';
import {
  commitSaleMemo,
  deleteQuotation,
  updateQuotationStatus,
} from '../services/erpService';
import type {
  Dealer,
  LangCode,
  PaymentMethod,
  Product,
  Quotation,
  QuotationStatus,
  SaleMemo,
  StoreSettings,
} from '../types';
import {
  buildQuotationWhatsAppText,
  buildWhatsAppUrl,
  formatBdt,
  formatDateTime,
} from '../utils/format';
import { formatUserError } from '../utils/friendlyError';
import type { PrintFormat } from './PrintCenter';

interface QuotationsPanelProps {
  lang: LangCode;
  isAdminView: boolean;
  orgId: string;
  uid: string;
  userName: string;
  settings: StoreSettings;
  quotations: Quotation[];
  dealers: Dealer[];
  products: Product[];
  defaultBranchId?: string;
  defaultBranchName?: string;
  onRefresh: () => Promise<void>;
  onPrintSale: (sale: SaleMemo, format?: PrintFormat, isQuotation?: boolean) => void;
}

const STATUS_STYLE: Record<QuotationStatus, string> = {
  draft: 'bg-slate-100 text-slate-700 dark:bg-slate-800 dark:text-slate-300',
  sent: 'bg-blue-50 text-blue-700 dark:bg-blue-950/50 dark:text-blue-300',
  accepted: 'bg-emerald-50 text-emerald-700 dark:bg-emerald-950/50 dark:text-emerald-300',
  converted: 'bg-blue-50 text-blue-700 dark:bg-blue-950/50 dark:text-blue-300',
  cancelled: 'bg-red-50 text-red-700 dark:bg-red-950/50 dark:text-red-300',
};

function quotationToSaleMemo(q: Quotation): SaleMemo {
  return {
    id: q.id,
    orgId: q.orgId,
    memoNo: q.quoteNo,
    saleType: q.saleType,
    ...(q.branchId ? { branchId: q.branchId } : {}),
    ...(q.branchName ? { branchName: q.branchName } : {}),
    customerId: q.customerId || '',
    customerName: q.customerName,
    customerShop: q.customerShop || '',
    customerPhone: q.customerPhone || '',
    district: q.district || '',
    courierName: '',
    courierSlipNo: '',
    cartonCount: 1,
    courierConditionAmount: 0,
    items: q.items,
    subtotal: q.subtotal,
    discount: q.discount,
    ...(typeof q.vatPercent === 'number' ? { vatPercent: q.vatPercent } : {}),
    ...(typeof q.vatAmount === 'number' ? { vatAmount: q.vatAmount } : {}),
    courierCharge: q.courierCharge,
    previousDue: 0,
    grandTotal: q.grandTotal,
    paidAmount: 0,
    dueAmount: 0,
    totalLandedCost: q.items.reduce((s, it) => s + (it.landedCost || 0) * it.qty, 0),
    paymentMethod: 'Due / Credit',
    paymentStatus: 'due',
    notes: q.notes || '',
    createdBy: q.createdBy,
    createdByName: q.createdByName,
    createdAt: q.createdAt,
  };
}

export function QuotationsPanel({
  lang,
  isAdminView,
  orgId,
  uid,
  userName,
  settings,
  quotations,
  dealers,
  products,
  defaultBranchId,
  defaultBranchName,
  onRefresh,
  onPrintSale,
}: QuotationsPanelProps) {
  const L = makeL(lang);
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState<'all' | QuotationStatus>('all');
  const [busyId, setBusyId] = useState('');
  const [feedback, setFeedback] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);

  // Convert-to-Sale modal state
  const [convertTarget, setConvertTarget] = useState<Quotation | null>(null);
  useBackHandler(Boolean(convertTarget), () => setConvertTarget(null));
  const [convPayMethod, setConvPayMethod] = useState<PaymentMethod>('Cash');
  const [convPaid, setConvPaid] = useState(0);
  const [converting, setConverting] = useState(false);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return quotations.filter((item) => {
      if (statusFilter !== 'all' && item.status !== statusFilter) return false;
      if (!q) return true;
      return (
        item.quoteNo.toLowerCase().includes(q) ||
        item.customerName.toLowerCase().includes(q) ||
        (item.customerShop || '').toLowerCase().includes(q) ||
        (item.customerPhone || '').toLowerCase().includes(q)
      );
    });
  }, [quotations, search, statusFilter]);

  const handleStatusChange = async (q: Quotation, next: QuotationStatus) => {
    setBusyId(q.id);
    setFeedback(null);
    try {
      await updateQuotationStatus(q.id, next);
      await onRefresh();
    } catch (err) {
      setFeedback({ type: 'err', text: formatUserError(err, lang) });
    } finally {
      setBusyId('');
    }
  };

  const handleDelete = async (q: Quotation) => {
    setBusyId(q.id);
    setFeedback(null);
    try {
      await deleteQuotation(q.id);
      await onRefresh();
    } catch (err) {
      setFeedback({ type: 'err', text: formatUserError(err, lang) });
    } finally {
      setBusyId('');
    }
  };

  const openConvertModal = (q: Quotation) => {
    setFeedback(null);
    setConvertTarget(q);
    setConvPayMethod('Cash');
    setConvPaid(q.grandTotal);
  };

  const handleConfirmConvert = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!convertTarget) return;
    setConverting(true);
    setFeedback(null);
    try {
      const dealer = convertTarget.customerId
        ? dealers.find((d) => d.id === convertTarget.customerId)
        : undefined;
      const previousDue = dealer ? dealer.currentDue : 0;
      const memoNo = `${settings.memoPrefix || 'HD'}-${String(settings.nextMemoSeq || 1).padStart(4, '0')}`;
      const totalLandedCost = convertTarget.items.reduce(
        (sum, it) => sum + (it.landedCost || 0) * it.qty,
        0
      );
      const grandTotal = convertTarget.grandTotal + previousDue;
      const paidAmount = Math.max(0, Number(convPaid) || 0);
      const dueAmount = Math.max(0, grandTotal - paidAmount);
      const paymentStatus: SaleMemo['paymentStatus'] =
        dueAmount <= 0 ? 'paid' : paidAmount > 0 ? 'partial' : 'due';

      const salePayload: Omit<SaleMemo, 'id' | 'orgId' | 'createdAt' | 'updatedAt'> = {
        memoNo,
        saleType: convertTarget.saleType,
        ...(convertTarget.branchId || defaultBranchId
          ? { branchId: convertTarget.branchId || defaultBranchId }
          : {}),
        ...(convertTarget.branchName || defaultBranchName
          ? { branchName: convertTarget.branchName || defaultBranchName }
          : {}),
        customerId: convertTarget.customerId || '',
        customerName: convertTarget.customerName,
        customerShop: convertTarget.customerShop || '',
        customerPhone: convertTarget.customerPhone || '',
        district: convertTarget.district || '',
        courierName: '',
        courierSlipNo: '',
        cartonCount: 1,
        courierConditionAmount: 0,
        items: convertTarget.items,
        subtotal: convertTarget.subtotal,
        discount: convertTarget.discount,
        ...(typeof convertTarget.vatPercent === 'number'
          ? { vatPercent: convertTarget.vatPercent }
          : {}),
        ...(typeof convertTarget.vatAmount === 'number'
          ? { vatAmount: convertTarget.vatAmount }
          : {}),
        courierCharge: convertTarget.courierCharge,
        previousDue,
        grandTotal,
        paidAmount,
        dueAmount,
        totalLandedCost,
        paymentMethod: convPayMethod,
        paymentStatus,
        notes: `Converted from ${convertTarget.quoteNo}${convertTarget.notes ? ` · ${convertTarget.notes}` : ''}`,
        createdBy: uid,
        createdByName: userName,
      };

      await commitSaleMemo(
        orgId,
        salePayload,
        (settings.nextMemoSeq || 1) + 1,
        products,
        convertTarget.branchId || defaultBranchId
      );
      await updateQuotationStatus(convertTarget.id, 'converted', memoNo);
      setConvertTarget(null);
      setFeedback({
        type: 'ok',
        text: L(
          `কোটেশন ${convertTarget.quoteNo} সফলভাবে সেল মেমো ${memoNo}-তে রূপান্তর হয়েছে!`,
          `Converted ${convertTarget.quoteNo} to Sale Memo ${memoNo}!`,
          `कोटेशन ${convertTarget.quoteNo} बिक्री मेमो ${memoNo} में परिवर्तित हो गया!`,
          `کوٹیشن ${convertTarget.quoteNo} سیل میمو ${memoNo} میں تبدیل ہو گیا!`
        ),
      });
      await onRefresh();
    } catch (err) {
      setFeedback({ type: 'err', text: formatUserError(err, lang) });
    } finally {
      setConverting(false);
    }
  };

  return (
    <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden">
      <div className="p-4 border-b border-slate-200 dark:border-slate-800 flex flex-wrap items-center justify-between gap-3">
        <div>
          <h3 className="text-sm font-bold text-slate-900 dark:text-white flex items-center gap-2">
            <ClipboardList className="w-4 h-4 text-blue-600" />
            <span>
              {L(
                `সংরক্ষিত কোটেশন ও ডেলিভারি চালান (${quotations.length})`,
                `Saved Quotations & Delivery Challans (${quotations.length})`,
                `सहेजे गए कोटेशन और चालान (${quotations.length})`,
                `محفوظ کوٹیشن اور ڈلیوری چالان (${quotations.length})`
              )}
            </span>
          </h3>
          <p className="text-xs text-slate-500 mt-0.5">
            {L(
              'কাস্টমারের অনুমোদনের পর ১-ক্লিকে সেল মেমোতে রূপান্তর করুন অথবা দাম ছাড়া ডেলিভারি চালান প্রিন্ট করুন।',
              'Convert accepted quotes into Sale Memos in 1 click or print a price-free Delivery Challan.',
              'स्वीकृत कोटेशन को 1-क्लिक में सेल मेमो में बदलें या बिना मूल्य का डिलीवरी चालान प्रिंट करें।',
              'منظور شدہ کوٹیشن کو 1 کلک میں سیل میمو میں تبدیل کریں یا قیمت کے بغیر چالان پرنٹ کریں۔'
            )}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 text-xs">
          <div className="relative">
            <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2" />
            <input
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder={L('কোটেশন বা কাস্টমার খুঁজুন...', 'Search quote / customer...', 'खोजें...', 'تلاش کریں...')}
              className="pl-8 pr-3 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950"
            />
          </div>
          <select
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value as 'all' | QuotationStatus)}
            className="px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950"
          >
            <option value="all">{L('সব স্ট্যাটাস', 'All Status', 'सभी स्थिति', 'تمام حیثیت')}</option>
            <option value="draft">Draft</option>
            <option value="sent">Sent</option>
            <option value="accepted">Accepted</option>
            <option value="converted">Converted</option>
            <option value="cancelled">Cancelled</option>
          </select>
        </div>
      </div>

      {feedback && (
        <div
          className={`mx-4 mt-3 p-3 rounded-lg text-xs border ${
            feedback.type === 'ok'
              ? 'bg-emerald-50 dark:bg-emerald-950/30 border-emerald-200 dark:border-emerald-900 text-emerald-800 dark:text-emerald-200'
              : 'bg-red-50 dark:bg-red-950/30 border-red-200 dark:border-red-900 text-red-800 dark:text-red-200'
          }`}
        >
          {feedback.text}
        </div>
      )}

      <div className="overflow-x-auto">
        <table className="w-full text-xs">
          <thead className="bg-slate-50 dark:bg-slate-950/60 text-slate-500 border-b border-slate-200 dark:border-slate-800">
            <tr>
              <th className="px-4 py-2.5 text-left font-medium">Quote #</th>
              <th className="px-4 py-2.5 text-left font-medium">Customer</th>
              <th className="px-4 py-2.5 text-left font-medium">Items</th>
              <th className="px-4 py-2.5 text-right font-medium">Est. Total</th>
              <th className="px-4 py-2.5 text-left font-medium">Status</th>
              <th className="px-4 py-2.5 text-right font-medium">Actions</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
            {filtered.map((q) => {
              const busy = busyId === q.id;
              const saleShape = quotationToSaleMemo(q);
              const totalPcs = q.items.reduce((s, it) => s + (it.qty || 0), 0);
              return (
                <tr key={q.id} className="hover:bg-slate-50/70 dark:hover:bg-slate-800/40">
                  <td className="px-4 py-3">
                    <div className="font-mono font-bold text-slate-900 dark:text-white">
                      {q.quoteNo}
                    </div>
                    <div className="text-[11px] text-slate-500">
                      {formatDateTime(q.createdAt)}
                      {q.branchName ? ` · ${q.branchName}` : ''}
                    </div>
                  </td>
                  <td className="px-4 py-3">
                    <div className="font-semibold text-slate-900 dark:text-white">
                      {q.customerShop || q.customerName}
                    </div>
                    <div className="text-[11px] text-slate-500">
                      {q.customerName}
                      {q.customerPhone ? ` · ${q.customerPhone}` : ''}
                    </div>
                  </td>
                  <td className="px-4 py-3 font-mono tabular-nums text-slate-700 dark:text-slate-300">
                    {q.items.length} items · {totalPcs} pcs
                  </td>
                  <td className="px-4 py-3 text-right font-mono tabular-nums font-bold text-slate-900 dark:text-white">
                    {formatBdt(q.grandTotal)}
                  </td>
                  <td className="px-4 py-3">
                    {q.status === 'converted' ? (
                      <div className="space-y-0.5">
                        <span className={`inline-flex items-center gap-1 px-2 py-0.5 rounded text-[11px] font-semibold ${STATUS_STYLE.converted}`}>
                          <CheckCircle2 className="w-3 h-3" />
                          Converted
                        </span>
                        {q.convertedMemoNo && (
                          <div className="font-mono text-[10px] text-slate-500">
                            → {q.convertedMemoNo}
                          </div>
                        )}
                      </div>
                    ) : (
                      <select
                        value={q.status}
                        disabled={busy}
                        onChange={(e) => handleStatusChange(q, e.target.value as QuotationStatus)}
                        className={`px-2 py-1 rounded text-[11px] font-semibold border border-transparent ${STATUS_STYLE[q.status]}`}
                      >
                        <option value="draft">Draft</option>
                        <option value="sent">Sent</option>
                        <option value="accepted">Accepted</option>
                        <option value="cancelled">Cancelled</option>
                      </select>
                    )}
                  </td>
                  <td className="px-4 py-3 text-right">
                    <div className="inline-flex flex-wrap justify-end items-center gap-1.5">
                      {q.status !== 'converted' && q.status !== 'cancelled' && (
                        <button
                          type="button"
                          disabled={busy}
                          onClick={() => openConvertModal(q)}
                          className="inline-flex items-center gap-1 px-2.5 py-1 rounded bg-blue-600 hover:bg-blue-700 text-white font-semibold whitespace-nowrap disabled:opacity-50"
                        >
                          <ArrowRightCircle className="w-3.5 h-3.5" />
                          {L('মেমো বানান', 'To Memo', 'मेमो बनाएं', 'میمو بنائیں')}
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={() => onPrintSale(saleShape, 'a4', true)}
                        className="inline-flex items-center gap-1 px-2 py-1 rounded border border-slate-200 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800 whitespace-nowrap"
                        title="Print Quotation"
                      >
                        <Printer className="w-3.5 h-3.5" />
                        Quote
                      </button>
                      <button
                        type="button"
                        onClick={() => onPrintSale(saleShape, 'challan', true)}
                        className="inline-flex items-center gap-1 px-2 py-1 rounded border border-amber-300 dark:border-amber-800 bg-amber-50 dark:bg-amber-950/30 text-amber-800 dark:text-amber-300 hover:bg-amber-100 whitespace-nowrap"
                        title="Print Price-Free Delivery Challan"
                      >
                        <Truck className="w-3.5 h-3.5" />
                        Challan
                      </button>
                      <a
                        href={buildWhatsAppUrl(
                          q.customerPhone,
                          buildQuotationWhatsAppText(saleShape, settings.shopName, {
                            memoFooterText: settings.memoFooterText,
                            phone: settings.phone,
                          })
                        )}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex items-center gap-1 px-2 py-1 rounded bg-emerald-600 hover:bg-emerald-700 text-white whitespace-nowrap"
                        title="Share Quotation on WhatsApp"
                      >
                        <MessageCircle className="w-3.5 h-3.5" />
                        WA
                      </a>
                      {isAdminView && (
                        <button
                          type="button"
                          disabled={busy}
                          onClick={() => handleDelete(q)}
                          className="p-1 rounded text-red-600 hover:bg-red-50 dark:hover:bg-red-950/40 disabled:opacity-50"
                          title="Delete Quotation"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      )}
                    </div>
                  </td>
                </tr>
              );
            })}
            {filtered.length === 0 && (
              <tr>
                <td colSpan={6} className="px-4 py-10 text-center text-slate-500">
                  {L(
                    'কোনো সংরক্ষিত কোটেশন নেই। POS থেকে পণ্য কার্টে নিয়ে "Save Quote" বাটনে ক্লিক করুন।',
                    'No saved quotations yet. Add items in POS and click "Save Quote".',
                    'कोई सहेजा गया कोटेशन नहीं है। POS में "Save Quote" पर क्लिक करें।',
                    'کوئی محفوظ کوٹیشن نہیں ہے۔ POS میں "Save Quote" پر کلک کریں۔'
                  )}
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </div>

      {/* Convert to Sale Memo Modal */}
      {convertTarget && (
        <div className="fixed inset-0 z-50 bg-slate-950/60 flex items-center justify-center p-4">
          <form
            onSubmit={handleConfirmConvert}
            className="w-full max-w-md bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5 space-y-4 text-xs"
          >
            <div className="flex items-start justify-between gap-3">
              <div>
                <h4 className="text-sm font-bold text-slate-900 dark:text-white">
                  {L('কোটেশন → সেল মেমো রূপান্তর', 'Convert Quote to Sale Memo', 'कोटेशन → सेल मेमो', 'کوٹیشن → سیل میمو')}
                </h4>
                <p className="text-slate-500 mt-0.5 font-mono">
                  {convertTarget.quoteNo} · {convertTarget.customerShop || convertTarget.customerName}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setConvertTarget(null)}
                className="p-1 rounded hover:bg-slate-100 dark:hover:bg-slate-800"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="p-3 rounded-lg bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 flex justify-between font-mono font-bold">
              <span>{L('বিলের পরিমাণ', 'Bill Total', 'बिल राशि', 'بل رقم')}</span>
              <span>{formatBdt(convertTarget.grandTotal)}</span>
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-[11px] text-slate-500 mb-1">
                  {L('পেমেন্ট মাধ্যম', 'Payment Method', 'भुगतान माध्यम', 'ادائیگی کا ذریعہ')}
                </label>
                <select
                  value={convPayMethod}
                  onChange={(e) => setConvPayMethod(e.target.value as PaymentMethod)}
                  className="w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950"
                >
                  <option value="Cash">Cash</option>
                  <option value="bKash">bKash</option>
                  <option value="Nagad">Nagad</option>
                  <option value="Rocket">Rocket</option>
                  <option value="Bank Transfer">Bank Transfer</option>
                  <option value="Due / Credit">Due / Credit</option>
                </select>
                <p className="mt-1 text-[10px] text-slate-500 dark:text-slate-400 leading-snug">
                  {L('ক্রেতা যে মাধ্যমে টাকা দিচ্ছেন।', 'Payment method received.')}
                </p>
              </div>
              <div>
                <label className="block text-[11px] text-slate-500 mb-1">
                  {L('জমা টাকা (Paid)', 'Paid Amount', 'भुगतान राशि', 'وصول رقم')}
                </label>
                <input
                  type="number"
                  min={0}
                  value={convPaid}
                  onChange={(e) => setConvPaid(Math.max(0, Number(e.target.value) || 0))}
                  className="w-full px-3 py-2 font-mono rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950"
                />
                <p className="mt-1 text-[10px] text-slate-500 dark:text-slate-400 leading-snug">
                  {L('এখন জমা; কম দিলে বাকি অটো বকেয়া হবে।', 'Paid now; balance goes to due.')}
                </p>
              </div>
            </div>

            <div className="text-[11px] text-amber-700 dark:text-amber-300 bg-amber-50 dark:bg-amber-950/30 border border-amber-200 dark:border-amber-900 rounded-lg p-2.5">
              {L(
                'নিশ্চিত করলে স্টক থেকে পণ্য বাদ যাবে এবং ডিলারের বাকি থাকলে খাতায় যুক্ত হবে।',
                'Confirming deducts items from branch stock and updates dealer due ledger automatically.',
                'पुष्टि करने पर स्टॉक से मात्रा घटेगी और डीलर बकाया अपडेट होगा।',
                'تصدیق کرنے پر اسٹاک سے مال کم ہوگا اور ڈیلر کا بقایا اپ ڈیٹ ہو جائے گا۔'
              )}
            </div>

            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setConvertTarget(null)}
                className="px-4 py-2 rounded-lg border border-slate-200 dark:border-slate-700 font-semibold"
              >
                {L('বাতিল', 'Cancel', 'रद्द करें', 'منسوخ')}
              </button>
              <button
                type="submit"
                disabled={converting}
                className="px-4 py-2 rounded-lg bg-blue-600 hover:bg-blue-700 text-white font-semibold disabled:opacity-50"
              >
                {converting
                  ? L('তৈরি হচ্ছে...', 'Converting...', 'बदल रहा है...', 'تبدیل ہو رہا ہے...')
                  : L('সেল মেমো নিশ্চিত করুন', 'Confirm Sale Memo', 'मेमो पुष्टि करें', 'میمو کی تصدیق کریں')}
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}
