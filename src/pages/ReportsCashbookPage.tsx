import { Award, Calendar, Download, PlusCircle, TrendingUp, Wallet } from 'lucide-react';
import { useMemo, useState } from 'react';
import { useT } from '../i18n';
import { recordLedgerEntry, tsMillis } from '../services/erpService';
import {
  EXPENSE_CATEGORIES,
  type LangCode,
  type LedgerPaymentMethod,
  type LedgerTransaction,
  type SaleMemo,
} from '../types';
import { exportCsvFile, formatBdt, formatDateTime } from '../utils/format';

interface ReportsCashbookPageProps {
  lang: LangCode;
  isAdminView: boolean;
  orgId: string;
  uid: string;
  userName: string;
  sales: SaleMemo[];
  ledgerEntries: LedgerTransaction[];
  onRefresh: () => Promise<void>;
}

type PeriodFilter = 'today' | '7d' | 'month' | 'all';

const ADJUSTMENT_CATEGORIES = [
  'Owner Cash Deposit',
  'Owner Withdrawal',
  'Drawer Count Adjustment',
] as const;

export function ReportsCashbookPage({
  lang,
  isAdminView,
  orgId,
  uid,
  userName,
  sales,
  ledgerEntries,
  onRefresh,
}: ReportsCashbookPageProps) {
  const t = useT(lang);
  const [period, setPeriod] = useState<PeriodFilter>('all');
  const [entryType, setEntryType] = useState<'expense' | 'cash_adjustment'>('expense');
  const [category, setCategory] = useState<string>(EXPENSE_CATEGORIES[3]);
  const [amount, setAmount] = useState(0);
  const [method, setMethod] = useState<LedgerPaymentMethod>('Cash');
  const [notes, setNotes] = useState('');
  const [saving, setSaving] = useState(false);

  const periodStartMs = useMemo(() => {
    const now = new Date();
    if (period === 'today') {
      return new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime();
    }
    if (period === '7d') {
      return Date.now() - 7 * 86400000;
    }
    if (period === 'month') {
      return new Date(now.getFullYear(), now.getMonth(), 1).getTime();
    }
    return 0;
  }, [period]);

  const filteredSales = useMemo(
    () =>
      period === 'all'
        ? sales
        : sales.filter((s) => tsMillis(s.createdAt) >= periodStartMs),
    [sales, period, periodStartMs]
  );

  const filteredLedger = useMemo(
    () =>
      period === 'all'
        ? ledgerEntries
        : ledgerEntries.filter((l) => tsMillis(l.createdAt) >= periodStartMs),
    [ledgerEntries, period, periodStartMs]
  );

  const activeSales = filteredSales.filter((s) => s.paymentStatus !== 'returned');
  const grossSales = activeSales.reduce(
    (s, m) => s + (m.subtotal - m.discount + m.courierCharge),
    0
  );
  const totalCashCollectedFromSales = activeSales.reduce((s, m) => s + m.paidAmount, 0);
  const totalDueCollections = filteredLedger
    .filter((l) => l.entryType === 'dealer_payment')
    .reduce((s, l) => s + l.amount, 0);
  const totalAdjustments = filteredLedger
    .filter((l) => l.entryType === 'cash_adjustment')
    .reduce((s, l) => s + l.amount, 0);
  const totalExpenses = filteredLedger
    .filter((l) => l.entryType === 'expense')
    .reduce((s, l) => s + l.amount, 0);
  const totalCogs = activeSales.reduce((s, m) => s + m.totalLandedCost, 0);
  const grossProfit = grossSales - totalCogs;
  const netProfit = grossProfit - totalExpenses;
  const netCashInflow =
    totalCashCollectedFromSales + totalDueCollections + totalAdjustments - totalExpenses;

  const paymentMethodTotals = useMemo(() => {
    const map = new Map<string, number>();
    for (const s of activeSales) {
      if (s.paidAmount > 0) {
        map.set(s.paymentMethod, (map.get(s.paymentMethod) || 0) + s.paidAmount);
      }
    }
    for (const l of filteredLedger) {
      if (l.entryType === 'dealer_payment') {
        map.set(l.paymentMethod, (map.get(l.paymentMethod) || 0) + l.amount);
      }
    }
    return Array.from(map.entries()).sort((a, b) => b[1] - a[1]);
  }, [activeSales, filteredLedger]);

  const topSellingModels = useMemo(() => {
    const map = new Map<
      string,
      { name: string; sku: string; qty: number; revenue: number; profit: number }
    >();
    for (const s of activeSales) {
      for (const it of s.items) {
        const key = it.productId || it.sku || it.modelName;
        const prev = map.get(key) || {
          name: `${it.brand} ${it.modelName}`,
          sku: it.sku,
          qty: 0,
          revenue: 0,
          profit: 0,
        };
        prev.qty += it.qty;
        prev.revenue += it.lineTotal;
        prev.profit += it.lineTotal - (it.landedCost || 0) * it.qty;
        map.set(key, prev);
      }
    }
    return Array.from(map.values())
      .sort((a, b) => b.revenue - a.revenue)
      .slice(0, 8);
  }, [activeSales]);

  const handleEntryTypeChange = (nextType: 'expense' | 'cash_adjustment') => {
    setEntryType(nextType);
    setCategory(nextType === 'expense' ? EXPENSE_CATEGORIES[3] : ADJUSTMENT_CATEGORIES[0]);
  };

  const handleAddEntry = async (e: React.FormEvent) => {
    e.preventDefault();
    if (amount <= 0) return;
    setSaving(true);
    try {
      await recordLedgerEntry(orgId, {
        entryType,
        category,
        amount,
        paymentMethod: method,
        notes,
        createdBy: uid,
        createdByName: userName,
      });
      setAmount(0);
      setNotes('');
      await onRefresh();
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="space-y-6">
      {/* Period Selector */}
      <div className="flex flex-wrap items-center justify-between gap-3 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-3">
        <div className="flex items-center gap-2 text-xs font-semibold text-slate-700 dark:text-slate-300">
          <Calendar className="w-4 h-4 text-blue-600" />
          <span>{lang === 'bn' ? 'রিপোর্ট সময়সীমা:' : 'Report Period:'}</span>
        </div>
        <div className="flex flex-wrap items-center gap-1 p-1 bg-slate-100 dark:bg-slate-950 rounded-lg">
          {(
            [
              ['today', lang === 'bn' ? 'আজকে' : 'Today'],
              ['7d', lang === 'bn' ? '৭ দিন' : 'Last 7 Days'],
              ['month', lang === 'bn' ? 'এই মাস' : 'This Month'],
              ['all', lang === 'bn' ? 'সব সময়' : 'All Time'],
            ] as const
          ).map(([k, lbl]) => (
            <button
              key={k}
              type="button"
              onClick={() => setPeriod(k)}
              className={`px-3 py-1.5 text-xs font-semibold rounded-md transition-colors whitespace-nowrap shrink-0 ${
                period === k
                  ? 'bg-white dark:bg-slate-800 text-slate-900 dark:text-white shadow-xs'
                  : 'text-slate-500'
              }`}
            >
              {lbl}
            </button>
          ))}
        </div>
      </div>

      {/* Financial Summary */}
      <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5 space-y-1">
          <div className="text-xs text-slate-500">Total Net Sales Revenue</div>
          <div className="text-2xl font-bold font-mono tabular-nums">{formatBdt(grossSales)}</div>
          <div className="text-xs text-slate-500">{activeSales.length} active memos</div>
        </div>

        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5 space-y-1">
          <div className="text-xs text-slate-500">Cash + Due Collected</div>
          <div className="text-2xl font-bold font-mono tabular-nums text-emerald-600">
            {formatBdt(totalCashCollectedFromSales + totalDueCollections)}
          </div>
          <div className="text-xs text-slate-500">
            Net Drawer Balance: {formatBdt(netCashInflow)}
          </div>
        </div>

        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5 space-y-1">
          <div className="text-xs text-slate-500">Shop Expenses</div>
          <div className="text-2xl font-bold font-mono tabular-nums text-red-600">
            {formatBdt(totalExpenses)}
          </div>
          <div className="text-xs text-slate-500">
            {filteredLedger.filter((l) => l.entryType === 'expense').length} expense vouchers
          </div>
        </div>

        {isAdminView ? (
          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5 space-y-1">
            <div className="text-xs text-slate-500 flex items-center justify-between">
              <span>Net Profit (Admin P&amp;L)</span>
              <TrendingUp className="w-4 h-4 text-blue-600" />
            </div>
            <div
              className={`text-2xl font-bold font-mono tabular-nums ${
                netProfit >= 0 ? 'text-blue-600' : 'text-red-600'
              }`}
            >
              {formatBdt(netProfit)}
            </div>
            <div className="text-xs text-slate-500 font-mono">
              Gross Margin: {formatBdt(grossProfit)} (COGS {formatBdt(totalCogs)})
            </div>
          </div>
        ) : (
          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5 space-y-1">
            <div className="text-xs text-slate-500">Due Collections</div>
            <div className="text-2xl font-bold font-mono tabular-nums">
              {formatBdt(totalDueCollections)}
            </div>
            <div className="text-xs text-slate-500">Dealer khata recoveries</div>
          </div>
        )}
      </div>

      {/* Payment Channel Breakdown + Top Selling Models */}
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-6 items-start">
        <div className="xl:col-span-4 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5 space-y-3 text-xs">
          <h3 className="text-sm font-semibold">
            {lang === 'bn' ? 'পেমেন্ট চ্যানেল ভিত্তিক আদায়' : 'Collections by Payment Method'}
          </h3>
          {paymentMethodTotals.length > 0 ? (
            <div className="space-y-2">
              {paymentMethodTotals.map(([pm, val]) => (
                <div
                  key={pm}
                  className="flex items-center justify-between p-2.5 rounded-lg bg-slate-50 dark:bg-slate-950 border border-slate-100 dark:border-slate-800"
                >
                  <span className="font-medium text-slate-700 dark:text-slate-300">{pm}</span>
                  <span className="font-mono font-bold text-slate-900 dark:text-white">
                    {formatBdt(val)}
                  </span>
                </div>
              ))}
            </div>
          ) : (
            <div className="py-6 text-center text-slate-500">{t.noData}</div>
          )}
        </div>

        <div className="xl:col-span-8 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden">
          <div className="px-5 py-4 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between">
            <h3 className="text-sm font-semibold flex items-center gap-2">
              <Award className="w-4 h-4 text-blue-600" />
              {lang === 'bn'
                ? 'টপ সেলিং মডেল ও লাভ রিপোর্ট'
                : 'Top Selling Display Models'}
            </h3>
            <span className="text-xs text-slate-500">{topSellingModels.length} models</span>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-xs">
              <thead className="bg-slate-50 dark:bg-slate-950/60 text-slate-500 border-b border-slate-200 dark:border-slate-800">
                <tr>
                  <th className="px-4 py-2.5 text-left font-medium">Model</th>
                  <th className="px-4 py-2.5 text-right font-medium">Sold Qty</th>
                  <th className="px-4 py-2.5 text-right font-medium">Sales Value</th>
                  {isAdminView && (
                    <th className="px-4 py-2.5 text-right font-medium">Est. Profit</th>
                  )}
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                {topSellingModels.map((item) => (
                  <tr key={item.sku || item.name}>
                    <td className="px-4 py-2.5">
                      <div className="font-semibold text-slate-900 dark:text-white">{item.name}</div>
                      <div className="text-[11px] font-mono text-slate-500">{item.sku}</div>
                    </td>
                    <td className="px-4 py-2.5 text-right font-mono tabular-nums font-semibold">
                      {item.qty} pcs
                    </td>
                    <td className="px-4 py-2.5 text-right font-mono tabular-nums font-semibold">
                      {formatBdt(item.revenue)}
                    </td>
                    {isAdminView && (
                      <td
                        className={`px-4 py-2.5 text-right font-mono tabular-nums font-bold ${
                          item.profit >= 0 ? 'text-emerald-600' : 'text-red-600'
                        }`}
                      >
                        {formatBdt(item.profit)}
                      </td>
                    )}
                  </tr>
                ))}
                {topSellingModels.length === 0 && (
                  <tr>
                    <td colSpan={isAdminView ? 4 : 3} className="px-4 py-6 text-center text-slate-500">
                      {t.noData}
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        </div>
      </div>

      {/* Log Expense / Cash Adjustment + Cashbook */}
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-6 items-start">
        <form
          onSubmit={handleAddEntry}
          className="xl:col-span-4 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5 space-y-3 text-xs"
        >
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2 font-semibold text-sm">
              <Wallet className="w-4 h-4 text-blue-600" />
              <span>
                {entryType === 'expense'
                  ? lang === 'bn'
                    ? 'দোকানের খরচ এন্ট্রি'
                    : 'Log Shop Expense'
                  : lang === 'bn'
                  ? 'ক্যাশ ড্রয়ার অ্যাডজাস্টমেন্ট'
                  : 'Cash Drawer Deposit'}
              </span>
            </div>
          </div>

          <div className="grid grid-cols-2 gap-1 p-1 bg-slate-100 dark:bg-slate-950 rounded-lg">
            <button
              type="button"
              onClick={() => handleEntryTypeChange('expense')}
              className={`py-1.5 rounded-md font-semibold ${
                entryType === 'expense'
                  ? 'bg-white dark:bg-slate-800 text-red-600 shadow-xs'
                  : 'text-slate-500'
              }`}
            >
              Expense (-)
            </button>
            <button
              type="button"
              onClick={() => handleEntryTypeChange('cash_adjustment')}
              className={`py-1.5 rounded-md font-semibold ${
                entryType === 'cash_adjustment'
                  ? 'bg-white dark:bg-slate-800 text-emerald-600 shadow-xs'
                  : 'text-slate-500'
              }`}
            >
              Cash Deposit (+)
            </button>
          </div>

          <div>
            <label className="block font-medium mb-1">Category</label>
            <select
              value={category}
              onChange={(e) => setCategory(e.target.value)}
              className="w-full px-3 py-2 border border-slate-200 dark:border-slate-700 rounded-lg bg-slate-50 dark:bg-slate-950"
            >
              {(entryType === 'expense' ? EXPENSE_CATEGORIES : ADJUSTMENT_CATEGORIES).map((c) => (
                <option key={c} value={c}>
                  {c}
                </option>
              ))}
            </select>
          </div>
          <div className="grid grid-cols-2 gap-2">
            <div>
              <label className="block font-medium mb-1">Amount (৳) *</label>
              <input
                type="number"
                min={1}
                required
                value={amount || ''}
                onChange={(e) => setAmount(Number(e.target.value))}
                className="w-full px-3 py-2 font-mono border border-slate-200 dark:border-slate-700 rounded-lg bg-slate-50 dark:bg-slate-950"
              />
            </div>
            <div>
              <label className="block font-medium mb-1">Account</label>
              <select
                value={method}
                onChange={(e) => setMethod(e.target.value as LedgerPaymentMethod)}
                className="w-full px-3 py-2 border border-slate-200 dark:border-slate-700 rounded-lg bg-slate-50 dark:bg-slate-950"
              >
                <option value="Cash">Cash Drawer</option>
                <option value="bKash">bKash</option>
                <option value="Nagad">Nagad</option>
                <option value="Bank Transfer">Bank</option>
              </select>
            </div>
          </div>
          <div>
            <label className="block font-medium mb-1">Note / Voucher Details</label>
            <input
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              placeholder="Bubble wrap, courier charge, cash deposit..."
              className="w-full px-3 py-2 border border-slate-200 dark:border-slate-700 rounded-lg bg-slate-50 dark:bg-slate-950"
            />
          </div>
          <button
            type="submit"
            disabled={saving || amount <= 0}
            className="w-full inline-flex items-center justify-center gap-2 py-2.5 bg-slate-900 dark:bg-blue-600 text-white font-semibold rounded-lg disabled:opacity-50"
          >
            <PlusCircle className="w-4 h-4" />
            {saving
              ? t.loading
              : entryType === 'expense'
              ? 'Add Expense Entry'
              : 'Record Cash Deposit'}
          </button>
        </form>

        <div className="xl:col-span-8 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden">
          <div className="px-5 py-4 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between">
            <h3 className="text-sm font-semibold">Cashbook &amp; Ledger Vouchers</h3>
            <button
              type="button"
              onClick={() =>
                exportCsvFile(
                  'hishabdesk_cashbook.csv',
                  ['Date', 'Type', 'Category', 'Party', 'Method', 'Amount', 'Notes'],
                  filteredLedger.map((l) => [
                    formatDateTime(l.createdAt),
                    l.entryType,
                    l.category,
                    l.dealerName || 'Shop',
                    l.paymentMethod,
                    l.amount,
                    l.notes || '',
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
                  <th className="px-4 py-2.5 text-left font-medium">Date</th>
                  <th className="px-4 py-2.5 text-left font-medium">Category / Party</th>
                  <th className="px-4 py-2.5 text-left font-medium">Method / By</th>
                  <th className="px-4 py-2.5 text-right font-medium">Amount</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                {filteredLedger.map((entry) => (
                  <tr key={entry.id}>
                    <td className="px-4 py-2.5 text-slate-500 font-mono">
                      {formatDateTime(entry.createdAt)}
                    </td>
                    <td className="px-4 py-2.5">
                      <div className="font-semibold text-slate-900 dark:text-white">
                        {entry.category}
                        {entry.dealerName ? ` — ${entry.dealerName}` : ''}
                      </div>
                      {entry.notes && (
                        <div className="text-[11px] text-slate-500">{entry.notes}</div>
                      )}
                    </td>
                    <td className="px-4 py-2.5 text-slate-600 dark:text-slate-300">
                      {entry.paymentMethod} · {entry.createdByName || 'Staff'}
                    </td>
                    <td
                      className={`px-4 py-2.5 text-right font-mono tabular-nums font-bold ${
                        entry.entryType === 'expense'
                          ? 'text-red-600'
                          : 'text-emerald-600'
                      }`}
                    >
                      {entry.entryType === 'expense' ? '-' : '+'}
                      {formatBdt(entry.amount)}
                    </td>
                  </tr>
                ))}
                {filteredLedger.length === 0 && (
                  <tr>
                    <td colSpan={4} className="px-4 py-8 text-center text-slate-500">
                      {t.noData}
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        </div>
      </div>
    </div>
  );
}
