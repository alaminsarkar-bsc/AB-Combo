import type { LangCode } from '../types';

export interface ClientScannedMemoItem {
  serial: number;
  productName: string;
  brand: string;
  sku: string;
  qty: number;
  unit: string;
  unitCostBdt: number;
  lineTotalBdt: number;
  qualityGrade: string;
  partType: string;
}

export interface ClientScannedMemoResult {
  supplierName: string;
  invoiceNo: string;
  invoiceDate: string;
  subtotal: number;
  discount: number;
  paidAmount: number;
  notes: string;
  items: ClientScannedMemoItem[];
  rawText: string;
}

const DIGIT_MAP: Record<string, string> = {
  // Bengali
  '০': '0', '১': '1', '২': '2', '৩': '3', '৪': '4',
  '৫': '5', '৬': '6', '৭': '7', '৮': '8', '৯': '9',
  // Devanagari
  '०': '0', '१': '1', '२': '2', '३': '3', '४': '4',
  '५': '5', '६': '6', '७': '7', '८': '8', '९': '9',
  // Persian / Urdu
  '۰': '0', '۱': '1', '۲': '2', '۳': '3', '۴': '4',
  '۵': '5', '۶': '6', '۷': '7', '۸': '8', '۹': '9',
  // Arabic-Indic
  '٠': '0', '١': '1', '٢': '2', '٣': '3', '٤': '4',
  '٥': '5', '٦': '6', '٧': '7', '٨': '8', '٩': '9',
};

function toAsciiDigits(text: string): string {
  return text.replace(/[০-৯०-९۰-۹٠-٩]/g, (ch) => DIGIT_MAP[ch] ?? ch);
}

function cleanAmount(raw: string): number {
  const cleaned = raw.replace(/,/g, '').replace(/[^\d.]/g, '');
  const n = Number(cleaned);
  return Number.isFinite(n) && n >= 0 ? n : 0;
}

function extractLastNumber(line: string): number {
  const matches = line.match(/\d[\d,]*(?:\.\d{1,2})?/g);
  if (!matches || matches.length === 0) return 0;
  return cleanAmount(matches[matches.length - 1]);
}

function parseDateIso(text: string): string {
  const ymd = text.match(/\b(20\d{2})[-/.](0?[1-9]|1[0-2])[-/.](0?[1-9]|[12]\d|3[01])\b/);
  if (ymd) {
    return `${ymd[1]}-${ymd[2].padStart(2, '0')}-${ymd[3].padStart(2, '0')}`;
  }
  const dmy = text.match(/\b(0?[1-9]|[12]\d|3[01])[-/.](0?[1-9]|1[0-2])[-/.](20\d{2}|\d{2})\b/);
  if (dmy) {
    const year = dmy[3].length === 2 ? `20${dmy[3]}` : dmy[3];
    return `${year}-${dmy[2].padStart(2, '0')}-${dmy[1].padStart(2, '0')}`;
  }
  return '';
}

const SUMMARY_SKIP_RE =
  /\b(sub\s*total|grand\s*total|net\s*total|total|balance|previous\s*due|prev\s*due|due|paid|payment|cash\s*paid|advance|discount|less|vat|gst|tax|delivery|transport|courier|round\s*off|signature|authorized|terms|thank\s*you|thanks|phone|mob|mobile|tel|email|address|gstin)\b|(?:সর্বমোট|মোট|বাকি|বকেয়া|জমা|পেইড|ডিসকাউন্ট|বাদ|ভাড়া|ঠিকানা|মোবাইল|স্বাক্ষর|ধন্যবাদ|कुल|योग|बकाया|जमा|छूट|किराया|पता|मोबाइल|धन्यवाद|کل|بقایا|جمع|رعایت|پتہ|موبائل|شکریہ)/i;

const TABLE_HEADER_RE =
  /\b(sl\.?|s\.?\s*no\.?|sr\.?\s*no\.?|serial|particulars?|description|item\s*name|product|qty|quantity|rate|price|amount|unit|taka)\b|(?:ক্রমিক|বিবরণ|পণ্যের\s*নাম|পরিমাণ|দর|টাকা|মোট\s*টাকা|বিবরণী|विवरण|मात्रा|दर|राशि|تفصیل|تعداد|نرخ|رقم)/i;

function isLikelyHeaderLine(line: string): boolean {
  const words = ['sl', 'serial', 'particulars', 'description', 'item', 'product', 'qty', 'quantity', 'rate', 'price', 'amount', 'unit'];
  const lower = line.toLowerCase();
  let hits = 0;
  for (const w of words) {
    if (lower.includes(w)) hits += 1;
  }
  return hits >= 2 || (TABLE_HEADER_RE.test(line) && !/\d/.test(line));
}

