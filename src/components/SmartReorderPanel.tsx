import {
  AlertTriangle,
  CheckCircle2,
  ClipboardList,
  MessageCircle,
  ShoppingBag,
} from 'lucide-react';
import { useMemo, useState } from 'react';
import { makeL } from '../i18n';
import { createPurchaseOrder } from '../services/erpService';
import type {
  LangCode,
  Product,
  PurchaseOrderItem,
  Supplier,
} from '../types';
import { buildWhatsAppUrl, formatBdt } from '../utils/format';
import { formatUserError } from '../utils/friendlyError';

interface SmartReorderPanelProps {
  lang: LangCode;
  isAdminView?: boolean;
  orgId: string;
  uid: string;
  userName: string;
  products: Product[];
  suppliers: Supplier[];
  onRefresh: () => Promise<void>;
  onCreatedPo?: () => void;
}

export function SmartReorderPanel({
  lang,
  isAdminView = true,
  orgId,
  uid,
  userName,
  products,
  suppliers,
  onRefresh,
  onCreatedPo,
}: SmartReorderPanelProps) {
  const L = makeL(lang);
  const [includeSoonLow, setIncludeSoonLow] = useState(false);
  const [selectedIds, setSelectedIds] = useState<Record<string, boolean>>({});
  const [orderQtyMap, setOrderQtyMap] = useState<Record<string, number>>({});
  const [unitCostMap, setUnitCostMap] = useState<Record<string, number>>({});
  const [supplierId, setSupplierId] = useState(suppliers[0]?.id || '');
  const [expectedDate, setExpectedDate] = useState('');
  const [notes, setNotes] = useState('');
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<{ type: 'ok' | 'err'; text: string; waHref?: string } | null>(null);

  const lowStockProducts = useMemo(() => {
    const mult = includeSoonLow ? 1.5 : 1;
    return products
      .filter((p) => {
        const reorder = Math.max(1, Number(p.reorderLevel) || 5);
        return (Number(p.stockQty) || 0) <= Math.ceil(reorder * mult);
      })
      .sort((a, b) => (a.stockQty || 0) - (b.stockQty || 0));
  }, [products, includeSoonLow]);

  const getSuggestedQty = (p: Product) => {
    const reorder = Math.max(5, Number(p.reorderLevel) || 5);
    return Math.max(10, reorder * 2 - (Number(p.stockQty) || 0));
  };

  const selectedItems = useMemo<PurchaseOrderItem[]>(() => {
    return lowStockProducts
      .filter((p) => selectedIds[p.id])
      .map((p) => ({
        productId: p.id,
        sku: p.sku,
        modelName: p.modelName,
        brand: p.brand,
        qualityGrade: p.qualityGrade,
        orderedQty: Math.max(1, Math.round(orderQtyMap[p.id] ?? getSuggestedQty(p))),
        receivedQty: 0,
        unitCostBdt: Math.max(0, Number(unitCostMap[p.id] ?? p.landedCostBdt ?? 0)),
      }));
  }, [lowStockProducts, selectedIds, orderQtyMap, unitCostMap]);

  const totalEst = selectedItems.reduce(
    (sum, it) => sum + it.orderedQty * it.unitCostBdt,
    0
  );

  const effectiveSupplierId = supplierId || suppliers[0]?.id || '';
  const chosenSupplier = suppliers.find((s) => s.id === effectiveSupplierId);

  const toggleAll = () => {
    const allSelected = lowStockProducts.length > 0 && lowStockProducts.every((p) => selectedIds[p.id]);
    if (allSelected) {
      setSelectedIds({});
    } else {
      const next: Record<string, boolean> = {};
      lowStockProducts.forEach((p) => {
        next[p.id] = true;
      });
      setSelectedIds(next);
    }
  };

  const buildWaMessage = (poNo: string) => {
    const lines = [
      `*PURCHASE ORDER: ${poNo}*`,
      chosenSupplier ? `To: ${chosenSupplier.shopName} (${chosenSupplier.name})` : '',
      expectedDate ? `Expected Delivery: ${expectedDate}` : '',
      '---',
      ...selectedItems.map(
        (it, i) => `${i + 1}. ${it.brand} ${it.modelName} (${it.sku}) — Qty: ${it.orderedQty}`
      ),
      '---',
      `Estimated Total: ${formatBdt(totalEst)}`,
      notes ? `Note: ${notes}` : '',
      `Please confirm stock availability and delivery time. Thank you!`,
    ];
    return lines.filter(Boolean).join('\n');
  };

  const handleCreatePo = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!isAdminView) {
      setMsg({
        type: 'err',
        text: L('শুধুমাত্র অ্যাডমিন Purchase Order তৈরি করতে পারবেন।', 'Only shop admins can create Purchase Orders.', 'केवल एडमिन PO बना सकते हैं।', 'صرف ایڈمن PO بنا سکتے ہیں۔'),
      });
      return;
    }
    if (!chosenSupplier) {
      setMsg({
        type: 'err',
        text: L('আগে একজন সাপ্লায়ার নির্বাচন করুন।', 'Please select a supplier first.', 'पहले सप्लायर चुनें।', 'پہلے سپلائر منتخب کریں۔'),
      });
      return;
    }
    if (selectedItems.length === 0) return;
    setBusy(true);
    setMsg(null);
    try {
      const poNo = `PO-${Date.now().toString().slice(-6)}`;
      await createPurchaseOrder(orgId, {
        poNo,
        supplierId: chosenSupplier.id,
        supplierName: chosenSupplier.shopName || chosenSupplier.name,
        status: 'ordered',
        items: selectedItems,
        expectedDate,
        totalEstimatedBdt: Math.round(totalEst),
        notes: notes.trim() || 'Smart Low-Stock Reorder',
        createdBy: uid,
        createdByName: userName,
      });
      const waHref = chosenSupplier.phone
        ? buildWhatsAppUrl(chosenSupplier.phone, buildWaMessage(poNo))
        : undefined;
      setSelectedIds({});
      setNotes('');
      setMsg({
        type: 'ok',
        text: L(
          `পারচেজ অর্ডার ${poNo} সফলভাবে তৈরি হয়েছে (${selectedItems.length}টি পণ্য)!`,
          `Purchase Order ${poNo} created (${selectedItems.length} item(s))!`,
          `परचेज़ ऑर्डर ${poNo} बन गया!`,
          `پرچیز آرڈر ${poNo} بن گیا!`
        ),
        waHref,
      });
      await onRefresh();
      onCreatedPo?.();
    } catch (err) {
      setMsg({ type: 'err', text: formatUserError(err, lang) });
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="space-y-4">
      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-4 flex flex-wrap items-center justify-between gap-3">
        <div>
          <h3 className="text-sm font-semibold text-slate-900 dark:text-white flex items-center gap-2">
            <ShoppingBag className="w-4 h-4 text-amber-600" />
            {L(
              'লো-স্টক থেকে ১-ক্লিকে Purchase Order',
              'Smart Low-Stock → Purchase Order',
              'लो-स्टॉक से Purchase Order',
              'لو اسٹاک سے Purchase Order'
            )}
            <span className="text-[11px] font-semibold px-2 py-0.5 rounded bg-amber-100 dark:bg-amber-900/50 text-amber-800 dark:text-amber-200 tabular-nums">
              {lowStockProducts.length}
            </span>
          </h3>
          <p className="text-[11px] text-slate-500 mt-0.5">
            {L(
              'যেসব পণ্য শেষের দিকে, সেগুলো সিলেক্ট করে এক ক্লিকে সাপ্লায়ারের নামে PO তৈরি ও WhatsApp-এ পাঠান।',
              'Pick low-stock items, adjust order qty, and generate a supplier Purchase Order in one click.',
              'कम स्टॉक आइटम चुनें और 1 क्लिक में PO बनाएं।',
              'کم اسٹاک آئٹمز منتخب کر کے ایک کلک میں PO بنائیں۔'
            )}
          </p>
        </div>

        <label className="inline-flex items-center gap-2 text-xs text-slate-700 dark:text-slate-300">
          <input
            type="checkbox"
            checked={includeSoonLow}
            onChange={(e) => setIncludeSoonLow(e.target.checked)}
          />
          {L('শীঘ্রই শেষ হবে এমন পণ্যও দেখান (×1.5)', 'Include soon-low items (×1.5)', 'जल्द खत्म होने वाले भी दिखाएं', 'جلد ختم ہونے والے بھی دکھائیں')}
        </label>
      </div>

      {msg && (
        <div
          className={`p-3 rounded-xl border text-xs font-medium flex flex-wrap items-center justify-between gap-2 ${
            msg.type === 'ok'
              ? 'bg-emerald-50 dark:bg-emerald-950/30 border-emerald-200 dark:border-emerald-900 text-emerald-800 dark:text-emerald-300'
              : 'bg-rose-50 dark:bg-rose-950/30 border-rose-200 dark:border-rose-900 text-rose-800 dark:text-rose-300'
          }`}
        >
          <div className="flex items-center gap-2">
            {msg.type === 'ok' ? (
              <CheckCircle2 className="w-4 h-4 shrink-0" />
            ) : (
              <AlertTriangle className="w-4 h-4 shrink-0" />
            )}
            <span>{msg.text}</span>
          </div>
          {msg.waHref && (
            <a
              href={msg.waHref}
              target="_blank"
              rel="noreferrer"
              className="inline-flex items-center gap-1.5 px-3 py-1 bg-emerald-600 hover:bg-emerald-700 text-white rounded-lg font-semibold"
            >
              <MessageCircle className="w-3.5 h-3.5" />
              {L('WhatsApp-এ PO পাঠান', 'Send PO on WhatsApp', 'WhatsApp पर भेजें', 'WhatsApp پر بھیجیں')}
            </a>
          )}
        </div>
      )}

      <form onSubmit={handleCreatePo} className="space-y-4">
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden">
          {lowStockProducts.length === 0 ? (
            <div className="p-10 text-center text-xs text-slate-500">
              {L(
                'দারুণ! এই মুহূর্তে কোনো পণ্য লো-স্টকে নেই।',
                'Great! No products are currently below reorder level.',
                'अभी कोई उत्पाद लो-स्टॉक में नहीं है।',
                'اس وقت کوئی پروڈکٹ لو اسٹاک میں نہیں ہے۔'
              )}
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-xs">
                <thead className="bg-slate-50 dark:bg-slate-950 text-slate-500 border-b border-slate-200 dark:border-slate-800">
                  <tr>
                    <th className="px-3 py-2.5 w-10">
                      <input
                        type="checkbox"
                        checked={lowStockProducts.length > 0 && lowStockProducts.every((p) => selectedIds[p.id])}
                        onChange={toggleAll}
                      />
                    </th>
                    <th className="px-3 py-2.5 text-start">{L('পণ্য', 'Product', 'उत्पाद', 'پروڈکٹ')}</th>
                    <th className="px-3 py-2.5 text-end">{L('বর্তমান স্টক', 'Stock', 'स्टॉक', 'اسٹاک')}</th>
                    <th className="px-3 py-2.5 text-end">{L('রি-অর্ডার লেভেল', 'Reorder Lvl', 'रीऑर्डर', 'ری آرڈر')}</th>
                    <th className="px-3 py-2.5 text-end w-28">{L('অর্ডার Qty', 'Order Qty', 'मात्रा', 'مقدار')}</th>
                    <th className="px-3 py-2.5 text-end w-32">{L('ইউনিট খরচ', 'Est. Cost', 'लागत', 'لاگت')}</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                  {lowStockProducts.map((p) => {
                    const isChecked = Boolean(selectedIds[p.id]);
                    const isOut = (p.stockQty || 0) <= 0;
                    return (
                      <tr
                        key={p.id}
                        className={isChecked ? 'bg-blue-50/50 dark:bg-blue-950/20' : ''}
                      >
                        <td className="px-3 py-2">
                          <input
                            type="checkbox"
                            checked={isChecked}
                            onChange={(e) =>
                              setSelectedIds((prev) => ({ ...prev, [p.id]: e.target.checked }))
                            }
                          />
                        </td>
                        <td className="px-3 py-2">
                          <div className="font-medium text-slate-900 dark:text-white">
                            {p.brand} {p.modelName}
                          </div>
                          <div className="text-[10px] text-slate-500">
                            {p.sku} · {p.qualityGrade}
                          </div>
                        </td>
                        <td className={`px-3 py-2 text-end tabular-nums font-bold ${isOut ? 'text-rose-600' : 'text-amber-600'}`}>
                          {p.stockQty}
                        </td>
                        <td className="px-3 py-2 text-end tabular-nums text-slate-500">
                          {p.reorderLevel || 5}
                        </td>
                        <td className="px-3 py-2 text-end">
                          <input
                            type="number"
                            min={1}
                            value={orderQtyMap[p.id] ?? getSuggestedQty(p)}
                            onChange={(e) => {
                              setOrderQtyMap((prev) => ({
                                ...prev,
                                [p.id]: Math.max(1, Number(e.target.value) || 1),
                              }));
                              setSelectedIds((prev) => ({ ...prev, [p.id]: true }));
                            }}
                            className="w-20 px-2 py-1 text-end border border-slate-200 dark:border-slate-700 rounded-md bg-white dark:bg-slate-950 tabular-nums"
                          />
                        </td>
                        <td className="px-3 py-2 text-end">
                          <input
                            type="number"
                            min={0}
                            value={unitCostMap[p.id] ?? p.landedCostBdt ?? 0}
                            onChange={(e) => {
                              setUnitCostMap((prev) => ({
                                ...prev,
                                [p.id]: Math.max(0, Number(e.target.value) || 0),
                              }));
                              setSelectedIds((prev) => ({ ...prev, [p.id]: true }));
                            }}
                            className="w-24 px-2 py-1 text-end border border-slate-200 dark:border-slate-700 rounded-md bg-white dark:bg-slate-950 tabular-nums"
                          />
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </div>

        {selectedItems.length > 0 && (
          <div className="bg-white dark:bg-slate-900 border border-blue-200 dark:border-blue-900 rounded-xl p-4 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3 items-end text-xs">
            <label className="block space-y-1">
              <span className="font-medium text-slate-700 dark:text-slate-300">
                {L('সাপ্লায়ার নির্বাচন করুন *', 'Supplier *', 'सप्लायर *', 'سپلائر *')}
              </span>
              <select
                required
                value={effectiveSupplierId}
                onChange={(e) => setSupplierId(e.target.value)}
                className="w-full px-3 py-2 border border-slate-200 dark:border-slate-700 rounded-lg bg-slate-50 dark:bg-slate-950"
              >
                <option value="">{L('-- সাপ্লায়ার --', '-- Select --', '-- चुनें --', '-- منتخب --')}</option>
                {suppliers.map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.shopName} ({s.name})
                  </option>
                ))}
              </select>
            </label>

            <label className="block space-y-1">
              <span className="font-medium text-slate-700 dark:text-slate-300">
                {L('ডেলিভারি তারিখ (ঐচ্ছিক)', 'Expected Date', 'अपेक्षित तिथि', 'متوقع تاریخ')}
              </span>
              <input
                type="date"
                value={expectedDate}
                onChange={(e) => setExpectedDate(e.target.value)}
                className="w-full px-3 py-2 border border-slate-200 dark:border-slate-700 rounded-lg bg-slate-50 dark:bg-slate-950"
              />
            </label>

            <label className="block space-y-1">
              <span className="font-medium text-slate-700 dark:text-slate-300">
                {L('মন্তব্য', 'Notes', 'नोट्स', 'نوٹس')}
              </span>
              <input
                type="text"
                value={notes}
                onChange={(e) => setNotes(e.target.value)}
                placeholder={L('জরুরি রি-অর্ডার...', 'Urgent reorder...', 'जरूरी...', 'فوری...')}
                className="w-full px-3 py-2 border border-slate-200 dark:border-slate-700 rounded-lg bg-slate-50 dark:bg-slate-950"
              />
            </label>

            <div className="text-end sm:text-start lg:text-end">
              <div className="text-[11px] text-slate-500">
                {selectedItems.length} item(s)
              </div>
              <div className="text-base font-bold tabular-nums text-slate-900 dark:text-white">
                {formatBdt(totalEst)}
              </div>
            </div>

            <button
              type="submit"
              disabled={busy || !effectiveSupplierId || !isAdminView}
              className="inline-flex items-center justify-center gap-1.5 px-4 py-2.5 bg-blue-600 hover:bg-blue-700 text-white font-semibold rounded-lg disabled:opacity-50"
            >
              <ClipboardList className="w-4 h-4" />
              {!isAdminView
                ? L('শুধু অ্যাডমিন', 'Admin Only', 'केवल एडमिन', 'صرف ایڈمن')
                : busy
                  ? L('তৈরি হচ্ছে...', 'Creating...', 'बन रहा है...', 'بن رہا ہے...')
                  : L('PO তৈরি করুন', 'Create PO', 'PO बनाएं', 'PO بنائیں')}
            </button>
          </div>
        )}
      </form>
    </div>
  );
}
