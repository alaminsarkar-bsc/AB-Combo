import {
  AlertTriangle,
  Banknote,
  Building2,
  CalendarClock,
  ClipboardList,
  Download,
  Edit3,
  History,
  MessageCircle,
  Minus,
  PackagePlus,
  Plus,
  RotateCcw,
  ScanLine,
  Search,
  ShoppingBag,
  Trash2,
  Upload,
  X,
} from 'lucide-react';
import { useMemo, useState } from 'react';
import { CsvImportModal } from '../components/CsvImportModal';
import { PurchaseMemoScannerModal } from '../components/PurchaseMemoScannerModal';
import { PurchaseOrdersPanel } from '../components/PurchaseOrdersPanel';
import { SmartReorderPanel } from '../components/SmartReorderPanel';
import { ButtonHint } from '../components/UserManualCenter';
import { useBackHandler } from '../hooks/useMobileBack';
import { makeL, useT } from '../i18n';
import {
  createLocalPurchase,
  createPurchaseReturn,
  recordSupplierDuePayment,
  savePurchasesBulk,
  saveSupplier,
  saveSuppliersBulk,
} from '../services/erpService';
import type {
  LangCode,
  LedgerPaymentMethod,
  LocalPurchase,
  LocalPurchaseItem,
  Product,
  PurchaseOrder,
  PurchaseReturn,
  Supplier,
} from '../types';
import {
  buildWhatsAppUrl,
  exportCsvFile,
  formatBdt,
  formatDateTime,
  getActiveCurrencySymbol,
} from '../utils/format';
import { formatUserError } from '../utils/friendlyError';

interface PurchasesPageProps {
  lang: LangCode;
  isAdminView: boolean;
  orgId: string;
  uid: string;
  userName: string;
  products: Product[];
  suppliers: Supplier[];
  purchases: LocalPurchase[];
  purchaseReturns: PurchaseReturn[];
  purchaseOrders?: PurchaseOrder[];
  defaultBranchId?: string;
  onRefresh: () => Promise<void>;
}

