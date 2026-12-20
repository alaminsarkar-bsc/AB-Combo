import {
  Ban,
  Building2,
  CalendarPlus,
  Check,
  CheckCircle2,
  Copy,
  Gift,
  KeyRound,
  MessageCircle,
  Plus,
  RefreshCw,
  Search,
} from 'lucide-react';
import { useCallback, useEffect, useMemo, useState } from 'react';
import { HishabDeskLogo, SUPPORT_PHONE_RAW } from '../components/HishabDeskLogo';
import { BUSINESS_PRESETS, getBusinessPreset, getPresetShort } from '../config/businessPresets';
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
import type { LangCode, LicenseKey, ShopTenant } from '../types';
import { formatBdt, formatDateOnly, normalizePhoneForWa } from '../utils/format';

interface SuperAdminPageProps {
  lang: LangCode;
  uid: string;
}

export function SuperAdminPage({ lang, uid }: SuperAdminPageProps) {
  const L = makeL(lang);
  const [shops, setShops] = useState<ShopTenant[]>([]);
  const [keys, setKeys] = useState<LicenseKey[]>([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState<
    'all' | 'payment_submitted' | 'pending' | 'active' | 'expired' | 'suspended'
  >('all');
  const [businessFilter, setBusinessFilter] = useState<string>('all');

  // Generate License Key Form
  const [plan, setPlan] = useState<'yearly_pro' | 'trial'>('yearly_pro');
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

  const activeSubscribers = subscriberShops.filter((s) => getShopStatusSummary(s).isActive).length;
  const pendingApprovals = subscriberShops.filter((s) => {
    const sum = getShopStatusSummary(s);
    return sum.reason === 'pending' || (Boolean(s.paymentTrxId) && (s.plan === 'trial' || !sum.isActive));
  }).length;
  const unusedKeys = keys.filter((k) => k.status === 'unused').length;
  const licenseRevenue = keys
    .filter((k) => k.status === 'used')
    .reduce((sum, k) => sum + k.priceBdt, 0);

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

  const handleApproveAndIssueKey = async (shop: ShopTenant, days: number) => {
    setActionBusyId(shop.shopId);
    try {
      const keyCode = await adminApprovePaymentAndIssueKey({
        shop,
        adminUid: uid,
        durationDays: days,
        plan: days >= 360 ? 'yearly_pro' : 'trial',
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

  const formatWaNumber = (rawPhone: string) => normalizePhoneForWa(rawPhone);

  return (
    <div className="space-y-6">
      {/* Header Banner */}
      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5 flex flex-wrap items-center justify-between gap-4">
        <div className="flex items-start gap-3">
          <HishabDeskLogo size="md" />
          <div className="space-y-1">
            <div className="text-blue-600 font-bold text-xs">
              HISHABDESK — COMMERCIAL SAAS CONSOLE · RahelITbd · Support: {SUPPORT_PHONE_RAW}
            </div>
            <h2 className="text-lg font-bold text-slate-900 dark:text-white">
              {L(
                'সাবস্ক্রাইবার দোকানদার ও অটো লাইসেন্স কী অনুমোদন',
                'Subscriber Shops & Auto-Key Payment Approval',
                'सब्सक्राइबर दुकानें और ऑटो लाइसेंस की स्वीकृति',
                'سبسکرائبر دکانیں اور آٹو لائسنس کی منظوری'
              )}
            </h2>
            <p className="text-xs text-slate-500">
              {L(
                'দোকানদারের পেমেন্ট TrxID যাচাই করে Approve চাপলেই অটো লাইসেন্স কী তৈরি হয়ে ১ বছরের জন্য দোকান চালু হয়ে যাবে।',
                'Approve payment TrxIDs in one click to auto-generate a license key and unlock the store for 365 days.',
                'भुगतान TrxID को एक क्लिक में स्वीकृत करें और 365 दिनों के लिए ऑटो लाइसेंस की बनाएं।',
                'ادائیگی TrxID کی ایک کلک میں منظوری دیں اور 365 دن کے لیے آٹو لائسنس کی جاری کریں۔'
              )}
            </p>
          </div>
        </div>

        <button
          type="button"
          onClick={loadSaaSData}
          disabled={loading}
          className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold border border-slate-200 dark:border-slate-700 rounded-lg hover:bg-slate-50 dark:hover:bg-slate-800"
        >
          <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
          Refresh SaaS Data
        </button>
      </div>

      {/* SaaS KPI Strip */}
      <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5 space-y-1">
          <div className="text-xs text-slate-500">Registered Subscriber Shops</div>
          <div className="text-2xl font-bold font-mono tabular-nums">
            {subscriberShops.length}
          </div>
          <div className="text-xs text-emerald-600 font-medium">
            {activeSubscribers} active yearly plans
          </div>
        </div>

        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5 space-y-1">
          <div className="text-xs text-slate-500">Pending Payment Approvals</div>
          <div className="text-2xl font-bold font-mono tabular-nums text-amber-600">
            {pendingApprovals}
          </div>
          <div className="text-xs text-slate-500">Awaiting 1-year activation</div>
        </div>

        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5 space-y-1">
          <div className="text-xs text-slate-500">License Key Revenue</div>
          <div className="text-2xl font-bold font-mono tabular-nums text-blue-600">
            {formatBdt(licenseRevenue)}
          </div>
          <div className="text-xs text-slate-500">From redeemed keys</div>
        </div>

        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5 space-y-1">
          <div className="text-xs text-slate-500">Unused Activation Keys</div>
          <div className="text-2xl font-bold font-mono tabular-nums">{unusedKeys}</div>
          <div className="text-xs text-slate-500">{keys.length} total generated</div>
        </div>
      </div>

      {lastApprovedBanner && (
        <div className="bg-emerald-50 dark:bg-emerald-950/30 border border-emerald-200 dark:border-emerald-800 rounded-xl p-4 flex flex-wrap items-center justify-between gap-3 text-xs">
          <div className="space-y-0.5">
            <div className="font-bold text-emerald-800 dark:text-emerald-300">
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
              className="inline-flex items-center gap-1.5 px-3 py-1.5 bg-white dark:bg-slate-900 border border-emerald-300 dark:border-emerald-700 rounded-lg font-semibold text-emerald-700 dark:text-emerald-300"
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
                className="inline-flex items-center gap-1.5 px-3 py-1.5 bg-emerald-600 hover:bg-emerald-700 text-white rounded-lg font-semibold"
              >
                <MessageCircle className="w-3.5 h-3.5" />
                <span>{L('WhatsApp-এ কী পাঠান', 'Send Key on WhatsApp', 'WhatsApp पर की भेजें', 'WhatsApp پر کی بھیجیں')}</span>
              </a>
            )}
          </div>
        </div>
      )}

      {/* Main Split: Subscriber Shops Table + License Key Generator */}
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-6 items-start">
        {/* Subscriber Shops */}
        <div className="xl:col-span-8 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden">
          <div className="p-4 border-b border-slate-200 dark:border-slate-800 flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-2 font-semibold text-sm">
              <Building2 className="w-4 h-4 text-blue-600" />
              <span>Subscriber Shops ({filteredShops.length})</span>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <div className="relative">
                <Search className="w-3.5 h-3.5 text-slate-400 absolute start-2.5 top-1/2 -translate-y-1/2" />
                <input
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                  placeholder="Shop, owner, district, TrxID..."
                  className="ps-8 pe-3 py-1.5 text-xs bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-700 rounded-lg"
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
                onChange={(e) =>
                  setStatusFilter(e.target.value as typeof statusFilter)
                }
                className="px-2.5 py-1.5 text-xs bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-700 rounded-lg"
              >
                <option value="all">All Status</option>
                <option value="payment_submitted">Payment Submitted (Review)</option>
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
                  <th className="px-4 py-3 text-right font-medium">Super Admin Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                {filteredShops.map((shop) => {
                  const sum = getShopStatusSummary(shop);
                  const busy = actionBusyId === shop.shopId;
                  return (
                    <tr key={shop.shopId} className="hover:bg-slate-50/70 dark:hover:bg-slate-800/40">
                      <td className="px-4 py-3">
                        <div className="font-semibold text-slate-900 dark:text-white">
                          {shop.shopName}
                        </div>
                        <div className="text-[11px] text-slate-500">
                          {getPresetShort(getBusinessPreset(shop.businessType), lang)} · {shop.ownerName} · {shop.district} · {shop.phone}
                        </div>
                        <div className="text-[11px] font-mono text-slate-400">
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
                            {(shop.plan === 'trial' || !sum.isActive) && (
                              <div className="text-[10px] font-semibold text-amber-600 dark:text-amber-400">
                                Payment Submitted · Ready to Approve
                              </div>
                            )}
                          </div>
                        ) : !shop.licenseKey ? (
                          <span className="text-slate-400">No TrxID submitted yet</span>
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
                              className="p-0.5 hover:text-blue-600"
                              title="Copy Key"
                            >
                              <Copy className="w-3 h-3" />
                            </button>
                          </div>
                        )}
                      </td>
                      <td className="px-4 py-3">
                        <div
                          className={`font-semibold uppercase ${
                            sum.reason === 'active'
                              ? 'text-emerald-600'
                              : sum.reason === 'pending'
                              ? 'text-amber-600'
                              : 'text-red-600'
                          }`}
                        >
                          {shop.plan === 'trial' && sum.isActive ? '15D TRIAL' : sum.reason}
                        </div>
                        <div className="text-[11px] font-mono text-slate-500">
                          {sum.isActive
                            ? `${sum.daysLeft}d left · ${formatDateOnly(shop.expiresAt)}`
                            : 'Needs activation'}
                        </div>
                      </td>
                      <td className="px-4 py-3 text-right">
                        <div className="inline-flex flex-wrap justify-end gap-1.5">
                          <button
                            type="button"
                            disabled={busy}
                            onClick={() => handleApproveAndIssueKey(shop, 365)}
                            className={`inline-flex items-center gap-1 px-2.5 py-1 text-white rounded text-[11px] font-semibold disabled:opacity-50 ${
                              shop.paymentTrxId && (shop.plan === 'trial' || !sum.isActive)
                                ? 'bg-emerald-600 hover:bg-emerald-700'
                                : 'bg-blue-600 hover:bg-blue-700'
                            }`}
                          >
                            <CalendarPlus className="w-3 h-3" />
                            {shop.paymentTrxId && (shop.plan === 'trial' || !sum.isActive)
                              ? 'Approve & Auto Key (1 Yr)'
                              : sum.isActive && shop.plan === 'yearly_pro'
                              ? '+1 Yr & Key'
                              : 'Activate 1 Yr + Key'}
                          </button>
                          <button
                            type="button"
                            disabled={busy}
                            onClick={() => handleApproveAndIssueKey(shop, 15)}
                            className="px-2 py-1 border border-slate-200 dark:border-slate-700 rounded text-[11px] hover:bg-slate-100 dark:hover:bg-slate-800 disabled:opacity-50"
                          >
                            15d Trial
                          </button>
                          {sum.reason !== 'suspended' ? (
                            <button
                              type="button"
                              disabled={busy}
                              onClick={() => handleStatusChange(shop.shopId, 'suspended')}
                              className="p-1 text-red-600 border border-red-200 dark:border-red-900 rounded hover:bg-red-50 dark:hover:bg-red-950/30"
                              title="Suspend Shop"
                            >
                              <Ban className="w-3.5 h-3.5" />
                            </button>
                          ) : (
                            <button
                              type="button"
                              disabled={busy}
                              onClick={() => handleStatusChange(shop.shopId, 'active')}
                              className="p-1 text-emerald-600 border border-emerald-200 dark:border-emerald-900 rounded"
                              title="Reactivate Shop"
                            >
                              <CheckCircle2 className="w-3.5 h-3.5" />
                            </button>
                          )}
                        </div>
                      </td>
                    </tr>
                  );
                })}
                {filteredShops.length === 0 && (
                  <tr>
                    <td colSpan={4} className="px-4 py-10 text-center text-slate-500">
                      {L(
                        'এখনো কোনো অন্য দোকানদার সাবস্ক্রাইব করেনি। নতুন Google অ্যাকাউন্ট দিয়ে সাইন ইন করলে এখানে দেখাবে।',
                        'No subscriber shops registered yet.',
                        'अभी तक कोई सब्सक्राइबर दुकान पंजीकृत नहीं हुई है।',
                        'ابھی تک کوئی سبسکرائبر دکان رجسٹر نہیں ہوئی ہے۔'
                      )}
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        </div>

        {/* Yearly License Key Generator */}
        <div className="xl:col-span-4 space-y-5">
          <form
            onSubmit={handleGenerateKey}
            className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5 space-y-3 text-xs"
          >
            <div className="flex items-center gap-2 font-semibold text-sm">
              <KeyRound className="w-4 h-4 text-blue-600" />
              <span>
                {L(
                  'ইয়ারলি লাইসেন্স কী তৈরি করুন',
                  'Generate Yearly Activation Key',
                  'वार्षिक लाइसेंस की बनाएं',
                  'سالانہ لائسنس کی بنائیں'
                )}
              </span>
            </div>

            <div className="grid grid-cols-2 gap-2.5">
              <div>
                <label className="block font-medium mb-1">Plan Type</label>
                <select
                  value={plan}
                  onChange={(e) => {
                    const p = e.target.value as 'yearly_pro' | 'trial';
                    setPlan(p);
                    if (p === 'yearly_pro') {
                      setDurationDays(365);
                      setPriceBdt(YEARLY_SUBSCRIPTION_FEE_BDT);
                    } else {
                      setDurationDays(15);
                      setPriceBdt(0);
                    }
                  }}
                  className="w-full px-2.5 py-2 border border-slate-200 dark:border-slate-700 rounded-lg bg-slate-50 dark:bg-slate-950"
                >
                  <option value="yearly_pro">Yearly Pro (365d)</option>
                  <option value="trial">Trial (15d)</option>
                </select>
              </div>
              <div>
                <label className="block font-medium mb-1">Days</label>
                <input
                  type="number"
                  min={1}
                  max={365}
                  value={durationDays}
                  onChange={(e) => setDurationDays(Number(e.target.value) || 365)}
                  className="w-full px-2.5 py-2 font-mono border border-slate-200 dark:border-slate-700 rounded-lg bg-slate-50 dark:bg-slate-950"
                />
              </div>
            </div>

            <div className="grid grid-cols-2 gap-2.5">
              <div>
                <label className="block font-medium mb-1">Fee (BDT ৳)</label>
                <input
                  type="number"
                  min={0}
                  value={priceBdt}
                  onChange={(e) => setPriceBdt(Number(e.target.value) || 0)}
                  className="w-full px-2.5 py-2 font-mono border border-slate-200 dark:border-slate-700 rounded-lg bg-slate-50 dark:bg-slate-950"
                />
              </div>
              <div>
                <label className="block font-medium mb-1">Shop / Party Note</label>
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
              className="w-full inline-flex items-center justify-center gap-1.5 py-2.5 bg-blue-600 hover:bg-blue-700 text-white font-semibold rounded-lg disabled:opacity-50"
            >
              <Plus className="w-4 h-4" />
              {creatingKey ? 'Generating...' : 'Generate & Copy Key'}
            </button>

            {copiedKey && (
              <div className="p-2.5 rounded-lg bg-emerald-50 dark:bg-emerald-950/30 border border-emerald-200 dark:border-emerald-900 font-mono text-xs text-emerald-700 dark:text-emerald-300 flex items-center justify-between">
                <span>Generated: {copiedKey}</span>
                <Check className="w-3.5 h-3.5" />
              </div>
            )}
          </form>

          {/* Issued License Keys List */}
          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden">
            <div className="px-4 py-3 border-b border-slate-200 dark:border-slate-800 font-semibold text-xs">
              Issued License Keys ({keys.length})
            </div>
            <div className="divide-y divide-slate-100 dark:divide-slate-800 max-h-96 overflow-y-auto text-xs">
              {keys.map((k) => (
                <div key={k.keyCode} className="p-3.5 flex items-center justify-between gap-2">
                  <div className="min-w-0">
                    <div className="font-mono font-bold text-slate-900 dark:text-white">
                      {k.keyCode}
                    </div>
                    <div className="text-[11px] text-slate-500">
                      {k.durationDays}d · {formatBdt(k.priceBdt)}
                      {k.issuedNote ? ` · ${k.issuedNote}` : ''}
                    </div>
                    {k.redeemedByOrgId && (
                      <div className="text-[11px] font-mono text-blue-600">
                        Used by: {k.redeemedByOrgId}
                      </div>
                    )}
                  </div>

                  <div className="flex items-center gap-1.5 shrink-0">
                    <span
                      className={`text-[11px] font-semibold uppercase ${
                        k.status === 'unused'
                          ? 'text-emerald-600'
                          : k.status === 'used'
                          ? 'text-slate-500'
                          : 'text-red-600'
                      }`}
                    >
                      {k.status}
                    </span>
                    {k.status === 'unused' && (
                      <>
                        <button
                          type="button"
                          onClick={() => {
                            navigator.clipboard?.writeText(k.keyCode);
                            setCopiedKey(k.keyCode);
                          }}
                          className="p-1 border border-slate-200 dark:border-slate-700 rounded hover:bg-slate-100 dark:hover:bg-slate-800"
                          title="Copy Key"
                        >
                          <Copy className="w-3 h-3" />
                        </button>
                        <button
                          type="button"
                          onClick={async () => {
                            await revokeLicenseKey(k.keyCode);
                            await loadSaaSData();
                          }}
                          className="p-1 text-red-600 border border-red-200 dark:border-red-900 rounded"
                          title="Revoke Key"
                        >
                          <Ban className="w-3 h-3" />
                        </button>
                      </>
                    )}
                  </div>
                </div>
              ))}
              {keys.length === 0 && (
                <div className="p-6 text-center text-slate-500">No license keys generated yet</div>
              )}
            </div>
          </div>
        </div>
      </div>

      {/* Referral & Agent Commissions Panel */}
      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden">
        <div className="p-4 border-b border-slate-200 dark:border-slate-800 flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2 font-semibold text-sm">
            <Gift className="w-4 h-4 text-emerald-600" />
            <span>
              {L(
                'রেফারেল ও এজেন্ট কমিশন হিসাব',
                'Referral & Agent Commissions',
                'रेफरल और एजेंट कमीशन',
                'ریفرل اور ایجنٹ کمیشن'
              )}
            </span>
          </div>
          <div className="text-xs font-mono tabular-nums text-slate-600 dark:text-slate-300">
            Pending Payout:{' '}
            <strong className="text-amber-600 dark:text-amber-400">
              {formatBdt(totalPendingCommission)}
            </strong>
          </div>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-xs">
            <thead className="bg-slate-50 dark:bg-slate-950/60 text-slate-500 border-b border-slate-200 dark:border-slate-800">
              <tr>
                <th className="px-4 py-2.5 text-left font-medium">Partner Shop / Owner</th>
                <th className="px-4 py-2.5 text-left font-medium">Referral Code</th>
                <th className="px-4 py-2.5 text-right font-medium">Referrals</th>
                <th className="px-4 py-2.5 text-right font-medium">Earned</th>
                <th className="px-4 py-2.5 text-right font-medium">Paid</th>
                <th className="px-4 py-2.5 text-right font-medium">Pending</th>
                <th className="px-4 py-2.5 text-right font-medium">Action</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
              {partnerShops.map((shop) => {
                const earned = shop.commissionEarnedBdt || 0;
                const paid = shop.commissionPaidBdt || 0;
                const pending = Math.max(0, earned - paid);
                const busy = actionBusyId === shop.shopId;
                return (
                  <tr key={`ref_${shop.shopId}`} className="hover:bg-slate-50/70 dark:hover:bg-slate-800/40">
                    <td className="px-4 py-2.5">
                      <div className="font-semibold text-slate-900 dark:text-white">
                        {shop.shopName}
                      </div>
                      <div className="text-[11px] text-slate-500">
                        {shop.ownerName} · {shop.phone}
                      </div>
                    </td>
                    <td className="px-4 py-2.5 font-mono font-semibold text-emerald-700 dark:text-emerald-400">
                      {shop.referralCode || '—'}
                    </td>
                    <td className="px-4 py-2.5 text-right font-mono tabular-nums">
                      {shop.referralCount || 0}
                    </td>
                    <td className="px-4 py-2.5 text-right font-mono tabular-nums font-semibold">
                      {formatBdt(earned)}
                    </td>
                    <td className="px-4 py-2.5 text-right font-mono tabular-nums text-slate-600 dark:text-slate-400">
                      {formatBdt(paid)}
                    </td>
                    <td
                      className={`px-4 py-2.5 text-right font-mono tabular-nums font-bold ${
                        pending > 0 ? 'text-amber-600 dark:text-amber-400' : 'text-emerald-600'
                      }`}
                    >
                      {formatBdt(pending)}
                    </td>
                    <td className="px-4 py-2.5 text-right">
                      <div className="inline-flex items-center gap-1.5">
                        {!shop.referralCode && (
                          <button
                            type="button"
                            disabled={busy}
                            onClick={() => handleGenerateRefCode(shop.shopId)}
                            className="px-2.5 py-1 border border-slate-200 dark:border-slate-700 rounded text-[11px] font-medium hover:bg-slate-100 dark:hover:bg-slate-800 disabled:opacity-50"
                          >
                            Generate Code
                          </button>
                        )}
                        {pending > 0 ? (
                          <button
                            type="button"
                            disabled={busy}
                            onClick={() => handleMarkCommissionPaid(shop)}
                            className="px-2.5 py-1 bg-emerald-600 hover:bg-emerald-700 text-white rounded text-[11px] font-semibold disabled:opacity-50"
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
                  <td colSpan={7} className="px-4 py-8 text-center text-slate-500">
                    No partner referral codes or commissions yet.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
