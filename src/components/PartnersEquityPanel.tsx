import {
  AlertTriangle,
  ArrowDownLeft,
  ArrowUpRight,
  CheckCircle2,
  Download,
  Edit3,
  FileText,
  Landmark,
  MessageCircle,
  Plus,
  Printer,
  RefreshCw,
  Search,
  Sparkles,
  Trash2,
  UserCheck,
  Users,
  UserX,
  Wallet,
  X,
} from 'lucide-react';
import { useMemo, useState } from 'react';
import { useBackHandler } from '../hooks/useMobileBack';
import { makeL } from '../i18n';
import {
  deletePartner,
  deletePartnerTransaction,
  distributeMonthlyProfit,
  recordPartnerTransaction,
  savePartner,
  togglePartnerActive,
  tsMillis,
} from '../services/erpService';
import type {
  LangCode,
  LedgerPaymentMethod,
  LedgerTransaction,
  Partner,
  PartnerTransaction,
  PartnerTransactionType,
  SaleMemo,
  SaleReturn,
  StockAdjustment,
} from '../types';
import {
  buildWhatsAppUrl,
  exportCsvFile,
  formatBdt,
  formatDateTime,
  getActiveCurrencySymbol,
  getLocalDateStr,
  getLocalYearMonth,
} from '../utils/format';
import { formatUserError } from '../utils/friendlyError';

interface PartnersEquityPanelProps {
  lang: LangCode;
  orgId: string;
  uid: string;
  userName: string;
  partners: Partner[];
  partnerTransactions: PartnerTransaction[];
  sales: SaleMemo[];
  saleReturns: SaleReturn[];
  ledgerEntries: LedgerTransaction[];
  stockAdjustments: StockAdjustment[];
  onRefresh: () => Promise<void>;
}

const EQUITY_METHODS: LedgerPaymentMethod[] = [
  'Cash',
  'Bank Transfer',
  'bKash',
  'Nagad',
  'Rocket',
  'UPI',
  'JazzCash',
  'Easypaisa',
];

const SHARE_BAR_COLORS = [
  'bg-blue-600',
  'bg-emerald-600',
  'bg-blue-600',
  'bg-amber-500',
  'bg-red-500',
  'bg-cyan-600',
  'bg-violet-600',
  'bg-teal-600',
];

const ROLE_PRESETS = [
  'Managing Partner',
  'Senior Partner',
  'Investor / Silent Partner',
  'Equal Partner',
  'Proprietor',
];

function computePartnerNetCapital(p: Partner): number {
  return (
    Math.round(
      ((Number(p.openingCapital) || 0) +
        (Number(p.totalInvested) || 0) +
        (Number(p.totalProfitReinvested) || 0) -
        (Number(p.totalWithdrawn) || 0)) *
        100
    ) / 100
  );
}

function computePartnerTotalProfit(p: Partner): number {
  return (
    Math.round(
      ((Number(p.totalProfitPaid) || 0) + (Number(p.totalProfitReinvested) || 0)) * 100
    ) / 100
  );
}