export function PurchasesPage({
  lang,
  isAdminView,
  orgId,
  uid,
  userName,
  products,
  suppliers,
  purchases,
  purchaseReturns,
  purchaseOrders = [],
  defaultBranchId,
  onRefresh,
}: PurchasesPageProps) {
  const t = useT(lang);
  const L = makeL(lang);
  const curSym = getActiveCurrencySymbol();
  const [subTab, setSubTab] = useState<'new_bill' | 'reorder' | 'po' | 'suppliers' | 'history' | 'purchase_return'>('new_bill');
  const [supCsvOpen, setSupCsvOpen] = useState(false);
  const [purCsvOpen, setPurCsvOpen] = useState(false);
  const [memoScanOpen, setMemoScanOpen] = useState(false);
  const [unitModeMap, setUnitModeMap] = useState<Record<string, 'base' | 'purchase'>>({});

  // Purchase Bill builder
  const [supplierId, setSupplierId] = useState('');
  const [invoiceNo, setInvoiceNo] = useState(`LP-${new Date().getFullYear()}-${String(purchases.length + 101)}`);
  const [productSearch, setProductSearch] = useState('');
  const [cart, setCart] = useState<LocalPurchaseItem[]>([]);
  const [discount, setDiscount] = useState(0);
  const [paidAmount, setPaidAmount] = useState(0);
  const [paymentMethod, setPaymentMethod] = useState<LedgerPaymentMethod>('Cash');
  const [notes, setNotes] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [feedbackMsg, setFeedbackMsg] = useState('');
  const [feedbackIsError, setFeedbackIsError] = useState(false);
  const [retIsError, setRetIsError] = useState(false);
  const [supModalError, setSupModalError] = useState('');
  const [payModalError, setPayModalError] = useState('');

  // Supplier Modal
  const [supModalOpen, setSupModalOpen] = useState(false);
  const [editingSup, setEditingSup] = useState<Supplier | null>(null);
  const [supName, setSupName] = useState('');
  const [supShop, setSupShop] = useState('');
  const [supPhone, setSupPhone] = useState('');
  const [supAddress, setSupAddress] = useState('');
  const [supDue, setSupDue] = useState(0);
  const [supDueDate, setSupDueDate] = useState('');
  const [supSearch, setSupSearch] = useState('');

  const lowStockCount = useMemo(
    () => products.filter((p) => (p.stockQty || 0) <= Math.max(1, p.reorderLevel || 5)).length,
    [products]
  );

  const supplierDeadlineAlerts = useMemo(() => {
    const now = new Date();
    const today = new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime();
    return suppliers
      .filter((s) => s.currentDue > 0 && Boolean(s.paymentDueDate))
      .map((s) => {
        const [y, m, d] = (s.paymentDueDate || '').split('-').map(Number);
        const daysLeft = y && m && d ? Math.round((new Date(y, m - 1, d).getTime() - today) / 86400000) : 999;
        return { supplier: s, daysLeft };
      })
      .filter((x) => x.daysLeft <= 7)
      .sort((a, b) => a.daysLeft - b.daysLeft);
  }, [suppliers]);

  // Pay Supplier Due Modal
  const [paySupplier, setPaySupplier] = useState<Supplier | null>(null);
  const [payAmount, setPayAmount] = useState(0);
  const [payMethod, setPayMethod] = useState<LedgerPaymentMethod>('Cash');
  const [payRef, setPayRef] = useState('');
  const [payNotes, setPayNotes] = useState('');

  useBackHandler(supModalOpen, () => setSupModalOpen(false));
  useBackHandler(Boolean(paySupplier), () => setPaySupplier(null));

  // History Search
  const [historySearch, setHistorySearch] = useState('');

  // Purchase Return builder
  const [retSupplierId, setRetSupplierId] = useState('');
  const [retNo, setRetNo] = useState(
    `PR-${new Date().getFullYear()}-${String(purchaseReturns.length + 101)}`
  );
  const [retInvoiceRef, setRetInvoiceRef] = useState('');
  const [retProductSearch, setRetProductSearch] = useState('');
  const [retCart, setRetCart] = useState<LocalPurchaseItem[]>([]);
  const [retRefundMode, setRetRefundMode] = useState<'reduce_due' | 'cash_refund'>('reduce_due');
  const [retPaymentMethod, setRetPaymentMethod] = useState<LedgerPaymentMethod>('Cash');
  const [retNotes, setRetNotes] = useState('');
  const [retFeedback, setRetFeedback] = useState('');

  const filteredProducts = useMemo(() => {
    const q = productSearch.trim().toLowerCase();
    if (!q) return products.slice(0, 25);
    return products
      .filter(
        (p) =>
          p.modelName.toLowerCase().includes(q) ||
          p.sku.toLowerCase().includes(q) ||
          p.brand.toLowerCase().includes(q) ||
          p.barcode.toLowerCase().includes(q)
      )
      .slice(0, 35);
  }, [products, productSearch]);

  const filteredSuppliers = useMemo(() => {
    const q = supSearch.trim().toLowerCase();
    if (!q) return suppliers;
    return suppliers.filter(
      (s) =>
        s.shopName.toLowerCase().includes(q) ||
        s.name.toLowerCase().includes(q) ||
        s.phone.toLowerCase().includes(q)
    );
  }, [suppliers, supSearch]);

  const filteredPurchases = useMemo(() => {
    const q = historySearch.trim().toLowerCase();
    if (!q) return purchases;
    return purchases.filter(
      (p) =>
        p.invoiceNo.toLowerCase().includes(q) ||
        p.supplierName.toLowerCase().includes(q) ||
        (p.notes || '').toLowerCase().includes(q)
    );
  }, [purchases, historySearch]);

  const totalSupplierPayable = suppliers.reduce((s, x) => s + Math.max(0, x.currentDue), 0);
  const totalPurchasedVolume = purchases.reduce((s, p) => s + p.grandTotal, 0);

  const subtotal = cart.reduce((s, it) => s + it.lineTotal, 0);
  const cleanDiscount = Math.min(subtotal, Math.max(0, discount));
  const grandTotal = Math.max(0, subtotal - cleanDiscount);
  const billDue = Math.max(0, grandTotal - paidAmount);

  const retFilteredProducts = useMemo(() => {
    const q = retProductSearch.trim().toLowerCase();
    const list = products.filter((p) => p.stockQty > 0);
    if (!q) return list.slice(0, 25);
    return list
      .filter(
        (p) =>
          p.modelName.toLowerCase().includes(q) ||
          p.sku.toLowerCase().includes(q) ||
          p.brand.toLowerCase().includes(q) ||
          p.barcode.toLowerCase().includes(q)
      )
      .slice(0, 35);
  }, [products, retProductSearch]);

  const retTotalAmount = retCart.reduce((s, it) => s + it.lineTotal, 0);

  const addProductToReturn = (p: Product) => {
    if (p.stockQty <= 0) return;
    setRetCart((prev) => {
      const existing = prev.find((x) => x.productId === p.id);
      if (existing) {
        const nextQty = Math.min(p.stockQty, existing.qty + 1);
        return prev.map((x) =>
          x.productId === p.id
            ? { ...x, qty: nextQty, lineTotal: nextQty * x.unitCostBdt }
            : x
        );
      }
      const initialCost = Math.round(p.landedCostBdt || 0);
      return [
        ...prev,
        {
          productId: p.id,
          sku: p.sku,
          modelName: p.modelName,
          brand: p.brand,
          qualityGrade: p.qualityGrade,
          qty: 1,
          unitCostBdt: initialCost,
          lineTotal: initialCost,
        },
      ];
    });
  };

  const addProductToPurchase = (p: Product) => {
    setCart((prev) => {
      const existing = prev.find((x) => x.productId === p.id);
      if (existing) {
        return prev.map((x) =>
          x.productId === p.id
            ? { ...x, qty: x.qty + 1, lineTotal: (x.qty + 1) * x.unitCostBdt }
            : x
        );
      }
      const initialCost = Math.round(p.landedCostBdt || 0);
      return [
        ...prev,
        {
          productId: p.id,
          sku: p.sku,
          modelName: p.modelName,
          brand: p.brand,
          qualityGrade: p.qualityGrade,
          qty: 1,
          unitCostBdt: initialCost,
          lineTotal: initialCost,
        },
      ];
    });
  };

  const openNewSupplier = () => {
    setEditingSup(null);
    setSupName('');
    setSupShop('');
    setSupPhone('');
    setSupAddress('');
    setSupDue(0);
    setSupDueDate('');
    setSupModalError('');
    setSupModalOpen(true);
  };

  const openEditSupplier = (s: Supplier) => {
    setEditingSup(s);
    setSupName(s.name);
    setSupShop(s.shopName);
    setSupPhone(s.phone);
    setSupAddress(s.address || '');
    setSupDue(s.currentDue);
    setSupDueDate(s.paymentDueDate || '');
    setSupModalError('');
    setSupModalOpen(true);
  };

  const handleSaveSupplier = async (e: React.FormEvent) => {
    e.preventDefault();
    setSubmitting(true);
    setSupModalError('');
    try {
      const savedId = await saveSupplier(
        orgId,
        {
          name: supName,
          shopName: supShop,
          phone: supPhone,
          address: supAddress,
          currentDue: supDue,
          paymentDueDate: supDueDate,
          totalPurchased: editingSup?.totalPurchased ?? 0,
          createdBy: editingSup?.createdBy ?? uid,
        },
        editingSup?.id
      );
      setSupModalOpen(false);
      if (!editingSup) setSupplierId(savedId);
      await onRefresh();
    } catch (err) {
      setSupModalError(formatUserError(err, lang));
    } finally {
      setSubmitting(false);
    }
  };

  const handleCreatePurchase = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!isAdminView || !supplierId || cart.length === 0) return;
    const sup = suppliers.find((s) => s.id === supplierId);
    if (!sup) return;
    setSubmitting(true);
    setFeedbackMsg('');
    setFeedbackIsError(false);
    try {
      const normalizedItems: LocalPurchaseItem[] = cart.map((item) => {
        const prod = products.find((p) => p.id === item.productId);
        const factor =
          prod?.purchaseUnit && (prod.unitConversionFactor || 0) > 1
            ? Math.round(prod.unitConversionFactor || 1)
            : 1;
        const isBulk = unitModeMap[item.productId] === 'purchase' && factor > 1;
        if (!isBulk) return item;
        const baseQty = item.qty * factor;
        const baseUnitCost = Math.round((item.unitCostBdt / factor) * 100) / 100;
        return {
          ...item,
          qty: baseQty,
          unitCostBdt: baseUnitCost,
          lineTotal: Math.round(item.qty * item.unitCostBdt),
        };
      });
      await createLocalPurchase(
        orgId,
        {
          invoiceNo: invoiceNo.trim() || `LP-${Date.now().toString().slice(-5)}`,
          supplierId: sup.id,
          supplierName: sup.shopName,
          items: normalizedItems,
          subtotal,
          discount: cleanDiscount,
          grandTotal,
          paidAmount,
          dueAmount: billDue,
          paymentMethod,
          notes,
          createdBy: uid,
          createdByName: userName,
        },
        products,
        defaultBranchId
      );
      setCart([]);
      setUnitModeMap({});
      setDiscount(0);
      setPaidAmount(0);
      setNotes('');
      setInvoiceNo(`LP-${new Date().getFullYear()}-${String(purchases.length + 102)}`);
      setFeedbackIsError(false);
      setFeedbackMsg(
        L(
          'লোকাল ক্রয় বিল সংরক্ষিত হয়েছে ও স্টক আপডেট হয়েছে!',
          'Local purchase saved and product stock updated!',
          'स्थानीय खरीद बिल सहेजा गया और स्टॉक अपडेट हो गया!',
          'مقامی خریداری بل محفوظ ہو گیا اور اسٹاک اپ ڈیٹ ہو گیا!'
        )
      );
      await onRefresh();
    } catch (err) {
      setFeedbackIsError(true);
      setFeedbackMsg(formatUserError(err, lang));
    } finally {
      setSubmitting(false);
    }
  };

  const handlePaySupplierDue = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!paySupplier || payAmount <= 0) return;
    setSubmitting(true);
    setPayModalError('');
    try {
      await recordSupplierDuePayment({
        orgId,
        supplier: paySupplier,
        amount: payAmount,
        paymentMethod: payMethod,
        referenceNo: payRef,
        notes: payNotes,
        uid,
        userName,
      });
      setPaySupplier(null);
      setPayAmount(0);
      setPayRef('');
      setPayNotes('');
      await onRefresh();
    } catch (err) {
      setPayModalError(formatUserError(err, lang));
    } finally {
      setSubmitting(false);
    }
  };

  const handleCreatePurchaseReturn = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!isAdminView || !retSupplierId || retCart.length === 0 || retTotalAmount <= 0) return;
    const sup = suppliers.find((s) => s.id === retSupplierId);
    if (!sup) return;
    setSubmitting(true);
    setRetFeedback('');
    setRetIsError(false);
    try {
      await createPurchaseReturn(
        orgId,
        {
          returnNo: retNo.trim() || `PR-${Date.now().toString().slice(-5)}`,
          supplierId: sup.id,
          supplierName: sup.shopName,
          purchaseInvoiceNo: retInvoiceRef.trim(),
          items: retCart,
          totalAmount: retTotalAmount,
          refundMode: retRefundMode,
          paymentMethod: retPaymentMethod,
          notes: retNotes,
          createdBy: uid,
          createdByName: userName,
        },
        products,
        defaultBranchId
      );
      setRetCart([]);
      setRetInvoiceRef('');
      setRetNotes('');
      setRetNo(`PR-${new Date().getFullYear()}-${String(purchaseReturns.length + 102)}`);
      setRetIsError(false);
      setRetFeedback(
        L(
          'পারচেজ রিটার্ন সম্পন্ন হয়েছে, স্টক বাদ দেওয়া হয়েছে ও সাপ্লায়ার হিসাব সমন্বয় হয়েছে!',
          'Purchase return saved, stock deducted, and supplier ledger updated!',
          'परचेज़ रिटर्न सहेजा गया, स्टॉक घटाया गया और सप्लायर खाता अपडेट हुआ!',
          'پرچیز ریٹرن محفوظ ہو گیا، اسٹاک منہا ہوا اور سپلائر کھاتہ اپ ڈیٹ ہو گیا!'
        )
      );
      await onRefresh();
    } catch (err) {
      setRetIsError(true);
      setRetFeedback(formatUserError(err, lang));
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="space-y-4">
      {/* KPI Summary Bar */}
      <div className="grid grid-cols-2 lg:grid-cols-3 gap-3">
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-4 space-y-1">
          <div className="text-[11px] sm:text-xs text-slate-500">
            {L('সাপ্লায়ার বাকি (Payable)', 'Total Supplier Payable', 'सप्लायर बकाया (देय)', 'سپلائر بقایا (قابل ادائیگی)')}
          </div>
          <div className="text-lg sm:text-2xl font-bold font-mono tabular-nums text-amber-600 dark:text-amber-400">
            {formatBdt(totalSupplierPayable)}
          </div>
          <div className="text-[11px] text-slate-500">
            {suppliers.filter((s) => s.currentDue > 0).length} / {suppliers.length}{' '}
            {L('সাপ্লায়ার', 'suppliers', 'सप्लायर', 'سپلائرز')}
          </div>
        </div>
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-4 space-y-1">
          <div className="text-[11px] sm:text-xs text-slate-500">
            {L('মোট লোকাল ক্রয়', 'Total Local Purchases', 'कुल स्थानीय खरीद', 'کل مقامی خریداری')}
          </div>
          <div className="text-lg sm:text-2xl font-bold font-mono tabular-nums text-slate-900 dark:text-white">
            {formatBdt(totalPurchasedVolume)}
          </div>
          <div className="text-[11px] text-slate-500">
            {purchases.length} {L('টি বিল', 'bills logged', 'बिल दर्ज', 'بلز درج')}
          </div>
        </div>
        <div className="col-span-2 lg:col-span-1 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-4 flex flex-wrap items-center justify-between gap-2.5">
          <div className="min-w-0">
            <div className="text-xs font-semibold text-slate-900 dark:text-white">
              {L('মেমো স্ক্যান / সাপ্লায়ার', 'Memo Scan & Suppliers', 'मेमो स्कैन व सप्लायर', 'میمو اسکین اور سپلائرز')}
            </div>
            <div className="text-[11px] text-slate-500">
              {L(
                'ছবি তুলে সরাসরি স্টক-ইন করুন বা সাপ্লায়ার যোগ করুন',
                'Snap memo photo to stock in or add vendor',
                'मेमो फोटो खींचकर स्टॉक-इन करें या सप्लायर जोड़ें',
                'میمو تصویر لے کر اسٹاک ان کریں یا سپلائر شامل کریں'
              )}
            </div>
          </div>
          <div className="flex flex-wrap items-center gap-2 shrink-0">
            {isAdminView && (
              <button
                type="button"
                onClick={() => setMemoScanOpen(true)}
                className="min-h-[40px] inline-flex items-center gap-1.5 px-3 py-2 bg-blue-600 hover:bg-blue-700 text-white text-xs font-semibold rounded-xl shrink-0"
              >
                <ScanLine className="w-4 h-4" />
                {L('মেমো স্ক্যান', 'Scan Memo', 'मेमो स्कैन', 'میمو اسکین')}
              </button>
            )}
            <ButtonHint text={L('ক্রয় ও দেনা খাতা চালু হবে', 'Track vendor dues', 'सप्लायर बकाया ट्रैक करें', 'سپلائر بقایا ٹریک کریں')}>
              <button
                type="button"
                onClick={openNewSupplier}
                className="min-h-[40px] inline-flex items-center gap-1.5 px-3.5 py-2 bg-blue-600 hover:bg-blue-700 text-white text-xs font-semibold rounded-xl shrink-0"
              >
                <Plus className="w-4 h-4" />
                {L('সাপ্লায়ার যোগ', 'Add Supplier', 'सप्लायर जोड़ें', 'سپلائر شامل کریں')}
              </button>
            </ButtonHint>
          </div>
        </div>
      </div>

      {/* Sub-navigation */}
      <div className="w-full max-w-full overflow-x-auto">
      <div className="inline-flex flex-nowrap sm:flex-wrap items-center gap-1 p-1 bg-slate-200/70 dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800 min-w-max sm:min-w-0">
        <button
          type="button"
          onClick={() => setSubTab('new_bill')}
          className={`inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold rounded-lg transition-colors whitespace-nowrap ${
            subTab === 'new_bill'
              ? 'bg-white dark:bg-slate-800 text-slate-900 dark:text-white shadow-xs'
              : 'text-slate-600 dark:text-slate-400'
          }`}
        >
          <PackagePlus className="w-3.5 h-3.5 shrink-0" />
          {L('নতুন ক্রয় বিল', 'New Purchase Bill', 'नया खरीद बिल', 'نیا خریداری بل')}
        </button>
        <button
          type="button"
          onClick={() => setSubTab('reorder')}
          className={`inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold rounded-lg transition-colors whitespace-nowrap ${
            subTab === 'reorder'
              ? 'bg-white dark:bg-slate-800 text-slate-900 dark:text-white shadow-xs'
              : 'text-slate-600 dark:text-slate-400'
          }`}
        >
          <ShoppingBag className="w-3.5 h-3.5 shrink-0" />
          <span>{L('লো-স্টক → PO', 'Smart Reorder', 'लो-स्टॉक PO', 'لو اسٹاک PO')}</span>
          {lowStockCount > 0 && (
            <span className="px-1.5 py-0.5 rounded bg-amber-500 text-slate-950 text-[10px] font-bold tabular-nums leading-none">
              {lowStockCount}
            </span>
          )}
        </button>
        <button
          type="button"
          onClick={() => setSubTab('po')}
          className={`inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold rounded-lg transition-colors whitespace-nowrap ${
            subTab === 'po'
              ? 'bg-white dark:bg-slate-800 text-slate-900 dark:text-white shadow-xs'
              : 'text-slate-600 dark:text-slate-400'
          }`}
        >
          <ClipboardList className="w-3.5 h-3.5 shrink-0" />
          {L(`PO ও GRN (${purchaseOrders.length})`, `PO & GRN (${purchaseOrders.length})`, `PO और GRN (${purchaseOrders.length})`, `PO اور GRN (${purchaseOrders.length})`)}
        </button>
        <button
          type="button"
          onClick={() => setSubTab('suppliers')}
          className={`inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold rounded-lg transition-colors whitespace-nowrap ${
            subTab === 'suppliers'
              ? 'bg-white dark:bg-slate-800 text-slate-900 dark:text-white shadow-xs'
              : 'text-slate-600 dark:text-slate-400'
          }`}
        >
          <Building2 className="w-3.5 h-3.5 shrink-0" />
          <span>{L(`সাপ্লায়ার খাতা (${suppliers.length})`, `Suppliers (${suppliers.length})`, `सप्लायर (${suppliers.length})`, `سپلائرز (${suppliers.length})`)}</span>
          {supplierDeadlineAlerts.length > 0 && (
            <span className="px-1.5 py-0.5 rounded bg-red-600 text-white text-[10px] font-bold tabular-nums leading-none">
              {supplierDeadlineAlerts.length}
            </span>
          )}
        </button>
        <button
          type="button"
          onClick={() => setSubTab('history')}
          className={`inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold rounded-lg transition-colors whitespace-nowrap ${
            subTab === 'history'
              ? 'bg-white dark:bg-slate-800 text-slate-900 dark:text-white shadow-xs'
              : 'text-slate-600 dark:text-slate-400'
          }`}
        >
          <History className="w-3.5 h-3.5 shrink-0" />
          {L(`ক্রয় ইতিহাস (${purchases.length})`, `History (${purchases.length})`, `खरीद इतिहास (${purchases.length})`, `خریداری تاریخ (${purchases.length})`)}
        </button>
        <button
          type="button"
          onClick={() => setSubTab('purchase_return')}
          className={`inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold rounded-lg transition-colors whitespace-nowrap ${
            subTab === 'purchase_return'
              ? 'bg-white dark:bg-slate-800 text-slate-900 dark:text-white shadow-xs'
              : 'text-slate-600 dark:text-slate-400'
          }`}
        >
          <RotateCcw className="w-3.5 h-3.5 shrink-0" />
          {L(`পারচেজ রিটার্ন (${purchaseReturns.length})`, `Purchase Return (${purchaseReturns.length})`, `खरीद वापसी (${purchaseReturns.length})`, `پرچیز ریٹرن (${purchaseReturns.length})`)}
        </button>
      </div>
      </div>

      {/* Tab 1: New Purchase Bill */}
      {subTab === 'new_bill' && (
        <div className="grid grid-cols-1 xl:grid-cols-12 gap-5 items-start">
          <div className="xl:col-span-5 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden">
            <div className="p-3 border-b border-slate-200 dark:border-slate-800">
              <div className="relative">
                <Search className="w-4 h-4 text-slate-400 absolute start-3 top-1/2 -translate-y-1/2" />
                <input
                  value={productSearch}
                  onChange={(e) => setProductSearch(e.target.value)}
                  placeholder={L(
                    'প্রোডাক্ট খুঁজুন (SKU / Model / Brand)...',
                    'Search SKU, Model or Brand to purchase...',
                    'खरीदने के लिए SKU, मॉडल या ब्रांड खोजें...',
                    'خریداری کے لیے SKU، ماڈل یا برانڈ تلاش کریں...'
                  )}
                  className="w-full ps-9 pe-3 py-2 text-xs bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-700 rounded-lg"
                />
              </div>
            </div>
            <div className="divide-y divide-slate-100 dark:divide-slate-800 max-h-[480px] overflow-y-auto">
              {filteredProducts.map((p) => (
                <button
                  key={p.id}
                  type="button"
                  onClick={() => addProductToPurchase(p)}
                  className="w-full px-4 py-2.5 text-start hover:bg-slate-50 dark:hover:bg-slate-800/50 flex items-center justify-between gap-3 transition-colors"
                >
                  <div className="min-w-0">
                    <div className="text-xs font-semibold text-slate-900 dark:text-white truncate">
                      {p.brand} {p.modelName}
                    </div>
                    <div className="text-[11px] font-mono text-slate-500">
                      {p.sku} · {p.qualityGrade} · Stock: {p.stockQty}
                    </div>
                  </div>
                  <div className="text-end font-mono text-xs shrink-0">
                    <div className="font-bold text-blue-600">+ Add</div>
                    <div className="text-[10px] text-slate-500">
                      Cost {formatBdt(p.landedCostBdt)}
                    </div>
                  </div>
                </button>
              ))}
              {filteredProducts.length === 0 && (
                <div className="p-8 text-center text-xs text-slate-500">{t.noData}</div>
              )}
            </div>
          </div>

          <form
            onSubmit={handleCreatePurchase}
            className="xl:col-span-7 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-4 space-y-4 text-xs"
          >
            <div className="flex items-center justify-between border-b border-slate-200 dark:border-slate-800 pb-3">
              <div>
                <h3 className="text-sm font-bold text-slate-900 dark:text-white flex items-center gap-2">
                  <ShoppingBag className="w-4 h-4 text-blue-600" />
                  {L(
                    'লোকাল পারচেজ ইনভয়েস (স্টক ইন)',
                    'Local Purchase Invoice (Stock-In)',
                    'स्थानीय खरीद इनवॉइस (स्टॉक-इन)',
                    'مقامی خریداری انوائس (اسٹاک ان)'
                  )}
                </h3>
                <p className="text-[11px] text-slate-500">
                  {L(
                    'বিল সেভ করলে স্টক বাড়বে ও গড় ক্রয়মূল্য অটো আপডেট হবে',
                    'Auto-increments stockQty & updates weighted landed cost',
                    'बिल सहेजने पर स्टॉक बढ़ेगा और औसत लागत अपने-आप अपडेट होगी',
                    'بل محفوظ کرنے پر اسٹاک بڑھے گا اور اوسط لاگت خودکار اپ ڈیٹ ہو گی'
                  )}
                </p>
              </div>
              {!isAdminView && (
                <span className="px-2.5 py-1 rounded-md bg-amber-50 dark:bg-amber-950/40 text-amber-700 dark:text-amber-300 font-semibold">
                  {L('শুধু অ্যাডমিন', 'Admin Only', 'केवल एडमिन', 'صرف ایڈمن')}
                </span>
              )}
            </div>

            {feedbackMsg && (
              <div
                className={`p-2.5 rounded-lg border font-medium ${
                  feedbackIsError
                    ? 'bg-red-50 dark:bg-red-950/40 border-red-200 dark:border-red-800 text-red-700 dark:text-red-300'
                    : 'bg-emerald-50 dark:bg-emerald-950/40 border-emerald-200 dark:border-emerald-800 text-emerald-700 dark:text-emerald-300'
                }`}
              >
                {feedbackMsg}
              </div>
            )}

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <div className="flex items-center justify-between mb-1">
                  <label className="font-medium">Supplier / Party *</label>
                  <button
                    type="button"
                    onClick={openNewSupplier}
                    className="text-blue-600 hover:underline font-medium"
                  >
                    + New Supplier
                  </button>
                </div>
                <select
                  required
                  value={supplierId}
                  onChange={(e) => setSupplierId(e.target.value)}
                  className="w-full px-3 py-2 border border-slate-200 dark:border-slate-700 rounded-lg bg-slate-50 dark:bg-slate-950"
                >
                  <option value="">-- Select Supplier --</option>
                  {suppliers.map((s) => (
                    <option key={s.id} value={s.id}>
                      {s.shopName} ({s.name}) · Due {formatBdt(s.currentDue)}
                    </option>
                  ))}
                </select>
                <p className="mt-1 text-[10px] text-slate-500 dark:text-slate-400 leading-snug">
                  {L('আবশ্যক: যার কাছ থেকে মাল কিনছেন তাকে বাছুন। না থাকলে + New Supplier চাপুন।', 'Required: pick supplier or tap + New Supplier.')}
                </p>
              </div>
              <div>
                <label className="block font-medium mb-1">Supplier Invoice No *</label>
                <input
                  required
                  value={invoiceNo}
                  onChange={(e) => setInvoiceNo(e.target.value)}
                  className="w-full px-3 py-2 font-mono border border-slate-200 dark:border-slate-700 rounded-lg bg-slate-50 dark:bg-slate-950"
                />
                <p className="mt-1 text-[10px] text-slate-500 dark:text-slate-400 leading-snug">
                  {L('আবশ্যক: সাপ্লায়ারের চালান/মেমো নম্বর লিখুন (হিসাব মেলাতে লাগে)।', 'Required: vendor bill/challan number for tracking.')}
                </p>
              </div>
            </div>

            {/* Items in Purchase Cart */}
            <div className="border border-slate-200 dark:border-slate-800 rounded-lg divide-y divide-slate-100 dark:divide-slate-800 max-h-60 overflow-y-auto">
              {cart.map((item) => {
                const prod = products.find((p) => p.id === item.productId);
                const hasUom = Boolean(prod?.purchaseUnit && (prod.unitConversionFactor || 0) > 1);
                const factor = hasUom ? Math.round(prod!.unitConversionFactor || 1) : 1;
                const mode = hasUom ? unitModeMap[item.productId] || 'base' : 'base';
                const baseLabel = prod?.baseUnit || 'pcs';
                return (
                <div key={item.productId} className="p-2.5 space-y-2">
                  <div className="flex items-start justify-between gap-2">
                    <div>
                      <div className="font-semibold text-slate-900 dark:text-white">
                        {item.brand} {item.modelName}
                      </div>
                      <div className="text-[11px] font-mono text-slate-500 flex flex-wrap items-center gap-2">
                        <span>{item.sku} · {item.qualityGrade}</span>
                        {hasUom && (
                          <button
                            type="button"
                            onClick={() => {
                              const nextMode = mode === 'base' ? 'purchase' : 'base';
                              setUnitModeMap((prev) => ({ ...prev, [item.productId]: nextMode }));
                              setCart((prev) =>
                                prev.map((x) => {
                                  if (x.productId !== item.productId) return x;
                                  const nextCost =
                                    nextMode === 'purchase'
                                      ? Math.round(x.unitCostBdt * factor)
                                      : Math.round(x.unitCostBdt / factor);
                                  return { ...x, unitCostBdt: nextCost, lineTotal: x.qty * nextCost };
                                })
                              );
                            }}
                            className="px-1.5 py-0.5 rounded border border-blue-200 dark:border-blue-800 text-blue-600 dark:text-blue-400 font-semibold"
                          >
                            {mode === 'purchase' ? `${prod!.purchaseUnit} (×${factor})` : baseLabel}
                          </button>
                        )}
                      </div>
                      {hasUom && mode === 'purchase' && (
                        <div className="text-[10px] font-mono text-emerald-600 dark:text-emerald-400">
                          = {item.qty * factor} {baseLabel} @ {formatBdt(item.unitCostBdt / factor)}/{baseLabel}
                        </div>
                      )}
                    </div>
                    <button
                      type="button"
                      onClick={() =>
                        setCart((prev) => prev.filter((x) => x.productId !== item.productId))
                      }
                      className="text-red-500 p-1 hover:bg-red-50 dark:hover:bg-red-950/30 rounded"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex items-center gap-1">
                      <button
                        type="button"
                        onClick={() =>
                          setCart((prev) =>
                            prev.map((x) =>
                              x.productId === item.productId && x.qty > 1
                                ? { ...x, qty: x.qty - 1, lineTotal: (x.qty - 1) * x.unitCostBdt }
                                : x
                            )
                          )
                        }
                        className="p-1 border border-slate-200 dark:border-slate-700 rounded"
                      >
                        <Minus className="w-3 h-3" />
                      </button>
                      <input
                        type="number"
                        min={1}
                        value={item.qty}
                        onChange={(e) => {
                          const q = Math.max(1, Number(e.target.value) || 1);
                          setCart((prev) =>
                            prev.map((x) =>
                              x.productId === item.productId
                                ? { ...x, qty: q, lineTotal: q * x.unitCostBdt }
                                : x
                            )
                          );
                        }}
                        className="w-14 text-center py-1 font-mono border border-slate-200 dark:border-slate-700 rounded bg-slate-50 dark:bg-slate-950"
                      />
                      <button
                        type="button"
                        onClick={() =>
                          setCart((prev) =>
                            prev.map((x) =>
                              x.productId === item.productId
                                ? { ...x, qty: x.qty + 1, lineTotal: (x.qty + 1) * x.unitCostBdt }
                                : x
                            )
                          )
                        }
                        className="p-1 border border-slate-200 dark:border-slate-700 rounded"
                      >
                        <Plus className="w-3 h-3" />
                      </button>
                    </div>

                    <div className="flex items-center gap-2 font-mono">
                      <span className="text-[11px] text-slate-500">Rate:</span>
                      <input
                        type="number"
                        min={0}
                        value={item.unitCostBdt}
                        onChange={(e) => {
                          const cost = Math.max(0, Number(e.target.value) || 0);
                          setCart((prev) =>
                            prev.map((x) =>
                              x.productId === item.productId
                                ? { ...x, unitCostBdt: cost, lineTotal: x.qty * cost }
                                : x
                            )
                          );
                        }}
                        className="w-24 text-right px-2 py-1 border border-slate-200 dark:border-slate-700 rounded bg-slate-50 dark:bg-slate-950"
                      />
                      <span className="w-20 text-right font-bold">{formatBdt(item.lineTotal)}</span>
                    </div>
                  </div>
                </div>
                );
              })}
              {cart.length === 0 && (
                <div className="p-6 text-center text-slate-500 dark:text-slate-400">
                  {L(
                    'বাম পাশ থেকে প্রোডাক্ট সিলেক্ট করে ক্রয় বিল তৈরি করুন',
                    'Click SKUs from the left panel to add to purchase bill',
                    'खरीद बिल में जोड़ने के लिए बाईं सूची से उत्पाद चुनें',
                    'خریداری بل میں شامل کرنے کے لیے بائیں جانب سے پروڈکٹ منتخب کریں'
                  )}
                </div>
              )}
            </div>

            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
              <div>
                <label className="block font-medium mb-1">
                  {L(`ডিসকাউন্ট (${curSym})`, `Discount (${curSym})`, `छूट (${curSym})`, `رعایت (${curSym})`)}
                </label>
                <input
                  type="number"
                  min={0}
                  value={discount}
                  onChange={(e) => setDiscount(Number(e.target.value) || 0)}
                  className="w-full px-2.5 py-1.5 font-mono border border-slate-200 dark:border-slate-700 rounded-lg bg-slate-50 dark:bg-slate-950"
                />
                <p className="mt-1 text-[10px] text-slate-500 dark:text-slate-400 leading-snug">
                  {L('সাপ্লায়ার ছাড় দিলে লিখুন; না দিলে 0।', 'Discount received; 0 if none.')}
                </p>
              </div>
              <div>
                <label className="block font-medium mb-1">
                  {L('পেমেন্ট পদ্ধতি', 'Payment Method', 'भुगतान माध्यम', 'ادائیگی کا طریقہ')}
                </label>
                <select
                  value={paymentMethod}
                  onChange={(e) => setPaymentMethod(e.target.value as LedgerPaymentMethod)}
                  className="w-full px-2 py-1.5 border border-slate-200 dark:border-slate-700 rounded-lg bg-slate-50 dark:bg-slate-950"
                >
                  <option value="Cash">Cash</option>
                  <option value="UPI">UPI</option>
                  <option value="JazzCash">JazzCash</option>
                  <option value="Easypaisa">Easypaisa</option>
                  <option value="bKash">bKash</option>
                  <option value="Nagad">Nagad</option>
                  <option value="Rocket">Rocket</option>
                  <option value="Bank Transfer">Bank Transfer</option>
                </select>
                <p className="mt-1 text-[10px] text-slate-500 dark:text-slate-400 leading-snug">
                  {L('কোন ওয়ালেট/ক্যাশ থেকে টাকা দিলেন।', 'Wallet/cash source used to pay.')}
                </p>
              </div>
              <div>
                <div className="flex items-center justify-between mb-1">
                  <label className="font-medium">
                    {L(`পরিশোধ (${curSym})`, `Paid Now (${curSym})`, `अभी भुगतान (${curSym})`, `ابھی ادائیگی (${curSym})`)}
                  </label>
                  <div className="flex gap-1 text-[11px]">
                    <button
                      type="button"
                      onClick={() => setPaidAmount(grandTotal)}
                      className="text-blue-600 hover:underline font-medium"
                    >
                      {L('পূর্ণ', 'Full', 'पूरा', 'مکمل')}
                    </button>
                    <button
                      type="button"
                      onClick={() => setPaidAmount(0)}
                      className="text-amber-600 hover:underline"
                    >
                      {curSym}0
                    </button>
                  </div>
                </div>
                <input
                  type="number"
                  min={0}
                  value={paidAmount}
                  onChange={(e) => setPaidAmount(Number(e.target.value) || 0)}
                  className="w-full px-2.5 py-1.5 font-mono font-semibold border border-slate-200 dark:border-slate-700 rounded-lg bg-slate-50 dark:bg-slate-950"
                />
                <p className="mt-1 text-[10px] text-slate-500 dark:text-slate-400 leading-snug">
                  {L('এখন যত দিলেন; বাকি টাকা অটো বাকিতে যাবে।', 'Paid now; remainder goes to supplier due.')}
                </p>
              </div>
              <div>
                <label className="block font-medium mb-1">
                  {L('নোট', 'Note', 'नोट', 'نوٹ')}
                </label>
                <input
                  value={notes}
                  onChange={(e) => setNotes(e.target.value)}
                  placeholder={L('ঐচ্ছিক মন্তব্য', 'Optional remark', 'वैकल्पिक टिप्पणी', 'اختیاری نوٹ')}
                  className="w-full px-2.5 py-1.5 border border-slate-200 dark:border-slate-700 rounded-lg bg-slate-50 dark:bg-slate-950"
                />
                <p className="mt-1 text-[10px] text-slate-500 dark:text-slate-400 leading-snug">
                  {L('ঐচ্ছিক: ভাড়া/কুরিয়ার তথ্য; ফাঁকা রাখলেও হবে।', 'Optional remark; safe to leave blank.')}
                </p>
              </div>
            </div>

            <div className="bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg p-3 space-y-1 font-mono tabular-nums">
              <div className="flex justify-between">
                <span>
                  {L('সাবটোটাল', 'Subtotal', 'उप-योग', 'سب ٹوٹل')} ({cart.reduce((s, x) => s + x.qty, 0)} pcs):
                </span>
                <span>{formatBdt(subtotal)}</span>
              </div>
              <div className="flex justify-between font-bold text-sm text-slate-900 dark:text-white pt-1 border-t border-slate-200 dark:border-slate-800">
                <span>{L('মোট দেয়:', 'Net Payable:', 'कुल देय:', 'کل قابل ادائیگی:')}</span>
                <span>{formatBdt(grandTotal)}</span>
              </div>
              <div className="flex justify-between font-bold text-amber-600 dark:text-amber-400">
                <span>{L('সাপ্লায়ার বাকিতে যোগ:', 'Added to Supplier Due:', 'सप्लायर बकाया में जुड़ा:', 'سپلائر بقایا میں شامل:')}</span>
                <span>{formatBdt(billDue)}</span>
              </div>
            </div>

            <button
              type="submit"
              disabled={!isAdminView || submitting || !supplierId || cart.length === 0}
              className="w-full min-h-[44px] py-2.5 px-4 bg-blue-600 hover:bg-blue-700 disabled:opacity-50 text-white font-semibold rounded-xl"
            >
              {submitting
                ? t.loading
                : L(
                    'ক্রয় বিল সেভ ও স্টকে যোগ করুন',
                    'Save Purchase Bill & Stock In',
                    'खरीद बिल सहेजें और स्टॉक-इन करें',
                    'خریداری بل محفوظ کریں اور اسٹاک ان کریں'
                  )}
            </button>
          </form>
        </div>
      )}

      {/* Tab: Formal PO -> GRN */}
      {subTab === 'po' && (
        <PurchaseOrdersPanel
          lang={lang}
          isAdminView={isAdminView}
          orgId={orgId}
          uid={uid}
          userName={userName}
          products={products}
          suppliers={suppliers}
          purchaseOrders={purchaseOrders}
          defaultBranchId={defaultBranchId}
          onRefresh={onRefresh}
        />
      )}

      {subTab === 'reorder' && (
        <SmartReorderPanel
          lang={lang}
          isAdminView={isAdminView}
          orgId={orgId}
          uid={uid}
          userName={userName}
          products={products}
          suppliers={suppliers}
          onRefresh={onRefresh}
        />
      )}

      {/* Tab 2: Suppliers Directory */}
      {subTab === 'suppliers' && (
        <div className="space-y-3">
          {supplierDeadlineAlerts.length > 0 && (
            <div className="p-3.5 rounded-xl bg-amber-50 dark:bg-amber-950/35 border border-amber-300 dark:border-amber-800 space-y-2 text-xs">
              <div className="flex items-center gap-2 font-semibold text-amber-950 dark:text-amber-200">
                <AlertTriangle className="w-4 h-4 text-amber-600 shrink-0" />
                <span>
                  {L(
                    `সাপ্লায়ার পেমেন্ট ডেডলাইন অ্যালার্ট (${supplierDeadlineAlerts.length}টি)`,
                    `Supplier Payment Deadline Alerts (${supplierDeadlineAlerts.length})`,
                    `सप्लायर भुगतान अलर्ट (${supplierDeadlineAlerts.length})`,
                    `سپلائر ادائیگی الرٹ (${supplierDeadlineAlerts.length})`
                  )}
                </span>
              </div>
              <div className="flex flex-wrap gap-2">
                {supplierDeadlineAlerts.map(({ supplier, daysLeft }) => (
                  <button
                    key={supplier.id}
                    type="button"
                    onClick={() => {
                      setPaySupplier(supplier);
                      setPayAmount(supplier.currentDue);
                    }}
                    className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg border font-medium text-[11px] ${
                      daysLeft < 0
                        ? 'bg-red-100 dark:bg-red-950/60 border-red-300 dark:border-red-800 text-red-800 dark:text-red-200'
                        : 'bg-white dark:bg-slate-900 border-amber-300 dark:border-amber-700 text-amber-900 dark:text-amber-200'
                    }`}
                  >
                    <CalendarClock className="w-3 h-3 shrink-0" />
                    <span>{supplier.shopName}</span>
                    <span className="font-bold tabular-nums">{formatBdt(supplier.currentDue)}</span>
                    <span className="opacity-80">
                      ({daysLeft < 0 ? `${Math.abs(daysLeft)}d overdue` : daysLeft === 0 ? 'Today' : `${daysLeft}d`})
                    </span>
                  </button>
                ))}
              </div>
            </div>
          )}
          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-3 flex flex-wrap items-center justify-between gap-3">
            <div className="relative flex-1 min-w-[220px]">
              <Search className="w-4 h-4 text-slate-400 absolute start-3 top-1/2 -translate-y-1/2" />
              <input
                value={supSearch}
                onChange={(e) => setSupSearch(e.target.value)}
                placeholder={L(
                  'সাপ্লায়ার দোকান, নাম বা ফোন খুঁজুন...',
                  'Search supplier shop, name, or phone...',
                  'सप्लायर दुकान, नाम या फ़ोन खोजें...',
                  'سپلائر دکان، نام یا فون تلاش کریں...'
                )}
                className="w-full ps-9 pe-3 py-2 text-xs bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-700 rounded-lg"
              />
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={() =>
                  exportCsvFile(
                    'hishabdesk_suppliers.csv',
                    ['Name', 'Shop Name', 'Phone', 'Address', 'Total Purchased', 'Current Due', 'Notes'],
                    filteredSuppliers.map((s) => [
                      s.name,
                      s.shopName,
                      s.phone,
                      s.address || '',
                      s.totalPurchased,
                      s.currentDue,
                      s.notes || '',
                    ])
                  )
                }
                className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium border border-slate-200 dark:border-slate-700 rounded-lg hover:bg-slate-50 dark:hover:bg-slate-800"
              >
                <Download className="w-3.5 h-3.5" />
                {L('CSV', 'Export', 'निर्यात', 'ایکسپورٹ')}
              </button>
              <button
                type="button"
                onClick={() => setSupCsvOpen(true)}
                className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium border border-slate-200 dark:border-slate-700 rounded-lg hover:bg-slate-50 dark:hover:bg-slate-800"
              >
                <Upload className="w-3.5 h-3.5" />
                {L('ইমপোর্ট', 'Import', 'आयात', 'امپورٹ')}
              </button>
              <button
                type="button"
                onClick={openNewSupplier}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 bg-blue-600 hover:bg-blue-700 text-white text-xs font-semibold rounded-lg"
              >
                <Plus className="w-4 h-4" />
                {L('সাপ্লায়ার যোগ', 'Add Supplier', 'सप्लायर जोड़ें', 'سپلائر شامل کریں')}
              </button>
            </div>
          </div>

          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden">
            <div className="overflow-x-auto">
              <table className="w-full text-xs">
                <thead className="bg-slate-50 dark:bg-slate-950/60 text-slate-500 border-b border-slate-200 dark:border-slate-800">
                  <tr>
                    <th className="px-4 py-3 text-left font-medium">Supplier Shop</th>
                    <th className="px-4 py-3 text-left font-medium">Contact</th>
                    <th className="px-4 py-3 text-right font-medium">Total Purchased</th>
                    <th className="px-4 py-3 text-right font-medium">Payable Due (বাকি)</th>
                    <th className="px-4 py-3 text-right font-medium">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                  {filteredSuppliers.map((s) => (
                    <tr key={s.id} className="hover:bg-slate-50/70 dark:hover:bg-slate-800/40">
                      <td className="px-4 py-3">
                        <div className="font-semibold text-slate-900 dark:text-white">
                          {s.shopName}
                        </div>
                        <div className="text-[11px] text-slate-500">
                          {s.address || 'Local Market'}
                        </div>
                      </td>
                      <td className="px-4 py-3">
                        <div>{s.name}</div>
                        <div className="text-[11px] font-mono text-slate-500">{s.phone}</div>
                      </td>
                      <td className="px-4 py-3 text-right font-mono tabular-nums">
                        {formatBdt(s.totalPurchased)}
                      </td>
                      <td
                        className={`px-4 py-3 text-right tabular-nums font-bold ${
                          s.currentDue > 0 ? 'text-amber-600' : 'text-emerald-600'
                        }`}
                      >
                        <div>{formatBdt(s.currentDue)}</div>
                        {s.currentDue > 0 && s.paymentDueDate && (() => {
                          const [y, m, d] = s.paymentDueDate.split('-').map(Number);
                          const now = new Date();
                          const today = new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime();
                          const diff = y && m && d ? Math.round((new Date(y, m - 1, d).getTime() - today) / 86400000) : 999;
                          return (
                            <div className={`text-[10px] font-semibold mt-0.5 ${diff < 0 ? 'text-red-600' : diff <= 7 ? 'text-amber-600' : 'text-slate-500 dark:text-slate-400'}`}>
                              {diff < 0 ? `Overdue ${Math.abs(diff)}d` : diff === 0 ? 'Due Today' : `Due: ${s.paymentDueDate}`}
                            </div>
                          );
                        })()}
                      </td>
                      <td className="px-4 py-3 text-right">
                        <div className="inline-flex items-center gap-1.5">
                          {s.currentDue > 0 && (
                            <button
                              type="button"
                              onClick={() => {
                                setPaySupplier(s);
                                setPayAmount(s.currentDue);
                              }}
                              className="inline-flex items-center gap-1 px-2.5 py-1 bg-emerald-600 hover:bg-emerald-700 text-white rounded text-[11px] font-medium"
                            >
                              <Banknote className="w-3 h-3" />
                              Pay Due
                            </button>
                          )}
                          {s.currentDue > 0 && s.phone && (
                            <a
                              href={buildWhatsAppUrl(
                                s.phone,
                                `Assalamu Alaikum ${s.name} (${s.shopName}), regarding our payable balance of ${formatBdt(s.currentDue)}${s.paymentDueDate ? ` (scheduled due date: ${s.paymentDueDate})` : ''}. We will confirm payment shortly. Thank you!`
                              )}
                              target="_blank"
                              rel="noreferrer"
                              className="p-1.5 rounded border border-emerald-200 dark:border-emerald-800 text-emerald-700 dark:text-emerald-300 hover:bg-emerald-50 dark:hover:bg-emerald-950/40"
                              title="Message Supplier on WhatsApp"
                            >
                              <MessageCircle className="w-3.5 h-3.5" />
                            </a>
                          )}
                          {isAdminView && (
                            <button
                              type="button"
                              onClick={() => openEditSupplier(s)}
                              className="p-1.5 rounded hover:bg-slate-100 dark:hover:bg-slate-800"
                            >
                              <Edit3 className="w-3.5 h-3.5" />
                            </button>
                          )}
                        </div>
                      </td>
                    </tr>
                  ))}
                  {filteredSuppliers.length === 0 && (
                    <tr>
                      <td colSpan={5} className="px-4 py-10 text-center text-slate-500">
                        {t.noData}
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}

      {/* Tab 3: Purchase History */}
      {subTab === 'history' && (
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden">
          <div className="p-4 border-b border-slate-200 dark:border-slate-800 flex flex-wrap items-center justify-between gap-3">
            <div className="relative flex-1 min-w-[220px]">
              <Search className="w-4 h-4 text-slate-400 absolute start-3 top-1/2 -translate-y-1/2" />
              <input
                value={historySearch}
                onChange={(e) => setHistorySearch(e.target.value)}
                placeholder={L(
                  'ইনভয়েস নম্বর বা সাপ্লায়ার খুঁজুন...',
                  'Search invoice no or supplier...',
                  'इनवॉइस नंबर या सप्लायर खोजें...',
                  'انوائس نمبر یا سپلائر تلاش کریں...'
                )}
                className="w-full ps-9 pe-3 py-2 text-xs bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-700 rounded-lg"
              />
            </div>
            <div className="flex items-center gap-2 shrink-0">
              <button
                type="button"
                onClick={() =>
                  exportCsvFile(
                    'hishabdesk_local_purchases.csv',
                    ['Date', 'Invoice', 'Supplier', 'Items', 'Total', 'Paid', 'Due', 'Method'],
                    filteredPurchases.map((p) => [
                      formatDateTime(p.createdAt),
                      p.invoiceNo,
                      p.supplierName,
                      p.items.length,
                      p.grandTotal,
                      p.paidAmount,
                      p.dueAmount,
                      p.paymentMethod,
                    ])
                  )
                }
                className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium border border-slate-200 dark:border-slate-700 rounded-lg"
              >
                <Download className="w-3.5 h-3.5" />
                {t.exportCsv}
              </button>
              {isAdminView && (
                <button
                  type="button"
                  onClick={() => setPurCsvOpen(true)}
                  className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium border border-slate-200 dark:border-slate-700 rounded-lg hover:bg-slate-50 dark:hover:bg-slate-800"
                >
                  <Upload className="w-3.5 h-3.5" />
                  {L('ইমপোর্ট', 'Import', 'आयात', 'امپورٹ')}
                </button>
              )}
            </div>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-xs">
              <thead className="bg-slate-50 dark:bg-slate-950/60 text-slate-500 border-b border-slate-200 dark:border-slate-800">
                <tr>
                  <th className="px-4 py-3 text-left font-medium">Invoice &amp; Date</th>
                  <th className="px-4 py-3 text-left font-medium">Supplier</th>
                  <th className="px-4 py-3 text-left font-medium">Items</th>
                  <th className="px-4 py-3 text-right font-medium">Total</th>
                  <th className="px-4 py-3 text-right font-medium">Paid</th>
                  <th className="px-4 py-3 text-right font-medium">Due</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                {filteredPurchases.map((p) => (
                  <tr key={p.id}>
                    <td className="px-4 py-2.5">
                      <div className="font-mono font-bold text-slate-900 dark:text-white">
                        {p.invoiceNo}
                      </div>
                      <div className="text-[11px] text-slate-500">
                        {formatDateTime(p.createdAt)}
                      </div>
                    </td>
                    <td className="px-4 py-2.5 font-medium">{p.supplierName}</td>
                    <td className="px-4 py-2.5 text-slate-600 dark:text-slate-300">
                      {p.items.map((it) => `${it.modelName} (${it.qty})`).slice(0, 2).join(', ')}
                      {p.items.length > 2 ? ` +${p.items.length - 2} more` : ''}
                    </td>
                    <td className="px-4 py-2.5 text-right font-mono font-semibold">
                      {formatBdt(p.grandTotal)}
                    </td>
                    <td className="px-4 py-2.5 text-right font-mono text-emerald-600">
                      {formatBdt(p.paidAmount)} ({p.paymentMethod})
                    </td>
                    <td
                      className={`px-4 py-2.5 text-right font-mono font-bold ${
                        p.dueAmount > 0 ? 'text-amber-600' : 'text-emerald-600'
                      }`}
                    >
                      {p.dueAmount > 0 ? formatBdt(p.dueAmount) : 'Paid'}
                    </td>
                  </tr>
                ))}
                {filteredPurchases.length === 0 && (
                  <tr>
                    <td colSpan={6} className="px-4 py-10 text-center text-slate-500">
                      {t.noData}
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* Tab 4: Purchase Return (Stock Out to Supplier) */}
      {subTab === 'purchase_return' && (
        <div className="space-y-5">
          <div className="grid grid-cols-1 xl:grid-cols-12 gap-5 items-start">
            <div className="xl:col-span-5 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden">
              <div className="p-3 border-b border-slate-200 dark:border-slate-800">
                <div className="relative">
                  <Search className="w-4 h-4 text-slate-400 absolute start-3 top-1/2 -translate-y-1/2" />
                  <input
                    value={retProductSearch}
                    onChange={(e) => setRetProductSearch(e.target.value)}
                    placeholder={L(
                      'সাপ্লায়ারকে ফেরত দেওয়ার SKU / মডেল খুঁজুন...',
                      'Search in-stock SKU/Model to return...',
                      'वापसी हेतु स्टॉक SKU / मॉडल खोजें...',
                      'واپسی کے لیے اسٹاک SKU / ماڈل تلاش کریں...'
                    )}
                    className="w-full ps-9 pe-3 py-2 text-xs bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-700 rounded-lg"
                  />
                </div>
              </div>
              <div className="divide-y divide-slate-100 dark:divide-slate-800 max-h-[440px] overflow-y-auto">
                {retFilteredProducts.map((p) => (
                  <button
                    key={p.id}
                    type="button"
                    onClick={() => addProductToReturn(p)}
                    className="w-full px-4 py-2.5 text-start hover:bg-slate-50 dark:hover:bg-slate-800/50 flex items-center justify-between gap-3 transition-colors"
                  >
                    <div className="min-w-0">
                      <div className="text-xs font-semibold text-slate-900 dark:text-white truncate">
                        {p.brand} {p.modelName}
                      </div>
                      <div className="text-[11px] font-mono text-slate-500">
                        {p.sku} · {p.qualityGrade} · Stock: {p.stockQty}
                      </div>
                    </div>
                    <div className="text-end font-mono text-xs shrink-0">
                      <div className="font-bold text-red-600">+ Return</div>
                      <div className="text-[10px] text-slate-500">
                        Cost {formatBdt(p.landedCostBdt)}
                      </div>
                    </div>
                  </button>
                ))}
                {retFilteredProducts.length === 0 && (
                  <div className="p-8 text-center text-xs text-slate-500">{t.noData}</div>
                )}
              </div>
            </div>

            <form
              onSubmit={handleCreatePurchaseReturn}
              className="xl:col-span-7 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-4 space-y-4 text-xs"
            >
              <div className="flex items-center justify-between border-b border-slate-200 dark:border-slate-800 pb-3">
                <div>
                  <h3 className="text-sm font-bold text-slate-900 dark:text-white flex items-center gap-2">
                    <RotateCcw className="w-4 h-4 text-red-600" />
                    {L(
                      'সাপ্লায়ার পারচেজ রিটার্ন ভাউচার (স্টক আউট)',
                      'Supplier Purchase Return Voucher (Stock-Out)',
                      'सप्लायर परचेज़ रिटर्न वाउचर (स्टॉक-आउट)',
                      'سپلائر پرچیز ریٹرن واؤچر (اسٹاک آؤٹ)'
                    )}
                  </h3>
                  <p className="text-[11px] text-slate-500">
                    {L(
                      'রিটার্ন সেভ করলে স্টক কমবে এবং সাপ্লায়ারের বাকি অথবা ক্যাশ/ওয়ালেট ব্যালেন্স সমন্বয় হবে',
                      'Deducts stockQty & either reduces supplier payable due or logs a cash/wallet refund',
                      'रिटर्न से स्टॉक घटेगा और सप्लायर बकाया या कैश/वॉलेट बैलेंस समायोजित होगा',
                      'ریٹرن سے اسٹاک کم ہو گا اور سپلائر بقایا یا کیش/والٹ بیلنس ایڈجسٹ ہو گا'
                    )}
                  </p>
                </div>
                {!isAdminView && (
                  <span className="px-2.5 py-1 rounded-md bg-amber-50 dark:bg-amber-950/40 text-amber-700 dark:text-amber-300 font-semibold">
                    {L('শুধু অ্যাডমিন', 'Admin Only', 'केवल एडमिन', 'صرف ایڈمن')}
                  </span>
                )}
              </div>

              {retFeedback && (
                <div
                  className={`p-2.5 rounded-lg border font-medium ${
                    retIsError
                      ? 'bg-red-50 dark:bg-red-950/40 border-red-200 dark:border-red-800 text-red-700 dark:text-red-300'
                      : 'bg-emerald-50 dark:bg-emerald-950/40 border-emerald-200 dark:border-emerald-800 text-emerald-700 dark:text-emerald-300'
                  }`}
                >
                  {retFeedback}
                </div>
              )}

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div>
                  <label className="block font-medium mb-1">Supplier *</label>
                  <select
                    required
                    value={retSupplierId}
                    onChange={(e) => setRetSupplierId(e.target.value)}
                    className="w-full px-3 py-2 border border-slate-200 dark:border-slate-700 rounded-lg bg-slate-50 dark:bg-slate-950"
                  >
                    <option value="">-- Select Supplier --</option>
                    {suppliers.map((s) => (
                      <option key={s.id} value={s.id}>
                        {s.shopName} · Due {formatBdt(s.currentDue)}
                      </option>
                    ))}
                  </select>
                  <p className="mt-1 text-[10px] text-slate-500 dark:text-slate-400 leading-snug">
                    {L('আবশ্যক: যে সাপ্লায়ারকে মাল ফেরত দিচ্ছেন।', 'Required: supplier receiving returned stock.')}
                  </p>
                </div>
                <div>
                  <label className="block font-medium mb-1">Return Voucher No *</label>
                  <input
                    required
                    value={retNo}
                    onChange={(e) => setRetNo(e.target.value)}
                    className="w-full px-3 py-2 font-mono border border-slate-200 dark:border-slate-700 rounded-lg bg-slate-50 dark:bg-slate-950"
                  />
                  <p className="mt-1 text-[10px] text-slate-500 dark:text-slate-400 leading-snug">
                    {L('আবশ্যক: রিটার্ন ভাউচারের ইউনিক নম্বর।', 'Required: unique return voucher ID.')}
                  </p>
                </div>
                <div>
                  <label className="block font-medium mb-1">Ref Purchase Bill No</label>
                  <input
                    value={retInvoiceRef}
                    onChange={(e) => setRetInvoiceRef(e.target.value)}
                    placeholder="e.g. LP-2026-101"
                    className="w-full px-3 py-2 font-mono border border-slate-200 dark:border-slate-700 rounded-lg bg-slate-50 dark:bg-slate-950"
                  />
                  <p className="mt-1 text-[10px] text-slate-500 dark:text-slate-400 leading-snug">
                    {L('ঐচ্ছিক: আসল ক্রয় বিলের নম্বর; ফাঁকা রাখলেও হবে।', 'Optional original bill ref; safe to leave blank.')}
                  </p>
                </div>
              </div>

              {/* Return Cart Items */}
              <div className="border border-slate-200 dark:border-slate-800 rounded-lg divide-y divide-slate-100 dark:divide-slate-800 max-h-56 overflow-y-auto">
                {retCart.map((item) => {
                  const prodStock = products.find((p) => p.id === item.productId)?.stockQty ?? 999;
                  return (
                    <div key={item.productId} className="p-2.5 space-y-2">
                      <div className="flex items-start justify-between gap-2">
                        <div>
                          <div className="font-semibold text-slate-900 dark:text-white">
                            {item.brand} {item.modelName}
                          </div>
                          <div className="text-[11px] font-mono text-slate-500">
                            {item.sku} · Available Stock: {prodStock}
                          </div>
                        </div>
                        <button
                          type="button"
                          onClick={() =>
                            setRetCart((prev) =>
                              prev.filter((x) => x.productId !== item.productId)
                            )
                          }
                          className="text-red-500 p-1 hover:bg-red-50 dark:hover:bg-red-950/30 rounded"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div className="flex items-center gap-1">
                          <button
                            type="button"
                            onClick={() =>
                              setRetCart((prev) =>
                                prev.map((x) =>
                                  x.productId === item.productId && x.qty > 1
                                    ? {
                                        ...x,
                                        qty: x.qty - 1,
                                        lineTotal: (x.qty - 1) * x.unitCostBdt,
                                      }
                                    : x
                                )
                              )
                            }
                            className="p-1 border border-slate-200 dark:border-slate-700 rounded"
                          >
                            <Minus className="w-3 h-3" />
                          </button>
                          <input
                            type="number"
                            min={1}
                            max={Math.max(1, prodStock)}
                            value={item.qty}
                            onChange={(e) => {
                              const q = Math.min(
                                Math.max(1, prodStock),
                                Math.max(1, Number(e.target.value) || 1)
                              );
                              setRetCart((prev) =>
                                prev.map((x) =>
                                  x.productId === item.productId
                                    ? { ...x, qty: q, lineTotal: q * x.unitCostBdt }
                                    : x
                                )
                              );
                            }}
                            className="w-14 text-center py-1 font-mono border border-slate-200 dark:border-slate-700 rounded bg-slate-50 dark:bg-slate-950"
                          />
                          <button
                            type="button"
                            onClick={() =>
                              setRetCart((prev) =>
                                prev.map((x) => {
                                  if (x.productId !== item.productId) return x;
                                  const nextQ = Math.min(Math.max(1, prodStock), x.qty + 1);
                                  return {
                                    ...x,
                                    qty: nextQ,
                                    lineTotal: nextQ * x.unitCostBdt,
                                  };
                                })
                              )
                            }
                            className="p-1 border border-slate-200 dark:border-slate-700 rounded"
                          >
                            <Plus className="w-3 h-3" />
                          </button>
                        </div>

                        <div className="flex items-center gap-2 font-mono">
                          <span className="text-[11px] text-slate-500">Rate:</span>
                          <input
                            type="number"
                            min={0}
                            value={item.unitCostBdt}
                            onChange={(e) => {
                              const cost = Math.max(0, Number(e.target.value) || 0);
                              setRetCart((prev) =>
                                prev.map((x) =>
                                  x.productId === item.productId
                                    ? { ...x, unitCostBdt: cost, lineTotal: x.qty * cost }
                                    : x
                                )
                              );
                            }}
                            className="w-24 text-right px-2 py-1 border border-slate-200 dark:border-slate-700 rounded bg-slate-50 dark:bg-slate-950"
                          />
                          <span className="w-20 text-right font-bold">
                            {formatBdt(item.lineTotal)}
                          </span>
                        </div>
                      </div>
                    </div>
                  );
                })}
                {retCart.length === 0 && (
                  <div className="p-6 text-center text-slate-500 dark:text-slate-400">
                    {L(
                      'বাম পাশ থেকে ফেরতযোগ্য প্রোডাক্ট সিলেক্ট করুন',
                      'Select SKUs from the left panel to add to return voucher',
                      'वापसी वाउचर के लिए बाईं सूची से उत्पाद चुनें',
                      'واپسی واؤچر کے لیے بائیں جانب سے پروڈکٹ منتخب کریں'
                    )}
                  </div>
                )}
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                <div>
                  <label className="block font-medium mb-1">
                    {L('সমন্বয় পদ্ধতি', 'Settlement Mode', 'समायोजन तरीका', 'تصفیہ کا طریقہ')}
                  </label>
                  <select
                    value={retRefundMode}
                    onChange={(e) =>
                      setRetRefundMode(e.target.value as 'reduce_due' | 'cash_refund')
                    }
                    className="w-full px-2.5 py-2 border border-slate-200 dark:border-slate-700 rounded-lg bg-slate-50 dark:bg-slate-950"
                  >
                    <option value="reduce_due">
                      {L(
                        'সাপ্লায়ার বাকি থেকে সমন্বয়',
                        'Adjust Supplier Payable Due',
                        'सप्लायर बकाया में समायोजित करें',
                        'سپلائر بقایا میں ایڈجسٹ کریں'
                      )}
                    </option>
                    <option value="cash_refund">
                      {L(
                        'নগদ / ওয়ালেট রিফান্ড গ্রহণ',
                        'Receive Cash / Wallet Refund',
                        'नकद / वॉलेट रिफंड प्राप्त करें',
                        'نقد / والٹ ریفنڈ وصول کریں'
                      )}
                    </option>
                  </select>
                  <p className="mt-1 text-[10px] text-slate-500 dark:text-slate-400 leading-snug">
                    {L('টাকা বাকি থেকে কমবে নাকি ক্যাশ ফেরত পাবেন তা বাছুন।', 'Reduce supplier due or receive cash/wallet refund.')}
                  </p>
                </div>
                {retRefundMode === 'cash_refund' && (
                  <div>
                    <label className="block font-medium mb-1">
                      {L('রিফান্ড ওয়ালেট', 'Refund Wallet', 'रिफंड वॉलेट', 'ریفنڈ والٹ')}
                    </label>
                    <select
                      value={retPaymentMethod}
                      onChange={(e) =>
                        setRetPaymentMethod(e.target.value as LedgerPaymentMethod)
                      }
                      className="w-full px-2.5 py-2 border border-slate-200 dark:border-slate-700 rounded-lg bg-slate-50 dark:bg-slate-950"
                    >
                      <option value="Cash">Cash</option>
                      <option value="UPI">UPI</option>
                      <option value="JazzCash">JazzCash</option>
                      <option value="Easypaisa">Easypaisa</option>
                      <option value="bKash">bKash</option>
                      <option value="Nagad">Nagad</option>
                      <option value="Rocket">Rocket</option>
                      <option value="Bank Transfer">Bank Transfer</option>
                    </select>
                    <p className="mt-1 text-[10px] text-slate-500 dark:text-slate-400 leading-snug">
                      {L('যেখানে রিফান্ডের টাকা ঢুকবে।', 'Wallet receiving the refund.')}
                    </p>
                  </div>
                )}
                <div className={retRefundMode === 'reduce_due' ? 'sm:col-span-2' : ''}>
                  <label className="block font-medium mb-1">
                    {L('রিটার্নের কারণ / নোট', 'Return Reason / Note', 'वापसी का कारण / नोट', 'واپسی کی وجہ / نوٹ')}
                  </label>
                  <input
                    value={retNotes}
                    onChange={(e) => setRetNotes(e.target.value)}
                    placeholder="Defective batch / wrong model / seal broken..."
                    className="w-full px-2.5 py-2 border border-slate-200 dark:border-slate-700 rounded-lg bg-slate-50 dark:bg-slate-950"
                  />
                  <p className="mt-1 text-[10px] text-slate-500 dark:text-slate-400 leading-snug">
                    {L('ঐচ্ছিক: কেন ফেরত দিলেন ছোট করে লিখুন।', 'Optional reason for return.')}
                  </p>
                </div>
              </div>

              <div className="bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg p-3 flex items-center justify-between font-mono">
                <span className="font-semibold">
                  {L('মোট রিটার্ন ক্রেডিট', 'Total Return Credit', 'कुल रिटर्न क्रेडिट', 'کل ریٹرن کریڈٹ')} ({retCart.reduce((s, x) => s + x.qty, 0)} pcs):
                </span>
                <span className="text-base font-bold text-red-600">
                  {formatBdt(retTotalAmount)}
                </span>
              </div>

              <button
                type="submit"
                disabled={
                  !isAdminView ||
                  submitting ||
                  !retSupplierId ||
                  retCart.length === 0 ||
                  retTotalAmount <= 0
                }
                className="w-full min-h-[44px] py-2.5 px-4 bg-red-600 hover:bg-red-700 disabled:opacity-50 text-white font-semibold rounded-xl"
              >
                {submitting
                  ? t.loading
                  : L(
                      'পারচেজ রিটার্ন নিশ্চিত ও স্টক বাদ দিন',
                      'Confirm Purchase Return & Deduct Stock',
                      'खरीद वापसी पक्की करें और स्टॉक घटाएं',
                      'پرچیز ریٹرن کنفرم کریں اور اسٹاک کم کریں'
                    )}
              </button>
            </form>
          </div>

          {/* Return History Table */}
          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden">
            <div className="p-4 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between gap-3">
              <h4 className="text-sm font-bold text-slate-900 dark:text-white">
                {L('পারচেজ রিটার্ন ইতিহাস', 'Supplier Purchase Return Log', 'सप्लायर खरीद वापसी लॉग', 'سپلائر پرچیز ریٹرن لاگ')}
              </h4>
              <button
                type="button"
                onClick={() =>
                  exportCsvFile(
                    'hishabdesk_purchase_returns.csv',
                    ['Date', 'Return No', 'Supplier', 'Ref Invoice', 'Mode', 'Method', 'Amount', 'Notes'],
                    purchaseReturns.map((r) => [
                      formatDateTime(r.createdAt),
                      r.returnNo,
                      r.supplierName,
                      r.purchaseInvoiceNo || '',
                      r.refundMode,
                      r.paymentMethod,
                      r.totalAmount,
                      r.notes || '',
                    ])
                  )
                }
                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium border border-slate-200 dark:border-slate-700 rounded-lg"
              >
                <Download className="w-3.5 h-3.5" />
                {t.exportCsv}
              </button>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-xs">
                <thead className="bg-slate-50 dark:bg-slate-950/60 text-slate-500 border-b border-slate-200 dark:border-slate-800">
                  <tr>
                    <th className="px-4 py-3 text-left font-medium">Return No &amp; Date</th>
                    <th className="px-4 py-3 text-left font-medium">Supplier</th>
                    <th className="px-4 py-3 text-left font-medium">Returned SKUs</th>
                    <th className="px-4 py-3 text-left font-medium">Settlement</th>
                    <th className="px-4 py-3 text-right font-medium">Total Credit</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                  {purchaseReturns.map((r) => (
                    <tr key={r.id}>
                      <td className="px-4 py-2.5">
                        <div className="font-mono font-bold text-slate-900 dark:text-white">
                          {r.returnNo}
                          {r.purchaseInvoiceNo ? ` (Ref: ${r.purchaseInvoiceNo})` : ''}
                        </div>
                        <div className="text-[11px] text-slate-500">
                          {formatDateTime(r.createdAt)}
                        </div>
                      </td>
                      <td className="px-4 py-2.5 font-medium">{r.supplierName}</td>
                      <td className="px-4 py-2.5 text-slate-600 dark:text-slate-300">
                        {r.items.map((it) => `${it.modelName} (${it.qty})`).slice(0, 2).join(', ')}
                        {r.items.length > 2 ? ` +${r.items.length - 2} more` : ''}
                      </td>
                      <td className="px-4 py-2.5">
                        <span
                          className={`inline-flex px-2 py-0.5 rounded font-semibold text-[11px] ${
                            r.refundMode === 'reduce_due'
                              ? 'bg-amber-50 dark:bg-amber-950/40 text-amber-700 dark:text-amber-300'
                              : 'bg-emerald-50 dark:bg-emerald-950/40 text-emerald-700 dark:text-emerald-300'
                          }`}
                        >
                          {r.refundMode === 'reduce_due'
                            ? 'Payable Due Reduced'
                            : `Refunded (${r.paymentMethod})`}
                        </span>
                      </td>
                      <td className="px-4 py-2.5 text-right font-mono font-bold text-red-600">
                        {formatBdt(r.totalAmount)}
                      </td>
                    </tr>
                  ))}
                  {purchaseReturns.length === 0 && (
                    <tr>
                      <td colSpan={5} className="px-4 py-10 text-center text-slate-500">
                        {t.noData}
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}

      {/* Add / Edit Supplier Modal */}
      {supModalOpen && (
        <div className="fixed inset-0 z-50 bg-slate-950/70 flex items-center justify-center p-4">
          <form
            onSubmit={handleSaveSupplier}
            className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl w-full max-w-lg overflow-hidden text-xs"
          >
            <div className="px-5 py-4 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between">
              <h3 className="text-base font-semibold">
                {editingSup ? 'Edit Supplier' : 'Add Local Supplier'}
              </h3>
              <button
                type="button"
                onClick={() => setSupModalOpen(false)}
                className="p-1.5 rounded-lg hover:bg-slate-100 dark:hover:bg-slate-800"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            {supModalError && (
              <div className="mx-5 mt-4 p-2.5 rounded-lg bg-red-50 dark:bg-red-950/40 border border-red-200 dark:border-red-800 text-red-700 dark:text-red-300 font-medium">
                {supModalError}
              </div>
            )}
            <div className="p-5 grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="block font-medium mb-1">Shop / Company Name *</label>
                <input
                  required
                  value={supShop}
                  onChange={(e) => setSupShop(e.target.value)}
                  className="w-full px-3 py-2 border border-slate-200 dark:border-slate-700 rounded-lg bg-slate-50 dark:bg-slate-950"
                />
                <p className="mt-1 text-[10px] text-slate-500 dark:text-slate-400 leading-snug">
                  {L('আবশ্যক: সাপ্লায়ারের দোকান বা কোম্পানির নাম।', 'Required: vendor business/shop name.')}
                </p>
              </div>
              <div>
                <label className="block font-medium mb-1">Contact Person *</label>
                <input
                  required
                  value={supName}
                  onChange={(e) => setSupName(e.target.value)}
                  className="w-full px-3 py-2 border border-slate-200 dark:border-slate-700 rounded-lg bg-slate-50 dark:bg-slate-950"
                />
                <p className="mt-1 text-[10px] text-slate-500 dark:text-slate-400 leading-snug">
                  {L('আবশ্যক: যার সাথে কথা বলেন সেই ব্যক্তির নাম।', 'Required: primary contact person name.')}
                </p>
              </div>
              <div>
                <label className="block font-medium mb-1">Phone Number *</label>
                <input
                  required
                  value={supPhone}
                  onChange={(e) => setSupPhone(e.target.value)}
                  className="w-full px-3 py-2 font-mono border border-slate-200 dark:border-slate-700 rounded-lg bg-slate-50 dark:bg-slate-950"
                />
                <p className="mt-1 text-[10px] text-slate-500 dark:text-slate-400 leading-snug">
                  {L('আবশ্যক: সাপ্লায়ারের সক্রিয় মোবাইল নম্বর।', 'Required: active supplier phone number.')}
                </p>
              </div>
              <div>
                <label className="block font-medium mb-1">
                  {L(`পূর্বের বাকি (${curSym})`, `Opening Payable Due (${curSym})`, `प्रारंभिक बकाया (${curSym})`, `سابقہ بقایا (${curSym})`)}
                </label>
                <input
                  type="number"
                  value={supDue}
                  onChange={(e) => setSupDue(Number(e.target.value) || 0)}
                  className="w-full px-3 py-2 font-mono border border-slate-200 dark:border-slate-700 rounded-lg bg-slate-50 dark:bg-slate-950"
                />
                <p className="mt-1 text-[10px] text-slate-500 dark:text-slate-400 leading-snug">
                  {L('আগে থেকে কত টাকা পাবেন/দেবেন। নতুন হলে 0 রাখুন।', 'Previous payable balance; keep 0 if new.')}
                </p>
              </div>
              <div>
                <label className="block font-medium mb-1">
                  {L('মার্কেট ঠিকানা', 'Market Address', 'मार्केट पता', 'مارکیٹ کا پتہ')}
                </label>
                <input
                  value={supAddress}
                  onChange={(e) => setSupAddress(e.target.value)}
                  placeholder={L('মার্কেট / রোড / শহর...', 'Market / Street / City...', 'मार्केट / सड़क / शहर...', 'مارکیٹ / سڑک / شہر...')}
                  className="w-full px-3 py-2 border border-slate-200 dark:border-slate-700 rounded-lg bg-slate-50 dark:bg-slate-950"
                />
                <p className="mt-1 text-[10px] text-slate-500 dark:text-slate-400 leading-snug">
                  {L('ঐচ্ছিক: মার্কেট/শহর ঠিকানা। ফাঁকা রাখলেও হবে।', 'Optional address; safe to leave blank.')}
                </p>
              </div>
              <div>
                <label className="block font-medium mb-1">
                  {L('পেমেন্ট ডেডলাইন (ঐচ্ছিক)', 'Payment Due Date (Alert)', 'भुगतान अंतिम तिथि', 'ادائیگی کی آخری تاریخ')}
                </label>
                <input
                  type="date"
                  value={supDueDate}
                  onChange={(e) => setSupDueDate(e.target.value)}
                  className="w-full px-3 py-2 border border-slate-200 dark:border-slate-700 rounded-lg bg-slate-50 dark:bg-slate-950"
                />
                <p className="mt-1 text-[10px] text-slate-500 dark:text-slate-400 leading-snug">
                  {L('ঐচ্ছিক: কবে বাকি দিতে হবে। তারিখ দিলে অ্যালার্ট পাবেন।', 'Optional reminder date for payable due.')}
                </p>
              </div>
            </div>
            <div className="px-5 py-4 border-t border-slate-200 dark:border-slate-800 flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setSupModalOpen(false)}
                className="px-4 py-2 border border-slate-200 dark:border-slate-700 rounded-lg"
              >
                {t.cancel}
              </button>
              <button
                type="submit"
                disabled={submitting}
                className="px-5 py-2 bg-blue-600 hover:bg-blue-700 text-white font-semibold rounded-lg"
              >
                {submitting ? t.loading : t.save}
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Pay Supplier Due Modal */}
      {paySupplier && (
        <div className="fixed inset-0 z-50 bg-slate-950/70 flex items-center justify-center p-4">
          <form
            onSubmit={handlePaySupplierDue}
            className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl w-full max-w-md overflow-hidden text-xs"
          >
            <div className="px-5 py-4 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between">
              <div>
                <h3 className="text-base font-semibold">
                  {L('সাপ্লায়ার বাকি পরিশোধ', 'Pay Supplier Due', 'सप्लायर बकाया भुगतान', 'سپلائر بقایا ادائیگی')}
                </h3>
                <p className="text-slate-500">{paySupplier.shopName}</p>
              </div>
              <button
                type="button"
                onClick={() => setPaySupplier(null)}
                className="p-1.5 rounded-lg hover:bg-slate-100 dark:hover:bg-slate-800"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="p-5 space-y-3">
              {payModalError && (
                <div className="p-2.5 rounded-lg bg-red-50 dark:bg-red-950/40 border border-red-200 dark:border-red-800 text-red-700 dark:text-red-300 font-medium">
                  {payModalError}
                </div>
              )}
              <div className="p-3 rounded-lg bg-amber-50 dark:bg-amber-950/30 text-amber-700 dark:text-amber-300 font-mono font-bold flex justify-between">
                <span>{L('বর্তমান বাকি:', 'Current Payable:', 'वर्तमान बकाया:', 'موجودہ بقایا:')}</span>
                <span>{formatBdt(paySupplier.currentDue)}</span>
              </div>
              <div className="grid grid-cols-2 gap-2">
                <div>
                  <label className="block font-medium mb-1">
                    {L(`পরিশোধ (${curSym}) *`, `Pay Amount (${curSym}) *`, `भुगतान राशि (${curSym}) *`, `ادائیگی رقم (${curSym}) *`)}
                  </label>
                  <input
                    type="number"
                    min={1}
                    required
                    value={payAmount || ''}
                    onChange={(e) => setPayAmount(Number(e.target.value))}
                    className="w-full px-3 py-2 font-mono border border-slate-200 dark:border-slate-700 rounded-lg bg-slate-50 dark:bg-slate-950"
                  />
                  <p className="mt-1 text-[10px] text-slate-500 dark:text-slate-400 leading-snug">
                    {L('আবশ্যক: এখন যত টাকা পরিশোধ করছেন।', 'Required: amount paid now.')}
                  </p>
                </div>
                <div>
                  <label className="block font-medium mb-1">
                    {L('পদ্ধতি', 'Method', 'माध्यम', 'طریقہ')}
                  </label>
                  <select
                    value={payMethod}
                    onChange={(e) => setPayMethod(e.target.value as LedgerPaymentMethod)}
                    className="w-full px-3 py-2 border border-slate-200 dark:border-slate-700 rounded-lg bg-slate-50 dark:bg-slate-950"
                  >
                    <option value="Cash">Cash</option>
                    <option value="UPI">UPI</option>
                    <option value="JazzCash">JazzCash</option>
                    <option value="Easypaisa">Easypaisa</option>
                    <option value="bKash">bKash</option>
                    <option value="Nagad">Nagad</option>
                    <option value="Rocket">Rocket</option>
                    <option value="Bank Transfer">Bank Transfer</option>
                  </select>
                  <p className="mt-1 text-[10px] text-slate-500 dark:text-slate-400 leading-snug">
                    {L('ক্যাশ নাকি ব্যাংক/মোবাইল ওয়ালেট তা বাছুন।', 'Payment account used.')}
                  </p>
                </div>
              </div>
              <div>
                <label className="block font-medium mb-1">TrxID / Reference</label>
                <input
                  value={payRef}
                  onChange={(e) => setPayRef(e.target.value)}
                  placeholder="Optional TrxID / Voucher"
                  className="w-full px-3 py-2 font-mono border border-slate-200 dark:border-slate-700 rounded-lg bg-slate-50 dark:bg-slate-950"
                />
                <p className="mt-1 text-[10px] text-slate-500 dark:text-slate-400 leading-snug">
                  {L('ঐচ্ছিক: ব্যাংক/মোবাইল ট্রানজেকশন নম্বর। ফাঁকা রাখলেও হবে।', 'Optional TrxID or slip ref; safe to leave blank.')}
                </p>
              </div>
              <div>
                <label className="block font-medium mb-1">Note</label>
                <input
                  value={payNotes}
                  onChange={(e) => setPayNotes(e.target.value)}
                  className="w-full px-3 py-2 border border-slate-200 dark:border-slate-700 rounded-lg bg-slate-50 dark:bg-slate-950"
                />
                <p className="mt-1 text-[10px] text-slate-500 dark:text-slate-400 leading-snug">
                  {L('ঐচ্ছিক: কোনো মন্তব্য থাকলে লিখুন।', 'Optional payment note.')}
                </p>
              </div>
            </div>
            <div className="px-5 py-4 border-t border-slate-200 dark:border-slate-800 flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setPaySupplier(null)}
                className="px-4 py-2 border border-slate-200 dark:border-slate-700 rounded-lg"
              >
                {t.cancel}
              </button>
              <button
                type="submit"
                disabled={submitting || payAmount <= 0}
                className="px-5 py-2 bg-emerald-600 hover:bg-emerald-700 text-white font-semibold rounded-lg"
              >
                {submitting ? t.loading : 'Confirm Payment'}
              </button>
            </div>
          </form>
        </div>
      )}

      <CsvImportModal
        open={supCsvOpen}
        onClose={() => setSupCsvOpen(false)}
        lang={lang}
        title={L('সাপ্লায়ার তালিকা ইমপোর্ট (CSV)', 'Bulk Import Suppliers (CSV)', 'सप्लायर सूची आयात (CSV)', 'سپلائرز فہرست امپورٹ (CSV)')}
        templateFilename="hishabdesk_suppliers_template.csv"
        templateHeaders={['Name', 'Shop Name', 'Phone', 'Address', 'Total Purchased', 'Current Due', 'Notes']}
        templateSampleRows={[
          ['Md. Rafiq', 'Rafiq Wholesale', '01711334455', 'Main Wholesale Market', 150000, 12000, 'Regular supplier'],
        ]}
        previewColumns={[
          { key: 'shopName', label: 'Supplier Shop' },
          { key: 'name', label: 'Contact' },
          { key: 'phone', label: 'Phone' },
          { key: 'currentDue', label: 'Due', align: 'right' },
        ]}
        parseRows={(rows) => {
          const firstLower = rows[0].map((c) => c.toLowerCase());
          const hasHeader = firstLower.some(
            (c) => c.includes('name') || c.includes('shop') || c.includes('phone')
          );
          const dataRows = hasHeader ? rows.slice(1) : rows;
          const col = (aliases: string[], fb: number) => {
            if (!hasHeader) return fb;
            const i = firstLower.findIndex((h) => aliases.some((a) => h.includes(a)));
            return i >= 0 ? i : fb;
          };
          const items: Array<Record<string, unknown>> = [];
          let skippedCount = 0;
          for (const r of dataRows) {
            const name = (r[col(['name'], 0)] || '').trim();
            const shopName = (r[col(['shop'], 1)] || name).trim();
            if (!name && !shopName) {
              skippedCount += 1;
              continue;
            }
            items.push({
              name: name || shopName,
              shopName: shopName || name,
              phone: (r[col(['phone'], 2)] || '01700000000').trim(),
              address: (r[col(['address'], 3)] || '').trim(),
              totalPurchased: Math.max(0, Number(r[col(['total'], 4)]) || 0),
              currentDue: Number(r[col(['due'], 5)]) || 0,
              notes: (r[col(['note'], 6)] || '').trim(),
            });
          }
          return { items, skippedCount };
        }}
        onImport={async (items) => {
          const count = await saveSuppliersBulk(
            orgId,
            uid,
            items as Parameters<typeof saveSuppliersBulk>[2]
          );
          await onRefresh();
          return count;
        }}
      />

      <CsvImportModal
        open={purCsvOpen}
        onClose={() => setPurCsvOpen(false)}
        lang={lang}
        title={L('ক্রয় বিল হিস্টোরি ইমপোর্ট (CSV)', 'Bulk Import Purchase Bills (CSV)', 'खरीद बिल इतिहास आयात (CSV)', 'خریداری بلز امپورٹ (CSV)')}
        templateFilename="hishabdesk_purchases_template.csv"
        templateHeaders={['Invoice No', 'Supplier Name', 'Item Summary', 'Qty', 'Unit Cost BDT', 'Discount', 'Paid Amount', 'Method', 'Notes']}
        templateSampleRows={[
          ['LP-2026-201', 'Rafiq Wholesale', 'Bulk Stock Restock', 20, 450, 0, 9000, 'Cash', 'Imported history'],
        ]}
        previewColumns={[
          { key: 'invoiceNo', label: 'Invoice' },
          { key: 'supplierName', label: 'Supplier' },
          { key: 'qty', label: 'Qty', align: 'right' },
          { key: 'unitCostBdt', label: 'Unit Cost', align: 'right' },
          { key: 'paidAmount', label: 'Paid', align: 'right' },
        ]}
        parseRows={(rows) => {
          const firstLower = rows[0].map((c) => c.toLowerCase());
          const hasHeader = firstLower.some(
            (c) => c.includes('invoice') || c.includes('supplier')
          );
          const dataRows = hasHeader ? rows.slice(1) : rows;
          const col = (aliases: string[], fb: number) => {
            if (!hasHeader) return fb;
            const i = firstLower.findIndex((h) => aliases.some((a) => h.includes(a)));
            return i >= 0 ? i : fb;
          };
          const items: Array<Record<string, unknown>> = [];
          let skippedCount = 0;
          for (const r of dataRows) {
            const invoiceNo = (r[col(['invoice'], 0)] || '').trim();
            const supplierName = (r[col(['supplier'], 1)] || '').trim();
            if (!supplierName) {
              skippedCount += 1;
              continue;
            }
            items.push({
              invoiceNo: invoiceNo || `LP-${Math.floor(1000 + Math.random() * 8999)}`,
              supplierName,
              itemName: (r[col(['item', 'summary'], 2)] || 'Imported Purchase Item').trim(),
              qty: Math.max(1, Number(r[col(['qty'], 3)]) || 1),
              unitCostBdt: Math.max(0, Number(r[col(['cost', 'unit', 'total'], 4)]) || 0),
              discount: Math.max(0, Number(r[col(['discount'], 5)]) || 0),
              paidAmount: Math.max(0, Number(r[col(['paid'], 6)]) || 0),
              paymentMethod: (r[col(['method'], 7)] || 'Cash').trim(),
              notes: (r[col(['note'], 8)] || '').trim(),
            });
          }
          return { items, skippedCount };
        }}
        onImport={async (items) => {
          const count = await savePurchasesBulk(
            orgId,
            uid,
            userName,
            items as Parameters<typeof savePurchasesBulk>[3]
          );
          await onRefresh();
          return count;
        }}
      />
      <PurchaseMemoScannerModal
        open={memoScanOpen}
        onClose={() => setMemoScanOpen(false)}
        lang={lang}
        orgId={orgId}
        uid={uid}
        userName={userName}
        products={products}
        suppliers={suppliers}
        onRefresh={onRefresh}
      />
    </div>
  );
}
