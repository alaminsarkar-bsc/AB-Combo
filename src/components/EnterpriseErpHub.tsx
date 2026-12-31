import {
  ArrowLeftRight,
  Award,
  Globe2,
  Landmark,
  Lock,
  Scale,
  ShieldAlert,
  Tag,
} from 'lucide-react';
import { useMemo, useState } from 'react';
import { makeL } from '../i18n';
import type {
  AccountingPeriodLock,
  ChinaShipment,
  CommissionSlab,
  ContraEntry,
  Dealer,
  FxContract,
  LangCode,
  LedgerTransaction,
  LocalPurchase,
  PdcCheque,
  PriceBookRule,
  Product,
  SaleMemo,
  StoreSettings,
  Supplier,
} from '../types';
import { computeArAging } from '../utils/enterpriseAnalytics';
import {
  CommissionSlabsPanel,
  FxImportLcPanel,
  InventoryValuationPanel,
  PriceBooksMarginPanel,
} from './EnterpriseFinancePanels';
import {
  AgingRiskPanel,
  ContraNettingPanel,
  PdcBankReconciliationPanel,
  PeriodLockPanel,
} from './EnterpriseGovernancePanels';

export type EnterpriseModuleId =
  | 'period_lock'
  | 'pdc_bank'
  | 'aging_risk'
  | 'contra'
  | 'valuation'
  | 'fx_lc'
  | 'commissions'
  | 'price_books';

interface EnterpriseErpHubProps {
  lang: LangCode;
  orgId: string;
  uid: string;
  userName: string;
  products: Product[];
  dealers: Dealer[];
  suppliers: Supplier[];
  purchases: LocalPurchase[];
  shipments: ChinaShipment[];
  sales: SaleMemo[];
  ledgerEntries: LedgerTransaction[];
  settings: StoreSettings | null;
  periodLocks: AccountingPeriodLock[];
  pdcCheques: PdcCheque[];
  contraEntries: ContraEntry[];
  fxContracts: FxContract[];
  commissionSlabs: CommissionSlab[];
  priceRules: PriceBookRule[];
  onRefresh: () => Promise<void>;
}

