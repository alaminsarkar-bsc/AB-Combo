import {
  AlertTriangle,
  Banknote,
  CalendarClock,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  CreditCard,
  MessageCircle,
  Printer,
  Search,
  ShieldCheck,
  X,
} from 'lucide-react';
import { useMemo, useState } from 'react';
import { useBackHandler } from '../hooks/useMobileBack';
import { makeL } from '../i18n';
import { collectInstallmentPayment, settleFullInstallmentPlan } from '../services/erpService';
import type {
  InstallmentRow,
  LangCode,
  LedgerPaymentMethod,
  SaleMemo,
  StoreSettings,
} from '../types';
import { buildWhatsAppUrl, formatBdt, getActiveCurrencySymbol } from '../utils/format';
import { formatUserError } from '../utils/friendlyError';
import {
  buildInstallmentWhatsAppText,
  formatCalcModeLabel,
  formatInstallmentFrequency,
  getInstallmentSummary,
  getRowDaysOverdue,
  getTodayIsoLocal,
} from '../utils/installments';

const PAYMENT_METHODS: LedgerPaymentMethod[] = [
  'Cash',
  'bKash',
  'Nagad',
  'Rocket',
  'Bank Transfer',
  'UPI',
  'JazzCash',
  'Easypaisa',
  'Courier Condition',
];

type FilterTab = 'all' | 'overdue' | 'due_today' | 'upcoming' | 'completed';

interface InstallmentsPanelProps {
  lang: LangCode;
  orgId: string;
  uid: string;
  userName: string;
  settings: StoreSettings;
  sales: SaleMemo[];
  onRefresh: () => Promise<void>;
  onPrintSale: (sale: SaleMemo, format?: 'a4' | 'kisti') => void;
}

