import { Bluetooth, Check, MessageCircle, Printer, QrCode, Receipt, ScanBarcode, ShieldCheck, SlidersHorizontal, Truck, X } from 'lucide-react';
import { QRCodeSVG } from 'qrcode.react';
import { useEffect, useMemo, useState } from 'react';
import { makeL } from '../i18n';
import type { LangCode, Product, SaleMemo, StoreSettings } from '../types';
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

export type PrintFormat = 'a4' | 'a5' | 'thermal' | 'thermal58' | 'courier' | 'challan' | 'kisti';

const PAGE_CSS_BY_FORMAT: Record<PrintFormat, string> = {
  a4: '@media print { @page { size: A4 portrait; margin: 8mm; } }',
  a5: '@media print { @page { size: A5 portrait; margin: 6mm; } }',
  thermal: '@media print { @page { size: 80mm auto; margin: 2mm; } }',
  thermal58: '@media print { @page { size: 58mm auto; margin: 1.5mm; } }',
  courier: '@media print { @page { size: 100mm 150mm; margin: 3mm; } }',
  challan: '@media print { @page { size: A4 portrait; margin: 8mm; } }',
  kisti: '@media print { @page { size: A4 portrait; margin: 8mm; } }',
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
          {sale.installmentPlan && sale.installmentPlan.rows.length > 0 && (
            <button
              type="button"
              onClick={() => setFormat('kisti')}
              className={`px-2.5 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 flex items-center gap-1.5 ${
                format === 'kisti'
                  ? 'bg-white dark:bg-slate-950 text-slate-900 dark:text-white shadow-xs'
                  : 'text-slate-600 dark:text-slate-300'
              }`}
            >
              <ShieldCheck className="w-3.5 h-3.5 text-blue-600" />
              Kisti Card / EMI
            </button>
          )}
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

      {/* Printable Surface: Formal EMI Agreement & Kisti Card */}
      {format === 'kisti' && sale.installmentPlan && sale.installmentPlan.rows.length > 0 && (
        <div className="print-sheet print-a4 max-w-[210mm] p-6 space-y-4 text-xs bg-white text-slate-900 mx-auto border border-slate-400 print:border-none rounded-lg print:rounded-none">
          {/* Header */}
          <div className="flex items-start justify-between gap-6 border-b-2 border-slate-900 pb-3">
            <div className="space-y-0.5">
              <h1 className="text-xl font-bold tracking-tight text-slate-900">{settings.shopName}</h1>
              {settings.shopNameBn && (
                <p className="text-sm font-semibold text-slate-700">{settings.shopNameBn}</p>
              )}
              <p className="text-[11px] text-slate-700 max-w-md">{settings.address}</p>
              <p className="text-[11px] font-mono text-slate-800">
                Hotline: {settings.phone}
                {settings.tradeLicense ? ` · Trade License: ${settings.tradeLicense}` : ''}
              </p>
            </div>
            <div className="text-right space-y-1 shrink-0">
              <div className="inline-block px-3 py-1 bg-slate-900 text-white font-bold uppercase tracking-wider text-[11px]">
                EMI AGREEMENT &amp; KISTI CARD
              </div>
              <p className="text-[11px] font-semibold text-slate-800">কিস্তি চুক্তিপত্র ও পরিশোধ কার্ড</p>
              <p className="font-mono text-xs font-bold">Memo / ID: {sale.memoNo}</p>
              {sale.installmentPlan.agreementRef && (
                <p className="font-mono text-[10px] text-slate-700">
                  Cheque / Contract Ref: <strong>{sale.installmentPlan.agreementRef}</strong>
                </p>
              )}
              <p className="text-[10px] text-slate-600">{formatDateTime(sale.createdAt)}</p>
            </div>
          </div>

          {/* Buyer & Guarantor KYC Grid */}
          <div className="grid grid-cols-2 gap-3 text-[11px]">
            <div className="border border-slate-300 rounded p-2.5 space-y-0.5">
              <p className="text-[9px] font-bold uppercase tracking-wider text-slate-500">
                Customer / Buyer (ক্রেতার তথ্য)
              </p>
              <p className="font-bold text-slate-900">{sale.customerShop || sale.customerName}</p>
              {sale.customerShop && <p>Name: {sale.customerName}</p>}
              <p className="font-mono">Phone: {sale.customerPhone || '—'}</p>
              {sale.installmentPlan.customerNid && (
                <p className="font-mono">NID / ID: <strong>{sale.installmentPlan.customerNid}</strong></p>
              )}
              <p>Address: {sale.installmentPlan.customerAddress || sale.district || '—'}</p>
            </div>
            <div className="border border-slate-300 rounded p-2.5 space-y-0.5">
              <p className="text-[9px] font-bold uppercase tracking-wider text-slate-500">
                Guarantor (জামিনদারের তথ্য)
              </p>
              <p className="font-bold text-slate-900">{sale.installmentPlan.guarantorName || '—'}</p>
              <p className="font-mono">Phone: {sale.installmentPlan.guarantorPhone || '—'}</p>
              {sale.installmentPlan.guarantorRelation && (
                <p>Relation: {sale.installmentPlan.guarantorRelation}</p>
              )}
              {sale.installmentPlan.guarantorNid && (
                <p className="font-mono">NID / ID: <strong>{sale.installmentPlan.guarantorNid}</strong></p>
              )}
            </div>
          </div>

          {/* Product Summary & Financial Terms */}
          <div className="grid grid-cols-12 gap-3 text-[10px]">
            <div className="col-span-7 border border-slate-300 rounded overflow-hidden">
              <div className="bg-slate-100 px-2.5 py-1 font-bold border-b border-slate-300">
                Product / Item Details (পণ্য বিবরণ)
              </div>
              <table className="w-full text-left">
                <thead className="bg-slate-50 border-b border-slate-200 text-slate-600">
                  <tr>
                    <th className="px-2 py-1">Item / Model</th>
                    <th className="px-2 py-1">Serial / IMEI</th>
                    <th className="px-2 py-1 text-center">Qty</th>
                    <th className="px-2 py-1 text-right">Total</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200">
                  {sale.items.map((it, idx) => (
                    <tr key={`${it.productId}_${idx}`}>
                      <td className="px-2 py-1 font-medium">{it.brand} {it.modelName}</td>
                      <td className="px-2 py-1 font-mono text-[9px]">{it.serialNo || '—'}</td>
                      <td className="px-2 py-1 text-center font-mono">{it.qty}</td>
                      <td className="px-2 py-1 text-right font-mono">{formatBdt(it.lineTotal)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <div className="col-span-5 border border-slate-300 rounded overflow-hidden font-mono">
              <div className="bg-slate-100 px-2.5 py-1 font-sans font-bold border-b border-slate-300">
                EMI Terms Summary (হিসাব সারসংক্ষেপ)
              </div>
              <div className="p-2 space-y-1">
                <div className="flex justify-between">
                  <span className="font-sans">Total Value:</span>
                  <span>{formatBdt(sale.grandTotal - sale.installmentPlan.serviceChargeAmount)}</span>
                </div>
                <div className="flex justify-between text-emerald-700">
                  <span className="font-sans">Down Payment:</span>
                  <span>{formatBdt(Math.max(0, sale.grandTotal - sale.installmentPlan.totalPayableDue))}</span>
                </div>
                <div className="flex justify-between">
                  <span className="font-sans">Financed Principal:</span>
                  <span>{formatBdt(sale.installmentPlan.principalDue)}</span>
                </div>
                <div className="flex justify-between">
                  <span className="font-sans">
                    Charge ({sale.installmentPlan.calcMode === 'reducing' ? 'Reducing EMI' : sale.installmentPlan.calcMode === 'fixed_fee' ? 'Fixed Fee' : sale.installmentPlan.calcMode === 'zero' ? '0%' : 'Flat'}):
                  </span>
                  <span>+{formatBdt(sale.installmentPlan.serviceChargeAmount)}</span>
                </div>
                <div className="flex justify-between font-bold border-t border-slate-300 pt-1">
                  <span className="font-sans">Total Kisti Payable:</span>
                  <span>{formatBdt(sale.installmentPlan.totalPayableDue)}</span>
                </div>
                <div className="flex justify-between font-bold text-slate-900">
                  <span className="font-sans">Plan:</span>
                  <span>{sale.installmentPlan.rows.length}× {sale.installmentPlan.frequency}</span>
                </div>
                {(sale.installmentPlan.graceDays || 0) > 0 || (sale.installmentPlan.lateFeeAmount || 0) > 0 ? (
                  <div className="text-[9px] text-slate-600 pt-0.5 font-sans">
                    Grace: {sale.installmentPlan.graceDays || 0} days · Late Fee: {formatBdt(sale.installmentPlan.lateFeeAmount || 0)}
                  </div>
                ) : null}
              </div>
            </div>
          </div>

          {/* Kisti Collection Card Table with Signature Column */}
          <div className="border border-slate-400 rounded overflow-hidden text-[10px]">
            <div className="bg-slate-900 text-white px-3 py-1.5 font-bold flex justify-between">
              <span>Installment Collection Ledger (কিস্তি আদায় সূচি)</span>
              <span className="font-mono">Remaining Balance: {formatBdt(sale.dueAmount)}</span>
            </div>
            <table className="w-full text-left font-mono">
              <thead className="bg-slate-100 border-b border-slate-300 text-slate-700">
                <tr>
                  <th className="px-2 py-1.5 w-8">#</th>
                  <th className="px-2 py-1.5">Due Date</th>
                  <th className="px-2 py-1.5 text-right">Due Amount</th>
                  <th className="px-2 py-1.5 text-right">Paid Amount</th>
                  <th className="px-2 py-1.5 text-center">Paid Date</th>
                  <th className="px-2 py-1.5 text-center">Method</th>
                  <th className="px-2 py-1.5 text-center">Collector Sign</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-300">
                {sale.installmentPlan.rows.map((r) => {
                  const isPaid = r.amount - r.paidAmount <= 0.01;
                  return (
                    <tr key={r.no} className={isPaid ? 'bg-emerald-50/40' : ''}>
                      <td className="px-2 py-2 font-bold">{r.no}</td>
                      <td className="px-2 py-2">{r.dueDate}</td>
                      <td className="px-2 py-2 text-right font-semibold">{formatBdt(r.amount)}</td>
                      <td className="px-2 py-2 text-right text-emerald-700">
                        {r.paidAmount > 0 ? formatBdt(r.paidAmount) : '__________'}
                      </td>
                      <td className="px-2 py-2 text-center">{r.paidDate || '__________'}</td>
                      <td className="px-2 py-2 text-center font-sans text-[9px]">
                        {r.paymentMethod || '—'}
                      </td>
                      <td className="px-2 py-2 text-center text-slate-400">
                        {isPaid ? 'PAID ✓' : '__________'}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>

          {/* Terms & 3 Signature Blocks */}
          <div className="print-avoid-break space-y-2 pt-1">
            <p className="text-[9px] text-slate-600 leading-relaxed border border-slate-200 bg-slate-50 rounded p-2">
              <strong>শর্তাবলী / Terms:</strong> ক্রেতা নির্ধারিত তারিখের মধ্যে প্রতিটি কিস্তি পরিশোধে অঙ্গীকারাবদ্ধ। গ্রেস পিরিয়ড অতিক্রম করলে শর্তানুযায়ী লেট-ফি প্রযোজ্য হতে পারে। সম্পূর্ণ মূল্য পরিশোধ না হওয়া পর্যন্ত পণ্যের মালিকানা বিক্রেতা প্রতিষ্ঠানের কাছে সংরক্ষিত থাকবে। {settings.warrantyNotice || ''}
            </p>
            <div className="pt-8 grid grid-cols-3 gap-6 text-center text-[10px]">
              <div className="border-t border-slate-500 pt-1 font-semibold">
                Customer Signature<br />(ক্রেতার স্বাক্ষর)
              </div>
              <div className="border-t border-slate-500 pt-1 font-semibold">
                Guarantor Signature<br />(জামিনদারের স্বাক্ষর)
              </div>
              <div className="border-t border-slate-500 pt-1 font-semibold">
                Authorized Officer<br />(কর্তৃপক্ষের স্বাক্ষর)
              </div>
            </div>
          </div>
        </div>
      )}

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

          {/* Optional Installment / Payment Terms Schedule */}
          {!isQuotation && sale.installmentPlan && sale.installmentPlan.rows.length > 0 && (
            <div className="print-avoid-break border border-slate-400 rounded overflow-hidden text-[10px]">
              <div className="bg-slate-100 px-3 py-1.5 flex flex-wrap items-center justify-between gap-2 border-b border-slate-300">
                <span className="font-bold text-slate-900">
                  Installment / Payment Schedule (কিস্তি পরিশোধের সূচি) · {sale.installmentPlan.rows.length}× ({sale.installmentPlan.frequency})
                </span>
                <span className="font-mono text-slate-700">
                  {sale.installmentPlan.serviceChargeAmount > 0
                    ? `Service Charge: ${formatBdt(sale.installmentPlan.serviceChargeAmount)} (${sale.installmentPlan.serviceChargePct}%)`
                    : '0% Service Charge'}
                </span>
              </div>
              {(sale.installmentPlan.customerNid || sale.installmentPlan.guarantorName) && (
                <div className="px-3 py-1 bg-slate-50 border-b border-slate-200 flex flex-wrap gap-4 text-[10px] text-slate-700">
                  {sale.installmentPlan.customerNid && (
                    <span>NID: <strong className="font-mono">{sale.installmentPlan.customerNid}</strong></span>
                  )}
                  {sale.installmentPlan.guarantorName && (
                    <span>
                      Guarantor (জামিনদার): <strong>{sale.installmentPlan.guarantorName}</strong>
                      {sale.installmentPlan.guarantorPhone ? ` (${sale.installmentPlan.guarantorPhone})` : ''}
                    </span>
                  )}
                </div>
              )}
              <table className="w-full text-left font-mono">
                <thead className="bg-slate-50 text-slate-600 border-b border-slate-200">
                  <tr>
                    <th className="px-2.5 py-1">#</th>
                    <th className="px-2.5 py-1">Due Date</th>
                    <th className="px-2.5 py-1 text-right">Amount</th>
                    <th className="px-2.5 py-1 text-right">Paid</th>
                    <th className="px-2.5 py-1 text-right">Balance</th>
                    <th className="px-2.5 py-1 text-center">Status</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200">
                  {sale.installmentPlan.rows.map((r) => {
                    const bal = Math.max(0, Math.round((r.amount - r.paidAmount) * 100) / 100);
                    return (
                      <tr key={r.no}>
                        <td className="px-2.5 py-1">{r.no}</td>
                        <td className="px-2.5 py-1">{r.dueDate}</td>
                        <td className="px-2.5 py-1 text-right tabular-nums">{formatBdt(r.amount)}</td>
                        <td className="px-2.5 py-1 text-right tabular-nums text-emerald-700">{formatBdt(r.paidAmount)}</td>
                        <td className="px-2.5 py-1 text-right tabular-nums font-semibold">{formatBdt(bal)}</td>
                        <td className="px-2.5 py-1 text-center font-sans font-semibold">
                          {bal <= 0.01 ? 'PAID' : r.paidAmount > 0 ? 'PARTIAL' : 'DUE'}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}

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
            {sale.installmentPlan && sale.installmentPlan.rows.length > 0 && (
              <div className="mt-1.5 pt-1.5 border-t border-dashed border-black text-[9px] space-y-0.5">
                <div className="font-bold text-center">
                  INSTALLMENT SCHEDULE ({sale.installmentPlan.rows.length}× {sale.installmentPlan.frequency})
                </div>
                {sale.installmentPlan.rows.slice(0, 12).map((r) => {
                  const bal = Math.max(0, r.amount - r.paidAmount);
                  return (
                    <div key={r.no} className="flex justify-between">
                      <span>#{r.no} {r.dueDate}</span>
                      <span>{bal <= 0.01 ? 'PAID' : formatBdt(bal)}</span>
                    </div>
                  );
                })}
                {sale.installmentPlan.guarantorName && (
                  <div className="pt-0.5 text-[8px]">
                    Guarantor: {sale.installmentPlan.guarantorName} {sale.installmentPlan.guarantorPhone || ''}
                  </div>
                )}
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

type LabelTemplateId =
  | 'thermal_50x30'
  | 'thermal_40x30'
  | 'thermal_38x25'
  | 'thermal_60x40'
  | 'thermal_80_single'
  | 'thermal_80_2up'
  | 'a4_2col'
  | 'a4_3col'
  | 'a4_4col';

type LabelBorderStyle = 'dashed' | 'solid' | 'none';
type LabelSymbology = 'code128' | 'qr';
type BarcodeDensity = 'compact' | 'standard' | 'tall';

interface LabelTemplateSpec {
  id: LabelTemplateId;
  group: 'thermal' | 'a4';
  labelBn: string;
  labelEn: string;
  pageCss: string;
  gridClass: string;
  sheetClass: string;
  cardWidthClass: string;
  isRollSingle?: boolean;
  defaultBorder: LabelBorderStyle;
  barcodeH: Record<BarcodeDensity, number>;
  barcodeW: number;
  qrSize: number;
  fontSize: number;
  maxWidthNote: string;
}

const LABEL_TEMPLATES: LabelTemplateSpec[] = [
  {
    id: 'thermal_50x30',
    group: 'thermal',
    labelBn: 'থার্মাল ৫০×৩০ মিমি (১টি করে · জনপ্রিয়)',
    labelEn: 'Thermal 50×30mm (1-Up Roll · Popular)',
    pageCss: '@media print { @page { size: 50mm 30mm; margin: 1mm; } }',
    gridClass: 'flex flex-wrap justify-center gap-3 print:block print:gap-0',
    sheetClass: 'max-w-[210mm] bg-slate-100/70 print:bg-white p-4 print:p-0',
    cardWidthClass: 'w-[50mm] min-h-[28mm] print:w-[48mm] print:h-[28mm] print:page-break-after-always',
    isRollSingle: true,
    defaultBorder: 'none',
    barcodeH: { compact: 22, standard: 28, tall: 34 },
    barcodeW: 1.15,
    qrSize: 46,
    fontSize: 8,
    maxWidthNote: '50×30mm',
  },
  {
    id: 'thermal_40x30',
    group: 'thermal',
    labelBn: 'থার্মাল ৪০×৩০ মিমি (১টি করে)',
    labelEn: 'Thermal 40×30mm (1-Up Roll)',
    pageCss: '@media print { @page { size: 40mm 30mm; margin: 1mm; } }',
    gridClass: 'flex flex-wrap justify-center gap-3 print:block print:gap-0',
    sheetClass: 'max-w-[210mm] bg-slate-100/70 print:bg-white p-4 print:p-0',
    cardWidthClass: 'w-[40mm] min-h-[28mm] print:w-[38mm] print:h-[28mm] print:page-break-after-always',
    isRollSingle: true,
    defaultBorder: 'none',
    barcodeH: { compact: 20, standard: 26, tall: 32 },
    barcodeW: 1.0,
    qrSize: 42,
    fontSize: 7.5,
    maxWidthNote: '40×30mm',
  },
  {
    id: 'thermal_38x25',
    group: 'thermal',
    labelBn: 'থার্মাল ৩৮×২৫ মিমি (মিনি / গহনা / পার্টস)',
    labelEn: 'Thermal 38×25mm (Mini / Parts)',
    pageCss: '@media print { @page { size: 38mm 25mm; margin: 0.8mm; } }',
    gridClass: 'flex flex-wrap justify-center gap-3 print:block print:gap-0',
    sheetClass: 'max-w-[210mm] bg-slate-100/70 print:bg-white p-4 print:p-0',
    cardWidthClass: 'w-[38mm] min-h-[23.4mm] print:w-[36.4mm] print:h-[23.4mm] print:page-break-after-always',
    isRollSingle: true,
    defaultBorder: 'none',
    barcodeH: { compact: 18, standard: 22, tall: 26 },
    barcodeW: 0.95,
    qrSize: 36,
    fontSize: 7,
    maxWidthNote: '38×25mm',
  },
  {
    id: 'thermal_60x40',
    group: 'thermal',
    labelBn: 'থার্মাল ৬০×৪০ মিমি (বড় বক্স / কার্টন)',
    labelEn: 'Thermal 60×40mm (Large Box / Carton)',
    pageCss: '@media print { @page { size: 60mm 40mm; margin: 1.5mm; } }',
    gridClass: 'flex flex-wrap justify-center gap-3 print:block print:gap-0',
    sheetClass: 'max-w-[210mm] bg-slate-100/70 print:bg-white p-4 print:p-0',
    cardWidthClass: 'w-[60mm] min-h-[37mm] print:w-[57mm] print:h-[37mm] print:page-break-after-always',
    isRollSingle: true,
    defaultBorder: 'none',
    barcodeH: { compact: 28, standard: 36, tall: 46 },
    barcodeW: 1.35,
    qrSize: 56,
    fontSize: 9.5,
    maxWidthNote: '60×40mm',
  },
  {
    id: 'thermal_80_single',
    group: 'thermal',
    labelBn: 'থার্মাল ৮০ মিমি রোল (নিচে নিচে ১টি করে)',
    labelEn: 'Thermal 80mm Roll (1 per Row)',
    pageCss: '@media print { @page { size: 80mm auto; margin: 2mm; } }',
    gridClass: 'flex flex-col items-center gap-2 print:gap-1.5',
    sheetClass: 'max-w-[80mm] bg-white p-2 print:p-0',
    cardWidthClass: 'w-full',
    defaultBorder: 'dashed',
    barcodeH: { compact: 28, standard: 36, tall: 46 },
    barcodeW: 1.45,
    qrSize: 56,
    fontSize: 9.5,
    maxWidthNote: '80mm 1-Up',
  },
  {
    id: 'thermal_80_2up',
    group: 'thermal',
    labelBn: 'থার্মাল ৮০ মিমি রোল (পাশাপাশি ২টি)',
    labelEn: 'Thermal 80mm Roll (2-Up Across)',
    pageCss: '@media print { @page { size: 80mm auto; margin: 1.5mm; } }',
    gridClass: 'grid grid-cols-2 gap-1.5 print:grid-cols-2 print:gap-1',
    sheetClass: 'max-w-[80mm] bg-white p-1.5 print:p-0',
    cardWidthClass: 'w-full',
    defaultBorder: 'dashed',
    barcodeH: { compact: 22, standard: 28, tall: 34 },
    barcodeW: 1.0,
    qrSize: 40,
    fontSize: 8,
    maxWidthNote: '80mm 2-Up',
  },
  {
    id: 'a4_3col',
    group: 'a4',
    labelBn: 'A4 স্টিকার শিট (৩ কলাম · স্ট্যান্ডার্ড)',
    labelEn: 'A4 Sheet (3 Columns · Standard)',
    pageCss: '@media print { @page { size: A4 portrait; margin: 6mm; } }',
    gridClass: 'grid grid-cols-2 sm:grid-cols-3 gap-2.5 print:grid-cols-3 print:gap-2',
    sheetClass: 'max-w-[210mm] bg-white p-4 print:p-0',
    cardWidthClass: 'w-full',
    defaultBorder: 'dashed',
    barcodeH: { compact: 24, standard: 32, tall: 42 },
    barcodeW: 1.25,
    qrSize: 50,
    fontSize: 9,
    maxWidthNote: 'A4 · 3 Col',
  },
  {
    id: 'a4_4col',
    group: 'a4',
    labelBn: 'A4 স্টিকার শিট (৪ কলাম · বেশি সংখ্যা)',
    labelEn: 'A4 Sheet (4 Columns · Compact)',
    pageCss: '@media print { @page { size: A4 portrait; margin: 5mm; } }',
    gridClass: 'grid grid-cols-2 sm:grid-cols-4 gap-2 print:grid-cols-4 print:gap-1.5',
    sheetClass: 'max-w-[210mm] bg-white p-3 print:p-0',
    cardWidthClass: 'w-full',
    defaultBorder: 'dashed',
    barcodeH: { compact: 20, standard: 26, tall: 34 },
    barcodeW: 1.05,
    qrSize: 42,
    fontSize: 8,
    maxWidthNote: 'A4 · 4 Col',
  },
  {
    id: 'a4_2col',
    group: 'a4',
    labelBn: 'A4 স্টিকার শিট (২ কলাম · বড় লেবেল)',
    labelEn: 'A4 Sheet (2 Columns · Large)',
    pageCss: '@media print { @page { size: A4 portrait; margin: 7mm; } }',
    gridClass: 'grid grid-cols-1 sm:grid-cols-2 gap-3 print:grid-cols-2 print:gap-2.5',
    sheetClass: 'max-w-[210mm] bg-white p-5 print:p-0',
    cardWidthClass: 'w-full',
    defaultBorder: 'dashed',
    barcodeH: { compact: 32, standard: 42, tall: 54 },
    barcodeW: 1.55,
    qrSize: 64,
    fontSize: 10.5,
    maxWidthNote: 'A4 · 2 Col',
  },
];

interface PrintBarcodeLabelsModalProps {
  products: Product[];
  shopName?: string;
  lang?: LangCode;
  open: boolean;
  onClose: () => void;
}

export function PrintBarcodeLabelsModal({
  products,
  shopName,
  lang = 'bn',
  open,
  onClose,
}: PrintBarcodeLabelsModalProps) {
  const L = makeL(lang);
  const [templateId, setTemplateId] = useState<LabelTemplateId>('a4_3col');
  const [copiesPerItem, setCopiesPerItem] = useState(1);
  const [perSkuCounts, setPerSkuCounts] = useState<Record<string, number>>({});
  const [customCountsOpen, setCustomCountsOpen] = useState(false);
  const [skipSlots, setSkipSlots] = useState(0);
  const [symbology, setSymbology] = useState<LabelSymbology>('code128');
  const [borderStyle, setBorderStyle] = useState<LabelBorderStyle>('dashed');
  const [density, setDensity] = useState<BarcodeDensity>('standard');

  const [showShopName, setShowShopName] = useState(true);
  const [showProductName, setShowProductName] = useState(true);
  const [showMeta, setShowMeta] = useState(true);
  const [showSku, setShowSku] = useState(false);
  const [showDigits, setShowDigits] = useState(true);
  const [showRetail, setShowRetail] = useState(true);
  const [showWholesale, setShowWholesale] = useState(false);
  const [mrpPrefix, setMrpPrefix] = useState(false);

  useBackHandler(open, onClose);

  useEffect(() => {
    if (open) {
      setPerSkuCounts({});
      setSkipSlots(0);
    }
  }, [open, products]);

  const activeTemplate = useMemo(
    () => LABEL_TEMPLATES.find((t) => t.id === templateId) || LABEL_TEMPLATES[6],
    [templateId]
  );

  const handleSelectTemplate = (id: LabelTemplateId) => {
    setTemplateId(id);
    const tpl = LABEL_TEMPLATES.find((t) => t.id === id);
    if (tpl) {
      setBorderStyle(tpl.defaultBorder);
      if (tpl.group === 'thermal') setSkipSlots(0);
    }
  };

  const applyGlobalCopies = (qty: number) => {
    const clean = Math.min(200, Math.max(1, Math.round(qty) || 1));
    setCopiesPerItem(clean);
    setPerSkuCounts({});
  };

  const handleMatchStock = () => {
    const map: Record<string, number> = {};
    for (const p of products) {
      map[p.id] = Math.min(200, Math.max(1, Math.round(p.stockQty || 1)));
    }
    setPerSkuCounts(map);
    setCustomCountsOpen(true);
  };

  const getSkuCount = (p: Product) => {
    if (Object.prototype.hasOwnProperty.call(perSkuCounts, p.id)) {
      return Math.max(0, Math.min(200, perSkuCounts[p.id]));
    }
    return Math.min(200, Math.max(1, copiesPerItem));
  };

  const labels = useMemo(() => {
    return products.flatMap((p) => {
      const qty = getSkuCount(p);
      return Array.from({ length: qty }, (_, idx) => ({
        product: p,
        key: `${p.id}_${idx}`,
      }));
    });
  }, [products, copiesPerItem, perSkuCounts]);

  const emptySlots = activeTemplate.group === 'a4' ? Math.max(0, Math.min(48, skipSlots)) : 0;

  if (!open) return null;

  const borderClass =
    borderStyle === 'dashed'
      ? 'border border-dashed border-slate-400 rounded print:border-slate-500'
      : borderStyle === 'solid'
        ? 'border border-slate-300 rounded print:border-slate-800'
        : 'border border-dashed border-slate-200 rounded print:border-transparent';

  return (
    <div className="print-modal-root fixed inset-0 z-50 bg-slate-950/75 overflow-y-auto p-3 sm:p-4 print:p-0 print:bg-white print:static">
      <style>{`
        ${activeTemplate.pageCss}
        @media print {
          .print-page-break-after { page-break-after: always; break-after: page; }
          .print-page-break-after:last-child { page-break-after: auto; break-after: auto; }
        }
      `}</style>

      {/* Pro Control Studio Toolbar (Hidden on Print) */}
      <div className="no-print max-w-5xl mx-auto mb-4 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl shadow-xl overflow-hidden text-xs">
        {/* Header Bar */}
        <div className="px-4 py-3 border-b border-slate-200 dark:border-slate-800 flex flex-wrap items-center justify-between gap-3 bg-slate-50 dark:bg-slate-950/60">
          <div className="flex items-center gap-2.5">
            <div className="w-8 h-8 rounded-lg bg-blue-600 text-white flex items-center justify-center">
              <ScanBarcode className="w-4 h-4" />
            </div>
            <div>
              <h2 className="text-sm font-bold text-slate-900 dark:text-white leading-tight">
                {L('বারকোড স্টিকার প্রিন্ট স্টুডিও', 'Barcode Sticker Print Studio')}
              </h2>
              <p className="text-[11px] text-slate-500 dark:text-slate-400">
                {L(
                  `নির্বাচিত পণ্য: ${products.length}টি · মোট প্রিন্ট হবে: ${labels.length}টি স্টিকার (${activeTemplate.maxWidthNote})`,
                  `Selected SKUs: ${products.length} · Total Stickers: ${labels.length} (${activeTemplate.maxWidthNote})`
                )}
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2">
            <button
              type="button"
              disabled={labels.length === 0}
              onClick={() => window.print()}
              className="inline-flex items-center gap-2 px-4 py-2 bg-blue-600 hover:bg-blue-700 disabled:opacity-50 text-white text-xs font-semibold rounded-lg shadow-sm"
            >
              <Printer className="w-4 h-4" />
              {L(`প্রিন্ট করুন (${labels.length})`, `Print (${labels.length})`)}
            </button>
            <button
              type="button"
              onClick={onClose}
              className="p-2 text-slate-500 hover:bg-slate-200 dark:hover:bg-slate-800 rounded-lg"
              aria-label="Close"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        {/* Settings Grid */}
        <div className="p-4 grid grid-cols-1 md:grid-cols-12 gap-4">
          {/* Paper / Label Roll Size */}
          <div className="md:col-span-5">
            <label className="block font-semibold text-slate-700 dark:text-slate-300 mb-1">
              {L('কাগজ ও স্টিকার সাইজ (প্রিন্টার প্রিসেট)', 'Paper & Label Size Preset')}
            </label>
            <select
              value={templateId}
              onChange={(e) => handleSelectTemplate(e.target.value as LabelTemplateId)}
              className="w-full px-3 py-2 border border-slate-300 dark:border-slate-700 rounded-lg bg-slate-50 dark:bg-slate-950 font-medium"
            >
              <optgroup label={L('থার্মাল স্টিকার রোল (১টি / ছোট লেবেল)', 'Thermal Label Rolls')}>
                {LABEL_TEMPLATES.filter((t) => t.group === 'thermal').map((t) => (
                  <option key={t.id} value={t.id}>
                    {L(t.labelBn, t.labelEn)}
                  </option>
                ))}
              </optgroup>
              <optgroup label={L('সাধারণ A4 স্টিকার শিট (একাধিক কলাম)', 'A4 Sticker Sheets')}>
                {LABEL_TEMPLATES.filter((t) => t.group === 'a4').map((t) => (
                  <option key={t.id} value={t.id}>
                    {L(t.labelBn, t.labelEn)}
                  </option>
                ))}
              </optgroup>
            </select>
            <p className="mt-1 text-[10px] text-slate-500 dark:text-slate-400 leading-snug">
              {L(
                'একটি করে প্রিন্ট করতে চাইলে থার্মাল ৫০×৩০ / ৪০×৩০ বাছুন। সাধারণ প্রিন্টারে A4 শিট দিন।',
                'Pick Thermal 50×30 or 40×30 for 1-up sticker rolls, or A4 for sheet printers.'
              )}
            </p>
          </div>

          {/* Copies per SKU + Quick Presets */}
          <div className="md:col-span-4">
            <div className="flex items-center justify-between mb-1">
              <label className="font-semibold text-slate-700 dark:text-slate-300">
                {L('প্রতি পণ্যে কয়টি স্টিকার?', 'Copies per SKU')}
              </label>
              <button
                type="button"
                onClick={() => setCustomCountsOpen((v) => !v)}
                className="inline-flex items-center gap-1 text-[11px] font-semibold text-blue-600 dark:text-blue-400 hover:underline"
              >
                <SlidersHorizontal className="w-3 h-3" />
                {L('আলাদা সংখ্যা দিন', 'Per-SKU Qty')}
              </button>
            </div>
            <div className="flex items-center gap-1.5 flex-wrap">
              <input
                type="number"
                min={1}
                max={200}
                value={copiesPerItem}
                onChange={(e) => applyGlobalCopies(Number(e.target.value) || 1)}
                className="w-16 px-2 py-1.5 border border-slate-300 dark:border-slate-700 rounded-lg bg-slate-50 dark:bg-slate-950 font-mono text-center font-bold"
              />
              {[1, 2, 4, 6, 10].map((preset) => {
                const isActive = Object.keys(perSkuCounts).length === 0 && copiesPerItem === preset;
                return (
                  <button
                    key={preset}
                    type="button"
                    onClick={() => applyGlobalCopies(preset)}
                    className={`px-2.5 py-1.5 rounded-lg border font-mono font-semibold text-[11px] transition-colors ${
                      isActive
                        ? 'bg-blue-600 text-white border-blue-600'
                        : 'border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 hover:bg-slate-50 dark:hover:bg-slate-800'
                    }`}
                  >
                    {preset}
                  </button>
                );
              })}
              <button
                type="button"
                onClick={handleMatchStock}
                className="px-2.5 py-1.5 rounded-lg border border-emerald-300 dark:border-emerald-800 bg-emerald-50 dark:bg-emerald-950/40 text-emerald-700 dark:text-emerald-300 font-semibold text-[11px] hover:bg-emerald-100"
              >
                {L('স্টক অনুযায়ী', 'Match Stock')}
              </button>
            </div>
            <p className="mt-1 text-[10px] text-slate-500 dark:text-slate-400 leading-snug">
              {L(
                'ডিফল্ট ১টি। "স্টক অনুযায়ী" চাপলে প্রতিটির বর্তমান স্টক সংখ্যার সমান স্টিকার হবে।',
                'Defaults to 1. Tap Match Stock to print one label per unit in stock.'
              )}
            </p>
          </div>

          {/* Symbology & Border & Density */}
          <div className="md:col-span-3 space-y-2">
            <div>
              <label className="block font-semibold text-slate-700 dark:text-slate-300 mb-1">
                {L('কোডের ধরন ও বর্ডার', 'Code Type & Border')}
              </label>
              <div className="grid grid-cols-2 gap-1.5">
                <button
                  type="button"
                  onClick={() => setSymbology('code128')}
                  className={`inline-flex items-center justify-center gap-1 py-1.5 rounded-lg border font-semibold text-[11px] ${
                    symbology === 'code128'
                      ? 'bg-slate-900 dark:bg-blue-600 text-white border-slate-900 dark:border-blue-600'
                      : 'border-slate-200 dark:border-slate-700'
                  }`}
                >
                  <ScanBarcode className="w-3.5 h-3.5" />
                  Barcode
                </button>
                <button
                  type="button"
                  onClick={() => setSymbology('qr')}
                  className={`inline-flex items-center justify-center gap-1 py-1.5 rounded-lg border font-semibold text-[11px] ${
                    symbology === 'qr'
                      ? 'bg-slate-900 dark:bg-blue-600 text-white border-slate-900 dark:border-blue-600'
                      : 'border-slate-200 dark:border-slate-700'
                  }`}
                >
                  <QrCode className="w-3.5 h-3.5" />
                  QR Label
                </button>
              </div>
            </div>
            <div className="grid grid-cols-2 gap-1.5">
              <select
                value={borderStyle}
                onChange={(e) => setBorderStyle(e.target.value as LabelBorderStyle)}
                className="px-2 py-1 border border-slate-200 dark:border-slate-700 rounded-lg bg-slate-50 dark:bg-slate-950 text-[11px]"
                title={L('কাটার লাইন / বর্ডার', 'Border / Cut line')}
              >
                <option value="dashed">{L('কাটার দাগ', 'Dashed Cut')}</option>
                <option value="solid">{L('সলিড বর্ডার', 'Solid Box')}</option>
                <option value="none">{L('বর্ডার ছাড়া', 'Borderless')}</option>
              </select>
              <select
                value={density}
                onChange={(e) => setDensity(e.target.value as BarcodeDensity)}
                disabled={symbology === 'qr'}
                className="px-2 py-1 border border-slate-200 dark:border-slate-700 rounded-lg bg-slate-50 dark:bg-slate-950 text-[11px] disabled:opacity-50"
                title={L('বারকোডের উচ্চতা', 'Barcode Height')}
              >
                <option value="compact">{L('ছোট বার', 'Compact')}</option>
                <option value="standard">{L('মাঝারি বার', 'Standard')}</option>
                <option value="tall">{L('বড় বার', 'Tall Scan')}</option>
              </select>
            </div>
          </div>
        </div>

        {/* Field Visibility Toggles & A4 Skip Offset */}
        <div className="px-4 py-2.5 border-t border-slate-100 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-950/40 flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-1.5">
            <span className="text-[11px] font-semibold text-slate-500 dark:text-slate-400 me-1">
              {L('স্টিকারে কী দেখাবে:', 'Show on Label:')}
            </span>
            {(
              [
                [showShopName, setShowShopName, L('দোকানের নাম', 'Shop Name')],
                [showProductName, setShowProductName, L('পণ্যের নাম', 'Name')],
                [showMeta, setShowMeta, L('গ্রেড ও র‍্যাক', 'Grade/Rack')],
                [showSku, setShowSku, 'SKU'],
                [showDigits, setShowDigits, L('কোড নম্বর', 'Digits')],
                [showRetail, setShowRetail, L('খুচরা দাম (R)', 'Retail (R)')],
                [showWholesale, setShowWholesale, L('পাইকারি দাম (W)', 'Wholesale (W)')],
                [mrpPrefix, setMrpPrefix, L('MRP লেখা', 'MRP Label')],
              ] as const
            ).map(([active, setter, label], idx) => (
              <button
                key={idx}
                type="button"
                onClick={() => setter((v) => !v)}
                className={`inline-flex items-center gap-1 px-2 py-1 rounded-md border text-[11px] font-medium transition-colors ${
                  active
                    ? 'bg-blue-50 dark:bg-blue-950/50 border-blue-400 dark:border-blue-700 text-blue-700 dark:text-blue-300'
                    : 'bg-white dark:bg-slate-900 border-slate-200 dark:border-slate-700 text-slate-500 dark:text-slate-400'
                }`}
              >
                {active && <Check className="w-3 h-3" />}
                {label}
              </button>
            ))}
          </div>

          {activeTemplate.group === 'a4' && (
            <div className="flex items-center gap-2 text-[11px]">
              <span className="text-slate-600 dark:text-slate-400 font-medium">
                {L('ব্যবহৃত ঘর বাদ দিন:', 'Skip used slots:')}
              </span>
              <input
                type="number"
                min={0}
                max={48}
                value={skipSlots}
                onChange={(e) => setSkipSlots(Math.max(0, Math.min(48, Number(e.target.value) || 0)))}
                className="w-14 px-2 py-1 border border-slate-300 dark:border-slate-700 rounded-md bg-white dark:bg-slate-900 font-mono text-center"
              />
            </div>
          )}
        </div>

        {/* Optional Per-SKU Custom Quantities Drawer */}
        {customCountsOpen && (
          <div className="px-4 py-3 border-t border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 space-y-2">
            <div className="flex items-center justify-between">
              <span className="font-semibold text-slate-800 dark:text-slate-200">
                {L(
                  'প্রতিটি পণ্যের জন্য আলাদা স্টিকার সংখ্যা (0 দিলে বাদ যাবে)',
                  'Custom Sticker Count per Product (0 to skip)'
                )}
              </span>
              <button
                type="button"
                onClick={() => setCustomCountsOpen(false)}
                className="text-[11px] font-medium text-slate-500 hover:underline"
              >
                {L('বন্ধ করুন', 'Hide')}
              </button>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2 max-h-48 overflow-y-auto pr-1">
              {products.map((p) => {
                const count = getSkuCount(p);
                return (
                  <div
                    key={p.id}
                    className="flex items-center justify-between gap-2 p-2 rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950"
                  >
                    <div className="min-w-0 flex-1">
                      <div className="font-semibold truncate text-slate-900 dark:text-white">
                        {p.brand} {p.modelName}
                      </div>
                      <div className="text-[10px] font-mono text-slate-500 dark:text-slate-400">
                        {p.sku} · {L('স্টক', 'Stock')}: {p.stockQty}
                      </div>
                    </div>
                    <input
                      type="number"
                      min={0}
                      max={200}
                      value={count}
                      onChange={(e) =>
                        setPerSkuCounts((prev) => ({
                          ...prev,
                          [p.id]: Math.max(0, Math.min(200, Number(e.target.value) || 0)),
                        }))
                      }
                      className="w-16 px-2 py-1 text-center font-mono font-bold border border-slate-300 dark:border-slate-700 rounded bg-white dark:bg-slate-900"
                    />
                  </div>
                );
              })}
            </div>
          </div>
        )}
      </div>

      {/* Live Print Sheet Preview */}
      <div className={`print-sheet print-labels mx-auto rounded-xl print:rounded-none shadow-lg print:shadow-none ${activeTemplate.sheetClass}`}>
        <div className={activeTemplate.gridClass}>
          {Array.from({ length: emptySlots }, (_, idx) => (
            <div
              key={`skip_${idx}`}
              className="border border-dashed border-slate-200/70 rounded min-h-[26mm] flex items-center justify-center text-[10px] text-slate-400 print:border-transparent print:text-transparent"
            >
              {L('ফাঁকা (ব্যবহৃত)', 'Used')}
            </div>
          ))}

          {labels.map(({ product, key }) => {
            const codeValue = product.barcode || product.sku;
            return (
              <div
                key={key}
                className={`${borderClass} ${activeTemplate.cardWidthClass} ${
                  activeTemplate.isRollSingle ? 'print-page-break-after' : ''
                } p-1.5 print:p-1 text-center bg-white text-black flex flex-col justify-center gap-0.5 break-inside-avoid overflow-hidden`}
              >
                {showShopName && shopName && (
                  <div className="text-[8.5px] font-bold uppercase tracking-wider text-slate-700 truncate leading-none">
                    {shopName}
                  </div>
                )}
                {showProductName && (
                  <div className="text-[10.5px] font-bold truncate leading-tight text-black">
                    {product.brand} {product.modelName}
                  </div>
                )}
                {(showMeta || showSku) && (
                  <div className="text-[8.5px] text-slate-700 truncate leading-none">
                    {[
                      showMeta ? product.qualityGrade : '',
                      showMeta && product.rackLocation ? `Rack ${product.rackLocation}` : '',
                      showSku ? product.sku : '',
                    ]
                      .filter(Boolean)
                      .join(' · ')}
                  </div>
                )}

                <div className="flex justify-center items-center py-0.5">
                  {symbology === 'qr' ? (
                    <div className="flex flex-col items-center gap-0.5">
                      <QRCodeSVG value={codeValue} size={activeTemplate.qrSize} level="M" />
                      {showDigits && (
                        <span className="text-[8px] font-mono font-semibold tracking-wider text-black">
                          {codeValue}
                        </span>
                      )}
                    </div>
                  ) : (
                    <BarcodeSvg
                      value={codeValue}
                      height={activeTemplate.barcodeH[density]}
                      width={activeTemplate.barcodeW}
                      displayValue={showDigits}
                      fontSize={activeTemplate.fontSize}
                      className="max-w-full h-auto"
                    />
                  )}
                </div>

                {(showRetail || showWholesale) && (
                  <div
                    className={`flex items-center text-[9.5px] font-mono font-bold px-1 leading-none text-black ${
                      showRetail && showWholesale ? 'justify-between' : 'justify-center'
                    }`}
                  >
                    {showWholesale && <span>W:{formatBdt(product.wholesalePrice)}</span>}
                    {showRetail && (
                      <span>
                        {mrpPrefix ? 'MRP ' : showWholesale ? 'R:' : ''}
                        {formatBdt(product.retailPrice)}
                      </span>
                    )}
                  </div>
                )}
              </div>
            );
          })}
        </div>

        {labels.length === 0 && (
          <div className="no-print py-16 text-center text-xs text-slate-500">
            {L(
              'কোনো স্টিকার সিলেক্ট নেই — উপরের সংখ্যা ১ বা তার বেশি করুন।',
              'No stickers queued — set count to 1 or more above.'
            )}
          </div>
        )}
      </div>
    </div>
  );
}
