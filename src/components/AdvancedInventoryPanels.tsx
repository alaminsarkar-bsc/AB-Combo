import {
  AlertTriangle,
  BarChart3,
  Camera,
  Check,
  ClipboardCheck,
  Download,
  History,
  Layers,
  Minus,
  PackagePlus,
  Plus,
  RotateCcw,
  ScanBarcode,
  Search,
  Trash2,
  X,
} from 'lucide-react';
import { useMemo, useState } from 'react';
import { makeL } from '../i18n';
import { useBackHandler } from '../hooks/useMobileBack';
import {
  applyStocktakeAdjustments,
  deleteProductBundle,
  saveProduct,
  saveProductBundle,
  writeOffDamagedStock,
} from '../services/erpService';
import type {
  BundleComponent,
  ChinaShipment,
  LangCode,
  LocalPurchase,
  Product,
  ProductBatch,
  ProductBundle,
  PurchaseReturn,
  SaleMemo,
  StockAdjustment,
  StockAdjustmentReason,
  StockMovement,
  StockTransfer,
} from '../types';
import { exportCsvFile, formatBdt, formatDateTime, getActiveCurrencySymbol } from '../utils/format';
import { formatUserError } from '../utils/friendlyError';
import {
  buildHybridStockCard,
  computeBundleCost,
  computeBundleMaxQty,
  computeInventoryAnalytics,
} from '../utils/inventoryAnalytics';
import { CameraScannerModal, useBarcodeWedge } from './BarcodeTools';

// ------------------------------------------------------------------
// 1. Physical Stocktake / Audit & Damage Write-Off Panel
// ------------------------------------------------------------------
interface StocktakePanelProps {
  lang: LangCode;
  isAdminView: boolean;
  orgId: string;
  uid: string;
  userName: string;
  products: Product[];
  stockAdjustments: StockAdjustment[];
  defaultBranchId?: string;
  onRefresh: () => Promise<void>;
}

const REASON_LABELS: Record<StockAdjustmentReason, { en: string; bn: string; hi: string; ur: string }> = {
  stocktake: { en: 'Physical Audit', bn: 'স্টক অডিট', hi: 'भौतिक ऑडिट', ur: 'فزیکل آڈٹ' },
  damaged: { en: 'Damaged / Broken', bn: 'নষ্ট / ড্যামেজ', hi: 'क्षतिग्रस्त / टूटा', ur: 'خراب / ٹوٹا ہوا' },
  expired: { en: 'Expired', bn: 'মেয়াদোত্তীর্ণ', hi: 'समाप्त (Expired)', ur: 'میعاد ختم' },
  theft_loss: { en: 'Missing / Loss', bn: 'হারানো / ঘাটতি', hi: 'गुम / कमी', ur: 'گمشدہ / کمی' },
  found: { en: 'Extra Found', bn: 'অতিরিক্ত পাওয়া গেছে', hi: 'अतिरिक्त मिला', ur: 'اضافی ملا' },
  manual: { en: 'Manual Correction', bn: 'ম্যানুয়াল সংশোধন', hi: 'मैनुअल सुधार', ur: 'دستی درستگی' },
};

