import { ArrowLeft, ArrowRight, CheckCircle2, MessageCircle, PhoneCall, Store, UserPlus } from 'lucide-react';
import { useState } from 'react';
import {
  HishabDeskLogo,
  SUPPORT_PHONE_RAW,
  SUPPORT_TEL_HREF,
  SUPPORT_WHATSAPP_HREF,
} from './HishabDeskLogo';
import { BUSINESS_PRESETS, getBusinessPreset, type BusinessType } from '../config/businessPresets';
import { DEFAULT_ORG_ID, DEFAULT_SETTINGS, registerNewShopTenant, requestStaffJoinShop, seedSampleErpData, YEARLY_SUBSCRIPTION_FEE_BDT } from '../services/erpService';
import { BANGLADESH_DISTRICTS, type LangCode, type ShopTenant, type UserProfile } from '../types';
import { formatBdt } from '../utils/format';
import { normalizeReferralCode, REFERRAL_STORAGE_KEY } from '../utils/digitalMemo';

interface ShopSetupWizardProps {
  lang: LangCode;
  uid: string;
  email: string;
  defaultOwnerName: string;
  initialError?: string;
  onShopCreated: (profile: UserProfile, shop: ShopTenant) => void;
  onStaffJoined: (profile: UserProfile) => void;
  onSignOut: () => void;
  onToggleLang: () => void;
}

