import type { Timestamp } from 'firebase/firestore';
import type { Dealer, SaleMemo } from '../types';

export function formatBdt(amount: number): string {
  const rounded = Math.round(amount || 0);
  return `৳${rounded.toLocaleString('en-IN')}`;
}

export function formatRmb(amount: number): string {
  return `¥${(amount || 0).toFixed(2)}`;
}

export function formatDateTime(ts?: Timestamp | Date | null): string {
  if (!ts) return '—';
  const date = ts instanceof Date ? ts : typeof ts.toDate === 'function' ? ts.toDate() : new Date();
  return date.toLocaleString('en-GB', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
}

export function formatDateOnly(ts?: Timestamp | Date | null): string {
  if (!ts) return '—';
  const date = ts instanceof Date ? ts : typeof ts.toDate === 'function' ? ts.toDate() : new Date();
  return date.toLocaleDateString('en-GB', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
  });
}

export function isSameDay(ts?: Timestamp | null, target: Date = new Date()): boolean {
  if (!ts || typeof ts.toDate !== 'function') return false;
  const d = ts.toDate();
  return (
    d.getFullYear() === target.getFullYear() &&
    d.getMonth() === target.getMonth() &&
    d.getDate() === target.getDate()
  );
}

export function generateBarcodeDigits(prefix = '894'): string {
  const rand = Math.floor(100000000 + Math.random() * 899999999);
  return `${prefix}${rand}`;
}

export function sanitizeId(raw: string): string {
  return raw.replace(/[^a-zA-Z0-9_-]/g, '_').slice(0, 100);
}

export function exportCsvFile(filename: string, headers: string[], rows: (string | number)[][]) {
  const escape = (val: string | number) => {
    const raw = String(val ?? '');
    const safe =
      typeof val !== 'number' && /^[=+\-@\t\r]/.test(raw) ? `'${raw}` : raw;
    if (safe.includes(',') || safe.includes('"') || safe.includes('\n')) {
      return `"${safe.replace(/"/g, '""')}"`;
    }
    return safe;
  };
  const csvContent =
    '\uFEFF' +
    [headers.map(escape).join(','), ...rows.map((r) => r.map(escape).join(','))].join('\n');
  const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
}

export function amountInWords(amount: number): string {
  const num = Math.round(Math.abs(amount));
  if (num === 0) return 'Zero Taka Only';
  const ones = ['', 'One', 'Two', 'Three', 'Four', 'Five', 'Six', 'Seven', 'Eight', 'Nine', 'Ten',
    'Eleven', 'Twelve', 'Thirteen', 'Fourteen', 'Fifteen', 'Sixteen', 'Seventeen', 'Eighteen', 'Nineteen'];
  const tens = ['', '', 'Twenty', 'Thirty', 'Forty', 'Fifty', 'Sixty', 'Seventy', 'Eighty', 'Ninety'];

  const twoDigits = (n: number): string => {
    if (n < 20) return ones[n];
    return `${tens[Math.floor(n / 10)]}${n % 10 ? ' ' + ones[n % 10] : ''}`.trim();
  };

  const threeDigits = (n: number): string => {
    if (n === 0) return '';
    if (n < 100) return twoDigits(n);
    return `${ones[Math.floor(n / 100)]} Hundred${n % 100 ? ' ' + twoDigits(n % 100) : ''}`.trim();
  };

  const crore = Math.floor(num / 10000000);
  const lakh = Math.floor((num % 10000000) / 100000);
  const thousand = Math.floor((num % 100000) / 1000);
  const rest = num % 1000;

  const parts: string[] = [];
  if (crore) parts.push(`${threeDigits(crore)} Crore`);
  if (lakh) parts.push(`${twoDigits(lakh)} Lakh`);
  if (thousand) parts.push(`${twoDigits(thousand)} Thousand`);
  if (rest) parts.push(threeDigits(rest));

  return `${parts.join(' ')} Taka Only`;
}

export function normalizeBdPhoneForWa(phone?: string): string {
  const digits = (phone || '').replace(/\D/g, '');
  if (!digits) return '';
  if (digits.startsWith('880') && digits.length >= 13) return digits;
  if (digits.startsWith('01') && digits.length === 11) return `88${digits}`;
  if (digits.startsWith('1') && digits.length === 10) return `880${digits}`;
  return digits;
}

