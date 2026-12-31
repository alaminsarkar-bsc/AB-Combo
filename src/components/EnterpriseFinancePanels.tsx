import {
  Award,
  Download,
  Globe2,
  PackageSearch,
  Plus,
  Scale,
  ShieldCheck,
  Tag,
  Trash2,
  X,
} from 'lucide-react';
import { useMemo, useState } from 'react';
import { useBackHandler } from '../hooks/useMobileBack';
import { makeL } from '../i18n';
import {
  computeWalletBalances,
  deleteCommissionSlab,
  deleteFxContract,
  deletePriceRule,
  saveCommissionSlab,
  saveFxContract,
  saveMarginGuardSettings,
  savePriceRule,
} from '../services/erpService';
import type {
  ChinaShipment,
  CommissionMetric,
  CommissionSlab,
  Dealer,
  FxContract,
  FxContractStatus,
  FxContractType,
  LangCode,
  LedgerTransaction,
  LocalPurchase,
  PdcCheque,
  PriceBookRule,
  PriceDiscountMode,
  PriceRuleTargetTier,
  PriceRuleType,
  Product,
  SaleMemo,
  StoreSettings,
  Supplier,
} from '../types';
import {
  computeInventoryValuation,
  computeStaffCommissions,
  hashOverridePin,
} from '../utils/enterpriseAnalytics';
import {
  exportCsvFile,
  formatBdt,
  getLocalDateStr,
  getLocalYearMonth,
  parseFlexibleNumber,
} from '../utils/format';
import { formatUserError } from '../utils/friendlyError';

// ==================================================================
// 5. FIFO / Weighted-Average Inventory Valuation & Balance Sheet
// ==================================================================
interface ValuationPanelProps {
  lang: LangCode;
  products: Product[];
  purchases: LocalPurchase[];
  sales: SaleMemo[];
  dealers: Dealer[];
  suppliers: Supplier[];
  ledgerEntries: LedgerTransaction[];
  pdcCheques: PdcCheque[];
}

