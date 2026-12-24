import type { Timestamp } from 'firebase/firestore';
import type { CountryCode, Dealer, LangCode, SaleMemo } from '../types';

interface ActiveLocaleState {
  countryCode: CountryCode;
  currencyCode: string;
  currencySymbol: string;
  currencyWord: string;
  numberLocale: string;
  phoneDialCode: string;
  defaultImportCurrency: string;
  defaultImportRate: number;
}

const activeLocale: ActiveLocaleState = {
  countryCode: 'BD',
  currencyCode: 'BDT',
  currencySymbol: '৳',
  currencyWord: 'Taka',
  numberLocale: 'en-IN',
  phoneDialCode: '880',
  defaultImportCurrency: 'CNY',
  defaultImportRate: 17.2,
};

export function setActiveStoreLocale(opts: Partial<ActiveLocaleState>) {
  if (opts.countryCode) activeLocale.countryCode = opts.countryCode;
  if (opts.currencyCode) activeLocale.currencyCode = opts.currencyCode;
  if (typeof opts.currencySymbol === 'string' && opts.currencySymbol.length > 0) {
    activeLocale.currencySymbol = opts.currencySymbol;
  }
  if (opts.currencyWord) activeLocale.currencyWord = opts.currencyWord;
  if (opts.numberLocale) activeLocale.numberLocale = opts.numberLocale;
  if (typeof opts.phoneDialCode === 'string') activeLocale.phoneDialCode = opts.phoneDialCode;
  if (opts.defaultImportCurrency) activeLocale.defaultImportCurrency = opts.defaultImportCurrency;
  if (typeof opts.defaultImportRate === 'number' && opts.defaultImportRate > 0) {
    activeLocale.defaultImportRate = opts.defaultImportRate;
  }
}

export function getActiveCurrencySymbol(): string {
  return activeLocale.currencySymbol;
}

export function getActiveCurrencyCode(): string {
  return activeLocale.currencyCode;
}

export function getActiveCountryCode(): CountryCode {
  return activeLocale.countryCode;
}

export function getActiveDialCode(): string {
  return activeLocale.phoneDialCode;
}

export function getActiveImportCurrency(): string {
  return activeLocale.defaultImportCurrency;
}

export function formatBdt(amount: number): string {
  const rounded = Math.round(amount || 0);
  const abs = Math.abs(rounded).toLocaleString(activeLocale.numberLocale);
  return `${rounded < 0 ? '-' : ''}${activeLocale.currencySymbol}${abs}`;
}

export function formatImportCurrency(amount: number, currencyCode?: string): string {
  const code = (currencyCode || activeLocale.defaultImportCurrency || 'CNY').toUpperCase();
  const symMap: Record<string, string> = {
    CNY: '¥',
    RMB: '¥',
    INR: '₹',
    BDT: '৳',
    PKR: 'Rs ',
    AED: 'AED ',
    THB: '฿',
    USD: '$',
    LOCAL: activeLocale.currencySymbol,
  };
  const sym = symMap[code] ?? `${code} `;
  return `${sym}${(amount || 0).toFixed(2)}`;
}

