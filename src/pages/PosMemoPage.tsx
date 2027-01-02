import {
  AlertCircle,
  Bookmark,
  Building2,
  CalendarClock,
  Camera,
  CheckCircle2,
  ClipboardList,
  Download,
  FileText,
  Gift,
  History,
  Layers,
  Lock,
  MessageCircle,
  Minus,
  Plus,
  Printer,
  RotateCcw,
  Save,
  ScanLine,
  Search,
  ShoppingCart,
  Trash2,
  Truck,
  Upload,
} from 'lucide-react';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { CameraScannerModal, useBarcodeWedge } from '../components/BarcodeTools';
import { CsvImportModal } from '../components/CsvImportModal';
import { InstallmentsPanel } from '../components/InstallmentsPanel';
import type { PrintFormat } from '../components/PrintCenter';
import { QuotationsPanel } from '../components/QuotationsPanel';
import { SaleReturnModal, SaleReturnsArchive } from '../components/SaleReturnPanel';
import { getCountryPreset } from '../config/countries';
import { useBackHandler } from '../hooks/useMobileBack';
import { makeL, useT } from '../i18n';
import {
  commitSaleMemo,
  createQuotation,
  reverseSaleMemo,
  saveSalesBulk,
  updateSaleDispatchOrPayment,
} from '../services/erpService';
import type {
  AccountingPeriodLock,
  Branch,
  Dealer,
  HeldPosBill,
  InstallmentCalcMode,
  InstallmentFrequency,
  InstallmentRow,
  LangCode,
  PaymentMethod,
  PriceBookRule,
  Product,
  ProductBundle,
  Quotation,
  SaleInstallmentPlan,
  SaleMemo,
  SaleMemoItem,
  SaleReturn,
  StoreSettings,
} from '../types';
import {
  hashOverridePin,
  isMonthLocked,
  matchBestPriceRule,
} from '../utils/enterpriseAnalytics';
import {
  buildMemoWhatsAppText,
  buildWhatsAppUrl,
  exportCsvFile,
  formatBdt,
  formatDateTime,
  getActiveCountryCode,
  getActiveCurrencySymbol,
  getLocalDateStr,
} from '../utils/format';
import { formatUserError } from '../utils/friendlyError';
import {
  buildInstallmentRows,
  computeInstallmentCharge,
  getDefaultStartDate,
  sanitizeInstallmentPlan,
} from '../utils/installments';
import {
  computeBundleMaxQty,
  getTierUnitPrice,
  pickFefoBatch,
} from '../utils/inventoryAnalytics';

interface PosMemoPageProps {
  lang: LangCode;
  isAdminView: boolean;
  orgId: string;
  uid: string;
  userName: string;
  settings: StoreSettings;
  products: Product[];
  branches?: Branch[];
  assignedBranchId?: string;
  assignedBranchName?: string;
  dealers: Dealer[];
  sales: SaleMemo[];
  quotations?: Quotation[];
  saleReturns?: SaleReturn[];
  bundles?: ProductBundle[];
  periodLocks?: AccountingPeriodLock[];
  priceRules?: PriceBookRule[];
  onRefresh: () => Promise<void>;
  onPrintSale: (sale: SaleMemo, format?: PrintFormat, isQuotation?: boolean) => void;
}

