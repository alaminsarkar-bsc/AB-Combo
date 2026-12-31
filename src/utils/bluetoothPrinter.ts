import type { SaleMemo, StoreSettings } from '../types';
import { formatDateTime } from './format';

export type ThermalWidth = '58mm' | '80mm';

interface BleCharacteristicLike {
  properties?: {
    write?: boolean;
    writeWithoutResponse?: boolean;
  };
  writeValueWithoutResponse?: (value: BufferSource) => Promise<void>;
  writeValue?: (value: BufferSource) => Promise<void>;
}

interface BleServiceLike {
  getCharacteristics: () => Promise<BleCharacteristicLike[]>;
}

interface BleServerLike {
  connected: boolean;
  connect: () => Promise<BleServerLike>;
  getPrimaryServices: () => Promise<BleServiceLike[]>;
}

interface BleDeviceLike {
  name?: string;
  gatt?: BleServerLike;
}

interface NavigatorBluetoothLike {
  bluetooth?: {
    requestDevice: (options: {
      acceptAllDevices?: boolean;
      optionalServices?: string[];
    }) => Promise<BleDeviceLike>;
  };
}

const KNOWN_PRINTER_SERVICES = [
  '000018f0-0000-1000-8000-00805f9b34fb',
  '0000ff00-0000-1000-8000-00805f9b34fb',
  '49535343-fe7d-4ae5-8fa9-9fafd205e455',
  'e7810a71-73ae-499d-8c15-faa9aef0c3f2',
  '0000ffe0-0000-1000-8000-00805f9b34fb',
  '0000af30-0000-1000-8000-00805f9b34fb',
];

let cachedDevice: BleDeviceLike | null = null;
let cachedCharacteristic: BleCharacteristicLike | null = null;

export function isWebBluetoothSupported(): boolean {
  if (typeof navigator === 'undefined') return false;
  return Boolean((navigator as unknown as NavigatorBluetoothLike).bluetooth);
}

export function getConnectedPrinterName(): string | null {
  if (!cachedDevice?.gatt?.connected || !cachedCharacteristic) return null;
  return cachedDevice.name || 'Bluetooth Printer';
}

export function disconnectBluetoothPrinter(): void {
  cachedCharacteristic = null;
  cachedDevice = null;
}

function toAscii(text: string): string {
  const safe = String(text || '')
    .replace(/৳/g, 'Tk ')
    .replace(/₹/g, 'Rs ')
    .replace(/₨/g, 'Rs ')
    .replace(/—|–/g, '-')
    .replace(/•|·/g, '|')
    .replace(/[“”]/g, '"')
    .replace(/[‘’]/g, "'")
    .replace(/[^\x20-\x7E\n]/g, '');
  return safe.trim();
}

export function hasNonAsciiScript(sale: SaleMemo, settings: StoreSettings): boolean {
  const sample = [
    settings.shopName,
    settings.address,
    sale.customerName,
    ...sale.items.map((it) => `${it.brand} ${it.modelName}`),
  ].join(' ');
  return /[^\x00-\x7F৳₹₨—–•·“”‘’]/.test(sample);
}

function wrapLine(text: string, width: number): string[] {
  const clean = toAscii(text);
  if (!clean) return [];
  const words = clean.split(/\s+/);
  const lines: string[] = [];
  let current = '';
  for (const w of words) {
    if (!current) {
      current = w.length > width ? w.slice(0, width) : w;
    } else if (current.length + 1 + w.length <= width) {
      current += ' ' + w;
    } else {
      lines.push(current);
      current = w.length > width ? w.slice(0, width) : w;
    }
  }
  if (current) lines.push(current);
  return lines;
}

function leftRight(left: string, right: string, width: number): string {
  const l = toAscii(left);
  const r = toAscii(right);
  const gap = width - l.length - r.length;
  if (gap >= 1) return l + ' '.repeat(gap) + r;
  const maxLeft = Math.max(1, width - r.length - 1);
  return l.slice(0, maxLeft) + ' ' + r;
}

function buildMoney(amount: number, symbol: string): string {
  const safeSym = symbol === '৳' ? 'Tk' : symbol === '₹' || symbol === '₨' ? 'Rs' : toAscii(symbol) || 'Tk';
  const rounded = Math.round(Number(amount) || 0);
  return `${safeSym} ${rounded.toLocaleString('en-US')}`;
}

function encodeQrCommands(data: string): number[] {
  const url = toAscii(data);
  if (!url || url.length > 220) return [];
  const bytes = Array.from(new TextEncoder().encode(url));
  const storeLen = bytes.length + 3;
  const pL = storeLen & 0xff;
  const pH = (storeLen >> 8) & 0xff;
  return [
    0x1d, 0x28, 0x6b, 0x04, 0x00, 0x31, 0x41, 0x32, 0x00, // Model 2
    0x1d, 0x28, 0x6b, 0x03, 0x00, 0x31, 0x43, 0x04,       // Size 4
    0x1d, 0x28, 0x6b, 0x03, 0x00, 0x31, 0x45, 0x30,       // ECC L
    0x1d, 0x28, 0x6b, pL, pH, 0x31, 0x50, 0x30, ...bytes, // Store
    0x1d, 0x28, 0x6b, 0x03, 0x00, 0x31, 0x51, 0x30,       // Print
    0x0a,
  ];
}