export function formatRmb(amount: number, currencyCode?: string): string {
  return formatImportCurrency(amount, currencyCode || 'CNY');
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

export function getLocalDateStr(dateOrMs: Date | number = new Date()): string {
  const d = dateOrMs instanceof Date ? dateOrMs : new Date(dateOrMs);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

export function getLocalYearMonth(dateOrMs: Date | number = new Date()): string {
  const d = dateOrMs instanceof Date ? dateOrMs : new Date(dateOrMs);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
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
  const unit = activeLocale.currencyWord || 'Taka';
  if (num === 0) return `Zero ${unit} Only`;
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

  return `${parts.join(' ')} ${unit} Only`;
}

export function normalizePhoneForWa(phone?: string, dialCode?: string): string {
  const digits = (phone || '').replace(/\D/g, '');
  if (!digits) return '';
  const cc = (dialCode ?? activeLocale.phoneDialCode ?? '880').replace(/\D/g, '');
  if (cc && digits.startsWith(cc) && digits.length >= cc.length + 9) return digits;
  if (cc === '880') {
    if (digits.startsWith('01') && digits.length === 11) return `88${digits}`;
    if (digits.startsWith('1') && digits.length === 10) return `880${digits}`;
  } else if (cc === '91') {
    if (digits.startsWith('0') && digits.length === 11) return `91${digits.slice(1)}`;
    if (digits.length === 10) return `91${digits}`;
  } else if (cc === '92') {
    if (digits.startsWith('03') && digits.length === 11) return `92${digits.slice(1)}`;
    if (digits.startsWith('3') && digits.length === 10) return `92${digits}`;
  } else if (cc && digits.startsWith('0') && digits.length >= 9) {
    return `${cc}${digits.slice(1)}`;
  }
  return digits;
}

export function normalizeBdPhoneForWa(phone?: string): string {
  return normalizePhoneForWa(phone);
}

export function buildWhatsAppUrl(phone: string | undefined, message: string, dialCode?: string): string {
  const waNumber = normalizePhoneForWa(phone, dialCode);
  const encoded = encodeURIComponent(message);
  return waNumber.length >= 10
    ? `https://wa.me/${waNumber}?text=${encoded}`
    : `https://wa.me/?text=${encoded}`;
}

export function buildMemoWhatsAppText(
  sale: SaleMemo,
  shopName: string,
  extra?: { paymentBkashNagad?: string; memoFooterText?: string; phone?: string; lang?: LangCode }
): string {
  const lang = extra?.lang || 'en';
  const heading =
    lang === 'bn' ? 'মেমো / ইনভয়েস'
    : lang === 'hi' ? 'मेमो / इनवॉइस'
    : lang === 'ur' ? 'میمو / انوائس'
    : 'Invoice / Memo';
  const thanks =
    lang === 'bn' ? 'ধন্যবাদ!'
    : lang === 'hi' ? 'धन्यवाद!'
    : lang === 'ur' ? 'شکریہ!'
    : 'Thank you!';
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
    `*${shopName}* — ${heading}`,
    extra?.phone ? `Hotline: ${extra.phone}` : '',
    `Memo No: ${sale.memoNo}`,
    `Party: ${sale.customerShop || sale.customerName}`,
    sale.district ? `Region: ${sale.district}` : '',
    `---`,
    ...itemLines,
    `---`,
    loyaltyDiscount > 0 ? `Loyalty Discount: -${formatBdt(loyaltyDiscount)}` : '',
    vatAmount > 0 ? `VAT/GST: +${formatBdt(vatAmount)}` : '',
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
    extra?.memoFooterText || thanks,
  ].filter(Boolean);
  return lines.join('\n');
}

export function buildQuotationWhatsAppText(
  sale: SaleMemo,
  shopName: string,
  extra?: { memoFooterText?: string; phone?: string; lang?: LangCode }
): string {
  const lang = extra?.lang || 'en';
  const heading =
    lang === 'bn' ? 'মূল্য কোটেশন (Price Quotation)'
    : lang === 'hi' ? 'मूल्य कोटेशन (Price Quotation)'
    : lang === 'ur' ? 'قیمت کوٹیشن (Price Quotation)'
    : 'Price Quotation / Estimate';
  const note =
    lang === 'bn' ? 'বিঃদ্রঃ এটি শুধুমাত্র প্রাইস কোটেশন / এস্টিমেট। স্টক ও দর পরিবর্তনশীল।'
    : lang === 'hi' ? 'नोट: यह केवल मूल्य कोटेशन / अनुमान है। स्टॉक और भाव बदल सकते हैं।'
    : lang === 'ur' ? 'نوٹ: یہ صرف قیمت کا تخمینہ / کوٹیشن ہے۔ اسٹاک اور نرخ تبدیل ہو سکتے ہیں۔'
    : 'Note: This is an estimated price quotation. Stock and prices are subject to change.';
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
    `*${shopName}* — ${heading}`,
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
    extra?.memoFooterText || note,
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
  const todayStr = getLocalDateStr();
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
  extra?: { paymentBkashNagad?: string; phone?: string; lang?: LangCode }
): string {
  const lang = extra?.lang || 'en';
  const { status } = getDealerDueStatus(dealer);
  if (lang === 'bn') {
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
      `অনুগ্রহ করে সুবিধামতো পেমেন্ট করে কনফার্ম করবেন। ধন্যবাদ!`,
    ].filter(Boolean).join('\n');
  }
  if (lang === 'hi') {
    const deadlineLine = dealer.dueDate
      ? status === 'overdue'
        ? `बकाया भुगतान की निर्धारित तिथि (${dealer.dueDate}) निकल चुकी है।`
        : `बकाया भुगतान की अंतिम तिथि: ${dealer.dueDate}`
      : '';
    return [
      `नमस्कार, *${dealer.name}* (${dealer.shopName})`,
      `*${shopName}* की ओर से बकाया भुगतान रिमाइंडर:`,
      `वर्तमान कुल बकाया (Due): ${formatBdt(dealer.currentDue)}`,
      deadlineLine,
      `कुल खरीद: ${formatBdt(dealer.totalPurchased)}`,
      extra?.paymentBkashNagad ? `पेमेंट विवरण: ${extra.paymentBkashNagad}` : '',
      extra?.phone ? `संपर्क: ${extra.phone}` : '',
      `कृपया सुविधा अनुसार UPI / बैंक / नकद से भुगतान कर कन्फर्म करें। धन्यवाद!`,
    ].filter(Boolean).join('\n');
  }
  if (lang === 'ur') {
    const deadlineLine = dealer.dueDate
      ? status === 'overdue'
        ? `ادائیگی کی مقررہ تاریخ (${dealer.dueDate}) گزر چکی ہے۔`
        : `ادائیگی کی آخری تاریخ: ${dealer.dueDate}`
      : '';
    return [
      `السلام علیکم، *${dealer.name}* (${dealer.shopName})`,
      `*${shopName}* کی طرف سے بقایا ادائیگی کی یاد دہانی:`,
      `موجودہ کل بقایا (Due): ${formatBdt(dealer.currentDue)}`,
      deadlineLine,
      `کل خریداری: ${formatBdt(dealer.totalPurchased)}`,
      extra?.paymentBkashNagad ? `ادائیگی نمبر: ${extra.paymentBkashNagad}` : '',
      extra?.phone ? `رابطہ: ${extra.phone}` : '',
      `براہ کرم اپنی سہولت کے مطابق ادائیگی کر کے تصدیق کریں۔ شکریہ!`,
    ].filter(Boolean).join('\n');
  }
  const deadlineLine = dealer.dueDate
    ? status === 'overdue'
      ? `The scheduled payment due date (${dealer.dueDate}) has already passed.`
      : `Scheduled due date: ${dealer.dueDate}`
    : '';
  return [
    `Hello *${dealer.name}* (${dealer.shopName}),`,
    `Payment reminder from *${shopName}*:`,
    `Current Due Balance: ${formatBdt(dealer.currentDue)}`,
    deadlineLine,
    `Total Purchased: ${formatBdt(dealer.totalPurchased)}`,
    extra?.paymentBkashNagad ? `Payment Info: ${extra.paymentBkashNagad}` : '',
    extra?.phone ? `Contact: ${extra.phone}` : '',
    `Please arrange payment at your convenience and confirm. Thank you!`,
  ].filter(Boolean).join('\n');
}

