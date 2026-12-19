import { SaleMemo, StoreSettings } from '../types';

export interface DigitalMemoPayload {
  v: 1;
  /** Store name */
  s: string;
  /** Store phone */
  ph?: string;
  /** Store address */
  ad?: string;
  /** Memo number */
  m: string;
  /** Sale type */
  st: 'wholesale' | 'retail';
  /** Date string ISO/short */
  d: string;
  /** Customer name */
  cn: string;
  /** Customer phone */
  cp?: string;
  /** Subtotal */
  sub: number;
  /** Discount */
  dis: number;
  /** Courier charge */
  cou: number;
  /** Current bill net total */
  t: number;
  /** Previous due */
  pd: number;
  /** Grand total including previous due */
  gt: number;
  /** Paid amount */
  p: number;
  /** Due amount */
  u: number;
  /** Payment method */
  pm: string;
  /** Payment status */
  ps: string;
  /** Warranty notice */
  w?: string;
  /** Total item line count */
  ic: number;
  /** Compact items: [name, qty, unitPrice, lineTotal, serialNo, warrantyDays] */
  it: Array<[string, number, number, number, string, number]>;
}

function bytesToBase64Url(bytes: Uint8Array): string {
  let binary = '';
  for (let i = 0; i < bytes.length; i++) {
    binary += String.fromCharCode(bytes[i]);
  }
  return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

function base64UrlToBytes(input: string): Uint8Array {
  const padded = input.replace(/-/g, '+').replace(/_/g, '/');
  const padLen = (4 - (padded.length % 4)) % 4;
  const binary = atob(padded + '='.repeat(padLen));
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) {
    bytes[i] = binary.charCodeAt(i);
  }
  return bytes;
}

export function buildDigitalMemoPayload(sale: SaleMemo, settings: StoreSettings): DigitalMemoPayload {
  const createdMs =
    sale.createdAt && typeof sale.createdAt.toMillis === 'function'
      ? sale.createdAt.toMillis()
      : Date.now();
  const dateStr = new Date(createdMs).toISOString().slice(0, 10);
  const currentBillNet = sale.subtotal - sale.discount + sale.courierCharge;

  return {
    v: 1,
    s: (settings.shopName || 'HishabDesk Store').slice(0, 60),
    ph: (settings.phone || '').slice(0, 24),
    ad: (settings.address || '').slice(0, 80),
    m: sale.memoNo.slice(0, 32),
    st: sale.saleType,
    d: dateStr,
    cn: (sale.customerShop || sale.customerName || 'Customer').slice(0, 48),
    cp: (sale.customerPhone || '').slice(0, 20),
    sub: Math.round(sale.subtotal),
    dis: Math.round(sale.discount),
    cou: Math.round(sale.courierCharge),
    t: Math.round(currentBillNet),
    pd: Math.round(sale.previousDue || 0),
    gt: Math.round(sale.grandTotal),
    p: Math.round(sale.paidAmount),
    u: Math.round(sale.dueAmount),
    pm: sale.paymentMethod,
    ps: sale.paymentStatus,
    w: (settings.warrantyNotice || '').slice(0, 120),
    ic: sale.items.length,
    it: sale.items.slice(0, 8).map((item) => [
      `${item.brand} ${item.modelName}`.trim().slice(0, 38),
      item.qty,
      Math.round(item.unitPrice),
      Math.round(item.lineTotal),
      (item.serialNo || '').slice(0, 28),
      item.warrantyDays || 0,
    ]),
  };
}

export function encodeDigitalMemoUrl(sale: SaleMemo, settings: StoreSettings): string {
  const origin =
    typeof window !== 'undefined' && window.location?.origin
      ? window.location.origin
      : 'https://hishabdesk.app';
  const payload = buildDigitalMemoPayload(sale, settings);

  const encode = (p: DigitalMemoPayload) => {
    const json = JSON.stringify(p);
    const bytes = new TextEncoder().encode(json);
    return `${origin}/?verify=${bytesToBase64Url(bytes)}`;
  };

  let url = encode(payload);
  if (url.length <= 1700) return url;

  // Step 1: Drop lengthy warranty notice to preserve items & serials
  const trimmed: DigitalMemoPayload = { ...payload, w: undefined, ad: (payload.ad || '').slice(0, 40) };
  url = encode(trimmed);
  if (url.length <= 1700) return url;

  // Step 2: Progressively trim item rows so QR stays dense-safe & scannable on phone cameras
  while (trimmed.it.length > 1 && url.length > 1700) {
    trimmed.it = trimmed.it.slice(0, trimmed.it.length - 1);
    url = encode(trimmed);
  }
  return url;
}