export function StocktakePanel({
  lang,
  isAdminView,
  orgId,
  uid,
  userName,
  products,
  stockAdjustments,
  defaultBranchId,
  onRefresh,
}: StocktakePanelProps) {
  const L = makeL(lang);
  const [search, setSearch] = useState('');
  const [categoryFilter, setCategoryFilter] = useState('ALL');
  const [showCamera, setShowCamera] = useState(false);
  const [lastScannedId, setLastScannedId] = useState('');
  const [counts, setCounts] = useState<Record<string, string>>({});
  const [reason, setReason] = useState<StockAdjustmentReason>('stocktake');
  const [notes, setNotes] = useState('');
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState('');
  const [onlyChanged, setOnlyChanged] = useState(false);

  const categories = useMemo(() => {
    const set = new Set<string>();
    products.forEach((p) => {
      if (p.partType?.trim()) set.add(p.partType.trim());
    });
    return Array.from(set).sort();
  }, [products]);

  const handleScanCode = (code: string) => {
    const clean = code.trim().toLowerCase();
    if (!clean) return;
    const match = products.find(
      (p) => p.barcode.toLowerCase() === clean || p.sku.toLowerCase() === clean
    );
    if (!match) {
      setMsg(
        L(
          `বারকোড পাওয়া যায়নি: ${code}`,
          `Barcode not found: ${code}`,
          `बारकोड नहीं मिला: ${code}`,
          `بارکوڈ نہیں ملا: ${code}`
        )
      );
      return;
    }
    setCounts((prev) => {
      const current = prev[match.id] !== undefined && prev[match.id] !== '' ? Number(prev[match.id]) : 0;
      const next = Number.isFinite(current) ? current + 1 : 1;
      return { ...prev, [match.id]: String(next) };
    });
    setLastScannedId(match.id);
    window.setTimeout(() => {
      setLastScannedId((cur) => (cur === match.id ? '' : cur));
    }, 3000);
    setMsg(
      L(
        `স্ক্যান করা হয়েছে: ${match.brand} ${match.modelName} (+1)`,
        `Scanned: ${match.brand} ${match.modelName} (+1)`,
        `स्कैन किया गया: ${match.brand} ${match.modelName} (+1)`,
        `اسکین ہو گیا: ${match.brand} ${match.modelName} (+1)`
      )
    );
  };

  // USB barcode wedge scanner increments physical count by +1 automatically
  useBarcodeWedge(handleScanCode, !showCamera);

  const rows = useMemo(() => {
    const q = search.trim().toLowerCase();
    return products
      .filter((p) => {
        if (categoryFilter !== 'ALL' && (p.partType || '').trim() !== categoryFilter) {
          return false;
        }
        if (onlyChanged) {
          const val = counts[p.id];
          if (val === undefined || val === '') return false;
          if (Math.max(0, Math.round(Number(val))) === p.stockQty) return false;
        }
        if (!q) return true;
        return (
          p.modelName.toLowerCase().includes(q) ||
          p.sku.toLowerCase().includes(q) ||
          p.barcode.toLowerCase().includes(q) ||
          p.brand.toLowerCase().includes(q)
        );
      })
      .map((p) => {
        const raw = counts[p.id];
        const hasCount = raw !== undefined && raw !== '';
        const counted = hasCount ? Math.max(0, Math.round(Number(raw) || 0)) : p.stockQty;
        const variance = hasCount ? counted - p.stockQty : 0;
        const varianceVal = variance * (p.landedCostBdt || 0);
        return { p, hasCount, counted, variance, varianceVal };
      });
  }, [products, search, categoryFilter, counts, onlyChanged]);

  const changedEntries = useMemo(
    () =>
      products
        .filter((p) => {
          const raw = counts[p.id];
          if (raw === undefined || raw === '') return false;
          return Math.max(0, Math.round(Number(raw) || 0)) !== p.stockQty;
        })
        .map((p) => ({
          product: p,
          countedQty: Math.max(0, Math.round(Number(counts[p.id]) || 0)),
          reason,
          notes,
        })),
    [products, counts, reason, notes]
  );

  const totalVarianceQty = changedEntries.reduce(
    (sum, it) => sum + (it.countedQty - it.product.stockQty),
    0
  );
  const totalVarianceBdt = changedEntries.reduce(
    (sum, it) => sum + (it.countedQty - it.product.stockQty) * (it.product.landedCostBdt || 0),
    0
  );

  const damagedProducts = useMemo(
    () => products.filter((p) => (p.damagedQty || 0) > 0),
    [products]
  );

  const handleApply = async () => {
    if (changedEntries.length === 0) return;
    setBusy(true);
    setMsg('');
    try {
      const adjNo = `AUD-${String(Date.now()).slice(-6)}`;
      const count = await applyStocktakeAdjustments({
        orgId,
        uid,
        userName,
        adjustmentNo: adjNo,
        items: changedEntries,
        defaultBranchId,
      });
      setCounts({});
      setNotes('');
      setMsg(
        L(
          `${count}টি পণ্যের স্টক অডিট অ্যাডজাস্টমেন্ট (${adjNo}) সফলভাবে সম্পন্ন হয়েছে।`,
          `Applied ${count} stock audit adjustment(s) under ${adjNo}.`,
          `${count} उत्पाद का स्टॉक ऑडिट समायोजन (${adjNo}) सफलतापूर्वक लागू हुआ।`,
          `${count} پروڈکٹس کی اسٹاک آڈٹ ایڈجسٹمنٹ (${adjNo}) کامیابی سے ہو گئی۔`
        )
      );
      await onRefresh();
    } catch (err) {
      setMsg(
        formatUserError(
          err,
          lang,
          L('অ্যাডজাস্টমেন্ট সেভ করা যায়নি।', 'Failed to apply adjustment.', 'समायोजन लागू नहीं हो सका।', 'ایڈجسٹمنٹ لاگو نہیں ہو سکی۔')
        )
      );
    } finally {
      setBusy(false);
    }
  };

  const handleWriteOff = async (p: Product, writeReason: 'damaged' | 'expired') => {
    if (!isAdminView || p.damagedQty <= 0) return;
    setBusy(true);
    setMsg('');
    try {
      await writeOffDamagedStock({
        orgId,
        uid,
        userName,
        product: p,
        qty: p.damagedQty,
        reason: writeReason,
        notes: `Cleared from damaged counter (${p.damagedQty} pcs)`,
      });
      setMsg(
        L(
          `${p.brand} ${p.modelName}-এর ${p.damagedQty} পিস ড্যামেজ স্টক লস হিসেবে রাইট-অফ করা হয়েছে।`,
          `Wrote off ${p.damagedQty} damaged unit(s) of ${p.brand} ${p.modelName}.`,
          `${p.brand} ${p.modelName} की ${p.damagedQty} क्षतिग्रस्त इकाई राइट-ऑफ की गई।`,
          `${p.brand} ${p.modelName} کی ${p.damagedQty} خراب یونٹس رائٹ آف کر دی گئیں۔`
        )
      );
      await onRefresh();
    } catch (err) {
      setMsg(
        formatUserError(
          err,
          lang,
          L('রাইট-অফ করা যায়নি।', 'Write-off failed.', 'राइट-ऑफ विफल रहा।', 'رائٹ آف ناکام رہا۔')
        )
      );
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="space-y-5">
      {/* Audit Controls */}
      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-4 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h3 className="text-sm font-semibold flex items-center gap-2 text-slate-900 dark:text-white">
              <ClipboardCheck className="w-4 h-4 text-blue-600" />
              {L(
                'ফিজিক্যাল স্টক অডিট / স্টকটেক (Stocktake)',
                'Physical Stocktake & Variance Audit',
                'भौतिक स्टॉकटेक व अंतर ऑडिट',
                'فزیکل اسٹاک ٹیک اور فرق آڈٹ'
              )}
            </h3>
            <p className="text-xs text-slate-500 mt-0.5">
              {L(
                'বারকোড স্ক্যান করুন (প্রতি স্ক্যানে +১) অথবা আসল কাউন্ট লিখে স্টকের কম-বেশি (Variance) সমন্বয় করুন।',
                'Scan barcodes (+1 per scan) or type physical counts to reconcile system stock with reason codes.',
                'बारकोड स्कैन करें (प्रति स्कैन +1) या भौतिक गिनती लिखकर स्टॉक का मिलान करें।',
                'بارکوڈ اسکین کریں (+1 فی اسکین) یا اصل گنتی لکھ کر اسٹاک برابر کریں۔'
              )}
            </p>
          </div>
          <div className="flex items-center gap-3 text-xs font-mono tabular-nums">
            <span className="text-slate-500">
              {changedEntries.length} {L('আইটেম পরিবর্তন', 'changed', 'बदले गए', 'تبدیل شدہ')}
            </span>
            <span aria-hidden="true" className="text-slate-300 dark:text-slate-700">·</span>
            <span className={totalVarianceQty < 0 ? 'text-red-600 font-semibold' : totalVarianceQty > 0 ? 'text-emerald-600 font-semibold' : 'text-slate-600 dark:text-slate-300'}>
              {totalVarianceQty > 0 ? `+${totalVarianceQty}` : totalVarianceQty} pcs ({formatBdt(totalVarianceBdt)})
            </span>
          </div>
        </div>

        {msg && (
          <div className="p-3 rounded-lg bg-blue-50 dark:bg-blue-950/30 border border-blue-200 dark:border-blue-800 text-xs text-blue-800 dark:text-blue-200">
            {msg}
          </div>
        )}

        <div className="grid grid-cols-1 md:grid-cols-12 gap-2.5 text-xs">
          <div className="md:col-span-4 relative flex items-center gap-1.5">
            <div className="relative flex-1">
              <Search className="w-3.5 h-3.5 text-slate-400 absolute start-3 top-2.5" />
              <input
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' && search.trim()) {
                    const exact = products.find(
                      (p) =>
                        p.barcode.toLowerCase() === search.trim().toLowerCase() ||
                        p.sku.toLowerCase() === search.trim().toLowerCase()
                    );
                    if (exact) {
                      e.preventDefault();
                      handleScanCode(search);
                      setSearch('');
                    }
                  }
                }}
                placeholder={L('মডেল, SKU বা বারকোড খুঁজুন...', 'Search model, SKU, barcode...', 'मॉडल, SKU या बारकोड खोजें...', 'ماڈل، SKU یا بارکوڈ تلاش کریں...')}
                className="w-full ps-8 pe-3 py-2 border border-slate-200 dark:border-slate-700 rounded-lg bg-slate-50 dark:bg-slate-950 text-slate-900 dark:text-white"
              />
            </div>
            <button
              type="button"
              onClick={() => setShowCamera(true)}
              title={L('ক্যামেরা বারকোড স্ক্যান (+১)', 'Camera Scan (+1)', 'कैमरा स्कैन (+1)', 'کیمرہ اسکین (+1)')}
              className="inline-flex items-center gap-1 px-2.5 py-2 rounded-lg bg-slate-900 dark:bg-slate-800 hover:opacity-90 text-white font-semibold whitespace-nowrap shrink-0"
            >
              <Camera className="w-3.5 h-3.5" />
              <span className="hidden sm:inline">{L('স্ক্যান', 'Scan', 'स्कैन', 'اسکین')}</span>
            </button>
          </div>
          <select
            value={categoryFilter}
            onChange={(e) => setCategoryFilter(e.target.value)}
            className="md:col-span-2 px-3 py-2 border border-slate-200 dark:border-slate-700 rounded-lg bg-white dark:bg-slate-950 text-slate-900 dark:text-white"
          >
            <option value="ALL">{L('সব ক্যাটাগরি', 'All Categories', 'सभी श्रेणियां', 'تمام کیٹیگریز')}</option>
            {categories.map((cat) => (
              <option key={cat} value={cat}>
                {cat}
              </option>
            ))}
          </select>
          <select
            value={reason}
            onChange={(e) => setReason(e.target.value as StockAdjustmentReason)}
            className="md:col-span-2 px-3 py-2 border border-slate-200 dark:border-slate-700 rounded-lg bg-white dark:bg-slate-950 text-slate-900 dark:text-white"
          >
            {(Object.keys(REASON_LABELS) as StockAdjustmentReason[]).map((k) => (
              <option key={k} value={k}>
                {L(REASON_LABELS[k].bn, REASON_LABELS[k].en, REASON_LABELS[k].hi, REASON_LABELS[k].ur)}
              </option>
            ))}
          </select>
          <input
            value={notes}
            onChange={(e) => setNotes(e.target.value)}
            placeholder={L('মন্তব্য (ঐচ্ছিক)...', 'Audit remark (optional)...', 'ऑडिट टिप्पणी (वैकल्पिक)...', 'آڈٹ نوٹ (اختیاری)...')}
            className="md:col-span-4 px-3 py-2 border border-slate-200 dark:border-slate-700 rounded-lg bg-slate-50 dark:bg-slate-950 text-slate-900 dark:text-white"
          />
        </div>

        <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => setOnlyChanged((v) => !v)}
              className={`px-3 py-1.5 rounded-lg border font-medium whitespace-nowrap ${
                onlyChanged
                  ? 'bg-slate-900 text-white border-slate-900 dark:bg-slate-100 dark:text-slate-900'
                  : 'border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300'
              }`}
            >
              {L('শুধু পরিবর্তিত', 'Changed Only', 'केवल बदले हुए', 'صرف تبدیل شدہ')}
            </button>
            {Object.keys(counts).length > 0 && (
              <button
                type="button"
                onClick={() => {
                  setCounts({});
                  setMsg('');
                }}
                className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 whitespace-nowrap"
              >
                <RotateCcw className="w-3.5 h-3.5" />
                {L('সব কাউন্ট মুছুন', 'Clear Counts', 'गिनती साफ करें', 'گنتی صاف کریں')}
              </button>
            )}
          </div>
          <button
            type="button"
            disabled={busy || changedEntries.length === 0}
            onClick={handleApply}
            className="inline-flex items-center gap-1.5 px-4 py-2 bg-blue-600 hover:bg-blue-700 text-white font-semibold rounded-lg disabled:opacity-50 whitespace-nowrap"
          >
            <Check className="w-3.5 h-3.5" />
            {busy ? '...' : L('সমন্বয় সেভ (Approve & Adjust)', 'Approve & Adjust', 'ऑडिट लागू करें', 'آڈٹ محفوظ کریں')}
          </button>
        </div>

        <CameraScannerModal
          open={showCamera}
          onClose={() => setShowCamera(false)}
          onDetected={(code) => {
            handleScanCode(code);
          }}
        />

        <div className="overflow-x-auto border border-slate-200 dark:border-slate-800 rounded-lg">
          <table className="w-full text-xs">
            <thead className="bg-slate-50 dark:bg-slate-950 text-slate-500 border-b border-slate-200 dark:border-slate-800">
              <tr>
                <th className="text-start px-3 py-2.5 font-medium">{L('পণ্য', 'Product', 'उत्पाद', 'پروڈکٹ')}</th>
                <th className="text-end px-3 py-2.5 font-medium">{L('সিস্টেম স্টক', 'System Qty', 'सिस्टम स्टॉक', 'سسٹم اسٹاک')}</th>
                <th className="text-end px-3 py-2.5 font-medium">{L('আসল কাউন্ট', 'Physical Count', 'भौतिक गिनती', 'اصل گنتی')}</th>
                <th className="text-end px-3 py-2.5 font-medium">{L('পার্থক্য (Variance)', 'Variance', 'अंतर', 'فرق')}</th>
                <th className="text-end px-3 py-2.5 font-medium">{L('ভ্যালু প্রভাব', 'Value Impact', 'मूल्य प्रभाव', 'مالیت کا اثر')}</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
              {rows.slice(0, 120).map(({ p, hasCount, variance, varianceVal }) => (
                <tr
                  key={p.id}
                  className={
                    lastScannedId === p.id
                      ? 'bg-emerald-50 dark:bg-emerald-950/40 transition-colors'
                      : 'hover:bg-slate-50/70 dark:hover:bg-slate-800/40'
                  }
                >
                  <td className="px-3 py-2">
                    <div className="font-medium text-slate-900 dark:text-white">
                      {p.brand} {p.modelName}
                    </div>
                    <div className="text-[11px] font-mono text-slate-500">
                      {p.sku} · {p.barcode}
                    </div>
                  </td>
                  <td className="px-3 py-2 text-end font-mono tabular-nums text-slate-600 dark:text-slate-300">
                    {p.stockQty} {p.baseUnit || 'pcs'}
                  </td>
                  <td className="px-3 py-2 text-end">
                    <div className="inline-flex items-center gap-1 justify-end">
                      <button
                        type="button"
                        onClick={() =>
                          setCounts((prev) => {
                            const cur = prev[p.id] !== undefined && prev[p.id] !== '' ? Number(prev[p.id]) : p.stockQty;
                            return { ...prev, [p.id]: String(Math.max(0, Math.round(cur) - 1)) };
                          })
                        }
                        className="w-6 h-6 inline-flex items-center justify-center rounded border border-slate-200 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800 text-slate-700 dark:text-slate-200"
                        aria-label="Decrease count"
                      >
                        <Minus className="w-3 h-3" />
                      </button>
                      <input
                        type="number"
                        min={0}
                        placeholder={String(p.stockQty)}
                        value={counts[p.id] ?? ''}
                        onChange={(e) =>
                          setCounts((prev) => ({ ...prev, [p.id]: e.target.value }))
                        }
                        className="w-16 sm:w-20 text-end font-mono tabular-nums px-1.5 py-1 border border-slate-200 dark:border-slate-700 rounded bg-white dark:bg-slate-950 text-slate-900 dark:text-white"
                      />
                      <button
                        type="button"
                        onClick={() =>
                          setCounts((prev) => {
                            const cur = prev[p.id] !== undefined && prev[p.id] !== '' ? Number(prev[p.id]) : p.stockQty;
                            return { ...prev, [p.id]: String(Math.max(0, Math.round(cur) + 1)) };
                          })
                        }
                        className="w-6 h-6 inline-flex items-center justify-center rounded border border-slate-200 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800 text-slate-700 dark:text-slate-200"
                        aria-label="Increase count"
                      >
                        <Plus className="w-3 h-3" />
                      </button>
                    </div>
                  </td>
                  <td className={`px-3 py-2 text-end font-mono tabular-nums font-semibold ${
                    !hasCount || variance === 0
                      ? 'text-slate-400'
                      : variance < 0
                      ? 'text-red-600 dark:text-red-400'
                      : 'text-emerald-600 dark:text-emerald-400'
                  }`}>
                    {hasCount ? (variance > 0 ? `+${variance}` : variance) : '-'}
                  </td>
                  <td className={`px-3 py-2 text-end font-mono tabular-nums ${
                    !hasCount || variance === 0
                      ? 'text-slate-400'
                      : varianceVal < 0
                      ? 'text-red-600 dark:text-red-400'
                      : 'text-emerald-600 dark:text-emerald-400'
                  }`}>
                    {hasCount && variance !== 0 ? formatBdt(varianceVal) : '-'}
                  </td>
                </tr>
              ))}
              {rows.length === 0 && (
                <tr>
                  <td colSpan={5} className="px-3 py-8 text-center text-slate-500">
                    {L('কোনো পণ্য পাওয়া যায়নি।', 'No matching items found.', 'कोई उत्पाद नहीं मिला।', 'کوئی پروڈکٹ نہیں ملا۔')}
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* Damaged Stock Write-Off Queue */}
      {isAdminView && damagedProducts.length > 0 && (
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-4 space-y-3">
          <div className="flex items-center justify-between gap-2">
            <div>
              <h4 className="text-sm font-semibold flex items-center gap-2 text-red-600 dark:text-red-400">
                <AlertTriangle className="w-4 h-4" />
                {L(
                  'ড্যামেজ / নষ্ট স্টক রাইট-অফ (লস এন্ট্রি)',
                  'Damaged / Scrap Stock Write-Off',
                  'क्षतिग्रस्त / खराब स्टॉक राइट-ऑफ',
                  'خراب / ڈیمج اسٹاک رائٹ آف'
                )}
              </h4>
              <p className="text-xs text-slate-500">
                {L(
                  'ড্যামেজ কাউন্টার থেকে স্থায়ীভাবে বাদ দিয়ে নন-ক্যাশ লস হিসেবে লাভ-ক্ষতি (P&L)-এ হিসাব করুন (ক্যাশ ড্রয়ার ঠিক থাকবে)।',
                  'Write off damaged units into non-cash stock loss for P&L without distorting physical cash drawer balance.',
                  'कैश ड्रॉअर को प्रभावित किए बिना क्षतिग्रस्त इकाइयों को नॉन-कैश हानि के रूप में P&L में लिखें।',
                  'کیش دراز پر اثر ڈالے بغیر خراب یونٹس کو نان کیش نقصان کے طور پر P&L میں شامل کریں۔'
                )}
              </p>
            </div>
          </div>
          <div className="divide-y divide-slate-100 dark:divide-slate-800">
            {damagedProducts.map((p) => (
              <div key={p.id} className="py-2.5 flex flex-wrap items-center justify-between gap-3 text-xs">
                <div>
                  <div className="font-medium text-slate-900 dark:text-white">
                    {p.brand} {p.modelName}
                  </div>
                  <div className="text-[11px] font-mono text-slate-500">
                    {p.damagedQty} damaged · Est. loss {formatBdt(p.damagedQty * (p.landedCostBdt || 0))}
                  </div>
                </div>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => handleWriteOff(p, 'damaged')}
                    className="px-3 py-1.5 rounded-lg bg-red-600 hover:bg-red-700 text-white font-semibold disabled:opacity-50"
                  >
                    {L('ড্যামেজ রাইট-অফ', 'Write Off Damaged', 'क्षतिग्रस्त राइट-ऑफ', 'خراب رائٹ آف')}
                  </button>
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => handleWriteOff(p, 'expired')}
                    className="px-3 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800 font-medium disabled:opacity-50"
                  >
                    {L('মেয়াদোত্তীর্ণ', 'Mark Expired', 'समाप्त चिन्हित करें', 'میعاد ختم لکھیں')}
                  </button>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Adjustment History */}
      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-4 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h4 className="text-sm font-semibold text-slate-900 dark:text-white">
            {L('স্টক অডিট ও রাইট-অফ ইতিহাস', 'Adjustment & Write-Off History', 'समायोजन व राइट-ऑफ इतिहास', 'ایڈجسٹمنٹ اور رائٹ آف تاریخ')} ({stockAdjustments.length})
          </h4>
          <button
            type="button"
            onClick={() =>
              exportCsvFile(
                'hishabdesk_stock_adjustments.csv',
                ['Adj No', 'SKU', 'Product', 'System Qty', 'Counted Qty', 'Variance Qty', 'Variance Amount', 'Reason', 'Notes', 'By', 'Date'],
                stockAdjustments.map((a) => [
                  a.adjustmentNo,
                  a.sku,
                  `${a.brand} ${a.modelName}`,
                  a.systemQty,
                  a.countedQty,
                  a.varianceQty,
                  a.varianceValueBdt,
                  a.reason,
                  a.notes || '',
                  a.createdByName || '',
                  formatDateTime(a.createdAt),
                ])
              )
            }
            className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium border border-slate-200 dark:border-slate-700 rounded-lg hover:bg-slate-50 dark:hover:bg-slate-800"
          >
            <Download className="w-3.5 h-3.5" />
            CSV
          </button>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-xs">
            <thead className="bg-slate-50 dark:bg-slate-950 text-slate-500 border-y border-slate-200 dark:border-slate-800">
              <tr>
                <th className="text-start px-3 py-2 font-medium">Ref</th>
                <th className="text-start px-3 py-2 font-medium">{L('পণ্য ও কারণ', 'Product & Reason', 'उत्पाद व कारण', 'پروڈکٹ اور وجہ')}</th>
                <th className="text-end px-3 py-2 font-medium">Sys → New</th>
                <th className="text-end px-3 py-2 font-medium">{L('পার্থক্য', 'Variance', 'अंतर', 'فرق')}</th>
                <th className="text-end px-3 py-2 font-medium">{L(`মূল্য (${getActiveCurrencySymbol()})`, `Value (${getActiveCurrencySymbol()})`, `मूल्य (${getActiveCurrencySymbol()})`, `مالیت (${getActiveCurrencySymbol()})`)}</th>
                <th className="text-end px-3 py-2 font-medium">{L('তারিখ', 'Date', 'तारीख', 'تاریخ')}</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
              {stockAdjustments.map((a) => (
                <tr key={a.id}>
                  <td className="px-3 py-2 font-mono text-slate-600 dark:text-slate-300">{a.adjustmentNo}</td>
                  <td className="px-3 py-2">
                    <div className="font-medium text-slate-900 dark:text-white">{a.brand} {a.modelName}</div>
                    <div className="text-[11px] text-slate-500">
                      {REASON_LABELS[a.reason]
                        ? L(REASON_LABELS[a.reason].bn, REASON_LABELS[a.reason].en, REASON_LABELS[a.reason].hi, REASON_LABELS[a.reason].ur)
                        : a.reason}
                      {a.notes ? ` · ${a.notes}` : ''}
                    </div>
                  </td>
                  <td className="px-3 py-2 text-end font-mono tabular-nums text-slate-600 dark:text-slate-300">
                    {a.systemQty} → {a.countedQty}
                  </td>
                  <td className={`px-3 py-2 text-end font-mono tabular-nums font-semibold ${a.varianceQty < 0 ? 'text-red-600' : 'text-emerald-600'}`}>
                    {a.varianceQty > 0 ? `+${a.varianceQty}` : a.varianceQty}
                  </td>
                  <td className={`px-3 py-2 text-end font-mono tabular-nums ${a.varianceValueBdt < 0 ? 'text-red-600' : 'text-emerald-600'}`}>
                    {formatBdt(a.varianceValueBdt)}
                  </td>
                  <td className="px-3 py-2 text-end text-[11px] text-slate-500 whitespace-nowrap">
                    {formatDateTime(a.createdAt)}
                  </td>
                </tr>
              ))}
              {stockAdjustments.length === 0 && (
                <tr>
                  <td colSpan={6} className="px-3 py-8 text-center text-slate-500">
                    {L('এখনো কোনো অডিট বা রাইট-অফ এন্ট্রি নেই।', 'No stock adjustments recorded yet.', 'अभी कोई स्टॉक समायोजन दर्ज नहीं है।', 'ابھی کوئی اسٹاک ایڈجسٹمنٹ درج نہیں ہے۔')}
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}

// ------------------------------------------------------------------
// 2. Dead Stock, Fast/Slow Moving, ABC & Days-of-Cover Analytics
// ------------------------------------------------------------------
interface InventoryAnalyticsPanelProps {
  lang: LangCode;
  isAdminView: boolean;
  products: Product[];
  sales: SaleMemo[];
}

export function InventoryAnalyticsPanel({
  lang,
  isAdminView,
  products,
  sales,
}: InventoryAnalyticsPanelProps) {
  const L = makeL(lang);
  const [period, setPeriod] = useState<30 | 60 | 90>(30);
  const [filter, setFilter] = useState<'all' | 'fast' | 'slow' | 'dead' | 'abc_a' | 'low_cover'>('all');

  const allRows = useMemo(
    () => computeInventoryAnalytics(products, sales, period),
    [products, sales, period]
  );

  const summary = useMemo(() => {
    const fastCount = allRows.filter((r) => r.classification === 'fast').length;
    const deadRows = allRows.filter((r) => r.classification === 'dead');
    const deadCapital = deadRows.reduce((s, r) => s + r.capitalTiedBdt, 0);
    const lowCoverCount = allRows.filter((r) => r.daysOfCover !== null && r.daysOfCover <= 14).length;
    const totalCapital = allRows.reduce((s, r) => s + r.capitalTiedBdt, 0);
    return {
      fastCount,
      deadCount: deadRows.length,
      deadCapital,
      lowCoverCount,
      totalCapital,
    };
  }, [allRows]);

  const rows = useMemo(() => {
    return allRows.filter((r) => {
      if (filter === 'fast') return r.classification === 'fast';
      if (filter === 'slow') return r.classification === 'slow';
      if (filter === 'dead') return r.classification === 'dead';
      if (filter === 'abc_a') return r.abcClass === 'A';
      if (filter === 'low_cover') return r.daysOfCover !== null && r.daysOfCover <= 14;
      return true;
    });
  }, [allRows, filter]);

  return (
    <div className="space-y-4">
      {/* KPI Summary Strip */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-4 space-y-1">
          <div className="text-[11px] text-slate-500">
            {L('মোট স্টক পুঁজি', 'Total Stock Capital', 'कुल स्टॉक पूंजी', 'کل اسٹاک سرمایہ')}
          </div>
          <div className="text-lg font-bold font-mono tabular-nums text-slate-900 dark:text-white">
            {formatBdt(summary.totalCapital)}
          </div>
        </div>
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-4 space-y-1">
          <div className="text-[11px] text-slate-500">
            {L(`ডেড স্টক (${period} দিনে ০ বিক্রি)`, `Dead Stock (0 sold / ${period}d)`, `डेड स्टॉक (${period} दिन में 0 बिका)`, `ڈیڈ اسٹاک (${period} دن میں 0 فروخت)`)}
          </div>
          <div className="text-lg font-bold font-mono tabular-nums text-red-600 dark:text-red-400">
            {summary.deadCount} SKU · {formatBdt(summary.deadCapital)}
          </div>
        </div>
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-4 space-y-1">
          <div className="text-[11px] text-slate-500">
            {L('ফাস্ট-মুভিং পণ্য', 'Fast-Moving SKUs', 'तेज़ बिकने वाले SKU', 'تیزی سے بکنے والے SKU')}
          </div>
          <div className="text-lg font-bold font-mono tabular-nums text-emerald-600 dark:text-emerald-400">
            {summary.fastCount} SKU
          </div>
        </div>
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-4 space-y-1">
          <div className="text-[11px] text-slate-500">
            {L('১৪ দিনের কম স্টক কভার', 'Low Cover (≤14 Days)', 'कम स्टॉक कवर (≤14 दिन)', 'کم اسٹاک کور (≤14 دن)')}
          </div>
          <div className="text-lg font-bold font-mono tabular-nums text-amber-600 dark:text-amber-400">
            {summary.lowCoverCount} SKU
          </div>
        </div>
      </div>

      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-4 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h3 className="text-sm font-semibold flex items-center gap-2 text-slate-900 dark:text-white">
              <BarChart3 className="w-4 h-4 text-blue-600" />
              {L(
                'ডেড স্টক, ফাস্ট/স্লো মুভিং ও স্টক ফোরকাস্ট',
                'Velocity, Dead Stock, ABC & Forecast',
                'गति, डेड स्टॉक, ABC और पूर्वानुमान',
                'رفتار، ڈیڈ اسٹاک، ABC اور پیش گوئی'
              )}
            </h3>
            <p className="text-xs text-slate-500 mt-0.5">
              {L(
                'দৈনিক গড় বিক্রির হিসাবে বর্তমান স্টক আর কতদিন চলবে (Days of Cover) এবং কোন পণ্যে পুঁজি আটকে আছে দেখুন।',
                'Analyze turnover speed, ABC revenue share, trapped dead-stock capital, and estimated days of stock cover.',
                'बिक्री गति, ABC राजस्व हिस्सा, फंसी हुई पूंजी और स्टॉक कितने दिन चलेगा देखें।',
                'فروخت کی رفتار، ABC ریونیو حصہ، پھنسے ہوئے سرمایہ اور باقی دنوں کا اندازہ دیکھیں۔'
              )}
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <div className="flex items-center gap-1 p-1 bg-slate-100 dark:bg-slate-950 rounded-lg text-xs">
              {([30, 60, 90] as const).map((d) => (
                <button
                  key={d}
                  type="button"
                  onClick={() => setPeriod(d)}
                  className={`px-2.5 py-1 rounded-md font-medium whitespace-nowrap ${
                    period === d
                      ? 'bg-white dark:bg-slate-800 text-slate-900 dark:text-white shadow-xs'
                      : 'text-slate-600 dark:text-slate-400'
                  }`}
                >
                  {d}d
                </button>
              ))}
            </div>
            <button
              type="button"
              onClick={() =>
                exportCsvFile(
                  `hishabdesk_inventory_analytics_${period}d.csv`,
                  ['SKU', 'Product', 'Stock', 'Sold Qty', 'Avg Daily', 'Days of Cover', 'Revenue', 'Profit', 'Capital Tied', 'Class', 'ABC', 'Suggested Order'],
                  rows.map((r) => [
                    r.product.sku,
                    `${r.product.brand} ${r.product.modelName}`,
                    r.product.stockQty,
                    r.qtySold,
                    r.avgDailySales.toFixed(2),
                    r.daysOfCover ?? 'No Sales',
                    Math.round(r.revenue),
                    Math.round(r.profit),
                    Math.round(r.capitalTiedBdt),
                    r.classification,
                    r.abcClass,
                    r.suggestedOrderQty,
                  ])
                )
              }
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium border border-slate-200 dark:border-slate-700 rounded-lg hover:bg-slate-50 dark:hover:bg-slate-800"
            >
              <Download className="w-3.5 h-3.5" />
              CSV
            </button>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-1.5 text-xs">
          {(
            [
              { id: 'all', bn: 'সব পণ্য', en: 'All', hi: 'सभी', ur: 'تمام' },
              { id: 'fast', bn: 'ফাস্ট-মুভিং', en: 'Fast-Moving', hi: 'तेज़ बिकने वाले', ur: 'تیز حرکت' },
              { id: 'slow', bn: 'স্লো-মুভিং', en: 'Slow-Moving', hi: 'धीमे बिकने वाले', ur: 'سست حرکت' },
              { id: 'dead', bn: 'ডেড স্টক', en: 'Dead Stock', hi: 'डेड स्टॉक', ur: 'ڈیڈ اسٹاک' },
              { id: 'abc_a', bn: 'ABC ক্লাস A', en: 'ABC Class A', hi: 'ABC क्लास A', ur: 'ABC کلاس A' },
              { id: 'low_cover', bn: 'দ্রুত শেষ হবে (≤14d)', en: 'Runout ≤14d', hi: 'जल्द समाप्त ≤14d', ur: 'جلد ختم ≤14d' },
            ] as const
          ).map((tab) => (
            <button
              key={tab.id}
              type="button"
              onClick={() => setFilter(tab.id)}
              className={`px-3 py-1.5 rounded-lg font-medium border whitespace-nowrap ${
                filter === tab.id
                  ? 'bg-blue-600 border-blue-600 text-white'
                  : 'border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800'
              }`}
            >
              {L(tab.bn, tab.en, tab.hi, tab.ur)}
            </button>
          ))}
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-xs">
            <thead className="bg-slate-50 dark:bg-slate-950 text-slate-500 border-y border-slate-200 dark:border-slate-800">
              <tr>
                <th className="text-start px-3 py-2.5 font-medium">{L('পণ্য ও ক্লাস', 'Product & Class', 'उत्पाद व क्लास', 'پروڈکٹ اور کلاس')}</th>
                <th className="text-end px-3 py-2.5 font-medium">{L('স্টক', 'Stock', 'स्टॉक', 'اسٹاک')}</th>
                <th className="text-end px-3 py-2.5 font-medium">{L(`${period}d বিক্রি`, `Sold (${period}d)`, `बिका (${period}d)`, `فروخت (${period}d)`)}</th>
                <th className="text-end px-3 py-2.5 font-medium">{L('চলবে (Cover)', 'Days Cover', 'दिन कवर', 'باقی دن')}</th>
                {isAdminView && <th className="text-end px-3 py-2.5 font-medium">{L('লাভ', 'Profit', 'लाभ', 'منافع')}</th>}
                <th className="text-end px-3 py-2.5 font-medium">{L('আটকানো পুঁজি', 'Tied Capital', 'फंसी पूंजी', 'پھنسا سرمایہ')}</th>
                <th className="text-end px-3 py-2.5 font-medium">{L('সাজেস্ট অর্ডার', 'Suggest Order', 'सुझाया ऑर्डर', 'تجویز کردہ آرڈر')}</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
              {rows.map((r) => (
                <tr key={r.product.id} className="hover:bg-slate-50/70 dark:hover:bg-slate-800/40">
                  <td className="px-3 py-2">
                    <div className="font-medium text-slate-900 dark:text-white">
                      {r.product.brand} {r.product.modelName}
                    </div>
                    <div className="text-[11px] text-slate-500">
                      <span className={
                        r.classification === 'fast'
                          ? 'text-emerald-600 dark:text-emerald-400 font-medium'
                          : r.classification === 'dead'
                          ? 'text-red-600 dark:text-red-400 font-medium'
                          : r.classification === 'slow'
                          ? 'text-amber-600 dark:text-amber-400 font-medium'
                          : ''
                      }>
                        {r.classification.toUpperCase()}
                      </span>
                      <span aria-hidden="true"> · </span>
                      <span>ABC-{r.abcClass}</span>
                      <span aria-hidden="true"> · </span>
                      <span className="font-mono">{r.product.sku}</span>
                    </div>
                  </td>
                  <td className="px-3 py-2 text-end font-mono tabular-nums">{r.product.stockQty}</td>
                  <td className="px-3 py-2 text-end font-mono tabular-nums">
                    <div>{r.qtySold}</div>
                    <div className="text-[10px] text-slate-500 dark:text-slate-400">{r.avgDailySales.toFixed(1)}/d</div>
                  </td>
                  <td className={`px-3 py-2 text-end font-mono tabular-nums font-semibold ${
                    r.daysOfCover === null
                      ? 'text-slate-400'
                      : r.daysOfCover <= 7
                      ? 'text-red-600 dark:text-red-400'
                      : r.daysOfCover <= 21
                      ? 'text-amber-600 dark:text-amber-400'
                      : 'text-emerald-600 dark:text-emerald-400'
                  }`}>
                    {r.daysOfCover === null ? '—' : `${r.daysOfCover}d`}
                  </td>
                  {isAdminView && (
                    <td className="px-3 py-2 text-end font-mono tabular-nums text-emerald-700 dark:text-emerald-400">
                      {formatBdt(r.profit)}
                    </td>
                  )}
                  <td className="px-3 py-2 text-end font-mono tabular-nums">
                    {formatBdt(r.capitalTiedBdt)}
                  </td>
                  <td className="px-3 py-2 text-end font-mono tabular-nums font-semibold text-blue-600 dark:text-blue-400">
                    {r.suggestedOrderQty > 0 ? `${r.suggestedOrderQty} pcs` : 'OK'}
                  </td>
                </tr>
              ))}
              {rows.length === 0 && (
                <tr>
                  <td colSpan={isAdminView ? 7 : 6} className="px-3 py-8 text-center text-slate-500">
                    {L('এই ফিল্টারে কোনো পণ্য নেই।', 'No items match this filter.', 'इस फ़िल्टर में कोई उत्पाद नहीं मिला।', 'اس فلٹر میں کوئی پروڈکٹ نہیں۔')}
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}

// ------------------------------------------------------------------
// 3. Combo / Product Bundles Panel
// ------------------------------------------------------------------
interface ProductBundlesPanelProps {
  lang: LangCode;
  isAdminView: boolean;
  orgId: string;
  uid: string;
  products: Product[];
  bundles: ProductBundle[];
  onRefresh: () => Promise<void>;
}

export function ProductBundlesPanel({
  lang,
  isAdminView,
  orgId,
  uid,
  products,
  bundles,
  onRefresh,
}: ProductBundlesPanelProps) {
  const L = makeL(lang);
  const productMap = useMemo(() => new Map(products.map((p) => [p.id, p])), [products]);
  const [name, setName] = useState('');
  const [sku, setSku] = useState('');
  const [bundlePrice, setBundlePrice] = useState(0);
  const [retailPrice, setRetailPrice] = useState(0);
  const [notes, setNotes] = useState('');
  const [selectedProdId, setSelectedProdId] = useState('');
  const [compQty, setCompQty] = useState(1);
  const [components, setComponents] = useState<BundleComponent[]>([]);
  const [editingId, setEditingId] = useState<string | undefined>(undefined);
  const [busy, setBusy] = useState(false);

  const handleAddComponent = () => {
    const prod = productMap.get(selectedProdId);
    if (!prod) return;
    setComponents((prev) => {
      const idx = prev.findIndex((c) => c.productId === prod.id);
      if (idx >= 0) {
        const next = [...prev];
        next[idx] = { ...next[idx], qty: next[idx].qty + Math.max(1, compQty) };
        return next;
      }
      return [
        ...prev,
        {
          productId: prod.id,
          sku: prod.sku,
          modelName: prod.modelName,
          brand: prod.brand,
          qty: Math.max(1, Math.round(compQty)),
        },
      ];
    });
    setCompQty(1);
  };

  const resetForm = () => {
    setEditingId(undefined);
    setName('');
    setSku('');
    setBundlePrice(0);
    setRetailPrice(0);
    setNotes('');
    setComponents([]);
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!name.trim() || components.length === 0) return;
    setBusy(true);
    try {
      await saveProductBundle(
        orgId,
        {
          name: name.trim(),
          sku: sku.trim() || `KIT-${Math.floor(100 + Math.random() * 899)}`,
          bundlePrice: Math.max(0, Number(bundlePrice) || 0),
          retailPrice: Math.max(0, Number(retailPrice) || Number(bundlePrice) || 0),
          components,
          active: true,
          notes,
          createdBy: uid,
        },
        editingId
      );
      resetForm();
      await onRefresh();
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="space-y-5">
      {isAdminView && (
        <form
          onSubmit={handleSave}
          className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-4 space-y-4 text-xs"
        >
          <div>
            <h3 className="text-sm font-semibold flex items-center gap-2 text-slate-900 dark:text-white">
              <Layers className="w-4 h-4 text-blue-600" />
              {L(
                'কম্বো / বান্ডেল কিট তৈরি করুন',
                'Create Combo / Bundle Kit',
                'कॉम्बो / बंडल किट बनाएं',
                'کومبو / بنڈل کٹ بنائیں'
              )}
            </h3>
            <p className="text-xs text-slate-500 mt-0.5">
              {L(
                'একাধিক পণ্য মিলিয়ে ১টি অফার প্যাক বানান। POS-এ বিক্রি করলেই ভেতরের প্রতিটি পণ্যের স্টক অটোমেটিক কমে যাবে।',
                'Group multiple SKUs into a combo kit. Selling it in POS automatically deducts stock from each component.',
                'कई SKU को एक कॉम्बो किट में जोड़ें। POS में बेचने पर हर आइटम का स्टॉक अपने आप घट जाएगा।',
                'متعدد SKU کو ایک کومبو کٹ میں شامل کریں۔ POS میں فروخت پر ہر آئٹم کا اسٹاک خود کم ہو جائے گا۔'
              )}
            </p>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-4 gap-3">
            <input
              required
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder={L('কম্বো নাম (যেমন: A54 Display + Glue)', 'Bundle name (e.g. Display + Glue Kit)', 'बंडल नाम (उदा. Display + Glue Kit)', 'بنڈل نام (مثلاً Display + Glue Kit)')}
              className="sm:col-span-2 px-3 py-2 border border-slate-200 dark:border-slate-700 rounded-lg bg-slate-50 dark:bg-slate-950"
            />
            <input
              value={sku}
              onChange={(e) => setSku(e.target.value)}
              placeholder="KIT-A54"
              className="px-3 py-2 font-mono border border-slate-200 dark:border-slate-700 rounded-lg bg-slate-50 dark:bg-slate-950"
            />
            <input
              type="number"
              min={0}
              value={bundlePrice || ''}
              onChange={(e) => setBundlePrice(Number(e.target.value) || 0)}
              placeholder={L('হোলসেল বান্ডেল দাম', 'Wholesale Kit Price', 'थोक किट कीमत', 'ہول سیل کٹ قیمت')}
              className="px-3 py-2 font-mono border border-slate-200 dark:border-slate-700 rounded-lg bg-slate-50 dark:bg-slate-950"
            />
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-4 gap-3">
            <select
              value={selectedProdId}
              onChange={(e) => setSelectedProdId(e.target.value)}
              className="sm:col-span-2 px-3 py-2 border border-slate-200 dark:border-slate-700 rounded-lg bg-white dark:bg-slate-950"
            >
              <option value="">{L('-- পণ্যের তালিকা থেকে যোগ করুন --', '-- Select component product --', '-- उत्पाद चुनें --', '-- پروڈکٹ منتخب کریں --')}</option>
              {products.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.brand} {p.modelName} ({p.stockQty} pcs · {formatBdt(p.wholesalePrice)})
                </option>
              ))}
            </select>
            <input
              type="number"
              min={1}
              value={compQty}
              onChange={(e) => setCompQty(Math.max(1, Number(e.target.value) || 1))}
              className="px-3 py-2 font-mono border border-slate-200 dark:border-slate-700 rounded-lg bg-slate-50 dark:bg-slate-950"
            />
            <button
              type="button"
              onClick={handleAddComponent}
              className="inline-flex items-center justify-center gap-1.5 px-3 py-2 border border-blue-300 dark:border-blue-800 text-blue-700 dark:text-blue-300 rounded-lg font-semibold hover:bg-blue-50 dark:hover:bg-blue-950/30"
            >
              <Plus className="w-3.5 h-3.5" />
              {L('আইটেম যোগ', 'Add Component', 'आइटम जोड़ें', 'آئٹم شامل کریں')}
            </button>
          </div>

          {components.length > 0 && (
            <div className="border border-slate-200 dark:border-slate-800 rounded-lg divide-y divide-slate-100 dark:divide-slate-800">
              {components.map((c) => (
                <div key={c.productId} className="px-3 py-2 flex items-center justify-between gap-2">
                  <span>
                    <strong className="text-slate-900 dark:text-white">{c.brand} {c.modelName}</strong>
                    <span className="text-slate-500"> · {c.qty} pcs</span>
                  </span>
                  <button
                    type="button"
                    onClick={() => setComponents((prev) => prev.filter((x) => x.productId !== c.productId))}
                    className="text-red-500 hover:text-red-700"
                  >
                    <X className="w-3.5 h-3.5" />
                  </button>
                </div>
              ))}
            </div>
          )}

          <div className="flex flex-wrap items-center justify-between gap-3">
            <input
              type="number"
              min={0}
              value={retailPrice || ''}
              onChange={(e) => setRetailPrice(Number(e.target.value) || 0)}
              placeholder={L('খুচরা বান্ডেল দাম (ঐচ্ছিক)', 'Retail Kit Price (optional)', 'खुदरा किट कीमत (वैकल्पिक)', 'ریٹیل کٹ قیمت (اختیاری)')}
              className="w-48 px-3 py-2 font-mono border border-slate-200 dark:border-slate-700 rounded-lg bg-slate-50 dark:bg-slate-950"
            />
            <p className="w-full text-[10px] text-slate-500 dark:text-slate-400 leading-snug -mt-1">
              {L('কম্বো নাম ও পাইকারি দাম আবশ্যক; SKU ও খুচরা দাম ঐচ্ছিক। নিচে তালিকা থেকে ভেতরের পণ্যগুলো ও সংখ্যা যোগ করুন।', 'Bundle name & wholesale price are required. SKU & retail price are optional.')}
            </p>
            <div className="flex items-center gap-2">
              {editingId && (
                <button
                  type="button"
                  onClick={resetForm}
                  className="px-3 py-2 border border-slate-200 dark:border-slate-700 rounded-lg"
                >
                  {L('বাতিল', 'Cancel', 'रद्द करें', 'منسوخ')}
                </button>
              )}
              <button
                type="submit"
                disabled={busy || components.length === 0}
                className="px-4 py-2 bg-blue-600 hover:bg-blue-700 text-white font-semibold rounded-lg disabled:opacity-50"
              >
                {busy ? '...' : editingId ? L('আপডেট করুন', 'Update Kit', 'अपडेट करें', 'اپ ڈیٹ کریں') : L('বান্ডেল সেভ করুন', 'Save Bundle Kit', 'बंडल किट सेव करें', 'بنڈل کٹ محفوظ کریں')}
              </button>
            </div>
          </div>
        </form>
      )}

      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-4 space-y-3">
        <div className="flex items-center justify-between gap-2">
          <h4 className="text-sm font-semibold text-slate-900 dark:text-white">
            {L('সক্রিয় কম্বো / বান্ডেল তালিকা', 'Active Bundle Kits', 'सक्रिय बंडल किट', 'فعال بنڈل کٹس')} ({bundles.length})
          </h4>
          <button
            type="button"
            onClick={() =>
              exportCsvFile(
                'hishabdesk_bundles.csv',
                ['SKU', 'Bundle Name', 'Components', 'Wholesale Price', 'Retail Price', 'Max Buildable'],
                bundles.map((b) => [
                  b.sku,
                  b.name,
                  b.components.map((c) => `${c.modelName} x${c.qty}`).join(' | '),
                  b.bundlePrice,
                  b.retailPrice,
                  computeBundleMaxQty(b, productMap),
                ])
              )
            }
            className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium border border-slate-200 dark:border-slate-700 rounded-lg hover:bg-slate-50 dark:hover:bg-slate-800"
          >
            <Download className="w-3.5 h-3.5" />
            CSV
          </button>
        </div>

        <div className="divide-y divide-slate-100 dark:divide-slate-800">
          {bundles.map((b) => {
            const maxQty = computeBundleMaxQty(b, productMap);
            const cost = computeBundleCost(b, productMap);
            return (
              <div key={b.id} className="py-3 flex flex-wrap items-center justify-between gap-3 text-xs">
                <div className="space-y-0.5 min-w-0">
                  <div className="font-semibold text-slate-900 dark:text-white">
                    {b.name} <span className="font-mono text-slate-500 dark:text-slate-400 font-normal">· {b.sku}</span>
                  </div>
                  <div className="text-[11px] text-slate-500">
                    {b.components.map((c) => `${c.brand} ${c.modelName} ×${c.qty}`).join(' · ')}
                  </div>
                </div>
                <div className="flex items-center gap-4 font-mono tabular-nums">
                  <div className="text-end">
                    <div className="font-semibold text-slate-900 dark:text-white">
                      W: {formatBdt(b.bundlePrice)} · R: {formatBdt(b.retailPrice)}
                    </div>
                    <div className="text-[11px] text-slate-500">
                      {isAdminView ? `Cost ${formatBdt(cost)} · ` : ''}
                      <span className={maxQty > 0 ? 'text-emerald-600 font-semibold' : 'text-red-500 font-semibold'}>
                        {maxQty} kits available
                      </span>
                    </div>
                  </div>
                  {isAdminView && (
                    <button
                      type="button"
                      onClick={async () => {
                        await deleteProductBundle(b.id);
                        await onRefresh();
                      }}
                      className="p-1.5 rounded hover:bg-red-50 dark:hover:bg-red-950/30 text-red-600"
                      title={L('বান্ডেল মুছুন', 'Delete Bundle', 'बंडल हटाएं', 'بنڈل حذف کریں')}
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  )}
                </div>
              </div>
            );
          })}
          {bundles.length === 0 && (
            <div className="py-8 text-center text-xs text-slate-500">
              {L('এখনো কোনো কম্বো/বান্ডেল তৈরি করা হয়নি।', 'No product bundles created yet.', 'अभी कोई बंडल नहीं बनाया गया है।', 'ابھی کوئی بنڈل نہیں بنایا گیا۔')}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}

// ------------------------------------------------------------------
// 4. Item-Wise Stock Card / Movement Ledger Modal
// ------------------------------------------------------------------
interface StockCardModalProps {
  lang: LangCode;
  product: Product | null;
  movements: StockMovement[];
  sales: SaleMemo[];
  purchases: LocalPurchase[];
  purchaseReturns: PurchaseReturn[];
  shipments: ChinaShipment[];
  stockTransfers: StockTransfer[];
  onClose: () => void;
}

export function StockCardModal({
  lang,
  product,
  movements,
  sales,
  purchases,
  purchaseReturns,
  shipments,
  stockTransfers,
  onClose,
}: StockCardModalProps) {
  const L = makeL(lang);
  const entries = useMemo(() => {
    if (!product) return [];
    return buildHybridStockCard({
      product,
      movements,
      sales,
      purchases,
      purchaseReturns,
      shipments,
      stockTransfers,
    });
  }, [product, movements, sales, purchases, purchaseReturns, shipments, stockTransfers]);

  useBackHandler(Boolean(product), onClose);

  if (!product) return null;

  return (
    <div className="fixed inset-0 z-50 bg-slate-950/60 backdrop-blur-xs flex items-center justify-center p-4">
      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl max-w-3xl w-full max-h-[85vh] flex flex-col">
        <div className="p-4 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between gap-3">
          <div>
            <h3 className="text-sm font-bold flex items-center gap-2 text-slate-900 dark:text-white">
              <History className="w-4 h-4 text-blue-600" />
              {L('স্টক মুভমেন্ট লেজার (Stock Card)', 'SKU Stock Movement Ledger', 'SKU स्टॉक मूवमेंट लेजर', 'SKU اسٹاک موومنٹ لیجر')}
            </h3>
            <p className="text-xs text-slate-500 font-mono">
              {product.brand} {product.modelName} · {product.sku} · Live Stock: {product.stockQty} {product.baseUnit || 'pcs'}
            </p>
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() =>
                exportCsvFile(
                  `stock_card_${product.sku}.csv`,
                  ['Date', 'Type', 'Reference', 'Qty Change', 'Balance After', 'Note', 'Actor'],
                  entries.map((e) => [
                    e.tsMs ? new Date(e.tsMs).toLocaleString('en-GB') : '',
                    e.type,
                    e.referenceNo,
                    e.qtyDelta,
                    e.balanceAfter ?? '',
                    e.note,
                    e.actorName,
                  ])
                )
              }
              className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs border border-slate-200 dark:border-slate-700 rounded-lg hover:bg-slate-50 dark:hover:bg-slate-800"
            >
              <Download className="w-3.5 h-3.5" />
              CSV
            </button>
            <button
              type="button"
              onClick={onClose}
              className="p-1.5 rounded-lg hover:bg-slate-100 dark:hover:bg-slate-800"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        <div className="overflow-y-auto flex-1">
          <table className="w-full text-xs">
            <thead className="bg-slate-50 dark:bg-slate-950 text-slate-500 border-b border-slate-200 dark:border-slate-800 sticky top-0">
              <tr>
                <th className="text-start px-3 py-2 font-medium">{L('তারিখ', 'Date', 'तारीख', 'تاریخ')}</th>
                <th className="text-start px-3 py-2 font-medium">{L('ধরন / রেফ', 'Movement / Ref', 'प्रकार / संदर्भ', 'قسم / حوالہ')}</th>
                <th className="text-start px-3 py-2 font-medium">{L('বিবরণ', 'Details', 'विवरण', 'تفصیل')}</th>
                <th className="text-end px-3 py-2 font-medium">{L('পরিবর্তন', 'Delta', 'बदलाव', 'تبدیلی')}</th>
                <th className="text-end px-3 py-2 font-medium">{L('অবশিষ্ট', 'Balance', 'शेष', 'باقی')}</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
              {entries.map((e) => (
                <tr key={e.id}>
                  <td className="px-3 py-2 text-[11px] text-slate-500 whitespace-nowrap font-mono">
                    {e.tsMs ? new Date(e.tsMs).toLocaleDateString('en-GB') : '-'}
                  </td>
                  <td className="px-3 py-2">
                    <div className="font-medium text-slate-900 dark:text-white capitalize">
                      {e.type.replace(/_/g, ' ')}
                    </div>
                    <div className="text-[11px] font-mono text-slate-500">{e.referenceNo}</div>
                  </td>
                  <td className="px-3 py-2 text-slate-600 dark:text-slate-300">{e.note}</td>
                  <td className={`px-3 py-2 text-end font-mono tabular-nums font-bold ${
                    e.qtyDelta > 0 ? 'text-emerald-600' : e.qtyDelta < 0 ? 'text-red-600' : 'text-slate-500'
                  }`}>
                    {e.qtyDelta > 0 ? `+${e.qtyDelta}` : e.qtyDelta}
                  </td>
                  <td className="px-3 py-2 text-end font-mono tabular-nums text-slate-600 dark:text-slate-300">
                    {e.balanceAfter !== undefined ? e.balanceAfter : '—'}
                  </td>
                </tr>
              ))}
              {entries.length === 0 && (
                <tr>
                  <td colSpan={5} className="px-3 py-10 text-center text-slate-500">
                    {L(
                      'এই পণ্যের কোনো মুভমেন্ট ইতিহাস এখনো পাওয়া যায়নি।',
                      'No stock movements recorded for this SKU yet.',
                      'इस SKU के लिए अभी कोई स्टॉक मूवमेंट दर्ज नहीं है।',
                      'اس SKU کے لیے ابھی کوئی اسٹاک حرکت درج نہیں ہے۔'
                    )}
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}

// ------------------------------------------------------------------
// 5. Multi-Batch (FIFO/FEFO) & IMEI/Serial Pool Modal
// ------------------------------------------------------------------
interface BatchSerialModalProps {
  lang: LangCode;
  orgId: string;
  product: Product | null;
  onClose: () => void;
  onSaved: () => Promise<void>;
}

export function BatchSerialModal({
  lang,
  orgId,
  product,
  onClose,
  onSaved,
}: BatchSerialModalProps) {
  const L = makeL(lang);
  const [batches, setBatches] = useState<ProductBatch[]>(product?.batches || []);
  const [batchNo, setBatchNo] = useState('');
  const [expiryDate, setExpiryDate] = useState('');
  const [qty, setQty] = useState(1);
  const [serialText, setSerialText] = useState((product?.availableSerials || []).join('\n'));
  const [busy, setBusy] = useState(false);
  useBackHandler(Boolean(product), onClose);

  if (!product) return null;

  const handleAddBatch = () => {
    if (!batchNo.trim()) return;
    setBatches((prev) => [
      ...prev.slice(0, 24),
      {
        id: `bat_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
        batchNo: batchNo.trim().slice(0, 60),
        expiryDate: expiryDate.trim(),
        qty: Math.max(0, Math.round(qty)),
        unitCostBdt: product.landedCostBdt || 0,
        receivedAt: new Date().toISOString().slice(0, 10),
      },
    ]);
    setBatchNo('');
    setExpiryDate('');
    setQty(1);
  };

  const handleSave = async () => {
    setBusy(true);
    try {
      const parsedSerials = Array.from(
        new Set(
          serialText
            .split(/[\n,;]+/)
            .map((s) => s.trim().slice(0, 80))
            .filter(Boolean)
        )
      ).slice(0, 150);

      await saveProduct(
        orgId,
        {
          sku: product.sku,
          barcode: product.barcode,
          brand: product.brand,
          modelName: product.modelName,
          partType: product.partType,
          qualityGrade: product.qualityGrade,
          colorVariant: product.colorVariant,
          rackLocation: product.rackLocation,
          chinaPriceRmb: product.chinaPriceRmb,
          landedCostBdt: product.landedCostBdt,
          wholesalePrice: product.wholesalePrice,
          dealerMinPrice: product.dealerMinPrice,
          retailPrice: product.retailPrice,
          stockQty: product.stockQty,
          damagedQty: product.damagedQty,
          reorderLevel: product.reorderLevel,
          warrantyDays: product.warrantyDays,
          batchNo: batches[0]?.batchNo || product.batchNo || '',
          expiryDate: batches[0]?.expiryDate || product.expiryDate || '',
          trackSerial: parsedSerials.length > 0 ? true : Boolean(product.trackSerial),
          supplierName: product.supplierName,
          baseUnit: product.baseUnit,
          purchaseUnit: product.purchaseUnit,
          unitConversionFactor: product.unitConversionFactor,
          batches,
          availableSerials: parsedSerials,
          createdBy: product.createdBy,
        },
        product.id
      );
      await onSaved();
      onClose();
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 bg-slate-950/60 backdrop-blur-xs flex items-center justify-center p-4">
      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl max-w-2xl w-full max-h-[85vh] flex flex-col">
        <div className="p-4 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between gap-2">
          <div>
            <h3 className="text-sm font-bold flex items-center gap-2 text-slate-900 dark:text-white">
              <PackagePlus className="w-4 h-4 text-blue-600" />
              {L('মাল্টি-ব্যাচ (FEFO) ও IMEI সিরিয়াল পুল', 'Multi-Batch (FEFO) & IMEI Serial Pool', 'मल्टी-बैच (FEFO) व IMEI सीरियल पूल', 'ملٹی بیچ (FEFO) اور IMEI سیریل پول')}
            </h3>
            <p className="text-xs text-slate-500 font-mono">
              {product.brand} {product.modelName} · {product.sku}
            </p>
          </div>
          <button type="button" onClick={onClose} className="p-1.5 rounded-lg hover:bg-slate-100 dark:hover:bg-slate-800">
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-4 space-y-5 overflow-y-auto flex-1 text-xs">
          {/* Multi-batch */}
          <div className="space-y-2.5">
            <div className="font-semibold text-slate-900 dark:text-white">
              {L(
                '১. আলাদা আলাদা ব্যাচ / এক্সপায়ারি লট (বিক্রির সময় পুরোনো মেয়াদ আগে কাটবে)',
                '1. Multiple Batches / Expiry Lots (FEFO auto-picks earliest expiry)',
                '1. एकाधिक बैच / एक्सपायरी लॉट (सबसे पुरानी एक्सपायरी पहले कटेगी)',
                '1. متعدد بیچ / ایکسپائری لاٹ (پہلے ختم ہونے والی میعاد پہلے کٹے گی)'
              )}
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-4 gap-2">
              <input
                value={batchNo}
                onChange={(e) => setBatchNo(e.target.value)}
                placeholder="BATCH-2026-A"
                className="px-2.5 py-1.5 font-mono border border-slate-200 dark:border-slate-700 rounded-lg bg-slate-50 dark:bg-slate-950"
              />
              <input
                type="date"
                value={expiryDate}
                onChange={(e) => setExpiryDate(e.target.value)}
                className="px-2.5 py-1.5 border border-slate-200 dark:border-slate-700 rounded-lg bg-slate-50 dark:bg-slate-950"
              />
              <input
                type="number"
                min={0}
                value={qty}
                onChange={(e) => setQty(Number(e.target.value) || 0)}
                placeholder="Qty"
                className="px-2.5 py-1.5 font-mono border border-slate-200 dark:border-slate-700 rounded-lg bg-slate-50 dark:bg-slate-950"
              />
              <button
                type="button"
                onClick={handleAddBatch}
                className="px-3 py-1.5 bg-slate-900 dark:bg-slate-100 text-white dark:text-slate-900 rounded-lg font-semibold"
              >
                + {L('ব্যাচ যোগ', 'Add Batch', 'बैच जोड़ें', 'بیچ شامل کریں')}
              </button>
            </div>
            {batches.length > 0 && (
              <div className="border border-slate-200 dark:border-slate-800 rounded-lg divide-y divide-slate-100 dark:divide-slate-800">
                {batches.map((b) => (
                  <div key={b.id} className="px-3 py-2 flex items-center justify-between gap-2 font-mono">
                    <span>
                      <strong>{b.batchNo}</strong> · Exp: {b.expiryDate || 'None'} · {b.qty} pcs
                    </span>
                    <button
                      type="button"
                      onClick={() => setBatches((prev) => prev.filter((x) => x.id !== b.id))}
                      className="text-red-500 hover:text-red-700"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                ))}
              </div>
            )}
          </div>

          {/* IMEI / Serial Pool */}
          <div className="space-y-2">
            <div className="font-semibold text-slate-900 dark:text-white flex items-center gap-1.5">
              <ScanBarcode className="w-4 h-4 text-emerald-600" />
              {L(
                '২. স্টকে থাকা IMEI / সিরিয়াল পুল (প্রতি লাইনে ১টি)',
                '2. Available IMEI / Serial Pool (one per line or comma-separated)',
                '2. उपलब्ध IMEI / सीरियल पूल (प्रति पंक्ति एक या कॉमा से अलग)',
                '2. دستیاب IMEI / سیریل پول (ہر لائن میں ایک یا کوما سے الگ)'
              )}
            </div>
            <textarea
              rows={5}
              value={serialText}
              onChange={(e) => setSerialText(e.target.value)}
              placeholder={'356938035643809\n356938035643810\nSN-2026-0041'}
              className="w-full p-2.5 font-mono border border-slate-200 dark:border-slate-700 rounded-lg bg-slate-50 dark:bg-slate-950"
            />
            <div className="text-[11px] text-slate-500">
              {L(
                'POS-এ বিক্রির সময় এই তালিকা থেকে IMEI সিলেক্ট করলে সেটি অটোমেটিক স্টক পুল থেকে বাদ যাবে এবং রিটার্ন করলে ফিরে আসবে।',
                'When sold in POS, picked serials are removed from this pool automatically and restored if returned.',
                'POS में बिक्री पर चुने गए सीरियल अपने आप हट जाएंगे और रिटर्न होने पर वापस जुड़ जाएंगे।',
                'POS میں فروخت پر منتخب سیریلز خودکار ہٹ جائیں گے اور واپسی پر دوبارہ شامل ہو جائیں گے۔'
              )}
            </div>
          </div>
        </div>

        <div className="p-4 border-t border-slate-200 dark:border-slate-800 flex items-center justify-end gap-2 text-xs">
          <button type="button" onClick={onClose} className="px-3.5 py-2 border border-slate-200 dark:border-slate-700 rounded-lg">
            {L('বাতিল', 'Cancel', 'रद्द करें', 'منسوخ')}
          </button>
          <button
            type="button"
            disabled={busy}
            onClick={handleSave}
            className="px-4 py-2 bg-blue-600 hover:bg-blue-700 text-white font-semibold rounded-lg disabled:opacity-50"
          >
            {busy ? '...' : L('সেভ করুন', 'Save Batches & Serials', 'बैच व सीरियल सेव करें', 'بیچ اور سیریلز محفوظ کریں')}
          </button>
        </div>
      </div>
    </div>
  );
}
