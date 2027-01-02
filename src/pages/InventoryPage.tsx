import {
  AlertTriangle,
  ArrowRightLeft,
  BarChart3,
  Building2,
  Camera,
  Check,
  ClipboardCheck,
  Copy,
  Download,
  Edit3,
  History,
  Layers,
  List,
  Minus,
  MonitorSmartphone,
  Package,
  PackagePlus,
  Plus,
  Printer,
  ScanBarcode,
  ScanLine,
  Search,
  Table2,
  Trash2,
  Upload,
  X,
} from 'lucide-react';
import { useEffect, useMemo, useRef, useState } from 'react';
import {
  BatchSerialModal,
  InventoryAnalyticsPanel,
  ProductBundlesPanel,
  StockCardModal,
  StocktakePanel,
} from '../components/AdvancedInventoryPanels';
import { CameraScannerModal, useBarcodeWedge } from '../components/BarcodeTools';
import { CsvColumnMapperBox } from '../components/CsvColumnMapperBox';
import { PrintBarcodeLabelsModal } from '../components/PrintCenter';
import { PurchaseMemoScannerModal } from '../components/PurchaseMemoScannerModal';
import { ButtonHint } from '../components/UserManualCenter';
import { getBusinessPreset, getPresetLabel, type BusinessPreset } from '../config/businessPresets';
import { useBackHandler } from '../hooks/useMobileBack';
import { makeL, useT } from '../i18n';
import {
  createStockTransfer,
  deleteBranch,
  deleteProductById,
  quickAdjustProductStock,
  saveBranch,
  saveProduct,
  saveProductsBulk,
} from '../services/erpService';
import type {
  Branch,
  BranchType,
  ChinaShipment,
  LangCode,
  LocalPurchase,
  PartType,
  Product,
  ProductBundle,
  PurchaseReturn,
  QualityGrade,
  SaleMemo,
  StockAdjustment,
  StockMovement,
  StockTransfer,
  StockTransferItem,
  Supplier,
} from '../types';
import {
  detectCsvDelimiter,
  exportCsvFile,
  formatBdt,
  formatDateTime,
  formatRmb,
  generateBarcodeDigits,
  getActiveCurrencySymbol,
  normalizeFlexibleDate,
  parseCsvRows,
  parseFlexibleNumber,
  type CsvDelimiter,
} from '../utils/format';
import {
  applySavedCsvMappingPreset,
  autoMapHeaders,
  detectLikelyHeaderRow,
  INVENTORY_CSV_FIELDS,
  remapRowsToTemplate,
  saveCsvMappingPreset,
} from '../utils/csvSmartMapper';
import { formatUserError } from '../utils/friendlyError';
import { getDaysUntilExpiry, getExpiryStatus } from '../utils/digitalMemo';

interface InventoryPageProps {
  lang: LangCode;
  isAdminView: boolean;
  orgId: string;
  uid: string;
  userName: string;
  shopName?: string;
  businessPreset?: BusinessPreset;
  defaultRmbRate: number;
  products: Product[];
  branches: Branch[];
  stockTransfers: StockTransfer[];
  sales?: SaleMemo[];
  purchases?: LocalPurchase[];
  purchaseReturns?: PurchaseReturn[];
  shipments?: ChinaShipment[];
  stockAdjustments?: StockAdjustment[];
  stockMovements?: StockMovement[];
  bundles?: ProductBundle[];
  suppliers?: Supplier[];
  assignedBranchId?: string;
  onRefresh: () => Promise<void>;
}

type StockFilter = 'all' | 'in_stock' | 'low' | 'out' | 'expiring';

