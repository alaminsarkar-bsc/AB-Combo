import {
  Ban,
  BellRing,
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
  Save,
  Search,
  Trash2,
  Wallet,
} from 'lucide-react';
import { useCallback, useEffect, useMemo, useState } from 'react';
import { HishabDeskLogo, SUPPORT_PHONE_RAW } from '../components/HishabDeskLogo';
import { PaymentAccountsBox } from '../components/PaymentAccountsBox';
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
  fetchPlatformPaymentConfig,
  generateLicenseKey,
  getShopStatusSummary,
  listAllShops,
  listLicenseKeys,
  revokeLicenseKey,
  savePlatformPaymentConfig,
  YEARLY_SUBSCRIPTION_FEE_BDT,
} from '../services/erpService';
import type {
  BillingCycle,
  LangCode,
  LicenseKey,
  PaidShopPlan,
  PlatformPaymentAccount,
  PlatformPaymentAccountType,
  PlatformPaymentConfig,
  ShopTenant,
} from '../types';
import { formatBdt, formatDateOnly, normalizePhoneForWa } from '../utils/format';
import { formatUserError } from '../utils/friendlyError';

interface SuperAdminPageProps {
  lang: LangCode;
  uid: string;
  onPaymentConfigUpdated?: (config: PlatformPaymentConfig) => void;
}

type AdminTab = 'overview' | 'shops' | 'keys' | 'referrals' | 'payments';
type KeyFilter = 'all' | 'unused' | 'used' | 'revoked';

const PAYMENT_PROVIDERS = [
  'bKash',
  'Nagad',
  'Rocket',
  'Upay',
  'Bank Transfer',
  'UPI',
  'JazzCash',
  'Easypaisa',
] as const;

const PAYMENT_ACCOUNT_TYPES: PlatformPaymentAccountType[] = [
  'Personal',
  'Merchant',
  'Agent',
  'Bank',
  'UPI / ID',
];

