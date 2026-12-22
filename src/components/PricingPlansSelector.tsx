import { Check } from 'lucide-react';
import { getPlanPrice, SUBSCRIPTION_PLANS } from '../config/subscriptionPlans';
import { makeL } from '../i18n';
import type { BillingCycle, LangCode, PaidShopPlan } from '../types';
import { formatBdt } from '../utils/format';

interface PricingPlansSelectorProps {
  lang: LangCode;
  selectedPlan: PaidShopPlan;
  selectedCycle: BillingCycle;
  onSelectPlan: (plan: PaidShopPlan) => void;
  onSelectCycle: (cycle: BillingCycle) => void;
  compact?: boolean;
}

export function PricingPlansSelector({
  lang,
  selectedPlan,
  selectedCycle,
  onSelectPlan,
  onSelectCycle,
  compact = false,
}: PricingPlansSelectorProps) {
  const L = makeL(lang);

  return (
    <div className="space-y-3">
      {/* Monthly / Yearly Toggle */}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="inline-flex items-center p-1 rounded-xl bg-slate-200/70 dark:bg-slate-800/80 border border-slate-200 dark:border-slate-700">
          <button
            type="button"
            onClick={() => onSelectCycle('monthly')}
            className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition-colors whitespace-nowrap ${
              selectedCycle === 'monthly'
                ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-white shadow-xs'
                : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
            }`}
          >
            {L('মাসিক (৩০ দিন)', 'Monthly (30d)', 'मासिक (30 दिन)', 'ماہانہ (30 دن)')}
          </button>
          <button
            type="button"
            onClick={() => onSelectCycle('yearly')}
            className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition-colors whitespace-nowrap ${
              selectedCycle === 'yearly'
                ? 'bg-blue-600 text-white shadow-xs'
                : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
            }`}
          >
            {L('বার্ষিক (২ মাস ফ্রি)', 'Yearly (2 mo free)', 'वार्षिक (2 माह मुफ़्त)', 'سالانہ (2 ماہ مفت)')}
          </button>
        </div>

        <span className="text-[11px] font-medium text-emerald-700 dark:text-emerald-400">
          {selectedCycle === 'yearly'
            ? L('১০ মাসের দামে ১২ মাস ব্যবহার', 'Pay 10 months, get 12 months', '10 माह के दाम में 12 माह', '10 ماہ کی قیمت میں 12 ماہ')
            : L('নতুন দোকানে ১৫ দিন ফ্রি ট্রায়াল', '15-day free trial for new shops', 'नई दुकान पर 15 दिन ट्रायल', 'نئی دکان پر 15 دن مفت ٹرائل')}
        </span>
      </div>

      {/* 3 Paid Plan Cards */}
      <div className={`grid grid-cols-1 ${compact ? 'sm:grid-cols-3 gap-2.5' : 'md:grid-cols-3 gap-3'}`}>
        {SUBSCRIPTION_PLANS.map((plan) => {
          const isSelected = selectedPlan === plan.id;
          const price = getPlanPrice(plan.id, selectedCycle);
          const periodLabel =
            selectedCycle === 'monthly'
              ? L('/মাস', '/mo', '/माह', '/ماہ')
              : L('/বছর', '/yr', '/वर्ष', '/سال');

          return (
            <button
              key={plan.id}
              type="button"
              onClick={() => onSelectPlan(plan.id)}
              className={`text-left rounded-xl border p-3.5 transition-all flex flex-col gap-2 relative ${
                isSelected
                  ? 'border-blue-600 bg-blue-50/60 dark:bg-blue-950/30 ring-1 ring-blue-600/30'
                  : 'border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 hover:border-slate-300 dark:hover:border-slate-600'
              }`}
            >
              <div className="flex items-start justify-between gap-2">
                <div className="min-w-0">
                  <div className="text-xs font-bold text-slate-900 dark:text-white leading-snug">
                    {plan.name[lang]}
                  </div>
                  <div className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5 leading-snug">
                    {plan.tagline[lang]}
                  </div>
                </div>
                {plan.badge && (
                  <span className="text-[10px] font-bold uppercase tracking-wide text-blue-700 dark:text-blue-300 shrink-0">
                    {plan.badge[lang]}
                  </span>
                )}
              </div>

              <div className="pt-1 flex items-baseline gap-1">
                <span className="text-xl font-extrabold font-mono tabular-nums text-slate-900 dark:text-white">
                  {formatBdt(price)}
                </span>
                <span className="text-[11px] text-slate-500 dark:text-slate-400">{periodLabel}</span>
              </div>

              {!compact && (
                <ul className="space-y-1.5 pt-1 border-t border-slate-100 dark:border-slate-800">
                  {plan.features[lang].map((feat, i) => (
                    <li
                      key={i}
                      className="flex items-start gap-1.5 text-[11px] text-slate-700 dark:text-slate-300 leading-snug"
                    >
                      <Check className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400 shrink-0 mt-0.5" />
                      <span>{feat}</span>
                    </li>
                  ))}
                </ul>
              )}

              <div
                className={`mt-auto pt-1 text-[11px] font-semibold ${
                  isSelected ? 'text-blue-700 dark:text-blue-300' : 'text-slate-500 dark:text-slate-400'
                }`}
              >
                {isSelected
                  ? L('✓ নির্বাচিত প্ল্যান', '✓ Selected plan', '✓ चयनित प्लान', '✓ منتخب پلان')
                  : L('প্ল্যান নির্বাচন করুন', 'Select plan', 'प्लान चुनें', 'پلان منتخب کریں')}
              </div>
            </button>
          );
        })}
      </div>
    </div>
  );
}
