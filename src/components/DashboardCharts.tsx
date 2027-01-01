import { BarChart3, PieChart, TrendingUp, Wallet } from 'lucide-react';
import { useMemo, useState } from 'react';
import { makeL } from '../i18n';
import { tsMillis } from '../services/erpService';
import type {
  Dealer,
  LangCode,
  LedgerTransaction,
  Product,
  SaleMemo,
} from '../types';
import { formatBdt } from '../utils/format';

interface DashboardChartsProps {
  lang: LangCode;
  isAdminView: boolean;
  products: Product[];
  dealers: Dealer[];
  sales: SaleMemo[];
  ledgerEntries: LedgerTransaction[];
}

interface DayBucket {
  dateKey: string;
  label: string;
  sales: number;
  profit: number;
  expense: number;
  memoCount: number;
}

interface DonutSlice {
  label: string;
  value: number;
  color: string;
}

const SLICE_COLORS = [
  '#2563eb', // blue-600
  '#10b981', // emerald-500
  '#f59e0b', // amber-500
  '#8b5cf6', // violet-500
  '#06b6d4', // cyan-500
  '#f43f5e', // rose-500
  '#64748b', // slate-500
];

function getSaleNet(s: SaleMemo): number {
  return Math.max(
    0,
    (s.subtotal || 0) -
      (s.discount || 0) +
      (s.courierCharge || 0) +
      (s.vatAmount || 0) -
      (s.loyaltyDiscountAmount || 0)
  );
}

function getSaleGrossProfit(s: SaleMemo): number {
  const netProduct = Math.max(
    0,
    (s.subtotal || 0) - (s.discount || 0) - (s.loyaltyDiscountAmount || 0)
  );
  const cost =
    s.totalLandedCost && s.totalLandedCost > 0
      ? s.totalLandedCost
      : (s.items || []).reduce((sum, it) => sum + (it.landedCost || 0) * (it.qty || 0), 0);
  return netProduct - cost;
}

