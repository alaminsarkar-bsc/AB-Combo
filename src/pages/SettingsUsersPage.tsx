import { updateProfile } from 'firebase/auth';
import {
  AlertTriangle,
  Camera,
  Check,
  CloudUpload,
  Copy,
  CreditCard,
  Database,
  Download,
  Eye,
  Gift,
  Headphones,
  KeyRound,
  Link2,
  MailPlus,
  MapPin,
  MessageCircle,
  Phone,
  PhoneCall,
  Save,
  ShieldCheck,
  Smartphone,
  Store,
  Trash2,
  UserCheck,
  UserCog,
  Users,
} from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import {
  HishabDeskLogo,
  SUPPORT_PHONE_DISPLAY,
  SUPPORT_PHONE_RAW,
  SUPPORT_TEL_HREF,
  SUPPORT_WHATSAPP_HREF,
} from '../components/HishabDeskLogo';
import {
  RELEASES_PAGE_URL,
  triggerApkDownload,
  triggerExeDownload,
} from '../components/AppInstallCenter';
import { BiometricSettingsCard } from '../components/BiometricSettingsCard';
import { DeleteAccountModal } from '../components/DeleteAccountModal';
import {
  getPaymentMethodOptions,
  PaymentAccountsBox,
} from '../components/PaymentAccountsBox';
import { PricingPlansSelector } from '../components/PricingPlansSelector';
import { UserAvatar } from '../components/UserAvatar';
import {
  BUSINESS_PRESETS,
  getBusinessPreset,
  getPresetDescription,
  getPresetLabel,
  type BusinessType,
} from '../config/businessPresets';
import {
  COUNTRY_PRESETS,
  getCountryLabel,
  getCountryPreset,
  getImportOrigin,
  getOriginLabel,
  IMPORT_ORIGINS,
} from '../config/countries';
import { auth } from '../firebase';
import { makeL, useT } from '../i18n';
import {
  createStaffInvite,
  deleteStaffInvite,
  downloadFullShopBackupJson,
  fetchShopTenant,
  getShopStatusSummary,
  isSuperAdminEmail,
  listStaffInvites,
  listUsers,
  redeemYearlyLicenseKey,
  type SanitizedUserProfileUpdate,
  saveSettings,
  submitShopPaymentTrx,
  updateMyUserProfile,
  updateUserAccess,
  YEARLY_SUBSCRIPTION_FEE_BDT,
} from '../services/erpService';
import {
  getCycleLabel,
  getPlanPrice,
  getPlanShortLabel,
  isPaidPlan,
} from '../config/subscriptionPlans';
import type {
  BillingCycle,
  Branch,
  CountryCode,
  ImportOriginCode,
  LangCode,
  PaidShopPlan,
  PlatformPaymentConfig,
  ShopTenant,
  StaffInvite,
  StoreSettings,
  UserProfile,
  UserRole,
} from '../types';
import {
  formatBdt,
  formatDateOnly,
  getActiveCurrencySymbol,
  setActiveStoreLocale,
} from '../utils/format';
import { REFERRAL_COMMISSION_RATE } from '../utils/digitalMemo';
import { formatUserError } from '../utils/friendlyError';
import { compressProfileImageFile } from '../utils/profileImage';
import type { UserSecurityRecord } from '../services/userSecurityService';

interface SettingsUsersPageProps {
  lang: LangCode;
  orgId: string;
  uid: string;
  profile: UserProfile;
  googlePhotoUrl?: string;
  isActualAdmin: boolean;
  isSuperAdmin?: boolean;
  staffPreview: boolean;
  onToggleStaffPreview: () => void;
  settings: StoreSettings;
  shopTenant: ShopTenant | null;
  paymentConfig?: PlatformPaymentConfig | null;
  branches?: Branch[];
  onRefresh: () => Promise<void>;
  onShopUpdated: (shop: ShopTenant) => void;
  onProfileUpdated: (updated: SanitizedUserProfileUpdate) => void;
  onSeedDemo: () => Promise<void>;
  onDeleteDemoData: () => Promise<{ deletedCount: number }>;
  onDeleteAllStoreData: () => Promise<{ deletedCount: number; skippedReceivedShipments: number }>;
  hasDemoData?: boolean;
  seeding: boolean;
  onOpenInstallModal?: () => void;
  onOpenDriveBackup?: () => void;
  onOpenHelpDesk?: () => void;
  onAccountDeleted?: () => void;
  security?: UserSecurityRecord | null;
  onSecurityUpdated?: (next: UserSecurityRecord) => void;
  onBiometricChanged?: (enabled: boolean) => void;
  onLockNow?: () => void;
}