export function InventoryPage({
  lang,
  isAdminView,
  orgId,
  uid,
  userName,
  shopName,
  businessPreset,
  defaultRmbRate,
  products,
  branches,
  stockTransfers,
  sales = [],
  purchases = [],
  purchaseReturns = [],
  shipments = [],
  stockAdjustments = [],
  stockMovements = [],
  bundles = [],
  suppliers = [],
  assignedBranchId = '',
  onRefresh,
}: InventoryPageProps) {
  const t = useT(lang);
  const L = makeL(lang);
  const curSym = getActiveCurrencySymbol();
  const preset = businessPreset || getBusinessPreset('mobile_parts');
  const isBranchLocked = Boolean(assignedBranchId);
  const [subTab, setSubTab] = useState<'catalog' | 'branches' | 'stocktake' | 'analytics' | 'bundles'>('catalog');
  const [stockCardProduct, setStockCardProduct] = useState<Product | null>(null);
  const [batchModalProduct, setBatchModalProduct] = useState<Product | null>(null);
  const [search, setSearch] = useState('');
  const [scanNotice, setScanNotice] = useState('');
  const [restockTarget, setRestockTarget] = useState<Product | null>(null);
  const [restockQty, setRestockQty] = useState(1);
  const [restockBusy, setRestockBusy] = useState(false);
  const [scanModeForCamera, setScanModeForCamera] = useState<'search' | 'add'>('add');
  const modelInputRef = useRef<HTMLInputElement | null>(null);
  const [brandFilter, setBrandFilter] = useState('all');
  const [gradeFilter, setGradeFilter] = useState('all');
  const [stockFilter, setStockFilter] = useState<StockFilter>('all');
  const [productViewMode, setProductViewMode] = useState<'auto' | 'sheet' | 'list'>(() => {
    try {
      const saved = localStorage.getItem('hishabdesk_inv_view_mode');
      if (saved === 'auto' || saved === 'sheet' || saved === 'list') return saved;
    } catch {
      // ignore storage errors
    }
    return 'auto';
  });
  const setAndSaveViewMode = (mode: 'auto' | 'sheet' | 'list') => {
    setProductViewMode(mode);
    try {
      localStorage.setItem('hishabdesk_inv_view_mode', mode);
    } catch {
      // ignore storage errors
    }
  };
  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  const [showCamera, setShowCamera] = useState(false);
  const [showLabels, setShowLabels] = useState(false);
  const [editing, setEditing] = useState<Product | null>(null);
  const [modalOpen, setModalOpen] = useState(false);
  const [saving, setSaving] = useState(false);
  const [adjustBusyId, setAdjustBusyId] = useState('');
  const [reorderOpen, setReorderOpen] = useState(false);
  const [reorderCopied, setReorderCopied] = useState(false);

  // Branch & Stock Transfer state
  const [branchModalOpen, setBranchModalOpen] = useState(false);
  const [branchName, setBranchName] = useState('');
  const [branchType, setBranchType] = useState<BranchType>('Godown');
  const [branchAddress, setBranchAddress] = useState('');
  const [branchPhone, setBranchPhone] = useState('');
  const [fromBranchId, setFromBranchId] = useState('');
  const [toBranchId, setToBranchId] = useState('');
  const [transferSearch, setTransferSearch] = useState('');
  const [transferItems, setTransferItems] = useState<StockTransferItem[]>([]);
  const [transferNotes, setTransferNotes] = useState('');
  const [transferBusy, setTransferBusy] = useState(false);
  const [transferMsg, setTransferMsg] = useState('');

  // Bulk CSV Import & Memo Photo Scanner state
  const [csvModalOpen, setCsvModalOpen] = useState(false);
  const [memoScanOpen, setMemoScanOpen] = useState(false);

  useBackHandler(modalOpen, () => setModalOpen(false));
  useBackHandler(reorderOpen, () => setReorderOpen(false));
  useBackHandler(branchModalOpen, () => setBranchModalOpen(false));
  useBackHandler(csvModalOpen, () => setCsvModalOpen(false));
  const [csvRawText, setCsvRawText] = useState('');
  const [csvDelimiter, setCsvDelimiter] = useState<CsvDelimiter | 'auto'>('auto');
  const [csvHeaderOverride, setCsvHeaderOverride] = useState<{ hasHeader: boolean; rowIndex: number } | null>(null);
  const [csvMapping, setCsvMapping] = useState<Record<string, number>>({});
  const [csvUsedPreset, setCsvUsedPreset] = useState(false);
  const [csvDefaultBrand, setCsvDefaultBrand] = useState('');
  const [csvDefaultCategory, setCsvDefaultCategory] = useState('');
  const [csvDefaultVariant, setCsvDefaultVariant] = useState('');
  const [csvTargetBranchId, setCsvTargetBranchId] = useState('');
  const [csvBusy, setCsvBusy] = useState(false);
  const [csvStatus, setCsvStatus] = useState('');
  const [csvIsError, setCsvIsError] = useState(false);

  // Form states
  const [sku, setSku] = useState('');
  const [barcode, setBarcode] = useState('');
  const [brand, setBrand] = useState<string>('Samsung');
  const [modelName, setModelName] = useState('');
  const [partType, setPartType] = useState<PartType>('Full Display');
  const [qualityGrade, setQualityGrade] = useState<QualityGrade>('Incell');
  const [colorVariant, setColorVariant] = useState('Black');
  const [rackLocation, setRackLocation] = useState('');
  const [chinaPriceRmb, setChinaPriceRmb] = useState(0);
  const [landedCostBdt, setLandedCostBdt] = useState(0);
  const [wholesalePrice, setWholesalePrice] = useState(0);
  const [dealerMinPrice, setDealerMinPrice] = useState(0);
  const [retailPrice, setRetailPrice] = useState(0);
  const [stockQty, setStockQty] = useState(0);
  const [damagedQty, setDamagedQty] = useState(0);
  const [reorderLevel, setReorderLevel] = useState(10);
  const [warrantyDays, setWarrantyDays] = useState(7);
  const [batchNo, setBatchNo] = useState('');
  const [expiryDate, setExpiryDate] = useState('');
  const [trackSerial, setTrackSerial] = useState(false);
  const [baseUnit, setBaseUnit] = useState('pcs');
  const [purchaseUnit, setPurchaseUnit] = useState('');
  const [unitConversionFactor, setUnitConversionFactor] = useState(1);
  const [supplierName, setSupplierName] = useState('');

  const expiringProductsCount = useMemo(
    () =>
      products.filter((p) => {
        const st = getExpiryStatus(p.expiryDate);
        return st === 'expired' || st === 'expiring_soon';
      }).length,
    [products]
  );

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return products.filter((p) => {
      if (brandFilter !== 'all' && p.brand !== brandFilter) return false;
      if (gradeFilter !== 'all' && p.qualityGrade !== gradeFilter) return false;
      if (stockFilter === 'in_stock' && p.stockQty <= p.reorderLevel) return false;
      if (stockFilter === 'low' && (p.stockQty === 0 || p.stockQty > p.reorderLevel)) return false;
      if (stockFilter === 'out' && p.stockQty > 0) return false;
      if (stockFilter === 'expiring') {
        const st = getExpiryStatus(p.expiryDate);
        if (st !== 'expired' && st !== 'expiring_soon') return false;
      }
      if (!q) return true;
      return (
        p.modelName.toLowerCase().includes(q) ||
        p.sku.toLowerCase().includes(q) ||
        p.barcode.toLowerCase().includes(q) ||
        p.brand.toLowerCase().includes(q) ||
        (p.rackLocation || '').toLowerCase().includes(q) ||
        (p.batchNo || '').toLowerCase().includes(q)
      );
    });
  }, [products, search, brandFilter, gradeFilter, stockFilter]);

  const availableBrands = useMemo(
    () =>
      Array.from(
        new Set([...preset.brands, ...products.map((p) => p.brand).filter(Boolean)])
      ),
    [preset.brands, products]
  );

  const availableCategories = useMemo(
    () =>
      Array.from(
        new Set([...preset.categories, ...products.map((p) => p.partType).filter(Boolean)])
      ),
    [preset.categories, products]
  );

  const availableVariants = useMemo(
    () =>
      Array.from(
        new Set([...preset.variants, ...products.map((p) => p.qualityGrade).filter(Boolean)])
      ),
    [preset.variants, products]
  );

  const openNewModal = (prefillBarcode?: string) => {
    setEditing(null);
    const cleanCode = (prefillBarcode || '').trim();
    setSku(`${preset.defaultSkuPrefix}-${Math.floor(1000 + Math.random() * 8999)}`);
    setBarcode(cleanCode || generateBarcodeDigits());
    setBrand(preset.brands[0] || 'General');
    setModelName('');
    setPartType(preset.categories[0] || 'General');
    setQualityGrade(preset.variants[0] || 'Standard');
    setColorVariant('Standard');
    setRackLocation('A-01');
    setChinaPriceRmb(0);
    setLandedCostBdt(0);
    setWholesalePrice(0);
    setDealerMinPrice(0);
    setRetailPrice(0);
    setStockQty(cleanCode ? 1 : 0);
    setDamagedQty(0);
    setReorderLevel(10);
    setWarrantyDays(preset.defaultWarrantyDays);
    setBatchNo('');
    setExpiryDate('');
    setTrackSerial(false);
    setBaseUnit(preset.defaultUnit || 'pcs');
    setPurchaseUnit('');
    setUnitConversionFactor(1);
    setSupplierName('');
    setModalOpen(true);
    setTimeout(() => {
      modelInputRef.current?.focus();
    }, 80);
  };

  const handleBarcodeScan = (rawCode: string) => {
    const code = rawCode.trim();
    if (!code) return;
    const lowered = code.toLowerCase();
    const matched = products.find(
      (p) =>
        p.barcode.trim().toLowerCase() === lowered ||
        p.sku.trim().toLowerCase() === lowered
    );
    if (matched) {
      setSearch(matched.sku);
      if (isAdminView) {
        setRestockTarget(matched);
        setRestockQty(1);
        setScanNotice(
          L(
            `বারকোড পাওয়া গেছে: ${matched.brand} ${matched.modelName} (স্টক: ${matched.stockQty})`,
            `Found existing SKU: ${matched.brand} ${matched.modelName} (Stock: ${matched.stockQty})`,
            `बारकोड मिला: ${matched.brand} ${matched.modelName} (स्टॉक: ${matched.stockQty})`,
            `بارکوڈ مل گیا: ${matched.brand} ${matched.modelName} (اسٹاک: ${matched.stockQty})`
          )
        );
      } else {
        setScanNotice(
          `${matched.brand} ${matched.modelName} · ${matched.stockQty} ${preset.defaultUnit}`
        );
      }
      return;
    }

    if (isAdminView) {
      setScanNotice(
        L(
          `নতুন বারকোড (${code}) পাওয়া গেছে — প্রোডাক্ট তথ্য দিয়ে সেভ করুন!`,
          `New barcode (${code}) ready — enter product details and save!`,
          `नया बारकोड (${code}) तैयार — उत्पाद विवरण दर्ज करके सहेजें!`,
          `نیا بارکوڈ (${code}) تیار — پروڈکٹ تفصیلات درج کر کے محفوظ کریں!`
        )
      );
      openNewModal(code);
    } else {
      setSearch(code);
      setScanNotice(
        L(
          `এই বারকোড (${code}) স্টকে নেই। নতুন পণ্য যোগ করতে অ্যাডমিন অ্যাক্সেস প্রয়োজন।`,
          `Barcode ${code} not found in stock.`,
          `बारकोड ${code} स्टॉक में नहीं मिला।`,
          `بارکوڈ ${code} اسٹاک میں نہیں ملا۔`
        )
      );
    }
  };

  useBarcodeWedge(
    handleBarcodeScan,
    subTab === 'catalog' && !modalOpen && !csvModalOpen && !showCamera && !restockTarget
  );

  const handleConfirmRestock = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!restockTarget || restockQty === 0) return;
    setRestockBusy(true);
    try {
      await quickAdjustProductStock(restockTarget, restockQty, 0, defaultBranch?.id);
      setScanNotice(
        L(
          `সফলভাবে ${restockTarget.modelName} এর স্টক ${restockQty > 0 ? `+${restockQty}` : restockQty} আপডেট হয়েছে।`,
          `Stock updated for ${restockTarget.modelName} (${restockQty > 0 ? `+${restockQty}` : restockQty}).`,
          `${restockTarget.modelName} का स्टॉक (${restockQty > 0 ? `+${restockQty}` : restockQty}) अपडेट हुआ।`,
          `${restockTarget.modelName} کا اسٹاک (${restockQty > 0 ? `+${restockQty}` : restockQty}) اپ ڈیٹ ہو گیا۔`
        )
      );
      setRestockTarget(null);
      await onRefresh();
    } finally {
      setRestockBusy(false);
    }
  };

  const openEditModal = (p: Product) => {
    setEditing(p);
    setSku(p.sku);
    setBarcode(p.barcode);
    setBrand(p.brand);
    setModelName(p.modelName);
    setPartType(p.partType);
    setQualityGrade(p.qualityGrade);
    setColorVariant(p.colorVariant || 'Black');
    setRackLocation(p.rackLocation || '');
    setChinaPriceRmb(p.chinaPriceRmb);
    setLandedCostBdt(p.landedCostBdt);
    setWholesalePrice(p.wholesalePrice);
    setDealerMinPrice(p.dealerMinPrice ?? p.wholesalePrice);
    setRetailPrice(p.retailPrice);
    setStockQty(p.stockQty);
    setDamagedQty(p.damagedQty);
    setReorderLevel(p.reorderLevel);
    setWarrantyDays(p.warrantyDays);
    setBatchNo(p.batchNo || '');
    setExpiryDate(p.expiryDate || '');
    setTrackSerial(Boolean(p.trackSerial));
    setBaseUnit(p.baseUnit || preset.defaultUnit || 'pcs');
    setPurchaseUnit(p.purchaseUnit || '');
    setUnitConversionFactor(Math.max(1, Number(p.unitConversionFactor) || 1));
    setSupplierName(p.supplierName || '');
    setModalOpen(true);
  };

  const handleRmbAutoCalc = (rmb: number) => {
    setChinaPriceRmb(rmb);
    // Typical China air freight + clearing overhead ~12% + 60 BDT/pc estimate
    const estimated = Math.round(rmb * defaultRmbRate * 1.1 + 50);
    setLandedCostBdt(estimated);
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!modelName.trim() || !sku.trim()) return;
    setSaving(true);
    try {
      await saveProduct(
        orgId,
        {
          sku,
          barcode: barcode || sku,
          brand,
          modelName,
          partType,
          qualityGrade,
          colorVariant,
          rackLocation,
          chinaPriceRmb,
          landedCostBdt,
          wholesalePrice,
          dealerMinPrice,
          retailPrice,
          stockQty,
          damagedQty,
          reorderLevel,
          warrantyDays,
          batchNo,
          expiryDate,
          trackSerial,
          baseUnit: baseUnit.trim() || 'pcs',
          purchaseUnit: purchaseUnit.trim(),
          unitConversionFactor: Math.max(1, Number(unitConversionFactor) || 1),
          supplierName,
          createdBy: editing ? editing.createdBy : uid,
        },
        editing?.id,
        editing || undefined,
        defaultBranch?.id
      );
      setModalOpen(false);
      await onRefresh();
    } finally {
      setSaving(false);
    }
  };

  const handleDelete = async (p: Product) => {
    await deleteProductById(p.id);
    await onRefresh();
  };

  const handleQuickStock = async (p: Product, delta: number) => {
    if (!isAdminView) return;
    setAdjustBusyId(p.id);
    try {
      await quickAdjustProductStock(p, delta, 0, defaultBranch?.id);
      await onRefresh();
    } finally {
      setAdjustBusyId('');
    }
  };

  const lowStockProducts = useMemo(
    () =>
      products
        .filter((p) => p.stockQty <= p.reorderLevel)
        .sort((a, b) => a.stockQty - b.stockQty),
    [products]
  );

  const toggleSelect = (id: string) => {
    setSelectedIds((prev) =>
      prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]
    );
  };

  const handleExport = () => {
    const headers = [
      'SKU',
      'Barcode',
      'Brand',
      'Model',
      'Part Type',
      'Quality Grade',
      'Rack',
      ...(isAdminView ? ['China RMB', 'Landed BDT'] : []),
      'Wholesale BDT',
      'Retail BDT',
      'Stock Qty',
      'Damaged Qty',
      'Warranty Days',
      'Batch No',
      'Expiry Date',
      'Track Serial',
    ];
    const rows = filtered.map((p) => [
      p.sku,
      p.barcode,
      p.brand,
      p.modelName,
      p.partType,
      p.qualityGrade,
      p.rackLocation || '',
      ...(isAdminView ? [p.chinaPriceRmb, p.landedCostBdt] : []),
      p.wholesalePrice,
      p.retailPrice,
      p.stockQty,
      p.damagedQty,
      p.warrantyDays,
      p.batchNo || '',
      p.expiryDate || '',
      p.trackSerial ? 'yes' : 'no',
    ]);
    exportCsvFile('hishabdesk_inventory.csv', headers, rows);
  };

  const csvDetectedDelimiter = useMemo(
    () => (csvRawText.trim() ? detectCsvDelimiter(csvRawText) : ','),
    [csvRawText]
  );

  const csvRawRows = useMemo(() => {
    if (!csvRawText.trim()) return [] as string[][];
    return parseCsvRows(csvRawText, csvDelimiter === 'auto' ? undefined : csvDelimiter);
  }, [csvRawText, csvDelimiter]);

  const csvAutoHeaderInfo = useMemo(
    () => detectLikelyHeaderRow(csvRawRows, INVENTORY_CSV_FIELDS),
    [csvRawRows]
  );

  const csvEffectiveHasHeader = csvHeaderOverride
    ? csvHeaderOverride.hasHeader
    : csvAutoHeaderInfo.hasHeader;
  const csvEffectiveHeaderRowIndex = csvHeaderOverride
    ? Math.min(csvHeaderOverride.rowIndex, Math.max(0, csvRawRows.length - 1))
    : csvAutoHeaderInfo.headerRowIndex;

  useEffect(() => {
    if (csvRawRows.length === 0) {
      setCsvMapping({});
      setCsvUsedPreset(false);
      return;
    }
    const headers = csvEffectiveHasHeader
      ? csvRawRows[csvEffectiveHeaderRowIndex] || []
      : csvRawRows[0] || [];
    const autoMap = autoMapHeaders(headers, INVENTORY_CSV_FIELDS, csvEffectiveHasHeader);
    if (csvEffectiveHasHeader) {
      const restored = applySavedCsvMappingPreset(
        'inventory_products',
        headers,
        INVENTORY_CSV_FIELDS,
        autoMap
      );
      if (restored) {
        setCsvMapping(restored);
        setCsvUsedPreset(true);
        return;
      }
    }
    setCsvMapping(autoMap);
    setCsvUsedPreset(false);
  }, [csvRawRows, csvEffectiveHasHeader, csvEffectiveHeaderRowIndex]);

  const { parsedCsvProducts, csvSkippedCount } = useMemo(() => {
    if (csvRawRows.length === 0) {
      return {
        parsedCsvProducts: [] as Omit<Product, 'id' | 'orgId' | 'createdAt' | 'updatedAt'>[],
        csvSkippedCount: 0,
      };
    }

    const dataRows = csvEffectiveHasHeader
      ? csvRawRows.slice(csvEffectiveHeaderRowIndex + 1)
      : csvRawRows;

    const remapped = remapRowsToTemplate(dataRows, csvMapping, INVENTORY_CSV_FIELDS);
    const items: Omit<Product, 'id' | 'orgId' | 'createdAt' | 'updatedAt'>[] = [];
    let skipped = 0;

    const activeBranchId =
      csvTargetBranchId ||
      (branches.length === 1 ? branches[0].id : '');

    const fallbackBrand = csvDefaultBrand.trim() || preset.brands[0] || 'General';
    const fallbackCategory = csvDefaultCategory.trim() || preset.categories[0] || 'General';
    const fallbackVariant = csvDefaultVariant.trim() || preset.variants[0] || 'Standard';

    remapped.forEach((cols, idx) => {
      const [
        rawSkuVal,
        rawBarVal,
        rawBrandVal,
        rawModelVal,
        rawPartVal,
        rawGradeVal,
        rawRackVal,
        rawRmbVal,
        rawLandedVal,
        rawWholeVal,
        rawRetailVal,
        rawStockVal,
        rawWarVal,
        rawBatchVal,
        rawExpVal,
        rawSerialVal,
      ] = cols;

      const modelName = (rawModelVal || '').trim().slice(0, 140);
      if (!modelName) {
        skipped += 1;
        return;
      }

      const rawSku = (
        rawSkuVal || `${preset.defaultSkuPrefix}-${Date.now().toString().slice(-4)}${idx}`
      )
        .trim()
        .slice(0, 64);
      const rawBarcode = (rawBarVal || generateBarcodeDigits()).trim().slice(0, 64);
      const rawBrand = (rawBrandVal || fallbackBrand).trim().slice(0, 60);
      const rawPart = (rawPartVal || fallbackCategory).trim().slice(0, 60) || 'General';
      const rawGrade = (rawGradeVal || fallbackVariant).trim().slice(0, 60) || 'Standard';

      const rmb = Math.max(0, parseFlexibleNumber(rawRmbVal));
      const rawLanded = Math.max(0, parseFlexibleNumber(rawLandedVal));
      const rawWhole = Math.max(0, parseFlexibleNumber(rawWholeVal));
      const rawRetail = Math.max(0, parseFlexibleNumber(rawRetailVal));

      const landed =
        rawLanded > 0
          ? rawLanded
          : rmb > 0
            ? Math.round(rmb * defaultRmbRate * 1.1 + 50)
            : 0;
      const wholesale =
        rawWhole > 0
          ? rawWhole
          : landed > 0
            ? Math.round(landed * 1.2)
            : rawRetail > 0
              ? rawRetail
              : 0;
      const retail =
        rawRetail > 0
          ? rawRetail
          : wholesale > 0
            ? Math.round(wholesale * 1.25)
            : 0;

      const stockQty = Math.max(0, Math.round(parseFlexibleNumber(rawStockVal)));
      const warrantyDays = Math.min(
        365,
        Math.max(0, Math.round(parseFlexibleNumber(rawWarVal) || preset.defaultWarrantyDays))
      );
      const batchRaw = (rawBatchVal || '').trim().slice(0, 60);
      const expRaw = normalizeFlexibleDate(rawExpVal);
      const serialRaw = (rawSerialVal || '').trim().toLowerCase();

      items.push({
        sku: rawSku,
        barcode: rawBarcode,
        brand: rawBrand,
        modelName,
        partType: rawPart,
        qualityGrade: rawGrade,
        colorVariant: 'Black',
        rackLocation: (rawRackVal || 'A-01').trim().slice(0, 40),
        chinaPriceRmb: rmb,
        landedCostBdt: landed,
        wholesalePrice: wholesale,
        dealerMinPrice: Math.round(wholesale * 0.95),
        retailPrice: retail,
        stockQty,
        damagedQty: 0,
        reorderLevel: 10,
        warrantyDays,
        batchNo: batchRaw,
        expiryDate: expRaw,
        trackSerial:
          serialRaw === 'yes' || serialRaw === 'true' || serialRaw === '1' || serialRaw === 'হ্যাঁ',
        ...(activeBranchId ? { branchStocks: { [activeBranchId]: stockQty } } : {}),
        supplierName: 'CSV Bulk Import',
        createdBy: uid,
      });
    });

    return { parsedCsvProducts: items, csvSkippedCount: skipped };
  }, [
    csvRawRows,
    csvEffectiveHasHeader,
    csvEffectiveHeaderRowIndex,
    csvMapping,
    csvDefaultBrand,
    csvDefaultCategory,
    csvDefaultVariant,
    csvTargetBranchId,
    branches,
    preset.defaultSkuPrefix,
    preset.brands,
    preset.categories,
    preset.variants,
    preset.defaultWarrantyDays,
    defaultRmbRate,
    uid,
  ]);

  const handleConfirmCsvImport = async () => {
    if (parsedCsvProducts.length === 0) return;
    setCsvBusy(true);
    setCsvStatus('');
    setCsvIsError(false);
    try {
      if (csvEffectiveHasHeader && csvRawRows[csvEffectiveHeaderRowIndex]) {
        saveCsvMappingPreset(
          'inventory_products',
          csvRawRows[csvEffectiveHeaderRowIndex],
          csvMapping
        );
      }
      const count = await saveProductsBulk(orgId, uid, parsedCsvProducts);
      setCsvStatus(
        L(
          `সফলভাবে ${count}টি পণ্য স্টকে যুক্ত হয়েছে!`,
          `Successfully imported ${count} SKUs into inventory.`,
          `सफलतापूर्वक ${count} उत्पाद स्टॉक में जुड़ गए।`,
          `کامیابی سے ${count} پروڈکٹس اسٹاک میں شامل ہو گئیں۔`
        )
      );
      setCsvRawText('');
      setCsvHeaderOverride(null);
      await onRefresh();
    } catch (err) {
      setCsvIsError(true);
      setCsvStatus(formatUserError(err, lang));
    } finally {
      setCsvBusy(false);
    }
  };

  const labelProducts =
    selectedIds.length > 0
      ? products.filter((p) => selectedIds.includes(p.id))
      : filtered.slice(0, 12);

  const defaultBranch = useMemo(
    () => branches.find((b) => b.isDefault) || branches[0] || null,
    [branches]
  );

  const getProductBranchQty = (p: Product, branchId: string): number => {
    if (p.branchStocks && Object.keys(p.branchStocks).length > 0) {
      return Math.max(0, p.branchStocks[branchId] || 0);
    }
    return defaultBranch && defaultBranch.id === branchId ? p.stockQty : 0;
  };

  const transferCatalog = useMemo(() => {
    const q = transferSearch.trim().toLowerCase();
    const list = q
      ? products.filter(
          (p) =>
            p.modelName.toLowerCase().includes(q) ||
            p.sku.toLowerCase().includes(q) ||
            p.brand.toLowerCase().includes(q)
        )
      : products;
    return list.slice(0, 30);
  }, [products, transferSearch]);

  const handleQuickSetupBranches = async () => {
    if (!isAdminView) return;
    setTransferBusy(true);
    try {
      await saveBranch(orgId, {
        name: shopName || 'Main Showroom',
        branchType: 'Showroom',
        address: 'Main Shop Counter',
        isDefault: true,
        createdBy: uid,
      });
      await saveBranch(orgId, {
        name: 'Central Godown / Store 2',
        branchType: 'Godown',
        address: 'Backup Warehouse',
        isDefault: false,
        createdBy: uid,
      });
      await onRefresh();
    } finally {
      setTransferBusy(false);
    }
  };

  const handleSaveBranch = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!branchName.trim() || !isAdminView) return;
    setTransferBusy(true);
    try {
      await saveBranch(orgId, {
        name: branchName,
        branchType,
        address: branchAddress,
        phone: branchPhone,
        isDefault: branches.length === 0,
        createdBy: uid,
      });
      setBranchName('');
      setBranchAddress('');
      setBranchPhone('');
      setBranchModalOpen(false);
      await onRefresh();
    } finally {
      setTransferBusy(false);
    }
  };

  const addTransferItem = (p: Product) => {
    const srcId = fromBranchId || branches[0]?.id || '';
    const avail = srcId ? getProductBranchQty(p, srcId) : 0;
    if (avail <= 0) return;
    setTransferItems((prev) => {
      const existing = prev.find((x) => x.productId === p.id);
      if (existing) {
        const nextQty = Math.min(avail, existing.qty + 1);
        return prev.map((x) => (x.productId === p.id ? { ...x, qty: nextQty } : x));
      }
      return [
        ...prev,
        {
          productId: p.id,
          sku: p.sku,
          modelName: p.modelName,
          brand: p.brand,
          qualityGrade: p.qualityGrade,
          qty: 1,
        },
      ];
    });
  };

  const handleSubmitTransfer = async (e: React.FormEvent) => {
    e.preventDefault();
    if (isBranchLocked) return;
    const resolvedFrom = fromBranchId || branches[0]?.id || '';
    const resolvedTo = toBranchId || branches[1]?.id || '';
    if (!resolvedFrom || !resolvedTo || resolvedFrom === resolvedTo || transferItems.length === 0) {
      return;
    }
    const fromB = branches.find((b) => b.id === resolvedFrom);
    const toB = branches.find((b) => b.id === resolvedTo);
    if (!fromB || !toB) return;

    const validItems = transferItems
      .map((it) => {
        const p = products.find((x) => x.id === it.productId);
        const avail = p ? getProductBranchQty(p, fromB.id) : 0;
        const clamped = Math.min(Math.max(1, Math.round(it.qty)), avail);
        return clamped > 0 ? { ...it, qty: clamped } : null;
      })
      .filter((x): x is StockTransferItem => Boolean(x));

    if (validItems.length === 0) {
      setTransferMsg(
        L(
          `${fromB.name}-এ নির্বাচিত পণ্যের পর্যাপ্ত স্টক নেই।`,
          `Insufficient stock in ${fromB.name} for the selected items.`,
          `${fromB.name} में चयनित उत्पादों का पर्याप्त स्टॉक नहीं है।`,
          `${fromB.name} میں منتخب پروڈکٹس کا کافی اسٹاک موجود نہیں ہے۔`
        )
      );
      return;
    }

    setTransferBusy(true);
    setTransferMsg('');
    try {
      const totalQty = validItems.reduce((s, it) => s + it.qty, 0);
      await createStockTransfer(
        orgId,
        {
          transferNo: `TRF-${new Date().getFullYear()}-${String(stockTransfers.length + 101)}`,
          fromBranchId: fromB.id,
          fromBranchName: fromB.name,
          toBranchId: toB.id,
          toBranchName: toB.name,
          items: validItems,
          totalQty,
          notes: transferNotes,
          createdBy: uid,
          createdByName: userName,
        },
        products,
        defaultBranch?.id
      );
      setTransferItems([]);
      setTransferNotes('');
      setTransferMsg(
        L(
          `${fromB.name} → ${toB.name} (${totalQty} pcs) স্টক ট্রান্সফার সম্পন্ন হয়েছে!`,
          `Transferred ${totalQty} pcs from ${fromB.name} to ${toB.name}!`,
          `${fromB.name} → ${toB.name} (${totalQty} pcs) स्टॉक ट्रांसफर पूरा हुआ!`,
          `${fromB.name} → ${toB.name} (${totalQty} pcs) اسٹاک ٹرانسفر مکمل ہو گیا!`
        )
      );
      await onRefresh();
    } catch (err) {
      setTransferMsg(
        err instanceof Error
          ? err.message
          : L('স্টক ট্রান্সফার ব্যর্থ হয়েছে।', 'Stock transfer failed.', 'स्टॉक ट्रांसफर विफल रहा।', 'اسٹاک ٹرانسفر ناکام ہو گیا۔')
      );
    } finally {
      setTransferBusy(false);
    }
  };

  return (
    <div className="space-y-4">
      {/* Sub-tabs */}
      <div className="w-full max-w-full overflow-x-auto">
        <div className="inline-flex flex-nowrap sm:flex-wrap items-center gap-1 p-1 bg-slate-200/70 dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800 min-w-max sm:min-w-0">
          <button
            type="button"
            onClick={() => setSubTab('catalog')}
            className={`inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold rounded-lg transition-colors whitespace-nowrap ${
              subTab === 'catalog'
                ? 'bg-white dark:bg-slate-800 text-slate-900 dark:text-white shadow-xs'
                : 'text-slate-600 dark:text-slate-400'
            }`}
          >
            <Package className="w-3.5 h-3.5 shrink-0" />
            {L(
              `প্রোডাক্ট ক্যাটালগ (${products.length})`,
              `Product Catalog (${products.length})`,
              `उत्पाद सूची (${products.length})`,
              `پروڈکٹ کیٹلاگ (${products.length})`
            )}
          </button>
          <button
            type="button"
            onClick={() => setSubTab('branches')}
            className={`inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold rounded-lg transition-colors whitespace-nowrap ${
              subTab === 'branches'
                ? 'bg-white dark:bg-slate-800 text-slate-900 dark:text-white shadow-xs'
                : 'text-slate-600 dark:text-slate-400'
            }`}
          >
            <ArrowRightLeft className="w-3.5 h-3.5" />
            {L(
              `ব্রাঞ্চ/ট্রান্সফার (${branches.length})`,
              `Branches (${branches.length})`,
              `शाखाएं/ट्रांसफर (${branches.length})`,
              `برانچز/ٹرانسفر (${branches.length})`
            )}
          </button>
          <button
            type="button"
            onClick={() => setSubTab('stocktake')}
            className={`inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold rounded-lg transition-colors whitespace-nowrap ${
              subTab === 'stocktake'
                ? 'bg-white dark:bg-slate-800 text-slate-900 dark:text-white shadow-xs'
                : 'text-slate-600 dark:text-slate-400'
            }`}
          >
            <ClipboardCheck className="w-3.5 h-3.5" />
            {L('স্টকটেক / অডিট', 'Stocktake', 'स्टॉकटेक / ऑडिट', 'اسٹاک ٹیک / آڈٹ')}
          </button>
          <button
            type="button"
            onClick={() => setSubTab('analytics')}
            className={`inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold rounded-lg transition-colors whitespace-nowrap ${
              subTab === 'analytics'
                ? 'bg-white dark:bg-slate-800 text-slate-900 dark:text-white shadow-xs'
                : 'text-slate-600 dark:text-slate-400'
            }`}
          >
            <BarChart3 className="w-3.5 h-3.5" />
            {L('ডেড স্টক / অ্যানালিটিক্স', 'Analytics', 'एनालिटिक्स / डेड स्टॉक', 'اینالیٹکس / ڈیڈ اسٹاک')}
          </button>
          <button
            type="button"
            onClick={() => setSubTab('bundles')}
            className={`inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold rounded-lg transition-colors whitespace-nowrap ${
              subTab === 'bundles'
                ? 'bg-white dark:bg-slate-800 text-slate-900 dark:text-white shadow-xs'
                : 'text-slate-600 dark:text-slate-400'
            }`}
          >
            <Layers className="w-3.5 h-3.5" />
            {L(`বান্ডেল কিট (${bundles.length})`, `Bundles (${bundles.length})`, `बंडल किट (${bundles.length})`, `بنڈل کٹس (${bundles.length})`)}
          </button>
        </div>
      </div>

      {subTab === 'catalog' && (
        <>
      {/* Toolbar */}
      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-4 space-y-3">
        {scanNotice && (
          <div className="px-3 py-2 rounded-lg bg-blue-50 dark:bg-blue-950/40 border border-blue-200 dark:border-blue-800 text-xs text-blue-800 dark:text-blue-200 flex items-center justify-between gap-2">
            <span className="font-medium">{scanNotice}</span>
            <button
              type="button"
              onClick={() => setScanNotice('')}
              className="p-0.5 hover:bg-blue-100 dark:hover:bg-blue-900 rounded"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          </div>
        )}
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="relative w-full sm:flex-1 sm:min-w-[220px]">
            <Search className="w-4 h-4 text-slate-400 absolute start-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              data-barcode-input="true"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter' && search.trim().length >= 3) {
                  e.preventDefault();
                  handleBarcodeScan(search.trim());
                }
              }}
              placeholder={L(
                'বারকোড স্ক্যান করে Enter চাপুন (নতুন হলে অ্যাড ফর্ম খুলবে)...',
                'Scan barcode & press Enter to add or restock product...',
                'बारकोड स्कैन करें और Enter दबाएं (जोड़ने या स्टॉक-इन हेतु)...',
                'بارکوڈ اسکین کریں اور Enter دبائیں (نیا شامل یا ری اسٹاک)...'
              )}
              className="w-full ps-9 pe-24 py-2 text-sm bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-700 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500"
            />
            <button
              type="button"
              onClick={() => {
                setScanModeForCamera('add');
                setShowCamera(true);
              }}
              className="absolute end-1.5 top-1/2 -translate-y-1/2 inline-flex items-center gap-1 px-2.5 py-1 text-xs font-medium bg-blue-600 text-white hover:bg-blue-700 rounded-md"
            >
              <Camera className="w-3.5 h-3.5" />
              {L('স্ক্যান', 'Scan', 'स्कैन', 'اسکین')}
            </button>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {lowStockProducts.length > 0 && (
              <button
                type="button"
                onClick={() => setReorderOpen(true)}
                className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold bg-amber-50 dark:bg-amber-950/40 text-amber-800 dark:text-amber-200 border border-amber-200 dark:border-amber-800 rounded-lg whitespace-nowrap shrink-0"
              >
                <AlertTriangle className="w-3.5 h-3.5 text-amber-600" />
                {L(
                  `রিঅর্ডার শিট (${lowStockProducts.length})`,
                  `Reorder Sheet (${lowStockProducts.length})`,
                  `रीऑर्डर शीट (${lowStockProducts.length})`,
                  `ری آرڈر شیٹ (${lowStockProducts.length})`
                )}
              </button>
            )}
            <ButtonHint text={L('বারকোড স্টিকার প্রিন্ট', 'Print SKU stickers', 'बारकोड स्टिकर प्रिंट करें', 'بارکوڈ اسٹیکر پرنٹ کریں')}>
              <button
                type="button"
                onClick={() => setShowLabels(true)}
                className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium border border-slate-200 dark:border-slate-700 rounded-lg hover:bg-slate-50 dark:hover:bg-slate-800 whitespace-nowrap shrink-0"
              >
                <Printer className="w-3.5 h-3.5" />
                {t.printLabels} ({selectedIds.length || Math.min(12, filtered.length)})
              </button>
            </ButtonHint>
            <ButtonHint text={L('স্টক তালিকা CSV নামান', 'Download stock CSV', 'स्टॉक CSV डाउनलोड करें', 'اسٹاک CSV ڈاؤن لوڈ کریں')}>
              <button
                type="button"
                onClick={handleExport}
                className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium border border-slate-200 dark:border-slate-700 rounded-lg hover:bg-slate-50 dark:hover:bg-slate-800 whitespace-nowrap shrink-0"
              >
                <Download className="w-3.5 h-3.5" />
                {t.exportCsv}
              </button>
            </ButtonHint>
            {isAdminView && (
              <>
                <ButtonHint text={L('মেমোর ছবি → অটো স্টক ও CSV', 'Memo photo → stock & CSV', 'मेमो फोटो → ऑटो स्टॉक व CSV', 'میمو تصویر → آٹو اسٹاک و CSV')}>
                  <button
                    type="button"
                    onClick={() => setMemoScanOpen(true)}
                    className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold bg-blue-600 hover:bg-blue-700 text-white rounded-lg whitespace-nowrap shrink-0"
                  >
                    <ScanLine className="w-3.5 h-3.5" />
                    {L('মেমোর ছবি স্ক্যান', 'Scan Memo Photo', 'मेमो फोटो स्कैन', 'میمو تصویر اسکین')}
                  </button>
                </ButtonHint>
                <ButtonHint text={L('এক্সেল থেকে একসাথে তুলুন', 'Bulk upload SKUs', 'एक साथ SKU अपलोड करें', 'ایک ساتھ SKU اپ لوڈ کریں')}>
                  <button
                    type="button"
                    onClick={() => {
                      setCsvStatus('');
                      setCsvModalOpen(true);
                    }}
                    className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium border border-slate-200 dark:border-slate-700 rounded-lg hover:bg-slate-50 dark:hover:bg-slate-800 whitespace-nowrap shrink-0"
                  >
                    <Upload className="w-3.5 h-3.5" />
                    {L('বাল্ক CSV ইমপোর্ট', 'Bulk CSV Import', 'बल्क CSV आयात', 'بلک CSV امپورٹ')}
                  </button>
                </ButtonHint>
                <ButtonHint text={L('স্ক্যান করে স্টক/নতুন অ্যাড', 'Scan new or stock-in', 'स्कैन करके जोड़ें या स्टॉक-इन करें', 'اسکین کر کے نیا شامل یا اسٹاک ان کریں')}>
                  <button
                    type="button"
                    onClick={() => {
                      setScanModeForCamera('add');
                      setShowCamera(true);
                    }}
                    className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold bg-emerald-600 hover:bg-emerald-700 text-white rounded-lg whitespace-nowrap shrink-0"
                  >
                    <ScanBarcode className="w-4 h-4" />
                    {L('বারকোডে অ্যাড', 'Scan to Add', 'बारकोड से जोड़ें', 'بارکوڈ سے شامل کریں')}
                  </button>
                </ButtonHint>
                <ButtonHint text={L('POS-এ বিক্রির জন্য যোগ', 'Add sellable item', 'POS बिक्री हेतु आइटम जोड़ें', 'POS فروخت کے لیے آئٹم شامل کریں')}>
                  <button
                    type="button"
                    onClick={() => openNewModal()}
                    className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold bg-blue-600 hover:bg-blue-700 text-white rounded-lg whitespace-nowrap shrink-0"
                  >
                    <Plus className="w-4 h-4" />
                    {t.addProduct}
                  </button>
                </ButtonHint>
              </>
            )}
          </div>
        </div>

        {/* Filters */}
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="w-full sm:w-auto overflow-x-auto">
          <div className="inline-flex flex-nowrap sm:flex-wrap items-center gap-1 p-1 bg-slate-100 dark:bg-slate-950 rounded-lg min-w-max sm:min-w-0">
            {(
              [
                ['all', `All (${products.length})`],
                ['in_stock', 'Healthy'],
                ['low', 'Low Stock'],
                ['out', 'Out of Stock'],
                ['expiring', `Expiring (${expiringProductsCount})`],
              ] as [StockFilter, string][]
            ).map(([key, label]) => (
              <button
                key={key}
                type="button"
                onClick={() => setStockFilter(key)}
                className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 ${
                  stockFilter === key
                    ? 'bg-white dark:bg-slate-800 text-slate-900 dark:text-white shadow-xs'
                    : key === 'expiring' && expiringProductsCount > 0
                    ? 'text-red-600 dark:text-red-400 hover:text-red-700'
                    : 'text-slate-600 dark:text-slate-400 hover:text-slate-900'
                }`}
              >
                {label}
              </button>
            ))}
          </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <select
              value={brandFilter}
              onChange={(e) => setBrandFilter(e.target.value)}
              className="px-3 py-1.5 text-xs bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-700 rounded-lg"
            >
              <option value="all">
                {L(`সব ${preset.brandLabelBn}`, `All ${preset.brandLabelEn}s`, `सभी ${preset.brandLabelEn}`, `تمام ${preset.brandLabelEn}`)}
              </option>
              {availableBrands.map((b) => (
                <option key={b} value={b}>
                  {b}
                </option>
              ))}
            </select>
            <select
              value={gradeFilter}
              onChange={(e) => setGradeFilter(e.target.value)}
              className="px-3 py-1.5 text-xs bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-700 rounded-lg text-slate-800 dark:text-slate-100"
            >
              <option value="all">
                {L(`সব ${preset.variantLabelBn}`, `All ${preset.variantLabelEn}s`, `सभी ${preset.variantLabelEn}`, `تمام ${preset.variantLabelEn}`)}
              </option>
              {availableVariants.map((g) => (
                <option key={g} value={g}>
                  {g}
                </option>
              ))}
            </select>

            {/* Hybrid View Switcher: Auto / Excel Sheet / Mobile List */}
            <div
              className="inline-flex items-center p-0.5 bg-slate-100 dark:bg-slate-950 border border-slate-200 dark:border-slate-700 rounded-lg"
              role="group"
              aria-label={L('তালিকার ধরন', 'View mode')}
            >
              {(
                [
                  ['auto', MonitorSmartphone, L('অটো', 'Auto')],
                  ['sheet', Table2, L('শিট', 'Sheet')],
                  ['list', List, L('লিস্ট', 'List')],
                ] as const
              ).map(([mode, Icon, label]) => {
                const active = productViewMode === mode;
                return (
                  <button
                    key={mode}
                    type="button"
                    onClick={() => setAndSaveViewMode(mode)}
                    title={
                      mode === 'auto'
                        ? L('ডেক্সটপে এক্সেল শিট, মোবাইলে লিস্ট', 'Excel Sheet on desktop, compact List on mobile')
                        : mode === 'sheet'
                        ? L('এক্সেল শিট ভিউ', 'Excel Sheet View')
                        : L('কমপ্যাক্ট মোবাইল লিস্ট', 'Compact Native List')
                    }
                    className={`inline-flex items-center gap-1 px-2 py-1 text-[11px] font-semibold rounded-md transition-colors whitespace-nowrap ${
                      active
                        ? 'bg-white dark:bg-slate-800 text-slate-900 dark:text-white shadow-xs'
                        : 'text-slate-500 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-100'
                    }`}
                  >
                    <Icon className="w-3.5 h-3.5 shrink-0" />
                    <span className="hidden sm:inline">{label}</span>
                  </button>
                );
              })}
            </div>
          </div>
        </div>
      </div>

      {/* Inventory Hybrid Product View */}
      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden">
        {/* Select-all strip on compact List view */}
        <div
          className={`items-center justify-between px-3 py-2 bg-slate-50 dark:bg-slate-950/70 border-b border-slate-200 dark:border-slate-800 text-[11px] text-slate-600 dark:text-slate-400 ${
            productViewMode === 'list'
              ? 'flex'
              : productViewMode === 'auto'
              ? 'flex md:hidden'
              : 'hidden'
          }`}
        >
          <label className="inline-flex items-center gap-2 font-semibold cursor-pointer">
            <input
              type="checkbox"
              className="rounded border-slate-300 dark:border-slate-600"
              checked={
                filtered.length > 0 && filtered.every((p) => selectedIds.includes(p.id))
              }
              onChange={(e) =>
                setSelectedIds(e.target.checked ? filtered.map((p) => p.id) : [])
              }
            />
            <span>
              {L(`সব সিলেক্ট (${filtered.length})`, `Select all (${filtered.length})`)}
            </span>
          </label>
          <span className="font-mono tabular-nums text-[10px] text-slate-500 dark:text-slate-400">
            {selectedIds.length > 0
              ? L(`${selectedIds.length}টি সিলেক্টেড`, `${selectedIds.length} selected`)
              : L('কমপ্যাক্ট লিস্ট', 'Compact List')}
          </span>
        </div>

        {/* 1) Excel-Style Sheet Grid (Desktop default in Auto mode) */}
        <div
          className={`overflow-x-auto max-h-[70vh] ${
            productViewMode === 'sheet'
              ? 'block'
              : productViewMode === 'auto'
              ? 'hidden md:block'
              : 'hidden'
          }`}
        >
          <table className="w-full border-collapse text-xs">
            <thead className="sticky top-0 z-10 bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-200">
              <tr>
                <th className="w-9 px-2 py-2 text-center border border-slate-200 dark:border-slate-700/80">
                  <input
                    type="checkbox"
                    checked={
                      filtered.length > 0 &&
                      filtered.every((p) => selectedIds.includes(p.id))
                    }
                    onChange={(e) =>
                      setSelectedIds(
                        e.target.checked ? filtered.map((p) => p.id) : []
                      )
                    }
                  />
                </th>
                <th className="w-9 px-2 py-2 text-center font-semibold border border-slate-200 dark:border-slate-700/80 text-[11px] text-slate-500 dark:text-slate-400">
                  #
                </th>
                <th className="px-2.5 py-2 text-left font-bold border border-slate-200 dark:border-slate-700/80 whitespace-nowrap">
                  {L('মডেল ও নাম', 'Model & Product')}
                </th>
                <th className="px-2.5 py-2 text-left font-bold border border-slate-200 dark:border-slate-700/80 whitespace-nowrap">
                  {L('SKU / বারকোড', 'SKU / Barcode')}
                </th>
                <th className="px-2.5 py-2 text-left font-bold border border-slate-200 dark:border-slate-700/80 whitespace-nowrap">
                  {L('গ্রেড / র‍্যাক', 'Grade / Rack')}
                </th>
                {isAdminView && (
                  <th className="px-2.5 py-2 text-right font-bold border border-slate-200 dark:border-slate-700/80 whitespace-nowrap">
                    {L('ক্রয় / ল্যান্ডেড', 'Cost / Landed')}
                  </th>
                )}
                <th className="px-2.5 py-2 text-right font-bold border border-slate-200 dark:border-slate-700/80 whitespace-nowrap">
                  {L('পাইকারি', 'Wholesale')}
                </th>
                <th className="px-2.5 py-2 text-right font-bold border border-slate-200 dark:border-slate-700/80 whitespace-nowrap">
                  {L('খুচরা', 'Retail')}
                </th>
                <th className="px-2.5 py-2 text-right font-bold border border-slate-200 dark:border-slate-700/80 whitespace-nowrap">
                  {L('স্টক', 'Stock')}
                </th>
                {isAdminView && (
                  <th className="px-2.5 py-2 text-center font-bold border border-slate-200 dark:border-slate-700/80 whitespace-nowrap">
                    {L('অ্যাকশন', 'Actions')}
                  </th>
                )}
              </tr>
            </thead>
            <tbody>
              {filtered.map((p, idx) => {
                const margin =
                  p.landedCostBdt > 0 && p.wholesalePrice > 0
                    ? Math.round(((p.wholesalePrice - p.landedCostBdt) / p.wholesalePrice) * 100)
                    : 0;
                const stockState =
                  p.stockQty === 0
                    ? 'text-red-600 dark:text-red-400'
                    : p.stockQty <= p.reorderLevel
                    ? 'text-amber-600 dark:text-amber-400'
                    : 'text-emerald-700 dark:text-emerald-400';
                const expStatus = p.expiryDate ? getExpiryStatus(p.expiryDate) : null;
                const daysLeft = p.expiryDate ? getDaysUntilExpiry(p.expiryDate) : null;
                const isSelected = selectedIds.includes(p.id);

                return (
                  <tr
                    key={p.id}
                    className={`transition-colors ${
                      isSelected
                        ? 'bg-blue-50/90 dark:bg-blue-950/45'
                        : 'odd:bg-white even:bg-slate-50/70 dark:odd:bg-slate-900 dark:even:bg-slate-800/35 hover:bg-blue-50/60 dark:hover:bg-blue-950/30'
                    }`}
                  >
                    <td className="px-2 py-1.5 text-center border border-slate-200 dark:border-slate-700/70">
                      <input
                        type="checkbox"
                        checked={isSelected}
                        onChange={() => toggleSelect(p.id)}
                      />
                    </td>
                    <td className="px-2 py-1.5 text-center font-mono tabular-nums text-[11px] text-slate-400 dark:text-slate-500 border border-slate-200 dark:border-slate-700/70 bg-slate-50/50 dark:bg-slate-950/30">
                      {idx + 1}
                    </td>
                    <td className="px-2.5 py-1.5 border border-slate-200 dark:border-slate-700/70 min-w-[200px]">
                      <div className="font-semibold text-slate-900 dark:text-slate-100 leading-snug">
                        {p.brand} {p.modelName}
                      </div>
                      {(p.batchNo || p.expiryDate || p.trackSerial) && (
                        <div
                          className={`text-[10px] font-mono leading-tight mt-0.5 ${
                            expStatus === 'expired'
                              ? 'text-red-600 dark:text-red-400 font-semibold'
                              : expStatus === 'expiring_soon'
                              ? 'text-amber-600 dark:text-amber-400 font-semibold'
                              : 'text-slate-500 dark:text-slate-400'
                          }`}
                        >
                          {[
                            p.trackSerial ? 'IMEI/SN' : '',
                            p.batchNo ? `Batch: ${p.batchNo}` : '',
                            p.expiryDate
                              ? expStatus === 'expired'
                                ? `Expired: ${p.expiryDate}`
                                : expStatus === 'expiring_soon' && daysLeft !== null
                                ? `Exp: ${p.expiryDate} (${daysLeft}d)`
                                : `Exp: ${p.expiryDate}`
                              : '',
                          ]
                            .filter(Boolean)
                            .join(' · ')}
                        </div>
                      )}
                    </td>
                    <td className="px-2.5 py-1.5 border border-slate-200 dark:border-slate-700/70 font-mono text-[11px] text-slate-600 dark:text-slate-300 whitespace-nowrap">
                      <div className="font-semibold text-slate-800 dark:text-slate-200">{p.sku}</div>
                      <div className="text-[10px] text-slate-500 dark:text-slate-400">{p.barcode}</div>
                    </td>
                    <td className="px-2.5 py-1.5 border border-slate-200 dark:border-slate-700/70 whitespace-nowrap">
                      <div className="text-slate-800 dark:text-slate-200 font-medium">
                        {p.qualityGrade} · {p.partType}
                      </div>
                      <div className="text-[10px] text-slate-500 dark:text-slate-400">
                        Rack {p.rackLocation || 'Main'} · W: {p.warrantyDays > 0 ? `${p.warrantyDays}d` : 'None'}
                      </div>
                    </td>
                    {isAdminView && (
                      <td className="px-2.5 py-1.5 text-right font-mono tabular-nums border border-slate-200 dark:border-slate-700/70 whitespace-nowrap">
                        <div className="font-semibold text-slate-900 dark:text-slate-100">
                          {formatBdt(p.landedCostBdt)}
                        </div>
                        <div className="text-[10px] text-slate-500 dark:text-slate-400">
                          {formatRmb(p.chinaPriceRmb)} · {margin}%
                        </div>
                      </td>
                    )}
                    <td className="px-2.5 py-1.5 text-right font-mono tabular-nums font-bold text-slate-900 dark:text-white border border-slate-200 dark:border-slate-700/70 whitespace-nowrap">
                      {formatBdt(p.wholesalePrice)}
                    </td>
                    <td className="px-2.5 py-1.5 text-right font-mono tabular-nums text-slate-700 dark:text-slate-300 border border-slate-200 dark:border-slate-700/70 whitespace-nowrap">
                      {formatBdt(p.retailPrice)}
                    </td>
                    <td className="px-2.5 py-1.5 text-right font-mono tabular-nums border border-slate-200 dark:border-slate-700/70 whitespace-nowrap">
                      <div className="inline-flex items-center justify-end gap-1">
                        {isAdminView && (
                          <button
                            type="button"
                            disabled={adjustBusyId === p.id || p.stockQty <= 0}
                            onClick={() => handleQuickStock(p, -1)}
                            title="Decrease stock by 1"
                            className="p-0.5 rounded border border-slate-300 dark:border-slate-600 bg-white dark:bg-slate-800 hover:bg-slate-100 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-200 disabled:opacity-35"
                          >
                            <Minus className="w-3 h-3" />
                          </button>
                        )}
                        <span className={`font-bold min-w-[3.4rem] text-right ${stockState}`}>
                          {p.stockQty} pcs
                        </span>
                        {isAdminView && (
                          <button
                            type="button"
                            disabled={adjustBusyId === p.id}
                            onClick={() => handleQuickStock(p, 1)}
                            title="Increase stock by 1"
                            className="p-0.5 rounded border border-slate-300 dark:border-slate-600 bg-white dark:bg-slate-800 hover:bg-slate-100 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-200 disabled:opacity-35"
                          >
                            <Plus className="w-3 h-3" />
                          </button>
                        )}
                      </div>
                      {p.damagedQty > 0 && (
                        <div className="text-[10px] text-red-500 dark:text-red-400">{p.damagedQty} RMA</div>
                      )}
                      {branches.length > 1 && p.branchStocks && Object.keys(p.branchStocks).length > 0 && (
                        <div className="mt-0.5 flex flex-wrap justify-end gap-1">
                          {branches.map((b) => (
                            <span
                              key={b.id}
                              className="px-1 py-0.5 text-[9px] rounded bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300"
                            >
                              {b.name.split(' ')[0]}:{p.branchStocks?.[b.id] ?? 0}
                            </span>
                          ))}
                        </div>
                      )}
                    </td>
                    {isAdminView && (
                      <td className="px-2 py-1.5 text-center border border-slate-200 dark:border-slate-700/70 whitespace-nowrap">
                        <div className="inline-flex items-center gap-0.5">
                          <button
                            type="button"
                            onClick={() => setStockCardProduct(p)}
                            className="p-1.5 rounded hover:bg-blue-100 dark:hover:bg-blue-950/50 text-blue-600 dark:text-blue-400"
                            title={L('স্টক কার্ড / মুভমেন্ট লেজার', 'Stock Movement Card', 'स्टॉक मूवमेंट कार्ड', 'اسٹاک موومنٹ کارڈ')}
                          >
                            <History className="w-3.5 h-3.5" />
                          </button>
                          <button
                            type="button"
                            onClick={() => setBatchModalProduct(p)}
                            className="p-1.5 rounded hover:bg-emerald-100 dark:hover:bg-emerald-950/50 text-emerald-600 dark:text-emerald-400"
                            title={L('মাল্টি-ব্যাচ ও IMEI পুল', 'Batches & IMEI Pool', 'बैच व IMEI पूल', 'بیچ اور IMEI پول')}
                          >
                            <PackagePlus className="w-3.5 h-3.5" />
                          </button>
                          <button
                            type="button"
                            onClick={() => openEditModal(p)}
                            className="p-1.5 rounded hover:bg-slate-200 dark:hover:bg-slate-700 text-slate-600 dark:text-slate-300"
                            title="Edit SKU"
                          >
                            <Edit3 className="w-3.5 h-3.5" />
                          </button>
                          <button
                            type="button"
                            onClick={() => handleDelete(p)}
                            className="p-1.5 rounded hover:bg-red-100 dark:hover:bg-red-950/50 text-red-600 dark:text-red-400"
                            title="Delete SKU"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      </td>
                    )}
                  </tr>
                );
              })}
              {filtered.length === 0 && (
                <tr>
                  <td
                    colSpan={isAdminView ? 10 : 8}
                    className="px-4 py-10 text-center text-slate-500 dark:text-slate-400 border border-slate-200 dark:border-slate-700/70"
                  >
                    {t.noData}
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>

        {/* 2) Native Compact Mobile List (Mobile default in Auto mode, zero horizontal scroll) */}
        <div
          className={`divide-y divide-slate-200/80 dark:divide-slate-800 ${
            productViewMode === 'list'
              ? 'block'
              : productViewMode === 'auto'
              ? 'block md:hidden'
              : 'hidden'
          }`}
        >
          {filtered.map((p) => {
            const margin =
              p.landedCostBdt > 0 && p.wholesalePrice > 0
                ? Math.round(((p.wholesalePrice - p.landedCostBdt) / p.wholesalePrice) * 100)
                : 0;
            const stockBadge =
              p.stockQty === 0
                ? 'bg-red-50 text-red-700 border-red-200 dark:bg-red-950/50 dark:text-red-300 dark:border-red-900'
                : p.stockQty <= p.reorderLevel
                ? 'bg-amber-50 text-amber-800 border-amber-200 dark:bg-amber-950/50 dark:text-amber-300 dark:border-amber-900'
                : 'bg-emerald-50 text-emerald-700 border-emerald-200 dark:bg-emerald-950/50 dark:text-emerald-300 dark:border-emerald-900';
            const expStatus = p.expiryDate ? getExpiryStatus(p.expiryDate) : null;
            const daysLeft = p.expiryDate ? getDaysUntilExpiry(p.expiryDate) : null;
            const isSelected = selectedIds.includes(p.id);

            return (
              <div
                key={p.id}
                className={`px-3 py-2.5 transition-colors ${
                  isSelected
                    ? 'bg-blue-50/70 dark:bg-blue-950/35'
                    : 'bg-white dark:bg-slate-900 active:bg-slate-50 dark:active:bg-slate-800/50'
                }`}
              >
                {/* Top Row: Checkbox + Name + Stock Pill */}
                <div className="flex items-start justify-between gap-2">
                  <div className="flex items-start gap-2 min-w-0">
                    <input
                      type="checkbox"
                      checked={isSelected}
                      onChange={() => toggleSelect(p.id)}
                      className="mt-1 shrink-0"
                    />
                    <div className="min-w-0">
                      <div className="text-[13px] font-bold text-slate-900 dark:text-white leading-tight break-words">
                        {p.brand} {p.modelName}
                      </div>
                      <div className="mt-0.5 text-[10px] font-mono text-slate-500 dark:text-slate-400 truncate">
                        {p.sku} · {p.qualityGrade} · {p.rackLocation || 'Main'}
                        {p.trackSerial ? ' · IMEI' : ''}
                      </div>
                      {(p.batchNo || p.expiryDate || p.damagedQty > 0) && (
                        <div className="mt-0.5 flex flex-wrap items-center gap-x-2 gap-y-0.5 text-[10px] font-mono">
                          {p.expiryDate && (
                            <span
                              className={
                                expStatus === 'expired'
                                  ? 'text-red-600 dark:text-red-400 font-semibold'
                                  : expStatus === 'expiring_soon'
                                  ? 'text-amber-600 dark:text-amber-400 font-semibold'
                                  : 'text-slate-500 dark:text-slate-400'
                              }
                            >
                              {expStatus === 'expired'
                                ? `Exp'd ${p.expiryDate}`
                                : expStatus === 'expiring_soon' && daysLeft !== null
                                ? `Exp ${daysLeft}d`
                                : `Exp ${p.expiryDate}`}
                            </span>
                          )}
                          {p.batchNo && (
                            <span className="text-slate-500 dark:text-slate-400">
                              B:{p.batchNo}
                            </span>
                          )}
                          {p.damagedQty > 0 && (
                            <span className="text-red-600 dark:text-red-400 font-semibold">
                              {p.damagedQty} RMA
                            </span>
                          )}
                        </div>
                      )}
                    </div>
                  </div>
                  <span
                    className={`shrink-0 px-1.5 py-0.5 rounded border text-[11px] font-mono font-bold tabular-nums ${stockBadge}`}
                  >
                    {p.stockQty}
                  </span>
                </div>

                {/* Bottom Row: Compact Prices + Quick Stock & Actions */}
                <div className="mt-2 pl-6 flex flex-wrap items-center justify-between gap-2">
                  <div className="flex flex-wrap items-center gap-x-2.5 gap-y-0.5 text-[11px] font-mono tabular-nums">
                    {isAdminView && (
                      <span className="text-slate-500 dark:text-slate-400">
                        {L('কেনা', 'Cost')}:{' '}
                        <b className="text-slate-700 dark:text-slate-200">{formatBdt(p.landedCostBdt)}</b>
                        {margin !== 0 && <span className="ml-0.5 text-[10px]">({margin}%)</span>}
                      </span>
                    )}
                    <span className="text-slate-500 dark:text-slate-400">
                      WS:{' '}
                      <b className="text-slate-900 dark:text-white">{formatBdt(p.wholesalePrice)}</b>
                    </span>
                    <span className="text-slate-500 dark:text-slate-400">
                      RT:{' '}
                      <b className="text-blue-700 dark:text-blue-400">{formatBdt(p.retailPrice)}</b>
                    </span>
                  </div>

                  {isAdminView && (
                    <div className="flex items-center gap-1 ml-auto">
                      <button
                        type="button"
                        disabled={adjustBusyId === p.id || p.stockQty <= 0}
                        onClick={() => handleQuickStock(p, -1)}
                        aria-label="Decrease stock"
                        className="w-7 h-7 inline-flex items-center justify-center rounded-md border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-slate-700 dark:text-slate-200 disabled:opacity-35"
                      >
                        <Minus className="w-3.5 h-3.5" />
                      </button>
                      <button
                        type="button"
                        disabled={adjustBusyId === p.id}
                        onClick={() => handleQuickStock(p, 1)}
                        aria-label="Increase stock"
                        className="w-7 h-7 inline-flex items-center justify-center rounded-md border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-slate-700 dark:text-slate-200 disabled:opacity-35"
                      >
                        <Plus className="w-3.5 h-3.5" />
                      </button>
                      <button
                        type="button"
                        onClick={() => setStockCardProduct(p)}
                        aria-label="Stock card"
                        className="w-7 h-7 inline-flex items-center justify-center rounded-md text-blue-600 dark:text-blue-400 hover:bg-blue-50 dark:hover:bg-blue-950/50"
                      >
                        <History className="w-3.5 h-3.5" />
                      </button>
                      <button
                        type="button"
                        onClick={() => setBatchModalProduct(p)}
                        aria-label="Batches"
                        className="w-7 h-7 inline-flex items-center justify-center rounded-md text-emerald-600 dark:text-emerald-400 hover:bg-emerald-50 dark:hover:bg-emerald-950/50"
                      >
                        <PackagePlus className="w-3.5 h-3.5" />
                      </button>
                      <button
                        type="button"
                        onClick={() => openEditModal(p)}
                        aria-label="Edit SKU"
                        className="w-7 h-7 inline-flex items-center justify-center rounded-md text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800"
                      >
                        <Edit3 className="w-3.5 h-3.5" />
                      </button>
                      <button
                        type="button"
                        onClick={() => handleDelete(p)}
                        aria-label="Delete SKU"
                        className="w-7 h-7 inline-flex items-center justify-center rounded-md text-red-600 dark:text-red-400 hover:bg-red-50 dark:hover:bg-red-950/50"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  )}
                </div>

                {branches.length > 1 && p.branchStocks && Object.keys(p.branchStocks).length > 0 && (
                  <div className="mt-1.5 pl-6 flex flex-wrap gap-1">
                    {branches.map((b) => (
                      <span
                        key={b.id}
                        className="px-1.5 py-0.5 text-[9px] font-mono rounded bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300"
                      >
                        {b.name.split(' ')[0]}: {p.branchStocks?.[b.id] ?? 0}
                      </span>
                    ))}
                  </div>
                )}
              </div>
            );
          })}
          {filtered.length === 0 && (
            <div className="px-4 py-10 text-center text-xs text-slate-500 dark:text-slate-400">
              {t.noData}
            </div>
          )}
        </div>
      </div>
        </>
      )}

      {subTab === 'stocktake' && (
        <StocktakePanel
          lang={lang}
          isAdminView={isAdminView}
          orgId={orgId}
          uid={uid}
          userName={userName}
          products={products}
          stockAdjustments={stockAdjustments}
          defaultBranchId={defaultBranch?.id}
          onRefresh={onRefresh}
        />
      )}

      {subTab === 'analytics' && (
        <InventoryAnalyticsPanel
          lang={lang}
          isAdminView={isAdminView}
          products={products}
          sales={sales}
        />
      )}

      {subTab === 'bundles' && (
        <ProductBundlesPanel
          lang={lang}
          isAdminView={isAdminView}
          orgId={orgId}
          uid={uid}
          products={products}
          bundles={bundles}
          onRefresh={onRefresh}
        />
      )}

      <StockCardModal
        lang={lang}
        product={stockCardProduct}
        movements={stockMovements}
        sales={sales}
        purchases={purchases}
        purchaseReturns={purchaseReturns}
        shipments={shipments}
        stockTransfers={stockTransfers}
        onClose={() => setStockCardProduct(null)}
      />

      {batchModalProduct && (
        <BatchSerialModal
          key={batchModalProduct.id}
          lang={lang}
          orgId={orgId}
          product={batchModalProduct}
          onClose={() => setBatchModalProduct(null)}
          onSaved={onRefresh}
        />
      )}

      {/* TAB 2: Multi-Branch / Godown Management & Stock Transfer */}
      {subTab === 'branches' && (
        <div className="space-y-6">
          {/* Branches Overview Strip */}
          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-4 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <h3 className="text-sm font-semibold flex items-center gap-2">
                  <Building2 className="w-4 h-4 text-blue-600" />
                  {L(
                    'মাল্টি-ব্রাঞ্চ / গোডাউন ম্যানেজমেন্ট',
                    'Showrooms, Branches & Godowns',
                    'शोरूम, शाखाएं व गोदाम प्रबंधन',
                    'شورومز، برانچز اور گودام مینجمنٹ'
                  )}
                </h3>
                <p className="text-xs text-slate-500 mt-0.5">
                  {L(
                    'একাধিক শোরুম বা গোডাউনের মধ্যে স্টক ভাগ করুন এবং ট্রান্সফার ভাউচার তৈরি করুন।',
                    'Track stock across multiple showrooms or warehouses and issue transfer vouchers.',
                    'कई शोरूम या गोदामों में स्टॉक ट्रैक करें और ट्रांसफर वाउचर बनाएं।',
                    'متعدد شورومز یا گوداموں میں اسٹاک ٹریک کریں اور ٹرانسفر واؤچر بنائیں۔'
                  )}
                </p>
              </div>
              {isAdminView && (
                <div className="flex flex-wrap items-center gap-2">
                  {branches.length === 0 && (
                    <button
                      type="button"
                      disabled={transferBusy}
                      onClick={handleQuickSetupBranches}
                      className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold bg-emerald-600 hover:bg-emerald-700 text-white rounded-lg"
                    >
                      <Building2 className="w-3.5 h-3.5" />
                      {L('অটো মেইন + গোডাউন তৈরি', 'Auto Setup Showroom + Godown', 'ऑटो शोरूम + गोदाम बनाएं', 'آٹو شوروم + گودام بنائیں')}
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => setBranchModalOpen(true)}
                    className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold bg-blue-600 hover:bg-blue-700 text-white rounded-lg"
                  >
                    <Plus className="w-3.5 h-3.5" />
                    {L('নতুন ব্রাঞ্চ / গোডাউন', 'Add Branch / Godown', 'शाखा / गोदाम जोड़ें', 'برانچ / گودام شامل کریں')}
                  </button>
                </div>
              )}
            </div>

            {branches.length > 0 ? (
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
                {branches.map((b) => {
                  const totalUnits = products.reduce(
                    (s, p) => s + getProductBranchQty(p, b.id),
                    0
                  );
                  return (
                    <div
                      key={b.id}
                      className="p-3.5 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 space-y-1.5"
                    >
                      <div className="flex items-start justify-between gap-2">
                        <div>
                          <div className="text-xs font-bold text-slate-900 dark:text-white">
                            {b.name}
                          </div>
                          <div className="text-[11px] text-slate-500">
                            {b.branchType}
                            {b.isDefault ? ' · Primary' : ''}
                          </div>
                        </div>
                        {isAdminView && !isBranchLocked && !b.isDefault && (
                          <button
                            type="button"
                            onClick={async () => {
                              const heldCount = products.filter(
                                (p) => getProductBranchQty(p, b.id) > 0
                              ).length;
                              if (heldCount > 0) {
                                setTransferMsg(
                                  L(
                                    `"${b.name}" ডিলিট করা যাবে না — এখানে ${heldCount}টি পণ্যের স্টক আছে। আগে মেইন বা অন্য ব্রাঞ্চে ট্রান্সফার করুন।`,
                                    `Cannot delete "${b.name}" while ${heldCount} SKU(s) still hold stock there. Transfer stock out first.`,
                                    `"${b.name}" हटाई नहीं जा सकती — यहाँ ${heldCount} उत्पादों का स्टॉक है।`,
                                    `"${b.name}" حذف نہیں کی جا سکتی — یہاں ${heldCount} پروڈکٹس کا اسٹاک موجود ہے۔`
                                  )
                                );
                                return;
                              }
                              await deleteBranch(b.id);
                              await onRefresh();
                            }}
                            className="p-1 text-red-500 hover:bg-red-50 dark:hover:bg-red-950/30 rounded"
                            title="Delete branch"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        )}
                      </div>
                      <div className="text-lg font-bold font-mono tabular-nums text-blue-600">
                        {totalUnits.toLocaleString()} pcs
                      </div>
                      {b.address && (
                        <div className="text-[11px] text-slate-500 truncate">{b.address}</div>
                      )}
                    </div>
                  );
                })}
              </div>
            ) : (
              <div className="p-4 rounded-xl bg-slate-50 dark:bg-slate-950 border border-dashed border-slate-300 dark:border-slate-700 text-xs text-slate-500 text-center">
                {L(
                  'এখনো কোনো ব্রাঞ্চ বা গোডাউন যুক্ত করা হয়নি। শুরু করতে "অটো মেইন + গোডাউন তৈরি" অথবা "নতুন ব্রাঞ্চ / গোডাউন" চাপুন।',
                  'No branches or godowns configured yet. Add at least 2 locations to transfer stock between them.',
                  'अभी कोई शाखा या गोदाम नहीं है। स्टॉक ट्रांसफर के लिए कम से कम 2 स्थान जोड़ें।',
                  'ابھی کوئی برانچ یا گودام شامل نہیں ہے۔ اسٹاک ٹرانسفر کے لیے کم از کم 2 مقامات شامل کریں۔'
                )}
              </div>
            )}
          </div>

          {/* Stock Transfer Builder + History */}
          {branches.length >= 2 && (
            <div className="grid grid-cols-1 xl:grid-cols-12 gap-6 items-start">
              {isBranchLocked ? (
                <div className="xl:col-span-5 bg-white dark:bg-slate-900 border border-blue-200 dark:border-blue-800 rounded-xl p-5 space-y-2 text-xs">
                  <h3 className="text-sm font-semibold flex items-center gap-2 text-blue-800 dark:text-blue-200">
                    <ArrowRightLeft className="w-4 h-4 text-blue-600" />
                    {L(
                      'ইন্টার-ব্রাঞ্চ স্টক ট্রান্সফার (শুধু মালিক)',
                      'Inter-Branch Stock Transfer (Owner Only)',
                      'अंतर-शाखा स्टॉक ट्रांसफर (केवल मालिक)',
                      'انٹر برانچ اسٹاک ٹرانسفر (صرف مالک)'
                    )}
                  </h3>
                  <p className="text-slate-600 dark:text-slate-300 leading-relaxed">
                    {L(
                      'আপনার অ্যাকাউন্টটি নির্দিষ্ট একটি ব্রাঞ্চে নির্ধারিত। আপনার ব্রাঞ্চে নতুন মাল আনতে দোকানের মূল মালিক বা অ্যাডমিনকে ট্রান্সফার ভাউচার তৈরি করতে বলুন।',
                      'Your account is assigned to a specific branch. Please ask the main shop owner or unassigned admin to transfer stock into your branch.',
                      'आपका खाता एक विशिष्ट शाखा से जुड़ा है। अपनी शाखा में स्टॉक मंगाने के लिए मुख्य मालिक से ट्रांसफर करने को कहें।',
                      'آپ کا اکاؤنٹ ایک مخصوص برانچ کے لیے مختص ہے۔ اپنی برانچ میں اسٹاک منگوانے کے لیے مالک سے ٹرانسفر کی درخواست کریں۔'
                    )}
                  </p>
                </div>
              ) : (
              <form
                onSubmit={handleSubmitTransfer}
                className="xl:col-span-5 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5 space-y-4 text-xs"
              >
                <h3 className="text-sm font-semibold flex items-center gap-2">
                  <ArrowRightLeft className="w-4 h-4 text-blue-600" />
                  {L(
                    'ইন্টার-ব্রাঞ্চ স্টক ট্রান্সফার',
                    'Inter-Branch Stock Transfer',
                    'अंतर-शाखा स्टॉक ट्रांसफर',
                    'انٹر برانچ اسٹاک ٹرانسفر'
                  )}
                </h3>

                {transferMsg && (
                  <div className="p-3 rounded-lg bg-emerald-50 dark:bg-emerald-950/30 border border-emerald-200 dark:border-emerald-900 text-emerald-700 dark:text-emerald-300 font-medium">
                    {transferMsg}
                  </div>
                )}

                <div className="grid grid-cols-2 gap-2.5">
                  <div>
                    <label className="block font-medium mb-1">
                      {L('যেই ব্রাঞ্চ থেকে *', 'From Branch *', 'किस शाखा से *', 'کس برانچ سے *')}
                    </label>
                    <select
                      value={fromBranchId || branches[0]?.id || ''}
                      onChange={(e) => {
                        const nextSrc = e.target.value;
                        setFromBranchId(nextSrc);
                        setTransferItems((prev) =>
                          prev
                            .map((it) => {
                              const p = products.find((x) => x.id === it.productId);
                              const avail = p ? getProductBranchQty(p, nextSrc) : 0;
                              if (avail <= 0) return null;
                              return { ...it, qty: Math.min(it.qty, avail) };
                            })
                            .filter((x): x is StockTransferItem => Boolean(x))
                        );
                      }}
                      className="w-full px-3 py-2 border border-slate-200 dark:border-slate-700 rounded-lg bg-slate-50 dark:bg-slate-950"
                    >
                      {branches.map((b) => (
                        <option key={b.id} value={b.id}>
                          {b.name}
                        </option>
                      ))}
                    </select>
                    <p className="mt-1 text-[10px] text-slate-500 dark:text-slate-400 leading-snug">
                      {L('যে গোডাউন/দোকান থেকে মাল যাবে সেটি বাছুন।', 'Select source branch to send stock from.')}
                    </p>
                  </div>
                  <div>
                    <label className="block font-medium mb-1">
                      {L('যেই ব্রাঞ্চে যাবে *', 'To Branch *', 'किस शाखा में *', 'کس برانچ میں *')}
                    </label>
                    <select
                      value={toBranchId || branches[1]?.id || ''}
                      onChange={(e) => setToBranchId(e.target.value)}
                      className="w-full px-3 py-2 border border-slate-200 dark:border-slate-700 rounded-lg bg-slate-50 dark:bg-slate-950"
                    >
                      {branches.map((b) => (
                        <option key={b.id} value={b.id}>
                          {b.name}
                        </option>
                      ))}
                    </select>
                    <p className="mt-1 text-[10px] text-slate-500 dark:text-slate-400 leading-snug">
                      {L('যে ব্রাঞ্চে মাল পৌঁছাবে সেটি বাছুন (উৎসের চেয়ে আলাদা)।', 'Select destination branch (must differ from source).')}
                    </p>
                  </div>
                </div>

                <div>
                  <label className="block font-medium mb-1">
                    {L('ট্রান্সফারের জন্য প্রোডাক্ট খুঁজুন', 'Search Product to Move', 'ट्रांसफर हेतु उत्पाद खोजें', 'ٹرانسفر کے لیے پروڈکٹ تلاش کریں')}
                  </label>
                  <input
                    value={transferSearch}
                    onChange={(e) => setTransferSearch(e.target.value)}
                    placeholder="Model or SKU..."
                    className="w-full px-3 py-2 border border-slate-200 dark:border-slate-700 rounded-lg bg-slate-50 dark:bg-slate-950 mb-2"
                  />
                  <div className="max-h-40 overflow-y-auto border border-slate-200 dark:border-slate-800 rounded-lg divide-y divide-slate-100 dark:divide-slate-800">
                    {transferCatalog.map((p) => {
                      const srcId = fromBranchId || branches[0]?.id || '';
                      const avail = getProductBranchQty(p, srcId);
                      return (
                        <button
                          key={p.id}
                          type="button"
                          disabled={avail <= 0}
                          onClick={() => addTransferItem(p)}
                          className="w-full px-3 py-2 flex items-center justify-between text-left hover:bg-slate-50 dark:hover:bg-slate-800/60 disabled:opacity-40"
                        >
                          <div>
                            <div className="font-semibold text-slate-900 dark:text-white">
                              {p.brand} {p.modelName}
                            </div>
                            <div className="text-[10px] font-mono text-slate-500">
                              {p.sku} · {p.qualityGrade}
                            </div>
                          </div>
                          <span className={`font-mono font-semibold ${avail > 0 ? 'text-blue-600' : 'text-slate-500 dark:text-slate-400'}`}>
                            {avail} pcs {avail > 0 ? '+' : ''}
                          </span>
                        </button>
                      );
                    })}
                  </div>
                </div>

                {transferItems.length > 0 && (
                  <div className="space-y-2 border-t border-slate-200 dark:border-slate-800 pt-3">
                    <div className="font-semibold">
                      Selected Items ({transferItems.reduce((s, it) => s + it.qty, 0)} pcs)
                    </div>
                    {transferItems.map((it) => {
                      const srcId = fromBranchId || branches[0]?.id || '';
                      const prod = products.find((p) => p.id === it.productId);
                      const maxAvail = prod ? getProductBranchQty(prod, srcId) : it.qty;
                      return (
                        <div
                          key={it.productId}
                          className="flex items-center justify-between gap-2 p-2 rounded-lg bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800"
                        >
                          <div className="min-w-0 flex-1">
                            <div className="font-medium truncate">
                              {it.brand} {it.modelName}
                            </div>
                            <div className="text-[10px] font-mono text-slate-500">
                              {it.sku} · Max {maxAvail} pcs
                            </div>
                          </div>
                          <input
                            type="number"
                            min={1}
                            max={Math.max(1, maxAvail)}
                            value={it.qty}
                            onChange={(e) => {
                              const raw = Math.max(1, Number(e.target.value) || 1);
                              const clamped = Math.min(Math.max(1, maxAvail), raw);
                              setTransferItems((prev) =>
                                prev.map((x) =>
                                  x.productId === it.productId
                                    ? { ...x, qty: clamped }
                                    : x
                                )
                              );
                            }}
                            className="w-16 px-2 py-1 text-center font-mono border border-slate-200 dark:border-slate-700 rounded bg-white dark:bg-slate-900"
                          />
                          <button
                            type="button"
                            onClick={() =>
                              setTransferItems((prev) =>
                                prev.filter((x) => x.productId !== it.productId)
                              )
                            }
                            className="p-1 text-red-500"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      );
                    })}
                  </div>
                )}

                <div>
                  <label className="block font-medium mb-1">Notes</label>
                  <input
                    value={transferNotes}
                    onChange={(e) => setTransferNotes(e.target.value)}
                    placeholder="Restocking showroom counter from godown..."
                    className="w-full px-3 py-2 border border-slate-200 dark:border-slate-700 rounded-lg bg-slate-50 dark:bg-slate-950"
                  />
                  <p className="mt-1 text-[10px] text-slate-500 dark:text-slate-400 leading-snug">
                    {L('ঐচ্ছিক: কেন পাঠানো হচ্ছে ছোট নোট। ফাঁকা রাখলেও হবে।', 'Optional transfer note; safe to leave blank.')}
                  </p>
                </div>

                <button
                  type="submit"
                  disabled={
                    transferBusy ||
                    transferItems.length === 0 ||
                    (fromBranchId || branches[0]?.id) === (toBranchId || branches[1]?.id)
                  }
                  className="w-full inline-flex items-center justify-center gap-2 py-2.5 bg-blue-600 hover:bg-blue-700 text-white font-semibold rounded-lg disabled:opacity-50"
                >
                  <ArrowRightLeft className="w-4 h-4" />
                  {transferBusy
                    ? t.loading
                    : L('স্টক ট্রান্সফার কনফার্ম করুন', 'Confirm Stock Transfer', 'स्टॉक ट्रांसफर पक्का करें', 'اسٹاک ٹرانسفر کنفرم کریں')}
                </button>
              </form>
              )}

              <div className="xl:col-span-7 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden">
                <div className="px-5 py-4 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between">
                  <h3 className="text-sm font-semibold">
                    {L('স্টক ট্রান্সফার হিস্টোরি', 'Stock Transfer History', 'स्टॉक ट्रांसफर इतिहास', 'اسٹاک ٹرانسفر تاریخ')}
                  </h3>
                  <button
                    type="button"
                    onClick={() =>
                      exportCsvFile(
                        'hishabdesk_stock_transfers.csv',
                        ['Date', 'Transfer No', 'From', 'To', 'Total Qty', 'By', 'Notes'],
                        stockTransfers.map((tr) => [
                          formatDateTime(tr.createdAt),
                          tr.transferNo,
                          tr.fromBranchName,
                          tr.toBranchName,
                          tr.totalQty,
                          tr.createdByName || '',
                          tr.notes || '',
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
                        <th className="px-4 py-2.5 text-left font-medium">Voucher &amp; Date</th>
                        <th className="px-4 py-2.5 text-left font-medium">Route</th>
                        <th className="px-4 py-2.5 text-right font-medium">Moved Qty</th>
                        <th className="px-4 py-2.5 text-left font-medium">By</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                      {stockTransfers.map((tr) => (
                        <tr key={tr.id}>
                          <td className="px-4 py-2.5">
                            <div className="font-mono font-semibold text-slate-900 dark:text-white">
                              {tr.transferNo}
                            </div>
                            <div className="text-[11px] text-slate-500">
                              {formatDateTime(tr.createdAt)}
                            </div>
                          </td>
                          <td className="px-4 py-2.5">
                            <div className="font-medium text-slate-800 dark:text-slate-200">
                              {tr.fromBranchName} → {tr.toBranchName}
                            </div>
                            <div className="text-[11px] text-slate-500">
                              {tr.items.map((it) => `${it.modelName} (${it.qty})`).join(', ')}
                            </div>
                          </td>
                          <td className="px-4 py-2.5 text-right font-mono font-bold text-blue-600">
                            {tr.totalQty} pcs
                          </td>
                          <td className="px-4 py-2.5 text-slate-600 dark:text-slate-300">
                            {tr.createdByName || 'Staff'}
                          </td>
                        </tr>
                      ))}
                      {stockTransfers.length === 0 && (
                        <tr>
                          <td colSpan={4} className="px-4 py-10 text-center text-slate-500">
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
        </div>
      )}

      {/* Add Branch / Godown Modal */}
      {branchModalOpen && (
        <div className="fixed inset-0 z-50 bg-slate-950/70 flex items-end sm:items-center justify-center p-0 sm:p-4 pt-[env(safe-area-inset-top,0px)] sm:pt-4 overflow-hidden">
          <form
            onSubmit={handleSaveBranch}
            className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-t-2xl sm:rounded-xl w-full max-w-md max-h-full sm:max-h-[90dvh] flex flex-col overflow-hidden shadow-xl"
          >
            <div className="px-4 sm:px-5 py-3.5 sm:py-4 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between gap-2 shrink-0 bg-white dark:bg-slate-900">
              <h3 className="text-sm font-semibold truncate">
                {L('নতুন ব্রাঞ্চ / গোডাউন যোগ করুন', 'Add Showroom / Godown', 'शोरूम / गोदाम जोड़ें', 'شوروم / گودام شامل کریں')}
              </h3>
              <button
                type="button"
                onClick={() => setBranchModalOpen(false)}
                className="p-2 -me-1 rounded-lg hover:bg-slate-100 dark:hover:bg-slate-800 shrink-0"
                aria-label="Close"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="flex-1 min-h-0 overflow-y-auto overscroll-contain p-4 sm:p-5 space-y-3 text-xs">
              <div>
                <label className="block font-medium mb-1">Branch / Godown Name *</label>
                <input
                  required
                  value={branchName}
                  onChange={(e) => setBranchName(e.target.value)}
                  placeholder="e.g. Gulistan Godown 2"
                  className="w-full px-3 py-2 border border-slate-200 dark:border-slate-700 rounded-lg bg-slate-50 dark:bg-slate-950"
                />
                <p className="mt-1 text-[10px] text-slate-500 dark:text-slate-400 leading-snug">
                  {L('আবশ্যক: দোকান বা গোডাউনের স্পষ্ট নাম লিখুন।', 'Required: clear showroom or godown name.')}
                </p>
              </div>
              <div>
                <label className="block font-medium mb-1">Location Type</label>
                <select
                  value={branchType}
                  onChange={(e) => setBranchType(e.target.value as BranchType)}
                  className="w-full px-3 py-2 border border-slate-200 dark:border-slate-700 rounded-lg bg-slate-50 dark:bg-slate-950"
                >
                  <option value="Showroom">Showroom</option>
                  <option value="Godown">Godown / Warehouse</option>
                  <option value="Service Center">Service Center</option>
                </select>
                <p className="mt-1 text-[10px] text-slate-500 dark:text-slate-400 leading-snug">
                  {L('এটি শোরুম, গোডাউন নাকি সার্ভিস সেন্টার তা বাছুন।', 'Choose whether showroom, godown, or service center.')}
                </p>
              </div>
              <div>
                <label className="block font-medium mb-1">Address</label>
                <input
                  value={branchAddress}
                  onChange={(e) => setBranchAddress(e.target.value)}
                  placeholder="Floor / Market / Area..."
                  className="w-full px-3 py-2 border border-slate-200 dark:border-slate-700 rounded-lg bg-slate-50 dark:bg-slate-950"
                />
                <p className="mt-1 text-[10px] text-slate-500 dark:text-slate-400 leading-snug">
                  {L('ঐচ্ছিক: ফ্লোর/মার্কেট ঠিকানা। ফাঁকা রাখলেও হবে।', 'Optional address; safe to leave blank.')}
                </p>
              </div>
              <div>
                <label className="block font-medium mb-1">Phone</label>
                <input
                  value={branchPhone}
                  onChange={(e) => setBranchPhone(e.target.value)}
                  placeholder="017..."
                  className="w-full px-3 py-2 border border-slate-200 dark:border-slate-700 rounded-lg bg-slate-50 dark:bg-slate-950"
                />
                <p className="mt-1 text-[10px] text-slate-500 dark:text-slate-400 leading-snug">
                  {L('ঐচ্ছিক: ব্রাঞ্চের যোগাযোগ নম্বর। ফাঁকা রাখলেও হবে।', 'Optional branch contact phone.')}
                </p>
              </div>
            </div>
            <div className="px-4 sm:px-5 py-3.5 sm:py-4 border-t border-slate-200 dark:border-slate-800 flex justify-end gap-2 shrink-0 bg-white dark:bg-slate-900 pb-[max(0.875rem,env(safe-area-inset-bottom,0px))] sm:pb-4">
              <button
                type="button"
                onClick={() => setBranchModalOpen(false)}
                className="px-4 py-2 text-xs font-medium border border-slate-200 dark:border-slate-700 rounded-lg"
              >
                {t.cancel}
              </button>
              <button
                type="submit"
                disabled={transferBusy}
                className="px-5 py-2 text-xs font-semibold bg-blue-600 hover:bg-blue-700 text-white rounded-lg"
              >
                {t.save}
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Add / Edit Product Modal */}
      {modalOpen && (
        <div className="fixed inset-0 z-50 bg-slate-950/70 flex items-end sm:items-center justify-center p-0 sm:p-4 pt-[env(safe-area-inset-top,0px)] sm:pt-4 overflow-hidden">
          <form
            onSubmit={handleSave}
            className="bg-white dark:bg-slate-900 border-0 sm:border border-slate-200 dark:border-slate-800 rounded-none sm:rounded-xl w-full max-w-2xl h-full max-h-full sm:h-auto sm:max-h-[90dvh] flex flex-col overflow-hidden shadow-2xl"
          >
            <div className="px-4 sm:px-5 py-3 sm:py-4 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between gap-2 shrink-0 bg-white dark:bg-slate-900">
              <h3 className="text-sm sm:text-base font-semibold truncate">
                {editing
                  ? L('পণ্য সম্পাদনা করুন', 'Edit Product', 'उत्पाद संपादित करें', 'پروڈکٹ ترمیم کریں')
                  : t.addProduct}
              </h3>
              <button
                type="button"
                onClick={() => setModalOpen(false)}
                className="p-2 -me-1 rounded-lg hover:bg-slate-100 dark:hover:bg-slate-800 shrink-0"
                aria-label="Close"
              >
                <X className="w-5 h-5 sm:w-4 sm:h-4" />
              </button>
            </div>

            <div className="flex-1 min-h-0 overflow-y-auto overflow-x-hidden overscroll-contain">
            <div className="p-4 sm:p-5 grid grid-cols-1 sm:grid-cols-2 gap-3.5 sm:gap-4 text-xs">
              <div>
                <label className="block font-medium mb-1">
                  {L(preset.brandLabelBn, preset.brandLabelEn, preset.brandLabelEn, preset.brandLabelEn)} *
                </label>
                <input
                  required
                  list="hd-brand-list"
                  value={brand}
                  onChange={(e) => setBrand(e.target.value)}
                  className="w-full px-3 py-2 border border-slate-200 dark:border-slate-700 rounded-lg bg-white dark:bg-slate-950"
                />
                <datalist id="hd-brand-list">
                  {availableBrands.map((b) => (
                    <option key={b} value={b} />
                  ))}
                </datalist>
                <p className="mt-1 text-[10px] text-slate-500 dark:text-slate-400 leading-snug">
                  {L('আবশ্যক: তালিকা থেকে বাছুন বা নতুন ব্র্যান্ড লিখুন (যেমন: Samsung)।', 'Required: pick existing or type a new brand (e.g., Samsung).')}
                </p>
              </div>
              <div>
                <label className="block font-medium mb-1">
                  {L(preset.modelLabelBn, preset.modelLabelEn, preset.modelLabelEn, preset.modelLabelEn)} *
                </label>
                <input
                  ref={modelInputRef}
                  required
                  value={modelName}
                  onChange={(e) => setModelName(e.target.value)}
                  placeholder={preset.sampleCsvRows[0]?.model || 'Product Name'}
                  className="w-full px-3 py-2 border border-slate-200 dark:border-slate-700 rounded-lg bg-white dark:bg-slate-950"
                />
                <p className="mt-1 text-[10px] text-slate-500 dark:text-slate-400 leading-snug">
                  {L('আবশ্যক: পণ্যের পুরো নাম লিখুন। এই নামটি বিল ও মেমোতে দেখাবে।', 'Required: enter the full product name shown on memos and lists.')}
                </p>
              </div>
              <div>
                <label className="block font-medium mb-1">
                  {L(preset.categoryLabelBn, preset.categoryLabelEn, preset.categoryLabelEn, preset.categoryLabelEn)} *
                </label>
                <input
                  required
                  list="hd-category-list"
                  value={partType}
                  onChange={(e) => setPartType(e.target.value as PartType)}
                  placeholder={L('যেমন: নতুন ক্যাটাগরি লিখুন', 'Select or type custom category')}
                  className="w-full px-3 py-2 border border-slate-200 dark:border-slate-700 rounded-lg bg-white dark:bg-slate-950"
                />
                <datalist id="hd-category-list">
                  {availableCategories.map((pt) => (
                    <option key={pt} value={pt} />
                  ))}
                </datalist>
                <p className="mt-1 text-[10px] text-slate-500 dark:text-slate-400">
                  {L(
                    'কাস্টম ক্যাটাগরি: নিজের যেকোনো নাম লিখলেই অটো সেভ হয়ে তালিকায় যুক্ত হবে।',
                    'Type any custom category name — it saves automatically to your list.'
                  )}
                </p>
              </div>
              <div>
                <label className="block font-medium mb-1">
                  {L(preset.variantLabelBn, preset.variantLabelEn, preset.variantLabelEn, preset.variantLabelEn)} *
                </label>
                <input
                  required
                  list="hd-variant-list"
                  value={qualityGrade}
                  onChange={(e) => setQualityGrade(e.target.value as QualityGrade)}
                  placeholder={L('যেমন: Original, Large, 500ml', 'Select or type sub-category / grade')}
                  className="w-full px-3 py-2 border border-slate-200 dark:border-slate-700 rounded-lg bg-white dark:bg-slate-950"
                />
                <datalist id="hd-variant-list">
                  {availableVariants.map((qg) => (
                    <option key={qg} value={qg} />
                  ))}
                </datalist>
                <p className="mt-1 text-[10px] text-slate-500 dark:text-slate-400">
                  {L(
                    'সাব-ক্যাটাগরি / কোয়ালিটি / সাইজ: নিজের মতো লিখলেই ফিল্টারে পাওয়া যাবে।',
                    'Sub-category, quality, or size — type freely to create a new one.'
                  )}
                </p>
              </div>
              <div>
                <label className="block font-medium mb-1">SKU Code *</label>
                <input
                  required
                  value={sku}
                  onChange={(e) => setSku(e.target.value)}
                  className="w-full px-3 py-2 font-mono border border-slate-200 dark:border-slate-700 rounded-lg bg-white dark:bg-slate-950"
                />
                <p className="mt-1 text-[10px] text-slate-500 dark:text-slate-400 leading-snug">
                  {L('আবশ্যক: পণ্যের ইউনিক কোড (যেমন: SAM-A54-01)। সার্চ, রিপোর্ট ও CSV আপডেটে লাগে।', 'Required: unique product code (e.g., SAM-A54-01) for search & CSV updates.')}
                </p>
              </div>
              <div>
                <label className="block font-medium mb-1">Barcode (Code-128 / EAN)</label>
                <div className="flex gap-1.5">
                  <input
                    required
                    value={barcode}
                    onChange={(e) => setBarcode(e.target.value)}
                    className="flex-1 min-w-0 px-3 py-2 font-mono border border-slate-200 dark:border-slate-700 rounded-lg bg-white dark:bg-slate-950"
                  />
                  <button
                    type="button"
                    onClick={() => setBarcode(generateBarcodeDigits())}
                    className="shrink-0 px-3 py-2 border border-slate-200 dark:border-slate-700 rounded-lg hover:bg-slate-50 dark:hover:bg-slate-800"
                  >
                    Gen
                  </button>
                </div>
                <p className="mt-1 text-[10px] text-slate-500 dark:text-slate-400 leading-snug">
                  {L('আবশ্যক: স্ক্যানার বিলের জন্য। বারকোড না থাকলে Gen চাপুন, অটো তৈরি হবে।', 'Required for barcode scanning. Tap Gen if the item has no barcode.')}
                </p>
              </div>
              <div>
                <label className="block font-medium mb-1">
                  {L(
                    `ইমপোর্ট দর (FX) · রেট ${curSym}${defaultRmbRate}`,
                    `Import Price (FX) · Rate ${curSym}${defaultRmbRate}`,
                    `आयात दर (FX) · दर ${curSym}${defaultRmbRate}`,
                    `درآمد قیمت (FX) · ریٹ ${curSym}${defaultRmbRate}`
                  )}
                </label>
                <input
                  type="number"
                  step="0.1"
                  min={0}
                  value={chinaPriceRmb}
                  onChange={(e) => handleRmbAutoCalc(Number(e.target.value))}
                  className="w-full px-3 py-2 font-mono border border-slate-200 dark:border-slate-700 rounded-lg bg-white dark:bg-slate-950"
                />
                <p className="mt-1 text-[10px] text-slate-500 dark:text-slate-400">
                  {L(
                    'দেশি পণ্য হলে 0 রাখুন। বিদেশি দাম দিলে নিচের ল্যান্ডেড দর অটো বের হবে।',
                    'Leave 0 for local goods. Entering FX price auto-calculates landed cost.'
                  )}
                </p>
              </div>
              <div>
                <label className="block font-medium mb-1">
                  {L(`ল্যান্ডেড ক্রয়মূল্য (${curSym})`, `Landed Cost (${curSym})`, `लैंडेड लागत (${curSym})`, `لینڈڈ لاگت (${curSym})`)}
                </label>
                <input
                  type="number"
                  min={0}
                  value={landedCostBdt}
                  onChange={(e) => setLandedCostBdt(Number(e.target.value))}
                  className="w-full px-3 py-2 font-mono border border-slate-200 dark:border-slate-700 rounded-lg bg-white dark:bg-slate-950"
                />
                <p className="mt-1 text-[10px] text-blue-700 dark:text-blue-300 leading-snug">
                  {L(
                    'সহজ অর্থ: কেনা দাম + ভাড়া/কুরিয়ারসহ ১ পিসের মোট আসল খরচ (যেমন: ১০০+১০ = 110)। এই অঙ্ক দিয়েই লাভ হিসাব হয়।',
                    'Total real cost per 1 pc (buy price + freight/duty, e.g., 100+10 = 110). Used for profit math.'
                  )}
                </p>
              </div>
              <div>
                <label className="block font-medium mb-1">
                  {L(`পাইকারি রেট (${curSym}) *`, `Wholesale Rate (${curSym}) *`, `थोक दर (${curSym}) *`, `تھوک ریٹ (${curSym}) *`)}
                </label>
                <input
                  type="number"
                  min={0}
                  required
                  value={wholesalePrice}
                  onChange={(e) => setWholesalePrice(Number(e.target.value))}
                  className="w-full px-3 py-2 font-mono border border-slate-200 dark:border-slate-700 rounded-lg bg-white dark:bg-slate-950"
                />
                <p className="mt-1 text-[10px] text-slate-500 dark:text-slate-400 leading-snug">
                  {L('আবশ্যক: পাইকারি/ডিলার দর (ল্যান্ডেড দরের চেয়ে বেশি রাখুন)। POS পাইকারি মোডে অটো বসে।', 'Required: dealer/bulk rate (keep above landed cost). Auto-used in Wholesale POS.')}
                </p>
              </div>
              <div>
                <label className="block font-medium mb-1">
                  {L(`খুচরা মূল্য (${curSym}) *`, `Retail Price (${curSym}) *`, `खुदरा मूल्य (${curSym}) *`, `پرچون قیمت (${curSym}) *`)}
                </label>
                <input
                  type="number"
                  min={0}
                  required
                  value={retailPrice}
                  onChange={(e) => setRetailPrice(Number(e.target.value))}
                  className="w-full px-3 py-2 font-mono border border-slate-200 dark:border-slate-700 rounded-lg bg-white dark:bg-slate-950"
                />
                <p className="mt-1 text-[10px] text-slate-500 dark:text-slate-400 leading-snug">
                  {L('আবশ্যক: সাধারণ ক্রেতার বিক্রির দাম। POS খুচরা মোডে এই দাম অটো বসে।', 'Required: normal customer price. Auto-used in Retail POS.')}
                </p>
              </div>
              <div>
                <label className="block font-medium mb-1">
                  {L('বর্তমান স্টক সংখ্যা (Qty)', 'Opening / Current Stock Qty')}
                </label>
                <input
                  type="number"
                  min={0}
                  value={stockQty}
                  onChange={(e) => setStockQty(Number(e.target.value))}
                  className="w-full px-3 py-2 font-mono border border-slate-200 dark:border-slate-700 rounded-lg bg-white dark:bg-slate-950"
                />
                <p className="mt-1 text-[10px] text-slate-500 dark:text-slate-400 leading-snug">
                  {L('দোকানে এখন কয় পিস আছে লিখুন। ফাঁকা বা 0 রাখলে স্টক শূন্য দেখাবে।', 'Units currently on hand. Leave 0 if out of stock.')}
                </p>
              </div>
              <div className="grid grid-cols-2 gap-2">
                <div>
                  <label className="block font-medium mb-1">Rack / Bin</label>
                  <input
                    value={rackLocation}
                    onChange={(e) => setRackLocation(e.target.value)}
                    placeholder="A-04"
                    className="w-full px-3 py-2 font-mono border border-slate-200 dark:border-slate-700 rounded-lg bg-white dark:bg-slate-950"
                  />
                  <p className="mt-1 text-[10px] text-slate-500 dark:text-slate-400 leading-snug">
                    {L('ঐচ্ছিক: তাক নম্বর (যেমন A-04)। ফাঁকা রাখলেও হবে।', 'Optional shelf location; safe to leave blank.')}
                  </p>
                </div>
                <div>
                  <label className="block font-medium mb-1">Warranty (Days)</label>
                  <input
                    type="number"
                    min={0}
                    max={365}
                    value={warrantyDays}
                    onChange={(e) => setWarrantyDays(Number(e.target.value))}
                    className="w-full px-3 py-2 font-mono border border-slate-200 dark:border-slate-700 rounded-lg bg-white dark:bg-slate-950"
                  />
                  <p className="mt-1 text-[10px] text-slate-500 dark:text-slate-400 leading-snug">
                    {L('ঐচ্ছিক: ওয়ারেন্টি দিন (মেমোতে ছাপবে)। না থাকলে 0।', 'Optional days on memo; 0 = no warranty.')}
                  </p>
                </div>
              </div>
              <div>
                <label className="block font-medium mb-1">Min Reorder Level</label>
                <input
                  type="number"
                  min={0}
                  value={reorderLevel}
                  onChange={(e) => setReorderLevel(Number(e.target.value))}
                  className="w-full px-3 py-2 font-mono border border-slate-200 dark:border-slate-700 rounded-lg bg-white dark:bg-slate-950"
                />
                <p className="mt-1 text-[10px] text-slate-500 dark:text-slate-400 leading-snug">
                  {L('ঐচ্ছিক: স্টক কততে নামলে অ্যালার্ট চান (যেমন: 5)। 0 রাখলে অ্যালার্ট বন্ধ থাকবে।', 'Optional low-stock alert threshold (e.g., 5). Keep 0 to disable.')}
                </p>
              </div>
              <div>
                <label className="block font-medium mb-1">
                  {L('সাপ্লায়ার / ইমপোর্টার নাম', 'Supplier / Origin Name', 'सप्लायर / आपूर्तिकर्ता नाम', 'سپلائر / فراہم کنندہ نام')}
                </label>
                <input
                  value={supplierName}
                  onChange={(e) => setSupplierName(e.target.value)}
                  className="w-full px-3 py-2 border border-slate-200 dark:border-slate-700 rounded-lg bg-white dark:bg-slate-950"
                />
                <p className="mt-1 text-[10px] text-slate-500 dark:text-slate-400 leading-snug">
                  {L('ঐচ্ছিক: কোন সাপ্লায়ার/কোম্পানি থেকে কেনা। ফাঁকা রাখলেও সমস্যা নেই।', 'Optional vendor name for purchase tracking; safe to leave blank.')}
                </p>
              </div>
              <div>
                <label className="block font-medium mb-1">
                  {L('ব্যাচ / লট নং (ঐচ্ছিক)', 'Batch / Lot No (Optional)', 'बैच / लॉट नं. (वैकल्पिक)', 'بیچ / لاٹ نمبر (اختیاری)')}
                </label>
                <input
                  value={batchNo}
                  onChange={(e) => setBatchNo(e.target.value)}
                  placeholder="e.g. BATCH-2026-04"
                  className="w-full px-3 py-2 font-mono border border-slate-200 dark:border-slate-700 rounded-lg bg-white dark:bg-slate-950"
                />
                <p className="mt-1 text-[10px] text-slate-500 dark:text-slate-400 leading-snug">
                  {L('ঐচ্ছিক: ওষুধ/খাবার/কসমেটিকসের ব্যাচ নম্বর। দরকার না হলে ফাঁকা রাখুন।', 'Optional batch ID (medicine/food/cosmetics). Safe to leave blank.')}
                </p>
              </div>
              <div>
                <label className="block font-medium mb-1">
                  {L('মেয়াদোত্তীর্ণ তারিখ / Expiry Date', 'Expiry Date (Optional)', 'समाप्ति तिथि / Expiry Date', 'میعاد ختم ہونے کی تاریخ')}
                </label>
                <input
                  type="date"
                  value={expiryDate}
                  onChange={(e) => setExpiryDate(e.target.value)}
                  className="w-full px-3 py-2 font-mono border border-slate-200 dark:border-slate-700 rounded-lg bg-white dark:bg-slate-950"
                />
                <p className="mt-1 text-[10px] text-slate-500 dark:text-slate-400 leading-snug">
                  {L('ঐচ্ছিক: তারিখ দিলে মেয়াদ শেষের আগে সতর্কতা দেখাবে। সাধারণ পণ্যে ফাঁকা রাখুন।', 'Optional expiry alert date. Leave blank for non-expiring items.')}
                </p>
              </div>
              <div className="sm:col-span-2 pt-1">
                <div className="flex items-center gap-2.5">
                  <input
                    id="hd-track-serial"
                    type="checkbox"
                    checked={trackSerial}
                    onChange={(e) => setTrackSerial(e.target.checked)}
                    className="w-4 h-4 rounded border-slate-300 text-blue-600 focus:ring-blue-500"
                  />
                  <label htmlFor="hd-track-serial" className="font-medium text-slate-800 dark:text-slate-200">
                    {L(
                      'IMEI / সিরিয়াল নম্বর ট্র্যাক করুন (POS মেমো ও QR ভেরিফিকেশনে দেখাবে)',
                      'Track IMEI / Serial Number on POS memos & QR verification',
                      'POS मेमो व QR सत्यापन में IMEI / सीरियल नंबर ट्रैक करें',
                      'POS میمو اور QR تصدیق پر IMEI / سیریل نمبر ٹریک کریں'
                    )}
                  </label>
                </div>
                <p className="mt-1 ml-6 text-[10px] text-slate-500 dark:text-slate-400 leading-snug">
                  {L('শুধু প্রতি পিসের আলাদা IMEI/সিরিয়াল আছে এমন পণ্যে টিক দিন। সাধারণ পণ্যে বন্ধ রাখুন।', 'Turn ON only for unique-serial items (phones/electronics); leave OFF otherwise.')}
                </p>
              </div>
              <div className="sm:col-span-2 grid grid-cols-1 sm:grid-cols-3 gap-2 pt-2 border-t border-slate-100 dark:border-slate-800">
                <div>
                  <label className="block font-medium mb-1">
                    {L('বেস ইউনিট (বিক্রি)', 'Base Unit (Sell)', 'बेस इकाई (बिक्री)', 'بنیادی اکائی (فروخت)')}
                  </label>
                  <input
                    value={baseUnit}
                    onChange={(e) => setBaseUnit(e.target.value)}
                    placeholder="pcs"
                    className="w-full px-3 py-2 border border-slate-200 dark:border-slate-700 rounded-lg bg-white dark:bg-slate-950"
                  />
                  <p className="mt-1 text-[10px] text-slate-500 dark:text-slate-400 leading-snug">
                    {L('বিক্রির ছোট একক (যেমন: pcs, kg, bottle)। মেমোতে দেখাবে।', 'Smallest selling unit (e.g., pcs, kg, bottle).')}
                  </p>
                </div>
                <div>
                  <label className="block font-medium mb-1">
                    {L('বড় ইউনিট (ক্রয়/কার্টন)', 'Bulk Unit (Optional)', 'बल्क इकाई (कार्टन/बॉक्स)', 'بلک اکائی (کارٹن/باکس)')}
                  </label>
                  <input
                    value={purchaseUnit}
                    onChange={(e) => setPurchaseUnit(e.target.value)}
                    placeholder="Carton / Box / Dozen"
                    className="w-full px-3 py-2 border border-slate-200 dark:border-slate-700 rounded-lg bg-white dark:bg-slate-950"
                  />
                  <p className="mt-1 text-[10px] text-slate-500 dark:text-slate-400 leading-snug">
                    {L('ঐচ্ছিক: কার্টন/ডজনে কিনলে লিখুন। পিসে কিনলে ফাঁকা রাখুন।', 'Optional bulk pack name; leave blank for single pieces.')}
                  </p>
                </div>
                <div>
                  <label className="block font-medium mb-1">
                    {L('১ বড় ইউনিটে কয়টি?', 'Qty per Bulk Unit', '1 बल्क इकाई में मात्रा', '1 بلک اکائی میں تعداد')}
                  </label>
                  <input
                    type="number"
                    min={1}
                    value={unitConversionFactor}
                    onChange={(e) => setUnitConversionFactor(Math.max(1, Number(e.target.value) || 1))}
                    className="w-full px-3 py-2 font-mono border border-slate-200 dark:border-slate-700 rounded-lg bg-white dark:bg-slate-950"
                  />
                  <p className="mt-1 text-[10px] text-slate-500 dark:text-slate-400 leading-snug">
                    {L('১ বড় ইউনিটে কয়টি পিস (যেমন: ডজনে 12)। ফাঁকা হলে 1 রাখুন।', 'Base units per bulk pack (e.g., 12/dozen); keep 1 if unused.')}
                  </p>
                </div>
              </div>
            </div>
            </div>

            <div className="px-4 sm:px-5 py-3 sm:py-4 border-t border-slate-200 dark:border-slate-800 flex items-center justify-end gap-2 shrink-0 bg-white dark:bg-slate-900 pb-[max(0.75rem,env(safe-area-inset-bottom,0px))] sm:pb-4">
              <button
                type="button"
                onClick={() => setModalOpen(false)}
                className="flex-1 sm:flex-none px-4 py-2.5 sm:py-2 text-xs font-medium border border-slate-200 dark:border-slate-700 rounded-lg hover:bg-slate-50 dark:hover:bg-slate-800"
              >
                {t.cancel}
              </button>
              <button
                type="submit"
                disabled={saving}
                className="flex-1 sm:flex-none px-5 py-2.5 sm:py-2 text-xs font-semibold bg-blue-600 hover:bg-blue-700 text-white rounded-lg disabled:opacity-50"
              >
                {saving ? t.loading : t.save}
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Quick Restock / Edit Modal when scanning an existing product */}
      {restockTarget && (
        <div className="fixed inset-0 z-50 bg-slate-950/70 flex items-end sm:items-center justify-center p-0 sm:p-4 pt-[env(safe-area-inset-top,0px)] sm:pt-4 overflow-hidden">
          <form
            onSubmit={handleConfirmRestock}
            className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-t-2xl sm:rounded-xl w-full max-w-md max-h-full sm:max-h-[90dvh] flex flex-col overflow-hidden shadow-xl"
          >
            <div className="px-4 sm:px-5 py-3.5 sm:py-4 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between gap-2 shrink-0 bg-white dark:bg-slate-900">
              <div className="min-w-0">
                <h3 className="text-sm font-semibold text-slate-900 dark:text-white truncate">
                  {L('বারকোড পাওয়া গেছে — দ্রুত স্টক-ইন', 'Barcode Found — Quick Stock-In', 'बारकोड मिला — त्वरित स्टॉक-इन', 'بارکوڈ مل گیا — فوری اسٹاک ان')}
                </h3>
                <p className="text-[11px] font-mono text-slate-500 mt-0.5 truncate">
                  {restockTarget.barcode} · {restockTarget.sku}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setRestockTarget(null)}
                className="p-2 -me-1 rounded-lg hover:bg-slate-100 dark:hover:bg-slate-800 shrink-0"
                aria-label="Close"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="flex-1 min-h-0 overflow-y-auto overscroll-contain p-4 sm:p-5 space-y-4 text-xs">
              <div className="p-3 rounded-lg bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800">
                <div className="font-semibold text-sm text-slate-900 dark:text-white">
                  {restockTarget.brand} {restockTarget.modelName}
                </div>
                <div className="text-slate-500 mt-0.5">
                  {restockTarget.partType} · {restockTarget.qualityGrade} ·{' '}
                  {L('বর্তমান স্টক:', 'Current Stock:', 'वर्तमान स्टॉक:', 'موجودہ اسٹاک:')}{' '}
                  <strong className="font-mono text-blue-600">{restockTarget.stockQty}</strong>
                </div>
              </div>
              <div>
                <label className="block font-medium mb-1">
                  {L('কত পিস স্টকে যোগ করবেন?', 'Quantity to Add (+)', 'कितनी मात्रा जोड़नी है (+)', 'کتنی تعداد شامل کریں (+)')}
                </label>
                <div className="flex flex-wrap items-center gap-2">
                  {[1, 5, 10, 25, 50].map((n) => (
                    <button
                      key={n}
                      type="button"
                      onClick={() => setRestockQty(n)}
                      className={`px-2.5 py-1.5 rounded-lg border font-mono font-semibold ${
                        restockQty === n
                          ? 'bg-blue-600 border-blue-600 text-white'
                          : 'border-slate-200 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800'
                      }`}
                    >
                      +{n}
                    </button>
                  ))}
                </div>
                <input
                  type="number"
                  value={restockQty}
                  onChange={(e) => setRestockQty(Number(e.target.value) || 0)}
                  className="w-full mt-2 px-3 py-2 font-mono text-sm border border-slate-200 dark:border-slate-700 rounded-lg bg-white dark:bg-slate-950"
                />
              </div>
            </div>
            <div className="px-4 sm:px-5 py-3.5 sm:py-4 border-t border-slate-200 dark:border-slate-800 flex items-center justify-between gap-2 shrink-0 bg-white dark:bg-slate-900 pb-[max(0.875rem,env(safe-area-inset-bottom,0px))] sm:pb-4">
              <button
                type="button"
                onClick={() => {
                  const p = restockTarget;
                  setRestockTarget(null);
                  openEditModal(p);
                }}
                className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium border border-slate-200 dark:border-slate-700 rounded-lg hover:bg-slate-50 dark:hover:bg-slate-800"
              >
                <Edit3 className="w-3.5 h-3.5" />
                {L('এডিট করুন', 'Edit Details', 'विवरण संपादित करें', 'تفصیلات تبدیل کریں')}
              </button>
              <button
                type="submit"
                disabled={restockBusy || restockQty === 0}
                className="px-5 py-2 text-xs font-semibold bg-emerald-600 hover:bg-emerald-700 text-white rounded-lg disabled:opacity-50"
              >
                {restockBusy
                  ? t.loading
                  : L(
                      `স্টক আপডেট (${restockQty > 0 ? `+${restockQty}` : restockQty})`,
                      `Update Stock (${restockQty > 0 ? `+${restockQty}` : restockQty})`,
                      `स्टॉक अपडेट (${restockQty > 0 ? `+${restockQty}` : restockQty})`,
                      `اسٹاک اپ ڈیٹ (${restockQty > 0 ? `+${restockQty}` : restockQty})`
                    )}
              </button>
            </div>
          </form>
        </div>
      )}

      <CameraScannerModal
        open={showCamera}
        onClose={() => setShowCamera(false)}
        onDetected={(code) => {
          if (scanModeForCamera === 'add') {
            handleBarcodeScan(code);
          } else {
            setSearch(code);
          }
        }}
        title={L(
          'বারকোড স্ক্যান (নতুন হলে অ্যাড হবে)',
          'Scan Barcode (Add or Restock)',
          'बारकोड स्कैन करें (जोड़ें या स्टॉक-इन)',
          'بارکوڈ اسکین کریں (شامل یا ری اسٹاک)'
        )}
      />

      <PrintBarcodeLabelsModal
        open={showLabels}
        products={labelProducts}
        shopName={shopName}
        lang={lang}
        onClose={() => setShowLabels(false)}
      />

      {/* Low-Stock Supplier Reorder Sheet Modal */}
      {reorderOpen && (
        <div className="fixed inset-0 z-50 bg-slate-950/70 flex items-end sm:items-center justify-center p-0 sm:p-4 pt-[env(safe-area-inset-top,0px)] sm:pt-4 overflow-hidden">
          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-t-2xl sm:rounded-xl w-full max-w-3xl max-h-full sm:max-h-[90dvh] flex flex-col overflow-hidden shadow-xl">
            <div className="px-4 sm:px-5 py-3.5 sm:py-4 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between gap-3 shrink-0 bg-white dark:bg-slate-900">
              <div className="min-w-0">
                <h3 className="text-base font-semibold flex items-center gap-2">
                  <AlertTriangle className="w-4 h-4 text-amber-600" />
                  {L(
                    `লো-স্টক রিঅর্ডার তালিকা (${lowStockProducts.length}টি আইটেম)`,
                    `Low-Stock Reorder Sheet (${lowStockProducts.length} SKUs)`,
                    `कम स्टॉक रीऑर्डर सूची (${lowStockProducts.length} SKU)`,
                    `کم اسٹاک ری آرڈر فہرست (${lowStockProducts.length} SKU)`
                  )}
                </h3>
                <p className="text-xs text-slate-500">
                  {L(
                    'সাপ্লায়ারকে WeChat বা WhatsApp-এ পাঠানোর জন্য ১ ক্লিকে কপি করুন।',
                    'Copy formatted supplier order for WeChat / WhatsApp or export CSV.',
                    'सप्लायर को WeChat / WhatsApp पर भेजने हेतु 1 क्लिक में कॉपी करें।',
                    'سپلائر کو WeChat / WhatsApp پر بھیجنے کے لیے 1 کلک میں کاپی کریں۔'
                  )}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setReorderOpen(false)}
                className="p-2 -me-1 rounded-lg hover:bg-slate-100 dark:hover:bg-slate-800 shrink-0"
                aria-label="Close"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="flex-1 min-h-0 overflow-auto overscroll-contain">
              <table className="w-full text-xs">
                <thead className="bg-slate-50 dark:bg-slate-950/60 text-slate-500 border-b border-slate-200 dark:border-slate-800">
                  <tr>
                    <th className="px-4 py-2.5 text-left font-medium">Model &amp; Grade</th>
                    <th className="px-4 py-2.5 text-left font-medium">Supplier</th>
                    <th className="px-4 py-2.5 text-right font-medium">Stock / Min</th>
                    <th className="px-4 py-2.5 text-right font-medium">Suggested Order</th>
                    {isAdminView && (
                      <th className="px-4 py-2.5 text-right font-medium">Last FX</th>
                    )}
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                  {lowStockProducts.map((p) => {
                    const suggestedOrder = Math.max(10, p.reorderLevel * 2 - p.stockQty);
                    return (
                      <tr key={p.id}>
                        <td className="px-4 py-2.5">
                          <div className="font-semibold text-slate-900 dark:text-white">
                            {p.brand} {p.modelName}
                          </div>
                          <div className="text-[11px] font-mono text-slate-500">
                            {p.sku} · {p.qualityGrade}
                          </div>
                        </td>
                        <td className="px-4 py-2.5 text-slate-600 dark:text-slate-300">
                          {p.supplierName || 'Supplier'}
                        </td>
                        <td className="px-4 py-2.5 text-right font-mono tabular-nums text-amber-600 font-semibold">
                          {p.stockQty} / {p.reorderLevel}
                        </td>
                        <td className="px-4 py-2.5 text-right font-mono tabular-nums font-bold text-blue-600">
                          {suggestedOrder} pcs
                        </td>
                        {isAdminView && (
                          <td className="px-4 py-2.5 text-right font-mono tabular-nums">
                            {formatRmb(p.chinaPriceRmb)}
                          </td>
                        )}
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>

            <div className="px-4 sm:px-5 py-3.5 sm:py-4 border-t border-slate-200 dark:border-slate-800 flex flex-wrap items-center justify-between gap-2 shrink-0 bg-white dark:bg-slate-900 pb-[max(0.875rem,env(safe-area-inset-bottom,0px))] sm:pb-4">
              <button
                type="button"
                onClick={() =>
                  exportCsvFile(
                    'low_stock_reorder.csv',
                    ['SKU', 'Brand', 'Model', 'Grade', 'Current Stock', 'Reorder Level', 'Suggested Qty', 'Supplier'],
                    lowStockProducts.map((p) => [
                      p.sku,
                      p.brand,
                      p.modelName,
                      p.qualityGrade,
                      p.stockQty,
                      p.reorderLevel,
                      Math.max(10, p.reorderLevel * 2 - p.stockQty),
                      p.supplierName || '',
                    ])
                  )
                }
                className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium border border-slate-200 dark:border-slate-700 rounded-lg"
              >
                <Download className="w-3.5 h-3.5" />
                Export Reorder CSV
              </button>
              <button
                type="button"
                onClick={() => {
                  const lines = [
                    `Purchase Order List — ${shopName || 'Store'} (${new Date().toLocaleDateString('en-GB')})`,
                    '---',
                    ...lowStockProducts.map((p, idx) => {
                      const qty = Math.max(10, p.reorderLevel * 2 - p.stockQty);
                      return `${idx + 1}. ${p.brand} ${p.modelName} [${p.qualityGrade}] (SKU: ${p.sku}) -> Order: ${qty} pcs`;
                    }),
                  ];
                  navigator.clipboard.writeText(lines.join('\n'));
                  setReorderCopied(true);
                  setTimeout(() => setReorderCopied(false), 2000);
                }}
                className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold bg-blue-600 hover:bg-blue-700 text-white rounded-lg"
              >
                {reorderCopied ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
                {reorderCopied ? 'Copied Order List!' : 'Copy WeChat / WhatsApp Order'}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Bulk CSV Import Modal — Universal Smart Column Mapper */}
      {csvModalOpen && (
        <div className="fixed inset-0 z-50 bg-slate-950/70 backdrop-blur-xs flex items-end sm:items-center justify-center p-0 sm:p-4 pt-[env(safe-area-inset-top,0px)] sm:pt-4 overflow-hidden">
          <div className="bg-white dark:bg-slate-900 border-0 sm:border border-slate-200 dark:border-slate-800 rounded-none sm:rounded-xl w-full max-w-5xl h-full max-h-full sm:h-auto sm:max-h-[92dvh] flex flex-col overflow-hidden shadow-xl">
            <div className="px-4 sm:px-5 py-3.5 sm:py-4 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between gap-3 shrink-0 bg-white dark:bg-slate-900">
              <div className="min-w-0">
                <h3 className="text-base font-semibold text-slate-900 dark:text-white">
                  {L(
                    'স্মার্ট CSV / Excel স্টক ইমপোর্ট (যেকোনো সফটওয়্যার থেকে)',
                    'Smart Bulk CSV / Excel Product Import',
                    'स्मार्ट CSV / Excel उत्पाद आयात',
                    'اسمارٹ CSV / Excel پروڈکٹ امپورٹ'
                  )}
                </h3>
                <p className="text-xs text-slate-500">
                  {L(
                    'অন্য যেকোনো সফটওয়্যার বা Excel/Sheets-এর ফাইল আপলোড করে প্রতিটি কলাম সঠিক ঘরে মিলিয়ে ইমপোর্ট করুন।',
                    'Migrate products from any other ERP, POS, Excel, or Google Sheets file with interactive column mapping.',
                    'किसी भी अन्य ERP, POS या Excel फ़ाइल से कॉलम मैप करके उत्पाद आयात करें।',
                    'کسی بھی دوسرے ERP، POS یا Excel فائل سے کالم میپ کر کے پروڈکٹس امپورٹ کریں۔'
                  )}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setCsvModalOpen(false)}
                className="p-1.5 rounded-lg hover:bg-slate-100 dark:hover:bg-slate-800 shrink-0"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="p-4 sm:p-5 space-y-4 text-xs flex-1 min-h-0 overflow-y-auto overscroll-contain">
              <div className="flex flex-wrap items-center justify-between gap-2 p-3 rounded-lg bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800">
                <div>
                  <div className="font-semibold text-slate-900 dark:text-white">
                    {L(
                      '১. যেকোনো .CSV / .TSV ফাইল আপলোড করুন বা স্যাম্পল টেমপ্লেট দেখুন',
                      '1. Upload Any .CSV / .TSV File (or Download Sample Template)',
                      '1. कोई भी .CSV / .TSV फ़ाइल अपलोड करें या सैंपल डाउनलोड करें',
                      '1. کوئی بھی .CSV / .TSV فائل اپ لوڈ کریں یا سیمپل ڈاؤن لوڈ کریں'
                    )}
                  </div>
                  <div className="text-[11px] text-slate-500 mt-0.5">
                    {L(
                      'বাংলা/ইংরেজি হেডার, ৳/কমা/বাংলা সংখ্যা এবং DD/MM/YYYY তারিখ অটো-শনাক্ত হয়।',
                      'Auto-detects comma/semicolon/tab delimiters, currency symbols, Bangla/Hindi digits, and dates.',
                      'कॉमा/सेमीकोलन/टैब, मुद्रा चिह्न और तारीखें स्वतः पहचानता है।',
                      'کوما/سیمی کولن/ٹیب، کرنسی علامات اور تاریخیں خودکار پہچانتا ہے۔'
                    )}
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() =>
                    exportCsvFile(
                      `hishabdesk_${preset.id}_template.csv`,
                      [
                        'SKU',
                        'Barcode',
                        'Brand',
                        'Product / Model Name',
                        'Category',
                        'Variant / Grade',
                        'Rack',
                        'China RMB',
                        'Cost BDT',
                        'Wholesale BDT',
                        'Retail BDT',
                        'Stock Qty',
                        'Warranty Days',
                      ],
                      preset.sampleCsvRows.map((row) => [
                        row.sku,
                        row.barcode,
                        row.brand,
                        row.model,
                        row.category,
                        row.variant,
                        row.rack,
                        row.rmb,
                        row.cost,
                        row.wholesale,
                        row.retail,
                        row.stock,
                        row.warranty,
                      ])
                    )
                  }
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 border border-slate-300 dark:border-slate-700 rounded-lg font-medium bg-white dark:bg-slate-900 hover:bg-slate-100 dark:hover:bg-slate-800 whitespace-nowrap shrink-0"
                >
                  <Download className="w-3.5 h-3.5" />
                  {L('স্যাম্পল CSV', 'Sample Template', 'सैंपल टेम्पलेट', 'سیمپل ٹیمپلیٹ')}
                </button>
              </div>

              {/* Compact plain-language guide explaining every column */}
              <div className="p-3 rounded-lg bg-blue-50/70 dark:bg-blue-950/30 border border-blue-200 dark:border-blue-900/60 space-y-1.5 text-[11px] text-slate-700 dark:text-slate-200">
                <div className="font-semibold text-blue-800 dark:text-blue-300">
                  {L('সহজ গাইড: কোন ঘরে কী লিখবেন?', 'Quick Guide: What to enter in each column')}
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-x-4 gap-y-1 leading-snug">
                  <div>• <b>Category:</b> {L('মূল ক্যাটাগরি (নিজের নাম লিখলেই অটো তৈরি হয়)।', 'Main category (custom names auto-save).')}</div>
                  <div>• <b>Variant / Grade:</b> {L('সাব-ক্যাটাগরি / কোয়ালিটি / সাইজ (যেমন: Original, XL)।', 'Sub-category, grade, or size.')}</div>
                  <div>• <b>China RMB:</b> {L('বিদেশি কেনা দাম; লোকাল পণ্য হলে 0 বা ফাঁকা রাখুন।', 'Foreign buy price; leave 0 for local items.')}</div>
                  <div>• <b>Cost / Landed ({curSym}):</b> {L('ভাড়া/কুরিয়ারসহ ১ পিসের মোট কেনা খরচ (যেমন: 110)।', 'Total cost per 1 pc including freight/duty.')}</div>
                  <div>• <b>Wholesale / Retail:</b> {L('পাইকারি ও খুচরা বিক্রয়মূল্য (যেমন: 135, 160)।', 'Wholesale & retail selling rates.')}</div>
                  <div>• <b>Stock Qty:</b> {L('দোকানে এখন মোট কত পিস আছে (যেমন: 25)।', 'Current quantity on hand.')}</div>
                </div>
              </div>

              <div className="space-y-2">
                <label className="block font-medium text-slate-700 dark:text-slate-300">
                  {L('২. .CSV / .TSV ফাইল নির্বাচন করুন', '2. Upload .CSV / .TSV File', '2. .CSV / .TSV फ़ाइल चुनें', '2. .CSV / .TSV فائل منتخب کریں')}
                </label>
                <input
                  type="file"
                  accept=".csv,.tsv,.txt,text/csv,text/tab-separated-values"
                  onChange={(e) => {
                    const file = e.target.files?.[0];
                    if (!file) return;
                    setCsvStatus('');
                    setCsvIsError(false);
                    setCsvHeaderOverride(null);
                    setCsvDelimiter('auto');
                    const reader = new FileReader();
                    reader.onload = () => {
                      setCsvRawText(String(reader.result || ''));
                    };
                    reader.readAsText(file, 'utf-8');
                    e.target.value = '';
                  }}
                  className="block w-full text-xs text-slate-600 dark:text-slate-300 file:me-3 file:py-1.5 file:px-3 file:rounded-lg file:border file:border-slate-300 dark:file:border-slate-700 file:bg-slate-100 dark:file:bg-slate-800 file:text-xs file:font-semibold hover:file:bg-slate-200 dark:hover:file:bg-slate-700"
                />
                <p className="text-[10px] text-slate-500 dark:text-slate-400 leading-snug">
                  {L('Excel ফাইলটি .CSV আকারে সেভ করে এখানে দিন। নিচের বক্সে কপি-পেস্টও করতে পারবেন।', 'Upload a .CSV/.TSV file saved from Excel, or paste rows below.')}
                </p>
              </div>

              <div className="space-y-1">
                <label className="block font-medium text-slate-700 dark:text-slate-300">
                  {L(
                    'অথবা Excel / Google Sheets থেকে সরাসরি কপি-পেস্ট করুন',
                    'Or Paste Directly From Excel / Google Sheets / CSV',
                    'या Excel / Google Sheets से सीधे पेस्ट करें',
                    'یا Excel / Google Sheets سے براہ راست پیسٹ کریں'
                  )}
                </label>
                <textarea
                  rows={4}
                  value={csvRawText}
                  onChange={(e) => {
                    setCsvRawText(e.target.value);
                    setCsvHeaderOverride(null);
                    setCsvStatus('');
                    setCsvIsError(false);
                  }}
                  placeholder="SKU,Barcode,Brand,Model,Category,Variant,Rack,Cost,Wholesale,Retail,Stock Qty..."
                  className="w-full p-2.5 text-[11px] border border-slate-200 dark:border-slate-700 rounded-lg bg-slate-50 dark:bg-slate-950 focus:outline-none focus:ring-2 focus:ring-blue-500 tabular-nums"
                />
              </div>

              {csvRawRows.length > 0 && (
                <CsvColumnMapperBox
                  lang={lang}
                  rawRows={csvRawRows}
                  fields={INVENTORY_CSV_FIELDS}
                  delimiter={csvDelimiter}
                  detectedDelimiter={csvDetectedDelimiter}
                  onDelimiterChange={setCsvDelimiter}
                  hasHeader={csvEffectiveHasHeader}
                  headerRowIndex={csvEffectiveHeaderRowIndex}
                  onHeaderModeChange={(h, rIdx) => setCsvHeaderOverride({ hasHeader: h, rowIndex: rIdx })}
                  mapping={csvMapping}
                  onMappingChange={(fieldKey, colIdx) => {
                    setCsvUsedPreset(false);
                    setCsvMapping((prev) => {
                      const next = { ...prev, [fieldKey]: colIdx };
                      if (csvEffectiveHasHeader && csvRawRows[csvEffectiveHeaderRowIndex]) {
                        saveCsvMappingPreset(
                          'inventory_products',
                          csvRawRows[csvEffectiveHeaderRowIndex],
                          next
                        );
                      }
                      return next;
                    });
                  }}
                  onResetAutoMap={() => {
                    const headers = csvEffectiveHasHeader
                      ? csvRawRows[csvEffectiveHeaderRowIndex] || []
                      : csvRawRows[0] || [];
                    setCsvMapping(autoMapHeaders(headers, INVENTORY_CSV_FIELDS, csvEffectiveHasHeader));
                    setCsvUsedPreset(false);
                    try {
                      localStorage.removeItem('hishabdesk_csv_map_v1_inventory_products');
                    } catch {
                      // ignore
                    }
                  }}
                  usedSavedPreset={csvUsedPreset}
                >
                  {/* Default fallback values for missing columns */}
                  <div className="pt-2 border-t border-blue-200/70 dark:border-blue-900/60 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2 text-[11px]">
                    <label className="block">
                      <span className="text-[10px] font-medium text-slate-600 dark:text-slate-400">
                        {L('ডিফল্ট ব্র্যান্ড (ফাঁকা থাকলে)', 'Default Brand (if blank)', 'डिफ़ॉल्ट ब्रांड', 'ڈیفالٹ برانڈ')}
                      </span>
                      <input
                        type="text"
                        value={csvDefaultBrand}
                        onChange={(e) => setCsvDefaultBrand(e.target.value)}
                        placeholder={preset.brands[0] || 'General'}
                        className="mt-0.5 w-full px-2 py-1 rounded-md border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-900 dark:text-white"
                      />
                    </label>
                    <label className="block">
                      <span className="text-[10px] font-medium text-slate-600 dark:text-slate-400">
                        {L('ডিফল্ট ক্যাটাগরি (ফাঁকা থাকলে)', 'Default Category (if blank)', 'डिफ़ॉल्ट श्रेणी', 'ڈیفالٹ کیٹیگری')}
                      </span>
                      <input
                        type="text"
                        value={csvDefaultCategory}
                        onChange={(e) => setCsvDefaultCategory(e.target.value)}
                        placeholder={preset.categories[0] || 'General'}
                        className="mt-0.5 w-full px-2 py-1 rounded-md border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-900 dark:text-white"
                      />
                    </label>
                    <label className="block">
                      <span className="text-[10px] font-medium text-slate-600 dark:text-slate-400">
                        {L('ডিফল্ট ভ্যারিয়েন্ট/গ্রেড', 'Default Variant / Grade', 'डिफ़ॉल्ट ग्रेड', 'ڈیفالٹ گریڈ')}
                      </span>
                      <input
                        type="text"
                        value={csvDefaultVariant}
                        onChange={(e) => setCsvDefaultVariant(e.target.value)}
                        placeholder={preset.variants[0] || 'Standard'}
                        className="mt-0.5 w-full px-2 py-1 rounded-md border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-900 dark:text-white"
                      />
                    </label>
                    {branches.length > 0 && (
                      <label className="block">
                        <span className="text-[10px] font-medium text-slate-600 dark:text-slate-400">
                          {L('টার্গেট ব্রাঞ্চ / গোডাউন', 'Assign Stock to Branch', 'लक्ष्य शाखा', 'ہدف برانچ')}
                        </span>
                        <select
                          value={csvTargetBranchId}
                          onChange={(e) => setCsvTargetBranchId(e.target.value)}
                          className="mt-0.5 w-full px-2 py-1 rounded-md border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-900 dark:text-white"
                        >
                          <option value="">
                            {L('সব / গ্লোবাল স্টক', 'Global / Default Branch', 'ग्लोबल / डिफ़ॉल्ट', 'گلوبل / ڈیفالٹ')}
                          </option>
                          {branches.map((b) => (
                            <option key={b.id} value={b.id}>
                              {b.name}
                            </option>
                          ))}
                        </select>
                      </label>
                    )}
                  </div>
                </CsvColumnMapperBox>
              )}

              {parsedCsvProducts.length > 0 && (
                <div className="border border-slate-200 dark:border-slate-800 rounded-lg overflow-hidden">
                  <div className="px-3 py-2 bg-slate-50 dark:bg-slate-950 font-semibold border-b border-slate-200 dark:border-slate-800 flex flex-wrap justify-between gap-2">
                    <span>
                      {L(
                        `প্রিভিউ প্রস্তুত: ${parsedCsvProducts.length}টি পণ্য`,
                        `Preview Ready: ${parsedCsvProducts.length} SKU(s) detected`,
                        `प्रीव्यू तैयार: ${parsedCsvProducts.length} उत्पाद`,
                        `پری ویو تیار: ${parsedCsvProducts.length} پروڈکٹس`
                      )}
                      {csvSkippedCount > 0 ? ` · ${csvSkippedCount} skipped` : ''}
                    </span>
                    <span className="text-slate-500 font-normal">
                      {L('প্রথম ৮টি সারি দেখানো হচ্ছে', 'Showing first 8 rows', 'पहली 8 पंक्तियां', 'پہلی 8 قطاریں')}
                    </span>
                  </div>
                  <div className="overflow-x-auto">
                    <table className="w-full text-[11px]">
                      <thead className="bg-slate-50/70 dark:bg-slate-900 text-slate-500">
                        <tr>
                          <th className="px-2.5 py-1.5 text-left">SKU</th>
                          <th className="px-2.5 py-1.5 text-left">Brand &amp; Product</th>
                          <th className="px-2.5 py-1.5 text-left">Category</th>
                          <th className="px-2.5 py-1.5 text-left">Grade</th>
                          <th className="px-2.5 py-1.5 text-right">Cost</th>
                          <th className="px-2.5 py-1.5 text-right">Wholesale</th>
                          <th className="px-2.5 py-1.5 text-right">Retail</th>
                          <th className="px-2.5 py-1.5 text-right">Stock</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                        {parsedCsvProducts.slice(0, 8).map((item, idx) => (
                          <tr key={`${item.sku}_${idx}`}>
                            <td className="px-2.5 py-1.5 tabular-nums whitespace-nowrap">{item.sku}</td>
                            <td className="px-2.5 py-1.5 font-medium">
                              {item.brand} · {item.modelName}
                            </td>
                            <td className="px-2.5 py-1.5 text-slate-600 dark:text-slate-400">{item.partType}</td>
                            <td className="px-2.5 py-1.5 text-slate-600 dark:text-slate-400">{item.qualityGrade}</td>
                            <td className="px-2.5 py-1.5 text-right tabular-nums whitespace-nowrap">
                              {formatBdt(item.landedCostBdt)}
                            </td>
                            <td className="px-2.5 py-1.5 text-right tabular-nums whitespace-nowrap">
                              {formatBdt(item.wholesalePrice)}
                            </td>
                            <td className="px-2.5 py-1.5 text-right tabular-nums whitespace-nowrap">
                              {formatBdt(item.retailPrice)}
                            </td>
                            <td className="px-2.5 py-1.5 text-right tabular-nums font-semibold">
                              {item.stockQty}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </div>
              )}

              {csvRawText.trim().length > 0 && parsedCsvProducts.length === 0 && (
                <div className="p-3 rounded-lg bg-amber-50 dark:bg-amber-950/30 border border-amber-200 dark:border-amber-900 text-amber-800 dark:text-amber-300 font-medium">
                  {L(
                    'কোনো পণ্য পাওয়া যায়নি। উপরের ম্যাপিং বক্সে অবশ্যই "Product / Model Name *" কলামটি সিলেক্ট করুন।',
                    'No valid products detected yet. Please map the required "Product / Model Name *" column above.',
                    'कोई उत्पाद नहीं मिला। कृपया ऊपर "Product / Model Name *" कॉलम चुनें।',
                    'کوئی پروڈکٹ نہیں ملی۔ براہ کرم اوپر "Product / Model Name *" کالم منتخب کریں۔'
                  )}
                </div>
              )}

              {csvStatus && (
                <div
                  className={`p-3 rounded-lg border font-medium ${
                    csvIsError
                      ? 'bg-red-50 dark:bg-red-950/30 border-red-200 dark:border-red-900 text-red-800 dark:text-red-300'
                      : 'bg-emerald-50 dark:bg-emerald-950/30 border-emerald-200 dark:border-emerald-900 text-emerald-800 dark:text-emerald-300'
                  }`}
                >
                  {csvStatus}
                </div>
              )}
            </div>

            <div className="px-4 sm:px-5 py-3.5 sm:py-4 border-t border-slate-200 dark:border-slate-800 flex justify-end gap-2 shrink-0 bg-white dark:bg-slate-900 pb-[max(0.875rem,env(safe-area-inset-bottom,0px))] sm:pb-4">
              <button
                type="button"
                onClick={() => setCsvModalOpen(false)}
                className="px-4 py-2 text-xs font-medium border border-slate-200 dark:border-slate-700 rounded-lg hover:bg-slate-50 dark:hover:bg-slate-800"
              >
                {t.cancel}
              </button>
              <button
                type="button"
                disabled={csvBusy || parsedCsvProducts.length === 0}
                onClick={handleConfirmCsvImport}
                className="inline-flex items-center gap-1.5 px-5 py-2 text-xs font-semibold bg-blue-600 hover:bg-blue-700 text-white rounded-lg disabled:opacity-50"
              >
                <Upload className="w-3.5 h-3.5" />
                {csvBusy
                  ? t.loading
                  : L(
                      `${parsedCsvProducts.length}টি পণ্য ইমপোর্ট করুন`,
                      `Import ${parsedCsvProducts.length} SKUs`,
                      `${parsedCsvProducts.length} उत्पाद आयात करें`,
                      `${parsedCsvProducts.length} پروڈکٹس امپورٹ کریں`
                    )}
              </button>
            </div>
          </div>
        </div>
      )}
      <PurchaseMemoScannerModal
        open={memoScanOpen}
        onClose={() => setMemoScanOpen(false)}
        lang={lang}
        orgId={orgId}
        uid={uid}
        userName={userName}
        businessCategory={getPresetLabel(preset, lang)}
        products={products}
        suppliers={suppliers}
        onRefresh={onRefresh}
      />
    </div>
  );
}