export function SuperAdminPage({ lang, uid, onPaymentConfigUpdated }: SuperAdminPageProps) {
  const L = makeL(lang);
  const [activeTab, setActiveTab] = useState<AdminTab>('overview');
  const [shops, setShops] = useState<ShopTenant[]>([]);
  const [keys, setKeys] = useState<LicenseKey[]>([]);
  const [loading, setLoading] = useState(true);

  // Shops filters
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState<
    'all' | 'payment_submitted' | 'pending' | 'expiring_7d' | 'active' | 'expired' | 'suspended'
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

  // Payment Accounts Config State
  const [payAccounts, setPayAccounts] = useState<PlatformPaymentAccount[]>([]);
  const [payInstructions, setPayInstructions] = useState('');
  const [savingPayConfig, setSavingPayConfig] = useState(false);
  const [payConfigMsg, setPayConfigMsg] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);
  const [hasSavedPayConfig, setHasSavedPayConfig] = useState(false);

  const loadSaaSData = useCallback(async () => {
    setLoading(true);
    try {
      const [sRows, kRows, pCfg] = await Promise.all([
        listAllShops(),
        listLicenseKeys(),
        fetchPlatformPaymentConfig(),
      ]);
      setShops(sRows);
      setKeys(kRows);
      if (pCfg) {
        setPayAccounts(pCfg.accounts);
        setPayInstructions(pCfg.instructions || '');
        setHasSavedPayConfig(true);
        onPaymentConfigUpdated?.(pCfg);
      } else {
        setHasSavedPayConfig(false);
      }
    } finally {
      setLoading(false);
    }
  }, [onPaymentConfigUpdated]);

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

  const expiringSoonShops = useMemo(
    () =>
      subscriberShops
        .map((shop) => ({ shop, sum: getShopStatusSummary(shop) }))
        .filter(({ sum }) => sum.isActive && sum.daysLeft >= 0 && sum.daysLeft <= 7)
        .sort((a, b) => a.sum.daysLeft - b.sum.daysLeft),
    [subscriberShops]
  );

  const paymentSubmittedAlerts = useMemo(
    () =>
      subscriberShops.filter((s) => {
        const sum = getShopStatusSummary(s);
        return Boolean(s.paymentTrxId) && (s.plan === 'trial' || !sum.isActive);
      }),
    [subscriberShops]
  );

  const buildRenewalWhatsAppHref = (shop: ShopTenant, daysLeft: number, isExpired: boolean) => {
    const wa = normalizePhoneForWa(shop.phone);
    if (!wa) return '';
    const activeAcc = payAccounts.find((a) => a.enabled && a.accountNumber.trim());
    const payLine = activeAcc
      ? `${activeAcc.provider} (${activeAcc.accountType}): ${activeAcc.accountNumber}`
      : `bKash / Nagad / Rocket: ${SUPPORT_PHONE_RAW}`;
    const expiryMsg = isExpired
      ? `আপনার HishabDesk (${shop.shopName}) সাবস্ক্রিপশনের মেয়াদ শেষ হয়ে গেছে।`
      : daysLeft <= 3
      ? `জরুরি রিমাইন্ডার: আপনার HishabDesk (${shop.shopName}) সাবস্ক্রিপশনের মেয়াদ মাত্র ${daysLeft} দিন বাকি!`
      : `রিমাইন্ডার: আপনার HishabDesk (${shop.shopName}) সাবস্ক্রিপশনের মেয়াদ আর ${daysLeft} দিন বাকি।`;
    const msg = `আসসালামু আলাইকুম ${shop.ownerName},\n${expiryMsg}\nনিরবচ্ছিন্নভাবে ব্যবসা চালিয়ে যেতে রিনিউ করুন:\n${payLine}\nটাকা পাঠিয়ে অ্যাপে TrxID জমা দিন অথবা এই নম্বরে WhatsApp করুন। ধন্যবাদ — RaheeliTbd / HishabDesk`;
    return `https://wa.me/${wa}?text=${encodeURIComponent(msg)}`;
  };

  const filteredShops = useMemo(() => {
    const q = search.trim().toLowerCase();
    return subscriberShops.filter((s) => {
      const sum = getShopStatusSummary(s);
      if (statusFilter === 'payment_submitted') {
        if (!(Boolean(s.paymentTrxId) && (s.plan === 'trial' || !sum.isActive))) return false;
      } else if (statusFilter === 'expiring_7d') {
        if (!(sum.isActive && sum.daysLeft >= 0 && sum.daysLeft <= 7)) return false;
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

  const enabledPayAccountsCount = useMemo(
    () => payAccounts.filter((a) => a.enabled && a.accountNumber.trim()).length,
    [payAccounts]
  );

  const handleAddPayAccount = (preset?: Partial<PlatformPaymentAccount>) => {
    setPayConfigMsg(null);
    setPayAccounts((prev) => {
      if (prev.length >= 15) return prev;
      return [
        ...prev,
        {
          id: `acc_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
          provider: preset?.provider || 'bKash',
          accountType: preset?.accountType || 'Personal',
          accountNumber: preset?.accountNumber || '',
          accountName: preset?.accountName || '',
          note: preset?.note || '',
          enabled: true,
        },
      ];
    });
  };

  const handleUpdatePayAccount = (id: string, patch: Partial<PlatformPaymentAccount>) => {
    setPayConfigMsg(null);
    setPayAccounts((prev) => prev.map((a) => (a.id === id ? { ...a, ...patch } : a)));
  };

  const handleRemovePayAccount = (id: string) => {
    setPayConfigMsg(null);
    setPayAccounts((prev) => prev.filter((a) => a.id !== id));
  };

  const handleSavePaymentConfig = async (e: React.FormEvent) => {
    e.preventDefault();
    setSavingPayConfig(true);
    setPayConfigMsg(null);
    try {
      const saved = await savePlatformPaymentConfig({
        accounts: payAccounts,
        instructions: payInstructions,
        adminUid: uid,
      });
      setPayAccounts(saved.accounts);
      setPayInstructions(saved.instructions || '');
      setHasSavedPayConfig(true);
      onPaymentConfigUpdated?.(saved);
      setPayConfigMsg({
        type: 'ok',
        text: L(
          'পেমেন্ট অ্যাকাউন্ট সেভ হয়েছে! এখন গ্রাহকরা তাদের পেমেন্ট স্ক্রিনে এই নম্বরগুলো দেখতে পাবেন।',
          'Payment accounts saved! Customers will now see these accounts on their payment screens.',
          'भुगतान खाते सेव हो गए! अब ग्राहक अपनी भुगतान स्क्रीन पर ये नंबर देख पाएंगे।',
          'ادائیگی کے اکاؤنٹس محفوظ ہو گئے! اب صارفین اپنی ادائیگی اسکرین پر یہ نمبر دیکھ سکیں گے۔'
        ),
      });
    } catch (err) {
      setPayConfigMsg({
        type: 'err',
        text: formatUserError(
          err,
          lang,
          L('সেভ করা যায়নি।', 'Failed to save payment accounts.', 'सेव नहीं हो सका।', 'محفوظ نہیں ہو سکا۔')
        ),
      });
    } finally {
      setSavingPayConfig(false);
    }
  };

  const previewPaymentConfig: PlatformPaymentConfig = {
    accounts: payAccounts,
    instructions: payInstructions.trim() || undefined,
    updatedBy: uid,
  };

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
    {
      id: 'payments',
      label: L('পেমেন্ট অ্যাকাউন্ট', 'Payment Accounts', 'भुगतान खाते', 'ادائیگی اکاؤنٹس'),
      icon: Wallet,
      count: enabledPayAccountsCount,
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
          <div className="text-[11px] font-mono text-slate-500 dark:text-slate-400 mt-0.5">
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
            <span className="text-slate-500 dark:text-slate-400">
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
            {((sum.isActive && sum.daysLeft <= 7) || sum.reason === 'expired') &&
              buildRenewalWhatsAppHref(shop, sum.daysLeft, sum.reason === 'expired') && (
                <a
                  href={buildRenewalWhatsAppHref(shop, sum.daysLeft, sum.reason === 'expired')}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1 px-2.5 py-1.5 bg-emerald-50 dark:bg-emerald-950/40 text-emerald-700 dark:text-emerald-300 border border-emerald-200 dark:border-emerald-800 rounded-lg text-[11px] font-semibold hover:bg-emerald-100 whitespace-nowrap"
                  title="Send WhatsApp Renewal Reminder"
                >
                  <MessageCircle className="w-3.5 h-3.5" />
                  Remind
                </a>
              )}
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

      {/* Live Payment TrxID Alert Banner */}
      {paymentSubmittedAlerts.length > 0 && (
        <div className="bg-amber-50 dark:bg-amber-950/35 border border-amber-300 dark:border-amber-800 rounded-xl p-4 flex flex-wrap items-center justify-between gap-3 text-xs">
          <div className="flex items-start gap-2.5">
            <BellRing className="w-5 h-5 text-amber-600 dark:text-amber-400 shrink-0 mt-0.5" />
            <div className="space-y-0.5">
              <div className="font-bold text-amber-900 dark:text-amber-200">
                {L(
                  `নতুন পেমেন্ট অ্যালার্ট! ${paymentSubmittedAlerts.length} টি দোকান TrxID জমা দিয়েছে`,
                  `New Payment Alert! ${paymentSubmittedAlerts.length} shop(s) submitted a TrxID`,
                  `नया भुगतान अलर्ट! ${paymentSubmittedAlerts.length} दुकानों ने TrxID भेजा है`,
                  `نئی ادائیگی الرٹ! ${paymentSubmittedAlerts.length} دکانوں نے TrxID جمع کرایا ہے`
                )}
              </div>
              <div className="text-amber-800/90 dark:text-amber-300/90 font-mono">
                {paymentSubmittedAlerts
                  .slice(0, 3)
                  .map((s) => `${s.shopName} (${s.paymentMethod || 'Pay'}: ${s.paymentTrxId})`)
                  .join(' · ')}
              </div>
            </div>
          </div>
          <button
            type="button"
            onClick={() => {
              setStatusFilter('payment_submitted');
              setActiveTab('shops');
            }}
            className="px-3.5 py-2 rounded-lg bg-amber-600 hover:bg-amber-700 text-white font-semibold whitespace-nowrap"
          >
            {L('এখনই যাচাই করুন', 'Review & Approve', 'समीक्षा करें', 'ابھی تصدیق کریں')}
          </button>
        </div>
      )}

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

            {/* Expiring Soon Auto-Renewal Reminder Queue (<=7d / <=3d) */}
            <div className="border-t border-slate-200 dark:border-slate-800">
              <div className="px-5 py-3.5 flex items-center justify-between gap-3 bg-slate-50/70 dark:bg-slate-950/50 border-b border-slate-200 dark:border-slate-800">
                <div className="flex items-center gap-2 font-semibold text-sm text-slate-900 dark:text-white">
                  <BellRing className="w-4 h-4 text-red-600" />
                  <span>
                    {L(
                      `মেয়াদ শেষ হচ্ছে — ৭ দিনের রিমাইন্ডার (${expiringSoonShops.length})`,
                      `Expiring Soon — 7d / 3d Renewal Queue (${expiringSoonShops.length})`,
                      `शीघ्र समाप्ति — 7 दिन रिमाइंडर (${expiringSoonShops.length})`,
                      `جلد ختم ہونے والے — 7 دن ریمائنڈر (${expiringSoonShops.length})`
                    )}
                  </span>
                </div>
                {expiringSoonShops.length > 0 && (
                  <button
                    type="button"
                    onClick={() => {
                      setStatusFilter('expiring_7d');
                      setActiveTab('shops');
                    }}
                    className="text-xs font-semibold text-blue-600 dark:text-blue-400 hover:underline whitespace-nowrap"
                  >
                    {L('সবগুলো দেখুন', 'View all', 'सभी देखें', 'سب دیکھیں')}
                  </button>
                )}
              </div>
              <div className="divide-y divide-slate-100 dark:divide-slate-800">
                {expiringSoonShops.slice(0, 6).map(({ shop, sum }) => {
                  const waHref = buildRenewalWhatsAppHref(shop, sum.daysLeft, false);
                  const urgent = sum.daysLeft <= 3;
                  return (
                    <div
                      key={`exp_${shop.shopId}`}
                      className="px-5 py-3 flex flex-wrap items-center justify-between gap-3 text-xs"
                    >
                      <div className="min-w-0">
                        <div className="font-semibold text-slate-900 dark:text-white flex items-center gap-2">
                          <span>{shop.shopName}</span>
                          <span
                            className={`px-1.5 py-0.5 rounded font-mono text-[10px] font-bold ${
                              urgent
                                ? 'bg-red-100 text-red-700 dark:bg-red-950/60 dark:text-red-300'
                                : 'bg-amber-100 text-amber-700 dark:bg-amber-950/60 dark:text-amber-300'
                            }`}
                          >
                            {sum.daysLeft}d left
                          </span>
                        </div>
                        <div className="text-[11px] text-slate-500 mt-0.5">
                          {shop.ownerName} · {shop.phone} · Expires {formatDateOnly(shop.expiresAt)}
                        </div>
                      </div>
                      {waHref && (
                        <a
                          href={waHref}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white font-semibold whitespace-nowrap"
                        >
                          <MessageCircle className="w-3.5 h-3.5" />
                          {L('WhatsApp রিমাইন্ডার', 'Send Reminder', 'रिमाइंडर भेजें', 'ریمائنڈر بھیجیں')}
                        </a>
                      )}
                    </div>
                  );
                })}
                {expiringSoonShops.length === 0 && (
                  <div className="px-5 py-6 text-center text-xs text-slate-500">
                    {L(
                      'আগামী ৭ দিনের মধ্যে কোনো দোকানের মেয়াদ শেষ হচ্ছে না।',
                      'No subscriber shops expiring in the next 7 days.',
                      'अगले 7 दिनों में किसी दुकान की समय सीमा समाप्त नहीं हो रही।',
                      'اگلے 7 دنوں میں کسی دکان کی مدت ختم نہیں ہو رہی۔'
                    )}
                  </div>
                )}
              </div>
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
                <option value="expiring_7d">Expiring Soon (≤ 7d)</option>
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
                <p className="mt-1 text-[10px] text-slate-500 dark:text-slate-400 leading-snug">
                  {L('গ্রাহকের কেনা প্যাকেজ বাছুন।', 'Select purchased plan.')}
                </p>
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
                <p className="mt-1 text-[10px] text-slate-500 dark:text-slate-400 leading-snug">
                  {L('মাসিক নাকি বার্ষিক মেয়াদ।', 'Monthly or yearly cycle.')}
                </p>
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
                <p className="mt-1 text-[10px] text-slate-500 dark:text-slate-400 leading-snug">
                  {L('কী-টি কত দিন সচল থাকবে।', 'License validity in days.')}
                </p>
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
                <p className="mt-1 text-[10px] text-slate-500 dark:text-slate-400 leading-snug">
                  {L('নেওয়া টাকার পরিমাণ (ট্রায়াল হলে 0)।', 'Fee charged (0 for trial).')}
                </p>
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
                <p className="mt-1 text-[10px] text-slate-500 dark:text-slate-400 leading-snug">
                  {L('ঐচ্ছিক: যে দোকানের জন্য বানাচ্ছেন তার নাম।', 'Optional reference shop name.')}
                </p>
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
                              <span className="text-[11px] text-slate-500 dark:text-slate-400">Settled</span>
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

      {/* TAB 5: PAYMENT ACCOUNTS */}
      {activeTab === 'payments' && (
        <div className="grid grid-cols-1 xl:grid-cols-12 gap-5 items-start">
          <form
            onSubmit={handleSavePaymentConfig}
            className="xl:col-span-7 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5 space-y-4"
          >
            <div className="flex flex-wrap items-start justify-between gap-3 pb-3 border-b border-slate-200 dark:border-slate-800">
              <div>
                <h3 className="text-sm font-bold text-slate-900 dark:text-white flex items-center gap-2">
                  <Wallet className="w-4 h-4 text-emerald-600" />
                  <span>
                    {L(
                      'প্ল্যাটফর্ম পেমেন্ট অ্যাকাউন্ট সেটআপ',
                      'Platform Payment Accounts Setup',
                      'प्लेटफ़ॉर्म भुगतान खाते सेटअप',
                      'پلیٹ فارم ادائیگی اکاؤنٹس سیٹ اپ'
                    )}
                  </span>
                </h3>
                <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
                  {L(
                    'এখানে যে bKash / Nagad / Rocket / Bank নম্বরগুলো সেট করবেন, গ্রাহকরা প্ল্যান কেনার সময় সেগুলো দেখে টাকা পাঠিয়ে TrxID জমা দিতে পারবেন।',
                    'Customers see these active accounts when paying for a plan and submit their TrxID for your approval.',
                    'ग्राहक प्लान खरीदते समय इन सक्रिय खातों को देखेंगे और भुगतान कर TrxID जमा करेंगे।',
                    'صارفین پلان خریدتے وقت یہ فعال اکاؤنٹس دیکھیں گے اور ادائیگی کر کے TrxID جمع کریں گے۔'
                  )}
                </p>
              </div>
              <button
                type="button"
                onClick={() => handleAddPayAccount()}
                disabled={payAccounts.length >= 15}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold rounded-lg bg-slate-900 dark:bg-emerald-600 text-white hover:opacity-90 disabled:opacity-50 whitespace-nowrap"
              >
                <Plus className="w-3.5 h-3.5" />
                <span>{L('অ্যাকাউন্ট যোগ করুন', 'Add Account', 'खाता जोड़ें', 'اکاؤنٹ شامل کریں')}</span>
              </button>
            </div>

            {!hasSavedPayConfig && payAccounts.length === 0 && (
              <div className="p-3 rounded-lg bg-amber-50 dark:bg-amber-950/30 border border-amber-200 dark:border-amber-900 text-xs text-amber-800 dark:text-amber-200 flex flex-wrap items-center justify-between gap-2">
                <span>
                  {L(
                    `এখনো আলাদা অ্যাকাউন্ট সেভ করা হয়নি — গ্রাহকদের কাছে ডিফল্ট নম্বর (${SUPPORT_PHONE_RAW}) দেখানো হচ্ছে।`,
                    `No custom accounts saved yet — customers currently see default number (${SUPPORT_PHONE_RAW}).`,
                    `अभी कोई कस्टम खाता सेव नहीं है — ग्राहकों को डिफ़ॉल्ट नंबर (${SUPPORT_PHONE_RAW}) दिख रहा है।`,
                    `ابھی تک کوئی کسٹم اکاؤنٹ محفوظ نہیں — صارفین کو ڈیفالٹ نمبر (${SUPPORT_PHONE_RAW}) نظر آ رہا ہے۔`
                  )}
                </span>
                <button
                  type="button"
                  onClick={() => {
                    handleAddPayAccount({
                      provider: 'bKash',
                      accountType: 'Personal',
                      accountNumber: SUPPORT_PHONE_RAW,
                      note: 'Send Money',
                    });
                    handleAddPayAccount({
                      provider: 'Nagad',
                      accountType: 'Personal',
                      accountNumber: SUPPORT_PHONE_RAW,
                      note: 'Send Money',
                    });
                  }}
                  className="px-2.5 py-1 rounded-md bg-white dark:bg-slate-900 border border-amber-300 dark:border-amber-700 font-semibold text-amber-800 dark:text-amber-200 whitespace-nowrap"
                >
                  {L('ডিফল্ট bKash/Nagad বসান', 'Quick Add bKash & Nagad', 'त्वरित bKash/Nagad जोड़ें', 'فوری bKash/Nagad شامل کریں')}
                </button>
              </div>
            )}

            <div className="space-y-3">
              {payAccounts.map((acc, index) => (
                <div
                  key={acc.id}
                  className={`p-3.5 rounded-xl border space-y-2.5 ${
                    acc.enabled
                      ? 'bg-slate-50/70 dark:bg-slate-950/60 border-slate-200 dark:border-slate-800'
                      : 'bg-slate-100/60 dark:bg-slate-950/30 border-slate-200/70 dark:border-slate-800/70 opacity-70'
                  }`}
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="text-[11px] font-semibold text-slate-500">
                      #{index + 1} · {acc.provider} ({acc.accountType})
                    </span>
                    <div className="flex items-center gap-3">
                      <label className="inline-flex items-center gap-1.5 text-xs font-medium text-slate-700 dark:text-slate-300 cursor-pointer">
                        <input
                          type="checkbox"
                          checked={acc.enabled}
                          onChange={(e) =>
                            handleUpdatePayAccount(acc.id, { enabled: e.target.checked })
                          }
                          className="rounded border-slate-300 text-emerald-600 focus:ring-emerald-500"
                        />
                        <span>{acc.enabled ? L('সক্রিয়', 'Active', 'सक्रिय', 'فعال') : L('বন্ধ', 'Hidden', 'छिपा', 'چھپا')}</span>
                      </label>
                      <button
                        type="button"
                        onClick={() => handleRemovePayAccount(acc.id)}
                        className="p-1.5 rounded-lg text-red-600 hover:bg-red-50 dark:hover:bg-red-950/40"
                        title={L('মুছে ফেলুন', 'Remove', 'हटाएं', 'ہٹائیں')}
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 text-xs">
                    <div>
                      <label className="block text-[11px] text-slate-500 mb-1">
                        {L('মাধ্যম (Provider)', 'Provider', 'माध्यम', 'ذریعہ')}
                      </label>
                      <select
                        value={
                          (PAYMENT_PROVIDERS as readonly string[]).includes(acc.provider)
                            ? acc.provider
                            : 'bKash'
                        }
                        onChange={(e) =>
                          handleUpdatePayAccount(acc.id, { provider: e.target.value })
                        }
                        className="w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900"
                      >
                        {PAYMENT_PROVIDERS.map((p) => (
                          <option key={p} value={p}>
                            {p}
                          </option>
                        ))}
                      </select>
                    </div>

                    <div>
                      <label className="block text-[11px] text-slate-500 mb-1">
                        {L('অ্যাকাউন্টের ধরন', 'Account Type', 'खाता प्रकार', 'اکاؤنٹ کی قسم')}
                      </label>
                      <select
                        value={acc.accountType}
                        onChange={(e) =>
                          handleUpdatePayAccount(acc.id, {
                            accountType: e.target.value as PlatformPaymentAccountType,
                          })
                        }
                        className="w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900"
                      >
                        {PAYMENT_ACCOUNT_TYPES.map((t) => (
                          <option key={t} value={t}>
                            {t}
                          </option>
                        ))}
                      </select>
                    </div>

                    <div className="sm:col-span-2">
                      <label className="block text-[11px] text-slate-500 mb-1">
                        {L('নম্বর / অ্যাকাউন্ট নম্বর / UPI ID *', 'Number / Account No / UPI ID *', 'नंबर / खाता संख्या / UPI ID *', 'نمبر / اکاؤنٹ نمبر / UPI ID *')}
                      </label>
                      <input
                        required
                        value={acc.accountNumber}
                        onChange={(e) =>
                          handleUpdatePayAccount(acc.id, { accountNumber: e.target.value })
                        }
                        placeholder="017XXXXXXXX / A/C 1234567890 / id@upi"
                        className="w-full px-3 py-2 font-mono rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900"
                      />
                      <p className="mt-1 text-[10px] text-slate-500 dark:text-slate-400 leading-snug">
                        {L('আবশ্যক: গ্রাহকরা এই নম্বরে পেমেন্ট পাঠাবে।', 'Required: number shown to paying customers.')}
                      </p>
                    </div>

                    <div>
                      <label className="block text-[11px] text-slate-500 mb-1">
                        {L('অ্যাকাউন্টের নাম / ব্যাংক (ঐচ্ছিক)', 'Account Name / Bank (Optional)', 'खाता नाम / बैंक (वैकल्पिक)', 'اکاؤنٹ کا نام / بینک (اختیاری)')}
                      </label>
                      <input
                        value={acc.accountName || ''}
                        onChange={(e) =>
                          handleUpdatePayAccount(acc.id, { accountName: e.target.value })
                        }
                        placeholder="e.g. RaheeliTbd / DBBL"
                        className="w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900"
                      />
                      <p className="mt-1 text-[10px] text-slate-500 dark:text-slate-400 leading-snug">
                        {L('ঐচ্ছিক: অ্যাকাউন্টধারী বা ব্যাংকের নাম।', 'Optional holder or bank name.')}
                      </p>
                    </div>

                    <div>
                      <label className="block text-[11px] text-slate-500 mb-1">
                        {L('নোট (ঐচ্ছিক)', 'Short Note (Optional)', 'नोट (वैकल्पिक)', 'نوٹ (اختیاری)')}
                      </label>
                      <input
                        value={acc.note || ''}
                        onChange={(e) => handleUpdatePayAccount(acc.id, { note: e.target.value })}
                        placeholder="e.g. Send Money only"
                        className="w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900"
                      />
                      <p className="mt-1 text-[10px] text-slate-500 dark:text-slate-400 leading-snug">
                        {L('ঐচ্ছিক: যেমন শুধু Send Money করবেন।', 'Optional payment tip.')}
                      </p>
                    </div>
                  </div>
                </div>
              ))}
            </div>

            <div className="space-y-1.5 text-xs">
              <label className="block font-medium text-slate-700 dark:text-slate-300">
                {L(
                  'গ্রাহকের জন্য পেমেন্ট নির্দেশনা (ঐচ্ছিক)',
                  'Customer Payment Instructions (Optional)',
                  'ग्राहकों के लिए भुगतान निर्देश (वैकल्पिक)',
                  'صارفین کے لیے ادائیگی کی ہدایات (اختیاری)'
                )}
              </label>
              <textarea
                rows={2}
                maxLength={400}
                value={payInstructions}
                onChange={(e) => {
                  setPayConfigMsg(null);
                  setPayInstructions(e.target.value);
                }}
                placeholder={L(
                  'যেমন: Send Money করার সময় Reference-এ আপনার দোকানের নাম লিখুন এবং নিচে TrxID জমা দিন।',
                  'e.g. Write your shop name in the reference and submit the TrxID below.',
                  'उदा.: रेफरेंस में अपनी दुकान का नाम लिखें और नीचे TrxID जमा करें।',
                  'مثلاً: ریفرنس میں اپنی دکان کا نام لکھیں اور نیچے TrxID جمع کریں۔'
                )}
                className="w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900"
              />
            </div>

            {payConfigMsg && (
              <div
                className={`p-3 rounded-lg border text-xs ${
                  payConfigMsg.type === 'ok'
                    ? 'bg-emerald-50 dark:bg-emerald-950/30 border-emerald-200 dark:border-emerald-900 text-emerald-800 dark:text-emerald-200'
                    : 'bg-red-50 dark:bg-red-950/30 border-red-200 dark:border-red-900 text-red-800 dark:text-red-200'
                }`}
              >
                {payConfigMsg.text}
              </div>
            )}

            <div className="flex flex-wrap items-center justify-end gap-2 pt-2">
              <button
                type="submit"
                disabled={savingPayConfig}
                className="inline-flex items-center gap-2 px-5 py-2.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold disabled:opacity-60"
              >
                <Save className="w-4 h-4" />
                <span>
                  {savingPayConfig
                    ? L('সেভ হচ্ছে...', 'Saving...', 'सेव हो रहा है...', 'محفوظ ہو رہا ہے...')
                    : L('পেমেন্ট অ্যাকাউন্ট সেভ করুন', 'Save Payment Accounts', 'भुगतान खाते सेव करें', 'ادائیگی اکاؤنٹس محفوظ کریں')}
                </span>
              </button>
            </div>
          </form>

          {/* Live Customer Preview */}
          <div className="xl:col-span-5 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5 space-y-3">
            <h4 className="text-sm font-bold text-slate-900 dark:text-white">
              {L(
                'গ্রাহকের স্ক্রিনে যেমন দেখাবে (Preview)',
                'Customer Screen Preview',
                'ग्राहक स्क्रीन पूर्वावलोकन',
                'صارف اسکرین کا پیش نظارہ'
              )}
            </h4>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              {L(
                'পেমেন্ট গেট ও সেটিংস → সাবস্ক্রিপশন পেজে ঠিক এভাবে দেখাবে।',
                'Shown identically inside the activation gate and Settings → Subscription.',
                'एक्टिवेशन गेट और सेटिंग्स → सब्सक्रिप्शन में इसी तरह दिखेगा।',
                'ایکٹیویشن گیٹ اور سیٹنگز → سبسکرپشن میں بالکل اسی طرح نظر آئے گا۔'
              )}
            </p>
            <PaymentAccountsBox lang={lang} config={previewPaymentConfig} amountBdt={3000} />
          </div>
        </div>
      )}
    </div>
  );
}
