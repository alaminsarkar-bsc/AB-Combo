import {
  AlertTriangle,
  Camera,
  Check,
  Copy,
  Download,
  Edit3,
  Minus,
  Plus,
  Printer,
  Search,
  Trash2,
  Upload,
  X,
} from 'lucide-react';
import { useMemo, useState } from 'react';
import { CameraScannerModal } from '../components/BarcodeTools';
import { PrintBarcodeLabelsModal } from '../components/PrintCenter';
import { useT } from '../i18n';
import {
  deleteProductById,
  quickAdjustProductStock,
  saveProduct,
  saveProductsBulk,
} from '../services/erpService';
import {
  BRANDS,
  PART_TYPES,
  QUALITY_GRADES,
  type LangCode,
  type PartType,
  type Product,
  type QualityGrade,
} from '../types';
import {
  exportCsvFile,
  formatBdt,
  formatRmb,
  generateBarcodeDigits,
  parseCsvRows,
} from '../utils/format';

interface InventoryPageProps {
  lang: LangCode;
  isAdminView: boolean;
  orgId: string;
  uid: string;
  shopName?: string;
  defaultRmbRate: number;
  products: Product[];
  onRefresh: () => Promise<void>;
}

type StockFilter = 'all' | 'in_stock' | 'low' | 'out';

