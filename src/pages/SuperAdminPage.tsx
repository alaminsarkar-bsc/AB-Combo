import {
  Ban,
  Building2,
  CalendarPlus,
  Check,
  CheckCircle2,
  Clock,
  Copy,
  Gift,
  KeyRound,
  LayoutDashboard,
  MessageCircle,
  Plus,
  RefreshCw,
  Search,
} from 'lucide-react';
import { useCallback, useEffect, useMemo, useState } from 'react';
import { HishabDeskLogo, SUPPORT_PHONE_RAW } from '../components/HishabDeskLogo';
import { BUSINESS_PRESETS, getBusinessPreset, getPresetShort } from '../config/businessPresets';
import {
  getCycleDays,
  getCycleLabel,
  getPlanPrice,
  getPlanShortLabel,
  isPaidPlan,
} from '../config/subscriptionPlans';
import { makeL } from '../i18n';
import {
  adminApprovePaymentAndIssueKey,
  adminEnsureReferralCode,
  adminMarkReferralCommissionPaid,
  adminSetShopStatus,
  DEFAULT_ORG_ID,
  generateLicenseKey,
  getShopStatusSummary,
  listAllShops,
  listLicenseKeys,
  revokeLicenseKey,
  YEARLY_SUBSCRIPTION_FEE_BDT,
} from '../services/erpService';
import type { BillingCycle, LangCode, LicenseKey, PaidShopPlan, ShopTenant } from '../types';
import { formatBdt, formatDateOnly, normalizePhoneForWa } from '../utils/format';

interface SuperAdminPageProps {
  lang: LangCode;
  uid: string;
}

type AdminTab = 'overview' | 'shops' | 'keys' | 'referrals';
type KeyFilter = 'all' | 'unused' | 'used' | 'revoked';