export function PosMemoPage({
  lang,
  isAdminView,
  orgId,
  uid,
  userName,
  settings,
  products,
  branches = [],
  assignedBranchId = '',
  assignedBranchName = '',
  dealers,
  sales,
  quotations = [],
  saleReturns = [],
  bundles = [],
  periodLocks = [],
  priceRules = [],
  onRefresh,
  onPrintSale,
}: PosMemoPageProps) {
  const t = useT(lang);
  const L = makeL(lang);
  const countryPreset = getCountryPreset(settings.countryCode || getActiveCountryCode());
  const curSym = getActiveCurrencySymbol();
  const availableCouriers = countryPreset.couriers;
  const [subTab, setSubTab] = useState<'create' | 'quotations' | 'returns' | 'installments' | 'history'>('create');
  const [savingQuote, setSavingQuote] = useState(false);
  const [partialReturnSale, setPartialReturnSale] = useState<SaleMemo | null>(null);
  const [saleType, setSaleType] = useState<'wholesale' | 'retail'>('wholesale');
  const [search, setSearch] = useState('');
  const [scanToast, setScanToast] = useState('');
  const [checkoutError, setCheckoutError] = useState('');
  const [showCamera, setShowCamera] = useState(false);
  const [csvImportOpen, setCsvImportOpen] = useState(false);
  const [pinModalFormat, setPinModalFormat] = useState<PrintFormat | null>(null);
  const [pinInput, setPinInput] = useState('');
  const [pinError, setPinError] = useState('');
  useBackHandler(Boolean(pinModalFormat), () => setPinModalFormat(null));
  const activePeriodLock = useMemo(
    () => isMonthLocked(periodLocks, getLocalDateStr()),
    [periodLocks]
  );

  // Multi-Branch POS selection (locked when user is assigned to a specific branch)
  const isBranchLocked = Boolean(assignedBranchId);
  const branchStorageKey = `hishabdesk_pos_branch_${orgId}`;
  const defaultBranch = useMemo(
    () => branches.find((b) => b.isDefault) || branches[0] || null,
    [branches]
  );
  const [selectedBranchId, setSelectedBranchId] = useState<string>(() => {
    if (assignedBranchId) return assignedBranchId;
    try {
      return localStorage.getItem(branchStorageKey) || '';
    } catch {
      return '';
    }
  });

  useEffect(() => {
    if (assignedBranchId) {
      setSelectedBranchId(assignedBranchId);
      return;
    }
    if (branches.length === 0) return;
    if (!selectedBranchId || !branches.some((b) => b.id === selectedBranchId)) {
      const nextId = defaultBranch?.id || branches[0].id;
      setSelectedBranchId(nextId);
      try {
        localStorage.setItem(branchStorageKey, nextId);
      } catch {
        // ignore storage errors
      }
    }
  }, [assignedBranchId, branches, defaultBranch, selectedBranchId, branchStorageKey]);

  const selectedBranch = useMemo(() => {
    if (assignedBranchId) {
      const found = branches.find((b) => b.id === assignedBranchId);
      if (found) return found;
      return {
        id: assignedBranchId,
        orgId,
        name: assignedBranchName || 'Assigned Branch',
        branchType: 'Showroom' as const,
        isDefault: false,
        createdBy: uid,
      };
    }
    return branches.length > 0 ? branches.find((b) => b.id === selectedBranchId) || defaultBranch : null;
  }, [assignedBranchId, assignedBranchName, branches, selectedBranchId, defaultBranch, orgId, uid]);

  const getAvailableQty = useCallback(
    (product: Product): number => {
      if (!selectedBranch) return Math.max(0, product.stockQty || 0);
      if (product.branchStocks && Object.keys(product.branchStocks).length > 0) {
        return Math.max(0, product.branchStocks[selectedBranch.id] || 0);
      }
      return defaultBranch && defaultBranch.id === selectedBranch.id
        ? Math.max(0, product.stockQty || 0)
        : 0;
    },
    [selectedBranch, defaultBranch]
  );

  // Cart & Buyer state
  const [cart, setCart] = useState<SaleMemoItem[]>([]);
  const [selectedDealerId, setSelectedDealerId] = useState('');
  const [retailCustomerName, setRetailCustomerName] = useState('Walk-in Customer');
  const [retailCustomerPhone, setRetailCustomerPhone] = useState('');
  const [courierName, setCourierName] = useState<string>(availableCouriers[0] || 'Direct / Self');
  const [courierSlipNo, setCourierSlipNo] = useState('');
  const [cartonCount, setCartonCount] = useState(1);
  const [courierCharge, setCourierCharge] = useState(0);
  const [courierConditionAmount, setCourierConditionAmount] = useState(0);
  const [discount, setDiscount] = useState(0);
  const [paidAmount, setPaidAmount] = useState(0);
  const [paymentMethod, setPaymentMethod] = useState<PaymentMethod>('Cash');
  const [notes, setNotes] = useState('');
  const [applyVat, setApplyVat] = useState(
    Boolean(settings.vatEnabled && (settings.vatPercent || 0) > 0)
  );
  const [redeemPoints, setRedeemPoints] = useState(0);
  // Optional Installment / Payment Terms state
  const [enableInstallment, setEnableInstallment] = useState(false);
  const [instCalcMode, setInstCalcMode] = useState<InstallmentCalcMode>('zero');
  const [instFrequency, setInstFrequency] = useState<InstallmentFrequency>('monthly');
  const [instCount, setInstCount] = useState(3);
  const [instStartDate, setInstStartDate] = useState(() => getDefaultStartDate('monthly'));
  const [instServiceChargePct, setInstServiceChargePct] = useState(0);
  const [instFixedFeeAmount, setInstFixedFeeAmount] = useState(0);
  const [instGraceDays, setInstGraceDays] = useState(3);
  const [instLateFeeAmount, setInstLateFeeAmount] = useState(0);
  const [instShowKyc, setInstShowKyc] = useState(false);
  const [instAgreementRef, setInstAgreementRef] = useState('');
  const [instCustomerNid, setInstCustomerNid] = useState('');
  const [instCustomerAddress, setInstCustomerAddress] = useState('');
  const [instGuarantorName, setInstGuarantorName] = useState('');
  const [instGuarantorPhone, setInstGuarantorPhone] = useState('');
  const [instGuarantorRelation, setInstGuarantorRelation] = useState('');
  const [instGuarantorNid, setInstGuarantorNid] = useState('');
  const [instCustomRows, setInstCustomRows] = useState<InstallmentRow[] | null>(null);
  const [submitting, setSubmitting] = useState(false);

  // Desktop POS keyboard-shortcut refs
  const searchInputRef = useRef<HTMLInputElement>(null);
  const dealerSelectRef = useRef<HTMLSelectElement>(null);
  const retailNameRef = useRef<HTMLInputElement>(null);
  const discountInputRef = useRef<HTMLInputElement>(null);
  const paidInputRef = useRef<HTMLInputElement>(null);
  const handleCheckoutRef = useRef<(fmt: PrintFormat) => Promise<void>>(async () => {});

  useEffect(() => {
    setApplyVat(Boolean(settings.vatEnabled && (settings.vatPercent || 0) > 0));
  }, [settings.vatEnabled, settings.vatPercent]);

  // History filter & actions
  const [historySearch, setHistorySearch] = useState('');
  const [historyFilter, setHistoryFilter] = useState<
    'all' | 'wholesale' | 'retail' | 'due' | 'cod' | 'returned'
  >('all');
  const [busySaleId, setBusySaleId] = useState('');
  const [confirmReturnId, setConfirmReturnId] = useState('');

  // Held Bills (localStorage scoped per shop)
  const heldStorageKey = `hishabdesk_held_bills_${orgId}`;
  const [heldBills, setHeldBills] = useState<HeldPosBill[]>(() => {
    try {
      const raw = localStorage.getItem(heldStorageKey);
      return raw ? (JSON.parse(raw) as HeldPosBill[]) : [];
    } catch {
      return [];
    }
  });

  useEffect(() => {
    try {
      localStorage.setItem(heldStorageKey, JSON.stringify(heldBills));
    } catch {
      // ignore quota errors
    }
  }, [heldBills, heldStorageKey]);

  const productMap = useMemo(
    () => new Map(products.map((p) => [p.id, p])),
    [products]
  );

  const selectedDealer = useMemo(
    () => dealers.find((d) => d.id === selectedDealerId) || null,
    [dealers, selectedDealerId]
  );

  const handleSelectDealer = (id: string) => {
    setSelectedDealerId(id);
    setRedeemPoints(0);
    const d = dealers.find((x) => x.id === id);
    if (d && d.preferredCourier) {
      setCourierName(d.preferredCourier);
    }
    if (saleType === 'wholesale' && cart.length > 0) {
      setCart((prev) =>
        prev.map((item) => {
          if (item.bundleName) return item;
          const p = productMap.get(item.productId);
          if (!p) return item;
          const nextPrice = getTierUnitPrice(p, 'wholesale', d?.tier, settings);
          return { ...item, unitPrice: nextPrice, lineTotal: nextPrice * item.qty };
        })
      );
    }
  };

  const addProductToCart = useCallback(
    (product: Product) => {
      const availQty = getAvailableQty(product);
      if (availQty <= 0) {
        setScanToast(
          selectedBranch
            ? L(
                `${selectedBranch.name}-এ স্টক নেই: ${product.brand} ${product.modelName}`,
                `Out of stock in ${selectedBranch.name}: ${product.brand} ${product.modelName}`,
                `${selectedBranch.name} में स्टॉक नहीं: ${product.brand} ${product.modelName}`,
                `${selectedBranch.name} میں اسٹاک نہیں: ${product.brand} ${product.modelName}`
              )
            : `Out of stock: ${product.brand} ${product.modelName}`
        );
        return;
      }
      const basePrice = getTierUnitPrice(product, saleType, selectedDealer?.tier, settings);
      const activeTier = saleType === 'wholesale' ? selectedDealer?.tier || 'District Wholesale' : 'Retail';
      const initialMatch = matchBestPriceRule({
        rules: priceRules,
        productId: product.id,
        baseUnitPrice: basePrice,
        qty: 1,
        customerTier: activeTier,
      });
      const autoBatch = pickFefoBatch(product);

      setCart((prev) => {
        const existing = prev.find((it) => it.productId === product.id);
        if (existing) {
          const nextQty = Math.min(availQty, existing.qty + 1);
          const qtyMatch = matchBestPriceRule({
            rules: priceRules,
            productId: product.id,
            baseUnitPrice: basePrice,
            qty: nextQty,
            customerTier: activeTier,
          });
          const nextUnit = qtyMatch.appliedRule ? qtyMatch.finalUnitPrice : existing.unitPrice;
          return prev.map((it) =>
            it.productId === product.id
              ? { ...it, qty: nextQty, unitPrice: nextUnit, lineTotal: nextQty * nextUnit }
              : it
          );
        }
        return [
          ...prev,
          {
            productId: product.id,
            sku: product.sku,
            barcode: product.barcode,
            modelName: product.modelName,
            brand: product.brand,
            qualityGrade: product.qualityGrade,
            partType: product.partType,
            qty: 1,
            unitPrice: initialMatch.finalUnitPrice,
            landedCost: product.landedCostBdt,
            lineTotal: initialMatch.finalUnitPrice,
            warrantyDays: product.warrantyDays,
            ...(autoBatch ? { batchId: autoBatch.id, batchNo: autoBatch.batchNo } : {}),
            ...(product.baseUnit ? { unitLabel: product.baseUnit, unitFactor: 1 } : {}),
          },
        ];
      });
      setScanToast(
        `Added: ${product.brand} ${product.modelName}${
          initialMatch.appliedRule ? ` · Rule: ${initialMatch.appliedRule.name}` : ''
        }${autoBatch ? ` (Batch ${autoBatch.batchNo})` : ''}`
      );
      setTimeout(() => setScanToast(''), 2500);
    },
    [saleType, selectedDealer?.tier, settings, priceRules, getAvailableQty, selectedBranch, L]
  );

  const addBundleToCart = useCallback(
    (bundle: ProductBundle) => {
      const canBuildInBranch = bundle.components.every((c) => {
        const prod = productMap.get(c.productId);
        if (!prod) return false;
        return getAvailableQty(prod) >= Math.max(1, Math.round(c.qty));
      });
      const maxBuild = canBuildInBranch ? computeBundleMaxQty(bundle, productMap) : 0;
      if (maxBuild <= 0) {
        setScanToast(
          selectedBranch
            ? L(
                `${selectedBranch.name}-এ "${bundle.name}" বান্ডেলের পর্যাপ্ত স্টক নেই।`,
                `Not enough component stock in ${selectedBranch.name} for bundle "${bundle.name}".`,
                `${selectedBranch.name} में बंडल "${bundle.name}" के लिए पर्याप्त स्टॉक नहीं है।`,
                `${selectedBranch.name} میں بنڈل "${bundle.name}" کے لیے کافی اسٹاک موجود نہیں ہے۔`
              )
            : L(
                `"${bundle.name}" বান্ডেলের পর্যাপ্ত কম্পোনেন্ট স্টকে নেই।`,
                `Not enough component stock for bundle "${bundle.name}".`,
                `बंडल "${bundle.name}" के लिए पर्याप्त स्टॉक नहीं है।`,
                `بنڈل "${bundle.name}" کے لیے کافی اسٹاک موجود نہیں ہے۔`
              )
        );
        return;
      }
      const refValueSum = bundle.components.reduce((sum, c) => {
        const p = productMap.get(c.productId);
        const unitRef = p ? (saleType === 'wholesale' ? p.wholesalePrice : p.retailPrice) : 0;
        return sum + Math.max(0, unitRef) * Math.max(1, c.qty);
      }, 0);

      setCart((prev) => {
        const next = [...prev];
        let allocatedSoFar = 0;
        bundle.components.forEach((c, idx) => {
          const prod = productMap.get(c.productId);
          if (!prod) return;
          const compQty = Math.max(1, Math.round(c.qty));
          const availInBranch = getAvailableQty(prod);
          if (availInBranch <= 0) return;
          const isLast = idx === bundle.components.length - 1;
          const unitRef = saleType === 'wholesale' ? prod.wholesalePrice : prod.retailPrice;
          const compLineTarget = isLast
            ? Math.max(0, bundle.bundlePrice - allocatedSoFar)
            : refValueSum > 0
            ? Math.round((bundle.bundlePrice * unitRef * compQty) / refValueSum)
            : Math.round(bundle.bundlePrice / bundle.components.length);
          allocatedSoFar += compLineTarget;
          const unitPrice = Math.max(0, Math.round(compLineTarget / compQty));
          const autoBatch = pickFefoBatch(prod);

          const existingIdx = next.findIndex((x) => x.productId === prod.id);
          if (existingIdx >= 0) {
            const ex = next[existingIdx];
            const nextQty = Math.min(availInBranch, ex.qty + compQty);
            next[existingIdx] = {
              ...ex,
              qty: nextQty,
              lineTotal: nextQty * ex.unitPrice,
              bundleName: bundle.name,
            };
          } else {
            const cappedQty = Math.min(availInBranch, compQty);
            next.push({
              productId: prod.id,
              sku: prod.sku,
              barcode: prod.barcode,
              modelName: prod.modelName,
              brand: prod.brand,
              qualityGrade: prod.qualityGrade,
              partType: prod.partType,
              qty: cappedQty,
              unitPrice,
              landedCost: prod.landedCostBdt,
              lineTotal: unitPrice * cappedQty,
              warrantyDays: prod.warrantyDays,
              bundleName: bundle.name,
              ...(autoBatch ? { batchId: autoBatch.id, batchNo: autoBatch.batchNo } : {}),
            });
          }
        });
        return next;
      });
      setScanToast(
        L(
          `কম্বো কিট যোগ হয়েছে: ${bundle.name} (${formatBdt(bundle.bundlePrice)})`,
          `Added bundle: ${bundle.name} (${formatBdt(bundle.bundlePrice)})`,
          `बंडल जोड़ा गया: ${bundle.name} (${formatBdt(bundle.bundlePrice)})`,
          `بنڈل شامل کیا گیا: ${bundle.name} (${formatBdt(bundle.bundlePrice)})`
        )
      );
      setTimeout(() => setScanToast(''), 2500);
    },
    [productMap, saleType, getAvailableQty, selectedBranch, L]
  );

  const handleBarcodeMatch = useCallback(
    (code: string) => {
      const normalized = code.trim().toLowerCase();
      const match = products.find(
        (p) =>
          p.barcode.toLowerCase() === normalized || p.sku.toLowerCase() === normalized
      );
      if (match) {
        addProductToCart(match);
      } else {
        setSearch(code);
        setScanToast(`No exact barcode match for "${code}" — showing search results`);
      }
    },
    [products, addProductToCart]
  );

  useBarcodeWedge(handleBarcodeMatch, subTab === 'create');

  const handleModeSwitch = (mode: 'wholesale' | 'retail') => {
    setSaleType(mode);
    setRedeemPoints(0);
    setCart((prev) =>
      prev.map((item) => {
        if (item.bundleName) return item;
        const p = products.find((x) => x.id === item.productId);
        if (!p) return item;
        const nextPrice = getTierUnitPrice(
          p,
          mode,
          mode === 'wholesale' ? selectedDealer?.tier : undefined,
          settings
        );
        return { ...item, unitPrice: nextPrice, lineTotal: nextPrice * item.qty };
      })
    );
  };

  const filteredProducts = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return products.slice(0, 30);
    return products
      .filter(
        (p) =>
          p.modelName.toLowerCase().includes(q) ||
          p.sku.toLowerCase().includes(q) ||
          p.barcode.toLowerCase().includes(q) ||
          p.brand.toLowerCase().includes(q) ||
          p.qualityGrade.toLowerCase().includes(q)
      )
      .slice(0, 40);
  }, [products, search]);

  const subtotal = cart.reduce((s, it) => s + it.lineTotal, 0);
  const cleanDiscount = Math.min(subtotal, Math.max(0, discount));
  const spendPerPoint = Math.max(1, Number(settings.loyaltySpendPerPoint) || 100);
  const pointValueBdt = Math.max(0.1, Number(settings.loyaltyPointValueBdt) || 1);
  const loyaltyActive = Boolean(settings.loyaltyEnabled && saleType === 'wholesale' && selectedDealer);
  const availableLoyaltyPoints = loyaltyActive ? Math.max(0, Math.floor(selectedDealer?.loyaltyPoints || 0)) : 0;
  const maxRedeemByBill = Math.floor(Math.max(0, subtotal - cleanDiscount) / pointValueBdt);
  const cleanRedeemPoints = loyaltyActive
    ? Math.min(availableLoyaltyPoints, maxRedeemByBill, Math.max(0, Math.floor(redeemPoints)))
    : 0;
  const loyaltyDiscountAmount = Math.round(cleanRedeemPoints * pointValueBdt);
  const taxableBase = Math.max(0, subtotal - cleanDiscount - loyaltyDiscountAmount);
  const vatPercent =
    applyVat && settings.vatEnabled ? Math.max(0, Number(settings.vatPercent) || 0) : 0;
  const vatAmount = vatPercent > 0 ? Math.round((taxableBase * vatPercent) / 100) : 0;
  const loyaltyPointsEarned = loyaltyActive ? Math.floor(taxableBase / spendPerPoint) : 0;
  const currentBillNet = Math.max(
    0,
    subtotal - cleanDiscount - loyaltyDiscountAmount + vatAmount + (saleType === 'wholesale' ? courierCharge : 0)
  );
  const previousDue = saleType === 'wholesale' && selectedDealer ? selectedDealer.currentDue : 0;
  const baseGrandTotal = currentBillNet + previousDue;
  const baseClosingDue = Math.max(0, baseGrandTotal - paidAmount);
  const installmentAllowed = settings.installmentEnabled !== false;
  const installmentActive = installmentAllowed && enableInstallment && baseClosingDue > 0;
  const instChargePctClean = Math.min(100, Math.max(0, Number(instServiceChargePct) || 0));
  const instFixedFeeClean = Math.max(0, Number(instFixedFeeAmount) || 0);
  const instCalc = useMemo(
    () =>
      installmentActive
        ? computeInstallmentCharge({
            principalDue: baseClosingDue,
            calcMode: instCalcMode,
            ratePct: instChargePctClean,
            fixedFeeAmount: instFixedFeeClean,
            count: instCount,
            frequency: instFrequency,
          })
        : { serviceChargeAmount: 0, totalPayableDue: baseClosingDue, periodicEmi: 0 },
    [installmentActive, baseClosingDue, instCalcMode, instChargePctClean, instFixedFeeClean, instCount, instFrequency]
  );
  const instChargeAmount = instCalc.serviceChargeAmount;
  const grandTotal = baseGrandTotal + instChargeAmount;
  const closingDue = baseClosingDue + instChargeAmount;
  const autoInstallmentRows = useMemo(
    () =>
      installmentActive
        ? buildInstallmentRows({
            totalDue: closingDue,
            count: instCount,
            frequency: instFrequency,
            startDate: instStartDate,
          })
        : [],
    [installmentActive, closingDue, instCount, instFrequency, instStartDate]
  );
  const installmentRows = instCustomRows && instCustomRows.length === autoInstallmentRows.length
    ? instCustomRows
    : autoInstallmentRows;
  const customRowsSum = installmentRows.reduce((s, r) => s + (Number(r.amount) || 0), 0);
  const customRowsDelta = Math.round((closingDue - customRowsSum) * 100) / 100;
  const activeInstallmentCount = useMemo(
    () =>
      sales.filter(
        (s) =>
          s.paymentStatus !== 'returned' &&
          s.paymentStatus !== 'paid' &&
          s.installmentPlan &&
          s.installmentPlan.rows.length > 0
      ).length,
    [sales]
  );
  const overpaymentAmount = Math.max(0, paidAmount - baseGrandTotal);
  const totalLandedCost = cart.reduce((s, it) => s + it.landedCost * it.qty, 0);

  const memoPrefix = (settings.memoPrefix || 'DP').trim() || 'DP';
  const nextMemoNo = `${memoPrefix}-${settings.nextMemoSeq || 1001}`;
  const creditLimitExceeded =
    saleType === 'wholesale' &&
    Boolean(selectedDealer) &&
    (selectedDealer?.creditLimit || 0) > 0 &&
    closingDue > (selectedDealer?.creditLimit || 0);

  const handleCheckout = async (printFormat: PrintFormat, overrideApproved = false) => {
    if (cart.length === 0) return;
    // Period Close Lock guard
    if (activePeriodLock) {
      setCheckoutError(
        L(
          `${activePeriodLock.monthLabel} মাসটি অ্যাকাউন্টিং লক করা আছে। নতুন বিল করতে Admin থেকে মাসটি রি-ওপেন করুন।`,
          `Period ${activePeriodLock.monthLabel} is locked. Ask an Admin to reopen it in Enterprise ERP → Period Lock before posting new memos.`
        )
      );
      return;
    }
    // Margin Guard checks
    const netSaleVal = Math.max(0, subtotal - cleanDiscount - loyaltyDiscountAmount);
    const marginPct = netSaleVal > 0 ? ((netSaleVal - totalLandedCost) / netSaleVal) * 100 : 0;
    const isBelowCost = totalLandedCost > 0 && netSaleVal < totalLandedCost;
    const isBelowMinMargin =
      totalLandedCost > 0 &&
      (settings.minMarginPercent || 0) > 0 &&
      marginPct < (settings.minMarginPercent || 0);

    if (!overrideApproved && !isAdminView) {
      if (isBelowCost && settings.blockBelowCostSale) {
        if (settings.requireAdminPinForLowMargin && settings.adminOverridePinHash) {
          setPinInput('');
          setPinError('');
          setPinModalFormat(printFormat);
          return;
        }
        setCheckoutError(
          L(
            'কেনা দামের নিচে বিক্রয় ব্লক করা আছে (Margin Guard)। Admin অনুমোদন ছাড়া বিল করা যাবে না।',
            'Sale blocked below landed cost by Margin Guard. Admin override required.'
          )
        );
        return;
      }
      if (isBelowMinMargin && settings.requireAdminPinForLowMargin && settings.adminOverridePinHash) {
        setPinInput('');
        setPinError('');
        setPinModalFormat(printFormat);
        return;
      }
    }
    setSubmitting(true);
    setCheckoutError('');
    try {
      const memoNo = nextMemoNo;
      const paymentStatus: SaleMemo['paymentStatus'] =
        closingDue <= 0 ? 'paid' : paidAmount > 0 ? 'partial' : 'due';

      const memoPayload: Omit<SaleMemo, 'id' | 'orgId' | 'createdAt' | 'updatedAt'> = {
        memoNo,
        saleType,
        ...(selectedBranch ? { branchId: selectedBranch.id, branchName: selectedBranch.name } : {}),
        customerId: saleType === 'wholesale' ? selectedDealer?.id || '' : '',
        customerName:
          saleType === 'wholesale' && selectedDealer
            ? selectedDealer.name
            : retailCustomerName || 'Walk-in Customer',
        customerShop:
          saleType === 'wholesale' && selectedDealer ? selectedDealer.shopName : '',
        customerPhone:
          saleType === 'wholesale' && selectedDealer
            ? selectedDealer.phone
            : retailCustomerPhone,
        district:
          saleType === 'wholesale' && selectedDealer ? selectedDealer.district : 'Dhaka Counter',
        courierName: saleType === 'wholesale' ? courierName : 'Shop Pickup',
        courierSlipNo: saleType === 'wholesale' ? courierSlipNo : '',
        cartonCount: saleType === 'wholesale' ? cartonCount : 1,
        courierConditionAmount:
          saleType === 'wholesale' ? courierConditionAmount : 0,
        items: cart,
        subtotal,
        discount: cleanDiscount,
        ...(vatPercent > 0 ? { vatPercent, vatAmount } : {}),
        ...(loyaltyActive
          ? {
              loyaltyPointsEarned,
              loyaltyPointsRedeemed: cleanRedeemPoints,
              loyaltyDiscountAmount,
            }
          : {}),
        courierCharge: saleType === 'wholesale' ? courierCharge : 0,
        previousDue,
        grandTotal,
        paidAmount,
        dueAmount: closingDue,
        totalLandedCost,
        paymentMethod,
        paymentStatus,
        ...(installmentActive && installmentRows.length > 0
          ? {
              installmentPlan: sanitizeInstallmentPlan({
                frequency: instFrequency,
                calcMode: instCalcMode,
                count: instCount,
                startDate: instStartDate,
                serviceChargePct: instCalcMode === 'flat' || instCalcMode === 'reducing' ? instChargePctClean : 0,
                serviceChargeAmount: instChargeAmount,
                fixedFeeAmount: instCalcMode === 'fixed_fee' ? instFixedFeeClean : 0,
                graceDays: Math.max(0, Math.round(Number(instGraceDays) || 0)),
                lateFeeAmount: Math.max(0, Number(instLateFeeAmount) || 0),
                principalDue: baseClosingDue,
                totalPayableDue: closingDue,
                agreementRef: instAgreementRef,
                customerNid: instCustomerNid,
                customerAddress: instCustomerAddress,
                guarantorName: instGuarantorName,
                guarantorPhone: instGuarantorPhone,
                guarantorRelation: instGuarantorRelation,
                guarantorNid: instGuarantorNid,
                rows: installmentRows,
              } satisfies SaleInstallmentPlan),
            }
          : {}),
        notes,
        createdBy: uid,
        createdByName: userName,
      };

      const newId = await commitSaleMemo(
        orgId,
        memoPayload,
        (settings.nextMemoSeq || 1001) + 1,
        products,
        defaultBranch?.id
      );

      const wasOffline = typeof navigator !== 'undefined' && !navigator.onLine;
      setCart([]);
      setDiscount(0);
      setRedeemPoints(0);
      setCourierCharge(0);
      setPaidAmount(0);
      setCourierSlipNo('');
      setCourierConditionAmount(0);
      setNotes('');
      setEnableInstallment(false);
      setInstCalcMode('zero');
      setInstServiceChargePct(0);
      setInstFixedFeeAmount(0);
      setInstLateFeeAmount(0);
      setInstAgreementRef('');
      setInstCustomerNid('');
      setInstCustomerAddress('');
      setInstGuarantorName('');
      setInstGuarantorPhone('');
      setInstGuarantorRelation('');
      setInstGuarantorNid('');
      setInstCustomRows(null);
      setInstShowKyc(false);
      if (wasOffline) {
        setScanToast(
          L(
            `অফলাইন মেমো সেভ হয়েছে (${memoNo}) — নেট এলে অটো সিংক হবে`,
            `Saved offline (${memoNo}) — will auto-sync when online`
          )
        );
        setTimeout(() => setScanToast(''), 4000);
      }
      await onRefresh().catch(() => {});

      onPrintSale(
        {
          id: newId,
          orgId,
          ...memoPayload,
        },
        printFormat,
        false
      );
    } catch (err) {
      setCheckoutError(formatUserError(err, lang));
    } finally {
      setSubmitting(false);
    }
  };

  useEffect(() => {
    handleCheckoutRef.current = (fmt: PrintFormat) => handleCheckout(fmt);
  });

  useEffect(() => {
    if (subTab !== 'create') return;
    const onKeyDown = (e: KeyboardEvent) => {
      const anyModalOpen =
        showCamera || csvImportOpen || Boolean(pinModalFormat) || Boolean(partialReturnSale);

      if (e.key === 'Escape') {
        if (pinModalFormat) {
          e.preventDefault();
          setPinModalFormat(null);
          return;
        }
        if (showCamera) {
          e.preventDefault();
          setShowCamera(false);
          return;
        }
        if (csvImportOpen) {
          e.preventDefault();
          setCsvImportOpen(false);
          return;
        }
        if (partialReturnSale) {
          e.preventDefault();
          setPartialReturnSale(null);
          return;
        }
        if (search.trim()) {
          e.preventDefault();
          setSearch('');
          return;
        }
        return;
      }

      if (anyModalOpen) return;

      if (e.key === 'F2') {
        e.preventDefault();
        searchInputRef.current?.focus();
        searchInputRef.current?.select();
        return;
      }

      if (e.key === 'F4') {
        e.preventDefault();
        if (saleType === 'wholesale') {
          dealerSelectRef.current?.focus();
        } else {
          retailNameRef.current?.focus();
          retailNameRef.current?.select();
        }
        return;
      }

      if (e.key === 'F6') {
        e.preventDefault();
        if (document.activeElement === discountInputRef.current) {
          paidInputRef.current?.focus();
          paidInputRef.current?.select();
        } else {
          discountInputRef.current?.focus();
          discountInputRef.current?.select();
        }
        return;
      }

      if (e.key === 'F8') {
        e.preventDefault();
        if (!submitting && cart.length > 0) {
          void handleCheckoutRef.current('a4');
        }
        return;
      }

      if (e.key === 'F9') {
        e.preventDefault();
        if (!submitting && cart.length > 0) {
          void handleCheckoutRef.current('thermal');
        }
      }
    };

    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [subTab, saleType, submitting, cart.length, showCamera, csvImportOpen, pinModalFormat, partialReturnSale, search]);

  const handleHoldCurrentBill = () => {
    if (cart.length === 0) return;
    const label =
      saleType === 'wholesale' && selectedDealer
        ? selectedDealer.shopName
        : retailCustomerName || 'Walk-in Customer';
    const draft: HeldPosBill = {
      id: `hold_${Date.now()}`,
      label,
      saleType,
      selectedDealerId,
      retailCustomerName,
      retailCustomerPhone,
      courierName,
      discount,
      courierCharge,
      notes,
      cart,
      savedAt: new Date().toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' }),
    };
    setHeldBills((prev) => [draft, ...prev].slice(0, 12));
    setCart([]);
    setDiscount(0);
    setCourierCharge(0);
    setPaidAmount(0);
    setNotes('');
    setScanToast(
      L(
        `বিল হোল্ড করা হয়েছে (${label})`,
        `Bill parked on hold (${label})`,
        `बिल होल्ड पर रखा गया (${label})`,
        `بل ہولڈ کر دیا گیا (${label})`
      )
    );
    setTimeout(() => setScanToast(''), 2500);
  };

  const handleResumeHeldBill = (draft: HeldPosBill) => {
    setSaleType(draft.saleType);
    setSelectedDealerId(draft.selectedDealerId);
    setRetailCustomerName(draft.retailCustomerName);
    setRetailCustomerPhone(draft.retailCustomerPhone);
    setCourierName(draft.courierName);
    setDiscount(draft.discount);
    setCourierCharge(draft.courierCharge);
    setNotes(draft.notes);
    let adjusted = 0;
    const clampedCart = draft.cart
      .map((item) => {
        const p = productMap.get(item.productId);
        if (!p) return item;
        const avail = getAvailableQty(p);
        if (avail < item.qty) adjusted += 1;
        if (avail <= 0) return null;
        const nextQty = Math.min(item.qty, avail);
        return { ...item, qty: nextQty, lineTotal: nextQty * item.unitPrice };
      })
      .filter((x): x is SaleMemoItem => Boolean(x));
    setCart(clampedCart);
    setHeldBills((prev) => prev.filter((x) => x.id !== draft.id));
    if (adjusted > 0 && selectedBranch) {
      setScanToast(
        L(
          `${selectedBranch.name}-এর স্টক অনুযায়ী হোল্ড বিল অ্যাডজাস্ট করা হয়েছে।`,
          `Held bill adjusted to match ${selectedBranch.name} stock.`,
          `${selectedBranch.name} के स्टॉक के अनुसार होल्ड बिल अपडेट किया गया।`,
          `${selectedBranch.name} کے اسٹاک کے مطابق ہولڈ بل اپ ڈیٹ کر دیا گیا۔`
        )
      );
      setTimeout(() => setScanToast(''), 3000);
    }
  };

  const handleOpenQuotation = () => {
    if (cart.length === 0) return;
    const quoteMemo: SaleMemo = {
      id: `qtn_${Date.now()}`,
      orgId,
      memoNo: `QTN-${String(Date.now()).slice(-4)}`,
      saleType,
      ...(selectedBranch ? { branchId: selectedBranch.id, branchName: selectedBranch.name } : {}),
      customerId: saleType === 'wholesale' ? selectedDealer?.id || '' : '',
      customerName:
        saleType === 'wholesale' && selectedDealer
          ? selectedDealer.name
          : retailCustomerName || 'Walk-in Customer',
      customerShop:
        saleType === 'wholesale' && selectedDealer ? selectedDealer.shopName : '',
      customerPhone:
        saleType === 'wholesale' && selectedDealer
          ? selectedDealer.phone
          : retailCustomerPhone,
      district:
        saleType === 'wholesale' && selectedDealer ? selectedDealer.district : 'Dhaka Counter',
      courierName: saleType === 'wholesale' ? courierName : 'Shop Pickup',
      courierSlipNo: '',
      cartonCount: 1,
      courierConditionAmount: 0,
      items: cart,
      subtotal,
      discount,
      courierCharge: saleType === 'wholesale' ? courierCharge : 0,
      previousDue: 0,
      grandTotal: currentBillNet,
      paidAmount: 0,
      dueAmount: 0,
      totalLandedCost,
      paymentMethod: 'Due / Credit',
      paymentStatus: 'due',
      notes: notes || 'Price Quotation / Estimate only',
      createdBy: uid,
      createdByName: userName,
    };
    onPrintSale(quoteMemo, 'a4', true);
  };

  const handleSaveQuotation = async () => {
    if (cart.length === 0) return;
    setSavingQuote(true);
    try {
      const quoteNo = `QTN-${String(Date.now()).slice(-5)}`;
      const validUntil = new Date(Date.now() + 7 * 86400000).toISOString().slice(0, 10);
      await createQuotation({
        orgId,
        quoteNo,
        saleType,
        ...(selectedBranch ? { branchId: selectedBranch.id, branchName: selectedBranch.name } : {}),
        customerId: saleType === 'wholesale' ? selectedDealer?.id || '' : '',
        customerName:
          saleType === 'wholesale' && selectedDealer
            ? selectedDealer.name
            : retailCustomerName || 'Walk-in Customer',
        customerShop:
          saleType === 'wholesale' && selectedDealer ? selectedDealer.shopName : '',
        customerPhone:
          saleType === 'wholesale' && selectedDealer
            ? selectedDealer.phone
            : retailCustomerPhone,
        district:
          saleType === 'wholesale' && selectedDealer ? selectedDealer.district : 'Dhaka Counter',
        items: cart,
        subtotal,
        discount,
        courierCharge: saleType === 'wholesale' ? courierCharge : 0,
        grandTotal: currentBillNet,
        validUntil,
        status: 'draft',
        notes: notes || 'Price Quotation / Estimate',
        createdBy: uid,
        createdByName: userName,
      });
      await onRefresh();
      setSubTab('quotations');
      setScanToast(
        L(
          `কোটেশন ${quoteNo} সংরক্ষণ হয়েছে!`,
          `Quotation ${quoteNo} saved!`,
          `कोटेशन ${quoteNo} सहेजा गया!`,
          `کوٹیشن ${quoteNo} محفوظ ہو گیا!`
        )
      );
      window.setTimeout(() => setScanToast(''), 2500);
    } finally {
      setSavingQuote(false);
    }
  };

  const filteredHistory = useMemo(() => {
    const q = historySearch.trim().toLowerCase();
    return sales.filter((s) => {
      if (historyFilter === 'wholesale' && s.saleType !== 'wholesale') return false;
      if (historyFilter === 'retail' && s.saleType !== 'retail') return false;
      if (historyFilter === 'due' && (s.paymentStatus === 'returned' || s.dueAmount <= 0)) {
        return false;
      }
      if (
        historyFilter === 'cod' &&
        (s.paymentStatus === 'returned' ||
          (s.courierConditionAmount || 0) <= 0 ||
          s.dueAmount <= 0 ||
          s.codStatus === 'received' ||
          s.codStatus === 'partial_received')
      ) {
        return false;
      }
      if (historyFilter === 'returned' && s.paymentStatus !== 'returned') return false;
      if (!q) return true;
      return (
        s.memoNo.toLowerCase().includes(q) ||
        s.customerName.toLowerCase().includes(q) ||
        (s.customerShop || '').toLowerCase().includes(q) ||
        (s.district || '').toLowerCase().includes(q) ||
        (s.branchName || '').toLowerCase().includes(q) ||
        (s.courierSlipNo || '').toLowerCase().includes(q)
      );
    });
  }, [sales, historySearch, historyFilter]);

  return (
    <div className="space-y-4">
      {/* Sub-navigation tabs */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-1 p-1 bg-slate-200/70 dark:bg-slate-900 rounded-lg border border-slate-200 dark:border-slate-800">
          <button
            type="button"
            onClick={() => setSubTab('create')}
            className={`inline-flex items-center gap-1.5 px-3.5 py-1.5 text-xs font-semibold rounded-md transition-colors ${
              subTab === 'create'
                ? 'bg-white dark:bg-slate-800 text-slate-900 dark:text-white shadow-xs'
                : 'text-slate-600 dark:text-slate-400'
            }`}
          >
            <ShoppingCart className="w-3.5 h-3.5" />
            {L('নতুন মেমো / POS বিলিং', 'New POS / Wholesale Memo', 'नया मेमो / POS बिलिंग', 'نیا میمو / POS بلنگ')}
          </button>
          <button
            type="button"
            onClick={() => setSubTab('quotations')}
            className={`inline-flex items-center gap-1.5 px-3.5 py-1.5 text-xs font-semibold rounded-md transition-colors ${
              subTab === 'quotations'
                ? 'bg-white dark:bg-slate-800 text-slate-900 dark:text-white shadow-xs'
                : 'text-slate-600 dark:text-slate-400'
            }`}
          >
            <ClipboardList className="w-3.5 h-3.5" />
            {L(
              `কোটেশন / চালান (${quotations.length})`,
              `Quotations (${quotations.length})`,
              `कोटेशन (${quotations.length})`,
              `کوٹیشن (${quotations.length})`
            )}
          </button>
          <button
            type="button"
            onClick={() => setSubTab('history')}
            className={`inline-flex items-center gap-1.5 px-3.5 py-1.5 text-xs font-semibold rounded-md transition-colors ${
              subTab === 'history'
                ? 'bg-white dark:bg-slate-800 text-slate-900 dark:text-white shadow-xs'
                : 'text-slate-600 dark:text-slate-400'
            }`}
          >
            <History className="w-3.5 h-3.5" />
            {L(
              `মেমো আর্কাইভ (${sales.length})`,
              `Memo Archive (${sales.length})`,
              `मेमो रिकॉर्ड (${sales.length})`,
              `میمو ریکارڈ (${sales.length})`
            )}
          </button>
          <button
            type="button"
            onClick={() => setSubTab('returns')}
            className={`inline-flex items-center gap-1.5 px-3.5 py-1.5 text-xs font-semibold rounded-md transition-colors ${
              subTab === 'returns'
                ? 'bg-white dark:bg-slate-800 text-slate-900 dark:text-white shadow-xs'
                : 'text-slate-600 dark:text-slate-400'
            }`}
          >
            <RotateCcw className="w-3.5 h-3.5" />
            {L(
              `রিটার্ন / ক্রেডিট নোট (${saleReturns.length})`,
              `Returns / CN (${saleReturns.length})`,
              `रिटर्न / CN (${saleReturns.length})`,
              `ریٹرن / CN (${saleReturns.length})`
            )}
          </button>
          {(installmentAllowed || activeInstallmentCount > 0) && (
            <button
              type="button"
              onClick={() => setSubTab('installments')}
              className={`inline-flex items-center gap-1.5 px-3.5 py-1.5 text-xs font-semibold rounded-md transition-colors ${
                subTab === 'installments'
                  ? 'bg-white dark:bg-slate-800 text-slate-900 dark:text-white shadow-xs'
                  : 'text-slate-600 dark:text-slate-400'
              }`}
            >
              <CalendarClock className="w-3.5 h-3.5" />
              {L(
                `কিস্তি (${activeInstallmentCount})`,
                `Installments (${activeInstallmentCount})`
              )}
            </button>
          )}
        </div>

        {subTab === 'create' && (
          <div className="flex flex-wrap items-center gap-2">
            {(branches.length > 0 || isBranchLocked) && (
              isBranchLocked && selectedBranch ? (
                <div
                  className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg bg-blue-50 dark:bg-blue-950/40 border border-blue-200 dark:border-blue-800 text-xs font-semibold text-blue-800 dark:text-blue-200"
                  title={L(
                    'আপনার অ্যাকাউন্ট এই ব্রাঞ্চে নির্ধারিত — অন্য ব্রাঞ্চের স্টক বিক্রি করা যাবে না।',
                    'Your account is locked to this branch for POS selling.',
                    'आपका खाता इस शाखा के लिए लॉक है।',
                    'آپ کا اکاؤنٹ اس برانچ کے لیے لاک ہے۔'
                  )}
                >
                  <Building2 className="w-3.5 h-3.5 shrink-0" />
                  <span className="truncate max-w-[180px]">{selectedBranch.name}</span>
                  <Lock className="w-3 h-3 opacity-80 shrink-0" />
                </div>
              ) : (
                <div className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-xs">
                  <Building2 className="w-3.5 h-3.5 text-blue-600 shrink-0" />
                  <select
                    aria-label={L('ব্রাঞ্চ নির্বাচন করুন', 'Select branch', 'शाखा चुनें', 'برانچ منتخب کریں')}
                    value={selectedBranch?.id || ''}
                    onChange={(e) => {
                      const nextId = e.target.value;
                      const nextBranch = branches.find((b) => b.id === nextId) || null;
                      setSelectedBranchId(nextId);
                      try {
                        localStorage.setItem(branchStorageKey, nextId);
                      } catch {
                        // ignore storage errors
                      }
                      if (cart.length > 0 && nextBranch) {
                        let adjusted = 0;
                        setCart((prev) =>
                          prev
                            .map((item) => {
                              const p = productMap.get(item.productId);
                              if (!p) return item;
                              const avail =
                                p.branchStocks && Object.keys(p.branchStocks).length > 0
                                  ? Math.max(0, p.branchStocks[nextBranch.id] || 0)
                                  : defaultBranch && defaultBranch.id === nextBranch.id
                                  ? Math.max(0, p.stockQty || 0)
                                  : 0;
                              if (avail < item.qty) adjusted += 1;
                              if (avail <= 0) return null;
                              const clamped = Math.min(item.qty, avail);
                              return { ...item, qty: clamped, lineTotal: clamped * item.unitPrice };
                            })
                            .filter((x): x is SaleMemoItem => Boolean(x))
                        );
                        if (adjusted > 0) {
                          setScanToast(
                            L(
                              `${nextBranch.name}-এর স্টক অনুযায়ী কার্ট আপডেট করা হয়েছে।`,
                              `Cart adjusted to match ${nextBranch.name} stock.`,
                              `${nextBranch.name} के स्टॉक के अनुसार कार्ट अपडेट किया गया।`,
                              `${nextBranch.name} کے اسٹاک کے مطابق کارٹ اپ ڈیٹ کر دیا گیا۔`
                            )
                          );
                          setTimeout(() => setScanToast(''), 3000);
                        }
                      }
                    }}
                    className="bg-transparent font-semibold text-slate-900 dark:text-white focus:outline-none max-w-[200px]"
                  >
                    {branches.map((b) => (
                      <option key={b.id} value={b.id} className="text-slate-900 bg-white">
                        {b.name} ({b.branchType})
                      </option>
                    ))}
                  </select>
                </div>
              )
            )}

            <div className="flex items-center gap-1 p-1 bg-slate-200/70 dark:bg-slate-900 rounded-lg border border-slate-200 dark:border-slate-800">
              <button
                type="button"
                onClick={() => handleModeSwitch('wholesale')}
                className={`px-3.5 py-1.5 text-xs font-semibold rounded-md transition-colors ${
                  saleType === 'wholesale'
                    ? 'bg-blue-600 text-white'
                    : 'text-slate-600 dark:text-slate-300'
                }`}
              >
                {t.wholesaleLabel}
              </button>
              <button
                type="button"
                onClick={() => handleModeSwitch('retail')}
                className={`px-3.5 py-1.5 text-xs font-semibold rounded-md transition-colors ${
                  saleType === 'retail'
                    ? 'bg-emerald-600 text-white'
                    : 'text-slate-600 dark:text-slate-300'
                }`}
              >
                {t.retailLabel}
              </button>
            </div>
          </div>
        )}
      </div>

      {subTab === 'create' ? (
        <div className="space-y-3">
          {/* Desktop-only POS shortcut strip */}
          <div className="hidden xl:flex flex-wrap items-center justify-between gap-2 px-3 py-1.5 rounded-lg bg-slate-100/90 dark:bg-slate-900/80 border border-slate-200 dark:border-slate-800 text-[11px] text-slate-600 dark:text-slate-400">
            <div className="flex flex-wrap items-center gap-x-4 gap-y-1">
              <span className="inline-flex items-center gap-1">
                <kbd className="px-1.5 py-0.5 font-mono text-[10px] font-semibold bg-white dark:bg-slate-800 border border-slate-300 dark:border-slate-700 rounded shadow-xs text-slate-700 dark:text-slate-200">F2</kbd>
                <span>{L('পণ্য সার্চ', 'Search SKU', 'उत्पाद खोज', 'پروڈکٹ تلاش')}</span>
              </span>
              <span className="inline-flex items-center gap-1">
                <kbd className="px-1.5 py-0.5 font-mono text-[10px] font-semibold bg-white dark:bg-slate-800 border border-slate-300 dark:border-slate-700 rounded shadow-xs text-slate-700 dark:text-slate-200">F4</kbd>
                <span>{L('ডিলার / ক্রেতা', 'Party', 'डीलर / ग्राहक', 'ڈیلر / گاہک')}</span>
              </span>
              <span className="inline-flex items-center gap-1">
                <kbd className="px-1.5 py-0.5 font-mono text-[10px] font-semibold bg-white dark:bg-slate-800 border border-slate-300 dark:border-slate-700 rounded shadow-xs text-slate-700 dark:text-slate-200">F6</kbd>
                <span>{L('ডিসকাউন্ট / জমা', 'Discount / Paid', 'छूट / जमा', 'رعایت / ادائیگی')}</span>
              </span>
              <span className="inline-flex items-center gap-1">
                <kbd className="px-1.5 py-0.5 font-mono text-[10px] font-semibold bg-white dark:bg-slate-800 border border-slate-300 dark:border-slate-700 rounded shadow-xs text-blue-700 dark:text-blue-300">F8</kbd>
                <span>{L('সেভ ও A4 মেমো', 'Save & A4', 'सेव व A4', 'محفوظ اور A4')}</span>
              </span>
              <span className="inline-flex items-center gap-1">
                <kbd className="px-1.5 py-0.5 font-mono text-[10px] font-semibold bg-white dark:bg-slate-800 border border-slate-300 dark:border-slate-700 rounded shadow-xs text-slate-800 dark:text-slate-200">F9</kbd>
                <span>{L('সেভ ও থার্মাল', 'Save & Thermal', 'सेव व थर्मल', 'محفوظ اور تھرمل')}</span>
              </span>
              <span className="inline-flex items-center gap-1">
                <kbd className="px-1.5 py-0.5 font-mono text-[10px] font-semibold bg-white dark:bg-slate-800 border border-slate-300 dark:border-slate-700 rounded shadow-xs text-slate-700 dark:text-slate-200">Esc</kbd>
                <span>{L('বন্ধ / ক্লিয়ার', 'Close / Clear', 'बंद / साफ', 'بند / صاف')}</span>
              </span>
            </div>
            <span className="text-[10px] font-medium text-slate-400 dark:text-slate-500">
              {L('PC কীবোর্ড শর্টকাট সক্রিয়', 'PC Shortcuts Active', 'PC शॉर्टकट सक्रिय', 'PC شارٹ کٹ فعال')}
            </span>
          </div>
          <div className="grid grid-cols-1 xl:grid-cols-12 gap-5 items-start">
          {/* Left: Scanner + Quick Catalog */}
          <div className="xl:col-span-6 space-y-3">
            <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-3 space-y-2.5">
              <div className="relative">
                <ScanLine className="w-4 h-4 text-blue-600 absolute start-3 top-1/2 -translate-y-1/2" />
                <input
                  ref={searchInputRef}
                  type="text"
                  data-barcode-input="true"
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter' && search.trim()) {
                      e.preventDefault();
                      handleBarcodeMatch(search);
                    }
                  }}
                  placeholder={t.scanPlaceholder}
                  className="w-full ps-9 pe-24 py-2.5 text-sm bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-700 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500"
                />
                <button
                  type="button"
                  onClick={() => setShowCamera(true)}
                  className="absolute end-1.5 top-1/2 -translate-y-1/2 inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium bg-slate-900 dark:bg-slate-800 text-white rounded-md"
                >
                  <Camera className="w-3.5 h-3.5" />
                  {t.cameraScan}
                </button>
              </div>
              {scanToast && (
                <div className="flex items-center gap-1.5 text-xs text-blue-600 dark:text-blue-400 font-medium">
                  <CheckCircle2 className="w-3.5 h-3.5" />
                  <span>{scanToast}</span>
                </div>
              )}
            </div>

            {bundles.length > 0 && (
              <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-3 space-y-2">
                <div className="flex items-center gap-1.5 text-[11px] font-semibold text-slate-600 dark:text-slate-300">
                  <Layers className="w-3.5 h-3.5 text-blue-600" />
                  <span>{L('কম্বো / বান্ডেল কিট (১ ক্লিকে যোগ করুন)', 'Combo / Bundle Kits', 'कॉम्बो / बंडल किट', 'کومبو / بنڈل کٹس')}</span>
                </div>
                <div className="flex flex-wrap gap-1.5">
                  {bundles.map((b) => {
                    const maxBuild = computeBundleMaxQty(b, productMap);
                    return (
                      <button
                        key={b.id}
                        type="button"
                        disabled={maxBuild <= 0}
                        onClick={() => addBundleToCart(b)}
                        className="px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 hover:border-blue-400 hover:bg-blue-50/50 dark:hover:bg-blue-950/30 disabled:opacity-45 text-left transition-colors"
                      >
                        <div className="text-[11px] font-semibold text-slate-900 dark:text-white leading-tight">
                          {b.name}
                        </div>
                        <div className="text-[10px] font-mono text-slate-500">
                          {formatBdt(b.bundlePrice)} · Max {maxBuild}
                        </div>
                      </button>
                    );
                  })}
                </div>
              </div>
            )}

            <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden">
              <div className="px-4 py-2.5 border-b border-slate-200 dark:border-slate-800 text-xs font-semibold text-slate-500 flex justify-between">
                <span>Touch &amp; Display Catalog</span>
                <span>Click item to add</span>
              </div>
              <div className="divide-y divide-slate-100 dark:divide-slate-800 max-h-[540px] overflow-y-auto">
                {filteredProducts.map((p) => {
                  const activePrice = getTierUnitPrice(
                    p,
                    saleType,
                    saleType === 'wholesale' ? selectedDealer?.tier : undefined,
                    settings
                  );
                  const availQty = getAvailableQty(p);
                  return (
                    <button
                      key={p.id}
                      type="button"
                      disabled={availQty <= 0}
                      onClick={() => addProductToCart(p)}
                      className="w-full px-4 py-2.5 text-left hover:bg-slate-50 dark:hover:bg-slate-800/50 disabled:opacity-45 flex items-center justify-between gap-3 transition-colors"
                    >
                      <div className="min-w-0">
                        <div className="text-xs font-semibold text-slate-900 dark:text-white truncate">
                          {p.brand} {p.modelName}
                        </div>
                        <div className="text-[11px] text-slate-500 font-mono">
                          {p.sku} · {p.qualityGrade} · Rack {p.rackLocation || 'Main'}
                        </div>
                      </div>
                      <div className="text-right font-mono tabular-nums shrink-0">
                        <div className="text-xs font-bold text-slate-900 dark:text-white">
                          {formatBdt(activePrice)}
                        </div>
                        <div
                          className={`text-[11px] ${
                            availQty <= p.reorderLevel
                              ? 'text-amber-600'
                              : 'text-emerald-600'
                          }`}
                        >
                          {selectedBranch ? `Branch: ${availQty}` : `Stock: ${availQty}`}
                        </div>
                        {selectedBranch && (
                          <div className="text-[10px] text-slate-500 dark:text-slate-400">
                            Total: {p.stockQty}
                          </div>
                        )}
                      </div>
                    </button>
                  );
                })}
                {filteredProducts.length === 0 && (
                  <div className="p-8 text-center text-xs text-slate-500">{t.noData}</div>
                )}
              </div>
            </div>
          </div>

          {/* Right: Active Memo Builder */}
          <div className="xl:col-span-6 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-4 space-y-4">
            <div className="flex items-center justify-between border-b border-slate-200 dark:border-slate-800 pb-3">
              <div>
                <h3 className="text-sm font-bold text-slate-900 dark:text-white">
                  {saleType === 'wholesale' ? 'District Wholesale Memo' : 'Retail Counter POS'}
                </h3>
                <p className="text-[11px] font-mono text-slate-500">
                  Next Memo: {nextMemoNo}
                  {selectedBranch ? ` · ${selectedBranch.name}` : ''}
                </p>
              </div>
              <div className="flex items-center gap-2">
                {cart.length > 0 && (
                  <>
                    <button
                      type="button"
                      onClick={handleHoldCurrentBill}
                      className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-medium bg-amber-50 dark:bg-amber-950/40 text-amber-700 dark:text-amber-300 border border-amber-200 dark:border-amber-800 rounded-md"
                    >
                      <Bookmark className="w-3 h-3" />
                      {L('হোল্ড বিল', 'Hold Bill', 'बिल होल्ड', 'بل ہولڈ')}
                    </button>
                    <button
                      type="button"
                      onClick={() => setCart([])}
                      className="text-xs text-red-600 hover:underline"
                    >
                      {L('কার্ট খালি', 'Clear Cart', 'कार्ट खाली करें', 'کارٹ صاف کریں')}
                    </button>
                  </>
                )}
              </div>
            </div>

            {heldBills.length > 0 && (
              <div className="bg-amber-50/70 dark:bg-amber-950/20 border border-amber-200 dark:border-amber-900 rounded-lg p-2.5 space-y-1.5">
                <div className="text-[11px] font-semibold text-amber-800 dark:text-amber-300 flex items-center gap-1.5">
                  <Bookmark className="w-3.5 h-3.5" />
                  <span>
                    {L(
                      `হোল্ড করা ড্রাফট বিল (${heldBills.length})`,
                      `Held Draft Bills (${heldBills.length})`,
                      `होल्ड किए गए बिल (${heldBills.length})`,
                      `ہولڈ کیے گئے بل (${heldBills.length})`
                    )}
                  </span>
                </div>
                <div className="flex flex-wrap gap-1.5">
                  {heldBills.map((hb) => (
                    <div
                      key={hb.id}
                      className="inline-flex items-center gap-1.5 px-2 py-1 rounded bg-white dark:bg-slate-900 border border-amber-200 dark:border-amber-800 text-[11px]"
                    >
                      <button
                        type="button"
                        onClick={() => handleResumeHeldBill(hb)}
                        className="font-semibold text-blue-600 hover:underline"
                      >
                        {hb.label} ({hb.cart.length} · {hb.savedAt})
                      </button>
                      <button
                        type="button"
                        onClick={() =>
                          setHeldBills((prev) => prev.filter((x) => x.id !== hb.id))
                        }
                        className="text-slate-400 hover:text-red-500"
                        title="Discard draft"
                      >
                        ×
                      </button>
                    </div>
                  ))}
                </div>
              </div>
            )}

            {/* Customer / Dealer & Courier Info */}
            {saleType === 'wholesale' ? (
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
                <div className="sm:col-span-2">
                  <label className="flex items-center justify-between font-medium mb-1">
                    <span>District Dealer / Party *</span>
                    <kbd className="hidden xl:inline-flex px-1 py-0.5 font-mono text-[9px] bg-slate-100 dark:bg-slate-800 border border-slate-300 dark:border-slate-700 rounded text-slate-500 dark:text-slate-400">F4</kbd>
                  </label>
                  <select
                    ref={dealerSelectRef}
                    value={selectedDealerId}
                    onChange={(e) => handleSelectDealer(e.target.value)}
                    className="w-full px-3 py-2 border border-slate-200 dark:border-slate-700 rounded-lg bg-slate-50 dark:bg-slate-950"
                  >
                    <option value="">-- Select Registered District Dealer --</option>
                    {dealers.map((d) => (
                      <option key={d.id} value={d.id}>
                        {d.district} — {d.shopName} ({d.name}) · Due: {formatBdt(d.currentDue)}
                      </option>
                    ))}
                  </select>
                  {selectedDealer && (
                    <div className="flex flex-wrap items-center gap-3 mt-1 text-[11px] text-slate-500">
                      <span>Tier: <strong className="text-slate-700 dark:text-slate-300">{selectedDealer.tier}</strong></span>
                      {selectedDealer.tier === 'Sub-Dealer' && (settings.subDealerDiscountPct || 0) !== 0 && (
                        <span className="text-blue-600 font-mono">
                          Auto {settings.subDealerDiscountPct! > 0 ? `-${settings.subDealerDiscountPct}%` : `+${Math.abs(settings.subDealerDiscountPct!)}%`}
                        </span>
                      )}
                      {selectedDealer.tier === 'Technician' && (settings.technicianDiscountPct || 0) !== 0 && (
                        <span className="text-blue-600 font-mono">
                          Auto {settings.technicianDiscountPct! > 0 ? `-${settings.technicianDiscountPct}%` : `+${Math.abs(settings.technicianDiscountPct!)}%`}
                        </span>
                      )}
                      {settings.loyaltyEnabled && (
                        <span className="inline-flex items-center gap-1 text-emerald-600 dark:text-emerald-400 font-mono font-semibold">
                          <Gift className="w-3 h-3" />
                          {availableLoyaltyPoints} pts
                        </span>
                      )}
                    </div>
                  )}
                  <p className="mt-1 text-[10px] text-slate-500 dark:text-slate-400 leading-snug">
                    {L('আবশ্যক: পাইকারি বিল ও বকেয়া রাখার জন্য নিবন্ধিত ডিলার বাছুন।', 'Required for wholesale billing & due tracking.')}
                  </p>
                </div>
                <div>
                  <label className="block font-medium mb-1">Courier / Transport</label>
                  <select
                    value={courierName}
                    onChange={(e) => setCourierName(e.target.value)}
                    className="w-full px-3 py-2 border border-slate-200 dark:border-slate-700 rounded-lg bg-slate-50 dark:bg-slate-950"
                  >
                    {availableCouriers.map((c) => (
                      <option key={c} value={c}>
                        {c}
                      </option>
                    ))}
                  </select>
                  <p className="mt-1 text-[10px] text-slate-500 dark:text-slate-400 leading-snug">
                    {L('ঐচ্ছিক: যে কুরিয়ারে পার্সেল যাবে।', 'Optional courier/transport service.')}
                  </p>
                </div>
                <div className="grid grid-cols-2 gap-2">
                  <div>
                    <label className="block font-medium mb-1">CN / Booking No</label>
                    <input
                      value={courierSlipNo}
                      onChange={(e) => setCourierSlipNo(e.target.value)}
                      placeholder="SBC-1234"
                      className="w-full px-2.5 py-2 font-mono border border-slate-200 dark:border-slate-700 rounded-lg bg-slate-50 dark:bg-slate-950"
                    />
                    <p className="mt-1 text-[10px] text-slate-500 dark:text-slate-400 leading-snug">
                      {L('ঐচ্ছিক: বুকিং/স্লিপ নম্বর।', 'Optional CN/slip number.')}
                    </p>
                  </div>
                  <div>
                    <label className="block font-medium mb-1">Cartons</label>
                    <input
                      type="number"
                      min={1}
                      value={cartonCount}
                      onChange={(e) => setCartonCount(Number(e.target.value) || 1)}
                      className="w-full px-2.5 py-2 font-mono border border-slate-200 dark:border-slate-700 rounded-lg bg-slate-50 dark:bg-slate-950"
                    />
                    <p className="mt-1 text-[10px] text-slate-500 dark:text-slate-400 leading-snug">
                      {L('মোট কার্টন সংখ্যা।', 'Total cartons/parcels.')}
                    </p>
                  </div>
                </div>
              </div>
            ) : (
              <div className="grid grid-cols-2 gap-3 text-xs">
                <div>
                  <label className="flex items-center justify-between font-medium mb-1">
                    <span>Customer Name</span>
                    <kbd className="hidden xl:inline-flex px-1 py-0.5 font-mono text-[9px] bg-slate-100 dark:bg-slate-800 border border-slate-300 dark:border-slate-700 rounded text-slate-500 dark:text-slate-400">F4</kbd>
                  </label>
                  <input
                    ref={retailNameRef}
                    value={retailCustomerName}
                    onChange={(e) => setRetailCustomerName(e.target.value)}
                    className="w-full px-3 py-2 border border-slate-200 dark:border-slate-700 rounded-lg bg-slate-50 dark:bg-slate-950"
                  />
                  <p className="mt-1 text-[10px] text-slate-500 dark:text-slate-400 leading-snug">
                    {L('ঐচ্ছিক: মেমোতে ছাপার জন্য ক্রেতার নাম।', 'Optional customer name for memo.')}
                  </p>
                </div>
                <div>
                  <label className="block font-medium mb-1">Mobile Number</label>
                  <input
                    value={retailCustomerPhone}
                    onChange={(e) => setRetailCustomerPhone(e.target.value)}
                    placeholder={countryPreset.phonePlaceholder}
                    className="w-full px-3 py-2 font-mono border border-slate-200 dark:border-slate-700 rounded-lg bg-slate-50 dark:bg-slate-950"
                  />
                  <p className="mt-1 text-[10px] text-slate-500 dark:text-slate-400 leading-snug">
                    {L('ঐচ্ছিক: হোয়াটসঅ্যাপ মেমো পাঠাতে লাগে।', 'Optional phone for WhatsApp memo.')}
                  </p>
                </div>
              </div>
            )}

            {/* Cart Items */}
            <div className="border border-slate-200 dark:border-slate-800 rounded-lg divide-y divide-slate-100 dark:divide-slate-800 max-h-64 overflow-y-auto">
              {cart.map((item) => {
                const prod = products.find((p) => p.id === item.productId);
                const belowMin =
                  prod?.dealerMinPrice && item.unitPrice < prod.dealerMinPrice;
                return (
                  <div key={item.productId} className="p-2.5 text-xs space-y-1.5">
                    <div className="flex items-start justify-between gap-2">
                      <div>
                        <div className="font-semibold text-slate-900 dark:text-white flex flex-wrap items-center gap-1.5">
                          <span>{item.brand} {item.modelName}</span>
                          {item.bundleName && (
                            <span className="text-[10px] font-mono text-blue-600 dark:text-blue-400">
                              [Kit: {item.bundleName}]
                            </span>
                          )}
                        </div>
                        <div className="text-[11px] text-slate-500 font-mono flex flex-wrap items-center gap-2">
                          <span>{item.qualityGrade} · Warranty {item.warrantyDays}d</span>
                          {item.batchNo && (
                            <span className="text-emerald-700 dark:text-emerald-400">
                              Batch: {item.batchNo}
                            </span>
                          )}
                          {prod?.purchaseUnit && (prod.unitConversionFactor || 0) > 1 && (
                            <button
                              type="button"
                              onClick={() => {
                                const factor = Math.max(1, Math.round(prod.unitConversionFactor || 1));
                                setCart((prev) =>
                                  prev.map((x) => {
                                    if (x.productId !== item.productId) return x;
                                    const isBulk = (x.unitFactor || 1) > 1;
                                    return {
                                      ...x,
                                      unitLabel: isBulk ? prod.baseUnit || 'pcs' : prod.purchaseUnit,
                                      unitFactor: isBulk ? 1 : factor,
                                    };
                                  })
                                );
                              }}
                              className="px-1.5 py-0.5 rounded border border-slate-300 dark:border-slate-700 text-slate-600 dark:text-slate-300 text-[10px]"
                            >
                              Step: {(item.unitFactor || 1) > 1 ? `${prod.purchaseUnit} (×${prod.unitConversionFactor})` : prod.baseUnit || 'pcs'}
                            </button>
                          )}
                        </div>
                      </div>
                      <button
                        type="button"
                        onClick={() =>
                          setCart((prev) =>
                            prev.filter((x) => x.productId !== item.productId)
                          )
                        }
                        className="text-red-500 p-1 hover:bg-red-50 dark:hover:bg-red-950/30 rounded"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>

                    <div className="flex items-center justify-between gap-2">
                      <div className="flex items-center gap-1">
                        <button
                          type="button"
                          onClick={() =>
                            setCart((prev) =>
                              prev.map((x) => {
                                const step = Math.max(1, x.unitFactor || 1);
                                if (x.productId !== item.productId || x.qty <= step) return x;
                                const nextQty = x.qty - step;
                                return { ...x, qty: nextQty, lineTotal: nextQty * x.unitPrice };
                              })
                            )
                          }
                          className="p-1 border border-slate-200 dark:border-slate-700 rounded"
                        >
                          <Minus className="w-3 h-3" />
                        </button>
                        <input
                          type="number"
                          min={1}
                          max={prod ? getAvailableQty(prod) : 999}
                          value={item.qty}
                          onChange={(e) => {
                            const maxStock = prod ? getAvailableQty(prod) : 999;
                            const next = Math.max(
                              1,
                              Math.min(maxStock, Number(e.target.value) || 1)
                            );
                            setCart((prev) =>
                              prev.map((x) =>
                                x.productId === item.productId
                                  ? { ...x, qty: next, lineTotal: next * x.unitPrice }
                                  : x
                              )
                            );
                          }}
                          className="w-12 text-center py-0.5 font-mono border border-slate-200 dark:border-slate-700 rounded bg-slate-50 dark:bg-slate-950"
                        />
                        <button
                          type="button"
                          onClick={() =>
                            setCart((prev) =>
                              prev.map((x) => {
                                const step = Math.max(1, x.unitFactor || 1);
                                const maxQty = prod ? getAvailableQty(prod) : 999;
                                if (x.productId !== item.productId || x.qty >= maxQty) return x;
                                const nextQty = Math.min(maxQty, x.qty + step);
                                return { ...x, qty: nextQty, lineTotal: nextQty * x.unitPrice };
                              })
                            )
                          }
                          className="p-1 border border-slate-200 dark:border-slate-700 rounded"
                        >
                          <Plus className="w-3 h-3" />
                        </button>
                      </div>

                      <div className="flex items-center gap-2 font-mono tabular-nums">
                        <input
                          type="number"
                          min={0}
                          value={item.unitPrice}
                          onChange={(e) => {
                            const rate = Math.max(0, Number(e.target.value) || 0);
                            setCart((prev) =>
                              prev.map((x) =>
                                x.productId === item.productId
                                  ? { ...x, unitPrice: rate, lineTotal: rate * x.qty }
                                  : x
                              )
                            );
                          }}
                          className="w-20 text-right px-2 py-0.5 border border-slate-200 dark:border-slate-700 rounded bg-slate-50 dark:bg-slate-950"
                        />
                        <span className="w-20 text-right font-bold">
                          {formatBdt(item.lineTotal)}
                        </span>
                      </div>
                    </div>

                    <div className="flex flex-wrap items-center gap-2">
                      {prod?.availableSerials && prod.availableSerials.length > 0 && (
                        <select
                          value=""
                          onChange={(e) => {
                            const picked = e.target.value;
                            if (!picked) return;
                            setCart((prev) =>
                              prev.map((x) => {
                                if (x.productId !== item.productId) return x;
                                const existingList = (x.serialNo || '')
                                  .split(',')
                                  .map((s) => s.trim())
                                  .filter(Boolean);
                                if (existingList.includes(picked)) return x;
                                const merged = [...existingList, picked].join(', ').slice(0, 64);
                                return { ...x, serialNo: merged };
                              })
                            );
                          }}
                          className="px-2 py-1 text-[11px] font-mono rounded bg-white dark:bg-slate-900 border border-blue-300 dark:border-blue-800 max-w-[165px]"
                        >
                          <option value="">
                            {L(
                              `স্টক IMEI বাছুন (${prod.availableSerials.length})`,
                              `Pick IMEI (${prod.availableSerials.length})`,
                              `IMEI चुनें (${prod.availableSerials.length})`,
                              `IMEI منتخب کریں (${prod.availableSerials.length})`
                            )}
                          </option>
                          {prod.availableSerials.map((sn) => (
                            <option key={sn} value={sn}>
                              {sn}
                            </option>
                          ))}
                        </select>
                      )}
                      <input
                        type="text"
                        value={item.serialNo || ''}
                        onChange={(e) => {
                          const val = e.target.value.slice(0, 64);
                          setCart((prev) =>
                            prev.map((x) =>
                              x.productId === item.productId ? { ...x, serialNo: val } : x
                            )
                          );
                        }}
                        placeholder={
                          prod?.trackSerial
                            ? L(
                                'IMEI / সিরিয়াল নং লিখুন (প্রস্তাবিত)...',
                                'Enter IMEI / Serial # (recommended)...',
                                'IMEI / सीरियल नं. दर्ज करें (सुझाया गया)...',
                                'IMEI / سیریل نمبر درج کریں (تجویز کردہ)...'
                              )
                            : L(
                                'IMEI / সিরিয়াল নং (ঐচ্ছিক)',
                                'IMEI / Serial # (optional)',
                                'IMEI / सीरियल नं. (वैकल्पिक)',
                                'IMEI / سیریل نمبر (اختیاری)'
                              )
                        }
                        className={`flex-1 min-w-[150px] px-2 py-1 text-[11px] font-mono rounded bg-slate-50 dark:bg-slate-950 border ${
                          prod?.trackSerial && !item.serialNo
                            ? 'border-amber-400 dark:border-amber-600'
                            : 'border-slate-200 dark:border-slate-700'
                        }`}
                      />
                    </div>

                    {belowMin && (
                      <div className="flex items-center gap-1 text-[11px] text-amber-600">
                        <AlertCircle className="w-3 h-3" />
                        <span>
                          Below dealer floor ({formatBdt(prod!.dealerMinPrice!)})
                        </span>
                      </div>
                    )}
                    {isAdminView && item.unitPrice < item.landedCost && (
                      <div className="flex items-center gap-1 text-[11px] text-red-600 font-medium">
                        <AlertCircle className="w-3 h-3" />
                        <span>
                          Below Landed Cost ({formatBdt(item.landedCost)}) — Loss alert
                        </span>
                      </div>
                    )}
                  </div>
                );
              })}

              {cart.length === 0 && (
                <div className="p-6 text-center text-xs text-slate-500 dark:text-slate-400">
                  Scan a barcode or select display items from the catalog
                </div>
              )}
            </div>

            {/* Totals & Payment */}
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5 text-xs">
              <div>
                <label className="flex items-center justify-between font-medium mb-1">
                  <span>{L('ডিসকাউন্ট', 'Discount', 'छूट', 'رعایت')} ({curSym})</span>
                  <kbd className="hidden xl:inline-flex px-1 py-0.5 font-mono text-[9px] bg-slate-100 dark:bg-slate-800 border border-slate-300 dark:border-slate-700 rounded text-slate-500 dark:text-slate-400">F6</kbd>
                </label>
                <input
                  ref={discountInputRef}
                  type="number"
                  min={0}
                  value={discount}
                  onChange={(e) => setDiscount(Number(e.target.value) || 0)}
                  className="w-full px-2.5 py-1.5 font-mono border border-slate-200 dark:border-slate-700 rounded-lg bg-slate-50 dark:bg-slate-950"
                />
                <p className="mt-1 text-[10px] text-slate-500 dark:text-slate-400 leading-snug">
                  {L('ছাড় দিলে লিখুন; না থাকলে 0।', 'Flat bill discount; 0 if none.')}
                </p>
              </div>
              {saleType === 'wholesale' && (
                <div>
                  <label className="block font-medium mb-1">{L('কুরিয়ার চার্জ', 'Courier Fee', 'कूरियर शुल्क', 'کوریئر فیس')} ({curSym})</label>
                  <input
                    type="number"
                    min={0}
                    value={courierCharge}
                    onChange={(e) => setCourierCharge(Number(e.target.value) || 0)}
                    className="w-full px-2.5 py-1.5 font-mono border border-slate-200 dark:border-slate-700 rounded-lg bg-slate-50 dark:bg-slate-950"
                  />
                  <p className="mt-1 text-[10px] text-slate-500 dark:text-slate-400 leading-snug">
                    {L('ডেলিভারি/কুরিয়ার খরচ; না থাকলে 0।', 'Delivery fee added to bill.')}
                  </p>
                </div>
              )}
              <div>
                <label className="block font-medium mb-1">{L('পেমেন্ট মাধ্যম', 'Payment Method', 'भुगतान माध्यम', 'ادائیگی کا طریقہ')}</label>
                <select
                  value={paymentMethod}
                  onChange={(e) => setPaymentMethod(e.target.value as PaymentMethod)}
                  className="w-full px-2 py-1.5 border border-slate-200 dark:border-slate-700 rounded-lg bg-slate-50 dark:bg-slate-950"
                >
                  <option value="Cash">Cash</option>
                  <option value="UPI">UPI</option>
                  <option value="Paytm / PhonePe">Paytm / PhonePe</option>
                  <option value="JazzCash">JazzCash</option>
                  <option value="Easypaisa">Easypaisa</option>
                  <option value="bKash">bKash</option>
                  <option value="Nagad">Nagad</option>
                  <option value="Rocket">Rocket</option>
                  <option value="Bank Transfer">Bank Transfer</option>
                  <option value="Card">Card POS</option>
                  <option value="Due / Credit">Due / Credit</option>
                </select>
                <p className="mt-1 text-[10px] text-slate-500 dark:text-slate-400 leading-snug">
                  {L('ক্রেতা যেভাবে টাকা দিচ্ছেন।', 'How the customer is paying.')}
                </p>
              </div>
              <div>
                <div className="flex items-center justify-between mb-1">
                  <label className="font-medium">{L('জমা', 'Paid', 'जमा', 'ادا شدہ')} ({curSym})</label>
                  <div className="flex items-center gap-1.5 text-[11px]">
                    <button
                      type="button"
                      onClick={() => setPaidAmount(grandTotal)}
                      className="text-blue-600 hover:underline font-medium"
                    >
                      {L('পুরো', 'Full', 'पूरा', 'مکمل')}
                    </button>
                    <button
                      type="button"
                      onClick={() => setPaidAmount(Math.round(currentBillNet / 2))}
                      className="text-slate-600 dark:text-slate-400 hover:underline"
                    >
                      50%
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
                  ref={paidInputRef}
                  type="number"
                  min={0}
                  value={paidAmount}
                  onChange={(e) => setPaidAmount(Math.max(0, Number(e.target.value) || 0))}
                  className="w-full px-2.5 py-1.5 font-mono font-semibold border border-slate-200 dark:border-slate-700 rounded-lg bg-slate-50 dark:bg-slate-950"
                />
                <p className="mt-1 text-[10px] text-slate-500 dark:text-slate-400 leading-snug">
                  {L('এখন জমা; কম দিলে বাকি অটো বকেয়া হবে।', 'Collected now; balance becomes due.')}
                </p>
              </div>
            </div>

            {overpaymentAmount > 0 && grandTotal >= 0 && (cart.length > 0 || previousDue > 0) && (
              <div className="flex flex-wrap items-center justify-between gap-2 p-2.5 rounded-lg bg-amber-50 dark:bg-amber-950/40 border border-amber-300 dark:border-amber-800 text-xs text-amber-900 dark:text-amber-200">
                <div className="flex items-center gap-2 min-w-0">
                  <AlertCircle className="w-4 h-4 shrink-0 text-amber-600" />
                  <span>
                    {L(
                      `জমার পরিমাণ মোট বিলের চেয়ে ${formatBdt(overpaymentAmount)} বেশি! (ভুল করে বাড়তি ০ পড়েছে কি?)`,
                      `Paid amount exceeds grand payable by ${formatBdt(overpaymentAmount)}.`,
                      `जमा राशि कुल देय से ${formatBdt(overpaymentAmount)} अधिक है।`,
                      `ادا شدہ رقم کل قابل ادائیگی سے ${formatBdt(overpaymentAmount)} زیادہ ہے۔`
                    )}
                  </span>
                </div>
                <button
                  type="button"
                  onClick={() => setPaidAmount(grandTotal)}
                  className="px-2.5 py-1 rounded-md bg-amber-600 hover:bg-amber-700 text-white text-[11px] font-semibold shrink-0"
                >
                  {L('সঠিক বিল বসান', 'Set Exact', 'सही बिल सेट करें', 'درست رقم سیٹ کریں')}
                </button>
              </div>
            )}

            {creditLimitExceeded && selectedDealer && (
              <div className="flex items-center gap-2 p-2.5 rounded-lg bg-amber-50 dark:bg-amber-950/40 border border-amber-200 dark:border-amber-800 text-xs text-amber-800 dark:text-amber-200">
                <AlertCircle className="w-4 h-4 shrink-0 text-amber-600" />
                <span>
                  {L(
                    `সতর্কতা: বকেয়া (${formatBdt(closingDue)}) ডিলারের ক্রেডিট লিমিট (${formatBdt(selectedDealer.creditLimit)}) অতিক্রম করছে।`,
                    `Credit Limit Alert: Closing due (${formatBdt(closingDue)}) exceeds dealer limit (${formatBdt(selectedDealer.creditLimit)}).`,
                    `क्रेडिट लिमिट चेतावनी: कुल बकाया (${formatBdt(closingDue)}) डीलर लिमिट (${formatBdt(selectedDealer.creditLimit)}) से अधिक है।`,
                    `کریڈٹ لمٹ الرٹ: کل واجب الادا (${formatBdt(closingDue)}) ڈیلر کی حد (${formatBdt(selectedDealer.creditLimit)}) سے زیادہ ہے۔`
                  )}
                </span>
              </div>
            )}

            {saleType === 'wholesale' && (
              <div className="grid grid-cols-2 gap-2.5 text-xs">
                <div>
                  <label className="block font-medium mb-1">Condition / COD ({curSym})</label>
                  <input
                    type="number"
                    min={0}
                    value={courierConditionAmount}
                    onChange={(e) => setCourierConditionAmount(Number(e.target.value) || 0)}
                    className="w-full px-2.5 py-1.5 font-mono border border-slate-200 dark:border-slate-700 rounded-lg bg-slate-50 dark:bg-slate-950"
                  />
                  <p className="mt-1 text-[10px] text-slate-500 dark:text-slate-400 leading-snug">
                    {L('ঐচ্ছিক: কুরিয়ার কন্ডিশনে কত টাকা তুলবেন।', 'Optional COD amount to collect via courier.')}
                  </p>
                </div>
                <div>
                  <label className="block font-medium mb-1">Memo Note</label>
                  <input
                    value={notes}
                    onChange={(e) => setNotes(e.target.value)}
                    placeholder="Transport / testing instructions..."
                    className="w-full px-2.5 py-1.5 border border-slate-200 dark:border-slate-700 rounded-lg bg-slate-50 dark:bg-slate-950"
                  />
                  <p className="mt-1 text-[10px] text-slate-500 dark:text-slate-400 leading-snug">
                    {L('ঐচ্ছিক: মেমোতে ছাপার বিশেষ নির্দেশনা।', 'Optional remark printed on memo.')}
                  </p>
                </div>
              </div>
            )}

            {/* Optional VAT & Loyalty Redeem Row */}
            {(settings.vatEnabled && (settings.vatPercent || 0) > 0) ||
            (loyaltyActive && availableLoyaltyPoints > 0) ? (
              <div className="flex flex-wrap items-center justify-between gap-3 p-2.5 rounded-lg bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 text-xs">
                {settings.vatEnabled && (settings.vatPercent || 0) > 0 && (
                  <label className="inline-flex items-center gap-2 cursor-pointer select-none">
                    <input
                      type="checkbox"
                      checked={applyVat}
                      onChange={(e) => setApplyVat(e.target.checked)}
                      className="rounded border-slate-300"
                    />
                    <span className="font-medium">
                      {settings.vatLabel || 'VAT'} ({settings.vatPercent}%)
                    </span>
                  </label>
                )}
                {loyaltyActive && availableLoyaltyPoints > 0 && (
                  <div className="flex items-center gap-2">
                    <span className="text-[11px] text-emerald-700 dark:text-emerald-400 font-medium">
                      {L('পয়েন্ট রিডিম:', 'Redeem pts:', 'पॉइंट रिडीम:', 'پوائنٹس ریڈیم:')}
                    </span>
                    <input
                      type="number"
                      min={0}
                      max={Math.min(availableLoyaltyPoints, maxRedeemByBill)}
                      value={redeemPoints || ''}
                      onChange={(e) => setRedeemPoints(Math.max(0, Number(e.target.value) || 0))}
                      placeholder={`Max ${Math.min(availableLoyaltyPoints, maxRedeemByBill)}`}
                      className="w-20 px-2 py-1 text-[11px] font-mono border border-slate-200 dark:border-slate-700 rounded bg-white dark:bg-slate-900"
                    />
                    {cleanRedeemPoints > 0 && (
                      <span className="font-mono text-[11px] text-emerald-600 font-semibold">
                        -{formatBdt(loyaltyDiscountAmount)}
                      </span>
                    )}
                  </div>
                )}
              </div>
            ) : null}

            {/* Optional Installment / Payment Terms Builder */}
            {installmentAllowed && baseClosingDue > 0 && cart.length > 0 && (
              <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-950/60 p-3 space-y-2.5 text-xs">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <label className="inline-flex items-center gap-2 cursor-pointer font-semibold text-slate-800 dark:text-slate-100 select-none">
                    <input
                      type="checkbox"
                      checked={enableInstallment}
                      onChange={(e) => {
                        setEnableInstallment(e.target.checked);
                        if (e.target.checked && !instStartDate) {
                          setInstStartDate(getDefaultStartDate(instFrequency));
                        }
                      }}
                      className="rounded border-slate-300"
                    />
                    <CalendarClock className="w-3.5 h-3.5 text-blue-600 dark:text-blue-400" />
                    <span>
                      {L(
                        'কিস্তি / পেমেন্ট শিডিউল (Payment Terms)',
                        'Installment / Payment Terms'
                      )}
                    </span>
                  </label>
                  {installmentActive && (
                    <span className="font-mono text-[11px] font-bold text-blue-600 dark:text-blue-400">
                      {instCount}× ≈ {formatBdt(installmentRows[0]?.amount || 0)}
                    </span>
                  )}
                </div>

                {enableInstallment && (
                  <div className="space-y-3 pt-2 border-t border-slate-200 dark:border-slate-800">
                    {/* Down Payment Quick Presets */}
                    <div>
                      <div className="flex flex-wrap items-center justify-between gap-2 mb-1">
                        <span className="text-[10px] font-semibold text-slate-600 dark:text-slate-300">
                          {L('ডাউন পেমেন্ট (জমা) শর্টকাট:', 'Down Payment Presets:')}
                        </span>
                        <div className="flex flex-wrap items-center gap-1">
                          {([0, 20, 30, 50] as const).map((pct) => (
                            <button
                              key={pct}
                              type="button"
                              onClick={() => {
                                const amt = Math.round((baseGrandTotal * pct) / 100);
                                setPaidAmount(amt);
                                setInstCustomRows(null);
                              }}
                              className="px-2 py-0.5 rounded bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800 text-[10px] font-mono font-semibold"
                            >
                              {pct}%
                            </button>
                          ))}
                        </div>
                      </div>
                      <p className="text-[10px] text-slate-500 dark:text-slate-400 leading-snug">
                        {L(
                          'এক ক্লিকে মোট বিলের কত % আজকে নগদ জমা নেবেন তা বসবে; বাকি টাকা কিস্তিতে ভাগ হবে।',
                          'Auto-sets today’s down payment %; the balance is financed into installments.'
                        )}
                      </p>
                    </div>

                    {/* Quick Tenure Presets */}
                    <div>
                      <div className="flex flex-wrap items-center gap-1.5">
                        {(
                          [
                            ['Net 30', 1, 'monthly'],
                            [L('৩ মাস', '3 Mo'), 3, 'monthly'],
                            [L('৬ মাস', '6 Mo'), 6, 'monthly'],
                            [L('১২ মাস', '12 Mo'), 12, 'monthly'],
                            [L('২৪ মাস', '24 Mo'), 24, 'monthly'],
                            [L('৪ সপ্তাহ', '4 Wk'), 4, 'weekly'],
                          ] as const
                        ).map(([label, cnt, freq]) => (
                          <button
                            key={label}
                            type="button"
                            onClick={() => {
                              setInstCount(cnt);
                              setInstFrequency(freq);
                              setInstStartDate(getDefaultStartDate(freq));
                              setInstCustomRows(null);
                            }}
                            className={`px-2.5 py-1 rounded-md text-[11px] font-semibold border transition-colors ${
                              instCount === cnt && instFrequency === freq
                                ? 'bg-blue-600 text-white border-blue-600'
                                : 'bg-white dark:bg-slate-900 border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800'
                            }`}
                          >
                            {label}
                          </button>
                        ))}
                      </div>
                    </div>

                    {/* Calculation Mode */}
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                      <div>
                        <label className="block text-[10px] font-medium text-slate-600 dark:text-slate-400 mb-0.5">
                          {L('হিসাবের পদ্ধতি (EMI Formula)', 'Calculation Mode')}
                        </label>
                        <select
                          value={instCalcMode}
                          onChange={(e) => {
                            const next = e.target.value as InstallmentCalcMode;
                            setInstCalcMode(next);
                            setInstCustomRows(null);
                            if (next === 'zero') {
                              setInstServiceChargePct(0);
                              setInstFixedFeeAmount(0);
                            }
                          }}
                          className="w-full px-2 py-1.5 text-[11px] border border-slate-200 dark:border-slate-700 rounded-lg bg-white dark:bg-slate-900"
                        >
                          <option value="zero">{L('০% সহজ কিস্তি / Payment Terms', '0% Payment Terms (No Charge)')}</option>
                          <option value="flat">{L('ফ্ল্যাট সার্ভিস চার্জ % (শোরুম পদ্ধতি)', 'Flat Rate % (Showroom Standard)')}</option>
                          <option value="reducing">{L('রিডিউসিং ব্যালেন্স EMI (ব্যাংক ফর্মুলা)', 'Reducing Balance EMI (Bank APR)')}</option>
                          <option value="fixed_fee">{L('নির্দিষ্ট প্রসেসিং ফি (Fixed Fee)', 'Fixed Processing Fee')}</option>
                        </select>
                        <p className="mt-1 text-[10px] text-slate-500 dark:text-slate-400 leading-snug">
                          {instCalcMode === 'zero'
                            ? L('কোনো বাড়তি চার্জ নেই—আসল বাকিটাই সমান ভাগে ভাগ হবে।', 'No extra fee; principal splits evenly.')
                            : instCalcMode === 'flat'
                            ? L('মোট বাকির উপর সরাসরি নির্ধারিত % সার্ভিস চার্জ যোগ হবে।', 'Adds flat % directly on financed principal.')
                            : instCalcMode === 'reducing'
                            ? L('বার্ষিক সুদ/লাভের হার অনুযায়ী আন্তর্জাতিক ব্যাংক EMI ফর্মুলায় হিসাব।', 'Standard bank reducing-balance APR formula.')
                            : L('শতকরা না নিয়ে এককালীন নির্দিষ্ট প্রসেসিং ফি যোগ হবে।', 'Adds one flat processing fee to balance.')}
                        </p>
                      </div>

                      {instCalcMode === 'flat' || instCalcMode === 'reducing' ? (
                        <div>
                          <label className="block text-[10px] font-medium text-slate-600 dark:text-slate-400 mb-0.5">
                            {instCalcMode === 'reducing'
                              ? L('বার্ষিক রেট / APR (%)', 'Annual Interest / APR (%)')
                              : L('সার্ভিস চার্জ (%)', 'Flat Service Charge (%)')}
                          </label>
                          <input
                            type="number"
                            min={0}
                            max={100}
                            step="0.5"
                            value={instServiceChargePct}
                            onChange={(e) => {
                              setInstServiceChargePct(Math.min(100, Math.max(0, Number(e.target.value) || 0)));
                              setInstCustomRows(null);
                            }}
                            className="w-full px-2 py-1.5 text-[11px] font-mono border border-slate-200 dark:border-slate-700 rounded-lg bg-white dark:bg-slate-900"
                          />
                          <p className="mt-1 text-[10px] text-slate-500 dark:text-slate-400 leading-snug">
                            {L(
                              `মোট চার্জ: ${formatBdt(instChargeAmount)} · কিস্তিযোগ্য মোট: ${formatBdt(closingDue)}`,
                              `Charge: ${formatBdt(instChargeAmount)} · Total Financed: ${formatBdt(closingDue)}`
                            )}
                          </p>
                        </div>
                      ) : instCalcMode === 'fixed_fee' ? (
                        <div>
                          <label className="block text-[10px] font-medium text-slate-600 dark:text-slate-400 mb-0.5">
                            {L(`প্রসেসিং ফি (${curSym})`, `Processing Fee (${curSym})`)}
                          </label>
                          <input
                            type="number"
                            min={0}
                            value={instFixedFeeAmount}
                            onChange={(e) => {
                              setInstFixedFeeAmount(Math.max(0, Number(e.target.value) || 0));
                              setInstCustomRows(null);
                            }}
                            className="w-full px-2 py-1.5 text-[11px] font-mono border border-slate-200 dark:border-slate-700 rounded-lg bg-white dark:bg-slate-900"
                          />
                          <p className="mt-1 text-[10px] text-slate-500 dark:text-slate-400 leading-snug">
                            {L('ডকুমেন্ট বা ফাইলিং ফি হিসেবে এককালীন যোগ হবে।', 'Added once as a flat processing fee.')}
                          </p>
                        </div>
                      ) : (
                        <div className="flex items-center px-2.5 py-2 rounded-lg bg-emerald-50/70 dark:bg-emerald-950/30 border border-emerald-200/80 dark:border-emerald-900 text-[10px] text-emerald-800 dark:text-emerald-300">
                          {L(
                            `০% চার্জে ${formatBdt(baseClosingDue)} টাকা ${instCount} কিস্তিতে ভাগ হবে।`,
                            `Finances ${formatBdt(baseClosingDue)} across ${instCount} installments at 0%.`
                          )}
                        </div>
                      )}
                    </div>

                    {/* Frequency / Count / Start Date */}
                    <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
                      <div>
                        <label className="block text-[10px] font-medium text-slate-600 dark:text-slate-400 mb-0.5">
                          {L('কিস্তির ধরন', 'Frequency')}
                        </label>
                        <select
                          value={instFrequency}
                          onChange={(e) => {
                            const f = e.target.value as InstallmentFrequency;
                            setInstFrequency(f);
                            setInstStartDate(getDefaultStartDate(f));
                            setInstCustomRows(null);
                          }}
                          className="w-full px-2 py-1.5 text-[11px] border border-slate-200 dark:border-slate-700 rounded-lg bg-white dark:bg-slate-900"
                        >
                          <option value="monthly">{L('মাসিক', 'Monthly')}</option>
                          <option value="biweekly">{L('পাক্ষিক (১৫ দিন)', 'Bi-weekly')}</option>
                          <option value="weekly">{L('সাপ্তাহিক', 'Weekly')}</option>
                        </select>
                        <p className="mt-1 text-[10px] text-slate-500 dark:text-slate-400 leading-snug">
                          {L('কত দিন পরপর কিস্তি আদায় হবে।', 'Interval between installments.')}
                        </p>
                      </div>
                      <div>
                        <label className="block text-[10px] font-medium text-slate-600 dark:text-slate-400 mb-0.5">
                          {L('মোট কিস্তি সংখ্যা', 'Installment Count')}
                        </label>
                        <input
                          type="number"
                          min={1}
                          max={36}
                          value={instCount}
                          onChange={(e) => {
                            setInstCount(Math.min(36, Math.max(1, Math.round(Number(e.target.value) || 1))));
                            setInstCustomRows(null);
                          }}
                          className="w-full px-2 py-1.5 text-[11px] font-mono border border-slate-200 dark:border-slate-700 rounded-lg bg-white dark:bg-slate-900"
                        />
                        <p className="mt-1 text-[10px] text-slate-500 dark:text-slate-400 leading-snug">
                          {L('১ থেকে সর্বোচ্চ ৩৬ কিস্তি।', '1 to 36 installments max.')}
                        </p>
                      </div>
                      <div className="col-span-2 sm:col-span-1">
                        <label className="block text-[10px] font-medium text-slate-600 dark:text-slate-400 mb-0.5">
                          {L('১ম কিস্তির তারিখ', 'First Due Date')}
                        </label>
                        <input
                          type="date"
                          value={instStartDate}
                          onChange={(e) => {
                            setInstStartDate(e.target.value);
                            setInstCustomRows(null);
                          }}
                          className="w-full px-2 py-1.5 text-[11px] font-mono border border-slate-200 dark:border-slate-700 rounded-lg bg-white dark:bg-slate-900"
                        />
                        <p className="mt-1 text-[10px] text-slate-500 dark:text-slate-400 leading-snug">
                          {L('বাকি তারিখগুলো অটো তৈরি হবে।', 'Following dates auto-generate.')}
                        </p>
                      </div>
                    </div>

                    {/* Grace Period & Late Fee */}
                    <div className="grid grid-cols-2 gap-2">
                      <div>
                        <label className="block text-[10px] font-medium text-slate-600 dark:text-slate-400 mb-0.5">
                          {L('গ্রেস পিরিয়ড (দিন)', 'Grace Period (Days)')}
                        </label>
                        <input
                          type="number"
                          min={0}
                          max={90}
                          value={instGraceDays}
                          onChange={(e) => setInstGraceDays(Math.min(90, Math.max(0, Math.round(Number(e.target.value) || 0))))}
                          className="w-full px-2 py-1.5 text-[11px] font-mono border border-slate-200 dark:border-slate-700 rounded-lg bg-white dark:bg-slate-900"
                        />
                        <p className="mt-1 text-[10px] text-slate-500 dark:text-slate-400 leading-snug">
                          {L('নির্ধারিত তারিখের পর কয়দিন ছাড় পাবেন।', 'Extra days before marked overdue.')}
                        </p>
                      </div>
                      <div>
                        <label className="block text-[10px] font-medium text-slate-600 dark:text-slate-400 mb-0.5">
                          {L(`লেট-ফি / জরিমানা (${curSym})`, `Late Fee (${curSym})`)}
                        </label>
                        <input
                          type="number"
                          min={0}
                          value={instLateFeeAmount}
                          onChange={(e) => setInstLateFeeAmount(Math.max(0, Number(e.target.value) || 0))}
                          className="w-full px-2 py-1.5 text-[11px] font-mono border border-slate-200 dark:border-slate-700 rounded-lg bg-white dark:bg-slate-900"
                        />
                        <p className="mt-1 text-[10px] text-slate-500 dark:text-slate-400 leading-snug">
                          {L('ঐচ্ছিক: দেরি হলে প্রস্তাবিত ফি দেখাবে (আদায়ের সময় মাফ করা যাবে)।', 'Optional fee suggested when overdue.')}
                        </p>
                      </div>
                    </div>

                    {/* Collapsible KYC / Guarantor / Security Cheque */}
                    <div className="rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 overflow-hidden">
                      <button
                        type="button"
                        onClick={() => setInstShowKyc((v) => !v)}
                        className="w-full px-2.5 py-2 flex items-center justify-between text-[11px] font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800/60"
                      >
                        <span>
                          {L(
                            'KYC, ঠিকানা, জামিনদার ও চেক রেফারেন্স (ঐচ্ছিক)',
                            'KYC, Guarantor & Security Cheque (Optional)'
                          )}
                        </span>
                        <span className="text-[10px] text-blue-600 dark:text-blue-400">
                          {instShowKyc ? L('লুকান', 'Hide') : L('যোগ করুন', 'Expand')}
                        </span>
                      </button>
                      {instShowKyc && (
                        <div className="p-2.5 border-t border-slate-200 dark:border-slate-800 grid grid-cols-1 sm:grid-cols-2 gap-2">
                          <div>
                            <label className="block text-[10px] font-medium text-slate-600 dark:text-slate-400 mb-0.5">
                              {L('চুক্তি / সিকিউরিটি চেক নং', 'Agreement / Cheque Ref')}
                            </label>
                            <input
                              value={instAgreementRef}
                              onChange={(e) => setInstAgreementRef(e.target.value)}
                              placeholder="Cheque # / Stamp ref..."
                              className="w-full px-2 py-1.5 text-[11px] font-mono border border-slate-200 dark:border-slate-700 rounded-lg bg-slate-50 dark:bg-slate-950"
                            />
                            <p className="mt-1 text-[10px] text-slate-500 dark:text-slate-400 leading-snug">
                              {L('ঐচ্ছিক: ব্যাংক চেক বা স্ট্যাম্প চুক্তি নম্বর।', 'Optional cheque or contract reference.')}
                            </p>
                          </div>
                          <div>
                            <label className="block text-[10px] font-medium text-slate-600 dark:text-slate-400 mb-0.5">
                              {L('ক্রেতার NID / পাসপোর্ট নং', 'Customer NID / ID')}
                            </label>
                            <input
                              value={instCustomerNid}
                              onChange={(e) => setInstCustomerNid(e.target.value)}
                              placeholder="NID / ID number..."
                              className="w-full px-2 py-1.5 text-[11px] font-mono border border-slate-200 dark:border-slate-700 rounded-lg bg-slate-50 dark:bg-slate-950"
                            />
                            <p className="mt-1 text-[10px] text-slate-500 dark:text-slate-400 leading-snug">
                              {L('ঐচ্ছিক: কিস্তি কার্ডে ছাপা হবে।', 'Optional; printed on Kisti Card.')}
                            </p>
                          </div>
                          <div className="sm:col-span-2">
                            <label className="block text-[10px] font-medium text-slate-600 dark:text-slate-400 mb-0.5">
                              {L('ক্রেতার ঠিকানা', 'Customer Address')}
                            </label>
                            <input
                              value={instCustomerAddress}
                              onChange={(e) => setInstCustomerAddress(e.target.value)}
                              placeholder={L('বাসা / রোড / থানা / জেলা...', 'Present address...')}
                              className="w-full px-2 py-1.5 text-[11px] border border-slate-200 dark:border-slate-700 rounded-lg bg-slate-50 dark:bg-slate-950"
                            />
                            <p className="mt-1 text-[10px] text-slate-500 dark:text-slate-400 leading-snug">
                              {L('ঐচ্ছিক: প্রয়োজনে কিস্তি ফলো-আপের ঠিকানা।', 'Optional customer address for records.')}
                            </p>
                          </div>
                          <div>
                            <label className="block text-[10px] font-medium text-slate-600 dark:text-slate-400 mb-0.5">
                              {L('জামিনদারের নাম', 'Guarantor Name')}
                            </label>
                            <input
                              value={instGuarantorName}
                              onChange={(e) => setInstGuarantorName(e.target.value)}
                              placeholder={L('পূর্ণ নাম...', 'Full name...')}
                              className="w-full px-2 py-1.5 text-[11px] border border-slate-200 dark:border-slate-700 rounded-lg bg-slate-50 dark:bg-slate-950"
                            />
                            <p className="mt-1 text-[10px] text-slate-500 dark:text-slate-400 leading-snug">
                              {L('ঐচ্ছিক: শোরুম EMI-এর জামিনদারের নাম।', 'Optional guarantor name.')}
                            </p>
                          </div>
                          <div>
                            <label className="block text-[10px] font-medium text-slate-600 dark:text-slate-400 mb-0.5">
                              {L('জামিনদারের ফোন', 'Guarantor Phone')}
                            </label>
                            <input
                              value={instGuarantorPhone}
                              onChange={(e) => setInstGuarantorPhone(e.target.value)}
                              placeholder="01XXXXXXXXX"
                              className="w-full px-2 py-1.5 text-[11px] font-mono border border-slate-200 dark:border-slate-700 rounded-lg bg-slate-50 dark:bg-slate-950"
                            />
                            <p className="mt-1 text-[10px] text-slate-500 dark:text-slate-400 leading-snug">
                              {L('ঐচ্ছিক: জরুরি যোগাযোগের মোবাইল নম্বর।', 'Optional guarantor mobile number.')}
                            </p>
                          </div>
                          <div>
                            <label className="block text-[10px] font-medium text-slate-600 dark:text-slate-400 mb-0.5">
                              {L('সম্পর্ক (Relation)', 'Relationship')}
                            </label>
                            <input
                              value={instGuarantorRelation}
                              onChange={(e) => setInstGuarantorRelation(e.target.value)}
                              placeholder={L('পিতা / ভাই / বন্ধু...', 'Father / Brother / Friend...')}
                              className="w-full px-2 py-1.5 text-[11px] border border-slate-200 dark:border-slate-700 rounded-lg bg-slate-50 dark:bg-slate-950"
                            />
                            <p className="mt-1 text-[10px] text-slate-500 dark:text-slate-400 leading-snug">
                              {L('ঐচ্ছিক: ক্রেতার সাথে জামিনদারের সম্পর্ক।', 'Optional relationship to buyer.')}
                            </p>
                          </div>
                          <div>
                            <label className="block text-[10px] font-medium text-slate-600 dark:text-slate-400 mb-0.5">
                              {L('জামিনদারের NID', 'Guarantor NID')}
                            </label>
                            <input
                              value={instGuarantorNid}
                              onChange={(e) => setInstGuarantorNid(e.target.value)}
                              placeholder="NID number..."
                              className="w-full px-2 py-1.5 text-[11px] font-mono border border-slate-200 dark:border-slate-700 rounded-lg bg-slate-50 dark:bg-slate-950"
                            />
                            <p className="mt-1 text-[10px] text-slate-500 dark:text-slate-400 leading-snug">
                              {L('ঐচ্ছিক: কিস্তি কার্ডে প্রমাণ হিসেবে থাকবে।', 'Optional guarantor ID number.')}
                            </p>
                          </div>
                        </div>
                      )}
                    </div>

                    {/* Editable Live Schedule Preview */}
                    {installmentRows.length > 0 && (
                      <div className="space-y-1">
                        <div className="flex items-center justify-between text-[10px]">
                          <span className="font-semibold text-slate-600 dark:text-slate-300">
                            {L('কিস্তির সূচি (চাইলে তারিখ বা অ্যামাউন্ট এডিট করুন)', 'Editable Schedule Preview')}
                          </span>
                          {instCustomRows && (
                            <button
                              type="button"
                              onClick={() => setInstCustomRows(null)}
                              className="text-blue-600 dark:text-blue-400 hover:underline font-semibold"
                            >
                              {L('অটো রিসেট', 'Reset Auto')}
                            </button>
                          )}
                        </div>
                        <div className="max-h-40 overflow-y-auto rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900">
                          <table className="w-full text-[10px] font-mono">
                            <thead className="bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300 sticky top-0">
                              <tr>
                                <th className="px-2 py-1 text-left">#</th>
                                <th className="px-2 py-1 text-left">{L('তারিখ', 'Due Date')}</th>
                                <th className="px-2 py-1 text-right">{L('পরিমাণ', 'Amount')}</th>
                              </tr>
                            </thead>
                            <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                              {installmentRows.map((r, idx) => (
                                <tr key={r.no}>
                                  <td className="px-2 py-1">{r.no}</td>
                                  <td className="px-1.5 py-0.5">
                                    <input
                                      type="date"
                                      value={r.dueDate}
                                      onChange={(e) => {
                                        const next = installmentRows.map((row, i) =>
                                          i === idx ? { ...row, dueDate: e.target.value } : row
                                        );
                                        setInstCustomRows(next);
                                      }}
                                      className="px-1 py-0.5 text-[10px] border border-transparent hover:border-slate-300 dark:hover:border-slate-700 rounded bg-transparent"
                                    />
                                  </td>
                                  <td className="px-1.5 py-0.5 text-right">
                                    <input
                                      type="number"
                                      min={0}
                                      step="any"
                                      value={r.amount}
                                      onChange={(e) => {
                                        const val = Math.max(0, Number(e.target.value) || 0);
                                        const next = installmentRows.map((row, i) =>
                                          i === idx ? { ...row, amount: val } : row
                                        );
                                        setInstCustomRows(next);
                                      }}
                                      className="w-24 text-right font-semibold px-1 py-0.5 text-[10px] border border-transparent hover:border-slate-300 dark:hover:border-slate-700 rounded bg-transparent"
                                    />
                                  </td>
                                </tr>
                              ))}
                            </tbody>
                          </table>
                        </div>
                        {Math.abs(customRowsDelta) > 0.5 && (
                          <div className="text-[10px] font-semibold text-amber-700 dark:text-amber-400">
                            {L(
                              `সতর্কতা: সূচির যোগফল (${formatBdt(customRowsSum)}) মোট বাকির (${formatBdt(closingDue)}) চেয়ে ${formatBdt(Math.abs(customRowsDelta))} ${customRowsDelta > 0 ? 'কম' : 'বেশি'}।`,
                              `Schedule sum (${formatBdt(customRowsSum)}) differs from due (${formatBdt(closingDue)}) by ${formatBdt(Math.abs(customRowsDelta))}.`
                            )}
                          </div>
                        )}
                      </div>
                    )}
                  </div>
                )}
              </div>
            )}

            {/* Financial Breakdown */}
            <div className="bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg p-3 space-y-1 text-xs font-mono tabular-nums">
              {loyaltyDiscountAmount > 0 && (
                <div className="flex justify-between text-emerald-600">
                  <span>Loyalty Discount ({cleanRedeemPoints} pts):</span>
                  <span>-{formatBdt(loyaltyDiscountAmount)}</span>
                </div>
              )}
              {vatAmount > 0 && (
                <div className="flex justify-between text-slate-600 dark:text-slate-400">
                  <span>{settings.vatLabel || 'VAT'} ({vatPercent}%):</span>
                  <span>+{formatBdt(vatAmount)}</span>
                </div>
              )}
              <div className="flex justify-between">
                <span>Current Bill:</span>
                <span>{formatBdt(currentBillNet)}</span>
              </div>
              {previousDue !== 0 && (
                <div className="flex justify-between text-slate-600 dark:text-slate-400">
                  <span>{L('সাবেক বকেয়া:', 'Previous Due:', 'पिछला बकाया:', 'پچھلا واجب الادا:')}</span>
                  <span>{formatBdt(previousDue)}</span>
                </div>
              )}
              {instChargeAmount > 0 && (
                <div className="flex justify-between text-blue-600 dark:text-blue-400">
                  <span>{L(`কিস্তি সার্ভিস চার্জ (${instChargePctClean}%):`, `Installment Charge (${instChargePctClean}%):`)}</span>
                  <span>+{formatBdt(instChargeAmount)}</span>
                </div>
              )}
              <div className="flex justify-between font-bold text-sm text-slate-900 dark:text-white pt-1 border-t border-slate-200 dark:border-slate-800">
                <span>{L('মোট প্রদেয়:', 'Grand Payable:', 'कुल देय:', 'کل قابل ادائیگی:')}</span>
                <span>{formatBdt(grandTotal)}</span>
              </div>
              <div className="flex justify-between text-amber-600 dark:text-amber-400 font-bold">
                <span>{L('বর্তমান বকেয়া:', 'Closing Due:', 'कुल बकाया:', 'موجودہ باقی:')}</span>
                <span>{formatBdt(closingDue)}</span>
              </div>
              {loyaltyActive && loyaltyPointsEarned > 0 && (
                <div className="flex justify-between text-[11px] text-blue-600 dark:text-blue-400">
                  <span>Points Earned This Bill:</span>
                  <span>+{loyaltyPointsEarned} pts</span>
                </div>
              )}
              {isAdminView && cart.length > 0 && (
                <div className="flex justify-between text-[11px] text-emerald-600 pt-1">
                  <span>Est. Gross Profit (Admin):</span>
                  <span>{formatBdt(subtotal - cleanDiscount - loyaltyDiscountAmount - totalLandedCost)}</span>
                </div>
              )}
            </div>

            {activePeriodLock && (
              <div className="flex items-center gap-2 p-2.5 rounded-lg bg-amber-50 dark:bg-amber-950/40 border border-amber-300 dark:border-amber-800 text-xs text-amber-900 dark:text-amber-200 font-semibold">
                <Lock className="w-4 h-4 shrink-0 text-amber-700 dark:text-amber-400" />
                <span>
                  {L(
                    `${activePeriodLock.monthLabel} মাস লক করা আছে — নতুন মেমো ব্লক থাকবে।`,
                    `Period ${activePeriodLock.monthLabel} is locked — new checkouts are blocked.`
                  )}
                </span>
              </div>
            )}

            {checkoutError && (
              <div className="flex items-center gap-2 p-2.5 rounded-lg bg-red-50 dark:bg-red-950/40 border border-red-200 dark:border-red-800 text-xs text-red-700 dark:text-red-300 font-medium">
                <AlertCircle className="w-4 h-4 shrink-0" />
                <span>{checkoutError}</span>
              </div>
            )}

            {pinModalFormat && (
              <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 backdrop-blur-[1px] p-4">
                <div className="w-full max-w-sm rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 p-5 shadow-xl">
                  <h3 className="text-sm font-bold text-slate-900 dark:text-white">
                    {L('অ্যাডমিন ওভাররাইড পিন (Margin Guard)', 'Admin Override PIN (Margin Guard)')}
                  </h3>
                  <p className="mt-1 text-xs text-slate-600 dark:text-slate-400">
                    {L(
                      'এই বিলে লাভ নির্ধারিত মিনিমাম মার্জিনের নিচে। এগোতে অ্যাডমিন পিন দিন।',
                      'This memo is below the configured minimum margin. Enter the Admin Override PIN to proceed.'
                    )}
                  </p>
                  <input
                    type="password"
                    inputMode="numeric"
                    value={pinInput}
                    onChange={(e) => setPinInput(e.target.value)}
                    placeholder="••••"
                    className="mt-3 w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-white px-3 py-2 text-sm font-bold tracking-widest"
                  />
                  {pinError && <p className="mt-1.5 text-xs font-semibold text-red-600 dark:text-red-400">{pinError}</p>}
                  <div className="mt-4 flex justify-end gap-2">
                    <button
                      type="button"
                      onClick={() => setPinModalFormat(null)}
                      className="rounded-lg border border-slate-300 dark:border-slate-700 px-3 py-1.5 text-xs font-bold text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800"
                    >
                      {L('বাতিল', 'Cancel')}
                    </button>
                    <button
                      type="button"
                      onClick={async () => {
                        const enteredHash = await hashOverridePin(orgId, pinInput);
                        if (enteredHash === settings.adminOverridePinHash) {
                          const fmt = pinModalFormat;
                          setPinModalFormat(null);
                          await handleCheckout(fmt, true);
                        } else {
                          setPinError(L('পিন সঠিক নয়', 'Incorrect override PIN'));
                        }
                      }}
                      className="rounded-lg bg-slate-900 dark:bg-blue-600 hover:opacity-90 px-3 py-1.5 text-xs font-bold text-white"
                    >
                      {L('অনুমোদন ও বিল করুন', 'Approve & Checkout')}
                    </button>
                  </div>
                </div>
              </div>
            )}

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
              <button
                type="button"
                disabled={submitting || cart.length === 0}
                onClick={() => handleCheckout('a4')}
                className="inline-flex items-center justify-center gap-1.5 py-2.5 px-3 bg-blue-600 hover:bg-blue-700 disabled:opacity-50 text-white text-xs font-semibold rounded-lg"
              >
                <Printer className="w-4 h-4" />
                <span>{submitting ? t.loading : t.printA4}</span>
                <kbd className="hidden xl:inline-flex ms-0.5 px-1 py-0.5 font-mono text-[9px] bg-blue-500/70 border border-blue-300/60 rounded text-white">F8</kbd>
              </button>
              <button
                type="button"
                disabled={submitting || cart.length === 0}
                onClick={() => handleCheckout('thermal')}
                className="inline-flex items-center justify-center gap-1.5 py-2.5 px-3 bg-slate-900 dark:bg-slate-800 hover:opacity-90 disabled:opacity-50 text-white text-xs font-semibold rounded-lg"
              >
                <Printer className="w-4 h-4" />
                <span>{submitting ? t.loading : t.printThermal}</span>
                <kbd className="hidden xl:inline-flex ms-0.5 px-1 py-0.5 font-mono text-[9px] bg-slate-700 border border-slate-500/70 rounded text-slate-100">F9</kbd>
              </button>
              <button
                type="button"
                disabled={submitting || savingQuote || cart.length === 0}
                onClick={handleOpenQuotation}
                className="inline-flex items-center justify-center gap-1.5 py-2.5 px-3 border border-slate-300 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800 disabled:opacity-50 text-slate-800 dark:text-slate-100 text-xs font-semibold rounded-lg"
              >
                <FileText className="w-4 h-4 text-blue-600" />
                {L('কোটেশন প্রিন্ট', 'Quote Print', 'कोटेशन प्रिंट', 'کوٹیشن پرنٹ')}
              </button>
              <button
                type="button"
                disabled={submitting || savingQuote || cart.length === 0}
                onClick={handleSaveQuotation}
                className="col-span-2 inline-flex items-center justify-center gap-1.5 py-2 px-3 bg-blue-50 dark:bg-blue-950/40 hover:bg-blue-100 dark:hover:bg-blue-950/60 border border-blue-200 dark:border-blue-800 disabled:opacity-50 text-blue-700 dark:text-blue-300 text-xs font-semibold rounded-lg"
              >
                <Save className="w-3.5 h-3.5" />
                {savingQuote
                  ? L('সংরক্ষণ হচ্ছে...', 'Saving...', 'सहेज रहा है...', 'محفوظ ہو رہا ہے...')
                  : L('কোটেশন সেভ করুন (পরে মেমো বানান)', 'Save Quotation (Convert to Memo Later)', 'कोटेशन सहेजें', 'کوٹیشن محفوظ کریں')}
              </button>
            </div>
          </div>
          </div>
        </div>
      ) : subTab === 'quotations' ? (
        <QuotationsPanel
          lang={lang}
          isAdminView={isAdminView}
          orgId={orgId}
          uid={uid}
          userName={userName}
          settings={settings}
          quotations={quotations}
          dealers={dealers}
          products={products}
          defaultBranchId={selectedBranch?.id || defaultBranch?.id}
          defaultBranchName={selectedBranch?.name || defaultBranch?.name}
          onRefresh={onRefresh}
          onPrintSale={onPrintSale}
        />
      ) : subTab === 'returns' ? (
        <SaleReturnsArchive
          lang={lang}
          isAdminView={isAdminView}
          settings={settings}
          saleReturns={saleReturns}
          onRefresh={onRefresh}
        />
      ) : subTab === 'installments' ? (
        <InstallmentsPanel
          lang={lang}
          orgId={orgId}
          uid={uid}
          userName={userName}
          settings={settings}
          sales={sales}
          onRefresh={onRefresh}
          onPrintSale={(s, fmt) => onPrintSale(s, fmt || 'kisti', false)}
        />
      ) : (
        /* Memo Archive */
        <div className="space-y-3">
          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-3 flex flex-wrap items-center justify-between gap-3">
            <div className="relative flex-1 min-w-[220px]">
              <Search className="w-4 h-4 text-slate-400 absolute start-3 top-1/2 -translate-y-1/2" />
              <input
                value={historySearch}
                onChange={(e) => setHistorySearch(e.target.value)}
                placeholder={L(
                  'মেমো নং, ডিলার, জেলা বা কুরিয়ার CN খুঁজুন...',
                  'Search Memo No, Dealer, District, or Courier CN...',
                  'मेमो नं., डीलर, ज़िला या कूरियर CN खोजें...',
                  'میمو نمبر، ڈیلر، ضلع یا کوریئر CN تلاش کریں...'
                )}
                className="w-full ps-9 pe-3 py-2 text-xs bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-700 rounded-lg"
              />
            </div>
            <div className="flex flex-wrap items-center gap-1 p-1 bg-slate-100 dark:bg-slate-950 rounded-lg">
              {(
                [
                  ['all', 'All'],
                  ['wholesale', 'Wholesale'],
                  ['retail', 'Retail'],
                  ['due', 'With Due'],
                  ['cod', 'Courier COD'],
                  ['returned', 'Returned'],
                ] as const
              ).map(([k, lbl]) => (
                <button
                  key={k}
                  type="button"
                  onClick={() => setHistoryFilter(k)}
                  className={`px-3 py-1 text-xs font-medium rounded-md whitespace-nowrap shrink-0 ${
                    historyFilter === k
                      ? 'bg-white dark:bg-slate-800 text-slate-900 dark:text-white shadow-xs'
                      : 'text-slate-500'
                  }`}
                >
                  {lbl}
                </button>
              ))}
            </div>
            <div className="flex items-center gap-2 shrink-0">
              <button
                type="button"
                onClick={() =>
                  exportCsvFile(
                    'hishabdesk_sales_memos.csv',
                    ['Date', 'Memo No', 'Type', 'Customer', 'Shop', 'Phone', 'District', 'Subtotal', 'Discount', 'Courier', 'Grand Total', 'Paid', 'Due', 'Method', 'Status'],
                    filteredHistory.map((s) => [
                      formatDateTime(s.createdAt),
                      s.memoNo,
                      s.saleType,
                      s.customerName,
                      s.customerShop || '',
                      s.customerPhone || '',
                      s.district || '',
                      s.subtotal,
                      s.discount,
                      s.courierCharge,
                      s.grandTotal,
                      s.paidAmount,
                      s.dueAmount,
                      s.paymentMethod,
                      s.paymentStatus,
                    ])
                  )
                }
                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium border border-slate-200 dark:border-slate-700 rounded-lg hover:bg-slate-50 dark:hover:bg-slate-800"
              >
                <Download className="w-3.5 h-3.5" />
                {L('CSV এক্সপোর্ট', 'Export', 'CSV निर्यात', 'CSV برآمد')}
              </button>
              {isAdminView && (
                <button
                  type="button"
                  onClick={() => setCsvImportOpen(true)}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium border border-slate-200 dark:border-slate-700 rounded-lg hover:bg-slate-50 dark:hover:bg-slate-800"
                >
                  <Upload className="w-3.5 h-3.5" />
                  {L('ইমপোর্ট', 'Import', 'आयात', 'درآمد')}
                </button>
              )}
            </div>
          </div>

          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden">
            <div className="overflow-x-auto">
              <table className="w-full text-xs">
                <thead className="bg-slate-50 dark:bg-slate-950/60 text-slate-500 border-b border-slate-200 dark:border-slate-800">
                  <tr>
                    <th className="px-4 py-3 text-left font-medium">Memo &amp; Date</th>
                    <th className="px-4 py-3 text-left font-medium">Party &amp; District</th>
                    <th className="px-4 py-3 text-left font-medium">Courier / COD</th>
                    <th className="px-4 py-3 text-right font-medium">Grand Total</th>
                    <th className="px-4 py-3 text-right font-medium">Paid</th>
                    <th className="px-4 py-3 text-right font-medium">Status / Due</th>
                    <th className="px-4 py-3 text-right font-medium">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                  {filteredHistory.map((sale) => {
                    const isReturned = sale.paymentStatus === 'returned';
                    const isCodSettled =
                      sale.codStatus === 'received' ||
                      sale.codStatus === 'partial_received';
                    const hasPendingCod =
                      !isReturned &&
                      !isCodSettled &&
                      (sale.courierConditionAmount || 0) > 0 &&
                      sale.dueAmount > 0;
                    const codSettleAmount = Math.min(
                      sale.dueAmount,
                      sale.courierConditionAmount || sale.dueAmount
                    );

                    return (
                      <tr
                        key={sale.id}
                        className={`hover:bg-slate-50/70 dark:hover:bg-slate-800/40 ${
                          isReturned ? 'opacity-65' : ''
                        }`}
                      >
                        <td className="px-4 py-2.5">
                          <div className="font-mono font-bold text-slate-900 dark:text-white">
                            {sale.memoNo}
                          </div>
                          <div className="text-[11px] text-slate-500">
                            {sale.saleType}
                            {sale.branchName ? ` · ${sale.branchName}` : ''} · {formatDateTime(sale.createdAt)}
                          </div>
                        </td>
                        <td className="px-4 py-2.5">
                          <div className="font-medium text-slate-900 dark:text-white">
                            {sale.customerShop || sale.customerName}
                          </div>
                          <div className="text-[11px] text-slate-500">
                            {sale.district || 'Counter'} · {sale.items.length} items
                          </div>
                        </td>
                        <td className="px-4 py-2.5">
                          <div>{sale.courierName || 'Pickup'}</div>
                          <div className="text-[11px] font-mono text-slate-500">
                            {sale.courierSlipNo || '—'}
                            {(sale.courierConditionAmount || 0) > 0
                              ? ` · COD ${formatBdt(sale.courierConditionAmount || 0)}`
                              : ''}
                          </div>
                          {isCodSettled && (
                            <span className="inline-block mt-0.5 px-1.5 py-0.5 rounded bg-emerald-50 dark:bg-emerald-950/40 text-emerald-700 dark:text-emerald-300 text-[10px] font-semibold">
                              {sale.codStatus === 'partial_received' ? 'COD Partial' : 'COD Settled'}
                            </span>
                          )}
                          {sale.codStatus === 'returned' && !isReturned && (
                            <span className="inline-block mt-0.5 px-1.5 py-0.5 rounded bg-red-50 dark:bg-red-950/40 text-red-700 dark:text-red-300 text-[10px] font-semibold">
                              Parcel Returned
                            </span>
                          )}
                        </td>
                        <td className="px-4 py-2.5 text-right font-mono tabular-nums font-semibold">
                          {formatBdt(sale.grandTotal)}
                        </td>
                        <td className="px-4 py-2.5 text-right font-mono tabular-nums text-emerald-600">
                          {formatBdt(sale.paidAmount)}
                        </td>
                        <td
                          className={`px-4 py-2.5 text-right font-mono tabular-nums font-bold ${
                            isReturned
                              ? 'text-red-600 dark:text-red-400'
                              : sale.dueAmount > 0
                              ? 'text-amber-600 dark:text-amber-400'
                              : 'text-emerald-600'
                          }`}
                        >
                          {isReturned
                            ? 'Returned'
                            : sale.dueAmount > 0
                            ? formatBdt(sale.dueAmount)
                            : 'Paid'}
                        </td>
                        <td className="px-4 py-2.5 text-right">
                          <div className="inline-flex items-center justify-end gap-1.5">
                            {hasPendingCod ? (
                              <button
                                type="button"
                                disabled={busySaleId === sale.id}
                                onClick={async () => {
                                  setBusySaleId(sale.id);
                                  try {
                                    await updateSaleDispatchOrPayment(sale, {
                                      paidDelta: codSettleAmount,
                                    });
                                    await onRefresh();
                                  } finally {
                                    setBusySaleId('');
                                  }
                                }}
                                className="px-2 py-1 text-[11px] font-medium bg-blue-50 dark:bg-blue-950/40 text-blue-700 dark:text-blue-300 border border-blue-200 dark:border-blue-800 rounded whitespace-nowrap disabled:opacity-50"
                              >
                                COD Received
                              </button>
                            ) : (
                              !isReturned &&
                              sale.dueAmount > 0 && (
                                <button
                                  type="button"
                                  disabled={busySaleId === sale.id}
                                  onClick={async () => {
                                    setBusySaleId(sale.id);
                                    try {
                                      await updateSaleDispatchOrPayment(sale, {
                                        paidDelta: sale.dueAmount,
                                      });
                                      await onRefresh();
                                    } finally {
                                      setBusySaleId('');
                                    }
                                  }}
                                  className="px-2 py-1 text-[11px] font-medium bg-emerald-50 dark:bg-emerald-950/40 text-emerald-700 dark:text-emerald-300 border border-emerald-200 dark:border-emerald-800 rounded whitespace-nowrap disabled:opacity-50"
                                >
                                  Mark Paid
                                </button>
                              )
                            )}

                            <a
                              href={buildWhatsAppUrl(
                                sale.customerPhone,
                                buildMemoWhatsAppText(sale, settings.shopName, {
                                  paymentBkashNagad: settings.paymentBkashNagad,
                                  memoFooterText: settings.memoFooterText,
                                  phone: settings.phone,
                                  lang,
                                })
                              )}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="inline-flex items-center gap-1 px-2 py-1 bg-emerald-600 hover:bg-emerald-700 text-white rounded text-[11px] font-medium whitespace-nowrap"
                              title="Send Memo on WhatsApp"
                            >
                              <MessageCircle className="w-3 h-3" />
                              WA
                            </a>

                            <button
                              type="button"
                              onClick={() => onPrintSale(sale, 'a4')}
                              className="inline-flex items-center gap-1 px-2.5 py-1 border border-slate-200 dark:border-slate-700 rounded hover:bg-slate-100 dark:hover:bg-slate-800 whitespace-nowrap"
                            >
                              <Printer className="w-3.5 h-3.5" />
                              Print
                            </button>

                            <button
                              type="button"
                              onClick={() => onPrintSale(sale, 'challan')}
                              className="inline-flex items-center gap-1 px-2 py-1 border border-amber-300 dark:border-amber-800 bg-amber-50 dark:bg-amber-950/30 text-amber-800 dark:text-amber-300 rounded hover:bg-amber-100 whitespace-nowrap"
                              title="Print Price-Free Delivery Challan"
                            >
                              <Truck className="w-3.5 h-3.5" />
                              Challan
                            </button>

                            {!isReturned && (
                              <button
                                type="button"
                                onClick={() => setPartialReturnSale(sale)}
                                className="inline-flex items-center gap-1 px-2 py-1 border border-blue-300 dark:border-blue-800 bg-blue-50 dark:bg-blue-950/30 text-blue-700 dark:text-blue-300 rounded hover:bg-blue-100 whitespace-nowrap"
                                title={L('আংশিক রিটার্ন / ক্রেডিট নোট', 'Partial Return / Credit Note', 'आंशिक रिटर्न', 'جزوی ریٹرن')}
                              >
                                <RotateCcw className="w-3 h-3" />
                                {L('রিটার্ন', 'Return', 'रिटर्न', 'ریٹرن')}
                              </button>
                            )}

                            {isAdminView && !isReturned && (
                              confirmReturnId === sale.id ? (
                                <button
                                  type="button"
                                  disabled={busySaleId === sale.id}
                                  onClick={async () => {
                                    setBusySaleId(sale.id);
                                    try {
                                      await reverseSaleMemo(sale, uid);
                                      setConfirmReturnId('');
                                      await onRefresh();
                                    } finally {
                                      setBusySaleId('');
                                    }
                                  }}
                                  className="inline-flex items-center gap-1 px-2 py-1 bg-red-600 text-white rounded text-[11px] font-semibold whitespace-nowrap disabled:opacity-50"
                                >
                                  Confirm?
                                </button>
                              ) : (
                                <button
                                  type="button"
                                  onClick={() => setConfirmReturnId(sale.id)}
                                  className="p-1 border border-slate-200 dark:border-slate-700 rounded text-slate-500 hover:text-red-600 hover:border-red-300"
                                  title="Return Memo & Restore Stock"
                                >
                                  <RotateCcw className="w-3.5 h-3.5" />
                                </button>
                              )
                            )}
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                  {filteredHistory.length === 0 && (
                    <tr>
                      <td colSpan={7} className="px-4 py-10 text-center text-slate-500">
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

      <CameraScannerModal
        open={showCamera}
        onClose={() => setShowCamera(false)}
        onDetected={handleBarcodeMatch}
      />

      <CsvImportModal
        open={csvImportOpen}
        onClose={() => setCsvImportOpen(false)}
        lang={lang}
        title={L(
          'পুরোনো বিক্রয় মেমো ইমপোর্ট (CSV)',
          'Bulk Import Sales Memos (CSV)',
          'पुराने बिक्री मेमो आयात करें (CSV)',
          'پرانے سیلز میمو درآمد کریں (CSV)'
        )}
        subtitle={L(
          'পূর্ববর্তী বিক্রয় বা ইনভয়েস রেকর্ড CSV থেকে সংরক্ষণ করুন।',
          'Import historical sales invoices/memos from Excel or CSV.',
          'Excel या CSV से पुराने बिक्री इनवॉइस/मेमो आयात करें।',
          'Excel یا CSV سے پرانے سیلز انوائس/میمو درآمد کریں۔'
        )}
        templateFilename="hishabdesk_sales_template.csv"
        templateHeaders={[
          'Memo No',
          'Type',
          'Customer Name',
          'Shop',
          'Phone',
          'District',
          'Item Summary',
          'Qty',
          'Unit Price',
          'Discount',
          'Courier Charge',
          'Paid Amount',
          'Payment Method',
          'Notes',
        ]}
        templateSampleRows={[
          ['HD-0901', 'wholesale', 'Md. Rahim', 'Rahim Store', '01711002233', 'Dhaka', 'Assorted Goods', 10, 500, 0, 120, 5120, 'Cash', 'Opening history'],
        ]}
        previewColumns={[
          { key: 'memoNo', label: 'Memo No' },
          { key: 'customerName', label: 'Customer' },
          { key: 'saleType', label: 'Type' },
          { key: 'unitPrice', label: 'Unit Price', align: 'right' },
          { key: 'paidAmount', label: 'Paid', align: 'right' },
        ]}
        parseRows={(rows) => {
          const firstLower = rows[0].map((c) => c.toLowerCase());
          const hasHeader = firstLower.some(
            (c) => c.includes('memo') || c.includes('customer') || c.includes('price')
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
            const memoNo = (r[col(['memo', 'invoice'], 0)] || '').trim();
            const customerName = (r[col(['customer', 'name'], 2)] || 'Walk-in Customer').trim();
            if (!memoNo) {
              skippedCount += 1;
              continue;
            }
            items.push({
              memoNo,
              saleType: (r[col(['type'], 1)] || 'retail').trim(),
              customerName,
              customerShop: (r[col(['shop'], 3)] || '').trim(),
              customerPhone: (r[col(['phone'], 4)] || '').trim(),
              district: (r[col(['district'], 5)] || '').trim(),
              itemName: (r[col(['item', 'summary'], 6)] || 'Imported Sale Item').trim(),
              qty: Math.max(1, Number(r[col(['qty'], 7)]) || 1),
              unitPrice: Math.max(0, Number(r[col(['price', 'subtotal', 'total'], 8)]) || 0),
              discount: Math.max(0, Number(r[col(['discount'], 9)]) || 0),
              courierCharge: Math.max(0, Number(r[col(['courier'], 10)]) || 0),
              paidAmount: Math.max(0, Number(r[col(['paid'], 11)]) || 0),
              paymentMethod: (r[col(['method'], 12)] || 'Cash').trim(),
              notes: (r[col(['note'], 13)] || '').trim(),
            });
          }
          return { items, skippedCount };
        }}
        onImport={async (items) => {
          const count = await saveSalesBulk(
            orgId,
            uid,
            userName,
            items as Parameters<typeof saveSalesBulk>[3]
          );
          await onRefresh();
          return count;
        }}
      />
      <SaleReturnModal
        open={Boolean(partialReturnSale)}
        onClose={() => setPartialReturnSale(null)}
        lang={lang}
        orgId={orgId}
        uid={uid}
        userName={userName}
        sale={partialReturnSale}
        products={products}
        dealers={dealers}
        existingReturns={saleReturns}
        onCompleted={async () => {
          setSubTab('returns');
          await onRefresh();
        }}
      />
    </div>
  );
}
