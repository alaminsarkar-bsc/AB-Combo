import {
  Activity,
  Award,
  Calendar,
  CalendarClock,
  CheckCircle2,
  ClipboardCheck,
  Download,
  Landmark,
  PieChart,
  PlusCircle,
  Search,
  ShieldCheck,
  TrendingUp,
  Truck,
  Upload,
  UserCheck,
  Users,
  Wallet,
} from 'lucide-react';
import { useMemo, useState } from 'react';
import { CourierCodPanel } from '../components/CourierCodPanel';
import { CsvImportModal } from '../components/CsvImportModal';
import { EnterpriseErpHub } from '../components/EnterpriseErpHub';
import { PartnersEquityPanel } from '../components/PartnersEquityPanel';
import { ProfitLossBudgetPanel } from '../components/ProfitLossBudgetPanel';
import { RecurringExpensesPanel } from '../components/RecurringExpensesPanel';
import { StaffAttendancePanel } from '../components/StaffAttendancePanel';
import { ButtonHint } from '../components/UserManualCenter';
import { makeL, useT } from '../i18n';
import {
  computeWalletBalances,
  recordCashClosing,
  recordLedgerEntry,
  recordStaffPayroll,
  saveLedgerEntriesBulk,
  tsMillis,
} from '../services/erpService';
import {
  EXPENSE_CATEGORIES,
  type AccountingPeriodLock,
  type AuditLog,
  type Branch,
  type CashClosing,
  type CashShiftLabel,
  type ChinaShipment,
  type CommissionSlab,
  type ContraEntry,
  type CourierSettlement,
  type Dealer,
  type ExpenseBudget,
  type FxContract,
  type LangCode,
  type LedgerPaymentMethod,
  type LedgerTransaction,
  type LocalPurchase,
  type Partner,
  type PartnerTransaction,
  type PayrollPayoutType,
  type PdcCheque,
  type PriceBookRule,
  type Product,
  type RecurringExpense,
  type SaleMemo,
  type SaleReturn,
  type StaffAttendance,
  type StaffPayroll,
  type StaffTarget,
  type StockAdjustment,
  type StoreSettings,
  type Supplier,
  type UserProfile,
} from '../types';
import {
  exportCsvFile,
  formatBdt,
  formatDateTime,
  getActiveCurrencySymbol,
  getLocalDateStr,
  getLocalYearMonth,
} from '../utils/format';
import { formatUserError } from '../utils/friendlyError';