export function decodeDigitalMemoParam(raw: string | null | undefined): DigitalMemoPayload | null {
  if (!raw || typeof raw !== 'string' || raw.length > 8000) return null;
  try {
    const bytes = base64UrlToBytes(raw);
    const json = new TextDecoder().decode(bytes);
    const parsed = JSON.parse(json) as Partial<DigitalMemoPayload>;
    if (
      parsed &&
      parsed.v === 1 &&
      typeof parsed.s === 'string' &&
      typeof parsed.m === 'string' &&
      typeof parsed.t === 'number' &&
      typeof parsed.p === 'number' &&
      typeof parsed.u === 'number' &&
      Array.isArray(parsed.it)
    ) {
      return {
        v: 1,
        s: parsed.s,
        ph: typeof parsed.ph === 'string' ? parsed.ph : undefined,
        ad: typeof parsed.ad === 'string' ? parsed.ad : undefined,
        m: parsed.m,
        st: parsed.st === 'wholesale' ? 'wholesale' : 'retail',
        d: typeof parsed.d === 'string' ? parsed.d : '',
        cn: typeof parsed.cn === 'string' ? parsed.cn : 'Customer',
        cp: typeof parsed.cp === 'string' ? parsed.cp : undefined,
        sub: typeof parsed.sub === 'number' ? parsed.sub : parsed.t,
        dis: typeof parsed.dis === 'number' ? parsed.dis : 0,
        cou: typeof parsed.cou === 'number' ? parsed.cou : 0,
        t: parsed.t,
        pd: typeof parsed.pd === 'number' ? parsed.pd : 0,
        gt: typeof parsed.gt === 'number' ? parsed.gt : parsed.t,
        p: parsed.p,
        u: parsed.u,
        pm: typeof parsed.pm === 'string' ? parsed.pm : 'Cash',
        ps: typeof parsed.ps === 'string' ? parsed.ps : 'paid',
        w: typeof parsed.w === 'string' ? parsed.w : undefined,
        ic: typeof parsed.ic === 'number' ? parsed.ic : parsed.it.length,
        it: parsed.it
          .slice(0, 12)
          .filter((row): row is [string, number, number, number, string, number] => Array.isArray(row) && row.length >= 4)
          .map((row) => [
            String(row[0] ?? '').slice(0, 60),
            Number(row[1] ?? 1),
            Number(row[2] ?? 0),
            Number(row[3] ?? 0),
            String(row[4] ?? '').slice(0, 40),
            Number(row[5] ?? 0),
          ]),
      };
    }
    return null;
  } catch {
    return null;
  }
}

export type ExpiryStatus = 'expired' | 'expiring_soon' | 'ok' | 'none';

export function getExpiryStatus(expiryDate?: string, soonDays = 60): ExpiryStatus {
  if (!expiryDate || !/^\d{4}-\d{2}-\d{2}$/.test(expiryDate.trim())) return 'none';
  const exp = new Date(`${expiryDate.trim()}T23:59:59`);
  if (Number.isNaN(exp.getTime())) return 'none';
  const now = new Date();
  const diffDays = Math.ceil((exp.getTime() - now.getTime()) / (1000 * 60 * 60 * 24));
  if (diffDays < 0) return 'expired';
  if (diffDays <= soonDays) return 'expiring_soon';
  return 'ok';
}

export function getDaysUntilExpiry(expiryDate?: string): number | null {
  if (!expiryDate || !/^\d{4}-\d{2}-\d{2}$/.test(expiryDate.trim())) return null;
  const exp = new Date(`${expiryDate.trim()}T23:59:59`);
  if (Number.isNaN(exp.getTime())) return null;
  const now = new Date();
  return Math.ceil((exp.getTime() - now.getTime()) / (1000 * 60 * 60 * 24));
}

export const REFERRAL_STORAGE_KEY = 'hishabdesk_ref_code';
export const REFERRAL_COMMISSION_RATE = 0.2;

export function normalizeReferralCode(code: string): string {
  return code.trim().toUpperCase().replace(/[^A-Z0-9-]/g, '').slice(0, 24);
}
