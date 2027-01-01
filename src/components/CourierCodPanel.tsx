import {
  AlertTriangle,
  BarChart3,
  CheckCircle2,
  Clock,
  Download,
  Edit3,
  FileSpreadsheet,
  History,
  MessageCircle,
  Package,
  Printer,
  RotateCcw,
  Search,
  Trash2,
  Truck,
  Undo2,
  Upload,
  Wallet,
  X,
} from 'lucide-react';
import { useMemo, useRef, useState } from 'react';
import { useBackHandler } from '../hooks/useMobileBack';
import { makeL } from '../i18n';
import {
  bulkUpdateSaleCodStatus,
  reverseCourierSettlement,
  settleCourierCodBatch,
  tsMillis,
  updateSaleCodStatus,
  type CourierSettlementLineInput,
} from '../services/erpService';
import {
  COURIERS,
  type CodStatus,
  type CourierSettlement,
  type LangCode,
  type LedgerPaymentMethod,
  type SaleMemo,
} from '../types';
import {
  buildWhatsAppUrl,
  exportCsvFile,
  formatBdt,
  getActiveCurrencySymbol,
  getLocalDateStr,
  normalizeDigitsToAscii,
  parseCsvRows,
  parseFlexibleNumber,
} from '../utils/format';
import { formatUserError } from '../utils/friendlyError';

interface CourierCodPanelProps {
  lang: LangCode;
  isAdminView: boolean;
  orgId: string;
  uid: string;
  userName: string;
  sales: SaleMemo[];
  courierSettlements: CourierSettlement[];
  onRefresh: () => Promise<void>;
}

const PAYOUT_METHODS: LedgerPaymentMethod[] = [
  'Bank Transfer',
  'bKash',
  'Nagad',
  'Rocket',
  'Cash',
  'UPI',
  'JazzCash',
  'Easypaisa',
];

const SETTLED_STATUSES: CodStatus[] = ['received', 'partial_received'];

function expectedCodForSale(sale: SaleMemo): number {
  if ((sale.courierConditionAmount || 0) > 0) return sale.courierConditionAmount || 0;
  if (sale.dueAmount > 0) return sale.dueAmount;
  return 0;
}

function effectiveCodStatus(sale: SaleMemo): CodStatus {
  if (sale.codStatus) return sale.codStatus;
  if (sale.paymentStatus === 'returned') return 'returned';
  return 'pending';
}

function normalizePhoneTail(raw?: string): string {
  const digits = normalizeDigitsToAscii(raw || '').replace(/\D/g, '');
  return digits.length >= 8 ? digits.slice(-10) : digits;
}

function mapCsvStatusToCod(raw: string): CodStatus | null {
  const s = raw.trim().toLowerCase();
  if (!s) return null;
  if (/partial.*deliver|partial.*paid|partial/.test(s)) return 'partial_received';
  if (/return|returned|rts|rto|refused/.test(s)) return 'returned';
  if (/cancel|cancelled|canceled/.test(s)) return 'cancelled';
  if (/paid|settled|received|disbursed|completed/.test(s)) return 'received';
  if (/deliver|delivered/.test(s)) return 'delivered';
  if (/transit|shipped|picked|hub|way|out for|dispatch|on the way/.test(s)) return 'in_transit';
  if (/pending|review|hold|created|booked|processing/.test(s)) return 'pending';
  return null;
}

function detectColumn(headers: string[], patterns: RegExp[]): number {
  for (const pat of patterns) {
    const idx = headers.findIndex((h) => pat.test(h));
    if (idx >= 0) return idx;
  }
  return -1;
}

interface SettlementDraftLine {
  sale: SaleMemo;
  grossReceived: number;
  deliveryCharge: number;
  codFee: number;
  returnCharge: number;
  otherCharge: number;
  targetStatus: 'received' | 'partial_received' | 'returned';
  codNotes: string;
}

interface CsvMatchRow {
  rowIndex: number;
  rawSlip: string;
  rawMemo: string;
  rawPhone: string;
  rawStatus: string;
  mappedStatus: CodStatus;
  grossReceived: number;
  deliveryCharge: number;
  codFee: number;
  returnCharge: number;
  matchBy: 'slip' | 'memo' | 'phone' | 'none';
  sale?: SaleMemo;
  selected: boolean;
}

