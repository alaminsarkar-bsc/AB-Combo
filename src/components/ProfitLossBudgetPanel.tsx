import {
  AlertTriangle,
  Building2,
  Download,
  PieChart,
  Printer,
  Save,
  TrendingDown,
  TrendingUp,
} from 'lucide-react';
import { useEffect, useMemo, useState } from 'react';
import { makeL } from '../i18n';
import { tsMillis, upsertExpenseBudget } from '../services/erpService';
import {
  EXPENSE_CATEGORIES,
  type Branch,
  type ExpenseBudget,
  type LangCode,
  type LedgerTransaction,
  type SaleMemo,
  type StaffPayroll,
  type StockAdjustment,
} from '../types';
import { exportCsvFile, formatBdt } from '../utils/format';
import { formatUserError } from '../utils/friendlyError';

interface ProfitLossBudgetPanelProps {
  lang: LangCode;
  orgId: string;
  uid: string;
  sales: SaleMemo[];
  ledgerEntries: LedgerTransaction[];
  payrolls: StaffPayroll[];
  stockAdjustments: StockAdjustment[];
  branches: Branch[];
  expenseBudgets: ExpenseBudget[];
  onRefresh: () => Promise<void>;
}

export function ProfitLossBudgetPanel({
  lang,
  orgId,
  uid,
  sales,
  ledgerEntries,
  payrolls,
  stockAdjustments,
  branches,
  expenseBudgets,
  onRefresh,
}: ProfitLossBudgetPanelProps) {
  const L = makeL(lang);
  const [selectedMonth, setSelectedMonth] = useState(() => new Date().toISOString().slice(0, 7));

  const currentBudget = useMemo(
    () => expenseBudgets.find((b) => b.month === selectedMonth) || null,
    [expenseBudgets, selectedMonth]
  );

  const [totalBudgetInput, setTotalBudgetInput] = useState(0);
  const [categoryLimitsInput, setCategoryLimitsInput] = useState<Record<string, number>>({});
  const [budgetNote, setBudgetNote] = useState('');
  const [savingBudget, setSavingBudget] = useState(false);
  const [budgetMsg, setBudgetMsg] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);

  useEffect(() => {
    setTotalBudgetInput(currentBudget?.totalBudgetBdt || 0);
    setCategoryLimitsInput(currentBudget?.categoryLimits || {});
    setBudgetNote(currentBudget?.notes || '');
    setBudgetMsg(null);
  }, [currentBudget, selectedMonth]);

  const monthSales = useMemo(
    () =>
      sales.filter((s) => {
        if (s.paymentStatus === 'returned') return false;
        const ms = tsMillis(s.createdAt);
        return ms > 0 && new Date(ms).toISOString().slice(0, 7) === selectedMonth;
      }),
    [sales, selectedMonth]
  );

  const monthExpenses = useMemo(
    () =>
      ledgerEntries.filter((l) => {
        if (l.entryType !== 'expense') return false;
        const ms = tsMillis(l.createdAt);
        return ms > 0 && new Date(ms).toISOString().slice(0, 7) === selectedMonth;
      }),
    [ledgerEntries, selectedMonth]
  );

  const monthPayrolls = useMemo(
    () =>
      payrolls.filter((p) => {
        if (p.monthLabel === selectedMonth) return true;
        const ms = tsMillis(p.createdAt);
        return ms > 0 && new Date(ms).toISOString().slice(0, 7) === selectedMonth;
      }),
    [payrolls, selectedMonth]
  );

  const monthDamageLoss = useMemo(
    () =>
      stockAdjustments
        .filter((a) => {
          const ms = tsMillis(a.createdAt);
          return (
            ms > 0 &&
            new Date(ms).toISOString().slice(0, 7) === selectedMonth &&
            a.varianceValueBdt < 0
          );
        })
        .reduce((sum, a) => sum + Math.abs(a.varianceValueBdt), 0),
    [stockAdjustments, selectedMonth]
  );

  const pnl = useMemo(() => {
    const grossSales = monthSales.reduce((s, m) => s + (m.subtotal || 0), 0);
    const discounts = monthSales.reduce(
      (s, m) => s + (m.discount || 0) + (m.loyaltyDiscountAmount || 0),
      0
    );
    const courierCharged = monthSales.reduce((s, m) => s + (m.courierCharge || 0), 0);
    const vatCollected = monthSales.reduce((s, m) => s + (m.vatAmount || 0), 0);
    const netRevenue = grossSales - discounts + courierCharged;
    const cogs = monthSales.reduce((s, m) => s + (m.totalLandedCost || 0), 0);
    const grossProfit = netRevenue - cogs;
    const operatingExpenses = monthExpenses.reduce((s, l) => s + (l.amount || 0), 0);
    const payrollTotal = monthPayrolls.reduce((s, p) => s + (p.amount || 0), 0);
    const totalOutflow = operatingExpenses + payrollTotal + monthDamageLoss;
    const netProfit = grossProfit - totalOutflow;
    const grossMarginPct = netRevenue > 0 ? ((grossProfit / netRevenue) * 100).toFixed(1) : '0.0';
    const netMarginPct = netRevenue > 0 ? ((netProfit / netRevenue) * 100).toFixed(1) : '0.0';
    return {
      grossSales,
      discounts,
      courierCharged,
      vatCollected,
      netRevenue,
      cogs,
      grossProfit,
      operatingExpenses,
      payrollTotal,
      damageLoss: monthDamageLoss,
      totalOutflow,
      netProfit,
      grossMarginPct,
      netMarginPct,
    };
  }, [monthSales, monthExpenses, monthPayrolls, monthDamageLoss]);

  // Branch-wise P&L comparison
  const branchPnlRows = useMemo(() => {
    const map = new Map<
      string,
      { name: string; count: number; revenue: number; discount: number; cogs: number }
    >();
    for (const b of branches) {
      map.set(b.id, { name: b.name, count: 0, revenue: 0, discount: 0, cogs: 0 });
    }
    for (const s of monthSales) {
      const key = s.branchId || 'main';
      const fallbackName =
        s.branchName || (branches.find((b) => b.isDefault)?.name || 'Main Store');
      const entry = map.get(key) || {
        name: fallbackName,
        count: 0,
        revenue: 0,
        discount: 0,
        cogs: 0,
      };
      const disc = (s.discount || 0) + (s.loyaltyDiscountAmount || 0);
      entry.count += 1;
      entry.revenue += (s.subtotal || 0) - disc + (s.courierCharge || 0);
      entry.discount += disc;
      entry.cogs += s.totalLandedCost || 0;
      map.set(key, entry);
    }
    const rows = Array.from(map.entries())
      .map(([id, v]) => {
        const grossProfit = v.revenue - v.cogs;
        const marginPct = v.revenue > 0 ? ((grossProfit / v.revenue) * 100).toFixed(1) : '0.0';
        const sharePct =
          pnl.netRevenue > 0 ? Math.round((v.revenue / pnl.netRevenue) * 100) : 0;
        return { id, ...v, grossProfit, marginPct, sharePct };
      })
      .filter((r) => r.count > 0 || branches.some((b) => b.id === r.id))
      .sort((a, b) => b.revenue - a.revenue);
    return rows;
  }, [branches, monthSales, pnl.netRevenue]);

  const expenseByCategory = useMemo(() => {
    const map = new Map<string, number>();
    for (const c of EXPENSE_CATEGORIES) map.set(c, 0);
    for (const e of monthExpenses) {
      const cat = e.category || 'Other Expense';
      map.set(cat, (map.get(cat) || 0) + (e.amount || 0));
    }
    return Array.from(map.entries()).map(([category, actual]) => {
      const limit = Number(categoryLimitsInput[category] || currentBudget?.categoryLimits?.[category] || 0);
      const pct = limit > 0 ? Math.round((actual / limit) * 100) : 0;
      return { category, actual, limit, pct, over: limit > 0 && actual > limit };
    });
  }, [monthExpenses, categoryLimitsInput, currentBudget]);

  const totalBudgetUsedPct =
    totalBudgetInput > 0 ? Math.round((pnl.operatingExpenses / totalBudgetInput) * 100) : 0;
  const isOverTotalBudget = totalBudgetInput > 0 && pnl.operatingExpenses > totalBudgetInput;

  const handleSaveBudget = async (e: React.FormEvent) => {
    e.preventDefault();
    setSavingBudget(true);
    setBudgetMsg(null);
    try {
      await upsertExpenseBudget({
        orgId,
        month: selectedMonth,
        totalBudgetBdt: totalBudgetInput,
        categoryLimits: categoryLimitsInput,
        notes: budgetNote,
        updatedBy: uid,
      });
      await onRefresh();
      setBudgetMsg({
        type: 'ok',
        text: L(
          `${selectedMonth} মাসের খরচের বাজেট সেভ হয়েছে!`,
          `Expense budget saved for ${selectedMonth}!`,
          `${selectedMonth} का बजट सेव हो गया!`,
          `${selectedMonth} کا بجٹ محفوظ ہو گیا!`
        ),
      });
    } catch (err) {
      setBudgetMsg({ type: 'err', text: formatUserError(err, lang) });
    } finally {
      setSavingBudget(false);
    }
  };

  const handleExportExcel = () => {
    const headers = ['Section', 'Item / Branch', 'Amount / Value', 'Budget / Margin'];
    const rows: Array<Array<string | number>> = [
      ['P&L Summary', 'Gross Sales', pnl.grossSales, ''],
      ['P&L Summary', 'Discounts & Loyalty', -pnl.discounts, ''],
      ['P&L Summary', 'Courier Charged', pnl.courierCharged, ''],
      ['P&L Summary', 'Net Revenue', pnl.netRevenue, ''],
      ['P&L Summary', 'Cost of Goods Sold (COGS)', -pnl.cogs, ''],
      ['P&L Summary', 'Gross Profit', pnl.grossProfit, `${pnl.grossMarginPct}%`],
      ['P&L Summary', 'Operating Expenses', -pnl.operatingExpenses, totalBudgetInput || ''],
      ['P&L Summary', 'Staff Payroll & Commission', -pnl.payrollTotal, ''],
      ['P&L Summary', 'Stock Damage / Loss', -pnl.damageLoss, ''],
      ['P&L Summary', 'Net Profit / (Loss)', pnl.netProfit, `${pnl.netMarginPct}%`],
      ...branchPnlRows.map((b) => [
        'Branch P&L',
        `${b.name} (${b.count} memos)`,
        b.grossProfit,
        `Sales ${b.revenue} | Margin ${b.marginPct}%`,
      ]),
      ...expenseByCategory.map((c) => [
        'Expense vs Budget',
        c.category,
        c.actual,
        c.limit > 0 ? `Budget ${c.limit} (${c.pct}%)` : 'No Limit',
      ]),
    ];
    exportCsvFile(`hishabdesk_pnl_budget_${selectedMonth}.csv`, headers, rows);
  };

  return (
    <div className="space-y-4">
      {/* Header Controls */}
      <div className="no-print bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-4 flex flex-wrap items-center justify-between gap-3 text-xs">
        <div className="flex flex-wrap items-center gap-3">
          <div>
            <label className="block text-[11px] text-slate-500 mb-1">
              {L('রিপোর্ট মাস', 'Statement Month', 'रिपोर्ट माह', 'رپورٹ کا مہینہ')}
            </label>
            <input
              type="month"
              value={selectedMonth}
              onChange={(e) => setSelectedMonth(e.target.value)}
              className="px-3 py-1.5 font-mono rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950"
            />
          </div>
          {isOverTotalBudget && (
            <div className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-rose-50 dark:bg-rose-950/40 border border-rose-200 dark:border-rose-900 text-rose-700 dark:text-rose-300 font-semibold">
              <AlertTriangle className="w-3.5 h-3.5" />
              {L('মাসিক খরচের বাজেট অতিক্রম করেছে!', 'Monthly expense budget exceeded!', 'मासिक बजट पार!', 'ماہانہ بجٹ تجاوز کر گیا!')}
            </div>
          )}
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={handleExportExcel}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg border border-slate-200 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800 font-semibold"
          >
            <Download className="w-3.5 h-3.5" />
            Excel / CSV
          </button>
          <button
            type="button"
            onClick={() => window.print()}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-blue-600 hover:bg-blue-700 text-white font-semibold"
          >
            <Printer className="w-3.5 h-3.5" />
            {L('PDF / প্রিন্ট', 'Print / PDF', 'PDF / प्रिंट', 'PDF / پرنٹ')}
          </button>
        </div>
      </div>

      {/* KPI Summary Strip */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-4">
          <div className="text-xs text-slate-500">{L('নিট বিক্রি (Revenue)', 'Net Revenue', 'शुद्ध राजस्व', 'خالص آمدنی')}</div>
          <div className="text-xl font-bold font-mono tabular-nums text-slate-900 dark:text-white mt-1">
            {formatBdt(pnl.netRevenue)}
          </div>
          <div className="text-[11px] text-slate-500 mt-0.5">{monthSales.length} invoices</div>
        </div>
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-4">
          <div className="text-xs text-slate-500">{L('মোট লাভ (Gross Profit)', 'Gross Profit', 'सकल लाभ', 'مجموعی منافع')}</div>
          <div className="text-xl font-bold font-mono tabular-nums text-blue-600 dark:text-blue-400 mt-1">
            {formatBdt(pnl.grossProfit)}
          </div>
          <div className="text-[11px] font-mono text-slate-500 mt-0.5">Margin {pnl.grossMarginPct}%</div>
        </div>
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-4">
          <div className="text-xs text-slate-500">{L('মোট খরচ ও বেতন', 'Expenses & Payroll', 'खर्च और वेतन', 'اخراجات اور تنخواہ')}</div>
          <div className="text-xl font-bold font-mono tabular-nums text-amber-600 dark:text-amber-400 mt-1">
            {formatBdt(pnl.totalOutflow)}
          </div>
          <div className="text-[11px] font-mono text-slate-500 mt-0.5">
            {totalBudgetInput > 0 ? `${totalBudgetUsedPct}% of budget` : `${monthExpenses.length} expense entries`}
          </div>
        </div>
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-4">
          <div className="text-xs text-slate-500 flex items-center gap-1">
            {pnl.netProfit >= 0 ? (
              <TrendingUp className="w-3.5 h-3.5 text-emerald-600" />
            ) : (
              <TrendingDown className="w-3.5 h-3.5 text-rose-600" />
            )}
            {L('নিট লাভ / (ক্ষতি)', 'Net Profit / (Loss)', 'शुद्ध लाभ / हानि', 'خالص منافع / نقصان')}
          </div>
          <div
            className={`text-xl font-bold font-mono tabular-nums mt-1 ${
              pnl.netProfit >= 0
                ? 'text-emerald-600 dark:text-emerald-400'
                : 'text-rose-600 dark:text-rose-400'
            }`}
          >
            {formatBdt(pnl.netProfit)}
          </div>
          <div className="text-[11px] font-mono text-slate-500 mt-0.5">Net Margin {pnl.netMarginPct}%</div>
        </div>
      </div>

      {/* Profit & Loss Statement + Branch Comparison */}
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-4 items-start">
        <div className="xl:col-span-5 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden">
          <div className="px-4 py-3 border-b border-slate-200 dark:border-slate-800 font-bold text-sm flex items-center gap-2">
            <PieChart className="w-4 h-4 text-blue-600" />
            <span>{L(`পূর্ণ লাভ-ক্ষতি বিবরণী (${selectedMonth})`, `Profit & Loss Statement (${selectedMonth})`, `लाभ-हानि विवरण (${selectedMonth})`, `نفع و نقصان بیان (${selectedMonth})`)}</span>
          </div>
          <div className="divide-y divide-slate-100 dark:divide-slate-800 text-xs">
            <div className="px-4 py-2.5 flex justify-between">
              <span className="text-slate-600 dark:text-slate-400">Gross Sales</span>
              <span className="font-mono font-semibold">{formatBdt(pnl.grossSales)}</span>
            </div>
            <div className="px-4 py-2.5 flex justify-between">
              <span className="text-slate-600 dark:text-slate-400">Less: Discounts &amp; Loyalty</span>
              <span className="font-mono text-rose-600">- {formatBdt(pnl.discounts)}</span>
            </div>
            <div className="px-4 py-2.5 flex justify-between">
              <span className="text-slate-600 dark:text-slate-400">Add: Courier Charges Billed</span>
              <span className="font-mono">{formatBdt(pnl.courierCharged)}</span>
            </div>
            <div className="px-4 py-2.5 flex justify-between bg-slate-50 dark:bg-slate-950/60 font-bold">
              <span>Net Revenue</span>
              <span className="font-mono">{formatBdt(pnl.netRevenue)}</span>
            </div>
            <div className="px-4 py-2.5 flex justify-between">
              <span className="text-slate-600 dark:text-slate-400">Less: Cost of Goods Sold (COGS)</span>
              <span className="font-mono text-rose-600">- {formatBdt(pnl.cogs)}</span>
            </div>
            <div className="px-4 py-2.5 flex justify-between bg-blue-50/60 dark:bg-blue-950/30 font-bold text-blue-700 dark:text-blue-300">
              <span>Gross Profit ({pnl.grossMarginPct}%)</span>
              <span className="font-mono">{formatBdt(pnl.grossProfit)}</span>
            </div>
            <div className="px-4 py-2.5 flex justify-between">
              <span className="text-slate-600 dark:text-slate-400">Less: Operating Expenses</span>
              <span className="font-mono text-rose-600">- {formatBdt(pnl.operatingExpenses)}</span>
            </div>
            <div className="px-4 py-2.5 flex justify-between">
              <span className="text-slate-600 dark:text-slate-400">Less: Staff Payroll &amp; Commission</span>
              <span className="font-mono text-rose-600">- {formatBdt(pnl.payrollTotal)}</span>
            </div>
            <div className="px-4 py-2.5 flex justify-between">
              <span className="text-slate-600 dark:text-slate-400">Less: Stock Damage / Write-off</span>
              <span className="font-mono text-rose-600">- {formatBdt(pnl.damageLoss)}</span>
            </div>
            <div
              className={`px-4 py-3 flex justify-between font-bold text-sm ${
                pnl.netProfit >= 0
                  ? 'bg-emerald-50 dark:bg-emerald-950/30 text-emerald-700 dark:text-emerald-300'
                  : 'bg-rose-50 dark:bg-rose-950/30 text-rose-700 dark:text-rose-300'
              }`}
            >
              <span>Net Profit / (Loss)</span>
              <span className="font-mono">{formatBdt(pnl.netProfit)}</span>
            </div>
          </div>
        </div>

        {/* Branch-wise P&L Comparison */}
        <div className="xl:col-span-7 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden">
          <div className="px-4 py-3 border-b border-slate-200 dark:border-slate-800 font-bold text-sm flex items-center gap-2">
            <Building2 className="w-4 h-4 text-emerald-600" />
            <span>
              {L(
                `ব্রাঞ্চ-ভিত্তিক লাভ-ক্ষতির তুলনা (${selectedMonth})`,
                `Branch-wise P&L Comparison (${selectedMonth})`,
                `शाखा-वार लाभ-हानि तुलना (${selectedMonth})`,
                `برانچ کے لحاظ سے نفع و نقصان (${selectedMonth})`
              )}
            </span>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-xs">
              <thead className="bg-slate-50 dark:bg-slate-950/60 text-slate-500 border-b border-slate-200 dark:border-slate-800">
                <tr>
                  <th className="px-4 py-2.5 text-left font-medium">Branch</th>
                  <th className="px-4 py-2.5 text-right font-medium">Memos</th>
                  <th className="px-4 py-2.5 text-right font-medium">Net Revenue</th>
                  <th className="px-4 py-2.5 text-right font-medium">COGS</th>
                  <th className="px-4 py-2.5 text-right font-medium">Gross Profit</th>
                  <th className="px-4 py-2.5 text-right font-medium">Margin / Share</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                {branchPnlRows.map((b) => (
                  <tr key={b.id} className="hover:bg-slate-50/70 dark:hover:bg-slate-800/40">
                    <td className="px-4 py-3 font-semibold text-slate-900 dark:text-white">
                      {b.name}
                    </td>
                    <td className="px-4 py-3 text-right font-mono">{b.count}</td>
                    <td className="px-4 py-3 text-right font-mono font-semibold">
                      {formatBdt(b.revenue)}
                    </td>
                    <td className="px-4 py-3 text-right font-mono text-slate-600 dark:text-slate-400">
                      {formatBdt(b.cogs)}
                    </td>
                    <td
                      className={`px-4 py-3 text-right font-mono font-bold ${
                        b.grossProfit >= 0 ? 'text-emerald-600 dark:text-emerald-400' : 'text-rose-600'
                      }`}
                    >
                      {formatBdt(b.grossProfit)}
                    </td>
                    <td className="px-4 py-3 text-right font-mono text-[11px] text-slate-500">
                      {b.marginPct}% · {b.sharePct}% share
                    </td>
                  </tr>
                ))}
                {branchPnlRows.length === 0 && (
                  <tr>
                    <td colSpan={6} className="px-4 py-8 text-center text-slate-500">
                      {L('এই মাসে কোনো বিক্রির তথ্য নেই।', 'No branch sales recorded in this month.', 'इस महीने कोई बिक्री नहीं।', 'اس مہینے کوئی فروخت نہیں۔')}
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        </div>
      </div>

      {/* Expense Budget Setup & Progress Tracker */}
      <form
        onSubmit={handleSaveBudget}
        className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5 space-y-4 text-xs"
      >
        <div className="flex flex-wrap items-center justify-between gap-3 pb-3 border-b border-slate-200 dark:border-slate-800">
          <div>
            <h4 className="text-sm font-bold text-slate-900 dark:text-white">
              {L(
                `মাসিক খরচের বাজেট ও সীমা (${selectedMonth})`,
                `Monthly Expense Budget Limits (${selectedMonth})`,
                `मासिक खर्च बजट सीमा (${selectedMonth})`,
                `ماہانہ اخراجات کی بجٹ حد (${selectedMonth})`
              )}
            </h4>
            <p className="text-xs text-slate-500 mt-0.5">
              {L(
                'প্রতিটি খাতের সর্বোচ্চ খরচের সীমা সেট করুন; সীমা ছাড়ালে সাথে সাথে সতর্কবার্তা দেখাবে।',
                'Set monthly spending limits per category to track actual expenses and spot overruns.',
                'प्रत्येक श्रेणी की मासिक खर्च सीमा तय करें।',
                'ہر زمرے کی ماہانہ خرچ کی حد مقرر کریں۔'
              )}
            </p>
          </div>
          <div className="flex items-center gap-2">
            <label className="text-[11px] text-slate-500 whitespace-nowrap">
              {L('মোট বাজেট সীমা:', 'Total Monthly Limit:', 'कुल मासिक सीमा:', 'کل ماہانہ حد:')}
            </label>
            <input
              type="number"
              min={0}
              value={totalBudgetInput}
              onChange={(e) => setTotalBudgetInput(Math.max(0, Number(e.target.value) || 0))}
              className="w-32 px-3 py-1.5 font-mono font-bold rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950"
            />
          </div>
        </div>

        {totalBudgetInput > 0 && (
          <div className="space-y-1">
            <div className="flex justify-between font-mono text-[11px]">
              <span>
                Actual {formatBdt(pnl.operatingExpenses)} / Budget {formatBdt(totalBudgetInput)}
              </span>
              <span className={isOverTotalBudget ? 'text-rose-600 font-bold' : 'text-emerald-600 font-semibold'}>
                {totalBudgetUsedPct}%
              </span>
            </div>
            <div className="w-full h-2 rounded-full bg-slate-200 dark:bg-slate-800 overflow-hidden">
              <div
                className={`h-full rounded-full transition-all ${
                  isOverTotalBudget ? 'bg-rose-500' : totalBudgetUsedPct >= 80 ? 'bg-amber-500' : 'bg-emerald-500'
                }`}
                style={{ width: `${Math.min(100, totalBudgetUsedPct)}%` }}
              />
            </div>
          </div>
        )}

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
          {expenseByCategory.map((row) => (
            <div
              key={row.category}
              className={`p-3 rounded-lg border space-y-2 ${
                row.over
                  ? 'bg-rose-50/70 dark:bg-rose-950/25 border-rose-300 dark:border-rose-800'
                  : 'bg-slate-50/70 dark:bg-slate-950/50 border-slate-200 dark:border-slate-800'
              }`}
            >
              <div className="font-semibold text-slate-900 dark:text-white truncate">
                {row.category}
              </div>
              <div className="flex items-center justify-between text-[11px] font-mono">
                <span className={row.over ? 'text-rose-600 font-bold' : 'text-slate-600 dark:text-slate-400'}>
                  Spent: {formatBdt(row.actual)}
                </span>
                {row.limit > 0 && <span>{row.pct}%</span>}
              </div>
              {row.limit > 0 && (
                <div className="w-full h-1.5 rounded-full bg-slate-200 dark:bg-slate-800 overflow-hidden">
                  <div
                    className={`h-full rounded-full ${
                      row.over ? 'bg-rose-500' : row.pct >= 80 ? 'bg-amber-500' : 'bg-blue-500'
                    }`}
                    style={{ width: `${Math.min(100, row.pct)}%` }}
                  />
                </div>
              )}
              <input
                type="number"
                min={0}
                value={categoryLimitsInput[row.category] ?? ''}
                onChange={(e) => {
                  const val = Math.max(0, Number(e.target.value) || 0);
                  setCategoryLimitsInput((prev) => ({ ...prev, [row.category]: val }));
                }}
                placeholder={L('সীমা দিন...', 'Set limit...', 'सीमा...', 'حد مقرر کریں...')}
                className="w-full px-2.5 py-1.5 font-mono rounded border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-[11px]"
              />
            </div>
          ))}
        </div>

        {budgetMsg && (
          <div
            className={`p-3 rounded-lg border text-xs ${
              budgetMsg.type === 'ok'
                ? 'bg-emerald-50 dark:bg-emerald-950/30 border-emerald-200 dark:border-emerald-900 text-emerald-800 dark:text-emerald-200'
                : 'bg-rose-50 dark:bg-rose-950/30 border-rose-200 dark:border-rose-900 text-rose-800 dark:text-rose-200'
            }`}
          >
            {budgetMsg.text}
          </div>
        )}

        <div className="no-print flex justify-end">
          <button
            type="submit"
            disabled={savingBudget}
            className="inline-flex items-center gap-1.5 px-5 py-2.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white font-semibold disabled:opacity-50"
          >
            <Save className="w-4 h-4" />
            {savingBudget
              ? L('সেভ হচ্ছে...', 'Saving...', 'सेव...', 'محفوظ...')
              : L('বাজেট সেভ করুন', 'Save Monthly Budget', 'बजट सेव करें', 'بجٹ محفوظ کریں')}
          </button>
        </div>
      </form>
    </div>
  );
}