export function SettingsUsersPage({
  lang,
  orgId,
  uid,
  profile,
  googlePhotoUrl = '',
  isActualAdmin,
  isSuperAdmin = false,
  staffPreview,
  onToggleStaffPreview,
  settings,
  shopTenant,
  paymentConfig = null,
  branches = [],
  onRefresh,
  onShopUpdated,
  onProfileUpdated,
  onSeedDemo,
  onDeleteDemoData,
  onDeleteAllStoreData,
  hasDemoData = false,
  seeding,
  onOpenInstallModal,
  onOpenDriveBackup,
  onOpenHelpDesk,
  onAccountDeleted,
  security = null,
  onSecurityUpdated,
  onBiometricChanged,
  onLockNow,
}: SettingsUsersPageProps) {
  const t = useT(lang);
  const L = makeL(lang);
  const [settingsTab, setSettingsTab] = useState<
    'store' | 'users' | 'billing' | 'tools' | 'support'
  >('store');
  const [deleteAccountOpen, setDeleteAccountOpen] = useState(false);
  const canSelfDelete =
    !isSuperAdmin && !isSuperAdminEmail(profile.email) && orgId !== 'default_store';
  const isShopOwnerAccount = orgId === `shop_${uid}`;
  const [myDisplayName, setMyDisplayName] = useState(profile.displayName);
  const [myDesignation, setMyDesignation] = useState(profile.designation || '');
  const [myPhotoUrl, setMyPhotoUrl] = useState(profile.photoUrl || '');
  const [myPhone, setMyPhone] = useState(profile.phone || '');
  const [myLocation, setMyLocation] = useState(profile.location || '');
  const [myBio, setMyBio] = useState(profile.bio || '');
  const [showPhotoUrlInput, setShowPhotoUrlInput] = useState(false);
  const [uploadingPhoto, setUploadingPhoto] = useState(false);
  const [savingProfile, setSavingProfile] = useState(false);
  const [profileMsg, setProfileMsg] = useState('');
  const [profileErr, setProfileErr] = useState('');
  const photoInputRef = useRef<HTMLInputElement | null>(null);

  const [businessType, setBusinessType] = useState<BusinessType>(
    settings.businessType || shopTenant?.businessType || 'mobile_parts'
  );
  const [countryCode, setCountryCode] = useState<CountryCode>(
    settings.countryCode || shopTenant?.countryCode || 'BD'
  );
  const [defaultImportCountry, setDefaultImportCountry] = useState<ImportOriginCode>(
    settings.defaultImportCountry || getCountryPreset(settings.countryCode || shopTenant?.countryCode).defaultImportCountry
  );
  const [defaultImportCurrency, setDefaultImportCurrency] = useState<string>(
    settings.defaultImportCurrency ||
      getImportOrigin(
        settings.defaultImportCountry || getCountryPreset(settings.countryCode || shopTenant?.countryCode).defaultImportCountry
      ).currencyCode
  );
  const [shopName, setShopName] = useState(settings.shopName);
  const [shopNameBn, setShopNameBn] = useState(settings.shopNameBn || '');
  const [tagline, setTagline] = useState(settings.tagline || '');
  const [address, setAddress] = useState(settings.address);
  const [phone, setPhone] = useState(settings.phone);
  const [tradeLicense, setTradeLicense] = useState(settings.tradeLicense || '');
  const [defaultRmbRate, setDefaultRmbRate] = useState(
    settings.defaultImportRate ?? settings.defaultRmbRate
  );
  const [warrantyNotice, setWarrantyNotice] = useState(settings.warrantyNotice || '');
  const [nextMemoSeq, setNextMemoSeq] = useState(settings.nextMemoSeq);
  const curSym = getCountryPreset(countryCode).currencySymbol || getActiveCurrencySymbol();
  const [memoPrefix, setMemoPrefix] = useState(settings.memoPrefix || 'DP');
  const [wholesaleMemoTitle, setWholesaleMemoTitle] = useState(
    settings.wholesaleMemoTitle || 'WHOLESALE MEMO / CHALLAN'
  );
  const [retailMemoTitle, setRetailMemoTitle] = useState(
    settings.retailMemoTitle || 'RETAIL SALES MEMO'
  );
  const [paymentBkashNagad, setPaymentBkashNagad] = useState(settings.paymentBkashNagad || '');
  const [memoFooterText, setMemoFooterText] = useState(
    settings.memoFooterText || 'Thank you for your business!'
  );
  const [signLeftLabel, setSignLeftLabel] = useState(
    settings.signLeftLabel || 'Customer / Receiver Signature'
  );
  const [signRightLabel, setSignRightLabel] = useState(
    settings.signRightLabel || 'Authorized Signature'
  );
  const [vatEnabled, setVatEnabled] = useState(Boolean(settings.vatEnabled));
  const [vatLabel, setVatLabel] = useState(settings.vatLabel || 'VAT');
  const [vatPercent, setVatPercent] = useState(Number(settings.vatPercent) || 0);
  const [subDealerDiscountPct, setSubDealerDiscountPct] = useState(
    Number(settings.subDealerDiscountPct) || 0
  );
  const [technicianDiscountPct, setTechnicianDiscountPct] = useState(
    Number(settings.technicianDiscountPct) || 0
  );
  const [loyaltyEnabled, setLoyaltyEnabled] = useState(Boolean(settings.loyaltyEnabled));
  const [loyaltySpendPerPoint, setLoyaltySpendPerPoint] = useState(
    Number(settings.loyaltySpendPerPoint) || 100
  );
  const [loyaltyPointValueBdt, setLoyaltyPointValueBdt] = useState(
    Number(settings.loyaltyPointValueBdt) || 1
  );
  const [installmentEnabled, setInstallmentEnabled] = useState(
    settings.installmentEnabled !== false
  );
  const [saving, setSaving] = useState(false);
  const [savedMsg, setSavedMsg] = useState('');

  const [users, setUsers] = useState<UserProfile[]>([]);
  const [invites, setInvites] = useState<StaffInvite[]>([]);
  const [inviteEmail, setInviteEmail] = useState('');
  const [inviteRole, setInviteRole] = useState<UserRole>('staff');
  const [inviteBranchId, setInviteBranchId] = useState('');
  const [inviting, setInviting] = useState(false);

  const [copiedId, setCopiedId] = useState(false);
  const [copiedLicense, setCopiedLicense] = useState(false);
  const [copiedSupport, setCopiedSupport] = useState(false);
  const [copiedRef, setCopiedRef] = useState(false);
  const [renewKey, setRenewKey] = useState('');
  const [renewing, setRenewing] = useState(false);
  const [renewMsg, setRenewMsg] = useState('');
  const [showPaymentForm, setShowPaymentForm] = useState(false);
  const [selectedPlan, setSelectedPlan] = useState<PaidShopPlan>(
    shopTenant?.requestedPlan || (isPaidPlan(shopTenant?.plan) ? shopTenant.plan : 'yearly_pro')
  );
  const [selectedCycle, setSelectedCycle] = useState<BillingCycle>(
    shopTenant?.requestedCycle || shopTenant?.billingCycle || 'yearly'
  );
  const paymentMethodOptions = getPaymentMethodOptions(paymentConfig);
  const [payMethod, setPayMethod] = useState(paymentMethodOptions[0] || 'bKash');
  const [payTrxId, setPayTrxId] = useState('');
  const [submittingPay, setSubmittingPay] = useState(false);
  const [payMsg, setPayMsg] = useState('');

  useEffect(() => {
    const opts = getPaymentMethodOptions(paymentConfig);
    if (!opts.includes(payMethod)) {
      setPayMethod(opts[0] || 'bKash');
    }
  }, [paymentConfig, payMethod]);
  const [backingUp, setBackingUp] = useState(false);
  const [backupNotice, setBackupNotice] = useState('');
  const [confirmDemoDelete, setConfirmDemoDelete] = useState(false);
  const [deletingDemo, setDeletingDemo] = useState(false);
  const [demoActionMsg, setDemoActionMsg] = useState('');
  const [confirmResetAll, setConfirmResetAll] = useState(false);
  const [resetPhrase, setResetPhrase] = useState('');
  const [resettingAll, setResettingAll] = useState(false);

  useEffect(() => {
    setMyDisplayName(profile.displayName);
    setMyDesignation(profile.designation || '');
    setMyPhotoUrl(profile.photoUrl || '');
    setMyPhone(profile.phone || '');
    setMyLocation(profile.location || '');
    setMyBio(profile.bio || '');
  }, [profile]);

  useEffect(() => {
    setBusinessType(settings.businessType || shopTenant?.businessType || 'mobile_parts');
    const nextCountry = settings.countryCode || shopTenant?.countryCode || 'BD';
    const nextOrigin =
      settings.defaultImportCountry || getCountryPreset(nextCountry).defaultImportCountry;
    setCountryCode(nextCountry);
    setDefaultImportCountry(nextOrigin);
    setDefaultImportCurrency(
      settings.defaultImportCurrency || getImportOrigin(nextOrigin).currencyCode
    );
    setShopName(settings.shopName);
    setShopNameBn(settings.shopNameBn || '');
    setTagline(settings.tagline || '');
    setAddress(settings.address);
    setPhone(settings.phone);
    setTradeLicense(settings.tradeLicense || '');
    setDefaultRmbRate(settings.defaultImportRate ?? settings.defaultRmbRate);
    setWarrantyNotice(settings.warrantyNotice || '');
    setNextMemoSeq(settings.nextMemoSeq);
    setMemoPrefix(settings.memoPrefix || 'DP');
    setWholesaleMemoTitle(settings.wholesaleMemoTitle || 'WHOLESALE MEMO / CHALLAN');
    setRetailMemoTitle(settings.retailMemoTitle || 'RETAIL SALES MEMO');
    setPaymentBkashNagad(settings.paymentBkashNagad || '');
    setMemoFooterText(settings.memoFooterText || 'Thank you for your business!');
    setSignLeftLabel(settings.signLeftLabel || 'Customer / Receiver Signature');
    setSignRightLabel(settings.signRightLabel || 'Authorized Signature');
    setVatEnabled(Boolean(settings.vatEnabled));
    setVatLabel(settings.vatLabel || 'VAT');
    setVatPercent(Number(settings.vatPercent) || 0);
    setSubDealerDiscountPct(Number(settings.subDealerDiscountPct) || 0);
    setTechnicianDiscountPct(Number(settings.technicianDiscountPct) || 0);
    setLoyaltyEnabled(Boolean(settings.loyaltyEnabled));
    setLoyaltySpendPerPoint(Number(settings.loyaltySpendPerPoint) || 100);
    setLoyaltyPointValueBdt(Number(settings.loyaltyPointValueBdt) || 1);
    setInstallmentEnabled(settings.installmentEnabled !== false);
  }, [settings, shopTenant?.businessType, shopTenant?.countryCode]);

  const loadUsersAndInvites = async () => {
    if (!isActualAdmin) return;
    const [uRows, invRows] = await Promise.all([listUsers(orgId), listStaffInvites(orgId)]);
    setUsers(uRows);
    setInvites(invRows);
  };

  useEffect(() => {
    loadUsersAndInvites();
  }, [isActualAdmin, orgId]);

  const handlePhotoFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    setUploadingPhoto(true);
    setProfileErr('');
    setProfileMsg('');
    try {
      const compressed = await compressProfileImageFile(file);
      setMyPhotoUrl(compressed);
    } catch (err) {
      setProfileErr(
        formatUserError(
          err,
          lang,
          L('ছবি প্রসেস করা যায়নি।', 'Failed to process image.', 'छवि प्रोसेस नहीं हो सकी।', 'تصویر پروسیس نہیں ہو سکی۔')
        )
      );
    } finally {
      setUploadingPhoto(false);
    }
  };

  const handleSaveMyProfile = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!myDisplayName.trim()) return;
    setSavingProfile(true);
    setProfileMsg('');
    setProfileErr('');
    try {
      const updated = await updateMyUserProfile(uid, {
        displayName: myDisplayName,
        designation: myDesignation,
        photoUrl: myPhotoUrl,
        bio: myBio,
        phone: myPhone,
        location: myLocation,
      });
      if (auth.currentUser) {
        const authPhoto = /^https:\/\//i.test(updated.photoUrl)
          ? updated.photoUrl
          : undefined;
        await updateProfile(auth.currentUser, {
          displayName: updated.displayName,
          ...(authPhoto ? { photoURL: authPhoto } : {}),
        }).catch(() => {});
      }
      onProfileUpdated(updated);
      if (isActualAdmin) {
        await loadUsersAndInvites();
      }
      setProfileMsg(
        L(
          'আপনার প্রোফাইল (ছবি, বায়ো ও তথ্য) আপডেট হয়েছে।',
          'Your profile has been updated.',
          'आपकी प्रोफ़ाइल अपडेट हो गई है।',
          'آپ کا پروفائل اپ ڈیٹ ہو گیا ہے۔'
        )
      );
    } catch (err) {
      setProfileErr(
        formatUserError(
          err,
          lang,
          L('প্রোফাইল আপডেট করা যায়নি।', 'Profile update failed.', 'प्रोफ़ाइल अपडेट नहीं हो सकी।', 'پروفائل اپ ڈیٹ نہیں ہو سکی۔')
        )
      );
    } finally {
      setSavingProfile(false);
    }
  };

  const handleSaveSettings = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    setSavedMsg('');
    try {
      const cp = getCountryPreset(countryCode);
      await saveSettings(orgId, {
        businessType,
        countryCode: cp.code,
        currencyCode: cp.currencyCode,
        currencySymbol: cp.currencySymbol,
        phoneDialCode: cp.phoneDialCode,
        defaultImportCountry,
        defaultImportCurrency,
        defaultImportRate: Math.max(0.01, Number(defaultRmbRate) || 1),
        shopName,
        shopNameBn,
        tagline,
        address,
        phone,
        tradeLicense,
        defaultRmbRate: Math.max(0.01, Number(defaultRmbRate) || 1),
        warrantyNotice,
        nextMemoSeq,
        memoPrefix,
        wholesaleMemoTitle,
        retailMemoTitle,
        paymentBkashNagad,
        memoFooterText,
        signLeftLabel,
        signRightLabel,
        vatEnabled,
        vatLabel: vatLabel.trim() || cp.taxLabel,
        vatPercent: Math.max(0, Math.min(100, Number(vatPercent) || 0)),
        subDealerDiscountPct: Number(subDealerDiscountPct) || 0,
        technicianDiscountPct: Number(technicianDiscountPct) || 0,
        loyaltyEnabled,
        loyaltySpendPerPoint: Math.max(1, Number(loyaltySpendPerPoint) || 100),
        loyaltyPointValueBdt: Math.max(0.1, Number(loyaltyPointValueBdt) || 1),
        installmentEnabled,
        updatedBy: uid,
      });
      setActiveStoreLocale({
        countryCode: cp.code,
        currencyCode: cp.currencyCode,
        currencySymbol: cp.currencySymbol,
        phoneDialCode: cp.phoneDialCode,
        defaultImportCurrency,
      });
      await onRefresh();
      setSavedMsg(
        L(
          'দোকান, দেশ, কারেন্সি ও মেমোর সমস্ত তথ্য সফলভাবে সেভ হয়েছে!',
          'Store, country, currency & custom memo settings saved and synced!',
          'दुकान, देश, मुद्रा और मेमो सेटिंग्स सफलतापूर्वक सेव हो गईं!',
          'دکان، ملک، کرنسی اور میمو سیٹنگز کامیابی سے محفوظ ہو گئیں!'
        )
      );
    } finally {
      setSaving(false);
    }
  };

  const handleRoleChange = async (
    u: UserProfile,
    role: UserRole,
    active: boolean,
    nextBranchId?: string
  ) => {
    const useBranch = typeof nextBranchId === 'string';
    const branchObj = useBranch ? branches.find((b) => b.id === nextBranchId) : undefined;
    await updateUserAccess(
      orgId,
      u.uid,
      u.email,
      role,
      active,
      useBranch
        ? branchObj
          ? `Branch Head · ${branchObj.name}`
          : role === 'admin'
          ? 'Manager / Admin'
          : 'Sales Staff'
        : u.designation,
      useBranch ? branchObj?.id || '' : undefined,
      useBranch ? branchObj?.name || '' : undefined
    );
    await loadUsersAndInvites();
  };

  const handleCreateInvite = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!inviteEmail.trim()) return;
    setInviting(true);
    try {
      const selectedBranch = branches.find((b) => b.id === inviteBranchId);
      await createStaffInvite({
        orgId,
        email: inviteEmail,
        role: inviteRole,
        assignedBranchId: selectedBranch?.id || '',
        assignedBranchName: selectedBranch?.name || '',
        invitedBy: uid,
      });
      setInviteEmail('');
      setInviteBranchId('');
      await loadUsersAndInvites();
    } finally {
      setInviting(false);
    }
  };

  const handleRenewLicense = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!renewKey.trim()) return;
    setRenewing(true);
    setRenewMsg('');
    try {
      const updated = await redeemYearlyLicenseKey({
        shopId: orgId,
        uid,
        rawKeyCode: renewKey,
      });
      onShopUpdated(updated);
      setRenewKey('');
      setRenewMsg(
        L(
          'বার্ষিক লাইসেন্স সফলভাবে রিনিউ হয়েছে!',
          'Yearly license renewed successfully!',
          'वार्षिक लाइसेंस सफलतापूर्वक नवीनीकृत हो गया!',
          'سالانہ لائسنس کامیابی سے تجدید ہو گیا!'
        )
      );
    } catch (err) {
      setRenewMsg(
        formatUserError(
          err,
          lang,
          L('লাইসেন্স চালু করা যায়নি।', 'License activation failed.', 'लाइसेंस सक्रिय नहीं हो सका।', 'لائسنس فعال نہیں ہو سکا۔')
        )
      );
    } finally {
      setRenewing(false);
    }
  };

  const handleSubmitTrialPayment = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!payTrxId.trim()) return;
    setSubmittingPay(true);
    setPayMsg('');
    try {
      await submitShopPaymentTrx(orgId, payMethod, payTrxId, selectedPlan, selectedCycle);
      const updated = await fetchShopTenant(orgId);
      if (updated) onShopUpdated(updated);
      setPayTrxId('');
      const planText = `${getPlanShortLabel(selectedPlan, lang)} · ${getCycleLabel(selectedCycle, lang)} (${formatBdt(
        getPlanPrice(selectedPlan, selectedCycle)
      )})`;
      setPayMsg(
        L(
          `পেমেন্ট TrxID জমা হয়েছে (${planText})! অ্যাডমিন এপ্রুভ করলে আপনার অটো লাইসেন্স কী ও প্ল্যান চালু হয়ে যাবে।`,
          `Payment TrxID submitted (${planText})! Once approved by Admin, your license key and selected plan will activate.`,
          `भुगतान TrxID जमा हो गया (${planText})! एडमिन स्वीकृति के बाद आपका चुना प्लान सक्रिय हो जाएगा।`,
          `ادائیگی TrxID جمع ہو گئی (${planText})! ایڈمن کی منظوری کے بعد آپ کا منتخب پلان فعال ہو جائے گا۔`
        )
      );
    } catch (err) {
      setPayMsg(
        formatUserError(
          err,
          lang,
          L('TrxID জমা দেওয়া যায়নি।', 'Failed to submit TrxID.', 'TrxID जमा नहीं हो सका।', 'TrxID جمع نہیں ہو سکا۔')
        )
      );
    } finally {
      setSubmittingPay(false);
    }
  };

  const summary = getShopStatusSummary(shopTenant);
  const isOwnerFlagship = shopTenant?.plan === 'owner_lifetime' || orgId === 'default_store';

  const adminTabs: Array<{
    id: 'store' | 'users' | 'billing' | 'tools' | 'support';
    label: string;
    icon: typeof Store;
  }> = [
    {
      id: 'store',
      label: L('দোকান ও মেমো', 'Store & Memo', 'दुकान व मेमो', 'دکان اور میمو'),
      icon: Store,
    },
    {
      id: 'users',
      label: L('স্টাফ ও প্রোফাইল', 'Team & Profile', 'टीम व प्रोफ़ाइल', 'ٹیم اور پروفائل'),
      icon: Users,
    },
    {
      id: 'billing',
      label: L('প্ল্যান ও রেফারেল', 'Plan & Referrals', 'प्लान व रेफरल', 'پلان اور ریفرلز'),
      icon: CreditCard,
    },
    {
      id: 'tools',
      label: L('ব্যাকআপ ও অ্যাপ', 'Backup & Apps', 'बैकअप व ऐप', 'بیک اپ اور ایپ'),
      icon: CloudUpload,
    },
    {
      id: 'support',
      label: L('সাপোর্ট ও তথ্য', 'Support & Info', 'सहायता व जानकारी', 'سپورٹ اور معلومات'),
      icon: Headphones,
    },
  ];

  return (
    <div className="space-y-5 max-w-[1440px] mx-auto">
      {/* Segmented Settings Tabs */}
      <div className="flex items-center gap-1 p-1 bg-slate-100 dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl overflow-x-auto">
        {adminTabs.map((tab) => {
          const Icon = tab.icon;
          const isActive = settingsTab === tab.id;
          return (
            <button
              key={tab.id}
              type="button"
              onClick={() => setSettingsTab(tab.id)}
              className={`inline-flex items-center gap-2 px-4 py-2 rounded-lg text-xs font-semibold whitespace-nowrap shrink-0 transition-colors ${
                isActive
                  ? 'bg-white dark:bg-slate-800 text-slate-900 dark:text-white shadow-xs border border-slate-200/80 dark:border-slate-700'
                  : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
              }`}
            >
              <Icon className={`w-3.5 h-3.5 shrink-0 ${isActive ? 'text-blue-600 dark:text-blue-400' : ''}`} />
              <span>{tab.label}</span>
            </button>
          );
        })}
      </div>

      {/* Subscription & Shop ID Panel */}
      {settingsTab === 'billing' && (
      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5 space-y-4">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
          <div className="space-y-1.5">
            <div className="flex flex-wrap items-center gap-2 text-xs">
              <span className="font-semibold text-slate-900 dark:text-white text-sm">
                {isOwnerFlagship
                  ? L(
                      'HishabDesk — প্ল্যাটফর্ম মালিক (লাইফটাইম)',
                      'HishabDesk — Platform Owner (Lifetime)',
                      'HishabDesk — प्लेटफ़ॉर्म मालिक (लाइफ़टाइम)',
                      'HishabDesk — پلیٹ فارم مالک (لائف ٹائم)'
                    )
                  : L(
                      'বার্ষিক সাবস্ক্রিপশন ও শপ লাইসেন্স',
                      'Yearly Shop Subscription & License',
                      'वार्षिक सब्सक्रिप्शन और शॉप लाइसेंस',
                      'سالانہ سبسکرپشن اور شاپ لائسنس'
                    )}
              </span>
              <span className="font-mono text-[11px] text-emerald-600 dark:text-emerald-400 font-semibold">
                {isOwnerFlagship
                  ? 'OWNER_LIFETIME · ACTIVE'
                  : shopTenant?.plan === 'trial'
                  ? `${getPlanShortLabel('trial', lang)} · ${summary.daysLeft} days left`
                  : `${getPlanShortLabel(shopTenant?.plan, lang)} (${getCycleLabel(
                      shopTenant?.billingCycle || 'yearly',
                      lang
                    )}) · ${summary.daysLeft} days left`}
              </span>
            </div>
            <div className="flex flex-wrap items-center gap-3 text-xs text-slate-500">
              <span>
                Shop ID:{' '}
                <code className="font-mono text-slate-800 dark:text-slate-200 bg-slate-100 dark:bg-slate-950 px-1.5 py-0.5 rounded">
                  {orgId}
                </code>
              </span>
              <button
                type="button"
                onClick={() => {
                  navigator.clipboard.writeText(orgId);
                  setCopiedId(true);
                  setTimeout(() => setCopiedId(false), 1800);
                }}
                className="inline-flex items-center gap-1 text-blue-600 hover:underline font-medium"
              >
                {copiedId ? <Check className="w-3 h-3" /> : <Copy className="w-3 h-3" />}
                {copiedId ? 'Copied' : 'Copy Shop ID'}
              </button>
              {!isOwnerFlagship && shopTenant?.expiresAt && (
                <span className="font-mono">
                  Expires: {formatDateOnly(shopTenant.expiresAt)}
                </span>
              )}
              {!isOwnerFlagship && shopTenant?.licenseKey && (
                <span className="inline-flex items-center gap-1.5">
                  <span>Key:</span>
                  <code className="font-mono font-semibold text-emerald-700 dark:text-emerald-300 bg-emerald-50 dark:bg-emerald-950/40 px-1.5 py-0.5 rounded">
                    {shopTenant.licenseKey}
                  </code>
                  <button
                    type="button"
                    onClick={() => {
                      navigator.clipboard?.writeText(shopTenant.licenseKey || '');
                      setCopiedLicense(true);
                      setTimeout(() => setCopiedLicense(false), 1800);
                    }}
                    className="text-blue-600 hover:underline inline-flex items-center gap-0.5"
                    title="Copy License Key"
                  >
                    {copiedLicense ? <Check className="w-3 h-3" /> : <Copy className="w-3 h-3" />}
                  </button>
                </span>
              )}
            </div>
          </div>

          {!isOwnerFlagship && isActualAdmin && (
            <div className="flex flex-wrap items-center gap-2 text-xs">
              <form onSubmit={handleRenewLicense} className="flex flex-wrap items-center gap-2">
                <div className="relative">
                  <KeyRound className="w-3.5 h-3.5 text-slate-400 absolute start-2.5 top-1/2 -translate-y-1/2" />
                  <input
                    value={renewKey}
                    onChange={(e) => setRenewKey(e.target.value)}
                    placeholder="ABC-2026-XXXX-XXXX"
                    className="ps-8 pe-3 py-2 font-mono border border-slate-200 dark:border-slate-700 rounded-lg bg-slate-50 dark:bg-slate-950"
                  />
                </div>
                <button
                  type="submit"
                  disabled={renewing || !renewKey.trim()}
                  className="px-3.5 py-2 bg-blue-600 hover:bg-blue-700 text-white font-semibold rounded-lg disabled:opacity-50"
                >
                  {renewing ? t.loading : L('কী এক্টিভেট', 'Redeem Key', 'की सक्रिय करें', 'کی فعال کریں')}
                </button>
              </form>
              <button
                type="button"
                onClick={() => setShowPaymentForm((v) => !v)}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 bg-emerald-600 hover:bg-emerald-700 text-white font-semibold rounded-lg"
              >
                <CreditCard className="w-3.5 h-3.5" />
                <span>{L('পেমেন্ট করুন (TrxID)', 'Pay / Upgrade', 'भुगतान करें (TrxID)', 'ادائیگی کریں (TrxID)')}</span>
              </button>
              {renewMsg && (
                <span className="text-xs font-medium text-blue-600 dark:text-blue-400 w-full">
                  {renewMsg}
                </span>
              )}
            </div>
          )}
        </div>

        {!isOwnerFlagship && isActualAdmin && (
          <div className="pt-2 border-t border-slate-100 dark:border-slate-800 space-y-3">
            <div className="text-xs font-semibold text-slate-900 dark:text-white">
              {L(
                'প্ল্যান ও প্যাকেজ বেছে নিন (মাসিক বা বার্ষিক)',
                'Choose Your Plan (Monthly or Yearly)',
                'अपना प्लान चुनें (मासिक या वार्षिक)',
                'اپنا پلان منتخب کریں (ماہانہ یا سالانہ)'
              )}
            </div>
            <PricingPlansSelector
              lang={lang}
              selectedPlan={selectedPlan}
              selectedCycle={selectedCycle}
              onSelectPlan={(p) => {
                setSelectedPlan(p);
                setShowPaymentForm(true);
              }}
              onSelectCycle={(c) => {
                setSelectedCycle(c);
                setShowPaymentForm(true);
              }}
            />
          </div>
        )}

        {!isOwnerFlagship && isActualAdmin && (showPaymentForm || shopTenant?.plan === 'trial') && (
          <form
            onSubmit={handleSubmitTrialPayment}
            className="p-4 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 space-y-2.5 text-xs"
          >
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="font-semibold text-slate-900 dark:text-white flex items-center gap-2">
                <CreditCard className="w-4 h-4 text-emerald-600" />
                <span>
                  {L(
                    `${getPlanShortLabel(selectedPlan, lang)} (${getCycleLabel(selectedCycle, lang)}) — ${formatBdt(
                      getPlanPrice(selectedPlan, selectedCycle)
                    )} · সাপোর্ট: ${SUPPORT_PHONE_RAW}`,
                    `${getPlanShortLabel(selectedPlan, lang)} (${getCycleLabel(selectedCycle, lang)}) — ${formatBdt(
                      getPlanPrice(selectedPlan, selectedCycle)
                    )} · Support: ${SUPPORT_PHONE_RAW}`,
                    `${getPlanShortLabel(selectedPlan, lang)} (${getCycleLabel(selectedCycle, lang)}) — ${formatBdt(
                      getPlanPrice(selectedPlan, selectedCycle)
                    )} · सहायता: ${SUPPORT_PHONE_RAW}`,
                    `${getPlanShortLabel(selectedPlan, lang)} (${getCycleLabel(selectedCycle, lang)}) — ${formatBdt(
                      getPlanPrice(selectedPlan, selectedCycle)
                    )} · سپورٹ: ${SUPPORT_PHONE_RAW}`
                  )}
                </span>
              </div>
              {shopTenant?.paymentTrxId && (
                <span className="font-mono text-[11px] text-amber-700 dark:text-amber-300">
                  Submitted: {shopTenant.paymentMethod || 'Pay'} · {shopTenant.paymentTrxId}
                  {shopTenant.requestedPlan
                    ? ` (${getPlanShortLabel(shopTenant.requestedPlan, lang)} · ${getCycleLabel(
                        shopTenant.requestedCycle || 'yearly',
                        lang
                      )})`
                    : ''}
                </span>
              )}
            </div>
            <PaymentAccountsBox
              lang={lang}
              config={paymentConfig}
              selectedMethod={payMethod}
              onSelectMethod={setPayMethod}
              amountBdt={getPlanPrice(selectedPlan, selectedCycle)}
            />
            <div className="flex flex-wrap sm:flex-nowrap gap-2">
              <select
                value={payMethod}
                onChange={(e) => setPayMethod(e.target.value)}
                className="px-3 py-2 border border-slate-200 dark:border-slate-700 rounded-lg bg-white dark:bg-slate-900"
              >
                {paymentMethodOptions.map((method) => (
                  <option key={method} value={method}>
                    {method}
                  </option>
                ))}
              </select>
              <input
                required
                value={payTrxId}
                onChange={(e) => setPayTrxId(e.target.value)}
                placeholder="Payment TrxID (e.g. BL98XYZ123)"
                className="flex-1 min-w-[160px] px-3 py-2 font-mono border border-slate-200 dark:border-slate-700 rounded-lg bg-white dark:bg-slate-900"
              />
              <button
                type="submit"
                disabled={submittingPay || !payTrxId.trim()}
                className="px-4 py-2 bg-slate-900 dark:bg-emerald-600 text-white font-semibold rounded-lg disabled:opacity-50"
              >
                {submittingPay
                  ? t.loading
                  : L('TrxID জমা দিন', 'Submit Payment', 'TrxID जमा करें', 'TrxID جمع کریں')}
              </button>
            </div>
            {payMsg && (
              <div className="text-emerald-600 dark:text-emerald-400 font-medium">{payMsg}</div>
            )}
          </form>
        )}
      </div>
      )}

      {/* Admin Controls Strip */}
      {settingsTab === 'users' && isActualAdmin && (
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-4">
            <div className="space-y-1">
              <h3 className="text-sm font-semibold flex items-center gap-2">
                <ShieldCheck className="w-4 h-4 text-blue-600" />
                Administrator Tools
              </h3>
              <p className="text-xs text-slate-500">
                Preview how regular Store Staff see the app (China RMB &amp; profit margins hidden) or load / permanently delete demo data.
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-2.5">
              <button
                type="button"
                onClick={onToggleStaffPreview}
                className={`inline-flex items-center gap-2 px-3.5 py-2 text-xs font-semibold rounded-lg border ${
                  staffPreview
                    ? 'bg-amber-50 dark:bg-amber-950/40 border-amber-300 text-amber-800 dark:text-amber-300'
                    : 'border-slate-200 dark:border-slate-700'
                }`}
              >
                <Eye className="w-4 h-4" />
                {staffPreview ? t.staffPreviewOn : 'Preview Staff View'}
              </button>
              <button
                type="button"
                onClick={async () => {
                  setBackingUp(true);
                  setBackupNotice('');
                  try {
                    const res = await downloadFullShopBackupJson(orgId, settings);
                    setBackupNotice(
                      L(
                        `ব্যাকআপ "${res.filename}" ডাউনলোড হয়েছে!`,
                        `Backup "${res.filename}" downloaded!`,
                        `बैकअप "${res.filename}" डाउनलोड हो गया!`,
                        `بیک اپ "${res.filename}" ڈاؤن لوڈ ہو گیا!`
                      )
                    );
                  } catch (err) {
                    setBackupNotice(
                      formatUserError(
                        err,
                        lang,
                        L('ব্যাকআপ ডাউনলোড করা যায়নি।', 'Backup download failed.', 'बैकअप डाउनलोड नहीं हो सका।', 'بیک اپ ڈاؤن لوڈ نہیں ہو سکا۔')
                      )
                    );
                  } finally {
                    setBackingUp(false);
                  }
                }}
                disabled={backingUp}
                className="inline-flex items-center gap-2 px-3.5 py-2 text-xs font-semibold border border-slate-200 dark:border-slate-700 rounded-lg hover:bg-slate-50 dark:hover:bg-slate-800 disabled:opacity-50"
              >
                <Download className="w-4 h-4" />
                {backingUp
                  ? t.loading
                  : L('ফুল ডাটা ব্যাকআপ (JSON)', 'Download Backup (JSON)', 'पूरा डेटा बैकअप (JSON)', 'مکمل ڈیٹا بیک اپ (JSON)')}
              </button>
              <button
                type="button"
                onClick={async () => {
                  setDemoActionMsg('');
                  try {
                    await onSeedDemo();
                    setDemoActionMsg(
                      L('উদাহরণ / ডেমো ডাটা লোড হয়েছে।', 'Sample / demo business data loaded.', 'नमूना / डेमो डेटा लोड हो गया।', 'نمونہ / ڈیمو ڈیٹا لوڈ ہو گیا۔')
                    );
                  } catch (err) {
                    setDemoActionMsg(
                      formatUserError(
                        err,
                        lang,
                        L('ডেমো ডাটা লোড করা যায়নি।', 'Failed to load demo data.', 'डेमो डेटा लोड नहीं हो सका।', 'ڈیمو ڈیٹا لوڈ نہیں ہو سکا۔')
                      )
                    );
                  }
                }}
                disabled={seeding || deletingDemo}
                className="inline-flex items-center gap-2 px-3.5 py-2 text-xs font-semibold bg-slate-900 dark:bg-blue-600 text-white rounded-lg disabled:opacity-50"
              >
                <Database className="w-4 h-4" />
                {seeding ? t.loading : t.seedDemo}
              </button>
              <button
                type="button"
                onClick={() => {
                  setConfirmDemoDelete((v) => !v);
                  setConfirmResetAll(false);
                  setDemoActionMsg('');
                }}
                disabled={deletingDemo || resettingAll}
                className="inline-flex items-center gap-2 px-3.5 py-2 text-xs font-semibold border border-red-200 dark:border-red-900 text-red-600 dark:text-red-400 hover:bg-red-50 dark:hover:bg-red-950/30 rounded-lg disabled:opacity-50"
              >
                <Trash2 className="w-4 h-4" />
                {L('উদাহরণ / ডেমো ডাটা মুছুন', 'Delete Demo Data', 'डेमो डेटा हटाएं', 'ڈیمو ڈیٹا حذف کریں')}
              </button>
            </div>
          </div>

          {backupNotice && (
            <div className="text-xs font-medium text-emerald-600 dark:text-emerald-400">
              {backupNotice}
            </div>
          )}

          {/* Demo & Store Data Permanent Delete Panel */}
          <div className="pt-3 border-t border-slate-100 dark:border-slate-800 space-y-3 text-xs">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="space-y-0.5">
                <div className="font-semibold text-slate-900 dark:text-white flex items-center gap-2">
                  <Trash2 className="w-3.5 h-3.5 text-red-600" />
                  <span>
                    {L(
                      'উদাহরণ (Demo) ও টেস্ট ডাটা স্থায়ীভাবে মুছুন',
                      'Permanent Delete: Demo / Example & Test Data',
                      'डेमो / उदाहरण और टेस्ट डेटा स्थायी रूप से हटाएं',
                      'ڈیمو / مثال اور ٹیسٹ ڈیٹا مستقل طور پر حذف کریں'
                    )}
                  </span>
                  {hasDemoData && (
                    <span className="text-[11px] font-semibold text-amber-600 dark:text-amber-400">
                      · {L('ডেমো ডাটা আছে', 'Demo Data Present', 'डेमो डेटा मौजूद', 'ڈیمو ڈیٹا موجود')}
                    </span>
                  )}
                </div>
                <p className="text-slate-500">
                  {L(
                    'উদাহরণ ডাটা ডিলিট করলে শুধু সফটওয়্যারের স্যাম্পল আইটেম, ডিলার, শিপমেন্ট, মেমো ও RMA স্থায়ীভাবে মুছে যাবে — আপনার নিজের যোগ করা আসল ডাটা অক্ষত থাকবে।',
                    'Deleting demo data permanently removes only the seeded sample SKUs, dealers, shipment, memo, RMA & ledger entry while keeping your real records safe.',
                    'डेमो डेटा हटाने से केवल सैंपल रिकॉर्ड हटेंगे — आपका वास्तविक डेटा सुरक्षित रहेगा।',
                    'ڈیمو ڈیٹا حذف کرنے سے صرف نمونہ ریکارڈ حذف ہوں گے — آپ کا اصل ڈیٹا محفوظ رہے گا۔'
                  )}
                </p>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={() => {
                    setConfirmDemoDelete(true);
                    setConfirmResetAll(false);
                    setDemoActionMsg('');
                  }}
                  disabled={deletingDemo || resettingAll}
                  className="px-3.5 py-2 bg-red-600 hover:bg-red-700 text-white font-semibold rounded-lg disabled:opacity-50"
                >
                  {L('ডেমো ডাটা স্থায়ীভাবে মুছুন', 'Permanent Delete Demo Data', 'डेमो डेटा स्थायी हटाएं', 'ڈیمو ڈیٹا مستقل حذف کریں')}
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setConfirmResetAll((v) => !v);
                    setConfirmDemoDelete(false);
                    setResetPhrase('');
                    setDemoActionMsg('');
                  }}
                  disabled={deletingDemo || resettingAll}
                  className="px-3.5 py-2 border border-red-300 dark:border-red-900 text-red-700 dark:text-red-300 hover:bg-red-50 dark:hover:bg-red-950/30 font-semibold rounded-lg disabled:opacity-50"
                >
                  {L('সব ব্যবসায়িক ডাটা মুছুন (Reset)', 'Clear All Store Data', 'सारा डेटा साफ़ करें (Reset)', 'تمام کاروباری ڈیٹا صاف کریں')}
                </button>
              </div>
            </div>

            {confirmDemoDelete && (
              <div className="p-3.5 rounded-xl bg-red-50 dark:bg-red-950/30 border border-red-200 dark:border-red-900 flex flex-wrap items-center justify-between gap-3">
                <div className="flex items-start gap-2 text-red-800 dark:text-red-200">
                  <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
                  <span>
                    {L(
                      'নিশ্চিত করুন: সফটওয়্যারের সব উদাহরণ / ডেমো ডাটা ডাটাবেজ থেকে স্থায়ীভাবে মুছে ফেলা হবে (ফিরিয়ে আনা যাবে না)। আপনার আসল প্রোডাক্ট ও ডিলার ঠিক থাকবে।',
                      'Confirm permanent deletion of all seeded sample/demo records from the database (cannot be undone). Your real store records will remain intact.',
                      'पुष्टि करें: सभी डेमो रिकॉर्ड डेटाबेस से स्थायी रूप से हट जाएंगे। आपका वास्तविक डेटा सुरक्षित रहेगा।',
                      'تصدیق کریں: تمام ڈیمو ریکارڈ مستقل طور پر حذف ہو جائیں گے۔ آپ کا اصل ڈیٹا محفوظ رہے گا۔'
                    )}
                  </span>
                </div>
                <div className="flex items-center gap-2 shrink-0">
                  <button
                    type="button"
                    onClick={() => setConfirmDemoDelete(false)}
                    disabled={deletingDemo}
                    className="px-3 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 font-medium"
                  >
                    {t.cancel}
                  </button>
                  <button
                    type="button"
                    disabled={deletingDemo}
                    onClick={async () => {
                      setDeletingDemo(true);
                      setDemoActionMsg('');
                      try {
                        const res = await onDeleteDemoData();
                        setConfirmDemoDelete(false);
                        setDemoActionMsg(
                          res.deletedCount > 0
                            ? L(
                                `সফলভাবে ${res.deletedCount}টি উদাহরণ / ডেমো ডাটা স্থায়ীভাবে মুছে ফেলা হয়েছে!`,
                                `Permanently deleted ${res.deletedCount} demo/example records.`,
                                `${res.deletedCount} डेमो रिकॉर्ड स्थायी रूप से हटाए गए।`,
                                `${res.deletedCount} ڈیمو ریکارڈ مستقل طور پر حذف کر دیے گئے۔`
                              )
                            : L(
                                'কোনো উদাহরণ / ডেমো ডাটা পাওয়া যায়নি (ইতিমধ্যে পরিষ্কার আছে)।',
                                'No seeded demo/example records found.',
                                'कोई डेमो रिकॉर्ड नहीं मिला।',
                                'کوئی ڈیمو ریکارڈ نہیں ملا۔'
                              )
                        );
                      } catch (err) {
                        setDemoActionMsg(
                          formatUserError(
                            err,
                            lang,
                            L('ডেমো ডাটা মুছে ফেলা যায়নি।', 'Failed to delete demo data.', 'डेमो डेटा हटाया नहीं जा सका।', 'ڈیمو ڈیٹا حذف نہیں ہو سکا۔')
                          )
                        );
                      } finally {
                        setDeletingDemo(false);
                      }
                    }}
                    className="px-3.5 py-1.5 rounded-lg bg-red-600 hover:bg-red-700 text-white font-semibold disabled:opacity-50"
                  >
                    {deletingDemo
                      ? t.loading
                      : L('হ্যাঁ, স্থায়ীভাবে মুছুন', 'Yes, Delete Permanently', 'हाँ, स्थायी हटाएं', 'جی ہاں، مستقل حذف کریں')}
                  </button>
                </div>
              </div>
            )}

            {confirmResetAll && (
              <div className="p-3.5 rounded-xl bg-red-50 dark:bg-red-950/30 border border-red-200 dark:border-red-900 space-y-2.5">
                <div className="flex items-start gap-2 text-red-800 dark:text-red-200 font-medium">
                  <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
                  <span>
                    {L(
                      'সতর্কতা: এটি ডেমোসহ আপনার দোকানের সব প্রোডাক্ট, ডিলার, সেলস মেমো, খরচ, RMA ও পার্চেজ স্থায়ীভাবে মুছে দোকান একদম খালি করে দিবে (দোকানের নাম, সেটিংস ও ইউজার ঠিক থাকবে)। নিশ্চিত করতে নিচে DELETE লিখুন:',
                      'Warning: This permanently deletes ALL products, dealers, sales, expenses, RMA & purchases for this store (keeps settings & users). Type DELETE to confirm:',
                      'चेतावनी: इससे इस दुकान के सभी उत्पाद, डीलर, मेमो, खर्च और खरीद रिकॉर्ड स्थायी रूप से हट जाएंगे। पुष्टि के लिए DELETE लिखें:',
                      'انتباہ: اس سے دکان کے تمام پروڈکٹس، ڈیلرز، میمو، اخراجات اور خریداری مستقل طور پر حذف ہو جائیں گے۔ تصدیق کے لیے DELETE لکھیں:'
                    )}
                  </span>
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  <input
                    value={resetPhrase}
                    onChange={(e) => setResetPhrase(e.target.value)}
                    placeholder="Type DELETE"
                    className="px-3 py-1.5 font-mono uppercase border border-red-300 dark:border-red-800 rounded-lg bg-white dark:bg-slate-900"
                  />
                  <button
                    type="button"
                    onClick={() => {
                      setConfirmResetAll(false);
                      setResetPhrase('');
                    }}
                    disabled={resettingAll}
                    className="px-3 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 font-medium"
                  >
                    {t.cancel}
                  </button>
                  <button
                    type="button"
                    disabled={resettingAll || resetPhrase.trim().toUpperCase() !== 'DELETE'}
                    onClick={async () => {
                      setResettingAll(true);
                      setDemoActionMsg('');
                      try {
                        const res = await onDeleteAllStoreData();
                        setConfirmResetAll(false);
                        setResetPhrase('');
                        setDemoActionMsg(
                          L(
                            `মোট ${res.deletedCount}টি রেকর্ড স্থায়ীভাবে মুছে ফেলা হয়েছে।${res.skippedReceivedShipments > 0 ? ` (${res.skippedReceivedShipments}টি রিসিভড শিপমেন্ট সুরক্ষার জন্য রাখা হয়েছে)` : ''}`,
                            `Permanently cleared ${res.deletedCount} store records.${res.skippedReceivedShipments > 0 ? ` (${res.skippedReceivedShipments} received shipment(s) preserved)` : ''}`,
                            `कुल ${res.deletedCount} रिकॉर्ड स्थायी रूप से हटाए गए।`,
                            `کل ${res.deletedCount} ریکارڈ مستقل طور پر حذف کر دیے گئے۔`
                          )
                        );
                      } catch (err) {
                        setDemoActionMsg(
                          formatUserError(
                            err,
                            lang,
                            L('দোকানের ডাটা পরিষ্কার করা যায়নি।', 'Failed to clear store data.', 'दुकान का डेटा साफ नहीं हो सका।', 'دکان کا ڈیٹا صاف نہیں ہو سکا۔')
                          )
                        );
                      } finally {
                        setResettingAll(false);
                      }
                    }}
                    className="px-3.5 py-1.5 rounded-lg bg-red-600 hover:bg-red-700 text-white font-semibold disabled:opacity-50"
                  >
                    {resettingAll
                      ? t.loading
                      : L('সব ডাটা স্থায়ীভাবে মুছুন', 'Clear All Data Permanently', 'सभी डेटा स्थायी हटाएं', 'تمام ڈیٹا مستقل حذف کریں')}
                  </button>
                </div>
              </div>
            )}

            {demoActionMsg && (
              <div className="p-2.5 rounded-lg bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 text-slate-800 dark:text-slate-200 font-medium">
                {demoActionMsg}
              </div>
            )}
          </div>
        </div>
      )}

      {(settingsTab === 'store' || settingsTab === 'users') && (
      <div className={`grid grid-cols-1 gap-6 items-start ${settingsTab === 'users' ? 'xl:grid-cols-12' : 'max-w-4xl'}`}>
        {/* Left Column: My Profile + Store & Memo Customization */}
        <div className={settingsTab === 'users' ? 'xl:col-span-6 space-y-6' : 'space-y-6'}>
          {settingsTab === 'users' && (
          <form
            onSubmit={handleSaveMyProfile}
            className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5 space-y-4 text-xs"
          >
            <div className="border-b border-slate-200 dark:border-slate-800 pb-3 flex items-center justify-between gap-2">
              <h3 className="text-sm font-semibold flex items-center gap-2">
                <UserCog className="w-4 h-4 text-blue-600" />
                {L('আমার প্রোফাইল (ছবি, নাম, বায়ো ও তথ্য)', 'My Profile (Photo, Name, Bio & Info)', 'मेरी प्रोफ़ाइल (फ़ोटो, नाम, बायो)', 'میرا پروفائل (تصویر، نام، تعارف)')}
              </h3>
              <span className="font-mono text-[11px] text-slate-500 truncate">{profile.email}</span>
            </div>

            {/* Profile Photo Picker */}
            <div className="flex flex-col sm:flex-row sm:items-center gap-4 pb-3 border-b border-slate-100 dark:border-slate-800">
              <div className="relative self-start sm:self-auto">
                <UserAvatar
                  photoUrl={myPhotoUrl}
                  name={myDisplayName || profile.displayName}
                  size="lg"
                />
                <button
                  type="button"
                  onClick={() => photoInputRef.current?.click()}
                  disabled={uploadingPhoto}
                  title={L('ছবি পরিবর্তন করুন', 'Change photo', 'फ़ोटो बदलें', 'تصویر تبدیل کریں')}
                  className="absolute -bottom-1 -end-1 w-6 h-6 rounded-lg bg-slate-900 dark:bg-blue-600 text-white flex items-center justify-center border-2 border-white dark:border-slate-900 shadow-sm hover:opacity-90 disabled:opacity-50"
                >
                  <Camera className="w-3 h-3" />
                </button>
                <input
                  ref={photoInputRef}
                  type="file"
                  accept="image/jpeg,image/png,image/webp,image/*"
                  onChange={handlePhotoFileChange}
                  className="hidden"
                />
              </div>

              <div className="flex-1 space-y-2 min-w-0">
                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    onClick={() => photoInputRef.current?.click()}
                    disabled={uploadingPhoto}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 bg-slate-900 dark:bg-blue-600 text-white font-semibold rounded-lg hover:opacity-90 disabled:opacity-50"
                  >
                    <Camera className="w-3.5 h-3.5" />
                    {uploadingPhoto
                      ? L('প্রসেস হচ্ছে...', 'Processing...', 'प्रोसेस हो रहा है...', 'پروسیس ہو رہا ہے...')
                      : L('ছবি আপলোড', 'Upload Photo', 'फ़ोटो अपलोड', 'تصویر اپ لوڈ')}
                  </button>

                  {googlePhotoUrl && myPhotoUrl !== googlePhotoUrl && (
                    <button
                      type="button"
                      onClick={() => setMyPhotoUrl(googlePhotoUrl)}
                      className="inline-flex items-center gap-1.5 px-2.5 py-1.5 border border-slate-200 dark:border-slate-700 rounded-lg font-medium hover:bg-slate-50 dark:hover:bg-slate-800"
                    >
                      {L('Google ছবি নিন', 'Use Google Photo', 'Google फ़ोटो लें', 'Google تصویر لیں')}
                    </button>
                  )}

                  <button
                    type="button"
                    onClick={() => setShowPhotoUrlInput((v) => !v)}
                    className="inline-flex items-center gap-1 px-2.5 py-1.5 border border-slate-200 dark:border-slate-700 rounded-lg font-medium hover:bg-slate-50 dark:hover:bg-slate-800"
                  >
                    <Link2 className="w-3.5 h-3.5" />
                    {L('লিংক', 'Image URL', 'लिंक', 'لنک')}
                  </button>

                  {myPhotoUrl && (
                    <button
                      type="button"
                      onClick={() => setMyPhotoUrl('')}
                      className="inline-flex items-center gap-1 px-2.5 py-1.5 text-red-600 dark:text-red-400 border border-red-200 dark:border-red-900/60 rounded-lg font-medium hover:bg-red-50 dark:hover:bg-red-950/30"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                      {L('মুছুন', 'Remove', 'हटाएं', 'ہٹائیں')}
                    </button>
                  )}
                </div>

                {showPhotoUrlInput && (
                  <input
                    type="url"
                    value={myPhotoUrl.startsWith('data:') ? '' : myPhotoUrl}
                    onChange={(e) => setMyPhotoUrl(e.target.value)}
                    placeholder="https://example.com/avatar.jpg"
                    className="w-full px-3 py-1.5 font-mono text-[11px] border border-slate-200 dark:border-slate-700 rounded-lg bg-slate-50 dark:bg-slate-950"
                  />
                )}
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="block font-medium mb-1">
                  {L('আপনার নাম (মেমোতে দেখাবে) *', 'Display Name (Shown on Memos) *', 'आपका नाम (मेमो पर दिखेगा) *', 'آپ کا نام (میمو پر نظر آئے گا) *')}
                </label>
                <input
                  required
                  maxLength={120}
                  value={myDisplayName}
                  onChange={(e) => setMyDisplayName(e.target.value)}
                  className="w-full px-3 py-2 border border-slate-200 dark:border-slate-700 rounded-lg bg-slate-50 dark:bg-slate-950"
                />
                <p className="mt-1 text-[10px] text-slate-500 dark:text-slate-400 leading-snug">
                  {L('আবশ্যক: মেমো ও লগে আপনার যে নাম দেখাবে।', 'Required: name displayed on memos & logs.')}
                </p>
              </div>
              <div>
                <label className="block font-medium mb-1">
                  {L('পদবি / Designation', 'Designation / Role Title', 'पद / Designation', 'عہدہ / Designation')}
                </label>
                <input
                  maxLength={80}
                  value={myDesignation}
                  onChange={(e) => setMyDesignation(e.target.value)}
                  placeholder="Proprietor / Sales Manager"
                  className="w-full px-3 py-2 border border-slate-200 dark:border-slate-700 rounded-lg bg-slate-50 dark:bg-slate-950"
                />
                <p className="mt-1 text-[10px] text-slate-500 dark:text-slate-400 leading-snug">
                  {L('ঐচ্ছিক: যেমন মালিক, ম্যানেজার বা ক্যাশিয়ার।', 'Optional role title.')}
                </p>
              </div>
              <div>
                <label className="block font-medium mb-1">
                  {L('ফোন / WhatsApp নম্বর', 'Phone / WhatsApp', 'फ़ोन / WhatsApp', 'فون / WhatsApp')}
                </label>
                <div className="relative">
                  <Phone className="w-3.5 h-3.5 text-slate-400 absolute start-3 top-1/2 -translate-y-1/2" />
                  <input
                    maxLength={30}
                    value={myPhone}
                    onChange={(e) => setMyPhone(e.target.value)}
                    placeholder={getCountryPreset(countryCode).phonePlaceholder}
                    className="w-full ps-8 pe-3 py-2 font-mono border border-slate-200 dark:border-slate-700 rounded-lg bg-slate-50 dark:bg-slate-950"
                  />
                </div>
                <p className="mt-1 text-[10px] text-slate-500 dark:text-slate-400 leading-snug">
                  {L('ঐচ্ছিক: যোগাযোগের নম্বর। ফাঁকা রাখলেও হবে।', 'Optional phone number.')}
                </p>
              </div>
              <div>
                <label className="block font-medium mb-1">
                  {L('ঠিকানা / শহর / কাউন্টার', 'Location / Counter', 'पता / शहर / काउंटर', 'مقام / شہر / کاؤنٹر')}
                </label>
                <div className="relative">
                  <MapPin className="w-3.5 h-3.5 text-slate-400 absolute start-3 top-1/2 -translate-y-1/2" />
                  <input
                    maxLength={100}
                    value={myLocation}
                    onChange={(e) => setMyLocation(e.target.value)}
                    placeholder={L('গুলিস্তান, ঢাকা / কাউন্টার ১', 'City / Main Counter', 'शहर / मुख्य काउंटर', 'شہر / مین کاؤنٹر')}
                    className="w-full ps-8 pe-3 py-2 border border-slate-200 dark:border-slate-700 rounded-lg bg-slate-50 dark:bg-slate-950"
                  />
                </div>
                <p className="mt-1 text-[10px] text-slate-500 dark:text-slate-400 leading-snug">
                  {L('ঐচ্ছিক: আপনার শহর বা কাউন্টার নম্বর।', 'Optional location or counter.')}
                </p>
              </div>
              <div className="sm:col-span-2">
                <div className="flex items-center justify-between mb-1">
                  <label className="font-medium">
                    {L('বায়ো / নিজের সম্পর্কে', 'Bio / About Me', 'बायो / अपने बारे में', 'تعارف / اپنے بارے میں')}
                  </label>
                  <span className="text-[11px] font-mono tabular-nums text-slate-500 dark:text-slate-400">
                    {myBio.length}/300
                  </span>
                </div>
                <textarea
                  rows={2}
                  maxLength={300}
                  value={myBio}
                  onChange={(e) => setMyBio(e.target.value)}
                  placeholder={L('আপনার দোকানের দায়িত্ব, অভিজ্ঞতা বা সংক্ষিপ্ত পরিচিতি লিখুন...', 'Short introduction or role focus...', 'संक्षिप्त परिचय लिखें...', 'مختصر تعارف لکھیں...')}
                  className="w-full px-3 py-2 border border-slate-200 dark:border-slate-700 rounded-lg bg-slate-50 dark:bg-slate-950 resize-none"
                />
                <p className="mt-1 text-[10px] text-slate-500 dark:text-slate-400 leading-snug">
                  {L('ঐচ্ছিক: সংক্ষিপ্ত পরিচয়। ফাঁকা রাখলেও সমস্যা নেই।', 'Optional short bio.')}
                </p>
              </div>
            </div>

            {profileErr && <p className="text-red-600 font-medium">{profileErr}</p>}
            {profileMsg && <p className="text-emerald-600 font-medium">{profileMsg}</p>}

            <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
              <button
                type="submit"
                disabled={savingProfile || uploadingPhoto}
                className="inline-flex items-center gap-2 px-4 py-2 bg-slate-900 dark:bg-blue-600 text-white font-semibold rounded-lg disabled:opacity-50"
              >
                <Save className="w-3.5 h-3.5" />
                {savingProfile
                  ? t.loading
                  : L('প্রোফাইল আপডেট করুন', 'Update Profile', 'प्रोफ़ाइल अपडेट करें', 'پروفائل اپ ڈیٹ کریں')}
              </button>
              {canSelfDelete && (
                <button
                  type="button"
                  onClick={() => setDeleteAccountOpen(true)}
                  className="inline-flex items-center gap-1.5 text-xs font-semibold text-red-600 hover:text-red-700 dark:text-red-400 dark:hover:text-red-300"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                  <span>
                    {isShopOwnerAccount
                      ? L(
                          'সব ডাটাসহ অ্যাকাউন্ট বাতিল করুন',
                          'Delete Account & All Data',
                          'सारे डेटा सहित खाता हटाएँ',
                          'تمام ڈیٹا سمیت اکاؤنٹ حذف کریں'
                        )
                      : L('আমার অ্যাকাউন্ট বাতিল করুন', 'Delete My Account', 'मेरा खाता हटाएँ', 'میرا اکاؤنٹ حذف کریں')}
                  </span>
                </button>
              )}
            </div>
          </form>
          )}

          {settingsTab === 'users' && (
            <BiometricSettingsCard
              lang={lang}
              uid={uid}
              email={profile.email}
              displayName={profile.displayName}
              security={security}
              onSecurityUpdated={onSecurityUpdated}
              onChanged={onBiometricChanged}
              onLockNow={onLockNow}
            />
          )}

          {/* Shop & Memo Print Settings */}
          {settingsTab === 'store' && (
          <form
            onSubmit={handleSaveSettings}
            className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5 space-y-4 text-xs"
          >
            <div className="border-b border-slate-200 dark:border-slate-800 pb-3">
              <h3 className="text-sm font-semibold">
                {L(
                  'দোকানের নাম, দেশ ও প্রিন্ট মেমো কাস্টমাইজেশন',
                  'Store Branding, Country & Memo Customization',
                  'दुकान का नाम, देश और मेमो कस्टमाइज़ेशन',
                  'دکان کا نام، ملک اور میمو سیٹنگز'
                )}
              </h3>
              <p className="text-[11px] text-slate-500 mt-0.5">
                {L(
                  'নিজের দেশ, কারেন্সি, ইমপোর্ট উৎস (চীন/ভারত/পাকিস্তান/UAE/লোকাল), দোকানের নাম ও মেমোর লেখা পরিবর্তন করুন।',
                  'Configure country, currency, default import origin (China/India/Pakistan/UAE/Local), branding & invoice text.',
                  'अपना देश, मुद्रा, डिफ़ॉल्ट इम्पोर्ट स्रोत (चीन/भारत/पाकिस्तान/UAE/लोकल) और इनवॉइस टेक्स्ट सेट करें।',
                  'اپنا ملک، کرنسی، ڈیفالٹ امپورٹ ماخذ (چین/بھارت/پاکستان/UAE/لوکل) اور انوائس متن سیٹ کریں۔'
                )}
              </p>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              {/* Country, Currency & Import Origin */}
              <div className="sm:col-span-2 p-3 rounded-lg bg-blue-50/50 dark:bg-blue-950/20 border border-blue-200/80 dark:border-blue-900 grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block font-semibold text-slate-900 dark:text-white mb-1">
                    {L('দোকানের দেশ ও কারেন্সি', 'Store Country & Currency', 'दुकान का देश और मुद्रा', 'دکان کا ملک اور کرنسی')}
                  </label>
                  <select
                    disabled={!isActualAdmin}
                    value={countryCode}
                    onChange={(e) => {
                      const next = e.target.value as CountryCode;
                      setCountryCode(next);
                      const cp = getCountryPreset(next);
                      setVatLabel(cp.taxLabel);
                    }}
                    className="w-full px-3 py-2 border border-slate-200 dark:border-slate-700 rounded-lg bg-white dark:bg-slate-900 disabled:opacity-60 font-medium"
                  >
                    {COUNTRY_PRESETS.map((cp) => (
                      <option key={cp.code} value={cp.code}>
                        {cp.flag} {getCountryLabel(cp, lang)} ({cp.currencySymbol} {cp.currencyCode})
                      </option>
                    ))}
                  </select>
                  <p className="mt-1 text-[10px] text-slate-500 dark:text-slate-400 leading-snug">
                    {L('পুরো অ্যাপের টাকার চিহ্ন ও ট্যাক্সের নাম এখান থেকে ঠিক হয়।', 'Sets currency symbol & tax label across app.')}
                  </p>
                </div>
                <div>
                  <label className="block font-semibold text-slate-900 dark:text-white mb-1">
                    {L('ডিফল্ট ইমপোর্ট সোর্স', 'Default Import Origin', 'डिफ़ॉल्ट इम्पोर्ट स्रोत', 'ڈیفالٹ امپورٹ ماخذ')}
                  </label>
                  <select
                    disabled={!isActualAdmin}
                    value={defaultImportCountry}
                    onChange={(e) => {
                      const next = e.target.value as ImportOriginCode;
                      setDefaultImportCountry(next);
                      setDefaultImportCurrency(getImportOrigin(next).currencyCode);
                    }}
                    className="w-full px-3 py-2 border border-slate-200 dark:border-slate-700 rounded-lg bg-white dark:bg-slate-900 disabled:opacity-60 font-medium"
                  >
                    {IMPORT_ORIGINS.map((o) => (
                      <option key={o.code} value={o.code}>
                        {o.flag} {getOriginLabel(o, lang)} ({o.currencyCode})
                      </option>
                    ))}
                  </select>
                  <p className="mt-1 text-[10px] text-slate-500 dark:text-slate-400 leading-snug">
                    {L('লোকাল ব্যবসা হলে Local বাছুন; ইমপোর্ট করলে দেশ বাছুন।', 'Pick Local or your main import origin.')}
                  </p>
                </div>
              </div>

              <div className="sm:col-span-2 p-3 rounded-lg bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 space-y-2">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <label className="font-semibold text-slate-900 dark:text-white">
                    {L('ব্যবসার ধরন / ইন্ডাস্ট্রি (Multi-Business)', 'Business Type / Industry', 'व्यवसाय का प्रकार', 'کاروبار کی قسم')}
                  </label>
                  {isActualAdmin && (
                    <button
                      type="button"
                      onClick={() => {
                        const p = getBusinessPreset(businessType);
                        setTagline(p.taglineDefault);
                        setWholesaleMemoTitle(p.wholesaleTitle);
                        setRetailMemoTitle(p.retailTitle);
                        setWarrantyNotice(p.warrantyNoticeDefault);
                      }}
                      className="text-[11px] font-medium text-blue-600 hover:underline"
                    >
                      {L('এই ব্যবসার ডিফল্ট টেক্সট বসান', 'Apply preset defaults', 'डिफ़ॉल्ट टेक्स्ट लागू करें', 'ڈیفالٹ متن لگائیں')}
                    </button>
                  )}
                </div>
                <select
                  disabled={!isActualAdmin}
                  value={businessType}
                  onChange={(e) => setBusinessType(e.target.value as BusinessType)}
                  className="w-full px-3 py-2 border border-slate-200 dark:border-slate-700 rounded-lg bg-white dark:bg-slate-900 disabled:opacity-60 font-medium"
                >
                  {BUSINESS_PRESETS.map((preset) => (
                    <option key={preset.id} value={preset.id}>
                      {getPresetLabel(preset, lang)}
                    </option>
                  ))}
                </select>
                <p className="text-[11px] text-slate-500">
                  {getPresetDescription(getBusinessPreset(businessType), lang)}
                </p>
              </div>
              <div>
                <label className="block font-medium mb-1">Shop Name (English) *</label>
                <input
                  required
                  disabled={!isActualAdmin}
                  value={shopName}
                  onChange={(e) => setShopName(e.target.value)}
                  className="w-full px-3 py-2 border border-slate-200 dark:border-slate-700 rounded-lg bg-slate-50 dark:bg-slate-950 disabled:opacity-60"
                />
                <p className="mt-1 text-[10px] text-slate-500 dark:text-slate-400 leading-snug">
                  {L('আবশ্যক: মেমো ও ড্যাশবোর্ডে দোকানের প্রধান নাম।', 'Required: main store name printed on memos.')}
                </p>
              </div>
              <div>
                <label className="block font-medium mb-1">Shop Name (বাংলা)</label>
                <input
                  disabled={!isActualAdmin}
                  value={shopNameBn}
                  onChange={(e) => setShopNameBn(e.target.value)}
                  className="w-full px-3 py-2 border border-slate-200 dark:border-slate-700 rounded-lg bg-slate-50 dark:bg-slate-950 disabled:opacity-60"
                />
                <p className="mt-1 text-[10px] text-slate-500 dark:text-slate-400 leading-snug">
                  {L('ঐচ্ছিক: বাংলা মেমোতে দেখাবে। ফাঁকা রাখলেও হবে।', 'Optional local-script store name.')}
                </p>
              </div>
              <div className="sm:col-span-2">
                <label className="block font-medium mb-1">Market Address *</label>
                <input
                  required
                  disabled={!isActualAdmin}
                  value={address}
                  onChange={(e) => setAddress(e.target.value)}
                  className="w-full px-3 py-2 border border-slate-200 dark:border-slate-700 rounded-lg bg-slate-50 dark:bg-slate-950 disabled:opacity-60"
                />
                <p className="mt-1 text-[10px] text-slate-500 dark:text-slate-400 leading-snug">
                  {L('আবশ্যক: প্রিন্ট মেমোর শিরোনামে এই ঠিকানা দেখাবে।', 'Required: shop address printed on memos.')}
                </p>
              </div>
              <div>
                <label className="block font-medium mb-1">Hotline / Phone *</label>
                <input
                  required
                  disabled={!isActualAdmin}
                  value={phone}
                  onChange={(e) => setPhone(e.target.value)}
                  className="w-full px-3 py-2 font-mono border border-slate-200 dark:border-slate-700 rounded-lg bg-slate-50 dark:bg-slate-950 disabled:opacity-60"
                />
                <p className="mt-1 text-[10px] text-slate-500 dark:text-slate-400 leading-snug">
                  {L('আবশ্যক: ক্রেতা ও মেমোতে দেখানোর ফোন নম্বর।', 'Required: hotline shown on memos.')}
                </p>
              </div>
              <div>
                <label className="block font-medium mb-1">Trade License / BIN</label>
                <input
                  disabled={!isActualAdmin}
                  value={tradeLicense}
                  onChange={(e) => setTradeLicense(e.target.value)}
                  className="w-full px-3 py-2 font-mono border border-slate-200 dark:border-slate-700 rounded-lg bg-slate-50 dark:bg-slate-950 disabled:opacity-60"
                />
                <p className="mt-1 text-[10px] text-slate-500 dark:text-slate-400 leading-snug">
                  {L('ঐচ্ছিক: ট্যাক্স/লাইসেন্স নম্বর (মেমোতে ছাপবে)।', 'Optional tax/trade license number.')}
                </p>
              </div>
              <div>
                <label className="block font-medium mb-1">
                  {L(
                    `ডিফল্ট ইমপোর্ট রেট (${defaultImportCurrency} → ${curSym})`,
                    `Default Import Rate (${defaultImportCurrency} → ${curSym})`,
                    `डिफ़ॉल्ट इम्पोर्ट दर (${defaultImportCurrency} → ${curSym})`,
                    `ڈیفالٹ امپورٹ ریٹ (${defaultImportCurrency} → ${curSym})`
                  )}
                </label>
                <input
                  type="number"
                  step="0.05"
                  disabled={!isActualAdmin}
                  value={defaultRmbRate}
                  onChange={(e) => setDefaultRmbRate(Number(e.target.value) || 1)}
                  className="w-full px-3 py-2 font-mono border border-slate-200 dark:border-slate-700 rounded-lg bg-slate-50 dark:bg-slate-950 disabled:opacity-60"
                />
                <p className="mt-1 text-[10px] text-slate-500 dark:text-slate-400 leading-snug">
                  {L('নতুন পণ্যে FX দাম দিলে এই রেটে অটো কনভার্ট হবে।', 'Used to auto-calc landed cost from FX price.')}
                </p>
              </div>
              <div className="grid grid-cols-2 gap-2">
                <div>
                  <label className="block font-medium mb-1">Memo Prefix</label>
                  <input
                    required
                    maxLength={16}
                    disabled={!isActualAdmin}
                    value={memoPrefix}
                    onChange={(e) => setMemoPrefix(e.target.value.toUpperCase())}
                    placeholder="DP / INV"
                    className="w-full px-2.5 py-2 font-mono uppercase border border-slate-200 dark:border-slate-700 rounded-lg bg-slate-50 dark:bg-slate-950 disabled:opacity-60"
                  />
                  <p className="mt-1 text-[10px] text-slate-500 dark:text-slate-400 leading-snug">
                    {L('যেমন: HD-1001 এর শুরুতে থাকা অক্ষর।', 'Letters before memo number (e.g., HD).')}
                  </p>
                </div>
                <div>
                  <label className="block font-medium mb-1">Next Memo #</label>
                  <input
                    type="number"
                    min={1}
                    disabled={!isActualAdmin}
                    value={nextMemoSeq}
                    onChange={(e) => setNextMemoSeq(Number(e.target.value) || 1001)}
                    className="w-full px-2.5 py-2 font-mono border border-slate-200 dark:border-slate-700 rounded-lg bg-slate-50 dark:bg-slate-950 disabled:opacity-60"
                  />
                  <p className="mt-1 text-[10px] text-slate-500 dark:text-slate-400 leading-snug">
                    {L('পরের মেমোটি এই নম্বর থেকে শুরু হবে।', 'Starting number for next memo.')}
                  </p>
                </div>
              </div>
              <div className="sm:col-span-2">
                <label className="block font-medium mb-1">Tagline</label>
                <input
                  disabled={!isActualAdmin}
                  value={tagline}
                  onChange={(e) => setTagline(e.target.value)}
                  className="w-full px-3 py-2 border border-slate-200 dark:border-slate-700 rounded-lg bg-slate-50 dark:bg-slate-950 disabled:opacity-60"
                />
                <p className="mt-1 text-[10px] text-slate-500 dark:text-slate-400 leading-snug">
                  {L('ঐচ্ছিক: দোকানের নামের নিচে ছোট স্লোগান।', 'Optional subtitle printed under shop name.')}
                </p>
              </div>
              <div>
                <label className="block font-medium mb-1">Wholesale Memo Header</label>
                <input
                  maxLength={80}
                  disabled={!isActualAdmin}
                  value={wholesaleMemoTitle}
                  onChange={(e) => setWholesaleMemoTitle(e.target.value)}
                  placeholder="WHOLESALE MEMO / CHALLAN"
                  className="w-full px-3 py-2 border border-slate-200 dark:border-slate-700 rounded-lg bg-slate-50 dark:bg-slate-950 disabled:opacity-60"
                />
              </div>
              <div>
                <label className="block font-medium mb-1">Retail Memo Header</label>
                <input
                  maxLength={80}
                  disabled={!isActualAdmin}
                  value={retailMemoTitle}
                  onChange={(e) => setRetailMemoTitle(e.target.value)}
                  placeholder="RETAIL SALES MEMO"
                  className="w-full px-3 py-2 border border-slate-200 dark:border-slate-700 rounded-lg bg-slate-50 dark:bg-slate-950 disabled:opacity-60"
                />
              </div>
              <div className="sm:col-span-2">
                <label className="block font-medium mb-1">
                  bKash / Nagad / Bank Payment Line (Printed on Memos &amp; WhatsApp)
                </label>
                <input
                  maxLength={120}
                  disabled={!isActualAdmin}
                  value={paymentBkashNagad}
                  onChange={(e) => setPaymentBkashNagad(e.target.value)}
                  placeholder="bKash Merchant: 017XX-XXXXXX | Nagad: 017XX-XXXXXX"
                  className="w-full px-3 py-2 border border-slate-200 dark:border-slate-700 rounded-lg bg-slate-50 dark:bg-slate-950 disabled:opacity-60"
                />
                <p className="mt-1 text-[10px] text-slate-500 dark:text-slate-400 leading-snug">
                  {L('ঐচ্ছিক: মেমো ও হোয়াটসঅ্যাপ মেসেজে ক্রেতা এই নম্বরে টাকা পাঠাবে।', 'Optional payment info shown on memos & WhatsApp.')}
                </p>
              </div>
              <div>
                <label className="block font-medium mb-1">Left Signature Label</label>
                <input
                  maxLength={60}
                  disabled={!isActualAdmin}
                  value={signLeftLabel}
                  onChange={(e) => setSignLeftLabel(e.target.value)}
                  className="w-full px-3 py-2 border border-slate-200 dark:border-slate-700 rounded-lg bg-slate-50 dark:bg-slate-950 disabled:opacity-60"
                />
              </div>
              <div>
                <label className="block font-medium mb-1">Right Signature Label</label>
                <input
                  maxLength={60}
                  disabled={!isActualAdmin}
                  value={signRightLabel}
                  onChange={(e) => setSignRightLabel(e.target.value)}
                  className="w-full px-3 py-2 border border-slate-200 dark:border-slate-700 rounded-lg bg-slate-50 dark:bg-slate-950 disabled:opacity-60"
                />
              </div>
              <div className="sm:col-span-2">
                <label className="block font-medium mb-1">Memo Warranty Notice</label>
                <textarea
                  rows={3}
                  maxLength={400}
                  disabled={!isActualAdmin}
                  value={warrantyNotice}
                  onChange={(e) => setWarrantyNotice(e.target.value)}
                  className="w-full px-3 py-2 border border-slate-200 dark:border-slate-700 rounded-lg bg-slate-50 dark:bg-slate-950 disabled:opacity-60"
                />
                <p className="mt-1 text-[10px] text-slate-500 dark:text-slate-400 leading-snug">
                  {L('ঐচ্ছিক: মেমোর নিচে ওয়ারেন্টি শর্তাবলি হিসেবে ছাপবে।', 'Optional warranty rules printed at memo bottom.')}
                </p>
              </div>
              <div className="sm:col-span-2">
                <label className="block font-medium mb-1">Memo Footer Greeting</label>
                <input
                  maxLength={250}
                  disabled={!isActualAdmin}
                  value={memoFooterText}
                  onChange={(e) => setMemoFooterText(e.target.value)}
                  placeholder="Thank you for your business! / আবার আসবেন!"
                  className="w-full px-3 py-2 border border-slate-200 dark:border-slate-700 rounded-lg bg-slate-50 dark:bg-slate-950 disabled:opacity-60"
                />
                <p className="mt-1 text-[10px] text-slate-500 dark:text-slate-400 leading-snug">
                  {L('ঐচ্ছিক: মেমোর একদম নিচে ধন্যবাদ বার্তা।', 'Optional greeting line at footer.')}
                </p>
              </div>

              {/* Advanced Inventory: VAT / Tax, Dealer Tiers & Loyalty Points */}
              <div className="sm:col-span-2 pt-3 mt-1 border-t border-slate-200 dark:border-slate-800 space-y-3">
                <div className="font-semibold text-slate-900 dark:text-white text-xs">
                  {L(
                    'অ্যাডভান্সড প্রাইসিং: ভ্যাট/ট্যাক্স, ডিলার টিয়ার ও লয়ালটি পয়েন্ট',
                    'Advanced Pricing: VAT/GST/Tax, Dealer Tiers & Loyalty Points',
                    'उन्नत मूल्य निर्धारण: GST/टैक्स, डीलर टियर और लॉयल्टी पॉइंट्स',
                    'ایڈوانسڈ پرائسنگ: ٹیکس/GST، ڈیلر ٹیئر اور لائلٹی پوائنٹس'
                  )}
                </div>

                {/* VAT / Tax */}
                <div className="p-3 rounded-lg bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 space-y-2">
                  <label className="inline-flex items-center gap-2 cursor-pointer font-medium">
                    <input
                      type="checkbox"
                      disabled={!isActualAdmin}
                      checked={vatEnabled}
                      onChange={(e) => setVatEnabled(e.target.checked)}
                      className="rounded border-slate-300"
                    />
                    <span>{L('POS মেমোতে ঐচ্ছিক ভ্যাট / ট্যাক্স চালু করুন', 'Enable Optional VAT / GST / Tax on POS', 'POS मेमो पर वैकल्पिक GST / टैक्स चालू करें', 'POS میمو پر اختیاری ٹیکس / GST فعال کریں')}</span>
                  </label>
                  {vatEnabled && (
                    <div className="grid grid-cols-2 gap-2 pt-1">
                      <div>
                        <label className="block text-[11px] text-slate-500 mb-0.5">Label (e.g. VAT / GST)</label>
                        <input
                          maxLength={24}
                          disabled={!isActualAdmin}
                          value={vatLabel}
                          onChange={(e) => setVatLabel(e.target.value)}
                          className="w-full px-2.5 py-1.5 border border-slate-200 dark:border-slate-700 rounded bg-white dark:bg-slate-900"
                        />
                        <p className="mt-1 text-[10px] text-slate-500 dark:text-slate-400 leading-snug">
                          {L('মেমোতে ট্যাক্সের নাম (যেমন: VAT / GST)।', 'Tax label printed on memos.')}
                        </p>
                      </div>
                      <div>
                        <label className="block text-[11px] text-slate-500 mb-0.5">Rate (%)</label>
                        <input
                          type="number"
                          min={0}
                          max={100}
                          step="0.5"
                          disabled={!isActualAdmin}
                          value={vatPercent}
                          onChange={(e) => setVatPercent(Number(e.target.value) || 0)}
                          className="w-full px-2.5 py-1.5 font-mono border border-slate-200 dark:border-slate-700 rounded bg-white dark:bg-slate-900"
                        />
                        <p className="mt-1 text-[10px] text-slate-500 dark:text-slate-400 leading-snug">
                          {L('কত শতাংশ ট্যাক্স যোগ হবে (যেমন: 5)।', 'Percentage added when enabled.')}
                        </p>
                      </div>
                    </div>
                  )}
                </div>

                {/* Dealer Tier Pricing */}
                <div className="p-3 rounded-lg bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 space-y-2">
                  <div className="font-medium text-slate-700 dark:text-slate-300">
                    {L(
                      'ডিলার টিয়ার অটো রেট (+ মানে ডিসকাউন্ট, - মানে বাড়তি %)',
                      'Auto Tier Pricing Adjustment (+% discount, -% markup vs Wholesale)',
                      'डीलर टियर ऑटो रेट (+% छूट, -% अतिरिक्त शुल्क)',
                      'ڈیلر ٹیئر آٹو ریٹ (+% رعایت، -% اضافی چارج)'
                    )}
                  </div>
                  <div className="grid grid-cols-2 gap-2">
                    <div>
                      <label className="block text-[11px] text-slate-500 mb-0.5">Sub-Dealer (%)</label>
                      <input
                        type="number"
                        min={-50}
                        max={50}
                        step="0.5"
                        disabled={!isActualAdmin}
                        value={subDealerDiscountPct}
                        onChange={(e) => setSubDealerDiscountPct(Number(e.target.value) || 0)}
                        className="w-full px-2.5 py-1.5 font-mono border border-slate-200 dark:border-slate-700 rounded bg-white dark:bg-slate-900"
                      />
                      <p className="mt-1 text-[10px] text-slate-500 dark:text-slate-400 leading-snug">
                        {L('+ দিলে ছাড়, - দিলে বাড়তি চার্জ; 0 = পাইকারি রেট।', '+ for discount, - for markup; 0 = normal rate.')}
                      </p>
                    </div>
                    <div>
                      <label className="block text-[11px] text-slate-500 mb-0.5">Technician (%)</label>
                      <input
                        type="number"
                        min={-50}
                        max={50}
                        step="0.5"
                        disabled={!isActualAdmin}
                        value={technicianDiscountPct}
                        onChange={(e) => setTechnicianDiscountPct(Number(e.target.value) || 0)}
                        className="w-full px-2.5 py-1.5 font-mono border border-slate-200 dark:border-slate-700 rounded bg-white dark:bg-slate-900"
                      />
                      <p className="mt-1 text-[10px] text-slate-500 dark:text-slate-400 leading-snug">
                        {L('টেকনিশিয়ানদের জন্য অটো ছাড় বা বাড়তি %।', 'Auto adjustment for technicians.')}
                      </p>
                    </div>
                  </div>
                </div>

                {/* Customer Loyalty Points */}
                <div className="p-3 rounded-lg bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 space-y-2">
                  <label className="inline-flex items-center gap-2 cursor-pointer font-medium">
                    <input
                      type="checkbox"
                      disabled={!isActualAdmin}
                      checked={loyaltyEnabled}
                      onChange={(e) => setLoyaltyEnabled(e.target.checked)}
                      className="rounded border-slate-300"
                    />
                    <span>{L('কাস্টমার লয়ালটি / রিওয়ার্ড পয়েন্ট চালু করুন', 'Enable Customer Loyalty / Reward Points', 'ग्राहक लॉयल्टी / रिवॉर्ड पॉइंट चालू करें', 'کسٹمر لائلٹی / ریوارڈ پوائنٹس فعال کریں')}</span>
                  </label>
                  {loyaltyEnabled && (
                    <div className="grid grid-cols-2 gap-2 pt-1">
                      <div>
                        <label className="block text-[11px] text-slate-500 mb-0.5">{curSym} spent per 1 pt</label>
                        <input
                          type="number"
                          min={1}
                          disabled={!isActualAdmin}
                          value={loyaltySpendPerPoint}
                          onChange={(e) => setLoyaltySpendPerPoint(Number(e.target.value) || 100)}
                          className="w-full px-2.5 py-1.5 font-mono border border-slate-200 dark:border-slate-700 rounded bg-white dark:bg-slate-900"
                        />
                        <p className="mt-1 text-[10px] text-slate-500 dark:text-slate-400 leading-snug">
                          {L('কত টাকা কিনলে ক্রেতা ১ পয়েন্ট পাবেন।', 'Amount spent to earn 1 point.')}
                        </p>
                      </div>
                      <div>
                        <label className="block text-[11px] text-slate-500 mb-0.5">1 pt redeem value ({curSym})</label>
                        <input
                          type="number"
                          min={0.1}
                          step="0.5"
                          disabled={!isActualAdmin}
                          value={loyaltyPointValueBdt}
                          onChange={(e) => setLoyaltyPointValueBdt(Number(e.target.value) || 1)}
                          className="w-full px-2.5 py-1.5 font-mono border border-slate-200 dark:border-slate-700 rounded bg-white dark:bg-slate-900"
                        />
                        <p className="mt-1 text-[10px] text-slate-500 dark:text-slate-400 leading-snug">
                          {L('১ পয়েন্ট ভাঙালে ক্রেতা কত টাকা ছাড় পাবেন।', 'Cash discount value per 1 point.')}
                        </p>
                      </div>
                    </div>
                  )}
                </div>

                {/* Installments / Payment Terms */}
                <div className="p-3 rounded-lg bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 space-y-1">
                  <label className="inline-flex items-center gap-2 cursor-pointer font-medium">
                    <input
                      type="checkbox"
                      disabled={!isActualAdmin}
                      checked={installmentEnabled}
                      onChange={(e) => setInstallmentEnabled(e.target.checked)}
                      className="rounded border-slate-300"
                    />
                    <span>
                      {L(
                        'কিস্তি / পেমেন্ট শিডিউল (EMI / Payment Terms) চালু করুন',
                        'Enable Installments / Payment Terms (EMI)'
                      )}
                    </span>
                  </label>
                  <p className="text-[10px] text-slate-500 dark:text-slate-400 leading-snug ps-6">
                    {L(
                      'চালু থাকলে POS মেমোতে বাকি টাকা ধাপে ধাপে ভাগ করা, সার্ভিস চার্জ ও জামিনদার যোগ করা এবং আলাদা কিস্তি ট্যাব দেখা যাবে। বন্ধ রাখলে স্ক্রিন আরও হালকা থাকবে।',
                      'Allows splitting due memos into scheduled installments with optional service charge and guarantor info.'
                    )}
                  </p>
                </div>
              </div>
            </div>

            {/* Live Compact Memo Preview */}
            <div className="p-3.5 rounded-lg bg-slate-50 dark:bg-slate-950 border border-dashed border-slate-300 dark:border-slate-700 space-y-2 text-[11px]">
              <div className="flex items-start justify-between gap-2 border-b border-slate-200 dark:border-slate-800 pb-2">
                <div>
                  <div className="font-bold text-slate-900 dark:text-white text-xs">
                    {shopName || 'Your Store Name'}
                  </div>
                  {shopNameBn && <div className="text-slate-600 dark:text-slate-400">{shopNameBn}</div>}
                  <div className="text-slate-500">{phone}</div>
                </div>
                <div className="text-right">
                  <span className="inline-block px-2 py-0.5 bg-slate-900 text-white text-[10px] font-semibold">
                    {wholesaleMemoTitle || 'WHOLESALE MEMO / CHALLAN'}
                  </span>
                  <div className="font-mono font-bold mt-0.5">
                    {(memoPrefix || 'DP').toUpperCase()}-{nextMemoSeq || 1001}
                  </div>
                </div>
              </div>
              {paymentBkashNagad && (
                <div className="font-mono text-slate-700 dark:text-slate-300">
                  Pay: {paymentBkashNagad}
                </div>
              )}
              <div className="flex justify-between pt-2 text-[10px] text-slate-500">
                <span>{signLeftLabel || 'Customer Signature'}</span>
                <span className="font-medium text-slate-700 dark:text-slate-300">
                  {memoFooterText || 'Thank you!'}
                </span>
                <span>{signRightLabel || 'Authorized Signature'}</span>
              </div>
            </div>

            {savedMsg && <p className="text-emerald-600 font-medium">{savedMsg}</p>}

            {isActualAdmin && (
              <button
                type="submit"
                disabled={saving}
                className="inline-flex items-center gap-2 px-5 py-2.5 bg-blue-600 hover:bg-blue-700 text-white font-semibold rounded-lg disabled:opacity-50"
              >
                <Save className="w-4 h-4" />
                {saving ? t.loading : t.save}
              </button>
            )}
          </form>
          )}
        </div>

        {/* User Roles & Pre-Approve Invites */}
        {settingsTab === 'users' && (
        <div className="xl:col-span-6 space-y-6">
          {isActualAdmin && (
            <form
              onSubmit={handleCreateInvite}
              className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5 space-y-3 text-xs"
            >
              <div className="flex items-center gap-2 font-semibold text-sm">
                <MailPlus className="w-4 h-4 text-blue-600" />
                <span>
                  {L(
                    'স্টাফ / ব্রাঞ্চ হেড ইমেইল প্রি-অ্যাপ্রুভ করুন',
                    'Pre-Approve Branch Head, Staff or Co-Admin',
                    'स्टाफ / ब्रांच हेड ईमेल पहले से स्वीकृत करें',
                    'اسٹاف / برانچ ہیڈ ای میل پہلے سے منظور کریں'
                  )}
                </span>
              </div>
              <p className="text-slate-500">
                {L(
                  'এখানে ইমেইল ও ব্রাঞ্চ সিলেক্ট করে রাখলে ওই ইউজার Google দিয়ে লগইন করার সাথে সাথেই ওই ব্রাঞ্চে অ্যাক্সেস পেয়ে যাবে (বাকি খাতা, টাকা আদায় ও POS সব সেবা একই দোকানের সাথে যুক্ত থাকবে)।',
                  'Pre-approved users automatically join your shop on first Google sign-in. Assign a branch to lock their POS to that branch while keeping shared due khata & payment collection.',
                  'पहले से स्वीकृत उपयोगकर्ता पहली बार Google लॉगिन करते ही जुड़ जाएंगे। किसी शाखा में लॉक करने पर POS उसी शाखा का स्टॉक काटेगा।',
                  'پہلے سے منظور شدہ صارفین پہلی بار Google لاگ ان پر شامل ہو جائیں گے۔ برانچ منتخب کرنے پر ان کا POS اسی برانچ سے اسٹاک کاٹے گا۔'
                )}
              </p>
              <div className="flex flex-wrap gap-2">
                <input
                  type="email"
                  required
                  value={inviteEmail}
                  onChange={(e) => setInviteEmail(e.target.value)}
                  placeholder="branchhead@gmail.com"
                  className="flex-1 min-w-[180px] px-3 py-2 border border-slate-200 dark:border-slate-700 rounded-lg bg-slate-50 dark:bg-slate-950"
                />
                <select
                  value={inviteRole}
                  onChange={(e) => setInviteRole(e.target.value as UserRole)}
                  className="px-3 py-2 border border-slate-200 dark:border-slate-700 rounded-lg bg-slate-50 dark:bg-slate-950"
                >
                  <option value="staff">Staff / POS</option>
                  <option value="admin">Admin</option>
                </select>
                {branches.length > 0 && (
                  <select
                    value={inviteBranchId}
                    onChange={(e) => setInviteBranchId(e.target.value)}
                    aria-label={L('ব্রাঞ্চ নির্ধারণ করুন', 'Assign branch', 'शाखा चुनें', 'برانچ منتخب کریں')}
                    className="px-3 py-2 border border-slate-200 dark:border-slate-700 rounded-lg bg-slate-50 dark:bg-slate-950 max-w-[200px]"
                  >
                    <option value="">
                      {L('সব ব্রাঞ্চ / মেইন', 'All Branches', 'सभी शाखाएं', 'تمام برانچز')}
                    </option>
                    {branches.map((b) => (
                      <option key={b.id} value={b.id}>
                        {b.name}
                      </option>
                    ))}
                  </select>
                )}
                <button
                  type="submit"
                  disabled={inviting}
                  className="px-4 py-2 bg-blue-600 hover:bg-blue-700 text-white font-semibold rounded-lg disabled:opacity-50"
                >
                  {inviting ? t.loading : 'Pre-Approve'}
                </button>
              </div>

              {invites.length > 0 && (
                <div className="pt-2 divide-y divide-slate-100 dark:divide-slate-800">
                  {invites.map((inv) => (
                    <div
                      key={inv.id}
                      className="py-2 flex items-center justify-between gap-2"
                    >
                      <div className="min-w-0">
                        <span className="font-mono font-medium">{inv.email}</span>
                        <span className="ms-2 text-slate-500 uppercase">· {inv.role}</span>
                        {inv.assignedBranchName && (
                          <span className="ms-2 text-blue-600 dark:text-blue-400 font-medium">
                            · {inv.assignedBranchName}
                          </span>
                        )}
                      </div>
                      <button
                        type="button"
                        onClick={async () => {
                          await deleteStaffInvite(inv.id);
                          await loadUsersAndInvites();
                        }}
                        className="p-1 text-red-500 hover:bg-red-50 dark:hover:bg-red-950/30 rounded"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  ))}
                </div>
              )}
            </form>
          )}

          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden">
            <div className="px-5 py-4 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between">
              <h3 className="text-sm font-semibold flex items-center gap-2">
                <Users className="w-4 h-4 text-blue-600" />
                {L('অ্যাডমিন ও স্টাফ ইউজার রোল', 'Registered Users & Approval', 'एडमिन और स्टाफ भूमिकाएं', 'ایڈمن اور اسٹاف صارفین')}
              </h3>
              <span className="text-xs text-slate-500">{users.length} accounts</span>
            </div>

            {isActualAdmin ? (
              <div className="divide-y divide-slate-100 dark:divide-slate-800 text-xs">
                {users.map((u) => {
                  const isRoot = isSuperAdminEmail(u.email) || u.uid === uid;
                  return (
                    <div
                      key={u.uid}
                      className="px-5 py-3.5 flex flex-wrap items-center justify-between gap-3"
                    >
                      <div className="flex items-start gap-3 min-w-0">
                        <UserAvatar
                          photoUrl={u.photoUrl}
                          name={u.displayName}
                          size="sm"
                        />
                        <div className="min-w-0">
                          <div className="font-semibold text-slate-900 dark:text-white truncate">
                            {u.displayName} {u.uid === uid ? '(You)' : ''}
                          </div>
                          <div className="text-[11px] font-mono text-slate-500 truncate">
                            {u.email}
                            {u.phone ? ` · ${u.phone}` : ''}
                            {u.assignedBranchName ? ` · Branch: ${u.assignedBranchName}` : ''}
                          </div>
                          {(u.designation || u.bio) && (
                            <div className="text-[11px] text-slate-500 mt-0.5 truncate max-w-xs">
                              {u.designation}
                              {u.designation && u.bio ? ' · ' : ''}
                              {u.bio}
                            </div>
                          )}
                        </div>
                      </div>

                      <div className="flex flex-wrap items-center gap-2">
                        {branches.length > 0 && !isRoot && (
                          <select
                            value={u.assignedBranchId || ''}
                            onChange={(e) =>
                              handleRoleChange(u, u.role, u.active, e.target.value)
                            }
                            aria-label={L('ব্রাঞ্চ পরিবর্তন করুন', 'Assign branch', 'शाखा बदलें', 'برانچ تبدیل کریں')}
                            className="px-2.5 py-1.5 border border-slate-200 dark:border-slate-700 rounded-lg bg-slate-50 dark:bg-slate-950 max-w-[160px]"
                          >
                            <option value="">
                              {L('সব ব্রাঞ্চ', 'All Branches', 'सभी शाखाएं', 'تمام برانچز')}
                            </option>
                            {branches.map((b) => (
                              <option key={b.id} value={b.id}>
                                {b.name}
                              </option>
                            ))}
                          </select>
                        )}
                        <select
                          disabled={isRoot}
                          value={u.role}
                          onChange={(e) =>
                            handleRoleChange(u, e.target.value as UserRole, u.active)
                          }
                          className="px-2.5 py-1.5 border border-slate-200 dark:border-slate-700 rounded-lg bg-slate-50 dark:bg-slate-950 disabled:opacity-60"
                        >
                          <option value="staff">Staff / POS</option>
                          <option value="admin">Admin</option>
                        </select>
                        <button
                          type="button"
                          disabled={isRoot}
                          onClick={() => handleRoleChange(u, u.role, !u.active)}
                          className={`inline-flex items-center gap-1 px-3 py-1.5 rounded-lg font-semibold disabled:opacity-50 ${
                            u.active
                              ? 'bg-emerald-50 dark:bg-emerald-950/40 text-emerald-700 dark:text-emerald-300 border border-emerald-200 dark:border-emerald-800'
                              : 'bg-amber-600 text-white'
                          }`}
                        >
                          <UserCheck className="w-3.5 h-3.5" />
                          {u.active ? 'Active' : 'Approve Now'}
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>
            ) : (
              <div className="p-6 text-xs text-slate-500">
                Only Administrators can modify user roles or shop configuration.
              </div>
            )}
          </div>
        </div>
        )}
      </div>
      )}

      {/* Google Drive & Master Merge Backup Card */}
      {settingsTab === 'tools' && onOpenDriveBackup && (
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5 flex flex-wrap items-center justify-between gap-4 text-xs">
          <div className="flex items-start gap-3">
            <div className="w-10 h-10 rounded-xl bg-emerald-600 text-white flex items-center justify-center shrink-0">
              <CloudUpload className="w-5 h-5" />
            </div>
            <div className="space-y-0.5">
              <div className="font-bold text-slate-900 dark:text-white text-sm">
                {L('Google Drive ও মাস্টার ডাটা ব্যাকআপ (Merge)', 'Google Drive & Master Backup (Merge)', 'Google Drive और मास्टर बैकअप', 'Google Drive اور ماسٹر بیک اپ')}
              </div>
              <p className="text-slate-500">
                {L(
                  `আপনার লগইন করা Gmail (${profile.email}) এর Google Drive-এ এক ফাইলেই আগের ব্যাকআপের সাথে নতুন ডাটা মার্জ করে রাখুন, অথবা মাস্টার JSON সেভ করুন।`,
                  `Merge & save your store backup directly inside your Google Drive (${profile.email}) or download a Master JSON file anytime.`,
                  `अपने Google Drive (${profile.email}) में डेटा मर्ज करके बैकअप सेव करें या मास्टर JSON डाउनलोड करें।`,
                  `اپنے Google Drive (${profile.email}) میں ڈیٹا مرج کر کے بیک اپ محفوظ کریں یا ماسٹر JSON ڈاؤن لوڈ کریں۔`
                )}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onOpenDriveBackup}
            className="min-h-[42px] inline-flex items-center gap-2 px-4 py-2 bg-emerald-600 hover:bg-emerald-700 text-white font-semibold rounded-xl"
          >
            <CloudUpload className="w-4 h-4" />
            <span>{L('Google Drive ব্যাকআপ', 'Open Drive Backup', 'Drive बैकअप खोलें', 'Drive بیک اپ کھولیں')}</span>
          </button>
        </div>
      )}

      {/* Mobile APK Download Card (EXE / Build Kit visible strictly to Super Admin) */}
      {settingsTab === 'tools' && (
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5 flex flex-wrap items-center justify-between gap-4 text-xs">
          <div className="flex items-start gap-3">
            <div className="w-10 h-10 rounded-xl bg-blue-600 text-white flex items-center justify-center shrink-0">
              <Smartphone className="w-5 h-5" />
            </div>
            <div className="space-y-0.5">
              <div className="font-bold text-slate-900 dark:text-white text-sm">
                {isSuperAdmin
                  ? L('মোবাইল অ্যাপ (Android APK / PWA) ও ডেস্কটপ EXE বিল্ড কিট', 'Mobile App (Android APK) & Desktop EXE Builder Kit', 'मोबाइल ऐप और डेस्कटॉप EXE किट', 'موبائل ایپ اور ڈیسک ٹاپ EXE کٹ')
                  : L('Android মোবাইল অ্যাপ (APK)', 'Android Mobile App (APK)', 'Android मोबाइल ऐप (APK)', 'Android موبائل ایپ (APK)')}
              </div>
              <p className="text-slate-500">
                {isSuperAdmin
                  ? L('সুপার অ্যাডমিনের জন্য APK তৈরি, PWABuilder ও Windows EXE বিল্ড কিট।', 'Admin-only APK tools, PWABuilder & Windows EXE builder kit.', 'एडमिन के लिए APK टूल्स व Windows EXE बिल्ड किट।', 'ایڈمن کے لیے APK ٹولز اور Windows EXE بلڈ کٹ۔')
                  : L('ফোনে সরাসরি HishabDesk Android APK ডাউনলোড করুন।', 'Download the HishabDesk Android APK directly to your phone.', 'फ़ोन पर सीधे HishabDesk Android APK डाउनलोड करें।', 'فون پر براہ راست HishabDesk Android APK ڈاؤن لوڈ کریں۔')}
              </p>
            </div>
          </div>
          {isSuperAdmin && onOpenInstallModal ? (
            <button
              type="button"
              onClick={onOpenInstallModal}
              className="min-h-[42px] inline-flex items-center gap-2 px-4 py-2 bg-blue-600 hover:bg-blue-700 text-white font-semibold rounded-xl whitespace-nowrap"
            >
              <Download className="w-4 h-4" />
              <span>{L('অ্যাডমিন অ্যাপ কিট (APK / EXE)', 'Open Admin App Kit', 'एडमिन ऐप किट खोलें', 'ایڈمن ایپ کٹ کھولیں')}</span>
            </button>
          ) : (
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={() => {
                  void triggerApkDownload(() => onOpenInstallModal?.());
                }}
                className="min-h-[42px] inline-flex items-center gap-2 px-3.5 py-2 bg-blue-600 hover:bg-blue-700 text-white font-semibold rounded-xl whitespace-nowrap"
              >
                <Download className="w-4 h-4" />
                <span>{L('Android APK', 'Android APK', 'Android APK', 'Android APK')}</span>
              </button>
              <button
                type="button"
                onClick={() => {
                  void triggerExeDownload(() => onOpenInstallModal?.());
                }}
                className="min-h-[42px] inline-flex items-center gap-2 px-3.5 py-2 bg-slate-900 hover:bg-slate-800 dark:bg-slate-800 dark:hover:bg-slate-700 text-white font-semibold rounded-xl whitespace-nowrap"
              >
                <Download className="w-4 h-4" />
                <span>{L('Windows EXE', 'Windows EXE', 'Windows EXE', 'Windows EXE')}</span>
              </button>
              <a
                href={RELEASES_PAGE_URL}
                target="_blank"
                rel="noopener noreferrer"
                className="min-h-[42px] inline-flex items-center gap-1.5 px-3 py-2 border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 font-semibold rounded-xl whitespace-nowrap"
              >
                <span>{L('রিলিজ পেজ', 'Releases', 'रिलीज़', 'ریلیز')}</span>
              </a>
            </div>
          )}
        </div>
      )}

      {/* Danger Zone — Permanent Account & Data Deletion */}
      {settingsTab === 'tools' && canSelfDelete && (
        <div className="bg-red-50/60 dark:bg-red-950/20 border border-red-200 dark:border-red-900/80 rounded-xl p-5 flex flex-wrap items-center justify-between gap-4 text-xs">
          <div className="flex items-start gap-3">
            <div className="w-10 h-10 rounded-xl bg-red-600 text-white flex items-center justify-center shrink-0">
              <AlertTriangle className="w-5 h-5" />
            </div>
            <div className="space-y-1 max-w-2xl">
              <div className="font-bold text-red-900 dark:text-red-200 text-sm">
                {isShopOwnerAccount
                  ? L(
                      'অ্যাকাউন্ট ও সমস্ত ডাটা স্থায়ীভাবে বাতিল করুন (Danger Zone)',
                      'Danger Zone — Delete Account & All Store Data',
                      'खतरा क्षेत्र — सारे डेटा सहित खाता हटाएँ',
                      'خطرناک زون — تمام ڈیٹا سمیت اکاؤنٹ حذف کریں'
                    )
                  : L(
                      'ব্যক্তিগত অ্যাকাউন্ট বাতিল করুন (Danger Zone)',
                      'Danger Zone — Delete My Account',
                      'खतरा क्षेत्र — मेरा खाता हटाएँ',
                      'خطرناک زون — میرا اکاؤنٹ حذف کریں'
                    )}
              </div>
              <p className="text-red-800/85 dark:text-red-300/90 leading-relaxed">
                {isShopOwnerAccount
                  ? L(
                      'ডাটাবেস থেকে আপনার দোকানের সকল প্রোডাক্ট, মেমো, ডিলার, ক্যাশবুক, সেটিংস ও লগইন অ্যাকাউন্ট স্থায়ীভাবে মুছে যাবে। পরে এই একই Gmail দিয়ে আবার একদম নতুন অ্যাকাউন্ট খুলতে পারবেন।',
                      'Permanently removes all products, memos, dealers, cashbook, settings, and your login account from the database. You can sign up fresh anytime using the same Gmail.',
                      'डेटाबेस से दुकान का सारा डेटा व आपका लॉगिन खाता स्थायी रूप से हट जाएगा। बाद में इसी Gmail से नया खाता बना सकते हैं।',
                      'ڈیٹا بیس سے دکان کا تمام ڈیٹا اور آپ کا لاگ ان اکاؤنٹ مستقل طور پر حذف ہو جائے گا۔ بعد میں اسی Gmail سے نیا اکاؤنٹ بنا سکتے ہیں۔'
                    )
                  : L(
                      'শুধু আপনার ব্যক্তিগত প্রোফাইল ও লগইন অ্যাকাউন্ট মুছে যাবে — দোকানের মূল ডাটা সুরক্ষিত থাকবে। পরে একই Gmail দিয়ে আবার নতুন করে জয়েন বা অ্যাকাউন্ট খুলতে পারবেন।',
                      'Only your personal profile and login account will be deleted — the store data stays safe. You can re-register anytime using the same Gmail.',
                      'केवल आपकी प्रोफ़ाइल और लॉगिन खाता हटेगा — मुख्य दुकान का डेटा सुरक्षित रहेगा। बाद में इसी Gmail से नया खाता बना सकते हैं।',
                      'صرف آپ کا ذاتی پروفائل اور لاگ ان اکاؤنٹ حذف ہوگا — مرکزی دکان کا ڈیٹا محفوظ رہے گا۔ بعد میں اسی Gmail سے نیا اکاؤنٹ بنا سکتے ہیں۔'
                    )}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={() => setDeleteAccountOpen(true)}
            className="min-h-[42px] inline-flex items-center gap-2 px-4 py-2 bg-red-600 hover:bg-red-700 text-white font-semibold rounded-xl whitespace-nowrap"
          >
            <Trash2 className="w-4 h-4" />
            <span>
              {isShopOwnerAccount
                ? L('অ্যাকাউন্ট বাতিল করুন', 'Delete Account', 'खाता हटाएँ', 'اکاؤنٹ حذف کریں')
                : L('আমার অ্যাকাউন্ট মুছুন', 'Delete My Account', 'मेरा खाता हटाएँ', 'میرا اکاؤنٹ حذف کریں')}
            </span>
          </button>
        </div>
      )}

      {/* Help Desk Phone & WhatsApp Support Card */}
      {settingsTab === 'support' && (
      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5 flex flex-wrap items-center justify-between gap-4 text-xs">
        <div className="flex items-start gap-3">
          <div className="w-10 h-10 rounded-xl bg-slate-900 dark:bg-emerald-600 text-white flex items-center justify-center shrink-0">
            <Headphones className="w-5 h-5" />
          </div>
          <div className="space-y-0.5">
            <div className="font-bold text-slate-900 dark:text-white text-sm">
              {L('HishabDesk হেল্প ডেস্ক — কল ও WhatsApp সাপোর্ট', 'HishabDesk Help Desk — Phone & WhatsApp Support', 'HishabDesk हेल्प डेस्क — कॉल और WhatsApp सहायता', 'HishabDesk ہیلپ ڈیسک — کال اور WhatsApp سپورٹ')}
            </div>
            <div className="text-slate-500">
              {L('সাপোর্ট নম্বর ও পেমেন্ট:', 'Support Hotline & Payment Number:', 'सहायता और भुगतान नंबर:', 'سپورٹ اور ادائیگی نمبر:')}{' '}
              <strong className="font-mono tabular-nums text-slate-900 dark:text-white">
                {SUPPORT_PHONE_RAW}
              </strong>{' '}
              ({SUPPORT_PHONE_DISPLAY})
            </div>
          </div>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <a
            href={SUPPORT_TEL_HREF}
            className="min-h-[40px] inline-flex items-center gap-1.5 px-3.5 py-2 border border-slate-200 dark:border-slate-700 rounded-xl font-semibold hover:bg-slate-50 dark:hover:bg-slate-800"
          >
            <PhoneCall className="w-3.5 h-3.5 text-blue-600" />
            <span>{L('কল করুন', 'Call Support', 'कॉल करें', 'کال کریں')}</span>
          </a>
          <a
            href={SUPPORT_WHATSAPP_HREF}
            target="_blank"
            rel="noopener noreferrer"
            className="min-h-[40px] inline-flex items-center gap-1.5 px-3.5 py-2 bg-emerald-600 hover:bg-emerald-700 text-white font-semibold rounded-xl"
          >
            <MessageCircle className="w-3.5 h-3.5" />
            <span>WhatsApp</span>
          </a>
          <button
            type="button"
            onClick={() => {
              navigator.clipboard?.writeText(SUPPORT_PHONE_RAW).catch(() => {});
              setCopiedSupport(true);
              setTimeout(() => setCopiedSupport(false), 1800);
            }}
            className="min-h-[40px] inline-flex items-center gap-1.5 px-3 py-2 border border-slate-200 dark:border-slate-700 rounded-xl font-semibold hover:bg-slate-50 dark:hover:bg-slate-800"
          >
            {copiedSupport ? <Check className="w-3.5 h-3.5 text-emerald-600" /> : <Copy className="w-3.5 h-3.5" />}
            <span>{copiedSupport ? L('কপি হয়েছে', 'Copied', 'कॉपी हुआ', 'کاپی ہو گیا') : L('কপি', 'Copy', 'कॉपी', 'کاپی')}</span>
          </button>
          {onOpenHelpDesk && (
            <button
              type="button"
              onClick={onOpenHelpDesk}
              className="min-h-[40px] inline-flex items-center gap-1.5 px-3.5 py-2 bg-slate-900 dark:bg-blue-600 text-white font-semibold rounded-xl"
            >
              <span>{L('হেল্প ডেস্ক খুলুন', 'Open Help Desk', 'हेल्प डेस्क खोलें', 'ہیلپ ڈیسک کھولیں')}</span>
            </button>
          )}
        </div>
      </div>
      )}

      {/* Referral & Partner Commission Program */}
      {settingsTab === 'billing' && (() => {
        const refCode = shopTenant?.referralCode || '';
        const refUrl =
          refCode && typeof window !== 'undefined'
            ? `${window.location.origin}/?ref=${encodeURIComponent(refCode)}`
            : '';
        const earned = shopTenant?.commissionEarnedBdt || 0;
        const paid = shopTenant?.commissionPaidBdt || 0;
        const pending = Math.max(0, earned - paid);
        const refCount = shopTenant?.referralCount || 0;
        const perShopBonus = Math.round(
          (shopTenant?.annualFeeBdt || YEARLY_SUBSCRIPTION_FEE_BDT) * REFERRAL_COMMISSION_RATE
        );
        const shareText = refCode
          ? L(
              `HishabDesk POS & ERP দিয়ে আপনার দোকানের হিসাব সহজ করুন! ১৫ দিনের ফ্রি ট্রায়াল: ${refUrl} (রেফারেল কোড: ${refCode})`,
              `Manage your shop easily with HishabDesk POS & ERP! Start 15-day free trial: ${refUrl} (Referral Code: ${refCode})`,
              `HishabDesk POS & ERP से अपनी दुकान का हिसाब आसान बनाएं! 15 दिन का निःशुल्क ट्रायल: ${refUrl} (रेफरल कोड: ${refCode})`,
              `HishabDesk POS & ERP سے اپنی دکان کا حساب آسان بنائیں! 15 دن کا مفت ٹرائل: ${refUrl} (ریفرل کوڈ: ${refCode})`
            )
          : '';

        return (
          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5 space-y-4 text-xs">
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div className="space-y-1">
                <h3 className="text-sm font-semibold flex items-center gap-2 text-slate-900 dark:text-white">
                  <Gift className="w-4 h-4 text-emerald-600" />
                  <span>
                    {L(
                      `রেফারেল ও পার্টনার কমিশন (${Math.round(REFERRAL_COMMISSION_RATE * 100)}% কমিশন)`,
                      `Referral & Partner Program (${Math.round(REFERRAL_COMMISSION_RATE * 100)}% Commission)`,
                      `रेफरल और पार्टनर प्रोग्राम (${Math.round(REFERRAL_COMMISSION_RATE * 100)}% कमीशन)`,
                      `ریفرل اور پارٹنر پروگرام (${Math.round(REFERRAL_COMMISSION_RATE * 100)}% کمیشن)`
                    )}
                  </span>
                </h3>
                <p className="text-slate-500">
                  {L(
                    `আপনার লিংক বা কোড দিয়ে কোনো দোকানদার ১ বছরের সাবস্ক্রিপশন নিলে প্রতি দোকানে আপনি পাবেন ${formatBdt(perShopBonus)} কমিশন।`,
                    `Share your link — earn ${formatBdt(perShopBonus)} for every referred shop that activates a yearly license.`,
                    `अपना लिंक शेयर करें — प्रत्येक रेफर की गई दुकान पर ${formatBdt(perShopBonus)} कमीशन पाएं।`,
                    `اپنا لنک شیئر کریں — ہر ریفر کردہ دکان پر ${formatBdt(perShopBonus)} کمیشن کمائیں۔`
                  )}
                </p>
              </div>
              {refCode ? (
                <div className="text-end font-mono">
                  <div className="text-[10px] uppercase tracking-wider text-slate-500">
                    {L('আপনার রেফারেল কোড', 'Your Referral Code', 'आपका रेफरल कोड', 'آپ کا ریفرل کوڈ')}
                  </div>
                  <div className="text-base font-bold text-emerald-700 dark:text-emerald-400">
                    {refCode}
                  </div>
                </div>
              ) : (
                <span className="text-[11px] text-slate-500">
                  {L('অ্যাডমিন প্যানেল থেকে কোড চালু করতে সাপোর্টে যোগাযোগ করুন', 'Contact support to generate your partner code', 'पार्टनर कोड के लिए सपोर्ट से संपर्क करें', 'پارٹنر کوڈ کے لیے سپورٹ سے رابطہ کریں')}
                </span>
              )}
            </div>

            {refCode && (
              <div className="flex flex-wrap items-center gap-2">
                <input
                  readOnly
                  value={refUrl}
                  className="flex-1 min-w-[220px] px-3 py-2 font-mono text-[11px] bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-700 rounded-lg"
                />
                <button
                  type="button"
                  onClick={() => {
                    navigator.clipboard?.writeText(refUrl).catch(() => {});
                    setCopiedRef(true);
                    setTimeout(() => setCopiedRef(false), 1800);
                  }}
                  className="inline-flex items-center gap-1.5 px-3 py-2 border border-slate-200 dark:border-slate-700 rounded-lg font-semibold hover:bg-slate-50 dark:hover:bg-slate-800 whitespace-nowrap"
                >
                  {copiedRef ? <Check className="w-3.5 h-3.5 text-emerald-600" /> : <Copy className="w-3.5 h-3.5" />}
                  <span>{copiedRef ? L('কপি হয়েছে', 'Copied', 'कॉपी हुआ', 'کاپی ہو گیا') : L('লিংক কপি', 'Copy Link', 'लिंक कॉपी', 'لنک کاپی')}</span>
                </button>
                <a
                  href={`https://wa.me/?text=${encodeURIComponent(shareText)}`}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 bg-emerald-600 hover:bg-emerald-700 text-white rounded-lg font-semibold whitespace-nowrap"
                >
                  <MessageCircle className="w-3.5 h-3.5" />
                  <span>{L('WhatsApp-এ শেয়ার', 'Share on WhatsApp', 'WhatsApp पर शेयर करें', 'WhatsApp پر شیئر کریں')}</span>
                </a>
              </div>
            )}

            <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 pt-2 border-t border-slate-100 dark:border-slate-800 font-mono tabular-nums">
              <div>
                <div className="text-[11px] text-slate-500 font-sans">
                  {L('সফল রেফারেল', 'Referred Shops', 'रेफर दुकानें', 'ریفر دکانیں')}
                </div>
                <div className="text-base font-bold text-slate-900 dark:text-white">{refCount}</div>
              </div>
              <div>
                <div className="text-[11px] text-slate-500 font-sans">
                  {L('মোট আয়', 'Total Earned', 'कुल कमाई', 'کل کمائی')}
                </div>
                <div className="text-base font-bold text-emerald-700 dark:text-emerald-400">
                  {formatBdt(earned)}
                </div>
              </div>
              <div>
                <div className="text-[11px] text-slate-500 font-sans">
                  {L('পরিশোধিত', 'Paid Out', 'भुगतान किया गया', 'ادا شدہ')}
                </div>
                <div className="text-base font-bold text-slate-700 dark:text-slate-300">
                  {formatBdt(paid)}
                </div>
              </div>
              <div>
                <div className="text-[11px] text-slate-500 font-sans">
                  {L('বাকি কমিশন', 'Pending Payout', 'बकाया कमीशन', 'واجب الادا کمیشن')}
                </div>
                <div className="text-base font-bold text-amber-600 dark:text-amber-400">
                  {formatBdt(pending)}
                </div>
              </div>
            </div>
          </div>
        );
      })()}

      {/* Software & Copyright Information */}
      {settingsTab === 'support' && (
      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5 flex flex-wrap items-center justify-between gap-4 text-xs">
        <div className="flex items-center gap-3">
          <HishabDeskLogo size="md" />
          <div className="space-y-0.5">
            <div className="font-bold text-slate-900 dark:text-white text-sm">
              HishabDesk — Commercial Cloud POS &amp; Wholesale ERP
            </div>
            <div className="text-slate-500">
              Software Company:{' '}
              <span className="font-semibold text-slate-700 dark:text-slate-300">RaheeliTbd</span>
            </div>
          </div>
        </div>
        <div className="text-slate-500 text-right">
          <div>
            Developer &amp; Copyright:{' '}
            <span className="font-semibold text-slate-700 dark:text-slate-300">
              Al Amin Hardware Academy
            </span>
          </div>
          <div className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">
            © {new Date().getFullYear()} Al Amin Hardware Academy. All rights reserved.
          </div>
        </div>
      </div>
      )}

      {canSelfDelete && (
        <DeleteAccountModal
          open={deleteAccountOpen}
          onClose={() => setDeleteAccountOpen(false)}
          lang={lang}
          orgId={orgId}
          uid={uid}
          email={profile.email}
          shopName={settings.shopName || shopTenant?.shopName}
          settings={settings}
          isOwner={isShopOwnerAccount}
          onDeleted={() => {
            setDeleteAccountOpen(false);
            onAccountDeleted?.();
          }}
        />
      )}
    </div>
  );
}
