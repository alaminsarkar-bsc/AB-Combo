import {
  CheckCircle2,
  ClipboardList,
  Download,
  PackageCheck,
  Plus,
  Search,
  Trash2,
  X,
} from 'lucide-react';
import { useMemo, useState } from 'react';
import {
  createPurchaseOrder,
  receivePurchaseOrderGrn,
  updatePurchaseOrderStatus,
} from '../services/erpService';
import { makeL } from '../i18n';
import { useBackHandler } from '../hooks/useMobileBack';
import type {
  LangCode,
  Product,
  PurchaseOrder,
  PurchaseOrderItem,
  PurchaseOrderStatus,
  Supplier,
} from '../types';
import { exportCsvFile, formatBdt, formatDateTime, getActiveCurrencySymbol } from '../utils/format';
import { formatUserError } from '../utils/friendlyError';

interface PurchaseOrdersPanelProps {
  lang: LangCode;
  isAdminView: boolean;
  orgId: string;
  uid: string;
  userName: string;
  products: Product[];
  suppliers: Supplier[];
  purchaseOrders: PurchaseOrder[];
  defaultBranchId?: string;
  onRefresh: () => Promise<void>;
}

const STATUS_STYLE: Record<PurchaseOrderStatus, string> = {
  draft: 'bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300',
  ordered: 'bg-blue-50 dark:bg-blue-950/40 text-blue-700 dark:text-blue-300',
  partial: 'bg-amber-50 dark:bg-amber-950/40 text-amber-700 dark:text-amber-300',
  received: 'bg-emerald-50 dark:bg-emerald-950/40 text-emerald-700 dark:text-emerald-300',
  cancelled: 'bg-red-50 dark:bg-red-950/40 text-red-700 dark:text-red-300',
};

const getPoStatusLabel = (status: PurchaseOrderStatus, L: ReturnType<typeof makeL>): string => {
  switch (status) {
    case 'draft':
      return L('খসড়া (Draft)', 'Draft', 'ड्राफ़्ट (Draft)', 'ڈرافٹ (Draft)');
    case 'ordered':
      return L('অর্ডারকৃত (Ordered)', 'Ordered', 'ऑर्डर किया गया', 'آرڈر شدہ');
    case 'partial':
      return L('আংশিক রিসিভ (Partial)', 'Partial', 'आंशिक प्राप्त', 'جزوی وصول');
    case 'received':
      return L('সম্পূর্ণ রিসিভ (GRN)', 'Received (GRN)', 'प्राप्त (GRN)', 'مکمل وصول (GRN)');
    case 'cancelled':
      return L('বাতিল (Cancelled)', 'Cancelled', 'रद्द (Cancelled)', 'منسوخ');
  }
};