export function buildWhatsAppUrl(phone: string | undefined, message: string): string {
  const waNumber = normalizeBdPhoneForWa(phone);
  const encoded = encodeURIComponent(message);
  return waNumber.length >= 10
    ? `https://wa.me/${waNumber}?text=${encoded}`
    : `https://wa.me/?text=${encoded}`;
}

export function buildMemoWhatsAppText(
  sale: SaleMemo,
  shopName: string,
  extra?: { paymentBkashNagad?: string; memoFooterText?: string; phone?: string }
): string {
  const vatAmount = sale.vatAmount || 0;
  const loyaltyDiscount = sale.loyaltyDiscountAmount || 0;
  const currentBill =
    sale.subtotal - sale.discount - loyaltyDiscount + vatAmount + sale.courierCharge;
  const itemLines = sale.items
    .slice(0, 8)
    .map(
      (it, idx) =>
        `${idx + 1}. ${it.brand} ${it.modelName} (${it.qualityGrade}) — ${it.qty}x ${formatBdt(
          it.unitPrice
        )} = ${formatBdt(it.lineTotal)}`
    );
  if (sale.items.length > 8) {
    itemLines.push(`... +${sale.items.length - 8} more items`);
  }
  const lines = [
    `*${shopName}* — মেমো / ইনভয়েস`,
    extra?.phone ? `Hotline: ${extra.phone}` : '',
    `Memo No: ${sale.memoNo}`,
    `Party: ${sale.customerShop || sale.customerName}`,
    sale.district ? `District: ${sale.district}` : '',
    `---`,
    ...itemLines,
    `---`,
    loyaltyDiscount > 0 ? `Loyalty Discount: -${formatBdt(loyaltyDiscount)}` : '',
    vatAmount > 0 ? `VAT/Tax: +${formatBdt(vatAmount)}` : '',
    `Current Bill: ${formatBdt(currentBill)}`,
    sale.previousDue > 0 ? `Prev Due: ${formatBdt(sale.previousDue)}` : '',
    `Total Payable: ${formatBdt(sale.grandTotal)}`,
    `Paid (${sale.paymentMethod}): ${formatBdt(sale.paidAmount)}`,
    `Closing Due: ${formatBdt(sale.dueAmount)}`,
    sale.courierName && sale.saleType === 'wholesale'
      ? `Courier: ${sale.courierName}${sale.courierSlipNo ? ` (CN: ${sale.courierSlipNo})` : ''}`
      : '',
    sale.courierConditionAmount ? `COD Condition: ${formatBdt(sale.courierConditionAmount)}` : '',
    extra?.paymentBkashNagad ? `Payment: ${extra.paymentBkashNagad}` : '',
    extra?.memoFooterText || `ধন্যবাদ!`,
  ].filter(Boolean);
  return lines.join('\n');
}

export function buildQuotationWhatsAppText(
  sale: SaleMemo,
  shopName: string,
  extra?: { memoFooterText?: string; phone?: string }
): string {
  const estTotal = Math.max(0, sale.subtotal - sale.discount + sale.courierCharge);
  const itemLines = sale.items
    .slice(0, 10)
    .map(
      (it, idx) =>
        `${idx + 1}. ${it.brand} ${it.modelName} (${it.qualityGrade}) — ${it.qty}x ${formatBdt(
          it.unitPrice
        )} = ${formatBdt(it.lineTotal)}`
    );
  if (sale.items.length > 10) {
    itemLines.push(`... +${sale.items.length - 10} more items`);
  }
  const lines = [
    `*${shopName}* — মূল্য কোটেশন (Price Quotation)`,
    extra?.phone ? `Hotline: ${extra.phone}` : '',
    `Quotation Ref: ${sale.memoNo}`,
    `Customer: ${sale.customerShop || sale.customerName}`,
    `---`,
    ...itemLines,
    `---`,
    `Items Subtotal: ${formatBdt(sale.subtotal)}`,
    sale.discount > 0 ? `Discount: -${formatBdt(sale.discount)}` : '',
    sale.courierCharge > 0 ? `Courier Est.: ${formatBdt(sale.courierCharge)}` : '',
    `*Estimated Total: ${formatBdt(estTotal)}*`,
    extra?.memoFooterText || 'বিঃদ্রঃ এটি শুধুমাত্র প্রাইস কোটেশন / এস্টিমেট। স্টক ও দর পরিবর্তনশীল।',
  ].filter(Boolean);
  return lines.join('\n');
}

