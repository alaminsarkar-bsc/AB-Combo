import {
  AlertTriangle,
  ArrowUpRight,
  BellRing,
  Database,
  MapPin,
  MessageCircle,
  Package,
  Printer,
  RotateCcw,
  Ship,
  ShoppingBag,
  ShoppingCart,
  Trash2,
  TrendingUp,
  Wallet,
} from 'lucide-react';
import { useMemo, useState } from 'react';
import { makeL, useT } from '../i18n';
import { DashboardCharts } from '../components/DashboardCharts';
import type { PublicInfoTab } from '../components/PublicInfoCenter';
import { getPresetLabel, type BusinessPreset } from '../config/businessPresets';
import { computeWalletBalances, markDealerReminded } from '../services/erpService';
import type {
  ChinaShipment,
  Dealer,
  LangCode,
  LedgerTransaction,
  Product,
  RmaClaim,
  SaleMemo,
} from '../types';
import {
  buildDueWhatsAppText,
  buildWhatsAppUrl,
  formatBdt,
  formatDateTime,
  getDealerDueStatus,
  isSameDay,
} from '../utils/format';
import { getExpiryStatus } from '../utils/digitalMemo';

export type NavTab =
  | 'dashboard'
  | 'pos'
  | 'inventory'
  | 'shipments'
  | 'purchases'
  | 'dealers'
  | 'rma'
  | 'reports'
  | 'settings'
  | 'super_admin';

interface DashboardPageProps {
  lang: LangCode;
  isAdminView: boolean;
  shopName?: string;
  businessPreset?: BusinessPreset;
  paymentBkashNagad?: string;
  storePhone?: string;
  products: Product[];
  dealers: Dealer[];
  sales: SaleMemo[];
  shipments: ChinaShipment[];
  rmaClaims: RmaClaim[];
  ledgerEntries: LedgerTransaction[];
  onNavigate: (tab: NavTab) => void;
  onPrintSale: (sale: SaleMemo) => void;
  onSeedDemo: () => Promise<void>;
  onDeleteDemoData?: () => Promise<{ deletedCount: number }>;
  hasDemoData?: boolean;
  showDemoBanner?: boolean;
  onRefresh?: () => Promise<void>;
  onOpenPublicInfo?: (tab: PublicInfoTab) => void;
  seeding: boolean;
}