export function InventoryPage({
  lang,
  isAdminView,
  orgId,
  uid,
  shopName,
  defaultRmbRate,
  products,
  onRefresh,
}: InventoryPageProps) {
  const t = useT(lang);
  const [search, setSearch] = useState('');
  const [brandFilter, setBrandFilter] = useState('all');
  const [gradeFilter, setGradeFilter] = useState('all');
  const [stockFilter, setStockFilter] = useState<StockFilter>('all');
  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  const [showCamera, setShowCamera] = useState(false);
  const [showLabels, setShowLabels] = useState(false);
  const [editing, setEditing] = useState<Product | null>(null);
  const [modalOpen, setModalOpen] = useState(false);
  const [saving, setSaving] = useState(false);
  const [adjustBusyId, setAdjustBusyId] = useState('');
  const [reorderOpen, setReorderOpen] = useState(false);
  const [reorderCopied, setReorderCopied] = useState(false);

  // Bulk CSV Import state
  const [csvModalOpen, setCsvModalOpen] = useState(false);
  const [csvRawText, setCsvRawText] = useState('');
  const [csvBusy, setCsvBusy] = useState(false);
  const [csvStatus, setCsvStatus] = useState('');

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
  const [supplierName, setSupplierName] = useState('');

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return products.filter((p) => {
      if (brandFilter !== 'all' && p.brand !== brandFilter) return false;
      if (gradeFilter !== 'all' && p.qualityGrade !== gradeFilter) return false;
      if (stockFilter === 'in_stock' && p.stockQty <= p.reorderLevel) return false;
      if (stockFilter === 'low' && (p.stockQty === 0 || p.stockQty > p.reorderLevel)) return false;
      if (stockFilter === 'out' && p.stockQty > 0) return false;
      if (!q) return true;
      return (
        p.modelName.toLowerCase().includes(q) ||
        p.sku.toLowerCase().includes(q) ||
        p.barcode.toLowerCase().includes(q) ||
        p.brand.toLowerCase().includes(q) ||
        (p.rackLocation || '').toLowerCase().includes(q)
      );
    });
  }, [products, search, brandFilter, gradeFilter, stockFilter]);

  const openNewModal = () => {
    setEditing(null);
    setSku(`DP-${Math.floor(1000 + Math.random() * 8999)}`);
    setBarcode(generateBarcodeDigits());
    setBrand('Samsung');
    setModelName('');
    setPartType('Full Display');
    setQualityGrade('Incell');
    setColorVariant('Black');
    setRackLocation('A-01');
    setChinaPriceRmb(0);
    setLandedCostBdt(0);
    setWholesalePrice(0);
    setDealerMinPrice(0);
    setRetailPrice(0);
    setStockQty(0);
    setDamagedQty(0);
    setReorderLevel(10);
    setWarrantyDays(7);
    setSupplierName('Shenzhen Huaqiang OLED Tech');
    setModalOpen(true);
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
          supplierName,
          createdBy: editing ? editing.createdBy : uid,
        },
        editing?.id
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
      await quickAdjustProductStock(p, delta, 0);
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
    ]);
    exportCsvFile('hishabdesk_inventory.csv', headers, rows);
  };

  const parsedCsvProducts = useMemo(() => {
    if (!csvRawText.trim()) return [];
    const rows = parseCsvRows(csvRawText);
    if (rows.length === 0) return [];

    const firstRowLower = rows[0].map((c) => c.toLowerCase());
    const hasHeader =
      firstRowLower.some((c) => c.includes('sku') || c.includes('model') || c.includes('brand'));
    const dataRows = hasHeader ? rows.slice(1) : rows;

    const colIdx = (aliases: string[], fallbackIdx: number) => {
      if (!hasHeader) return fallbackIdx;
      const found = firstRowLower.findIndex((h) => aliases.some((a) => h.includes(a)));
      return found >= 0 ? found : fallbackIdx;
    };

    const iSku = colIdx(['sku'], 0);
    const iBar = colIdx(['barcode', 'ean'], 1);
    const iBrand = colIdx(['brand'], 2);
    const iModel = colIdx(['model'], 3);
    const iPart = colIdx(['part'], 4);
    const iGrade = colIdx(['grade', 'quality'], 5);
    const iRack = colIdx(['rack', 'bin'], 6);
    const iRmb = colIdx(['rmb'], 7);
    const iLanded = colIdx(['landed', 'cost'], 8);
    const iWhole = colIdx(['wholesale'], 9);
    const iRetail = colIdx(['retail'], 10);
    const iStock = colIdx(['stock', 'qty'], 11);
    const iWar = colIdx(['warranty'], 12);

    return dataRows
      .map((r, idx): Omit<Product, 'id' | 'orgId' | 'createdAt' | 'updatedAt'> | null => {
        const modelName = (r[iModel] || '').trim();
        if (!modelName) return null;
        const rawSku = (r[iSku] || `IMP-${Date.now().toString().slice(-4)}${idx}`).trim();
        const rawBarcode = (r[iBar] || generateBarcodeDigits()).trim();
        const rawBrand = (r[iBrand] || 'Samsung').trim();
        const rawPart = (r[iPart] || '').trim();
        const matchedPart =
          PART_TYPES.find((pt) => pt.toLowerCase() === rawPart.toLowerCase()) || 'Full Display';
        const rawGrade = (r[iGrade] || '').trim();
        const matchedGrade =
          QUALITY_GRADES.find((qg) => qg.toLowerCase() === rawGrade.toLowerCase()) || 'Incell';
        const rmb = Math.max(0, Number(r[iRmb]) || 0);
        const rawLanded = Math.max(0, Number(r[iLanded]) || 0);
        const landed =
          rawLanded > 0 ? rawLanded : rmb > 0 ? Math.round(rmb * defaultRmbRate * 1.1 + 50) : 0;
        const wholesale = Math.max(0, Number(r[iWhole]) || Math.round(landed * 1.2));
        const retail = Math.max(0, Number(r[iRetail]) || Math.round(wholesale * 1.25));
        const stockQty = Math.max(0, Math.round(Number(r[iStock]) || 0));
        const warrantyDays = Math.min(365, Math.max(0, Math.round(Number(r[iWar]) || 7)));

        return {
          sku: rawSku,
          barcode: rawBarcode,
          brand: rawBrand,
          modelName,
          partType: matchedPart,
          qualityGrade: matchedGrade,
          colorVariant: 'Black',
          rackLocation: (r[iRack] || 'A-01').trim(),
          chinaPriceRmb: rmb,
          landedCostBdt: landed,
          wholesalePrice: wholesale,
          dealerMinPrice: Math.round(wholesale * 0.95),
          retailPrice: retail,
          stockQty,
          damagedQty: 0,
          reorderLevel: 10,
          warrantyDays,
          supplierName: 'CSV Bulk Import',
          createdBy: uid,
        };
      })
      .filter((x): x is Omit<Product, 'id' | 'orgId' | 'createdAt' | 'updatedAt'> => x !== null);
  }, [csvRawText, defaultRmbRate, uid]);

  const handleConfirmCsvImport = async () => {
    if (parsedCsvProducts.length === 0) return;
    setCsvBusy(true);
    setCsvStatus('');
    try {
      const count = await saveProductsBulk(orgId, uid, parsedCsvProducts);
      setCsvStatus(`Successfully imported ${count} SKUs into inventory.`);
      setCsvRawText('');
      await onRefresh();
    } finally {
      setCsvBusy(false);
    }
  };

  const labelProducts =
    selectedIds.length > 0
      ? products.filter((p) => selectedIds.includes(p.id))
      : filtered.slice(0, 12);

  return (
    <div className="space-y-4">
      {/* Toolbar */}
      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-4 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="relative flex-1 min-w-[240px]">
            <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              data-barcode-input="true"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder={t.scanPlaceholder}
              className="w-full pl-9 pr-24 py-2 text-sm bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-700 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500"
            />
            <button
              type="button"
              onClick={() => setShowCamera(true)}
              className="absolute right-1.5 top-1/2 -translate-y-1/2 inline-flex items-center gap-1 px-2.5 py-1 text-xs font-medium bg-slate-200 dark:bg-slate-800 hover:bg-slate-300 dark:hover:bg-slate-700 rounded-md"
            >
              <Camera className="w-3.5 h-3.5" />
              Scan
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
                {lang === 'bn'
                  ? `রিঅর্ডার শিট (${lowStockProducts.length})`
                  : `Reorder Sheet (${lowStockProducts.length})`}
              </button>
            )}
            <button
              type="button"
              onClick={() => setShowLabels(true)}
              className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium border border-slate-200 dark:border-slate-700 rounded-lg hover:bg-slate-50 dark:hover:bg-slate-800 whitespace-nowrap shrink-0"
            >
              <Printer className="w-3.5 h-3.5" />
              {t.printLabels} ({selectedIds.length || Math.min(12, filtered.length)})
            </button>
            <button
              type="button"
              onClick={handleExport}
              className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium border border-slate-200 dark:border-slate-700 rounded-lg hover:bg-slate-50 dark:hover:bg-slate-800 whitespace-nowrap shrink-0"
            >
              <Download className="w-3.5 h-3.5" />
              {t.exportCsv}
            </button>
            {isAdminView && (
              <>
                <button
                  type="button"
                  onClick={() => {
                    setCsvStatus('');
                    setCsvModalOpen(true);
                  }}
                  className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium border border-slate-200 dark:border-slate-700 rounded-lg hover:bg-slate-50 dark:hover:bg-slate-800 whitespace-nowrap shrink-0"
                >
                  <Upload className="w-3.5 h-3.5" />
                  {lang === 'bn' ? 'বাল্ক CSV ইমপোর্ট' : 'Bulk CSV Import'}
                </button>
                <button
                  type="button"
                  onClick={openNewModal}
                  className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold bg-blue-600 hover:bg-blue-700 text-white rounded-lg whitespace-nowrap shrink-0"
                >
                  <Plus className="w-4 h-4" />
                  {t.addProduct}
                </button>
              </>
            )}
          </div>
        </div>

        {/* Filters */}
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-1 p-1 bg-slate-100 dark:bg-slate-950 rounded-lg">
            {(
              [
                ['all', `All (${products.length})`],
                ['in_stock', 'Healthy'],
                ['low', 'Low Stock'],
                ['out', 'Out of Stock'],
              ] as [StockFilter, string][]
            ).map(([key, label]) => (
              <button
                key={key}
                type="button"
                onClick={() => setStockFilter(key)}
                className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 ${
                  stockFilter === key
                    ? 'bg-white dark:bg-slate-800 text-slate-900 dark:text-white shadow-xs'
                    : 'text-slate-600 dark:text-slate-400 hover:text-slate-900'
                }`}
              >
                {label}
              </button>
            ))}
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <select
              value={brandFilter}
              onChange={(e) => setBrandFilter(e.target.value)}
              className="px-3 py-1.5 text-xs bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-700 rounded-lg"
            >
              <option value="all">All Brands</option>
              {BRANDS.map((b) => (
                <option key={b} value={b}>
                  {b}
                </option>
              ))}
            </select>
            <select
              value={gradeFilter}
              onChange={(e) => setGradeFilter(e.target.value)}
              className="px-3 py-1.5 text-xs bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-700 rounded-lg"
            >
              <option value="all">All Quality Grades</option>
              {QUALITY_GRADES.map((g) => (
                <option key={g} value={g}>
                  {g}
                </option>
              ))}
            </select>
          </div>
        </div>
      </div>

      {/* Inventory Data Grid */}
      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-xs">
            <thead className="bg-slate-50 dark:bg-slate-950/60 text-slate-500 dark:text-slate-400 border-b border-slate-200 dark:border-slate-800">
              <tr>
                <th className="px-3 py-3 text-left w-8">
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
                <th className="px-3 py-3 text-left font-medium">Model &amp; SKU</th>
                <th className="px-3 py-3 text-left font-medium">Grade / Rack</th>
                {isAdminView && (
                  <th className="px-3 py-3 text-right font-medium">China / Landed</th>
                )}
                <th className="px-3 py-3 text-right font-medium">Wholesale</th>
                <th className="px-3 py-3 text-right font-medium">Retail</th>
                <th className="px-3 py-3 text-right font-medium">Stock</th>
                {isAdminView && (
                  <th className="px-3 py-3 text-right font-medium">Actions</th>
                )}
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
              {filtered.map((p) => {
                const margin =
                  p.landedCostBdt > 0
                    ? Math.round(((p.wholesalePrice - p.landedCostBdt) / p.wholesalePrice) * 100)
                    : 0;
                const stockState =
                  p.stockQty === 0
                    ? 'text-red-600 dark:text-red-400'
                    : p.stockQty <= p.reorderLevel
                    ? 'text-amber-600 dark:text-amber-400'
                    : 'text-emerald-600 dark:text-emerald-400';

                return (
                  <tr key={p.id} className="hover:bg-slate-50/70 dark:hover:bg-slate-800/40">
                    <td className="px-3 py-2.5">
                      <input
                        type="checkbox"
                        checked={selectedIds.includes(p.id)}
                        onChange={() => toggleSelect(p.id)}
                      />
                    </td>
                    <td className="px-3 py-2.5">
                      <div className="font-semibold text-slate-900 dark:text-white">
                        {p.brand} {p.modelName}
                      </div>
                      <div className="text-[11px] font-mono text-slate-500">
                        {p.sku} · {p.barcode}
                      </div>
                    </td>
                    <td className="px-3 py-2.5">
                      <div className="text-slate-800 dark:text-slate-200 font-medium">
                        {p.qualityGrade} · {p.partType}
                      </div>
                      <div className="text-[11px] text-slate-500">
                        Rack {p.rackLocation || 'Main'} · Warranty{' '}
                        {p.warrantyDays > 0 ? `${p.warrantyDays}d` : 'None'}
                      </div>
                    </td>
                    {isAdminView && (
                      <td className="px-3 py-2.5 text-right font-mono tabular-nums">
                        <div className="font-medium text-slate-900 dark:text-slate-100">
                          {formatBdt(p.landedCostBdt)}
                        </div>
                        <div className="text-[11px] text-slate-500">
                          {formatRmb(p.chinaPriceRmb)} · {margin}% margin
                        </div>
                      </td>
                    )}
                    <td className="px-3 py-2.5 text-right font-mono tabular-nums font-semibold text-slate-900 dark:text-white">
                      {formatBdt(p.wholesalePrice)}
                    </td>
                    <td className="px-3 py-2.5 text-right font-mono tabular-nums text-slate-700 dark:text-slate-300">
                      {formatBdt(p.retailPrice)}
                    </td>
                    <td className="px-3 py-2.5 text-right font-mono tabular-nums">
                      <div className="inline-flex items-center justify-end gap-1.5">
                        {isAdminView && (
                          <button
                            type="button"
                            disabled={adjustBusyId === p.id || p.stockQty <= 0}
                            onClick={() => handleQuickStock(p, -1)}
                            title="Decrease stock by 1"
                            className="p-0.5 rounded border border-slate-200 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800 disabled:opacity-35"
                          >
                            <Minus className="w-3 h-3" />
                          </button>
                        )}
                        <span className={`font-bold ${stockState}`}>{p.stockQty} pcs</span>
                        {isAdminView && (
                          <button
                            type="button"
                            disabled={adjustBusyId === p.id}
                            onClick={() => handleQuickStock(p, 1)}
                            title="Increase stock by 1"
                            className="p-0.5 rounded border border-slate-200 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800 disabled:opacity-35"
                          >
                            <Plus className="w-3 h-3" />
                          </button>
                        )}
                      </div>
                      {p.damagedQty > 0 && (
                        <div className="text-[11px] text-red-500">{p.damagedQty} RMA/dmg</div>
                      )}
                    </td>
                    {isAdminView && (
                      <td className="px-3 py-2.5 text-right">
                        <div className="inline-flex items-center gap-1">
                          <button
                            type="button"
                            onClick={() => openEditModal(p)}
                            className="p-1.5 rounded hover:bg-slate-100 dark:hover:bg-slate-800 text-slate-600 dark:text-slate-300"
                            title="Edit SKU"
                          >
                            <Edit3 className="w-3.5 h-3.5" />
                          </button>
                          <button
                            type="button"
                            onClick={() => handleDelete(p)}
                            className="p-1.5 rounded hover:bg-red-50 dark:hover:bg-red-950/40 text-red-600"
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
                  <td colSpan={isAdminView ? 8 : 6} className="px-4 py-10 text-center text-slate-500">
                    {t.noData}
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* Add / Edit Product Modal */}
      {modalOpen && (
        <div className="fixed inset-0 z-50 bg-slate-950/70 flex items-center justify-center p-4 overflow-y-auto">
          <form
            onSubmit={handleSave}
            className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl w-full max-w-2xl overflow-hidden my-8"
          >
            <div className="px-5 py-4 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between">
              <h3 className="text-base font-semibold">
                {editing ? 'Edit Touch / Display SKU' : t.addProduct}
              </h3>
              <button
                type="button"
                onClick={() => setModalOpen(false)}
                className="p-1.5 rounded-lg hover:bg-slate-100 dark:hover:bg-slate-800"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="p-5 grid grid-cols-1 sm:grid-cols-2 gap-4 text-xs">
              <div>
                <label className="block font-medium mb-1">Brand *</label>
                <select
                  value={brand}
                  onChange={(e) => setBrand(e.target.value)}
                  className="w-full px-3 py-2 border border-slate-200 dark:border-slate-700 rounded-lg bg-white dark:bg-slate-950"
                >
                  {BRANDS.map((b) => (
                    <option key={b} value={b}>
                      {b}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block font-medium mb-1">Model Compatibility *</label>
                <input
                  required
                  value={modelName}
                  onChange={(e) => setModelName(e.target.value)}
                  placeholder="e.g. Redmi Note 12 4G / Poco X5"
                  className="w-full px-3 py-2 border border-slate-200 dark:border-slate-700 rounded-lg bg-white dark:bg-slate-950"
                />
              </div>
              <div>
                <label className="block font-medium mb-1">Part Type *</label>
                <select
                  value={partType}
                  onChange={(e) => setPartType(e.target.value as PartType)}
                  className="w-full px-3 py-2 border border-slate-200 dark:border-slate-700 rounded-lg bg-white dark:bg-slate-950"
                >
                  {PART_TYPES.map((pt) => (
                    <option key={pt} value={pt}>
                      {pt}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block font-medium mb-1">Quality Grade *</label>
                <select
                  value={qualityGrade}
                  onChange={(e) => setQualityGrade(e.target.value as QualityGrade)}
                  className="w-full px-3 py-2 border border-slate-200 dark:border-slate-700 rounded-lg bg-white dark:bg-slate-950"
                >
                  {QUALITY_GRADES.map((qg) => (
                    <option key={qg} value={qg}>
                      {qg}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block font-medium mb-1">SKU Code *</label>
                <input
                  required
                  value={sku}
                  onChange={(e) => setSku(e.target.value)}
                  className="w-full px-3 py-2 font-mono border border-slate-200 dark:border-slate-700 rounded-lg bg-white dark:bg-slate-950"
                />
              </div>
              <div>
                <label className="block font-medium mb-1">Barcode (Code-128 / EAN)</label>
                <div className="flex gap-1.5">
                  <input
                    required
                    value={barcode}
                    onChange={(e) => setBarcode(e.target.value)}
                    className="flex-1 px-3 py-2 font-mono border border-slate-200 dark:border-slate-700 rounded-lg bg-white dark:bg-slate-950"
                  />
                  <button
                    type="button"
                    onClick={() => setBarcode(generateBarcodeDigits())}
                    className="px-2.5 py-2 border border-slate-200 dark:border-slate-700 rounded-lg hover:bg-slate-50 dark:hover:bg-slate-800"
                  >
                    Gen
                  </button>
                </div>
              </div>
              <div>
                <label className="block font-medium mb-1">
                  China Price (RMB ¥) · Rate ৳{defaultRmbRate}
                </label>
                <input
                  type="number"
                  step="0.1"
                  min={0}
                  value={chinaPriceRmb}
                  onChange={(e) => handleRmbAutoCalc(Number(e.target.value))}
                  className="w-full px-3 py-2 font-mono border border-slate-200 dark:border-slate-700 rounded-lg bg-white dark:bg-slate-950"
                />
              </div>
              <div>
                <label className="block font-medium mb-1">Landed Cost (BDT ৳)</label>
                <input
                  type="number"
                  min={0}
                  value={landedCostBdt}
                  onChange={(e) => setLandedCostBdt(Number(e.target.value))}
                  className="w-full px-3 py-2 font-mono border border-slate-200 dark:border-slate-700 rounded-lg bg-white dark:bg-slate-950"
                />
              </div>
              <div>
                <label className="block font-medium mb-1">Wholesale Rate (পাইকারি ৳) *</label>
                <input
                  type="number"
                  min={0}
                  required
                  value={wholesalePrice}
                  onChange={(e) => setWholesalePrice(Number(e.target.value))}
                  className="w-full px-3 py-2 font-mono border border-slate-200 dark:border-slate-700 rounded-lg bg-white dark:bg-slate-950"
                />
              </div>
              <div>
                <label className="block font-medium mb-1">Retail Price (খুচরা ৳) *</label>
                <input
                  type="number"
                  min={0}
                  required
                  value={retailPrice}
                  onChange={(e) => setRetailPrice(Number(e.target.value))}
                  className="w-full px-3 py-2 font-mono border border-slate-200 dark:border-slate-700 rounded-lg bg-white dark:bg-slate-950"
                />
              </div>
              <div>
                <label className="block font-medium mb-1">Opening / Current Stock Qty</label>
                <input
                  type="number"
                  min={0}
                  value={stockQty}
                  onChange={(e) => setStockQty(Number(e.target.value))}
                  className="w-full px-3 py-2 font-mono border border-slate-200 dark:border-slate-700 rounded-lg bg-white dark:bg-slate-950"
                />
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
              </div>
              <div>
                <label className="block font-medium mb-1">China Supplier Name</label>
                <input
                  value={supplierName}
                  onChange={(e) => setSupplierName(e.target.value)}
                  className="w-full px-3 py-2 border border-slate-200 dark:border-slate-700 rounded-lg bg-white dark:bg-slate-950"
                />
              </div>
            </div>

            <div className="px-5 py-4 border-t border-slate-200 dark:border-slate-800 flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setModalOpen(false)}
                className="px-4 py-2 text-xs font-medium border border-slate-200 dark:border-slate-700 rounded-lg"
              >
                {t.cancel}
              </button>
              <button
                type="submit"
                disabled={saving}
                className="px-5 py-2 text-xs font-semibold bg-blue-600 hover:bg-blue-700 text-white rounded-lg disabled:opacity-50"
              >
                {saving ? t.loading : t.save}
              </button>
            </div>
          </form>
        </div>
      )}

      <CameraScannerModal
        open={showCamera}
        onClose={() => setShowCamera(false)}
        onDetected={(code) => setSearch(code)}
      />

      <PrintBarcodeLabelsModal
        open={showLabels}
        products={labelProducts}
        shopName={shopName}
        onClose={() => setShowLabels(false)}
      />

      {/* Low-Stock China / Supplier Reorder Sheet Modal */}
      {reorderOpen && (
        <div className="fixed inset-0 z-50 bg-slate-950/70 flex items-center justify-center p-4 overflow-y-auto">
          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl w-full max-w-3xl overflow-hidden my-8">
            <div className="px-5 py-4 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between gap-3">
              <div>
                <h3 className="text-base font-semibold flex items-center gap-2">
                  <AlertTriangle className="w-4 h-4 text-amber-600" />
                  {lang === 'bn'
                    ? `লো-স্টক রিঅর্ডার তালিকা (${lowStockProducts.length}টি আইটেম)`
                    : `Low-Stock Reorder Sheet (${lowStockProducts.length} SKUs)`}
                </h3>
                <p className="text-xs text-slate-500">
                  {lang === 'bn'
                    ? 'চায়না সাপ্লায়ারকে WeChat বা WhatsApp-এ পাঠানোর জন্য ১ ক্লিকে কপি করুন।'
                    : 'Copy formatted supplier order for WeChat / WhatsApp or export CSV.'}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setReorderOpen(false)}
                className="p-1.5 rounded-lg hover:bg-slate-100 dark:hover:bg-slate-800"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="max-h-[420px] overflow-y-auto">
              <table className="w-full text-xs">
                <thead className="bg-slate-50 dark:bg-slate-950/60 text-slate-500 border-b border-slate-200 dark:border-slate-800">
                  <tr>
                    <th className="px-4 py-2.5 text-left font-medium">Model &amp; Grade</th>
                    <th className="px-4 py-2.5 text-left font-medium">Supplier</th>
                    <th className="px-4 py-2.5 text-right font-medium">Stock / Min</th>
                    <th className="px-4 py-2.5 text-right font-medium">Suggested Order</th>
                    {isAdminView && (
                      <th className="px-4 py-2.5 text-right font-medium">Last RMB</th>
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
                          {p.supplierName || 'China Supplier'}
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

            <div className="px-5 py-4 border-t border-slate-200 dark:border-slate-800 flex flex-wrap items-center justify-between gap-2">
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

      {/* Bulk CSV Import Modal */}
      {csvModalOpen && (
        <div className="fixed inset-0 z-50 bg-slate-950/70 flex items-center justify-center p-4 overflow-y-auto">
          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl w-full max-w-3xl overflow-hidden my-8">
            <div className="px-5 py-4 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between">
              <div>
                <h3 className="text-base font-semibold">
                  {lang === 'bn'
                    ? 'বাল্ক CSV / Excel প্রোডাক্ট ইমপোর্ট'
                    : 'Bulk CSV / Excel Product Import'}
                </h3>
                <p className="text-xs text-slate-500">
                  Import dozens or hundreds of mobile display &amp; touch SKUs at once.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setCsvModalOpen(false)}
                className="p-1.5 rounded-lg hover:bg-slate-100 dark:hover:bg-slate-800"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="p-5 space-y-4 text-xs">
              <div className="flex flex-wrap items-center justify-between gap-2 p-3 rounded-lg bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800">
                <div>
                  <div className="font-semibold text-slate-900 dark:text-white">
                    1. Download Excel/CSV Sample Template or Upload .csv File
                  </div>
                  <div className="text-[11px] text-slate-500">
                    Columns: SKU, Barcode, Brand, Model, Part Type, Quality Grade, Rack, China RMB, Landed BDT, Wholesale BDT, Retail BDT, Stock Qty, Warranty Days
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() =>
                    exportCsvFile(
                      'abcombo_bulk_template.csv',
                      [
                        'SKU',
                        'Barcode',
                        'Brand',
                        'Model',
                        'Part Type',
                        'Quality Grade',
                        'Rack',
                        'China RMB',
                        'Landed BDT',
                        'Wholesale BDT',
                        'Retail BDT',
                        'Stock Qty',
                        'Warranty Days',
                      ],
                      [
                        [
                          'XIA-RN13-INC',
                          '8941009900112',
                          'Redmi',
                          'Redmi Note 13 4G',
                          'Full Display',
                          'Incell',
                          'B-09',
                          52,
                          1040,
                          1320,
                          1750,
                          60,
                          7,
                        ],
                        [
                          'SAM-A34-SP',
                          '8941009900129',
                          'Samsung',
                          'Galaxy A34 5G Super AMOLED',
                          'Full Display',
                          'Service Pack',
                          'A-05',
                          220,
                          4150,
                          4850,
                          5600,
                          20,
                          30,
                        ],
                      ]
                    )
                  }
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 border border-slate-300 dark:border-slate-700 rounded-lg font-medium hover:bg-white dark:hover:bg-slate-900 whitespace-nowrap"
                >
                  <Download className="w-3.5 h-3.5" />
                  Sample Template
                </button>
              </div>

              <div className="space-y-2">
                <label className="block font-medium">Upload .CSV File</label>
                <input
                  type="file"
                  accept=".csv,text/csv"
                  onChange={(e) => {
                    const file = e.target.files?.[0];
                    if (!file) return;
                    const reader = new FileReader();
                    reader.onload = () => {
                      setCsvRawText(String(reader.result || ''));
                    };
                    reader.readAsText(file);
                  }}
                  className="block w-full text-xs file:mr-3 file:py-1.5 file:px-3 file:rounded-lg file:border file:border-slate-300 dark:file:border-slate-700 file:bg-slate-100 dark:file:bg-slate-800 file:text-xs file:font-semibold"
                />
              </div>

              <div className="space-y-1">
                <label className="block font-medium">Or Paste CSV Rows Directly</label>
                <textarea
                  rows={5}
                  value={csvRawText}
                  onChange={(e) => setCsvRawText(e.target.value)}
                  placeholder="SKU,Barcode,Brand,Model,Part Type,Quality Grade,Rack,China RMB,Landed BDT,Wholesale BDT,Retail BDT,Stock Qty,Warranty Days"
                  className="w-full p-2.5 font-mono text-[11px] border border-slate-200 dark:border-slate-700 rounded-lg bg-slate-50 dark:bg-slate-950"
                />
              </div>

              {parsedCsvProducts.length > 0 && (
                <div className="border border-slate-200 dark:border-slate-800 rounded-lg overflow-hidden">
                  <div className="px-3 py-2 bg-slate-50 dark:bg-slate-950 font-semibold border-b border-slate-200 dark:border-slate-800 flex justify-between">
                    <span>Preview Ready: {parsedCsvProducts.length} SKUs detected</span>
                    <span className="text-slate-500">Showing first 6 rows</span>
                  </div>
                  <div className="overflow-x-auto">
                    <table className="w-full text-[11px]">
                      <thead className="bg-slate-50/70 dark:bg-slate-900 text-slate-500">
                        <tr>
                          <th className="px-2.5 py-1.5 text-left">SKU</th>
                          <th className="px-2.5 py-1.5 text-left">Brand &amp; Model</th>
                          <th className="px-2.5 py-1.5 text-left">Grade</th>
                          <th className="px-2.5 py-1.5 text-right">Wholesale</th>
                          <th className="px-2.5 py-1.5 text-right">Stock</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                        {parsedCsvProducts.slice(0, 6).map((item, idx) => (
                          <tr key={`${item.sku}_${idx}`}>
                            <td className="px-2.5 py-1.5 font-mono">{item.sku}</td>
                            <td className="px-2.5 py-1.5 font-medium">
                              {item.brand} {item.modelName}
                            </td>
                            <td className="px-2.5 py-1.5">{item.qualityGrade}</td>
                            <td className="px-2.5 py-1.5 text-right font-mono">
                              {formatBdt(item.wholesalePrice)}
                            </td>
                            <td className="px-2.5 py-1.5 text-right font-mono">
                              {item.stockQty}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </div>
              )}

              {csvStatus && (
                <div className="p-3 rounded-lg bg-emerald-50 dark:bg-emerald-950/30 border border-emerald-200 dark:border-emerald-900 text-emerald-800 dark:text-emerald-300 font-medium">
                  {csvStatus}
                </div>
              )}
            </div>

            <div className="px-5 py-4 border-t border-slate-200 dark:border-slate-800 flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setCsvModalOpen(false)}
                className="px-4 py-2 text-xs font-medium border border-slate-200 dark:border-slate-700 rounded-lg"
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
                  : `Import ${parsedCsvProducts.length} SKUs`}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