const UNICODE_DIGIT_MAP: Record<string, string> = {
  '০': '0', '১': '1', '২': '2', '৩': '3', '৪': '4',
  '৫': '5', '৬': '6', '৭': '7', '৮': '8', '৯': '9',
  '०': '0', '१': '1', '२': '2', '३': '3', '४': '4',
  '५': '5', '६': '6', '७': '7', '८': '8', '९': '9',
  '٠': '0', '١': '1', '٢': '2', '٣': '3', '٤': '4',
  '٥': '5', '٦': '6', '٧': '7', '٨': '8', '٩': '9',
};

export function normalizeDigitsToAscii(input: string): string {
  return String(input || '').replace(/[০-৯०-९٠-٩]/g, (ch) => UNICODE_DIGIT_MAP[ch] ?? ch);
}

/**
 * Parses messy numeric values exported from any ERP/POS/Excel file:
 * e.g. "৳ 1,250.50", "১,২০০/-", "BDT 450", "(300)", "25 pcs", "USD 12.5"
 */
export function parseFlexibleNumber(raw: unknown): number {
  if (typeof raw === 'number') {
    return Number.isFinite(raw) ? raw : 0;
  }
  const str0 = normalizeDigitsToAscii(String(raw ?? '')).trim();
  if (!str0) return 0;

  // Parentheses indicate negative accounting values, e.g. "(1,250)" -> -1250
  const isParenNeg = /^\(.*\)$/.test(str0);
  let cleaned = str0
    .replace(/^\(|\)$/g, '')
    .replace(/\/-+$/g, '')
    .replace(/[,_\s\u00A0]+/g, '')
    .replace(/[৳₹$€£¥฿₩₫]/g, '')
    .replace(/(bdt|tk|taka|rs|inr|usd|eur|gbp|rmb|cny|aed|sar|pkr|pcs|pc|piece|pieces|unit|units|box|boxes|ctn|carton|dz|dozen|kg|gm|g|ltr|l|set|pair|pkt|pack|day|days|ডজন|পিস|কেজি|টাকা)/gi, '');

  // Handle European decimal format like "1.250,50" vs standard "1,250.50"
  if (/^\d{1,3}(\.\d{3})+(,\d+)?$/.test(str0.trim())) {
    cleaned = str0.trim().replace(/\./g, '').replace(',', '.');
  } else {
    cleaned = cleaned.replace(/[^0-9.\-+]/g, '');
  }

  // Keep only the first decimal dot if stray dots remain
  const firstDot = cleaned.indexOf('.');
  if (firstDot >= 0) {
    cleaned = cleaned.slice(0, firstDot + 1) + cleaned.slice(firstDot + 1).replace(/\./g, '');
  }
  const num = Number(cleaned);
  if (!Number.isFinite(num)) return 0;
  return isParenNeg ? -Math.abs(num) : num;
}