export function EnterpriseErpHub({
  lang,
  orgId,
  uid,
  userName,
  products,
  dealers,
  suppliers,
  purchases,
  shipments,
  sales,
  ledgerEntries,
  settings,
  periodLocks,
  pdcCheques,
  contraEntries,
  fxContracts,
  commissionSlabs,
  priceRules,
  onRefresh,
}: EnterpriseErpHubProps) {
  const L = makeL(lang);
  const [active, setActive] = useState<EnterpriseModuleId>('period_lock');
  const [toast, setToast] = useState<{ msg: string; isErr?: boolean } | null>(null);

  const notify = (msg: string, isErr?: boolean) => {
    setToast({ msg, isErr });
    window.setTimeout(() => {
      setToast((prev) => (prev?.msg === msg ? null : prev));
    }, 3600);
  };

  const badges = useMemo(() => {
    const lockedCount = periodLocks.filter((p) => p.status === 'locked').length;
    const duePdcCount = pdcCheques.filter((c) => {
      if (c.status !== 'pending' && c.status !== 'deposited') return false;
      const [y, m, d] = c.maturityDate.split('-').map(Number);
      if (!y || !m || !d) return false;
      const now = new Date();
      const today = new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime();
      return (new Date(y, m - 1, d).getTime() - today) / 86400000 <= 7;
    }).length;
    const highRiskCount = computeArAging(dealers, sales, pdcCheques).filter(
      (r) => r.riskGrade === 'D' || r.riskGrade === 'C'
    ).length;
    const openFxCount = fxContracts.filter((f) => f.status === 'open').length;
    return {
      lockedCount,
      duePdcCount,
      highRiskCount,
      contraCount: contraEntries.length,
      openFxCount,
      slabCount: commissionSlabs.length,
      ruleCount: priceRules.length,
    };
  }, [periodLocks, pdcCheques, dealers, sales, fxContracts, contraEntries, commissionSlabs, priceRules]);

  const modules: Array<{
    id: EnterpriseModuleId;
    label: string;
    icon: typeof Lock;
    badge?: number;
    badgeTone?: string;
  }> = [
    {
      id: 'period_lock',
      label: L('পিরিয়ড লক', 'Period Lock'),
      icon: Lock,
      badge: badges.lockedCount || undefined,
      badgeTone: 'bg-rose-100 text-rose-800 dark:bg-rose-950/60 dark:text-rose-300',
    },
    {
      id: 'pdc_bank',
      label: L('PDC ও ব্যাংক', 'PDC & Bank'),
      icon: Landmark,
      badge: badges.duePdcCount || undefined,
      badgeTone: 'bg-amber-100 text-amber-800 dark:bg-amber-950/60 dark:text-amber-300',
    },
    {
      id: 'aging_risk',
      label: L('বকেয়া ও রিস্ক', 'AR/AP Aging'),
      icon: ShieldAlert,
      badge: badges.highRiskCount || undefined,
      badgeTone: 'bg-rose-100 text-rose-800 dark:bg-rose-950/60 dark:text-rose-300',
    },
    {
      id: 'contra',
      label: L('কন্ট্রা নেটিং', 'Contra Netting'),
      icon: ArrowLeftRight,
      badge: badges.contraCount || undefined,
      badgeTone: 'bg-indigo-100 text-indigo-800 dark:bg-indigo-950/60 dark:text-indigo-300',
    },
    {
      id: 'valuation',
      label: L('FIFO ও ব্যালেন্স শিট', 'Valuation & BS'),
      icon: Scale,
    },
    {
      id: 'fx_lc',
      label: L('FX ও LC/TT', 'FX & LC/TT'),
      icon: Globe2,
      badge: badges.openFxCount || undefined,
      badgeTone: 'bg-sky-100 text-sky-800 dark:bg-sky-950/60 dark:text-sky-300',
    },
    {
      id: 'commissions',
      label: L('SR কমিশন', 'Commissions'),
      icon: Award,
      badge: badges.slabCount || undefined,
      badgeTone: 'bg-amber-100 text-amber-800 dark:bg-amber-950/60 dark:text-amber-300',
    },
    {
      id: 'price_books',
      label: L('প্রাইস বুক ও মার্জিন', 'Price & Margin'),
      icon: Tag,
      badge: badges.ruleCount || undefined,
      badgeTone: 'bg-emerald-100 text-emerald-800 dark:bg-emerald-950/60 dark:text-emerald-300',
    },
  ];

  return (
    <div className="space-y-4">
      {toast && (
        <div
          className={`fixed bottom-20 left-1/2 z-[60] -translate-x-1/2 rounded-xl px-4 py-2.5 text-xs font-bold shadow-lg ${
            toast.isErr
              ? 'bg-rose-700 text-white dark:bg-rose-600'
              : 'bg-slate-900 text-white dark:bg-slate-100 dark:text-slate-900'
          }`}
        >
          {toast.msg}
        </div>
      )}

      <div className="rounded-2xl border border-slate-200 dark:border-slate-700 bg-gradient-to-r from-slate-900 via-slate-800 to-indigo-950 p-4 text-white shadow-sm">
        <h3 className="text-base font-extrabold tracking-tight">
          {L('এন্টারপ্রাইজ ERP কন্ট্রোল সেন্টার (৮টি অ্যাডভান্সড মডিউল)', 'Enterprise ERP Control Center (8 Advanced Modules)')}
        </h3>
        <p className="mt-0.5 text-xs text-slate-300">
          {L(
            'পিরিয়ড লক, PDC চেক, বকেয়া এজিং, কন্ট্রা নেটিং, FIFO ভ্যালুয়েশন, FX/LC, টিয়ার্ড কমিশন এবং প্রাইস বুক ও মার্জিন গার্ড।',
            'Period Close Lock, PDC & Bank CSV, AR/AP Aging & Risk, Contra Netting, FIFO Valuation & Balance Sheet, FX/LC Ledger, Tiered Commissions, and Price Books & Margin Guard.'
          )}
        </p>
      </div>

      {/* 8-Module Selector Grid */}
      <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
        {modules.map((m) => {
          const Icon = m.icon;
          const isSelected = active === m.id;
          return (
            <button
              key={m.id}
              type="button"
              onClick={() => setActive(m.id)}
              className={`flex items-center justify-between gap-2 rounded-xl border px-3 py-2.5 text-left text-xs font-bold transition ${
                isSelected
                  ? 'border-slate-900 bg-slate-900 text-white shadow-sm dark:border-blue-500 dark:bg-blue-600 dark:text-white'
                  : 'border-slate-200 bg-white text-slate-700 hover:border-slate-300 hover:bg-slate-50 dark:border-slate-800 dark:bg-slate-900 dark:text-slate-200 dark:hover:border-slate-700 dark:hover:bg-slate-800'
              }`}
            >
              <span className="flex min-w-0 items-center gap-2">
                <Icon className="h-4 w-4 shrink-0" />
                <span className="truncate">{m.label}</span>
              </span>
              {typeof m.badge === 'number' && m.badge > 0 && (
                <span
                  className={`rounded-md px-1.5 py-0.5 text-[10px] font-extrabold ${
                    isSelected
                      ? 'bg-white/20 text-white'
                      : m.badgeTone || 'bg-slate-100 text-slate-700 dark:bg-slate-800 dark:text-slate-300'
                  }`}
                >
                  {m.badge}
                </span>
              )}
            </button>
          );
        })}
      </div>

      <div>
        {active === 'period_lock' && (
          <PeriodLockPanel
            lang={lang}
            orgId={orgId}
            uid={uid}
            userName={userName}
            periodLocks={periodLocks}
            sales={sales}
            ledgerEntries={ledgerEntries}
            onRefresh={onRefresh}
            notify={notify}
          />
        )}
        {active === 'pdc_bank' && (
          <PdcBankReconciliationPanel
            lang={lang}
            orgId={orgId}
            uid={uid}
            userName={userName}
            pdcCheques={pdcCheques}
            dealers={dealers}
            suppliers={suppliers}
            onRefresh={onRefresh}
            notify={notify}
          />
        )}
        {active === 'aging_risk' && (
          <AgingRiskPanel
            lang={lang}
            dealers={dealers}
            suppliers={suppliers}
            sales={sales}
            purchases={purchases}
            pdcCheques={pdcCheques}
          />
        )}
        {active === 'contra' && (
          <ContraNettingPanel
            lang={lang}
            orgId={orgId}
            uid={uid}
            userName={userName}
            dealers={dealers}
            suppliers={suppliers}
            contraEntries={contraEntries}
            onRefresh={onRefresh}
            notify={notify}
          />
        )}
        {active === 'valuation' && (
          <InventoryValuationPanel
            lang={lang}
            products={products}
            purchases={purchases}
            sales={sales}
            dealers={dealers}
            suppliers={suppliers}
            ledgerEntries={ledgerEntries}
            pdcCheques={pdcCheques}
          />
        )}
        {active === 'fx_lc' && (
          <FxImportLcPanel
            lang={lang}
            orgId={orgId}
            uid={uid}
            userName={userName}
            fxContracts={fxContracts}
            suppliers={suppliers}
            shipments={shipments}
            onRefresh={onRefresh}
            notify={notify}
          />
        )}
        {active === 'commissions' && (
          <CommissionSlabsPanel
            lang={lang}
            orgId={orgId}
            uid={uid}
            slabs={commissionSlabs}
            sales={sales}
            ledgerEntries={ledgerEntries}
            onRefresh={onRefresh}
            notify={notify}
          />
        )}
        {active === 'price_books' && (
          <PriceBooksMarginPanel
            lang={lang}
            orgId={orgId}
            uid={uid}
            priceRules={priceRules}
            products={products}
            settings={settings}
            onRefresh={onRefresh}
            notify={notify}
          />
        )}
      </div>
    </div>
  );
}