export function PartnersEquityPanel({
  lang,
  orgId,
  uid,
  userName,
  partners,
  partnerTransactions,
  sales,
  saleReturns,
  ledgerEntries,
  stockAdjustments,
  onRefresh,
}: PartnersEquityPanelProps) {
  const L = makeL(lang);
  const curSym = getActiveCurrencySymbol();

  const [feedback, setFeedback] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);
  const [busy, setBusy] = useState(false);

  // Add / Edit Partner modal
  const [partnerModalOpen, setPartnerModalOpen] = useState(false);
  const [editingPartner, setEditingPartner] = useState<Partner | null>(null);
  const [pName, setPName] = useState('');
  const [pPhone, setPPhone] = useState('');
  const [pNid, setPNid] = useState('');
  const [pRole, setPRole] = useState(ROLE_PRESETS[0]);
  const [pShare, setPShare] = useState(50);
  const [pOpening, setPOpening] = useState(0);
  const [pJoined, setPJoined] = useState(() => getLocalDateStr());
  const [pActive, setPActive] = useState(true);
  const [pNotes, setPNotes] = useState('');
  const [pErr, setPErr] = useState('');

  // Record Capital / Drawing / Profit Payout modal
  const [txModalOpen, setTxModalOpen] = useState(false);
  const [txPartnerId, setTxPartnerId] = useState('');
  const [txType, setTxType] = useState<PartnerTransactionType>('investment');
  const [txAmount, setTxAmount] = useState(0);
  const [txMethod, setTxMethod] = useState<LedgerPaymentMethod>('Cash');
  const [txMonth, setTxMonth] = useState(() => getLocalYearMonth());
  const [txRef, setTxRef] = useState('');
  const [txNotes, setTxNotes] = useState('');
  const [txSyncCashbook, setTxSyncCashbook] = useState(true);
  const [txErr, setTxErr] = useState('');

  // Monthly Profit Distribution Wizard modal
  const [distModalOpen, setDistModalOpen] = useState(false);
  const [distMonth, setDistMonth] = useState(() => getLocalYearMonth());
  const [distReservePct, setDistReservePct] = useState(0);
  const [distUseCustom, setDistUseCustom] = useState(false);
  const [distCustomPool, setDistCustomPool] = useState(0);
  const [distSyncCashbook, setDistSyncCashbook] = useState(true);
  const [distNotes, setDistNotes] = useState('');
  const [distModeMap, setDistModeMap] = useState<
    Record<string, 'profit_payout' | 'profit_reinvest'>
  >({});
  const [distMethodMap, setDistMethodMap] = useState<Record<string, LedgerPaymentMethod>>({});
  const [distErr, setDistErr] = useState('');

  // Statement modal
  const [statementPartner, setStatementPartner] = useState<Partner | null>(null);

  // Confirm delete states (no window.confirm)
  const [confirmDeleteTx, setConfirmDeleteTx] = useState<PartnerTransaction | null>(null);
  const [confirmDeletePartner, setConfirmDeletePartner] = useState<Partner | null>(null);

  // Transaction filters
  const [txFilterPartner, setTxFilterPartner] = useState('all');
  const [txFilterType, setTxFilterType] = useState<'all' | PartnerTransactionType>('all');
  const [txSearch, setTxSearch] = useState('');

  useBackHandler(partnerModalOpen, () => setPartnerModalOpen(false));
  useBackHandler(txModalOpen, () => setTxModalOpen(false));
  useBackHandler(distModalOpen, () => setDistModalOpen(false));
  useBackHandler(Boolean(statementPartner), () => setStatementPartner(null));
  useBackHandler(Boolean(confirmDeleteTx), () => setConfirmDeleteTx(null));
  useBackHandler(Boolean(confirmDeletePartner), () => setConfirmDeletePartner(null));

  const activePartners = useMemo(() => partners.filter((p) => p.active), [partners]);
  const totalActiveShare = useMemo(
    () =>
      Math.round(activePartners.reduce((sum, p) => sum + (Number(p.sharePercent) || 0), 0) * 100) /
      100,
    [activePartners]
  );

  const summary = useMemo(() => {
    let totalEquity = 0;
    let totalWithdrawn = 0;
    let totalProfitPaid = 0;
    let totalProfitReinvested = 0;
    let totalOpening = 0;
    let totalInvested = 0;
    for (const p of partners) {
      totalEquity += computePartnerNetCapital(p);
      totalWithdrawn += Number(p.totalWithdrawn) || 0;
      totalProfitPaid += Number(p.totalProfitPaid) || 0;
      totalProfitReinvested += Number(p.totalProfitReinvested) || 0;
      totalOpening += Number(p.openingCapital) || 0;
      totalInvested += Number(p.totalInvested) || 0;
    }
    return {
      totalEquity,
      totalWithdrawn,
      totalProfitPaid,
      totalProfitReinvested,
      totalProfitAll: totalProfitPaid + totalProfitReinvested,
      totalOpening,
      totalInvested,
    };
  }, [partners]);

  const txCountByPartner = useMemo(() => {
    const map: Record<string, number> = {};
    for (const t of partnerTransactions) {
      map[t.partnerId] = (map[t.partnerId] || 0) + 1;
    }
    return map;
  }, [partnerTransactions]);

  // Monthly Profit calculation from live ERP records (local timezone YYYY-MM)
  const monthStats = useMemo(() => {
    const inMonth = (ts?: { toDate?: () => Date } | null) => {
      if (!ts || typeof ts.toDate !== 'function') return false;
      return getLocalYearMonth(ts.toDate()) === distMonth;
    };

    const mSales = sales.filter((s) => s.paymentStatus !== 'returned' && inMonth(s.createdAt));
    const mNonCashReturns = saleReturns
      .filter((r) => r.settlement !== 'cash_refund' && inMonth(r.createdAt))
      .reduce((sum, r) => sum + (Number(r.totalAmount) || 0), 0);
    const revenue = Math.max(
      0,
      mSales.reduce(
        (sum, s) =>
          sum + (s.subtotal - s.discount - (s.loyaltyDiscountAmount || 0) + s.courierCharge),
        0
      ) - mNonCashReturns
    );
    const cogs = mSales.reduce((sum, s) => sum + (Number(s.totalLandedCost) || 0), 0);
    const expensesAndSalary = ledgerEntries
      .filter(
        (l) =>
          (l.entryType === 'expense' || l.entryType === 'salary_payout') && inMonth(l.createdAt)
      )
      .reduce((sum, l) => sum + (Number(l.amount) || 0), 0);
    const stockLoss = stockAdjustments
      .filter((a) => inMonth(a.createdAt) && a.varianceValueBdt < 0)
      .reduce((sum, a) => sum + Math.abs(a.varianceValueBdt), 0);

    const netProfit = Math.round((revenue - cogs - expensesAndSalary - stockLoss) * 100) / 100;

    const alreadyDistributed = partnerTransactions
      .filter(
        (t) =>
          t.monthLabel === distMonth &&
          (t.txType === 'profit_payout' || t.txType === 'profit_reinvest')
      )
      .reduce((sum, t) => sum + (Number(t.amount) || 0), 0);

    return { revenue, cogs, expensesAndSalary, stockLoss, netProfit, alreadyDistributed };
  }, [distMonth, sales, saleReturns, ledgerEntries, stockAdjustments, partnerTransactions]);

  const distributablePool = useMemo(() => {
    if (distUseCustom) return Math.max(0, Math.round((Number(distCustomPool) || 0) * 100) / 100);
    const pct = Math.min(100, Math.max(0, Number(distReservePct) || 0));
    const afterReserve = Math.max(0, monthStats.netProfit) * ((100 - pct) / 100);
    return Math.round(afterReserve * 100) / 100;
  }, [distUseCustom, distCustomPool, distReservePct, monthStats.netProfit]);

  // Exact allocation math with rounding remainder assigned to highest-share partner
  const distributionPreview = useMemo(() => {
    const shareBase = activePartners.reduce((s, p) => s + Math.max(0, p.sharePercent || 0), 0);
    if (shareBase <= 0 || distributablePool <= 0) return [];
    const rows = activePartners
      .filter((p) => (p.sharePercent || 0) > 0)
      .map((p) => {
        const effectiveRatio = p.sharePercent / shareBase;
        const rawAmt = distributablePool * effectiveRatio;
        const floored = Math.floor(rawAmt * 100) / 100;
        return {
          partner: p,
          shareRatioPct: Math.round(effectiveRatio * 10000) / 100,
          amount: floored,
          mode: distModeMap[p.id] || 'profit_payout',
          paymentMethod: distMethodMap[p.id] || 'Cash',
        };
      });
    const allocatedSum = Math.round(rows.reduce((s, r) => s + r.amount, 0) * 100) / 100;
    const remainder = Math.round((distributablePool - allocatedSum) * 100) / 100;
    if (rows.length > 0 && remainder > 0) {
      // Highest share partner is sorted first
      rows[0].amount = Math.round((rows[0].amount + remainder) * 100) / 100;
    }
    return rows;
  }, [activePartners, distributablePool, distModeMap, distMethodMap]);

  const txTypeMeta = (type: PartnerTransactionType) => {
    switch (type) {
      case 'investment':
        return {
          label: L('মূলধন জমা', 'Investment', 'पूंजी जमा', 'سرمایہ جمع'),
          badge:
            'bg-emerald-50 text-emerald-700 dark:bg-emerald-950/50 dark:text-emerald-300 border-emerald-200 dark:border-emerald-800',
          sign: '+',
          amountCls: 'text-emerald-600 dark:text-emerald-400',
        };
      case 'drawing':
        return {
          label: L('উত্তোলন (Drawing)', 'Drawing', 'निकासी (Drawing)', 'نکالنا (Drawing)'),
          badge:
            'bg-red-50 text-red-700 dark:bg-red-950/50 dark:text-red-300 border-red-200 dark:border-red-800',
          sign: '-',
          amountCls: 'text-red-600 dark:text-red-400',
        };
      case 'profit_payout':
        return {
          label: L('লভ্যাংশ পরিশোধ', 'Profit Payout', 'लाभ भुगतान', 'منافع ادائیگی'),
          badge:
            'bg-blue-50 text-blue-700 dark:bg-blue-950/50 dark:text-blue-300 border-blue-200 dark:border-blue-800',
          sign: '↗',
          amountCls: 'text-blue-600 dark:text-blue-400',
        };
      case 'profit_reinvest':
        return {
          label: L('লভ্যাংশ পুনর্বিনিয়োগ', 'Profit Reinvest', 'लाभ पुनर्निवेश', 'منافع دوبارہ سرمایہ کاری'),
          badge:
            'bg-blue-50 text-blue-700 dark:bg-blue-950/50 dark:text-blue-300 border-blue-200 dark:border-blue-800',
          sign: '+',
          amountCls: 'text-blue-600 dark:text-blue-400',
        };
    }
  };

  const filteredTransactions = useMemo(() => {
    const q = txSearch.trim().toLowerCase();
    return partnerTransactions.filter((t) => {
      if (txFilterPartner !== 'all' && t.partnerId !== txFilterPartner) return false;
      if (txFilterType !== 'all' && t.txType !== txFilterType) return false;
      if (!q) return true;
      return (
        t.partnerName.toLowerCase().includes(q) ||
        (t.notes || '').toLowerCase().includes(q) ||
        (t.referenceNo || '').toLowerCase().includes(q) ||
        (t.monthLabel || '').toLowerCase().includes(q)
      );
    });
  }, [partnerTransactions, txFilterPartner, txFilterType, txSearch]);

  // Statement entries sorted chronologically with running equity balance
  const statementRows = useMemo(() => {
    if (!statementPartner) return [];
    const list = partnerTransactions
      .filter((t) => t.partnerId === statementPartner.id)
      .sort((a, b) => tsMillis(a.createdAt) - tsMillis(b.createdAt));
    let runningEquity = Number(statementPartner.openingCapital) || 0;
    return list.map((t) => {
      if (t.txType === 'investment' || t.txType === 'profit_reinvest') {
        runningEquity += Number(t.amount) || 0;
      } else if (t.txType === 'drawing') {
        runningEquity -= Number(t.amount) || 0;
      }
      return { tx: t, runningEquity: Math.round(runningEquity * 100) / 100 };
    });
  }, [statementPartner, partnerTransactions]);

  const openAddPartner = () => {
    setEditingPartner(null);
    setPName('');
    setPPhone('');
    setPNid('');
    setPRole(ROLE_PRESETS[0]);
    const remaining = Math.max(0, Math.round((100 - totalActiveShare) * 100) / 100);
    setPShare(remaining > 0 ? remaining : 0);
    setPOpening(0);
    setPJoined(getLocalDateStr());
    setPActive(true);
    setPNotes('');
    setPErr('');
    setPartnerModalOpen(true);
  };

  const openEditPartner = (p: Partner) => {
    setEditingPartner(p);
    setPName(p.name);
    setPPhone(p.phone || '');
    setPNid(p.nidOrRef || '');
    setPRole(p.roleTitle || ROLE_PRESETS[0]);
    setPShare(p.sharePercent);
    setPOpening(p.openingCapital);
    setPJoined(p.joinedDate || getLocalDateStr());
    setPActive(p.active);
    setPNotes(p.notes || '');
    setPErr('');
    setPartnerModalOpen(true);
  };

  const openRecordTx = (partner?: Partner, presetType: PartnerTransactionType = 'investment') => {
    setTxPartnerId(partner?.id || activePartners[0]?.id || partners[0]?.id || '');
    setTxType(presetType);
    setTxAmount(0);
    setTxMethod('Cash');
    setTxMonth(getLocalYearMonth());
    setTxRef('');
    setTxNotes('');
    setTxSyncCashbook(presetType !== 'profit_reinvest');
    setTxErr('');
    setTxModalOpen(true);
  };

  const openDistributionModal = () => {
    setDistMonth(getLocalYearMonth());
    setDistReservePct(0);
    setDistUseCustom(false);
    setDistCustomPool(0);
    setDistSyncCashbook(true);
    setDistNotes('');
    setDistErr('');
    setDistModalOpen(true);
  };

  const handleSavePartner = async (e: React.FormEvent) => {
    e.preventDefault();
    setPErr('');
    const otherActiveShare = activePartners
      .filter((x) => x.id !== editingPartner?.id)
      .reduce((s, x) => s + (x.sharePercent || 0), 0);
    const nextShare = Math.min(100, Math.max(0, Number(pShare) || 0));
    if (pActive && otherActiveShare + nextShare > 100.01) {
      setPErr(
        L(
          `মোট সক্রিয় শেয়ার ১০০% ছাড়িয়ে যাবে (অন্যান্য পার্টনার: ${otherActiveShare.toFixed(2)}%)। সর্বোচ্চ ${(100 - otherActiveShare).toFixed(2)}% দিতে পারবেন।`,
          `Total active share would exceed 100% (other partners hold ${otherActiveShare.toFixed(2)}%). Max allowed is ${Math.max(0, 100 - otherActiveShare).toFixed(2)}%.`,
          `कुल सक्रिय शेयर 100% से अधिक हो जाएगा (अन्य पार्टनर: ${otherActiveShare.toFixed(2)}%)।`,
          `کل فعال شیئر 100% سے زیادہ ہو جائے گا (دیگر پارٹنرز: ${otherActiveShare.toFixed(2)}%)۔`
        )
      );
      return;
    }

    setBusy(true);
    try {
      await savePartner({
        orgId,
        uid,
        userName,
        existingId: editingPartner?.id,
        name: pName,
        phone: pPhone,
        nidOrRef: pNid,
        roleTitle: pRole,
        sharePercent: nextShare,
        openingCapital: pOpening,
        joinedDate: pJoined,
        active: pActive,
        notes: pNotes,
      });
      setPartnerModalOpen(false);
      setFeedback({
        type: 'ok',
        text: editingPartner
          ? L('পার্টনারের তথ্য আপডেট হয়েছে।', 'Partner profile updated.', 'पार्टनर अपडेट हुआ।', 'پارٹنر اپ ڈیٹ ہو گیا۔')
          : L('নতুন পার্টনার সফলভাবে যুক্ত হয়েছে।', 'New partner added successfully.', 'नया पार्टनर जोड़ा गया।', 'نیا پارٹنر شامل ہو گیا۔'),
      });
      await onRefresh();
    } catch (err) {
      setPErr(formatUserError(err, lang));
    } finally {
      setBusy(false);
    }
  };

  const handleRecordTx = async (e: React.FormEvent) => {
    e.preventDefault();
    setTxErr('');
    const target = partners.find((p) => p.id === txPartnerId);
    if (!target) {
      setTxErr(L('পার্টনার নির্বাচন করুন।', 'Please select a partner.', 'पार्टनर चुनें।', 'پارٹنر منتخب کریں۔'));
      return;
    }
    if (!txAmount || txAmount <= 0) {
      setTxErr(L('সঠিক টাকার পরিমাণ লিখুন।', 'Enter a valid amount greater than zero.', 'सही राशि दर्ज करें।', 'درست رقم درج کریں۔'));
      return;
    }
    setBusy(true);
    try {
      await recordPartnerTransaction({
        orgId,
        partner: target,
        txType,
        amount: txAmount,
        paymentMethod: txMethod,
        monthLabel: txType === 'profit_payout' || txType === 'profit_reinvest' ? txMonth : '',
        referenceNo: txRef,
        notes: txNotes,
        syncCashbook: txSyncCashbook,
        uid,
        userName,
      });
      setTxModalOpen(false);
      setFeedback({
        type: 'ok',
        text: L(
          'লেনদেন সফলভাবে মূলধন খাতা ও ক্যাশবুকে সংরক্ষিত হয়েছে!',
          'Transaction saved to Partner Equity ledger!',
          'लेनदेन पार्टनर खाते में सहेजा गया!',
          'لین دین پارٹنر کھاتے میں محفوظ ہو گیا!'
        ),
      });
      await onRefresh();
    } catch (err) {
      setTxErr(formatUserError(err, lang));
    } finally {
      setBusy(false);
    }
  };

  const handleConfirmDistribution = async (e: React.FormEvent) => {
    e.preventDefault();
    setDistErr('');
    if (distributionPreview.length === 0) {
      setDistErr(
        L(
          'বণ্টনের জন্য সক্রিয় পার্টনার এবং ধনাত্মক লভ্যাংশ পরিমাণ থাকতে হবে।',
          'Provide a positive profit pool and at least one active partner with share > 0%.',
          'सकारात्मक लाभ राशि और कम से कम एक सक्रिय पार्टनर आवश्यक है।',
          'مثبت منافع اور کم از کم ایک فعال پارٹنر ضروری ہے۔'
        )
      );
      return;
    }
    setBusy(true);
    try {
      const res = await distributeMonthlyProfit({
        orgId,
        monthLabel: distMonth,
        allocations: distributionPreview.map((r) => ({
          partner: r.partner,
          amount: r.amount,
          mode: r.mode,
          paymentMethod: r.paymentMethod,
        })),
        syncCashbook: distSyncCashbook,
        notes: distNotes,
        uid,
        userName,
      });
      setDistModalOpen(false);
      setFeedback({
        type: 'ok',
        text: L(
          `${distMonth} মাসের ${formatBdt(res.totalDistributed)} লভ্যাংশ ${res.count} জন পার্টনারের মধ্যে বণ্টন সম্পন্ন হয়েছে!`,
          `Distributed ${formatBdt(res.totalDistributed)} across ${res.count} partner(s) for ${distMonth}.`,
          `${distMonth} के लिए ${formatBdt(res.totalDistributed)} लाभ ${res.count} पार्टनरों में बांटा गया।`,
          `${distMonth} کے لیے ${formatBdt(res.totalDistributed)} منافع ${res.count} پارٹنرز میں تقسیم ہو گیا۔`
        ),
      });
      await onRefresh();
    } catch (err) {
      setDistErr(formatUserError(err, lang));
    } finally {
      setBusy(false);
    }
  };

  const handleToggleActive = async (p: Partner) => {
    setBusy(true);
    setFeedback(null);
    try {
      await togglePartnerActive({
        orgId,
        partnerId: p.id,
        partnerName: p.name,
        active: !p.active,
        uid,
        userName,
      });
      await onRefresh();
    } catch (err) {
      setFeedback({ type: 'err', text: formatUserError(err, lang) });
    } finally {
      setBusy(false);
    }
  };

  const handleDeletePartnerConfirmed = async () => {
    if (!confirmDeletePartner) return;
    setBusy(true);
    setFeedback(null);
    try {
      await deletePartner({
        orgId,
        partnerId: confirmDeletePartner.id,
        partnerName: confirmDeletePartner.name,
        uid,
        userName,
      });
      setConfirmDeletePartner(null);
      setFeedback({
        type: 'ok',
        text: L('পার্টনার প্রোফাইল মুছে ফেলা হয়েছে।', 'Partner profile deleted.', 'पार्टनर हटाया गया।', 'پارٹنر حذف ہو گیا۔'),
      });
      await onRefresh();
    } catch (err) {
      setConfirmDeletePartner(null);
      setFeedback({ type: 'err', text: formatUserError(err, lang) });
    } finally {
      setBusy(false);
    }
  };

  const handleDeleteTxConfirmed = async () => {
    if (!confirmDeleteTx) return;
    setBusy(true);
    setFeedback(null);
    try {
      await deletePartnerTransaction({
        orgId,
        tx: confirmDeleteTx,
        uid,
        userName,
      });
      setConfirmDeleteTx(null);
      setFeedback({
        type: 'ok',
        text: L(
          'লেনদেন বাতিল করা হয়েছে ও পার্টনারের ব্যালেন্স রিভার্স হয়েছে।',
          'Transaction reversed and balances updated.',
          'लेनदेन वापस किया गया और बैलेंस अपडेट हुआ।',
          'لین دین منسوخ اور بیلنس اپ ڈیٹ ہو گیا۔'
        ),
      });
      await onRefresh();
    } catch (err) {
      setConfirmDeleteTx(null);
      setFeedback({ type: 'err', text: formatUserError(err, lang) });
    } finally {
      setBusy(false);
    }
  };

  const handleExportPartnersCsv = () => {
    exportCsvFile(
      `hishabdesk_partners_equity_${getLocalDateStr()}.csv`,
      [
        'Name',
        'Role',
        'Phone',
        'NID/Ref',
        'Share %',
        'Status',
        'Opening Capital',
        'Additional Invested',
        'Profit Reinvested',
        'Total Drawings',
        'Net Capital Balance',
        'Profit Paid Out',
        'Lifetime Profit Earned',
        'Joined Date',
        'Notes',
      ],
      partners.map((p) => [
        p.name,
        p.roleTitle || '',
        p.phone || '',
        p.nidOrRef || '',
        p.sharePercent,
        p.active ? 'Active' : 'Inactive',
        p.openingCapital,
        p.totalInvested,
        p.totalProfitReinvested,
        p.totalWithdrawn,
        computePartnerNetCapital(p),
        p.totalProfitPaid,
        computePartnerTotalProfit(p),
        p.joinedDate || '',
        p.notes || '',
      ])
    );
  };

  const handleExportTxCsv = () => {
    exportCsvFile(
      `hishabdesk_partner_ledger_${getLocalDateStr()}.csv`,
      ['Date', 'Partner', 'Type', 'Amount', 'Method', 'Month', 'Reference', 'Cashbook Synced', 'Notes', 'By'],
      filteredTransactions.map((t) => [
        formatDateTime(t.createdAt),
        t.partnerName,
        t.txType,
        t.amount,
        t.paymentMethod,
        t.monthLabel || '',
        t.referenceNo || '',
        t.syncCashbook ? 'Yes' : 'No',
        t.notes || '',
        t.createdByName || '',
      ])
    );
  };

  const shareStatusColor =
    Math.abs(totalActiveShare - 100) < 0.01
      ? 'text-emerald-600 dark:text-emerald-400'
      : totalActiveShare > 100
        ? 'text-red-600 dark:text-red-400'
        : 'text-amber-600 dark:text-amber-400';

  return (
    <div className="space-y-6">
      {/* Header Actions */}
      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-4 sm:p-5 flex flex-wrap items-center justify-between gap-3">
        <div className="space-y-1">
          <h2 className="text-base font-bold text-slate-900 dark:text-white flex items-center gap-2">
            <Landmark className="w-5 h-5 text-blue-600 shrink-0" />
            {L(
              'পার্টনার মূলধন ও লভ্যাংশ খাতা (Equity & Profit)',
              'Partner Capital, Equity & Profit Distribution',
              'पार्टनर पूंजी और लाभ वितरण खाता',
              'پارٹنر سرمایہ اور منافع کی تقسیم کا کھاتہ'
            )}
          </h2>
          <p className="text-xs text-slate-500 dark:text-slate-400">
            {L(
              'একাধিক বিনিয়োগকারীর মূলধন, উত্তোলন (Drawings), মালিকানা % এবং মাসিক নিট লাভের স্বয়ংক্রিয় বণ্টন হিসাব — ক্যাশবুকের সাথে ডাবল-এন্ট্রি সিঙ্কসহ।',
              'Track partner investments, drawings, ownership shares, and automated monthly profit payouts synced cleanly to your wallets without distorting operating P&L.',
              'पार्टनर निवेश, निकासी, स्वामित्व % और मासिक शुद्ध लाभ का सटीक वितरण।',
              'پارٹنر سرمایہ کاری، نکاس، ملکیت % اور ماہانہ خالص منافع کی درست تقسیم۔'
            )}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={openDistributionModal}
            disabled={activePartners.length === 0}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 disabled:opacity-50 text-white text-xs font-semibold shadow-xs"
          >
            <Sparkles className="w-3.5 h-3.5" />
            {L('মাসিক লভ্যাংশ বণ্টন', 'Distribute Profit', 'मासिक लाभ बाँटें', 'ماہانہ منافع تقسیم')}
          </button>
          <button
            type="button"
            onClick={() => openRecordTx(undefined, 'investment')}
            disabled={partners.length === 0}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl border border-slate-200 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800 disabled:opacity-50 text-xs font-semibold"
          >
            <Wallet className="w-3.5 h-3.5 text-blue-600" />
            {L('জমা / উত্তোলন এন্ট্রি', 'Capital / Drawing', 'जमा / निकासी', 'جمع / نکاس')}
          </button>
          <button
            type="button"
            onClick={openAddPartner}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-xs font-semibold"
          >
            <Plus className="w-4 h-4" />
            {L('নতুন পার্টনার', 'Add Partner', 'नया पार्टनर', 'نیا پارٹنر')}
          </button>
        </div>
      </div>

      {feedback && (
        <div
          className={`flex items-center justify-between gap-3 p-3 rounded-xl border text-xs font-medium ${
            feedback.type === 'ok'
              ? 'bg-emerald-50 dark:bg-emerald-950/40 border-emerald-200 dark:border-emerald-800 text-emerald-800 dark:text-emerald-200'
              : 'bg-red-50 dark:bg-red-950/40 border-red-200 dark:border-red-800 text-red-700 dark:text-red-300'
          }`}
        >
          <div className="flex items-center gap-2">
            {feedback.type === 'ok' ? (
              <CheckCircle2 className="w-4 h-4 shrink-0" />
            ) : (
              <AlertTriangle className="w-4 h-4 shrink-0" />
            )}
            <span>{feedback.text}</span>
          </div>
          <button type="button" onClick={() => setFeedback(null)} className="p-1 rounded hover:bg-black/5">
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      )}

      {/* KPI Strip */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-4 space-y-1">
          <div className="text-[11px] text-slate-500">
            {L('মোট নিট মূলধন (Net Equity)', 'Total Net Capital Equity', 'कुल शुद्ध पूंजी', 'کل خالص سرمایہ')}
          </div>
          <div
            className={`text-lg sm:text-2xl font-bold font-mono tabular-nums ${
              summary.totalEquity >= 0 ? 'text-slate-900 dark:text-white' : 'text-red-600'
            }`}
          >
            {formatBdt(summary.totalEquity)}
          </div>
          <div className="text-[11px] text-slate-500 tabular-nums">
            {L('প্রারম্ভিক:', 'Opening:', 'प्रारंभिक:', 'ابتدائی:')} {formatBdt(summary.totalOpening)} · +
            {formatBdt(summary.totalInvested)}
          </div>
        </div>

        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-4 space-y-1">
          <div className="text-[11px] text-slate-500">
            {L('সক্রিয় শেয়ার বণ্টন', 'Active Share Allocated', 'सक्रिय शेयर आवंटन', 'فعال شیئر تقسیم')}
          </div>
          <div className={`text-lg sm:text-2xl font-bold font-mono tabular-nums ${shareStatusColor}`}>
            {totalActiveShare.toFixed(2)}%
          </div>
          <div className="text-[11px] text-slate-500">
            {Math.abs(totalActiveShare - 100) < 0.01
              ? L('সম্পূর্ণ ১০০% সমন্বিত', 'Fully balanced (100%)', '100% संतुलित', '100% متوازن')
              : totalActiveShare < 100
                ? L(
                    `${(100 - totalActiveShare).toFixed(2)}% বরাদ্দ বাকি`,
                    `${(100 - totalActiveShare).toFixed(2)}% unallocated`,
                    `${(100 - totalActiveShare).toFixed(2)}% शेष`,
                    `${(100 - totalActiveShare).toFixed(2)}% غیر مختص`
                  )
                : L('১০০% অতিক্রম করেছে!', 'Exceeds 100%!', '100% से अधिक!', '100% سے زیادہ!')}
          </div>
        </div>

        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-4 space-y-1">
          <div className="text-[11px] text-slate-500">
            {L('মোট উত্তোলন (Drawings)', 'Total Partner Drawings', 'कुल निकासी', 'کل نکاس')}
          </div>
          <div className="text-lg sm:text-2xl font-bold font-mono tabular-nums text-red-600 dark:text-red-400">
            {formatBdt(summary.totalWithdrawn)}
          </div>
          <div className="text-[11px] text-slate-500">
            {L('ব্যবসায়িক খরচে প্রভাব ফেলে না', 'Reduces equity, not P&L', 'खर्च में शामिल नहीं', 'منافع نقصان میں شامل نہیں')}
          </div>
        </div>

        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-4 space-y-1">
          <div className="text-[11px] text-slate-500">
            {L('মোট বণ্টিত লাভ', 'Total Profit Distributed', 'कुल वितरित लाभ', 'کل تقسیم شدہ منافع')}
          </div>
          <div className="text-lg sm:text-2xl font-bold font-mono tabular-nums text-emerald-600 dark:text-emerald-400">
            {formatBdt(summary.totalProfitAll)}
          </div>
          <div className="text-[11px] text-slate-500 tabular-nums">
            {L('নগদ:', 'Paid:', 'नकद:', 'ادا:')} {formatBdt(summary.totalProfitPaid)} ·{' '}
            {L('রি-ইনভেস্ট:', 'Reinv:', 'पुनर्निवेश:', 'دوبارہ:')} {formatBdt(summary.totalProfitReinvested)}
          </div>
        </div>
      </div>

      {/* Ownership Share Bar */}
      {activePartners.length > 0 && (
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-4 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
            <span className="font-semibold text-slate-900 dark:text-white">
              {L('মালিকানা অনুপাত (Ownership Breakdown)', 'Ownership Breakdown', 'स्वामित्व अनुपात', 'ملکیت کا تناسب')}
            </span>
            <span className="text-[11px] text-slate-500">
              {activePartners.length} {L('জন সক্রিয় পার্টনার', 'active partner(s)', 'सक्रिय पार्टनर', 'فعال پارٹنرز')}
            </span>
          </div>
          <div className="w-full h-3.5 rounded-full bg-slate-100 dark:bg-slate-800 overflow-hidden flex">
            {activePartners.map((p, idx) => {
              const widthPct =
                totalActiveShare > 100
                  ? (p.sharePercent / totalActiveShare) * 100
                  : p.sharePercent;
              if (widthPct <= 0) return null;
              return (
                <div
                  key={p.id}
                  style={{ width: `${widthPct}%` }}
                  title={`${p.name}: ${p.sharePercent}%`}
                  className={`${SHARE_BAR_COLORS[idx % SHARE_BAR_COLORS.length]} h-full transition-all`}
                />
              );
            })}
          </div>
          <div className="flex flex-wrap gap-3 text-[11px]">
            {activePartners.map((p, idx) => (
              <div key={p.id} className="inline-flex items-center gap-1.5 text-slate-700 dark:text-slate-300">
                <span className={`w-2.5 h-2.5 rounded-xs ${SHARE_BAR_COLORS[idx % SHARE_BAR_COLORS.length]}`} />
                <span className="font-medium">{p.name}</span>
                <span className="font-mono font-bold tabular-nums text-slate-500">
                  {p.sharePercent}%
                </span>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Partners Directory & Equity Table */}
      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl overflow-hidden">
        <div className="px-4 py-3.5 border-b border-slate-200 dark:border-slate-800 flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2 text-sm font-semibold text-slate-900 dark:text-white">
            <Users className="w-4 h-4 text-blue-600" />
            <span>
              {L(
                `পার্টনারদের মূলধন তালিকা (${partners.length})`,
                `Partners Equity Register (${partners.length})`,
                `पार्टनर पूंजी सूची (${partners.length})`,
                `پارٹنرز سرمایہ فہرست (${partners.length})`
              )}
            </span>
          </div>
          {partners.length > 0 && (
            <button
              type="button"
              onClick={handleExportPartnersCsv}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 text-xs font-medium hover:bg-slate-50 dark:hover:bg-slate-800"
            >
              <Download className="w-3.5 h-3.5" />
              CSV
            </button>
          )}
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-xs">
            <thead className="bg-slate-50 dark:bg-slate-950/60 text-slate-500 border-b border-slate-200 dark:border-slate-800">
              <tr>
                <th className="px-4 py-3 text-left font-medium">
                  {L('পার্টনার / ভূমিকা', 'Partner / Role', 'पार्टनर / भूमिका', 'پارٹنر / کردار')}
                </th>
                <th className="px-3 py-3 text-right font-medium">
                  {L('শেয়ার %', 'Share %', 'शेयर %', 'شیئر %')}
                </th>
                <th className="px-3 py-3 text-right font-medium">
                  {L('প্রারম্ভিক + জমা', 'Opening + Invested', 'प्रारंभिक + निवेश', 'ابتدائی + سرمایہ')}
                </th>
                <th className="px-3 py-3 text-right font-medium">
                  {L('উত্তোলন', 'Drawings', 'निकासी', 'نکاس')}
                </th>
                <th className="px-3 py-3 text-right font-medium">
                  {L('পুনর্বিনিয়োগ লাভ', 'Reinvested Profit', 'पुनर्निवेश लाभ', 'دوبارہ سرمایہ منافع')}
                </th>
                <th className="px-3 py-3 text-right font-medium">
                  {L('নিট মূলধন ব্যালেন্স', 'Net Capital', 'शुद्ध पूंजी', 'خالص سرمایہ')}
                </th>
                <th className="px-3 py-3 text-right font-medium">
                  {L('মোট লভ্যাংশ', 'Total Profit', 'कुल लाभ', 'کل منافع')}
                </th>
                <th className="px-4 py-3 text-right font-medium">
                  {L('অ্যাকশন', 'Actions', 'कार्रवाई', 'اقدامات')}
                </th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
              {partners.map((p) => {
                const netCap = computePartnerNetCapital(p);
                const totalProf = computePartnerTotalProfit(p);
                const txCount = txCountByPartner[p.id] || 0;
                return (
                  <tr
                    key={p.id}
                    className={`hover:bg-slate-50/70 dark:hover:bg-slate-800/40 ${
                      !p.active ? 'opacity-60' : ''
                    }`}
                  >
                    <td className="px-4 py-3">
                      <div className="flex items-center gap-2">
                        <span className="font-semibold text-slate-900 dark:text-white">
                          {p.name}
                        </span>
                        {!p.active && (
                          <span className="px-1.5 py-0.5 rounded bg-slate-200 dark:bg-slate-700 text-slate-600 dark:text-slate-300 text-[10px] font-medium">
                            Inactive
                          </span>
                        )}
                      </div>
                      <div className="text-[11px] text-slate-500">
                        {p.roleTitle || 'Partner'}
                        {p.phone ? ` · ${p.phone}` : ''}
                      </div>
                    </td>
                    <td className="px-3 py-3 text-right font-mono tabular-nums font-bold text-blue-600 dark:text-blue-400">
                      {p.sharePercent.toFixed(2)}%
                    </td>
                    <td className="px-3 py-3 text-right font-mono tabular-nums">
                      <div className="text-slate-900 dark:text-white font-medium">
                        {formatBdt((p.openingCapital || 0) + (p.totalInvested || 0))}
                      </div>
                      <div className="text-[10px] text-slate-500 dark:text-slate-400">
                        {formatBdt(p.openingCapital || 0)} + {formatBdt(p.totalInvested || 0)}
                      </div>
                    </td>
                    <td className="px-3 py-3 text-right font-mono tabular-nums text-red-600 dark:text-red-400">
                      {formatBdt(p.totalWithdrawn || 0)}
                    </td>
                    <td className="px-3 py-3 text-right font-mono tabular-nums text-blue-600 dark:text-blue-400">
                      {formatBdt(p.totalProfitReinvested || 0)}
                    </td>
                    <td
                      className={`px-3 py-3 text-right font-mono tabular-nums font-bold ${
                        netCap >= 0
                          ? 'text-slate-900 dark:text-white'
                          : 'text-red-600 dark:text-red-400'
                      }`}
                    >
                      {formatBdt(netCap)}
                    </td>
                    <td className="px-3 py-3 text-right font-mono tabular-nums">
                      <div className="font-semibold text-emerald-600 dark:text-emerald-400">
                        {formatBdt(totalProf)}
                      </div>
                      <div className="text-[10px] text-slate-500 dark:text-slate-400">
                        {L('নগদ:', 'Paid:', 'नकद:', 'ادا:')} {formatBdt(p.totalProfitPaid || 0)}
                      </div>
                    </td>
                    <td className="px-4 py-3 text-right whitespace-nowrap">
                      <div className="inline-flex items-center gap-1">
                        <button
                          type="button"
                          onClick={() => openRecordTx(p, 'investment')}
                          title={L('মূলধন জমা', 'Add Investment', 'निवेश जोड़ें', 'سرمایہ شامل کریں')}
                          className="p-1.5 rounded-lg border border-emerald-200 dark:border-emerald-800 text-emerald-700 dark:text-emerald-300 hover:bg-emerald-50 dark:hover:bg-emerald-950/40"
                        >
                          <ArrowDownLeft className="w-3.5 h-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={() => openRecordTx(p, 'drawing')}
                          title={L('উত্তোলন (Drawing)', 'Record Drawing', 'निकासी दर्ज करें', 'نکاس درج کریں')}
                          className="p-1.5 rounded-lg border border-red-200 dark:border-red-800 text-red-700 dark:text-red-300 hover:bg-red-50 dark:hover:bg-red-950/40"
                        >
                          <ArrowUpRight className="w-3.5 h-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={() => setStatementPartner(p)}
                          title={L('স্টেটমেন্ট প্রিন্ট', 'Partner Statement', 'पार्टनर स्टेटमेंट', 'پارٹنر اسٹیٹمنٹ')}
                          className="p-1.5 rounded-lg border border-slate-200 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800"
                        >
                          <FileText className="w-3.5 h-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={() => openEditPartner(p)}
                          title={L('এডিট', 'Edit', 'संपादित करें', 'ترمیم')}
                          className="p-1.5 rounded-lg border border-slate-200 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800"
                        >
                          <Edit3 className="w-3.5 h-3.5" />
                        </button>
                        <button
                          type="button"
                          disabled={busy}
                          onClick={() => handleToggleActive(p)}
                          title={
                            p.active
                              ? L('নিষ্ক্রিয় করুন', 'Deactivate', 'निष्क्रिय करें', 'غیر فعال کریں')
                              : L('সক্রিয় করুন', 'Activate', 'सक्रिय करें', 'فعال کریں')
                          }
                          className="p-1.5 rounded-lg border border-slate-200 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800"
                        >
                          {p.active ? (
                            <UserX className="w-3.5 h-3.5 text-amber-600" />
                          ) : (
                            <UserCheck className="w-3.5 h-3.5 text-emerald-600" />
                          )}
                        </button>
                        {txCount === 0 && (
                          <button
                            type="button"
                            disabled={busy}
                            onClick={() => setConfirmDeletePartner(p)}
                            title={L('মুছুন', 'Delete', 'हटाएं', 'حذف کریں')}
                            className="p-1.5 rounded-lg border border-red-200 dark:border-red-900 text-red-600 hover:bg-red-50 dark:hover:bg-red-950/40"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        )}
                      </div>
                    </td>
                  </tr>
                );
              })}

              {partners.length === 0 && (
                <tr>
                  <td colSpan={8} className="px-4 py-12 text-center space-y-3">
                    <div className="text-slate-500 text-xs">
                      {L(
                        'এখনও কোনো পার্টনার বা বিনিয়োগকারী যোগ করা হয়নি। "নতুন পার্টনার" বাটনে ক্লিক করে মালিকানা ও মূলধনের হিসাব শুরু করুন।',
                        'No partners added yet. Click "Add Partner" to start tracking capital, drawings, and monthly profit sharing.',
                        'अभी कोई पार्टनर नहीं जोड़ा गया है।',
                        'ابھی کوئی پارٹنر شامل نہیں کیا گیا ہے۔'
                      )}
                    </div>
                    <button
                      type="button"
                      onClick={openAddPartner}
                      className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-xs font-semibold"
                    >
                      <Plus className="w-4 h-4" />
                      {L('প্রথম পার্টনার যোগ করুন', 'Add First Partner', 'पहला पार्टनर जोड़ें', 'پہلا پارٹنر شامل کریں')}
                    </button>
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* Capital & Profit Transaction Ledger */}
      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl overflow-hidden">
        <div className="p-4 border-b border-slate-200 dark:border-slate-800 flex flex-wrap items-center justify-between gap-3">
          <div className="text-sm font-semibold text-slate-900 dark:text-white">
            {L(
              `মূলধন ও লভ্যাংশ লেনদেন ইতিহাস (${filteredTransactions.length})`,
              `Equity & Dividend Transactions (${filteredTransactions.length})`,
              `पूंजी व लाभ लेनदेन (${filteredTransactions.length})`,
              `سرمایہ اور منافع لین دین (${filteredTransactions.length})`
            )}
          </div>
          <div className="flex flex-wrap items-center gap-2 text-xs">
            <div className="relative">
              <Search className="w-3.5 h-3.5 text-slate-400 absolute start-2.5 top-1/2 -translate-y-1/2" />
              <input
                value={txSearch}
                onChange={(e) => setTxSearch(e.target.value)}
                placeholder={L('খুঁজুন...', 'Search...', 'खोजें...', 'تلاش...')}
                className="ps-8 pe-2.5 py-1.5 w-36 sm:w-44 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950"
              />
            </div>
            <select
              value={txFilterPartner}
              onChange={(e) => setTxFilterPartner(e.target.value)}
              className="px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950"
            >
              <option value="all">{L('সকল পার্টনার', 'All Partners', 'सभी पार्टनर', 'تمام پارٹنرز')}</option>
              {partners.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.name}
                </option>
              ))}
            </select>
            <select
              value={txFilterType}
              onChange={(e) => setTxFilterType(e.target.value as 'all' | PartnerTransactionType)}
              className="px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950"
            >
              <option value="all">{L('সকল ধরন', 'All Types', 'सभी प्रकार', 'تمام اقسام')}</option>
              <option value="investment">{L('মূলধন জমা', 'Investment', 'निवेश', 'سرمایہ جمع')}</option>
              <option value="drawing">{L('উত্তোলন', 'Drawing', 'निकासी', 'نکاس')}</option>
              <option value="profit_payout">{L('লভ্যাংশ পরিশোধ', 'Profit Payout', 'लाभ भुगतान', 'منافع ادائیگی')}</option>
              <option value="profit_reinvest">{L('পুনর্বিনিয়োগ', 'Profit Reinvest', 'पुनर्निवेश', 'دوبارہ سرمایہ کاری')}</option>
            </select>
            {filteredTransactions.length > 0 && (
              <button
                type="button"
                onClick={handleExportTxCsv}
                className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800"
              >
                <Download className="w-3.5 h-3.5" />
                CSV
              </button>
            )}
          </div>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-xs">
            <thead className="bg-slate-50 dark:bg-slate-950/60 text-slate-500 border-b border-slate-200 dark:border-slate-800">
              <tr>
                <th className="px-4 py-2.5 text-left font-medium">{L('তারিখ', 'Date', 'तिथि', 'تاریخ')}</th>
                <th className="px-3 py-2.5 text-left font-medium">{L('পার্টনার', 'Partner', 'पार्टनर', 'پارٹنر')}</th>
                <th className="px-3 py-2.5 text-left font-medium">{L('ধরন', 'Type', 'प्रकार', 'قسم')}</th>
                <th className="px-3 py-2.5 text-left font-medium">{L('মাধ্যম / বিবরণ', 'Method / Note', 'माध्यम / नोट', 'طریقہ / نوٹ')}</th>
                <th className="px-3 py-2.5 text-right font-medium">{L('পরিমাণ', 'Amount', 'राशि', 'رقم')}</th>
                <th className="px-4 py-2.5 text-right font-medium">{L('বাতিল', 'Reverse', 'वापस', 'منسوخ')}</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
              {filteredTransactions.map((tx) => {
                const meta = txTypeMeta(tx.txType);
                return (
                  <tr key={tx.id} className="hover:bg-slate-50/70 dark:hover:bg-slate-800/40">
                    <td className="px-4 py-2.5 font-mono text-[11px] text-slate-500 whitespace-nowrap">
                      {formatDateTime(tx.createdAt)}
                      {tx.monthLabel && (
                        <div className="text-[10px] text-blue-600 dark:text-blue-400">
                          {tx.monthLabel}
                        </div>
                      )}
                    </td>
                    <td className="px-3 py-2.5 font-semibold text-slate-900 dark:text-white">
                      {tx.partnerName}
                    </td>
                    <td className="px-3 py-2.5">
                      <span className={`inline-block px-2 py-0.5 rounded border text-[10px] font-semibold ${meta.badge}`}>
                        {meta.label}
                      </span>
                    </td>
                    <td className="px-3 py-2.5 text-slate-600 dark:text-slate-300">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <span className="font-medium">
                          {tx.txType === 'profit_reinvest' ? 'Equity Reserve' : tx.paymentMethod}
                        </span>
                        {tx.syncCashbook && (
                          <span className="px-1.5 py-0.5 rounded bg-slate-100 dark:bg-slate-800 text-[10px] text-slate-500">
                            Cashbook
                          </span>
                        )}
                        {tx.referenceNo && (
                          <span className="font-mono text-[10px] text-slate-500 dark:text-slate-400">#{tx.referenceNo}</span>
                        )}
                      </div>
                      {tx.notes && <div className="text-[11px] text-slate-500 mt-0.5">{tx.notes}</div>}
                    </td>
                    <td className={`px-3 py-2.5 text-right font-mono tabular-nums font-bold ${meta.amountCls}`}>
                      {meta.sign}
                      {formatBdt(tx.amount)}
                    </td>
                    <td className="px-4 py-2.5 text-right">
                      <button
                        type="button"
                        disabled={busy}
                        onClick={() => setConfirmDeleteTx(tx)}
                        className="p-1.5 rounded-lg border border-red-200 dark:border-red-900 text-red-600 hover:bg-red-50 dark:hover:bg-red-950/40"
                        title={L('লেনদেন রিভার্স করুন', 'Reverse & Delete', 'हटाएं', 'منسوخ کریں')}
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </td>
                  </tr>
                );
              })}

              {filteredTransactions.length === 0 && (
                <tr>
                  <td colSpan={6} className="px-4 py-8 text-center text-slate-500">
                    {L(
                      'কোনো মূলধন বা লভ্যাংশ লেনদেন পাওয়া যায়নি।',
                      'No equity or dividend transactions recorded yet.',
                      'कोई लेनदेन नहीं मिला।',
                      'کوئی لین دین نہیں ملا۔'
                    )}
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* Add / Edit Partner Modal */}
      {partnerModalOpen && (
        <div className="fixed inset-0 z-50 bg-slate-950/70 backdrop-blur-xs flex items-center justify-center p-4 overflow-y-auto no-print">
          <form
            onSubmit={handleSavePartner}
            className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl w-full max-w-lg overflow-hidden text-xs shadow-2xl"
          >
            <div className="px-5 py-4 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between">
              <h3 className="text-base font-bold text-slate-900 dark:text-white">
                {editingPartner
                  ? L('পার্টনার তথ্য এডিট', 'Edit Partner Profile', 'पार्टनर संपादित करें', 'پارٹنر ترمیم')
                  : L('নতুন পার্টনার / বিনিয়োগকারী যোগ করুন', 'Add Partner / Investor', 'नया पार्टनर जोड़ें', 'نیا پارٹنر شامل کریں')}
              </h3>
              <button
                type="button"
                onClick={() => setPartnerModalOpen(false)}
                className="p-1.5 rounded-lg hover:bg-slate-100 dark:hover:bg-slate-800"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="p-5 space-y-3">
              {pErr && (
                <div className="p-2.5 rounded-lg bg-red-50 dark:bg-red-950/40 border border-red-200 dark:border-red-800 text-red-700 dark:text-red-300 font-medium">
                  {pErr}
                </div>
              )}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div className="sm:col-span-2">
                  <label className="block font-medium mb-1">
                    {L('পার্টনারের নাম *', 'Partner Full Name *', 'नाम *', 'نام *')}
                  </label>
                  <input
                    required
                    value={pName}
                    onChange={(e) => setPName(e.target.value)}
                    placeholder="e.g. Md. Rafiqul Islam"
                    className="w-full px-3 py-2 border border-slate-200 dark:border-slate-700 rounded-lg bg-slate-50 dark:bg-slate-950"
                  />
                  <p className="mt-1 text-[10px] text-slate-500 dark:text-slate-400 leading-snug">
                    {L('আবশ্যক: অংশীদারের পুরো নাম।', 'Required: partner full name.')}
                  </p>
                </div>
                <div>
                  <label className="block font-medium mb-1">
                    {L('ভূমিকা (Role)', 'Role Title', 'भूमिका', 'کردار')}
                  </label>
                  <select
                    value={pRole}
                    onChange={(e) => setPRole(e.target.value)}
                    className="w-full px-3 py-2 border border-slate-200 dark:border-slate-700 rounded-lg bg-slate-50 dark:bg-slate-950"
                  >
                    {ROLE_PRESETS.map((r) => (
                      <option key={r} value={r}>
                        {r}
                      </option>
                    ))}
                  </select>
                  <p className="mt-1 text-[10px] text-slate-500 dark:text-slate-400 leading-snug">
                    {L('ব্যবসায় তার দায়িত্বের ধরন।', 'Partner role title.')}
                  </p>
                </div>
                <div>
                  <label className="block font-medium mb-1">
                    {L('মালিকানা / শেয়ার (%) *', 'Ownership Share (%) *', 'शेयर % *', 'شیئر % *')}
                  </label>
                  <input
                    type="number"
                    min={0}
                    max={100}
                    step="0.01"
                    required
                    value={pShare}
                    onChange={(e) => setPShare(Number(e.target.value))}
                    className="w-full px-3 py-2 font-mono font-bold border border-slate-200 dark:border-slate-700 rounded-lg bg-slate-50 dark:bg-slate-950"
                  />
                  <p className="mt-1 text-[10px] text-slate-500 dark:text-slate-400 leading-snug">
                    {L('মোট ১০০% এর মধ্যে তার অংশ (লভ্যাংশ এতেই ভাগ হয়)।', 'Percentage share used for profit distribution.')}
                  </p>
                </div>
                <div>
                  <label className="block font-medium mb-1">
                    {L(`প্রারম্ভিক মূলধন (${curSym})`, `Opening Capital (${curSym})`, `प्रारंभिक पूंजी (${curSym})`, `ابتدائی سرمایہ (${curSym})`)}
                  </label>
                  <input
                    type="number"
                    min={0}
                    step="0.01"
                    value={pOpening}
                    onChange={(e) => setPOpening(Number(e.target.value))}
                    className="w-full px-3 py-2 font-mono border border-slate-200 dark:border-slate-700 rounded-lg bg-slate-50 dark:bg-slate-950"
                  />
                  <p className="mt-1 text-[10px] text-slate-500 dark:text-slate-400 leading-snug">
                    {L('শুরুতে যে মূলধন দিয়েছেন; না থাকলে 0।', 'Initial capital invested; 0 if none.')}
                  </p>
                </div>
                <div>
                  <label className="block font-medium mb-1">
                    {L('যোগদানের তারিখ', 'Joined Date', 'शामिल तिथि', 'شمولیت کی تاریخ')}
                  </label>
                  <input
                    type="date"
                    value={pJoined}
                    onChange={(e) => setPJoined(e.target.value)}
                    className="w-full px-3 py-2 border border-slate-200 dark:border-slate-700 rounded-lg bg-slate-50 dark:bg-slate-950"
                  />
                  <p className="mt-1 text-[10px] text-slate-500 dark:text-slate-400 leading-snug">
                    {L('কবে থেকে ব্যবসায় যুক্ত।', 'Date partner joined.')}
                  </p>
                </div>
                <div>
                  <label className="block font-medium mb-1">
                    {L('মোবাইল নম্বর', 'Phone Number', 'फ़ोन नंबर', 'فون نمبر')}
                  </label>
                  <input
                    value={pPhone}
                    onChange={(e) => setPPhone(e.target.value)}
                    placeholder="01XXXXXXXXX"
                    className="w-full px-3 py-2 font-mono border border-slate-200 dark:border-slate-700 rounded-lg bg-slate-50 dark:bg-slate-950"
                  />
                  <p className="mt-1 text-[10px] text-slate-500 dark:text-slate-400 leading-snug">
                    {L('ঐচ্ছিক: যোগাযোগের নম্বর।', 'Optional phone number.')}
                  </p>
                </div>
                <div>
                  <label className="block font-medium mb-1">
                    {L('NID / চুক্তি নং', 'NID / Agreement Ref', 'NID / संदर्भ', 'شناختی کارڈ / حوالہ')}
                  </label>
                  <input
                    value={pNid}
                    onChange={(e) => setPNid(e.target.value)}
                    placeholder="Optional"
                    className="w-full px-3 py-2 font-mono border border-slate-200 dark:border-slate-700 rounded-lg bg-slate-50 dark:bg-slate-950"
                  />
                  <p className="mt-1 text-[10px] text-slate-500 dark:text-slate-400 leading-snug">
                    {L('ঐচ্ছিক: আইডি বা চুক্তিনামার নম্বর।', 'Optional NID/agreement ref.')}
                  </p>
                </div>
                <div className="sm:col-span-2">
                  <label className="block font-medium mb-1">{L('নোট / শর্তাবলি', 'Notes / Terms', 'नोट्स', 'نوٹس')}</label>
                  <textarea
                    rows={2}
                    maxLength={300}
                    value={pNotes}
                    onChange={(e) => setPNotes(e.target.value)}
                    placeholder={L('চুক্তি বা লভ্যাংশের শর্ত লিখুন...', 'Profit agreement or remarks...', 'टिप्पणी...', 'نوٹس...')}
                    className="w-full px-3 py-2 border border-slate-200 dark:border-slate-700 rounded-lg bg-slate-50 dark:bg-slate-950"
                  />
                  <p className="mt-1 text-[10px] text-slate-500 dark:text-slate-400 leading-snug">
                    {L('ঐচ্ছিক: লভ্যাংশ বণ্টন বা বিশেষ শর্ত।', 'Optional remarks/terms.')}
                  </p>
                </div>
                <label className="sm:col-span-2 inline-flex items-center gap-2 cursor-pointer select-none">
                  <input
                    type="checkbox"
                    checked={pActive}
                    onChange={(e) => setPActive(e.target.checked)}
                    className="rounded border-slate-300"
                  />
                  <span className="font-medium">
                    {L('সক্রিয় পার্টনার (লভ্যাংশ বণ্টনে অন্তর্ভুক্ত)', 'Active Partner (eligible for profit distributions)', 'सक्रिय पार्टनर', 'فعال پارٹنر')}
                  </span>
                </label>
              </div>
            </div>
            <div className="px-5 py-3.5 bg-slate-50 dark:bg-slate-950 border-t border-slate-200 dark:border-slate-800 flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setPartnerModalOpen(false)}
                className="px-4 py-2 rounded-lg border border-slate-200 dark:border-slate-700 font-medium"
              >
                {L('বাতিল', 'Cancel', 'रद्द करें', 'منسوخ')}
              </button>
              <button
                type="submit"
                disabled={busy}
                className="px-4 py-2 rounded-lg bg-blue-600 hover:bg-blue-700 disabled:opacity-50 text-white font-semibold"
              >
                {busy ? '...' : L('সংরক্ষণ করুন', 'Save Partner', 'सहेजें', 'محفوظ کریں')}
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Record Investment / Drawing / Profit Payout Modal */}
      {txModalOpen && (
        <div className="fixed inset-0 z-50 bg-slate-950/70 backdrop-blur-xs flex items-center justify-center p-4 overflow-y-auto no-print">
          <form
            onSubmit={handleRecordTx}
            className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl w-full max-w-md overflow-hidden text-xs shadow-2xl"
          >
            <div className="px-5 py-4 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between">
              <h3 className="text-base font-bold text-slate-900 dark:text-white">
                {L('মূলধন জমা / উত্তোলন / লভ্যাংশ', 'Record Partner Transaction', 'पार्टनर लेनदेन दर्ज करें', 'پارٹنر لین دین درج کریں')}
              </h3>
              <button
                type="button"
                onClick={() => setTxModalOpen(false)}
                className="p-1.5 rounded-lg hover:bg-slate-100 dark:hover:bg-slate-800"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="p-5 space-y-3">
              {txErr && (
                <div className="p-2.5 rounded-lg bg-red-50 dark:bg-red-950/40 border border-red-200 dark:border-red-800 text-red-700 dark:text-red-300 font-medium">
                  {txErr}
                </div>
              )}
              <div>
                <label className="block font-medium mb-1">
                  {L('পার্টনার নির্বাচন *', 'Select Partner *', 'पार्टनर चुनें *', 'پارٹنر منتخب کریں *')}
                </label>
                <select
                  required
                  value={txPartnerId}
                  onChange={(e) => setTxPartnerId(e.target.value)}
                  className="w-full px-3 py-2 border border-slate-200 dark:border-slate-700 rounded-lg bg-slate-50 dark:bg-slate-950"
                >
                  {partners.map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.name} ({p.sharePercent}% · Net {formatBdt(computePartnerNetCapital(p))})
                    </option>
                  ))}
                </select>
                <p className="mt-1 text-[10px] text-slate-500 dark:text-slate-400 leading-snug">
                  {L('যে পার্টনারের মূলধন/লভ্যাংশ হিসাব করছেন।', 'Partner account to update.')}
                </p>
              </div>

              <div className="grid grid-cols-2 gap-1.5">
                {(
                  [
                    ['investment', L('মূলধন জমা', 'Investment', 'पूंजी जमा', 'سرمایہ جمع')],
                    ['drawing', L('উত্তোলন', 'Drawing', 'निकासी', 'نکاس')],
                    ['profit_payout', L('লভ্যাংশ পেমেন্ট', 'Profit Payout', 'लाभ भुगतान', 'منافع ادائیگی')],
                    ['profit_reinvest', L('পুনর্বিনিয়োগ', 'Reinvest Profit', 'पुनर्निवेश', 'دوبارہ سرمایہ')],
                  ] as const
                ).map(([type, label]) => (
                  <button
                    key={type}
                    type="button"
                    onClick={() => {
                      setTxType(type);
                      setTxSyncCashbook(type !== 'profit_reinvest');
                    }}
                    className={`py-2 px-2 rounded-lg border font-semibold transition-colors ${
                      txType === type
                        ? 'bg-slate-900 dark:bg-white text-white dark:text-slate-900 border-slate-900 dark:border-white'
                        : 'border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300'
                    }`}
                  >
                    {label}
                  </button>
                ))}
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block font-medium mb-1">
                    {L(`টাকার পরিমাণ (${curSym}) *`, `Amount (${curSym}) *`, `राशि (${curSym}) *`, `رقم (${curSym}) *`)}
                  </label>
                  <input
                    type="number"
                    min={0.01}
                    step="0.01"
                    required
                    value={txAmount || ''}
                    onChange={(e) => setTxAmount(Number(e.target.value) || 0)}
                    className="w-full px-3 py-2 font-mono font-bold border border-slate-200 dark:border-slate-700 rounded-lg bg-slate-50 dark:bg-slate-950"
                  />
                  <p className="mt-1 text-[10px] text-slate-500 dark:text-slate-400 leading-snug">
                    {L('আবশ্যক: লেনদেনের টাকার অঙ্ক।', 'Required: transaction amount.')}
                  </p>
                </div>
                {txType !== 'profit_reinvest' ? (
                  <div>
                    <label className="block font-medium mb-1">
                      {L('পেমেন্ট মাধ্যম', 'Account / Method', 'माध्यम', 'ذریعہ')}
                    </label>
                    <select
                      value={txMethod}
                      onChange={(e) => setTxMethod(e.target.value as LedgerPaymentMethod)}
                      className="w-full px-3 py-2 border border-slate-200 dark:border-slate-700 rounded-lg bg-slate-50 dark:bg-slate-950"
                    >
                      {EQUITY_METHODS.map((m) => (
                        <option key={m} value={m}>
                          {m}
                        </option>
                      ))}
                    </select>
                  </div>
                ) : (
                  <div>
                    <label className="block font-medium mb-1">{L('মাস', 'Month', 'महीना', 'مہینہ')}</label>
                    <input
                      type="month"
                      value={txMonth}
                      onChange={(e) => setTxMonth(e.target.value)}
                      className="w-full px-3 py-2 font-mono border border-slate-200 dark:border-slate-700 rounded-lg bg-slate-50 dark:bg-slate-950"
                    />
                  </div>
                )}
              </div>

              {txType === 'profit_payout' && (
                <div>
                  <label className="block font-medium mb-1">
                    {L('কোন মাসের লাভ', 'Profit Month', 'लाभ का महीना', 'منافع کا مہینہ')}
                  </label>
                  <input
                    type="month"
                    value={txMonth}
                    onChange={(e) => setTxMonth(e.target.value)}
                    className="w-full px-3 py-2 font-mono border border-slate-200 dark:border-slate-700 rounded-lg bg-slate-50 dark:bg-slate-950"
                  />
                </div>
              )}

              <div>
                <label className="block font-medium mb-1">
                  {L('রেফারেন্স / ট্রানজেকশন নং', 'Reference / Bank Ref', 'संदर्भ नं.', 'حوالہ نمبر')}
                </label>
                <input
                  value={txRef}
                  onChange={(e) => setTxRef(e.target.value)}
                  placeholder="Optional"
                  className="w-full px-3 py-2 font-mono border border-slate-200 dark:border-slate-700 rounded-lg bg-slate-50 dark:bg-slate-950"
                />
                <p className="mt-1 text-[10px] text-slate-500 dark:text-slate-400 leading-snug">
                  {L('ঐচ্ছিক: ব্যাংক/TrxID রেফারেন্স। ফাঁকা রাখলেও হবে।', 'Optional transaction reference.')}
                </p>
              </div>

              <div>
                <label className="block font-medium mb-1">{L('নোট / বিবরণ', 'Notes', 'नोट', 'نوٹ')}</label>
                <input
                  value={txNotes}
                  onChange={(e) => setTxNotes(e.target.value)}
                  placeholder="Optional remarks..."
                  className="w-full px-3 py-2 border border-slate-200 dark:border-slate-700 rounded-lg bg-slate-50 dark:bg-slate-950"
                />
                <p className="mt-1 text-[10px] text-slate-500 dark:text-slate-400 leading-snug">
                  {L('ঐচ্ছিক: লেনদেনের ছোট বিবরণ।', 'Optional remarks.')}
                </p>
              </div>

              {txType !== 'profit_reinvest' && (
                <label className="flex items-start gap-2 p-2.5 rounded-lg bg-blue-50/70 dark:bg-blue-950/30 border border-blue-200 dark:border-blue-900 cursor-pointer select-none">
                  <input
                    type="checkbox"
                    checked={txSyncCashbook}
                    onChange={(e) => setTxSyncCashbook(e.target.checked)}
                    className="mt-0.5 rounded border-slate-300"
                  />
                  <span className="text-[11px] text-slate-700 dark:text-slate-300">
                    {L(
                      'স্বয়ংক্রিয়ভাবে ক্যাশবুক / ওয়ালেট ব্যালেন্সে আপডেট করুন (দোকানের লাভ-ক্ষতি হিসাবে প্রভাব পড়বে না)।',
                      'Auto-sync with selected Cash/bKash/Bank wallet balance (does NOT distort business operating profit/loss).',
                      'चयनित वॉलेट बैलेंस में स्वचालित अपडेट करें।',
                      'منتخب والٹ بیلنس میں خودکار اپ ڈیٹ کریں۔'
                    )}
                  </span>
                </label>
              )}
            </div>
            <div className="px-5 py-3.5 bg-slate-50 dark:bg-slate-950 border-t border-slate-200 dark:border-slate-800 flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setTxModalOpen(false)}
                className="px-4 py-2 rounded-lg border border-slate-200 dark:border-slate-700 font-medium"
              >
                {L('বাতিল', 'Cancel', 'रद्द करें', 'منسوخ')}
              </button>
              <button
                type="submit"
                disabled={busy}
                className="px-4 py-2 rounded-lg bg-blue-600 hover:bg-blue-700 disabled:opacity-50 text-white font-semibold"
              >
                {busy ? '...' : L('এন্ট্রি সেভ করুন', 'Save Entry', 'सहेजें', 'محفوظ کریں')}
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Monthly Profit Distribution Wizard */}
      {distModalOpen && (
        <div className="fixed inset-0 z-50 bg-slate-950/70 backdrop-blur-xs flex items-center justify-center p-4 overflow-y-auto no-print">
          <form
            onSubmit={handleConfirmDistribution}
            className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl w-full max-w-2xl overflow-hidden text-xs shadow-2xl my-auto"
          >
            <div className="px-5 py-4 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between">
              <div>
                <h3 className="text-base font-bold text-slate-900 dark:text-white flex items-center gap-2">
                  <Sparkles className="w-4 h-4 text-emerald-600" />
                  {L('মাসিক নিট লাভ বণ্টন উইজার্ড', 'Monthly Profit Distribution Wizard', 'मासिक लाभ वितरण', 'ماہانہ منافع کی تقسیم')}
                </h3>
                <p className="text-[11px] text-slate-500">
                  {L(
                    'বিক্রি, খরচ, বেতন ও ড্যামেজ বাদ দিয়ে স্বয়ংক্রিয়ভাবে নিট লাভ বের করে শেয়ার অনুযায়ী বণ্টন',
                    'Auto-calculated from sales, returns, COGS, expenses, payroll & stock loss',
                    'बिक्री, खर्च व वेतन के बाद शुद्ध लाभ का सटीक वितरण',
                    'فروخت، اخراجات اور تنخواہ کے بعد خالص منافع کی درست تقسیم'
                  )}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setDistModalOpen(false)}
                className="p-1.5 rounded-lg hover:bg-slate-100 dark:hover:bg-slate-800"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="p-5 space-y-4 max-h-[72vh] overflow-y-auto">
              {distErr && (
                <div className="p-2.5 rounded-lg bg-red-50 dark:bg-red-950/40 border border-red-200 dark:border-red-800 text-red-700 dark:text-red-300 font-medium">
                  {distErr}
                </div>
              )}

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div>
                  <label className="block font-medium mb-1">
                    {L('মাস নির্বাচন করুন', 'Distribution Month', 'महीना चुनें', 'مہینہ منتخب کریں')}
                  </label>
                  <input
                    type="month"
                    value={distMonth}
                    onChange={(e) => setDistMonth(e.target.value)}
                    className="w-full px-3 py-2 font-mono border border-slate-200 dark:border-slate-700 rounded-lg bg-slate-50 dark:bg-slate-950"
                  />
                </div>
                <div>
                  <label className="block font-medium mb-1">
                    {L('ব্যবসায় রিজার্ভ রাখুন (%)', 'Retain Reserve (%)', 'रिज़र्व रखें (%)', 'ریزرو رکھیں (%)')}
                  </label>
                  <input
                    type="number"
                    min={0}
                    max={100}
                    step="1"
                    disabled={distUseCustom}
                    value={distReservePct}
                    onChange={(e) => setDistReservePct(Number(e.target.value) || 0)}
                    className="w-full px-3 py-2 font-mono border border-slate-200 dark:border-slate-700 rounded-lg bg-slate-50 dark:bg-slate-950 disabled:opacity-50"
                  />
                </div>
                <div>
                  <label className="flex items-center justify-between font-medium mb-1">
                    <span>{L('বণ্টনযোগ্য মোট লাভ', 'Distributable Pool', 'वितरण राशि', 'تقسیم شدہ رقم')}</span>
                    <button
                      type="button"
                      onClick={() => {
                        setDistUseCustom((prev) => !prev);
                        if (!distUseCustom) setDistCustomPool(Math.max(0, monthStats.netProfit));
                      }}
                      className="text-[10px] text-blue-600 hover:underline font-semibold"
                    >
                      {distUseCustom ? 'Auto' : 'Custom'}
                    </button>
                  </label>
                  {distUseCustom ? (
                    <input
                      type="number"
                      min={0}
                      step="0.01"
                      value={distCustomPool}
                      onChange={(e) => setDistCustomPool(Number(e.target.value) || 0)}
                      className="w-full px-3 py-2 font-mono font-bold border border-blue-400 rounded-lg bg-blue-50/40 dark:bg-blue-950/20"
                    />
                  ) : (
                    <div className="px-3 py-2 font-mono font-bold rounded-lg bg-emerald-50 dark:bg-emerald-950/30 border border-emerald-200 dark:border-emerald-800 text-emerald-700 dark:text-emerald-300 tabular-nums">
                      {formatBdt(distributablePool)}
                    </div>
                  )}
                </div>
              </div>

              {/* Monthly P&L Breakdown */}
              <div className="grid grid-cols-2 sm:grid-cols-5 gap-2 p-3 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 font-mono text-[11px] tabular-nums">
                <div>
                  <div className="text-slate-500">Revenue</div>
                  <div className="font-bold text-slate-900 dark:text-white">{formatBdt(monthStats.revenue)}</div>
                </div>
                <div>
                  <div className="text-slate-500">COGS</div>
                  <div className="font-bold text-slate-700 dark:text-slate-300">-{formatBdt(monthStats.cogs)}</div>
                </div>
                <div>
                  <div className="text-slate-500">Exp/Salary</div>
                  <div className="font-bold text-slate-700 dark:text-slate-300">-{formatBdt(monthStats.expensesAndSalary)}</div>
                </div>
                <div>
                  <div className="text-slate-500">Stock Loss</div>
                  <div className="font-bold text-slate-700 dark:text-slate-300">-{formatBdt(monthStats.stockLoss)}</div>
                </div>
                <div className="col-span-2 sm:col-span-1">
                  <div className="text-slate-500">Net Profit</div>
                  <div className={`font-bold ${monthStats.netProfit >= 0 ? 'text-emerald-600' : 'text-red-600'}`}>
                    {formatBdt(monthStats.netProfit)}
                  </div>
                </div>
              </div>

              {monthStats.alreadyDistributed > 0 && (
                <div className="flex items-start gap-2 p-2.5 rounded-lg bg-amber-50 dark:bg-amber-950/40 border border-amber-300 dark:border-amber-800 text-amber-900 dark:text-amber-200">
                  <AlertTriangle className="w-4 h-4 shrink-0 text-amber-600 mt-0.5" />
                  <span>
                    {L(
                      `সতর্কতা: ${distMonth} মাসের জন্য ইতিমধ্যে ${formatBdt(monthStats.alreadyDistributed)} লভ্যাংশ বণ্টন করা হয়েছে!`,
                      `Warning: ${formatBdt(monthStats.alreadyDistributed)} has already been distributed for ${distMonth}.`,
                      `चेतावनी: ${distMonth} के लिए ${formatBdt(monthStats.alreadyDistributed)} पहले ही वितरित हो चुका है।`,
                      `انتباہ: ${distMonth} کے لیے ${formatBdt(monthStats.alreadyDistributed)} پہلے ہی تقسیم کیا جا چکا ہے۔`
                    )}
                  </span>
                </div>
              )}

              {Math.abs(totalActiveShare - 100) >= 0.01 && totalActiveShare > 0 && (
                <div className="flex items-center gap-2 p-2.5 rounded-lg bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300 text-[11px]">
                  <RefreshCw className="w-3.5 h-3.5 shrink-0 text-blue-600" />
                  <span>
                    {L(
                      `মোট সক্রিয় শেয়ার ${totalActiveShare.toFixed(2)}% হওয়ায় আনুপাতিক হারে (Normalized 100%) বণ্টন হিসাব দেখানো হচ্ছে।`,
                      `Active shares total ${totalActiveShare.toFixed(2)}%, so allocations are normalized proportionally to distribute 100% of the pool.`,
                      `सक्रिय शेयर ${totalActiveShare.toFixed(2)}% होने के कारण अनुपात अनुसार बंटवारा।`,
                      `فعال شیئرز ${totalActiveShare.toFixed(2)}% ہونے کی وجہ سے تناسب سے تقسیم۔`
                    )}
                  </span>
                </div>
              )}

              {/* Per-partner live allocation preview */}
              <div className="border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden">
                <table className="w-full text-xs">
                  <thead className="bg-slate-50 dark:bg-slate-950 text-slate-500 border-b border-slate-200 dark:border-slate-800">
                    <tr>
                      <th className="px-3 py-2 text-left">Partner</th>
                      <th className="px-3 py-2 text-right">Share</th>
                      <th className="px-3 py-2 text-right">Profit Amount</th>
                      <th className="px-3 py-2 text-left">Settlement</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                    {distributionPreview.map((row) => (
                      <tr key={row.partner.id}>
                        <td className="px-3 py-2 font-semibold text-slate-900 dark:text-white">
                          {row.partner.name}
                        </td>
                        <td className="px-3 py-2 text-right font-mono tabular-nums text-slate-500">
                          {row.partner.sharePercent}%
                          {Math.abs(totalActiveShare - 100) >= 0.01 && (
                            <span className="text-[10px] text-blue-600 block">
                              ({row.shareRatioPct}%)
                            </span>
                          )}
                        </td>
                        <td className="px-3 py-2 text-right font-mono tabular-nums font-bold text-emerald-600 dark:text-emerald-400">
                          {formatBdt(row.amount)}
                        </td>
                        <td className="px-3 py-2">
                          <div className="flex flex-wrap items-center gap-1.5">
                            <select
                              value={row.mode}
                              onChange={(e) =>
                                setDistModeMap((prev) => ({
                                  ...prev,
                                  [row.partner.id]: e.target.value as 'profit_payout' | 'profit_reinvest',
                                }))
                              }
                              className="px-2 py-1 rounded border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-[11px]"
                            >
                              <option value="profit_payout">{L('নগদ/ব্যাংক পরিশোধ', 'Payout', 'भुगतान', 'ادائیگی')}</option>
                              <option value="profit_reinvest">{L('মূলধনে যোগ', 'Reinvest', 'पुनर्निवेश', 'دوبارہ سرمایہ')}</option>
                            </select>
                            {row.mode === 'profit_payout' && (
                              <select
                                value={row.paymentMethod}
                                onChange={(e) =>
                                  setDistMethodMap((prev) => ({
                                    ...prev,
                                    [row.partner.id]: e.target.value as LedgerPaymentMethod,
                                  }))
                                }
                                className="px-2 py-1 rounded border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-[11px]"
                              >
                                {EQUITY_METHODS.map((m) => (
                                  <option key={m} value={m}>
                                    {m}
                                  </option>
                                ))}
                              </select>
                            )}
                          </div>
                        </td>
                      </tr>
                    ))}
                    {distributionPreview.length === 0 && (
                      <tr>
                        <td colSpan={4} className="px-3 py-6 text-center text-slate-500">
                          {L(
                            'এই মাসে কোনো বণ্টনযোগ্য লাভ নেই (চাইলে Custom বাটনে চাপ দিয়ে ম্যানুয়াল পরিমাণ দিন)।',
                            'No positive profit pool for this month. Click "Custom" above to distribute a specific amount.',
                            'इस महीने वितरण योग्य लाभ नहीं है।',
                            'اس مہینے قابل تقسیم منافع نہیں ہے۔'
                          )}
                        </td>
                      </tr>
                    )}
                  </tbody>
                </table>
              </div>

              <div>
                <label className="block font-medium mb-1">{L('নোট / বিবরণ', 'Distribution Notes', 'नोट्स', 'نوٹس')}</label>
                <input
                  value={distNotes}
                  onChange={(e) => setDistNotes(e.target.value)}
                  placeholder="e.g. Q4 / Monthly board settlement"
                  className="w-full px-3 py-2 border border-slate-200 dark:border-slate-700 rounded-lg bg-slate-50 dark:bg-slate-950"
                />
              </div>

              <label className="flex items-start gap-2 p-2.5 rounded-lg bg-emerald-50/70 dark:bg-emerald-950/30 border border-emerald-200 dark:border-emerald-900 cursor-pointer select-none">
                <input
                  type="checkbox"
                  checked={distSyncCashbook}
                  onChange={(e) => setDistSyncCashbook(e.target.checked)}
                  className="mt-0.5 rounded border-slate-300"
                />
                <span className="text-[11px] text-slate-700 dark:text-slate-300">
                  {L(
                    'নগদ/ব্যাংক পেআউটগুলো স্বয়ংক্রিয়ভাবে ক্যাশবুক ওয়ালেট থেকে বিয়োগ করুন (মূল P&L লাভ কমবে না)। পুনর্বিনিয়োগ অপশনটি সরাসরি মূলধনে যোগ হবে।',
                    'Sync Cash/Bank payouts to wallet outflows automatically (operating P&L remains intact). Reinvested shares stay inside equity capital.',
                    'भुगतान को वॉलेट से स्वतः घटाएं।',
                    'ادائیگیوں کو والٹ بیلنس سے خودکار منہا کریں۔'
                  )}
                </span>
              </label>
            </div>

            <div className="px-5 py-3.5 bg-slate-50 dark:bg-slate-950 border-t border-slate-200 dark:border-slate-800 flex items-center justify-between gap-2">
              <div className="font-mono font-bold text-emerald-700 dark:text-emerald-300 tabular-nums">
                {L('মোট:', 'Total:', 'कुल:', 'کل:')} {formatBdt(distributablePool)}
              </div>
              <div className="flex gap-2">
                <button
                  type="button"
                  onClick={() => setDistModalOpen(false)}
                  className="px-4 py-2 rounded-lg border border-slate-200 dark:border-slate-700 font-medium"
                >
                  {L('বাতিল', 'Cancel', 'रद्द करें', 'منسوخ')}
                </button>
                <button
                  type="submit"
                  disabled={busy || distributionPreview.length === 0}
                  className="px-4 py-2 rounded-lg bg-emerald-600 hover:bg-emerald-700 disabled:opacity-50 text-white font-semibold"
                >
                  {busy ? '...' : L('বণ্টন নিশ্চিত করুন', 'Confirm Distribution', 'वितरण पक्का करें', 'تقسیم کی تصدیق کریں')}
                </button>
              </div>
            </div>
          </form>
        </div>
      )}

      {/* Printable Bank-Statement Style Partner Statement Modal */}
      {statementPartner && (
        <div className="print-modal-root fixed inset-0 z-50 bg-slate-950/75 overflow-y-auto p-3 sm:p-6 print:p-0 print:bg-white print:static">
          <div className="no-print max-w-3xl mx-auto mb-3 flex flex-wrap items-center justify-between gap-2 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-3">
            <span className="text-xs font-semibold text-slate-900 dark:text-white">
              {statementPartner.name} — {L('মূলধন ও লভ্যাংশ স্টেটমেন্ট', 'Equity Statement', 'पूंजी स्टेटमेंट', 'سرمایہ اسٹیٹمنٹ')}
            </span>
            <div className="flex flex-wrap items-center gap-2">
              {statementPartner.phone && (
                <a
                  href={buildWhatsAppUrl(
                    statementPartner.phone,
                    `Assalamu Alaikum ${statementPartner.name},\n\nPartner Equity Summary:\n• Share: ${statementPartner.sharePercent}%\n• Opening Capital: ${formatBdt(statementPartner.openingCapital || 0)}\n• Additional Invested: ${formatBdt(statementPartner.totalInvested || 0)}\n• Profit Reinvested: ${formatBdt(statementPartner.totalProfitReinvested || 0)}\n• Drawings: ${formatBdt(statementPartner.totalWithdrawn || 0)}\n• Net Capital Balance: ${formatBdt(computePartnerNetCapital(statementPartner))}\n• Total Profit Paid Out: ${formatBdt(statementPartner.totalProfitPaid || 0)}\n\nThank you!`
                  )}
                  target="_blank"
                  rel="noreferrer"
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold"
                >
                  <MessageCircle className="w-3.5 h-3.5" />
                  WhatsApp
                </a>
              )}
              <button
                type="button"
                onClick={() => window.print()}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-blue-600 hover:bg-blue-700 text-white text-xs font-semibold"
              >
                <Printer className="w-3.5 h-3.5" />
                {L('প্রিন্ট / PDF', 'Print / PDF', 'प्रिंट / PDF', 'پرنٹ / PDF')}
              </button>
              <button
                type="button"
                onClick={() => setStatementPartner(null)}
                className="p-1.5 rounded-lg border border-slate-200 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
          </div>

          <div className="print-sheet print-a4 max-w-3xl mx-auto bg-white text-slate-900 rounded-2xl p-6 sm:p-8 shadow-2xl space-y-5 text-xs">
            <div className="flex flex-wrap items-start justify-between gap-4 border-b border-slate-300 pb-4">
              <div>
                <h2 className="text-lg font-bold tracking-tight">Partner Equity & Profit Statement</h2>
                <div className="text-sm font-semibold mt-1">{statementPartner.name}</div>
                <div className="text-slate-600">
                  {statementPartner.roleTitle || 'Partner'} · Share: {statementPartner.sharePercent}%
                  {statementPartner.phone ? ` · ${statementPartner.phone}` : ''}
                </div>
                {statementPartner.nidOrRef && (
                  <div className="text-slate-500 font-mono text-[11px]">Ref/NID: {statementPartner.nidOrRef}</div>
                )}
              </div>
              <div className="text-right text-[11px] text-slate-600 font-mono">
                <div>Generated: {getLocalDateStr()}</div>
                <div>Joined: {statementPartner.joinedDate || '—'}</div>
                <div>Status: {statementPartner.active ? 'Active' : 'Inactive'}</div>
              </div>
            </div>

            <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
              <div className="p-3 rounded-lg bg-slate-50 border border-slate-200">
                <div className="text-[10px] text-slate-500 uppercase">Opening Capital</div>
                <div className="font-mono font-bold text-sm tabular-nums">{formatBdt(statementPartner.openingCapital || 0)}</div>
              </div>
              <div className="p-3 rounded-lg bg-emerald-50 border border-emerald-200">
                <div className="text-[10px] text-emerald-700 uppercase">Invested + Reinv.</div>
                <div className="font-mono font-bold text-sm text-emerald-800 tabular-nums">
                  {formatBdt((statementPartner.totalInvested || 0) + (statementPartner.totalProfitReinvested || 0))}
                </div>
              </div>
              <div className="p-3 rounded-lg bg-red-50 border border-red-200">
                <div className="text-[10px] text-red-700 uppercase">Total Drawings</div>
                <div className="font-mono font-bold text-sm text-red-800 tabular-nums">
                  {formatBdt(statementPartner.totalWithdrawn || 0)}
                </div>
              </div>
              <div className="p-3 rounded-lg bg-slate-900 text-white">
                <div className="text-[10px] text-slate-300 uppercase">Closing Net Capital</div>
                <div className="font-mono font-bold text-sm tabular-nums">
                  {formatBdt(computePartnerNetCapital(statementPartner))}
                </div>
              </div>
            </div>

            <table className="w-full text-[11px] border border-slate-200">
              <thead className="bg-slate-100 text-slate-700 border-b border-slate-200">
                <tr>
                  <th className="px-2.5 py-2 text-left">Date</th>
                  <th className="px-2.5 py-2 text-left">Type / Details</th>
                  <th className="px-2.5 py-2 text-left">Method</th>
                  <th className="px-2.5 py-2 text-right">Amount</th>
                  <th className="px-2.5 py-2 text-right">Equity Bal.</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200">
                <tr className="bg-slate-50/70">
                  <td className="px-2.5 py-2 font-mono">{statementPartner.joinedDate || '—'}</td>
                  <td className="px-2.5 py-2 font-semibold">Opening Capital Balance</td>
                  <td className="px-2.5 py-2">—</td>
                  <td className="px-2.5 py-2 text-right font-mono tabular-nums">
                    {formatBdt(statementPartner.openingCapital || 0)}
                  </td>
                  <td className="px-2.5 py-2 text-right font-mono tabular-nums font-bold">
                    {formatBdt(statementPartner.openingCapital || 0)}
                  </td>
                </tr>
                {statementRows.map(({ tx, runningEquity }) => (
                  <tr key={tx.id}>
                    <td className="px-2.5 py-2 font-mono whitespace-nowrap">
                      {formatDateTime(tx.createdAt)}
                      {tx.monthLabel ? ` (${tx.monthLabel})` : ''}
                    </td>
                    <td className="px-2.5 py-2">
                      <span className="font-semibold">{txTypeMeta(tx.txType).label}</span>
                      {tx.notes ? <span className="text-slate-500"> · {tx.notes}</span> : null}
                    </td>
                    <td className="px-2.5 py-2">
                      {tx.txType === 'profit_reinvest' ? 'Retained' : tx.paymentMethod}
                    </td>
                    <td className="px-2.5 py-2 text-right font-mono tabular-nums">
                      {tx.txType === 'drawing' ? '-' : tx.txType === 'profit_payout' ? '↗ ' : '+'}
                      {formatBdt(tx.amount)}
                    </td>
                    <td className="px-2.5 py-2 text-right font-mono tabular-nums font-semibold">
                      {formatBdt(runningEquity)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>

            <div className="flex flex-wrap justify-between gap-3 pt-2 border-t border-slate-300 text-[11px]">
              <div>
                Lifetime Profit Distributed (Paid + Reinvested):{' '}
                <strong className="font-mono">{formatBdt(computePartnerTotalProfit(statementPartner))}</strong>
              </div>
              <div className="text-slate-500">Profit Paid Out in Cash/Bank: {formatBdt(statementPartner.totalProfitPaid || 0)}</div>
            </div>

            <div className="grid grid-cols-2 gap-12 pt-10 text-center text-[11px] text-slate-600">
              <div className="border-t border-slate-400 pt-1">Partner Signature</div>
              <div className="border-t border-slate-400 pt-1">Authorized / Managing Partner</div>
            </div>
          </div>
        </div>
      )}

      {/* Confirm Delete Transaction Modal */}
      {confirmDeleteTx && (
        <div className="fixed inset-0 z-50 bg-slate-950/70 backdrop-blur-xs flex items-center justify-center p-4 no-print">
          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl w-full max-w-sm p-5 space-y-4 text-xs shadow-2xl">
            <div className="flex items-start gap-2.5">
              <AlertTriangle className="w-5 h-5 text-red-600 shrink-0 mt-0.5" />
              <div>
                <h4 className="text-sm font-bold text-slate-900 dark:text-white">
                  {L('লেনদেন বাতিল করবেন?', 'Reverse Transaction?', 'लेनदेन वापस करें?', 'لین دین منسوخ کریں؟')}
                </h4>
                <p className="text-slate-600 dark:text-slate-300 mt-1">
                  {L(
                    `${confirmDeleteTx.partnerName}-এর ${formatBdt(confirmDeleteTx.amount)} লেনদেনটি বাতিল করে মূলধন ব্যালেন্স${confirmDeleteTx.ledgerEntryId ? ' ও ক্যাশবুক এন্ট্রি' : ''} রিভার্স করা হবে।`,
                    `This will remove ${formatBdt(confirmDeleteTx.amount)} for ${confirmDeleteTx.partnerName} and reverse its equity balance${confirmDeleteTx.ledgerEntryId ? ' and linked Cashbook entry' : ''}.`,
                    `यह लेनदेन हटाकर बैलेंस वापस किया जाएगा।`,
                    `یہ لین دین منسوخ کر کے بیلنس واپس کر دیا جائے گا۔`
                  )}
                </p>
              </div>
            </div>
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setConfirmDeleteTx(null)}
                className="px-3.5 py-2 rounded-lg border border-slate-200 dark:border-slate-700 font-medium"
              >
                {L('না', 'Cancel', 'नहीं', 'نہیں')}
              </button>
              <button
                type="button"
                disabled={busy}
                onClick={handleDeleteTxConfirmed}
                className="px-3.5 py-2 rounded-lg bg-red-600 hover:bg-red-700 disabled:opacity-50 text-white font-semibold"
              >
                {busy ? '...' : L('হ্যাঁ, রিভার্স করুন', 'Yes, Reverse', 'हाँ, हटाएं', 'جی، منسوخ کریں')}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Confirm Delete Partner Modal */}
      {confirmDeletePartner && (
        <div className="fixed inset-0 z-50 bg-slate-950/70 backdrop-blur-xs flex items-center justify-center p-4 no-print">
          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl w-full max-w-sm p-5 space-y-4 text-xs shadow-2xl">
            <div className="flex items-start gap-2.5">
              <AlertTriangle className="w-5 h-5 text-red-600 shrink-0 mt-0.5" />
              <div>
                <h4 className="text-sm font-bold text-slate-900 dark:text-white">
                  {L('পার্টনার মুছে ফেলবেন?', 'Delete Partner?', 'पार्टनर हटाएं?', 'پارٹنر حذف کریں؟')}
                </h4>
                <p className="text-slate-600 dark:text-slate-300 mt-1">
                  {L(
                    `"${confirmDeletePartner.name}" প্রোফাইলটি স্থায়ীভাবে মুছে ফেলা হবে।`,
                    `Permanently remove "${confirmDeletePartner.name}"?`,
                    `"${confirmDeletePartner.name}" को स्थायी रूप से हटाया जाएगा।`,
                    `"${confirmDeletePartner.name}" مستقل طور پر حذف ہو جائے گا۔`
                  )}
                </p>
              </div>
            </div>
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setConfirmDeletePartner(null)}
                className="px-3.5 py-2 rounded-lg border border-slate-200 dark:border-slate-700 font-medium"
              >
                {L('না', 'Cancel', 'नहीं', 'نہیں')}
              </button>
              <button
                type="button"
                disabled={busy}
                onClick={handleDeletePartnerConfirmed}
                className="px-3.5 py-2 rounded-lg bg-red-600 hover:bg-red-700 disabled:opacity-50 text-white font-semibold"
              >
                {busy ? '...' : L('হ্যাঁ, মুছুন', 'Delete', 'हटाएं', 'حذف کریں')}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