/**
 * Normalizes common exported date formats into YYYY-MM-DD (returns '' if invalid).
 * Handles: 2026-12-25, 25/12/2026, 25-12-2026, 2026/12/25, 12/25/2026, 25.12.2026
 */
export function normalizeFlexibleDate(raw: unknown): string {
  const s = normalizeDigitsToAscii(String(raw ?? '')).trim();
  if (!s) return '';

  // ISO or YYYY/MM/DD or YYYY-MM-DDTHH:mm...
  const isoMatch = s.match(/^(\d{4})[-/.](\d{1,2})[-/.](\d{1,2})/);
  if (isoMatch) {
    const y = isoMatch[1];
    const m = isoMatch[2].padStart(2, '0');
    const d = isoMatch[3].padStart(2, '0');
    if (Number(m) >= 1 && Number(m) <= 12 && Number(d) >= 1 && Number(d) <= 31) {
      return `${y}-${m}-${d}`;
    }
  }

  // DD/MM/YYYY, DD-MM-YYYY, DD.MM.YYYY or MM/DD/YYYY (when middle > 12)
  const dmyMatch = s.match(/^(\d{1,2})[-/.](\d{1,2})[-/.](\d{2,4})/);
  if (dmyMatch) {
    let a = Number(dmyMatch[1]);
    let b = Number(dmyMatch[2]);
    let yearStr = dmyMatch[3];
    if (yearStr.length === 2) yearStr = `20${yearStr}`;
    if (a <= 12 && b > 12) {
      const tmp = a;
      a = b;
      b = tmp;
    }
    if (a >= 1 && a <= 31 && b >= 1 && b <= 12) {
      return `${yearStr}-${String(b).padStart(2, '0')}-${String(a).padStart(2, '0')}`;
    }
  }

  return '';
}

export type CsvDelimiter = ',' | ';' | '\t' | '|';

export function detectCsvDelimiter(csvText: string): CsvDelimiter {
  const sampleLines = csvText
    .replace(/^\uFEFF/, '')
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter((l) => l.length > 0)
    .slice(0, 8);
  if (sampleLines.length === 0) return ',';

  const candidates: CsvDelimiter[] = [',', ';', '\t', '|'];
  let bestDelim: CsvDelimiter = ',';
  let bestScore = -1;

  for (const delim of candidates) {
    const counts = sampleLines.map((line) => {
      let inQ = false;
      let count = 0;
      for (let i = 0; i < line.length; i += 1) {
        const ch = line[i];
        if (ch === '"') {
          if (inQ && line[i + 1] === '"') {
            i += 1;
          } else {
            inQ = !inQ;
          }
        } else if (!inQ && ch === delim) {
          count += 1;
        }
      }
      return count;
    });
    const nonZero = counts.filter((c) => c > 0);
    if (nonZero.length === 0) continue;
    const avg = nonZero.reduce((s, c) => s + c, 0) / nonZero.length;
    const consistent = nonZero.filter((c) => c === Math.round(avg)).length;
    const score = avg * 10 + consistent * 15;
    if (score > bestScore) {
      bestScore = score;
      bestDelim = delim;
    }
  }

  return bestDelim;
}

export function parseCsvRows(csvText: string, delimiterOverride?: CsvDelimiter): string[][] {
  const clean = csvText.replace(/^\uFEFF/, '');
  const delim = delimiterOverride || detectCsvDelimiter(clean);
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
    } else if (ch === delim) {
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