interface ReportsCashbookPageProps {
  lang: LangCode;
  isAdminView: boolean;
  orgId: string;
  uid: string;
  userName: string;
  sales: SaleMemo[];
  saleReturns?: SaleReturn[];
  ledgerEntries: LedgerTransaction[];
  payrolls: StaffPayroll[];
  auditLogs: AuditLog[];
  cashClosings: CashClosing[];
  staffUsers: UserProfile[];
  stockAdjustments?: StockAdjustment[];
  branches?: Branch[];
  staffAttendances?: StaffAttendance[];
  staffTargets?: StaffTarget[];
  expenseBudgets?: ExpenseBudget[];
  recurringExpenses?: RecurringExpense[];
  partners?: Partner[];
  partnerTransactions?: PartnerTransaction[];
  courierSettlements?: CourierSettlement[];
  products?: Product[];
  dealers?: Dealer[];
  suppliers?: Supplier[];
  purchases?: LocalPurchase[];
  shipments?: ChinaShipment[];
  settings?: StoreSettings | null;
  periodLocks?: AccountingPeriodLock[];
  pdcCheques?: PdcCheque[];
  contraEntries?: ContraEntry[];
  fxContracts?: FxContract[];
  commissionSlabs?: CommissionSlab[];
  priceRules?: PriceBookRule[];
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
  saleReturns = [],
  ledgerEntries,
  payrolls,
  auditLogs,
  cashClosings,
  staffUsers,
  stockAdjustments = [],
  branches = [],
  staffAttendances = [],
  staffTargets = [],
  expenseBudgets = [],
  recurringExpenses = [],
  partners = [],
  partnerTransactions = [],
  courierSettlements = [],
  products = [],
  dealers = [],
  suppliers = [],
  purchases = [],
  shipments = [],
  settings = null,
  periodLocks = [],
  pdcCheques = [],
  contraEntries = [],
  fxContracts = [],
  commissionSlabs = [],
  priceRules = [],
  onRefresh,
}: ReportsCashbookPageProps) {
  const t = useT(lang);
  const L = makeL(lang);
  const curSym = getActiveCurrencySymbol();
  const [subTab, setSubTab] = useState<
    'cashbook' | 'pnl' | 'recurring' | 'partners' | 'courier_cod' | 'enterprise' | 'cash_closing' | 'attendance' | 'payroll' | 'audit'
  >('cashbook');
  const dueRecurringCount = useMemo(() => {
    const now = new Date();
    const today = new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime();
    return recurringExpenses.filter((e) => {
      if (!e.active || !e.nextDueDate) return false;
      const [y, m, d] = e.nextDueDate.split('-').map(Number);
      if (!y || !m || !d) return false;
      const diff = (new Date(y, m - 1, d).getTime() - today) / (1000 * 60 * 60 * 24);
      return diff <= 7;
    }).length;
  }, [recurringExpenses]);
  const pendingCodCount = useMemo(() => {
    return sales.filter((s) => {
      const hasCourier = Boolean(s.courierName && s.courierName.trim() && s.courierName !== 'Shop Pickup');
      const hasSlip = Boolean(s.courierSlipNo && s.courierSlipNo.trim());
      const hasCod = (s.courierConditionAmount || 0) > 0;
      if (!hasCourier && !hasSlip && !hasCod) return false;
      if (s.paymentStatus === 'returned') return false;
      const st = s.codStatus || 'pending';
      return st === 'pending' || st === 'in_transit' || st === 'delivered';
    }).length;
  }, [sales]);
  const [period, setPeriod] = useState<PeriodFilter>('all');
  const [ledgerCsvOpen, setLedgerCsvOpen] = useState(false);

  // Cashbook Expense / Deposit form
  const [entryType, setEntryType] = useState<'expense' | 'cash_adjustment'>('expense');
  const [category, setCategory] = useState<string>(EXPENSE_CATEGORIES[3]);
  const [amount, setAmount] = useState(0);
  const [method, setMethod] = useState<LedgerPaymentMethod>('Cash');
  const [notes, setNotes] = useState('');
  const [saving, setSaving] = useState(false);
  const [entryError, setEntryError] = useState('');

  // Daily Cash Closing / Z-Report state
  const [closingDate, setClosingDate] = useState(() => getLocalDateStr());
  const [shiftLabel, setShiftLabel] = useState<CashShiftLabel>('Full Day');
  const [openingCash, setOpeningCash] = useState<number>(() => cashClosings[0]?.countedCash || 0);
  const [countedCash, setCountedCash] = useState<number>(0);
  const [closingNotes, setClosingNotes] = useState('');
  const [closingSaving, setClosingSaving] = useState(false);
  const [closingFeedback, setClosingFeedback] = useState('');
  const [closingIsError, setClosingIsError] = useState(false);

  // Staff Payroll form
  const [selectedStaffUid, setSelectedStaffUid] = useState('');
  const [staffNameInput, setStaffNameInput] = useState('');
  const [payoutType, setPayoutType] = useState<PayrollPayoutType>('Salary');
  const [monthLabel, setMonthLabel] = useState(() => getLocalYearMonth());
  const [payrollAmount, setPayrollAmount] = useState(0);
  const [payrollMethod, setPayrollMethod] = useState<LedgerPaymentMethod>('Cash');
  const [payrollNotes, setPayrollNotes] = useState('');
  const [payrollSaving, setPayrollSaving] = useState(false);
  const [payrollError, setPayrollError] = useState('');

  // Audit Search
  const [auditSearch, setAuditSearch] = useState('');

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

  const walletBalances = useMemo(
    () => computeWalletBalances(sales, ledgerEntries),
    [sales, ledgerEntries]
  );

  const activeSales = filteredSales.filter((s) => s.paymentStatus !== 'returned');
  const filteredNonCashReturns = useMemo(() => {
    const list =
      period === 'all'
        ? saleReturns
        : saleReturns.filter((r) => tsMillis(r.createdAt) >= periodStartMs);
    return list
      .filter((r) => r.settlement !== 'cash_refund')
      .reduce((s, r) => s + (r.totalAmount || 0), 0);
  }, [saleReturns, period, periodStartMs]);
  const rawGrossSales = activeSales.reduce(
    (s, m) => s + (m.subtotal - m.discount - (m.loyaltyDiscountAmount || 0) + m.courierCharge),
    0
  );
  const grossSales = Math.max(0, rawGrossSales - filteredNonCashReturns);
  const totalCashCollectedFromSales = activeSales.reduce((s, m) => s + m.paidAmount, 0);
  const totalDueCollections = filteredLedger
    .filter((l) => l.entryType === 'dealer_payment')
    .reduce((s, l) => s + l.amount, 0);
  const totalAdjustments = filteredLedger
    .filter((l) => l.entryType === 'cash_adjustment')
    .reduce((s, l) => s + (l.category === 'Owner Withdrawal' ? -l.amount : l.amount), 0);
  const totalEquityOutflows = filteredLedger
    .filter(
      (l) => l.entryType === 'partner_withdrawal' || l.entryType === 'profit_distribution'
    )
    .reduce((s, l) => s + l.amount, 0);
  const totalExpensesAndSalary = filteredLedger
    .filter((l) => l.entryType === 'expense' || l.entryType === 'salary_payout')
    .reduce((s, l) => s + l.amount, 0);
  const totalSupplierPayments = filteredLedger
    .filter((l) => l.entryType === 'supplier_payment')
    .reduce((s, l) => s + l.amount, 0);

  const filteredStockLoss = useMemo(() => {
    const list =
      period === 'all'
        ? stockAdjustments
        : stockAdjustments.filter((a) => tsMillis(a.createdAt) >= periodStartMs);
    return list.reduce(
      (sum, a) => sum + (a.varianceValueBdt < 0 ? Math.abs(a.varianceValueBdt) : 0),
      0
    );
  }, [stockAdjustments, period, periodStartMs]);

  const totalCogs = activeSales.reduce((s, m) => s + m.totalLandedCost, 0);
  const grossProfit = grossSales - totalCogs;
  const netProfit = grossProfit - totalExpensesAndSalary - filteredStockLoss;
  const netCashInflow =
    totalCashCollectedFromSales +
    totalDueCollections +
    totalAdjustments -
    totalExpensesAndSalary -
    totalSupplierPayments -
    totalEquityOutflows;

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

  const filteredAuditLogs = useMemo(() => {
    const q = auditSearch.trim().toLowerCase();
    if (!q) return auditLogs;
    return auditLogs.filter(
      (a) =>
        a.actorName.toLowerCase().includes(q) ||
        a.action.toLowerCase().includes(q) ||
        a.targetName.toLowerCase().includes(q) ||
        a.details.toLowerCase().includes(q)
    );
  }, [auditLogs, auditSearch]);

  const totalPayrollThisMonth = useMemo(() => {
    const curMonth = getLocalYearMonth();
    return payrolls
      .filter((p) => p.monthLabel === curMonth)
      .reduce((s, p) => s + p.amount, 0);
  }, [payrolls]);

  const shiftSummary = useMemo(() => {
    const matchesDay = (ts?: { toDate?: () => Date } | null) => {
      if (!ts || typeof ts.toDate !== 'function') return false;
      const d = ts.toDate();
      const yyyy = d.getFullYear();
      const mm = String(d.getMonth() + 1).padStart(2, '0');
      const dd = String(d.getDate()).padStart(2, '0');
      return `${yyyy}-${mm}-${dd}` === closingDate;
    };

    let cashInflows = 0;
    let cashOutflows = 0;
    let digitalInflows = 0;
    let digitalOutflows = 0;

    for (const s of sales) {
      if (s.paymentStatus === 'returned' || s.paidAmount <= 0 || !matchesDay(s.createdAt)) continue;
      if (s.paymentMethod === 'Cash' || s.paymentMethod === 'Mixed' || s.paymentMethod === 'Due / Credit') {
        cashInflows += s.paidAmount;
      } else {
        digitalInflows += s.paidAmount;
      }
    }

    for (const l of ledgerEntries) {
      if (!matchesDay(l.createdAt)) continue;
      const isInflow =
        l.entryType === 'dealer_payment' ||
        (l.entryType === 'cash_adjustment' && l.category !== 'Owner Withdrawal');
      const isOutflow =
        l.entryType === 'expense' ||
        l.entryType === 'supplier_payment' ||
        l.entryType === 'salary_payout' ||
        l.entryType === 'partner_withdrawal' ||
        l.entryType === 'profit_distribution' ||
        (l.entryType === 'cash_adjustment' && l.category === 'Owner Withdrawal');
      if (l.paymentMethod === 'Cash') {
        if (isInflow) cashInflows += l.amount;
        if (isOutflow) cashOutflows += l.amount;
      } else {
        if (isInflow) digitalInflows += l.amount;
        if (isOutflow) digitalOutflows += l.amount;
      }
    }

    const expectedCash = Math.max(0, openingCash) + cashInflows - cashOutflows;
    const digitalTotal = digitalInflows - digitalOutflows;
    const discrepancy = countedCash - expectedCash;
    return { cashInflows, cashOutflows, expectedCash, digitalTotal, discrepancy };
  }, [sales, ledgerEntries, closingDate, openingCash, countedCash]);

  const handleCloseShift = async (e: React.FormEvent) => {
    e.preventDefault();
    setClosingSaving(true);
    setClosingFeedback('');
    setClosingIsError(false);
    try {
      await recordCashClosing(orgId, {
        closingDate,
        shiftLabel,
        openingCash: Math.max(0, openingCash),
        cashInflows: shiftSummary.cashInflows,
        cashOutflows: shiftSummary.cashOutflows,
        expectedCash: shiftSummary.expectedCash,
        countedCash: Math.max(0, countedCash),
        discrepancy: shiftSummary.discrepancy,
        digitalTotal: shiftSummary.digitalTotal,
        notes: closingNotes,
        closedBy: uid,
        closedByName: userName,
      });
      setClosingNotes('');
      setClosingIsError(false);
      setClosingFeedback(
        L(
          'ডেইলি ক্যাশ ক্লোজিং (Z-Report) সফলভাবে সংরক্ষিত হয়েছে!',
          'Daily Cash Closing Z-Report recorded successfully!',
          'दैनिक कैश क्लोज़िंग Z-Report सफलतापूर्वक सहेजी गई!',
          'ڈیلی کیش کلوزنگ Z-Report کامیابی سے محفوظ ہو گئی!'
        )
      );
      await onRefresh();
    } catch (err) {
      setClosingIsError(true);
      setClosingFeedback(formatUserError(err, lang));
    } finally {
      setClosingSaving(false);
    }
  };

  const handleEntryTypeChange = (nextType: 'expense' | 'cash_adjustment') => {
    setEntryType(nextType);
    setCategory(nextType === 'expense' ? EXPENSE_CATEGORIES[3] : ADJUSTMENT_CATEGORIES[0]);
  };

  const handleAddEntry = async (e: React.FormEvent) => {
    e.preventDefault();
    if (amount <= 0) return;
    setSaving(true);
    setEntryError('');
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
    } catch (err) {
      setEntryError(formatUserError(err, lang));
    } finally {
      setSaving(false);
    }
  };

  const handleAddPayroll = async (e: React.FormEvent) => {
    e.preventDefault();
    const resolvedName =
      selectedStaffUid === '__custom__' || !selectedStaffUid
        ? staffNameInput.trim()
        : staffUsers.find((u) => u.uid === selectedStaffUid)?.displayName || staffNameInput.trim();
    if (!resolvedName || payrollAmount <= 0) return;
    setPayrollSaving(true);
    setPayrollError('');
    try {
      await recordStaffPayroll(orgId, {
        staffUid: selectedStaffUid && selectedStaffUid !== '__custom__' ? selectedStaffUid : '',
        staffName: resolvedName,
        payoutType,
        monthLabel,
        amount: payrollAmount,
        paymentMethod: payrollMethod,
        notes: payrollNotes,
        createdBy: uid,
        createdByName: userName,
      });
      setPayrollAmount(0);
      setPayrollNotes('');
      await onRefresh();
    } catch (err) {
      setPayrollError(formatUserError(err, lang));
    } finally {
      setPayrollSaving(false);
    }
  };

  return (
    <div className="space-y-6">
      {/* Grouped Sub-tabs: Clean & Scannable on Mobile and Desktop */}
      <div className="space-y-2.5">
        <div className="grid grid-cols-1 lg:grid-cols-[1fr_auto] gap-2.5">
          {/* Group 1: Accounts & Finance */}
          <div className="flex flex-wrap items-center gap-1.5 p-1.5 bg-slate-100/90 dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800">
            <span className="px-2 py-1 text-[10px] font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400 shrink-0">
              {L('হিসাব', 'Accounts')}
            </span>
            <button
              type="button"
              onClick={() => setSubTab('cashbook')}
              className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold rounded-lg transition-colors whitespace-nowrap ${
                subTab === 'cashbook'
                  ? 'bg-white dark:bg-slate-800 text-slate-900 dark:text-white shadow-xs ring-1 ring-slate-200/80 dark:ring-slate-700'
                  : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
              }`}
            >
              <Wallet className="w-3.5 h-3.5" />
              {L('ক্যাশবুক ও ওয়ালেট', 'Cashbook & Wallets', 'कैशबुक व वॉलेट', 'کیش بک و والٹس')}
            </button>
            {isAdminView && (
              <>
                <button
                  type="button"
                  onClick={() => setSubTab('pnl')}
                  className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold rounded-lg transition-colors whitespace-nowrap ${
                    subTab === 'pnl'
                      ? 'bg-white dark:bg-slate-800 text-slate-900 dark:text-white shadow-xs ring-1 ring-slate-200/80 dark:ring-slate-700'
                      : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
                  }`}
                >
                  <PieChart className="w-3.5 h-3.5" />
                  {L('লাভ-ক্ষতি ও বাজেট', 'P&L & Budget', 'लाभ-हानि व बजट', 'نفع و نقصان')}
                </button>
                <button
                  type="button"
                  onClick={() => setSubTab('recurring')}
                  className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold rounded-lg transition-colors whitespace-nowrap ${
                    subTab === 'recurring'
                      ? 'bg-white dark:bg-slate-800 text-slate-900 dark:text-white shadow-xs ring-1 ring-slate-200/80 dark:ring-slate-700'
                      : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
                  }`}
                >
                  <CalendarClock className="w-3.5 h-3.5" />
                  <span>{L('মাসিক খরচ', 'Recurring Bills', 'मासिक बिल', 'ماہانہ بل')}</span>
                  {dueRecurringCount > 0 && (
                    <span className="px-1.5 py-0.5 rounded bg-red-600 text-white text-[10px] font-bold tabular-nums leading-none">
                      {dueRecurringCount}
                    </span>
                  )}
                </button>
                <button
                  type="button"
                  onClick={() => setSubTab('partners')}
                  className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold rounded-lg transition-colors whitespace-nowrap ${
                    subTab === 'partners'
                      ? 'bg-white dark:bg-slate-800 text-slate-900 dark:text-white shadow-xs ring-1 ring-slate-200/80 dark:ring-slate-700'
                      : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
                  }`}
                >
                  <Landmark className="w-3.5 h-3.5" />
                  <span>
                    {L(
                      partners.length > 0 ? `পার্টনার (${partners.length})` : 'পার্টনার ও মূলধন',
                      partners.length > 0 ? `Partners (${partners.length})` : 'Partners & Equity',
                      partners.length > 0 ? `पार्टनर (${partners.length})` : 'पार्टनर व पूँजी',
                      partners.length > 0 ? `پارٹنرز (${partners.length})` : 'پارٹنرز'
                    )}
                  </span>
                </button>
              </>
            )}
          </div>

          {/* Highlighted Group: Enterprise ERP (8) */}
          {isAdminView && (
            <div className="flex items-center p-1.5 bg-blue-50/70 dark:bg-blue-950/30 rounded-xl border border-blue-200 dark:border-blue-900/70">
              <button
                type="button"
                onClick={() => setSubTab('enterprise')}
                className={`w-full inline-flex items-center justify-center gap-1.5 px-3.5 py-1.5 text-xs font-bold rounded-lg transition-colors whitespace-nowrap ${
                  subTab === 'enterprise'
                    ? 'bg-slate-900 dark:bg-blue-600 text-white shadow-xs'
                    : 'text-blue-700 dark:text-blue-300 hover:bg-blue-100/80 dark:hover:bg-blue-900/40'
                }`}
              >
                <ShieldCheck className="w-3.5 h-3.5" />
                <span>{L('এন্টারপ্রাইজ ERP (৮)', 'Enterprise ERP (8)', 'एंटरप्राइज़ ERP (8)', 'انٹرپرائز ERP (8)')}</span>
              </button>
            </div>
          )}
        </div>

        {/* Group 2: Operations & Team */}
        <div className="flex flex-wrap items-center gap-1.5 p-1.5 bg-slate-100/90 dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800">
          <span className="px-2 py-1 text-[10px] font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400 shrink-0">
            {L('অপারেশন', 'Operations')}
          </span>
          <button
            type="button"
            onClick={() => setSubTab('courier_cod')}
            className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold rounded-lg transition-colors whitespace-nowrap ${
              subTab === 'courier_cod'
                ? 'bg-white dark:bg-slate-800 text-slate-900 dark:text-white shadow-xs ring-1 ring-slate-200/80 dark:ring-slate-700'
                : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
            }`}
          >
            <Truck className="w-3.5 h-3.5" />
            <span>{L('কুরিয়ার COD', 'Courier COD', 'कूरियर COD', 'کوریئر COD')}</span>
            {pendingCodCount > 0 && (
              <span className="px-1.5 py-0.5 rounded bg-amber-500 text-white text-[10px] font-bold tabular-nums leading-none">
                {pendingCodCount}
              </span>
            )}
          </button>
          <button
            type="button"
            onClick={() => setSubTab('cash_closing')}
            className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold rounded-lg transition-colors whitespace-nowrap ${
              subTab === 'cash_closing'
                ? 'bg-white dark:bg-slate-800 text-slate-900 dark:text-white shadow-xs ring-1 ring-slate-200/80 dark:ring-slate-700'
                : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
            }`}
          >
            <ClipboardCheck className="w-3.5 h-3.5" />
            {L(
              `ক্যাশ ক্লোজিং (${cashClosings.length})`,
              `Z-Report (${cashClosings.length})`,
              `कैश क्लोज़िंग (${cashClosings.length})`,
              `کیش کلوزنگ (${cashClosings.length})`
            )}
          </button>
          <button
            type="button"
            onClick={() => setSubTab('attendance')}
            className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold rounded-lg transition-colors whitespace-nowrap ${
              subTab === 'attendance'
                ? 'bg-white dark:bg-slate-800 text-slate-900 dark:text-white shadow-xs ring-1 ring-slate-200/80 dark:ring-slate-700'
                : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
            }`}
          >
            <UserCheck className="w-3.5 h-3.5" />
            {L('হাজিরা ও কমিশন', 'Attendance', 'उपस्थिति', 'حاضری')}
          </button>
          {isAdminView && (
            <>
              <button
                type="button"
                onClick={() => setSubTab('payroll')}
                className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold rounded-lg transition-colors whitespace-nowrap ${
                  subTab === 'payroll'
                    ? 'bg-white dark:bg-slate-800 text-slate-900 dark:text-white shadow-xs ring-1 ring-slate-200/80 dark:ring-slate-700'
                    : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
                }`}
              >
                <Users className="w-3.5 h-3.5" />
                {L(
                  `বেতন (${payrolls.length})`,
                  `Payroll (${payrolls.length})`,
                  `वेतन (${payrolls.length})`,
                  `تنخواہ (${payrolls.length})`
                )}
              </button>
              <button
                type="button"
                onClick={() => setSubTab('audit')}
                className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold rounded-lg transition-colors whitespace-nowrap ${
                  subTab === 'audit'
                    ? 'bg-white dark:bg-slate-800 text-slate-900 dark:text-white shadow-xs ring-1 ring-slate-200/80 dark:ring-slate-700'
                    : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
                }`}
              >
                <Activity className="w-3.5 h-3.5" />
                {L(
                  `অডিট লগ (${auditLogs.length})`,
                  `Audit Log (${auditLogs.length})`,
                  `ऑडिट लॉग (${auditLogs.length})`,
                  `آڈٹ لاگ (${auditLogs.length})`
                )}
              </button>
            </>
          )}
        </div>
      </div>

      {/* TAB 1: Wallets, Cashbook & Profit */}
      {subTab === 'cashbook' && (
        <div className="space-y-6">
          {/* Live Separate Wallet Balances */}
          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-4 space-y-3">
            <div className="flex items-center justify-between">
              <h3 className="text-sm font-semibold text-slate-900 dark:text-white flex items-center gap-2">
                <Wallet className="w-4 h-4 text-blue-600" />
                {L(
                  'লাইভ ওয়ালেট ব্যালেন্স (Cash / UPI / Wallet / Bank)',
                  'Live Wallet Balances by Account Channel',
                  'खाता चैनल अनुसार लाइव वॉलेट बैलेंस',
                  'اکاؤنٹ چینل کے مطابق لائیو والٹ بیلنس'
                )}
              </h3>
              <span className="text-[11px] text-slate-500">
                {L('সর্বমোট লাইভ ব্যালেন্স', 'All-time net balance', 'कुल लाइव बैलेंस', 'کل لائیو بیلنس')}
              </span>
            </div>
            <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-2.5">
              {walletBalances.map((w) => (
                <div
                  key={w.method}
                  className="p-3 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 space-y-1"
                >
                  <div className="text-[11px] font-semibold text-slate-500 truncate">
                    {w.method}
                  </div>
                  <div
                    className={`text-base font-bold font-mono tabular-nums ${
                      w.balance >= 0
                        ? 'text-slate-900 dark:text-white'
                        : 'text-red-600 dark:text-red-400'
                    }`}
                  >
                    {formatBdt(w.balance)}
                  </div>
                  <div className="text-[10px] font-mono text-slate-500 flex justify-between">
                    <span className="text-emerald-600">+{formatBdt(w.inflows)}</span>
                    <span className="text-red-500">-{formatBdt(w.outflows)}</span>
                  </div>
                </div>
              ))}
            </div>
          </div>

          {/* Period Selector */}
          <div className="flex flex-wrap items-center justify-between gap-3 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-3">
            <div className="flex items-center gap-2 text-xs font-semibold text-slate-700 dark:text-slate-300">
              <Calendar className="w-4 h-4 text-blue-600" />
              <span>{L('রিপোর্ট সময়সীমা:', 'Report Period:', 'रिपोर्ट अवधि:', 'رپورٹ مدت:')}</span>
            </div>
            <div className="flex flex-wrap items-center gap-1 p-1 bg-slate-100 dark:bg-slate-950 rounded-lg">
              {(
                [
                  ['today', L('আজকে', 'Today', 'आज', 'آج')],
                  ['7d', L('৭ দিন', 'Last 7 Days', 'पिछले 7 दिन', 'گزشتہ 7 دن')],
                  ['month', L('এই মাস', 'This Month', 'इस महीने', 'اس مہینے')],
                  ['all', L('সব সময়', 'All Time', 'सभी समय', 'تمام وقت')],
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
                Net Cashflow: {formatBdt(netCashInflow)}
              </div>
            </div>

            <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5 space-y-1">
              <div className="text-xs text-slate-500">Expenses &amp; Staff Salary</div>
              <div className="text-2xl font-bold font-mono tabular-nums text-red-600">
                {formatBdt(totalExpensesAndSalary)}
              </div>
              <div className="text-xs text-slate-500">
                Supplier Paid: {formatBdt(totalSupplierPayments)}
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
                  {filteredStockLoss > 0 && (
                    <span className="block text-[11px] text-red-600 dark:text-red-400 mt-0.5">
                      Stock Loss / Write-off (Non-cash): -{formatBdt(filteredStockLoss)}
                    </span>
                  )}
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
                {L('পেমেন্ট চ্যানেল ভিত্তিক আদায়', 'Collections by Payment Method', 'भुगतान माध्यम अनुसार वसूली', 'ادائیگی کے طریقے کے مطابق وصولی')}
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
                  {L('টপ সেলিং মডেল ও লাভ রিপোর্ট', 'Top Selling Models', 'सर्वाधिक बिकने वाले मॉडल', 'سب سے زیادہ بکنے والے ماڈلز')}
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
                          <div className="font-semibold text-slate-900 dark:text-white">
                            {item.name}
                          </div>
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
                        <td
                          colSpan={isAdminView ? 4 : 3}
                          className="px-4 py-6 text-center text-slate-500"
                        >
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
                      ? L('দোকানের খরচ এন্ট্রি', 'Log Shop Expense', 'दुकान खर्च दर्ज करें', 'دکان کے اخراجات درج کریں')
                      : L('ক্যাশ ড্রয়ার অ্যাডজাস্টমেন্ট', 'Cash Drawer Deposit', 'कैश ड्रॉअर जमा', 'کیش ڈراور ڈپازٹ')}
                  </span>
                </div>
              </div>

              {entryError && (
                <div className="p-2.5 rounded-lg bg-red-50 dark:bg-red-950/40 border border-red-200 dark:border-red-800 text-red-700 dark:text-red-300 font-medium">
                  {entryError}
                </div>
              )}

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
                <label className="block font-medium mb-1">
                  {L('ক্যাটাগরি', 'Category', 'श्रेणी', 'زمرہ')}
                </label>
                <select
                  value={category}
                  onChange={(e) => setCategory(e.target.value)}
                  className="w-full px-3 py-2 border border-slate-200 dark:border-slate-700 rounded-lg bg-slate-50 dark:bg-slate-950"
                >
                  {(entryType === 'expense' ? EXPENSE_CATEGORIES : ADJUSTMENT_CATEGORIES).map(
                    (c) => (
                      <option key={c} value={c}>
                        {c}
                      </option>
                    )
                  )}
                </select>
                <p className="mt-1 text-[10px] text-slate-500 dark:text-slate-400 leading-snug">
                  {L('খরচ বা জমার ধরন বাছুন (রিপোর্টে আলাদা দেখাবে)।', 'Category used for profit & expense reports.')}
                </p>
              </div>
              <div className="grid grid-cols-2 gap-2">
                <div>
                  <label className="block font-medium mb-1">
                    {L(`পরিমাণ (${curSym}) *`, `Amount (${curSym}) *`, `राशि (${curSym}) *`, `رقم (${curSym}) *`)}
                  </label>
                  <input
                    type="number"
                    min={1}
                    required
                    value={amount || ''}
                    onChange={(e) => setAmount(Number(e.target.value))}
                    className="w-full px-3 py-2 font-mono border border-slate-200 dark:border-slate-700 rounded-lg bg-slate-50 dark:bg-slate-950"
                  />
                  <p className="mt-1 text-[10px] text-slate-500 dark:text-slate-400 leading-snug">
                    {L('আবশ্যক: কত টাকা খরচ বা জমা।', 'Required: voucher amount.')}
                  </p>
                </div>
                <div>
                  <label className="block font-medium mb-1">
                    {L('অ্যাকাউন্ট', 'Account', 'खाता', 'اکاؤنٹ')}
                  </label>
                  <select
                    value={method}
                    onChange={(e) => setMethod(e.target.value as LedgerPaymentMethod)}
                    className="w-full px-3 py-2 border border-slate-200 dark:border-slate-700 rounded-lg bg-slate-50 dark:bg-slate-950"
                  >
                    <option value="Cash">Cash Drawer</option>
                    <option value="UPI">UPI</option>
                    <option value="JazzCash">JazzCash</option>
                    <option value="Easypaisa">Easypaisa</option>
                    <option value="bKash">bKash</option>
                    <option value="Nagad">Nagad</option>
                    <option value="Rocket">Rocket</option>
                    <option value="Bank Transfer">Bank</option>
                  </select>
                  <p className="mt-1 text-[10px] text-slate-500 dark:text-slate-400 leading-snug">
                    {L('ক্যাশ নাকি ব্যাংক/ওয়ালেট তা বাছুন।', 'Account affected by this entry.')}
                  </p>
                </div>
              </div>
              <div>
                <label className="block font-medium mb-1">
                  {L('নোট / ভাউচার বিবরণ', 'Note / Voucher Details', 'नोट / वाउचर विवरण', 'نوٹ / واؤچر تفصیل')}
                </label>
                <input
                  value={notes}
                  onChange={(e) => setNotes(e.target.value)}
                  placeholder="Packing, courier charge, cash deposit..."
                  className="w-full px-3 py-2 border border-slate-200 dark:border-slate-700 rounded-lg bg-slate-50 dark:bg-slate-950"
                />
                <p className="mt-1 text-[10px] text-slate-500 dark:text-slate-400 leading-snug">
                  {L('ঐচ্ছিক: কেন খরচ বা জমা হলো ছোট বিবরণ।', 'Optional detail; safe to leave blank.')}
                </p>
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
                  ? L('খরচ যোগ করুন', 'Add Expense Entry', 'खर्च जोड़ें', 'اخراجات شامل کریں')
                  : L('ক্যাশ জমা সেভ করুন', 'Record Cash Deposit', 'कैश जमा दर्ज करें', 'کیش ڈپازٹ محفوظ کریں')}
              </button>
            </form>

            <div className="xl:col-span-8 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden">
              <div className="px-5 py-4 border-b border-slate-200 dark:border-slate-800 flex flex-wrap items-center justify-between gap-2">
                <h3 className="text-sm font-semibold">
                  {L('ক্যাশবুক ও লেজার ভাউচার', 'Cashbook & Ledger Vouchers', 'कैशबुक और लेजर वाउचर', 'کیش بک اور لیجر واؤچرز')}
                </h3>
                <div className="flex items-center gap-2">
                  <ButtonHint text={L('অডিটের জন্য CSV নামান', 'Download ledger CSV', 'ऑडिट हेतु CSV डाउनलोड करें', 'آڈٹ کے لیے CSV ڈاؤن لوڈ کریں')}>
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
                            l.dealerName || l.partyName || 'Shop',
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
                  </ButtonHint>
                  {isAdminView && (
                    <ButtonHint text={L('একসাথে খরচ/আয় তুলুন', 'Bulk upload entries', 'एक साथ प्रविष्टियां अपलोड करें', 'ایک ساتھ اندراجات اپ لوڈ کریں')}>
                      <button
                        type="button"
                        onClick={() => setLedgerCsvOpen(true)}
                        className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium border border-slate-200 dark:border-slate-700 rounded-lg hover:bg-slate-50 dark:hover:bg-slate-800"
                      >
                        <Upload className="w-3.5 h-3.5" />
                        {L('CSV ইমপোর্ট', 'Import CSV', 'CSV आयात', 'CSV امپورٹ')}
                      </button>
                    </ButtonHint>
                  )}
                </div>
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
                    {filteredLedger.map((entry) => {
                      const isOutflow =
                        entry.entryType === 'expense' ||
                        entry.entryType === 'supplier_payment' ||
                        entry.entryType === 'salary_payout' ||
                        entry.entryType === 'partner_withdrawal' ||
                        entry.entryType === 'profit_distribution' ||
                        (entry.entryType === 'cash_adjustment' &&
                          entry.category === 'Owner Withdrawal');
                      const partyDisplay = entry.dealerName || entry.partyName;
                      return (
                        <tr key={entry.id}>
                          <td className="px-4 py-2.5 text-slate-500 font-mono">
                            {formatDateTime(entry.createdAt)}
                          </td>
                          <td className="px-4 py-2.5">
                            <div className="font-semibold text-slate-900 dark:text-white">
                              {entry.category}
                              {partyDisplay ? ` — ${partyDisplay}` : ''}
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
                              isOutflow ? 'text-red-600' : 'text-emerald-600'
                            }`}
                          >
                            {isOutflow ? '-' : '+'}
                            {formatBdt(entry.amount)}
                          </td>
                        </tr>
                      );
                    })}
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
      )}

      {/* TAB 2: Staff Salary & Advance Management (Admin) */}
      {subTab === 'payroll' && isAdminView && (
        <div className="grid grid-cols-1 xl:grid-cols-12 gap-6 items-start">
          <form
            onSubmit={handleAddPayroll}
            className="xl:col-span-4 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5 space-y-3 text-xs"
          >
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2 font-semibold text-sm">
                <Users className="w-4 h-4 text-blue-600" />
                <span>{L('স্টাফ বেতন / অগ্রিম পেমেন্ট', 'Record Staff Payout', 'स्टाफ वेतन / अग्रिम भुगतान', 'اسٹاف تنخواہ / ایڈوانس ادائیگی')}</span>
              </div>
            </div>
            {payrollError && (
              <div className="p-2.5 rounded-lg bg-red-50 dark:bg-red-950/40 border border-red-200 dark:border-red-800 text-red-700 dark:text-red-300 font-medium">
                {payrollError}
              </div>
            )}
            <div className="p-3 rounded-lg bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 flex justify-between font-mono">
              <span className="text-slate-500">{L('এই মাসের মোট:', 'This Month Total:', 'इस महीने कुल:', 'اس مہینے کل:')}</span>
              <span className="font-bold text-slate-900 dark:text-white">
                {formatBdt(totalPayrollThisMonth)}
              </span>
            </div>

            <div>
              <label className="block font-medium mb-1">{L('নিবন্ধিত স্টাফ নির্বাচন', 'Select Registered Staff', 'पंजीकृत स्टाफ चुनें', 'رجسٹرڈ اسٹاف منتخب کریں')}</label>
              <select
                value={selectedStaffUid}
                onChange={(e) => setSelectedStaffUid(e.target.value)}
                className="w-full px-3 py-2 border border-slate-200 dark:border-slate-700 rounded-lg bg-slate-50 dark:bg-slate-950"
              >
                <option value="">{L('-- নিচে ম্যানুয়ালি নাম লিখুন --', '-- Enter Name Manually Below --', '-- नीचे नाम लिखें --', '-- نیچے نام لکھیں --')}</option>
                {staffUsers.map((u) => (
                  <option key={u.uid} value={u.uid}>
                    {u.displayName} ({u.designation || u.role})
                  </option>
                ))}
              </select>
              <p className="mt-1 text-[10px] text-slate-500 dark:text-slate-400 leading-snug">
                {L('তালিকায় স্টাফ না থাকলে নিচে ম্যানুয়ালি নাম লিখুন।', 'Pick registered staff or type manually below.')}
              </p>
            </div>

            {!selectedStaffUid && (
              <div>
                <label className="block font-medium mb-1">{L('স্টাফ / টেকনিশিয়ানের নাম *', 'Staff / Technician Name *', 'स्टाफ / तकनीशियन नाम *', 'اسٹاف / ٹیکنیشن نام *')}</label>
                <input
                  required
                  value={staffNameInput}
                  onChange={(e) => setStaffNameInput(e.target.value)}
                  placeholder="e.g. Rahim (Delivery Boy)"
                  className="w-full px-3 py-2 border border-slate-200 dark:border-slate-700 rounded-lg bg-slate-50 dark:bg-slate-950"
                />
                <p className="mt-1 text-[10px] text-slate-500 dark:text-slate-400 leading-snug">
                  {L('আবশ্যক: যাকে বেতন/অগ্রিম দিচ্ছেন তার নাম।', 'Required: staff/worker name.')}
                </p>
              </div>
            )}

            <div className="grid grid-cols-2 gap-2">
              <div>
                <label className="block font-medium mb-1">{L('পেমেন্ট ধরন', 'Payout Type', 'भुगतान प्रकार', 'ادائیگی کی قسم')}</label>
                <select
                  value={payoutType}
                  onChange={(e) => setPayoutType(e.target.value as PayrollPayoutType)}
                  className="w-full px-3 py-2 border border-slate-200 dark:border-slate-700 rounded-lg bg-slate-50 dark:bg-slate-950"
                >
                  <option value="Salary">Salary</option>
                  <option value="Advance">Advance</option>
                  <option value="Bonus">Bonus</option>
                  <option value="Commission">Commission</option>
                </select>
                <p className="mt-1 text-[10px] text-slate-500 dark:text-slate-400 leading-snug">
                  {L('বেতন, অগ্রিম না বোনাস তা বাছুন।', 'Salary, advance, bonus, or commission.')}
                </p>
              </div>
              <div>
                <label className="block font-medium mb-1">{L('বেতনের মাস', 'Salary Month', 'वेतन माह', 'تنخواہ کا مہینہ')}</label>
                <input
                  type="month"
                  required
                  value={monthLabel}
                  onChange={(e) => setMonthLabel(e.target.value)}
                  className="w-full px-3 py-2 font-mono border border-slate-200 dark:border-slate-700 rounded-lg bg-slate-50 dark:bg-slate-950"
                />
                <p className="mt-1 text-[10px] text-slate-500 dark:text-slate-400 leading-snug">
                  {L('কোন মাসের বেতন হিসাব হবে।', 'Month this payout belongs to.')}
                </p>
              </div>
            </div>

            <div className="grid grid-cols-2 gap-2">
              <div>
                <label className="block font-medium mb-1">{L(`পরিমাণ (${curSym}) *`, `Amount (${curSym}) *`, `राशि (${curSym}) *`, `رقم (${curSym}) *`)}</label>
                <input
                  type="number"
                  min={1}
                  required
                  value={payrollAmount || ''}
                  onChange={(e) => setPayrollAmount(Number(e.target.value))}
                  className="w-full px-3 py-2 font-mono border border-slate-200 dark:border-slate-700 rounded-lg bg-slate-50 dark:bg-slate-950"
                />
                <p className="mt-1 text-[10px] text-slate-500 dark:text-slate-400 leading-snug">
                  {L('আবশ্যক: কত টাকা দিচ্ছেন।', 'Required: payout amount.')}
                </p>
              </div>
              <div>
                <label className="block font-medium mb-1">{L('ওয়ালেট / পদ্ধতি', 'Paid From Wallet', 'भुगतान वॉलेट', 'ادائیگی والٹ')}</label>
                <select
                  value={payrollMethod}
                  onChange={(e) => setPayrollMethod(e.target.value as LedgerPaymentMethod)}
                  className="w-full px-3 py-2 border border-slate-200 dark:border-slate-700 rounded-lg bg-slate-50 dark:bg-slate-950"
                >
                  <option value="Cash">Cash</option>
                  <option value="UPI">UPI</option>
                  <option value="JazzCash">JazzCash</option>
                  <option value="Easypaisa">Easypaisa</option>
                  <option value="bKash">bKash</option>
                  <option value="Nagad">Nagad</option>
                  <option value="Rocket">Rocket</option>
                  <option value="Bank Transfer">Bank Transfer</option>
                </select>
                <p className="mt-1 text-[10px] text-slate-500 dark:text-slate-400 leading-snug">
                  {L('যে অ্যাকাউন্ট থেকে টাকা কাটা হবে।', 'Wallet/cash source.')}
                </p>
              </div>
            </div>

            <div>
              <label className="block font-medium mb-1">{L('নোট', 'Notes', 'नोट', 'نوٹ')}</label>
              <input
                value={payrollNotes}
                onChange={(e) => setPayrollNotes(e.target.value)}
                placeholder="Bonus / Monthly advance..."
                className="w-full px-3 py-2 border border-slate-200 dark:border-slate-700 rounded-lg bg-slate-50 dark:bg-slate-950"
              />
              <p className="mt-1 text-[10px] text-slate-500 dark:text-slate-400 leading-snug">
                {L('ঐচ্ছিক: বোনাস বা অগ্রিমের কারণ।', 'Optional payout remark.')}
              </p>
            </div>

            <button
              type="submit"
              disabled={payrollSaving || payrollAmount <= 0}
              className="w-full inline-flex items-center justify-center gap-2 py-2.5 bg-blue-600 hover:bg-blue-700 text-white font-semibold rounded-lg disabled:opacity-50"
            >
              <PlusCircle className="w-4 h-4" />
              {payrollSaving
                ? t.loading
                : L('বেতন / অগ্রিম সেভ করুন', 'Save Payroll Payout', 'वेतन / अग्रिम सहेजें', 'تنخواہ / ایڈوانس محفوظ کریں')}
            </button>
          </form>

          <div className="xl:col-span-8 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden">
            <div className="px-5 py-4 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between">
              <h3 className="text-sm font-semibold">
                {L('স্টাফ বেতন ও অগ্রিম খাতা', 'Staff Salary & Advance Ledger', 'स्टाफ वेतन व अग्रिम खाता', 'اسٹاف تنخواہ اور ایڈوانس کھاتہ')}
              </h3>
              <button
                type="button"
                onClick={() =>
                  exportCsvFile(
                    'hishabdesk_staff_payroll.csv',
                    ['Date', 'Staff', 'Type', 'Month', 'Method', 'Amount', 'Notes'],
                    payrolls.map((p) => [
                      formatDateTime(p.createdAt),
                      p.staffName,
                      p.payoutType,
                      p.monthLabel,
                      p.paymentMethod,
                      p.amount,
                      p.notes || '',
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
                    <th className="px-4 py-2.5 text-left font-medium">Staff Name</th>
                    <th className="px-4 py-2.5 text-left font-medium">Type &amp; Month</th>
                    <th className="px-4 py-2.5 text-left font-medium">Wallet</th>
                    <th className="px-4 py-2.5 text-right font-medium">Amount</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                  {payrolls.map((p) => (
                    <tr key={p.id}>
                      <td className="px-4 py-2.5 font-mono text-slate-500">
                        {formatDateTime(p.createdAt)}
                      </td>
                      <td className="px-4 py-2.5">
                        <div className="font-semibold text-slate-900 dark:text-white">
                          {p.staffName}
                        </div>
                        {p.notes && <div className="text-[11px] text-slate-500">{p.notes}</div>}
                      </td>
                      <td className="px-4 py-2.5">
                        <span className="font-medium">{p.payoutType}</span> ·{' '}
                        <span className="font-mono text-slate-500">{p.monthLabel}</span>
                      </td>
                      <td className="px-4 py-2.5">{p.paymentMethod}</td>
                      <td className="px-4 py-2.5 text-right font-mono font-bold text-red-600">
                        -{formatBdt(p.amount)}
                      </td>
                    </tr>
                  ))}
                  {payrolls.length === 0 && (
                    <tr>
                      <td colSpan={5} className="px-4 py-8 text-center text-slate-500">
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

      {/* TAB 3: Staff Activity Audit Log (Admin) */}
      {subTab === 'audit' && isAdminView && (
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden">
          <div className="p-4 border-b border-slate-200 dark:border-slate-800 flex flex-wrap items-center justify-between gap-3">
            <div className="relative flex-1 min-w-[220px]">
              <Search className="w-4 h-4 text-slate-400 absolute start-3 top-1/2 -translate-y-1/2" />
              <input
                value={auditSearch}
                onChange={(e) => setAuditSearch(e.target.value)}
                placeholder={L(
                  'স্টাফ, মেমো নম্বর বা অ্যাকশন খুঁজুন...',
                  'Filter by staff, memo no, action...',
                  'स्टाफ, मेमो नंबर या गतिविधि खोजें...',
                  'اسٹاف، میمو نمبر یا ایکشن تلاش کریں...'
                )}
                className="w-full ps-9 pe-3 py-2 text-xs bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-700 rounded-lg"
              />
            </div>
            <button
              type="button"
              onClick={() =>
                exportCsvFile(
                  'hishabdesk_audit_logs.csv',
                  ['Time', 'Actor', 'Action', 'Target', 'Details'],
                  filteredAuditLogs.map((a) => [
                    formatDateTime(a.createdAt),
                    a.actorName,
                    a.action,
                    a.targetName,
                    a.details,
                  ])
                )
              }
              className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium border border-slate-200 dark:border-slate-700 rounded-lg"
            >
              <Download className="w-3.5 h-3.5" />
              {t.exportCsv}
            </button>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-xs">
              <thead className="bg-slate-50 dark:bg-slate-950/60 text-slate-500 border-b border-slate-200 dark:border-slate-800">
                <tr>
                  <th className="px-4 py-2.5 text-left font-medium">Timestamp</th>
                  <th className="px-4 py-2.5 text-left font-medium">Staff / Actor</th>
                  <th className="px-4 py-2.5 text-left font-medium">Action</th>
                  <th className="px-4 py-2.5 text-left font-medium">Target &amp; Details</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                {filteredAuditLogs.map((log) => (
                  <tr key={log.id}>
                    <td className="px-4 py-2.5 font-mono text-slate-500 whitespace-nowrap">
                      {formatDateTime(log.createdAt)}
                    </td>
                    <td className="px-4 py-2.5 font-semibold text-slate-900 dark:text-white">
                      {log.actorName}
                    </td>
                    <td className="px-4 py-2.5 font-mono text-[11px] text-blue-600 dark:text-blue-400">
                      {log.action}
                    </td>
                    <td className="px-4 py-2.5">
                      <div className="font-medium text-slate-900 dark:text-white">
                        {log.targetName}
                      </div>
                      <div className="text-[11px] text-slate-500">{log.details}</div>
                    </td>
                  </tr>
                ))}
                {filteredAuditLogs.length === 0 && (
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
      )}

      {/* TAB: Daily Cash Register Closing / Shift Z-Report */}
      {subTab === 'cash_closing' && (
        <div className="grid grid-cols-1 xl:grid-cols-12 gap-6 items-start">
          <form
            onSubmit={handleCloseShift}
            className="xl:col-span-5 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5 space-y-4 text-xs"
          >
            <div className="flex items-center justify-between gap-2">
              <h3 className="text-sm font-semibold flex items-center gap-2">
                <ClipboardCheck className="w-4 h-4 text-blue-600" />
                {L(
                  'দিন শেষে ক্যাশ ড্রয়ার ক্লোজিং (Z-Report)',
                  'Daily Cash Register Closing (Z-Report)',
                  'दैनिक कैश रजिस्टर क्लोज़िंग (Z-Report)',
                  'روزانہ کیش رجسٹر کلوزنگ (Z-Report)'
                )}
              </h3>
            </div>

            {closingFeedback && (
              <div
                className={`p-3 rounded-lg border flex items-center gap-2 font-medium ${
                  closingIsError
                    ? 'bg-red-50 dark:bg-red-950/30 border-red-200 dark:border-red-900 text-red-700 dark:text-red-300'
                    : 'bg-emerald-50 dark:bg-emerald-950/30 border-emerald-200 dark:border-emerald-900 text-emerald-700 dark:text-emerald-300'
                }`}
              >
                <CheckCircle2 className="w-4 h-4 shrink-0" />
                <span>{closingFeedback}</span>
              </div>
            )}

            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block font-medium mb-1">
                  {L('তারিখ', 'Closing Date', 'क्लोज़िंग तिथि', 'کلوزنگ تاریخ')}
                </label>
                <input
                  type="date"
                  required
                  value={closingDate}
                  onChange={(e) => setClosingDate(e.target.value)}
                  className="w-full px-3 py-2 font-mono border border-slate-200 dark:border-slate-700 rounded-lg bg-slate-50 dark:bg-slate-950"
                />
                <p className="mt-1 text-[10px] text-slate-500 dark:text-slate-400 leading-snug">
                  {L('যে দিনের ক্যাশ মেলাচ্ছেন।', 'Date being reconciled.')}
                </p>
              </div>
              <div>
                <label className="block font-medium mb-1">
                  {L('শিফট', 'Shift', 'शिफ्ट', 'شفٹ')}
                </label>
                <select
                  value={shiftLabel}
                  onChange={(e) => setShiftLabel(e.target.value as CashShiftLabel)}
                  className="w-full px-3 py-2 border border-slate-200 dark:border-slate-700 rounded-lg bg-slate-50 dark:bg-slate-950"
                >
                  <option value="Full Day">Full Day</option>
                  <option value="Morning">Morning</option>
                  <option value="Evening">Evening</option>
                </select>
                <p className="mt-1 text-[10px] text-slate-500 dark:text-slate-400 leading-snug">
                  {L('পুরো দিন নাকি সকাল/সন্ধ্যা শিফট।', 'Full day or shift handover.')}
                </p>
              </div>
            </div>

            <div className="p-3.5 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 space-y-2">
              <div className="flex justify-between">
                <span className="text-slate-500">
                  {L('ওপেনিং ক্যাশ (+):', 'Opening Drawer Cash (+):', 'ओपनिंग ड्रॉअर कैश (+):', 'اوپننگ ڈراور کیش (+):')}
                </span>
                <span className="font-mono font-semibold">{formatBdt(openingCash)}</span>
              </div>
              <div className="flex justify-between">
                <span className="text-slate-500">
                  {L('আজকের ক্যাশ বিক্রি ও আদায় (+):', 'Cash Sales & Recoveries (+):', 'नकद बिक्री व वसूली (+):', 'نقد فروخت اور وصولی (+):')}
                </span>
                <span className="font-mono font-semibold text-emerald-600">
                  +{formatBdt(shiftSummary.cashInflows)}
                </span>
              </div>
              <div className="flex justify-between">
                <span className="text-slate-500">
                  {L('ক্যাশ খরচ / সাপ্লায়ার / বেতন (-):', 'Cash Outflows / Expenses (-):', 'नकद खर्च / भुगतान (-):', 'نقد اخراجات / ادائیگیاں (-):')}
                </span>
                <span className="font-mono font-semibold text-red-600">
                  -{formatBdt(shiftSummary.cashOutflows)}
                </span>
              </div>
              <div className="pt-2 border-t border-slate-200 dark:border-slate-800 flex justify-between text-sm font-bold">
                <span>{L('সিস্টেম অনুযায়ী ক্যাশ:', 'Expected Drawer Cash:', 'सिस्टम अनुसार कैश:', 'سسٹم کے مطابق کیش:')}</span>
                <span className="font-mono text-blue-600">
                  {formatBdt(shiftSummary.expectedCash)}
                </span>
              </div>
              <div className="flex justify-between text-[11px] text-slate-500">
                <span>{L('ডিজিটাল নেট (UPI / ওয়ালেট / ব্যাংক):', 'Net Digital Channels:', 'नेट डिजिटल माध्यम:', 'نیٹ ڈیجیٹل چینلز:')}</span>
                <span className="font-mono">{formatBdt(shiftSummary.digitalTotal)}</span>
              </div>
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block font-medium mb-1">
                  {L(`সকালের ওপেনিং ক্যাশ (${curSym})`, `Opening Cash (${curSym})`, `ओपनिंग कैश (${curSym})`, `اوپننگ کیش (${curSym})`)}
                </label>
                <input
                  type="number"
                  min={0}
                  value={openingCash || ''}
                  onChange={(e) => setOpeningCash(Number(e.target.value))}
                  className="w-full px-3 py-2 font-mono border border-slate-200 dark:border-slate-700 rounded-lg bg-slate-50 dark:bg-slate-950"
                />
                <p className="mt-1 text-[10px] text-slate-500 dark:text-slate-400 leading-snug">
                  {L('সকালে ড্রয়ারে যত টাকা ছিল। না থাকলে 0।', 'Cash present at opening; 0 if empty.')}
                </p>
              </div>
              <div>
                <label className="block font-medium mb-1">
                  {L(`হাতে গোনা আসল ক্যাশ (${curSym}) *`, `Physical Counted Cash (${curSym}) *`, `हाथ से गिना नकद (${curSym}) *`, `ہاتھ سے گنا نقد (${curSym}) *`)}
                </label>
                <input
                  type="number"
                  min={0}
                  required
                  value={countedCash || ''}
                  onChange={(e) => setCountedCash(Number(e.target.value))}
                  className="w-full px-3 py-2 font-mono font-bold border border-blue-300 dark:border-blue-800 rounded-lg bg-slate-50 dark:bg-slate-950"
                />
                <p className="mt-1 text-[10px] text-slate-500 dark:text-slate-400 leading-snug">
                  {L('আবশ্যক: দিনশেষে গুনে পাওয়া মোট নগদ টাকা।', 'Required: actual cash counted in drawer.')}
                </p>
              </div>
            </div>

            <div
              className={`p-3 rounded-lg border flex items-center justify-between font-mono font-bold ${
                shiftSummary.discrepancy === 0
                  ? 'bg-emerald-50 dark:bg-emerald-950/30 border-emerald-200 dark:border-emerald-900 text-emerald-700 dark:text-emerald-300'
                  : shiftSummary.discrepancy > 0
                  ? 'bg-blue-50 dark:bg-blue-950/30 border-blue-200 dark:border-blue-900 text-blue-700 dark:text-blue-300'
                  : 'bg-red-50 dark:bg-red-950/30 border-red-200 dark:border-red-900 text-red-700 dark:text-red-300'
              }`}
            >
              <span>
                {shiftSummary.discrepancy === 0
                  ? L('ক্যাশ সম্পূর্ণ মিলেছে (Matched)', 'Cash Balanced Perfectly', 'कैश बिल्कुल बराबर है', 'کیش بالکل برابر ہے')
                  : shiftSummary.discrepancy > 0
                  ? L('অতিরিক্ত ক্যাশ (Excess)', 'Cash Excess', 'अतिरिक्त कैश', 'اضافی کیش')
                  : L('ক্যাশ শর্ট (Shortage)', 'Cash Shortage', 'कैश कमी', 'کیش کمی')}
              </span>
              <span>
                {shiftSummary.discrepancy >= 0 ? '+' : ''}
                {formatBdt(shiftSummary.discrepancy)}
              </span>
            </div>

            <div>
              <label className="block font-medium mb-1">
                {L('নোট / কারণ', 'Closing Note / Reason', 'क्लोज़िंग नोट / कारण', 'کلوزنگ نوٹ / وجہ')}
              </label>
              <input
                value={closingNotes}
                onChange={(e) => setClosingNotes(e.target.value)}
                placeholder={L(
                  'যেমন: খুচরা বা শর্ট কারণ...',
                  'Drawer handoff note or variance explanation...',
                  'कैश हैंडओवर नोट या अंतर का कारण...',
                  'کیش ہینڈ اوور نوٹ یا فرق کی وجہ...'
                )}
                className="w-full px-3 py-2 border border-slate-200 dark:border-slate-700 rounded-lg bg-slate-50 dark:bg-slate-950"
              />
              <p className="mt-1 text-[10px] text-slate-500 dark:text-slate-400 leading-snug">
                {L('ঐচ্ছিক: টাকা কম/বেশি হলে তার কারণ লিখুন।', 'Optional explanation for any shortage/excess.')}
              </p>
            </div>

            <button
              type="submit"
              disabled={closingSaving}
              className="w-full inline-flex items-center justify-center gap-2 py-2.5 bg-blue-600 hover:bg-blue-700 text-white font-semibold rounded-lg disabled:opacity-50"
            >
              <ClipboardCheck className="w-4 h-4" />
              {closingSaving
                ? t.loading
                : L('শিফট ক্লোজ ও Z-Report সেভ করুন', 'Close Shift & Save Z-Report', 'शिफ्ट बंद करें और Z-Report सहेजें', 'شفٹ بند کریں اور Z-Report محفوظ کریں')}
            </button>
          </form>

          <div className="xl:col-span-7 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden">
            <div className="px-5 py-4 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between">
              <h3 className="text-sm font-semibold">
                {L('দৈনিক ক্যাশ ক্লোজিং হিস্টোরি', 'Daily Z-Report History', 'दैनिक Z-Report इतिहास', 'روزانہ Z-Report تاریخ')}
              </h3>
              <button
                type="button"
                onClick={() =>
                  exportCsvFile(
                    'hishabdesk_cash_closings.csv',
                    [
                      'Date',
                      'Shift',
                      'Opening',
                      'Cash In',
                      'Cash Out',
                      'Expected',
                      'Counted',
                      'Discrepancy',
                      'Digital Net',
                      'Closed By',
                      'Notes',
                    ],
                    cashClosings.map((c) => [
                      c.closingDate,
                      c.shiftLabel,
                      c.openingCash,
                      c.cashInflows,
                      c.cashOutflows,
                      c.expectedCash,
                      c.countedCash,
                      c.discrepancy,
                      c.digitalTotal,
                      c.closedByName || '',
                      c.notes || '',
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
                    <th className="px-4 py-2.5 text-left font-medium">Date &amp; Shift</th>
                    <th className="px-4 py-2.5 text-right font-medium">Expected</th>
                    <th className="px-4 py-2.5 text-right font-medium">Counted</th>
                    <th className="px-4 py-2.5 text-right font-medium">Short / Excess</th>
                    <th className="px-4 py-2.5 text-left font-medium">Closed By</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                  {cashClosings.map((c) => (
                    <tr key={c.id}>
                      <td className="px-4 py-2.5">
                        <div className="font-mono font-semibold text-slate-900 dark:text-white">
                          {c.closingDate} · {c.shiftLabel}
                        </div>
                        <div className="text-[11px] text-slate-500 font-mono">
                          Open {formatBdt(c.openingCash)} · In +{formatBdt(c.cashInflows)} · Out -
                          {formatBdt(c.cashOutflows)}
                        </div>
                        {c.notes && <div className="text-[11px] text-slate-500">{c.notes}</div>}
                      </td>
                      <td className="px-4 py-2.5 text-right font-mono tabular-nums">
                        {formatBdt(c.expectedCash)}
                      </td>
                      <td className="px-4 py-2.5 text-right font-mono tabular-nums font-bold">
                        {formatBdt(c.countedCash)}
                      </td>
                      <td
                        className={`px-4 py-2.5 text-right font-mono tabular-nums font-bold ${
                          c.discrepancy === 0
                            ? 'text-emerald-600'
                            : c.discrepancy > 0
                            ? 'text-blue-600'
                            : 'text-red-600'
                        }`}
                      >
                        {c.discrepancy >= 0 ? '+' : ''}
                        {formatBdt(c.discrepancy)}
                      </td>
                      <td className="px-4 py-2.5 text-slate-600 dark:text-slate-300">
                        <div>{c.closedByName || 'Staff'}</div>
                        <div className="text-[10px] text-slate-500 dark:text-slate-400">
                          {formatDateTime(c.createdAt)}
                        </div>
                      </td>
                    </tr>
                  ))}
                  {cashClosings.length === 0 && (
                    <tr>
                      <td colSpan={5} className="px-4 py-10 text-center text-slate-500">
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

      {subTab === 'pnl' && isAdminView && (
        <ProfitLossBudgetPanel
          lang={lang}
          orgId={orgId}
          uid={uid}
          sales={sales}
          ledgerEntries={ledgerEntries}
          payrolls={payrolls}
          stockAdjustments={stockAdjustments}
          branches={branches}
          expenseBudgets={expenseBudgets}
          onRefresh={onRefresh}
        />
      )}

      {subTab === 'recurring' && isAdminView && (
        <RecurringExpensesPanel
          lang={lang}
          orgId={orgId}
          uid={uid}
          userName={userName}
          recurringExpenses={recurringExpenses}
          onRefresh={onRefresh}
        />
      )}

      {subTab === 'partners' && isAdminView && (
        <PartnersEquityPanel
          lang={lang}
          orgId={orgId}
          uid={uid}
          userName={userName}
          partners={partners}
          partnerTransactions={partnerTransactions}
          sales={sales}
          saleReturns={saleReturns}
          ledgerEntries={ledgerEntries}
          stockAdjustments={stockAdjustments}
          onRefresh={onRefresh}
        />
      )}

      {subTab === 'courier_cod' && (
        <CourierCodPanel
          lang={lang}
          isAdminView={isAdminView}
          orgId={orgId}
          uid={uid}
          userName={userName}
          sales={sales}
          courierSettlements={courierSettlements}
          onRefresh={onRefresh}
        />
      )}

      {isAdminView && subTab === 'enterprise' && (
        <EnterpriseErpHub
          lang={lang}
          orgId={orgId}
          uid={uid}
          userName={userName}
          products={products}
          dealers={dealers}
          suppliers={suppliers}
          purchases={purchases}
          shipments={shipments}
          sales={sales}
          ledgerEntries={ledgerEntries}
          settings={settings}
          periodLocks={periodLocks}
          pdcCheques={pdcCheques}
          contraEntries={contraEntries}
          fxContracts={fxContracts}
          commissionSlabs={commissionSlabs}
          priceRules={priceRules}
          onRefresh={onRefresh}
        />
      )}

      {subTab === 'attendance' && (
        <StaffAttendancePanel
          lang={lang}
          isAdminView={isAdminView}
          orgId={orgId}
          uid={uid}
          userName={userName}
          staffUsers={staffUsers}
          sales={sales}
          attendances={staffAttendances}
          targets={staffTargets}
          onRefresh={onRefresh}
        />
      )}

      <CsvImportModal
        open={ledgerCsvOpen}
        onClose={() => setLedgerCsvOpen(false)}
        lang={lang}
        title={L(
          'ক্যাশবুক ও খরচ তালিকা ইমপোর্ট (CSV)',
          'Bulk Import Cashbook & Expenses (CSV)',
          'कैशबुक व खर्च सूची आयात (CSV)',
          'کیش بک اور اخراجات امپورٹ (CSV)'
        )}
        templateFilename="hishabdesk_cashbook_template.csv"
        templateHeaders={['Type', 'Category', 'Party', 'Method', 'Amount', 'Reference No', 'Notes']}
        templateSampleRows={[
          ['expense', 'Shop Rent', 'Landlord', 'Bank Transfer', 25000, 'RENT-DEC', 'Monthly shop rent'],
          ['expense', 'Electricity Bill', 'DESCO', 'bKash', 4200, 'ELEC-12', 'Shop meter bill'],
          ['dealer_payment', 'Due Collection', 'Karim Enterprise', 'Nagad', 10000, 'TRX8899', 'Partial due'],
        ]}
        previewColumns={[
          { key: 'entryType', label: 'Type' },
          { key: 'category', label: 'Category' },
          { key: 'partyName', label: 'Party' },
          { key: 'paymentMethod', label: 'Method' },
          { key: 'amount', label: 'Amount', align: 'right' },
        ]}
        parseRows={(rows) => {
          const firstLower = rows[0].map((c) => c.toLowerCase());
          const hasHeader = firstLower.some(
            (c) => c.includes('category') || c.includes('amount') || c.includes('type')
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
            const amount = Number(r[col(['amount'], 4)]) || 0;
            const category = (r[col(['category'], 1)] || '').trim();
            if (amount <= 0 || !category) {
              skippedCount += 1;
              continue;
            }
            items.push({
              entryType: (r[col(['type'], 0)] || 'expense').trim(),
              category,
              partyName: (r[col(['party'], 2)] || '').trim(),
              paymentMethod: (r[col(['method'], 3)] || 'Cash').trim(),
              amount,
              referenceNo: (r[col(['ref'], 5)] || '').trim(),
              notes: (r[col(['note'], 6)] || '').trim(),
            });
          }
          return { items, skippedCount };
        }}
        onImport={async (items) => {
          const count = await saveLedgerEntriesBulk(
            orgId,
            uid,
            userName,
            items as Parameters<typeof saveLedgerEntriesBulk>[3]
          );
          await onRefresh();
          return count;
        }}
      />
    </div>
  );
}