function dateKeyLocal(ms: number): string {
  const d = new Date(ms);
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

function shortDayLabel(d: Date, rangeDays: number): string {
  if (rangeDays <= 7) {
    return d.toLocaleDateString('en-GB', { weekday: 'short', day: 'numeric' });
  }
  return d.toLocaleDateString('en-GB', { day: '2-digit', month: 'short' });
}

function compactAmount(val: number): string {
  const abs = Math.abs(val);
  const sign = val < 0 ? '-' : '';
  if (abs >= 10000000) return `${sign}${(abs / 10000000).toFixed(1)}Cr`;
  if (abs >= 100000) return `${sign}${(abs / 100000).toFixed(1)}L`;
  if (abs >= 1000) return `${sign}${(abs / 1000).toFixed(abs >= 10000 ? 0 : 1)}k`;
  return `${sign}${Math.round(abs)}`;
}

function DonutChartSvg({
  slices,
  centerTitle,
  centerValue,
  emptyLabel,
}: {
  slices: DonutSlice[];
  centerTitle: string;
  centerValue: string;
  emptyLabel: string;
}) {
  const [hoverIdx, setHoverIdx] = useState<number | null>(null);
  const total = slices.reduce((s, sl) => s + Math.max(0, sl.value), 0);

  const radius = 58;
  const strokeWidth = 22;
  const circumference = 2 * Math.PI * radius;

  if (total <= 0) {
    return (
      <div className="relative flex items-center justify-center w-[156px] h-[156px] mx-auto shrink-0">
        <svg viewBox="0 0 160 160" className="w-full h-full">
          <circle
            cx="80"
            cy="80"
            r={radius}
            fill="none"
            stroke="currentColor"
            className="text-slate-200 dark:text-slate-800"
            strokeWidth={strokeWidth}
          />
        </svg>
        <div className="absolute inset-0 flex flex-col items-center justify-center text-center px-4">
          <span className="text-[11px] font-medium text-slate-400 dark:text-slate-500">
            {emptyLabel}
          </span>
        </div>
      </div>
    );
  }

  let runningOffset = 0;
  const activeSlice = hoverIdx !== null ? slices[hoverIdx] : null;
  const activePct = activeSlice ? Math.round((activeSlice.value / total) * 100) : 0;

  return (
    <div className="relative flex items-center justify-center w-[156px] h-[156px] mx-auto shrink-0">
      <svg viewBox="0 0 160 160" className="w-full h-full -rotate-90">
        <circle
          cx="80"
          cy="80"
          r={radius}
          fill="none"
          stroke="currentColor"
          className="text-slate-100 dark:text-slate-800/80"
          strokeWidth={strokeWidth}
        />
        {slices.map((sl, idx) => {
          const val = Math.max(0, sl.value);
          if (val <= 0) return null;
          const fraction = val / total;
          const dashLen = Math.max(1.5, fraction * circumference);
          const dashOffset = -runningOffset;
          runningOffset += fraction * circumference;
          const isHovered = hoverIdx === idx;
          return (
            <circle
              key={`${sl.label}-${idx}`}
              cx="80"
              cy="80"
              r={radius}
              fill="none"
              stroke={sl.color}
              strokeWidth={isHovered ? strokeWidth + 4 : strokeWidth}
              strokeDasharray={`${dashLen} ${circumference}`}
              strokeDashoffset={dashOffset}
              className="transition-all duration-200 cursor-pointer"
              onMouseEnter={() => setHoverIdx(idx)}
              onMouseLeave={() => setHoverIdx(null)}
              onClick={() => setHoverIdx((cur) => (cur === idx ? null : idx))}
            />
          );
        })}
      </svg>
      <div className="absolute inset-0 flex flex-col items-center justify-center text-center pointer-events-none px-5">
        <span className="text-[10px] font-medium text-slate-500 dark:text-slate-400 truncate max-w-[92px]">
          {activeSlice ? `${activeSlice.label} (${activePct}%)` : centerTitle}
        </span>
        <span className="text-xs sm:text-sm font-bold font-mono tabular-nums text-slate-900 dark:text-white truncate max-w-[96px]">
          {activeSlice ? formatBdt(activeSlice.value) : centerValue}
        </span>
      </div>
    </div>
  );
}

export function DashboardCharts({
  lang,
  isAdminView,
  products,
  dealers,
  sales,
  ledgerEntries,
}: DashboardChartsProps) {
  const L = makeL(lang);
  const [rangeDays, setRangeDays] = useState<7 | 14 | 30>(7);
  const [donutMode, setDonutMode] = useState<'payment' | 'stock' | 'channel'>('payment');
  const [hoverDayIdx, setHoverDayIdx] = useState<number | null>(null);

  const activeSales = useMemo(
    () => sales.filter((s) => s.paymentStatus !== 'returned'),
    [sales]
  );

  // Build rolling day buckets (7 / 14 / 30 days)
  const dailyData = useMemo<DayBucket[]>(() => {
    const today = new Date();
    today.setHours(0, 0, 0, 0);
    const map = new Map<string, DayBucket>();
    const ordered: DayBucket[] = [];

    for (let i = rangeDays - 1; i >= 0; i--) {
      const d = new Date(today);
      d.setDate(today.getDate() - i);
      const key = dateKeyLocal(d.getTime());
      const bucket: DayBucket = {
        dateKey: key,
        label: shortDayLabel(d, rangeDays),
        sales: 0,
        profit: 0,
        expense: 0,
        memoCount: 0,
      };
      map.set(key, bucket);
      ordered.push(bucket);
    }

    for (const s of activeSales) {
      const ms = tsMillis(s.createdAt);
      if (!ms) continue;
      const b = map.get(dateKeyLocal(ms));
      if (!b) continue;
      b.sales += getSaleNet(s);
      b.profit += getSaleGrossProfit(s);
      b.memoCount += 1;
    }

    for (const entry of ledgerEntries) {
      if (entry.entryType !== 'expense') continue;
      const ms = tsMillis(entry.createdAt);
      if (!ms) continue;
      const b = map.get(dateKeyLocal(ms));
      if (!b) continue;
      b.expense += entry.amount || 0;
    }

    return ordered;
  }, [activeSales, ledgerEntries, rangeDays]);

  const periodTotals = useMemo(() => {
    const totalSales = dailyData.reduce((sum, d) => sum + d.sales, 0);
    const totalProfit = dailyData.reduce((sum, d) => sum + d.profit, 0);
    const totalExpense = dailyData.reduce((sum, d) => sum + d.expense, 0);
    const netProfit = totalProfit - totalExpense;
    const totalMemos = dailyData.reduce((sum, d) => sum + d.memoCount, 0);
    const marginPct = totalSales > 0 ? Math.round((netProfit / totalSales) * 100) : 0;
    return { totalSales, totalProfit, totalExpense, netProfit, totalMemos, marginPct };
  }, [dailyData]);

  // All-time summary for Financial Health & Donut fallback
  const summary = useMemo(() => {
    const allRevenue = activeSales.reduce((sum, s) => sum + getSaleNet(s), 0);
    const allGrossProfit = activeSales.reduce((sum, s) => sum + getSaleGrossProfit(s), 0);
    const allExpense = ledgerEntries
      .filter((e) => e.entryType === 'expense')
      .reduce((sum, e) => sum + (e.amount || 0), 0);
    const allNetProfit = allGrossProfit - allExpense;
    const allPaidOnSales = activeSales.reduce((sum, s) => sum + Math.max(0, s.paidAmount || 0), 0);
    const allDue = dealers.reduce((sum, d) => sum + Math.max(0, d.currentDue || 0), 0);
    const allCollectedPool = allPaidOnSales + allDue;
    const collectionPct =
      allCollectedPool > 0 ? Math.min(100, Math.round((allPaidOnSales / allCollectedPool) * 100)) : 0;
    const allCost = Math.max(0, allRevenue - allGrossProfit);
    const marginPct = allRevenue > 0 ? Math.round((allNetProfit / allRevenue) * 100) : 0;
    return {
      allRevenue,
      allCost,
      allGrossProfit,
      allExpense,
      allNetProfit,
      allPaidOnSales,
      allDue,
      collectionPct,
      marginPct,
    };
  }, [activeSales, ledgerEntries, dealers]);

  // Donut Slices
  const paymentSlices = useMemo<DonutSlice[]>(() => {
    const totals = new Map<string, number>();
    for (const s of activeSales) {
      const paid = Math.max(0, s.paidAmount || 0);
      if (paid > 0) {
        const key = s.paymentMethod || 'Cash';
        totals.set(key, (totals.get(key) || 0) + paid);
      }
      if ((s.dueAmount || 0) > 0) {
        totals.set(
          L('বাকি', 'Due', 'बकाया', 'بقایا'),
          (totals.get(L('বাকি', 'Due', 'बकाया', 'بقایا')) || 0) + Math.max(0, s.dueAmount || 0)
        );
      }
    }
    return Array.from(totals.entries())
      .sort((a, b) => b[1] - a[1])
      .slice(0, 6)
      .map(([label, value], i) => ({
        label,
        value,
        color: SLICE_COLORS[i % SLICE_COLORS.length],
      }));
  }, [activeSales, L]);

  const stockSlices = useMemo<DonutSlice[]>(() => {
    const totals = new Map<string, number>();
    for (const p of products) {
      const cat = (p.partType || p.brand || 'Other').trim();
      const val = Math.max(
        0,
        (p.stockQty || 0) * (isAdminView ? p.landedCostBdt || p.wholesalePrice : p.wholesalePrice)
      );
      if (val > 0) totals.set(cat, (totals.get(cat) || 0) + val);
    }
    return Array.from(totals.entries())
      .sort((a, b) => b[1] - a[1])
      .slice(0, 6)
      .map(([label, value], i) => ({
        label,
        value,
        color: SLICE_COLORS[i % SLICE_COLORS.length],
      }));
  }, [products, isAdminView]);

  const channelSlices = useMemo<DonutSlice[]>(() => {
    const wholesale = activeSales
      .filter((s) => s.saleType === 'wholesale')
      .reduce((sum, s) => sum + getSaleNet(s), 0);
    const retail = activeSales
      .filter((s) => s.saleType === 'retail')
      .reduce((sum, s) => sum + getSaleNet(s), 0);
    return [
      { label: L('পাইকারি', 'Wholesale', 'थोक', 'ہول سیل'), value: wholesale, color: '#2563eb' },
      { label: L('খুচরা', 'Retail', 'खुदरा', 'ریٹیل'), value: retail, color: '#10b981' },
    ].filter((s) => s.value > 0);
  }, [activeSales, L]);

  const activeDonutSlices =
    donutMode === 'payment'
      ? paymentSlices
      : donutMode === 'stock'
      ? stockSlices
      : channelSlices;
  const donutTotal = activeDonutSlices.reduce((s, sl) => s + sl.value, 0);

  // Chart scaling
  const maxBarValue = useMemo(() => {
    let m = 0;
    for (const d of dailyData) {
      m = Math.max(m, d.sales, isAdminView ? Math.max(0, d.profit) : 0, d.expense);
    }
    return m > 0 ? m * 1.15 : 1000;
  }, [dailyData, isAdminView]);

  const hoveredDay = hoverDayIdx !== null ? dailyData[hoverDayIdx] : null;
  const chartW = 560;
  const chartH = 190;
  const padL = 44;
  const padR = 12;
  const padT = 16;
  const padB = 30;
  const plotW = chartW - padL - padR;
  const plotH = chartH - padT - padB;
  const slotW = plotW / Math.max(1, dailyData.length);
  const showEveryNth = rangeDays === 30 ? 5 : rangeDays === 14 ? 2 : 1;

  // Build smooth SVG polyline for Sales trend
  const trendPoints = dailyData
    .map((d, i) => {
      const x = padL + i * slotW + slotW / 2;
      const y = padT + plotH - (d.sales / maxBarValue) * plotH;
      return `${x.toFixed(1)},${y.toFixed(1)}`;
    })
    .join(' ');

  const barRatio = rangeDays === 30 ? 0.28 : rangeDays === 14 ? 0.24 : 0.22;
  const barW = Math.max(3, Math.min(18, slotW * barRatio));

  return (
    <div className="grid grid-cols-1 xl:grid-cols-12 gap-4 sm:gap-5 min-w-0">
      {/* Left 8 cols: Sales / Profit / Expense Bar + Trend Chart */}
      <div className="xl:col-span-8 bg-white dark:bg-slate-900 border border-slate-200/90 dark:border-slate-800 rounded-xl p-4 sm:p-5 flex flex-col gap-3 min-w-0">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="min-w-0">
            <div className="flex items-center gap-2">
              <BarChart3 className="w-4 h-4 text-blue-600 dark:text-blue-400 shrink-0" />
              <h3 className="text-sm font-semibold text-slate-900 dark:text-white truncate">
                {isAdminView
                  ? L(
                      'বিক্রি, লাভ ও খরচের গ্রাফ',
                      'Sales, Profit & Expense Trend',
                      'बिक्री, लाभ और खर्च ग्राफ',
                      'فروخت، منافع اور اخراجات گراف'
                    )
                  : L(
                      'বিক্রি ও খরচের গ্রাফ',
                      'Sales & Expense Trend',
                      'बिक्री और खर्च ग्राफ',
                      'فروخت اور اخراجات گراف'
                    )}
              </h3>
            </div>
            <div className="mt-1 flex flex-wrap items-center gap-x-3 gap-y-1 text-[11px] font-mono tabular-nums text-slate-500 dark:text-slate-400">
              <span className="inline-flex items-center gap-1.5">
                <span className="w-2.5 h-2.5 rounded-xs bg-blue-600 inline-block" />
                {L('বিক্রি', 'Sales', 'बिक्री', 'فروخت')}:{' '}
                <strong className="text-slate-800 dark:text-slate-200">
                  {formatBdt(periodTotals.totalSales)}
                </strong>
              </span>
              {isAdminView && (
                <span className="inline-flex items-center gap-1.5">
                  <span className="w-2.5 h-2.5 rounded-xs bg-emerald-500 inline-block" />
                  {L('লাভ', 'Profit', 'लाभ', 'منافع')}:{' '}
                  <strong className="text-emerald-600 dark:text-emerald-400">
                    {formatBdt(periodTotals.totalProfit)}
                  </strong>
                </span>
              )}
              <span className="inline-flex items-center gap-1.5">
                <span className="w-2.5 h-2.5 rounded-xs bg-red-500 inline-block" />
                {L('খরচ', 'Expense', 'खर्च', 'اخراجات')}:{' '}
                <strong className="text-red-600 dark:text-red-400">
                  {formatBdt(periodTotals.totalExpense)}
                </strong>
              </span>
            </div>
          </div>

          <div className="inline-flex items-center p-0.5 rounded-lg bg-slate-100 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-[11px] font-semibold shrink-0">
            {([7, 14, 30] as const).map((days) => (
              <button
                key={days}
                type="button"
                onClick={() => {
                  setRangeDays(days);
                  setHoverDayIdx(null);
                }}
                className={`px-2.5 py-1 rounded-md transition-colors whitespace-nowrap ${
                  rangeDays === days
                    ? 'bg-white dark:bg-slate-900 text-blue-600 dark:text-blue-400 shadow-xs'
                    : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
                }`}
              >
                {days}D
              </button>
            ))}
          </div>
        </div>

        {/* Active / Hovered day readout */}
        <div className="min-h-[24px] flex flex-wrap items-center justify-between gap-2 px-3 py-1 rounded-lg bg-slate-50 dark:bg-slate-950/70 border border-slate-100 dark:border-slate-800 text-[11px]">
          {hoveredDay ? (
            <div className="flex flex-wrap items-center gap-x-3 gap-y-0.5 font-mono tabular-nums">
              <span className="font-sans font-semibold text-slate-800 dark:text-slate-100">
                {hoveredDay.label} ({hoveredDay.memoCount} memo)
              </span>
              <span className="text-blue-600 dark:text-blue-400">
                {L('বিক্রি', 'Sales', 'बिक्री', 'فروخت')}: {formatBdt(hoveredDay.sales)}
              </span>
              {isAdminView && (
                <span className="text-emerald-600 dark:text-emerald-400">
                  {L('লাভ', 'Profit', 'लाभ', 'منافع')}: {formatBdt(hoveredDay.profit)}
                </span>
              )}
              <span className="text-red-600 dark:text-red-400">
                {L('খরচ', 'Exp', 'खर्च', 'خرچ')}: {formatBdt(hoveredDay.expense)}
              </span>
            </div>
          ) : (
            <span className="text-slate-500 dark:text-slate-400">
              {periodTotals.totalMemos > 0 || periodTotals.totalExpense > 0
                ? L(
                    `গত ${rangeDays} দিনে মোট ${periodTotals.totalMemos}টি মেমো · বারের ওপর টাচ বা মাউস রাখলে দৈনিক হিসাব দেখাবে`,
                    `${periodTotals.totalMemos} memo(s) in last ${rangeDays} days · hover or tap any bar for daily details`,
                    `पिछले ${rangeDays} दिनों में ${periodTotals.totalMemos} मेमो · विवरण के लिए बार पर टैप/होवर करें`,
                    `پچھلے ${rangeDays} دنوں میں ${periodTotals.totalMemos} میمو · تفصیل کے لیے بار پر ٹیپ کریں`
                  )
                : L(
                    'নতুন বিক্রি বা খরচ যোগ করলেই এখানে প্রতিদিনের গ্রাফ অটো তৈরি হবে।',
                    'Add a sale or expense and your daily trend chart will fill in automatically.',
                    'बिक्री या खर्च जोड़ते ही यहाँ दैनिक ग्राफ अपने आप भर जाएगा।',
                    'فروخت یا خرچ شامل کرتے ہی یہاں روزانہ کا گراف خود بخود بن جائے گا۔'
                  )}
            </span>
          )}
          {isAdminView && periodTotals.totalSales > 0 && (
            <span
              className={`font-mono font-bold tabular-nums shrink-0 ${
                periodTotals.netProfit >= 0
                  ? 'text-emerald-600 dark:text-emerald-400'
                  : 'text-red-600 dark:text-red-400'
              }`}
            >
              {L('নিট মার্জিন', 'Net', 'नेट', 'خالص')}: {periodTotals.marginPct}%
            </span>
          )}
        </div>

        {/* SVG Bar + Line Chart */}
        <div className="w-full overflow-x-auto">
          <svg
            viewBox={`0 0 ${chartW} ${chartH}`}
            className="w-full min-w-[300px] h-[185px] sm:h-[210px] select-none"
            role="img"
            aria-label="Sales Profit and Expense Chart"
          >
            {/* Horizontal grid lines + Y axis labels */}
            {[0, 0.25, 0.5, 0.75, 1].map((pct) => {
              const y = padT + plotH - pct * plotH;
              const val = maxBarValue * pct;
              return (
                <g key={pct}>
                  <line
                    x1={padL}
                    x2={chartW - padR}
                    y1={y}
                    y2={y}
                    stroke="currentColor"
                    className="text-slate-200 dark:text-slate-800"
                    strokeDasharray={pct === 0 ? undefined : '3 3'}
                    strokeWidth="1"
                  />
                  <text
                    x={padL - 6}
                    y={y + 3}
                    textAnchor="end"
                    className="fill-slate-400 dark:fill-slate-500 text-[9px] font-mono"
                  >
                    {compactAmount(val)}
                  </text>
                </g>
              );
            })}

            {/* Daily grouped bars */}
            {dailyData.map((d, i) => {
              const centerX = padL + i * slotW + slotW / 2;
              const salesH = Math.max(0, (d.sales / maxBarValue) * plotH);
              const profitH = Math.max(0, (Math.max(0, d.profit) / maxBarValue) * plotH);
              const expH = Math.max(0, (d.expense / maxBarValue) * plotH);
              const barCount = isAdminView ? 3 : 2;
              const totalGroupW = barCount * barW + (barCount - 1) * 1.5;
              const startX = centerX - totalGroupW / 2;
              const isHovered = hoverDayIdx === i;

              return (
                <g
                  key={d.dateKey}
                  className="cursor-pointer"
                  onMouseEnter={() => setHoverDayIdx(i)}
                  onMouseLeave={() => setHoverDayIdx(null)}
                  onClick={() => setHoverDayIdx((cur) => (cur === i ? null : i))}
                >
                  {/* Hover column highlight */}
                  <rect
                    x={padL + i * slotW}
                    y={padT}
                    width={slotW}
                    height={plotH}
                    rx="4"
                    className={
                      isHovered
                        ? 'fill-slate-100/90 dark:fill-slate-800/60'
                        : 'fill-transparent'
                    }
                  />
                  {/* Sales bar */}
                  {salesH > 0 && (
                    <rect
                      x={startX}
                      y={padT + plotH - salesH}
                      width={barW}
                      height={Math.max(2, salesH)}
                      rx="2"
                      className="fill-blue-600 dark:fill-blue-500 transition-all duration-300"
                    />
                  )}
                  {/* Profit bar (admin view only) */}
                  {isAdminView && profitH > 0 && (
                    <rect
                      x={startX + barW + 1.5}
                      y={padT + plotH - profitH}
                      width={barW}
                      height={Math.max(2, profitH)}
                      rx="2"
                      className="fill-emerald-500 dark:fill-emerald-400 transition-all duration-300"
                    />
                  )}
                  {/* Expense bar */}
                  {expH > 0 && (
                    <rect
                      x={startX + (isAdminView ? 2 : 1) * (barW + 1.5)}
                      y={padT + plotH - expH}
                      width={barW}
                      height={Math.max(2, expH)}
                      rx="2"
                      className="fill-red-500 dark:fill-red-400 transition-all duration-300"
                    />
                  )}
                  {/* X-axis label */}
                  {(i % showEveryNth === 0 || i === dailyData.length - 1) && (
                    <text
                      x={centerX}
                      y={chartH - 10}
                      textAnchor="middle"
                      className="fill-slate-500 dark:fill-slate-400 text-[9px] font-medium"
                    >
                      {d.label}
                    </text>
                  )}
                </g>
              );
            })}

            {/* Subtle sales trend overlay line */}
            {periodTotals.totalSales > 0 && (
              <polyline
                fill="none"
                stroke="#2563eb"
                strokeWidth="1.5"
                strokeOpacity="0.45"
                strokeLinejoin="round"
                strokeLinecap="round"
                points={trendPoints}
                className="pointer-events-none"
              />
            )}
          </svg>
        </div>
      </div>

      {/* Right 4 cols: Circular Donut Graph + Financial Breakdown */}
      <div className="xl:col-span-4 bg-white dark:bg-slate-900 border border-slate-200/90 dark:border-slate-800 rounded-xl p-4 sm:p-5 flex flex-col gap-3 min-w-0">
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2 min-w-0">
            <PieChart className="w-4 h-4 text-emerald-600 dark:text-emerald-400 shrink-0" />
            <h3 className="text-sm font-semibold text-slate-900 dark:text-white truncate">
              {L('সার্কেল চার্ট (বিস্তারিত)', 'Breakdown Chart', 'सर्कल चार्ट', 'سرکل چارٹ')}
            </h3>
          </div>
        </div>

        {/* Mode switcher */}
        <div className="grid grid-cols-3 gap-1 p-0.5 rounded-lg bg-slate-100 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-[11px] font-semibold">
          <button
            type="button"
            onClick={() => setDonutMode('payment')}
            className={`py-1 px-1.5 rounded-md truncate transition-colors ${
              donutMode === 'payment'
                ? 'bg-white dark:bg-slate-900 text-blue-600 dark:text-blue-400 shadow-xs'
                : 'text-slate-600 dark:text-slate-400'
            }`}
          >
            {L('পেমেন্ট', 'Payment', 'भुगतान', 'ادائیگی')}
          </button>
          <button
            type="button"
            onClick={() => setDonutMode('stock')}
            className={`py-1 px-1.5 rounded-md truncate transition-colors ${
              donutMode === 'stock'
                ? 'bg-white dark:bg-slate-900 text-blue-600 dark:text-blue-400 shadow-xs'
                : 'text-slate-600 dark:text-slate-400'
            }`}
          >
            {L('স্টক', 'Stock', 'स्टॉक', 'اسٹاک')}
          </button>
          <button
            type="button"
            onClick={() => setDonutMode('channel')}
            className={`py-1 px-1.5 rounded-md truncate transition-colors ${
              donutMode === 'channel'
                ? 'bg-white dark:bg-slate-900 text-blue-600 dark:text-blue-400 shadow-xs'
                : 'text-slate-600 dark:text-slate-400'
            }`}
          >
            {L('ধরন', 'Channel', 'चैनल', 'ذریعہ')}
          </button>
        </div>

        <DonutChartSvg
          slices={activeDonutSlices}
          centerTitle={
            donutMode === 'payment'
              ? L('মোট বিল', 'Total Bill', 'कुल बिल', 'کل بل')
              : donutMode === 'stock'
              ? L('স্টক মূল্য', 'Stock Value', 'स्टॉक मूल्य', 'اسٹاک قیمت')
              : L('মোট বিক্রি', 'Total Sales', 'कुल बिक्री', 'کل فروخت')
          }
          centerValue={formatBdt(donutTotal)}
          emptyLabel={L('ডাটা নেই', 'No Data', 'डेटा नहीं', 'ڈیٹا نہیں')}
        />

        {/* Color Legend */}
        <div className="space-y-1.5 text-xs">
          {activeDonutSlices.length > 0 ? (
            activeDonutSlices.slice(0, 5).map((sl, i) => {
              const pct = donutTotal > 0 ? Math.round((sl.value / donutTotal) * 100) : 0;
              return (
                <div
                  key={`${sl.label}-${i}`}
                  className="flex items-center justify-between gap-2 min-w-0"
                >
                  <div className="flex items-center gap-2 min-w-0">
                    <span
                      className="w-2.5 h-2.5 rounded-full shrink-0"
                      style={{ backgroundColor: sl.color }}
                    />
                    <span className="text-slate-700 dark:text-slate-300 truncate">
                      {sl.label}
                    </span>
                  </div>
                  <div className="font-mono tabular-nums text-[11px] shrink-0 text-slate-900 dark:text-slate-100">
                    <span className="text-slate-400 dark:text-slate-500 me-1.5">{pct}%</span>
                    <strong>{formatBdt(sl.value)}</strong>
                  </div>
                </div>
              );
            })
          ) : (
            <div className="text-center text-[11px] text-slate-500 dark:text-slate-400 py-1">
              {L('তথ্য যোগ হলে সার্কেল গ্রাফ দেখাবে', 'Slices appear once records exist', 'डेटा जोड़ते ही चार्ट दिखेगा', 'ڈیٹا شامل ہونے پر چارٹ نظر آئے گا')}
            </div>
          )}
        </div>
      </div>

      {/* Bottom full-width strip: Profit Margin & Collection Health Visual Bars */}
      <div className="xl:col-span-12 grid grid-cols-1 md:grid-cols-2 gap-4 min-w-0">
        {isAdminView ? (
          <div className="bg-white dark:bg-slate-900 border border-slate-200/90 dark:border-slate-800 rounded-xl p-4 space-y-2.5 min-w-0">
            <div className="flex items-center justify-between gap-2">
              <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-slate-800 dark:text-slate-100">
                <TrendingUp className="w-4 h-4 text-emerald-600 dark:text-emerald-400" />
                {L('মোট লাভ-ক্ষতি বিশ্লেষণ', 'Profit & Loss Snapshot', 'लाभ-हानि सारांश', 'نفع و نقصان خلاصہ')}
              </span>
              <span
                className={`font-mono text-xs font-bold tabular-nums ${
                  summary.allNetProfit >= 0
                    ? 'text-emerald-600 dark:text-emerald-400'
                    : 'text-red-600 dark:text-red-400'
                }`}
              >
                {L('নিট লাভ', 'Net', 'नेट', 'خالص')}: {formatBdt(summary.allNetProfit)} ({summary.marginPct}%)
              </span>
            </div>
            <div className="space-y-2 text-[11px]">
              {[
                {
                  label: L('মোট বিক্রি', 'Revenue', 'बिक्री', 'فروخت'),
                  val: summary.allRevenue,
                  color: 'bg-blue-600',
                  pct: 100,
                },
                {
                  label: L('ক্রয়মূল্য (COGS)', 'Cost of Goods', 'लागत मूल्य', 'لاگت'),
                  val: summary.allCost,
                  color: 'bg-slate-500 dark:bg-slate-400',
                  pct: summary.allRevenue > 0 ? Math.min(100, (summary.allCost / summary.allRevenue) * 100) : 0,
                },
                {
                  label: L('দোকান খরচ', 'Expenses', 'खर्च', 'اخراجات'),
                  val: summary.allExpense,
                  color: 'bg-red-500',
                  pct: summary.allRevenue > 0 ? Math.min(100, (summary.allExpense / summary.allRevenue) * 100) : 0,
                },
                {
                  label: L('মোট লাভ', 'Gross Profit', 'सकल लाभ', 'مجموعی منافع'),
                  val: summary.allGrossProfit,
                  color: 'bg-emerald-500',
                  pct: summary.allRevenue > 0 ? Math.min(100, Math.max(0, (summary.allGrossProfit / summary.allRevenue) * 100)) : 0,
                },
              ].map((row) => (
                <div key={row.label} className="space-y-1">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-slate-600 dark:text-slate-400">{row.label}</span>
                    <span className="font-mono tabular-nums font-semibold text-slate-900 dark:text-slate-100">
                      {formatBdt(row.val)}
                    </span>
                  </div>
                  <div className="h-2 w-full rounded-full bg-slate-100 dark:bg-slate-800 overflow-hidden">
                    <div
                      className={`h-full rounded-full transition-all duration-500 ${row.color}`}
                      style={{ width: `${row.val > 0 ? Math.max(3, row.pct) : 0}%` }}
                    />
                  </div>
                </div>
              ))}
            </div>
          </div>
        ) : null}

        <div
          className={`bg-white dark:bg-slate-900 border border-slate-200/90 dark:border-slate-800 rounded-xl p-4 space-y-2.5 min-w-0 ${
            isAdminView ? '' : 'md:col-span-2'
          }`}
        >
          <div className="flex items-center justify-between gap-2">
            <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-slate-800 dark:text-slate-100">
              <Wallet className="w-4 h-4 text-blue-600 dark:text-blue-400" />
              {L('নগদ আদায় বনাম বাকি অনুপাত', 'Collection vs Pending Due', 'वसूली बनाम बकाया', 'وصولی بمقابلہ بقایا')}
            </span>
            <span className="font-mono text-xs font-bold tabular-nums text-blue-600 dark:text-blue-400">
              {summary.collectionPct}% {L('আদায়', 'Paid', 'वसूल', 'وصول')}
            </span>
          </div>
          <div className="h-4 w-full rounded-full bg-amber-100 dark:bg-amber-950/50 overflow-hidden flex border border-slate-200/60 dark:border-slate-800">
            <div
              className="h-full bg-emerald-500 transition-all duration-500"
              style={{ width: `${summary.collectionPct}%` }}
            />
            <div
              className="h-full bg-amber-500 transition-all duration-500"
              style={{
                width: `${
                  summary.allPaidOnSales + summary.allDue > 0
                    ? Math.max(0, 100 - summary.collectionPct)
                    : 0
                }%`,
              }}
            />
          </div>
          <div className="grid grid-cols-2 gap-3 pt-1 text-xs">
            <div className="p-2.5 rounded-lg bg-emerald-50/70 dark:bg-emerald-950/30 border border-emerald-200/70 dark:border-emerald-900/50">
              <div className="text-[11px] text-emerald-700 dark:text-emerald-300 font-medium">
                {L('মোট নগদ আদায়', 'Collected (Paid)', 'कुल वसूली', 'کل وصولی')}
              </div>
              <div className="text-sm font-bold font-mono tabular-nums text-slate-900 dark:text-white mt-0.5 truncate">
                {formatBdt(summary.allPaidOnSales)}
              </div>
            </div>
            <div className="p-2.5 rounded-lg bg-amber-50/70 dark:bg-amber-950/30 border border-amber-200/70 dark:border-amber-900/50">
              <div className="text-[11px] text-amber-700 dark:text-amber-300 font-medium">
                {L('মোট বাকি পাওনা', 'Pending Due', 'कुल बकाया', 'کل بقایا')}
              </div>
              <div className="text-sm font-bold font-mono tabular-nums text-slate-900 dark:text-white mt-0.5 truncate">
                {formatBdt(summary.allDue)}
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
