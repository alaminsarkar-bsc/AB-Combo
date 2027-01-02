import type {
  InstallmentCalcMode,
  InstallmentFrequency,
  InstallmentRow,
  LangCode,
  LedgerPaymentMethod,
  SaleInstallmentPlan,
  SaleMemo,
} from '../types';
import { formatBdt } from './format';

const ALLOWED_METHODS: LedgerPaymentMethod[] = [
  'Cash',
  'bKash',
  'Nagad',
  'Rocket',
  'UPI',
  'JazzCash',
  'Easypaisa',
  'Bank Transfer',
  'Courier Condition',
];

const ALLOWED_CALC_MODES: InstallmentCalcMode[] = ['zero', 'flat', 'reducing', 'fixed_fee'];

export function getTodayIsoLocal(): string {
  const now = new Date();
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, '0');
  const d = String(now.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export function parseIsoLocal(iso: string): Date {
  const parts = iso.split('-').map(Number);
  if (parts.length === 3 && parts.every((n) => Number.isFinite(n))) {
    return new Date(parts[0], parts[1] - 1, parts[2]);
  }
  const now = new Date();
  return new Date(now.getFullYear(), now.getMonth(), now.getDate());
}

export function diffDaysIso(fromIso: string, toIso: string): number {
  const a = parseIsoLocal(fromIso).getTime();
  const b = parseIsoLocal(toIso).getTime();
  return Math.floor((b - a) / 86400000);
}

export function getRowDaysOverdue(
  dueDate: string,
  todayIso = getTodayIsoLocal(),
  graceDays = 0
): number {
  const raw = diffDaysIso(dueDate, todayIso);
  if (raw <= Math.max(0, Math.round(graceDays))) return 0;
  return raw;
}

export function addDaysIso(baseIso: string, days: number): string {
  const dt = parseIsoLocal(baseIso);
  dt.setDate(dt.getDate() + days);
  const y = dt.getFullYear();
  const m = String(dt.getMonth() + 1).padStart(2, '0');
  const d = String(dt.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export function addMonthsIso(baseIso: string, months: number): string {
  const dt0 = parseIsoLocal(baseIso);
  const y0 = dt0.getFullYear();
  const m0 = dt0.getMonth();
  const d0 = dt0.getDate();
  const targetMonth = new Date(y0, m0 + months, 1);
  const lastDay = new Date(targetMonth.getFullYear(), targetMonth.getMonth() + 1, 0).getDate();
  const day = Math.min(d0, lastDay);
  const y = targetMonth.getFullYear();
  const m = String(targetMonth.getMonth() + 1).padStart(2, '0');
  const d = String(day).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export function getDefaultStartDate(frequency: InstallmentFrequency): string {
  const today = getTodayIsoLocal();
  if (frequency === 'weekly') return addDaysIso(today, 7);
  if (frequency === 'biweekly') return addDaysIso(today, 14);
  return addMonthsIso(today, 1);
}

/**
 * Computes total installment service/interest charge using Bangladesh showroom
 * and international banking standards:
 *  - zero: 0% payment terms
 *  - flat: flat percentage on financed principal
 *  - fixed_fee: flat fixed fee amount (e.g. processing fee)
 *  - reducing: standard banking reducing-balance EMI formula (APR)
 */
export function computeInstallmentCharge(params: {
  principalDue: number;
  calcMode: InstallmentCalcMode;
  ratePct: number;
  fixedFeeAmount: number;
  count: number;
  frequency: InstallmentFrequency;
}): { serviceChargeAmount: number; totalPayableDue: number; periodicEmi: number } {
  const principal = Math.max(0, Number(params.principalDue) || 0);
  const count = Math.min(36, Math.max(1, Math.round(params.count) || 1));
  const rate = Math.min(100, Math.max(0, Number(params.ratePct) || 0));
  const fixedFee = Math.max(0, Number(params.fixedFeeAmount) || 0);

  if (principal <= 0) {
    return { serviceChargeAmount: 0, totalPayableDue: 0, periodicEmi: 0 };
  }

  let charge = 0;
  if (params.calcMode === 'flat') {
    charge = Math.round((principal * rate) / 100);
  } else if (params.calcMode === 'fixed_fee') {
    charge = Math.round(fixedFee);
  } else if (params.calcMode === 'reducing' && rate > 0) {
    const periodsPerYear =
      params.frequency === 'weekly' ? 52 : params.frequency === 'biweekly' ? 26 : 12;
    const r = rate / 100 / periodsPerYear;
    const pow = Math.pow(1 + r, count);
    const emi = (principal * r * pow) / (pow - 1);
    const total = Math.round(emi * count);
    charge = Math.max(0, total - Math.round(principal));
  }

  const totalPayableDue = Math.round((principal + charge) * 100) / 100;
  const periodicEmi = Math.round((totalPayableDue / count) * 100) / 100;
  return { serviceChargeAmount: charge, totalPayableDue, periodicEmi };
}

export function buildInstallmentRows(params: {
  totalDue: number;
  count: number;
  frequency: InstallmentFrequency;
  startDate: string;
}): InstallmentRow[] {
  const count = Math.min(36, Math.max(1, Math.round(params.count) || 1));
  const total = Math.max(0, Math.round((Number(params.totalDue) || 0) * 100) / 100);
  const baseAmt = Math.floor(total / count);
  const rows: InstallmentRow[] = [];
  let allocated = 0;

  for (let i = 0; i < count; i++) {
    const dueDate =
      params.frequency === 'weekly'
        ? addDaysIso(params.startDate, i * 7)
        : params.frequency === 'biweekly'
        ? addDaysIso(params.startDate, i * 14)
        : addMonthsIso(params.startDate, i);
    const amount = i === count - 1 ? Math.max(0, Math.round((total - allocated) * 100) / 100) : baseAmt;
    allocated += amount;
    rows.push({
      no: i + 1,
      dueDate,
      amount,
      paidAmount: 0,
    });
  }
  return rows;
}

export function sanitizeInstallmentPlan(plan: SaleInstallmentPlan): SaleInstallmentPlan {
  const freq: InstallmentFrequency =
    plan.frequency === 'weekly' || plan.frequency === 'biweekly' || plan.frequency === 'monthly'
      ? plan.frequency
      : 'monthly';
  const calcMode: InstallmentCalcMode =
    plan.calcMode && ALLOWED_CALC_MODES.includes(plan.calcMode) ? plan.calcMode : 'flat';
  const cleanDate = (v?: string) =>
    v && /^\d{4}-\d{2}-\d{2}$/.test(v) ? v : getTodayIsoLocal();
  const rows: InstallmentRow[] = (plan.rows || []).slice(0, 36).map((r, idx) => {
    const row: InstallmentRow = {
      no: Math.max(1, Math.round(Number(r.no) || idx + 1)),
      dueDate: cleanDate(r.dueDate),
      amount: Math.max(0, Number(r.amount) || 0),
      paidAmount: Math.max(0, Number(r.paidAmount) || 0),
    };
    if (typeof r.lateFeePaid === 'number' && r.lateFeePaid > 0) {
      row.lateFeePaid = Math.round(r.lateFeePaid * 100) / 100;
    }
    if (r.paidDate && /^\d{4}-\d{2}-\d{2}$/.test(r.paidDate)) {
      row.paidDate = r.paidDate;
    }
    if (r.paymentMethod && ALLOWED_METHODS.includes(r.paymentMethod)) {
      row.paymentMethod = r.paymentMethod;
    }
    if (r.note && r.note.trim()) {
      row.note = r.note.trim().slice(0, 120);
    }
    return row;
  });
  const count = Math.min(36, Math.max(1, rows.length || Math.round(Number(plan.count) || 1)));
  const principalDue = Math.max(0, Number(plan.principalDue) || 0);
  const serviceChargePct = Math.min(100, Math.max(0, Number(plan.serviceChargePct) || 0));
  const serviceChargeAmount = Math.max(0, Number(plan.serviceChargeAmount) || 0);
  const fixedFeeAmount = Math.max(0, Number(plan.fixedFeeAmount) || 0);
  const graceDays = Math.min(90, Math.max(0, Math.round(Number(plan.graceDays) || 0)));
  const lateFeeAmount = Math.max(0, Number(plan.lateFeeAmount) || 0);
  const totalPayableDue = Math.max(
    0,
    Number(plan.totalPayableDue) || rows.reduce((s, r) => s + r.amount, 0)
  );
  return {
    frequency: freq,
    calcMode,
    count,
    startDate: cleanDate(plan.startDate),
    serviceChargePct,
    serviceChargeAmount,
    ...(fixedFeeAmount > 0 ? { fixedFeeAmount } : {}),
    ...(graceDays > 0 ? { graceDays } : {}),
    ...(lateFeeAmount > 0 ? { lateFeeAmount } : {}),
    principalDue,
    totalPayableDue,
    ...(plan.agreementRef?.trim() ? { agreementRef: plan.agreementRef.trim().slice(0, 60) } : {}),
    ...(plan.customerNid?.trim() ? { customerNid: plan.customerNid.trim().slice(0, 40) } : {}),
    ...(plan.customerAddress?.trim() ? { customerAddress: plan.customerAddress.trim().slice(0, 200) } : {}),
    ...(plan.guarantorName?.trim() ? { guarantorName: plan.guarantorName.trim().slice(0, 100) } : {}),
    ...(plan.guarantorPhone?.trim() ? { guarantorPhone: plan.guarantorPhone.trim().slice(0, 30) } : {}),
    ...(plan.guarantorRelation?.trim() ? { guarantorRelation: plan.guarantorRelation.trim().slice(0, 40) } : {}),
    ...(plan.guarantorNid?.trim() ? { guarantorNid: plan.guarantorNid.trim().slice(0, 40) } : {}),
    rows,
  };
}

export type InstallmentStatusKind = 'completed' | 'overdue' | 'due_today' | 'upcoming';

export interface InstallmentSummary {
  rows: InstallmentRow[];
  totalScheduled: number;
  totalPaid: number;
  totalLateFeePaid: number;
  remaining: number;
  paidCount: number;
  overdueCount: number;
  dueTodayCount: number;
  maxDaysOverdue: number;
  nextRow: InstallmentRow | null;
  status: InstallmentStatusKind;
}

export function getInstallmentSummary(sale: SaleMemo, todayIso = getTodayIsoLocal()): InstallmentSummary | null {
  const plan = sale.installmentPlan;
  if (!plan || !Array.isArray(plan.rows) || plan.rows.length === 0) return null;

  const grace = Math.max(0, Math.round(plan.graceDays || 0));
  const rows = plan.rows;
  let totalScheduled = 0;
  let totalPaid = 0;
  let totalLateFeePaid = 0;
  let paidCount = 0;
  let overdueCount = 0;
  let dueTodayCount = 0;
  let maxDaysOverdue = 0;
  let nextRow: InstallmentRow | null = null;

  for (const r of rows) {
    const amt = Math.max(0, Number(r.amount) || 0);
    const paid = Math.max(0, Number(r.paidAmount) || 0);
    const bal = Math.max(0, amt - paid);
    totalScheduled += amt;
    totalPaid += Math.min(amt, paid);
    totalLateFeePaid += Math.max(0, Number(r.lateFeePaid) || 0);
    if (bal <= 0.01) {
      paidCount += 1;
    } else {
      if (!nextRow) nextRow = r;
      const daysLate = getRowDaysOverdue(r.dueDate, todayIso, grace);
      if (daysLate > 0) {
        overdueCount += 1;
        if (daysLate > maxDaysOverdue) maxDaysOverdue = daysLate;
      } else if (r.dueDate === todayIso) {
        dueTodayCount += 1;
      }
    }
  }

  const remaining = Math.max(0, Math.round((totalScheduled - totalPaid) * 100) / 100);
  const status: InstallmentStatusKind =
    remaining <= 0.01 || sale.paymentStatus === 'paid'
      ? 'completed'
      : overdueCount > 0
      ? 'overdue'
      : dueTodayCount > 0
      ? 'due_today'
      : 'upcoming';

  return {
    rows,
    totalScheduled,
    totalPaid,
    totalLateFeePaid,
    remaining,
    paidCount,
    overdueCount,
    dueTodayCount,
    maxDaysOverdue,
    nextRow,
    status,
  };
}

export function formatInstallmentFrequency(freq: InstallmentFrequency, lang: LangCode): string {
  if (lang === 'bn') {
    if (freq === 'weekly') return 'সাপ্তাহিক';
    if (freq === 'biweekly') return 'পাক্ষিক (১৫ দিন)';
    return 'মাসিক';
  }
  if (freq === 'weekly') return 'Weekly';
  if (freq === 'biweekly') return 'Bi-weekly';
  return 'Monthly';
}

export function formatCalcModeLabel(mode: InstallmentCalcMode | undefined, lang: LangCode): string {
  if (lang === 'bn') {
    if (mode === 'zero') return '০% সহজ কিস্তি';
    if (mode === 'reducing') return 'রিডিউসিং EMI (ব্যাংক)';
    if (mode === 'fixed_fee') return 'নির্দিষ্ট প্রসেসিং ফি';
    return 'ফ্ল্যাট চার্জ %';
  }
  if (mode === 'zero') return '0% Payment Terms';
  if (mode === 'reducing') return 'Reducing Balance EMI';
  if (mode === 'fixed_fee') return 'Fixed Processing Fee';
  return 'Flat Rate %';
}

export function buildInstallmentWhatsAppText(params: {
  shopName: string;
  sale: SaleMemo;
  row: InstallmentRow;
  remainingTotal: number;
  storePhone?: string;
  paymentInfo?: string;
  lang?: LangCode;
}): string {
  const { shopName, sale, row, remainingTotal, storePhone, paymentInfo, lang = 'bn' } = params;
  const rowDue = Math.max(0, row.amount - row.paidAmount);
  const totalCount = sale.installmentPlan?.rows.length || 0;
  const customer = sale.customerShop || sale.customerName;
  const lateDays = getRowDaysOverdue(row.dueDate, getTodayIsoLocal(), sale.installmentPlan?.graceDays || 0);
  const lateFee = lateDays > 0 ? Math.max(0, sale.installmentPlan?.lateFeeAmount || 0) : 0;

  if (lang === 'bn') {
    const lines = [
      `আসসালামু আলাইকুম ${customer},`,
      `${shopName}-এ আপনার মেমো #${sale.memoNo}-এর কিস্তি স্মরণিকা:`,
      `• কিস্তি নং: ${row.no}/${totalCount}`,
      `• নির্ধারিত তারিখ: ${row.dueDate}${lateDays > 0 ? ` (${lateDays} দিন অতিক্রান্ত)` : ''}`,
      `• এই কিস্তির পরিমাণ: ${formatBdt(rowDue)}`,
    ];
    if (lateFee > 0) lines.push(`• সম্ভাব্য লেট-ফি: ${formatBdt(lateFee)}`);
    lines.push(`• মোট অবশিষ্ট বকেয়া: ${formatBdt(remainingTotal)}`);
    if (paymentInfo) lines.push(`পেমেন্ট তথ্য: ${paymentInfo}`);
    if (storePhone) lines.push(`যোগাযোগ: ${storePhone}`);
    lines.push('ধন্যবাদ!');
    return lines.join('\n');
  }

  const lines = [
    `Hello ${customer},`,
    `Installment reminder from ${shopName} for Memo #${sale.memoNo}:`,
    `• Installment: #${row.no}/${totalCount}`,
    `• Due Date: ${row.dueDate}${lateDays > 0 ? ` (${lateDays} days overdue)` : ''}`,
    `• Due This Installment: ${formatBdt(rowDue)}`,
  ];
  if (lateFee > 0) lines.push(`• Potential Late Fee: ${formatBdt(lateFee)}`);
  lines.push(`• Total Remaining Balance: ${formatBdt(remainingTotal)}`);
  if (paymentInfo) lines.push(`Payment Info: ${paymentInfo}`);
  if (storePhone) lines.push(`Contact: ${storePhone}`);
  lines.push('Thank you!');
  return lines.join('\n');
}