export function getDealerDueStatus(dealer: Dealer): {
  status: 'overdue' | 'upcoming' | 'scheduled' | 'none';
  daysLeft: number | null;
} {
  if (dealer.currentDue <= 0 || !dealer.dueDate) {
    return { status: 'none', daysLeft: null };
  }
  const todayStr = new Date().toISOString().slice(0, 10);
  const todayMs = new Date(`${todayStr}T00:00:00`).getTime();
  const targetMs = new Date(`${dealer.dueDate}T00:00:00`).getTime();
  if (Number.isNaN(targetMs)) {
    return { status: 'none', daysLeft: null };
  }
  const daysLeft = Math.round((targetMs - todayMs) / 86400000);
  if (daysLeft < 0) return { status: 'overdue', daysLeft };
  if (daysLeft <= 3) return { status: 'upcoming', daysLeft };
  return { status: 'scheduled', daysLeft };
}

export function buildDueWhatsAppText(
  dealer: Dealer,
  shopName: string,
  extra?: { paymentBkashNagad?: string; phone?: string }
): string {
  const { status } = getDealerDueStatus(dealer);
  const deadlineLine = dealer.dueDate
    ? status === 'overdue'
      ? `বকেয়া পরিশোধের নির্ধারিত তারিখ (${dealer.dueDate}) ইতিমধ্যে অতিক্রম হয়েছে।`
      : `বকেয়া পরিশোধের শেষ তারিখ: ${dealer.dueDate}`
    : '';
  return [
    `আসসালামু আলাইকুম, *${dealer.name}* (${dealer.shopName})`,
    `*${shopName}* থেকে বকেয়া হিসাবের রিমাইন্ডার:`,
    `বর্তমান মোট বকেয়া (Due): ${formatBdt(dealer.currentDue)}`,
    deadlineLine,
    `মোট ক্রয়: ${formatBdt(dealer.totalPurchased)}`,
    extra?.paymentBkashNagad ? `পেমেন্ট নম্বর: ${extra.paymentBkashNagad}` : '',
    extra?.phone ? `যোগাযোগ: ${extra.phone}` : '',
    `অনুগ্রহ করে সুবিধামতো বিকাশ / নগদ / ব্যাংক / কুরিয়ার কন্ডিশনে পেমেন্ট করে কনফার্ম করবেন। ধন্যবাদ!`,
  ]
    .filter(Boolean)
    .join('\n');
}

export function parseCsvRows(csvText: string): string[][] {
  const clean = csvText.replace(/^\uFEFF/, '');
  const rows: string[][] = [];
  let currentRow: string[] = [];
  let currentField = '';
  let inQuotes = false;

  for (let i = 0; i < clean.length; i += 1) {
    const ch = clean[i];
    const next = clean[i + 1];

    if (inQuotes) {
      if (ch === '"' && next === '"') {
        currentField += '"';
        i += 1;
      } else if (ch === '"') {
        inQuotes = false;
      } else {
        currentField += ch;
      }
      continue;
    }

    if (ch === '"') {
      inQuotes = true;
    } else if (ch === ',') {
      currentRow.push(currentField.trim());
      currentField = '';
    } else if (ch === '\r' && next === '\n') {
      currentRow.push(currentField.trim());
      if (currentRow.some((cell) => cell.length > 0)) rows.push(currentRow);
      currentRow = [];
      currentField = '';
      i += 1;
    } else if (ch === '\n' || ch === '\r') {
      currentRow.push(currentField.trim());
      if (currentRow.some((cell) => cell.length > 0)) rows.push(currentRow);
      currentRow = [];
      currentField = '';
    } else {
      currentField += ch;
    }
  }

  if (currentField.length > 0 || currentRow.length > 0) {
    currentRow.push(currentField.trim());
    if (currentRow.some((cell) => cell.length > 0)) rows.push(currentRow);
  }

  return rows;
}

