import React from 'react';
import { ShieldCheck, Printer, Phone, Calendar, ArrowRight, CheckCircle2, AlertCircle } from 'lucide-react';
import { DigitalMemoPayload } from '../utils/digitalMemo';
import { getActiveCurrencySymbol } from '../utils/format';
import { HishabDeskLogo } from './HishabDeskLogo';

interface DigitalMemoVerifyViewProps {
  memo: DigitalMemoPayload;
  onClose?: () => void;
}

const bdt = (val: number) => `${getActiveCurrencySymbol()}${Number(val || 0).toLocaleString('en-US')}`;

export const DigitalMemoVerifyView: React.FC<DigitalMemoVerifyViewProps> = ({ memo, onClose }) => {
  const isPaid = memo.u <= 0;

  return (
    <div className="print-modal-root min-h-screen bg-slate-50 dark:bg-slate-950 text-slate-900 dark:text-slate-100 py-6 px-4 sm:py-10 print:bg-white print:text-slate-950 print:p-0">
      <style>{'@media print { @page { size: A4 portrait; margin: 10mm; } }'}</style>
      <div className="max-w-lg mx-auto">
        <div className="mb-4 flex items-center justify-between print:hidden">
          <div className="flex items-center gap-2">
            <HishabDeskLogo size="sm" />
            <span className="text-sm font-bold tracking-tight text-slate-900 dark:text-white">
              HishabDesk
            </span>
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => window.print()}
              className="px-3 py-1.5 text-xs font-medium rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 hover:bg-slate-100 dark:hover:bg-slate-800 inline-flex items-center gap-1.5 whitespace-nowrap"
            >
              <Printer className="w-3.5 h-3.5" />
              Print
            </button>
            {onClose && (
              <button
                type="button"
                onClick={onClose}
                className="px-3 py-1.5 text-xs font-medium rounded-lg bg-slate-900 dark:bg-white text-white dark:text-slate-900 hover:opacity-90 whitespace-nowrap"
              >
                Open App
              </button>
            )}
          </div>
        </div>

        <div className="print-sheet print-verify-memo bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden shadow-sm print:border-slate-300 print:shadow-none">
          <div className="px-5 py-4 border-b border-slate-200 dark:border-slate-800 bg-emerald-50/70 dark:bg-emerald-950/30 flex items-center justify-between gap-3">
            <div className="flex items-center gap-2.5 min-w-0">
              <ShieldCheck className="w-5 h-5 text-emerald-600 dark:text-emerald-400 shrink-0" />
              <div className="min-w-0">
                <p className="text-xs font-semibold text-emerald-800 dark:text-emerald-300">
                  Verified Digital Memo · ডিজিটাল মেমো
                </p>
                <p className="text-[11px] text-emerald-700/80 dark:text-emerald-400/80 truncate">
                  Issued via HishabDesk QR Verification
                </p>
              </div>
            </div>
            <span className="font-mono text-xs font-bold tabular-nums text-slate-900 dark:text-white shrink-0">
              {memo.m}
            </span>
          </div>

          <div className="p-5 space-y-5">
            <div className="flex items-start justify-between gap-4 border-b border-slate-100 dark:border-slate-800 pb-4">
              <div className="min-w-0">
                <h1 className="text-lg font-bold tracking-tight text-slate-900 dark:text-white break-words">
                  {memo.s}
                </h1>
                {memo.ad && (
                  <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">{memo.ad}</p>
                )}
                {memo.ph && (
                  <p className="text-xs font-mono text-slate-700 dark:text-slate-300 mt-1 inline-flex items-center gap-1">
                    <Phone className="w-3 h-3" />
                    {memo.ph}
                  </p>
                )}
              </div>
              <div className="text-right shrink-0">
                <p className="text-[11px] text-slate-500 dark:text-slate-400 uppercase tracking-wide">
                  {memo.st === 'wholesale' ? 'Wholesale' : 'Retail'}
                </p>
                {memo.d && (
                  <p className="text-xs font-mono tabular-nums text-slate-700 dark:text-slate-300 mt-1 inline-flex items-center gap-1">
                    <Calendar className="w-3 h-3" />
                    {memo.d}
                  </p>
                )}
              </div>
            </div>

            <div className="flex items-center justify-between text-xs gap-3">
              <div className="min-w-0">
                <span className="text-slate-500 dark:text-slate-400">Customer: </span>
                <span className="font-semibold text-slate-900 dark:text-white">{memo.cn}</span>
                {memo.cp && <span className="font-mono text-slate-500 dark:text-slate-400"> · {memo.cp}</span>}
              </div>
              <div className="inline-flex items-center gap-1 font-semibold shrink-0">
                {isPaid ? (
                  <>
                    <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400" />
                    <span className="text-emerald-700 dark:text-emerald-400">Paid</span>
                  </>
                ) : (
                  <>
                    <AlertCircle className="w-3.5 h-3.5 text-amber-600 dark:text-amber-400" />
                    <span className="text-amber-700 dark:text-amber-400">Due {bdt(memo.u)}</span>
                  </>
                )}
              </div>
            </div>

            <div className="border-t border-b border-slate-200 dark:border-slate-800 divide-y divide-slate-100 dark:divide-slate-800/80">
              <div className="py-2 flex items-center justify-between text-[11px] font-semibold text-slate-500 dark:text-slate-400 uppercase tracking-wide">
                <span>Item / Serial</span>
                <span className="tabular-nums">Qty × Rate = Total</span>
              </div>
              {memo.it.map((row, idx) => {
                const [name, qty, rate, total, serialNo, warrantyDays] = row;
                return (
                  <div key={`${name}-${idx}`} className="py-2.5 flex items-start justify-between gap-3 text-xs">
                    <div className="min-w-0">
                      <p className="font-medium text-slate-900 dark:text-slate-100 break-words">{name}</p>
                      {(serialNo || warrantyDays > 0) && (
                        <p className="text-[11px] font-mono text-slate-500 dark:text-slate-400 mt-0.5 break-all">
                          {[
                            serialNo ? `SN/IMEI: ${serialNo}` : '',
                            warrantyDays > 0 ? `Warranty: ${warrantyDays}d` : '',
                          ]
                            .filter(Boolean)
                            .join(' · ')}
                        </p>
                      )}
                    </div>
                    <div className="text-right font-mono tabular-nums shrink-0">
                      <p className="font-semibold text-slate-900 dark:text-white">{bdt(total)}</p>
                      <p className="text-[11px] text-slate-500 dark:text-slate-400">
                        {qty} × {bdt(rate)}
                      </p>
                    </div>
                  </div>
                );
              })}
              {memo.ic > memo.it.length && (
                <div className="py-2 text-[11px] text-slate-500 dark:text-slate-400">
                  + {memo.ic - memo.it.length} more item(s) listed on printed copy
                </div>
              )}
            </div>

            <div className="space-y-1.5 text-xs font-mono tabular-nums">
              <div className="flex justify-between text-slate-600 dark:text-slate-400">
                <span>Subtotal</span>
                <span>{bdt(memo.sub)}</span>
              </div>
              {memo.dis > 0 && (
                <div className="flex justify-between text-slate-600 dark:text-slate-400">
                  <span>Discount</span>
                  <span>-{bdt(memo.dis)}</span>
                </div>
              )}
              {memo.cou > 0 && (
                <div className="flex justify-between text-slate-600 dark:text-slate-400">
                  <span>Courier / Delivery</span>
                  <span>{bdt(memo.cou)}</span>
                </div>
              )}
              <div className="flex justify-between font-semibold text-slate-900 dark:text-white pt-1.5 border-t border-slate-100 dark:border-slate-800">
                <span>Net Bill</span>
                <span>{bdt(memo.t)}</span>
              </div>
              {memo.pd !== 0 && (
                <div className="flex justify-between text-slate-600 dark:text-slate-400">
                  <span>Previous Due</span>
                  <span>{bdt(memo.pd)}</span>
                </div>
              )}
              <div className="flex justify-between text-sm font-bold text-slate-900 dark:text-white pt-1">
                <span>Grand Total</span>
                <span>{bdt(memo.gt)}</span>
              </div>
              <div className="flex justify-between text-emerald-700 dark:text-emerald-400">
                <span>Paid ({memo.pm})</span>
                <span>{bdt(memo.p)}</span>
              </div>
              <div className="flex justify-between font-bold text-amber-700 dark:text-amber-400 pt-1 border-t border-slate-100 dark:border-slate-800">
                <span>Due Balance</span>
                <span>{bdt(memo.u)}</span>
              </div>
            </div>

            {memo.w && (
              <p className="text-[11px] leading-relaxed text-slate-500 dark:text-slate-400 border-t border-slate-100 dark:border-slate-800 pt-3">
                Warranty: {memo.w}
              </p>
            )}
          </div>
        </div>

        <div className="mt-5 p-4 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 print:hidden">
          <div>
            <p className="text-xs font-semibold text-slate-900 dark:text-white">
              আপনার দোকানের জন্যও এমন ডিজিটাল মেমো চান?
            </p>
            <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">
              Powered by HishabDesk · ১৫ দিনের ফ্রি ট্রায়াল শুরু করুন · সাপোর্ট: 01411170955
            </p>
          </div>
          <a
            href="/"
            className="px-3.5 py-2 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold inline-flex items-center justify-center gap-1.5 whitespace-nowrap shrink-0"
          >
            Free Trial
            <ArrowRight className="w-3.5 h-3.5" />
          </a>
        </div>
      </div>
    </div>
  );
};