export function InventoryValuationPanel({
  lang,
  products,
  purchases,
  sales,
  dealers,
  suppliers,
  ledgerEntries,
  pdcCheques,
}: ValuationPanelProps) {
  const L = makeL(lang);
  const [onlyDead, setOnlyDead] = useState(false);

  const valuation = useMemo(
    () => computeInventoryValuation(products, purchases, sales),
    [products, purchases, sales]
  );

  const balanceSheet = useMemo(() => {
    const wallets = computeWalletBalances(sales, ledgerEntries);
    const cashAndBank = wallets.reduce((s, w) => s + (w.balance || 0), 0);
    const ar = dealers.reduce((s, d) => s + Math.max(0, d.currentDue || 0), 0);
    const ap = suppliers.reduce((s, sup) => s + Math.max(0, sup.currentDue || 0), 0);
    const pendingCod = sales
      .filter(
        (m) =>
          m.paymentStatus !== 'returned' &&
          (m.courierConditionAmount || 0) > 0 &&
          (!m.codStatus || m.codStatus === 'pending' || m.codStatus === 'in_transit' || m.codStatus === 'delivered')
      )
      .reduce((s, m) => s + (m.courierConditionAmount || 0), 0);
    const recPdc = pdcCheques
      .filter((c) => c.direction === 'receivable' && (c.status === 'pending' || c.status === 'deposited'))
      .reduce((s, c) => s + c.amount, 0);
    const payPdc = pdcCheques
      .filter((c) => c.direction === 'payable' && (c.status === 'pending' || c.status === 'deposited'))
      .reduce((s, c) => s + c.amount, 0);

    const totalAssets = valuation.totalFifoValue + cashAndBank + ar + pendingCod + recPdc;
    const totalLiabilities = ap + payPdc;
    const netEquity = totalAssets - totalLiabilities;
    return { cashAndBank, ar, ap, pendingCod, recPdc, payPdc, totalAssets, totalLiabilities, netEquity };
  }, [valuation, ledgerEntries, dealers, suppliers, sales, pdcCheques]);

  const rows = useMemo(
    () => (onlyDead ? valuation.rows.filter((r) => r.isDeadStock) : valuation.rows),
    [valuation.rows, onlyDead]
  );

  const handleExport = () => {
    exportCsvFile(
      `inventory-valuation-${getLocalDateStr()}.csv`,
      ['SKU', 'Product', 'Stock Qty', 'Book Value', 'FIFO Value', 'Weighted Avg Value', 'Retail Value', 'FIFO vs Book', 'Last Sold Days Ago', 'Dead Stock 60d+'],
      rows.map((r) => [
        r.sku,
        r.name,
        r.stockQty,
        r.bookValue.toFixed(2),
        r.fifoValue.toFixed(2),
        r.avgCostValue.toFixed(2),
        r.retailValue.toFixed(2),
        r.varianceFifoVsBook.toFixed(2),
        r.lastSoldDaysAgo === null ? 'Never' : r.lastSoldDaysAgo,
        r.isDeadStock ? 'YES' : 'NO',
      ])
    );
  };

  return (
    <div className="space-y-4">
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-5">
        <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-3">
          <p className="text-[11px] font-bold text-slate-500 dark:text-slate-400">{L('বুক ভ্যালু', 'Book Cost Value')}</p>
          <p className="mt-1 text-base font-extrabold text-slate-900 dark:text-slate-100">{formatBdt(valuation.totalBookValue)}</p>
        </div>
        <div className="rounded-xl border border-indigo-200 dark:border-indigo-900/70 bg-indigo-50/70 dark:bg-indigo-950/35 p-3">
          <p className="text-[11px] font-bold text-indigo-700 dark:text-indigo-400">FIFO {L('ভ্যালু', 'Value')}</p>
          <p className="mt-1 text-base font-extrabold text-indigo-900 dark:text-indigo-200">{formatBdt(valuation.totalFifoValue)}</p>
        </div>
        <div className="rounded-xl border border-sky-200 dark:border-sky-900/70 bg-sky-50/70 dark:bg-sky-950/35 p-3">
          <p className="text-[11px] font-bold text-sky-700 dark:text-sky-400">{L('গড় খরচ (WAVG)', 'Weighted Avg')}</p>
          <p className="mt-1 text-base font-extrabold text-sky-900 dark:text-sky-200">{formatBdt(valuation.totalAvgValue)}</p>
        </div>
        <div className="rounded-xl border border-emerald-200 dark:border-emerald-900/70 bg-emerald-50/70 dark:bg-emerald-950/35 p-3">
          <p className="text-[11px] font-bold text-emerald-700 dark:text-emerald-400">{L('খুচরা বাজারমূল্য', 'Retail Value')}</p>
          <p className="mt-1 text-base font-extrabold text-emerald-900 dark:text-emerald-200">{formatBdt(valuation.totalRetailValue)}</p>
        </div>
        <div className="rounded-xl border border-rose-200 dark:border-rose-900/70 bg-rose-50/70 dark:bg-rose-950/35 p-3">
          <p className="text-[11px] font-bold text-rose-700 dark:text-rose-400">{L('ডেড স্টক (৬০+ দিন)', 'Dead Stock 60d+')}</p>
          <p className="mt-1 text-base font-extrabold text-rose-900 dark:text-rose-200">{formatBdt(valuation.deadStockValue)}</p>
        </div>
      </div>

      {/* Balance Sheet Snapshot */}
      <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4">
        <div className="mb-3 flex items-center gap-2">
          <Scale className="h-4 w-4 text-indigo-600 dark:text-indigo-400" />
          <h4 className="text-sm font-bold text-slate-900 dark:text-slate-100">
            {L('ব্যালেন্স শিট স্ন্যাপশট (সম্পদ বনাম দায় ও ইকুইটি)', 'Balance Sheet Snapshot (Assets vs Liabilities & Equity)')}
          </h4>
        </div>
        <div className="grid grid-cols-1 gap-4 text-xs sm:grid-cols-3">
          <div className="space-y-1.5 rounded-lg bg-emerald-50/60 dark:bg-emerald-950/35 p-3">
            <p className="font-extrabold text-emerald-800 dark:text-emerald-300">{L('সম্পদ (Assets)', 'Assets')}</p>
            <div className="flex justify-between"><span>{L('মজুদ স্টক (FIFO)', 'Inventory (FIFO)')}</span><span className="font-bold">{formatBdt(valuation.totalFifoValue)}</span></div>
            <div className="flex justify-between"><span>{L('ক্যাশ ও ব্যাংক/MFS', 'Cash & Wallets')}</span><span className="font-bold">{formatBdt(balanceSheet.cashAndBank)}</span></div>
            <div className="flex justify-between"><span>{L('ডিলার পাওনা (AR)', 'Receivables (AR)')}</span><span className="font-bold">{formatBdt(balanceSheet.ar)}</span></div>
            <div className="flex justify-between"><span>{L('পেন্ডিং কুরিয়ার COD', 'Pending Courier COD')}</span><span className="font-bold">{formatBdt(balanceSheet.pendingCod)}</span></div>
            <div className="flex justify-between"><span>{L('পাওনা PDC চেক', 'Receivable PDC')}</span><span className="font-bold">{formatBdt(balanceSheet.recPdc)}</span></div>
            <div className="flex justify-between border-t border-emerald-200 dark:border-emerald-900/70 pt-1.5 text-sm font-extrabold text-emerald-900 dark:text-emerald-200">
              <span>{L('মোট সম্পদ', 'Total Assets')}</span><span>{formatBdt(balanceSheet.totalAssets)}</span>
            </div>
          </div>
          <div className="space-y-1.5 rounded-lg bg-rose-50/60 dark:bg-rose-950/35 p-3">
            <p className="font-extrabold text-rose-800 dark:text-rose-300">{L('দায় (Liabilities)', 'Liabilities')}</p>
            <div className="flex justify-between"><span>{L('সাপ্লায়ার দেনা (AP)', 'Payables (AP)')}</span><span className="font-bold">{formatBdt(balanceSheet.ap)}</span></div>
            <div className="flex justify-between"><span>{L('দেনা PDC চেক', 'Payable PDC')}</span><span className="font-bold">{formatBdt(balanceSheet.payPdc)}</span></div>
            <div className="flex justify-between border-t border-rose-200 dark:border-rose-900/70 pt-1.5 text-sm font-extrabold text-rose-900 dark:text-rose-200">
              <span>{L('মোট দায়', 'Total Liabilities')}</span><span>{formatBdt(balanceSheet.totalLiabilities)}</span>
            </div>
          </div>
          <div className="flex flex-col justify-between rounded-lg bg-indigo-50/70 dark:bg-indigo-950/35 p-3">
            <div>
              <p className="font-extrabold text-indigo-800 dark:text-indigo-300">{L('নিট মালিকানা মূলধন (Net Equity)', 'Net Equity / Worth')}</p>
              <p className="mt-1 text-[11px] text-indigo-700 dark:text-indigo-400">
                {L('মোট সম্পদ − মোট দায় = ব্যবসার বর্তমান প্রকৃত মূল্য।', 'Total Assets − Total Liabilities = Current Business Net Worth.')}
              </p>
            </div>
            <p className="mt-3 text-2xl font-extrabold text-indigo-950 dark:text-indigo-200">{formatBdt(balanceSheet.netEquity)}</p>
          </div>
        </div>
      </div>

      <div className="flex flex-wrap items-center justify-between gap-2">
        <label className="flex items-center gap-2 text-xs font-bold text-slate-700 dark:text-slate-300">
          <input type="checkbox" checked={onlyDead} onChange={(e) => setOnlyDead(e.target.checked)} />
          <PackageSearch className="h-3.5 w-3.5 text-rose-600 dark:text-rose-400" />
          {L('শুধু ডেড স্টক (৬০+ দিন বিক্রি হয়নি)', 'Only Dead Stock (60+ days unsold)')}
        </label>
        <button
          type="button"
          onClick={handleExport}
          className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-1.5 text-xs font-bold text-slate-700 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800"
        >
          <Download className="h-3.5 w-3.5" /> CSV
        </button>
      </div>

      <div className="overflow-x-auto rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900">
        <table className="w-full min-w-[760px] text-left text-xs">
          <thead className="bg-slate-50 dark:bg-slate-800/70 text-[11px] font-bold uppercase text-slate-600 dark:text-slate-400">
            <tr>
              <th className="px-3 py-2.5">{L('পণ্য', 'Product')}</th>
              <th className="px-3 py-2.5 text-right">{L('স্টক', 'Qty')}</th>
              <th className="px-3 py-2.5 text-right">{L('বুক ভ্যালু', 'Book')}</th>
              <th className="px-3 py-2.5 text-right">FIFO</th>
              <th className="px-3 py-2.5 text-right">WAVG</th>
              <th className="px-3 py-2.5 text-right">{L('পার্থক্য', 'FIFO−Book')}</th>
              <th className="px-3 py-2.5 text-right">{L('শেষ বিক্রি', 'Last Sold')}</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
            {rows.map((r) => (
              <tr key={r.productId} className={r.isDeadStock ? 'bg-rose-50/30 dark:bg-rose-950/25 hover:bg-rose-50/60 dark:hover:bg-rose-950/40' : 'hover:bg-slate-50/70 dark:hover:bg-slate-800/50'}>
                <td className="px-3 py-2.5">
                  <div className="font-bold text-slate-900 dark:text-slate-100">{r.name}</div>
                  <div className="font-mono text-[10px] text-slate-500 dark:text-slate-400">{r.sku}</div>
                </td>
                <td className="px-3 py-2.5 text-right font-bold">{r.stockQty}</td>
                <td className="px-3 py-2.5 text-right">{formatBdt(r.bookValue)}</td>
                <td className="px-3 py-2.5 text-right font-bold text-indigo-700 dark:text-indigo-400">{formatBdt(r.fifoValue)}</td>
                <td className="px-3 py-2.5 text-right text-sky-700 dark:text-sky-400">{formatBdt(r.avgCostValue)}</td>
                <td className={`px-3 py-2.5 text-right font-bold ${r.varianceFifoVsBook >= 0 ? 'text-emerald-700 dark:text-emerald-400' : 'text-rose-700 dark:text-rose-400'}`}>
                  {r.varianceFifoVsBook >= 0 ? '+' : ''}
                  {formatBdt(r.varianceFifoVsBook)}
                </td>
                <td className="px-3 py-2.5 text-right">
                  {r.isDeadStock ? (
                    <span className="rounded bg-rose-100 dark:bg-rose-950/60 px-2 py-0.5 font-bold text-rose-800 dark:text-rose-300">
                      {r.lastSoldDaysAgo === null ? L('কখনই না', 'Never') : `${r.lastSoldDaysAgo}d`}
                    </span>
                  ) : (
                    <span className="text-slate-600 dark:text-slate-400">{r.lastSoldDaysAgo}d</span>
                  )}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}

// ==================================================================
// 6. FX Gain/Loss & Import LC/TT Ledger Panel
// ==================================================================
interface FxPanelProps {
  lang: LangCode;
  orgId: string;
  uid: string;
  userName: string;
  fxContracts: FxContract[];
  suppliers: Supplier[];
  shipments: ChinaShipment[];
  onRefresh: () => Promise<void>;
  notify: (msg: string, isErr?: boolean) => void;
}

export function FxImportLcPanel({
  lang,
  orgId,
  uid,
  userName,
  fxContracts,
  suppliers,
  shipments,
  onRefresh,
  notify,
}: FxPanelProps) {
  const L = makeL(lang);
  const [modalOpen, setModalOpen] = useState(false);
  const [editing, setEditing] = useState<FxContract | null>(null);
  const [busy, setBusy] = useState(false);

  const [contractNo, setContractNo] = useState('');
  const [contractType, setContractType] = useState<FxContractType>('LC');
  const [supplierId, setSupplierId] = useState('');
  const [supplierName, setSupplierName] = useState('');
  const [shipmentId, setShipmentId] = useState('');
  const [currencyCode, setCurrencyCode] = useState('USD');
  const [foreignAmount, setForeignAmount] = useState('');
  const [bookingRate, setBookingRate] = useState('');
  const [settlementRate, setSettlementRate] = useState('');
  const [lcMarginAmount, setLcMarginAmount] = useState('');
  const [bankCharges, setBankCharges] = useState('');
  const [customsDuty, setCustomsDuty] = useState('');
  const [cnfPortCharges, setCnfPortCharges] = useState('');
  const [status, setStatus] = useState<FxContractStatus>('open');
  const [contractDate, setContractDate] = useState(getLocalDateStr());
  const [referenceNo, setReferenceNo] = useState('');
  const [notes, setNotes] = useState('');

  useBackHandler(modalOpen, () => setModalOpen(false));

  const openNew = () => {
    setEditing(null);
    setContractNo(`LC-${getLocalDateStr().replace(/-/g, '').slice(2)}-01`);
    setContractType('LC');
    setSupplierId('');
    setSupplierName('');
    setShipmentId('');
    setCurrencyCode('USD');
    setForeignAmount('');
    setBookingRate('');
    setSettlementRate('');
    setLcMarginAmount('');
    setBankCharges('');
    setCustomsDuty('');
    setCnfPortCharges('');
    setStatus('open');
    setContractDate(getLocalDateStr());
    setReferenceNo('');
    setNotes('');
    setModalOpen(true);
  };

  const openEdit = (c: FxContract) => {
    setEditing(c);
    setContractNo(c.contractNo);
    setContractType(c.contractType);
    setSupplierId(c.supplierId || '');
    setSupplierName(c.supplierName);
    setShipmentId(c.shipmentId || '');
    setCurrencyCode(c.currencyCode);
    setForeignAmount(String(c.foreignAmount));
    setBookingRate(String(c.bookingRate));
    setSettlementRate(String(c.settlementRate));
    setLcMarginAmount(String(c.lcMarginAmount || ''));
    setBankCharges(String(c.bankCharges || ''));
    setCustomsDuty(String(c.customsDuty || ''));
    setCnfPortCharges(String(c.cnfPortCharges || ''));
    setStatus(c.status);
    setContractDate(c.contractDate);
    setReferenceNo(c.referenceNo || '');
    setNotes(c.notes || '');
    setModalOpen(true);
  };

  const totals = useMemo(
    () =>
      fxContracts.reduce(
        (acc, c) => ({
          landed: acc.landed + c.totalLandedLocal,
          fxNet: acc.fxNet + c.fxGainLoss,
          duty: acc.duty + c.customsDuty + c.cnfPortCharges + c.bankCharges,
        }),
        { landed: 0, fxNet: 0, duty: 0 }
      ),
    [fxContracts]
  );

  const handleSave = async () => {
    const fAmt = parseFlexibleNumber(foreignAmount);
    const bRate = parseFlexibleNumber(bookingRate);
    const sRate = parseFlexibleNumber(settlementRate) || bRate;
    const resolvedSup =
      suppliers.find((s) => s.id === supplierId)?.shopName ||
      suppliers.find((s) => s.id === supplierId)?.name ||
      supplierName.trim();
    const matchedShip = shipments.find((sh) => sh.id === shipmentId);

    if (!contractNo.trim() || !resolvedSup || fAmt <= 0 || bRate <= 0) {
      notify(L('LC/TT নম্বর, সাপ্লায়ার, বিদেশি অংক ও রেট দিন', 'Fill contract no, supplier, FX amount & rate'), true);
      return;
    }
    setBusy(true);
    try {
      await saveFxContract({
        orgId,
        existingId: editing?.id,
        contract: {
          contractNo: contractNo.trim(),
          contractType,
          supplierId: supplierId || undefined,
          supplierName: resolvedSup,
          shipmentId: shipmentId || undefined,
          shipmentNo: matchedShip?.shipmentNo,
          currencyCode: currencyCode.trim().toUpperCase(),
          foreignAmount: fAmt,
          bookingRate: bRate,
          settlementRate: sRate,
          lcMarginAmount: parseFlexibleNumber(lcMarginAmount),
          bankCharges: parseFlexibleNumber(bankCharges),
          customsDuty: parseFlexibleNumber(customsDuty),
          cnfPortCharges: parseFlexibleNumber(cnfPortCharges),
          status,
          contractDate,
          settlementDate: status === 'settled' ? getLocalDateStr() : undefined,
          referenceNo: referenceNo.trim() || undefined,
          notes: notes.trim() || undefined,
        },
        uid,
        userName,
      });
      setModalOpen(false);
      await onRefresh();
      notify(L('FX / LC কন্ট্রাক্ট সেভ হয়েছে', 'FX / LC contract saved'));
    } catch (err) {
      notify(formatUserError(err, lang), true);
    } finally {
      setBusy(false);
    }
  };

  const handleExport = () => {
    exportCsvFile(
      `fx-lc-contracts-${getLocalDateStr()}.csv`,
      ['Contract No', 'Type', 'Supplier', 'Currency', 'FX Amount', 'Booking Rate', 'Settlement Rate', 'FX Gain/Loss', 'Bank+Duty+C&F', 'Total Landed', 'Status'],
      fxContracts.map((c) => [
        c.contractNo,
        c.contractType,
        c.supplierName,
        c.currencyCode,
        c.foreignAmount,
        c.bookingRate,
        c.settlementRate,
        c.fxGainLoss,
        c.bankCharges + c.customsDuty + c.cnfPortCharges,
        c.totalLandedLocal,
        c.status,
      ])
    );
  };

  return (
    <div className="space-y-4">
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
        <div className="rounded-xl border border-indigo-200 dark:border-indigo-900/70 bg-indigo-50/70 dark:bg-indigo-950/35 p-3">
          <p className="text-[11px] font-bold text-indigo-700 dark:text-indigo-400">{L('মোট ল্যান্ডেড ইমপোর্ট ব্যয়', 'Total Landed Import Cost')}</p>
          <p className="mt-1 text-lg font-extrabold text-indigo-900 dark:text-indigo-200">{formatBdt(totals.landed)}</p>
        </div>
        <div className={`rounded-xl border p-3 ${totals.fxNet >= 0 ? 'border-emerald-200 dark:border-emerald-900/70 bg-emerald-50/70 dark:bg-emerald-950/35' : 'border-rose-200 dark:border-rose-900/70 bg-rose-50/70 dark:bg-rose-950/35'}`}>
          <p className={`text-[11px] font-bold ${totals.fxNet >= 0 ? 'text-emerald-700 dark:text-emerald-400' : 'text-rose-700 dark:text-rose-400'}`}>
            {totals.fxNet >= 0 ? L('নিট FX লাভ (Gain)', 'Net FX Gain') : L('নিট FX লস (Loss)', 'Net FX Loss')}
          </p>
          <p className={`mt-1 text-lg font-extrabold ${totals.fxNet >= 0 ? 'text-emerald-900 dark:text-emerald-200' : 'text-rose-900 dark:text-rose-200'}`}>
            {totals.fxNet >= 0 ? '+' : ''}{formatBdt(totals.fxNet)}
          </p>
        </div>
        <div className="rounded-xl border border-amber-200 dark:border-amber-900/70 bg-amber-50/70 dark:bg-amber-950/35 p-3">
          <p className="text-[11px] font-bold text-amber-700 dark:text-amber-400">{L('ব্যাংক চার্জ + শুল্ক + C&F', 'Bank + Duty + C&F')}</p>
          <p className="mt-1 text-lg font-extrabold text-amber-900 dark:text-amber-200">{formatBdt(totals.duty)}</p>
        </div>
      </div>

      <div className="flex flex-wrap justify-end gap-2">
        <button type="button" onClick={handleExport} className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-1.5 text-xs font-bold text-slate-700 dark:text-slate-300">
          <Download className="h-3.5 w-3.5" /> CSV
        </button>
        <button type="button" onClick={openNew} className="inline-flex items-center gap-1.5 rounded-lg bg-slate-900 dark:bg-blue-600 px-3 py-1.5 text-xs font-bold text-white hover:bg-slate-800 dark:hover:bg-blue-700">
          <Plus className="h-3.5 w-3.5" /> {L('নতুন LC / TT / FX যোগ করুন', 'Add LC / TT / FX')}
        </button>
      </div>

      <div className="overflow-x-auto rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900">
        <table className="w-full min-w-[820px] text-left text-xs">
          <thead className="bg-slate-50 dark:bg-slate-800/70 text-[11px] font-bold uppercase text-slate-600 dark:text-slate-400">
            <tr>
              <th className="px-3 py-2.5">{L('নম্বর ও ধরন', 'Contract')}</th>
              <th className="px-3 py-2.5">{L('সাপ্লায়ার', 'Supplier')}</th>
              <th className="px-3 py-2.5 text-right">{L('বিদেশি মুদ্রা', 'FX Amount')}</th>
              <th className="px-3 py-2.5 text-right">{L('বুকিং → সেটেল', 'Rates')}</th>
              <th className="px-3 py-2.5 text-right">FX Gain/Loss</th>
              <th className="px-3 py-2.5 text-right">{L('মোট ল্যান্ডেড', 'Landed Total')}</th>
              <th className="px-3 py-2.5">{L('স্ট্যাটাস', 'Status')}</th>
              <th className="px-3 py-2.5 text-right">{L('অ্যাকশন', 'Actions')}</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
            {fxContracts.length === 0 ? (
              <tr>
                <td colSpan={8} className="px-4 py-8 text-center text-slate-500 dark:text-slate-400">
                  {L('কোনো LC / TT / FX কন্ট্রাক্ট নেই।', 'No FX or Import LC/TT contracts yet.')}
                </td>
              </tr>
            ) : (
              fxContracts.map((c) => (
                <tr key={c.id} className="hover:bg-slate-50/70 dark:hover:bg-slate-800/50">
                  <td className="px-3 py-2.5">
                    <div className="font-mono font-bold text-slate-900 dark:text-slate-100">{c.contractNo}</div>
                    <div className="text-[10px] font-bold text-indigo-700 dark:text-indigo-400">{c.contractType} · {c.contractDate}</div>
                  </td>
                  <td className="px-3 py-2.5 font-semibold text-slate-800 dark:text-slate-200">
                    {c.supplierName}
                    {c.shipmentNo && <div className="text-[10px] text-slate-500 dark:text-slate-400">{c.shipmentNo}</div>}
                  </td>
                  <td className="px-3 py-2.5 text-right font-mono font-bold">
                    {c.foreignAmount.toLocaleString()} {c.currencyCode}
                  </td>
                  <td className="px-3 py-2.5 text-right font-mono text-slate-600 dark:text-slate-400">
                    {c.bookingRate} → {c.settlementRate}
                  </td>
                  <td className={`px-3 py-2.5 text-right font-bold ${c.fxGainLoss >= 0 ? 'text-emerald-700 dark:text-emerald-400' : 'text-rose-700 dark:text-rose-400'}`}>
                    {c.fxGainLoss >= 0 ? '+' : ''}{formatBdt(c.fxGainLoss)}
                  </td>
                  <td className="px-3 py-2.5 text-right font-extrabold text-slate-900 dark:text-slate-100">{formatBdt(c.totalLandedLocal)}</td>
                  <td className="px-3 py-2.5">
                    <span className="rounded bg-slate-100 dark:bg-slate-800 px-2 py-0.5 font-bold capitalize text-slate-700 dark:text-slate-300">{c.status}</span>
                  </td>
                  <td className="px-3 py-2.5 text-right">
                    <div className="flex justify-end gap-1.5">
                      <button type="button" onClick={() => openEdit(c)} className="rounded border border-slate-200 dark:border-slate-800 px-2 py-1 font-bold text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-700">
                        {L('এডিট', 'Edit')}
                      </button>
                      <button
                        type="button"
                        disabled={busy}
                        onClick={async () => {
                          setBusy(true);
                          try {
                            await deleteFxContract(orgId, c.id, c.contractNo, uid, userName);
                            await onRefresh();
                            notify(L('কন্ট্রাক্ট মুছে ফেলা হয়েছে', 'Contract deleted'));
                          } catch (err) {
                            notify(formatUserError(err, lang), true);
                          } finally {
                            setBusy(false);
                          }
                        }}
                        className="rounded p-1 text-slate-400 dark:text-slate-500 hover:bg-rose-50 dark:hover:bg-rose-950/50 hover:text-rose-700 dark:hover:text-rose-400"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  </td>
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>

      {modalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/65 p-4">
          <div className="max-h-[90vh] w-full max-w-2xl overflow-y-auto rounded-2xl bg-white dark:bg-slate-900 p-5 shadow-xl">
            <div className="flex items-center justify-between">
              <h3 className="flex items-center gap-2 text-base font-bold text-slate-900 dark:text-slate-100">
                <Globe2 className="h-4 w-4 text-indigo-600 dark:text-indigo-400" />
                {editing ? L('FX / LC কন্ট্রাক্ট আপডেট', 'Edit FX / LC Contract') : L('নতুন FX / LC কন্ট্রাক্ট', 'New FX / LC Contract')}
              </h3>
              <button type="button" onClick={() => setModalOpen(false)} className="text-slate-400 dark:text-slate-500 hover:text-slate-700 dark:hover:text-slate-200"><X className="h-5 w-5" /></button>
            </div>
            <div className="mt-4 grid grid-cols-1 gap-3 text-xs sm:grid-cols-3">
              <label className="font-semibold text-slate-700 dark:text-slate-300">
                {L('কন্ট্রাক্ট নং', 'Contract No')}
                <input type="text" value={contractNo} onChange={(e) => setContractNo(e.target.value)} className="mt-1 w-full rounded-lg border border-slate-300 dark:border-slate-700 px-3 py-2 text-sm font-mono" />
              </label>
              <label className="font-semibold text-slate-700 dark:text-slate-300">
                {L('ধরন', 'Type')}
                <select value={contractType} onChange={(e) => setContractType(e.target.value as FxContractType)} className="mt-1 w-full rounded-lg border border-slate-300 dark:border-slate-700 px-3 py-2 text-sm">
                  {(['LC', 'TT', 'Wire', 'Cash FX', 'Hundi', 'Agent'] as FxContractType[]).map((t) => (
                    <option key={t} value={t}>{t}</option>
                  ))}
                </select>
              </label>
              <label className="font-semibold text-slate-700 dark:text-slate-300">
                {L('স্ট্যাটাস', 'Status')}
                <select value={status} onChange={(e) => setStatus(e.target.value as FxContractStatus)} className="mt-1 w-full rounded-lg border border-slate-300 dark:border-slate-700 px-3 py-2 text-sm">
                  <option value="open">Open</option>
                  <option value="settled">Settled</option>
                  <option value="cancelled">Cancelled</option>
                </select>
              </label>
              <label className="font-semibold text-slate-700 dark:text-slate-300 sm:col-span-2">
                {L('সাপ্লায়ার নির্বাচন / নাম', 'Supplier')}
                <div className="mt-1 flex gap-2">
                  <select value={supplierId} onChange={(e) => setSupplierId(e.target.value)} className="w-1/2 rounded-lg border border-slate-300 dark:border-slate-700 px-2 py-2 text-xs">
                    <option value="">{L('ম্যানুয়াল নাম', 'Manual Name')}</option>
                    {suppliers.map((s) => <option key={s.id} value={s.id}>{s.shopName || s.name}</option>)}
                  </select>
                  <input type="text" value={supplierName} onChange={(e) => setSupplierName(e.target.value)} placeholder={L('অথবা বিদেশি সাপ্লায়ার নাম', 'Or overseas supplier')} className="w-1/2 rounded-lg border border-slate-300 dark:border-slate-700 px-2 py-2 text-xs" />
                </div>
              </label>
              <label className="font-semibold text-slate-700 dark:text-slate-300">
                {L('শিপমেন্ট লিংক (ঐচ্ছিক)', 'Link Shipment')}
                <select value={shipmentId} onChange={(e) => setShipmentId(e.target.value)} className="mt-1 w-full rounded-lg border border-slate-300 dark:border-slate-700 px-2 py-2 text-xs">
                  <option value="">{L('কোনোটি না', 'None')}</option>
                  {shipments.map((sh) => <option key={sh.id} value={sh.id}>{sh.shipmentNo}</option>)}
                </select>
              </label>
              <label className="font-semibold text-slate-700 dark:text-slate-300">
                {L('মুদ্রা', 'Currency')}
                <select value={currencyCode} onChange={(e) => setCurrencyCode(e.target.value)} className="mt-1 w-full rounded-lg border border-slate-300 dark:border-slate-700 px-3 py-2 text-sm">
                  {['USD', 'CNY', 'INR', 'AED', 'EUR', 'SAR', 'PKR'].map((cur) => <option key={cur} value={cur}>{cur}</option>)}
                </select>
              </label>
              <label className="font-semibold text-slate-700 dark:text-slate-300">
                {L('বিদেশি অংক', 'Foreign Amount')}
                <input type="number" min="0" step="any" value={foreignAmount} onChange={(e) => setForeignAmount(e.target.value)} className="mt-1 w-full rounded-lg border border-slate-300 dark:border-slate-700 px-3 py-2 text-sm font-bold" />
              </label>
              <label className="font-semibold text-slate-700 dark:text-slate-300">
                {L('তারিখ', 'Contract Date')}
                <input type="date" value={contractDate} onChange={(e) => setContractDate(e.target.value)} className="mt-1 w-full rounded-lg border border-slate-300 dark:border-slate-700 px-3 py-2 text-sm" />
              </label>
              <label className="font-semibold text-slate-700 dark:text-slate-300">
                {L('বুকিং রেট', 'Booking Rate')}
                <input type="number" min="0" step="any" value={bookingRate} onChange={(e) => setBookingRate(e.target.value)} className="mt-1 w-full rounded-lg border border-slate-300 dark:border-slate-700 px-3 py-2 text-sm" />
              </label>
              <label className="font-semibold text-slate-700 dark:text-slate-300">
                {L('সেটেলমেন্ট রেট', 'Settlement Rate')}
                <input type="number" min="0" step="any" value={settlementRate} onChange={(e) => setSettlementRate(e.target.value)} placeholder={bookingRate || '0'} className="mt-1 w-full rounded-lg border border-slate-300 dark:border-slate-700 px-3 py-2 text-sm" />
              </label>
              <label className="font-semibold text-slate-700 dark:text-slate-300">
                {L('LC মার্জিন', 'LC Margin')}
                <input type="number" min="0" step="any" value={lcMarginAmount} onChange={(e) => setLcMarginAmount(e.target.value)} className="mt-1 w-full rounded-lg border border-slate-300 dark:border-slate-700 px-3 py-2 text-sm" />
              </label>
              <label className="font-semibold text-slate-700 dark:text-slate-300">
                {L('ব্যাংক চার্জ', 'Bank Charges')}
                <input type="number" min="0" step="any" value={bankCharges} onChange={(e) => setBankCharges(e.target.value)} className="mt-1 w-full rounded-lg border border-slate-300 dark:border-slate-700 px-3 py-2 text-sm" />
              </label>
              <label className="font-semibold text-slate-700 dark:text-slate-300">
                {L('কাস্টমস ডিউটি', 'Customs Duty')}
                <input type="number" min="0" step="any" value={customsDuty} onChange={(e) => setCustomsDuty(e.target.value)} className="mt-1 w-full rounded-lg border border-slate-300 dark:border-slate-700 px-3 py-2 text-sm" />
              </label>
              <label className="font-semibold text-slate-700 dark:text-slate-300">
                {L('C&F ও পোর্ট চার্জ', 'C&F / Port Charges')}
                <input type="number" min="0" step="any" value={cnfPortCharges} onChange={(e) => setCnfPortCharges(e.target.value)} className="mt-1 w-full rounded-lg border border-slate-300 dark:border-slate-700 px-3 py-2 text-sm" />
              </label>
              <label className="font-semibold text-slate-700 dark:text-slate-300">
                {L('রেফারেন্স নং', 'Reference No')}
                <input type="text" value={referenceNo} onChange={(e) => setReferenceNo(e.target.value)} className="mt-1 w-full rounded-lg border border-slate-300 dark:border-slate-700 px-3 py-2 text-sm" />
              </label>
              <label className="font-semibold text-slate-700 dark:text-slate-300 sm:col-span-2">
                {L('নোট', 'Notes')}
                <input type="text" value={notes} onChange={(e) => setNotes(e.target.value)} className="mt-1 w-full rounded-lg border border-slate-300 dark:border-slate-700 px-3 py-2 text-sm" />
              </label>
            </div>
            <div className="mt-5 flex justify-end gap-2">
              <button type="button" onClick={() => setModalOpen(false)} className="rounded-lg border border-slate-300 dark:border-slate-700 px-4 py-2 text-xs font-bold">{L('বাতিল', 'Cancel')}</button>
              <button type="button" disabled={busy} onClick={handleSave} className="rounded-lg bg-slate-900 dark:bg-blue-600 px-4 py-2 text-xs font-bold text-white hover:bg-slate-800 dark:hover:bg-blue-700 disabled:opacity-50">{L('সেভ করুন', 'Save Contract')}</button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

// ==================================================================
// 7. Tiered (Slab) SR Commission Panel
// ==================================================================
interface CommissionPanelProps {
  lang: LangCode;
  orgId: string;
  uid: string;
  slabs: CommissionSlab[];
  sales: SaleMemo[];
  ledgerEntries: LedgerTransaction[];
  onRefresh: () => Promise<void>;
  notify: (msg: string, isErr?: boolean) => void;
}

export function CommissionSlabsPanel({
  lang,
  orgId,
  uid,
  slabs,
  sales,
  ledgerEntries,
  onRefresh,
  notify,
}: CommissionPanelProps) {
  const L = makeL(lang);
  const [month, setMonth] = useState(getLocalYearMonth());
  const [name, setName] = useState('');
  const [metric, setMetric] = useState<CommissionMetric>('sales');
  const [minAmount, setMinAmount] = useState('');
  const [maxAmount, setMaxAmount] = useState('');
  const [ratePercent, setRatePercent] = useState('');
  const [bonusAmount, setBonusAmount] = useState('');
  const [busy, setBusy] = useState(false);

  const payouts = useMemo(
    () => computeStaffCommissions({ monthLabel: month, sales, ledgerEntries, slabs }),
    [month, sales, ledgerEntries, slabs]
  );

  const handleAdd = async () => {
    if (!name.trim()) {
      notify(L('স্ল্যাবের নাম দিন', 'Enter slab name'), true);
      return;
    }
    setBusy(true);
    try {
      await saveCommissionSlab({
        orgId,
        slab: {
          name: name.trim(),
          metric,
          minAmount: parseFlexibleNumber(minAmount),
          maxAmount: parseFlexibleNumber(maxAmount),
          ratePercent: parseFlexibleNumber(ratePercent),
          bonusAmount: parseFlexibleNumber(bonusAmount),
          active: true,
        },
        uid,
      });
      setName('');
      setMinAmount('');
      setMaxAmount('');
      setRatePercent('');
      setBonusAmount('');
      await onRefresh();
      notify(L('কমিশন স্ল্যাব যোগ হয়েছে', 'Commission slab added'));
    } catch (err) {
      notify(formatUserError(err, lang), true);
    } finally {
      setBusy(false);
    }
  };

  const handleExport = () => {
    exportCsvFile(
      `staff-commissions-${month}.csv`,
      ['Staff', 'Sales Total', 'Sales Slab', 'Sales Comm', 'Collection Total', 'Collection Slab', 'Collection Comm', 'Total Payout'],
      payouts.map((p) => [p.name, p.salesTotal, p.salesSlabName, p.salesCommission, p.collectionTotal, p.collectionSlabName, p.collectionCommission, p.totalPayout])
    );
  };

  return (
    <div className="space-y-4">
      <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4">
        <h4 className="mb-3 flex items-center gap-2 text-sm font-bold text-slate-900 dark:text-slate-100">
          <Award className="h-4 w-4 text-amber-600 dark:text-amber-400" />
          {L('নতুন কমিশন স্ল্যাব তৈরি করুন', 'Create Tiered Commission Slab')}
        </h4>
        <div className="grid grid-cols-2 gap-2.5 text-xs sm:grid-cols-6">
          <input type="text" value={name} onChange={(e) => setName(e.target.value)} placeholder={L('যেমন: গোল্ড স্ল্যাব', 'e.g. Gold Tier')} className="col-span-2 rounded-lg border border-slate-300 dark:border-slate-700 px-3 py-2 sm:col-span-1" />
          <select value={metric} onChange={(e) => setMetric(e.target.value as CommissionMetric)} className="rounded-lg border border-slate-300 dark:border-slate-700 px-2 py-2">
            <option value="sales">{L('বিক্রয় (Sales)', 'Sales')}</option>
            <option value="collection">{L('আদায় (Collection)', 'Collection')}</option>
          </select>
          <input type="number" min="0" value={minAmount} onChange={(e) => setMinAmount(e.target.value)} placeholder={L('সর্বনিম্ন', 'Min Amt')} className="rounded-lg border border-slate-300 dark:border-slate-700 px-2.5 py-2" />
          <input type="number" min="0" value={maxAmount} onChange={(e) => setMaxAmount(e.target.value)} placeholder={L('সর্বোচ্চ (0=অসীম)', 'Max (0=∞)')} className="rounded-lg border border-slate-300 dark:border-slate-700 px-2.5 py-2" />
          <input type="number" min="0" step="any" value={ratePercent} onChange={(e) => setRatePercent(e.target.value)} placeholder="Rate %" className="rounded-lg border border-slate-300 dark:border-slate-700 px-2.5 py-2" />
          <div className="flex gap-1.5">
            <input type="number" min="0" value={bonusAmount} onChange={(e) => setBonusAmount(e.target.value)} placeholder={L('বোনাস', 'Bonus')} className="w-full rounded-lg border border-slate-300 dark:border-slate-700 px-2 py-2" />
            <button type="button" disabled={busy} onClick={handleAdd} className="rounded-lg bg-slate-900 dark:bg-blue-600 px-3 py-2 font-bold text-white hover:bg-slate-800 dark:hover:bg-blue-700">+</button>
          </div>
        </div>

        <div className="mt-3 flex flex-wrap gap-2">
          {slabs.map((s) => (
            <div key={s.id} className="flex items-center gap-2 rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-800/70 px-2.5 py-1.5 text-xs">
              <span className="font-bold text-slate-900 dark:text-slate-100">{s.name}</span>
              <span className="rounded bg-indigo-100 dark:bg-indigo-950/60 px-1.5 py-0.5 text-[10px] font-bold text-indigo-700 dark:text-indigo-400 uppercase">{s.metric}</span>
              <span className="text-slate-600 dark:text-slate-400">
                {formatBdt(s.minAmount)}–{s.maxAmount > 0 ? formatBdt(s.maxAmount) : '∞'} → <b>{s.ratePercent}%</b>{s.bonusAmount > 0 ? ` + ${formatBdt(s.bonusAmount)}` : ''}
              </span>
              <button
                type="button"
                onClick={async () => {
                  try {
                    await deleteCommissionSlab(s.id);
                    await onRefresh();
                  } catch (err) {
                    notify(formatUserError(err, lang), true);
                  }
                }}
                className="text-slate-400 dark:text-slate-500 hover:text-rose-600 dark:hover:text-rose-400"
              >
                <Trash2 className="h-3.5 w-3.5" />
              </button>
            </div>
          ))}
        </div>
      </div>

      <div className="flex flex-wrap items-center justify-between gap-2">
        <label className="flex items-center gap-2 text-xs font-bold text-slate-700 dark:text-slate-300">
          {L('মাসের লাইভ কমিশন হিসাব:', 'Monthly Live Payout:')}
          <input type="month" value={month} onChange={(e) => setMonth(e.target.value)} className="rounded-lg border border-slate-300 dark:border-slate-700 px-2.5 py-1.5 text-xs" />
        </label>
        <button type="button" onClick={handleExport} className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-1.5 text-xs font-bold text-slate-700 dark:text-slate-300">
          <Download className="h-3.5 w-3.5" /> CSV
        </button>
      </div>

      <div className="overflow-x-auto rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900">
        <table className="w-full min-w-[740px] text-left text-xs">
          <thead className="bg-slate-50 dark:bg-slate-800/70 text-[11px] font-bold uppercase text-slate-600 dark:text-slate-400">
            <tr>
              <th className="px-3 py-2.5">{L('স্টাফ / SR', 'Staff / SR')}</th>
              <th className="px-3 py-2.5 text-right">{L('বিক্রয়', 'Sales')}</th>
              <th className="px-3 py-2.5">{L('স্ল্যাব', 'Sales Slab')}</th>
              <th className="px-3 py-2.5 text-right">{L('বিক্রয় কমিশন', 'Sales Comm.')}</th>
              <th className="px-3 py-2.5 text-right">{L('আদায়', 'Collection')}</th>
              <th className="px-3 py-2.5 text-right">{L('আদায় কমিশন', 'Col. Comm.')}</th>
              <th className="px-3 py-2.5 text-right">{L('মোট প্রাপ্য', 'Total Payout')}</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
            {payouts.length === 0 ? (
              <tr>
                <td colSpan={7} className="px-4 py-8 text-center text-slate-500 dark:text-slate-400">
                  {L('এই মাসে কোনো বিক্রয় বা আদায় পাওয়া যায়নি।', 'No sales or collection records for this month.')}
                </td>
              </tr>
            ) : (
              payouts.map((p) => (
                <tr key={p.uid} className="hover:bg-slate-50/70 dark:hover:bg-slate-800/50">
                  <td className="px-3 py-2.5 font-bold text-slate-900 dark:text-slate-100">{p.name}</td>
                  <td className="px-3 py-2.5 text-right">{formatBdt(p.salesTotal)}</td>
                  <td className="px-3 py-2.5 text-indigo-700 dark:text-indigo-400 font-semibold">{p.salesSlabName}</td>
                  <td className="px-3 py-2.5 text-right font-semibold">{formatBdt(p.salesCommission)}</td>
                  <td className="px-3 py-2.5 text-right">{formatBdt(p.collectionTotal)}</td>
                  <td className="px-3 py-2.5 text-right font-semibold">{formatBdt(p.collectionCommission)}</td>
                  <td className="px-3 py-2.5 text-right font-extrabold text-emerald-700 dark:text-emerald-400">{formatBdt(p.totalPayout)}</td>
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>
    </div>
  );
}

// ==================================================================
// 8. Price Books & Minimum Margin Guard Panel
// ==================================================================
interface PriceBooksPanelProps {
  lang: LangCode;
  orgId: string;
  uid: string;
  priceRules: PriceBookRule[];
  products: Product[];
  settings: StoreSettings | null;
  onRefresh: () => Promise<void>;
  notify: (msg: string, isErr?: boolean) => void;
}

export function PriceBooksMarginPanel({
  lang,
  orgId,
  uid,
  priceRules,
  products,
  settings,
  onRefresh,
  notify,
}: PriceBooksPanelProps) {
  const L = makeL(lang);
  const [name, setName] = useState('');
  const [ruleType, setRuleType] = useState<PriceRuleType>('volume_qty');
  const [dealerTier, setDealerTier] = useState<PriceRuleTargetTier>('All');
  const [productId, setProductId] = useState('');
  const [minQty, setMinQty] = useState('5');
  const [discountMode, setDiscountMode] = useState<PriceDiscountMode>('percent');
  const [value, setValue] = useState('');
  const [busy, setBusy] = useState(false);

  // Margin Guard state
  const [minMargin, setMinMargin] = useState(String(settings?.minMarginPercent ?? 0));
  const [blockLoss, setBlockLoss] = useState(Boolean(settings?.blockBelowCostSale));
  const [requirePin, setRequirePin] = useState(Boolean(settings?.requireAdminPinForLowMargin));
  const [newPin, setNewPin] = useState('');
  const hasExistingPin = Boolean(settings?.adminOverridePinHash);

  const handleAddRule = async () => {
    const val = parseFlexibleNumber(value);
    if (!name.trim() || val <= 0) {
      notify(L('রুলের নাম ও সঠিক মান দিন', 'Enter rule name and positive value'), true);
      return;
    }
    const prod = products.find((p) => p.id === productId);
    setBusy(true);
    try {
      await savePriceRule({
        orgId,
        rule: {
          name: name.trim(),
          ruleType,
          dealerTier,
          productId: productId || undefined,
          productName: prod ? `${prod.brand} ${prod.modelName}`.trim() : undefined,
          minQty: Math.max(1, Math.round(parseFlexibleNumber(minQty) || 1)),
          discountMode,
          value: val,
          active: true,
        },
        uid,
      });
      setName('');
      setValue('');
      setProductId('');
      await onRefresh();
      notify(L('প্রাইস বুক রুল যোগ হয়েছে', 'Price book rule saved'));
    } catch (err) {
      notify(formatUserError(err, lang), true);
    } finally {
      setBusy(false);
    }
  };

  const handleSaveMarginGuard = async () => {
    if (requirePin && !hasExistingPin && newPin.trim().length < 4) {
      notify(L('পিন চালু করতে কমপক্ষে ৪ সংখ্যার পিন দিন', 'Enter at least a 4-digit PIN to enable PIN override'), true);
      return;
    }
    setBusy(true);
    try {
      let pinHash: string | undefined;
      if (newPin.trim().length >= 4) {
        pinHash = await hashOverridePin(orgId, newPin.trim());
      }
      await saveMarginGuardSettings(orgId, {
        minMarginPercent: parseFlexibleNumber(minMargin),
        blockBelowCostSale: blockLoss,
        requireAdminPinForLowMargin: requirePin,
        ...(pinHash ? { adminOverridePinHash: pinHash } : {}),
        updatedBy: uid,
      });
      setNewPin('');
      await onRefresh();
      notify(L('মার্জিন গার্ড সেটিংস আপডেট হয়েছে', 'Margin Guard settings saved'));
    } catch (err) {
      notify(formatUserError(err, lang), true);
    } finally {
      setBusy(false);
    }
  };

  const handleClearPin = async () => {
    setBusy(true);
    try {
      await saveMarginGuardSettings(orgId, {
        minMarginPercent: parseFlexibleNumber(minMargin),
        blockBelowCostSale: blockLoss,
        requireAdminPinForLowMargin: false,
        adminOverridePinHash: '',
        updatedBy: uid,
      });
      setRequirePin(false);
      await onRefresh();
      notify(L('ওভাররাইড পিন মুছে ফেলা হয়েছে', 'Override PIN cleared'));
    } catch (err) {
      notify(formatUserError(err, lang), true);
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="space-y-4">
      {/* Margin Guard Card */}
      <div className="rounded-xl border border-emerald-200 dark:border-emerald-900/70 bg-emerald-50/50 dark:bg-emerald-950/30 p-4">
        <div className="flex items-center gap-2">
          <ShieldCheck className="h-4 w-4 text-emerald-700 dark:text-emerald-400" />
          <h4 className="text-sm font-bold text-slate-900 dark:text-slate-100">
            {L('মিনিমাম মার্জিন গার্ড ও অ্যাডমিন ওভাররাইড পিন', 'Minimum Margin Guard & Admin Override PIN')}
          </h4>
        </div>
        <p className="mt-1 text-xs text-slate-600 dark:text-slate-400">
          {L(
            'POS-এ কেনা দামের নিচে বা নির্ধারিত লাভের নিচে স্টাফ বিল করতে গেলে স্বয়ংক্রিয়ভাবে বাধা দেবে। পিন এনক্রিপ্টেড (SHA-256) অবস্থায় সংরক্ষিত থাকে।',
            'Automatically warns or blocks POS checkouts below cost or minimum margin. Override PIN is stored as a salted SHA-256 hash only.'
          )}
        </p>
        <div className="mt-3 grid grid-cols-1 gap-3 text-xs sm:grid-cols-4">
          <label className="font-semibold text-slate-700 dark:text-slate-300">
            {L('সর্বনিম্ন মার্জিন (%)', 'Min Margin (%)')}
            <input type="number" min="0" max="90" step="any" value={minMargin} onChange={(e) => setMinMargin(e.target.value)} className="mt-1 w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-2 text-sm font-bold" />
          </label>
          <label className="flex items-center gap-2 pt-4 font-semibold text-slate-800 dark:text-slate-200">
            <input type="checkbox" checked={blockLoss} onChange={(e) => setBlockLoss(e.target.checked)} />
            {L('কেনা দামের নিচে ব্লক করুন', 'Block below-cost sales')}
          </label>
          <label className="flex items-center gap-2 pt-4 font-semibold text-slate-800 dark:text-slate-200">
            <input type="checkbox" checked={requirePin} onChange={(e) => setRequirePin(e.target.checked)} />
            {L('লো-মার্জিনে পিন চান', 'Require Admin PIN')}
          </label>
          <label className="font-semibold text-slate-700 dark:text-slate-300">
            {hasExistingPin ? L('নতুন পিন (পরিবর্তন করতে)', 'New PIN (to change)') : L('অ্যাডমিন পিন সেট করুন', 'Set Override PIN')}
            <input type="password" inputMode="numeric" value={newPin} onChange={(e) => setNewPin(e.target.value)} placeholder={hasExistingPin ? '••••' : L('৪+ সংখ্যা', '4+ digits')} className="mt-1 w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-2 text-sm" />
          </label>
        </div>
        <div className="mt-3 flex flex-wrap items-center gap-2">
          <button type="button" disabled={busy} onClick={handleSaveMarginGuard} className="rounded-lg bg-emerald-700 px-4 py-2 text-xs font-bold text-white hover:bg-emerald-800 disabled:opacity-50">
            {L('গার্ড সেটিংস সেভ করুন', 'Save Margin Guard')}
          </button>
          {hasExistingPin && (
            <button type="button" disabled={busy} onClick={handleClearPin} className="rounded-lg border border-rose-300 dark:border-rose-800 bg-white dark:bg-slate-900 px-3 py-2 text-xs font-bold text-rose-700 dark:text-rose-400 hover:bg-rose-50 dark:hover:bg-rose-950/50">
              {L('পিন মুছুন', 'Clear PIN')}
            </button>
          )}
          <span className="text-[11px] font-semibold text-emerald-800 dark:text-emerald-300">
            {hasExistingPin ? L('✓ পিন সক্রিয় আছে (SHA-256 হ্যাশড)', '✓ Override PIN configured (SHA-256 hashed)') : L('কোনো পিন সেট করা নেই', 'No PIN set yet')}
          </span>
        </div>
      </div>

      {/* Price Rules Creator */}
      <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4">
        <h4 className="mb-3 flex items-center gap-2 text-sm font-bold text-slate-900 dark:text-slate-100">
          <Tag className="h-4 w-4 text-indigo-600 dark:text-indigo-400" />
          {L('নতুন ভলিউম / ডিলার-টিয়ার প্রাইস রুল', 'New Volume / Dealer-Tier Price Rule')}
        </h4>
        <div className="grid grid-cols-2 gap-2.5 text-xs sm:grid-cols-6">
          <input type="text" value={name} onChange={(e) => setName(e.target.value)} placeholder={L('রুলের নাম', 'Rule Name')} className="col-span-2 rounded-lg border border-slate-300 dark:border-slate-700 px-3 py-2 sm:col-span-1" />
          <select value={ruleType} onChange={(e) => setRuleType(e.target.value as PriceRuleType)} className="rounded-lg border border-slate-300 dark:border-slate-700 px-2 py-2">
            <option value="volume_qty">{L('পরিমাণ ছাড়', 'Volume Qty')}</option>
            <option value="dealer_tier">{L('ডিলার টিয়ার', 'Dealer Tier')}</option>
            <option value="product_special">{L('পণ্য স্পেশাল', 'Product Special')}</option>
          </select>
          <select value={dealerTier} onChange={(e) => setDealerTier(e.target.value as PriceRuleTargetTier)} className="rounded-lg border border-slate-300 dark:border-slate-700 px-2 py-2">
            <option value="All">All Tiers</option>
            <option value="District Wholesale">District Wholesale</option>
            <option value="Sub-Dealer">Sub-Dealer</option>
            <option value="Technician">Technician</option>
            <option value="Retail">Retail</option>
            <option value="VIP">VIP</option>
          </select>
          <select value={productId} onChange={(e) => setProductId(e.target.value)} className="rounded-lg border border-slate-300 dark:border-slate-700 px-2 py-2">
            <option value="">{L('সব পণ্য', 'All Products')}</option>
            {products.map((p) => <option key={p.id} value={p.id}>{p.brand} {p.modelName}</option>)}
          </select>
          <div className="flex gap-1.5">
            <input type="number" min="1" value={minQty} onChange={(e) => setMinQty(e.target.value)} placeholder="Qty" className="w-1/2 rounded-lg border border-slate-300 dark:border-slate-700 px-2 py-2" />
            <select value={discountMode} onChange={(e) => setDiscountMode(e.target.value as PriceDiscountMode)} className="w-1/2 rounded-lg border border-slate-300 dark:border-slate-700 px-1 py-2">
              <option value="percent">%</option>
              <option value="fixed_off">-Amt</option>
              <option value="fixed_price">=Price</option>
            </select>
          </div>
          <div className="flex gap-1.5">
            <input type="number" min="0" step="any" value={value} onChange={(e) => setValue(e.target.value)} placeholder={L('মান', 'Value')} className="w-full rounded-lg border border-slate-300 dark:border-slate-700 px-2 py-2" />
            <button type="button" disabled={busy} onClick={handleAddRule} className="rounded-lg bg-slate-900 dark:bg-blue-600 px-3 py-2 font-bold text-white hover:bg-slate-800 dark:hover:bg-blue-700">+</button>
          </div>
        </div>
      </div>

      <div className="overflow-x-auto rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900">
        <table className="w-full min-w-[680px] text-left text-xs">
          <thead className="bg-slate-50 dark:bg-slate-800/70 text-[11px] font-bold uppercase text-slate-600 dark:text-slate-400">
            <tr>
              <th className="px-3 py-2.5">{L('রুল', 'Rule')}</th>
              <th className="px-3 py-2.5">{L('টিয়ার', 'Tier')}</th>
              <th className="px-3 py-2.5">{L('পণ্য', 'Product')}</th>
              <th className="px-3 py-2.5 text-right">{L('সর্বনিম্ন Qty', 'Min Qty')}</th>
              <th className="px-3 py-2.5 text-right">{L('অফার', 'Discount / Price')}</th>
              <th className="px-3 py-2.5 text-right">{L('মুছুন', 'Delete')}</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
            {priceRules.length === 0 ? (
              <tr>
                <td colSpan={6} className="px-4 py-8 text-center text-slate-500 dark:text-slate-400">
                  {L('কোনো প্রাইস বুক রুল নেই।', 'No price book rules created yet.')}
                </td>
              </tr>
            ) : (
              priceRules.map((r) => (
                <tr key={r.id} className="hover:bg-slate-50/70 dark:hover:bg-slate-800/50">
                  <td className="px-3 py-2.5 font-bold text-slate-900 dark:text-slate-100">
                    {r.name}
                    <div className="text-[10px] font-normal text-slate-500 dark:text-slate-400 uppercase">{r.ruleType}</div>
                  </td>
                  <td className="px-3 py-2.5 font-semibold text-indigo-700 dark:text-indigo-400">{r.dealerTier}</td>
                  <td className="px-3 py-2.5 text-slate-700 dark:text-slate-300">{r.productName || L('সব পণ্য', 'All Products')}</td>
                  <td className="px-3 py-2.5 text-right font-bold">{r.minQty}+</td>
                  <td className="px-3 py-2.5 text-right font-extrabold text-emerald-700 dark:text-emerald-400">
                    {r.discountMode === 'percent' ? `${r.value}% off` : r.discountMode === 'fixed_off' ? `−${formatBdt(r.value)}` : `=${formatBdt(r.value)}`}
                  </td>
                  <td className="px-3 py-2.5 text-right">
                    <button
                      type="button"
                      onClick={async () => {
                        try {
                          await deletePriceRule(r.id);
                          await onRefresh();
                        } catch (err) {
                          notify(formatUserError(err, lang), true);
                        }
                      }}
                      className="rounded p-1 text-slate-400 dark:text-slate-500 hover:bg-rose-50 dark:hover:bg-rose-950/50 hover:text-rose-700 dark:hover:text-rose-400"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  </td>
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>
    </div>
  );
}