export function PurchaseOrdersPanel({
  lang,
  isAdminView,
  orgId,
  uid,
  userName,
  products,
  suppliers,
  purchaseOrders,
  defaultBranchId,
  onRefresh,
}: PurchaseOrdersPanelProps) {
  const L = makeL(lang);
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState<'all' | PurchaseOrderStatus>('all');
  const [createOpen, setCreateOpen] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [feedback, setFeedback] = useState('');
  const [errorMsg, setErrorMsg] = useState('');

  // Create PO form
  const [poNo, setPoNo] = useState(
    `PO-${new Date().getFullYear()}-${String(purchaseOrders.length + 101)}`
  );
  const [supplierId, setSupplierId] = useState('');
  const [expectedDate, setExpectedDate] = useState('');
  const [initialStatus, setInitialStatus] = useState<'draft' | 'ordered'>('ordered');
  const [poNotes, setPoNotes] = useState('');
  const [skuSearch, setSkuSearch] = useState('');
  const [poItems, setPoItems] = useState<PurchaseOrderItem[]>([]);

  // GRN Receive modal
  const [grnPo, setGrnPo] = useState<PurchaseOrder | null>(null);
  const [receiveQtyMap, setReceiveQtyMap] = useState<Record<string, number>>({});
  const [addSupplierDue, setAddSupplierDue] = useState(true);
  const [receiving, setReceiving] = useState(false);

  useBackHandler(createOpen, () => setCreateOpen(false));
  useBackHandler(Boolean(grnPo), () => setGrnPo(null));

  const filteredPos = useMemo(() => {
    const q = search.trim().toLowerCase();
    return purchaseOrders.filter((po) => {
      if (statusFilter !== 'all' && po.status !== statusFilter) return false;
      if (!q) return true;
      return (
        po.poNo.toLowerCase().includes(q) ||
        po.supplierName.toLowerCase().includes(q) ||
        (po.notes || '').toLowerCase().includes(q)
      );
    });
  }, [purchaseOrders, search, statusFilter]);

  const pickerProducts = useMemo(() => {
    const q = skuSearch.trim().toLowerCase();
    if (!q) return products.slice(0, 20);
    return products
      .filter(
        (p) =>
          p.modelName.toLowerCase().includes(q) ||
          p.sku.toLowerCase().includes(q) ||
          p.brand.toLowerCase().includes(q) ||
          p.barcode.toLowerCase().includes(q)
      )
      .slice(0, 25);
  }, [products, skuSearch]);

  const openCreateModal = () => {
    setPoNo(`PO-${new Date().getFullYear()}-${String(purchaseOrders.length + 101)}`);
    setSupplierId(suppliers[0]?.id || '');
    setExpectedDate('');
    setInitialStatus('ordered');
    setPoNotes('');
    setSkuSearch('');
    setPoItems([]);
    setErrorMsg('');
    setCreateOpen(true);
  };

  const addProductToPo = (p: Product) => {
    setPoItems((prev) => {
      const exists = prev.find((it) => it.productId === p.id);
      if (exists) {
        return prev.map((it) =>
          it.productId === p.id ? { ...it, orderedQty: it.orderedQty + 1 } : it
        );
      }
      return [
        ...prev,
        {
          productId: p.id,
          sku: p.sku,
          modelName: p.modelName,
          brand: p.brand,
          qualityGrade: p.qualityGrade,
          orderedQty: 5,
          receivedQty: 0,
          unitCostBdt: Math.round(p.landedCostBdt || 0),
        },
      ];
    });
  };

  const poEstimatedTotal = poItems.reduce(
    (sum, it) => sum + Math.max(1, it.orderedQty) * Math.max(0, it.unitCostBdt),
    0
  );

  const handleSavePo = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!isAdminView || !supplierId || poItems.length === 0) return;
    const sup = suppliers.find((s) => s.id === supplierId);
    if (!sup) return;
    setSubmitting(true);
    setErrorMsg('');
    try {
      await createPurchaseOrder(orgId, {
        poNo: poNo.trim() || `PO-${Date.now().toString().slice(-5)}`,
        supplierId: sup.id,
        supplierName: sup.shopName,
        status: initialStatus,
        items: poItems.map((it) => ({
          ...it,
          orderedQty: Math.max(1, Math.round(it.orderedQty)),
          receivedQty: 0,
          unitCostBdt: Math.max(0, Number(it.unitCostBdt) || 0),
        })),
        expectedDate,
        totalEstimatedBdt: Math.round(poEstimatedTotal),
        notes: poNotes,
        createdBy: uid,
        createdByName: userName,
      });
      setCreateOpen(false);
      setFeedback(
        L(
          'পারচেজ অর্ডার (PO) সফলভাবে তৈরি হয়েছে!',
          'Purchase Order created successfully!',
          'परचेज़ ऑर्डर (PO) सफलतापूर्वक बनाया गया!',
          'پرچیز آرڈر (PO) کامیابی سے بن گیا!'
        )
      );
      setTimeout(() => setFeedback(''), 3500);
      await onRefresh();
    } catch (err) {
      setErrorMsg(
        formatUserError(
          err,
          lang,
          L('PO তৈরি করা যায়নি।', 'Failed to create PO.', 'PO नहीं बनाया जा सका।', 'PO نہیں بن سکا۔')
        )
      );
    } finally {
      setSubmitting(false);
    }
  };

  const handleStatusChange = async (po: PurchaseOrder, status: PurchaseOrderStatus) => {
    setErrorMsg('');
    try {
      await updatePurchaseOrderStatus(po.id, status);
      await onRefresh();
    } catch (err) {
      setErrorMsg(
        formatUserError(
          err,
          lang,
          L('স্ট্যাটাস আপডেট করা যায়নি।', 'Status update failed.', 'स्थिति अपडेट नहीं हो सकी।', 'حیثیت اپ ڈیٹ نہیں ہو سکی۔')
        )
      );
    }
  };

  const openGrnModal = (po: PurchaseOrder) => {
    const init: Record<string, number> = {};
    for (const it of po.items) {
      init[it.productId] = Math.max(0, it.orderedQty - it.receivedQty);
    }
    setReceiveQtyMap(init);
    setAddSupplierDue(true);
    setErrorMsg('');
    setGrnPo(po);
  };

  const handleConfirmGrn = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!grnPo || !isAdminView) return;
    setReceiving(true);
    setErrorMsg('');
    try {
      await receivePurchaseOrderGrn({
        orgId,
        uid,
        userName,
        po: grnPo,
        receiveQtyMap,
        currentProducts: products,
        addSupplierDue,
        defaultBranchId,
      });
      setGrnPo(null);
      setFeedback(
        L(
          'GRN সম্পন্ন হয়েছে — স্টক ও স্টক কার্ড আপডেট হয়েছে!',
          'GRN received — stock & movement ledger updated!',
          'GRN प्राप्त हुआ — स्टॉक व मूवमेंट लेजर अपडेट!',
          'GRN موصول ہو گیا — اسٹاک اور موومنٹ لیجر اپ ڈیٹ ہو گئے!'
        )
      );
      setTimeout(() => setFeedback(''), 3500);
      await onRefresh();
    } catch (err) {
      setErrorMsg(
        formatUserError(
          err,
          lang,
          L('GRN রিসিভ করা যায়নি।', 'GRN receive failed.', 'GRN प्राप्त नहीं हो सका।', 'GRN موصول نہیں ہو سکا۔')
        )
      );
    } finally {
      setReceiving(false);
    }
  };

  const openCount = purchaseOrders.filter(
    (p) => p.status === 'draft' || p.status === 'ordered' || p.status === 'partial'
  ).length;
  const openValue = purchaseOrders
    .filter((p) => p.status === 'draft' || p.status === 'ordered' || p.status === 'partial')
    .reduce((sum, po) => {
      const remVal = po.items.reduce(
        (s, it) => s + Math.max(0, it.orderedQty - it.receivedQty) * (it.unitCostBdt || 0),
        0
      );
      return sum + remVal;
    }, 0);

  return (
    <div className="space-y-4">
      <div className="grid grid-cols-2 lg:grid-cols-3 gap-3">
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-4 space-y-1">
          <div className="text-xs text-slate-500">
            {L('চলমান অর্ডার (Open PO)', 'Open Purchase Orders', 'खुले परचेज़ ऑर्डर (PO)', 'کھلے پرچیز آرڈر (PO)')}
          </div>
          <div className="text-2xl font-bold font-mono tabular-nums text-blue-600 dark:text-blue-400">
            {openCount}
          </div>
          <div className="text-[11px] text-slate-500">
            {L(`মোট ${purchaseOrders.length}টি PO`, `${purchaseOrders.length} total POs`, `कुल ${purchaseOrders.length} PO`, `کل ${purchaseOrders.length} PO`)}
          </div>
        </div>
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-4 space-y-1">
          <div className="text-xs text-slate-500">
            {L('বাকি রিসিভ মূল্য (Pending Value)', 'Pending GRN Value', 'लंबित GRN मूल्य', 'زیرِ التواء GRN مالیت')}
          </div>
          <div className="text-2xl font-bold font-mono tabular-nums text-slate-900 dark:text-white">
            {formatBdt(openValue)}
          </div>
          <div className="text-[11px] text-slate-500">
            {L('আংশিক বা সম্পূর্ণ রিসিভ বাকি', 'Awaiting delivery / receiving', 'डिलीवरी / प्राप्ति प्रतीक्षित', 'ڈیلیوری / وصولی باقی')}
          </div>
        </div>
        <div className="col-span-2 lg:col-span-1 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-4 flex items-center justify-between gap-3">
          <div className="min-w-0">
            <div className="text-xs font-semibold text-slate-900 dark:text-white">
              {L('নতুন PO → আংশিক/পূর্ণ GRN', 'Formal PO → GRN Flow', 'नया PO → आंशिक/पूर्ण GRN', 'نیا PO → جزوی/مکمل GRN')}
            </div>
            <div className="text-[11px] text-slate-500">
              {L(
                'মাল ধাপে ধাপে এলে আংশিক স্টক রিসিভ করুন',
                'Receive partial or full shipments safely',
                'माल किस्तों में आने पर आंशिक स्टॉक प्राप्त करें',
                'مال قسطوں میں آنے پر جزوی اسٹاک وصول کریں'
              )}
            </div>
          </div>
          {isAdminView && (
            <button
              type="button"
              onClick={openCreateModal}
              className="min-h-[40px] inline-flex items-center gap-1.5 px-3.5 py-2 bg-blue-600 hover:bg-blue-700 text-white text-xs font-semibold rounded-lg shrink-0"
            >
              <Plus className="w-4 h-4" />
              {L('নতুন PO', 'New PO', 'नया PO', 'نیا PO')}
            </button>
          )}
        </div>
      </div>

      {feedback && (
        <div className="p-2.5 rounded-lg bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-200 dark:border-emerald-800 text-xs text-emerald-700 dark:text-emerald-300 flex items-center gap-2 font-medium">
          <CheckCircle2 className="w-4 h-4 shrink-0" />
          <span>{feedback}</span>
        </div>
      )}

      {errorMsg && (
        <div className="p-2.5 rounded-lg bg-red-50 dark:bg-red-950/40 border border-red-200 dark:border-red-800 text-xs text-red-700 dark:text-red-300 font-medium">
          {errorMsg}
        </div>
      )}

      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden">
        <div className="p-3 border-b border-slate-200 dark:border-slate-800 flex flex-wrap items-center justify-between gap-3">
          <div className="relative flex-1 min-w-[200px]">
            <Search className="w-4 h-4 text-slate-400 absolute start-3 top-1/2 -translate-y-1/2" />
            <input
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder={L(
                'PO নম্বর বা সাপ্লায়ার খুঁজুন...',
                'Search PO number or supplier...',
                'PO नंबर या सप्लायर खोजें...',
                'PO نمبر یا سپلائر تلاش کریں...'
              )}
              className="w-full ps-9 pe-3 py-2 text-xs bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-700 rounded-lg"
            />
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <select
              value={statusFilter}
              onChange={(e) => setStatusFilter(e.target.value as 'all' | PurchaseOrderStatus)}
              className="px-3 py-2 text-xs border border-slate-200 dark:border-slate-700 rounded-lg bg-slate-50 dark:bg-slate-950"
            >
              <option value="all">{L('সব স্ট্যাটাস', 'All Statuses', 'सभी स्थिति', 'تمام سٹیٹس')}</option>
              <option value="draft">{getPoStatusLabel('draft', L)}</option>
              <option value="ordered">{getPoStatusLabel('ordered', L)}</option>
              <option value="partial">{getPoStatusLabel('partial', L)}</option>
              <option value="received">{getPoStatusLabel('received', L)}</option>
              <option value="cancelled">{getPoStatusLabel('cancelled', L)}</option>
            </select>
            <button
              type="button"
              onClick={() =>
                exportCsvFile(
                  'hishabdesk_purchase_orders.csv',
                  ['PO No', 'Supplier', 'Status', 'Expected Date', 'Items', 'Ordered Qty', 'Received Qty', 'Est Value BDT', 'Notes'],
                  filteredPos.map((po) => [
                    po.poNo,
                    po.supplierName,
                    po.status,
                    po.expectedDate || '',
                    po.items.length,
                    po.items.reduce((s, x) => s + x.orderedQty, 0),
                    po.items.reduce((s, x) => s + x.receivedQty, 0),
                    po.totalEstimatedBdt,
                    po.notes || '',
                  ])
                )
              }
              className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium border border-slate-200 dark:border-slate-700 rounded-lg hover:bg-slate-50 dark:hover:bg-slate-800"
            >
              <Download className="w-3.5 h-3.5" />
              CSV
            </button>
          </div>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-xs">
            <thead className="bg-slate-50 dark:bg-slate-950/60 text-slate-500 border-b border-slate-200 dark:border-slate-800">
              <tr>
                <th className="px-4 py-3 text-start font-medium">{L('PO # ও তারিখ', 'PO # & Date', 'PO # व तिथि', 'PO # اور تاریخ')}</th>
                <th className="px-4 py-3 text-start font-medium">{L('সাপ্লায়ার', 'Supplier', 'सप्लायर', 'سپلائر')}</th>
                <th className="px-4 py-3 text-start font-medium">{L('রিসিভ অগ্রগতি (GRN)', 'Progress (GRN)', 'प्रगति (GRN)', 'پیش رفت (GRN)')}</th>
                <th className="px-4 py-3 text-start font-medium">{L('স্ট্যাটাস', 'Status', 'स्थिति', 'حیثیت')}</th>
                <th className="px-4 py-3 text-end font-medium">{L('আনুমানিক মূল্য', 'Est. Value', 'अनुमानित मूल्य', 'تخمینہ مالیت')}</th>
                <th className="px-4 py-3 text-end font-medium">{L('অ্যাকশন', 'Actions', 'कार्रवाई', 'ایکشن')}</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
              {filteredPos.map((po) => {
                const ordered = po.items.reduce((s, x) => s + x.orderedQty, 0);
                const received = po.items.reduce((s, x) => s + x.receivedQty, 0);
                const pct = ordered > 0 ? Math.min(100, Math.round((received / ordered) * 100)) : 0;
                const canReceive =
                  isAdminView &&
                  (po.status === 'ordered' || po.status === 'partial') &&
                  received < ordered;
                return (
                  <tr key={po.id} className="hover:bg-slate-50/70 dark:hover:bg-slate-800/40">
                    <td className="px-4 py-3">
                      <div className="font-mono font-bold text-slate-900 dark:text-white">
                        {po.poNo}
                      </div>
                      <div className="text-[11px] text-slate-500">
                        {formatDateTime(po.createdAt)}
                        {po.expectedDate ? ` · ETA ${po.expectedDate}` : ''}
                      </div>
                    </td>
                    <td className="px-4 py-3">
                      <div className="font-medium text-slate-900 dark:text-white">
                        {po.supplierName}
                      </div>
                      <div className="text-[11px] text-slate-500 truncate max-w-[200px]">
                        {po.items.map((x) => `${x.modelName} (${x.receivedQty}/${x.orderedQty})`).slice(0, 2).join(', ')}
                        {po.items.length > 2 ? ` +${po.items.length - 2}` : ''}
                      </div>
                    </td>
                    <td className="px-4 py-3">
                      <div className="font-mono tabular-nums font-semibold text-slate-700 dark:text-slate-300">
                        {received} / {ordered} ({pct}%)
                      </div>
                      <div className="w-28 h-1.5 bg-slate-200 dark:bg-slate-800 rounded-full overflow-hidden mt-1">
                        <div
                          className="h-full bg-emerald-600 transition-all"
                          style={{ width: `${pct}%` }}
                        />
                      </div>
                    </td>
                    <td className="px-4 py-3">
                      <span
                        className={`inline-block px-2 py-0.5 rounded font-semibold text-[11px] ${STATUS_STYLE[po.status]}`}
                      >
                        {getPoStatusLabel(po.status, L)}
                      </span>
                    </td>
                    <td className="px-4 py-3 text-end font-mono tabular-nums font-semibold">
                      {formatBdt(po.totalEstimatedBdt)}
                    </td>
                    <td className="px-4 py-3 text-end">
                      <div className="inline-flex items-center gap-1.5">
                        {isAdminView && po.status === 'draft' && (
                          <button
                            type="button"
                            onClick={() => handleStatusChange(po, 'ordered')}
                            className="px-2.5 py-1 rounded bg-blue-600 hover:bg-blue-700 text-white text-[11px] font-semibold"
                          >
                            {L('অর্ডার পাঠান', 'Mark Ordered', 'ऑर्डर भेजें', 'آرڈر بھیجیں')}
                          </button>
                        )}
                        {canReceive && (
                          <button
                            type="button"
                            onClick={() => openGrnModal(po)}
                            className="inline-flex items-center gap-1 px-2.5 py-1 rounded bg-emerald-600 hover:bg-emerald-700 text-white text-[11px] font-semibold whitespace-nowrap"
                          >
                            <PackageCheck className="w-3.5 h-3.5" />
                            {L('রিসিভ (GRN)', 'Receive GRN', 'रिसीव (GRN)', 'وصول (GRN)')}
                          </button>
                        )}
                        {isAdminView && (po.status === 'draft' || po.status === 'ordered') && received === 0 && (
                          <button
                            type="button"
                            onClick={() => handleStatusChange(po, 'cancelled')}
                            className="px-2 py-1 rounded border border-slate-200 dark:border-slate-700 text-red-600 text-[11px] hover:bg-red-50 dark:hover:bg-red-950/30"
                          >
                            {L('বাতিল', 'Cancel', 'रद्द', 'منسوخ')}
                          </button>
                        )}
                      </div>
                    </td>
                  </tr>
                );
              })}
              {filteredPos.length === 0 && (
                <tr>
                  <td colSpan={6} className="px-4 py-10 text-center text-slate-500">
                    <ClipboardList className="w-8 h-8 mx-auto mb-2 text-slate-300 dark:text-slate-700" />
                    {L(
                      'এখনো কোনো পারচেজ অর্ডার (PO) তৈরি হয়নি।',
                      'No purchase orders found.',
                      'कोई परचेज़ ऑर्डर नहीं मिला।',
                      'کوئی پرچیز آرڈر نہیں ملا۔'
                    )}
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* Create PO Modal */}
      {createOpen && (
        <div className="fixed inset-0 z-50 bg-slate-950/70 flex items-center justify-center p-4 overflow-y-auto">
          <form
            onSubmit={handleSavePo}
            className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl w-full max-w-4xl my-6 overflow-hidden text-xs"
          >
            <div className="px-5 py-4 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between">
              <div>
                <h3 className="text-base font-semibold text-slate-900 dark:text-white">
                  {L('নতুন পারচেজ অর্ডার (PO)', 'New Purchase Order', 'नया परचेज़ ऑर्डर (PO)', 'نیا پرچیز آرڈر (PO)')}
                </h3>
                <p className="text-[11px] text-slate-500">
                  {L(
                    'মাল অর্ডার করে রাখুন; ডেলিভারি এলে ধাপে ধাপে (Partial/Full) GRN রিসিভ করুন।',
                    'Track supplier orders before stock arrives, then receive partially or in full via GRN.',
                    'सप्लायर ऑर्डर ट्रैक करें और डिलीवरी आने पर आंशिक या पूर्ण GRN प्राप्त करें।',
                    'سپلائر آرڈر ٹریک کریں اور مال آنے پر جزوی یا مکمل GRN وصول کریں۔'
                  )}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setCreateOpen(false)}
                className="p-1.5 rounded-lg hover:bg-slate-100 dark:hover:bg-slate-800"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="p-5 grid grid-cols-1 lg:grid-cols-12 gap-5 max-h-[70vh] overflow-y-auto">
              <div className="lg:col-span-5 space-y-2">
                <div className="relative">
                  <Search className="w-3.5 h-3.5 text-slate-400 absolute start-3 top-1/2 -translate-y-1/2" />
                  <input
                    value={skuSearch}
                    onChange={(e) => setSkuSearch(e.target.value)}
                    placeholder={L('SKU বা প্রোডাক্ট খুঁজুন...', 'Search SKU or product...', 'SKU या उत्पाद खोजें...', 'SKU یا پروڈکٹ تلاش کریں...')}
                    className="w-full ps-8 pe-3 py-2 border border-slate-200 dark:border-slate-700 rounded-lg bg-slate-50 dark:bg-slate-950"
                  />
                </div>
                <div className="border border-slate-200 dark:border-slate-800 rounded-lg divide-y divide-slate-100 dark:divide-slate-800 max-h-72 overflow-y-auto">
                  {pickerProducts.map((p) => (
                    <button
                      key={p.id}
                      type="button"
                      onClick={() => addProductToPo(p)}
                      className="w-full px-3 py-2 text-start hover:bg-slate-50 dark:hover:bg-slate-800/60 flex items-center justify-between gap-2"
                    >
                      <div className="min-w-0">
                        <div className="font-semibold text-slate-900 dark:text-white truncate">
                          {p.brand} {p.modelName}
                        </div>
                        <div className="text-[11px] font-mono text-slate-500">
                          {p.sku} · Stock: {p.stockQty}
                        </div>
                      </div>
                      <span className="font-mono text-[11px] font-bold text-blue-600 shrink-0">
                        + {L('যোগ', 'Add', 'जोड़ें', 'شامل')}
                      </span>
                    </button>
                  ))}
                </div>
              </div>

              <div className="lg:col-span-7 space-y-3">
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label className="block font-medium mb-1">PO Number *</label>
                    <input
                      required
                      value={poNo}
                      onChange={(e) => setPoNo(e.target.value)}
                      className="w-full px-3 py-2 font-mono border border-slate-200 dark:border-slate-700 rounded-lg bg-slate-50 dark:bg-slate-950"
                    />
                    <p className="mt-1 text-[10px] text-slate-500 dark:text-slate-400 leading-snug">
                      {L('আবশ্যক: অর্ডারের ইউনিক PO নম্বর।', 'Required: unique PO ID.')}
                    </p>
                  </div>
                  <div>
                    <label className="block font-medium mb-1">Supplier *</label>
                    <select
                      required
                      value={supplierId}
                      onChange={(e) => setSupplierId(e.target.value)}
                      className="w-full px-3 py-2 border border-slate-200 dark:border-slate-700 rounded-lg bg-slate-50 dark:bg-slate-950"
                    >
                      <option value="">-- Select Supplier --</option>
                      {suppliers.map((s) => (
                        <option key={s.id} value={s.id}>
                          {s.shopName} ({s.name})
                        </option>
                      ))}
                    </select>
                    <p className="mt-1 text-[10px] text-slate-500 dark:text-slate-400 leading-snug">
                      {L('আবশ্যক: যে সাপ্লায়ারকে অর্ডার দিচ্ছেন।', 'Required: vendor receiving order.')}
                    </p>
                  </div>
                  <div>
                    <label className="block font-medium mb-1">Expected Delivery Date</label>
                    <input
                      type="date"
                      value={expectedDate}
                      onChange={(e) => setExpectedDate(e.target.value)}
                      className="w-full px-3 py-2 font-mono border border-slate-200 dark:border-slate-700 rounded-lg bg-slate-50 dark:bg-slate-950"
                    />
                    <p className="mt-1 text-[10px] text-slate-500 dark:text-slate-400 leading-snug">
                      {L('ঐচ্ছিক: সম্ভাব্য মাল পৌঁছানোর তারিখ।', 'Optional expected delivery date.')}
                    </p>
                  </div>
                  <div>
                    <label className="block font-medium mb-1">Initial Status</label>
                    <select
                      value={initialStatus}
                      onChange={(e) => setInitialStatus(e.target.value as 'draft' | 'ordered')}
                      className="w-full px-3 py-2 border border-slate-200 dark:border-slate-700 rounded-lg bg-slate-50 dark:bg-slate-950"
                    >
                      <option value="ordered">Ordered (Sent to Supplier)</option>
                      <option value="draft">Draft (Internal Plan)</option>
                    </select>
                    <p className="mt-1 text-[10px] text-slate-500 dark:text-slate-400 leading-snug">
                      {L('সাপ্লায়ারকে পাঠালে Ordered, খসড়া হলে Draft রাখুন।', 'Ordered = sent, Draft = internal plan.')}
                    </p>
                  </div>
                </div>

                <div className="border border-slate-200 dark:border-slate-800 rounded-lg divide-y divide-slate-100 dark:divide-slate-800 max-h-52 overflow-y-auto">
                  {poItems.map((it) => (
                    <div key={it.productId} className="p-2.5 flex flex-wrap items-center justify-between gap-2">
                      <div className="min-w-0 flex-1">
                        <div className="font-semibold text-slate-900 dark:text-white truncate">
                          {it.modelName}
                        </div>
                        <div className="text-[11px] font-mono text-slate-500">{it.sku}</div>
                      </div>
                      <div className="flex items-center gap-2 font-mono">
                        <input
                          type="number"
                          min={1}
                          value={it.orderedQty}
                          onChange={(e) => {
                            const q = Math.max(1, Number(e.target.value) || 1);
                            setPoItems((prev) =>
                              prev.map((x) =>
                                x.productId === it.productId ? { ...x, orderedQty: q } : x
                              )
                            );
                          }}
                          className="w-16 text-center px-2 py-1 border border-slate-200 dark:border-slate-700 rounded bg-slate-50 dark:bg-slate-950"
                          title="Ordered Qty"
                        />
                        <span className="text-slate-500 dark:text-slate-400">×</span>
                        <input
                          type="number"
                          min={0}
                          value={it.unitCostBdt}
                          onChange={(e) => {
                            const cost = Math.max(0, Number(e.target.value) || 0);
                            setPoItems((prev) =>
                              prev.map((x) =>
                                x.productId === it.productId ? { ...x, unitCostBdt: cost } : x
                              )
                            );
                          }}
                          className="w-20 text-end px-2 py-1 border border-slate-200 dark:border-slate-700 rounded bg-slate-50 dark:bg-slate-950"
                          title={`Est. Unit Cost (${getActiveCurrencySymbol()})`}
                        />
                        <button
                          type="button"
                          onClick={() =>
                            setPoItems((prev) => prev.filter((x) => x.productId !== it.productId))
                          }
                          className="p-1 text-red-500 hover:bg-red-50 dark:hover:bg-red-950/30 rounded"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </div>
                  ))}
                  {poItems.length === 0 && (
                    <div className="p-5 text-center text-slate-500 dark:text-slate-400">
                      {L(
                        'পাশ থেকে প্রোডাক্ট বেছে PO-তে যোগ করুন',
                        'Select products from the list to build this PO',
                        'सूची से उत्पाद चुनकर इस PO में जोड़ें',
                        'فہرست سے پروڈکٹس منتخب کر کے اس PO میں شامل کریں'
                      )}
                    </div>
                  )}
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 items-end">
                  <div>
                    <label className="block font-medium mb-1">{L('নোট', 'Notes', 'नोट्स', 'نوٹس')}</label>
                    <input
                      value={poNotes}
                      onChange={(e) => setPoNotes(e.target.value)}
                      placeholder={L('ডেলিভারি শর্ত / নোট...', 'Delivery terms / note...', 'डिलीवरी शर्तें / नोट...', 'ڈیلیوری شرائط / نوٹ...')}
                      className="w-full px-3 py-2 border border-slate-200 dark:border-slate-700 rounded-lg bg-slate-50 dark:bg-slate-950"
                    />
                  </div>
                  <div className="p-2.5 rounded-lg bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 flex justify-between font-mono font-bold">
                    <span className="text-slate-500 font-sans">{L('মোট আনুমানিক:', 'Est. Total:', 'कुल अनुमानित:', 'کل تخمینہ:')}</span>
                    <span>{formatBdt(poEstimatedTotal)}</span>
                  </div>
                </div>
              </div>
            </div>

            <div className="px-5 py-4 border-t border-slate-200 dark:border-slate-800 flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setCreateOpen(false)}
                className="px-4 py-2 border border-slate-200 dark:border-slate-700 rounded-lg"
              >
                {L('বাতিল', 'Cancel', 'रद्द करें', 'منسوخ')}
              </button>
              <button
                type="submit"
                disabled={submitting || !supplierId || poItems.length === 0}
                className="px-5 py-2 bg-blue-600 hover:bg-blue-700 text-white font-semibold rounded-lg disabled:opacity-50"
              >
                {submitting
                  ? L('সেভ হচ্ছে...', 'Saving...', 'सेव हो रहा है...', 'محفوظ ہو رہا ہے...')
                  : L('PO সংরক্ষণ করুন', 'Create PO', 'PO बनाएं', 'PO محفوظ کریں')}
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Receive GRN Modal */}
      {grnPo && (
        <div className="fixed inset-0 z-50 bg-slate-950/70 flex items-center justify-center p-4 overflow-y-auto">
          <form
            onSubmit={handleConfirmGrn}
            className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl w-full max-w-2xl my-6 overflow-hidden text-xs"
          >
            <div className="px-5 py-4 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between">
              <div>
                <h3 className="text-base font-semibold text-slate-900 dark:text-white">
                  {L(
                    `মাল রিসিভ (GRN) — ${grnPo.poNo}`,
                    `Receive Goods (GRN) — ${grnPo.poNo}`,
                    `माल प्राप्ति (GRN) — ${grnPo.poNo}`,
                    `مال وصولی (GRN) — ${grnPo.poNo}`
                  )}
                </h3>
                <p className="text-[11px] text-slate-500">
                  {grnPo.supplierName} ·{' '}
                  {L(
                    'আংশিক বা সম্পূর্ণ পরিমাণ লিখে স্টকে যোগ করুন',
                    'Enter received qty per line (partial or full)',
                    'आंशिक या पूर्ण मात्रा दर्ज करें',
                    'جزوی یا مکمل مقدار درج کریں'
                  )}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setGrnPo(null)}
                className="p-1.5 rounded-lg hover:bg-slate-100 dark:hover:bg-slate-800"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="p-5 space-y-4">
              <div className="border border-slate-200 dark:border-slate-800 rounded-lg divide-y divide-slate-100 dark:divide-slate-800 max-h-72 overflow-y-auto">
                {grnPo.items.map((it) => {
                  const remaining = Math.max(0, it.orderedQty - it.receivedQty);
                  return (
                    <div
                      key={it.productId}
                      className="p-3 flex flex-wrap items-center justify-between gap-3"
                    >
                      <div className="min-w-0 flex-1">
                        <div className="font-semibold text-slate-900 dark:text-white">
                          {it.modelName}
                        </div>
                        <div className="text-[11px] font-mono text-slate-500">
                          {it.sku} · Ordered {it.orderedQty} · Already Recv {it.receivedQty} · Rem {remaining}
                        </div>
                      </div>
                      <div className="flex items-center gap-2 font-mono">
                        <span className="text-[11px] text-slate-500">Recv Now:</span>
                        <input
                          type="number"
                          min={0}
                          max={remaining}
                          disabled={remaining === 0}
                          value={receiveQtyMap[it.productId] ?? 0}
                          onChange={(e) => {
                            const val = Math.min(remaining, Math.max(0, Number(e.target.value) || 0));
                            setReceiveQtyMap((prev) => ({ ...prev, [it.productId]: val }));
                          }}
                          className="w-20 text-center px-2 py-1.5 border border-slate-200 dark:border-slate-700 rounded-lg bg-slate-50 dark:bg-slate-950 font-bold"
                        />
                      </div>
                    </div>
                  );
                })}
              </div>

              <label className="flex items-center gap-2 cursor-pointer select-none">
                <input
                  type="checkbox"
                  checked={addSupplierDue}
                  onChange={(e) => setAddSupplierDue(e.target.checked)}
                  className="rounded border-slate-300"
                />
                <span className="font-medium text-slate-700 dark:text-slate-300">
                  {L(
                    'রিসিভ করা মালের মূল্য সাপ্লায়ারের দেনা খাতায় (Payable Due) যোগ করুন',
                    'Add received goods value to supplier payable due',
                    'प्राप्त माल का मूल्य सप्लायर देय खाते में जोड़ें',
                    'وصول شدہ مال کی مالیت سپلائر کے واجب الادا کھاتے میں شامل کریں'
                  )}
                </span>
              </label>

              <div className="p-3 rounded-lg bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 flex justify-between font-mono font-bold">
                <span>{L('বর্তমানে রিসিভ মূল্য:', 'Receiving Value Now:', 'प्राप्त हो रहा मूल्य:', 'موجودہ وصولی مالیت:')}</span>
                <span>
                  {formatBdt(
                    grnPo.items.reduce(
                      (s, it) =>
                        s +
                        Math.min(
                          Math.max(0, it.orderedQty - it.receivedQty),
                          Math.max(0, receiveQtyMap[it.productId] || 0)
                        ) *
                          (it.unitCostBdt || 0),
                      0
                    )
                  )}
                </span>
              </div>
            </div>

            <div className="px-5 py-4 border-t border-slate-200 dark:border-slate-800 flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setGrnPo(null)}
                className="px-4 py-2 border border-slate-200 dark:border-slate-700 rounded-lg"
              >
                {L('বাতিল', 'Cancel', 'रद्द करें', 'منسوخ')}
              </button>
              <button
                type="submit"
                disabled={receiving}
                className="px-5 py-2 bg-emerald-600 hover:bg-emerald-700 text-white font-semibold rounded-lg disabled:opacity-50"
              >
                {receiving
                  ? L('রিসিভ হচ্ছে...', 'Receiving...', 'प्राप्त हो रहा है...', 'وصول ہو رہا ہے...')
                  : L('স্টকে রিসিভ নিশ্চিত করুন', 'Confirm GRN Stock-In', 'GRN स्टॉक-इन पुष्टि करें', 'GRN اسٹاک ان کی تصدیق کریں')}
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}