export function buildEscPosReceipt(params: {
  sale: SaleMemo;
  settings: StoreSettings;
  width: ThermalWidth;
  currencySymbol: string;
  verifyUrl?: string;
  isQuotation?: boolean;
}): Uint8Array {
  const { sale, settings, width, currencySymbol, verifyUrl, isQuotation } = params;
  const cols = width === '58mm' ? 32 : 48;
  const divider = '-'.repeat(cols);
  const dblDivider = '='.repeat(cols);
  const out: number[] = [];
  const enc = new TextEncoder();

  const pushBytes = (arr: number[]) => out.push(...arr);
  const pushText = (s: string) => out.push(...Array.from(enc.encode(s)));
  const line = (s = '') => pushText(s + '\n');

  // Init printer
  pushBytes([0x1b, 0x40]);
  // Center + Bold + Double height for shop name
  pushBytes([0x1b, 0x61, 0x01, 0x1b, 0x45, 0x01, 0x1d, 0x21, 0x11]);
  const shopLines = wrapLine(settings.shopName || 'HishabDesk', Math.floor(cols / 2));
  shopLines.forEach((l) => line(l));
  pushBytes([0x1d, 0x21, 0x00, 0x1b, 0x45, 0x00]);

  if (settings.address) {
    wrapLine(settings.address, cols).forEach((l) => line(l));
  }
  if (settings.phone) line(toAscii(`Tel: ${settings.phone}`));
  if (settings.tradeLicense) line(toAscii(`License/BIN: ${settings.tradeLicense}`));

  pushBytes([0x1b, 0x45, 0x01]);
  line(isQuotation ? 'QUOTATION / ESTIMATE' : sale.saleType === 'wholesale' ? 'WHOLESALE MEMO' : 'CASH MEMO');
  pushBytes([0x1b, 0x45, 0x00]);

  // Left align body
  pushBytes([0x1b, 0x61, 0x00]);
  line(dblDivider);
  line(leftRight(`No: ${sale.memoNo}`, formatDateTime(sale.createdAt), cols));
  line(leftRight('Customer:', sale.customerName || 'Walk-in', cols));
  if (sale.customerPhone) line(leftRight('Phone:', sale.customerPhone, cols));
  if (sale.branchName) line(leftRight('Branch:', sale.branchName, cols));
  line(divider);
  line(leftRight('Item (Qty x Rate)', 'Total', cols));
  line(divider);

  for (const item of sale.items) {
    const title = toAscii(`${item.brand ? item.brand + ' ' : ''}${item.modelName || 'Item'}`) || 'Item';
    wrapLine(title, cols).forEach((l) => line(l));
    const unit = item.unitLabel ? ` ${toAscii(item.unitLabel)}` : '';
    const detail = `  ${item.qty}${unit} x ${Math.round(item.unitPrice || 0)}`;
    const rowTotal = buildMoney(item.lineTotal, currencySymbol);
    line(leftRight(detail, rowTotal, cols));
  }

  line(divider);
  line(leftRight('Subtotal', buildMoney(sale.subtotal, currencySymbol), cols));
  if (sale.discount > 0) {
    line(leftRight('Discount', '-' + buildMoney(sale.discount, currencySymbol), cols));
  }
  if ((sale.loyaltyDiscountAmount || 0) > 0) {
    line(leftRight('Loyalty Redeemed', '-' + buildMoney(sale.loyaltyDiscountAmount || 0, currencySymbol), cols));
  }
  if ((sale.vatAmount || 0) > 0) {
    line(leftRight(`Tax/VAT (${sale.vatPercent || 0}%)`, buildMoney(sale.vatAmount || 0, currencySymbol), cols));
  }
  if (sale.courierCharge > 0) {
    line(leftRight('Courier Fee', buildMoney(sale.courierCharge, currencySymbol), cols));
  }
  if (sale.previousDue > 0) {
    line(leftRight('Previous Due', buildMoney(sale.previousDue, currencySymbol), cols));
  }

  line(dblDivider);
  pushBytes([0x1b, 0x45, 0x01, 0x1d, 0x21, 0x01]);
  line(leftRight('GRAND TOTAL', buildMoney(sale.grandTotal, currencySymbol), cols));
  pushBytes([0x1d, 0x21, 0x00, 0x1b, 0x45, 0x00]);

  if (!isQuotation) {
    line(leftRight(`Paid (${sale.paymentMethod})`, buildMoney(sale.paidAmount, currencySymbol), cols));
    pushBytes([0x1b, 0x45, 0x01]);
    line(leftRight('Closing Due', buildMoney(sale.dueAmount, currencySymbol), cols));
    pushBytes([0x1b, 0x45, 0x00]);
  }
  line(divider);

  // Center footer + optional QR verify code
  pushBytes([0x1b, 0x61, 0x01]);
  if (verifyUrl) {
    const qrBytes = encodeQrCommands(verifyUrl);
    if (qrBytes.length > 0) {
      line('Scan to Verify Memo:');
      pushBytes(qrBytes);
    }
  }
  if (settings.memoFooterText) {
    wrapLine(settings.memoFooterText, cols).forEach((l) => line(l));
  }
  line('Powered by HishabDesk');
  // Feed & partial cut
  pushBytes([0x0a, 0x0a, 0x0a, 0x0a, 0x1d, 0x56, 0x41, 0x03]);

  return new Uint8Array(out);
}