export function ShopSetupWizard({
  lang,
  uid,
  email,
  defaultOwnerName,
  initialError = '',
  onShopCreated,
  onStaffJoined,
  onSignOut,
  onToggleLang,
}: ShopSetupWizardProps) {
  const [mode, setMode] = useState<'new_shop' | 'join_staff'>('new_shop');
  const [step, setStep] = useState<1 | 2 | 3>(1);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(initialError);

  // Step 1: Business Type & Store Information
  const [businessType, setBusinessType] = useState<BusinessType>('mobile_parts');
  const [shopName, setShopName] = useState('');
  const [shopNameBn, setShopNameBn] = useState('');
  const [ownerName, setOwnerName] = useState(defaultOwnerName || '');
  const [phone, setPhone] = useState('');
  const [district, setDistrict] = useState('Dhaka');
  const [address, setAddress] = useState('');
  const [referredByCode, setReferredByCode] = useState<string>(() => {
    try {
      return normalizeReferralCode(localStorage.getItem(REFERRAL_STORAGE_KEY) || '');
    } catch {
      return '';
    }
  });

  // Step 2: Memo & Currency Customization
  const [memoPrefix, setMemoPrefix] = useState('HD');
  const [defaultRmbRate, setDefaultRmbRate] = useState(17.2);
  const [tagline, setTagline] = useState(BUSINESS_PRESETS[0].taglineDefault);
  const [paymentBkashNagad, setPaymentBkashNagad] = useState('');
  const [warrantyNotice, setWarrantyNotice] = useState(
    DEFAULT_SETTINGS.warrantyNotice || BUSINESS_PRESETS[0].warrantyNoticeDefault
  );
  const [memoFooterText, setMemoFooterText] = useState('Thank you for your business!');

  const activePreset = getBusinessPreset(businessType);

  const handleSelectBusinessType = (nextType: BusinessType) => {
    const preset = getBusinessPreset(nextType);
    setBusinessType(nextType);
    setTagline(preset.taglineDefault);
    setMemoPrefix(preset.defaultSkuPrefix);
    setWarrantyNotice(preset.warrantyNoticeDefault);
  };

  // Step 3: Trial Options
  const [seedDemo, setSeedDemo] = useState(false);

  // Staff Join mode
  const [joinOrgId, setJoinOrgId] = useState<string>(DEFAULT_ORG_ID);

  const handleNextStep1 = () => {
    setError('');
    if (!shopName.trim()) {
      setError(
        lang === 'bn'
          ? 'অনুগ্রহ করে আপনার দোকানের নাম লিখুন।'
          : 'Please enter your shop / business name.'
      );
      return;
    }
    if (!ownerName.trim()) {
      setError(
        lang === 'bn' ? 'অনুগ্রহ করে মালিকের নাম লিখুন।' : 'Please enter the owner name.'
      );
      return;
    }
    if (phone.trim().length < 6) {
      setError(
        lang === 'bn'
          ? 'সঠিক মোবাইল নম্বর দিন (কমপক্ষে ৬ সংখ্যা)।'
          : 'Please enter a valid mobile number (at least 6 digits).'
      );
      return;
    }
    setStep(2);
  };

  const handleNextStep2 = () => {
    setError('');
    setStep(3);
  };

  const handleCompleteSetup = async () => {
    setBusy(true);
    setError('');
    try {
      const { profile, shop } = await registerNewShopTenant({
        uid,
        email,
        ownerName: ownerName.trim() || defaultOwnerName || 'Shop Owner',
        shopName: shopName.trim(),
        shopNameBn: shopNameBn.trim() || shopName.trim(),
        businessType,
        tagline: tagline.trim(),
        phone: phone.trim(),
        district,
        address: address.trim() || `${district}, Bangladesh`,
        defaultRmbRate,
        memoPrefix: memoPrefix.trim() || activePreset.defaultSkuPrefix || 'HD',
        paymentBkashNagad: paymentBkashNagad.trim(),
        warrantyNotice: warrantyNotice.trim(),
        memoFooterText: memoFooterText.trim(),
        referredByCode: normalizeReferralCode(referredByCode),
      });

      try {
        localStorage.removeItem(REFERRAL_STORAGE_KEY);
      } catch {
        // ignore storage errors
      }

      if (seedDemo) {
        try {
          await seedSampleErpData(shop.shopId, uid, profile.displayName);
        } catch {
          // Non-fatal: dashboard will still open smoothly
        }
      }

      onShopCreated(profile, shop);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Shop setup failed');
    } finally {
      setBusy(false);
    }
  };

  const handleJoinStaffSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!joinOrgId.trim()) return;
    setBusy(true);
    setError('');
    try {
      const newProf = await requestStaffJoinShop({
        uid,
        email,
        displayName: defaultOwnerName || 'Staff',
        orgId: joinOrgId,
      });
      onStaffJoined(newProf);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Staff request failed');
    } finally {
      setBusy(false);
    }
  };

  const stepLabels =
    lang === 'bn'
      ? ['১. দোকানের তথ্য', '২. মেমো সেটআপ', '৩. ট্রায়াল ও ড্যাশবোর্ড']
      : ['1. Store Info', '2. Memo Setup', '3. Launch Dashboard'];

  return (
    <div className="min-h-screen bg-slate-50 dark:bg-slate-950 flex items-center justify-center p-4 sm:p-6">
      <div className="max-w-xl w-full bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-6 sm:p-8 space-y-5 shadow-xs">
        {/* Header */}
        <div className="flex items-start justify-between gap-3">
          <div className="flex items-start gap-3">
            <HishabDeskLogo size="md" />
            <div>
              <div className="text-xs font-bold text-blue-600 uppercase tracking-wider">
                HishabDesk · 15-Day Free Trial
              </div>
              <h2 className="text-xl font-bold text-slate-900 dark:text-white mt-0.5">
                {lang === 'bn'
                  ? 'আপনার দোকান সেটআপ করুন'
                  : 'Set Up Your Store Workspace'}
              </h2>
              <p className="text-xs font-mono text-slate-500 mt-0.5">{email}</p>
            </div>
          </div>
          <div className="flex items-center gap-3 shrink-0 text-xs">
            <button
              type="button"
              onClick={onToggleLang}
              className="px-2 py-1 border border-slate-200 dark:border-slate-700 rounded-md font-medium text-slate-600 dark:text-slate-300"
            >
              {lang === 'bn' ? 'EN' : 'বাংলা'}
            </button>
            <button
              type="button"
              onClick={onSignOut}
              className="text-slate-500 hover:text-slate-900 dark:hover:text-white underline"
            >
              {lang === 'bn' ? 'লগ আউট' : 'Sign Out'}
            </button>
          </div>
        </div>

        {/* Mode Switcher */}
        <div className="grid grid-cols-2 gap-1 p-1 bg-slate-100 dark:bg-slate-950 rounded-xl text-xs font-semibold">
          <button
            type="button"
            onClick={() => {
              setMode('new_shop');
              setError('');
            }}
            className={`py-2 px-3 rounded-lg transition-colors flex items-center justify-center gap-1.5 ${
              mode === 'new_shop'
                ? 'bg-white dark:bg-slate-800 text-slate-900 dark:text-white shadow-xs'
                : 'text-slate-500'
            }`}
          >
            <Store className="w-3.5 h-3.5" />
            <span>
              {lang === 'bn' ? 'নতুন দোকান (১৫ দিন ফ্রি)' : 'New Store (15-Day Free)'}
            </span>
          </button>
          <button
            type="button"
            onClick={() => {
              setMode('join_staff');
              setError('');
            }}
            className={`py-2 px-3 rounded-lg transition-colors flex items-center justify-center gap-1.5 ${
              mode === 'join_staff'
                ? 'bg-white dark:bg-slate-800 text-slate-900 dark:text-white shadow-xs'
                : 'text-slate-500'
            }`}
          >
            <UserPlus className="w-3.5 h-3.5" />
            <span>
              {lang === 'bn' ? 'বিদ্যমান দোকানের স্টাফ' : 'Join as Store Staff'}
            </span>
          </button>
        </div>

        {error && (
          <div className="p-3 rounded-lg bg-red-50 dark:bg-red-950/40 border border-red-200 dark:border-red-900 text-xs text-red-700 dark:text-red-300 break-words">
            {error}
          </div>
        )}

        {mode === 'new_shop' ? (
          <div className="space-y-5">
            {/* Step Progress Indicator */}
            <div className="grid grid-cols-3 gap-2">
              {stepLabels.map((label, idx) => {
                const sNum = (idx + 1) as 1 | 2 | 3;
                const isDone = step > sNum;
                const isCurrent = step === sNum;
                return (
                  <div
                    key={label}
                    className={`px-2.5 py-2 rounded-lg border text-[11px] font-semibold flex items-center gap-1.5 ${
                      isCurrent
                        ? 'border-blue-600 bg-blue-50 dark:bg-blue-950/30 text-blue-700 dark:text-blue-300'
                        : isDone
                        ? 'border-emerald-300 dark:border-emerald-800 bg-emerald-50/70 dark:bg-emerald-950/20 text-emerald-700 dark:text-emerald-300'
                        : 'border-slate-200 dark:border-slate-800 text-slate-400'
                    }`}
                  >
                    {isDone && <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />}
                    <span className="truncate">{label}</span>
                  </div>
                );
              })}
            </div>

            {/* Step 1: Store Details */}
            {step === 1 && (
              <div className="space-y-3 text-xs">
                <div className="p-3 rounded-lg bg-emerald-50 dark:bg-emerald-950/30 border border-emerald-200 dark:border-emerald-900 text-emerald-900 dark:text-emerald-200">
                  {lang === 'bn'
                    ? 'Google লগইন সম্পন্ন! আপনার ব্যবসার ধরন নির্বাচন করে ৩টি সহজ ধাপে দোকান সেটআপ করলেই ১৫ দিনের ফ্রি ট্রায়াল চালু হয়ে যাবে।'
                    : 'Choose your business type and complete 3 quick steps to unlock your 15-day full free trial immediately.'}
                </div>

                <div className="space-y-1.5">
                  <label className="block font-semibold text-slate-800 dark:text-slate-200">
                    {lang === 'bn' ? 'আপনার ব্যবসার ধরন নির্বাচন করুন *' : 'Select Your Business Type *'}
                  </label>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 max-h-48 overflow-y-auto pr-0.5">
                    {BUSINESS_PRESETS.map((preset) => {
                      const selected = businessType === preset.id;
                      return (
                        <button
                          key={preset.id}
                          type="button"
                          onClick={() => handleSelectBusinessType(preset.id)}
                          className={`text-left px-3 py-2 rounded-lg border transition-colors ${
                            selected
                              ? 'border-blue-600 bg-blue-50 dark:bg-blue-950/40 text-blue-900 dark:text-blue-200'
                              : 'border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-950 hover:border-slate-300 dark:hover:border-slate-700'
                          }`}
                        >
                          <div className="font-semibold text-[11px] flex items-center justify-between gap-2">
                            <span className="truncate">
                              {lang === 'bn' ? preset.shortBn : preset.shortEn}
                            </span>
                            {selected && <CheckCircle2 className="w-3.5 h-3.5 text-blue-600 shrink-0" />}
                          </div>
                          <div className="text-[10px] text-slate-500 dark:text-slate-400 truncate mt-0.5">
                            {lang === 'bn' ? preset.descriptionBn : preset.descriptionEn}
                          </div>
                        </button>
                      );
                    })}
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label className="block font-medium mb-1">
                      {lang === 'bn' ? 'দোকানের নাম (English) *' : 'Shop Name (English) *'}
                    </label>
                    <input
                      required
                      value={shopName}
                      onChange={(e) => setShopName(e.target.value)}
                      placeholder="e.g. Dhaka Display House"
                      className="w-full px-3 py-2 border border-slate-200 dark:border-slate-700 rounded-lg bg-slate-50 dark:bg-slate-950"
                    />
                  </div>
                  <div>
                    <label className="block font-medium mb-1">
                      {lang === 'bn' ? 'দোকানের নাম (বাংলা)' : 'Shop Name (Bengali)'}
                    </label>
                    <input
                      value={shopNameBn}
                      onChange={(e) => setShopNameBn(e.target.value)}
                      placeholder="যেমন: ঢাকা ডিসপ্লে হাউজ"
                      className="w-full px-3 py-2 border border-slate-200 dark:border-slate-700 rounded-lg bg-slate-50 dark:bg-slate-950"
                    />
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label className="block font-medium mb-1">
                      {lang === 'bn' ? 'মালিকের নাম *' : 'Owner Name *'}
                    </label>
                    <input
                      required
                      value={ownerName}
                      onChange={(e) => setOwnerName(e.target.value)}
                      className="w-full px-3 py-2 border border-slate-200 dark:border-slate-700 rounded-lg bg-slate-50 dark:bg-slate-950"
                    />
                  </div>
                  <div>
                    <label className="block font-medium mb-1">
                      {lang === 'bn' ? 'মোবাইল নম্বর *' : 'Mobile Number *'}
                    </label>
                    <input
                      required
                      value={phone}
                      onChange={(e) => setPhone(e.target.value)}
                      placeholder="017XXXXXXXX"
                      className="w-full px-3 py-2 font-mono border border-slate-200 dark:border-slate-700 rounded-lg bg-slate-50 dark:bg-slate-950"
                    />
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label className="block font-medium mb-1">
                      {lang === 'bn' ? 'জেলা *' : 'District *'}
                    </label>
                    <select
                      value={district}
                      onChange={(e) => setDistrict(e.target.value)}
                      className="w-full px-3 py-2 border border-slate-200 dark:border-slate-700 rounded-lg bg-slate-50 dark:bg-slate-950"
                    >
                      {BANGLADESH_DISTRICTS.map((d) => (
                        <option key={d} value={d}>
                          {d}
                        </option>
                      ))}
                    </select>
                  </div>
                  <div>
                    <label className="block font-medium mb-1">
                      {lang === 'bn' ? 'মার্কেট / ঠিকানা' : 'Market / Road Address'}
                    </label>
                    <input
                      value={address}
                      onChange={(e) => setAddress(e.target.value)}
                      placeholder="Market / Shop No / Road"
                      className="w-full px-3 py-2 border border-slate-200 dark:border-slate-700 rounded-lg bg-slate-50 dark:bg-slate-950"
                    />
                  </div>
                </div>

                <div>
                  <label className="block font-medium mb-1">
                    {lang === 'bn'
                      ? 'রেফারেল / এজেন্ট কোড (ঐচ্ছিক)'
                      : 'Referral / Agent Code (Optional)'}
                  </label>
                  <input
                    maxLength={24}
                    value={referredByCode}
                    onChange={(e) => setReferredByCode(e.target.value.toUpperCase())}
                    placeholder="e.g. HD-4K8P2M"
                    className="w-full px-3 py-2 font-mono uppercase border border-slate-200 dark:border-slate-700 rounded-lg bg-slate-50 dark:bg-slate-950"
                  />
                </div>

                <div className="pt-2 flex justify-end">
                  <button
                    type="button"
                    onClick={handleNextStep1}
                    className="inline-flex items-center gap-2 py-2.5 px-5 bg-blue-600 hover:bg-blue-700 text-white font-semibold rounded-xl"
                  >
                    <span>{lang === 'bn' ? 'পরবর্তী ধাপ (Next)' : 'Next Step'}</span>
                    <ArrowRight className="w-4 h-4" />
                  </button>
                </div>
              </div>
            )}

            {/* Step 2: Memo & Payment Customization */}
            {step === 2 && (
              <div className="space-y-3 text-xs">
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label className="block font-medium mb-1">
                      {lang === 'bn' ? 'মেমো নম্বর প্রিফিক্স' : 'Memo Prefix'}
                    </label>
                    <input
                      maxLength={12}
                      value={memoPrefix}
                      onChange={(e) => setMemoPrefix(e.target.value.toUpperCase())}
                      placeholder="HD"
                      className="w-full px-3 py-2 font-mono uppercase border border-slate-200 dark:border-slate-700 rounded-lg bg-slate-50 dark:bg-slate-950"
                    />
                  </div>
                  <div>
                    <label className="block font-medium mb-1">
                      {lang === 'bn' ? 'ডিফল্ট চায়না RMB রেট (৳)' : 'Default China RMB Rate (৳)'}
                    </label>
                    <input
                      type="number"
                      step="0.05"
                      value={defaultRmbRate}
                      onChange={(e) => setDefaultRmbRate(Number(e.target.value) || 17.2)}
                      className="w-full px-3 py-2 font-mono border border-slate-200 dark:border-slate-700 rounded-lg bg-slate-50 dark:bg-slate-950"
                    />
                  </div>
                </div>

                <div>
                  <label className="block font-medium mb-1">
                    {lang === 'bn' ? 'দোকানের ট্যাগলাইন' : 'Store Tagline'}
                  </label>
                  <input
                    value={tagline}
                    onChange={(e) => setTagline(e.target.value)}
                    className="w-full px-3 py-2 border border-slate-200 dark:border-slate-700 rounded-lg bg-slate-50 dark:bg-slate-950"
                  />
                </div>

                <div>
                  <label className="block font-medium mb-1">
                    {lang === 'bn'
                      ? 'মেমোতে পেমেন্ট নম্বর (bKash / Nagad / Bank)'
                      : 'Payment Info on Memo (bKash / Nagad / Bank)'}
                  </label>
                  <input
                    maxLength={120}
                    value={paymentBkashNagad}
                    onChange={(e) => setPaymentBkashNagad(e.target.value)}
                    placeholder="bKash: 017XX-XXXXXX | Nagad: 017XX-XXXXXX"
                    className="w-full px-3 py-2 border border-slate-200 dark:border-slate-700 rounded-lg bg-slate-50 dark:bg-slate-950"
                  />
                </div>

                <div>
                  <label className="block font-medium mb-1">
                    {lang === 'bn' ? 'মেমো ওয়ারেন্টি নোট' : 'Memo Warranty Notice'}
                  </label>
                  <textarea
                    rows={2}
                    maxLength={400}
                    value={warrantyNotice}
                    onChange={(e) => setWarrantyNotice(e.target.value)}
                    className="w-full px-3 py-2 border border-slate-200 dark:border-slate-700 rounded-lg bg-slate-50 dark:bg-slate-950"
                  />
                </div>

                <div>
                  <label className="block font-medium mb-1">
                    {lang === 'bn' ? 'মেমোর নিচের শুভেচ্ছা বার্তা' : 'Memo Footer Greeting'}
                  </label>
                  <input
                    maxLength={250}
                    value={memoFooterText}
                    onChange={(e) => setMemoFooterText(e.target.value)}
                    className="w-full px-3 py-2 border border-slate-200 dark:border-slate-700 rounded-lg bg-slate-50 dark:bg-slate-950"
                  />
                </div>

                <div className="pt-2 flex items-center justify-between gap-3">
                  <button
                    type="button"
                    onClick={() => setStep(1)}
                    className="inline-flex items-center gap-1.5 py-2.5 px-4 border border-slate-200 dark:border-slate-700 rounded-xl font-semibold hover:bg-slate-50 dark:hover:bg-slate-800"
                  >
                    <ArrowLeft className="w-4 h-4" />
                    <span>{lang === 'bn' ? 'পেছনে' : 'Back'}</span>
                  </button>
                  <button
                    type="button"
                    onClick={handleNextStep2}
                    className="inline-flex items-center gap-2 py-2.5 px-5 bg-blue-600 hover:bg-blue-700 text-white font-semibold rounded-xl"
                  >
                    <span>{lang === 'bn' ? 'পরবর্তী ধাপ (Next)' : 'Next Step'}</span>
                    <ArrowRight className="w-4 h-4" />
                  </button>
                </div>
              </div>
            )}

            {/* Step 3: 15-Day Free Trial Confirmation & Launch */}
            {step === 3 && (
              <div className="space-y-4 text-xs">
                <div className="p-4 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 space-y-2.5">
                  <div className="flex items-center justify-between">
                    <span className="font-bold text-sm text-slate-900 dark:text-white">
                      {shopName}
                    </span>
                    <span className="px-2 py-0.5 rounded bg-emerald-100 dark:bg-emerald-950 text-emerald-700 dark:text-emerald-300 font-bold text-[11px]">
                      15-DAY FREE TRIAL ACTIVE
                    </span>
                  </div>
                  {shopNameBn && (
                    <div className="text-slate-600 dark:text-slate-400">{shopNameBn}</div>
                  )}
                  <div className="grid grid-cols-2 gap-2 pt-1 text-slate-600 dark:text-slate-400">
                    <div>
                      <span className="text-slate-400">{lang === 'bn' ? 'ব্যবসা:' : 'Business:'}</span>{' '}
                      {lang === 'bn' ? activePreset.shortBn : activePreset.shortEn}
                    </div>
                    <div>
                      <span className="text-slate-400">Owner:</span> {ownerName}
                    </div>
                    <div className="font-mono">
                      <span className="text-slate-400">Phone:</span> {phone}
                    </div>
                    <div>
                      <span className="text-slate-400">District:</span> {district}
                    </div>
                    <div className="font-mono col-span-2">
                      <span className="text-slate-400">Memo:</span> {(memoPrefix || activePreset.defaultSkuPrefix || 'HD').toUpperCase()}-1001
                    </div>
                  </div>
                </div>

                <div className="p-3.5 rounded-xl bg-blue-50 dark:bg-blue-950/30 border border-blue-200 dark:border-blue-900 text-blue-900 dark:text-blue-200 space-y-1">
                  <div className="font-semibold">
                    {lang === 'bn'
                      ? '১৫ দিনের ফ্রি ট্রায়াল প্যাকেজ সক্রিয় হচ্ছে'
                      : 'Your 15-Day Free Trial Starts Today'}
                  </div>
                  <p>
                    {lang === 'bn'
                      ? `আগামী ১৫ দিন সব ফিচার সম্পূর্ণ ফ্রি ব্যবহার করতে পারবেন। পরবর্তীতে চাইলে মাত্র ${formatBdt(
                          YEARLY_SUBSCRIPTION_FEE_BDT
                        )}/বছর দিয়ে রিনিউ করতে পারবেন।`
                      : `Enjoy all features free for 15 days. Renew anytime later for ${formatBdt(
                          YEARLY_SUBSCRIPTION_FEE_BDT
                        )}/year.`}
                  </p>
                </div>

                <label className="flex items-start gap-2.5 p-3 rounded-xl border border-slate-200 dark:border-slate-800 cursor-pointer hover:bg-slate-50 dark:hover:bg-slate-950">
                  <input
                    type="checkbox"
                    checked={seedDemo}
                    onChange={(e) => setSeedDemo(e.target.checked)}
                    className="mt-0.5 rounded"
                  />
                  <div>
                    <div className="font-semibold text-slate-900 dark:text-white">
                      {lang === 'bn'
                        ? 'নমুনা প্রোডাক্ট ও ডিলার ডাটা দিয়ে শুরু করুন (ঐচ্ছিক)'
                        : 'Load sample products & dealers to explore faster (Optional)'}
                    </div>
                    <div className="text-slate-500 mt-0.5">
                      {lang === 'bn'
                        ? 'টিন না দিলে একদম খালি নতুন দোকান দিয়ে শুরু হবে।'
                        : 'Leave unchecked to start with a clean empty inventory.'}
                    </div>
                  </div>
                </label>

                <div className="pt-2 flex items-center justify-between gap-3">
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => setStep(2)}
                    className="inline-flex items-center gap-1.5 py-2.5 px-4 border border-slate-200 dark:border-slate-700 rounded-xl font-semibold hover:bg-slate-50 dark:hover:bg-slate-800 disabled:opacity-50"
                  >
                    <ArrowLeft className="w-4 h-4" />
                    <span>{lang === 'bn' ? 'পেছনে' : 'Back'}</span>
                  </button>
                  <button
                    type="button"
                    disabled={busy}
                    onClick={handleCompleteSetup}
                    className="inline-flex items-center gap-2 py-2.5 px-5 bg-emerald-600 hover:bg-emerald-700 text-white font-semibold rounded-xl disabled:opacity-50"
                  >
                    <CheckCircle2 className="w-4 h-4" />
                    <span>
                      {busy
                        ? lang === 'bn'
                          ? 'সেটআপ হচ্ছে...'
                          : 'Launching...'
                        : lang === 'bn'
                        ? 'সেটআপ সম্পন্ন করে ড্যাশবোর্ডে যান'
                        : 'Complete Setup & Go to Dashboard'}
                    </span>
                  </button>
                </div>
              </div>
            )}
          </div>
        ) : (
          <form onSubmit={handleJoinStaffSubmit} className="space-y-3 text-xs">
            <p className="text-slate-600 dark:text-slate-400">
              {lang === 'bn'
                ? 'আপনার দোকানের মালিকের কাছ থেকে Shop ID নিয়ে এখানে দিন অথবা অ্যাডমিনকে আপনার Gmail প্রি-অ্যাপ্রুভ করতে বলুন।'
                : 'Enter the Shop ID provided by your shop owner to request counter access.'}
            </p>
            <div>
              <label className="block font-medium mb-1">Shop ID (orgId) *</label>
              <input
                required
                value={joinOrgId}
                onChange={(e) => setJoinOrgId(e.target.value)}
                className="w-full px-3 py-2 font-mono border border-slate-200 dark:border-slate-700 rounded-lg bg-slate-50 dark:bg-slate-950"
              />
            </div>
            <button
              type="submit"
              disabled={busy}
              className="w-full py-2.5 px-4 bg-slate-900 dark:bg-blue-600 text-white font-semibold rounded-xl disabled:opacity-50"
            >
              {busy
                ? lang === 'bn'
                  ? 'অপেক্ষা করুন...'
                  : 'Submitting...'
                : lang === 'bn'
                ? 'স্টাফ অনুমোদনের রিকোয়েস্ট পাঠান'
                : 'Request Staff Access'}
            </button>
          </form>
        )}

        {/* Help Desk & Copyright Footer */}
        <div className="pt-3 border-t border-slate-100 dark:border-slate-800 space-y-2 text-[11px] text-slate-500">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span>
              {lang === 'bn' ? 'হেল্প ডেস্ক:' : 'Help Desk:'}{' '}
              <strong className="font-mono text-slate-800 dark:text-slate-200">{SUPPORT_PHONE_RAW}</strong>
            </span>
            <div className="flex items-center gap-3">
              <a
                href={SUPPORT_TEL_HREF}
                className="inline-flex items-center gap-1 text-blue-600 hover:underline font-medium"
              >
                <PhoneCall className="w-3 h-3" />
                <span>{lang === 'bn' ? 'কল' : 'Call'}</span>
              </a>
              <a
                href={SUPPORT_WHATSAPP_HREF}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-1 text-emerald-600 hover:underline font-medium"
              >
                <MessageCircle className="w-3 h-3" />
                <span>WhatsApp</span>
              </a>
            </div>
          </div>
          <div className="text-center text-slate-400">
            © {new Date().getFullYear()} Al Amin Hardware Academy · Software by{' '}
            <span className="font-semibold text-slate-600 dark:text-slate-300">RahelITbd</span>
          </div>
        </div>
      </div>
    </div>
  );
}
