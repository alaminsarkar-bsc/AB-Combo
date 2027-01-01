import {
  AlertCircle,
  CheckCircle2,
  MessageCircle,
  Printer,
  RotateCcw,
  Search,
  Trash2,
  X,
} from 'lucide-react';
import { useEffect, useMemo, useState } from 'react';
import { makeL } from '../i18n';
import {
  createSaleReturnAndCreditNote,
  deleteSaleReturn,
} from '../services/erpService';
import type {
  Dealer,
  LangCode,
  LedgerPaymentMethod,
  Product,
  SaleMemo,
  SaleReturn,
  SaleReturnItem,
  SaleReturnSettlement,
  StoreSettings,
} from '../types';
import {
  buildWhatsAppUrl,
  formatBdt,
  formatDateTime,
} from '../utils/format';
import { useBackHandler } from '../hooks/useMobileBack';
import { formatUserError } from '../utils/friendlyError';

const REFUND_METHODS: LedgerPaymentMethod[] = [
  'Cash',
  'bKash',
  'Nagad',
  'Rocket',
  'Bank Transfer',
  'UPI',
  'JazzCash',
  'Easypaisa',
];

const RETURN_REASONS = [
  'Defective / Damaged',
  'Wrong Item / Model',
  'Customer Changed Mind',
  'Quality Issue',
  'Exchange',
  'Other',
];

interface SaleReturnModalProps {
  open: boolean;
  onClose: () => void;
  lang: LangCode;
  orgId: string;
  uid: string;
  userName: string;
  sale: SaleMemo | null;
  products: Product[];
  dealers: Dealer[];
  existingReturns: SaleReturn[];
  onCompleted: (created: SaleReturn) => Promise<void> | void;
}

