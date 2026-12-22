import { Check, Copy, Wallet } from 'lucide-react';
import { useState } from 'react';
import { makeL } from '../i18n';
import type { LangCode, PlatformPaymentAccount, PlatformPaymentConfig } from '../types';
import { formatBdt } from '../utils/format';
import { SUPPORT_PHONE_DISPLAY, SUPPORT_PHONE_RAW } from './HishabDeskLogo';

export const DEFAULT_PAYMENT_METHODS = [
  'bKash',
  'Nagad',
  'Rocket',
  'UPI',
  'JazzCash',
  'Easypaisa',
  'Bank Transfer',
] as const;

export function getActivePaymentAccounts(
  config: PlatformPaymentConfig | null | undefined
): PlatformPaymentAccount[] {
  if (!config || !Array.isArray(config.accounts)) return [];
  return config.accounts.filter((a) => a.enabled && a.accountNumber.trim().length > 0);
}

export function getPaymentMethodOptions(
  config: PlatformPaymentConfig | null | undefined
): string[] {
  const active = getActivePaymentAccounts(config);
  if (active.length === 0) return [...DEFAULT_PAYMENT_METHODS];
  const seen = new Set<string>();
  const list: string[] = [];
  for (const acc of active) {
    const label = acc.provider.trim();
    if (label && !seen.has(label.toLowerCase())) {
      seen.add(label.toLowerCase());
      list.push(label);
    }
  }
  return list.length > 0 ? list : [...DEFAULT_PAYMENT_METHODS];
}

interface PaymentAccountsBoxProps {
  lang: LangCode;
  config: PlatformPaymentConfig | null | undefined;
  selectedMethod?: string;
  onSelectMethod?: (method: string) => void;
  amountBdt?: number;
}