export function CourierCodPanel({
  lang,
  isAdminView,
  orgId,
  uid,
  userName,
  sales,
  courierSettlements,
  onRefresh,
}: CourierCodPanelProps) {
  const L = makeL(lang);
  const curSym = getActiveCurrencySymbol();
  const csvInputRef = useRef<HTMLInputElement | null>(null);

  const [view, setView] = useState<'parcels' | 'settlements' | 'report'>('parcels');
  const [search, setSearch] = useState('');
  const [courierFilter, setCourierFilter] = useState<string>('all');
  const [statusFilter, setStatusFilter] = useState<'all' | CodStatus>('all');
  const [dateFilter, setDateFilter] = useState<'all' | 'today' | '7d' | 'month'>('all');
  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  const [feedback, setFeedback] = useState<{ msg: string; isError: boolean } | null>(null);

  // Tracking/Status Edit Modal
  const [editSale, setEditSale] = useState<SaleMemo | null>(null);
  const [editCourier, setEditCourier] = useState('');
  const [editSlip, setEditSlip] = useState('');
  const [editStatus, setEditStatus] =
    useState<Exclude<CodStatus, 'received' | 'partial_received'>>('pending');
  const [editNotes, setEditNotes] = useState('');
  const [editSaving, setEditSaving] = useState(false);

  // Settlement Wizard Modal
  const [settleOpen, setSettleOpen] = useState(false);
  const [settleCourier, setSettleCourier] = useState('');
  const [settleDate, setSettleDate] = useState(() => getLocalDateStr());
  const [settleMethod, setSettleMethod] = useState<LedgerPaymentMethod>('Bank Transfer');
  const [settleRef, setSettleRef] = useState('');
  const [settleNotes, setSettleNotes] = useState('');
  const [settleSyncCashbook, setSettleSyncCashbook] = useState(true);
  const [settleReduceDue, setSettleReduceDue] = useState(true);
  const [settleLines, setSettleLines] = useState<SettlementDraftLine[]>([]);
  const [bulkDelFee, setBulkDelFee] = useState(0);
  const [bulkCodPct, setBulkCodPct] = useState(1);
  const [settleSaving, setSettleSaving] = useState(false);

  // CSV Import & Bulk Auto-Match Modal
  const [csvOpen, setCsvOpen] = useState(false);
  const [csvHeaders, setCsvHeaders] = useState<string[]>([]);
  const [csvBodyRows, setCsvBodyRows] = useState<string[][]>([]);
  const [colSlip, setColSlip] = useState(-1);
  const [colMemo, setColMemo] = useState(-1);
  const [colPhone, setColPhone] = useState(-1);
  const [colStatus, setColStatus] = useState(-1);
  const [colCod, setColCod] = useState(-1);
  const [colDelivery, setColDelivery] = useState(-1);
  const [colFee, setColFee] = useState(-1);
  const [colReturn, setColReturn] = useState(-1);
  const [csvApplying, setCsvApplying] = useState(false);
  const [csvDeselectedRows, setCsvDeselectedRows] = useState<Record<number, boolean>>({});

  // Print Settlement Slip & Reverse Confirm Modals
  const [printBatch, setPrintBatch] = useState<CourierSettlement | null>(null);
  const [reverseTarget, setReverseTarget] = useState<CourierSettlement | null>(null);
  const [reversing, setReversing] = useState(false);

  // Mobile native Back button support for all modals
  useBackHandler(Boolean(editSale), () => setEditSale(null));
  useBackHandler(settleOpen, () => setSettleOpen(false));
  useBackHandler(csvOpen, () => setCsvOpen(false));
  useBackHandler(Boolean(printBatch), () => setPrintBatch(null));
  useBackHandler(Boolean(reverseTarget), () => setReverseTarget(null));

  const notify = (msg: string, isError = false) => {
    setFeedback({ msg, isError });
    window.setTimeout(() => setFeedback((cur) => (cur?.msg === msg ? null : cur)), 5500);
  };

  // All courier-dispatched sales (exclude Shop Pickup unless it has slip/condition/codStatus)
  const courierSales = useMemo(() => {
    return sales
      .filter((s) => {
        const hasCourier = Boolean(s.courierName && s.courierName.trim() && s.courierName !== 'Shop Pickup');
        const hasSlip = Boolean(s.courierSlipNo && s.courierSlipNo.trim());
        const hasCod = (s.courierConditionAmount || 0) > 0;
        const hasCodStatus = Boolean(s.codStatus);
        if (!hasCourier && !hasSlip && !hasCod && !hasCodStatus) return false;
        if (s.paymentStatus === 'returned' && s.codStatus !== 'returned') return false;
        return true;
      })
      .sort((a, b) => tsMillis(b.createdAt) - tsMillis(a.createdAt));
  }, [sales]);

  const courierOptions = useMemo(() => {
    const set = new Set<string>();
    for (const c of COURIERS) {
      if (c !== 'Shop Pickup') set.add(c);
    }
    for (const s of courierSales) {
      if (s.courierName && s.courierName.trim()) set.add(s.courierName.trim());
    }
    return Array.from(set);
  }, [courierSales]);

  const dateCutoffMs = useMemo(() => {
    if (dateFilter === 'all') return 0;
    const now = new Date();
    if (dateFilter === 'today') {
      return new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime();
    }
    if (dateFilter === '7d') {
      return new Date(now.getFullYear(), now.getMonth(), now.getDate() - 6).getTime();
    }
    return new Date(now.getFullYear(), now.getMonth(), 1).getTime();
  }, [dateFilter]);

  const filteredParcels = useMemo(() => {
    const q = search.trim().toLowerCase();
    return courierSales.filter((s) => {
      if (dateCutoffMs > 0 && tsMillis(s.createdAt) < dateCutoffMs) return false;
      if (courierFilter !== 'all' && (s.courierName || '').trim() !== courierFilter) return false;
      const st = effectiveCodStatus(s);
      if (statusFilter !== 'all' && st !== statusFilter) return false;
      if (q) {
        const hay = `${s.memoNo} ${s.courierSlipNo || ''} ${s.customerName} ${s.customerShop || ''} ${s.customerPhone || ''} ${s.district || ''} ${s.courierName || ''}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [courierSales, dateCutoffMs, courierFilter, statusFilter, search]);

  const kpis = useMemo(() => {
    let pendingCount = 0;
    let pendingAmt = 0;
    let deliveredCount = 0;
    let deliveredAmt = 0;
    let receivedCount = 0;
    let grossReceived = 0;
    let totalFees = 0;
    let netReceived = 0;
    let returnedCount = 0;
    let returnedAmt = 0;

    for (const s of courierSales) {
      const st = effectiveCodStatus(s);
      const exp = expectedCodForSale(s);
      if (st === 'pending' || st === 'in_transit') {
        pendingCount += 1;
        pendingAmt += exp;
      } else if (st === 'delivered') {
        deliveredCount += 1;
        deliveredAmt += exp;
      } else if (st === 'received' || st === 'partial_received') {
        receivedCount += 1;
        grossReceived += s.codGrossReceived || exp;
        const fees =
          (s.codDeliveryCharge || 0) +
          (s.codFeeCharge || 0) +
          (s.codReturnCharge || 0) +
          (s.codOtherCharge || 0);
        totalFees += fees;
        netReceived += s.codNetReceived ?? Math.max(0, (s.codGrossReceived || 0) - fees);
      } else if (st === 'returned') {
        returnedCount += 1;
        returnedAmt += exp;
        totalFees +=
          (s.codDeliveryCharge || 0) +
          (s.codFeeCharge || 0) +
          (s.codReturnCharge || 0) +
          (s.codOtherCharge || 0);
      }
    }

    const deductionPct = grossReceived > 0 ? (totalFees / grossReceived) * 100 : 0;
    return {
      pendingCount,
      pendingAmt,
      deliveredCount,
      deliveredAmt,
      receivedCount,
      grossReceived,
      totalFees,
      netReceived,
      returnedCount,
      returnedAmt,
      deductionPct,
    };
  }, [courierSales]);

  // Courier-wise live report
  const courierBreakdown = useMemo(() => {
    const map = new Map<
      string,
      {
        courierName: string;
        totalParcels: number;
        pendingCount: number;
        pendingAmt: number;
        deliveredUnsettledAmt: number;
        returnedCount: number;
        expectedTotal: number;
        grossCollected: number;
        deliveryFees: number;
        codFees: number;
        returnFees: number;
        otherFees: number;
        netReceived: number;
      }
    >();
    for (const s of courierSales) {
      const name = (s.courierName || 'Unspecified Courier').trim();
      const row = map.get(name) || {
        courierName: name,
        totalParcels: 0,
        pendingCount: 0,
        pendingAmt: 0,
        deliveredUnsettledAmt: 0,
        returnedCount: 0,
        expectedTotal: 0,
        grossCollected: 0,
        deliveryFees: 0,
        codFees: 0,
        returnFees: 0,
        otherFees: 0,
        netReceived: 0,
      };
      const st = effectiveCodStatus(s);
      const exp = expectedCodForSale(s);
      row.totalParcels += 1;
      row.expectedTotal += exp;
      if (st === 'pending' || st === 'in_transit') {
        row.pendingCount += 1;
        row.pendingAmt += exp;
      } else if (st === 'delivered') {
        row.deliveredUnsettledAmt += exp;
      } else if (st === 'returned') {
        row.returnedCount += 1;
      }
      row.grossCollected += s.codGrossReceived || 0;
      row.deliveryFees += s.codDeliveryCharge || 0;
      row.codFees += s.codFeeCharge || 0;
      row.returnFees += s.codReturnCharge || 0;
      row.otherFees += s.codOtherCharge || 0;
      row.netReceived += s.codNetReceived || 0;
      map.set(name, row);
    }
    return Array.from(map.values()).sort((a, b) => b.totalParcels - a.totalParcels);
  }, [courierSales]);

  // CSV matched rows (computed dynamically when column mappings change)
  const csvMatches = useMemo<CsvMatchRow[]>(() => {
    if (csvBodyRows.length === 0) return [];
    const bySlip = new Map<string, SaleMemo>();
    const byMemo = new Map<string, SaleMemo>();
    const byPhone = new Map<string, SaleMemo[]>();

    for (const s of sales) {
      if (s.paymentStatus === 'returned' && s.codStatus !== 'returned') continue;
      if (s.courierSlipNo && s.courierSlipNo.trim()) {
        bySlip.set(s.courierSlipNo.trim().toLowerCase(), s);
      }
      byMemo.set(s.memoNo.trim().toLowerCase(), s);
      const tail = normalizePhoneTail(s.customerPhone);
      if (tail.length >= 8) {
        const list = byPhone.get(tail) || [];
        list.push(s);
        byPhone.set(tail, list);
      }
    }

    return csvBodyRows.map((cells, idx) => {
      const rawSlip = colSlip >= 0 ? (cells[colSlip] || '').trim() : '';
      const rawMemo = colMemo >= 0 ? (cells[colMemo] || '').trim() : '';
      const rawPhone = colPhone >= 0 ? (cells[colPhone] || '').trim() : '';
      const rawStatus = colStatus >= 0 ? (cells[colStatus] || '').trim() : '';
      const codNum = colCod >= 0 ? Math.max(0, parseFlexibleNumber(cells[colCod] || '0')) : 0;
      const delNum = colDelivery >= 0 ? Math.max(0, parseFlexibleNumber(cells[colDelivery] || '0')) : 0;
      const feeNum = colFee >= 0 ? Math.max(0, parseFlexibleNumber(cells[colFee] || '0')) : 0;
      const retNum = colReturn >= 0 ? Math.max(0, parseFlexibleNumber(cells[colReturn] || '0')) : 0;

      let sale: SaleMemo | undefined;
      let matchBy: CsvMatchRow['matchBy'] = 'none';

      if (rawSlip && bySlip.has(rawSlip.toLowerCase())) {
        sale = bySlip.get(rawSlip.toLowerCase());
        matchBy = 'slip';
      } else if (rawMemo && byMemo.has(rawMemo.toLowerCase())) {
        sale = byMemo.get(rawMemo.toLowerCase());
        matchBy = 'memo';
      } else {
        const tail = normalizePhoneTail(rawPhone);
        if (tail.length >= 8 && byPhone.has(tail)) {
          const candidates = byPhone.get(tail)!;
          if (candidates.length === 1) {
            sale = candidates[0];
            matchBy = 'phone';
          } else if (codNum > 0) {
            const byAmt = candidates.find(
              (c) => Math.abs(expectedCodForSale(c) - codNum) <= 2
            );
            if (byAmt) {
              sale = byAmt;
              matchBy = 'phone';
            }
          }
        }
      }

      const mappedStatus = mapCsvStatusToCod(rawStatus) || (retNum > 0 ? 'returned' : codNum > 0 ? 'received' : 'delivered');
      return {
        rowIndex: idx,
        rawSlip,
        rawMemo,
        rawPhone,
        rawStatus,
        mappedStatus,
        grossReceived: codNum > 0 ? codNum : sale ? expectedCodForSale(sale) : 0,
        deliveryCharge: delNum,
        codFee: feeNum,
        returnCharge: retNum,
        matchBy,
        sale,
        selected: Boolean(sale && !SETTLED_STATUSES.includes(effectiveCodStatus(sale)) && !csvDeselectedRows[idx]),
      };
    });
  }, [csvBodyRows, sales, colSlip, colMemo, colPhone, colStatus, colCod, colDelivery, colFee, colReturn, csvDeselectedRows]);

  const statusBadge = (status: CodStatus) => {
    const map: Record<CodStatus, { label: string; cls: string }> = {
      pending: {
        label: L('পেন্ডিং', 'Pending', 'पेंडिंग', 'زیر التواء'),
        cls: 'bg-amber-50 text-amber-700 border-amber-200 dark:bg-amber-950/40 dark:text-amber-300 dark:border-amber-800',
      },
      in_transit: {
        label: L('পথে আছে', 'In Transit', 'रास्ते में', 'راستے میں'),
        cls: 'bg-blue-50 text-blue-700 border-blue-200 dark:bg-blue-950/40 dark:text-blue-300 dark:border-blue-800',
      },
      delivered: {
        label: L('ডেলিভার্ড (টাকা বাকি)', 'Delivered (Unpaid)', 'डिलीवर्ड (बकाया)', 'ڈلیورڈ (باقی)'),
        cls: 'bg-blue-50 text-blue-700 border-blue-200 dark:bg-blue-950/40 dark:text-blue-300 dark:border-blue-800',
      },
      received: {
        label: L('টাকা প্রাপ্ত', 'Received', 'प्राप्त', 'وصول شدہ'),
        cls: 'bg-emerald-50 text-emerald-700 border-emerald-200 dark:bg-emerald-950/40 dark:text-emerald-300 dark:border-emerald-800',
      },
      partial_received: {
        label: L('আংশিক প্রাপ্ত', 'Partial', 'आंशिक', 'جزوی'),
        cls: 'bg-teal-50 text-teal-700 border-teal-200 dark:bg-teal-950/40 dark:text-teal-300 dark:border-teal-800',
      },
      returned: {
        label: L('রিটার্ন', 'Returned', 'रिटर्न', 'واپسی'),
        cls: 'bg-red-50 text-red-700 border-red-200 dark:bg-red-950/40 dark:text-red-300 dark:border-red-800',
      },
      cancelled: {
        label: L('বাতিল', 'Cancelled', 'रद्द', 'منسوخ'),
        cls: 'bg-slate-100 text-slate-600 border-slate-200 dark:bg-slate-800 dark:text-slate-300 dark:border-slate-700',
      },
    };
    const info = map[status];
    return (
      <span className={`inline-flex items-center px-2 py-0.5 rounded border text-[11px] font-semibold whitespace-nowrap ${info.cls}`}>
        {info.label}
      </span>
    );
  };

  const openEditModal = (sale: SaleMemo) => {
    const curSt = effectiveCodStatus(sale);
    setEditSale(sale);
    setEditCourier(sale.courierName || 'Steadfast Courier');
    setEditSlip(sale.courierSlipNo || '');
    setEditStatus(
      curSt === 'received' || curSt === 'partial_received' ? 'delivered' : curSt
    );
    setEditNotes(sale.codNotes || '');
  };

  const handleSaveTracking = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editSale) return;
    setEditSaving(true);
    try {
      await updateSaleCodStatus({
        sale: editSale,
        codStatus: editStatus,
        courierName: editCourier,
        courierSlipNo: editSlip,
        codNotes: editNotes,
      });
      setEditSale(null);
      await onRefresh();
      notify(L('পার্সেল স্ট্যাটাস আপডেট হয়েছে।', 'Parcel status updated.', 'पार्सल स्थिति अपडेट हुई।', 'پارسل اسٹیٹس اپ ڈیٹ ہو گیا۔'));
    } catch (err) {
      notify(formatUserError(err, lang), true);
    } finally {
      setEditSaving(false);
    }
  };

  const openSettlementWizard = (targetSales: SaleMemo[], presetLines?: SettlementDraftLine[]) => {
    const eligible = targetSales.filter(
      (s) => !SETTLED_STATUSES.includes(effectiveCodStatus(s))
    );
    if (eligible.length === 0 && (!presetLines || presetLines.length === 0)) {
      notify(
        L(
          'সেটেলমেন্টের জন্য অন্তত একটি অপরিশোধিত পার্সেল সিলেক্ট করুন।',
          'Select at least one unsettled parcel to settle.',
          'सेटलमेंट के लिए कम से कम एक पार्सल चुनें।',
          'سیٹلمنٹ کے لیے کم از کم ایک غیر تصفیہ شدہ پارسل منتخب کریں۔'
        ),
        true
      );
      return;
    }
    const lines: SettlementDraftLine[] =
      presetLines ||
      eligible.slice(0, 100).map((s) => {
        const exp = expectedCodForSale(s);
        const st = effectiveCodStatus(s);
        return {
          sale: s,
          grossReceived: st === 'returned' ? 0 : exp,
          deliveryCharge: 0,
          codFee: 0,
          returnCharge: 0,
          otherCharge: 0,
          targetStatus: st === 'returned' ? 'returned' : 'received',
          codNotes: s.codNotes || '',
        };
      });

    const firstCourier = lines[0]?.sale.courierName || 'Steadfast Courier';
    const hasDue = lines.some((l) => l.sale.dueAmount > 0);
    setSettleLines(lines);
    setSettleCourier(firstCourier);
    setSettleDate(getLocalDateStr());
    setSettleRef('');
    setSettleNotes('');
    setSettleSyncCashbook(true);
    setSettleReduceDue(hasDue);
    setSettleOpen(true);
  };

  const settleSummary = useMemo(() => {
    let gross = 0;
    let delivery = 0;
    let codFee = 0;
    let retFee = 0;
    let other = 0;
    let dueReducible = 0;
    for (const l of settleLines) {
      gross += Math.max(0, l.grossReceived);
      delivery += Math.max(0, l.deliveryCharge);
      codFee += Math.max(0, l.codFee);
      retFee += Math.max(0, l.returnCharge);
      other += Math.max(0, l.otherCharge);
      if (settleReduceDue && l.sale.dueAmount > 0 && l.grossReceived > 0) {
        dueReducible += Math.min(l.grossReceived, l.sale.dueAmount);
      }
    }
    const totalFees = delivery + codFee + retFee + other;
    const net = Math.max(0, gross - totalFees);
    return { gross, delivery, codFee, retFee, other, totalFees, net, dueReducible };
  }, [settleLines, settleReduceDue]);

  const handleConfirmSettlement = async (e: React.FormEvent) => {
    e.preventDefault();
    if (settleLines.length === 0) return;
    setSettleSaving(true);
    try {
      const payloadLines: CourierSettlementLineInput[] = settleLines.map((l) => ({
        sale: l.sale,
        grossReceived: l.grossReceived,
        deliveryCharge: l.deliveryCharge,
        codFee: l.codFee,
        returnCharge: l.returnCharge,
        otherCharge: l.otherCharge,
        targetStatus: l.targetStatus,
        codNotes: l.codNotes,
      }));
      const res = await settleCourierCodBatch({
        orgId,
        uid,
        userName,
        courierName: settleCourier,
        settlementDate: settleDate,
        referenceNo: settleRef,
        paymentMethod: settleMethod,
        syncCashbook: settleSyncCashbook,
        reduceDealerDue: settleReduceDue,
        notes: settleNotes,
        lines: payloadLines,
      });
      setSettleOpen(false);
      setSelectedIds([]);
      await onRefresh();
      notify(
        L(
          `সেটেলমেন্ট সফল! ব্যাচ ${res.batchNo} · নেট প্রাপ্ত ${formatBdt(res.netReceived)}`,
          `Settlement saved! Batch ${res.batchNo} · Net ${formatBdt(res.netReceived)}`,
          `सेटलमेंट सेव! बैच ${res.batchNo} · नेट ${formatBdt(res.netReceived)}`,
          `سیٹلمنٹ محفوظ! بیچ ${res.batchNo} · نیٹ ${formatBdt(res.netReceived)}`
        )
      );
    } catch (err) {
      notify(formatUserError(err, lang), true);
    } finally {
      setSettleSaving(false);
    }
  };

  const handleCsvFileChange = (file?: File) => {
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      const text = String(reader.result || '');
      const rows = parseCsvRows(text).filter((r) => r.some((c) => c.trim() !== ''));
      if (rows.length < 2) {
        notify(
          L(
            'CSV ফাইলে হেডারসহ অন্তত ২টি সারি থাকতে হবে।',
            'CSV file must include a header row and at least one data row.',
            'CSV फ़ाइल में हेडर और कम से कम 1 डेटा पंक्ति होनी चाहिए।',
            'CSV فائل میں ہیڈر اور کم از کم ایک قطار ہونی چاہیے۔'
          ),
          true
        );
        return;
      }
      const headers = rows[0].map((h) => h.trim());
      const norm = headers.map((h) => h.toLowerCase().replace(/[_\-\s]+/g, ' ').trim());
      setCsvHeaders(headers);
      setCsvBodyRows(rows.slice(1, 301));
      setCsvDeselectedRows({});

      setColSlip(detectColumn(norm, [/tracking/, /consignment/, /slip/, /^cn\b/, /parcel id/]));
      setColMemo(detectColumn(norm, [/invoice/, /memo/, /order id/, /merchant order/, /ref/]));
      setColPhone(detectColumn(norm, [/phone/, /mobile/, /contact/, /recipient phone/]));
      setColStatus(detectColumn(norm, [/delivery status/, /status/, /state/]));
      setColCod(detectColumn(norm, [/cod amount/, /collected/, /cash on delivery/, /^cod$/, /payable/, /amount/]));
      setColDelivery(detectColumn(norm, [/delivery charge/, /delivery fee/, /shipping fee/, /charge/]));
      setColFee(detectColumn(norm, [/cod charge/, /cod fee/, /commission/, /fee/]));
      setColReturn(detectColumn(norm, [/return charge/, /return fee/, /rto charge/]));
      setCsvOpen(true);
    };
    reader.readAsText(file);
  };

  const handleDownloadSampleCsv = () => {
    exportCsvFile(
      'courier_cod_statement_sample.csv',
      ['tracking_code', 'invoice', 'recipient_phone', 'status', 'cod_amount', 'delivery_charge', 'cod_charge', 'return_charge'],
      [
        ['STF-100234', 'MEMO-2026-001', '01711000001', 'delivered', 5000, 120, 50, 0],
        ['STF-100235', 'MEMO-2026-002', '01711000002', 'returned', 0, 0, 0, 120],
      ]
    );
  };

  const handleApplyCsvStatusOnly = async () => {
    const selected = csvMatches.filter((m) => m.selected && m.sale);
    if (selected.length === 0) return;
    setCsvApplying(true);
    try {
      const updates = selected.map((m) => ({
        saleId: m.sale!.id,
        codStatus: (m.mappedStatus === 'received' || m.mappedStatus === 'partial_received'
          ? 'delivered'
          : m.mappedStatus) as Exclude<CodStatus, 'received' | 'partial_received'>,
        courierSlipNo: m.rawSlip || undefined,
        codNotes: m.rawStatus ? `CSV: ${m.rawStatus}` : undefined,
      }));
      const count = await bulkUpdateSaleCodStatus({ updates });
      setCsvOpen(false);
      await onRefresh();
      notify(
        L(
          `${count}টি পার্সেলের স্ট্যাটাস CSV থেকে আপডেট হয়েছে।`,
          `Updated tracking status for ${count} parcel(s) from CSV.`,
          `${count} पार्सल की स्थिति CSV से अपडेट हुई।`,
          `${count} پارسلز کا اسٹیٹس CSV سے اپ ڈیٹ ہو گیا۔`
        )
      );
    } catch (err) {
      notify(formatUserError(err, lang), true);
    } finally {
      setCsvApplying(false);
    }
  };

  const handleOpenCsvInSettlement = () => {
    const selected = csvMatches.filter((m) => m.selected && m.sale);
    if (selected.length === 0) return;
    const preset: SettlementDraftLine[] = selected.slice(0, 100).map((m) => ({
      sale: m.sale!,
      grossReceived: m.mappedStatus === 'returned' ? 0 : m.grossReceived,
      deliveryCharge: m.deliveryCharge,
      codFee: m.codFee,
      returnCharge: m.returnCharge,
      otherCharge: 0,
      targetStatus:
        m.mappedStatus === 'returned'
          ? 'returned'
          : m.mappedStatus === 'partial_received'
          ? 'partial_received'
          : 'received',
      codNotes: m.rawStatus ? `CSV: ${m.rawStatus}` : m.sale!.codNotes || '',
    }));
    setCsvOpen(false);
    openSettlementWizard(
      preset.map((p) => p.sale),
      preset
    );
  };

  const handleExportParcelsCsv = () => {
    exportCsvFile(
      `courier_cod_parcels_${getLocalDateStr()}.csv`,
      [
        'Memo No',
        'Courier',
        'Tracking / Slip',
        'Customer',
        'Phone',
        'District',
        'Expected COD',
        'Status',
        'Gross Received',
        'Delivery Charge',
        'COD Fee',
        'Return Charge',
        'Other Charge',
        'Net Received',
        'Settled Date',
      ],
      filteredParcels.map((s) => [
        s.memoNo,
        s.courierName || '',
        s.courierSlipNo || '',
        s.customerShop || s.customerName,
        s.customerPhone || '',
        s.district || '',
        expectedCodForSale(s),
        effectiveCodStatus(s),
        s.codGrossReceived || 0,
        s.codDeliveryCharge || 0,
        s.codFeeCharge || 0,
        s.codReturnCharge || 0,
        s.codOtherCharge || 0,
        s.codNetReceived || 0,
        s.codSettledAt || '',
      ])
    );
  };

  const handleExportReportCsv = () => {
    exportCsvFile(
      `courier_net_collection_report_${getLocalDateStr()}.csv`,
      [
        'Courier',
        'Total Parcels',
        'Pending Count',
        'Pending Amount',
        'Delivered Unsettled',
        'Returned Count',
        'Gross Collected',
        'Delivery Fees',
        'COD Fees',
        'Return Charges',
        'Other Fees',
        'Net Received',
      ],
      courierBreakdown.map((r) => [
        r.courierName,
        r.totalParcels,
        r.pendingCount,
        r.pendingAmt,
        r.deliveredUnsettledAmt,
        r.returnedCount,
        r.grossCollected,
        r.deliveryFees,
        r.codFees,
        r.returnFees,
        r.otherFees,
        r.netReceived,
      ])
    );
  };

  const handleReverseBatch = async () => {
    if (!reverseTarget) return;
    setReversing(true);
    try {
      await reverseCourierSettlement({
        orgId,
        settlement: reverseTarget,
        uid,
        userName,
      });
      setReverseTarget(null);
      await onRefresh();
      notify(
        L(
          'সেটেলমেন্ট ব্যাচ বাতিল করা হয়েছে; বকেয়া ও ক্যাশবুক ঠিক করা হয়েছে।',
          'Settlement batch reversed; dealer dues & Cashbook restored.',
          'सेटलमेंट बैच रद्द हुआ; बकाया और कैशबुक बहाल किए गए।',
          'سیٹلمنٹ بیچ منسوخ کر دیا گیا؛ بقایا اور کیش بک بحال ہو گئے۔'
        )
      );
    } catch (err) {
      notify(formatUserError(err, lang), true);
    } finally {
      setReversing(false);
    }
  };

  const toggleSelectSale = (id: string) => {
    setSelectedIds((prev) =>
      prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]
    );
  };

  const selectableFiltered = useMemo(
    () => filteredParcels.filter((s) => !SETTLED_STATUSES.includes(effectiveCodStatus(s))),
    [filteredParcels]
  );

  const allSelected =
    selectableFiltered.length > 0 &&
    selectableFiltered.every((s) => selectedIds.includes(s.id));

  const toggleSelectAll = () => {
    if (allSelected) {
      setSelectedIds([]);
    } else {
      setSelectedIds(selectableFiltered.slice(0, 100).map((s) => s.id));
    }
  };

  const selectedSales = useMemo(
    () => courierSales.filter((s) => selectedIds.includes(s.id)),
    [courierSales, selectedIds]
  );

  const printBatchSales = useMemo(() => {
    if (!printBatch) return [];
    const idSet = new Set(printBatch.saleIds);
    return sales.filter((s) => idSet.has(s.id));
  }, [printBatch, sales]);

  const matchedSelectedCount = csvMatches.filter((m) => m.selected).length;

  return (
    <div className="space-y-4">
      {/* Header */}
      <div className="flex flex-wrap items-center justify-between gap-3 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-4">
        <div className="flex items-start gap-3">
          <div className="p-2.5 rounded-xl bg-blue-50 dark:bg-blue-950/40 text-blue-600 dark:text-blue-400">
            <Truck className="w-5 h-5" />
          </div>
          <div>
            <h2 className="text-base font-bold text-slate-900 dark:text-white">
              {L(
                'কুরিয়ার কন্ডিশন (COD) রিকনসিলিয়েশন',
                'Courier Condition (COD) Reconciliation',
                'कूरियर COD मिलान (Reconciliation)',
                'کوریئر COD مفاہمت اور ریکنسلیشن'
              )}
            </h2>
            <p className="text-xs text-slate-500 mt-0.5">
              {L(
                'Steadfast, Pathao, RedX ও Sundarban পার্সেলের কন্ডিশন টাকা, ডেলিভারি/COD চার্জ কর্তন, ক্যাশবুক সিঙ্ক ও নেট কালেকশন রিপোর্ট।',
                'Track Steadfast, Pathao, RedX & Sundarban COD collections, fee deductions, returns, Cashbook sync & net payouts.',
                'Steadfast, Pathao, RedX और Sundarban COD संग्रह, शुल्क कटौती, रिटर्न और नेट कलेक्शन रिपोर्ट।',
                'Steadfast، Pathao، RedX اور Sundarban کی COD وصولی، فیس کٹوتی، واپسی اور نیٹ رپورٹ۔'
              )}
            </p>
          </div>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <input
            ref={csvInputRef}
            type="file"
            accept=".csv,text/csv"
            className="hidden"
            onChange={(e) => {
              const f = e.target.files?.[0];
              handleCsvFileChange(f);
              e.target.value = '';
            }}
          />
          {isAdminView && (
            <>
              <button
                type="button"
                onClick={() => csvInputRef.current?.click()}
                className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800"
              >
                <Upload className="w-3.5 h-3.5" />
                {L('CSV স্টেটমেন্ট মিলান', 'Match CSV Statement', 'CSV मिलान करें', 'CSV اسٹیٹمنٹ ملائیں')}
              </button>
              <button
                type="button"
                onClick={() => openSettlementWizard(selectedSales)}
                disabled={selectedSales.length === 0}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold rounded-lg bg-emerald-600 text-white hover:bg-emerald-700 disabled:opacity-45 disabled:cursor-not-allowed"
              >
                <Wallet className="w-3.5 h-3.5" />
                {L(
                  `সেটেলমেন্ট (${selectedSales.length})`,
                  `Settle (${selectedSales.length})`,
                  `सेटलमेंट (${selectedSales.length})`,
                  `سیٹلمنٹ (${selectedSales.length})`
                )}
              </button>
            </>
          )}
          <button
            type="button"
            onClick={view === 'report' ? handleExportReportCsv : handleExportParcelsCsv}
            className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold rounded-lg border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800"
          >
            <Download className="w-3.5 h-3.5" />
            CSV
          </button>
        </div>
      </div>

      {/* Feedback Banner */}
      {feedback && (
        <div
          className={`flex items-center justify-between gap-2 px-4 py-2.5 rounded-xl border text-xs font-medium ${
            feedback.isError
              ? 'bg-red-50 dark:bg-red-950/40 border-red-200 dark:border-red-800 text-red-700 dark:text-red-300'
              : 'bg-emerald-50 dark:bg-emerald-950/40 border-emerald-200 dark:border-emerald-800 text-emerald-700 dark:text-emerald-300'
          }`}
        >
          <span className="flex items-center gap-2">
            {feedback.isError ? (
              <AlertTriangle className="w-4 h-4 shrink-0" />
            ) : (
              <CheckCircle2 className="w-4 h-4 shrink-0" />
            )}
            {feedback.msg}
          </span>
          <button type="button" onClick={() => setFeedback(null)} className="p-0.5 hover:opacity-75">
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      )}

      {/* KPI Cards */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-4">
          <div className="flex items-center justify-between text-xs text-slate-500">
            <span>{L('পেন্ডিং / পথে COD', 'Pending / In-Transit', 'पेंडिंग / रास्ते में', 'زیر التواء COD')}</span>
            <Clock className="w-4 h-4 text-amber-500" />
          </div>
          <div className="mt-1.5 text-xl font-bold font-mono tabular-nums text-slate-900 dark:text-white">
            {formatBdt(kpis.pendingAmt)}
          </div>
          <div className="text-[11px] text-amber-600 dark:text-amber-400 mt-0.5 font-medium">
            {kpis.pendingCount} {L('টি পার্সেল অপেক্ষমাণ', 'parcel(s) in flight', 'पार्सल लंबित', 'پارسل زیر کار')}
          </div>
        </div>

        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-4">
          <div className="flex items-center justify-between text-xs text-slate-500">
            <span>{L('ডেলিভার্ড (টাকা বাকি)', 'Delivered (Unsettled)', 'डिलीवर्ड (बकाया)', 'ڈلیورڈ (غیر وصول)')}</span>
            <Package className="w-4 h-4 text-blue-500" />
          </div>
          <div className="mt-1.5 text-xl font-bold font-mono tabular-nums text-slate-900 dark:text-white">
            {formatBdt(kpis.deliveredAmt)}
          </div>
          <div className="text-[11px] text-blue-600 dark:text-blue-400 mt-0.5 font-medium">
            {kpis.deliveredCount} {L('টি পার্সেলের পেমেন্ট বাকি', 'awaiting payout', 'भुगतान बाकी', 'ادائیگی باقی')}
          </div>
        </div>

        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-4">
          <div className="flex items-center justify-between text-xs text-slate-500">
            <span>{L('নেট প্রাপ্ত কালেকশন', 'Net Settled Payout', 'नेट प्राप्त राशि', 'نیٹ وصول شدہ')}</span>
            <CheckCircle2 className="w-4 h-4 text-emerald-500" />
          </div>
          <div className="mt-1.5 text-xl font-bold font-mono tabular-nums text-emerald-600 dark:text-emerald-400">
            {formatBdt(kpis.netReceived)}
          </div>
          <div className="text-[11px] text-slate-500 mt-0.5">
            {kpis.receivedCount} {L('টি পার্সেল', 'settled', 'सेटल', 'وصول')} · {L('গ্রস', 'Gross', 'ग्रॉस', 'گروس')} {formatBdt(kpis.grossReceived)}
          </div>
        </div>

        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-4">
          <div className="flex items-center justify-between text-xs text-slate-500">
            <span>{L('চার্জ কর্তন ও রিটার্ন', 'Fees Deducted & Returns', 'शुल्क व रिटर्न', 'کٹوتی اور واپسی')}</span>
            <Undo2 className="w-4 h-4 text-red-500" />
          </div>
          <div className="mt-1.5 text-xl font-bold font-mono tabular-nums text-red-600 dark:text-red-400">
            {formatBdt(kpis.totalFees)}
          </div>
          <div className="text-[11px] text-slate-500 mt-0.5">
            {kpis.returnedCount} {L('টি রিটার্ন', 'returned', 'रिटर्न', 'واپسی')} · {kpis.deductionPct.toFixed(1)}% {L('চার্জ হার', 'fee rate', 'शुल्क दर', 'فیس شرح')}
          </div>
        </div>
      </div>

      {/* Live Courier Breakdown Chips */}
      {courierBreakdown.length > 0 && (
        <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-2">
          <button
            type="button"
            onClick={() => setCourierFilter('all')}
            className={`text-left p-3 rounded-xl border transition-colors ${
              courierFilter === 'all'
                ? 'bg-blue-50/70 dark:bg-blue-950/30 border-blue-400 dark:border-blue-700'
                : 'bg-white dark:bg-slate-900 border-slate-200 dark:border-slate-800 hover:border-slate-300'
            }`}
          >
            <div className="text-xs font-bold text-slate-900 dark:text-white truncate">
              {L('সব কুরিয়ার', 'All Couriers', 'सभी कूरियर', 'تمام کوریئرز')}
            </div>
            <div className="text-[11px] text-slate-500 mt-1 tabular-nums">
              {courierSales.length} {L('পার্সেল', 'parcels', 'पार्सल', 'پارسلز')}
            </div>
          </button>
          {courierBreakdown.slice(0, 9).map((c) => {
            const active = courierFilter === c.courierName;
            return (
              <button
                key={c.courierName}
                type="button"
                onClick={() => setCourierFilter(active ? 'all' : c.courierName)}
                className={`text-left p-3 rounded-xl border transition-colors ${
                  active
                    ? 'bg-blue-50/70 dark:bg-blue-950/30 border-blue-400 dark:border-blue-700'
                    : 'bg-white dark:bg-slate-900 border-slate-200 dark:border-slate-800 hover:border-slate-300'
                }`}
              >
                <div className="text-xs font-bold text-slate-900 dark:text-white truncate">
                  {c.courierName}
                </div>
                <div className="flex items-center justify-between gap-1 text-[11px] mt-1 tabular-nums">
                  <span className="text-amber-600 dark:text-amber-400 font-semibold">
                    {formatBdt(c.pendingAmt + c.deliveredUnsettledAmt)}
                  </span>
                  <span className="text-slate-500 dark:text-slate-400">
                    {c.totalParcels} pcs
                  </span>
                </div>
              </button>
            );
          })}
        </div>
      )}

      {/* Sub-navigation */}
      <div className="flex flex-wrap items-center gap-1 p-1 bg-slate-100 dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl w-fit">
        <button
          type="button"
          onClick={() => setView('parcels')}
          className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold rounded-lg transition-colors ${
            view === 'parcels'
              ? 'bg-white dark:bg-slate-800 text-slate-900 dark:text-white shadow-xs'
              : 'text-slate-600 dark:text-slate-400'
          }`}
        >
          <Package className="w-3.5 h-3.5" />
          {L(`পার্সেল তালিকা (${filteredParcels.length})`, `Parcels (${filteredParcels.length})`, `पार्सल (${filteredParcels.length})`, `پارسلز (${filteredParcels.length})`)}
        </button>
        {isAdminView && (
          <button
            type="button"
            onClick={() => setView('settlements')}
            className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold rounded-lg transition-colors ${
              view === 'settlements'
                ? 'bg-white dark:bg-slate-800 text-slate-900 dark:text-white shadow-xs'
                : 'text-slate-600 dark:text-slate-400'
            }`}
          >
            <History className="w-3.5 h-3.5" />
            {L(
              `সেটেলমেন্ট ব্যাচ (${courierSettlements.length})`,
              `Settlement Batches (${courierSettlements.length})`,
              `सेटलमेंट बैच (${courierSettlements.length})`,
              `سیٹلمنٹ بیچ (${courierSettlements.length})`
            )}
          </button>
        )}
        <button
          type="button"
          onClick={() => setView('report')}
          className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold rounded-lg transition-colors ${
            view === 'report'
              ? 'bg-white dark:bg-slate-800 text-slate-900 dark:text-white shadow-xs'
              : 'text-slate-600 dark:text-slate-400'
          }`}
        >
          <BarChart3 className="w-3.5 h-3.5" />
          {L('নেট কালেকশন রিপোর্ট', 'Net Collection Report', 'नेट कलेक्शन रिपोर्ट', 'نیٹ کلیکشن رپورٹ')}
        </button>
      </div>

      {/* PARCELS VIEW */}
      {view === 'parcels' && (
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden">
          <div className="p-3 border-b border-slate-200 dark:border-slate-800 flex flex-wrap items-center gap-2">
            <div className="relative flex-1 min-w-[200px]">
              <Search className="w-3.5 h-3.5 absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
              <input
                type="text"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder={L(
                  'মেমো, স্লিপ/ট্র্যাকিং নং, নাম বা ফোন...',
                  'Memo, slip/tracking, customer, phone...',
                  'मेमो, ट्रैकिंग, नाम या फोन...',
                  'میمو، ٹریکنگ، نام یا فون...'
                )}
                className="w-full pl-8 pr-3 py-1.5 text-xs border border-slate-200 dark:border-slate-700 rounded-lg bg-slate-50 dark:bg-slate-950"
              />
            </div>
            <select
              value={courierFilter}
              onChange={(e) => setCourierFilter(e.target.value)}
              className="px-2.5 py-1.5 text-xs border border-slate-200 dark:border-slate-700 rounded-lg bg-slate-50 dark:bg-slate-950"
            >
              <option value="all">{L('সব কুরিয়ার', 'All Couriers', 'सभी कूरियर', 'تمام کوریئرز')}</option>
              {courierOptions.map((c) => (
                <option key={c} value={c}>{c}</option>
              ))}
            </select>
            <select
              value={statusFilter}
              onChange={(e) => setStatusFilter(e.target.value as 'all' | CodStatus)}
              className="px-2.5 py-1.5 text-xs border border-slate-200 dark:border-slate-700 rounded-lg bg-slate-50 dark:bg-slate-950"
            >
              <option value="all">{L('সব স্ট্যাটাস', 'All Statuses', 'सभी स्थिति', 'تمام اسٹیٹس')}</option>
              <option value="pending">{L('পেন্ডিং', 'Pending', 'पेंडिंग', 'زیر التواء')}</option>
              <option value="in_transit">{L('পথে আছে', 'In Transit', 'रास्ते में', 'راستے میں')}</option>
              <option value="delivered">{L('ডেলিভার্ড (টাকা বাকি)', 'Delivered (Unpaid)', 'डिलीवर्ड (बकाया)', 'ڈلیورڈ (باقی)')}</option>
              <option value="received">{L('টাকা প্রাপ্ত', 'Received', 'प्राप्त', 'وصول شدہ')}</option>
              <option value="partial_received">{L('আংশিক প্রাপ্ত', 'Partial', 'आंशिक', 'جزوی')}</option>
              <option value="returned">{L('রিটার্ন', 'Returned', 'रिटर्न', 'واپسی')}</option>
              <option value="cancelled">{L('বাতিল', 'Cancelled', 'रद्द', 'منسوخ')}</option>
            </select>
            <select
              value={dateFilter}
              onChange={(e) => setDateFilter(e.target.value as 'all' | 'today' | '7d' | 'month')}
              className="px-2.5 py-1.5 text-xs border border-slate-200 dark:border-slate-700 rounded-lg bg-slate-50 dark:bg-slate-950"
            >
              <option value="all">{L('সব সময়', 'All Time', 'सभी समय', 'تمام وقت')}</option>
              <option value="today">{L('আজ', 'Today', 'आज', 'آج')}</option>
              <option value="7d">{L('গত ৭ দিন', 'Last 7 Days', 'पिछले 7 दिन', 'گزشتہ 7 دن')}</option>
              <option value="month">{L('এই মাস', 'This Month', 'इस महीने', 'اس مہینے')}</option>
            </select>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-xs">
              <thead className="bg-slate-50 dark:bg-slate-950/60 text-slate-500 border-b border-slate-200 dark:border-slate-800">
                <tr>
                  {isAdminView && (
                    <th className="px-3 py-2.5 w-8">
                      <input
                        type="checkbox"
                        checked={allSelected}
                        onChange={toggleSelectAll}
                        disabled={selectableFiltered.length === 0}
                        className="rounded border-slate-300"
                      />
                    </th>
                  )}
                  <th className="px-3 py-2.5 text-left font-medium">{L('মেমো ও তারিখ', 'Memo & Date', 'मेमो व दिनांक', 'میمو اور تاریخ')}</th>
                  <th className="px-3 py-2.5 text-left font-medium">{L('কুরিয়ার ও স্লিপ', 'Courier & Slip', 'कूरियर व स्लिप', 'کوریئر اور سلپ')}</th>
                  <th className="px-3 py-2.5 text-left font-medium">{L('কাস্টমার / ডিলার', 'Customer / Dealer', 'ग्राहक / डीलर', 'گاہک / ڈیلر')}</th>
                  <th className="px-3 py-2.5 text-right font-medium">{L('কন্ডিশন (COD)', 'Expected COD', 'COD राशि', 'متوقع COD')}</th>
                  <th className="px-3 py-2.5 text-center font-medium">{L('স্ট্যাটাস', 'Status', 'स्थिति', 'اسٹیٹس')}</th>
                  <th className="px-3 py-2.5 text-right font-medium">{L('চার্জ কর্তন', 'Fees', 'शुल्क', 'فیس')}</th>
                  <th className="px-3 py-2.5 text-right font-medium">{L('নেট প্রাপ্ত', 'Net Received', 'नेट प्राप्त', 'نیٹ وصول')}</th>
                  <th className="px-3 py-2.5 text-right font-medium">{L('অ্যাকশন', 'Actions', 'कार्य', 'عمل')}</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                {filteredParcels.map((s) => {
                  const st = effectiveCodStatus(s);
                  const isSettled = SETTLED_STATUSES.includes(st);
                  const exp = expectedCodForSale(s);
                  const fees =
                    (s.codDeliveryCharge || 0) +
                    (s.codFeeCharge || 0) +
                    (s.codReturnCharge || 0) +
                    (s.codOtherCharge || 0);
                  const checked = selectedIds.includes(s.id);
                  const waText = `Hello ${s.customerShop || s.customerName}, your parcel (${s.memoNo}) via ${s.courierName || 'Courier'}${s.courierSlipNo ? `, Tracking/Slip: ${s.courierSlipNo}` : ''} · Condition: ${formatBdt(exp)}.`;
                  return (
                    <tr
                      key={s.id}
                      className={`hover:bg-slate-50/70 dark:hover:bg-slate-800/40 ${checked ? 'bg-blue-50/40 dark:bg-blue-950/20' : ''}`}
                    >
                      {isAdminView && (
                        <td className="px-3 py-2.5">
                          <input
                            type="checkbox"
                            checked={checked}
                            disabled={isSettled}
                            onChange={() => toggleSelectSale(s.id)}
                            className="rounded border-slate-300 disabled:opacity-30"
                          />
                        </td>
                      )}
                      <td className="px-3 py-2.5 whitespace-nowrap">
                        <div className="font-mono font-bold text-slate-900 dark:text-white">{s.memoNo}</div>
                        <div className="text-[11px] text-slate-500">
                          {s.createdAt?.toDate ? getLocalDateStr(s.createdAt.toDate()) : '—'}
                        </div>
                      </td>
                      <td className="px-3 py-2.5">
                        <div className="font-semibold text-slate-800 dark:text-slate-200">
                          {s.courierName || '—'}
                        </div>
                        <div className="font-mono text-[11px] text-slate-500">
                          {s.courierSlipNo || L('স্লিপ নেই', 'No slip', 'स्लिप नहीं', 'سلپ نہیں')}
                        </div>
                      </td>
                      <td className="px-3 py-2.5">
                        <div className="font-medium text-slate-900 dark:text-white truncate max-w-[180px]">
                          {s.customerShop || s.customerName}
                        </div>
                        <div className="text-[11px] text-slate-500">
                          {s.customerPhone || '—'}{s.district ? ` · ${s.district}` : ''}
                        </div>
                      </td>
                      <td className="px-3 py-2.5 text-right font-mono tabular-nums font-bold text-slate-900 dark:text-white">
                        {formatBdt(exp)}
                        {s.dueAmount > 0 && !isSettled && (
                          <div className="text-[10px] font-normal text-amber-600">
                            {L('বকেয়া', 'Due', 'बकाया', 'بقایا')}: {formatBdt(s.dueAmount)}
                          </div>
                        )}
                      </td>
                      <td className="px-3 py-2.5 text-center">
                        {statusBadge(st)}
                        {s.codSettledAt && (
                          <div className="text-[10px] text-slate-500 dark:text-slate-400 mt-0.5 font-mono">{s.codSettledAt}</div>
                        )}
                      </td>
                      <td className="px-3 py-2.5 text-right font-mono tabular-nums text-red-600 dark:text-red-400">
                        {fees > 0 ? `-${formatBdt(fees)}` : '—'}
                      </td>
                      <td className="px-3 py-2.5 text-right font-mono tabular-nums font-bold text-emerald-600 dark:text-emerald-400">
                        {isSettled ? formatBdt(s.codNetReceived || 0) : '—'}
                      </td>
                      <td className="px-3 py-2.5 text-right whitespace-nowrap">
                        <div className="inline-flex items-center gap-1">
                          {!isSettled && (
                            <button
                              type="button"
                              onClick={() => openEditModal(s)}
                              title={L('স্ট্যাটাস/স্লিপ আপডেট', 'Update status/slip', 'अपडेट करें', 'اپ ڈیٹ کریں')}
                              className="p-1.5 rounded-lg border border-slate-200 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800 text-slate-600 dark:text-slate-300"
                            >
                              <Edit3 className="w-3.5 h-3.5" />
                            </button>
                          )}
                          {isAdminView && !isSettled && (
                            <button
                              type="button"
                              onClick={() => openSettlementWizard([s])}
                              title={L('টাকা সেটেল করুন', 'Settle parcel COD', 'सेटल करें', 'سیٹل کریں')}
                              className="inline-flex items-center gap-1 px-2 py-1 rounded-lg bg-emerald-600 text-white hover:bg-emerald-700 text-[11px] font-semibold"
                            >
                              <Wallet className="w-3 h-3" />
                              {L('সেটেল', 'Settle', 'सेटल', 'سیٹل')}
                            </button>
                          )}
                          {s.customerPhone && (
                            <a
                              href={buildWhatsAppUrl(s.customerPhone, waText)}
                              target="_blank"
                              rel="noopener noreferrer"
                              title="WhatsApp"
                              className="p-1.5 rounded-lg border border-emerald-200 dark:border-emerald-800 text-emerald-600 hover:bg-emerald-50 dark:hover:bg-emerald-950/30"
                            >
                              <MessageCircle className="w-3.5 h-3.5" />
                            </a>
                          )}
                        </div>
                      </td>
                    </tr>
                  );
                })}
                {filteredParcels.length === 0 && (
                  <tr>
                    <td colSpan={isAdminView ? 9 : 8} className="px-4 py-10 text-center text-slate-500">
                      {L(
                        'কোনো কুরিয়ার পার্সেল পাওয়া যায়নি। POS মেমো তৈরি করার সময় কুরিয়ারের নাম বা স্লিপ নং দিন।',
                        'No courier parcels found. Add a courier name or slip number when creating a POS memo.',
                        'कोई कूरियर पार्सल नहीं मिला। POS मेमो बनाते समय कूरियर नाम/स्लिप जोड़ें।',
                        'کوئی کوریئر پارسل نہیں ملا۔ POS میمو بناتے وقت کوریئر یا سلپ نمبر درج کریں۔'
                      )}
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* SETTLEMENT BATCHES HISTORY */}
      {view === 'settlements' && isAdminView && (
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-xs">
              <thead className="bg-slate-50 dark:bg-slate-950/60 text-slate-500 border-b border-slate-200 dark:border-slate-800">
                <tr>
                  <th className="px-4 py-2.5 text-left font-medium">{L('ব্যাচ ও তারিখ', 'Batch & Date', 'बैच व दिनांक', 'بیچ اور تاریخ')}</th>
                  <th className="px-4 py-2.5 text-left font-medium">{L('কুরিয়ার ও রেফারেন্স', 'Courier & Ref', 'कूरियर व रेफ', 'کوریئر اور ریفرنس')}</th>
                  <th className="px-4 py-2.5 text-center font-medium">{L('পার্সেল', 'Parcels', 'पार्सल', 'پارسلز')}</th>
                  <th className="px-4 py-2.5 text-right font-medium">{L('গ্রস COD', 'Gross COD', 'ग्रॉस COD', 'گروس COD')}</th>
                  <th className="px-4 py-2.5 text-right font-medium">{L('মোট চার্জ কর্তন', 'Total Fees', 'कुल शुल्क', 'کل فیس')}</th>
                  <th className="px-4 py-2.5 text-right font-medium">{L('নেট প্রাপ্ত', 'Net Deposited', 'नेट जमा', 'نیٹ جمع')}</th>
                  <th className="px-4 py-2.5 text-center font-medium">{L('মাধ্যম / সিঙ্ক', 'Method / Sync', 'माध्यम / सिंक', 'طریقہ / سنک')}</th>
                  <th className="px-4 py-2.5 text-right font-medium">{L('অ্যাকশন', 'Actions', 'कार्य', 'عمل')}</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                {courierSettlements.map((b) => {
                  const totalFees =
                    b.deliveryChargeDeducted +
                    b.codChargeDeducted +
                    b.returnChargeDeducted +
                    b.otherDeduction;
                  return (
                    <tr key={b.id} className="hover:bg-slate-50/70 dark:hover:bg-slate-800/40">
                      <td className="px-4 py-2.5 whitespace-nowrap">
                        <div className="font-mono font-bold text-slate-900 dark:text-white">{b.batchNo}</div>
                        <div className="text-[11px] text-slate-500 font-mono">{b.settlementDate}</div>
                      </td>
                      <td className="px-4 py-2.5">
                        <div className="font-semibold text-slate-800 dark:text-slate-200">{b.courierName}</div>
                        <div className="text-[11px] text-slate-500 font-mono">
                          {b.referenceNo || b.notes || '—'}
                        </div>
                      </td>
                      <td className="px-4 py-2.5 text-center font-mono font-semibold">{b.parcelCount}</td>
                      <td className="px-4 py-2.5 text-right font-mono tabular-nums">{formatBdt(b.grossCodAmount)}</td>
                      <td className="px-4 py-2.5 text-right font-mono tabular-nums text-red-600 dark:text-red-400">
                        -{formatBdt(totalFees)}
                      </td>
                      <td className="px-4 py-2.5 text-right font-mono tabular-nums font-bold text-emerald-600 dark:text-emerald-400">
                        {formatBdt(b.netReceivedAmount)}
                      </td>
                      <td className="px-4 py-2.5 text-center">
                        <div className="font-medium text-slate-700 dark:text-slate-200">{b.paymentMethod}</div>
                        <span
                          className={`inline-block mt-0.5 px-1.5 py-0.5 rounded text-[10px] font-semibold ${
                            b.syncCashbook
                              ? 'bg-emerald-50 text-emerald-700 dark:bg-emerald-950/40 dark:text-emerald-300'
                              : 'bg-slate-100 text-slate-500 dark:bg-slate-800'
                          }`}
                        >
                          {b.syncCashbook ? 'Cashbook Synced' : 'No Cashbook Sync'}
                        </span>
                      </td>
                      <td className="px-4 py-2.5 text-right whitespace-nowrap">
                        <div className="inline-flex items-center gap-1.5">
                          <button
                            type="button"
                            onClick={() => setPrintBatch(b)}
                            className="p-1.5 rounded-lg border border-slate-200 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800"
                            title={L('প্রিন্ট ভাউচার', 'Print Voucher', 'प्रिंट वाउचर', 'پرنٹ واؤچر')}
                          >
                            <Printer className="w-3.5 h-3.5" />
                          </button>
                          <button
                            type="button"
                            onClick={() => setReverseTarget(b)}
                            className="p-1.5 rounded-lg border border-red-200 dark:border-red-800 text-red-600 hover:bg-red-50 dark:hover:bg-red-950/30"
                            title={L('রিভার্স / বাতিল', 'Reverse Settlement', 'रद्द करें', 'منسوخ کریں')}
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      </td>
                    </tr>
                  );
                })}
                {courierSettlements.length === 0 && (
                  <tr>
                    <td colSpan={8} className="px-4 py-10 text-center text-slate-500">
                      {L(
                        'এখনো কোনো COD সেটেলমেন্ট ব্যাচ তৈরি করা হয়নি।',
                        'No COD settlement batches recorded yet.',
                        'अभी तक कोई COD सेटलमेंट बैच नहीं है।',
                        'ابھی تک کوئی COD سیٹلمنٹ بیچ نہیں ہے۔'
                      )}
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* NET COLLECTION REPORT */}
      {view === 'report' && (
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden">
          <div className="p-4 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between">
            <h3 className="text-sm font-bold text-slate-900 dark:text-white">
              {L('কুরিয়ার-ভিত্তিক নেট কালেকশন রিপোর্ট', 'Courier-Wise Net Collection Summary', 'कूरियर-वार नेट कलेक्शन रिपोर्ट', 'کوریئر کے لحاظ سے نیٹ کلیکشن رپورٹ')}
            </h3>
            <button
              type="button"
              onClick={handleExportReportCsv}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold rounded-lg border border-slate-200 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800"
            >
              <Download className="w-3.5 h-3.5" />
              Export CSV
            </button>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-xs">
              <thead className="bg-slate-50 dark:bg-slate-950/60 text-slate-500 border-b border-slate-200 dark:border-slate-800">
                <tr>
                  <th className="px-4 py-2.5 text-left font-medium">{L('কুরিয়ার', 'Courier', 'कूरियर', 'کوریئر')}</th>
                  <th className="px-3 py-2.5 text-center font-medium">{L('মোট', 'Total', 'कुल', 'کل')}</th>
                  <th className="px-3 py-2.5 text-right font-medium">{L('পেন্ডিং', 'Pending', 'पेंडिंग', 'زیر التواء')}</th>
                  <th className="px-3 py-2.5 text-right font-medium">{L('ডেলিভার্ড বাকি', 'Unsettled', 'बकाया', 'باقی')}</th>
                  <th className="px-3 py-2.5 text-right font-medium">{L('গ্রস আদায়', 'Gross Collected', 'ग्रॉस वसूली', 'گروس وصولی')}</th>
                  <th className="px-3 py-2.5 text-right font-medium">{L('ডেলিভারি ফি', 'Delivery', 'डिलीवरी', 'ڈلیوری')}</th>
                  <th className="px-3 py-2.5 text-right font-medium">{L('COD ফি', 'COD Fee', 'COD शुल्क', 'COD فیس')}</th>
                  <th className="px-3 py-2.5 text-right font-medium">{L('রিটার্ন চার্জ', 'Return Fee', 'रिटर्न शुल्क', 'واپسی فیس')}</th>
                  <th className="px-4 py-2.5 text-right font-medium">{L('নেট প্রাপ্ত', 'Net Received', 'नेट प्राप्त', 'نیٹ وصول')}</th>
                  <th className="px-3 py-2.5 text-center font-medium">{L('রিটার্ন %', 'Ret %', 'रिटर्न %', 'واپسی %')}</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                {courierBreakdown.map((r) => {
                  const retPct = r.totalParcels > 0 ? (r.returnedCount / r.totalParcels) * 100 : 0;
                  return (
                    <tr key={r.courierName}>
                      <td className="px-4 py-2.5 font-semibold text-slate-900 dark:text-white">{r.courierName}</td>
                      <td className="px-3 py-2.5 text-center font-mono">{r.totalParcels}</td>
                      <td className="px-3 py-2.5 text-right font-mono tabular-nums text-amber-600">{formatBdt(r.pendingAmt)}</td>
                      <td className="px-3 py-2.5 text-right font-mono tabular-nums text-blue-600">{formatBdt(r.deliveredUnsettledAmt)}</td>
                      <td className="px-3 py-2.5 text-right font-mono tabular-nums">{formatBdt(r.grossCollected)}</td>
                      <td className="px-3 py-2.5 text-right font-mono tabular-nums text-red-600">{formatBdt(r.deliveryFees)}</td>
                      <td className="px-3 py-2.5 text-right font-mono tabular-nums text-red-600">{formatBdt(r.codFees)}</td>
                      <td className="px-3 py-2.5 text-right font-mono tabular-nums text-red-600">{formatBdt(r.returnFees + r.otherFees)}</td>
                      <td className="px-4 py-2.5 text-right font-mono tabular-nums font-bold text-emerald-600">{formatBdt(r.netReceived)}</td>
                      <td className="px-3 py-2.5 text-center font-mono">
                        <span className={retPct >= 15 ? 'text-red-600 font-bold' : 'text-slate-600 dark:text-slate-400'}>
                          {retPct.toFixed(1)}%
                        </span>
                      </td>
                    </tr>
                  );
                })}
                {courierBreakdown.length === 0 && (
                  <tr>
                    <td colSpan={10} className="px-4 py-8 text-center text-slate-500">
                      {L('কোনো রিপোর্ট ডেটা নেই।', 'No courier data yet.', 'कोई डेटा नहीं है।', 'کوئی ڈیٹا نہیں ہے۔')}
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* MODAL 1: Update Parcel Tracking / Status */}
      {editSale && (
        <div className="fixed inset-0 z-50 bg-slate-950/60 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl w-full max-w-md shadow-2xl overflow-hidden">
            <div className="flex items-center justify-between px-5 py-3.5 border-b border-slate-200 dark:border-slate-800">
              <h3 className="text-sm font-bold text-slate-900 dark:text-white">
                {L('পার্সেল ট্র্যাকিং আপডেট', 'Update Parcel Tracking', 'पार्सल ट्रैकिंग अपडेट', 'پارسل ٹریکنگ اپ ڈیٹ')} · {editSale.memoNo}
              </h3>
              <button type="button" onClick={() => setEditSale(null)} className="p-1 rounded-lg hover:bg-slate-100 dark:hover:bg-slate-800">
                <X className="w-4 h-4" />
              </button>
            </div>
            <form onSubmit={handleSaveTracking} className="p-5 space-y-3 text-xs">
              <div>
                <label className="block font-medium mb-1">{L('কুরিয়ার নাম', 'Courier Name', 'कूरियर नाम', 'کوریئر نام')}</label>
                <select
                  value={editCourier}
                  onChange={(e) => setEditCourier(e.target.value)}
                  className="w-full px-3 py-2 border border-slate-200 dark:border-slate-700 rounded-lg bg-slate-50 dark:bg-slate-950"
                >
                  {courierOptions.map((c) => (
                    <option key={c} value={c}>{c}</option>
                  ))}
                </select>
                <p className="mt-1 text-[10px] text-slate-500 dark:text-slate-400 leading-snug">
                  {L('যে কুরিয়ারে পার্সেল পাঠানো হয়েছে।', 'Courier carrying this parcel.')}
                </p>
              </div>
              <div>
                <label className="block font-medium mb-1">{L('স্লিপ / ট্র্যাকিং কোড', 'Slip / Tracking Code', 'स्लिप / ट्रैकिंग कोड', 'سلپ / ٹریکنگ کوڈ')}</label>
                <input
                  type="text"
                  value={editSlip}
                  onChange={(e) => setEditSlip(e.target.value)}
                  placeholder="e.g. STF-987654"
                  className="w-full px-3 py-2 font-mono border border-slate-200 dark:border-slate-700 rounded-lg bg-slate-50 dark:bg-slate-950"
                />
                <p className="mt-1 text-[10px] text-slate-500 dark:text-slate-400 leading-snug">
                  {L('ঐচ্ছিক: কুরিয়ারের বুকিং/CN নম্বর।', 'Optional tracking/CN code.')}
                </p>
              </div>
              <div>
                <label className="block font-medium mb-1">{L('ডেলিভারি স্ট্যাটাস', 'Delivery Status', 'डिलीवरी स्थिति', 'ڈلیوری اسٹیٹس')}</label>
                <select
                  value={editStatus}
                  onChange={(e) =>
                    setEditStatus(e.target.value as Exclude<CodStatus, 'received' | 'partial_received'>)
                  }
                  className="w-full px-3 py-2 border border-slate-200 dark:border-slate-700 rounded-lg bg-slate-50 dark:bg-slate-950"
                >
                  <option value="pending">{L('পেন্ডিং (বুকড)', 'Pending (Booked)', 'पेंडिंग', 'زیر التواء')}</option>
                  <option value="in_transit">{L('পথে আছে (In Transit)', 'In Transit', 'रास्ते में', 'راستے میں')}</option>
                  <option value="delivered">{L('ডেলিভার্ড (টাকা বাকি)', 'Delivered (Awaiting Payout)', 'डिलीवर्ड (भुगतान बाकी)', 'ڈلیورڈ (ادائیگی باقی)')}</option>
                  <option value="returned">{L('রিটার্ন (Returned)', 'Returned', 'रिटर्न', 'واپسی')}</option>
                  <option value="cancelled">{L('বাতিল (Cancelled)', 'Cancelled', 'रद्द', 'منسوخ')}</option>
                </select>
                <p className="mt-1 text-[10px] text-slate-500 dark:text-slate-400 leading-snug">
                  {L('পার্সেলটি এখন কোন অবস্থায় আছে বাছুন।', 'Current parcel delivery state.')}
                </p>
              </div>
              <div>
                <label className="block font-medium mb-1">{L('নোট', 'Notes', 'नोट', 'نوٹ')}</label>
                <textarea
                  rows={2}
                  value={editNotes}
                  onChange={(e) => setEditNotes(e.target.value)}
                  maxLength={250}
                  className="w-full px-3 py-2 border border-slate-200 dark:border-slate-700 rounded-lg bg-slate-50 dark:bg-slate-950"
                />
                <p className="mt-1 text-[10px] text-slate-500 dark:text-slate-400 leading-snug">
                  {L('ঐচ্ছিক: ডেলিভারি সংক্রান্ত ছোট মন্তব্য।', 'Optional parcel note.')}
                </p>
              </div>
              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setEditSale(null)}
                  className="px-4 py-2 rounded-lg border border-slate-200 dark:border-slate-700 font-medium"
                >
                  {L('বাতিল', 'Cancel', 'रद्द करें', 'منسوخ')}
                </button>
                <button
                  type="submit"
                  disabled={editSaving}
                  className="px-4 py-2 rounded-lg bg-blue-600 text-white font-semibold hover:bg-blue-700 disabled:opacity-50"
                >
                  {editSaving ? L('সেভ হচ্ছে...', 'Saving...', 'सेव...', 'محفوظ...') : L('আপডেট করুন', 'Save Update', 'अपडेट करें', 'محفوظ کریں')}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* MODAL 2: Atomic COD Settlement Wizard */}
      {settleOpen && isAdminView && (
        <div className="fixed inset-0 z-50 bg-slate-950/60 backdrop-blur-xs flex items-center justify-center p-3">
          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl w-full max-w-5xl max-h-[92vh] flex flex-col shadow-2xl overflow-hidden">
            <div className="flex items-center justify-between px-5 py-3.5 border-b border-slate-200 dark:border-slate-800">
              <div>
                <h3 className="text-sm font-bold text-slate-900 dark:text-white">
                  {L(
                    `কুরিয়ার COD সেটেলমেন্ট উইজার্ড (${settleLines.length}টি পার্সেল)`,
                    `Courier COD Settlement Wizard (${settleLines.length} parcel(s))`,
                    `कूरियर COD सेटलमेंट (${settleLines.length} पार्सल)`,
                    `کوریئر COD سیٹلمنٹ (${settleLines.length} پارسلز)`
                  )}
                </h3>
                <p className="text-[11px] text-slate-500">
                  {L(
                    'ডেলিভারি/COD/রিটার্ন চার্জ বাদ দিয়ে নেট টাকা ক্যাশবুকে ও ডিলার লেজারে অটো-সিঙ্ক হবে।',
                    'Deduct delivery/COD/return fees and sync net payout atomically to Cashbook & dealer ledgers.',
                    'शुल्क घटाकर नेट राशि कैशबुक व डीलर खाते में सिंक होगी।',
                    'فیس کاٹ کر نیٹ رقم کیش بک اور ڈیلر کھاتے میں خودکار سنک ہوگی۔'
                  )}
                </p>
              </div>
              <button type="button" onClick={() => setSettleOpen(false)} className="p-1.5 rounded-lg hover:bg-slate-100 dark:hover:bg-slate-800">
                <X className="w-4 h-4" />
              </button>
            </div>

            <form onSubmit={handleConfirmSettlement} className="flex-1 overflow-y-auto p-4 space-y-4 text-xs">
              {/* Batch Header */}
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                <div>
                  <label className="block font-medium mb-1">{L('কুরিয়ার', 'Courier', 'कूरियर', 'کوریئر')}</label>
                  <select
                    value={settleCourier}
                    onChange={(e) => setSettleCourier(e.target.value)}
                    className="w-full px-2.5 py-2 border border-slate-200 dark:border-slate-700 rounded-lg bg-slate-50 dark:bg-slate-950"
                  >
                    {courierOptions.map((c) => (
                      <option key={c} value={c}>{c}</option>
                    ))}
                  </select>
                  <p className="mt-1 text-[10px] text-slate-500 dark:text-slate-400 leading-snug">
                    {L('যে কুরিয়ার টাকা পাঠাচ্ছে।', 'Paying courier.')}
                  </p>
                </div>
                <div>
                  <label className="block font-medium mb-1">{L('সেটেলমেন্ট তারিখ', 'Settlement Date', 'तारीख', 'تاریخ')}</label>
                  <input
                    type="date"
                    required
                    value={settleDate}
                    onChange={(e) => setSettleDate(e.target.value)}
                    className="w-full px-2.5 py-2 border border-slate-200 dark:border-slate-700 rounded-lg bg-slate-50 dark:bg-slate-950"
                  />
                  <p className="mt-1 text-[10px] text-slate-500 dark:text-slate-400 leading-snug">
                    {L('টাকা জমার তারিখ।', 'Payout date.')}
                  </p>
                </div>
                <div>
                  <label className="block font-medium mb-1">{L('টাকা পাওয়ার মাধ্যম', 'Payout Wallet', 'भुगतान माध्यम', 'وصولی کا طریقہ')}</label>
                  <select
                    value={settleMethod}
                    onChange={(e) => setSettleMethod(e.target.value as LedgerPaymentMethod)}
                    className="w-full px-2.5 py-2 border border-slate-200 dark:border-slate-700 rounded-lg bg-slate-50 dark:bg-slate-950"
                  >
                    {PAYOUT_METHODS.map((m) => (
                      <option key={m} value={m}>{m}</option>
                    ))}
                  </select>
                  <p className="mt-1 text-[10px] text-slate-500 dark:text-slate-400 leading-snug">
                    {L('যেখানে টাকা ঢুকেছে।', 'Account receiving payout.')}
                  </p>
                </div>
                <div>
                  <label className="block font-medium mb-1">{L('ব্যাংক / TrxID রেফারেন্স', 'Bank / TrxID Ref', 'रेफरेंस', 'حوالہ / TrxID')}</label>
                  <input
                    type="text"
                    value={settleRef}
                    onChange={(e) => setSettleRef(e.target.value)}
                    placeholder="e.g. TXN-882910"
                    className="w-full px-2.5 py-2 font-mono border border-slate-200 dark:border-slate-700 rounded-lg bg-slate-50 dark:bg-slate-950"
                  />
                  <p className="mt-1 text-[10px] text-slate-500 dark:text-slate-400 leading-snug">
                    {L('ঐচ্ছিক: ব্যাংক/মোবাইল রেফ।', 'Optional TrxID/ref.')}
                  </p>
                </div>
              </div>

              {/* Bulk Quick Fee Tools */}
              <div className="flex flex-wrap items-center gap-3 p-3 rounded-xl bg-slate-50 dark:bg-slate-950/60 border border-slate-200 dark:border-slate-800">
                <div className="flex items-center gap-1.5">
                  <span className="text-slate-500">{L('সবার ডেলিভারি চার্জ:', 'Delivery fee each:', 'डिलीवरी शुल्क:', 'ڈلیوری فیس:')}</span>
                  <input
                    type="number"
                    min={0}
                    value={bulkDelFee}
                    onChange={(e) => setBulkDelFee(Math.max(0, Number(e.target.value) || 0))}
                    className="w-20 px-2 py-1 font-mono border border-slate-200 dark:border-slate-700 rounded bg-white dark:bg-slate-900"
                  />
                  <button
                    type="button"
                    onClick={() =>
                      setSettleLines((prev) =>
                        prev.map((l) => ({
                          ...l,
                          deliveryCharge: l.targetStatus === 'returned' ? 0 : bulkDelFee,
                        }))
                      )
                    }
                    className="px-2 py-1 rounded bg-slate-200 dark:bg-slate-800 hover:bg-slate-300 font-semibold"
                  >
                    {L('প্রয়োগ', 'Apply', 'लागू', 'لاگو')}
                  </button>
                </div>
                <div className="flex items-center gap-1.5">
                  <span className="text-slate-500">COD %:</span>
                  <input
                    type="number"
                    min={0}
                    max={20}
                    step="0.1"
                    value={bulkCodPct}
                    onChange={(e) => setBulkCodPct(Math.max(0, Number(e.target.value) || 0))}
                    className="w-16 px-2 py-1 font-mono border border-slate-200 dark:border-slate-700 rounded bg-white dark:bg-slate-900"
                  />
                  <button
                    type="button"
                    onClick={() =>
                      setSettleLines((prev) =>
                        prev.map((l) => ({
                          ...l,
                          codFee:
                            l.targetStatus === 'returned'
                              ? 0
                              : Math.round(l.grossReceived * (bulkCodPct / 100)),
                        }))
                      )
                    }
                    className="px-2 py-1 rounded bg-slate-200 dark:bg-slate-800 hover:bg-slate-300 font-semibold"
                  >
                    {L('অটো হিসাব', 'Auto Calc', 'ऑटो गणना', 'خودکار حساب')}
                  </button>
                </div>
                <div className="flex flex-wrap items-center gap-4 ml-auto">
                  <label className="inline-flex items-center gap-1.5 cursor-pointer font-medium">
                    <input
                      type="checkbox"
                      checked={settleReduceDue}
                      onChange={(e) => setSettleReduceDue(e.target.checked)}
                      className="rounded border-slate-300"
                    />
                    {L('ডিলার বকেয়া কমাও', 'Reduce Dealer Due', 'डीलर बकाया घटाएँ', 'ڈیلر بقایا کم کریں')}
                  </label>
                  <label className="inline-flex items-center gap-1.5 cursor-pointer font-medium">
                    <input
                      type="checkbox"
                      checked={settleSyncCashbook}
                      onChange={(e) => setSettleSyncCashbook(e.target.checked)}
                      className="rounded border-slate-300"
                    />
                    {L('ক্যাশবুকে অটো-সিঙ্ক', 'Sync Cashbook', 'कैशबुक सिंक', 'کیش بک سنک')}
                  </label>
                </div>
              </div>

              {/* Lines Table */}
              <div className="overflow-x-auto border border-slate-200 dark:border-slate-800 rounded-xl">
                <table className="w-full text-[11px]">
                  <thead className="bg-slate-50 dark:bg-slate-950/60 text-slate-500 border-b border-slate-200 dark:border-slate-800">
                    <tr>
                      <th className="px-2.5 py-2 text-left">{L('মেমো / কাস্টমার', 'Memo / Customer', 'मेमो / ग्राहक', 'میمو / گاہک')}</th>
                      <th className="px-2 py-2 text-left">{L('স্ট্যাটাস', 'Status', 'स्थिति', 'اسٹیٹس')}</th>
                      <th className="px-2 py-2 text-right">{L('গ্রস আদায়', 'Gross COD', 'ग्रॉस', 'گروس')} ({curSym})</th>
                      <th className="px-2 py-2 text-right">{L('ডেলিভারি', 'Delivery', 'डिलीवरी', 'ڈلیوری')}</th>
                      <th className="px-2 py-2 text-right">{L('COD ফি', 'COD Fee', 'COD शुल्क', 'COD فیس')}</th>
                      <th className="px-2 py-2 text-right">{L('রিটার্ন', 'Return', 'रिटर्न', 'واپسی')}</th>
                      <th className="px-2 py-2 text-right">{L('অন্যান্য', 'Other', 'अन्य', 'دیگر')}</th>
                      <th className="px-2.5 py-2 text-right">{L('নেট', 'Net', 'नेट', 'نیٹ')}</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                    {settleLines.map((l, idx) => {
                      const lineNet = Math.max(
                        0,
                        l.grossReceived - l.deliveryCharge - l.codFee - l.returnCharge - l.otherCharge
                      );
                      const patchLine = (patch: Partial<SettlementDraftLine>) =>
                        setSettleLines((prev) =>
                          prev.map((row, i) => (i === idx ? { ...row, ...patch } : row))
                        );
                      return (
                        <tr key={l.sale.id}>
                          <td className="px-2.5 py-2">
                            <div className="font-mono font-bold text-slate-900 dark:text-white">{l.sale.memoNo}</div>
                            <div className="text-[10px] text-slate-500 truncate max-w-[150px]">
                              {l.sale.customerShop || l.sale.customerName}
                              {l.sale.dueAmount > 0 && ` · Due ${formatBdt(l.sale.dueAmount)}`}
                            </div>
                          </td>
                          <td className="px-2 py-2">
                            <select
                              value={l.targetStatus}
                              onChange={(e) => {
                                const st = e.target.value as SettlementDraftLine['targetStatus'];
                                patchLine({
                                  targetStatus: st,
                                  grossReceived: st === 'returned' ? 0 : l.grossReceived,
                                });
                              }}
                              className="px-1.5 py-1 border border-slate-200 dark:border-slate-700 rounded bg-white dark:bg-slate-950"
                            >
                              <option value="received">Received</option>
                              <option value="partial_received">Partial</option>
                              <option value="returned">Returned</option>
                            </select>
                          </td>
                          <td className="px-2 py-2 text-right">
                            <input
                              type="number"
                              min={0}
                              step="0.01"
                              value={l.grossReceived}
                              onChange={(e) => patchLine({ grossReceived: Math.max(0, Number(e.target.value) || 0) })}
                              className="w-22 px-1.5 py-1 text-right font-mono border border-slate-200 dark:border-slate-700 rounded bg-white dark:bg-slate-950"
                            />
                          </td>
                          <td className="px-2 py-2 text-right">
                            <input
                              type="number"
                              min={0}
                              step="0.01"
                              value={l.deliveryCharge}
                              onChange={(e) => patchLine({ deliveryCharge: Math.max(0, Number(e.target.value) || 0) })}
                              className="w-16 px-1.5 py-1 text-right font-mono border border-slate-200 dark:border-slate-700 rounded bg-white dark:bg-slate-950"
                            />
                          </td>
                          <td className="px-2 py-2 text-right">
                            <input
                              type="number"
                              min={0}
                              step="0.01"
                              value={l.codFee}
                              onChange={(e) => patchLine({ codFee: Math.max(0, Number(e.target.value) || 0) })}
                              className="w-16 px-1.5 py-1 text-right font-mono border border-slate-200 dark:border-slate-700 rounded bg-white dark:bg-slate-950"
                            />
                          </td>
                          <td className="px-2 py-2 text-right">
                            <input
                              type="number"
                              min={0}
                              step="0.01"
                              value={l.returnCharge}
                              onChange={(e) => patchLine({ returnCharge: Math.max(0, Number(e.target.value) || 0) })}
                              className="w-16 px-1.5 py-1 text-right font-mono border border-slate-200 dark:border-slate-700 rounded bg-white dark:bg-slate-950"
                            />
                          </td>
                          <td className="px-2 py-2 text-right">
                            <input
                              type="number"
                              min={0}
                              step="0.01"
                              value={l.otherCharge}
                              onChange={(e) => patchLine({ otherCharge: Math.max(0, Number(e.target.value) || 0) })}
                              className="w-16 px-1.5 py-1 text-right font-mono border border-slate-200 dark:border-slate-700 rounded bg-white dark:bg-slate-950"
                            />
                          </td>
                          <td className="px-2.5 py-2 text-right font-mono font-bold text-emerald-600">
                            {formatBdt(lineNet)}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>

              <div>
                <label className="block font-medium mb-1">{L('নোট (ঐচ্ছিক)', 'Notes (Optional)', 'नोट', 'نوٹ')}</label>
                <input
                  type="text"
                  maxLength={250}
                  value={settleNotes}
                  onChange={(e) => setSettleNotes(e.target.value)}
                  className="w-full px-3 py-2 border border-slate-200 dark:border-slate-700 rounded-lg bg-slate-50 dark:bg-slate-950"
                />
              </div>

              {/* Live Accounting Preview */}
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5 p-3.5 rounded-xl bg-emerald-50/70 dark:bg-emerald-950/30 border border-emerald-200 dark:border-emerald-800">
                <div>
                  <div className="text-[11px] text-slate-600 dark:text-slate-400">{L('মোট গ্রস COD', 'Total Gross COD', 'कुल ग्रॉस', 'کل گروس')}</div>
                  <div className="font-mono font-bold text-sm text-slate-900 dark:text-white">{formatBdt(settleSummary.gross)}</div>
                </div>
                <div>
                  <div className="text-[11px] text-slate-600 dark:text-slate-400">{L('মোট চার্জ কর্তন', 'Total Fees Deducted', 'कुल कटौती', 'کل کٹوتی')}</div>
                  <div className="font-mono font-bold text-sm text-red-600">-{formatBdt(settleSummary.totalFees)}</div>
                </div>
                <div>
                  <div className="text-[11px] text-slate-600 dark:text-slate-400">{L('ব্যাংক / ওয়ালেটে নেট জমা', 'Net Payout to Wallet', 'नेट जमा', 'نیٹ جمع')}</div>
                  <div className="font-mono font-bold text-sm text-emerald-700 dark:text-emerald-300">{formatBdt(settleSummary.net)}</div>
                </div>
                <div>
                  <div className="text-[11px] text-slate-600 dark:text-slate-400">{L('ডিলার বকেয়া সমন্বয়', 'Dealer Due Reduced', 'डीलर बकाया कम', 'ڈیلر بقایا کم')}</div>
                  <div className="font-mono font-bold text-sm text-blue-700 dark:text-blue-300">{formatBdt(settleSummary.dueReducible)}</div>
                </div>
              </div>

              <div className="flex justify-end gap-2 pt-1">
                <button
                  type="button"
                  onClick={() => setSettleOpen(false)}
                  className="px-4 py-2 rounded-lg border border-slate-200 dark:border-slate-700 font-medium"
                >
                  {L('বাতিল', 'Cancel', 'रद्द', 'منسوخ')}
                </button>
                <button
                  type="submit"
                  disabled={settleSaving}
                  className="inline-flex items-center gap-1.5 px-5 py-2 rounded-lg bg-emerald-600 text-white font-bold hover:bg-emerald-700 disabled:opacity-50"
                >
                  <CheckCircle2 className="w-4 h-4" />
                  {settleSaving
                    ? L('সেটেল হচ্ছে...', 'Settling...', 'सेटल हो रहा है...', 'سیٹل ہو رہا ہے...')
                    : L('সেটেলমেন্ট কনফার্ম করুন', 'Confirm Settlement', 'सेटलमेंट कन्फर्म करें', 'سیٹلمنٹ کی تصدیق کریں')}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* MODAL 3: Smart CSV Statement Matcher */}
      {csvOpen && isAdminView && (
        <div className="fixed inset-0 z-50 bg-slate-950/60 backdrop-blur-xs flex items-center justify-center p-3">
          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl w-full max-w-5xl max-h-[92vh] flex flex-col shadow-2xl overflow-hidden">
            <div className="flex items-center justify-between px-5 py-3.5 border-b border-slate-200 dark:border-slate-800">
              <div className="flex items-center gap-2">
                <FileSpreadsheet className="w-5 h-5 text-emerald-600" />
                <div>
                  <h3 className="text-sm font-bold text-slate-900 dark:text-white">
                    {L('কুরিয়ার CSV স্টেটমেন্ট অটো-ম্যাচার', 'Courier CSV Statement Auto-Matcher', 'कूरियर CSV ऑटो-मैचर', 'کوریئر CSV آٹو میچر')}
                  </h3>
                  <p className="text-[11px] text-slate-500">
                    {csvBodyRows.length} rows · {matchedSelectedCount} matched & ready
                  </p>
                </div>
              </div>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={handleDownloadSampleCsv}
                  className="px-2.5 py-1 text-[11px] font-semibold rounded-lg border border-slate-200 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800"
                >
                  Sample CSV
                </button>
                <button type="button" onClick={() => setCsvOpen(false)} className="p-1.5 rounded-lg hover:bg-slate-100 dark:hover:bg-slate-800">
                  <X className="w-4 h-4" />
                </button>
              </div>
            </div>

            <div className="flex-1 overflow-y-auto p-4 space-y-3 text-xs">
              {/* Column Mapper */}
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 p-3 rounded-xl bg-slate-50 dark:bg-slate-950/60 border border-slate-200 dark:border-slate-800">
                {[
                  { label: 'Tracking / Slip', val: colSlip, set: setColSlip },
                  { label: 'Invoice / Memo', val: colMemo, set: setColMemo },
                  { label: 'Customer Phone', val: colPhone, set: setColPhone },
                  { label: 'Status', val: colStatus, set: setColStatus },
                  { label: 'COD Collected', val: colCod, set: setColCod },
                  { label: 'Delivery Fee', val: colDelivery, set: setColDelivery },
                  { label: 'COD Charge', val: colFee, set: setColFee },
                  { label: 'Return Charge', val: colReturn, set: setColReturn },
                ].map((m) => (
                  <div key={m.label}>
                    <label className="block text-[10px] text-slate-500 mb-0.5">{m.label}</label>
                    <select
                      value={m.val}
                      onChange={(e) => m.set(Number(e.target.value))}
                      className="w-full px-2 py-1 text-[11px] border border-slate-200 dark:border-slate-700 rounded bg-white dark:bg-slate-900"
                    >
                      <option value={-1}>— Skip —</option>
                      {csvHeaders.map((h, i) => (
                        <option key={`${m.label}-${i}`} value={i}>{h}</option>
                      ))}
                    </select>
                  </div>
                ))}
              </div>

              <div className="overflow-x-auto border border-slate-200 dark:border-slate-800 rounded-xl max-h-80">
                <table className="w-full text-[11px]">
                  <thead className="bg-slate-50 dark:bg-slate-950/60 text-slate-500 sticky top-0 border-b border-slate-200 dark:border-slate-800">
                    <tr>
                      <th className="px-2 py-2 w-8" />
                      <th className="px-2.5 py-2 text-left">CSV Ref / Phone</th>
                      <th className="px-2.5 py-2 text-left">Matched Memo</th>
                      <th className="px-2.5 py-2 text-center">Status</th>
                      <th className="px-2.5 py-2 text-right">COD</th>
                      <th className="px-2.5 py-2 text-right">Fees</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                    {csvMatches.map((m) => {
                      const alreadySettled = Boolean(m.sale && SETTLED_STATUSES.includes(effectiveCodStatus(m.sale)));
                      const totalFee = m.deliveryCharge + m.codFee + m.returnCharge;
                      return (
                        <tr key={m.rowIndex} className={!m.sale ? 'opacity-50' : alreadySettled ? 'opacity-60' : ''}>
                          <td className="px-2 py-1.5">
                            <input
                              type="checkbox"
                              disabled={!m.sale || alreadySettled}
                              checked={m.selected}
                              onChange={() =>
                                setCsvDeselectedRows((prev) => ({
                                  ...prev,
                                  [m.rowIndex]: m.selected,
                                }))
                              }
                              className="rounded border-slate-300"
                            />
                          </td>
                          <td className="px-2.5 py-1.5 font-mono">
                            {m.rawSlip || m.rawMemo || m.rawPhone || '—'}
                          </td>
                          <td className="px-2.5 py-1.5">
                            {m.sale ? (
                              <span className="font-mono font-bold text-emerald-700 dark:text-emerald-400">
                                {m.sale.memoNo} ({m.matchBy})
                                {alreadySettled && ' · Already Settled'}
                              </span>
                            ) : (
                              <span className="text-red-500">Unmatched</span>
                            )}
                          </td>
                          <td className="px-2.5 py-1.5 text-center">{statusBadge(m.mappedStatus)}</td>
                          <td className="px-2.5 py-1.5 text-right font-mono">{formatBdt(m.grossReceived)}</td>
                          <td className="px-2.5 py-1.5 text-right font-mono text-red-600">{totalFee > 0 ? formatBdt(totalFee) : '—'}</td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>

              <div className="flex flex-wrap justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setCsvOpen(false)}
                  className="px-4 py-2 rounded-lg border border-slate-200 dark:border-slate-700 font-medium"
                >
                  {L('বন্ধ করুন', 'Close', 'बंद करें', 'بند کریں')}
                </button>
                <button
                  type="button"
                  disabled={csvApplying || matchedSelectedCount === 0}
                  onClick={handleApplyCsvStatusOnly}
                  className="px-4 py-2 rounded-lg bg-blue-600 text-white font-semibold hover:bg-blue-700 disabled:opacity-45"
                >
                  {L(
                    `শুধু স্ট্যাটাস আপডেট (${matchedSelectedCount})`,
                    `Update Statuses Only (${matchedSelectedCount})`,
                    `केवल स्थिति अपडेट (${matchedSelectedCount})`,
                    `صرف اسٹیٹس اپ ڈیٹ (${matchedSelectedCount})`
                  )}
                </button>
                <button
                  type="button"
                  disabled={matchedSelectedCount === 0}
                  onClick={handleOpenCsvInSettlement}
                  className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-emerald-600 text-white font-bold hover:bg-emerald-700 disabled:opacity-45"
                >
                  <Wallet className="w-3.5 h-3.5" />
                  {L(
                    `সেটেলমেন্ট উইজার্ডে নিন (${matchedSelectedCount})`,
                    `Proceed to Settlement (${matchedSelectedCount})`,
                    `सेटलमेंट में जाएँ (${matchedSelectedCount})`,
                    `سیٹلمنٹ پر جائیں (${matchedSelectedCount})`
                  )}
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* MODAL 4: Printable Settlement Voucher */}
      {printBatch && (
        <div className="fixed inset-0 z-50 bg-slate-950/70 flex items-center justify-center p-4">
          <div className="bg-white text-slate-900 rounded-2xl w-full max-w-2xl max-h-[90vh] overflow-y-auto shadow-2xl p-6 space-y-4">
            <div className="flex items-start justify-between border-b border-slate-200 pb-3 print:hidden">
              <div className="text-sm font-bold">Courier COD Settlement Voucher</div>
              <div className="flex gap-2">
                <button
                  type="button"
                  onClick={() => window.print()}
                  className="inline-flex items-center gap-1 px-3 py-1.5 text-xs font-semibold rounded-lg bg-blue-600 text-white"
                >
                  <Printer className="w-3.5 h-3.5" />
                  Print
                </button>
                <button type="button" onClick={() => setPrintBatch(null)} className="p-1.5 rounded-lg border border-slate-200">
                  <X className="w-4 h-4" />
                </button>
              </div>
            </div>

            <div className="flex items-start justify-between">
              <div>
                <h2 className="text-lg font-bold">{printBatch.courierName} — COD Settlement</h2>
                <p className="text-xs text-slate-500 font-mono">Batch: {printBatch.batchNo} · Date: {printBatch.settlementDate}</p>
                {printBatch.referenceNo && (
                  <p className="text-xs text-slate-500 font-mono">Ref / TrxID: {printBatch.referenceNo}</p>
                )}
              </div>
              <div className="text-right text-xs">
                <div className="text-slate-500">Wallet: <b>{printBatch.paymentMethod}</b></div>
                <div className="text-slate-500">Parcels: <b>{printBatch.parcelCount}</b></div>
              </div>
            </div>

            <table className="w-full text-xs border border-slate-200">
              <thead className="bg-slate-50">
                <tr>
                  <th className="px-2.5 py-2 text-left border-b border-slate-200">Memo</th>
                  <th className="px-2.5 py-2 text-left border-b border-slate-200">Customer</th>
                  <th className="px-2.5 py-2 text-right border-b border-slate-200">Gross</th>
                  <th className="px-2.5 py-2 text-right border-b border-slate-200">Fees</th>
                  <th className="px-2.5 py-2 text-right border-b border-slate-200">Net</th>
                </tr>
              </thead>
              <tbody>
                {printBatchSales.map((s) => {
                  const fees =
                    (s.codDeliveryCharge || 0) +
                    (s.codFeeCharge || 0) +
                    (s.codReturnCharge || 0) +
                    (s.codOtherCharge || 0);
                  return (
                    <tr key={s.id} className="border-b border-slate-100">
                      <td className="px-2.5 py-1.5 font-mono">{s.memoNo}</td>
                      <td className="px-2.5 py-1.5">{s.customerShop || s.customerName}</td>
                      <td className="px-2.5 py-1.5 text-right font-mono">{formatBdt(s.codGrossReceived || 0)}</td>
                      <td className="px-2.5 py-1.5 text-right font-mono text-red-600">{formatBdt(fees)}</td>
                      <td className="px-2.5 py-1.5 text-right font-mono font-bold">{formatBdt(s.codNetReceived || 0)}</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>

            <div className="grid grid-cols-2 gap-3 text-xs pt-2 border-t border-slate-200">
              <div className="space-y-1">
                <div>Delivery Charges: <b className="font-mono">{formatBdt(printBatch.deliveryChargeDeducted)}</b></div>
                <div>COD Fees: <b className="font-mono">{formatBdt(printBatch.codChargeDeducted)}</b></div>
                <div>Return / Other: <b className="font-mono">{formatBdt(printBatch.returnChargeDeducted + printBatch.otherDeduction)}</b></div>
              </div>
              <div className="text-right space-y-1">
                <div>Gross COD: <b className="font-mono">{formatBdt(printBatch.grossCodAmount)}</b></div>
                <div>Total Deductions: <b className="font-mono text-red-600">-{formatBdt(printBatch.deliveryChargeDeducted + printBatch.codChargeDeducted + printBatch.returnChargeDeducted + printBatch.otherDeduction)}</b></div>
                <div className="text-base">Net Deposited: <b className="font-mono text-emerald-700">{formatBdt(printBatch.netReceivedAmount)}</b></div>
              </div>
            </div>

            <div className="grid grid-cols-2 gap-8 pt-10 text-center text-xs text-slate-500">
              <div className="border-t border-slate-300 pt-1">Courier / Representative</div>
              <div className="border-t border-slate-300 pt-1">Authorized Signature ({printBatch.createdByName || 'Admin'})</div>
            </div>
          </div>
        </div>
      )}

      {/* MODAL 5: Reverse Confirmation */}
      {reverseTarget && (
        <div className="fixed inset-0 z-50 bg-slate-950/60 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl w-full max-w-md p-5 space-y-4 shadow-2xl">
            <div className="flex items-start gap-3">
              <div className="p-2 rounded-xl bg-red-50 dark:bg-red-950/40 text-red-600">
                <RotateCcw className="w-5 h-5" />
              </div>
              <div>
                <h3 className="text-sm font-bold text-slate-900 dark:text-white">
                  {L('সেটেলমেন্ট ব্যাচ বাতিল করবেন?', 'Reverse Settlement Batch?', 'सेटलमेंट बैच रद्द करें?', 'سیٹلمنٹ بیچ منسوخ کریں؟')}
                </h3>
                <p className="text-xs text-slate-500 mt-1">
                  {L(
                    `ব্যাচ ${reverseTarget.batchNo} (${reverseTarget.parcelCount}টি পার্সেল, নেট ${formatBdt(reverseTarget.netReceivedAmount)}) রিভার্স করলে ক্যাশবুক এন্ট্রি মুছে যাবে, ডিলার বকেয়া ফেরত যাবে ও পার্সেলগুলো আবার "ডেলিভার্ড (টাকা বাকি)" হবে।`,
                    `Reversing ${reverseTarget.batchNo} (${reverseTarget.parcelCount} parcel(s), net ${formatBdt(reverseTarget.netReceivedAmount)}) will delete linked Cashbook entries, restore dealer dues, and mark parcels back as Delivered (Unpaid).`,
                    `बैच ${reverseTarget.batchNo} रद्द करने पर कैशबुक प्रविष्टियाँ हट जाएँगी और डीलर बकाया बहाल हो जाएगा।`,
                    `بیچ ${reverseTarget.batchNo} منسوخ کرنے پر کیش بک انٹریز ختم ہوں گی اور ڈیلر بقایا بحال ہو جائے گا۔`
                  )}
                </p>
              </div>
            </div>
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setReverseTarget(null)}
                className="px-4 py-2 text-xs rounded-lg border border-slate-200 dark:border-slate-700 font-medium"
              >
                {L('না, রাখুন', 'Cancel', 'रद्द करें', 'نہیں')}
              </button>
              <button
                type="button"
                disabled={reversing}
                onClick={handleReverseBatch}
                className="px-4 py-2 text-xs rounded-lg bg-red-600 text-white font-semibold hover:bg-red-700 disabled:opacity-50"
              >
                {reversing ? L('রিভার্স হচ্ছে...', 'Reversing...', 'रद्द हो रहा है...', 'منسوخ ہو رہا ہے...') : L('হ্যাঁ, রিভার্স করুন', 'Yes, Reverse', 'हाँ, रद्द करें', 'جی، منسوخ کریں')}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
