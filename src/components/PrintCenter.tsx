import { Bluetooth, MessageCircle, Printer, Receipt, ShieldCheck, Truck, X } from 'lucide-react';
import { QRCodeSVG } from 'qrcode.react';
import { useEffect, useMemo, useState } from 'react';
import type { Product, SaleMemo, StoreSettings } from '../types';
import {
  buildEscPosReceipt,
  buildEscPosTestPage,
  connectBluetoothPrinter,
  getConnectedPrinterName,
  hasNonAsciiScript,
  isWebBluetoothSupported,
  sendEscPosToBluetoothPrinter,
} from '../utils/bluetoothPrinter';
import { decodeDigitalMemoParam, encodeDigitalMemoUrl } from '../utils/digitalMemo';
import {
  amountInWords,
  buildMemoWhatsAppText,
  buildQuotationWhatsAppText,
  buildWhatsAppUrl,
  formatBdt,
  formatDateTime,
  getActiveCurrencySymbol,
} from '../utils/format';
import { useBackHandler } from '../hooks/useMobileBack';
import { BarcodeSvg } from './BarcodeTools';
import { DigitalMemoVerifyView } from './DigitalMemoVerifyView';

export type PrintFormat = 'a4' | 'a5' | 'thermal' | 'thermal58' | 'courier' | 'challan';

const PAGE_CSS_BY_FORMAT: Record<PrintFormat, string> = {
  a4: '@media print { @page { size: A4 portrait; margin: 8mm; } }',
  a5: '@media print { @page { size: A5 portrait; margin: 6mm; } }',
  thermal: '@media print { @page { size: 80mm auto; margin: 2mm; } }',
  thermal58: '@media print { @page { size: 58mm auto; margin: 1.5mm; } }',
  courier: '@media print { @page { size: 100mm 150mm; margin: 3mm; } }',
  challan: '@media print { @page { size: A4 portrait; margin: 8mm; } }',
};

interface PrintMemoModalProps {
  sale: SaleMemo | null;
  settings: StoreSettings;
  initialFormat?: PrintFormat;
  isQuotation?: boolean;
  onClose: () => void;
}

