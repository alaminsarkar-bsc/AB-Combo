import {
  normalizeDigitsToAscii,
  normalizeFlexibleDate,
  parseFlexibleNumber,
} from './format';

export type CsvFieldKind = 'text' | 'number' | 'integer' | 'date' | 'boolean' | 'phone';

export interface CsvFieldDef {
  key: string;
  label: string;
  aliases: string[];
  kind?: CsvFieldKind;
  required?: boolean;
}

const STORAGE_PREFIX = 'hishabdesk_csv_map_v1_';

function normToken(raw: string): string {
  return normalizeDigitsToAscii(String(raw || ''))
    .toLowerCase()
    .replace(/[_./\\\-()[\]{}:;,'"+]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

/**
 * Shared multilingual synonym catalog covering Tally, Zoho, QuickBooks, Shopify,
 * WooCommerce, Odoo, Loyverse, Square, ShopUp, RedX, Excel, and Bangla/Hindi/Urdu headers.
 */
const SYNONYM_GROUPS: Array<{
  keys: string[];
  aliases: string[];
  kind?: CsvFieldKind;
}> = [
  {
    keys: ['sku', 'item code', 'product code'],
    aliases: ['sku', 'item code', 'product code', 'prod code', 'code', 'article', 'ref code', 'model code', 'part no', 'part number', 'item id', 'product id', 'কোড', 'প্রোডাক্ট কোড', 'আইটেম কোড', 'এসকেইউ'],
  },
  {
    keys: ['barcode', 'ean', 'upc'],
    aliases: ['barcode', 'bar code', 'ean', 'ean13', 'upc', 'isbn', 'gtin', 'qr', 'scan code', 'বারকোড', 'बारकोड'],
  },
  {
    keys: ['brand', 'company', 'make'],
    aliases: ['brand', 'company', 'make', 'manufacturer', 'vendor brand', 'oem', 'label', 'ব্র্যান্ড', 'কোম্পানি', 'ब्रांड'],
  },
  {
    keys: ['model', 'product', 'product name', 'item name', 'title', 'item summary'],
    aliases: ['model', 'model name', 'product', 'product name', 'item', 'item name', 'item title', 'title', 'description', 'goods', 'particulars', 'particular', 'product title', 'name of item', 'item summary', 'পণ্য', 'পণ্যের নাম', 'নাম', 'মডেল', 'আইটেম', 'বিবরণ', 'उत्पाद', 'वस्तु'],
  },
  {
    keys: ['category', 'part type', 'type', 'group'],
    aliases: ['category', 'part type', 'product type', 'type', 'group', 'item group', 'sub category', 'subcategory', 'department', 'class', 'section', 'ক্যাটাগরি', 'ধরন', 'গ্রুপ', 'বিভাগ', 'श्रेणी'],
  },
  {
    keys: ['variant', 'grade', 'quality', 'size', 'pack'],
    aliases: ['variant', 'quality grade', 'quality', 'grade', 'size', 'pack', 'packing', 'spec', 'specification', 'option', 'color', 'colour', 'model variant', 'গ্রেড', 'কোয়ালিটি', 'সাইজ', 'ভ্যারিয়েন্ট', 'কালার', 'রং'],
  },
  {
    keys: ['rack', 'bin', 'shelf', 'location'],
    aliases: ['rack', 'bin', 'shelf', 'location', 'rack location', 'rack no', 'aisle', 'slot', 'store location', 'র‍্যাক', 'তাক', 'লোকেশন'],
  },
  {
    keys: ['rmb', 'china rmb', 'foreign price', 'yuan'],
    aliases: ['rmb', 'china rmb', 'cny', 'yuan', 'china price', 'fob', 'import price', 'supplier rmb', 'আরএমবি', 'চায়না দাম'],
    kind: 'number',
  },
  {
    keys: ['rate', 'rmb rate', 'exchange rate'],
    aliases: ['exchange rate', 'rmb rate', 'rate', 'fx rate', 'conversion rate', 'dollar rate', 'currency rate', 'রেট', 'ডলার রেট'],
    kind: 'number',
  },
  {
    keys: ['cost', 'landed', 'buy', 'purchase price', 'unit cost'],
    aliases: ['landed', 'landed cost', 'landed bdt', 'cost', 'cost bdt', 'cost price', 'buy', 'buy price', 'buying price', 'purchase price', 'unit cost', 'purchase rate', 'cp', 'cogs', 'tp', 'ক্রয়', 'ক্রয় মূল্য', 'কেনা দাম', 'খরচ দাম', 'কস্ট', 'लागत', 'खरीद मूल्य'],
    kind: 'number',
  },
  {
    keys: ['wholesale', 'dealer price', 'trade price'],
    aliases: ['wholesale', 'wholesale bdt', 'wholesale price', 'dealer price', 'trade price', 'wp', 'bulk price', 'distributor price', 'পাইকারি', 'পাইকারি দাম', 'ডিলার রেট', 'থোক মূল্য'],
    kind: 'number',
  },
  {
    keys: ['retail', 'mrp', 'sale price', 'selling price', 'unit price'],
    aliases: ['retail', 'retail bdt', 'retail price', 'mrp', 'sale price', 'selling price', 'sales price', 'unit price', 'price', 'sp', 'rate', 'বিক্রয়', 'বিক্রয় মূল্য', 'খুচরা', 'খুচরা দাম', 'দাম', 'মূল্য', 'এমআরপি', 'বিক্রি', 'बिक्री मूल्य', 'कीमत'],
    kind: 'number',
  },
  {
    keys: ['stock', 'qty', 'quantity', 'opening stock'],
    aliases: ['stock', 'stock qty', 'qty', 'quantity', 'opening stock', 'current stock', 'on hand', 'in stock', 'available qty', 'balance qty', 'pcs', 'count', 'inventory', 'closing stock', 'স্টক', 'পরিমাণ', 'মজুদ', 'সংখ্যা', 'পিস', 'मात्रा', 'स्टॉक'],
    kind: 'integer',
  },
  {
    keys: ['warranty', 'warranty days'],
    aliases: ['warranty', 'warranty days', 'guarantee', 'warrenty', 'warranty period', 'ওয়ারেন্টি', 'গ্যারান্টি', 'মেয়াদ দিন'],
    kind: 'integer',
  },
  {
    keys: ['batch', 'lot'],
    aliases: ['batch', 'batch no', 'lot', 'lot no', 'batch number', 'mfg no', 'ব্যাচ', 'লট'],
  },
  {
    keys: ['expiry', 'expire', 'exp'],
    aliases: ['expiry', 'expiry date', 'expire', 'exp date', 'exp', 'expiration', 'best before', 'valid till', 'মেয়াদ', 'এক্সপায়ারি'],
    kind: 'date',
  },
  {
    keys: ['serial', 'imei', 'track serial'],
    aliases: ['serial', 'track serial', 'imei', 'sn', 'serial no', 'serial tracking', 'has serial', 'সিরিয়াল', 'আইএমইআই'],
    kind: 'boolean',
  },
  {
    keys: ['name', 'customer name', 'supplier name', 'party', 'contact'],
    aliases: ['name', 'full name', 'customer name', 'dealer name', 'client name', 'supplier name', 'vendor name', 'party', 'party name', 'contact name', 'account name', 'holder', 'person', 'নাম', 'কাস্টমার', 'গ্রাহক', 'ডিলার', 'সাপ্লায়ার', 'পার্টি', 'নাম/পার্টি', 'ग्राहक', 'नाम'],
  },
  {
    keys: ['shop', 'shop name', 'business', 'store'],
    aliases: ['shop', 'shop name', 'store', 'store name', 'business', 'business name', 'company name', 'firm', 'organization', 'org', 'enterprise', 'দোকান', 'দোকানের নাম', 'প্রতিষ্ঠান', 'ব্যবসা'],
  },
  {
    keys: ['phone', 'mobile', 'tel'],
    aliases: ['phone', 'mobile', 'cell', 'contact no', 'phone number', 'mobile number', 'tel', 'telephone', 'whatsapp', 'number', 'মোবাইল', 'ফোন', 'নাম্বার', 'নম্বর', 'যোগাযোগ', 'मोबाइल', 'फ़ोन'],
    kind: 'phone',
  },
  {
    keys: ['district', 'city', 'area', 'zone'],
    aliases: ['district', 'city', 'town', 'area', 'zone', 'division', 'region', 'state', 'zilla', 'জেলা', 'শহর', 'এলাকা', 'জোন', 'जिला', 'शहर'],
  },
  {
    keys: ['address', 'street'],
    aliases: ['address', 'street', 'full address', 'billing address', 'shipping address', 'addr', 'ঠিকানা', 'पता'],
  },
  {
    keys: ['courier', 'transport'],
    aliases: ['courier', 'courier name', 'transport', 'delivery', 'shipping', 'carrier', 'logistics', 'কুরিয়ার', 'ট্রান্সপোর্ট', 'ডেলিভারি'],
  },
  {
    keys: ['tier', 'customer group', 'segment'],
    aliases: ['tier', 'customer tier', 'customer group', 'segment', 'level', 'rank', 'membership', 'গ্রুপ', 'টিয়ার'],
  },
  {
    keys: ['credit limit', 'limit'],
    aliases: ['credit limit', 'limit', 'max due', 'due limit', 'credit cap', 'ক্রেডিট লিমিট', 'বাকির সীমা', 'লিমিট'],
    kind: 'number',
  },
  {
    keys: ['due', 'current due', 'opening due', 'balance', 'payable', 'receivable'],
    aliases: ['current due', 'opening due', 'due', 'due amount', 'balance', 'outstanding', 'payable', 'receivable', 'pending', 'arrears', 'closing balance', 'net due', 'বাকি', 'বকেয়া', 'পাওনা', 'দেনা', 'ব্যালেন্স', 'बकाया'],
    kind: 'number',
  },
  {
    keys: ['total purchased', 'total', 'amount', 'grand total'],
    aliases: ['total purchased', 'total purchase', 'amount', 'total', 'grand total', 'net amount', 'value', 'sum', 'total bdt', 'bill amount', 'মোট', 'টাকা', 'পরিমাণ টাকা', 'মোট ক্রয়', 'রাশি', 'कुल', 'राशि'],
    kind: 'number',
  },
  {
    keys: ['paid', 'paid amount', 'received'],
    aliases: ['paid', 'paid amount', 'received', 'payment', 'deposit', 'advance', 'cash paid', 'collected', 'পরিশোধ', 'জমা', 'পেমেন্ট', 'প্রাপ্ত'],
    kind: 'number',
  },
  {
    keys: ['discount', 'less'],
    aliases: ['discount', 'disc', 'less', 'rebate', 'offer', 'deduction', 'ছাড়', 'ডিসকাউন্ট', 'কম'],
    kind: 'number',
  },
  {
    keys: ['courier charge', 'shipping charge', 'delivery charge'],
    aliases: ['courier charge', 'shipping charge', 'delivery charge', 'freight', 'carriage', 'shipping cost', 'কুরিয়ার চার্জ', 'ডেলিভারি চার্জ', 'ভাড়া'],
    kind: 'number',
  },
  {
    keys: ['method', 'payment method', 'wallet', 'account'],
    aliases: ['payment method', 'method', 'pay mode', 'mode', 'wallet', 'channel', 'bank', 'medium', 'মাধ্যম', 'পেমেন্ট মাধ্যম', 'বিকাশ', 'নগদ', 'ক্যাশ'],
  },
  {
    keys: ['memo', 'invoice', 'bill no', 'reference', 'ref', 'tracking'],
    aliases: ['memo', 'memo no', 'invoice', 'invoice no', 'invoice number', 'bill no', 'voucher', 'voucher no', 'receipt no', 'reference', 'reference no', 'ref no', 'ref', 'trx', 'trxid', 'tracking', 'tracking no', 'shipment no', 'মেমো', 'ইনভয়েস', 'বিল নং', 'রেফারেন্স', 'ভাউচার'],
  },
  {
    keys: ['date', 'due date', 'invoice date'],
    aliases: ['date', 'due date', 'invoice date', 'sale date', 'purchase date', 'entry date', 'transaction date', 'created at', 'created', 'order date', 'তারিখ', 'শেষ তারিখ', 'दिनांक'],
    kind: 'date',
  },
  {
    keys: ['carton', 'cartons', 'ctn', 'boxes'],
    aliases: ['carton', 'cartons', 'ctn', 'box count', 'boxes', 'packages', 'কার্টন', 'বক্স'],
    kind: 'integer',
  },
  {
    keys: ['weight', 'kg'],
    aliases: ['weight', 'weight kg', 'kg', 'gross weight', 'net weight', 'ওজন', 'কেজি'],
    kind: 'number',
  },
  {
    keys: ['issue', 'problem', 'reason', 'complaint'],
    aliases: ['issue', 'issue type', 'problem', 'reason', 'complaint', 'defect', 'fault', 'সমস্যা', 'কারণ', 'অভিযোগ'],
  },
  {
    keys: ['status', 'state'],
    aliases: ['status', 'state', 'stage', 'condition', 'অবস্থা', 'স্ট্যাটাস'],
  },
  {
    keys: ['notes', 'note', 'remark', 'remarks', 'comment'],
    aliases: ['notes', 'note', 'remark', 'remarks', 'comment', 'comments', 'details', 'info', 'মন্তব্য', 'নোট', 'বিস্তারিত', 'टिप्पणी'],
  },
];

export const INVENTORY_CSV_FIELDS: CsvFieldDef[] = [
  {
    key: 'sku',
    label: 'SKU / Code',
    aliases: ['sku', 'item code', 'product code', 'prod code', 'code', 'part no', 'article', 'id', 'কোড', 'প্রোডাক্ট কোড', 'এসকেইউ'],
  },
  {
    key: 'barcode',
    label: 'Barcode / EAN',
    aliases: ['barcode', 'bar code', 'ean', 'ean13', 'upc', 'gtin', 'qr', 'বারকোড'],
  },
  {
    key: 'brand',
    label: 'Brand / Company',
    aliases: ['brand', 'company', 'make', 'manufacturer', 'vendor', 'ব্র্যান্ড', 'কোম্পানি'],
  },
  {
    key: 'modelName',
    label: 'Product / Model Name *',
    required: true,
    aliases: ['model', 'model name', 'product name', 'product', 'item name', 'item', 'title', 'name', 'description', 'particulars', 'goods', 'পণ্যের নাম', 'পণ্য', 'মডেল', 'নাম', 'আইটেম', 'उत्पाद', 'वस्तु'],
  },
  {
    key: 'partType',
    label: 'Category / Type',
    aliases: ['category', 'part type', 'type', 'group', 'item group', 'subcategory', 'department', 'class', 'ক্যাটাগরি', 'ধরন', 'গ্রুপ'],
  },
  {
    key: 'qualityGrade',
    label: 'Variant / Grade / Size',
    aliases: ['grade', 'quality grade', 'quality', 'variant', 'size', 'pack', 'packing', 'spec', 'option', 'color', 'colour', 'গ্রেড', 'কোয়ালিটি', 'সাইজ', 'ভ্যারিয়েন্ট'],
  },
  {
    key: 'rackLocation',
    label: 'Rack / Shelf / Bin',
    aliases: ['rack', 'rack location', 'bin', 'shelf', 'location', 'slot', 'aisle', 'র‍্যাক', 'তাক', 'লোকেশন'],
  },
  {
    key: 'chinaPriceRmb',
    label: 'Foreign / RMB Price',
    kind: 'number',
    aliases: ['rmb', 'china rmb', 'cny', 'yuan', 'china price', 'fob', 'import price', 'আরএমবি', 'চায়না দাম'],
  },
  {
    key: 'landedCostBdt',
    label: 'Cost / Buy Price',
    kind: 'number',
    aliases: ['landed', 'landed cost', 'landed bdt', 'cost', 'cost bdt', 'cost price', 'buy', 'buy price', 'buying price', 'purchase price', 'unit cost', 'purchase rate', 'cp', 'cogs', 'ক্রয়', 'ক্রয় মূল্য', 'কেনা দাম', 'কস্ট'],
  },
  {
    key: 'wholesalePrice',
    label: 'Wholesale / Dealer Price',
    kind: 'number',
    aliases: ['wholesale', 'wholesale bdt', 'wholesale price', 'dealer price', 'trade price', 'wp', 'bulk price', 'distributor price', 'পাইকারি', 'পাইকারি দাম', 'ডিলার রেট'],
  },
  {
    key: 'retailPrice',
    label: 'Retail / MRP / Sale Price',
    kind: 'number',
    aliases: ['retail', 'retail bdt', 'retail price', 'mrp', 'sale price', 'selling price', 'sales price', 'unit price', 'price', 'sp', 'বিক্রয়', 'বিক্রয় মূল্য', 'খুচরা', 'খুচরা দাম', 'দাম', 'মূল্য', 'এমআরপি'],
  },
  {
    key: 'stockQty',
    label: 'Stock Qty',
    kind: 'integer',
    aliases: ['stock', 'stock qty', 'qty', 'quantity', 'opening stock', 'current stock', 'on hand', 'in stock', 'available qty', 'balance qty', 'inventory', 'closing stock', 'pcs', 'count', 'স্টক', 'পরিমাণ', 'মজুদ', 'সংখ্যা'],
  },
  {
    key: 'warrantyDays',
    label: 'Warranty Days',
    kind: 'integer',
    aliases: ['warranty', 'warranty days', 'guarantee', 'warrenty', 'ওয়ারেন্টি', 'গ্যারান্টি'],
  },
  {
    key: 'batchNo',
    label: 'Batch / Lot No',
    aliases: ['batch', 'batch no', 'lot', 'lot no', 'batch number', 'ব্যাচ', 'লট'],
  },
  {
    key: 'expiryDate',
    label: 'Expiry Date',
    kind: 'date',
    aliases: ['expiry', 'expiry date', 'expire', 'exp date', 'exp', 'expiration', 'best before', 'মেয়াদ', 'এক্সপায়ারি'],
  },
  {
    key: 'trackSerial',
    label: 'Track Serial / IMEI',
    kind: 'boolean',
    aliases: ['serial', 'track serial', 'imei', 'serial no', 'serial tracking', 'has serial', 'সিরিয়াল', 'আইএমইআই'],
  },
];

/**
 * Generates CsvFieldDef entries for any generic templateHeaders array used by CsvImportModal.
 */
export function inferFieldsFromTemplateHeaders(templateHeaders: string[]): CsvFieldDef[] {
  return templateHeaders.map((header) => {
    const hNorm = normToken(header);
    let bestGroup: (typeof SYNONYM_GROUPS)[number] | undefined;
    let bestScore = 0;

    for (const g of SYNONYM_GROUPS) {
      for (const k of g.keys) {
        let sc = 0;
        if (hNorm === k) sc = 1000 + k.length;
        else if (hNorm.includes(k)) sc = 500 + k.length;
        if (sc > bestScore) {
          bestScore = sc;
          bestGroup = g;
        }
      }
    }

    let kind: CsvFieldKind = bestGroup?.kind || 'text';
    if (/date|expiry|exp\b|তারিখ/.test(hNorm)) kind = 'date';
    else if (!bestGroup?.kind) {
      if (/phone|mobile|tel|whatsapp|ফোন|মোবাইল/.test(hNorm)) kind = 'phone';
      else if (/qty|quantity|carton|days|count|warranty|stock|পরিমাণ|স্টক/.test(hNorm)) kind = 'integer';
      else if (/price|cost|amount|due|paid|total|discount|charge|limit|rate|rmb|bdt|kg|weight|দাম|মূল্য|মোট|বাকি/.test(hNorm)) {
        kind = 'number';
      } else if (/serial|active|enabled|track/.test(hNorm)) {
        kind = 'boolean';
      }
    }

    const aliases = Array.from(
      new Set([header, hNorm, ...(bestGroup?.aliases || [])].filter(Boolean))
    );

    return {
      key: header,
      label: header,
      aliases,
      kind,
    };
  });
}

function scoreHeaderMatch(headerRaw: string, field: CsvFieldDef): number {
  const h = normToken(headerRaw);
  if (!h) return 0;

  let best = 0;
  const candidates = [field.label, field.key, ...field.aliases];
  const hWords = new Set(h.split(' ').filter((w) => w.length >= 2));

  for (const rawAlias of candidates) {
    const a = normToken(rawAlias);
    if (!a) continue;

    if (h === a) {
      return 100;
    }
    if (h.replace(/\s+/g, '') === a.replace(/\s+/g, '')) {
      best = Math.max(best, 92);
      continue;
    }
    if (h.includes(a) && a.length >= 3) {
      best = Math.max(best, 76 + Math.min(12, a.length));
      continue;
    }
    if (a.includes(h) && h.length >= 3) {
      best = Math.max(best, 64 + Math.min(10, h.length));
      continue;
    }
    const aWords = a.split(' ').filter((w) => w.length >= 2);
    if (aWords.length > 0 && hWords.size > 0) {
      const overlap = aWords.filter((w) => hWords.has(w)).length;
      if (overlap > 0) {
        best = Math.max(best, Math.round((overlap / Math.max(aWords.length, 1)) * 58));
      }
    }
  }
  return best;
}

/**
 * Scans the first up to 6 rows to locate the true column header row
 * (handles exported reports that start with Company Name / Date banner rows).
 */
export function detectLikelyHeaderRow(
  rows: string[][],
  fields: CsvFieldDef[]
): { headerRowIndex: number; hasHeader: boolean; confidence: number } {
  if (rows.length === 0) return { headerRowIndex: 0, hasHeader: false, confidence: 0 };

  const scanCount = Math.min(6, rows.length);
  let bestRowIdx = 0;
  let bestMatchedFields = 0;
  let bestTotalScore = 0;

  for (let rIdx = 0; rIdx < scanCount; rIdx += 1) {
    const row = rows[rIdx];
    const nonEmpty = row.filter((c) => c.trim().length > 0);
    if (nonEmpty.length === 0) continue;

    // Numeric-heavy rows are data rows, not headers
    const numericCount = nonEmpty.filter((c) => {
      const ascii = normalizeDigitsToAscii(c).replace(/[৳₹$€£¥,.\-\s/+%()]/g, '');
      return ascii.length > 0 && /^\d+$/.test(ascii);
    }).length;
    if (nonEmpty.length >= 2 && numericCount / nonEmpty.length > 0.6) continue;

    let matched = 0;
    let totalScore = 0;
    const usedCols = new Set<number>();

    for (const f of fields) {
      let colBest = 0;
      let colBestIdx = -1;
      row.forEach((cell, cIdx) => {
        if (usedCols.has(cIdx)) return;
        const sc = scoreHeaderMatch(cell, f);
        if (sc > colBest) {
          colBest = sc;
          colBestIdx = cIdx;
        }
      });
      if (colBest >= 55 && colBestIdx >= 0) {
        matched += 1;
        totalScore += colBest;
        usedCols.add(colBestIdx);
      }
    }

    if (
      matched > bestMatchedFields ||
      (matched === bestMatchedFields && totalScore > bestTotalScore)
    ) {
      bestMatchedFields = matched;
      bestTotalScore = totalScore;
      bestRowIdx = rIdx;
    }
  }

  const hasHeader = bestMatchedFields >= 1 && bestTotalScore >= 60;
  return {
    headerRowIndex: hasHeader ? bestRowIdx : 0,
    hasHeader,
    confidence: Math.min(100, Math.round((bestMatchedFields / Math.max(1, Math.min(fields.length, 6))) * 100)),
  };
}

/**
 * Greedily assigns the best matching CSV column index to each target field without conflicts.
 * Returns Record<field.key, colIndex | -1>.
 */
export function autoMapHeaders(
  headers: string[],
  fields: CsvFieldDef[],
  hasHeader: boolean
): Record<string, number> {
  const result: Record<string, number> = {};
  fields.forEach((f) => {
    result[f.key] = -1;
  });

  if (!hasHeader || headers.length === 0) {
    // Positional fallback when no header row exists
    fields.forEach((f, idx) => {
      result[f.key] = idx < headers.length ? idx : -1;
    });
    return result;
  }

  const pairs: Array<{ fieldKey: string; colIdx: number; score: number }> = [];
  for (const field of fields) {
    headers.forEach((h, colIdx) => {
      const score = scoreHeaderMatch(h, field);
      if (score >= 48) {
        pairs.push({ fieldKey: field.key, colIdx, score });
      }
    });
  }

  pairs.sort((a, b) => b.score - a.score);
  const usedFields = new Set<string>();
  const usedCols = new Set<number>();

  for (const p of pairs) {
    if (usedFields.has(p.fieldKey) || usedCols.has(p.colIdx)) continue;
    result[p.fieldKey] = p.colIdx;
    usedFields.add(p.fieldKey);
    usedCols.add(p.colIdx);
  }

  return result;
}

export function normalizeCellForField(raw: string, field?: CsvFieldDef): string {
  const trimmed = String(raw ?? '').trim();
  if (!trimmed) return '';
  if (!field?.kind || field.kind === 'text') return trimmed;

  if (field.kind === 'number') {
    const n = parseFlexibleNumber(trimmed);
    return Number.isFinite(n) ? String(n) : '';
  }
  if (field.kind === 'integer') {
    const n = Math.round(parseFlexibleNumber(trimmed));
    return Number.isFinite(n) ? String(n) : '';
  }
  if (field.kind === 'date') {
    return normalizeFlexibleDate(trimmed);
  }
  if (field.kind === 'boolean') {
    const low = normToken(trimmed);
    if (['yes', 'y', 'true', '1', 'on', 'হ্যাঁ', 'হ্যা', 'জি', 'हां'].includes(low)) return 'yes';
    if (['no', 'n', 'false', '0', 'off', 'না', 'नहीं'].includes(low)) return 'no';
    return trimmed;
  }
  if (field.kind === 'phone') {
    return normalizeDigitsToAscii(trimmed).replace(/[^0-9+]/g, '');
  }
  return trimmed;
}

export function remapRowsToTemplate(
  dataRows: string[][],
  mapping: Record<string, number>,
  fields: CsvFieldDef[],
  fallbacks?: Record<string, string>
): string[][] {
  return dataRows.map((row) =>
    fields.map((field) => {
      const colIdx = mapping[field.key];
      const rawVal = typeof colIdx === 'number' && colIdx >= 0 ? row[colIdx] ?? '' : '';
      const normalized = normalizeCellForField(rawVal, field);
      if (normalized) return normalized;
      const fb = fallbacks?.[field.key];
      return fb !== undefined ? fb : '';
    })
  );
}

export function saveCsvMappingPreset(
  presetKey: string,
  headers: string[],
  mapping: Record<string, number>
): void {
  try {
    const byHeaderName: Record<string, string> = {};
    for (const [fieldKey, colIdx] of Object.entries(mapping)) {
      if (colIdx >= 0 && headers[colIdx]) {
        byHeaderName[fieldKey] = normToken(headers[colIdx]);
      } else {
        byHeaderName[fieldKey] = '__SKIP__';
      }
    }
    localStorage.setItem(`${STORAGE_PREFIX}${presetKey}`, JSON.stringify(byHeaderName));
  } catch {
    // ignore storage errors
  }
}

export function applySavedCsvMappingPreset(
  presetKey: string,
  headers: string[],
  fields: CsvFieldDef[],
  autoMap: Record<string, number>
): Record<string, number> | null {
  try {
    const raw = localStorage.getItem(`${STORAGE_PREFIX}${presetKey}`);
    if (!raw) return null;
    const saved = JSON.parse(raw) as Record<string, string>;
    if (!saved || typeof saved !== 'object') return null;

    const normHeaders = headers.map((h) => normToken(h));
    const merged: Record<string, number> = { ...autoMap };
    let appliedCount = 0;

    for (const f of fields) {
      const targetName = saved[f.key];
      if (!targetName) continue;
      if (targetName === '__SKIP__') {
        continue;
      }
      const idx = normHeaders.findIndex((h) => h === targetName);
      if (idx >= 0) {
        merged[f.key] = idx;
        appliedCount += 1;
      }
    }

    return appliedCount > 0 ? merged : null;
  } catch {
    return null;
  }
}

/**
 * Generates clean Excel-safe column label like A, B, C, ..., Z, AA
 */
export function excelColLetter(index: number): string {
  let n = index;
  let out = '';
  do {
    out = String.fromCharCode(65 + (n % 26)) + out;
    n = Math.floor(n / 26) - 1;
  } while (n >= 0);
  return out;
}