export function DashboardPage({
  lang,
  isAdminView,
  shopName = 'HishabDesk',
  businessPreset,
  paymentBkashNagad,
  storePhone,
  products,
  dealers,
  sales,
  shipments,
  rmaClaims,
  ledgerEntries,
  onNavigate,
  onPrintSale,
  onSeedDemo,
  onDeleteDemoData,
  hasDemoData = false,
  showDemoBanner = true,
  onRefresh,
  onOpenPublicInfo,
  seeding,
}: DashboardPageProps) {
  const t = useT(lang);
  const L = makeL(lang);
  const [confirmClearDemo, setConfirmClearDemo] = useState(false);
  const [clearingDemo, setClearingDemo] = useState(false);
  const [showAllReminders, setShowAllReminders] = useState(false);

  const getSaleNetTotal = (s: SaleMemo) =>
    (s.subtotal || 0) -
    (s.discount || 0) +
    (s.courierCharge || 0) +
    (s.vatAmount || 0) -
    (s.loyaltyDiscountAmount || 0);

  const walletBalances = useMemo(
    () => computeWalletBalances(sales, ledgerEntries).slice(0, 6),
    [sales, ledgerEntries]
  );

  const todaySalesList = sales.filter(
    (s) => s.paymentStatus !== 'returned' && isSameDay(s.createdAt)
  );
  const todayWholesale = todaySalesList
    .filter((s) => s.saleType === 'wholesale')
    .reduce((sum, s) => sum + getSaleNetTotal(s), 0);
  const todayRetail = todaySalesList
    .filter((s) => s.saleType === 'retail')
    .reduce((sum, s) => sum + getSaleNetTotal(s), 0);
  const todayTotal = todayWholesale + todayRetail;

  const totalReceivable = dealers.reduce((sum, d) => sum + Math.max(0, d.currentDue), 0);
  const totalWholesaleStockVal = products.reduce(
    (sum, p) => sum + p.stockQty * p.wholesalePrice,
    0
  );
  const totalLandedStockVal = products.reduce(
    (sum, p) => sum + p.stockQty * p.landedCostBdt,
    0
  );
  const totalStockUnits = products.reduce((sum, p) => sum + p.stockQty, 0);

  const lowStockProducts = products.filter((p) => p.stockQty <= p.reorderLevel);
  const expiredProducts = products.filter((p) => getExpiryStatus(p.expiryDate) === 'expired');
  const expiringSoonProducts = products.filter(
    (p) => getExpiryStatus(p.expiryDate) === 'expiring_soon'
  );
  const pendingRmaCount = rmaClaims.filter((r) => r.resolution === 'pending').length;
  const activeShipments = shipments.filter((s) => s.status !== 'received');

  // District wholesale aggregation
  const districtMap = new Map<string, { purchased: number; due: number; dealers: number }>();
  for (const d of dealers) {
    const prev = districtMap.get(d.district) || { purchased: 0, due: 0, dealers: 0 };
    districtMap.set(d.district, {
      purchased: prev.purchased + d.totalPurchased,
      due: prev.due + Math.max(0, d.currentDue),
      dealers: prev.dealers + 1,
    });
  }
  const topDistricts = Array.from(districtMap.entries())
    .sort((a, b) => b[1].purchased - a[1].purchased)
    .slice(0, 6);

  const dueAlertDealers = dealers
    .map((d) => ({ dealer: d, dueInfo: getDealerDueStatus(d) }))
    .filter(
      (x) =>
        x.dealer.currentDue > 0 &&
        (x.dueInfo.status === 'overdue' || x.dueInfo.status === 'upcoming')
    )
    .sort((a, b) => {
      if (a.dueInfo.status !== b.dueInfo.status) {
        return a.dueInfo.status === 'overdue' ? -1 : 1;
      }
      return b.dealer.currentDue - a.dealer.currentDue;
    });

  const isCompletelyEmpty =
    products.length === 0 && dealers.length === 0 && sales.length === 0;

  return (
    <div className="space-y-4 sm:space-y-5 min-w-0 w-full">
      {/* Empty Store Onboarding Banner (Hidden once demo loaded/deleted or payment/license done) */}
      {showDemoBanner && isCompletelyEmpty && (
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-4 sm:p-5 flex flex-col md:flex-row md:items-center justify-between gap-3">
          <div className="space-y-1">
            <h2 className="text-base font-semibold text-slate-900 dark:text-white">
              {L(
                'আপনার স্টোর এখন খালি — প্রথম প্রোডাক্ট যোগ করুন বা উদাহরণ ডাটা লোড করুন',
                'Your store workspace is ready — add SKUs or load sample data',
                'आपका स्टोर तैयार है — प्रोडक्ट जोड़ें या सैंपल डेटा लोड करें',
                'آپ کی دکان تیار ہے — پراڈکٹس شامل کریں یا نمونہ ڈیٹا لوڈ کریں'
              )}
            </h2>
            <p className="text-sm text-slate-500 dark:text-slate-400">
              {businessPreset && businessPreset.id !== 'mobile_parts'
                ? L(
                    `${getPresetLabel(businessPreset, lang)} এর জন্য বারকোড স্ক্যান বা CSV ফাইল আপলোড করে দ্রুত প্রোডাক্ট ও কাস্টমার যোগ করুন।`,
                    `Add products & customers for ${getPresetLabel(businessPreset, lang)} quickly via barcode scan or CSV import.`,
                    `${getPresetLabel(businessPreset, lang)} के लिए बारकोड स्कैन या CSV इम्पोर्ट से तेज़ी से प्रोडक्ट व ग्राहक जोड़ें।`,
                    `${getPresetLabel(businessPreset, lang)} کے لیے بارکوڈ اسکین یا CSV امپورٹ سے تیزی سے پراڈکٹس اور صارفین شامل کریں۔`
                  )
                : L(
                    'মাল্টি-কান্ট্রি ইমপোর্ট আইটেম, ডিলার তালিকা, স্যাম্পল মেমো এবং ওয়ারেন্টি RMA দেখতে এক ক্লিকেই ডেমো ডাটা লোড করতে পারেন।',
                    'Populate sample SKUs, wholesale dealers, an import shipment, and memos to test printing & scanning immediately.',
                    'इम्पोर्ट आइटम, थोक डीलर, सैंपल मेमो और वारंटी RMA देखने के लिए एक क्लिक में डेमो डेटा लोड करें।',
                    'امپورٹ آئٹمز، ہول سیل ڈیلرز، نمونہ میمو اور وارنٹی RMA دیکھنے کے لیے ایک کلک میں ڈیمو ڈیٹا لوڈ کریں۔'
                  )}
            </p>
          </div>
          {isAdminView && (
            <button
              type="button"
              onClick={onSeedDemo}
              disabled={seeding}
              className="inline-flex items-center gap-2 px-4 py-2.5 bg-blue-600 hover:bg-blue-700 disabled:opacity-60 text-white text-sm font-semibold rounded-lg whitespace-nowrap shrink-0"
            >
              <Database className="w-4 h-4" />
              {seeding ? t.loading : t.seedDemo}
            </button>
          )}
        </div>
      )}

      {/* Active Demo Data Notice Banner (Hidden once demo loaded/deleted or payment/license done) */}
      {showDemoBanner && !isCompletelyEmpty && isAdminView && hasDemoData && onDeleteDemoData && (
        <div className="bg-amber-50/70 dark:bg-amber-950/20 border border-amber-200 dark:border-amber-900 rounded-xl px-4 py-3 flex flex-wrap items-center justify-between gap-3 text-xs">
          <div className="flex items-center gap-2 text-amber-900 dark:text-amber-200">
            <Database className="w-4 h-4 text-amber-600 shrink-0" />
            <span>
              {L(
                'দোকানে উদাহরণ (Demo) ডাটা চালু আছে — আসল হিসাব শুরুর আগে এক ক্লিকেই স্থায়ীভাবে মুছতে পারেন।',
                'Sample/demo data is currently active — remove it permanently anytime before real operations.',
                'स्टोर में डेमो डेटा चालू है — असली हिसाब शुरू करने से पहले एक क्लिक में हटा सकते हैं।',
                'دکان میں ڈیمو ڈیٹا فعال ہے — اصل حساب شروع کرنے سے پہلے ایک کلک میں مستقل طور پر حذف کریں۔'
              )}
            </span>
          </div>
          {confirmClearDemo ? (
            <div className="flex items-center gap-2 shrink-0">
              <button
                type="button"
                onClick={() => setConfirmClearDemo(false)}
                disabled={clearingDemo}
                className="px-2.5 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 font-medium"
              >
                {t.cancel}
              </button>
              <button
                type="button"
                disabled={clearingDemo}
                onClick={async () => {
                  setClearingDemo(true);
                  try {
                    await onDeleteDemoData();
                    setConfirmClearDemo(false);
                  } finally {
                    setClearingDemo(false);
                  }
                }}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-red-600 hover:bg-red-700 text-white font-semibold disabled:opacity-50"
              >
                <Trash2 className="w-3.5 h-3.5" />
                <span>{clearingDemo ? t.loading : L('হ্যাঁ, স্থায়ীভাবে মুছুন', 'Confirm Delete', 'हाँ, स्थायी हटाएँ', 'جی، مستقل حذف کریں')}</span>
              </button>
            </div>
          ) : (
            <div className="flex items-center gap-2 shrink-0">
              <button
                type="button"
                onClick={() => setConfirmClearDemo(true)}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-red-600 hover:bg-red-700 text-white font-semibold"
              >
                <Trash2 className="w-3.5 h-3.5" />
                <span>{L('ডেমো ডাটা মুছুন', 'Delete Demo Data', 'डेमो डेटा हटाएँ', 'ڈیمو ڈیٹا حذف کریں')}</span>
              </button>
              <button
                type="button"
                onClick={() => onNavigate('settings')}
                className="px-2.5 py-1.5 rounded-lg border border-amber-300 dark:border-amber-800 text-amber-900 dark:text-amber-200 font-semibold hover:bg-amber-100/60"
              >
                {L('সেটিংস', 'Settings', 'सेटिंग्स', 'سیٹنگز')}
              </button>
            </div>
          )}
        </div>
      )}

      {(expiredProducts.length > 0 || expiringSoonProducts.length > 0) && (
        <div className="bg-amber-50/80 dark:bg-amber-950/25 border border-amber-200 dark:border-amber-900 rounded-xl px-4 py-2.5 flex flex-wrap items-center justify-between gap-2 text-xs">
          <div className="flex items-center gap-2 text-amber-900 dark:text-amber-200">
            <AlertTriangle className="w-4 h-4 text-amber-600 dark:text-amber-400 shrink-0" />
            <span>
              {L(
                `মেয়াদ সতর্কতা: ${expiredProducts.length}টি পণ্যের মেয়াদ শেষ · ${expiringSoonProducts.length}টি পণ্যের মেয়াদ আগামী ৬০ দিনে শেষ হবে`,
                `Expiry Alert: ${expiredProducts.length} expired · ${expiringSoonProducts.length} expiring within 60 days`,
                `एक्सपायरी अलर्ट: ${expiredProducts.length} समाप्त · ${expiringSoonProducts.length} अगले 60 दिनों में समाप्त होंगे`,
                `ایکسپائری الرٹ: ${expiredProducts.length} ختم · ${expiringSoonProducts.length} اگلے 60 دنوں میں ختم ہوں گے`
              )}
            </span>
          </div>
          <button
            type="button"
            onClick={() => onNavigate('inventory')}
            className="text-xs font-semibold text-amber-800 dark:text-amber-300 hover:underline whitespace-nowrap"
          >
            {L('স্টকে দেখুন →', 'View in Inventory →', 'इन्वेंटरी में देखें →', 'اسٹاک میں دیکھیں ←')}
          </button>
        </div>
      )}

      {/* Primary KPI Strip */}
      <div className="grid grid-cols-2 xl:grid-cols-4 gap-3 sm:gap-4">
        <div className="bg-white dark:bg-slate-900 border border-slate-200/90 dark:border-slate-800 hover:border-slate-300 dark:hover:border-slate-700 transition-colors rounded-xl p-3.5 sm:p-5 min-w-0 space-y-1.5">
          <div className="flex items-center justify-between gap-1 text-[11px] sm:text-xs font-medium text-slate-500 dark:text-slate-400">
            <span className="truncate">{t.todaySales}</span>
            <TrendingUp className="w-3.5 h-3.5 sm:w-4 sm:h-4 text-blue-600 shrink-0" />
          </div>
          <div className="text-base sm:text-2xl font-bold font-mono tabular-nums text-slate-900 dark:text-white truncate">
            {formatBdt(todayTotal)}
          </div>
          <div className="text-[10px] sm:text-xs text-slate-500 dark:text-slate-400 flex items-center gap-1 font-mono tabular-nums truncate">
            <span className="truncate">W:{formatBdt(todayWholesale)}</span>
            <span aria-hidden="true">·</span>
            <span className="truncate">R:{formatBdt(todayRetail)}</span>
          </div>
        </div>

        <div className="bg-white dark:bg-slate-900 border border-slate-200/90 dark:border-slate-800 hover:border-slate-300 dark:hover:border-slate-700 transition-colors rounded-xl p-3.5 sm:p-5 min-w-0 space-y-1.5">
          <div className="flex items-center justify-between gap-1 text-[11px] sm:text-xs font-medium text-slate-500 dark:text-slate-400">
            <span className="truncate">{t.totalReceivable}</span>
            <MapPin className="w-3.5 h-3.5 sm:w-4 sm:h-4 text-amber-600 shrink-0" />
          </div>
          <div className="text-base sm:text-2xl font-bold font-mono tabular-nums text-slate-900 dark:text-white truncate">
            {formatBdt(totalReceivable)}
          </div>
          <div className="text-[10px] sm:text-xs text-slate-500 dark:text-slate-400 flex items-center gap-1 truncate">
            <span>{dealers.filter((d) => d.currentDue > 0).length} due</span>
            <span aria-hidden="true">·</span>
            <span>{dealers.length} {L('ডিলার', 'dealers', 'डीलर', 'ڈیلرز')}</span>
          </div>
        </div>

        <div className="bg-white dark:bg-slate-900 border border-slate-200/90 dark:border-slate-800 hover:border-slate-300 dark:hover:border-slate-700 transition-colors rounded-xl p-3.5 sm:p-5 min-w-0 space-y-1.5">
          <div className="flex items-center justify-between gap-1 text-[11px] sm:text-xs font-medium text-slate-500 dark:text-slate-400">
            <span className="truncate">{isAdminView ? t.chinaCostValue : t.inventoryValue}</span>
            <Package className="w-3.5 h-3.5 sm:w-4 sm:h-4 text-emerald-600 shrink-0" />
          </div>
          <div className="text-base sm:text-2xl font-bold font-mono tabular-nums text-slate-900 dark:text-white truncate">
            {formatBdt(isAdminView ? totalLandedStockVal : totalWholesaleStockVal)}
          </div>
          <div className="text-[10px] sm:text-xs text-slate-500 dark:text-slate-400 flex items-center gap-1 font-mono tabular-nums truncate">
            <span>{totalStockUnits.toLocaleString()} pcs</span>
            <span aria-hidden="true">·</span>
            <span>{products.length} SKU</span>
          </div>
        </div>

        <div className="bg-white dark:bg-slate-900 border border-slate-200/90 dark:border-slate-800 hover:border-slate-300 dark:hover:border-slate-700 transition-colors rounded-xl p-3.5 sm:p-5 min-w-0 space-y-1.5">
          <div className="flex items-center justify-between gap-1 text-[11px] sm:text-xs font-medium text-slate-500 dark:text-slate-400">
            <span className="truncate">{t.lowStockCount} &amp; RMA</span>
            <AlertTriangle className="w-3.5 h-3.5 sm:w-4 sm:h-4 text-red-600 shrink-0" />
          </div>
          <div className="text-base sm:text-2xl font-bold font-mono tabular-nums text-slate-900 dark:text-white truncate">
            {lowStockProducts.length} / {pendingRmaCount}
          </div>
          <div className="text-[10px] sm:text-xs text-slate-500 dark:text-slate-400 flex items-center gap-1 truncate">
            <span>{lowStockProducts.length} low</span>
            <span aria-hidden="true">·</span>
            <span>{activeShipments.length} cargo</span>
          </div>
        </div>
      </div>

      {/* Interactive Analytics Graphs: Sales/Profit/Expense Trend + Donut Circle Chart + P&L Bars */}
      <DashboardCharts
        lang={lang}
        isAdminView={isAdminView}
        products={products}
        dealers={dealers}
        sales={sales}
        ledgerEntries={ledgerEntries}
      />

      {/* Live Wallet Balances Strip */}
      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-3 sm:p-4 space-y-2">
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-1.5 text-xs font-semibold text-slate-700 dark:text-slate-200 min-w-0">
            <Wallet className="w-4 h-4 text-blue-600 shrink-0" />
            <span className="truncate">
              {L(
                'ক্যাশ ও ডিজিটাল ওয়ালেট ব্যালেন্স',
                'Live Cash & Wallet Balances',
                'कैश और डिजिटल वॉलेट बैलेंस',
                'کیش اور ڈیجیٹل والیٹ بیلنس'
              )}
            </span>
          </div>
          <button
            type="button"
            onClick={() => onNavigate('reports')}
            className="text-xs font-medium text-blue-600 hover:underline whitespace-nowrap shrink-0"
          >
            {t.navReports} →
          </button>
        </div>
        <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-2">
          {walletBalances.map((w) => (
            <div
              key={w.method}
              className="min-w-0 px-2.5 py-2 rounded-lg bg-slate-50 dark:bg-slate-950 border border-slate-100 dark:border-slate-800"
            >
              <div className="text-[11px] text-slate-500 truncate">{w.method}</div>
              <div className="text-xs sm:text-sm font-bold font-mono tabular-nums text-slate-900 dark:text-white truncate">
                {formatBdt(w.balance)}
              </div>
            </div>
          ))}
        </div>
      </div>

      {/* Automated Due Deadline Reminder Strip */}
      {dueAlertDealers.length > 0 && (
        <div className="bg-red-50/80 dark:bg-red-950/25 border border-red-200 dark:border-red-900/60 rounded-xl p-3 sm:p-4 space-y-2.5">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-1.5 text-xs font-bold text-red-800 dark:text-red-200 min-w-0">
              <BellRing className="w-4 h-4 text-red-600 shrink-0" />
              <span className="truncate">
                {L(
                  `বকেয়া তাগাদা (${dueAlertDealers.length} জন ডিলার)`,
                  `Due Reminders (${dueAlertDealers.length})`,
                  `बकाया रिमाइंडर (${dueAlertDealers.length})`,
                  `بقایا یاد دہانی (${dueAlertDealers.length})`
                )}
              </span>
            </div>
            <button
              type="button"
              onClick={() => onNavigate('dealers')}
              className="text-xs font-semibold text-red-700 dark:text-red-300 hover:underline whitespace-nowrap shrink-0"
            >
              {t.navDealers} →
            </button>
          </div>
          <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-2">
            {(showAllReminders ? dueAlertDealers.slice(0, 12) : dueAlertDealers.slice(0, 3)).map(({ dealer: d, dueInfo }) => (
              <div
                key={d.id}
                className="bg-white dark:bg-slate-900 border border-red-200/80 dark:border-red-900/50 rounded-lg px-3 py-2 flex items-center justify-between gap-2 text-xs min-w-0"
              >
                <div className="min-w-0 flex-1">
                  <div className="font-semibold text-slate-900 dark:text-white truncate">
                    {d.shopName}
                  </div>
                  <div className="text-[11px] text-slate-500 flex items-center gap-1 truncate">
                    <span className="truncate">{d.district}</span>
                    <span aria-hidden="true">·</span>
                    <span
                      className={`font-semibold whitespace-nowrap ${
                        dueInfo.status === 'overdue'
                          ? 'text-red-600 dark:text-red-400'
                          : 'text-amber-600 dark:text-amber-400'
                      }`}
                    >
                      {dueInfo.status === 'overdue'
                        ? L(
                            `${Math.abs(dueInfo.daysLeft ?? 0)} দিন ওভারডিউ`,
                            `${Math.abs(dueInfo.daysLeft ?? 0)}d overdue`,
                            `${Math.abs(dueInfo.daysLeft ?? 0)} दिन ओवरड्यू`,
                            `${Math.abs(dueInfo.daysLeft ?? 0)} دن اوور ڈیو`
                          )
                        : L(
                            `${dueInfo.daysLeft} দিন বাকি`,
                            `${dueInfo.daysLeft}d left`,
                            `${dueInfo.daysLeft} दिन शेष`,
                            `${dueInfo.daysLeft} دن باقی`
                          )}
                    </span>
                  </div>
                </div>
                <div className="flex flex-col items-end gap-1 shrink-0">
                  <span className="font-mono font-bold text-red-700 dark:text-red-300 text-xs tabular-nums">
                    {formatBdt(d.currentDue)}
                  </span>
                  <a
                    href={buildWhatsAppUrl(
                      d.phone,
                      buildDueWhatsAppText(d, shopName, {
                        paymentBkashNagad,
                        phone: storePhone,
                        lang,
                      })
                    )}
                    target="_blank"
                    rel="noopener noreferrer"
                    onClick={() => {
                      void markDealerReminded(d.id).then(() => onRefresh?.());
                    }}
                    className="inline-flex items-center gap-1 px-2 py-0.5 bg-emerald-600 hover:bg-emerald-700 text-white rounded text-[10px] font-semibold whitespace-nowrap"
                  >
                    <MessageCircle className="w-3 h-3" />
                    {L('তাগাদা', 'Remind', 'रिमाइंडर', 'یاد دہانی')}
                  </a>
                </div>
              </div>
            ))}
          </div>
          {dueAlertDealers.length > 3 && (
            <button
              type="button"
              onClick={() => setShowAllReminders((v) => !v)}
              className="text-[11px] font-semibold text-red-700 dark:text-red-300 hover:underline"
            >
              {showAllReminders
                ? L('কম দেখান ↑', 'Show fewer ↑', 'कम दिखाएँ ↑', 'کم دکھائیں ↑')
                : L(
                    `আরো ${dueAlertDealers.length - 3} জন দেখুন ↓`,
                    `View all ${dueAlertDealers.length} reminders ↓`,
                    `सभी ${dueAlertDealers.length} रिमाइंडर देखें ↓`,
                    `تمام ${dueAlertDealers.length} یاد دہانیاں دیکھیں ↓`
                  )}
            </button>
          )}
        </div>
      )}

      {/* Quick Action Bar */}
      <div className="grid grid-cols-2 md:grid-cols-5 gap-2 sm:gap-3">
        <button
          type="button"
          onClick={() => onNavigate('pos')}
          className="col-span-2 md:col-span-1 min-h-[44px] flex items-center justify-between px-3.5 py-2.5 bg-blue-600 hover:bg-blue-700 text-white rounded-xl text-xs sm:text-sm font-semibold active:scale-[0.98] transition-all"
        >
          <span className="flex items-center gap-2 truncate">
            <ShoppingCart className="w-4 h-4 shrink-0" />
            <span className="truncate">{t.newMemo}</span>
          </span>
          <ArrowUpRight className="w-4 h-4 opacity-80 shrink-0" />
        </button>
        <button
          type="button"
          onClick={() => onNavigate('inventory')}
          className="flex items-center justify-between px-4 py-3 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 hover:border-slate-300 dark:hover:border-slate-700 text-slate-900 dark:text-white rounded-xl text-xs sm:text-sm font-medium transition-colors"
        >
          <span className="flex items-center gap-2 truncate">
            <Package className="w-4 h-4 text-slate-500 shrink-0" />
            <span className="truncate">{t.navInventory}</span>
          </span>
          <ArrowUpRight className="w-4 h-4 text-slate-400 shrink-0" />
        </button>
        <button
          type="button"
          onClick={() => onNavigate('purchases')}
          className="flex items-center justify-between px-4 py-3 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 hover:border-slate-300 dark:hover:border-slate-700 text-slate-900 dark:text-white rounded-xl text-xs sm:text-sm font-medium transition-colors"
        >
          <span className="flex items-center gap-2 truncate">
            <ShoppingBag className="w-4 h-4 text-slate-500 shrink-0" />
            <span className="truncate">{t.navPurchases}</span>
          </span>
          <ArrowUpRight className="w-4 h-4 text-slate-400 shrink-0" />
        </button>
        <button
          type="button"
          onClick={() => onNavigate('shipments')}
          className="flex items-center justify-between px-4 py-3 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 hover:border-slate-300 dark:hover:border-slate-700 text-slate-900 dark:text-white rounded-xl text-xs sm:text-sm font-medium transition-colors"
        >
          <span className="flex items-center gap-2 truncate">
            <Ship className="w-4 h-4 text-slate-500 shrink-0" />
            <span className="truncate">{t.navShipments}</span>
          </span>
          <ArrowUpRight className="w-4 h-4 text-slate-400 shrink-0" />
        </button>
        <button
          type="button"
          onClick={() => onNavigate('rma')}
          className="flex items-center justify-between px-4 py-3 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 hover:border-slate-300 dark:hover:border-slate-700 text-slate-900 dark:text-white rounded-xl text-xs sm:text-sm font-medium transition-colors"
        >
          <span className="flex items-center gap-2 truncate">
            <RotateCcw className="w-4 h-4 text-slate-500 shrink-0" />
            <span className="truncate">{t.navRma}</span>
          </span>
          <ArrowUpRight className="w-4 h-4 text-slate-400 shrink-0" />
        </button>
      </div>

      {/* Main Split: Recent Memos + District Wholesale & Low Stock */}
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-4 sm:gap-6 min-w-0">
        {/* Recent Memos */}
        <div className="xl:col-span-7 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden min-w-0">
          <div className="px-4 sm:px-5 py-3 sm:py-4 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between gap-2">
            <h3 className="text-sm font-semibold text-slate-900 dark:text-white truncate">
              {L(
                'সাম্প্রতিক পাইকারি ও খুচরা মেমো',
                'Recent Memos & POS Invoices',
                'हालिया थोक और रिटेल मेमो',
                'حالیہ ہول سیل اور ریٹیل میمو'
              )}
            </h3>
            <button
              type="button"
              onClick={() => onNavigate('pos')}
              className="text-xs font-medium text-blue-600 hover:underline whitespace-nowrap shrink-0"
            >
              {t.newMemo}
            </button>
          </div>
          {/* Mobile Compact Memo Card List */}
          <div className="sm:hidden divide-y divide-slate-100 dark:divide-slate-800/80">
            {sales.slice(0, 5).map((sale) => (
              <div key={sale.id} className="px-4 py-2.5 flex items-center justify-between gap-2 text-xs">
                <div className="min-w-0 flex-1">
                  <div className="flex items-center gap-1.5 min-w-0">
                    <span className="font-mono font-semibold text-slate-900 dark:text-white truncate">
                      {sale.memoNo}
                    </span>
                    <span className="text-slate-300 dark:text-slate-700" aria-hidden="true">·</span>
                    <span className="text-[11px] text-slate-500 truncate">
                      {sale.customerShop || sale.customerName}
                    </span>
                  </div>
                  <div className="text-[11px] text-slate-500 truncate mt-0.5">
                    {sale.district || 'Counter'} · {formatDateTime(sale.createdAt)}
                  </div>
                </div>
                <div className="flex items-center gap-2 shrink-0">
                  <div className="text-right font-mono tabular-nums">
                    <div className="font-semibold text-slate-900 dark:text-white">
                      {formatBdt(getSaleNetTotal(sale))}
                    </div>
                    <div
                      className={`text-[10px] font-semibold ${
                        sale.paymentStatus === 'returned'
                          ? 'text-red-600 dark:text-red-400'
                          : sale.dueAmount > 0
                          ? 'text-amber-600 dark:text-amber-400'
                          : 'text-emerald-600'
                      }`}
                    >
                      {sale.paymentStatus === 'returned'
                        ? 'Returned'
                        : sale.dueAmount > 0
                        ? `Due ${formatBdt(sale.dueAmount)}`
                        : 'Paid'}
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => onPrintSale(sale)}
                    aria-label="Print Memo"
                    className="min-h-[34px] min-w-[34px] inline-flex items-center justify-center border border-slate-200 dark:border-slate-700 rounded-md hover:bg-slate-100 dark:hover:bg-slate-800 text-slate-700 dark:text-slate-200"
                  >
                    <Printer className="w-3.5 h-3.5" />
                  </button>
                </div>
              </div>
            ))}
            {sales.length === 0 && (
              <div className="px-4 py-6 text-center text-xs text-slate-500">{t.noData}</div>
            )}
          </div>
          {/* Desktop / Tablet Memo Table */}
          <div className="hidden sm:block overflow-x-auto">
            <table className="w-full text-xs">
              <thead className="bg-slate-50 dark:bg-slate-950/60 text-slate-500 dark:text-slate-400 border-b border-slate-200 dark:border-slate-800">
                <tr>
                  <th className="text-left font-medium px-4 py-2.5">Memo</th>
                  <th className="text-left font-medium px-4 py-2.5">Party / District</th>
                  <th className="text-right font-medium px-4 py-2.5">Bill</th>
                  <th className="text-right font-medium px-4 py-2.5">Due</th>
                  <th className="text-right font-medium px-4 py-2.5">Print</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800/80">
                {sales.slice(0, 7).map((sale) => (
                  <tr key={sale.id} className="hover:bg-slate-50/80 dark:hover:bg-slate-800/40">
                    <td className="px-4 py-2.5">
                      <div className="font-mono font-semibold text-slate-900 dark:text-white">
                        {sale.memoNo}
                      </div>
                      <div className="text-[11px] text-slate-500">
                        {sale.saleType === 'wholesale' ? 'Wholesale' : 'Retail'} ·{' '}
                        {formatDateTime(sale.createdAt)}
                      </div>
                    </td>
                    <td className="px-4 py-2.5">
                      <div className="font-medium text-slate-900 dark:text-slate-100">
                        {sale.customerShop || sale.customerName}
                      </div>
                      <div className="text-[11px] text-slate-500">
                        {sale.district || 'Shop Counter'}
                        {sale.courierName ? ` · ${sale.courierName}` : ''}
                      </div>
                    </td>
                    <td className="px-4 py-2.5 text-right font-mono tabular-nums font-medium">
                      {formatBdt(getSaleNetTotal(sale))}
                    </td>
                    <td
                      className={`px-4 py-2.5 text-right font-mono tabular-nums font-semibold ${
                        sale.paymentStatus === 'returned'
                          ? 'text-red-600 dark:text-red-400'
                          : sale.dueAmount > 0
                          ? 'text-amber-600 dark:text-amber-400'
                          : 'text-emerald-600'
                      }`}
                    >
                      {sale.paymentStatus === 'returned'
                        ? 'Returned'
                        : sale.dueAmount > 0
                        ? formatBdt(sale.dueAmount)
                        : 'Paid'}
                    </td>
                    <td className="px-4 py-2.5 text-right">
                      <button
                        type="button"
                        onClick={() => onPrintSale(sale)}
                        className="inline-flex items-center gap-1 px-2.5 py-1 border border-slate-200 dark:border-slate-700 rounded-md hover:bg-slate-100 dark:hover:bg-slate-800 text-slate-700 dark:text-slate-200"
                      >
                        <Printer className="w-3.5 h-3.5" />
                        Print
                      </button>
                    </td>
                  </tr>
                ))}
                {sales.length === 0 && (
                  <tr>
                    <td colSpan={5} className="px-4 py-8 text-center text-slate-500">
                      {t.noData}
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        </div>

        {/* Right Column: District Wholesale + Low Stock */}
        <div className="xl:col-span-5 grid grid-cols-1 md:grid-cols-2 xl:grid-cols-1 gap-4 sm:gap-5 min-w-0">
          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden min-w-0">
            <div className="px-4 sm:px-5 py-3 sm:py-3.5 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between gap-2">
              <h3 className="text-sm font-semibold text-slate-900 dark:text-white truncate">
                {L(
                  'এলাকাভিত্তিক পাইকারি হিসাব',
                  'Regional Wholesale Volume',
                  'क्षेत्रीय थोक बिक्री',
                  'علاقائی ہول سیل حجم'
                )}
              </h3>
              <button
                type="button"
                onClick={() => onNavigate('dealers')}
                className="text-xs font-medium text-blue-600 hover:underline whitespace-nowrap shrink-0"
              >
                {t.navDealers}
              </button>
            </div>
            <div className="divide-y divide-slate-100 dark:divide-slate-800">
              {topDistricts.map(([district, stats]) => (
                <div
                  key={district}
                  className="px-4 sm:px-5 py-2.5 flex items-center justify-between gap-2 text-xs"
                >
                  <div className="min-w-0">
                    <div className="font-semibold text-slate-900 dark:text-white truncate">{district}</div>
                    <div className="text-[11px] text-slate-500 truncate">
                      {stats.dealers} dealers · Due {formatBdt(stats.due)}
                    </div>
                  </div>
                  <div className="font-mono tabular-nums font-semibold text-slate-900 dark:text-slate-100 shrink-0">
                    {formatBdt(stats.purchased)}
                  </div>
                </div>
              ))}
              {topDistricts.length === 0 && (
                <div className="px-4 py-5 text-center text-xs text-slate-500">{t.noData}</div>
              )}
            </div>
          </div>

          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden min-w-0">
            <div className="px-4 sm:px-5 py-3 sm:py-3.5 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between gap-2">
              <h3 className="text-sm font-semibold text-slate-900 dark:text-white truncate">
                {L(
                  'লো-স্টক ও রি-অর্ডার লিস্ট',
                  'Low Stock Reorder Watch',
                  'कम स्टॉक और री-ऑर्डर सूची',
                  'کم اسٹاک اور ری آرڈر فہرست'
                )}
              </h3>
              <button
                type="button"
                onClick={() => onNavigate('shipments')}
                className="text-xs font-medium text-blue-600 hover:underline whitespace-nowrap shrink-0"
              >
                Import Order
              </button>
            </div>
            <div className="divide-y divide-slate-100 dark:divide-slate-800">
              {lowStockProducts.slice(0, 5).map((item) => (
                <div
                  key={item.id}
                  className="px-4 sm:px-5 py-2.5 flex items-center justify-between gap-2 text-xs"
                >
                  <div className="min-w-0 pr-2 flex-1">
                    <div className="font-medium text-slate-900 dark:text-white truncate">
                      {item.brand} {item.modelName}
                    </div>
                    <div className="text-[11px] text-slate-500 font-mono truncate">
                      {item.sku} · {item.qualityGrade}
                    </div>
                  </div>
                  <div className="text-right font-mono tabular-nums shrink-0">
                    <span
                      className={`font-bold ${
                        item.stockQty === 0
                          ? 'text-red-600 dark:text-red-400'
                          : 'text-amber-600 dark:text-amber-400'
                      }`}
                    >
                      {item.stockQty} pcs
                    </span>
                    <div className="text-[11px] text-slate-500 dark:text-slate-400">Min {item.reorderLevel}</div>
                  </div>
                </div>
              ))}
              {lowStockProducts.length === 0 && (
                <div className="px-4 py-5 text-center text-xs text-emerald-600">
                  All SKUs are above reorder levels.
                </div>
              )}
            </div>
          </div>
        </div>
      </div>

      {/* Homepage Features & Legal Policies Strip */}
      {onOpenPublicInfo && (
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl px-4 sm:px-5 py-3 flex flex-wrap items-center justify-between gap-2.5 text-xs">
          <div className="text-slate-600 dark:text-slate-300">
            <span className="font-semibold text-slate-900 dark:text-white">
              {L('সফটওয়্যার গাইড ও নীতিমালা', 'Platform Guide & Legal Policies', 'प्लेटफ़ॉर्म गाइड और नीतियाँ', 'پلیٹ فارم گائیڈ اور پالیسیاں')}
            </span>
            <span className="mx-2 text-slate-400" aria-hidden="true">·</span>
            <span className="text-slate-500 dark:text-slate-400">
              {L(
                'সকল ফিচার তালিকা কপি/প্রিন্ট ও শর্তাবলী দেখুন',
                'View full feature checklist, Terms & Conditions, and Privacy Policy',
                'सभी फ़ीचर सूची, नियम व शर्तें और गोपनीयता नीति देखें',
                'تمام فیچرز کی فہرست، شرائط و ضوابط اور پرائیویسی پالیسی دیکھیں'
              )}
            </span>
          </div>
          <div className="flex flex-wrap items-center gap-4 font-medium">
            <button
              type="button"
              onClick={() => onOpenPublicInfo('features')}
              className="text-blue-600 dark:text-blue-400 hover:underline whitespace-nowrap shrink-0"
            >
              {L('এক নজরে সব ফিচার', 'All Features & Benefits', 'सभी फ़ीचर और लाभ', 'تمام فیچرز اور فوائد')}
            </button>
            <button
              type="button"
              onClick={() => onOpenPublicInfo('terms')}
              className="text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white hover:underline whitespace-nowrap shrink-0"
            >
              {L('টার্মস অ্যান্ড কন্ডিশনস', 'Terms & Conditions', 'नियम और शर्तें', 'شرائط و ضوابط')}
            </button>
            <button
              type="button"
              onClick={() => onOpenPublicInfo('privacy')}
              className="text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white hover:underline whitespace-nowrap shrink-0"
            >
              {L('প্রাইভেসি পলিসি', 'Privacy Policy', 'गोपनीयता नीति', 'پرائیویسی پالیسی')}
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