function isLikelyUnit(tok: string): boolean {
  return /^(pcs?|pc|piece|pieces|box|boxes|dz|dozen|kg|g|gm|ltr|l|ml|pack|pkt|set|pair|mtr|m|roll|bag|ctn|carton)$/i.test(
    tok.trim()
  );
}

function parseMemoText(rawText: string): ClientScannedMemoResult {
  const normalizedText = toAsciiDigits(rawText);
  const rawLines = normalizedText
    .split(/\r?\n/)
    .map((l) => l.replace(/[|¦]+/g, ' ').replace(/\s+/g, ' ').trim())
    .filter((l) => l.length >= 2);

  let supplierName = '';
  let invoiceNo = '';
  let invoiceDate = '';
  let discount = 0;
  let paidAmount = 0;
  let subtotal = 0;

  // Detect supplier name from first meaningful non-metadata line
  for (let i = 0; i < Math.min(5, rawLines.length); i++) {
    const line = rawLines[i];
    if (
      /^(invoice|memo|cash\s*memo|bill|tax\s*invoice|date|sl|mobile|mob|tel|phone|address|gst|vat)\b/i.test(line) ||
      isLikelyHeaderLine(line)
    ) {
      continue;
    }
    const letterCount = (line.match(/[a-zA-Z\u0980-\u09ff\u0900-\u097f\u0600-\u06ff]/g) || []).length;
    if (letterCount >= 3 && line.length <= 70) {
      supplierName = line.replace(/^[^a-zA-Z\u0980-\u09ff\u0900-\u097f\u0600-\u06ff]+/, '').trim();
      break;
    }
  }

  const items: ClientScannedMemoItem[] = [];
  const fallbackNameLines: string[] = [];

  for (const line of rawLines) {
    if (!invoiceDate) {
      const foundDate = parseDateIso(line);
      if (foundDate) invoiceDate = foundDate;
    }

    if (!invoiceNo) {
      const invMatch = line.match(
        /(?:invoice|inv|memo|bill|voucher|challan|মেমো|ইনভয়েস|বিল|चालान|बिल)\s*(?:no\.?|number|#|:|নং|नं\.?)?\s*[:#-]?\s*([A-Za-z0-9][A-Za-z0-9/_-]{1,22})/i
      );
      if (invMatch && /\d/.test(invMatch[1])) {
        invoiceNo = invMatch[1].trim();
        continue;
      }
    }

    if (/\b(discount|less)\b|ডিসকাউন্ট|বাদ|छूट|رعایت/i.test(line)) {
      const val = extractLastNumber(line);
      if (val > 0) discount = val;
      continue;
    }

    if (/\b(paid|advance|cash\s*paid|received)\b|জমা|পেইড|जमा|ادا/i.test(line)) {
      const val = extractLastNumber(line);
      if (val > 0) paidAmount = val;
      continue;
    }

    if (/\b(sub\s*total|grand\s*total|net\s*total|total)\b|সর্বমোট|মোট|कुल|کل/i.test(line)) {
      const val = extractLastNumber(line);
      if (val > subtotal) subtotal = val;
      continue;
    }

    if (SUMMARY_SKIP_RE.test(line) || isLikelyHeaderLine(line)) continue;
    if (supplierName && line === supplierName) continue;

    // Strip leading serial number like "1.", "2)", "03 "
    let work = line.replace(/^\s*(?:\d{1,3}[.)\]]|\d{1,2}\s+(?=[a-zA-Z\u0980-\u09ff\u0900-\u097f\u0600-\u06ff]))\s*/, '').trim();
    // Strip trailing currency markers
    work = work.replace(/\s*(?:\/-|tk\.?|taka|bdt|rs\.?|inr|pkr|৳|₹)\s*$/i, '').trim();

    // Match product description followed by trailing numeric tokens (qty, rate, total)
    const numericTailMatch = work.match(/^(.+?)\s+((?:\d[\d,]*(?:\.\d{1,2})?(?:\s+(?:pcs?|pc|box|dz|kg|g|gm|ltr|l|ml|pack|pkt|set|pair|mtr|m|roll|bag|ctn))?\s*){1,4})$/i);
    if (numericTailMatch) {
      const namePart = numericTailMatch[1]
        .replace(/\s*(?:tk\.?|bdt|rs\.?|inr|pkr|৳|₹|@|x|×|=|-)+\s*$/gi, '')
        .trim();
      const tailRaw = numericTailMatch[2].trim();
      const letters = (namePart.match(/[a-zA-Z\u0980-\u09ff\u0900-\u097f\u0600-\u06ff]/g) || []).length;
      if (letters < 2) continue;

      // Ignore obvious phone number lines
      const digitOnlyTail = tailRaw.replace(/\D/g, '');
      if (digitOnlyTail.length >= 10 && !tailRaw.includes(' ')) continue;

      const tailTokens = tailRaw.split(/\s+/);
      let unit = 'pcs';
      const nums: number[] = [];
      for (const tok of tailTokens) {
        if (isLikelyUnit(tok)) {
          unit = tok.toLowerCase().replace(/^pc$/, 'pcs');
        } else {
          const n = cleanAmount(tok);
          if (n > 0) nums.push(n);
        }
      }

      if (nums.length === 0) continue;

      let qty = 1;
      let unitCostBdt = 0;
      let lineTotalBdt = 0;

      if (nums.length >= 3) {
        // Check last three as qty, rate, total
        const [a, b, c] = nums.slice(-3);
        const prod = a * b;
        if (Math.abs(prod - c) <= Math.max(2, c * 0.08)) {
          qty = Math.max(1, Math.round(a));
          unitCostBdt = b;
          lineTotalBdt = c;
        } else if (Math.abs(b * c - a) <= Math.max(2, a * 0.08)) {
          qty = Math.max(1, Math.round(b));
          unitCostBdt = c;
          lineTotalBdt = a;
        } else {
          qty = Math.max(1, Math.round(a <= 999 ? a : 1));
          unitCostBdt = b;
          lineTotalBdt = c >= b ? c : qty * b;
        }
      } else if (nums.length === 2) {
        const [a, b] = nums;
        if (a <= 500 && b >= a) {
          qty = Math.max(1, Math.round(a));
          lineTotalBdt = b;
          unitCostBdt = Math.round((b / qty) * 100) / 100;
        } else {
          qty = 1;
          unitCostBdt = a;
          lineTotalBdt = b;
        }
      } else {
        qty = 1;
        unitCostBdt = nums[0];
        lineTotalBdt = nums[0];
      }

      items.push({
        serial: items.length + 1,
        productName: namePart.slice(0, 120),
        brand: 'Generic',
        sku: '',
        qty,
        unit,
        unitCostBdt: Math.round(unitCostBdt),
        lineTotalBdt: Math.round(lineTotalBdt),
        qualityGrade: 'Standard',
        partType: 'General',
      });
    } else {
      const letters = (work.match(/[a-zA-Z\u0980-\u09ff\u0900-\u097f\u0600-\u06ff]/g) || []).length;
      if (letters >= 3 && work.length <= 80 && !/\b(http|www|@)\b/i.test(work)) {
        fallbackNameLines.push(work);
      }
    }
  }

  // If no numeric rows matched (e.g. faint printed memo), return readable text lines as editable rows
  if (items.length === 0 && fallbackNameLines.length > 0) {
    fallbackNameLines.slice(0, 20).forEach((name, idx) => {
      items.push({
        serial: idx + 1,
        productName: name,
        brand: 'Generic',
        sku: '',
        qty: 1,
        unit: 'pcs',
        unitCostBdt: 0,
        lineTotalBdt: 0,
        qualityGrade: 'Standard',
        partType: 'General',
      });
    });
  }

  const computedSubtotal = items.reduce((sum, it) => sum + it.lineTotalBdt, 0);

  return {
    supplierName,
    invoiceNo,
    invoiceDate,
    subtotal: subtotal || computedSubtotal,
    discount,
    paidAmount,
    notes: '',
    items,
    rawText: normalizedText,
  };
}

function getOcrLanguages(lang: LangCode): string[] {
  if (lang === 'bn') return ['eng', 'ben'];
  if (lang === 'hi') return ['eng', 'hin'];
  if (lang === 'ur') return ['eng', 'urd'];
  return ['eng'];
}

export async function scanPurchaseMemoInBrowser(
  imageDataUrl: string,
  lang: LangCode,
  onProgress?: (percent: number, status: string) => void
): Promise<ClientScannedMemoResult> {
  const { createWorker } = await import('tesseract.js');
  const langs = getOcrLanguages(lang);
  const worker = await createWorker(langs, undefined, {
    logger: (msg) => {
      if (onProgress && typeof msg.progress === 'number') {
        const pct = Math.max(0, Math.min(100, Math.round(msg.progress * 100)));
        onProgress(pct, msg.status || '');
      }
    },
  });

  try {
    const result = await worker.recognize(imageDataUrl);
    const text = result.data?.text || '';
    return parseMemoText(text);
  } finally {
    await worker.terminate().catch(() => {});
  }
}
