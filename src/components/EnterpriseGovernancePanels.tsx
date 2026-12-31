import {
  AlertTriangle,
  ArrowLeftRight,
  CheckCircle2,
  Download,
  FileSpreadsheet,
  Landmark,
  Lock,
  MessageCircle,
  Plus,
  RotateCcw,
  Search,
  ShieldAlert,
  Trash2,
  Unlock,
  X,
} from 'lucide-react';
import { useMemo, useRef, useState } from 'react';
import { useBackHandler } from '../hooks/useMobileBack';
import { makeL } from '../i18n';
import {
  computeWalletBalances,
  deletePdcCheque,
  lockAccountingPeriod,
  recordContraEntry,
  reopenAccountingPeriod,
  reverseContraEntry,
  savePdcCheque,
  transitionPdcStatus,
} from '../services/erpService';
import type {
  AccountingPeriodLock,
  ContraEntry,
  Dealer,
  LangCode,
  LedgerPaymentMethod,
  LedgerTransaction,
  LocalPurchase,
  PdcCheque,
  PdcDirection,
  PdcPartyType,
  SaleMemo,
  Supplier,
} from '../types';
import { computeApAging, computeArAging, type AgingPartyRow } from '../utils/enterpriseAnalytics';
import {
  buildWhatsAppUrl,
  exportCsvFile,
  formatBdt,
  getActiveCurrencySymbol,
  getLocalDateStr,
  getLocalYearMonth,
  parseCsvRows,
  parseFlexibleNumber,
} from '../utils/format';
import { formatUserError } from '../utils/friendlyError';

// ==================================================================
// 1. Accounting Period Close Lock Panel
// ==================================================================
interface PeriodLockPanelProps {
  lang: LangCode;
  orgId: string;
  uid: string;
  userName: string;
  periodLocks: AccountingPeriodLock[];
  sales: SaleMemo[];
  ledgerEntries: LedgerTransaction[];
  onRefresh: () => Promise<void>;
  notify: (msg: string, isErr?: boolean) => void;
}

