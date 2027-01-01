import { ArrowLeft, ArrowRight, CheckCircle2, Globe2, MessageCircle, PhoneCall, Store, UserPlus } from 'lucide-react';
import { useState } from 'react';
import {
  HishabDeskLogo,
  SUPPORT_PHONE_RAW,
  SUPPORT_TEL_HREF,
  SUPPORT_WHATSAPP_HREF,
} from './HishabDeskLogo';
import {
  BUSINESS_PRESETS,
  getBusinessPreset,
  getPresetDescription,
  getPresetShort,
  type BusinessType,
} from '../config/businessPresets';
import {
  COUNTRY_PRESETS,
  getCountryLabel,
  getCountryPreset,
  getDefaultExchangeRate,
  getImportOrigin,
  getOriginLabel,
  IMPORT_ORIGINS,
} from '../config/countries';
import { LANG_OPTIONS, makeL } from '../i18n';
import {
  DEFAULT_ORG_ID,
  DEFAULT_SETTINGS,
  registerNewShopTenant,
  requestStaffJoinShop,
  seedSampleErpData,
  YEARLY_SUBSCRIPTION_FEE_BDT,
} from '../services/erpService';
import type { CountryCode, ImportOriginCode, LangCode, ShopTenant, UserProfile } from '../types';
import { formatBdt, setActiveStoreLocale } from '../utils/format';
import { formatUserError } from '../utils/friendlyError';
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
  onChangeLang: (lang: LangCode) => void;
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
  onChangeLang,
}: ShopSetupWizardProps) {
  const L = makeL(lang);
  const [mode, setMode] = useState<'new_shop' | 'join_staff'>('new_shop');
  const [step, setStep] = useState<1 | 2 | 3>(1);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(initialError);

  // Country & Import Origin defaults
  const initialCountry: CountryCode = lang === 'hi' ? 'IN' : lang === 'ur' ? 'PK' : 'BD';
  const [countryCode, setCountryCode] = useState<CountryCode>(initialCountry);
  const activeCountry = getCountryPreset(countryCode);

  const [defaultImportCountry, setDefaultImportCountry] = useState<ImportOriginCode>('CN');
  const activeOrigin = getImportOrigin(defaultImportCountry);

  // Step 1: Business Type & Store Information
  const [businessType, setBusinessType] = useState<BusinessType>('mobile_parts');
  const [shopName, setShopName] = useState('');
  const [shopNameBn, setShopNameBn] = useState('');
  const [ownerName, setOwnerName] = useState(defaultOwnerName || '');
  const [phone, setPhone] = useState('');
  const [district, setDistrict] = useState(activeCountry.regions[0] || 'Dhaka');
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
  const [defaultRmbRate, setDefaultRmbRate] = useState<number>(() =>
    getDefaultExchangeRate(activeOrigin.currencyCode, activeCountry.currencyCode)
  );
  const [tagline, setTagline] = useState(BUSINESS_PRESETS[0].taglineDefault);
  const [paymentBkashNagad, setPaymentBkashNagad] = useState('');
  const [warrantyNotice, setWarrantyNotice] = useState(
    lang === 'bn'
      ? DEFAULT_SETTINGS.warrantyNotice || BUSINESS_PRESETS[0].warrantyNoticeDefault
      : BUSINESS_PRESETS[0].warrantyNoticeDefault
  );
  const [memoFooterText, setMemoFooterText] = useState('Thank you for your business!');

  const activePreset = getBusinessPreset(businessType);

  const handleSelectCountry = (nextCountry: CountryCode) => {
    const preset = getCountryPreset(nextCountry);
    setCountryCode(nextCountry);
    setDistrict(preset.regions[0] || '');
    setDefaultRmbRate(getDefaultExchangeRate(activeOrigin.currencyCode, preset.currencyCode));
    setActiveStoreLocale({
      countryCode: preset.code,
      currencyCode: preset.currencyCode,
      currencySymbol: preset.currencySymbol,
      currencyWord: preset.currencyWord,
      numberLocale: preset.numberLocale,
      phoneDialCode: preset.phoneDialCode,
    });
  };

  const handleSelectImportOrigin = (nextOrigin: ImportOriginCode) => {
    const origin = getImportOrigin(nextOrigin);
    setDefaultImportCountry(nextOrigin);
    setDefaultRmbRate(getDefaultExchangeRate(origin.currencyCode, activeCountry.currencyCode));
  };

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
        L(
          'অনুগ্রহ করে আপনার দোকানের নাম লিখুন।',
          'Please enter your shop / business name.',
          'कृपया अपनी दुकान / व्यवसाय का नाम लिखें।',
          'براہ کرم اپنی دکان / کاروبار کا نام درج کریں۔'
        )
      );
      return;
    }
    if (!ownerName.trim()) {
      setError(
        L(
          'অনুগ্রহ করে মালিকের নাম লিখুন।',
          'Please enter the owner name.',
          'कृपया मालिक का नाम लिखें।',
          'براہ کرم مالک کا نام درج کریں۔'
        )
      );
      return;
    }
    if (phone.trim().length < 6) {
      setError(
        L(
          'সঠিক মোবাইল নম্বর দিন (কমপক্ষে ৬ সংখ্যা)।',
          'Please enter a valid mobile number (at least 6 digits).',
          'कृपया सही मोबाइल नंबर दर्ज करें (कम से कम 6 अंक)।',
          'براہ کرم درست موبائل نمبر درج کریں (کم از کم 6 ہندسے)۔'
        )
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
      const fxRate = Number(defaultRmbRate) > 0 ? Number(defaultRmbRate) : 1;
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
        address:
          address.trim() ||
          [district, activeCountry.code === 'OTHER' ? '' : activeCountry.nameEn]
            .filter(Boolean)
            .join(', '),
        defaultRmbRate: fxRate,
        memoPrefix: memoPrefix.trim() || activePreset.defaultSkuPrefix || 'HD',
        paymentBkashNagad: paymentBkashNagad.trim(),
        warrantyNotice: warrantyNotice.trim(),
        memoFooterText: memoFooterText.trim(),
        referredByCode: normalizeReferralCode(referredByCode),
        countryCode: activeCountry.code,
        currencyCode: activeCountry.currencyCode,
        currencySymbol: activeCountry.currencySymbol,
        phoneDialCode: activeCountry.phoneDialCode,
        vatLabel: activeCountry.taxLabel,
        defaultImportCountry,
        defaultImportCurrency: activeOrigin.currencyCode,
        defaultImportRate: fxRate,
      });

      setActiveStoreLocale({
        countryCode: activeCountry.code,
        currencyCode: activeCountry.currencyCode,
        currencySymbol: activeCountry.currencySymbol,
        currencyWord: activeCountry.currencyWord,
        numberLocale: activeCountry.numberLocale,
        phoneDialCode: activeCountry.phoneDialCode,
        defaultImportCurrency: activeOrigin.currencyCode,
        defaultImportRate: fxRate,
      });

      try {
        localStorage.removeItem(REFERRAL_STORAGE_KEY);
      } catch {
        // ignore storage errors
      }

      if (seedDemo) {
        try {
          await seedSampleErpData(shop.shopId, uid, profile.displayName, businessType);
        } catch {
          // Non-fatal: dashboard will still open smoothly
        }
      }

      onShopCreated(profile, shop);
    } catch (err) {
      setError(
        formatUserError(
          err,
          lang,
          L('দোকান সেটআপ সম্পন্ন করা যায়নি।', 'Shop setup failed. Please try again.', 'स्टोर सेटअप विफल रहा।', 'اسٹور سیٹ اپ ناکام رہا۔')
        )
      );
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
      setError(
        formatUserError(
          err,
          lang,
          L('স্টাফ অনুরোধ পাঠানো যায়নি।', 'Staff request failed. Please check the Shop ID.', 'स्टाफ अनुरोध विफल रहा।', 'اسٹاف درخواست ناکام رہی۔')
        )
      );
    } finally {
      setBusy(false);
    }
  };

  const stepLabels = [
    L('১. দোকানের তথ্য', '1. Store Info', '1. स्टोर जानकारी', '1. دکان کی معلومات'),
    L('২. মেমো ও ইমপোর্ট', '2. Memo & Import', '2. मेमो और इम्पोर्ट', '2. میمو اور امپورٹ'),
    L('৩. ট্রায়াল ও শুরু', '3. Launch Dashboard', '3. डैशबोर्ड शुरू करें', '3. ڈیش بورڈ شروع کریں'),
  ];

  return (
    <div className="min-h-screen bg-slate-50 dark:bg-slate-950 flex items-center justify-center p-4 sm:p-6">
      <div className="max-w-xl w-full bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-6 sm:p-8 space-y-5 shadow-xs">
        {/* Header */}
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="flex items-start gap-3">
            <HishabDeskLogo size="md" />
            <div>
              <div className="text-xs font-bold text-blue-600 uppercase tracking-wider">
                HishabDesk · {L('১৫ দিন ফ্রি ট্রায়াল', '15-Day Free Trial', '15 दिन फ़्री ट्रायल', '15 دن مفت ٹرائل')}
              </div>
              <h2 className="text-xl font-bold text-slate-900 dark:text-white mt-0.5">
                {L(
                  'আপনার দোকান সেটআপ করুন',
                  'Set Up Your Store Workspace',
                  'अपना स्टोर सेटअप करें',
                  'اپنی دکان سیٹ اپ کریں'
                )}
              </h2>
              <p className="text-xs font-mono text-slate-500 mt-0.5">{email}</p>
            </div>
          </div>
          <div className="flex items-center gap-2 shrink-0 text-xs">
            <div className="inline-flex items-center rounded-md border border-slate-200 dark:border-slate-700 overflow-hidden">
              {LANG_OPTIONS.map((opt) => (
                <button
                  key={opt.code}
                  type="button"
                  onClick={() => onChangeLang(opt.code)}
                  className={`px-2 py-1 text-[11px] font-medium transition-colors ${
                    lang === opt.code
                      ? 'bg-blue-600 text-white'
                      : 'text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800'
                  }`}
                >
                  {opt.shortLabel}
                </button>
              ))}
            </div>
            <button
              type="button"
              onClick={onSignOut}
              className="text-slate-500 hover:text-slate-900 dark:hover:text-white underline"
            >
              {L('লগ আউট', 'Sign Out', 'लॉग आउट', 'لاگ آؤٹ')}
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
              {L(
                'নতুন দোকান (১৫ দিন ফ্রি)',
                'New Store (15-Day Free)',
                'नया स्टोर (15 दिन फ़्री)',
                'نئی دکان (15 دن مفت)'
              )}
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
              {L(
                'বিদ্যমান দোকানের স্টাফ',
                'Join as Store Staff',
                'मौजूदा स्टोर में स्टाफ़ जुड़ें',
                'موجودہ دکان میں اسٹاف بنیں'
              )}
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
                  {L(
                    'Google লগইন সম্পন্ন! আপনার দেশ, ব্যবসার ধরন ও ৩টি সহজ ধাপে দোকান সেটআপ করলেই ১৫ দিনের ফ্রি ট্রায়াল চালু হবে।',
                    'Choose your country, business type, and complete 3 quick steps to unlock your 15-day free trial immediately.',
                    'अपना देश और व्यवसाय चुनें व 3 आसान चरणों में 15 दिन का फ़्री ट्रायल शुरू करें।',
                    'اپنا ملک اور کاروبار منتخب کریں اور 3 آسان مراحل میں 15 دن کا مفت ٹرائل شروع کریں۔'
                  )}
                </div>

                {/* Country / Region Selector */}
                <div className="space-y-1.5">
                  <label className="flex items-center gap-1.5 font-semibold text-slate-800 dark:text-slate-200">
                    <Globe2 className="w-3.5 h-3.5 text-blue-600" />
                    <span>
                      {L(
                        'আপনার দেশ ও মুদ্রা (Currency) *',
                        'Store Country & Currency *',
                        'स्टोर का देश और मुद्रा (Currency) *',
                        'دکان کا ملک اور کرنسی *'
                      )}
                    </span>
                  </label>
                  <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                    {COUNTRY_PRESETS.map((c) => {
                      const active = countryCode === c.code;
                      return (
                        <button
                          key={c.code}
                          type="button"
                          onClick={() => handleSelectCountry(c.code)}
                          className={`px-2.5 py-2 rounded-lg border text-start transition-colors ${
                            active
                              ? 'border-blue-600 bg-blue-50 dark:bg-blue-950/40 text-blue-900 dark:text-blue-200'
                              : 'border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-950'
                          }`}
                        >
                          <div className="font-bold text-[11px] truncate">
                            {getCountryLabel(c, lang)}
                          </div>
                          <div className="text-[10px] font-mono text-slate-500 dark:text-slate-400">
                            {c.currencySymbol} {c.currencyCode} · {c.taxLabel}
                          </div>
                        </button>
                      );
                    })}
                  </div>
                </div>

                <div className="space-y-1.5">
                  <label className="block font-semibold text-slate-800 dark:text-slate-200">
                    {L(
                      'আপনার ব্যবসার ধরন নির্বাচন করুন *',
                      'Select Your Business Type *',
                      'अपना व्यवसाय प्रकार चुनें *',
                      'اپنے کاروبار کی قسم منتخب کریں *'
                    )}
                  </label>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 max-h-44 overflow-y-auto pe-0.5">
                    {BUSINESS_PRESETS.map((preset) => {
                      const selected = businessType === preset.id;
                      return (
                        <button
                          key={preset.id}
                          type="button"
                          onClick={() => handleSelectBusinessType(preset.id)}
                          className={`text-start px-3 py-2 rounded-lg border transition-colors ${
                            selected
                              ? 'border-blue-600 bg-blue-50 dark:bg-blue-950/40 text-blue-900 dark:text-blue-200'
                              : 'border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-950 hover:border-slate-300 dark:hover:border-slate-700'
                          }`}
                        >
                          <div className="font-semibold text-[11px] flex items-center justify-between gap-2">
                            <span className="truncate">{getPresetShort(preset, lang)}</span>
                            {selected && <CheckCircle2 className="w-3.5 h-3.5 text-blue-600 shrink-0" />}
                          </div>
                          <div className="text-[10px] text-slate-500 dark:text-slate-400 truncate mt-0.5">
                            {getPresetDescription(preset, lang)}
                          </div>
                        </button>
                      );
                    })}
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label className="block font-medium mb-1">
                      {L(
                        'দোকানের নাম (English) *',
                        'Shop Name (English) *',
                        'दुकान का नाम (English) *',
                        'دکان کا نام (انگریزی) *'
                      )}
                    </label>
                    <input
                      required
                      value={shopName}
                      onChange={(e) => setShopName(e.target.value)}
                      placeholder="e.g. Metro Display House"
                      className="w-full px-3 py-2 border border-slate-200 dark:border-slate-700 rounded-lg bg-slate-50 dark:bg-slate-950"
                    />
                    <p className="mt-1 text-[10px] text-slate-500 dark:text-slate-400 leading-snug">
                      {L('আবশ্যক: মেমো ও ড্যাশবোর্ডে এই নাম দেখাবে।', 'Required: shown on memos & dashboard.')}
                    </p>
                  </div>
                  <div>
                    <label className="block font-medium mb-1">
                      {L(
                        'দোকানের নাম (স্থানীয় ভাষা)',
                        'Shop Name (Local Script)',
                        'दुकान का नाम (हिंदी / स्थानीय)',
                        'دکان کا نام (اردو / مقامی)'
                      )}
                    </label>
                    <input
                      value={shopNameBn}
                      onChange={(e) => setShopNameBn(e.target.value)}
                      placeholder={L(
                        'যেমন: ঢাকা ডিসপ্লে হাউজ',
                        'Optional local script name',
                        'जैसे: मेट्रो डिस्प्ले हाउस',
                        'مثلاً: میٹرو ڈسپلے ہاؤس'
                      )}
                      className="w-full px-3 py-2 border border-slate-200 dark:border-slate-700 rounded-lg bg-slate-50 dark:bg-slate-950"
                    />
                    <p className="mt-1 text-[10px] text-slate-500 dark:text-slate-400 leading-snug">
                      {L('ঐচ্ছিক: বাংলা মেমোতে দেখাতে চাইলে লিখুন।', 'Optional local-script shop name.')}
                    </p>
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label className="block font-medium mb-1">
                      {L('মালিকের নাম *', 'Owner Name *', 'मालिक का नाम *', 'مالک کا نام *')}
                    </label>
                    <input
                      required
                      value={ownerName}
                      onChange={(e) => setOwnerName(e.target.value)}
                      className="w-full px-3 py-2 border border-slate-200 dark:border-slate-700 rounded-lg bg-slate-50 dark:bg-slate-950"
                    />
                    <p className="mt-1 text-[10px] text-slate-500 dark:text-slate-400 leading-snug">
                      {L('আবশ্যক: মালিক বা পরিচালকের নাম।', 'Required: owner full name.')}
                    </p>
                  </div>
                  <div>
                    <label className="block font-medium mb-1">
                      {L('মোবাইল নম্বর *', 'Mobile Number *', 'मोबाइल नंबर *', 'موبائل نمبر *')}
                    </label>
                    <input
                      required
                      value={phone}
                      onChange={(e) => setPhone(e.target.value)}
                      placeholder={activeCountry.phonePlaceholder}
                      className="w-full px-3 py-2 font-mono border border-slate-200 dark:border-slate-700 rounded-lg bg-slate-50 dark:bg-slate-950"
                    />
                    <p className="mt-1 text-[10px] text-slate-500 dark:text-slate-400 leading-snug">
                      {L('আবশ্যক: মেমো ও সাপোর্টের জন্য সক্রিয় নম্বর।', 'Required: active contact phone.')}
                    </p>
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label className="block font-medium mb-1">
                      {L('জেলা / শহর *', 'City / Region *', 'शहर / राज्य *', 'شہر / علاقہ *')}
                    </label>
                    <select
                      value={district}
                      onChange={(e) => setDistrict(e.target.value)}
                      className="w-full px-3 py-2 border border-slate-200 dark:border-slate-700 rounded-lg bg-slate-50 dark:bg-slate-950"
                    >
                      {activeCountry.regions.map((d) => (
                        <option key={d} value={d}>
                          {d}
                        </option>
                      ))}
                    </select>
                    <p className="mt-1 text-[10px] text-slate-500 dark:text-slate-400 leading-snug">
                      {L('আপনার দোকান যে শহর/জেলায়।', 'City or region of your store.')}
                    </p>
                  </div>
                  <div>
                    <label className="block font-medium mb-1">
                      {L('মার্কেট / ঠিকানা', 'Market / Road Address', 'मार्केट / पता', 'مارکیٹ / پتہ')}
                    </label>
                    <input
                      value={address}
                      onChange={(e) => setAddress(e.target.value)}
                      placeholder="Market / Shop No / Road"
                      className="w-full px-3 py-2 border border-slate-200 dark:border-slate-700 rounded-lg bg-slate-50 dark:bg-slate-950"
                    />
                    <p className="mt-1 text-[10px] text-slate-500 dark:text-slate-400 leading-snug">
                      {L('ঐচ্ছিক: মার্কেট ও দোকান নম্বর; মেমোতে ছাপবে।', 'Optional street/market address.')}
                    </p>
                  </div>
                </div>

                <div>
                  <label className="block font-medium mb-1">
                    {L(
                      'রেফারেল / এজেন্ট কোড (ঐচ্ছিক)',
                      'Referral / Agent Code (Optional)',
                      'रेफरल / एजेंट कोड (वैकल्पिक)',
                      'ریفرل / ایجنٹ کوڈ (اختیاری)'
                    )}
                  </label>
                  <input
                    maxLength={24}
                    value={referredByCode}
                    onChange={(e) => setReferredByCode(e.target.value.toUpperCase())}
                    placeholder="e.g. HD-4K8P2M"
                    className="w-full px-3 py-2 font-mono uppercase border border-slate-200 dark:border-slate-700 rounded-lg bg-slate-50 dark:bg-slate-950"
                  />
                  <p className="mt-1 text-[10px] text-slate-500 dark:text-slate-400 leading-snug">
                    {L('ঐচ্ছিক: কেউ রেফার করলে কোড দিন; না থাকলে ফাঁকা রাখুন।', 'Optional referral code; safe to leave blank.')}
                  </p>
                </div>

                <div className="pt-2 flex justify-end">
                  <button
                    type="button"
                    onClick={handleNextStep1}
                    className="inline-flex items-center gap-2 py-2.5 px-5 bg-blue-600 hover:bg-blue-700 text-white font-semibold rounded-xl"
                  >
                    <span>{L('পরবর্তী ধাপ', 'Next Step', 'अगला चरण', 'اگلا مرحلہ')}</span>
                    <ArrowRight className="w-4 h-4 rtl:rotate-180" />
                  </button>
                </div>
              </div>
            )}

            {/* Step 2: Memo & Multi-Country Import Customization */}
            {step === 2 && (
              <div className="space-y-3 text-xs">
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label className="block font-medium mb-1">
                      {L(
                        'ডিফল্ট পণ্য ইমপোর্ট উৎস (দেশ)',
                        'Default Import Origin Country',
                        'डिफ़ॉल्ट इम्पोर्ट देश',
                        'ڈیفالٹ امپورٹ ملک'
                      )}
                    </label>
                    <select
                      value={defaultImportCountry}
                      onChange={(e) => handleSelectImportOrigin(e.target.value as ImportOriginCode)}
                      className="w-full px-3 py-2 border border-slate-200 dark:border-slate-700 rounded-lg bg-slate-50 dark:bg-slate-950"
                    >
                      {IMPORT_ORIGINS.map((o) => (
                        <option key={o.code} value={o.code}>
                          {getOriginLabel(o, lang)} ({o.currencyCode})
                        </option>
                      ))}
                    </select>
                    <p className="mt-1 text-[10px] text-slate-500 dark:text-slate-400 leading-snug">
                      {L('দেশি পণ্য হলে Local বাছুন।', 'Pick Local or main import origin.')}
                    </p>
                  </div>
                  <div>
                    <label className="block font-medium mb-1">
                      {L(
                        `ডিফল্ট রেট (1 ${activeOrigin.currencyCode} → ${activeCountry.currencySymbol})`,
                        `Default FX Rate (1 ${activeOrigin.currencyCode} → ${activeCountry.currencySymbol})`,
                        `डिफ़ॉल्ट दर (1 ${activeOrigin.currencyCode} → ${activeCountry.currencySymbol})`,
                        `ڈیفالٹ ریٹ (1 ${activeOrigin.currencyCode} → ${activeCountry.currencySymbol})`
                      )}
                    </label>
                    <input
                      type="number"
                      step="0.01"
                      value={defaultRmbRate}
                      onChange={(e) => setDefaultRmbRate(Number(e.target.value) || 1)}
                      className="w-full px-3 py-2 font-mono border border-slate-200 dark:border-slate-700 rounded-lg bg-slate-50 dark:bg-slate-950"
                    />
                    <p className="mt-1 text-[10px] text-slate-500 dark:text-slate-400 leading-snug">
                      {L('বিদেশি মুদ্রা থেকে অটো ল্যান্ডেড দর বের করতে লাগে।', 'FX rate for auto landed-cost conversion.')}
                    </p>
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label className="block font-medium mb-1">
                      {L('মেমো নম্বর প্রিফিক্স', 'Memo Prefix', 'मेमो प्रीफ़िक्स', 'میمو پریفکس')}
                    </label>
                    <input
                      maxLength={12}
                      value={memoPrefix}
                      onChange={(e) => setMemoPrefix(e.target.value.toUpperCase())}
                      placeholder="HD"
                      className="w-full px-3 py-2 font-mono uppercase border border-slate-200 dark:border-slate-700 rounded-lg bg-slate-50 dark:bg-slate-950"
                    />
                    <p className="mt-1 text-[10px] text-slate-500 dark:text-slate-400 leading-snug">
                      {L('মেমো নম্বরের শুরুতে বসবে (যেমন HD-1001)।', 'Prefix added to memo numbers.')}
                    </p>
                  </div>
                  <div>
                    <label className="block font-medium mb-1">
                      {L('দোকানের ট্যাগলাইন', 'Store Tagline', 'स्टोर टैगलाइन', 'دکان کی ٹیگ لائن')}
                    </label>
                    <input
                      value={tagline}
                      onChange={(e) => setTagline(e.target.value)}
                      className="w-full px-3 py-2 border border-slate-200 dark:border-slate-700 rounded-lg bg-slate-50 dark:bg-slate-950"
                    />
                    <p className="mt-1 text-[10px] text-slate-500 dark:text-slate-400 leading-snug">
                      {L('ঐচ্ছিক: দোকানের নামের নিচে ছোট পরিচিতি।', 'Optional subtitle on memos.')}
                    </p>
                  </div>
                </div>

                <div>
                  <label className="block font-medium mb-1">
                    {L(
                      `মেমোতে পেমেন্ট নম্বর (${activeCountry.digitalPaymentLabel})`,
                      `Payment Info on Memo (${activeCountry.digitalPaymentLabel})`,
                      `मेमो पर पेमेंट विवरण (${activeCountry.digitalPaymentLabel})`,
                      `میمو پر ادائیگی کی تفصیل (${activeCountry.digitalPaymentLabel})`
                    )}
                  </label>
                  <input
                    maxLength={120}
                    value={paymentBkashNagad}
                    onChange={(e) => setPaymentBkashNagad(e.target.value)}
                    placeholder={activeCountry.paymentPlaceholder}
                    className="w-full px-3 py-2 border border-slate-200 dark:border-slate-700 rounded-lg bg-slate-50 dark:bg-slate-950"
                  />
                  <p className="mt-1 text-[10px] text-slate-500 dark:text-slate-400 leading-snug">
                    {L('ঐচ্ছিক: মেমো ও হোয়াটসঅ্যাপে পেমেন্ট নম্বর দেখাবে।', 'Optional payment info printed on memos.')}
                  </p>
                </div>

                <div>
                  <label className="block font-medium mb-1">
                    {L('মেমো ওয়ারেন্টি নোট', 'Memo Warranty Notice', 'मेमो वारंटी नोट', 'میمو وارنٹی نوٹ')}
                  </label>
                  <textarea
                    rows={2}
                    maxLength={400}
                    value={warrantyNotice}
                    onChange={(e) => setWarrantyNotice(e.target.value)}
                    className="w-full px-3 py-2 border border-slate-200 dark:border-slate-700 rounded-lg bg-slate-50 dark:bg-slate-950"
                  />
                  <p className="mt-1 text-[10px] text-slate-500 dark:text-slate-400 leading-snug">
                    {L('ঐচ্ছিক: মেমোর নিচে ওয়ারেন্টির নিয়ম ছাপবে।', 'Optional warranty rules printed on memo.')}
                  </p>
                </div>

                <div>
                  <label className="block font-medium mb-1">
                    {L('মেমোর নিচের শুভেচ্ছা বার্তা', 'Memo Footer Greeting', 'मेमो फुटर संदेश', 'میمو فوٹر پیغام')}
                  </label>
                  <input
                    maxLength={250}
                    value={memoFooterText}
                    onChange={(e) => setMemoFooterText(e.target.value)}
                    className="w-full px-3 py-2 border border-slate-200 dark:border-slate-700 rounded-lg bg-slate-50 dark:bg-slate-950"
                  />
                  <p className="mt-1 text-[10px] text-slate-500 dark:text-slate-400 leading-snug">
                    {L('ঐচ্ছিক: মেমোর একদম নিচে ধন্যবাদ বার্তা।', 'Optional thank-you line.')}
                  </p>
                </div>

                <div className="pt-2 flex items-center justify-between gap-3">
                  <button
                    type="button"
                    onClick={() => setStep(1)}
                    className="inline-flex items-center gap-1.5 py-2.5 px-4 border border-slate-200 dark:border-slate-700 rounded-xl font-semibold hover:bg-slate-50 dark:hover:bg-slate-800"
                  >
                    <ArrowLeft className="w-4 h-4 rtl:rotate-180" />
                    <span>{L('পেছনে', 'Back', 'पीछे', 'پیچھے')}</span>
                  </button>
                  <button
                    type="button"
                    onClick={handleNextStep2}
                    className="inline-flex items-center gap-2 py-2.5 px-5 bg-blue-600 hover:bg-blue-700 text-white font-semibold rounded-xl"
                  >
                    <span>{L('পরবর্তী ধাপ', 'Next Step', 'अगला चरण', 'اگلا مرحلہ')}</span>
                    <ArrowRight className="w-4 h-4 rtl:rotate-180" />
                  </button>
                </div>
              </div>
            )}

            {/* Step 3: 15-Day Free Trial Confirmation & Launch */}
            {step === 3 && (
              <div className="space-y-4 text-xs">
                <div className="p-4 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 space-y-2.5">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="font-bold text-sm text-slate-900 dark:text-white">
                      {shopName}
                    </span>
                    <span className="px-2 py-0.5 rounded bg-emerald-100 dark:bg-emerald-950 text-emerald-700 dark:text-emerald-300 font-bold text-[11px]">
                      {L('১৫ দিন ফ্রি ট্রায়াল চালু', '15-DAY FREE TRIAL ACTIVE', '15 दिन फ़्री ट्रायल चालू', '15 دن مفت ٹرائل فعال')}
                    </span>
                  </div>
                  {shopNameBn && (
                    <div className="text-slate-600 dark:text-slate-400">{shopNameBn}</div>
                  )}
                  <div className="grid grid-cols-2 gap-2 pt-1 text-slate-600 dark:text-slate-400">
                    <div>
                      <span className="text-slate-500 dark:text-slate-400">{L('দেশ:', 'Country:', 'देश:', 'ملک:')}</span>{' '}
                      {getCountryLabel(activeCountry, lang)} ({activeCountry.currencySymbol} {activeCountry.currencyCode})
                    </div>
                    <div>
                      <span className="text-slate-500 dark:text-slate-400">{L('ইমপোর্ট:', 'Import:', 'इम्पोर्ट:', 'امپورٹ:')}</span>{' '}
                      {getOriginLabel(activeOrigin, lang)}
                    </div>
                    <div>
                      <span className="text-slate-500 dark:text-slate-400">{L('ব্যবসা:', 'Business:', 'व्यवसाय:', 'کاروبار:')}</span>{' '}
                      {getPresetShort(activePreset, lang)}
                    </div>
                    <div>
                      <span className="text-slate-500 dark:text-slate-400">{L('মালিক:', 'Owner:', 'मालिक:', 'مالک:')}</span> {ownerName}
                    </div>
                    <div className="font-mono">
                      <span className="text-slate-500 dark:text-slate-400">{L('ফোন:', 'Phone:', 'फ़ोन:', 'فون:')}</span> {phone}
                    </div>
                    <div>
                      <span className="text-slate-500 dark:text-slate-400">{L('শহর:', 'City:', 'शहर:', 'شہر:')}</span> {district}
                    </div>
                    <div className="font-mono col-span-2">
                      <span className="text-slate-500 dark:text-slate-400">Memo:</span> {(memoPrefix || activePreset.defaultSkuPrefix || 'HD').toUpperCase()}-1001
                    </div>
                  </div>
                </div>

                <div className="p-3.5 rounded-xl bg-blue-50 dark:bg-blue-950/30 border border-blue-200 dark:border-blue-900 text-blue-900 dark:text-blue-200 space-y-1">
                  <div className="font-semibold">
                    {L(
                      '১৫ দিনের ফ্রি ট্রায়াল প্যাকেজ সক্রিয় হচ্ছে',
                      'Your 15-Day Free Trial Starts Today',
                      'आपका 15 दिन का फ़्री ट्रायल आज से शुरू हो रहा है',
                      'آپ کا 15 دن کا مفت ٹرائل آج سے شروع ہو رہا ہے'
                    )}
                  </div>
                  <p>
                    {L(
                      `আগামী ১৫ দিন সব ফিচার সম্পূর্ণ ফ্রি ব্যবহার করতে পারবেন। পরবর্তীতে স্টার্টার ${formatBdt(199)}/মাস, প্রো ${formatBdt(YEARLY_SUBSCRIPTION_FEE_BDT / 10)}/মাস বা মাল্টি-ব্রাঞ্চ ${formatBdt(600)}/মাস (মাসিক বা বাৎসরিক) প্ল্যানে রিনিউ করতে পারবেন।`,
                      `Enjoy all features free for 15 days. Renew later with Starter (${formatBdt(199)}/mo), Pro (${formatBdt(YEARLY_SUBSCRIPTION_FEE_BDT / 10)}/mo), or Multi-Branch (${formatBdt(600)}/mo) — monthly or yearly.`,
                      `अगले 15 दिन सभी फ़ीचर मुफ़्त इस्तेमाल करें। बाद में स्टार्टर (${formatBdt(199)}/माह), प्रो (${formatBdt(YEARLY_SUBSCRIPTION_FEE_BDT / 10)}/माह) या मल्टी-ब्रांच (${formatBdt(600)}/माह) प्लान से रिन्यू कर सकते हैं।`,
                      `اگلے 15 دن تمام فیچرز مفت استعمال کریں۔ بعد میں اسٹارٹر (${formatBdt(199)}/ماہ)، پرو (${formatBdt(YEARLY_SUBSCRIPTION_FEE_BDT / 10)}/ماہ) یا ملٹی برانچ (${formatBdt(600)}/ماہ) پلان سے تجدید کر سکتے ہیں۔`
                    )}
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
                      {L(
                        'নমুনা প্রোডাক্ট ও ডিলার ডাটা দিয়ে শুরু করুন (ঐচ্ছিক)',
                        'Load sample products & dealers to explore faster (Optional)',
                        'सैंपल प्रोडक्ट और डीलर डेटा के साथ शुरू करें (वैकल्पिक)',
                        'نمونہ پراڈکٹس اور ڈیلر ڈیٹا کے ساتھ شروع کریں (اختیاری)'
                      )}
                    </div>
                    <div className="text-slate-500 mt-0.5">
                      {L(
                        'টিক না দিলে একদম খালি নতুন দোকান দিয়ে শুরু হবে।',
                        'Leave unchecked to start with a clean empty inventory.',
                        'खाली इन्वेंटरी से शुरू करने के लिए इसे अनचेक रहने दें।',
                        'خالی انوینٹری سے شروع کرنے کے لیے اسے ان چیک رہنے دیں۔'
                      )}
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
                    <ArrowLeft className="w-4 h-4 rtl:rotate-180" />
                    <span>{L('পেছনে', 'Back', 'पीछे', 'پیچھے')}</span>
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
                        ? L('সেটআপ হচ্ছে...', 'Launching...', 'सेटअप हो रहा है...', 'سیٹ اپ ہو رہا ہے...')
                        : L(
                            'সেটআপ সম্পন্ন করে ড্যাশবোর্ডে যান',
                            'Complete Setup & Go to Dashboard',
                            'सेटअप पूरा करें और डैशबोर्ड खोलें',
                            'سیٹ اپ مکمل کریں اور ڈیش بورڈ کھولیں'
                          )}
                    </span>
                  </button>
                </div>
              </div>
            )}
          </div>
        ) : (
          <form onSubmit={handleJoinStaffSubmit} className="space-y-3 text-xs">
            <p className="text-slate-600 dark:text-slate-400">
              {L(
                'আপনার দোকানের মালিকের কাছ থেকে Shop ID নিয়ে এখানে দিন অথবা অ্যাডমিনকে আপনার Gmail প্রি-অ্যাপ্রুভ করতে বলুন।',
                'Enter the Shop ID provided by your shop owner to request counter access.',
                'काउंटर एक्सेस के लिए अपने दुकान मालिक से Shop ID लेकर यहाँ दर्ज करें।',
                'کاؤنٹر رسائی کے لیے اپنی دکان کے مالک سے Shop ID لے کر یہاں درج کریں۔'
              )}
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
                ? L('অপেক্ষা করুন...', 'Submitting...', 'कृपया प्रतीक्षा करें...', 'براہ کرم انتظار کریں...')
                : L(
                    'স্টাফ অনুমোদনের রিকোয়েস্ট পাঠান',
                    'Request Staff Access',
                    'स्टाफ़ एक्सेस अनुरोध भेजें',
                    'اسٹاف رسائی کی درخواست بھیجیں'
                  )}
            </button>
          </form>
        )}

        {/* Help Desk & Copyright Footer */}
        <div className="pt-3 border-t border-slate-100 dark:border-slate-800 space-y-2 text-[11px] text-slate-500">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span>
              {L('হেল্প ডেস্ক:', 'Help Desk:', 'हेल्प डेस्क:', 'ہیلپ ڈیسک:')}{' '}
              <strong className="font-mono text-slate-800 dark:text-slate-200">{SUPPORT_PHONE_RAW}</strong>
            </span>
            <div className="flex items-center gap-3">
              <a
                href={SUPPORT_TEL_HREF}
                className="inline-flex items-center gap-1 text-blue-600 hover:underline font-medium"
              >
                <PhoneCall className="w-3 h-3" />
                <span>{L('কল', 'Call', 'कॉल', 'کال')}</span>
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
          <div className="text-center text-slate-500 dark:text-slate-400">
            © {new Date().getFullYear()} Al Amin Hardware Academy · Software by{' '}
            <span className="font-semibold text-slate-600 dark:text-slate-300">RaheeliTbd</span>
          </div>
        </div>
      </div>
    </div>
  );
}