export function PrintMemoModal({
  sale,
  settings,
  initialFormat = 'a4',
  isQuotation = false,
  onClose,
}: PrintMemoModalProps) {
  const [format, setFormat] = useState<PrintFormat>(initialFormat);
  const [previewQrOpen, setPreviewQrOpen] = useState(false);
  const [btPrinterName, setBtPrinterName] = useState<string | null>(() => getConnectedPrinterName());
  const [btBusy, setBtBusy] = useState(false);
  const [btStatus, setBtStatus] = useState('');
  const [btError, setBtError] = useState('');

  useEffect(() => {
    setFormat(initialFormat);
    setBtStatus('');
    setBtError('');
  }, [initialFormat, sale?.id]);

  useBackHandler(previewQrOpen, () => setPreviewQrOpen(false));

  const verifyUrl = useMemo(
    () => (sale ? encodeDigitalMemoUrl(sale, settings) : ''),
    [sale, settings]
  );

  const verifyPayload = useMemo(() => {
    if (!verifyUrl) return null;
    try {
      const param = new URL(verifyUrl).searchParams.get('verify');
      return decodeDigitalMemoParam(param);
    } catch {
      return null;
    }
  }, [verifyUrl]);

  if (!sale) return null;

  if (previewQrOpen && verifyPayload) {
    return (
      <div className="fixed inset-0 z-50 overflow-y-auto bg-slate-50 dark:bg-slate-950">
        <DigitalMemoVerifyView memo={verifyPayload} onClose={() => setPreviewQrOpen(false)} />
      </div>
    );
  }

  const currentBillNet =
    sale.subtotal -
    sale.discount -
    (sale.loyaltyDiscountAmount || 0) +
    (sale.vatAmount || 0) +
    sale.courierCharge;

  return (
    <div className="print-modal-root fixed inset-0 z-50 bg-slate-950/75 overflow-y-auto p-3 sm:p-4 print:p-0 print:bg-white print:static">
      <style>{PAGE_CSS_BY_FORMAT[format]}</style>
      {/* Screen-only toolbar */}
      <div className="no-print max-w-4xl mx-auto mb-4 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-3 flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-1 p-1 bg-slate-100 dark:bg-slate-800 rounded-lg">
          <button
            type="button"
            onClick={() => setFormat('a4')}
            className={`px-2.5 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 flex items-center gap-1.5 ${
              format === 'a4'
                ? 'bg-white dark:bg-slate-950 text-slate-900 dark:text-white shadow-xs'
                : 'text-slate-600 dark:text-slate-300'
            }`}
          >
            <Printer className="w-3.5 h-3.5" />
            A4 Memo
          </button>
          <button
            type="button"
            onClick={() => setFormat('a5')}
            className={`px-2.5 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 flex items-center gap-1.5 ${
              format === 'a5'
                ? 'bg-white dark:bg-slate-950 text-slate-900 dark:text-white shadow-xs'
                : 'text-slate-600 dark:text-slate-300'
            }`}
          >
            <Printer className="w-3.5 h-3.5" />
            A5 Memo
          </button>
          <button
            type="button"
            onClick={() => setFormat('thermal')}
            className={`px-2.5 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 flex items-center gap-1.5 ${
              format === 'thermal'
                ? 'bg-white dark:bg-slate-950 text-slate-900 dark:text-white shadow-xs'
                : 'text-slate-600 dark:text-slate-300'
            }`}
          >
            <Receipt className="w-3.5 h-3.5" />
            80mm POS
          </button>
          <button
            type="button"
            onClick={() => setFormat('thermal58')}
            className={`px-2.5 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 flex items-center gap-1.5 ${
              format === 'thermal58'
                ? 'bg-white dark:bg-slate-950 text-slate-900 dark:text-white shadow-xs'
                : 'text-slate-600 dark:text-slate-300'
            }`}
          >
            <Receipt className="w-3.5 h-3.5" />
            58mm POS
          </button>
          <button
            type="button"
            onClick={() => setFormat('courier')}
            className={`px-2.5 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 flex items-center gap-1.5 ${
              format === 'courier'
                ? 'bg-white dark:bg-slate-950 text-slate-900 dark:text-white shadow-xs'
                : 'text-slate-600 dark:text-slate-300'
            }`}
          >
            <Truck className="w-3.5 h-3.5" />
            4×6 Courier
          </button>
          <button
            type="button"
            onClick={() => setFormat('challan')}
            className={`px-2.5 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 flex items-center gap-1.5 ${
              format === 'challan'
                ? 'bg-white dark:bg-slate-950 text-slate-900 dark:text-white shadow-xs'
                : 'text-slate-600 dark:text-slate-300'
            }`}
          >
            <Truck className="w-3.5 h-3.5" />
            Delivery Challan
          </button>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {verifyPayload && (
            <button
              type="button"
              onClick={() => setPreviewQrOpen(true)}
              className="inline-flex items-center gap-1.5 px-3 py-2 border border-emerald-200 dark:border-emerald-800 bg-emerald-50 dark:bg-emerald-950/30 hover:bg-emerald-100 dark:hover:bg-emerald-950/60 text-emerald-800 dark:text-emerald-300 text-xs font-semibold rounded-lg whitespace-nowrap shrink-0"
            >
              <ShieldCheck className="w-4 h-4" />
              QR Memo
            </button>
          )}
          <a
            href={buildWhatsAppUrl(
              sale.customerPhone,
              isQuotation
                ? buildQuotationWhatsAppText(sale, settings.shopName, {
                    memoFooterText: settings.memoFooterText,
                    phone: settings.phone,
                  })
                : buildMemoWhatsAppText(sale, settings.shopName, {
                    paymentBkashNagad: settings.paymentBkashNagad,
                    memoFooterText: settings.memoFooterText,
                    phone: settings.phone,
                  })
            )}
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex items-center gap-1.5 px-3.5 py-2 bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold rounded-lg whitespace-nowrap shrink-0"
          >
            <MessageCircle className="w-4 h-4" />
            WhatsApp
          </a>
          {(format === 'thermal' || format === 'thermal58') && (
            <button
              type="button"
              disabled={btBusy}
              onClick={async () => {
                setBtBusy(true);
                setBtError('');
                setBtStatus('');
                try {
                  const width = format === 'thermal58' ? '58mm' : '80mm';
                  const bytes = buildEscPosReceipt({
                    sale,
                    settings,
                    width,
                    currencySymbol: getActiveCurrencySymbol(),
                    verifyUrl: verifyUrl || undefined,
                    isQuotation,
                  });
                  const name = await sendEscPosToBluetoothPrinter(bytes);
                  setBtPrinterName(name);
                  const scriptNote = hasNonAsciiScript(sale, settings)
                    ? ' (বাংলা/অন্য ভাষার ফন্টের জন্য Browser Print ব্যবহার করুন)'
                    : '';
                  setBtStatus(`Printed to ${name} (${width})${scriptNote}`);
                } catch (err) {
                  setBtError(
                    err instanceof Error
                      ? err.message
                      : 'Bluetooth print failed. Please check printer power & pairing.'
                  );
                } finally {
                  setBtBusy(false);
                }
              }}
              className="inline-flex items-center gap-1.5 px-3 py-2 bg-blue-600 hover:bg-blue-700 disabled:opacity-50 text-white text-xs font-semibold rounded-lg whitespace-nowrap shrink-0"
              title="Direct ESC/POS Bluetooth Thermal Print"
            >
              <Bluetooth className="w-4 h-4" />
              {btBusy ? 'Printing...' : `BT Print (${format === 'thermal58' ? '58mm' : '80mm'})`}
            </button>
          )}
          <button
            type="button"
            onClick={() => window.print()}
            className="inline-flex items-center gap-2 px-4 py-2 bg-blue-600 hover:bg-blue-700 text-white text-xs font-semibold rounded-lg whitespace-nowrap shrink-0"
          >
            <Printer className="w-4 h-4" />
            Print Now
          </button>
          <button
            type="button"
            onClick={onClose}
            className="p-2 text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800 rounded-lg"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {(format === 'thermal' || format === 'thermal58') && (
          <div className="w-full pt-2 border-t border-slate-200 dark:border-slate-800 flex flex-wrap items-center justify-between gap-2 text-[11px]">
            <div className="flex flex-wrap items-center gap-2 text-slate-600 dark:text-slate-300">
              <Bluetooth className="w-3.5 h-3.5 text-blue-600 dark:text-blue-400 shrink-0" />
              {!isWebBluetoothSupported() ? (
                <span>
                  Bluetooth direct print requires Chrome/Edge (Android or Windows). For this browser, tap <strong>Print Now</strong>.
                </span>
              ) : btPrinterName ? (
                <span>
                  Connected: <strong className="text-emerald-700 dark:text-emerald-400">{btPrinterName}</strong>
                </span>
              ) : (
                <span>Pair any 58mm / 80mm ESC/POS Bluetooth thermal printer</span>
              )}
              {btStatus && (
                <span className="text-emerald-700 dark:text-emerald-400 font-medium">{btStatus}</span>
              )}
              {btError && (
                <span className="text-red-600 dark:text-red-400 font-medium">{btError}</span>
              )}
            </div>
            {isWebBluetoothSupported() && (
              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  disabled={btBusy}
                  onClick={async () => {
                    setBtBusy(true);
                    setBtError('');
                    setBtStatus('');
                    try {
                      const name = await connectBluetoothPrinter();
                      setBtPrinterName(name);
                      setBtStatus(`Paired: ${name}`);
                    } catch (err) {
                      setBtError(err instanceof Error ? err.message : 'Could not pair Bluetooth printer.');
                    } finally {
                      setBtBusy(false);
                    }
                  }}
                  className="px-2.5 py-1 rounded-md border border-slate-300 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800 text-slate-700 dark:text-slate-200 font-medium"
                >
                  {btPrinterName ? 'Switch Printer' : 'Pair Printer'}
                </button>
                <button
                  type="button"
                  disabled={btBusy}
                  onClick={async () => {
                    setBtBusy(true);
                    setBtError('');
                    setBtStatus('');
                    try {
                      const width = format === 'thermal58' ? '58mm' : '80mm';
                      const name = await sendEscPosToBluetoothPrinter(
                        buildEscPosTestPage(width, settings.shopName)
                      );
                      setBtPrinterName(name);
                      setBtStatus(`Test page sent to ${name}`);
                    } catch (err) {
                      setBtError(err instanceof Error ? err.message : 'Test print failed.');
                    } finally {
                      setBtBusy(false);
                    }
                  }}
                  className="px-2.5 py-1 rounded-md border border-blue-200 dark:border-blue-800 bg-blue-50 dark:bg-blue-950/40 text-blue-700 dark:text-blue-300 font-medium"
                >
                  Test Print
                </button>
              </div>
            )}
          </div>
        )}
      </div>

      {/* Printable Surface: A4 & A5 Wholesale / Retail Memo */}
      {(format === 'a4' || format === 'a5') && (
        <div
          className={`print-sheet ${
            format === 'a5'
              ? 'print-a5 max-w-[148mm] p-4 space-y-3 text-[10px]'
              : 'print-a4 max-w-[210mm] p-7 space-y-4 text-xs'
          } bg-white text-slate-900 mx-auto border border-slate-300 print:border-none rounded-lg print:rounded-none`}
        >
          {/* Header */}
          <div className="flex items-start justify-between gap-6 border-b-2 border-slate-900 pb-4">
            <div className="space-y-1">
              <h1 className="text-2xl font-bold tracking-tight text-slate-900">
                {settings.shopName}
              </h1>
              {settings.shopNameBn && (
                <p className="text-sm font-semibold text-slate-700">{settings.shopNameBn}</p>
              )}
              {settings.tagline && <p className="text-xs text-slate-600">{settings.tagline}</p>}
              <p className="text-xs text-slate-700 max-w-md">{settings.address}</p>
              <p className="text-xs font-mono text-slate-800">
                Hotline: {settings.phone}
                {settings.tradeLicense ? ` · Trade License: ${settings.tradeLicense}` : ''}
              </p>
            </div>

            <div className="flex items-center gap-4 shrink-0">
              <div className="text-right space-y-1">
                <div className="inline-block px-2.5 py-1 bg-slate-900 text-white font-semibold uppercase tracking-wider text-[11px]">
                  {isQuotation
                    ? 'PRICE QUOTATION / ESTIMATE'
                    : sale.saleType === 'wholesale'
                    ? settings.wholesaleMemoTitle || 'WHOLESALE MEMO / CHALLAN'
                    : settings.retailMemoTitle || 'RETAIL SALES MEMO'}
                </div>
                <p className="font-mono text-sm font-bold text-slate-900">
                  {isQuotation ? 'Ref:' : 'No:'} {sale.memoNo}
                </p>
                <p className="text-[11px] text-slate-600">{formatDateTime(sale.createdAt)}</p>
                <p className="text-[11px] text-slate-600">
                  Prepared by: {sale.createdByName || 'Store Staff'}
                </p>
                {sale.branchName && (
                  <p className="text-[11px] font-semibold text-slate-800">
                    Branch: {sale.branchName}
                  </p>
                )}
              </div>
              <div className="flex flex-col items-center gap-1">
                <QRCodeSVG value={verifyUrl || `MEMO:${sale.memoNo}`} size={76} level="L" />
                <span className="text-[9px] font-medium text-slate-500 whitespace-nowrap">
                  Scan to verify memo
                </span>
              </div>
            </div>
          </div>

          {/* Buyer & Courier Grid */}
          <div className="grid grid-cols-2 gap-4">
            <div className="border border-slate-300 rounded p-3 space-y-1">
              <p className="text-[10px] font-semibold uppercase tracking-wider text-slate-500">
                Customer / District Dealer
              </p>
              <p className="text-sm font-bold text-slate-900">
                {sale.customerShop || sale.customerName}
              </p>
              {sale.customerShop && <p className="text-slate-700">Attn: {sale.customerName}</p>}
              <p className="font-mono text-slate-700">
                Phone: {sale.customerPhone || '—'} · District: {sale.district || 'Dhaka Counter'}
              </p>
            </div>

            <div className="border border-slate-300 rounded p-3 space-y-1">
              <p className="text-[10px] font-semibold uppercase tracking-wider text-slate-500">
                Courier & Dispatch Details
              </p>
              <p className="font-semibold text-slate-900">
                Transport: {sale.courierName || 'Counter Pickup'}
              </p>
              <p className="font-mono text-slate-700">
                Booking / CN No: {sale.courierSlipNo || '—'} · Cartons: {sale.cartonCount || 1}
              </p>
              {sale.courierConditionAmount ? (
                <p className="font-mono font-semibold text-slate-900">
                  Courier Condition: {formatBdt(sale.courierConditionAmount)}
                </p>
              ) : (
                <p className="text-slate-600">Payment Mode: {sale.paymentMethod}</p>
              )}
            </div>
          </div>

          {/* Line Items */}
          <table className="w-full border-collapse border border-slate-300">
            <thead>
              <tr className="bg-slate-100 text-slate-800">
                <th className="border border-slate-300 px-2 py-1.5 text-left w-8">#</th>
                <th className="border border-slate-300 px-2 py-1.5 text-left">
                  Model / Item Description
                </th>
                <th className="border border-slate-300 px-2 py-1.5 text-left">Grade / Type</th>
                <th className="border border-slate-300 px-2 py-1.5 text-center">Warranty</th>
                <th className="border border-slate-300 px-2 py-1.5 text-right">Qty</th>
                <th className="border border-slate-300 px-2 py-1.5 text-end">Rate ({getActiveCurrencySymbol()})</th>
                <th className="border border-slate-300 px-2 py-1.5 text-end">Amount ({getActiveCurrencySymbol()})</th>
              </tr>
            </thead>
            <tbody>
              {sale.items.map((item, idx) => (
                <tr key={`${item.productId}_${idx}`}>
                  <td className="border border-slate-300 px-2 py-1.5 font-mono tabular-nums">
                    {idx + 1}
                  </td>
                  <td className="border border-slate-300 px-2 py-1.5">
                    <div className="font-semibold text-slate-900">
                      {item.brand} {item.modelName}
                    </div>
                    <div className="text-[10px] font-mono text-slate-500">
                      SKU: {item.sku}
                      {item.serialNo ? ` · IMEI/SN: ${item.serialNo}` : ''}
                    </div>
                  </td>
                  <td className="border border-slate-300 px-2 py-1.5">
                    {item.qualityGrade} · {item.partType}
                  </td>
                  <td className="border border-slate-300 px-2 py-1.5 text-center font-mono">
                    {item.warrantyDays > 0 ? `${item.warrantyDays}d` : 'No'}
                  </td>
                  <td className="border border-slate-300 px-2 py-1.5 text-right font-mono tabular-nums font-semibold">
                    {item.qty}
                  </td>
                  <td className="border border-slate-300 px-2 py-1.5 text-right font-mono tabular-nums">
                    {formatBdt(item.unitPrice)}
                  </td>
                  <td className="border border-slate-300 px-2 py-1.5 text-right font-mono tabular-nums font-semibold">
                    {formatBdt(item.lineTotal)}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>

          {/* Summary & Ledger Balance */}
          <div className={`print-avoid-break grid grid-cols-12 ${format === 'a5' ? 'gap-2.5' : 'gap-4'} items-start`}>
            <div className="col-span-7 space-y-2">
              <div className="border border-slate-300 rounded p-2.5 bg-slate-50">
                <p className="font-semibold text-slate-800">
                  In Words: {amountInWords(currentBillNet)}
                </p>
                {sale.notes && <p className="text-slate-600 mt-1">Note: {sale.notes}</p>}
              </div>
              <div className="border border-slate-300 rounded p-2.5 text-[11px] text-slate-700 space-y-1">
                <p className="font-semibold text-slate-900">Warranty &amp; Return Policy</p>
                <p>{settings.warrantyNotice}</p>
                {settings.paymentBkashNagad && (
                  <p className="font-mono font-semibold text-slate-900 pt-1 border-t border-slate-200">
                    Payment Info: {settings.paymentBkashNagad}
                  </p>
                )}
              </div>
            </div>

            <div className="col-span-5 border border-slate-300 rounded overflow-hidden">
              <div className="flex justify-between px-3 py-1.5 border-b border-slate-200">
                <span>Items Subtotal</span>
                <span className="font-mono tabular-nums">{formatBdt(sale.subtotal)}</span>
              </div>
              {sale.discount > 0 && (
                <div className="flex justify-between px-3 py-1.5 border-b border-slate-200 text-slate-700">
                  <span>Discount</span>
                  <span className="font-mono tabular-nums">- {formatBdt(sale.discount)}</span>
                </div>
              )}
              {(sale.loyaltyDiscountAmount || 0) > 0 && (
                <div className="flex justify-between px-3 py-1.5 border-b border-slate-200 text-emerald-700">
                  <span>Loyalty Redeem ({sale.loyaltyPointsRedeemed || 0} pts)</span>
                  <span className="font-mono tabular-nums">- {formatBdt(sale.loyaltyDiscountAmount || 0)}</span>
                </div>
              )}
              {(sale.vatAmount || 0) > 0 && (
                <div className="flex justify-between px-3 py-1.5 border-b border-slate-200 text-slate-700">
                  <span>{settings.vatLabel || 'VAT'} ({sale.vatPercent || 0}%)</span>
                  <span className="font-mono tabular-nums">+ {formatBdt(sale.vatAmount || 0)}</span>
                </div>
              )}
              {sale.courierCharge > 0 && (
                <div className="flex justify-between px-3 py-1.5 border-b border-slate-200">
                  <span>Courier / Packing</span>
                  <span className="font-mono tabular-nums">{formatBdt(sale.courierCharge)}</span>
                </div>
              )}
              <div className="flex justify-between px-3 py-1.5 border-b border-slate-200 font-semibold">
                <span>{isQuotation ? 'Estimated Net Bill' : 'Current Bill'}</span>
                <span className="font-mono tabular-nums">{formatBdt(currentBillNet)}</span>
              </div>
              {!isQuotation && (
                <>
                  {sale.previousDue !== 0 && (
                    <div className="flex justify-between px-3 py-1.5 border-b border-slate-200">
                      <span>Previous Due (সাবেক বকেয়া)</span>
                      <span className="font-mono tabular-nums">{formatBdt(sale.previousDue)}</span>
                    </div>
                  )}
                  <div className="flex justify-between px-3 py-2 border-b border-slate-300 bg-slate-100 font-bold text-sm">
                    <span>Total Payable</span>
                    <span className="font-mono tabular-nums">{formatBdt(sale.grandTotal)}</span>
                  </div>
                  <div className="flex justify-between px-3 py-1.5 border-b border-slate-200 text-emerald-700 font-semibold">
                    <span>Paid ({sale.paymentMethod})</span>
                    <span className="font-mono tabular-nums">{formatBdt(sale.paidAmount)}</span>
                  </div>
                  <div className="flex justify-between px-3 py-2 bg-slate-900 text-white font-bold text-sm">
                    <span>Closing Due (বকেয়া)</span>
                    <span className="font-mono tabular-nums">{formatBdt(sale.dueAmount)}</span>
                  </div>
                  {(sale.loyaltyPointsEarned || 0) > 0 && (
                    <div className="flex justify-between px-3 py-1 bg-slate-50 text-[10px] text-emerald-700 font-semibold">
                      <span>Loyalty Points Earned</span>
                      <span className="font-mono tabular-nums">+{sale.loyaltyPointsEarned} pts</span>
                    </div>
                  )}
                </>
              )}
              {isQuotation && (
                <div className="flex justify-between px-3 py-2 bg-slate-900 text-white font-bold text-sm">
                  <span>Estimated Total</span>
                  <span className="font-mono tabular-nums">{formatBdt(currentBillNet)}</span>
                </div>
              )}
            </div>
          </div>

          {/* Signatures */}
          <div className={`print-avoid-break ${format === 'a5' ? 'pt-6' : 'pt-8'} flex justify-between items-end gap-3`}>
            <div className="text-center w-44 border-t border-slate-400 pt-1 text-[11px]">
              {settings.signLeftLabel || 'Customer / Receiver Signature'}
            </div>
            <div className="text-center space-y-1">
              <BarcodeSvg value={sale.memoNo} height={28} width={1.2} fontSize={9} />
              {settings.memoFooterText && (
                <div className="text-[10px] font-medium text-slate-600">
                  {settings.memoFooterText}
                </div>
              )}
            </div>
            <div className="text-center w-44 border-t border-slate-400 pt-1 text-[11px]">
              {settings.signRightLabel || 'Authorized Signature'}
            </div>
          </div>
        </div>
      )}

      {(format === 'thermal' || format === 'thermal58') && (
        <div
          className={`print-sheet ${
            format === 'thermal58'
              ? 'print-thermal-58 w-[58mm] p-2.5 text-[9.5px]'
              : 'print-thermal w-[80mm] p-3.5 text-[11px]'
          } bg-white text-black mx-auto border border-slate-300 print:border-none font-mono leading-snug`}
        >
          <div className="text-center border-b border-dashed border-black pb-2 mb-2">
            <div className="font-bold text-sm">{settings.shopName}</div>
            <div>{settings.address}</div>
            <div>Tel: {settings.phone}</div>
          </div>
          <div className="space-y-0.5 border-b border-dashed border-black pb-2 mb-2">
            <div className="flex justify-between">
              <span>Memo: {sale.memoNo}</span>
              <span>{sale.saleType.toUpperCase()}</span>
            </div>
            <div>Date: {formatDateTime(sale.createdAt)}</div>
            {sale.branchName && <div>Branch: {sale.branchName}</div>}
            <div>Party: {sale.customerShop || sale.customerName}</div>
            {sale.customerPhone && <div>Tel: {sale.customerPhone}</div>}
            {sale.district && <div>Dist: {sale.district}</div>}
          </div>

          <div className="border-b border-dashed border-black pb-2 mb-2 space-y-1.5">
            {sale.items.map((item, idx) => (
              <div key={`${item.productId}_${idx}`}>
                <div className="font-semibold">
                  {item.brand} {item.modelName} ({item.qualityGrade})
                </div>
                {item.serialNo && (
                  <div className="text-[9px] text-slate-700 break-all">SN/IMEI: {item.serialNo}</div>
                )}
                <div className="flex justify-between tabular-nums">
                  <span>
                    {item.qty} x {formatBdt(item.unitPrice)}
                  </span>
                  <span className="font-semibold">{formatBdt(item.lineTotal)}</span>
                </div>
              </div>
            ))}
          </div>

          <div className="space-y-0.5 border-b border-dashed border-black pb-2 mb-2 tabular-nums">
            <div className="flex justify-between">
              <span>Subtotal:</span>
              <span>{formatBdt(sale.subtotal)}</span>
            </div>
            {sale.discount > 0 && (
              <div className="flex justify-between">
                <span>Discount:</span>
                <span>-{formatBdt(sale.discount)}</span>
              </div>
            )}
            {(sale.loyaltyDiscountAmount || 0) > 0 && (
              <div className="flex justify-between">
                <span>Points ({sale.loyaltyPointsRedeemed || 0}):</span>
                <span>-{formatBdt(sale.loyaltyDiscountAmount || 0)}</span>
              </div>
            )}
            {(sale.vatAmount || 0) > 0 && (
              <div className="flex justify-between">
                <span>{settings.vatLabel || 'VAT'} ({sale.vatPercent || 0}%):</span>
                <span>+{formatBdt(sale.vatAmount || 0)}</span>
              </div>
            )}
            {sale.courierCharge > 0 && (
              <div className="flex justify-between">
                <span>Courier:</span>
                <span>{formatBdt(sale.courierCharge)}</span>
              </div>
            )}
            {sale.previousDue > 0 && (
              <div className="flex justify-between">
                <span>Prev Due:</span>
                <span>{formatBdt(sale.previousDue)}</span>
              </div>
            )}
            <div className="flex justify-between font-bold text-xs pt-1">
              <span>TOTAL PAYABLE:</span>
              <span>{formatBdt(sale.grandTotal)}</span>
            </div>
            <div className="flex justify-between">
              <span>PAID ({sale.paymentMethod}):</span>
              <span>{formatBdt(sale.paidAmount)}</span>
            </div>
            <div className="flex justify-between font-bold">
              <span>CLOSING DUE:</span>
              <span>{formatBdt(sale.dueAmount)}</span>
            </div>
            {(sale.loyaltyPointsEarned || 0) > 0 && (
              <div className="flex justify-between text-[10px]">
                <span>Points Earned:</span>
                <span>+{sale.loyaltyPointsEarned} pts</span>
              </div>
            )}
          </div>

          <div className="text-center space-y-2">
            {settings.paymentBkashNagad && (
              <p className="text-[10px] font-semibold">{settings.paymentBkashNagad}</p>
            )}
            <p className="text-[10px] leading-tight">{settings.warrantyNotice}</p>
            <div className="flex justify-center overflow-hidden">
              <BarcodeSvg
                value={sale.memoNo}
                height={format === 'thermal58' ? 22 : 28}
                width={format === 'thermal58' ? 1.0 : 1.2}
                fontSize={format === 'thermal58' ? 8 : 10}
              />
            </div>
            {verifyUrl && (
              <div className="flex flex-col items-center gap-0.5 pt-1">
                <QRCodeSVG value={verifyUrl} size={format === 'thermal58' ? 58 : 74} level="L" />
                <span className="text-[9px]">Scan to verify digital memo</span>
              </div>
            )}
            <div className="font-semibold">
              {settings.memoFooterText || 'Thank you for your business!'}
            </div>
          </div>
        </div>
      )}

      {format === 'courier' && (
        <div className="print-sheet print-courier print-avoid-break bg-white text-slate-900 w-full max-w-[100mm] mx-auto border-2 border-slate-900 p-5 space-y-3.5">
          <div className="flex items-center justify-between border-b-2 border-slate-900 pb-3">
            <div>
              <p className="text-xs font-bold uppercase tracking-wider">FRAGILE · GLASS LCD PARCEL</p>
              <h2 className="text-xl font-bold">{sale.courierName || 'Sundarban Courier'}</h2>
            </div>
            <div className="text-right font-mono">
              <div className="text-sm font-bold">MEMO: {sale.memoNo}</div>
              <div className="text-xs">Cartons: {sale.cartonCount || 1} Box</div>
            </div>
          </div>

          <div className="space-y-1 border-b border-slate-300 pb-4">
            <p className="text-xs uppercase text-slate-500 font-semibold">TO (RECEIVER / DEALER)</p>
            <p className="text-xl font-bold">{sale.customerShop || sale.customerName}</p>
            <p className="text-sm font-medium">{sale.customerName}</p>
            <p className="text-base font-mono font-bold">Phone: {sale.customerPhone || '—'}</p>
            <p className="text-lg font-bold text-slate-900">
              District Hub: {sale.district || 'Dhaka'}
            </p>
          </div>

          <div className="flex items-center justify-between bg-slate-100 p-3 rounded">
            <div>
              <p className="text-xs text-slate-600">Condition / COD Amount</p>
              <p className="text-xl font-mono font-bold">
                {sale.courierConditionAmount
                  ? formatBdt(sale.courierConditionAmount)
                  : sale.dueAmount > 0
                  ? formatBdt(sale.dueAmount)
                  : 'PAID PARCEL'}
              </p>
            </div>
            <QRCodeSVG value={`${sale.memoNo}|${sale.district}|${sale.customerPhone}`} size={64} />
          </div>

          <div className="text-xs text-slate-600 pt-2 border-t border-slate-300">
            <span className="font-bold text-slate-900">FROM:</span> {settings.shopName} ·{' '}
            {settings.address} · Tel: {settings.phone}
          </div>
        </div>
      )}

      {/* Printable Surface: Delivery Challan (Price-Free Dispatch Slip) */}
      {format === 'challan' && (
        <div className="print-sheet print-a4 max-w-[210mm] p-7 space-y-5 text-xs bg-white text-slate-900 mx-auto border border-slate-300 print:border-none rounded-lg print:rounded-none">
          <div className="flex items-start justify-between gap-6 border-b-2 border-slate-900 pb-4">
            <div className="space-y-1">
              <h1 className="text-2xl font-bold tracking-tight text-slate-900">
                {settings.shopName}
              </h1>
              {settings.shopNameBn && (
                <p className="text-sm font-semibold text-slate-700">{settings.shopNameBn}</p>
              )}
              <p className="text-xs text-slate-700 max-w-md">{settings.address}</p>
              <p className="text-xs font-mono text-slate-800">
                Hotline: {settings.phone}
              </p>
            </div>
            <div className="text-right space-y-1 shrink-0">
              <div className="inline-block px-3 py-1 bg-slate-900 text-white font-bold uppercase tracking-wider text-xs">
                DELIVERY CHALLAN
              </div>
              <p className="text-[11px] font-medium text-slate-500">
                (Goods Dispatch Copy — No Price)
              </p>
              <p className="font-mono text-sm font-bold text-slate-900">
                Challan / Ref: {sale.memoNo}
              </p>
              <p className="text-[11px] text-slate-600">{formatDateTime(sale.createdAt)}</p>
              {sale.branchName && (
                <p className="text-[11px] font-semibold text-slate-800">
                  From Branch: {sale.branchName}
                </p>
              )}
            </div>
          </div>

          <div className="grid grid-cols-2 gap-4">
            <div className="border border-slate-300 rounded p-3 space-y-1">
              <p className="text-[10px] font-semibold uppercase tracking-wider text-slate-500">
                Deliver To (Receiver)
              </p>
              <p className="text-sm font-bold text-slate-900">
                {sale.customerShop || sale.customerName}
              </p>
              <p className="text-xs text-slate-700">{sale.customerName}</p>
              <p className="text-xs font-mono text-slate-800">
                Phone: {sale.customerPhone || '—'}
              </p>
              <p className="text-xs text-slate-700">
                District / Area: {sale.district || '—'}
              </p>
            </div>
            <div className="border border-slate-300 rounded p-3 space-y-1">
              <p className="text-[10px] font-semibold uppercase tracking-wider text-slate-500">
                Transport / Courier Info
              </p>
              <p className="text-xs font-semibold text-slate-900">
                Carrier: {sale.courierName || 'Direct Pickup'}
              </p>
              <p className="text-xs font-mono text-slate-700">
                CN / Slip No: {sale.courierSlipNo || '—'}
              </p>
              <p className="text-xs font-mono text-slate-700">
                Total Cartons / Box: {sale.cartonCount || 1}
              </p>
              <p className="text-xs text-slate-700">
                Dispatched By: {sale.createdByName || 'Store Staff'}
              </p>
            </div>
          </div>

          <table className="w-full border-collapse border border-slate-300 text-xs">
            <thead>
              <tr className="bg-slate-100 text-slate-900">
                <th className="border border-slate-300 px-2.5 py-2 text-left w-10">SL</th>
                <th className="border border-slate-300 px-2.5 py-2 text-left w-28">SKU</th>
                <th className="border border-slate-300 px-2.5 py-2 text-left">Item Description</th>
                <th className="border border-slate-300 px-2.5 py-2 text-left w-28">Brand / Grade</th>
                <th className="border border-slate-300 px-2.5 py-2 text-center w-20">Qty</th>
                <th className="border border-slate-300 px-2.5 py-2 text-center w-20">Check</th>
              </tr>
            </thead>
            <tbody>
              {sale.items.map((item, idx) => (
                <tr key={`${item.productId}_${idx}`}>
                  <td className="border border-slate-300 px-2.5 py-2 font-mono">{idx + 1}</td>
                  <td className="border border-slate-300 px-2.5 py-2 font-mono text-[11px]">
                    {item.sku}
                  </td>
                  <td className="border border-slate-300 px-2.5 py-2">
                    <div className="font-semibold text-slate-900">{item.modelName}</div>
                    <div className="text-[10px] text-slate-500">
                      {item.partType}
                      {item.serialNo ? ` · SN: ${item.serialNo}` : ''}
                      {item.batchNo ? ` · Batch: ${item.batchNo}` : ''}
                      {item.unitLabel ? ` · ${item.unitLabel}` : ''}
                    </div>
                  </td>
                  <td className="border border-slate-300 px-2.5 py-2 text-[11px]">
                    {item.brand} · {item.qualityGrade}
                  </td>
                  <td className="border border-slate-300 px-2.5 py-2 text-center font-mono font-bold text-sm">
                    {item.qty}
                  </td>
                  <td className="border border-slate-300 px-2.5 py-2 text-center text-slate-500 dark:text-slate-400">
                    ☐
                  </td>
                </tr>
              ))}
            </tbody>
            <tfoot>
              <tr className="bg-slate-50 font-bold">
                <td colSpan={4} className="border border-slate-300 px-2.5 py-2 text-right">
                  Total ({sale.items.length} line items)
                </td>
                <td className="border border-slate-300 px-2.5 py-2 text-center font-mono text-sm">
                  {sale.items.reduce((s, it) => s + (Number(it.qty) || 0), 0)}
                </td>
                <td className="border border-slate-300 px-2.5 py-2" />
              </tr>
            </tfoot>
          </table>

          {sale.notes && (
            <div className="border border-slate-300 rounded p-2.5 bg-slate-50 text-xs">
              <span className="font-semibold">Dispatch Note:</span> {sale.notes}
            </div>
          )}

          <div className="text-[11px] text-slate-600 pt-1">
            Received the above goods in good condition. Any shortage or physical damage must be reported within 24 hours of delivery.
          </div>

          <div className="print-avoid-break grid grid-cols-3 gap-6 pt-12 text-center text-xs font-semibold text-slate-800">
            <div className="border-t border-slate-900 pt-1.5">
              {settings.signLeftLabel || 'Prepared / Store Keeper'}
            </div>
            <div className="border-t border-slate-900 pt-1.5">Driver / Courier Signature</div>
            <div className="border-t border-slate-900 pt-1.5">
              {settings.signRightLabel || 'Receiver Signature & Date'}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

interface PrintBarcodeLabelsModalProps {
  products: Product[];
  shopName?: string;
  open: boolean;
  onClose: () => void;
}

export function PrintBarcodeLabelsModal({
  products,
  shopName,
  open,
  onClose,
}: PrintBarcodeLabelsModalProps) {
  const [copiesPerItem, setCopiesPerItem] = useState(2);
  useBackHandler(open, onClose);

  if (!open) return null;

  const labels = products.flatMap((p) =>
    Array.from({ length: Math.min(20, Math.max(1, copiesPerItem)) }, (_, idx) => ({
      product: p,
      key: `${p.id}_${idx}`,
    }))
  );

  return (
    <div className="print-modal-root fixed inset-0 z-50 bg-slate-950/75 overflow-y-auto p-4 print:p-0 print:bg-white print:static">
      <style>{'@media print { @page { size: A4 portrait; margin: 6mm; } }'}</style>
      <div className="no-print max-w-4xl mx-auto mb-4 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-3 flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-3 text-xs">
          <span className="font-semibold">
            Selected SKUs: {products.length} ({labels.length} stickers)
          </span>
          <label className="flex items-center gap-2">
            <span>Copies per SKU:</span>
            <input
              type="number"
              min={1}
              max={20}
              value={copiesPerItem}
              onChange={(e) => setCopiesPerItem(Number(e.target.value) || 1)}
              className="w-16 px-2 py-1 border border-slate-300 dark:border-slate-700 rounded bg-white dark:bg-slate-800 font-mono"
            />
          </label>
        </div>
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => window.print()}
            className="inline-flex items-center gap-2 px-4 py-2 bg-blue-600 hover:bg-blue-700 text-white text-xs font-semibold rounded-lg"
          >
            <Printer className="w-4 h-4" />
            Print Stickers
          </button>
          <button
            type="button"
            onClick={onClose}
            className="p-2 text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800 rounded-lg"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      </div>

      <div className="print-sheet print-labels max-w-[210mm] mx-auto bg-white p-4 grid grid-cols-3 gap-2.5 print:grid-cols-3 print:p-0">
        {labels.map(({ product, key }) => (
          <div
            key={key}
            className="border border-slate-300 rounded p-2 text-center bg-white text-black space-y-0.5 break-inside-avoid"
          >
            {shopName && (
              <div className="text-[9px] font-bold uppercase tracking-wider text-slate-600 truncate">
                {shopName}
              </div>
            )}
            <div className="text-[11px] font-bold truncate">
              {product.brand} {product.modelName}
            </div>
            <div className="text-[10px] text-slate-700">
              {product.qualityGrade} · Rack {product.rackLocation || 'Main'}
            </div>
            <div className="flex justify-center">
              <BarcodeSvg value={product.barcode || product.sku} height={30} width={1.25} fontSize={9} />
            </div>
            <div className="flex justify-between text-[10px] font-mono font-bold px-1">
              <span>W:{formatBdt(product.wholesalePrice)}</span>
              <span>R:{formatBdt(product.retailPrice)}</span>
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}