export function PaymentAccountsBox({
  lang,
  config,
  selectedMethod,
  onSelectMethod,
  amountBdt,
}: PaymentAccountsBoxProps) {
  const L = makeL(lang);
  const [copiedId, setCopiedId] = useState('');
  const activeAccounts = getActivePaymentAccounts(config);

  const handleCopy = (id: string, value: string) => {
    navigator.clipboard?.writeText(value).catch(() => {});
    setCopiedId(id);
    window.setTimeout(() => {
      setCopiedId((prev) => (prev === id ? '' : prev));
    }, 1800);
  };

  if (activeAccounts.length === 0) {
    return (
      <div className="p-3 rounded-lg bg-emerald-50 dark:bg-emerald-950/30 border border-emerald-200 dark:border-emerald-900 flex flex-wrap items-center justify-between gap-2">
        <div>
          <div className="text-[11px] text-emerald-800 dark:text-emerald-300 font-medium">
            {L(
              'পেমেন্ট ও হেল্প ডেস্ক নম্বর (bKash / Nagad / Rocket / WhatsApp):',
              'Payment & Support Number (WhatsApp / bKash / Nagad):',
              'भुगतान और सहायता नंबर (WhatsApp / UPI के लिए संपर्क करें):',
              'ادائیگی اور سپورٹ نمبر (WhatsApp / رابطہ):'
            )}
          </div>
          <div className="text-base font-bold font-mono tabular-nums text-emerald-700 dark:text-emerald-300">
            {SUPPORT_PHONE_RAW}{' '}
            <span className="text-[11px] font-sans font-normal text-slate-500">
              ({SUPPORT_PHONE_DISPLAY})
            </span>
          </div>
        </div>
        <button
          type="button"
          onClick={() => handleCopy('fallback', SUPPORT_PHONE_RAW)}
          className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-white dark:bg-slate-900 border border-emerald-300 dark:border-emerald-800 text-emerald-700 dark:text-emerald-300 font-semibold text-xs"
        >
          {copiedId === 'fallback' ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
          <span>{copiedId === 'fallback' ? L('কপি হয়েছে', 'Copied', 'कॉपी हुआ', 'کاپی ہو گیا') : L('নম্বর কপি', 'Copy', 'कॉपी', 'کاپی')}</span>
        </button>
      </div>
    );
  }

  return (
    <div className="rounded-lg bg-emerald-50/70 dark:bg-emerald-950/25 border border-emerald-200 dark:border-emerald-900/70 p-3 space-y-2">
      <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-emerald-800 dark:text-emerald-300 font-medium">
        <span className="inline-flex items-center gap-1.5">
          <Wallet className="w-3.5 h-3.5" />
          {L(
            'নিচের যেকোনো পেমেন্ট অ্যাকাউন্টে টাকা পাঠিয়ে TrxID জমা দিন:',
            'Send payment to any account below, then submit your TrxID:',
            'नीचे किसी भी खाते में भुगतान भेजें और अपना TrxID जमा करें:',
            'نیچے دیے گئے کسی بھی اکاؤنٹ پر رقم بھیج کر اپنا TrxID جمع کریں:'
          )}
        </span>
        {typeof amountBdt === 'number' && amountBdt > 0 && (
          <span className="font-mono font-bold tabular-nums text-emerald-700 dark:text-emerald-300">
            {L('মোট:', 'Amount:', 'राशि:', 'رقم:')} {formatBdt(amountBdt)}
          </span>
        )}
      </div>

      <div className="grid grid-cols-1 gap-2">
        {activeAccounts.map((acc) => {
          const isSelected = Boolean(
            selectedMethod && selectedMethod.toLowerCase() === acc.provider.trim().toLowerCase()
          );
          const isCopied = copiedId === acc.id;
          return (
            <div
              key={acc.id}
              onClick={() => onSelectMethod?.(acc.provider)}
              role={onSelectMethod ? 'button' : undefined}
              tabIndex={onSelectMethod ? 0 : undefined}
              onKeyDown={(e) => {
                if (onSelectMethod && (e.key === 'Enter' || e.key === ' ')) {
                  e.preventDefault();
                  onSelectMethod(acc.provider);
                }
              }}
              className={`flex flex-wrap items-center justify-between gap-2 px-3 py-2 rounded-lg bg-white dark:bg-slate-900 border transition-colors ${
                onSelectMethod ? 'cursor-pointer' : ''
              } ${
                isSelected
                  ? 'border-emerald-500 ring-1 ring-emerald-500/30'
                  : 'border-slate-200 dark:border-slate-800 hover:border-emerald-300 dark:hover:border-emerald-700'
              }`}
            >
              <div className="min-w-0 space-y-0.5">
                <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs">
                  <span className="font-semibold text-slate-900 dark:text-white">
                    {acc.provider}
                  </span>
                  <span className="text-[11px] text-slate-500 dark:text-slate-400">
                    · {acc.accountType}
                  </span>
                  {acc.accountName && (
                    <span className="text-[11px] text-slate-500 dark:text-slate-400 truncate">
                      · {acc.accountName}
                    </span>
                  )}
                </div>
                <div className="font-mono font-bold tabular-nums text-sm text-emerald-700 dark:text-emerald-300 break-all">
                  {acc.accountNumber}
                </div>
                {acc.note && (
                  <div className="text-[11px] text-slate-500 dark:text-slate-400">{acc.note}</div>
                )}
              </div>

              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  handleCopy(acc.id, acc.accountNumber);
                }}
                className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-emerald-50 dark:bg-emerald-950/50 border border-emerald-200 dark:border-emerald-800 text-emerald-700 dark:text-emerald-300 font-semibold text-xs shrink-0 hover:bg-emerald-100 dark:hover:bg-emerald-900/50"
              >
                {isCopied ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
                <span>{isCopied ? L('কপি হয়েছে', 'Copied', 'कॉपी हुआ', 'کاپی ہو گیا') : L('কপি', 'Copy', 'कॉपी', 'کاپی')}</span>
              </button>
            </div>
          );
        })}
      </div>

      {config?.instructions && (
        <p className="text-[11px] text-slate-600 dark:text-slate-300 pt-1 border-t border-emerald-200/70 dark:border-emerald-900/60">
          {config.instructions}
        </p>
      )}
    </div>
  );
}