export function PeriodLockPanel({
  lang,
  orgId,
  uid,
  userName,
  periodLocks,
  sales,
  ledgerEntries,
  onRefresh,
  notify,
}: PeriodLockPanelProps) {
  const L = makeL(lang);
  const curSym = getActiveCurrencySymbol();
  const [selectedMonth, setSelectedMonth] = useState(getLocalYearMonth());
  const [lockNotes, setLockNotes] = useState('');
  const [busy, setBusy] = useState(false);
  const [reopenTarget, setReopenTarget] = useState<AccountingPeriodLock | null>(null);
  const [reopenReason, setReopenReason] = useState('');
  useBackHandler(Boolean(reopenTarget), () => setReopenTarget(null));

  const walletBalances = useMemo(
    () => computeWalletBalances(sales, ledgerEntries),
    [sales, ledgerEntries]
  );
  const closingCashNow = useMemo(
    () => walletBalances.reduce((s, w) => s + (w.balance || 0), 0),
    [walletBalances]
  );

  const monthSnapshots = useMemo(() => {
    const months = new Set<string>();
    months.add(getLocalYearMonth());
    if (selectedMonth) months.add(selectedMonth);
    periodLocks.forEach((l) => months.add(l.monthLabel));
    sales.forEach((s) => {
      if (s.createdAt?.toDate) months.add(getLocalYearMonth(s.createdAt.toDate()));
    });
    ledgerEntries.forEach((l) => {
      if (l.createdAt?.toDate) months.add(getLocalYearMonth(l.createdAt.toDate()));
    });

    const lockByMonth = new Map<string, AccountingPeriodLock>();
    periodLocks.forEach((l) => lockByMonth.set(l.monthLabel, l));

    return Array.from(months)
      .filter((m) => /^\d{4}-\d{2}$/.test(m))
      .sort((a, b) => b.localeCompare(a))
      .map((month) => {
        let revenue = 0;
        let cogs = 0;
        for (const s of sales) {
          if (s.paymentStatus === 'returned' || !s.createdAt?.toDate) continue;
          if (getLocalYearMonth(s.createdAt.toDate()) !== month) continue;
          revenue += Math.max(0, s.subtotal - s.discount - (s.loyaltyDiscountAmount || 0));
          cogs += s.totalLandedCost || 0;
        }
        let expense = 0;
        for (const l of ledgerEntries) {
          if (l.entryType !== 'expense' || !l.createdAt?.toDate) continue;
          if (getLocalYearMonth(l.createdAt.toDate()) !== month) continue;
          expense += l.amount || 0;
        }
        const netProfit = revenue - cogs - expense;
        return {
          month,
          revenue,
          expense,
          netProfit,
          lock: lockByMonth.get(month) || null,
        };
      });
  }, [sales, ledgerEntries, periodLocks, selectedMonth]);

  const activeSnap = monthSnapshots.find((m) => m.month === selectedMonth) || {
    month: selectedMonth,
    revenue: 0,
    expense: 0,
    netProfit: 0,
    lock: null,
  };

  const handleLock = async () => {
    if (!/^\d{4}-\d{2}$/.test(selectedMonth)) {
      notify(L('সঠিক মাস নির্বাচন করুন (YYYY-MM)', 'Select a valid month (YYYY-MM)'), true);
      return;
    }
    setBusy(true);
    try {
      await lockAccountingPeriod({
        orgId,
        monthLabel: selectedMonth,
        snapshotRevenue: activeSnap.revenue,
        snapshotExpense: activeSnap.expense,
        snapshotNetProfit: activeSnap.netProfit,
        snapshotClosingCash: closingCashNow,
        notes: lockNotes.trim(),
        existingId: activeSnap.lock?.id,
        uid,
        userName,
      });
      setLockNotes('');
      await onRefresh();
      notify(L(`${selectedMonth} মাস লক করা হয়েছে`, `Locked period ${selectedMonth}`));
    } catch (err) {
      notify(formatUserError(err, lang), true);
    } finally {
      setBusy(false);
    }
  };

  const handleReopen = async () => {
    if (!reopenTarget) return;
    setBusy(true);
    try {
      await reopenAccountingPeriod({
        orgId,
        lock: reopenTarget,
        reason: reopenReason.trim() || 'Admin audit adjustment',
        uid,
        userName,
      });
      setReopenTarget(null);
      setReopenReason('');
      await onRefresh();
      notify(L(`${reopenTarget.monthLabel} মাস পুনরায় খোলা হয়েছে`, `Reopened ${reopenTarget.monthLabel}`));
    } catch (err) {
      notify(formatUserError(err, lang), true);
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="space-y-4">
      <div className="rounded-xl border border-amber-200 dark:border-amber-900/70 bg-amber-50/70 dark:bg-amber-950/35 p-4 text-xs text-amber-900 dark:text-amber-200">
        <div className="flex items-start gap-2.5">
          <Lock className="mt-0.5 h-4 w-4 shrink-0 text-amber-700 dark:text-amber-400" />
          <div>
            <p className="font-bold">
              {L(
                'অ্যাকাউন্টিং পিরিয়ড ক্লোজ লক (হিসাব সিল)',
                'Accounting Period Close Lock'
              )}
            </p>
            <p className="mt-0.5 text-amber-800/90 dark:text-amber-300/90">
              {L(
                'মাস শেষে লাভ-ক্ষতি ও ক্যাশ স্ন্যাপশট সেভ করে মাসটি লক করলে POS থেকে ঐ মাসে নতুন বিল বা ব্যাক-ডেট এডিট বন্ধ হয়ে যায়। এতে অডিট করা হিসাব কখনোই এলোমেলো হয় না।',
                'Locking a month saves its P&L and cash snapshot and blocks new POS checkouts in that month so closed books cannot be altered accidentally.'
              )}
            </p>
          </div>
        </div>
      </div>

      {/* Lock Action Card */}
      <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4 shadow-xs">
        <h4 className="mb-3 text-sm font-bold text-slate-900 dark:text-slate-100">
          {L('মাস ক্লোজ / লক করুন', 'Close & Lock a Month')}
        </h4>
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-4">
          <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300">
            {L('মাস (YYYY-MM)', 'Month (YYYY-MM)')}
            <input
              type="month"
              value={selectedMonth}
              onChange={(e) => setSelectedMonth(e.target.value)}
              className="mt-1 w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-2 text-sm font-semibold text-slate-900 dark:text-slate-100"
            />
          </label>
          <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 sm:col-span-2">
            {L('ক্লোজিং নোট (ঐচ্ছিক)', 'Closing Note (optional)')}
            <input
              type="text"
              value={lockNotes}
              onChange={(e) => setLockNotes(e.target.value)}
              placeholder={L('যেমন: মার্চ মাসের অডিট সম্পন্ন', 'e.g. Monthly reconciliation verified')}
              className="mt-1 w-full rounded-lg border border-slate-300 dark:border-slate-700 px-3 py-2 text-sm text-slate-900 dark:text-slate-100"
            />
          </label>
          <div className="flex items-end">
            <button
              type="button"
              disabled={busy || activeSnap.lock?.status === 'locked'}
              onClick={handleLock}
              className="flex w-full items-center justify-center gap-1.5 rounded-lg bg-slate-900 dark:bg-blue-600 px-4 py-2 text-sm font-bold text-white hover:bg-slate-800 dark:hover:bg-blue-700 disabled:opacity-50"
            >
              <Lock className="h-4 w-4" />
              {activeSnap.lock?.status === 'locked'
                ? L('ইতিমধ্যে লক করা', 'Already Locked')
                : L('মাস লক করুন', 'Lock Period')}
            </button>
          </div>
        </div>
        <div className="mt-3 grid grid-cols-2 gap-2 text-xs sm:grid-cols-4">
          <div className="rounded-lg bg-slate-50 dark:bg-slate-800/70 p-2.5">
            <p className="text-slate-500 dark:text-slate-400">{L('মোট বিক্রয়', 'Revenue')}</p>
            <p className="font-bold text-slate-900 dark:text-slate-100">{formatBdt(activeSnap.revenue)}</p>
          </div>
          <div className="rounded-lg bg-slate-50 dark:bg-slate-800/70 p-2.5">
            <p className="text-slate-500 dark:text-slate-400">{L('মোট খরচ', 'Expenses')}</p>
            <p className="font-bold text-rose-700 dark:text-rose-400">{formatBdt(activeSnap.expense)}</p>
          </div>
          <div className="rounded-lg bg-slate-50 dark:bg-slate-800/70 p-2.5">
            <p className="text-slate-500 dark:text-slate-400">{L('নিট লাভ', 'Net Profit')}</p>
            <p className={`font-bold ${activeSnap.netProfit >= 0 ? 'text-emerald-700 dark:text-emerald-400' : 'text-rose-700 dark:text-rose-400'}`}>
              {formatBdt(activeSnap.netProfit)}
            </p>
          </div>
          <div className="rounded-lg bg-slate-50 dark:bg-slate-800/70 p-2.5">
            <p className="text-slate-500 dark:text-slate-400">{L('বর্তমান ক্যাশ+ওয়ালেট', 'Current Cash/Wallets')}</p>
            <p className="font-bold text-indigo-700 dark:text-indigo-400">{formatBdt(closingCashNow)}</p>
          </div>
        </div>
      </div>

      {/* History Table */}
      <div className="overflow-x-auto rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900">
        <table className="w-full min-w-[680px] text-left text-xs">
          <thead className="bg-slate-50 dark:bg-slate-800/70 text-[11px] font-bold uppercase text-slate-600 dark:text-slate-400">
            <tr>
              <th className="px-3 py-2.5">{L('মাস', 'Month')}</th>
              <th className="px-3 py-2.5">{L('অবস্থা', 'Status')}</th>
              <th className="px-3 py-2.5 text-right">{L('বিক্রয়', 'Revenue')}</th>
              <th className="px-3 py-2.5 text-right">{L('খরচ', 'Expense')}</th>
              <th className="px-3 py-2.5 text-right">{L('নিট লাভ', 'Net Profit')}</th>
              <th className="px-3 py-2.5 text-right">{L('ক্লোজিং ক্যাশ', 'Closing Cash')}</th>
              <th className="px-3 py-2.5">{L('নোট / কারণ', 'Notes / Reason')}</th>
              <th className="px-3 py-2.5 text-right">{L('অ্যাকশন', 'Action')}</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
            {monthSnapshots.map((m) => {
              const locked = m.lock?.status === 'locked';
              const reopened = m.lock?.status === 'reopened';
              return (
                <tr key={m.month} className="hover:bg-slate-50/70 dark:hover:bg-slate-800/50">
                  <td className="px-3 py-2.5 font-mono font-bold text-slate-900 dark:text-slate-100">{m.month}</td>
                  <td className="px-3 py-2.5">
                    {locked ? (
                      <span className="inline-flex items-center gap-1 rounded bg-rose-100 dark:bg-rose-950/60 px-2 py-0.5 font-bold text-rose-800 dark:text-rose-300">
                        <Lock className="h-3 w-3" /> {L('লক করা', 'Locked')}
                      </span>
                    ) : reopened ? (
                      <span className="inline-flex items-center gap-1 rounded bg-amber-100 dark:bg-amber-950/60 px-2 py-0.5 font-bold text-amber-800 dark:text-amber-300">
                        <Unlock className="h-3 w-3" /> {L('পুনরায় খোলা', 'Reopened')}
                      </span>
                    ) : (
                      <span className="inline-flex items-center gap-1 rounded bg-emerald-50 dark:bg-emerald-950/40 px-2 py-0.5 font-semibold text-emerald-700 dark:text-emerald-400">
                        {L('ওপেন', 'Open')}
                      </span>
                    )}
                  </td>
                  <td className="px-3 py-2.5 text-right font-semibold">
                    {formatBdt(m.lock ? m.lock.snapshotRevenue : m.revenue)}
                  </td>
                  <td className="px-3 py-2.5 text-right text-rose-700 dark:text-rose-400">
                    {formatBdt(m.lock ? m.lock.snapshotExpense : m.expense)}
                  </td>
                  <td className="px-3 py-2.5 text-right font-bold text-slate-900 dark:text-slate-100">
                    {formatBdt(m.lock ? m.lock.snapshotNetProfit : m.netProfit)}
                  </td>
                  <td className="px-3 py-2.5 text-right text-indigo-700 dark:text-indigo-400">
                    {m.lock ? formatBdt(m.lock.snapshotClosingCash) : `${curSym}—`}
                  </td>
                  <td className="px-3 py-2.5 text-slate-600 dark:text-slate-400">
                    {m.lock?.reopenReason || m.lock?.notes || '—'}
                  </td>
                  <td className="px-3 py-2.5 text-right">
                    {locked && m.lock ? (
                      <button
                        type="button"
                        onClick={() => {
                          setReopenTarget(m.lock);
                          setReopenReason('');
                        }}
                        className="inline-flex items-center gap-1 rounded-lg border border-amber-300 dark:border-amber-800 bg-amber-50 dark:bg-amber-950/40 px-2.5 py-1 font-bold text-amber-800 dark:text-amber-300 hover:bg-amber-100 dark:hover:bg-amber-900/50"
                      >
                        <Unlock className="h-3.5 w-3.5" />
                        {L('খুলুন', 'Reopen')}
                      </button>
                    ) : (
                      <button
                        type="button"
                        onClick={() => setSelectedMonth(m.month)}
                        className="rounded-lg border border-slate-200 dark:border-slate-800 px-2.5 py-1 font-semibold text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-700"
                      >
                        {L('নির্বাচন', 'Select')}
                      </button>
                    )}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>

      {/* Reopen Modal */}
      {reopenTarget && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/65 p-4">
          <div className="w-full max-w-md rounded-2xl bg-white dark:bg-slate-900 p-5 shadow-xl">
            <div className="flex items-center justify-between">
              <h3 className="text-base font-bold text-slate-900 dark:text-slate-100">
                {L(`${reopenTarget.monthLabel} মাস পুনরায় খুলুন`, `Reopen ${reopenTarget.monthLabel}`)}
              </h3>
              <button type="button" onClick={() => setReopenTarget(null)} className="text-slate-400 dark:text-slate-500 hover:text-slate-700 dark:hover:text-slate-200">
                <X className="h-5 w-5" />
              </button>
            </div>
            <p className="mt-2 text-xs text-slate-600 dark:text-slate-400">
              {L(
                'লক করা মাস পুনরায় খোলার কারণ অডিট লগে সেভ থাকবে।',
                'The reason for reopening this locked period will be logged permanently in the audit trail.'
              )}
            </p>
            <textarea
              rows={3}
              value={reopenReason}
              onChange={(e) => setReopenReason(e.target.value)}
              placeholder={L('কারণ লিখুন...', 'Enter reason for reopening...')}
              className="mt-3 w-full rounded-lg border border-slate-300 dark:border-slate-700 px-3 py-2 text-sm"
            />
            <div className="mt-4 flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setReopenTarget(null)}
                className="rounded-lg border border-slate-300 dark:border-slate-700 px-4 py-2 text-xs font-bold text-slate-700 dark:text-slate-300"
              >
                {L('বাতিল', 'Cancel')}
              </button>
              <button
                type="button"
                disabled={busy}
                onClick={handleReopen}
                className="rounded-lg bg-amber-600 px-4 py-2 text-xs font-bold text-white hover:bg-amber-700 disabled:opacity-50"
              >
                {L('নিশ্চিত করুন', 'Confirm Reopen')}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

// ==================================================================
// 2. Post-Dated Cheques (PDC) & Bank Statement CSV Auto-Matcher
// ==================================================================
interface PdcPanelProps {
  lang: LangCode;
  orgId: string;
  uid: string;
  userName: string;
  pdcCheques: PdcCheque[];
  dealers: Dealer[];
  suppliers: Supplier[];
  onRefresh: () => Promise<void>;
  notify: (msg: string, isErr?: boolean) => void;
}

export function PdcBankReconciliationPanel({
  lang,
  orgId,
  uid,
  userName,
  pdcCheques,
  dealers,
  suppliers,
  onRefresh,
  notify,
}: PdcPanelProps) {
  const L = makeL(lang);
  const fileRef = useRef<HTMLInputElement>(null);
  const [statusFilter, setStatusFilter] = useState<'all' | PdcCheque['status']>('all');
  const [addOpen, setAddOpen] = useState(false);
  const [bounceTarget, setBounceTarget] = useState<PdcCheque | null>(null);
  const [bounceReason, setBounceReason] = useState('');
  const [deleteTarget, setDeleteTarget] = useState<PdcCheque | null>(null);
  const [busy, setBusy] = useState(false);
  const [bankMatches, setBankMatches] = useState<Array<{ cheque: PdcCheque; csvLine: string; matchedBy: string }> | null>(null);

  const [direction, setDirection] = useState<PdcDirection>('receivable');
  const [partyType, setPartyType] = useState<PdcPartyType>('dealer');
  const [partyId, setPartyId] = useState('');
  const [partyName, setPartyName] = useState('');
  const [chequeNo, setChequeNo] = useState('');
  const [bankName, setBankName] = useState('');
  const [branchName, setBranchName] = useState('');
  const [amount, setAmount] = useState('');
  const [issueDate, setIssueDate] = useState(getLocalDateStr());
  const [maturityDate, setMaturityDate] = useState(getLocalDateStr());
  const [depositMethod, setDepositMethod] = useState<LedgerPaymentMethod>('Bank Transfer');
  const [syncCashbook, setSyncCashbook] = useState(true);
  const [notes, setNotes] = useState('');

  useBackHandler(addOpen, () => setAddOpen(false));
  useBackHandler(Boolean(bounceTarget), () => setBounceTarget(null));
  useBackHandler(Boolean(deleteTarget), () => setDeleteTarget(null));
  useBackHandler(Boolean(bankMatches), () => setBankMatches(null));

  const todayMs = useMemo(() => {
    const d = new Date();
    return new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime();
  }, []);

  const stats = useMemo(() => {
    let pendingRec = 0;
    let pendingPay = 0;
    let dueSoonCount = 0;
    let bouncedCount = 0;
    for (const c of pdcCheques) {
      if (c.status === 'pending' || c.status === 'deposited') {
        if (c.direction === 'receivable') pendingRec += c.amount;
        else pendingPay += c.amount;
        const [y, m, d] = c.maturityDate.split('-').map(Number);
        if (y && m && d) {
          const diff = (new Date(y, m - 1, d).getTime() - todayMs) / 86400000;
          if (diff <= 7) dueSoonCount += 1;
        }
      }
      if (c.status === 'bounced') bouncedCount += 1;
    }
    return { pendingRec, pendingPay, dueSoonCount, bouncedCount };
  }, [pdcCheques, todayMs]);

  const filtered = useMemo(
    () => pdcCheques.filter((c) => statusFilter === 'all' || c.status === statusFilter),
    [pdcCheques, statusFilter]
  );

  const handleSave = async () => {
    const amt = parseFlexibleNumber(amount);
    const resolvedName =
      partyType === 'dealer' && partyId
        ? dealers.find((d) => d.id === partyId)?.shopName || dealers.find((d) => d.id === partyId)?.name || partyName
        : partyType === 'supplier' && partyId
        ? suppliers.find((s) => s.id === partyId)?.shopName || suppliers.find((s) => s.id === partyId)?.name || partyName
        : partyName;
    if (!chequeNo.trim() || !bankName.trim() || !resolvedName.trim() || amt <= 0) {
      notify(L('ব্যাংক, চেক নম্বর, পার্টি ও সঠিক টাকা দিন', 'Fill bank, cheque no, party, and positive amount'), true);
      return;
    }
    setBusy(true);
    try {
      await savePdcCheque({
        orgId,
        cheque: {
          direction,
          partyType,
          partyId: partyType === 'other' ? undefined : partyId || undefined,
          partyName: resolvedName.trim(),
          chequeNo: chequeNo.trim(),
          bankName: bankName.trim(),
          branchName: branchName.trim() || undefined,
          amount: amt,
          issueDate,
          maturityDate,
          status: 'pending',
          depositMethod,
          syncCashbook,
          notes: notes.trim() || undefined,
        },
        uid,
        userName,
      });
      setAddOpen(false);
      setChequeNo('');
      setBankName('');
      setBranchName('');
      setAmount('');
      setPartyId('');
      setPartyName('');
      setNotes('');
      await onRefresh();
      notify(L('চেক সংরক্ষণ হয়েছে', 'PDC cheque saved'));
    } catch (err) {
      notify(formatUserError(err, lang), true);
    } finally {
      setBusy(false);
    }
  };

  const handleTransition = async (cheque: PdcCheque, nextStatus: PdcCheque['status'], reason?: string) => {
    setBusy(true);
    try {
      await transitionPdcStatus({
        orgId,
        cheque,
        nextStatus,
        clearedDate: nextStatus === 'cleared' ? getLocalDateStr() : undefined,
        bounceReason: reason,
        uid,
        userName,
      });
      setBounceTarget(null);
      setBounceReason('');
      await onRefresh();
      notify(
        nextStatus === 'cleared'
          ? L('চেক ক্লিয়ার হয়ে ক্যাশবুক ও বাকি আপডেট হয়েছে', 'Cheque cleared; cashbook & due synced')
          : nextStatus === 'bounced'
          ? L('চেক বাউন্স হিসেবে চিহ্নিত হয়েছে', 'Cheque marked bounced; due restored')
          : L('চেকের স্ট্যাটাস আপডেট হয়েছে', 'Cheque status updated')
      );
    } catch (err) {
      notify(formatUserError(err, lang), true);
    } finally {
      setBusy(false);
    }
  };

  const handleCsvMatch = async (file: File) => {
    try {
      const text = await file.text();
      const rows = parseCsvRows(text).filter((r) => r.some((c) => c.trim() !== ''));
      const openCheques = pdcCheques.filter((c) => c.status === 'pending' || c.status === 'deposited');
      const matches: Array<{ cheque: PdcCheque; csvLine: string; matchedBy: string }> = [];
      const seen = new Set<string>();
      for (const row of rows) {
        const line = row.join(' | ');
        const lower = line.toLowerCase();
        for (const chq of openCheques) {
          if (seen.has(chq.id)) continue;
          if (chq.chequeNo.length >= 4 && lower.includes(chq.chequeNo.toLowerCase())) {
            seen.add(chq.id);
            matches.push({ cheque: chq, csvLine: line.slice(0, 120), matchedBy: L('চেক নম্বর', 'Cheque No') });
            continue;
          }
          const hasAmount = row.some((cell) => {
            const n = parseFlexibleNumber(cell);
            return n > 0 && Math.abs(n - chq.amount) < 0.01;
          });
          if (hasAmount) {
            seen.add(chq.id);
            matches.push({ cheque: chq, csvLine: line.slice(0, 120), matchedBy: L('টাকার অংক', 'Amount') });
          }
        }
      }
      setBankMatches(matches);
    } catch (err) {
      notify(formatUserError(err, lang), true);
    } finally {
      if (fileRef.current) fileRef.current.value = '';
    }
  };

  const handleExport = () => {
    exportCsvFile(
      `pdc-cheques-${getLocalDateStr()}.csv`,
      ['Direction', 'Party', 'Bank', 'Cheque No', 'Amount', 'Issue Date', 'Maturity Date', 'Status', 'Notes'],
      filtered.map((c) => [
        c.direction,
        c.partyName,
        c.bankName,
        c.chequeNo,
        c.amount,
        c.issueDate,
        c.maturityDate,
        c.status,
        c.bounceReason || c.notes || '',
      ])
    );
  };

  return (
    <div className="space-y-4">
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
        <div className="rounded-xl border border-emerald-200 dark:border-emerald-900/70 bg-emerald-50/70 dark:bg-emerald-950/35 p-3">
          <p className="text-[11px] font-bold text-emerald-700 dark:text-emerald-400">{L('পাওনা পেন্ডিং চেক', 'Pending Receivable')}</p>
          <p className="mt-1 text-lg font-extrabold text-emerald-900 dark:text-emerald-200">{formatBdt(stats.pendingRec)}</p>
        </div>
        <div className="rounded-xl border border-amber-200 dark:border-amber-900/70 bg-amber-50/70 dark:bg-amber-950/35 p-3">
          <p className="text-[11px] font-bold text-amber-700 dark:text-amber-400">{L('দেনা পেন্ডিং চেক', 'Pending Payable')}</p>
          <p className="mt-1 text-lg font-extrabold text-amber-900 dark:text-amber-200">{formatBdt(stats.pendingPay)}</p>
        </div>
        <div className="rounded-xl border border-indigo-200 dark:border-indigo-900/70 bg-indigo-50/70 dark:bg-indigo-950/35 p-3">
          <p className="text-[11px] font-bold text-indigo-700 dark:text-indigo-400">{L('৭ দিনে মেয়াদোত্তীর্ণ', 'Due Within 7 Days')}</p>
          <p className="mt-1 text-lg font-extrabold text-indigo-900 dark:text-indigo-200">{stats.dueSoonCount}</p>
        </div>
        <div className="rounded-xl border border-rose-200 dark:border-rose-900/70 bg-rose-50/70 dark:bg-rose-950/35 p-3">
          <p className="text-[11px] font-bold text-rose-700 dark:text-rose-400">{L('বাউন্স চেক', 'Bounced Cheques')}</p>
          <p className="mt-1 text-lg font-extrabold text-rose-900 dark:text-rose-200">{stats.bouncedCount}</p>
        </div>
      </div>

      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap gap-1.5">
          {(['all', 'pending', 'deposited', 'cleared', 'bounced', 'cancelled'] as const).map((st) => (
            <button
              key={st}
              type="button"
              onClick={() => setStatusFilter(st)}
              className={`rounded-lg px-2.5 py-1.5 text-xs font-bold capitalize ${
                statusFilter === st ? 'bg-slate-900 dark:bg-blue-600 text-white' : 'bg-white dark:bg-slate-900 text-slate-600 dark:text-slate-400 border border-slate-200 dark:border-slate-800 hover:bg-slate-50 dark:hover:bg-slate-800'
              }`}
            >
              {st}
            </button>
          ))}
        </div>
        <div className="flex flex-wrap gap-2">
          <input
            ref={fileRef}
            type="file"
            accept=".csv,text/csv"
            className="hidden"
            onChange={(e) => {
              const f = e.target.files?.[0];
              if (f) handleCsvMatch(f);
            }}
          />
          <button
            type="button"
            onClick={() => fileRef.current?.click()}
            className="inline-flex items-center gap-1.5 rounded-lg border border-indigo-300 dark:border-indigo-800 bg-indigo-50 dark:bg-indigo-950/40 px-3 py-1.5 text-xs font-bold text-indigo-800 dark:text-indigo-300 hover:bg-indigo-100 dark:hover:bg-indigo-900/50"
          >
            <FileSpreadsheet className="h-3.5 w-3.5" />
            {L('ব্যাংক CSV মেলান', 'Match Bank CSV')}
          </button>
          <button
            type="button"
            onClick={handleExport}
            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-1.5 text-xs font-bold text-slate-700 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800"
          >
            <Download className="h-3.5 w-3.5" />
            CSV
          </button>
          <button
            type="button"
            onClick={() => setAddOpen(true)}
            className="inline-flex items-center gap-1.5 rounded-lg bg-slate-900 dark:bg-blue-600 px-3 py-1.5 text-xs font-bold text-white hover:bg-slate-800 dark:hover:bg-blue-700"
          >
            <Plus className="h-3.5 w-3.5" />
            {L('নতুন চেক যোগ করুন', 'Add PDC Cheque')}
          </button>
        </div>
      </div>

      <div className="overflow-x-auto rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900">
        <table className="w-full min-w-[780px] text-left text-xs">
          <thead className="bg-slate-50 dark:bg-slate-800/70 text-[11px] font-bold uppercase text-slate-600 dark:text-slate-400">
            <tr>
              <th className="px-3 py-2.5">{L('ধরন', 'Type')}</th>
              <th className="px-3 py-2.5">{L('পার্টি', 'Party')}</th>
              <th className="px-3 py-2.5">{L('ব্যাংক ও চেক নং', 'Bank & Cheque')}</th>
              <th className="px-3 py-2.5 text-right">{L('টাকা', 'Amount')}</th>
              <th className="px-3 py-2.5">{L('মেয়াদ (Maturity)', 'Maturity')}</th>
              <th className="px-3 py-2.5">{L('স্ট্যাটাস', 'Status')}</th>
              <th className="px-3 py-2.5 text-right">{L('অ্যাকশন', 'Actions')}</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
            {filtered.length === 0 ? (
              <tr>
                <td colSpan={7} className="px-4 py-8 text-center text-slate-500 dark:text-slate-400">
                  {L('কোনো পোস্ট-ডেটেড চেক নেই।', 'No post-dated cheques recorded yet.')}
                </td>
              </tr>
            ) : (
              filtered.map((c) => (
                <tr key={c.id} className="hover:bg-slate-50/70 dark:hover:bg-slate-800/50">
                  <td className="px-3 py-2.5">
                    <span
                      className={`rounded px-2 py-0.5 font-bold ${
                        c.direction === 'receivable'
                          ? 'bg-emerald-50 dark:bg-emerald-950/40 text-emerald-700 dark:text-emerald-400'
                          : 'bg-amber-50 dark:bg-amber-950/40 text-amber-800 dark:text-amber-300'
                      }`}
                    >
                      {c.direction === 'receivable' ? L('পাওনা', 'Receivable') : L('দেনা', 'Payable')}
                    </span>
                  </td>
                  <td className="px-3 py-2.5 font-semibold text-slate-900 dark:text-slate-100">
                    {c.partyName}
                    <div className="text-[10px] font-normal text-slate-500 dark:text-slate-400 uppercase">{c.partyType}</div>
                  </td>
                  <td className="px-3 py-2.5">
                    <div className="font-semibold text-slate-800 dark:text-slate-200">{c.bankName}</div>
                    <div className="font-mono text-[11px] text-slate-500 dark:text-slate-400">#{c.chequeNo}</div>
                  </td>
                  <td className="px-3 py-2.5 text-right font-bold text-slate-900 dark:text-slate-100">{formatBdt(c.amount)}</td>
                  <td className="px-3 py-2.5 font-mono text-slate-700 dark:text-slate-300">{c.maturityDate}</td>
                  <td className="px-3 py-2.5">
                    <span
                      className={`rounded px-2 py-0.5 font-bold capitalize ${
                        c.status === 'cleared'
                          ? 'bg-emerald-100 dark:bg-emerald-950/60 text-emerald-800 dark:text-emerald-300'
                          : c.status === 'bounced'
                          ? 'bg-rose-100 dark:bg-rose-950/60 text-rose-800 dark:text-rose-300'
                          : c.status === 'deposited'
                          ? 'bg-indigo-100 dark:bg-indigo-950/60 text-indigo-800 dark:text-indigo-300'
                          : c.status === 'cancelled'
                          ? 'bg-slate-200 dark:bg-slate-700 text-slate-700 dark:text-slate-300'
                          : 'bg-amber-100 dark:bg-amber-950/60 text-amber-800 dark:text-amber-300'
                      }`}
                    >
                      {c.status}
                    </span>
                    {c.bounceReason && <div className="mt-0.5 text-[10px] text-rose-700 dark:text-rose-400">{c.bounceReason}</div>}
                  </td>
                  <td className="px-3 py-2.5">
                    <div className="flex items-center justify-end gap-1.5">
                      {c.status === 'pending' && (
                        <button
                          type="button"
                          disabled={busy}
                          onClick={() => handleTransition(c, 'deposited')}
                          className="rounded border border-indigo-200 dark:border-indigo-900/70 bg-indigo-50 dark:bg-indigo-950/40 px-2 py-1 font-bold text-indigo-700 dark:text-indigo-400 hover:bg-indigo-100 dark:hover:bg-indigo-900/50"
                        >
                          {L('ডিপোজিট', 'Deposit')}
                        </button>
                      )}
                      {(c.status === 'pending' || c.status === 'deposited') && (
                        <>
                          <button
                            type="button"
                            disabled={busy}
                            onClick={() => handleTransition(c, 'cleared')}
                            className="rounded border border-emerald-200 dark:border-emerald-900/70 bg-emerald-50 dark:bg-emerald-950/40 px-2 py-1 font-bold text-emerald-700 dark:text-emerald-400 hover:bg-emerald-100 dark:hover:bg-emerald-900/50"
                          >
                            {L('ক্লিয়ার', 'Clear')}
                          </button>
                          <button
                            type="button"
                            disabled={busy}
                            onClick={() => {
                              setBounceTarget(c);
                              setBounceReason('');
                            }}
                            className="rounded border border-rose-200 dark:border-rose-900/70 bg-rose-50 dark:bg-rose-950/40 px-2 py-1 font-bold text-rose-700 dark:text-rose-400 hover:bg-rose-100 dark:hover:bg-rose-900/50"
                          >
                            {L('বাউন্স', 'Bounce')}
                          </button>
                        </>
                      )}
                      {c.status === 'cleared' && (
                        <button
                          type="button"
                          disabled={busy}
                          onClick={() => {
                            setBounceTarget(c);
                            setBounceReason('Returned dishonored after clearing');
                          }}
                          className="rounded border border-rose-200 dark:border-rose-900/70 bg-rose-50 dark:bg-rose-950/40 px-2 py-1 font-bold text-rose-700 dark:text-rose-400 hover:bg-rose-100 dark:hover:bg-rose-900/50"
                        >
                          {L('বাউন্স রিভার্স', 'Mark Bounced')}
                        </button>
                      )}
                      <button
                        type="button"
                        disabled={busy}
                        onClick={() => setDeleteTarget(c)}
                        className="rounded p-1 text-slate-400 dark:text-slate-500 hover:bg-rose-50 dark:hover:bg-rose-950/50 hover:text-rose-700 dark:hover:text-rose-400"
                        title={L('মুছুন', 'Delete')}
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

      {/* Add PDC Modal */}
      {addOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/65 p-4">
          <div className="max-h-[90vh] w-full max-w-lg overflow-y-auto rounded-2xl bg-white dark:bg-slate-900 p-5 shadow-xl">
            <div className="flex items-center justify-between">
              <h3 className="flex items-center gap-2 text-base font-bold text-slate-900 dark:text-slate-100">
                <Landmark className="h-4 w-4 text-indigo-600 dark:text-indigo-400" />
                {L('নতুন পোস্ট-ডেটেড চেক (PDC)', 'New Post-Dated Cheque')}
              </h3>
              <button type="button" onClick={() => setAddOpen(false)} className="text-slate-400 dark:text-slate-500 hover:text-slate-700 dark:hover:text-slate-200">
                <X className="h-5 w-5" />
              </button>
            </div>
            <div className="mt-4 grid grid-cols-1 gap-3 text-xs sm:grid-cols-2">
              <label className="font-semibold text-slate-700 dark:text-slate-300">
                {L('চেকের ধরন', 'Direction')}
                <select
                  value={direction}
                  onChange={(e) => {
                    const v = e.target.value as PdcDirection;
                    setDirection(v);
                    setPartyType(v === 'receivable' ? 'dealer' : 'supplier');
                    setPartyId('');
                  }}
                  className="mt-1 w-full rounded-lg border border-slate-300 dark:border-slate-700 px-3 py-2 text-sm"
                >
                  <option value="receivable">{L('পাওনা (কাস্টমার/ডিলার থেকে)', 'Receivable (From Dealer)')}</option>
                  <option value="payable">{L('দেনা (সাপ্লায়ার/খরচ প্রদান)', 'Payable (To Supplier/Other)')}</option>
                </select>
              </label>
              <label className="font-semibold text-slate-700 dark:text-slate-300">
                {L('পার্টি ধরন', 'Party Type')}
                <select
                  value={partyType}
                  onChange={(e) => {
                    setPartyType(e.target.value as PdcPartyType);
                    setPartyId('');
                  }}
                  className="mt-1 w-full rounded-lg border border-slate-300 dark:border-slate-700 px-3 py-2 text-sm"
                >
                  <option value="dealer">{L('ডিলার', 'Dealer')}</option>
                  <option value="supplier">{L('সাপ্লায়ার', 'Supplier')}</option>
                  <option value="other">{L('অন্যান্য', 'Other')}</option>
                </select>
              </label>
              {partyType === 'dealer' ? (
                <label className="font-semibold text-slate-700 dark:text-slate-300 sm:col-span-2">
                  {L('ডিলার নির্বাচন করুন', 'Select Dealer')}
                  <select
                    value={partyId}
                    onChange={(e) => setPartyId(e.target.value)}
                    className="mt-1 w-full rounded-lg border border-slate-300 dark:border-slate-700 px-3 py-2 text-sm"
                  >
                    <option value="">{L('-- নির্বাচন করুন --', '-- Select Dealer --')}</option>
                    {dealers.map((d) => (
                      <option key={d.id} value={d.id}>
                        {d.shopName || d.name} ({formatBdt(d.currentDue || 0)})
                      </option>
                    ))}
                  </select>
                </label>
              ) : partyType === 'supplier' ? (
                <label className="font-semibold text-slate-700 dark:text-slate-300 sm:col-span-2">
                  {L('সাপ্লায়ার নির্বাচন করুন', 'Select Supplier')}
                  <select
                    value={partyId}
                    onChange={(e) => setPartyId(e.target.value)}
                    className="mt-1 w-full rounded-lg border border-slate-300 dark:border-slate-700 px-3 py-2 text-sm"
                  >
                    <option value="">{L('-- নির্বাচন করুন --', '-- Select Supplier --')}</option>
                    {suppliers.map((s) => (
                      <option key={s.id} value={s.id}>
                        {s.shopName || s.name} ({formatBdt(s.currentDue || 0)})
                      </option>
                    ))}
                  </select>
                </label>
              ) : (
                <label className="font-semibold text-slate-700 dark:text-slate-300 sm:col-span-2">
                  {L('পার্টির নাম', 'Party Name')}
                  <input
                    type="text"
                    value={partyName}
                    onChange={(e) => setPartyName(e.target.value)}
                    className="mt-1 w-full rounded-lg border border-slate-300 dark:border-slate-700 px-3 py-2 text-sm"
                  />
                </label>
              )}
              <label className="font-semibold text-slate-700 dark:text-slate-300">
                {L('ব্যাংকের নাম', 'Bank Name')}
                <input
                  type="text"
                  value={bankName}
                  onChange={(e) => setBankName(e.target.value)}
                  placeholder="DBBL / City Bank / Islami Bank"
                  className="mt-1 w-full rounded-lg border border-slate-300 dark:border-slate-700 px-3 py-2 text-sm"
                />
              </label>
              <label className="font-semibold text-slate-700 dark:text-slate-300">
                {L('চেক নম্বর', 'Cheque Number')}
                <input
                  type="text"
                  value={chequeNo}
                  onChange={(e) => setChequeNo(e.target.value)}
                  placeholder="CHQ-123456"
                  className="mt-1 w-full rounded-lg border border-slate-300 dark:border-slate-700 px-3 py-2 text-sm font-mono"
                />
              </label>
              <label className="font-semibold text-slate-700 dark:text-slate-300">
                {L('শাখা (ঐচ্ছিক)', 'Branch (optional)')}
                <input
                  type="text"
                  value={branchName}
                  onChange={(e) => setBranchName(e.target.value)}
                  className="mt-1 w-full rounded-lg border border-slate-300 dark:border-slate-700 px-3 py-2 text-sm"
                />
              </label>
              <label className="font-semibold text-slate-700 dark:text-slate-300">
                {L('টাকার অংক', 'Amount')}
                <input
                  type="number"
                  min="0"
                  step="any"
                  value={amount}
                  onChange={(e) => setAmount(e.target.value)}
                  className="mt-1 w-full rounded-lg border border-slate-300 dark:border-slate-700 px-3 py-2 text-sm font-bold"
                />
              </label>
              <label className="font-semibold text-slate-700 dark:text-slate-300">
                {L('ইস্যু তারিখ', 'Issue Date')}
                <input
                  type="date"
                  value={issueDate}
                  onChange={(e) => setIssueDate(e.target.value)}
                  className="mt-1 w-full rounded-lg border border-slate-300 dark:border-slate-700 px-3 py-2 text-sm"
                />
              </label>
              <label className="font-semibold text-slate-700 dark:text-slate-300">
                {L('মেয়াদ / ক্লিয়ারিং তারিখ', 'Maturity Date')}
                <input
                  type="date"
                  value={maturityDate}
                  onChange={(e) => setMaturityDate(e.target.value)}
                  className="mt-1 w-full rounded-lg border border-slate-300 dark:border-slate-700 px-3 py-2 text-sm"
                />
              </label>
              <label className="font-semibold text-slate-700 dark:text-slate-300">
                {L('ক্লিয়ারিং ওয়ালেট', 'Clearing Wallet')}
                <select
                  value={depositMethod}
                  onChange={(e) => setDepositMethod(e.target.value as LedgerPaymentMethod)}
                  className="mt-1 w-full rounded-lg border border-slate-300 dark:border-slate-700 px-3 py-2 text-sm"
                >
                  <option value="Bank Transfer">Bank Transfer</option>
                  <option value="Cash">Cash</option>
                  <option value="bKash">bKash</option>
                  <option value="Nagad">Nagad</option>
                </select>
              </label>
              <label className="flex items-center gap-2 pt-5 font-semibold text-slate-700 dark:text-slate-300">
                <input
                  type="checkbox"
                  checked={syncCashbook}
                  onChange={(e) => setSyncCashbook(e.target.checked)}
                />
                {L('ক্লিয়ার হলে ক্যাশবুকে অটো এন্ট্রি', 'Auto-post to Cashbook on clear')}
              </label>
              <label className="font-semibold text-slate-700 dark:text-slate-300 sm:col-span-2">
                {L('নোট (ঐচ্ছিক)', 'Notes (optional)')}
                <input
                  type="text"
                  value={notes}
                  onChange={(e) => setNotes(e.target.value)}
                  className="mt-1 w-full rounded-lg border border-slate-300 dark:border-slate-700 px-3 py-2 text-sm"
                />
              </label>
            </div>
            <div className="mt-5 flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setAddOpen(false)}
                className="rounded-lg border border-slate-300 dark:border-slate-700 px-4 py-2 text-xs font-bold text-slate-700 dark:text-slate-300"
              >
                {L('বাতিল', 'Cancel')}
              </button>
              <button
                type="button"
                disabled={busy}
                onClick={handleSave}
                className="rounded-lg bg-slate-900 dark:bg-blue-600 px-4 py-2 text-xs font-bold text-white hover:bg-slate-800 dark:hover:bg-blue-700 disabled:opacity-50"
              >
                {L('সংরক্ষণ করুন', 'Save Cheque')}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Bank CSV Match Modal */}
      {bankMatches && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/65 p-4">
          <div className="max-h-[85vh] w-full max-w-2xl overflow-y-auto rounded-2xl bg-white dark:bg-slate-900 p-5 shadow-xl">
            <div className="flex items-center justify-between">
              <h3 className="text-base font-bold text-slate-900 dark:text-slate-100">
                {L(`ব্যাংক CSV ম্যাচিং ফলাফল (${bankMatches.length})`, `Bank CSV Match Results (${bankMatches.length})`)}
              </h3>
              <button type="button" onClick={() => setBankMatches(null)} className="text-slate-400 dark:text-slate-500 hover:text-slate-700 dark:hover:text-slate-200">
                <X className="h-5 w-5" />
              </button>
            </div>
            {bankMatches.length === 0 ? (
              <p className="py-8 text-center text-sm text-slate-500 dark:text-slate-400">
                {L('এই CSV-তে কোনো পেন্ডিং চেক নম্বর বা সমপরিমাণ টাকা মেলেনি।', 'No pending cheques matched by cheque number or amount in this CSV.')}
              </p>
            ) : (
              <div className="mt-4 space-y-2.5">
                {bankMatches.map((m) => (
                  <div key={m.cheque.id} className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-emerald-200 dark:border-emerald-900/70 bg-emerald-50/50 dark:bg-emerald-950/30 p-3 text-xs">
                    <div className="min-w-0 flex-1">
                      <p className="font-bold text-slate-900 dark:text-slate-100">
                        {m.cheque.bankName} #{m.cheque.chequeNo} · {formatBdt(m.cheque.amount)} ({m.cheque.partyName})
                      </p>
                      <p className="mt-0.5 truncate text-[11px] text-slate-600 dark:text-slate-400">
                        {L('ম্যাচ হয়েছে:', 'Matched by:')} <span className="font-bold">{m.matchedBy}</span> · {m.csvLine}
                      </p>
                    </div>
                    <button
                      type="button"
                      disabled={busy}
                      onClick={async () => {
                        await handleTransition(m.cheque, 'cleared');
                        setBankMatches((prev) => (prev ? prev.filter((x) => x.cheque.id !== m.cheque.id) : null));
                      }}
                      className="rounded-lg bg-emerald-600 px-3 py-1.5 font-bold text-white hover:bg-emerald-700"
                    >
                      <CheckCircle2 className="mr-1 inline h-3.5 w-3.5" />
                      {L('ক্লিয়ার করুন', 'Mark Cleared')}
                    </button>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      )}

      {/* Bounce Reason Modal */}
      {bounceTarget && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/65 p-4">
          <div className="w-full max-w-md rounded-2xl bg-white dark:bg-slate-900 p-5 shadow-xl">
            <h3 className="text-base font-bold text-rose-700 dark:text-rose-400">
              {L('চেক বাউন্স নিশ্চিত করুন', 'Confirm Cheque Bounce')}
            </h3>
            <p className="mt-1 text-xs text-slate-600 dark:text-slate-400">
              #{bounceTarget.chequeNo} · {bounceTarget.partyName} · {formatBdt(bounceTarget.amount)}
              {bounceTarget.status === 'cleared'
                ? L(' — ক্লিয়ার হওয়া ক্যাশবুক এন্ট্রি মুছে বাকি ফিরিয়ে আনা হবে।', ' — linked cashbook entry will be reversed and party due restored.')
                : ''}
            </p>
            <input
              type="text"
              value={bounceReason}
              onChange={(e) => setBounceReason(e.target.value)}
              placeholder={L('যেমন: অপর্যাপ্ত ব্যালেন্স / স্বাক্ষর অমিল', 'e.g. Insufficient funds / Signature mismatch')}
              className="mt-3 w-full rounded-lg border border-slate-300 dark:border-slate-700 px-3 py-2 text-sm"
            />
            <div className="mt-4 flex justify-end gap-2">
              <button type="button" onClick={() => setBounceTarget(null)} className="rounded-lg border border-slate-300 dark:border-slate-700 px-4 py-2 text-xs font-bold">
                {L('বাতিল', 'Cancel')}
              </button>
              <button
                type="button"
                disabled={busy}
                onClick={() => handleTransition(bounceTarget, 'bounced', bounceReason)}
                className="rounded-lg bg-rose-600 px-4 py-2 text-xs font-bold text-white hover:bg-rose-700"
              >
                {L('বাউন্স মার্ক করুন', 'Mark Bounced')}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Delete Confirm Modal */}
      {deleteTarget && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/65 p-4">
          <div className="w-full max-w-sm rounded-2xl bg-white dark:bg-slate-900 p-5 shadow-xl">
            <h3 className="text-base font-bold text-slate-900 dark:text-slate-100">{L('চেকটি মুছবেন?', 'Delete Cheque?')}</h3>
            <p className="mt-1 text-xs text-slate-600 dark:text-slate-400">
              {deleteTarget.bankName} #{deleteTarget.chequeNo} · {formatBdt(deleteTarget.amount)}
            </p>
            <div className="mt-4 flex justify-end gap-2">
              <button type="button" onClick={() => setDeleteTarget(null)} className="rounded-lg border border-slate-300 dark:border-slate-700 px-4 py-2 text-xs font-bold">
                {L('না', 'Cancel')}
              </button>
              <button
                type="button"
                disabled={busy}
                onClick={async () => {
                  setBusy(true);
                  try {
                    await deletePdcCheque({ orgId, cheque: deleteTarget, uid, userName });
                    setDeleteTarget(null);
                    await onRefresh();
                    notify(L('চেক মুছে ফেলা হয়েছে', 'Cheque deleted'));
                  } catch (err) {
                    notify(formatUserError(err, lang), true);
                  } finally {
                    setBusy(false);
                  }
                }}
                className="rounded-lg bg-rose-600 px-4 py-2 text-xs font-bold text-white hover:bg-rose-700"
              >
                {L('হ্যাঁ, মুছুন', 'Delete')}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

// ==================================================================
// 3. AR / AP Aging & Dealer Credit Risk Scoring Panel
// ==================================================================
interface AgingRiskPanelProps {
  lang: LangCode;
  dealers: Dealer[];
  suppliers: Supplier[];
  sales: SaleMemo[];
  purchases: LocalPurchase[];
  pdcCheques: PdcCheque[];
}

export function AgingRiskPanel({
  lang,
  dealers,
  suppliers,
  sales,
  purchases,
  pdcCheques,
}: AgingRiskPanelProps) {
  const L = makeL(lang);
  const [mode, setMode] = useState<'ar' | 'ap'>('ar');
  const [gradeFilter, setGradeFilter] = useState<'ALL' | 'A' | 'B' | 'C' | 'D'>('ALL');
  const [search, setSearch] = useState('');

  const rows: AgingPartyRow[] = useMemo(() => {
    const base =
      mode === 'ar'
        ? computeArAging(dealers, sales, pdcCheques)
        : computeApAging(suppliers, purchases, pdcCheques);
    const q = search.trim().toLowerCase();
    return base.filter((r) => {
      if (gradeFilter !== 'ALL' && r.riskGrade !== gradeFilter) return false;
      if (q && !`${r.name} ${r.shopName} ${r.phone}`.toLowerCase().includes(q)) return false;
      return true;
    });
  }, [mode, dealers, suppliers, sales, purchases, pdcCheques, gradeFilter, search]);

  const totals = useMemo(
    () =>
      rows.reduce(
        (acc, r) => ({
          total: acc.total + r.totalDue,
          b0: acc.b0 + r.bucket0to30,
          b31: acc.b31 + r.bucket31to60,
          b61: acc.b61 + r.bucket61to90,
          b90: acc.b90 + r.bucket90Plus,
        }),
        { total: 0, b0: 0, b31: 0, b61: 0, b90: 0 }
      ),
    [rows]
  );

  const handleExport = () => {
    exportCsvFile(
      `${mode}-aging-risk-${getLocalDateStr()}.csv`,
      ['Party', 'Shop', 'Phone', 'Total Due', '0-30 Days', '31-60 Days', '61-90 Days', '90+ Days', 'Oldest Days', 'Bounced PDC', 'Risk Grade', 'Risk Score'],
      rows.map((r) => [
        r.name,
        r.shopName,
        r.phone,
        r.totalDue,
        r.bucket0to30,
        r.bucket31to60,
        r.bucket61to90,
        r.bucket90Plus,
        r.oldestDueDays,
        r.bouncedCheques,
        r.riskGrade,
        r.riskScore,
      ])
    );
  };

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex gap-1.5">
          <button
            type="button"
            onClick={() => setMode('ar')}
            className={`rounded-lg px-3 py-1.5 text-xs font-bold ${mode === 'ar' ? 'bg-slate-900 dark:bg-blue-600 text-white' : 'border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-300'}`}
          >
            {L('AR · ডিলার পাওনা বকেয়া', 'AR · Dealer Receivables')}
          </button>
          <button
            type="button"
            onClick={() => setMode('ap')}
            className={`rounded-lg px-3 py-1.5 text-xs font-bold ${mode === 'ap' ? 'bg-slate-900 dark:bg-blue-600 text-white' : 'border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-300'}`}
          >
            {L('AP · সাপ্লায়ার দেনা বকেয়া', 'AP · Supplier Payables')}
          </button>
        </div>
        <button
          type="button"
          onClick={handleExport}
          className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-1.5 text-xs font-bold text-slate-700 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800"
        >
          <Download className="h-3.5 w-3.5" /> CSV
        </button>
      </div>

      <div className="grid grid-cols-2 gap-3 sm:grid-cols-5">
        <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-3">
          <p className="text-[11px] font-bold text-slate-500 dark:text-slate-400">{L('মোট বকেয়া', 'Total Open')}</p>
          <p className="mt-1 text-base font-extrabold text-slate-900 dark:text-slate-100">{formatBdt(totals.total)}</p>
        </div>
        <div className="rounded-xl border border-emerald-200 dark:border-emerald-900/70 bg-emerald-50/70 dark:bg-emerald-950/35 p-3">
          <p className="text-[11px] font-bold text-emerald-700 dark:text-emerald-400">0–30 {L('দিন', 'Days')}</p>
          <p className="mt-1 text-base font-extrabold text-emerald-900 dark:text-emerald-200">{formatBdt(totals.b0)}</p>
        </div>
        <div className="rounded-xl border border-amber-200 dark:border-amber-900/70 bg-amber-50/70 dark:bg-amber-950/35 p-3">
          <p className="text-[11px] font-bold text-amber-700 dark:text-amber-400">31–60 {L('দিন', 'Days')}</p>
          <p className="mt-1 text-base font-extrabold text-amber-900 dark:text-amber-200">{formatBdt(totals.b31)}</p>
        </div>
        <div className="rounded-xl border border-orange-200 dark:border-orange-900/70 bg-orange-50/70 dark:bg-orange-950/35 p-3">
          <p className="text-[11px] font-bold text-orange-700 dark:text-orange-400">61–90 {L('দিন', 'Days')}</p>
          <p className="mt-1 text-base font-extrabold text-orange-900 dark:text-orange-200">{formatBdt(totals.b61)}</p>
        </div>
        <div className="rounded-xl border border-rose-200 dark:border-rose-900/70 bg-rose-50/70 dark:bg-rose-950/35 p-3">
          <p className="text-[11px] font-bold text-rose-700 dark:text-rose-400">90+ {L('দিন (ঝুঁকিপূর্ণ)', 'Days (High Risk)')}</p>
          <p className="mt-1 text-base font-extrabold text-rose-900 dark:text-rose-200">{formatBdt(totals.b90)}</p>
        </div>
      </div>

      <div className="flex flex-wrap items-center gap-2">
        <div className="relative min-w-[200px] flex-1">
          <Search className="pointer-events-none absolute left-3 top-2.5 h-3.5 w-3.5 text-slate-400 dark:text-slate-500" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder={L('নাম বা ফোন দিয়ে খুঁজুন...', 'Search name or phone...')}
            className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 py-1.5 pl-8 pr-3 text-xs"
          />
        </div>
        <div className="flex gap-1">
          {(['ALL', 'D', 'C', 'B', 'A'] as const).map((g) => (
            <button
              key={g}
              type="button"
              onClick={() => setGradeFilter(g)}
              className={`rounded-lg px-2.5 py-1.5 text-xs font-bold ${
                gradeFilter === g ? 'bg-slate-900 dark:bg-blue-600 text-white' : 'border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 text-slate-600 dark:text-slate-400'
              }`}
            >
              {g === 'ALL' ? L('সব গ্রেড', 'All') : `${L('গ্রেড', 'Grade')} ${g}`}
            </button>
          ))}
        </div>
      </div>

      <div className="overflow-x-auto rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900">
        <table className="w-full min-w-[820px] text-left text-xs">
          <thead className="bg-slate-50 dark:bg-slate-800/70 text-[11px] font-bold uppercase text-slate-600 dark:text-slate-400">
            <tr>
              <th className="px-3 py-2.5">{L('পার্টি', 'Party')}</th>
              <th className="px-3 py-2.5">{L('রিস্ক গ্রেড', 'Risk')}</th>
              <th className="px-3 py-2.5 text-right">{L('মোট বকেয়া', 'Total Due')}</th>
              <th className="px-3 py-2.5 text-right">0–30d</th>
              <th className="px-3 py-2.5 text-right">31–60d</th>
              <th className="px-3 py-2.5 text-right">61–90d</th>
              <th className="px-3 py-2.5 text-right text-rose-700 dark:text-rose-400">90+d</th>
              <th className="px-3 py-2.5 text-right">{L('পুরনো বকেয়া', 'Oldest')}</th>
              <th className="px-3 py-2.5 text-right">{L('তাগাদা', 'Remind')}</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
            {rows.length === 0 ? (
              <tr>
                <td colSpan={9} className="px-4 py-8 text-center text-slate-500 dark:text-slate-400">
                  {L('কোনো বকেয়া হিসাব পাওয়া যায়নি।', 'No open due balances match the current filter.')}
                </td>
              </tr>
            ) : (
              rows.map((r) => {
                const msg =
                  mode === 'ar'
                    ? `আসসালামু আলাইকুম ${r.shopName || r.name}, আপনার বর্তমান বকেয়া ${formatBdt(r.totalDue)} (${r.oldestDueDays} দিন)। দয়া করে দ্রুত পরিশোধের ব্যবস্থা করুন।`
                    : `আসসালামু আলাইকুম ${r.shopName || r.name}, আমাদের পক্ষ থেকে আপনার পাওনা হিসাব ${formatBdt(r.totalDue)} মিলিয়ে নেওয়ার অনুরোধ করছি।`;
                return (
                  <tr key={r.id} className="hover:bg-slate-50/70 dark:hover:bg-slate-800/50">
                    <td className="px-3 py-2.5">
                      <div className="font-bold text-slate-900 dark:text-slate-100">{r.shopName || r.name}</div>
                      <div className="text-[11px] text-slate-500 dark:text-slate-400">{r.phone || '—'}</div>
                    </td>
                    <td className="px-3 py-2.5">
                      <span
                        className={`inline-flex items-center gap-1 rounded px-2 py-0.5 font-extrabold ${
                          r.riskGrade === 'D'
                            ? 'bg-rose-100 dark:bg-rose-950/60 text-rose-800 dark:text-rose-300'
                            : r.riskGrade === 'C'
                            ? 'bg-orange-100 dark:bg-orange-950/60 text-orange-800 dark:text-orange-300'
                            : r.riskGrade === 'B'
                            ? 'bg-amber-100 dark:bg-amber-950/60 text-amber-800 dark:text-amber-300'
                            : 'bg-emerald-100 dark:bg-emerald-950/60 text-emerald-800 dark:text-emerald-300'
                        }`}
                      >
                        <ShieldAlert className="h-3 w-3" />
                        {r.riskGrade} ({r.riskScore})
                      </span>
                      {r.bouncedCheques > 0 && (
                        <div className="mt-0.5 text-[10px] font-bold text-rose-600 dark:text-rose-400">
                          {r.bouncedCheques} {L('চেক বাউন্স', 'bounced PDC')}
                        </div>
                      )}
                    </td>
                    <td className="px-3 py-2.5 text-right font-extrabold text-slate-900 dark:text-slate-100">{formatBdt(r.totalDue)}</td>
                    <td className="px-3 py-2.5 text-right text-emerald-700 dark:text-emerald-400">{r.bucket0to30 > 0 ? formatBdt(r.bucket0to30) : '—'}</td>
                    <td className="px-3 py-2.5 text-right text-amber-700 dark:text-amber-400">{r.bucket31to60 > 0 ? formatBdt(r.bucket31to60) : '—'}</td>
                    <td className="px-3 py-2.5 text-right text-orange-700 dark:text-orange-400">{r.bucket61to90 > 0 ? formatBdt(r.bucket61to90) : '—'}</td>
                    <td className="px-3 py-2.5 text-right font-bold text-rose-700 dark:text-rose-400">{r.bucket90Plus > 0 ? formatBdt(r.bucket90Plus) : '—'}</td>
                    <td className="px-3 py-2.5 text-right font-mono text-slate-700 dark:text-slate-300">{r.oldestDueDays}d</td>
                    <td className="px-3 py-2.5 text-right">
                      {r.phone ? (
                        <a
                          href={buildWhatsAppUrl(r.phone, msg)}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="inline-flex items-center gap-1 rounded-lg bg-emerald-600 px-2.5 py-1 font-bold text-white hover:bg-emerald-700"
                        >
                          <MessageCircle className="h-3.5 w-3.5" />
                          WA
                        </a>
                      ) : (
                        <span className="text-slate-400 dark:text-slate-500">—</span>
                      )}
                    </td>
                  </tr>
                );
              })
            )}
          </tbody>
        </table>
      </div>
    </div>
  );
}

// ==================================================================
// 4. Dual-Party Contra / Mutual Offset Netting Panel
// ==================================================================
interface ContraPanelProps {
  lang: LangCode;
  orgId: string;
  uid: string;
  userName: string;
  dealers: Dealer[];
  suppliers: Supplier[];
  contraEntries: ContraEntry[];
  onRefresh: () => Promise<void>;
  notify: (msg: string, isErr?: boolean) => void;
}

export function ContraNettingPanel({
  lang,
  orgId,
  uid,
  userName,
  dealers,
  suppliers,
  contraEntries,
  onRefresh,
  notify,
}: ContraPanelProps) {
  const L = makeL(lang);
  const [dealerId, setDealerId] = useState('');
  const [supplierId, setSupplierId] = useState('');
  const [amount, setAmount] = useState('');
  const [date, setDate] = useState(getLocalDateStr());
  const [notes, setNotes] = useState('');
  const [busy, setBusy] = useState(false);
  const [reverseTarget, setReverseTarget] = useState<ContraEntry | null>(null);
  useBackHandler(Boolean(reverseTarget), () => setReverseTarget(null));

  const selectedDealer = dealers.find((d) => d.id === dealerId) || null;
  const selectedSupplier = suppliers.find((s) => s.id === supplierId) || null;
  const maxOffset =
    selectedDealer && selectedSupplier
      ? Math.max(0, Math.min(selectedDealer.currentDue || 0, selectedSupplier.currentDue || 0))
      : 0;

  const suggestedPairs = useMemo(() => {
    const pairs: Array<{ dealer: Dealer; supplier: Supplier; max: number }> = [];
    for (const d of dealers) {
      if ((d.currentDue || 0) <= 0) continue;
      const dPhone = (d.phone || '').replace(/\D/g, '').slice(-9);
      const dName = (d.shopName || d.name).toLowerCase().trim();
      for (const s of suppliers) {
        if ((s.currentDue || 0) <= 0) continue;
        const sPhone = (s.phone || '').replace(/\D/g, '').slice(-9);
        const sName = (s.shopName || s.name).toLowerCase().trim();
        if ((dPhone.length >= 8 && dPhone === sPhone) || (dName.length >= 3 && dName === sName)) {
          pairs.push({ dealer: d, supplier: s, max: Math.min(d.currentDue || 0, s.currentDue || 0) });
        }
      }
    }
    return pairs.slice(0, 6);
  }, [dealers, suppliers]);

  const handleOffset = async () => {
    if (!selectedDealer || !selectedSupplier) {
      notify(L('ডিলার ও সাপ্লায়ার উভয়ই নির্বাচন করুন', 'Select both a dealer and a supplier'), true);
      return;
    }
    const amt = parseFlexibleNumber(amount);
    if (amt <= 0) {
      notify(L('সঠিক কাটাকাটির টাকা দিন', 'Enter a positive offset amount'), true);
      return;
    }
    setBusy(true);
    try {
      await recordContraEntry({
        orgId,
        dealer: selectedDealer,
        supplier: selectedSupplier,
        amount: amt,
        date,
        notes: notes.trim(),
        uid,
        userName,
      });
      setAmount('');
      setNotes('');
      await onRefresh();
      notify(L('ক্যাশ ছাড়াই দেনা-পাওনা সমন্বয় সম্পন্ন হয়েছে', 'Zero-cash contra netting recorded'));
    } catch (err) {
      notify(formatUserError(err, lang), true);
    } finally {
      setBusy(false);
    }
  };

  const handleExport = () => {
    exportCsvFile(
      `contra-netting-${getLocalDateStr()}.csv`,
      ['Entry No', 'Date', 'Dealer', 'Supplier', 'Offset Amount', 'Notes', 'Created By'],
      contraEntries.map((c) => [c.entryNo, c.date, c.dealerName, c.supplierName, c.amount, c.notes || '', c.createdByName || ''])
    );
  };

  return (
    <div className="space-y-4">
      <div className="rounded-xl border border-indigo-200 dark:border-indigo-900/70 bg-indigo-50/70 dark:bg-indigo-950/35 p-4 text-xs text-indigo-900 dark:text-indigo-200">
        <div className="flex items-start gap-2.5">
          <ArrowLeftRight className="mt-0.5 h-4 w-4 shrink-0 text-indigo-700 dark:text-indigo-400" />
          <div>
            <p className="font-bold">
              {L('ডুয়াল-পার্টি কন্ট্রা নেটিং (ক্যাশ ছাড়াই দেনা-পাওনা সমন্বয়)', 'Dual-Party Contra Netting (Zero Cash Movement)')}
            </p>
            <p className="mt-0.5 text-indigo-800/90 dark:text-indigo-300/90">
              {L(
                'একই পার্টি যদি আপনার কাছ থেকে মাল কেনে (ডিলার) এবং আপনাকে মাল দেয় (সাপ্লায়ার), তাহলে নগদ টাকা আদান-প্রদান ছাড়াই উভয়ের বাকি সমান অংকে কমিয়ে দিন।',
                'When one business partner is both a dealer (owes you) and a supplier (you owe them), offset both dues equally with zero cash movement.'
              )}
            </p>
          </div>
        </div>
      </div>

      {suggestedPairs.length > 0 && (
        <div className="rounded-xl border border-emerald-200 dark:border-emerald-900/70 bg-emerald-50/60 dark:bg-emerald-950/35 p-3">
          <p className="mb-2 text-xs font-bold text-emerald-800 dark:text-emerald-300">
            {L('স্বয়ংক্রিয়ভাবে ম্যাচ করা পার্টি (এক ক্লিকে সিলেক্ট করুন):', 'Auto-Matched Dual Parties (Click to prefill):')}
          </p>
          <div className="flex flex-wrap gap-2">
            {suggestedPairs.map((p) => (
              <button
                key={`${p.dealer.id}_${p.supplier.id}`}
                type="button"
                onClick={() => {
                  setDealerId(p.dealer.id);
                  setSupplierId(p.supplier.id);
                  setAmount(String(p.max));
                }}
                className="rounded-lg border border-emerald-300 dark:border-emerald-800 bg-white dark:bg-slate-900 px-2.5 py-1.5 text-xs font-bold text-emerald-900 dark:text-emerald-200 hover:bg-emerald-100 dark:hover:bg-emerald-900/50"
              >
                {p.dealer.shopName || p.dealer.name} ↔ {p.supplier.shopName || p.supplier.name} · {formatBdt(p.max)}
              </button>
            ))}
          </div>
        </div>
      )}

      <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4 shadow-xs">
        <div className="grid grid-cols-1 gap-3 text-xs sm:grid-cols-2 lg:grid-cols-4">
          <label className="font-semibold text-slate-700 dark:text-slate-300">
            {L('ডিলার (যার কাছে পাওনা)', 'Dealer (Owes You)')}
            <select
              value={dealerId}
              onChange={(e) => setDealerId(e.target.value)}
              className="mt-1 w-full rounded-lg border border-slate-300 dark:border-slate-700 px-3 py-2 text-sm"
            >
              <option value="">{L('-- ডিলার সিলেক্ট --', '-- Select Dealer --')}</option>
              {dealers.map((d) => (
                <option key={d.id} value={d.id}>
                  {d.shopName || d.name} · {formatBdt(d.currentDue || 0)}
                </option>
              ))}
            </select>
          </label>
          <label className="font-semibold text-slate-700 dark:text-slate-300">
            {L('সাপ্লায়ার (যার কাছে দেনা)', 'Supplier (You Owe)')}
            <select
              value={supplierId}
              onChange={(e) => setSupplierId(e.target.value)}
              className="mt-1 w-full rounded-lg border border-slate-300 dark:border-slate-700 px-3 py-2 text-sm"
            >
              <option value="">{L('-- সাপ্লায়ার সিলেক্ট --', '-- Select Supplier --')}</option>
              {suppliers.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.shopName || s.name} · {formatBdt(s.currentDue || 0)}
                </option>
              ))}
            </select>
          </label>
          <label className="font-semibold text-slate-700 dark:text-slate-300">
            {L('সমন্বয়ের টাকা', 'Offset Amount')} {maxOffset > 0 && <span className="text-emerald-700 dark:text-emerald-400">(Max {formatBdt(maxOffset)})</span>}
            <input
              type="number"
              min="0"
              step="any"
              value={amount}
              onChange={(e) => setAmount(e.target.value)}
              placeholder="0"
              className="mt-1 w-full rounded-lg border border-slate-300 dark:border-slate-700 px-3 py-2 text-sm font-bold"
            />
          </label>
          <label className="font-semibold text-slate-700 dark:text-slate-300">
            {L('তারিখ', 'Date')}
            <input
              type="date"
              value={date}
              onChange={(e) => setDate(e.target.value)}
              className="mt-1 w-full rounded-lg border border-slate-300 dark:border-slate-700 px-3 py-2 text-sm"
            />
          </label>
        </div>
        <div className="mt-3 flex flex-wrap items-center gap-2">
          <input
            type="text"
            value={notes}
            onChange={(e) => setNotes(e.target.value)}
            placeholder={L('রেফারেন্স / নোট (ঐচ্ছিক)', 'Reference / notes (optional)')}
            className="min-w-[200px] flex-1 rounded-lg border border-slate-300 dark:border-slate-700 px-3 py-2 text-xs"
          />
          {maxOffset > 0 && (
            <button
              type="button"
              onClick={() => setAmount(String(maxOffset))}
              className="rounded-lg border border-emerald-300 dark:border-emerald-800 bg-emerald-50 dark:bg-emerald-950/40 px-3 py-2 text-xs font-bold text-emerald-800 dark:text-emerald-300 hover:bg-emerald-100 dark:hover:bg-emerald-900/50"
            >
              {L('সর্বোচ্চ বসান', 'Fill Max')}
            </button>
          )}
          <button
            type="button"
            disabled={busy}
            onClick={handleOffset}
            className="inline-flex items-center gap-1.5 rounded-lg bg-slate-900 dark:bg-blue-600 px-4 py-2 text-xs font-bold text-white hover:bg-slate-800 dark:hover:bg-blue-700 disabled:opacity-50"
          >
            <ArrowLeftRight className="h-3.5 w-3.5" />
            {L('দেনা-পাওনা সমন্বয় করুন', 'Post Contra Offset')}
          </button>
        </div>
      </div>

      <div className="flex justify-end">
        <button
          type="button"
          onClick={handleExport}
          className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-1.5 text-xs font-bold text-slate-700 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800"
        >
          <Download className="h-3.5 w-3.5" /> CSV
        </button>
      </div>

      <div className="overflow-x-auto rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900">
        <table className="w-full min-w-[700px] text-left text-xs">
          <thead className="bg-slate-50 dark:bg-slate-800/70 text-[11px] font-bold uppercase text-slate-600 dark:text-slate-400">
            <tr>
              <th className="px-3 py-2.5">{L('ভাউচার', 'Entry No')}</th>
              <th className="px-3 py-2.5">{L('তারিখ', 'Date')}</th>
              <th className="px-3 py-2.5">{L('ডিলার ↔ সাপ্লায়ার', 'Dealer ↔ Supplier')}</th>
              <th className="px-3 py-2.5 text-right">{L('সমন্বয়কৃত টাকা', 'Offset Amount')}</th>
              <th className="px-3 py-2.5">{L('নোট', 'Notes')}</th>
              <th className="px-3 py-2.5 text-right">{L('রিভার্স', 'Reverse')}</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
            {contraEntries.length === 0 ? (
              <tr>
                <td colSpan={6} className="px-4 py-8 text-center text-slate-500 dark:text-slate-400">
                  {L('কোনো কন্ট্রা নেটিং এন্ট্রি নেই।', 'No contra netting entries recorded yet.')}
                </td>
              </tr>
            ) : (
              contraEntries.map((c) => (
                <tr key={c.id} className="hover:bg-slate-50/70 dark:hover:bg-slate-800/50">
                  <td className="px-3 py-2.5 font-mono font-bold text-indigo-700 dark:text-indigo-400">{c.entryNo}</td>
                  <td className="px-3 py-2.5 text-slate-700 dark:text-slate-300">{c.date}</td>
                  <td className="px-3 py-2.5 font-semibold text-slate-900 dark:text-slate-100">
                    {c.dealerName} <span className="text-slate-400 dark:text-slate-500">↔</span> {c.supplierName}
                  </td>
                  <td className="px-3 py-2.5 text-right font-extrabold text-emerald-700 dark:text-emerald-400">{formatBdt(c.amount)}</td>
                  <td className="px-3 py-2.5 text-slate-600 dark:text-slate-400">{c.notes || '—'}</td>
                  <td className="px-3 py-2.5 text-right">
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() => setReverseTarget(c)}
                      className="inline-flex items-center gap-1 rounded-lg border border-rose-200 dark:border-rose-900/70 bg-rose-50 dark:bg-rose-950/40 px-2.5 py-1 font-bold text-rose-700 dark:text-rose-400 hover:bg-rose-100 dark:hover:bg-rose-900/50"
                    >
                      <RotateCcw className="h-3 w-3" />
                      {L('রিভার্স', 'Reverse')}
                    </button>
                  </td>
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>

      {reverseTarget && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/65 p-4">
          <div className="w-full max-w-md rounded-2xl bg-white dark:bg-slate-900 p-5 shadow-xl">
            <h3 className="flex items-center gap-2 text-base font-bold text-rose-700 dark:text-rose-400">
              <AlertTriangle className="h-4 w-4" />
              {L('কন্ট্রা এন্ট্রি রিভার্স করবেন?', 'Reverse Contra Entry?')}
            </h3>
            <p className="mt-2 text-xs text-slate-600 dark:text-slate-400">
              {reverseTarget.entryNo} · {reverseTarget.dealerName} ↔ {reverseTarget.supplierName} ·{' '}
              {formatBdt(reverseTarget.amount)}।{' '}
              {L('উভয় পার্টির বাকি আগের অবস্থায় ফিরিয়ে দেওয়া হবে।', 'Both dealer and supplier dues will be restored.')}
            </p>
            <div className="mt-4 flex justify-end gap-2">
              <button type="button" onClick={() => setReverseTarget(null)} className="rounded-lg border border-slate-300 dark:border-slate-700 px-4 py-2 text-xs font-bold">
                {L('বাতিল', 'Cancel')}
              </button>
              <button
                type="button"
                disabled={busy}
                onClick={async () => {
                  setBusy(true);
                  try {
                    await reverseContraEntry({ orgId, entry: reverseTarget, uid, userName });
                    setReverseTarget(null);
                    await onRefresh();
                    notify(L('কন্ট্রা এন্ট্রি রিভার্স হয়েছে', 'Contra entry reversed'));
                  } catch (err) {
                    notify(formatUserError(err, lang), true);
                  } finally {
                    setBusy(false);
                  }
                }}
                className="rounded-lg bg-rose-600 px-4 py-2 text-xs font-bold text-white hover:bg-rose-700"
              >
                {L('নিশ্চিত রিভার্স', 'Confirm Reverse')}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