export function SuperAdminPage({ lang, uid }: SuperAdminPageProps) {
  const L = makeL(lang);
  const [activeTab, setActiveTab] = useState<AdminTab>('overview');
  const [shops, setShops] = useState<ShopTenant[]>([]);
  const [keys, setKeys] = useState<LicenseKey[]>([]);
  const [loading, setLoading] = useState(true);

  // Shops filters
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState<
    'all' | 'payment_submitted' | 'pending' | 'active' | 'expired' | 'suspended'
  >('all');
  const [businessFilter, setBusinessFilter] = useState<string>('all');

  // Keys filters
  const [keyFilter, setKeyFilter] = useState<KeyFilter>('all');
  const [keySearch, setKeySearch] = useState('');

  // Generate License Key Form
  const [plan, setPlan] = useState<PaidShopPlan | 'trial'>('yearly_pro');
  const [genCycle, setGenCycle] = useState<BillingCycle>('yearly');
  const [durationDays, setDurationDays] = useState(365);
  const [priceBdt, setPriceBdt] = useState(YEARLY_SUBSCRIPTION_FEE_BDT);
  const [issuedNote, setIssuedNote] = useState('');
  const [creatingKey, setCreatingKey] = useState(false);
  const [copiedKey, setCopiedKey] = useState('');
  const [actionBusyId, setActionBusyId] = useState('');
  const [lastApprovedBanner, setLastApprovedBanner] = useState<{
    shopName: string;
    ownerPhone: string;
    keyCode: string;
    durationDays: number;
  } | null>(null);

  const loadSaaSData = useCallback(async () => {
    setLoading(true);
    try {
      const [sRows, kRows] = await Promise.all([listAllShops(), listLicenseKeys()]);
      setShops(sRows);
      setKeys(kRows);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadSaaSData();
  }, [loadSaaSData]);

  const subscriberShops = useMemo(
    () => shops.filter((s) => s.shopId !== DEFAULT_ORG_ID && s.plan !== 'owner_lifetime'),
    [shops]
  );

  const pendingShopsList = useMemo(
    () =>
      subscriberShops.filter((s) => {
        const sum = getShopStatusSummary(s);
        return (
          sum.reason === 'pending' ||
          (Boolean(s.paymentTrxId) && (s.plan === 'trial' || !sum.isActive))
        );
      }),
    [subscriberShops]
  );

  const filteredShops = useMemo(() => {
    const q = search.trim().toLowerCase();
    return subscriberShops.filter((s) => {
      const sum = getShopStatusSummary(s);
      if (statusFilter === 'payment_submitted') {
        if (!(Boolean(s.paymentTrxId) && (s.plan === 'trial' || !sum.isActive))) return false;
      } else if (statusFilter !== 'all' && sum.reason !== statusFilter) {
        return false;
      }
      if (businessFilter !== 'all' && (s.businessType || 'mobile_parts') !== businessFilter) {
        return false;
      }
      if (!q) return true;
      const btLabel = getBusinessPreset(s.businessType).shortEn.toLowerCase();
      return (
        s.shopName.toLowerCase().includes(q) ||
        s.ownerName.toLowerCase().includes(q) ||
        s.ownerEmail.toLowerCase().includes(q) ||
        s.district.toLowerCase().includes(q) ||
        s.phone.toLowerCase().includes(q) ||
        btLabel.includes(q) ||
        (s.paymentTrxId || '').toLowerCase().includes(q) ||
        (s.licenseKey || '').toLowerCase().includes(q)
      );
    });
  }, [subscriberShops, search, statusFilter, businessFilter]);

  const filteredKeys = useMemo(() => {
    const q = keySearch.trim().toLowerCase();
    return keys.filter((k) => {
      if (keyFilter !== 'all' && k.status !== keyFilter) return false;
      if (!q) return true;
      return (
        k.keyCode.toLowerCase().includes(q) ||
        (k.issuedNote || '').toLowerCase().includes(q) ||
        (k.redeemedByOrgId || '').toLowerCase().includes(q)
      );
    });
  }, [keys, keyFilter, keySearch]);

  const activeSubscribers = subscriberShops.filter((s) => getShopStatusSummary(s).isActive).length;
  const pendingApprovals = pendingShopsList.length;
  const unusedKeys = keys.filter((k) => k.status === 'unused').length;
  const usedKeys = keys.filter((k) => k.status === 'used').length;
  const licenseRevenue = keys
    .filter((k) => k.status === 'used')
    .reduce((sum, k) => sum + k.priceBdt, 0);

  const partnerShops = useMemo(
    () =>
      [...shops].sort((a, b) => {
        const pendingA = Math.max(0, (a.commissionEarnedBdt || 0) - (a.commissionPaidBdt || 0));
        const pendingB = Math.max(0, (b.commissionEarnedBdt || 0) - (b.commissionPaidBdt || 0));
        if (pendingB !== pendingA) return pendingB - pendingA;
        if ((b.referralCount || 0) !== (a.referralCount || 0)) {
          return (b.referralCount || 0) - (a.referralCount || 0);
        }
        return Number(Boolean(b.referralCode)) - Number(Boolean(a.referralCode));
      }),
    [shops]
  );

  const totalPendingCommission = useMemo(
    () =>
      partnerShops.reduce(
        (sum, s) => sum + Math.max(0, (s.commissionEarnedBdt || 0) - (s.commissionPaidBdt || 0)),
        0
      ),
    [partnerShops]
  );
  const totalEarnedCommission = useMemo(
    () => partnerShops.reduce((sum, s) => sum + (s.commissionEarnedBdt || 0), 0),
    [partnerShops]
  );
  const totalPaidCommission = useMemo(
    () => partnerShops.reduce((sum, s) => sum + (s.commissionPaidBdt || 0), 0),
    [partnerShops]
  );

  const handleGenerateKey = async (e: React.FormEvent) => {
    e.preventDefault();
    setCreatingKey(true);
    try {
      const code = await generateLicenseKey({
        durationDays,
        plan,
        priceBdt,
        issuedNote,
        createdBy: uid,
      });
      setIssuedNote('');
      setCopiedKey(code);
      navigator.clipboard?.writeText(code).catch(() => {});
      await loadSaaSData();
    } finally {
      setCreatingKey(false);
    }
  };

  const handleApproveAndIssueKey = async (
    shop: ShopTenant,
    days: number,
    targetPlan?: PaidShopPlan | 'trial',
    targetCycle?: BillingCycle
  ) => {
    setActionBusyId(shop.shopId);
    try {
      const resolvedPlan: PaidShopPlan | 'trial' =
        targetPlan || (days >= 28 ? shop.requestedPlan || 'yearly_pro' : 'trial');
      const resolvedCycle: BillingCycle =
        targetCycle || (days >= 300 ? 'yearly' : 'monthly');
      const keyCode = await adminApprovePaymentAndIssueKey({
        shop,
        adminUid: uid,
        durationDays: days,
        plan: resolvedPlan,
        billingCycle: resolvedCycle,
      });
      setCopiedKey(keyCode);
      setLastApprovedBanner({
        shopName: shop.shopName,
        ownerPhone: shop.phone || '',
        keyCode,
        durationDays: days,
      });
      navigator.clipboard?.writeText(keyCode).catch(() => {});
      await loadSaaSData();
    } finally {
      setActionBusyId('');
    }
  };

  const handleStatusChange = async (shopId: string, status: ShopTenant['status']) => {
    setActionBusyId(shopId);
    try {
      await adminSetShopStatus(shopId, status);
      await loadSaaSData();
    } finally {
      setActionBusyId('');
    }
  };

  const handleMarkCommissionPaid = async (shop: ShopTenant) => {
    const earned = shop.commissionEarnedBdt || 0;
    if (earned <= (shop.commissionPaidBdt || 0)) return;
    setActionBusyId(shop.shopId);
    try {
      await adminMarkReferralCommissionPaid(shop.shopId, earned);
      await loadSaaSData();
    } finally {
      setActionBusyId('');
    }
  };

  const handleGenerateRefCode = async (shopId: string) => {
    setActionBusyId(shopId);
    try {
      await adminEnsureReferralCode(shopId);
      await loadSaaSData();
    } finally {
      setActionBusyId('');
    }
  };

  const formatWaNumber = (rawPhone: string) => normalizePhoneForWa(rawPhone);

  const tabs: Array<{ id: AdminTab; label: string; icon: typeof LayoutDashboard; count?: number }> = [
    {
      id: 'overview',
      label: L('ওভারভিউ', 'Overview', 'ओवरव्यू', 'اوورویو'),
      icon: LayoutDashboard,
    },
    {
      id: 'shops',
      label: L('সাবস্ক্রাইবার দোকান', 'Subscriber Shops', 'सब्सक्राइबर दुकानें', 'سبسکرائبر دکانیں'),
      icon: Building2,
      count: subscriberShops.length,
    },
    {
      id: 'keys',
      label: L('লাইসেন্স কী', 'License Keys', 'लाइसेंस की', 'لائسنس کیز'),
      icon: KeyRound,
      count: unusedKeys,
    },
    {
      id: 'referrals',
      label: L('রেফারেল ও কমিশন', 'Referrals & Payouts', 'रेफरल व कमीशन', 'ریفرلز اور کمیشن'),
      icon: Gift,
      count: totalPendingCommission > 0 ? partnerShops.filter((s) => (s.commissionEarnedBdt || 0) > (s.commissionPaidBdt || 0)).length : undefined,
    },
  ];

  const renderShopRow = (shop: ShopTenant) => {
    const sum = getShopStatusSummary(shop);
    const busy = actionBusyId === shop.shopId;
    const isPaymentPending = Boolean(shop.paymentTrxId) && (shop.plan === 'trial' || !sum.isActive);
    return (
      <tr
        key={shop.shopId}
        className="hover:bg-slate-50/80 dark:hover:bg-slate-800/40 transition-colors"
      >
        <td className="px-4 py-3">
          <div className="font-semibold text-slate-900 dark:text-white">{shop.shopName}</div>
          <div className="text-[11px] text-slate-500 mt-0.5">
            {getPresetShort(getBusinessPreset(shop.businessType), lang)} · {shop.ownerName} · {shop.district} · {shop.phone}
          </div>
          <div className="text-[11px] font-mono text-slate-400 mt-0.5">
            {shop.ownerEmail}
            {shop.referredByCode ? ` · Ref: ${shop.referredByCode}` : ''}
          </div>
        </td>
        <td className="px-4 py-3 space-y-1">
          {shop.paymentTrxId ? (
            <div>
              <div className="font-mono font-semibold text-blue-600 dark:text-blue-400">
                {shop.paymentMethod || 'bKash'}: {shop.paymentTrxId}
              </div>
              {isPaymentPending && (
                <div className="text-[11px] font-medium text-amber-600 dark:text-amber-400">
                  {shop.requestedPlan
                    ? L(
                        `অনুরোধ: ${getPlanShortLabel(shop.requestedPlan, lang)} · ${getCycleLabel(
                          shop.requestedCycle || 'yearly',
                          lang
                        )} (${formatBdt(getPlanPrice(shop.requestedPlan, shop.requestedCycle || 'yearly'))})`,
                        `Requested: ${getPlanShortLabel(shop.requestedPlan, lang)} · ${getCycleLabel(
                          shop.requestedCycle || 'yearly',
                          lang
                        )} (${formatBdt(getPlanPrice(shop.requestedPlan, shop.requestedCycle || 'yearly'))})`,
                        `अनुरोध: ${getPlanShortLabel(shop.requestedPlan, lang)} · ${getCycleLabel(
                          shop.requestedCycle || 'yearly',
                          lang
                        )} (${formatBdt(getPlanPrice(shop.requestedPlan, shop.requestedCycle || 'yearly'))})`,
                        `درخواست: ${getPlanShortLabel(shop.requestedPlan, lang)} · ${getCycleLabel(
                          shop.requestedCycle || 'yearly',
                          lang
                        )} (${formatBdt(getPlanPrice(shop.requestedPlan, shop.requestedCycle || 'yearly'))})`
                      )
                    : L('পেমেন্ট জমা · অনুমোদনের অপেক্ষায়', 'Payment submitted · Ready', 'भुगतान प्राप्त · स्वीकृति बाकी', 'ادائیگی موصول · منظوری باقی')}
                </div>
              )}
            </div>
          ) : !shop.licenseKey ? (
            <span className="text-slate-400">
              {L('TrxID জমা দেয়নি', 'No TrxID yet', 'कोई TrxID नहीं', 'کوئی TrxID نہیں')}
            </span>
          ) : null}
          {shop.licenseKey && (
            <div className="inline-flex items-center gap-1.5 font-mono text-[11px] text-emerald-700 dark:text-emerald-300">
              <span>Key: {shop.licenseKey}</span>
              <button
                type="button"
                onClick={() => {
                  navigator.clipboard?.writeText(shop.licenseKey || '').catch(() => {});
                  setCopiedKey(shop.licenseKey || '');
                }}
                className="p-0.5 hover:text-blue-600 transition-colors"
                title="Copy Key"
              >
                <Copy className="w-3 h-3" />
              </button>
            </div>
          )}
        </td>
        <td className="px-4 py-3">
          <div
            className={`font-semibold text-[11px] tracking-wide ${
              sum.reason === 'active'
                ? 'text-emerald-600 dark:text-emerald-400'
                : sum.reason === 'pending'
                ? 'text-amber-600 dark:text-amber-400'
                : 'text-red-600 dark:text-red-400'
            }`}
          >
            {isPaidPlan(shop.plan)
              ? `${getPlanShortLabel(shop.plan, lang)} · ${getCycleLabel(shop.billingCycle || 'yearly', lang)}`
              : shop.plan === 'trial' && sum.isActive
              ? '15d Trial'
              : sum.reason.charAt(0).toUpperCase() + sum.reason.slice(1)}
          </div>
          <div className="text-[11px] font-mono tabular-nums text-slate-500 mt-0.5">
            {sum.isActive
              ? `${sum.daysLeft}d left · ${formatDateOnly(shop.expiresAt)}`
              : L('সক্রিয় করা প্রয়োজন', 'Needs activation', 'सक्रिय करना आवश्यक', 'فعال کرنا ضروری')}
          </div>
        </td>
        <td className="px-4 py-3 text-right">
          <div className="inline-flex flex-wrap justify-end gap-1.5">
            <button
              type="button"
              disabled={busy}
              onClick={() => {
                const reqPlan: PaidShopPlan = shop.requestedPlan || (isPaidPlan(shop.plan) ? shop.plan : 'yearly_pro');
                const reqCycle: BillingCycle = shop.requestedCycle || 'yearly';
                handleApproveAndIssueKey(shop, getCycleDays(reqCycle), reqPlan, reqCycle);
              }}
              className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-white rounded-lg text-[11px] font-semibold whitespace-nowrap disabled:opacity-50 transition-colors ${
                isPaymentPending
                  ? 'bg-emerald-600 hover:bg-emerald-700'
                  : 'bg-blue-600 hover:bg-blue-700'
              }`}
            >
              <CalendarPlus className="w-3.5 h-3.5" />
              {isPaymentPending
                ? `Approve (${getPlanShortLabel(shop.requestedPlan || 'yearly_pro', lang)} · ${
                    (shop.requestedCycle || 'yearly') === 'monthly' ? '1 Mo' : '1 Yr'
                  })`
                : sum.isActive && isPaidPlan(shop.plan)
                ? '+1 Yr & Key'
                : 'Activate 1 Yr'}
            </button>
            <button
              type="button"
              disabled={busy}
              onClick={() =>
                handleApproveAndIssueKey(
                  shop,
                  30,
                  shop.requestedPlan || (isPaidPlan(shop.plan) ? shop.plan : 'starter'),
                  'monthly'
                )
              }
              className="px-2.5 py-1.5 border border-slate-200 dark:border-slate-700 rounded-lg text-[11px] font-medium hover:bg-slate-100 dark:hover:bg-slate-800 whitespace-nowrap disabled:opacity-50 transition-colors"
            >
              1 Mo
            </button>
            <button
              type="button"
              disabled={busy}
              onClick={() => handleApproveAndIssueKey(shop, 15, 'trial', 'monthly')}
              className="px-2.5 py-1.5 border border-slate-200 dark:border-slate-700 rounded-lg text-[11px] font-medium hover:bg-slate-100 dark:hover:bg-slate-800 whitespace-nowrap disabled:opacity-50 transition-colors"
            >
              15d Trial
            </button>
            {sum.reason !== 'suspended' ? (
              <button
                type="button"
                disabled={busy}
                onClick={() => handleStatusChange(shop.shopId, 'suspended')}
                className="p-1.5 text-red-600 border border-red-200 dark:border-red-900 rounded-lg hover:bg-red-50 dark:hover:bg-red-950/30 transition-colors"
                title="Suspend Shop"
              >
                <Ban className="w-3.5 h-3.5" />
              </button>
            ) : (
              <button
                type="button"
                disabled={busy}
                onClick={() => handleStatusChange(shop.shopId, 'active')}
                className="p-1.5 text-emerald-600 border border-emerald-200 dark:border-emerald-900 rounded-lg hover:bg-emerald-50 dark:hover:bg-emerald-950/30 transition-colors"
                title="Reactivate Shop"
              >
                <CheckCircle2 className="w-3.5 h-3.5" />
              </button>
            )}
          </div>
        </td>
      </tr>
    );
  };

  return (
    <div className="space-y-5 max-w-[1440px] mx-auto">
      {/* Header Bar */}
      <div className="flex flex-wrap items-center justify-between gap-4 pb-4 border-b border-slate-200 dark:border-slate-800">
        <div className="flex items-center gap-3.5 min-w-0">
          <HishabDeskLogo size="md" className="shrink-0" />
          <div className="min-w-0">
            <h2 className="text-lg sm:text-xl font-bold tracking-tight text-slate-900 dark:text-white truncate">
              {L('সুপার অ্যাডমিন কনসোল', 'Super Admin Console', 'सुपर एडमिन कंसोल', 'سپر ایڈمن کنسول')}
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5 truncate">
              HishabDesk · RaheeliTbd · Support {SUPPORT_PHONE_RAW}
            </p>
          </div>
        </div>

        <button
          type="button"
          onClick={loadSaaSData}
          disabled={loading}
          className="inline-flex items-center gap-2 px-4 py-2 text-xs font-semibold bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 text-slate-700 dark:text-slate-200 rounded-lg hover:bg-slate-50 dark:hover:bg-slate-800 whitespace-nowrap shrink-0 transition-colors disabled:opacity-60"
        >
          <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
          <span>{L('ডাটা রিফ্রেশ', 'Refresh Data', 'डेटा रीफ़्रेश', 'ڈیٹا ریفریش')}</span>
        </button>
      </div>

      {/* KPI Strip */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-4">
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-4 sm:p-5">
          <div className="text-xs text-slate-500 dark:text-slate-400">
            {L('মোট সাবস্ক্রাইবার দোকান', 'Subscriber Shops', 'कुल दुकानें', 'کل دکانیں')}
          </div>
          <div className="text-2xl font-bold font-mono tabular-nums text-slate-900 dark:text-white mt-1.5">
            {subscriberShops.length}
          </div>
          <div className="text-xs text-emerald-600 dark:text-emerald-400 font-medium mt-1">
            {activeSubscribers} {L('টি সক্রিয়', 'active', 'सक्रिय', 'فعال')}
          </div>
        </div>

        <button
          type="button"
          onClick={() => {
            setStatusFilter('payment_submitted');
            setActiveTab('shops');
          }}
          className="text-left bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 hover:border-amber-300 dark:hover:border-amber-700 rounded-xl p-4 sm:p-5 transition-colors"
        >
          <div className="text-xs text-slate-500 dark:text-slate-400">
            {L('অনুমোদনের অপেক্ষায়', 'Pending Approvals', 'स्वीकृति बाकी', 'منظوری باقی')}
          </div>
          <div className="text-2xl font-bold font-mono tabular-nums text-amber-600 dark:text-amber-400 mt-1.5">
            {pendingApprovals}
          </div>
          <div className="text-xs text-slate-500 mt-1">
            {L('দেখতে ক্লিক করুন', 'Review queue', 'समीक्षा करें', 'جائزہ لیں')}
          </div>
        </button>

        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-4 sm:p-5">
          <div className="text-xs text-slate-500 dark:text-slate-400">
            {L('লাইসেন্স কী আয়', 'License Revenue', 'लाइसेंस आय', 'لائسنس آمدنی')}
          </div>
          <div className="text-2xl font-bold font-mono tabular-nums text-blue-600 dark:text-blue-400 mt-1.5">
            {formatBdt(licenseRevenue)}
          </div>
          <div className="text-xs text-slate-500 mt-1">
            {usedKeys} {L('টি ব্যবহৃত কী', 'redeemed keys', 'प्रयुक्त की', 'استعمال شدہ کیز')}
          </div>
        </div>

        <button
          type="button"
          onClick={() => {
            setKeyFilter('unused');
            setActiveTab('keys');
          }}
          className="text-left bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 hover:border-blue-300 dark:hover:border-blue-700 rounded-xl p-4 sm:p-5 transition-colors"
        >
          <div className="text-xs text-slate-500 dark:text-slate-400">
            {L('অব্যবহৃত লাইসেন্স কী', 'Unused Keys', 'अप्रयुक्त की', 'غیر استعمال شدہ کیز')}
          </div>
          <div className="text-2xl font-bold font-mono tabular-nums text-slate-900 dark:text-white mt-1.5">
            {unusedKeys}
          </div>
          <div className="text-xs text-slate-500 mt-1">
            {keys.length} {L('টি মোট তৈরি', 'total generated', 'कुल निर्मित', 'کل تیار شدہ')}
          </div>
        </button>
      </div>

      {/* Auto-Approved Confirmation Banner */}
      {lastApprovedBanner && (
        <div className="bg-emerald-50 dark:bg-emerald-950/30 border border-emerald-200 dark:border-emerald-800 rounded-xl p-4 flex flex-wrap items-center justify-between gap-3 text-xs">
          <div className="space-y-0.5">
            <div className="font-semibold text-emerald-800 dark:text-emerald-300">
              {L(
                `অনুমোদন সম্পন্ন ও অটো লাইসেন্স কী তৈরি হয়েছে — ${lastApprovedBanner.shopName}`,
                `Approved & Auto-Key Issued — ${lastApprovedBanner.shopName}`,
                `स्वीकृत और ऑटो-की जारी — ${lastApprovedBanner.shopName}`,
                `منظور شدہ اور آٹو کی جاری — ${lastApprovedBanner.shopName}`
              )}
            </div>
            <div className="text-slate-700 dark:text-slate-300">
              Key:{' '}
              <code className="font-mono font-bold text-emerald-700 dark:text-emerald-300">
                {lastApprovedBanner.keyCode}
              </code>{' '}
              · {lastApprovedBanner.durationDays} days active
            </div>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => {
                navigator.clipboard?.writeText(lastApprovedBanner.keyCode).catch(() => {});
                setCopiedKey(lastApprovedBanner.keyCode);
              }}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 bg-white dark:bg-slate-900 border border-emerald-300 dark:border-emerald-700 rounded-lg font-semibold text-emerald-700 dark:text-emerald-300 whitespace-nowrap"
            >
              <Copy className="w-3.5 h-3.5" />
              <span>{L('কী কপি করুন', 'Copy Key', 'की कॉपी करें', 'کی کاپی کریں')}</span>
            </button>
            {formatWaNumber(lastApprovedBanner.ownerPhone) && (
              <a
                href={`https://wa.me/${formatWaNumber(
                  lastApprovedBanner.ownerPhone
                )}?text=${encodeURIComponent(
                  `HishabDesk: ${lastApprovedBanner.shopName} approved for ${lastApprovedBanner.durationDays} days! Auto License Key: ${lastApprovedBanner.keyCode}`
                )}`}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-1.5 px-3 py-1.5 bg-emerald-600 hover:bg-emerald-700 text-white rounded-lg font-semibold whitespace-nowrap"
              >
                <MessageCircle className="w-3.5 h-3.5" />
                <span>{L('WhatsApp-এ পাঠান', 'Send on WhatsApp', 'WhatsApp पर भेजें', 'WhatsApp پر بھیجیں')}</span>
              </a>
            )}
          </div>
        </div>
      )}

      {/* Segmented Admin Tabs */}
      <div className="flex items-center gap-1 p-1 bg-slate-100 dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl overflow-x-auto">
        {tabs.map((tab) => {
          const Icon = tab.icon;
          const isActive = activeTab === tab.id;
          return (
            <button
              key={tab.id}
              type="button"
              onClick={() => setActiveTab(tab.id)}
              className={`inline-flex items-center gap-2 px-4 py-2 rounded-lg text-xs font-semibold whitespace-nowrap shrink-0 transition-colors ${
                isActive
                  ? 'bg-white dark:bg-slate-800 text-slate-900 dark:text-white shadow-xs border border-slate-200/80 dark:border-slate-700'
                  : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
              }`}
            >
              <Icon className={`w-3.5 h-3.5 shrink-0 ${isActive ? 'text-blue-600 dark:text-blue-400' : ''}`} />
              <span>{tab.label}</span>
              {typeof tab.count === 'number' && (
                <span className="font-mono tabular-nums text-[11px] opacity-70">
                  ({tab.count})
                </span>
              )}
            </button>
          );
        })}
      </div>

      {/* TAB 1: OVERVIEW */}
      {activeTab === 'overview' && (
        <div className="grid grid-cols-1 xl:grid-cols-12 gap-5 items-start">
          {/* Pending Approvals Queue */}
          <div className="xl:col-span-8 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden">
            <div className="px-5 py-4 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between gap-3">
              <div className="flex items-center gap-2 font-semibold text-sm text-slate-900 dark:text-white">
                <Clock className="w-4 h-4 text-amber-600" />
                <span>
                  {L(
                    `অনুমোদনের অপেক্ষায় থাকা দোকান (${pendingShopsList.length})`,
                    `Pending Payment Approvals (${pendingShopsList.length})`,
                    `लंबित भुगतान स्वीकृतियां (${pendingShopsList.length})`,
                    `زیر التوا ادائیگی منظوریاں (${pendingShopsList.length})`
                  )}
                </span>
              </div>
              <button
                type="button"
                onClick={() => setActiveTab('shops')}
                className="text-xs font-semibold text-blue-600 dark:text-blue-400 hover:underline whitespace-nowrap"
              >
                {L('সব দোকান দেখুন', 'View all shops', 'सभी दुकानें देखें', 'تمام دکانیں دیکھیں')}
              </button>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-xs">
                <thead className="bg-slate-50 dark:bg-slate-950/60 text-slate-500 border-b border-slate-200 dark:border-slate-800">
                  <tr>
                    <th className="px-4 py-2.5 text-left font-medium">Shop &amp; Owner</th>
                    <th className="px-4 py-2.5 text-left font-medium">Payment / Key</th>
                    <th className="px-4 py-2.5 text-left font-medium">Validity</th>
                    <th className="px-4 py-2.5 text-right font-medium">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                  {pendingShopsList.slice(0, 6).map(renderShopRow)}
                  {pendingShopsList.length === 0 && (
                    <tr>
                      <td colSpan={4} className="px-4 py-10 text-center text-slate-500">
                        {L(
                          'এই মুহূর্তে কোনো পেমেন্ট অনুমোদন বাকি নেই।',
                          'All caught up — no pending payment approvals right now.',
                          'इस समय कोई लंबित भुगतान स्वीकृति नहीं है।',
                          'اس وقت کوئی زیر التوا ادائیگی منظوری نہیں ہے۔'
                        )}
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>
          </div>

          {/* Right Quick Column */}
          <div className="xl:col-span-4 space-y-5">
            {/* Quick Key Generator */}
            <form
              onSubmit={handleGenerateKey}
              className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5 space-y-3.5 text-xs"
            >
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-2 font-semibold text-sm text-slate-900 dark:text-white">
                  <KeyRound className="w-4 h-4 text-blue-600" />
                  <span>{L('দ্রুত লাইসেন্স কী', 'Quick Key Generator', 'त्वरित की जनरेटर', 'فوری کی جنریٹر')}</span>
                </div>
                <button
                  type="button"
                  onClick={() => setActiveTab('keys')}
                  className="text-xs font-medium text-blue-600 dark:text-blue-400 hover:underline whitespace-nowrap"
                >
                  {L('সব কী', 'Manage', 'प्रबंधित करें', 'منظم کریں')}
                </button>
              </div>
              <div className="grid grid-cols-2 gap-2.5">
                <select
                  value={plan}
                  onChange={(e) => {
                    const p = e.target.value as PaidShopPlan | 'trial';
                    setPlan(p);
                    if (p === 'trial') {
                      setDurationDays(15);
                      setPriceBdt(0);
                    } else {
                      setDurationDays(getCycleDays(genCycle));
                      setPriceBdt(getPlanPrice(p, genCycle));
                    }
                  }}
                  className="w-full px-2.5 py-2 border border-slate-200 dark:border-slate-700 rounded-lg bg-slate-50 dark:bg-slate-950"
                >
                  <option value="starter">Starter</option>
                  <option value="yearly_pro">Pro / Standard</option>
                  <option value="business_pro">Business / Multi-Branch</option>
                  <option value="trial">Trial (15d)</option>
                </select>
                <input
                  value={issuedNote}
                  onChange={(e) => setIssuedNote(e.target.value)}
                  placeholder={L('দোকানের নাম / নোট', 'Shop note', 'दुकान नोट', 'دکان نوٹ')}
                  className="w-full px-2.5 py-2 border border-slate-200 dark:border-slate-700 rounded-lg bg-slate-50 dark:bg-slate-950"
                />
              </div>
              <button
                type="submit"
                disabled={creatingKey}
                className="w-full inline-flex items-center justify-center gap-1.5 py-2.5 bg-blue-600 hover:bg-blue-700 text-white font-semibold rounded-lg disabled:opacity-50 transition-colors"
              >
                <Plus className="w-4 h-4" />
                {creatingKey ? 'Generating...' : L('কী তৈরি ও কপি করুন', 'Generate & Copy Key', 'की बनाएं व कॉपी करें', 'کی بنائیں اور کاپی کریں')}
              </button>
              {copiedKey && (
                <div className="px-3 py-2 rounded-lg bg-emerald-50 dark:bg-emerald-950/30 border border-emerald-200 dark:border-emerald-900 font-mono text-xs text-emerald-700 dark:text-emerald-300 flex items-center justify-between gap-2">
                  <span className="truncate">{copiedKey}</span>
                  <Check className="w-3.5 h-3.5 shrink-0" />
                </div>
              )}
            </form>

            {/* Payout Summary Card */}
            <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5 space-y-3 text-xs">
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-2 font-semibold text-sm text-slate-900 dark:text-white">
                  <Gift className="w-4 h-4 text-emerald-600" />
                  <span>{L('রেফারেল কমিশন', 'Referral Payouts', 'रेफरल भुगतान', 'ریفرل ادائیگیاں')}</span>
                </div>
                <button
                  type="button"
                  onClick={() => setActiveTab('referrals')}
                  className="text-xs font-medium text-blue-600 dark:text-blue-400 hover:underline whitespace-nowrap"
                >
                  {L('বিস্তারিত', 'View all', 'विवरण', 'تفصیل')}
                </button>
              </div>
              <div className="grid grid-cols-2 gap-3 pt-1">
                <div>
                  <div className="text-[11px] text-slate-500">{L('পরিশোধ বাকি', 'Pending Payout', 'बकाया भुगतान', 'واجب الادا')}</div>
                  <div className="text-lg font-bold font-mono tabular-nums text-amber-600 dark:text-amber-400 mt-0.5">
                    {formatBdt(totalPendingCommission)}
                  </div>
                </div>
                <div>
                  <div className="text-[11px] text-slate-500">{L('মোট পরিশোধিত', 'Total Paid', 'कुल भुगतान', 'کل ادا شدہ')}</div>
                  <div className="text-lg font-bold font-mono tabular-nums text-emerald-600 dark:text-emerald-400 mt-0.5">
                    {formatBdt(totalPaidCommission)}
                  </div>
                </div>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* TAB 2: SUBSCRIBER SHOPS */}
      {activeTab === 'shops' && (
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden">
          <div className="p-4 border-b border-slate-200 dark:border-slate-800 flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-2 font-semibold text-sm text-slate-900 dark:text-white">
              <Building2 className="w-4 h-4 text-blue-600" />
              <span>
                {L(`সাবস্ক্রাইবার দোকান (${filteredShops.length})`, `Subscriber Shops (${filteredShops.length})`, `सब्सक्राइबर दुकानें (${filteredShops.length})`, `سبسکرائبر دکانیں (${filteredShops.length})`)}
              </span>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <div className="relative">
                <Search className="w-3.5 h-3.5 text-slate-400 absolute start-2.5 top-1/2 -translate-y-1/2" />
                <input
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                  placeholder={L('দোকান, মালিক, জেলা, TrxID...', 'Shop, owner, district, TrxID...', 'दुकान, मालिक, जिला, TrxID...', 'دکان، مالک، ضلع، TrxID...')}
                  className="ps-8 pe-3 py-1.5 text-xs bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-700 rounded-lg min-w-[200px]"
                />
              </div>

              <select
                value={businessFilter}
                onChange={(e) => setBusinessFilter(e.target.value)}
                className="px-2.5 py-1.5 text-xs bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-700 rounded-lg"
              >
                <option value="all">{L('সব ব্যবসা', 'All Businesses', 'सभी व्यवसाय', 'تمام کاروبار')}</option>
                {BUSINESS_PRESETS.map((p) => (
                  <option key={p.id} value={p.id}>
                    {getPresetShort(p, lang)}
                  </option>
                ))}
              </select>

              <select
                value={statusFilter}
                onChange={(e) => setStatusFilter(e.target.value as typeof statusFilter)}
                className="px-2.5 py-1.5 text-xs bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-700 rounded-lg"
              >
                <option value="all">All Status</option>
                <option value="payment_submitted">Payment Submitted</option>
                <option value="pending">Pending Approval</option>
                <option value="active">Active</option>
                <option value="expired">Expired</option>
                <option value="suspended">Suspended</option>
              </select>
            </div>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-xs">
              <thead className="bg-slate-50 dark:bg-slate-950/60 text-slate-500 border-b border-slate-200 dark:border-slate-800">
                <tr>
                  <th className="px-4 py-3 text-left font-medium">Shop &amp; Owner</th>
                  <th className="px-4 py-3 text-left font-medium">Payment / Key</th>
                  <th className="px-4 py-3 text-left font-medium">License Validity</th>
                  <th className="px-4 py-3 text-right font-medium">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                {filteredShops.map(renderShopRow)}
                {filteredShops.length === 0 && (
                  <tr>
                    <td colSpan={4} className="px-4 py-12 text-center text-slate-500">
                      {L(
                        'এই ফিল্টারে কোনো সাবস্ক্রাইবার দোকান পাওয়া যায়নি।',
                        'No subscriber shops match this filter.',
                        'इस फ़िल्टर में कोई दुकान नहीं मिली।',
                        'اس فلٹر میں کوئی دکان نہیں ملی۔'
                      )}
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* TAB 3: LICENSE KEYS */}
      {activeTab === 'keys' && (
        <div className="grid grid-cols-1 xl:grid-cols-12 gap-5 items-start">
          {/* Generate Form */}
          <form
            onSubmit={handleGenerateKey}
            className="xl:col-span-4 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5 space-y-4 text-xs"
          >
            <div className="flex items-center gap-2 font-semibold text-sm text-slate-900 dark:text-white">
              <KeyRound className="w-4 h-4 text-blue-600" />
              <span>
                {L(
                  'নতুন লাইসেন্স কী তৈরি করুন',
                  'Generate Activation Key',
                  'नया लाइसेंस की बनाएं',
                  'نئی لائسنس کی بنائیں'
                )}
              </span>
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block font-medium text-slate-600 dark:text-slate-300 mb-1">
                  Plan Type
                </label>
                <select
                  value={plan}
                  onChange={(e) => {
                    const p = e.target.value as PaidShopPlan | 'trial';
                    setPlan(p);
                    if (p === 'trial') {
                      setDurationDays(15);
                      setPriceBdt(0);
                    } else {
                      setDurationDays(getCycleDays(genCycle));
                      setPriceBdt(getPlanPrice(p, genCycle));
                    }
                  }}
                  className="w-full px-2.5 py-2 border border-slate-200 dark:border-slate-700 rounded-lg bg-slate-50 dark:bg-slate-950"
                >
                  <option value="starter">Starter</option>
                  <option value="yearly_pro">Pro / Standard</option>
                  <option value="business_pro">Business / Multi-Branch</option>
                  <option value="trial">Trial (15d)</option>
                </select>
              </div>
              <div>
                <label className="block font-medium text-slate-600 dark:text-slate-300 mb-1">
                  Billing Cycle
                </label>
                <select
                  value={genCycle}
                  disabled={plan === 'trial'}
                  onChange={(e) => {
                    const c = e.target.value as BillingCycle;
                    setGenCycle(c);
                    if (plan !== 'trial') {
                      setDurationDays(getCycleDays(c));
                      setPriceBdt(getPlanPrice(plan, c));
                    }
                  }}
                  className="w-full px-2.5 py-2 border border-slate-200 dark:border-slate-700 rounded-lg bg-slate-50 dark:bg-slate-950 disabled:opacity-50"
                >
                  <option value="yearly">Yearly (365d · 2 mo free)</option>
                  <option value="monthly">Monthly (30d)</option>
                </select>
              </div>
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block font-medium text-slate-600 dark:text-slate-300 mb-1">
                  Days
                </label>
                <input
                  type="number"
                  min={1}
                  max={365}
                  value={durationDays}
                  onChange={(e) => setDurationDays(Number(e.target.value) || 365)}
                  className="w-full px-2.5 py-2 font-mono tabular-nums border border-slate-200 dark:border-slate-700 rounded-lg bg-slate-50 dark:bg-slate-950"
                />
              </div>
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block font-medium text-slate-600 dark:text-slate-300 mb-1">
                  Fee (BDT ৳)
                </label>
                <input
                  type="number"
                  min={0}
                  value={priceBdt}
                  onChange={(e) => setPriceBdt(Number(e.target.value) || 0)}
                  className="w-full px-2.5 py-2 font-mono tabular-nums border border-slate-200 dark:border-slate-700 rounded-lg bg-slate-50 dark:bg-slate-950"
                />
              </div>
              <div>
                <label className="block font-medium text-slate-600 dark:text-slate-300 mb-1">
                  Shop / Party Note
                </label>
                <input
                  value={issuedNote}
                  onChange={(e) => setIssuedNote(e.target.value)}
                  placeholder="Cumilla Mobile"
                  className="w-full px-2.5 py-2 border border-slate-200 dark:border-slate-700 rounded-lg bg-slate-50 dark:bg-slate-950"
                />
              </div>
            </div>

            <button
              type="submit"
              disabled={creatingKey}
              className="w-full inline-flex items-center justify-center gap-1.5 py-2.5 bg-blue-600 hover:bg-blue-700 text-white font-semibold rounded-lg disabled:opacity-50 transition-colors"
            >
              <Plus className="w-4 h-4" />
              {creatingKey ? 'Generating...' : 'Generate & Copy Key'}
            </button>

            {copiedKey && (
              <div className="p-2.5 rounded-lg bg-emerald-50 dark:bg-emerald-950/30 border border-emerald-200 dark:border-emerald-900 font-mono text-xs text-emerald-700 dark:text-emerald-300 flex items-center justify-between gap-2">
                <span className="truncate">Copied: {copiedKey}</span>
                <Check className="w-3.5 h-3.5 shrink-0" />
              </div>
            )}
          </form>

          {/* Issued Keys Directory */}
          <div className="xl:col-span-8 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden">
            <div className="p-4 border-b border-slate-200 dark:border-slate-800 flex flex-wrap items-center justify-between gap-3">
              <div className="flex items-center gap-1 p-0.5 bg-slate-100 dark:bg-slate-950 rounded-lg">
                {(['all', 'unused', 'used', 'revoked'] as KeyFilter[]).map((kf) => (
                  <button
                    key={kf}
                    type="button"
                    onClick={() => setKeyFilter(kf)}
                    className={`px-3 py-1 rounded-md text-xs font-medium capitalize whitespace-nowrap transition-colors ${
                      keyFilter === kf
                        ? 'bg-white dark:bg-slate-800 text-slate-900 dark:text-white shadow-xs'
                        : 'text-slate-500 hover:text-slate-800 dark:hover:text-slate-200'
                    }`}
                  >
                    {kf}
                  </button>
                ))}
              </div>

              <div className="relative">
                <Search className="w-3.5 h-3.5 text-slate-400 absolute start-2.5 top-1/2 -translate-y-1/2" />
                <input
                  value={keySearch}
                  onChange={(e) => setKeySearch(e.target.value)}
                  placeholder="Search key or note..."
                  className="ps-8 pe-3 py-1.5 text-xs bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-700 rounded-lg"
                />
              </div>
            </div>

            <div className="divide-y divide-slate-100 dark:divide-slate-800 max-h-[520px] overflow-y-auto text-xs">
              {filteredKeys.map((k) => (
                <div
                  key={k.keyCode}
                  className="px-4 py-3.5 flex items-center justify-between gap-3 hover:bg-slate-50/70 dark:hover:bg-slate-800/40 transition-colors"
                >
                  <div className="min-w-0">
                    <div className="font-mono font-bold text-slate-900 dark:text-white">
                      {k.keyCode}
                    </div>
                    <div className="text-[11px] text-slate-500 mt-0.5">
                      {getPlanShortLabel(k.plan, lang)} · {k.durationDays}d · {formatBdt(k.priceBdt)}
                      {k.issuedNote ? ` · ${k.issuedNote}` : ''}
                    </div>
                    {k.redeemedByOrgId && (
                      <div className="text-[11px] font-mono text-blue-600 dark:text-blue-400 mt-0.5">
                        Used by: {k.redeemedByOrgId}
                      </div>
                    )}
                  </div>

                  <div className="flex items-center gap-2 shrink-0">
                    <span
                      className={`text-[11px] font-semibold capitalize ${
                        k.status === 'unused'
                          ? 'text-emerald-600 dark:text-emerald-400'
                          : k.status === 'used'
                          ? 'text-slate-500'
                          : 'text-red-600 dark:text-red-400'
                      }`}
                    >
                      {k.status}
                    </span>
                    {k.status === 'unused' && (
                      <>
                        <button
                          type="button"
                          onClick={() => {
                            navigator.clipboard?.writeText(k.keyCode).catch(() => {});
                            setCopiedKey(k.keyCode);
                          }}
                          className="p-1.5 border border-slate-200 dark:border-slate-700 rounded-lg hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors"
                          title="Copy Key"
                        >
                          <Copy className="w-3.5 h-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={async () => {
                            await revokeLicenseKey(k.keyCode);
                            await loadSaaSData();
                          }}
                          className="p-1.5 text-red-600 border border-red-200 dark:border-red-900 rounded-lg hover:bg-red-50 dark:hover:bg-red-950/30 transition-colors"
                          title="Revoke Key"
                        >
                          <Ban className="w-3.5 h-3.5" />
                        </button>
                      </>
                    )}
                  </div>
                </div>
              ))}
              {filteredKeys.length === 0 && (
                <div className="p-10 text-center text-slate-500">
                  No license keys match this filter.
                </div>
              )}
            </div>
          </div>
        </div>
      )}

      {/* TAB 4: REFERRALS & PAYOUTS */}
      {activeTab === 'referrals' && (
        <div className="space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 sm:gap-4">
            <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-4">
              <div className="text-xs text-slate-500">{L('মোট অর্জিত কমিশন', 'Total Earned', 'कुल अर्जित', 'کل کمایا')}</div>
              <div className="text-xl font-bold font-mono tabular-nums text-slate-900 dark:text-white mt-1">
                {formatBdt(totalEarnedCommission)}
              </div>
            </div>
            <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-4">
              <div className="text-xs text-slate-500">{L('পরিশোধিত কমিশন', 'Total Paid Out', 'कुल भुगतान', 'کل ادا شدہ')}</div>
              <div className="text-xl font-bold font-mono tabular-nums text-emerald-600 dark:text-emerald-400 mt-1">
                {formatBdt(totalPaidCommission)}
              </div>
            </div>
            <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-4">
              <div className="text-xs text-slate-500">{L('পরিশোধ বাকি', 'Pending Payout', 'बकाया भुगतान', 'واجب الادا')}</div>
              <div className="text-xl font-bold font-mono tabular-nums text-amber-600 dark:text-amber-400 mt-1">
                {formatBdt(totalPendingCommission)}
              </div>
            </div>
          </div>

          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden">
            <div className="p-4 border-b border-slate-200 dark:border-slate-800 flex items-center gap-2 font-semibold text-sm text-slate-900 dark:text-white">
              <Gift className="w-4 h-4 text-emerald-600" />
              <span>
                {L(
                  'পার্টনার রেফারেল ও কমিশন হিসাব',
                  'Referral & Agent Commissions',
                  'रेफरल और एजेंट कमीशन',
                  'ریفرل اور ایجنٹ کمیشن'
                )}
              </span>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-xs">
                <thead className="bg-slate-50 dark:bg-slate-950/60 text-slate-500 border-b border-slate-200 dark:border-slate-800">
                  <tr>
                    <th className="px-4 py-3 text-left font-medium">Partner Shop / Owner</th>
                    <th className="px-4 py-3 text-left font-medium">Referral Code</th>
                    <th className="px-4 py-3 text-right font-medium">Referrals</th>
                    <th className="px-4 py-3 text-right font-medium">Earned</th>
                    <th className="px-4 py-3 text-right font-medium">Paid</th>
                    <th className="px-4 py-3 text-right font-medium">Pending</th>
                    <th className="px-4 py-3 text-right font-medium">Action</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                  {partnerShops.map((shop) => {
                    const earned = shop.commissionEarnedBdt || 0;
                    const paid = shop.commissionPaidBdt || 0;
                    const pending = Math.max(0, earned - paid);
                    const busy = actionBusyId === shop.shopId;
                    return (
                      <tr
                        key={`ref_${shop.shopId}`}
                        className="hover:bg-slate-50/70 dark:hover:bg-slate-800/40 transition-colors"
                      >
                        <td className="px-4 py-3">
                          <div className="font-semibold text-slate-900 dark:text-white">
                            {shop.shopName}
                          </div>
                          <div className="text-[11px] text-slate-500">
                            {shop.ownerName} · {shop.phone}
                          </div>
                        </td>
                        <td className="px-4 py-3 font-mono font-semibold text-emerald-700 dark:text-emerald-400">
                          {shop.referralCode || '—'}
                        </td>
                        <td className="px-4 py-3 text-right font-mono tabular-nums">
                          {shop.referralCount || 0}
                        </td>
                        <td className="px-4 py-3 text-right font-mono tabular-nums font-semibold">
                          {formatBdt(earned)}
                        </td>
                        <td className="px-4 py-3 text-right font-mono tabular-nums text-slate-600 dark:text-slate-400">
                          {formatBdt(paid)}
                        </td>
                        <td
                          className={`px-4 py-3 text-right font-mono tabular-nums font-bold ${
                            pending > 0 ? 'text-amber-600 dark:text-amber-400' : 'text-emerald-600'
                          }`}
                        >
                          {formatBdt(pending)}
                        </td>
                        <td className="px-4 py-3 text-right">
                          <div className="inline-flex items-center gap-1.5">
                            {!shop.referralCode && (
                              <button
                                type="button"
                                disabled={busy}
                                onClick={() => handleGenerateRefCode(shop.shopId)}
                                className="px-2.5 py-1.5 border border-slate-200 dark:border-slate-700 rounded-lg text-[11px] font-medium hover:bg-slate-100 dark:hover:bg-slate-800 whitespace-nowrap disabled:opacity-50"
                              >
                                Generate Code
                              </button>
                            )}
                            {pending > 0 ? (
                              <button
                                type="button"
                                disabled={busy}
                                onClick={() => handleMarkCommissionPaid(shop)}
                                className="px-2.5 py-1.5 bg-emerald-600 hover:bg-emerald-700 text-white rounded-lg text-[11px] font-semibold whitespace-nowrap disabled:opacity-50"
                              >
                                Mark Paid
                              </button>
                            ) : (
                              <span className="text-[11px] text-slate-400">Settled</span>
                            )}
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                  {partnerShops.length === 0 && (
                    <tr>
                      <td colSpan={7} className="px-4 py-10 text-center text-slate-500">
                        No partner referral codes or commissions yet.
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
