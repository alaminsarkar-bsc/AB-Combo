import type {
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

export function getTodayIsoLocal(): string {
  const now = new Date();
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, '0');
  const d = String(now.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export function addDaysIso(baseIso: string, days: number): string {
  const parts = baseIso.split('-').map(Number);
  const dt =
    parts.length === 3 && parts.every((n) => Number.isFinite(n))
      ? new Date(parts[0], parts[1] - 1, parts[2])
      : new Date();
  dt.setDate(dt.getDate() + days);
  const y = dt.getFullYear();
  const m = String(dt.getMonth() + 1).padStart(2, '0');
  const d = String(dt.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export function addMonthsIso(baseIso: string, months: number): string {
  const parts = baseIso.split('-').map(Number);
  const y0 = parts[0] || new Date().getFullYear();
  const m0 = (parts[1] || new Date().getMonth() + 1) - 1;
  const d0 = parts[2] || new Date().getDate();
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
  const cleanDate = (v?: string) =>
    v && /^\d{4}-\d{2}-\d{2}$/.test(v) ? v : getTodayIsoLocal();
  const rows: InstallmentRow[] = (plan.rows || []).slice(0, 36).map((r, idx) => {
    const row: InstallmentRow = {
      no: Math.max(1, Math.round(Number(r.no) || idx + 1)),
      dueDate: cleanDate(r.dueDate),
      amount: Math.max(0, Number(r.amount) || 0),
      paidAmount: Math.max(0, Number(r.paidAmount) || 0),
    };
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
  const totalPayableDue = Math.max(
    0,
    Number(plan.totalPayableDue) || rows.reduce((s, r) => s + r.amount, 0)
  );
  return {
    frequency: freq,
    count,
    startDate: cleanDate(plan.startDate),
    serviceChargePct,
    serviceChargeAmount,
    principalDue,
    totalPayableDue,
    ...(plan.guarantorName?.trim() ? { guarantorName: plan.guarantorName.trim().slice(0, 100) } : {}),
    ...(plan.guarantorPhone?.trim() ? { guarantorPhone: plan.guarantorPhone.trim().slice(0, 30) } : {}),
    ...(plan.customerNid?.trim() ? { customerNid: plan.customerNid.trim().slice(0, 40) } : {}),
    rows,
  };
}

export type InstallmentStatusKind = 'completed' | 'overdue' | 'due_today' | 'upcoming';

export interface InstallmentSummary {
  rows: InstallmentRow[];
  totalScheduled: number;
  totalPaid: number;
  remaining: number;
  paidCount: number;
  overdueCount: number;
  dueTodayCount: number;
  nextRow: InstallmentRow | null;
  status: InstallmentStatusKind;
}

export function getInstallmentSummary(sale: SaleMemo, todayIso = getTodayIsoLocal()): InstallmentSummary | null {
  const plan = sale.installmentPlan;
  if (!plan || !Array.isArray(plan.rows) || plan.rows.length === 0) return null;

  const rows = plan.rows;
  let totalScheduled = 0;
  let totalPaid = 0;
  let paidCount = 0;
  let overdueCount = 0;
  let dueTodayCount = 0;
  let nextRow: InstallmentRow | null = null;

  for (const r of rows) {
    const amt = Math.max(0, Number(r.amount) || 0);
    const paid = Math.max(0, Number(r.paidAmount) || 0);
    const bal = Math.max(0, amt - paid);
    totalScheduled += amt;
    totalPaid += Math.min(amt, paid);
    if (bal <= 0.01) {
      paidCount += 1;
    } else {
      if (!nextRow) nextRow = r;
      if (r.dueDate < todayIso) overdueCount += 1;
      else if (r.dueDate === todayIso) dueTodayCount += 1;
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
    remaining,
    paidCount,
    overdueCount,
    dueTodayCount,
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

  if (lang === 'bn') {
    const lines = [
      `আসসালামু আলাইকুম ${customer},`,
      `${shopName}-এ আপনার মেমো #${sale.memoNo}-এর কিস্তি স্মরণিকা:`,
      `• কিস্তি নং: ${row.no}/${totalCount}`,
      `• নির্ধারিত তারিখ: ${row.dueDate}`,
      `• এই কিস্তির পরিমাণ: ${formatBdt(rowDue)}`,
      `• মোট অবশিষ্ট বকেয়া: ${formatBdt(remainingTotal)}`,
    ];
    if (paymentInfo) lines.push(`পেমেন্ট তথ্য: ${paymentInfo}`);
    if (storePhone) lines.push(`যোগাযোগ: ${storePhone}`);
    lines.push('ধন্যবাদ!');
    return lines.join('\n');
  }

  const lines = [
    `Hello ${customer},`,
    `Installment reminder from ${shopName} for Memo #${sale.memoNo}:`,
    `• Installment: #${row.no}/${totalCount}`,
    `• Due Date: ${row.dueDate}`,
    `• Due This Installment: ${formatBdt(rowDue)}`,
    `• Total Remaining Balance: ${formatBdt(remainingTotal)}`,
  ];
  if (paymentInfo) lines.push(`Payment Info: ${paymentInfo}`);
  if (storePhone) lines.push(`Contact: ${storePhone}`);
  lines.push('Thank you!');
  return lines.join('\n');
}