export function SaleReturnModal({
  open,
  onClose,
  lang,
  orgId,
  uid,
  userName,
  sale,
  products,
  dealers,
  existingReturns,
  onCompleted,
}: SaleReturnModalProps) {
  const L = makeL(lang);
  const [qtyMap, setQtyMap] = useState<Record<string, number>>({});
  const [settlement, setSettlement] = useState<SaleReturnSettlement>('cash_refund');
  const [refundMethod, setRefundMethod] = useState<LedgerPaymentMethod>('Cash');
  const [reason, setReason] = useState(RETURN_REASONS[0]);
  const [notes, setNotes] = useState('');
  const [busy, setBusy] = useState(false);
  const dealer = useMemo(
    () => (sale?.customerId ? dealers.find((d) => d.id === sale.customerId) : undefined),
    [dealers, sale]
  );
  const [errMsg, setErrMsg] = useState('');

  useEffect(() => {
    setQtyMap({});
    setNotes('');
    setErrMsg('');
    setSettlement(dealer ? 'reduce_due' : 'cash_refund');
  }, [sale?.id, dealer]);

  useBackHandler(open, onClose);

  const alreadyReturnedMap = useMemo(() => {
    const map: Record<string, number> = {};
    if (!sale) return map;
    existingReturns
      .filter((r) => r.saleId === sale.id)
      .forEach((r) => {
        r.items.forEach((it) => {
          map[it.productId] = (map[it.productId] || 0) + (Number(it.qty) || 0);
        });
      });
    return map;
  }, [existingReturns, sale]);

  // Pro-rata net factor if the original memo had a memo-level discount or loyalty redemption
  const discountFactor = useMemo(() => {
    if (!sale || !sale.subtotal || sale.subtotal <= 0) return 1;
    const totalDisc = Math.max(0, (sale.discount || 0) + (sale.loyaltyDiscountAmount || 0));
    return Math.max(0, Math.min(1, (sale.subtotal - totalDisc) / sale.subtotal));
  }, [sale]);

  // Track per-row max returnable qty safely even if the same product appears on multiple rows
  const rowReturnMeta = useMemo(() => {
    if (!sale) return [] as Array<{ key: string; maxRet: number; prev: number; netUnitPrice: number }>;
    const remainingPrev: Record<string, number> = { ...alreadyReturnedMap };
    return sale.items.map((it, idx) => {
      const prevAvail = remainingPrev[it.productId] || 0;
      const deductedHere = Math.min(it.qty || 0, prevAvail);
      remainingPrev[it.productId] = Math.max(0, prevAvail - deductedHere);
      const maxRet = Math.max(0, (it.qty || 0) - deductedHere);
      const netUnitPrice = Math.round(it.unitPrice * discountFactor * 100) / 100;
      return { key: `${idx}_${it.productId}`, maxRet, prev: deductedHere, netUnitPrice };
    });
  }, [sale, alreadyReturnedMap, discountFactor]);

  const selectedItems = useMemo<SaleReturnItem[]>(() => {
    if (!sale) return [];
    const list: SaleReturnItem[] = [];
    sale.items.forEach((it, idx) => {
      const meta = rowReturnMeta[idx];
      if (!meta) return;
      const q = Math.min(meta.maxRet, Math.max(0, Math.round(Number(qtyMap[meta.key]) || 0)));
      if (q > 0) {
        list.push({
          productId: it.productId,
          sku: it.sku,
          modelName: it.modelName,
          brand: it.brand,
          qualityGrade: it.qualityGrade,
          qty: q,
          unitPrice: meta.netUnitPrice,
          lineTotal: Math.round(q * meta.netUnitPrice),
        });
      }
    });
    return list;
  }, [sale, qtyMap, rowReturnMeta]);

  const totalRefund = selectedItems.reduce((s, it) => s + it.lineTotal, 0);

  if (!open || !sale) return null;

  const handleClose = () => {
    setQtyMap({});
    setNotes('');
    setErrMsg('');
    onClose();
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (selectedItems.length === 0 || totalRefund <= 0) return;
    setBusy(true);
    setErrMsg('');
    try {
      const effectiveSettlement: SaleReturnSettlement =
        settlement === 'reduce_due' && !dealer ? 'cash_refund' : settlement;
      const created = await createSaleReturnAndCreditNote({
        orgId,
        uid,
        userName,
        sale,
        items: selectedItems,
        settlement: effectiveSettlement,
        refundMethod: effectiveSettlement === 'cash_refund' ? refundMethod : undefined,
        reason,
        notes,
        currentProducts: products,
        dealer,
      });
      setQtyMap({});
      setNotes('');
      await onCompleted(created);
      onClose();
    } catch (err) {
      setErrMsg(formatUserError(err, lang));
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 bg-slate-950/70 backdrop-blur-xs flex items-center justify-center p-4 overflow-y-auto no-print">
      <form
        onSubmit={handleSubmit}
        className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl w-full max-w-2xl overflow-hidden my-8 shadow-xl"
      >
        <div className="px-5 py-4 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between gap-3">
          <div>
            <h3 className="text-base font-semibold text-slate-900 dark:text-white flex items-center gap-2">
              <RotateCcw className="w-4 h-4 text-amber-600" />
              {L(
                `আংশিক সেলস রিটার্ন / ক্রেডিট নোট (${sale.memoNo})`,
                `Partial Return / Credit Note (${sale.memoNo})`,
                `आंशिक बिक्री रिटर्न (${sale.memoNo})`,
                `جزوی سیلز ریٹرن (${sale.memoNo})`
              )}
            </h3>
            <p className="text-xs text-slate-500 mt-0.5">
              {sale.customerName} {dealer ? `· Due: ${formatBdt(dealer.currentDue)}` : ''}
            </p>
          </div>
          <button
            type="button"
            onClick={handleClose}
            className="p-1.5 rounded-lg hover:bg-slate-100 dark:hover:bg-slate-800"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-5 space-y-4 text-xs max-h-[70vh] overflow-y-auto">
          <div className="border border-slate-200 dark:border-slate-800 rounded-lg overflow-hidden">
            <table className="w-full text-xs">
              <thead className="bg-slate-50 dark:bg-slate-950 text-slate-500 border-b border-slate-200 dark:border-slate-800">
                <tr>
                  <th className="px-3 py-2 text-start">{L('পণ্য', 'Item', 'आइटम', 'آئٹم')}</th>
                  <th className="px-3 py-2 text-end">{L('বিক্রিত', 'Sold', 'बिका', 'فروخت')}</th>
                  <th className="px-3 py-2 text-end">{L('ফেরতযোগ্য', 'Left', 'शेष', 'باقی')}</th>
                  <th className="px-3 py-2 text-end">{L('দর', 'Rate', 'दर', 'ریٹ')}</th>
                  <th className="px-3 py-2 text-end w-24">{L('রিটার্ন Qty', 'Return Qty', 'वापसी', 'واپسی')}</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                {sale.items.map((it, idx) => {
                  const meta = rowReturnMeta[idx] || { key: `${idx}_${it.productId}`, maxRet: 0, prev: 0, netUnitPrice: it.unitPrice };
                  return (
                    <tr key={meta.key}>
                      <td className="px-3 py-2">
                        <div className="font-medium text-slate-900 dark:text-white">
                          {it.brand} {it.modelName}
                        </div>
                        <div className="text-[10px] text-slate-500">
                          {it.sku} {meta.prev > 0 ? `· Returned: ${meta.prev}` : ''}
                        </div>
                      </td>
                      <td className="px-3 py-2 text-end tabular-nums">{it.qty}</td>
                      <td className="px-3 py-2 text-end tabular-nums font-medium">{meta.maxRet}</td>
                      <td className="px-3 py-2 text-end tabular-nums">
                        <div>{formatBdt(meta.netUnitPrice)}</div>
                        {discountFactor < 0.999 && (
                          <div className="text-[9px] text-slate-500 dark:text-slate-400 line-through">{formatBdt(it.unitPrice)}</div>
                        )}
                      </td>
                      <td className="px-3 py-2 text-end">
                        <input
                          type="number"
                          min={0}
                          max={meta.maxRet}
                          disabled={meta.maxRet === 0}
                          value={qtyMap[meta.key] ?? 0}
                          onChange={(e) =>
                            setQtyMap((prevMap) => ({
                              ...prevMap,
                              [meta.key]: Math.min(meta.maxRet, Math.max(0, Number(e.target.value) || 0)),
                            }))
                          }
                          className="w-20 px-2 py-1 text-end border border-slate-200 dark:border-slate-700 rounded-md bg-white dark:bg-slate-950 tabular-nums disabled:opacity-40"
                        />
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <label className="block space-y-1">
              <span className="font-medium text-slate-700 dark:text-slate-300">
                {L('সমন্বয়ের ধরন', 'Settlement Mode', 'समायोजन तरीका', 'ادائیگی کی قسم')}
              </span>
              <select
                value={settlement}
                onChange={(e) => setSettlement(e.target.value as SaleReturnSettlement)}
                className="w-full px-3 py-2 border border-slate-200 dark:border-slate-700 rounded-lg bg-white dark:bg-slate-950"
              >
                {dealer && (
                  <option value="reduce_due">
                    {L('ডিলারের বাকি থেকে কমান', 'Deduct from Dealer Due', 'बकाया से घटाएं', 'ڈیلر کے بقایا سے کم کریں')}
                  </option>
                )}
                <option value="cash_refund">
                  {L('নগদ/ওয়ালেট রিফান্ড (ক্যাশবুকে খরচ)', 'Cash / Wallet Refund (Cashbook)', 'नकद रिफंड', 'نقد ریفنڈ')}
                </option>
                <option value="store_credit">
                  {L('স্টোর ক্রেডিট / এক্সচেঞ্জ নোট', 'Store Credit / Exchange Note', 'स्टोर क्रेडिट', 'اسٹور کریڈٹ')}
                </option>
              </select>
              <span className="block text-[10px] text-slate-500 dark:text-slate-400 leading-snug">
                {L('টাকা বকেয়া থেকে কমবে নাকি ক্যাশ ফেরত দেবেন তা বাছুন।', 'Reduce due, cash refund, or store credit.')}
              </span>
            </label>

            {settlement === 'cash_refund' && (
              <label className="block space-y-1">
                <span className="font-medium text-slate-700 dark:text-slate-300">
                  {L('রিফান্ড মাধ্যম', 'Refund Method', 'रिफंड माध्यम', 'ریفنڈ کا ذریعہ')}
                </span>
                <select
                  value={refundMethod}
                  onChange={(e) => setRefundMethod(e.target.value as LedgerPaymentMethod)}
                  className="w-full px-3 py-2 border border-slate-200 dark:border-slate-700 rounded-lg bg-white dark:bg-slate-950"
                >
                  {REFUND_METHODS.map((m) => (
                    <option key={m} value={m}>
                      {m}
                    </option>
                  ))}
                </select>
                <span className="block text-[10px] text-slate-500 dark:text-slate-400 leading-snug">
                  {L('যে ওয়ালেট/ক্যাশ থেকে টাকা ফেরত দিলেন।', 'Wallet/cash source refunded.')}
                </span>
              </label>
            )}

            <label className="block space-y-1">
              <span className="font-medium text-slate-700 dark:text-slate-300">
                {L('ফেরতের কারণ', 'Return Reason', 'कारण', 'وجہ')}
              </span>
              <select
                value={reason}
                onChange={(e) => setReason(e.target.value)}
                className="w-full px-3 py-2 border border-slate-200 dark:border-slate-700 rounded-lg bg-white dark:bg-slate-950"
              >
                {RETURN_REASONS.map((r) => (
                  <option key={r} value={r}>
                    {r}
                  </option>
                ))}
              </select>
              <span className="block text-[10px] text-slate-500 dark:text-slate-400 leading-snug">
                {L('কেন ফেরত নিলেন তা বাছুন।', 'Select reason for return.')}
              </span>
            </label>

            <label className="block space-y-1 sm:col-span-2">
              <span className="font-medium text-slate-700 dark:text-slate-300">
                {L('মন্তব্য (ঐচ্ছিক)', 'Notes (Optional)', 'नोट्स', 'نوٹس')}
              </span>
              <input
                type="text"
                value={notes}
                onChange={(e) => setNotes(e.target.value)}
                placeholder={L('এক্সচেঞ্জ বা ফেরত সংক্রান্ত তথ্য...', 'Exchange or return details...', 'विवरण...', 'تفصیل...')}
                className="w-full px-3 py-2 border border-slate-200 dark:border-slate-700 rounded-lg bg-white dark:bg-slate-950"
              />
              <span className="block text-[10px] text-slate-500 dark:text-slate-400 leading-snug">
                {L('ঐচ্ছিক: এক্সচেঞ্জ/ফেরতের বাড়তি তথ্য। ফাঁকা রাখলেও হবে।', 'Optional detail; safe to leave blank.')}
              </span>
            </label>
          </div>

          <div className="p-3 rounded-lg bg-amber-50 dark:bg-amber-950/30 border border-amber-200 dark:border-amber-900 flex items-center justify-between">
            <span className="font-medium text-amber-900 dark:text-amber-200">
              {L('মোট ক্রেডিট নোট / রিফান্ড:', 'Total Credit Note / Refund:', 'कुल क्रेडिट नोट:', 'کل کریڈٹ نوٹ:')}
            </span>
            <span className="text-base font-bold tabular-nums text-amber-900 dark:text-amber-100">
              {formatBdt(totalRefund)}
            </span>
          </div>

          {errMsg && (
            <div className="p-2.5 rounded-lg bg-red-50 dark:bg-red-950/40 border border-red-200 dark:border-red-900 text-red-700 dark:text-red-300 flex items-center gap-2">
              <AlertCircle className="w-4 h-4 shrink-0" />
              <span>{errMsg}</span>
            </div>
          )}
        </div>

        <div className="px-5 py-3.5 border-t border-slate-200 dark:border-slate-800 flex justify-end gap-2">
          <button
            type="button"
            onClick={handleClose}
            className="px-4 py-2 text-xs font-medium border border-slate-200 dark:border-slate-700 rounded-lg hover:bg-slate-50 dark:hover:bg-slate-800"
          >
            {L('বাতিল', 'Cancel', 'रद्द', 'منسوخ')}
          </button>
          <button
            type="submit"
            disabled={busy || selectedItems.length === 0 || totalRefund <= 0}
            className="inline-flex items-center gap-1.5 px-5 py-2 text-xs font-semibold bg-amber-600 hover:bg-amber-700 text-white rounded-lg disabled:opacity-50"
          >
            <CheckCircle2 className="w-3.5 h-3.5" />
            {busy
              ? L('প্রসেস হচ্ছে...', 'Processing...', 'प्रोसेसिंग...', 'پروسیسنگ...')
              : L('ক্রেডিট নোট ও স্টক আপডেট', 'Confirm Return & Credit Note', 'रिटर्न पुष्टि करें', 'ریٹرن کی تصدیق کریں')}
          </button>
        </div>
      </form>
    </div>
  );
}

interface SaleReturnsArchiveProps {
  lang: LangCode;
  isAdminView: boolean;
  settings: StoreSettings;
  saleReturns: SaleReturn[];
  onRefresh: () => Promise<void>;
}

export function SaleReturnsArchive({
  lang,
  isAdminView,
  settings,
  saleReturns,
  onRefresh,
}: SaleReturnsArchiveProps) {
  const L = makeL(lang);
  const [search, setSearch] = useState('');
  const [printNote, setPrintNote] = useState<SaleReturn | null>(null);
  const [busyId, setBusyId] = useState('');
  const [feedback, setFeedback] = useState('');
  useBackHandler(Boolean(printNote), () => setPrintNote(null));

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return saleReturns;
    return saleReturns.filter(
      (r) =>
        r.creditNoteNo.toLowerCase().includes(q) ||
        r.memoNo.toLowerCase().includes(q) ||
        r.customerName.toLowerCase().includes(q) ||
        (r.customerPhone || '').toLowerCase().includes(q)
    );
  }, [saleReturns, search]);

  const totalReturnedAmount = useMemo(
    () => saleReturns.reduce((s, r) => s + (Number(r.totalAmount) || 0), 0),
    [saleReturns]
  );

  const handleDelete = async (ret: SaleReturn) => {
    setBusyId(ret.id);
    try {
      await deleteSaleReturn(ret.id);
      setFeedback(L('ক্রেডিট নোট মুছে ফেলা হয়েছে।', 'Credit note deleted.', 'हटाया गया।', 'حذف ہو گیا۔'));
      await onRefresh();
    } catch (err) {
      setFeedback(formatUserError(err, lang));
    } finally {
      setBusyId('');
    }
  };

  const settlementLabel = (s: SaleReturnSettlement) =>
    s === 'reduce_due'
      ? L('বাকি কমানো', 'Due Deducted', 'बकाया घटा', 'بقایا کم')
      : s === 'cash_refund'
        ? L('ক্যাশ রিফান্ড', 'Cash Refund', 'नकद रिफंड', 'نقد ریفنڈ')
        : L('স্টোর ক্রেডিট', 'Store Credit', 'स्टोर क्रेडिट', 'اسٹور کریڈٹ');

  return (
    <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden">
      <div className="p-4 border-b border-slate-200 dark:border-slate-800 flex flex-wrap items-center justify-between gap-3">
        <div>
          <h3 className="text-sm font-semibold text-slate-900 dark:text-white flex items-center gap-2">
            <RotateCcw className="w-4 h-4 text-amber-600" />
            {L('সেলস রিটার্ন ও ক্রেডিট নোট তালিকা', 'Sales Returns & Credit Notes', 'बिक्री रिटर्न व क्रेडिट नोट', 'سیلز ریٹرن اور کریڈٹ نوٹس')}
          </h3>
          <p className="text-[11px] text-slate-500 mt-0.5 tabular-nums">
            {L(
              `মোট ${saleReturns.length}টি রিটার্ন · মোট মূল্য ${formatBdt(totalReturnedAmount)}`,
              `${saleReturns.length} return(s) · Total ${formatBdt(totalReturnedAmount)}`,
              `${saleReturns.length} रिटर्न · ${formatBdt(totalReturnedAmount)}`,
              `${saleReturns.length} ریٹرن · ${formatBdt(totalReturnedAmount)}`
            )}
          </p>
        </div>
        <div className="relative w-full sm:w-64">
          <Search className="w-3.5 h-3.5 text-slate-400 absolute start-3 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder={L('CN নং / মেমো / কাস্টমার...', 'Search CN / memo / customer...', 'खोजें...', 'تلاش...')}
            className="w-full ps-8 pe-3 py-1.5 text-xs border border-slate-200 dark:border-slate-700 rounded-lg bg-slate-50 dark:bg-slate-950"
          />
        </div>
      </div>

      {feedback && (
        <div className="mx-4 mt-3 p-2.5 rounded-lg bg-slate-100 dark:bg-slate-800 text-xs font-medium">
          {feedback}
        </div>
      )}

      {filtered.length === 0 ? (
        <div className="p-10 text-center text-xs text-slate-500">
          {L(
            'এখনো কোনো আংশিক সেলস রিটার্ন নেই। মেমো হিস্ট্রি ট্যাব থেকে যেকোনো মেমোর পাশে "রিটার্ন" বাটনে ক্লিক করুন।',
            'No partial sales returns yet. Use the "Return" button on any memo in Memo History.',
            'अभी कोई रिटर्न नहीं है। मेमो हिस्ट्री से "रिटर्न" बटन दबाएं।',
            'ابھی کوئی ریٹرن نہیں ہے۔ میمو ہسٹری سے "ریٹرن" بٹن دبائیں۔'
          )}
        </div>
      ) : (
        <div className="overflow-x-auto">
          <table className="w-full text-xs">
            <thead className="bg-slate-50 dark:bg-slate-950 text-slate-500 border-b border-slate-200 dark:border-slate-800">
              <tr>
                <th className="px-3.5 py-2.5 text-start">Credit Note</th>
                <th className="px-3.5 py-2.5 text-start">Memo / Customer</th>
                <th className="px-3.5 py-2.5 text-start">Items</th>
                <th className="px-3.5 py-2.5 text-start">Settlement</th>
                <th className="px-3.5 py-2.5 text-end">Amount</th>
                <th className="px-3.5 py-2.5 text-end">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
              {filtered.map((ret) => {
                const waText = [
                  `*CREDIT NOTE: ${ret.creditNoteNo}*`,
                  `${settings.shopName}`,
                  `Ref Memo: ${ret.memoNo}`,
                  `Customer: ${ret.customerName}`,
                  `Items: ${ret.items.map((i) => `${i.modelName} x${i.qty}`).join(', ')}`,
                  `Refund/Credit: ${formatBdt(ret.totalAmount)} (${settlementLabel(ret.settlement)})`,
                  ret.reason ? `Reason: ${ret.reason}` : '',
                ]
                  .filter(Boolean)
                  .join('\n');

                return (
                  <tr key={ret.id} className="hover:bg-slate-50/60 dark:hover:bg-slate-800/30">
                    <td className="px-3.5 py-2.5">
                      <div className="font-semibold text-slate-900 dark:text-white tabular-nums">
                        {ret.creditNoteNo}
                      </div>
                      <div className="text-[10px] text-slate-500">
                        {formatDateTime(ret.createdAt)}
                      </div>
                    </td>
                    <td className="px-3.5 py-2.5">
                      <div className="font-medium">{ret.customerName}</div>
                      <div className="text-[10px] text-slate-500 tabular-nums">
                        {ret.memoNo} {ret.branchName ? `· ${ret.branchName}` : ''}
                      </div>
                    </td>
                    <td className="px-3.5 py-2.5 text-[11px] text-slate-600 dark:text-slate-300">
                      {ret.items.map((i) => `${i.modelName} ×${i.qty}`).join(', ')}
                    </td>
                    <td className="px-3.5 py-2.5">
                      <span className="inline-block px-2 py-0.5 rounded bg-amber-50 dark:bg-amber-950/40 text-amber-800 dark:text-amber-300 text-[10px] font-semibold">
                        {settlementLabel(ret.settlement)}
                      </span>
                    </td>
                    <td className="px-3.5 py-2.5 text-end font-semibold tabular-nums">
                      {formatBdt(ret.totalAmount)}
                    </td>
                    <td className="px-3.5 py-2.5 text-end">
                      <div className="inline-flex items-center gap-1">
                        <button
                          type="button"
                          onClick={() => setPrintNote(ret)}
                          className="p-1.5 rounded-lg border border-slate-200 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800"
                          title="Print Credit Note"
                        >
                          <Printer className="w-3.5 h-3.5" />
                        </button>
                        {ret.customerPhone && (
                          <a
                            href={buildWhatsAppUrl(ret.customerPhone, waText)}
                            target="_blank"
                            rel="noreferrer"
                            className="p-1.5 rounded-lg border border-emerald-200 dark:border-emerald-800 text-emerald-700 dark:text-emerald-300 hover:bg-emerald-50 dark:hover:bg-emerald-950/40"
                            title="Share via WhatsApp"
                          >
                            <MessageCircle className="w-3.5 h-3.5" />
                          </a>
                        )}
                        {isAdminView && (
                          <button
                            type="button"
                            disabled={busyId === ret.id}
                            onClick={() => handleDelete(ret)}
                            className="p-1.5 rounded-lg border border-red-200 dark:border-red-900 text-red-600 hover:bg-red-50 dark:hover:bg-red-950/40 disabled:opacity-50"
                            title="Delete"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        )}
                      </div>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}

      {/* Printable Credit Note Modal */}
      {printNote && (
        <div className="fixed inset-0 z-50 bg-slate-950/75 flex items-center justify-center p-4 overflow-y-auto">
          <div className="bg-white text-slate-900 rounded-xl w-full max-w-lg p-6 shadow-2xl space-y-4">
            <div className="flex items-start justify-between border-b border-slate-200 pb-3">
              <div>
                <div className="text-lg font-bold">{settings.shopName}</div>
                <div className="text-xs text-slate-500">
                  {settings.address} {settings.phone ? `· ${settings.phone}` : ''}
                </div>
              </div>
              <div className="text-end">
                <div className="text-xs font-bold uppercase tracking-wide text-amber-700">
                  CREDIT NOTE
                </div>
                <div className="text-sm font-bold tabular-nums">{printNote.creditNoteNo}</div>
                <div className="text-[11px] text-slate-500">Ref: {printNote.memoNo}</div>
              </div>
            </div>

            <div className="grid grid-cols-2 gap-2 text-xs">
              <div>
                <div className="text-slate-500">Customer</div>
                <div className="font-semibold">{printNote.customerName}</div>
                {printNote.customerPhone && <div>{printNote.customerPhone}</div>}
              </div>
              <div className="text-end">
                <div className="text-slate-500">Date &amp; Settlement</div>
                <div className="font-semibold">{formatDateTime(printNote.createdAt)}</div>
                <div>{settlementLabel(printNote.settlement)}</div>
              </div>
            </div>

            <table className="w-full text-xs border border-slate-200">
              <thead className="bg-slate-100">
                <tr>
                  <th className="px-2.5 py-1.5 text-start">Item</th>
                  <th className="px-2.5 py-1.5 text-end">Qty</th>
                  <th className="px-2.5 py-1.5 text-end">Rate</th>
                  <th className="px-2.5 py-1.5 text-end">Total</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200">
                {printNote.items.map((i, idx) => (
                  <tr key={idx}>
                    <td className="px-2.5 py-1.5">
                      {i.brand} {i.modelName}
                    </td>
                    <td className="px-2.5 py-1.5 text-end tabular-nums">{i.qty}</td>
                    <td className="px-2.5 py-1.5 text-end tabular-nums">{formatBdt(i.unitPrice)}</td>
                    <td className="px-2.5 py-1.5 text-end tabular-nums font-medium">{formatBdt(i.lineTotal)}</td>
                  </tr>
                ))}
              </tbody>
            </table>

            <div className="flex justify-between items-center text-sm font-bold pt-2 border-t border-slate-200">
              <span>Total Credit / Refund</span>
              <span className="tabular-nums">{formatBdt(printNote.totalAmount)}</span>
            </div>

            {printNote.reason && (
              <div className="text-xs text-slate-600">
                Reason: {printNote.reason} {printNote.notes ? `· ${printNote.notes}` : ''}
              </div>
            )}

            <div className="no-print flex justify-end gap-2 pt-3 border-t border-slate-200">
              <button
                type="button"
                onClick={() => setPrintNote(null)}
                className="px-4 py-1.5 text-xs font-medium border border-slate-300 rounded-lg"
              >
                {L('বন্ধ করুন', 'Close', 'बंद करें', 'بند کریں')}
              </button>
              <button
                type="button"
                onClick={() => window.print()}
                className="inline-flex items-center gap-1.5 px-4 py-1.5 text-xs font-semibold bg-blue-600 text-white rounded-lg"
              >
                <Printer className="w-3.5 h-3.5" />
                {L('প্রিন্ট করুন', 'Print', 'प्रिंट', 'پرنٹ')}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