export function buildEscPosTestPage(width: ThermalWidth, shopName: string): Uint8Array {
  const cols = width === '58mm' ? 32 : 48;
  const enc = new TextEncoder();
  const out: number[] = [];
  const line = (s = '') => out.push(...Array.from(enc.encode(s + '\n')));

  out.push(0x1b, 0x40); // Init
  out.push(0x1b, 0x61, 0x01, 0x1b, 0x45, 0x01, 0x1d, 0x21, 0x11);
  line(toAscii(shopName || 'HishabDesk').slice(0, Math.floor(cols / 2)));
  out.push(0x1d, 0x21, 0x00, 0x1b, 0x45, 0x00);
  line('='.repeat(cols));
  line(`BLUETOOTH TEST OK (${width})`);
  line(formatDateTime(new Date()));
  line('-'.repeat(cols));
  line('Ready for instant POS receipts');
  out.push(0x0a, 0x0a, 0x0a, 0x0a, 0x1d, 0x56, 0x41, 0x03);
  return new Uint8Array(out);
}

async function resolveWritableCharacteristic(device: BleDeviceLike): Promise<BleCharacteristicLike> {
  if (!device.gatt) {
    throw new Error('Selected device does not support Bluetooth GATT printing.');
  }
  const server = device.gatt.connected ? device.gatt : await device.gatt.connect();
  const services = await server.getPrimaryServices();
  for (const svc of services) {
    const chars = await svc.getCharacteristics();
    for (const ch of chars) {
      if (ch.properties?.writeWithoutResponse || ch.properties?.write) {
        return ch;
      }
    }
  }
  throw new Error('No writable thermal print characteristic found on this Bluetooth device.');
}

export async function connectBluetoothPrinter(): Promise<string> {
  if (!isWebBluetoothSupported()) {
    throw new Error(
      'Web Bluetooth is not supported in this browser. Please use Chrome/Edge on Android or Windows.'
    );
  }
  const bt = (navigator as unknown as NavigatorBluetoothLike).bluetooth!;
  const device = await bt.requestDevice({
    acceptAllDevices: true,
    optionalServices: KNOWN_PRINTER_SERVICES,
  });
  const ch = await resolveWritableCharacteristic(device);
  cachedDevice = device;
  cachedCharacteristic = ch;
  return device.name || 'Bluetooth Printer';
}

async function writeChunked(bytes: Uint8Array): Promise<void> {
  if (!cachedDevice) {
    await connectBluetoothPrinter();
  }
  if (!cachedDevice?.gatt?.connected || !cachedCharacteristic) {
    if (cachedDevice) {
      cachedCharacteristic = await resolveWritableCharacteristic(cachedDevice);
    } else {
      throw new Error('Bluetooth printer not connected.');
    }
  }
  const ch = cachedCharacteristic!;
  const canWriteNoResp = Boolean(ch.properties?.writeWithoutResponse && ch.writeValueWithoutResponse);
  let chunkSize = 100;

  for (let offset = 0; offset < bytes.length; ) {
    const slice = bytes.slice(offset, offset + chunkSize);
    try {
      if (canWriteNoResp && ch.writeValueWithoutResponse) {
        await ch.writeValueWithoutResponse(slice);
      } else if (ch.writeValue) {
        await ch.writeValue(slice);
      } else {
        throw new Error('Printer characteristic does not support write operations.');
      }
      offset += slice.length;
      await new Promise((r) => setTimeout(r, 15));
    } catch (err) {
      if (chunkSize > 20) {
        chunkSize = 20;
        continue;
      }
      throw err;
    }
  }
}

export async function sendEscPosToBluetoothPrinter(bytes: Uint8Array): Promise<string> {
  if (!getConnectedPrinterName()) {
    await connectBluetoothPrinter();
  }
  await writeChunked(bytes);
  return cachedDevice?.name || 'Bluetooth Printer';
}
