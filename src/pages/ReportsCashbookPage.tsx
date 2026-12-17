import { Download, PlusCircle, TrendingUp, Wallet } from 'lucide-react';
import { useState } from 'react';
import { useT } from '../i18n';
import { recordLedgerEntry } from '../services/erpService';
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
  const [category, setCategory] = useState<string>(EXPENSE_CATEGORIES[3]);
  const [amount, setAmount] = useState(0);
  const [method, setMethod] = useState<LedgerPaymentMethod>('Cash');
  const [notes, setNotes] = useState('');
  const [saving, setSaving] = useState(false);

  const activeSales = sales.filter((s) => s.paymentStatus !== 'returned');
  const grossSales = activeSales.reduce(
    (s, m) => s + (m.subtotal - m.discount + m.courierCharge),
    0
  );
  const totalCashCollectedFromSales = activeSales.reduce((s, m) => s + m.paidAmount, 0);
  const totalDueCollections = ledgerEntries
    .filter((l) => l.entryType === 'dealer_payment')
    .reduce((s, l) => s + l.amount, 0);
  const totalExpenses = ledgerEntries
    .filter((l) => l.entryType === 'expense')
    .reduce((s, l) => s + l.amount, 0);
  const totalCogs = activeSales.reduce((s, m) => s + m.totalLandedCost, 0);
  const grossProfit = grossSales - totalCogs;
  const netProfit = grossProfit - totalExpenses;
  const netCashInflow = totalCashCollectedFromSales + totalDueCollections - totalExpenses;

  const handleAddExpense = async (e: React.FormEvent) => {
    e.preventDefault();
    if (amount <= 0) return;
    setSaving(true);
    try {
      await recordLedgerEntry(orgId, {
        entryType: 'expense',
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
      {/* Financial Summary */}
      <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5 space-y-1">
          <div className="text-xs text-slate-500">Total Net Sales Revenue</div>
          <div className="text-2xl font-bold font-mono tabular-nums">{formatBdt(grossSales)}</div>
          <div className="text-xs text-slate-500">{sales.length} memos recorded</div>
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
            {ledgerEntries.filter((l) => l.entryType === 'expense').length} expense vouchers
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

      {/* Log Expense + Cashbook */}
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-6 items-start">
        <form
          onSubmit={handleAddExpense}
          className="xl:col-span-4 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5 space-y-3 text-xs"
        >
          <div className="flex items-center gap-2 font-semibold text-sm">
            <Wallet className="w-4 h-4 text-blue-600" />
            <span>{lang === 'bn' ? 'দোকানের খরচ এন্ট্রি' : 'Log Shop Expense'}</span>
          </div>
          <div>
            <label className="block font-medium mb-1">Expense Category</label>
            <select
              value={category}
              onChange={(e) => setCategory(e.target.value)}
              className="w-full px-3 py-2 border border-slate-200 dark:border-slate-700 rounded-lg bg-slate-50 dark:bg-slate-950"
            >
              {EXPENSE_CATEGORIES.map((c) => (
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
              <label className="block font-medium mb-1">Paid From</label>
              <select
                value={method}
                onChange={(e) => setMethod(e.target.value as LedgerPaymentMethod)}
                className="w-full px-3 py-2 border border-slate-200 dark:border-slate-700 rounded-lg bg-slate-50 dark:bg-slate-950"
              >
                <option value="Cash">Cash Drawer</option>
                <option value="bKash">bKash</option>
                <option value="Bank Transfer">Bank</option>
              </select>
            </div>
          </div>
          <div>
            <label className="block font-medium mb-1">Note / Voucher Details</label>
            <input
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              placeholder="Bubble wrap, courier charge, tea bill..."
              className="w-full px-3 py-2 border border-slate-200 dark:border-slate-700 rounded-lg bg-slate-50 dark:bg-slate-950"
            />
          </div>
          <button
            type="submit"
            disabled={saving || amount <= 0}
            className="w-full inline-flex items-center justify-center gap-2 py-2.5 bg-slate-900 dark:bg-blue-600 text-white font-semibold rounded-lg disabled:opacity-50"
          >
            <PlusCircle className="w-4 h-4" />
            {saving ? t.loading : 'Add Expense Entry'}
          </button>
        </form>

        <div className="xl:col-span-8 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden">
          <div className="px-5 py-4 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between">
            <h3 className="text-sm font-semibold">Cashbook &amp; Ledger Vouchers</h3>
            <button
              type="button"
              onClick={() =>
                exportCsvFile(
                  'displaypro_cashbook.csv',
                  ['Date', 'Type', 'Category', 'Party', 'Method', 'Amount', 'Notes'],
                  ledgerEntries.map((l) => [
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
                {ledgerEntries.map((entry) => (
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
                {ledgerEntries.length === 0 && (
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