export function InstallmentsPanel({
  lang,
  orgId,
  uid,
  userName,
  settings,
  sales,
  onRefresh,
  onPrintSale,
}: InstallmentsPanelProps) {
  const L = makeL(lang);
  const curSym = getActiveCurrencySymbol();
  const todayIso = getTodayIsoLocal();

  const [search, setSearch] = useState('');
  const [filter, setFilter] = useState<FilterTab>('all');
  const [expandedId, setExpandedId] = useState<string | null>(null);

  // Collect modal state
  const [collectTarget, setCollectTarget] = useState<{
    sale: SaleMemo;
    row: InstallmentRow;
    rowDue: number;
    daysLate: number;
    suggestedLateFee: number;
  } | null>(null);
  const [collectAmount, setCollectAmount] = useState(0);
  const [collectLateFee, setCollectLateFee] = useState(0);
  const [collectMethod, setCollectMethod] = useState<LedgerPaymentMethod>('Cash');
  const [collectRef, setCollectRef] = useState('');
  const [collectNote, setCollectNote] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [collectError, setCollectError] = useState('');

  // Full Payoff / Early Settlement modal
  const [payoffSale, setPayoffSale] = useState<{ sale: SaleMemo; remaining: number } | null>(null);
  const [payoffMethod, setPayoffMethod] = useState<LedgerPaymentMethod>('Cash');
  const [payoffRef, setPayoffRef] = useState('');
  const [payoffNote, setPayoffNote] = useState('');
  const [payoffError, setPayoffError] = useState('');

  useBackHandler(Boolean(collectTarget), () => setCollectTarget(null));
  useBackHandler(Boolean(payoffSale), () => setPayoffSale(null));

  const installmentEntries = useMemo(() => {
    return sales
      .filter((s) => s.paymentStatus !== 'returned' && s.installmentPlan && s.installmentPlan.rows.length > 0)
      .map((sale) => ({
        sale,
        summary: getInstallmentSummary(sale, todayIso)!,
      }))
      .filter((item) => Boolean(item.summary));
  }, [sales, todayIso]);

  const stats = useMemo(() => {
    let activePlans = 0;
    let overduePlans = 0;
    let dueTodayPlans = 0;
    let totalRemaining = 0;
    let totalLateFeesCollected = 0;

    for (const { summary } of installmentEntries) {
      totalLateFeesCollected += summary.totalLateFeePaid;
      if (summary.status !== 'completed') {
        activePlans += 1;
        totalRemaining += summary.remaining;
      }
      if (summary.status === 'overdue') overduePlans += 1;
      if (summary.status === 'due_today') dueTodayPlans += 1;
    }

    return { activePlans, overduePlans, dueTodayPlans, totalRemaining, totalLateFeesCollected };
  }, [installmentEntries]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return installmentEntries
      .filter(({ sale, summary }) => {
        if (filter !== 'all' && summary.status !== filter) return false;
        if (!q) return true;
        return (
          sale.memoNo.toLowerCase().includes(q) ||
          sale.customerName.toLowerCase().includes(q) ||
          (sale.customerShop || '').toLowerCase().includes(q) ||
          (sale.customerPhone || '').toLowerCase().includes(q) ||
          (sale.installmentPlan?.agreementRef || '').toLowerCase().includes(q) ||
          (sale.installmentPlan?.guarantorName || '').toLowerCase().includes(q)
        );
      })
      .sort((a, b) => {
        const order: Record<string, number> = {
          overdue: 0,
          due_today: 1,
          upcoming: 2,
          completed: 3,
        };
        const diff = (order[a.summary.status] ?? 9) - (order[b.summary.status] ?? 9);
        if (diff !== 0) return diff;
        return (a.summary.nextRow?.dueDate || '9999-12-31').localeCompare(
          b.summary.nextRow?.dueDate || '9999-12-31'
        );
      });
  }, [installmentEntries, filter, search]);

  const openCollect = (sale: SaleMemo, row: InstallmentRow) => {
    const rowDue = Math.max(0, Math.round((row.amount - row.paidAmount) * 100) / 100);
    const daysLate = getRowDaysOverdue(row.dueDate, todayIso, sale.installmentPlan?.graceDays || 0);
    const suggestedLateFee =
      daysLate > 0 && !(row.lateFeePaid && row.lateFeePaid > 0)
        ? Math.max(0, sale.installmentPlan?.lateFeeAmount || 0)
        : 0;
    setCollectTarget({ sale, row, rowDue, daysLate, suggestedLateFee });
    setCollectAmount(rowDue);
    setCollectLateFee(suggestedLateFee);
    setCollectMethod('Cash');
    setCollectRef('');
    setCollectNote('');
    setCollectError('');
  };

  const handleConfirmCollect = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!collectTarget || (collectAmount <= 0 && collectLateFee <= 0)) return;
    setSubmitting(true);
    setCollectError('');
    try {
      await collectInstallmentPayment(orgId, {
        sale: collectTarget.sale,
        rowNo: collectTarget.row.no,
        amount: collectAmount,
        lateFeeAmount: collectLateFee,
        paymentMethod: collectMethod,
        referenceNo: collectRef,
        note: collectNote,
        actorUid: uid,
        actorName: userName,
      });
      setCollectTarget(null);
      await onRefresh();
    } catch (err) {
      setCollectError(formatUserError(err, lang));
    } finally {
      setSubmitting(false);
    }
  };

  const handleConfirmPayoff = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!payoffSale) return;
    setSubmitting(true);
    setPayoffError('');
    try {
      await settleFullInstallmentPlan(orgId, {
        sale: payoffSale.sale,
        paymentMethod: payoffMethod,
        referenceNo: payoffRef,
        note: payoffNote,
        actorUid: uid,
        actorName: userName,
      });
      setPayoffSale(null);
      await onRefresh();
    } catch (err) {
      setPayoffError(formatUserError(err, lang));
    } finally {
      setSubmitting(false);
    }
  };

  const statusBadge = (status: string, maxDaysOverdue = 0) => {
    if (status === 'overdue') {
      return (
        <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-semibold bg-red-100 dark:bg-red-950/60 text-red-700 dark:text-red-300 border border-red-200 dark:border-red-900">
          <AlertTriangle className="w-3 h-3" />
          {L(`ওভারডিউ (${maxDaysOverdue} দিন)`, `Overdue (${maxDaysOverdue}d)`)}
        </span>
      );
    }
    if (status === 'due_today') {
      return (
        <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-semibold bg-amber-100 dark:bg-amber-950/60 text-amber-800 dark:text-amber-300 border border-amber-200 dark:border-amber-900">
          <CalendarClock className="w-3 h-3" />
          {L('আজকে দেয়', 'Due Today')}
        </span>
      );
    }
    if (status === 'completed') {
      return (
        <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-semibold bg-emerald-100 dark:bg-emerald-950/60 text-emerald-700 dark:text-emerald-300 border border-emerald-200 dark:border-emerald-900">
          <CheckCircle2 className="w-3 h-3" />
          {L('পরিশোধিত', 'Completed')}
        </span>
      );
    }
    return (
      <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-semibold bg-blue-50 dark:bg-blue-950/50 text-blue-700 dark:text-blue-300 border border-blue-200 dark:border-blue-900">
        {L('চলমান', 'Upcoming')}
      </span>
    );
  };

  return (
    <div className="space-y-4">
      {/* KPI Cards */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-3.5">
          <div className="text-[11px] font-medium text-slate-500 dark:text-slate-400">
            {L('চলমান কিস্তি প্ল্যান', 'Active Plans')}
          </div>
          <div className="mt-1 text-xl font-bold font-mono tabular-nums text-slate-900 dark:text-white">
            {stats.activePlans}
          </div>
        </div>
        <div className="bg-white dark:bg-slate-900 border border-red-200 dark:border-red-900/60 rounded-xl p-3.5">
          <div className="text-[11px] font-medium text-red-600 dark:text-red-400">
            {L('তারিখ পার (Overdue)', 'Overdue Plans')}
          </div>
          <div className="mt-1 text-xl font-bold font-mono tabular-nums text-red-600 dark:text-red-400">
            {stats.overduePlans}
          </div>
        </div>
        <div className="bg-white dark:bg-slate-900 border border-amber-200 dark:border-amber-900/60 rounded-xl p-3.5">
          <div className="text-[11px] font-medium text-amber-700 dark:text-amber-400">
            {L('আজকের কিস্তি', 'Due Today')}
          </div>
          <div className="mt-1 text-xl font-bold font-mono tabular-nums text-amber-600 dark:text-amber-400">
            {stats.dueTodayPlans}
          </div>
        </div>
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-3.5">
          <div className="text-[11px] font-medium text-slate-500 dark:text-slate-400">
            {L('মোট বকেয়া কিস্তি', 'Total Remaining')}
          </div>
          <div className="mt-1 text-xl font-bold font-mono tabular-nums text-blue-600 dark:text-blue-400">
            {formatBdt(stats.totalRemaining)}
          </div>
          {stats.totalLateFeesCollected > 0 && (
            <div className="text-[10px] font-mono text-emerald-600 dark:text-emerald-400 mt-0.5">
              +{formatBdt(stats.totalLateFeesCollected)} {L('লেট-ফি আদায়', 'late fees')}
            </div>
          )}
        </div>
      </div>

      {/* Filter & Search Bar */}
      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-3 flex flex-wrap items-center justify-between gap-3">
        <div className="relative flex-1 min-w-[220px]">
          <Search className="w-4 h-4 text-slate-400 absolute start-3 top-1/2 -translate-y-1/2" />
          <input
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder={L(
              'মেমো নং, কাস্টমার, ফোন, চেক বা জামিনদার খুঁজুন...',
              'Search memo no, customer, phone, cheque ref, or guarantor...'
            )}
            className="w-full ps-9 pe-3 py-2 text-xs bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-700 rounded-lg"
          />
        </div>
        <div className="flex flex-wrap items-center gap-1 p-1 bg-slate-100 dark:bg-slate-950 rounded-lg">
          {(
            [
              ['all', L('সব', 'All')],
              ['overdue', L('ওভারডিউ', 'Overdue')],
              ['due_today', L('আজকে', 'Due Today')],
              ['upcoming', L('চলমান', 'Upcoming')],
              ['completed', L('সম্পন্ন', 'Completed')],
            ] as const
          ).map(([k, lbl]) => (
            <button
              key={k}
              type="button"
              onClick={() => setFilter(k)}
              className={`px-3 py-1 text-xs font-medium rounded-md whitespace-nowrap transition-colors ${
                filter === k
                  ? 'bg-white dark:bg-slate-800 text-slate-900 dark:text-white shadow-xs'
                  : 'text-slate-500 hover:text-slate-800 dark:hover:text-slate-200'
              }`}
            >
              {lbl}
            </button>
          ))}
        </div>
      </div>

      {/* Installment Plan List */}
      <div className="space-y-3">
        {filtered.length === 0 ? (
          <div className="bg-white dark:bg-slate-900 border border-dashed border-slate-300 dark:border-slate-700 rounded-xl p-10 text-center space-y-2">
            <CalendarClock className="w-8 h-8 text-slate-400 mx-auto" />
            <p className="text-sm font-semibold text-slate-700 dark:text-slate-200">
              {L('কোনো কিস্তি / EMI প্ল্যান পাওয়া যায়নি', 'No EMI / installment plans found')}
            </p>
            <p className="text-xs text-slate-500 dark:text-slate-400 max-w-md mx-auto">
              {L(
                'নতুন POS মেমো করার সময় বাকি (Due) থাকলে নিচে "কিস্তি / পেমেন্ট শিডিউল" অন করে ০%, ফ্ল্যাট %, রিডিউসিং EMI বা নির্দিষ্ট ফিসহ কিস্তি তৈরি করুন।',
                'When creating a POS memo with a due balance, enable "Installment / Payment Terms" to configure 0%, flat %, reducing EMI, or fixed fee schedules.'
              )}
            </p>
          </div>
        ) : (
          filtered.map(({ sale, summary }) => {
            const plan = sale.installmentPlan!;
            const isOpen = expandedId === sale.id;
            const progressPct =
              summary.totalScheduled > 0
                ? Math.min(100, Math.round((summary.totalPaid / summary.totalScheduled) * 100))
                : 0;
            const nextWaUrl =
              summary.nextRow && sale.customerPhone
                ? buildWhatsAppUrl(
                    sale.customerPhone,
                    buildInstallmentWhatsAppText({
                      shopName: settings.shopName,
                      sale,
                      row: summary.nextRow,
                      remainingTotal: summary.remaining,
                      storePhone: settings.phone,
                      paymentInfo: settings.paymentBkashNagad,
                      lang,
                    })
                  )
                : '';

            return (
              <div
                key={sale.id}
                className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden"
              >
                <div className="p-3.5 sm:p-4 flex flex-wrap items-center justify-between gap-3">
                  <div className="min-w-0 flex-1 space-y-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="font-mono text-xs font-bold text-slate-900 dark:text-white">
                        {sale.memoNo}
                      </span>
                      {statusBadge(summary.status, summary.maxDaysOverdue)}
                      <span className="text-[11px] font-medium text-slate-600 dark:text-slate-300">
                        {formatCalcModeLabel(plan.calcMode, lang)}
                      </span>
                      <span className="text-[11px] text-slate-500 dark:text-slate-400">
                        · {formatInstallmentFrequency(plan.frequency, lang)} ({plan.rows.length})
                      </span>
                    </div>
                    <div className="text-sm font-semibold text-slate-900 dark:text-white truncate">
                      {sale.customerShop || sale.customerName}
                      {sale.customerPhone && (
                        <span className="ms-2 font-mono text-xs font-normal text-slate-500">
                          {sale.customerPhone}
                        </span>
                      )}
                    </div>
                    {(plan.agreementRef || plan.guarantorName || plan.customerNid) && (
                      <div className="flex flex-wrap items-center gap-x-3 gap-y-0.5 text-[11px] text-slate-500 dark:text-slate-400">
                        {plan.agreementRef && (
                          <span className="inline-flex items-center gap-1 font-mono">
                            <CreditCard className="w-3 h-3" />
                            Ref: {plan.agreementRef}
                          </span>
                        )}
                        {plan.customerNid && (
                          <span className="inline-flex items-center gap-1">
                            <ShieldCheck className="w-3 h-3" />
                            NID: <span className="font-mono">{plan.customerNid}</span>
                          </span>
                        )}
                        {plan.guarantorName && (
                          <span>
                            {L('জামিনদার:', 'Guarantor:')} {plan.guarantorName}
                            {plan.guarantorRelation ? ` (${plan.guarantorRelation})` : ''}
                            {plan.guarantorPhone ? ` · ${plan.guarantorPhone}` : ''}
                          </span>
                        )}
                      </div>
                    )}
                    {/* Progress bar */}
                    <div className="flex items-center gap-2.5 pt-1 max-w-md">
                      <div className="flex-1 h-1.5 rounded-full bg-slate-100 dark:bg-slate-800 overflow-hidden">
                        <div
                          className={`h-full rounded-full transition-all ${
                            summary.status === 'completed'
                              ? 'bg-emerald-500'
                              : summary.status === 'overdue'
                              ? 'bg-red-500'
                              : 'bg-blue-600'
                          }`}
                          style={{ width: `${progressPct}%` }}
                        />
                      </div>
                      <span className="text-[10px] font-mono font-semibold text-slate-600 dark:text-slate-400 whitespace-nowrap">
                        {summary.paidCount}/{summary.rows.length} ({progressPct}%)
                      </span>
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center gap-2 sm:gap-2.5">
                    <div className="text-right me-1">
                      <div className="text-[10px] text-slate-500 dark:text-slate-400">
                        {L('অবশিষ্ট বাকি', 'Remaining')}
                      </div>
                      <div className="font-mono text-sm font-bold tabular-nums text-slate-900 dark:text-white">
                        {formatBdt(summary.remaining)}
                      </div>
                      {summary.nextRow && (
                        <div className="text-[10px] font-mono text-slate-500">
                          {L('পরবর্তী:', 'Next:')} {summary.nextRow.dueDate}
                        </div>
                      )}
                    </div>

                    {summary.nextRow && summary.status !== 'completed' && (
                      <>
                        <button
                          type="button"
                          onClick={() => openCollect(sale, summary.nextRow!)}
                          className="inline-flex items-center gap-1.5 px-3 py-1.5 bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold rounded-lg transition-colors"
                        >
                          <Banknote className="w-3.5 h-3.5" />
                          {L('কিস্তি নিন', 'Collect')}
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            setPayoffSale({ sale, remaining: summary.remaining });
                            setPayoffMethod('Cash');
                            setPayoffRef('');
                            setPayoffNote('');
                            setPayoffError('');
                          }}
                          className="inline-flex items-center gap-1 px-2.5 py-1.5 border border-blue-200 dark:border-blue-800 bg-blue-50 dark:bg-blue-950/40 text-blue-700 dark:text-blue-300 text-xs font-semibold rounded-lg hover:bg-blue-100 dark:hover:bg-blue-950/60"
                          title={L('এককালীন সম্পূর্ণ পরিশোধ', 'Early Full Settlement')}
                        >
                          <CheckCircle2 className="w-3.5 h-3.5" />
                          <span className="hidden sm:inline">{L('ফুল সেটেল', 'Settle All')}</span>
                        </button>
                      </>
                    )}

                    {nextWaUrl && summary.status !== 'completed' && (
                      <a
                        href={nextWaUrl}
                        target="_blank"
                        rel="noreferrer"
                        title={L('WhatsApp রিমাইন্ডার পাঠান', 'Send WhatsApp Reminder')}
                        className="inline-flex items-center gap-1 px-2.5 py-1.5 border border-emerald-200 dark:border-emerald-800 bg-emerald-50 dark:bg-emerald-950/40 text-emerald-700 dark:text-emerald-300 text-xs font-semibold rounded-lg hover:bg-emerald-100 dark:hover:bg-emerald-950/60"
                      >
                        <MessageCircle className="w-3.5 h-3.5" />
                      </a>
                    )}

                    <button
                      type="button"
                      onClick={() => onPrintSale(sale, 'kisti')}
                      title={L('আনুষ্ঠানিক কিস্তি কার্ড প্রিন্ট', 'Print Formal Kisti Card')}
                      className="inline-flex items-center gap-1 px-2.5 py-1.5 border border-slate-200 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800 text-slate-700 dark:text-slate-200 text-xs font-semibold rounded-lg"
                    >
                      <Printer className="w-3.5 h-3.5" />
                      <span className="hidden sm:inline">{L('কিস্তি কার্ড', 'Card')}</span>
                    </button>

                    <button
                      type="button"
                      onClick={() => setExpandedId(isOpen ? null : sale.id)}
                      className="inline-flex items-center gap-1 px-2.5 py-1.5 border border-slate-200 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800 text-slate-700 dark:text-slate-200 text-xs font-semibold rounded-lg"
                    >
                      {L('সূচি', 'Schedule')}
                      {isOpen ? <ChevronUp className="w-3.5 h-3.5" /> : <ChevronDown className="w-3.5 h-3.5" />}
                    </button>
                  </div>
                </div>

                {isOpen && (
                  <div className="border-t border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-950/40 overflow-x-auto">
                    <table className="w-full text-xs text-left">
                      <thead className="bg-slate-100/80 dark:bg-slate-900 text-slate-600 dark:text-slate-400">
                        <tr>
                          <th className="px-3.5 py-2 font-semibold">#</th>
                          <th className="px-3.5 py-2 font-semibold">{L('নির্ধারিত তারিখ', 'Due Date')}</th>
                          <th className="px-3.5 py-2 font-semibold text-right">{L('কিস্তির পরিমাণ', 'Amount')}</th>
                          <th className="px-3.5 py-2 font-semibold text-right">{L('আদায়', 'Paid')}</th>
                          <th className="px-3.5 py-2 font-semibold text-right">{L('বাকি', 'Balance')}</th>
                          <th className="px-3.5 py-2 font-semibold">{L('অবস্থা', 'Status')}</th>
                          <th className="px-3.5 py-2 font-semibold text-right">{L('অ্যাকশন', 'Action')}</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-200/70 dark:divide-slate-800">
                        {summary.rows.map((r) => {
                          const bal = Math.max(0, Math.round((r.amount - r.paidAmount) * 100) / 100);
                          const isPaid = bal <= 0.01;
                          const daysLate = !isPaid
                            ? getRowDaysOverdue(r.dueDate, todayIso, plan.graceDays || 0)
                            : 0;
                          const isToday = !isPaid && daysLate === 0 && r.dueDate === todayIso;
                          const rowWa =
                            !isPaid && sale.customerPhone
                              ? buildWhatsAppUrl(
                                  sale.customerPhone,
                                  buildInstallmentWhatsAppText({
                                    shopName: settings.shopName,
                                    sale,
                                    row: r,
                                    remainingTotal: summary.remaining,
                                    storePhone: settings.phone,
                                    paymentInfo: settings.paymentBkashNagad,
                                    lang,
                                  })
                                )
                              : '';

                          return (
                            <tr key={r.no} className="hover:bg-white/60 dark:hover:bg-slate-900/60">
                              <td className="px-3.5 py-2 font-mono font-semibold">{r.no}</td>
                              <td className="px-3.5 py-2 font-mono">
                                {r.dueDate}
                                {r.paidDate && (
                                  <div className="text-[10px] text-emerald-600 dark:text-emerald-400">
                                    {L('জমা:', 'Paid:')} {r.paidDate} {r.paymentMethod ? `(${r.paymentMethod})` : ''}
                                    {r.lateFeePaid ? ` · +${formatBdt(r.lateFeePaid)} LF` : ''}
                                  </div>
                                )}
                              </td>
                              <td className="px-3.5 py-2 font-mono text-right tabular-nums">{formatBdt(r.amount)}</td>
                              <td className="px-3.5 py-2 font-mono text-right tabular-nums text-emerald-600 dark:text-emerald-400">
                                {formatBdt(r.paidAmount)}
                              </td>
                              <td className="px-3.5 py-2 font-mono text-right tabular-nums font-semibold">
                                {formatBdt(bal)}
                              </td>
                              <td className="px-3.5 py-2">
                                {isPaid ? (
                                  <span className="text-emerald-600 dark:text-emerald-400 font-semibold">
                                    {L('পরিশোধিত', 'Paid')}
                                  </span>
                                ) : daysLate > 0 ? (
                                  <span className="text-red-600 dark:text-red-400 font-semibold">
                                    {L(`ওভারডিউ (${daysLate} দিন)`, `Overdue (${daysLate}d)`)}
                                  </span>
                                ) : isToday ? (
                                  <span className="text-amber-600 dark:text-amber-400 font-semibold">
                                    {L('আজকে', 'Today')}
                                  </span>
                                ) : (
                                  <span className="text-slate-500">{L('আসন্ন', 'Upcoming')}</span>
                                )}
                              </td>
                              <td className="px-3.5 py-2 text-right whitespace-nowrap">
                                {!isPaid ? (
                                  <div className="inline-flex items-center gap-1.5">
                                    <button
                                      type="button"
                                      onClick={() => openCollect(sale, r)}
                                      className="px-2.5 py-1 bg-emerald-600 hover:bg-emerald-700 text-white rounded-md text-[11px] font-semibold"
                                    >
                                      {L('আদায়', 'Collect')}
                                    </button>
                                    {rowWa && (
                                      <a
                                        href={rowWa}
                                        target="_blank"
                                        rel="noreferrer"
                                        className="p-1 rounded-md border border-emerald-200 dark:border-emerald-800 text-emerald-700 dark:text-emerald-300 hover:bg-emerald-50 dark:hover:bg-emerald-950/50"
                                        title="WhatsApp"
                                      >
                                        <MessageCircle className="w-3.5 h-3.5" />
                                      </a>
                                    )}
                                  </div>
                                ) : (
                                  <span className="text-[11px] text-slate-400">{r.note || '—'}</span>
                                )}
                              </td>
                            </tr>
                          );
                        })}
                      </tbody>
                    </table>
                  </div>
                )}
              </div>
            );
          })
        )}
      </div>

      {/* Collect Installment Modal */}
      {collectTarget && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 backdrop-blur-[1px] p-4">
          <div className="w-full max-w-md rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 shadow-xl overflow-hidden">
            <div className="flex items-center justify-between px-4 py-3 border-b border-slate-200 dark:border-slate-800">
              <div>
                <h3 className="text-sm font-bold text-slate-900 dark:text-white">
                  {L('কিস্তি আদায় করুন', 'Collect Installment')}
                </h3>
                <p className="text-[11px] text-slate-500">
                  {collectTarget.sale.memoNo} · #{collectTarget.row.no} ·{' '}
                  {collectTarget.sale.customerShop || collectTarget.sale.customerName}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setCollectTarget(null)}
                className="p-1.5 rounded-lg hover:bg-slate-100 dark:hover:bg-slate-800"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <form onSubmit={handleConfirmCollect} className="p-4 space-y-3 text-xs">
              <div className="flex items-center justify-between p-2.5 rounded-lg bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800">
                <span className="text-slate-600 dark:text-slate-400">
                  {L('এই কিস্তির নির্ধারিত বকেয়া:', 'Due for this installment:')}
                </span>
                <span className="font-mono font-bold text-sm text-slate-900 dark:text-white">
                  {formatBdt(collectTarget.rowDue)}
                </span>
              </div>

              {collectTarget.daysLate > 0 && (
                <div className="p-2.5 rounded-lg bg-red-50 dark:bg-red-950/40 border border-red-200 dark:border-red-900 text-red-700 dark:text-red-300 text-[11px] font-medium">
                  {L(
                    `এই কিস্তিটি গ্রেস পিরিয়ডসহ ${collectTarget.daysLate} দিন অতিক্রম করেছে। চাইলে নিচে লেট-ফি যোগ বা ০ করে মাফ করতে পারেন।`,
                    `This installment is ${collectTarget.daysLate} days overdue past grace period. You may apply or waive the late fee below.`
                  )}
                </div>
              )}

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block font-medium mb-1">
                    {L('মূল কিস্তি আদায়', 'Installment Amount')} ({curSym}) *
                  </label>
                  <input
                    type="number"
                    min={0}
                    max={Math.max(collectTarget.sale.dueAmount, collectTarget.rowDue)}
                    step="any"
                    required
                    value={collectAmount}
                    onChange={(e) => setCollectAmount(Math.max(0, Number(e.target.value) || 0))}
                    className="w-full px-2.5 py-2 font-mono font-semibold border border-slate-200 dark:border-slate-700 rounded-lg bg-slate-50 dark:bg-slate-950"
                  />
                  <p className="mt-1 text-[10px] text-slate-500 dark:text-slate-400 leading-snug">
                    {L('বেশি দিলে পরের কিস্তিতে অটো সমন্বয় হবে।', 'Extra carries to the next row.')}
                  </p>
                </div>
                <div>
                  <label className="block font-medium mb-1">
                    {L('লেট-ফি / জরিমানা', 'Late Fee')} ({curSym})
                  </label>
                  <input
                    type="number"
                    min={0}
                    step="any"
                    value={collectLateFee}
                    onChange={(e) => setCollectLateFee(Math.max(0, Number(e.target.value) || 0))}
                    className="w-full px-2.5 py-2 font-mono font-semibold border border-slate-200 dark:border-slate-700 rounded-lg bg-slate-50 dark:bg-slate-950"
                  />
                  <p className="mt-1 text-[10px] text-slate-500 dark:text-slate-400 leading-snug">
                    {L('মাফ করতে চাইলে ০ রাখুন; নিলে আলাদা খাতে জমা হবে।', 'Set 0 to waive; logged separately.')}
                  </p>
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block font-medium mb-1">
                    {L('পেমেন্ট মাধ্যম', 'Payment Method')} *
                  </label>
                  <select
                    value={collectMethod}
                    onChange={(e) => setCollectMethod(e.target.value as LedgerPaymentMethod)}
                    className="w-full px-2.5 py-2 border border-slate-200 dark:border-slate-700 rounded-lg bg-slate-50 dark:bg-slate-950"
                  >
                    {PAYMENT_METHODS.map((m) => (
                      <option key={m} value={m}>
                        {m}
                      </option>
                    ))}
                  </select>
                  <p className="mt-1 text-[10px] text-slate-500 dark:text-slate-400 leading-snug">
                    {L('ক্যাশবুকে এই খাতে অটো জমা হবে।', 'Auto-posted to cashbook wallet.')}
                  </p>
                </div>
                <div>
                  <label className="block font-medium mb-1">
                    {L('রেফারেন্স / TrxID', 'Reference / TrxID')}
                  </label>
                  <input
                    value={collectRef}
                    onChange={(e) => setCollectRef(e.target.value)}
                    placeholder="bKash TrxID / receipt..."
                    className="w-full px-2.5 py-2 border border-slate-200 dark:border-slate-700 rounded-lg bg-slate-50 dark:bg-slate-950"
                  />
                  <p className="mt-1 text-[10px] text-slate-500 dark:text-slate-400 leading-snug">
                    {L('ঐচ্ছিক: বিকাশ/ব্যাংক ট্রানজেকশন নম্বর।', 'Optional payment ref.')}
                  </p>
                </div>
              </div>

              <div>
                <label className="block font-medium mb-1">
                  {L('নোট / মন্তব্য', 'Note')}
                </label>
                <input
                  value={collectNote}
                  onChange={(e) => setCollectNote(e.target.value)}
                  placeholder={L('যদি কিছু লিখে রাখতে চান...', 'Optional remark...')}
                  className="w-full px-2.5 py-2 border border-slate-200 dark:border-slate-700 rounded-lg bg-slate-50 dark:bg-slate-950"
                />
                <p className="mt-1 text-[10px] text-slate-500 dark:text-slate-400 leading-snug">
                  {L('ঐচ্ছিক: কিস্তি আদায়ের সংক্ষিপ্ত নোট।', 'Optional collection note.')}
                </p>
              </div>

              {collectError && (
                <div className="p-2.5 rounded-lg bg-red-50 dark:bg-red-950/40 border border-red-200 dark:border-red-800 text-red-700 dark:text-red-300">
                  {collectError}
                </div>
              )}

              <div className="flex items-center justify-between gap-2 pt-2 border-t border-slate-200 dark:border-slate-800">
                <span className="text-[11px] font-mono font-bold text-slate-700 dark:text-slate-200">
                  {L('মোট জমা:', 'Total:')} {formatBdt(collectAmount + collectLateFee)}
                </span>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => setCollectTarget(null)}
                    className="px-3.5 py-2 rounded-lg border border-slate-300 dark:border-slate-700 font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800"
                  >
                    {L('বাতিল', 'Cancel')}
                  </button>
                  <button
                    type="submit"
                    disabled={submitting || (collectAmount <= 0 && collectLateFee <= 0)}
                    className="px-4 py-2 rounded-lg bg-emerald-600 hover:bg-emerald-700 disabled:opacity-50 text-white font-semibold"
                  >
                    {submitting ? L('সেভ হচ্ছে...', 'Saving...') : L('কিস্তি জমা নিশ্চিত করুন', 'Confirm Collection')}
                  </button>
                </div>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Early Full Settlement Modal */}
      {payoffSale && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 backdrop-blur-[1px] p-4">
          <div className="w-full max-w-md rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 shadow-xl overflow-hidden">
            <div className="flex items-center justify-between px-4 py-3 border-b border-slate-200 dark:border-slate-800">
              <div>
                <h3 className="text-sm font-bold text-slate-900 dark:text-white">
                  {L('এককালীন সম্পূর্ণ পরিশোধ (Early Settlement)', 'Full Payoff Settlement')}
                </h3>
                <p className="text-[11px] text-slate-500">
                  {payoffSale.sale.memoNo} · {payoffSale.sale.customerShop || payoffSale.sale.customerName}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setPayoffSale(null)}
                className="p-1.5 rounded-lg hover:bg-slate-100 dark:hover:bg-slate-800"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <form onSubmit={handleConfirmPayoff} className="p-4 space-y-3 text-xs">
              <div className="flex items-center justify-between p-3 rounded-lg bg-blue-50 dark:bg-blue-950/40 border border-blue-200 dark:border-blue-800">
                <span className="text-blue-800 dark:text-blue-200 font-medium">
                  {L('অবশিষ্ট সকল কিস্তির মোট পরিমাণ:', 'Total Remaining Balance:')}
                </span>
                <span className="font-mono font-bold text-base text-blue-700 dark:text-blue-300">
                  {formatBdt(payoffSale.remaining)}
                </span>
              </div>
              <p className="text-[11px] text-slate-500 dark:text-slate-400">
                {L(
                  'নিশ্চিত করলে বাকি সব কিস্তি একসাথে "পরিশোধিত" হয়ে যাবে এবং পুরো টাকা ক্যাশবুক ও ডিলার বাকির খাতায় সমন্বয় হবে।',
                  'Confirms full payment for all unpaid rows, closing the EMI plan and syncing Cashbook and dealer ledger.'
                )}
              </p>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block font-medium mb-1">
                    {L('পেমেন্ট মাধ্যম', 'Payment Method')} *
                  </label>
                  <select
                    value={payoffMethod}
                    onChange={(e) => setPayoffMethod(e.target.value as LedgerPaymentMethod)}
                    className="w-full px-2.5 py-2 border border-slate-200 dark:border-slate-700 rounded-lg bg-slate-50 dark:bg-slate-950"
                  >
                    {PAYMENT_METHODS.map((m) => (
                      <option key={m} value={m}>
                        {m}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block font-medium mb-1">
                    {L('রেফারেন্স / TrxID', 'Reference')}
                  </label>
                  <input
                    value={payoffRef}
                    onChange={(e) => setPayoffRef(e.target.value)}
                    placeholder="Receipt / TrxID..."
                    className="w-full px-2.5 py-2 border border-slate-200 dark:border-slate-700 rounded-lg bg-slate-50 dark:bg-slate-950"
                  />
                </div>
              </div>
              <div>
                <label className="block font-medium mb-1">
                  {L('নোট', 'Note')}
                </label>
                <input
                  value={payoffNote}
                  onChange={(e) => setPayoffNote(e.target.value)}
                  placeholder={L('যেমন: এককালীন পরিশোধ', 'e.g. Early full payoff')}
                  className="w-full px-2.5 py-2 border border-slate-200 dark:border-slate-700 rounded-lg bg-slate-50 dark:bg-slate-950"
                />
              </div>
              {payoffError && (
                <div className="p-2.5 rounded-lg bg-red-50 dark:bg-red-950/40 border border-red-200 dark:border-red-800 text-red-700 dark:text-red-300">
                  {payoffError}
                </div>
              )}
              <div className="flex justify-end gap-2 pt-2 border-t border-slate-200 dark:border-slate-800">
                <button
                  type="button"
                  onClick={() => setPayoffSale(null)}
                  className="px-3.5 py-2 rounded-lg border border-slate-300 dark:border-slate-700 font-semibold"
                >
                  {L('বাতিল', 'Cancel')}
                </button>
                <button
                  type="submit"
                  disabled={submitting}
                  className="px-4 py-2 rounded-lg bg-blue-600 hover:bg-blue-700 disabled:opacity-50 text-white font-semibold"
                >
                  {submitting ? L('সেভ হচ্ছে...', 'Processing...') : L('সম্পূর্ণ পরিশোধ নিশ্চিত করুন', 'Confirm Full Payoff')}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
