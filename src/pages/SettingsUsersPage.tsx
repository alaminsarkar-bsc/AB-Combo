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
import { UserAvatar } from '../components/UserAvatar';
import { BUSINESS_PRESETS, getBusinessPreset, type BusinessType } from '../config/businessPresets';
import { auth } from '../firebase';
import { useT } from '../i18n';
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
import type {
  LangCode,
  ShopTenant,
  StaffInvite,
  StoreSettings,
  UserProfile,
  UserRole,
} from '../types';
import { formatBdt, formatDateOnly } from '../utils/format';
import { REFERRAL_COMMISSION_RATE } from '../utils/digitalMemo';
import { compressProfileImageFile } from '../utils/profileImage';

interface SettingsUsersPageProps {
  lang: LangCode;
  orgId: string;
  uid: string;
  profile: UserProfile;
  googlePhotoUrl?: string;
  isActualAdmin: boolean;
  staffPreview: boolean;
  onToggleStaffPreview: () => void;
  settings: StoreSettings;
  shopTenant: ShopTenant | null;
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
}

export function SettingsUsersPage({
  lang,
  orgId,
  uid,
  profile,
  googlePhotoUrl = '',
  isActualAdmin,
  staffPreview,
  onToggleStaffPreview,
  settings,
  shopTenant,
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
}: SettingsUsersPageProps) {
  const t = useT(lang);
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
  const [shopName, setShopName] = useState(settings.shopName);
  const [shopNameBn, setShopNameBn] = useState(settings.shopNameBn || '');
  const [tagline, setTagline] = useState(settings.tagline || '');
  const [address, setAddress] = useState(settings.address);
  const [phone, setPhone] = useState(settings.phone);
  const [tradeLicense, setTradeLicense] = useState(settings.tradeLicense || '');
  const [defaultRmbRate, setDefaultRmbRate] = useState(settings.defaultRmbRate);
  const [warrantyNotice, setWarrantyNotice] = useState(settings.warrantyNotice || '');
  const [nextMemoSeq, setNextMemoSeq] = useState(settings.nextMemoSeq);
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
  const [saving, setSaving] = useState(false);
  const [savedMsg, setSavedMsg] = useState('');

  const [users, setUsers] = useState<UserProfile[]>([]);
  const [invites, setInvites] = useState<StaffInvite[]>([]);
  const [inviteEmail, setInviteEmail] = useState('');
  const [inviteRole, setInviteRole] = useState<UserRole>('staff');
  const [inviting, setInviting] = useState(false);

  const [copiedId, setCopiedId] = useState(false);
  const [copiedLicense, setCopiedLicense] = useState(false);
  const [copiedSupport, setCopiedSupport] = useState(false);
  const [copiedRef, setCopiedRef] = useState(false);
  const [renewKey, setRenewKey] = useState('');
  const [renewing, setRenewing] = useState(false);
  const [renewMsg, setRenewMsg] = useState('');
  const [showPaymentForm, setShowPaymentForm] = useState(false);
  const [payMethod, setPayMethod] = useState('bKash');
  const [payTrxId, setPayTrxId] = useState('');
  const [submittingPay, setSubmittingPay] = useState(false);
  const [payMsg, setPayMsg] = useState('');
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
    setShopName(settings.shopName);
    setShopNameBn(settings.shopNameBn || '');
    setTagline(settings.tagline || '');
    setAddress(settings.address);
    setPhone(settings.phone);
    setTradeLicense(settings.tradeLicense || '');
    setDefaultRmbRate(settings.defaultRmbRate);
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
  }, [settings]);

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
        err instanceof Error
          ? err.message
          : lang === 'bn'
          ? 'ছবি প্রসেস করা যায়নি।'
          : 'Failed to process image.'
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
        lang === 'bn'
          ? 'আপনার প্রোফাইল (ছবি, বায়ো ও তথ্য) আপডেট হয়েছে।'
          : 'Your profile has been updated.'
      );
    } catch (err) {
      setProfileErr(
        err instanceof Error ? err.message : 'Profile update failed'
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
      await saveSettings(orgId, {
        businessType,
        shopName,
        shopNameBn,
        tagline,
        address,
        phone,
        tradeLicense,
        defaultRmbRate,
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
        vatLabel: vatLabel.trim() || 'VAT',
        vatPercent: Math.max(0, Math.min(100, Number(vatPercent) || 0)),
        subDealerDiscountPct: Number(subDealerDiscountPct) || 0,
        technicianDiscountPct: Number(technicianDiscountPct) || 0,
        loyaltyEnabled,
        loyaltySpendPerPoint: Math.max(1, Number(loyaltySpendPerPoint) || 100),
        loyaltyPointValueBdt: Math.max(0.1, Number(loyaltyPointValueBdt) || 1),
        updatedBy: uid,
      });
      await onRefresh();
      setSavedMsg(
        lang === 'bn'
          ? 'দোকান ও মেমোর সমস্ত লেখা সফলভাবে সেভ ও সিঙ্ক হয়েছে!'
          : 'Store & custom memo settings saved and synced across all invoices.'
      );
    } finally {
      setSaving(false);
    }
  };

  const handleRoleChange = async (
    u: UserProfile,
    role: UserRole,
    active: boolean
  ) => {
    await updateUserAccess(orgId, u.uid, u.email, role, active, u.designation);
    await loadUsersAndInvites();
  };

  const handleCreateInvite = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!inviteEmail.trim()) return;
    setInviting(true);
    try {
      await createStaffInvite({
        orgId,
        email: inviteEmail,
        role: inviteRole,
        invitedBy: uid,
      });
      setInviteEmail('');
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
        lang === 'bn'
          ? 'বার্ষিক লাইসেন্স সফলভাবে রিনিউ হয়েছে!'
          : 'Yearly license renewed successfully!'
      );
    } catch (err) {
      setRenewMsg(err instanceof Error ? err.message : 'License activation failed');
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
      await submitShopPaymentTrx(orgId, payMethod, payTrxId);
      const updated = await fetchShopTenant(orgId);
      if (updated) onShopUpdated(updated);
      setPayTrxId('');
      setPayMsg(
        lang === 'bn'
          ? 'পেমেন্ট TrxID জমা হয়েছে! অ্যাডমিন এপ্রুভ করলে আপনার অটো লাইসেন্স কী এবং ৩৬৫ দিনের মেয়াদ চালু হয়ে যাবে।'
          : 'Payment TrxID submitted! Once approved by Admin, your auto-generated license key and 365-day plan will activate.'
      );
    } catch (err) {
      setPayMsg(err instanceof Error ? err.message : 'Failed to submit TrxID');
    } finally {
      setSubmittingPay(false);
    }
  };

  const summary = getShopStatusSummary(shopTenant);
  const isOwnerFlagship = shopTenant?.plan === 'owner_lifetime' || orgId === 'default_store';

  return (
    <div className="space-y-6">
      {/* Subscription & Shop ID Panel */}
      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5 space-y-4">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
          <div className="space-y-1.5">
            <div className="flex flex-wrap items-center gap-2 text-xs">
              <span className="font-semibold text-slate-900 dark:text-white text-sm">
                {isOwnerFlagship
                  ? lang === 'bn'
                    ? 'HishabDesk — প্ল্যাটফর্ম মালিক (লাইফটাইম)'
                    : 'HishabDesk — Platform Owner (Lifetime)'
                  : lang === 'bn'
                  ? 'বার্ষিক সাবস্ক্রিপশন ও শপ লাইসেন্স'
                  : 'Yearly Shop Subscription & License'}
              </span>
              <span className="font-mono text-[11px] text-emerald-600 dark:text-emerald-400 font-semibold">
                {isOwnerFlagship
                  ? 'OWNER_LIFETIME · ACTIVE'
                  : shopTenant?.plan === 'trial'
                  ? `FREE TRIAL (15D) · ${summary.daysLeft} days left`
                  : `${shopTenant?.plan?.toUpperCase() || 'YEARLY_PRO'} · ${summary.daysLeft} days left`}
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
                  <KeyRound className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2" />
                  <input
                    value={renewKey}
                    onChange={(e) => setRenewKey(e.target.value)}
                    placeholder="ABC-2026-XXXX-XXXX"
                    className="pl-8 pr-3 py-2 font-mono border border-slate-200 dark:border-slate-700 rounded-lg bg-slate-50 dark:bg-slate-950"
                  />
                </div>
                <button
                  type="submit"
                  disabled={renewing || !renewKey.trim()}
                  className="px-3.5 py-2 bg-blue-600 hover:bg-blue-700 text-white font-semibold rounded-lg disabled:opacity-50"
                >
                  {renewing ? t.loading : lang === 'bn' ? 'কী এক্টিভেট' : 'Redeem Key'}
                </button>
              </form>
              <button
                type="button"
                onClick={() => setShowPaymentForm((v) => !v)}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 bg-emerald-600 hover:bg-emerald-700 text-white font-semibold rounded-lg"
              >
                <CreditCard className="w-3.5 h-3.5" />
                <span>{lang === 'bn' ? 'পেমেন্ট করুন (TrxID)' : 'Pay / Upgrade'}</span>
              </button>
              {renewMsg && (
                <span className="text-xs font-medium text-blue-600 dark:text-blue-400 w-full">
                  {renewMsg}
                </span>
              )}
            </div>
          )}
        </div>

        {!isOwnerFlagship && isActualAdmin && (showPaymentForm || shopTenant?.plan === 'trial') && (
          <form
            onSubmit={handleSubmitTrialPayment}
            className="p-4 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 space-y-2.5 text-xs"
          >
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="font-semibold text-slate-900 dark:text-white flex items-center gap-2">
                <CreditCard className="w-4 h-4 text-emerald-600" />
                <span>
                  {lang === 'bn'
                    ? `বার্ষিক সাবস্ক্রিপশন পেমেন্ট (${formatBdt(
                        shopTenant?.annualFeeBdt || YEARLY_SUBSCRIPTION_FEE_BDT
                      )} / বছর) · bKash / Nagad: ${SUPPORT_PHONE_RAW}`
                    : `Yearly Plan Payment (${formatBdt(
                        shopTenant?.annualFeeBdt || YEARLY_SUBSCRIPTION_FEE_BDT
                      )} / year) · bKash / Nagad: ${SUPPORT_PHONE_RAW}`}
                </span>
              </div>
              {shopTenant?.paymentTrxId && (
                <span className="font-mono text-[11px] text-amber-700 dark:text-amber-300">
                  Submitted: {shopTenant.paymentMethod || 'Pay'} · {shopTenant.paymentTrxId}
                </span>
              )}
            </div>
            <p className="text-slate-500">
              {lang === 'bn'
                ? '১৫ দিনের ট্রায়াল চলাকালীন বা শেষে ০১৪১১১৭০৯৫৫ নম্বরে পেমেন্ট করে TrxID দিন। অ্যাডমিন এপ্রুভ করলেই আপনার অটো লাইসেন্স কী জেনারেট হয়ে ১ বছরের জন্য চালু হবে।'
                : 'Send payment to 01411170955 and submit your TrxID. Admin approval auto-generates your 1-year license key.'}
            </p>
            <div className="flex flex-wrap sm:flex-nowrap gap-2">
              <select
                value={payMethod}
                onChange={(e) => setPayMethod(e.target.value)}
                className="px-3 py-2 border border-slate-200 dark:border-slate-700 rounded-lg bg-white dark:bg-slate-900"
              >
                <option value="bKash">bKash</option>
                <option value="Nagad">Nagad</option>
                <option value="Rocket">Rocket</option>
                <option value="Bank Transfer">Bank</option>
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
                  : lang === 'bn'
                  ? 'TrxID জমা দিন'
                  : 'Submit Payment'}
              </button>
            </div>
            {payMsg && (
              <div className="text-emerald-600 dark:text-emerald-400 font-medium">{payMsg}</div>
            )}
          </form>
        )}
      </div>

      {/* Admin Controls Strip */}
      {isActualAdmin && (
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
                      lang === 'bn'
                        ? `ব্যাকআপ "${res.filename}" ডাউনলোড হয়েছে!`
                        : `Backup "${res.filename}" downloaded!`
                    );
                  } catch (err) {
                    setBackupNotice(err instanceof Error ? err.message : 'Backup download failed');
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
                  : lang === 'bn'
                  ? 'ফুল ডাটা ব্যাকআপ (JSON)'
                  : 'Download Backup (JSON)'}
              </button>
              <button
                type="button"
                onClick={async () => {
                  setDemoActionMsg('');
                  await onSeedDemo();
                  setDemoActionMsg(
                    lang === 'bn'
                      ? 'উদাহরণ / ডেমো ডাটা লোড হয়েছে।'
                      : 'Sample / demo business data loaded.'
                  );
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
                {lang === 'bn' ? 'উদাহরণ / ডেমো ডাটা মুছুন' : 'Delete Demo Data'}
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
                    {lang === 'bn'
                      ? 'উদাহরণ (Demo) ও টেস্ট ডাটা স্থায়ীভাবে মুছুন'
                      : 'Permanent Delete: Demo / Example & Test Data'}
                  </span>
                  {hasDemoData && (
                    <span className="text-[11px] font-semibold text-amber-600 dark:text-amber-400">
                      · {lang === 'bn' ? 'ডেমো ডাটা আছে' : 'Demo Data Present'}
                    </span>
                  )}
                </div>
                <p className="text-slate-500">
                  {lang === 'bn'
                    ? 'উদাহরণ ডাটা ডিলিট করলে শুধু সফটওয়্যারের স্যাম্পল আইটেম, ডিলার, শিপমেন্ট, মেমো ও RMA স্থায়ীভাবে মুছে যাবে — আপনার নিজের যোগ করা আসল ডাটা অক্ষত থাকবে।'
                    : 'Deleting demo data permanently removes only the seeded sample SKUs, dealers, shipment, memo, RMA & ledger entry while keeping your real records safe.'}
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
                  {lang === 'bn' ? 'ডেমো ডাটা স্থায়ীভাবে মুছুন' : 'Permanent Delete Demo Data'}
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
                  {lang === 'bn' ? 'সব ব্যবসায়িক ডাটা মুছুন (Reset)' : 'Clear All Store Data'}
                </button>
              </div>
            </div>

            {confirmDemoDelete && (
              <div className="p-3.5 rounded-xl bg-red-50 dark:bg-red-950/30 border border-red-200 dark:border-red-900 flex flex-wrap items-center justify-between gap-3">
                <div className="flex items-start gap-2 text-red-800 dark:text-red-200">
                  <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
                  <span>
                    {lang === 'bn'
                      ? 'নিশ্চিত করুন: সফটওয়্যারের সব উদাহরণ / ডেমো ডাটা ডাটাবেজ থেকে স্থায়ীভাবে মুছে ফেলা হবে (ফিরিয়ে আনা যাবে না)। আপনার আসল প্রোডাক্ট ও ডিলার ঠিক থাকবে।'
                      : 'Confirm permanent deletion of all seeded sample/demo records from the database (cannot be undone). Your real store records will remain intact.'}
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
                            ? lang === 'bn'
                              ? `সফলভাবে ${res.deletedCount}টি উদাহরণ / ডেমো ডাটা স্থায়ীভাবে মুছে ফেলা হয়েছে!`
                              : `Permanently deleted ${res.deletedCount} demo/example records.`
                            : lang === 'bn'
                            ? 'কোনো উদাহরণ / ডেমো ডাটা পাওয়া যায়নি (ইতিমধ্যে পরিষ্কার আছে)।'
                            : 'No seeded demo/example records found.'
                        );
                      } catch (err) {
                        setDemoActionMsg(
                          err instanceof Error ? err.message : 'Failed to delete demo data'
                        );
                      } finally {
                        setDeletingDemo(false);
                      }
                    }}
                    className="px-3.5 py-1.5 rounded-lg bg-red-600 hover:bg-red-700 text-white font-semibold disabled:opacity-50"
                  >
                    {deletingDemo
                      ? t.loading
                      : lang === 'bn'
                      ? 'হ্যাঁ, স্থায়ীভাবে মুছুন'
                      : 'Yes, Delete Permanently'}
                  </button>
                </div>
              </div>
            )}

            {confirmResetAll && (
              <div className="p-3.5 rounded-xl bg-red-50 dark:bg-red-950/30 border border-red-200 dark:border-red-900 space-y-2.5">
                <div className="flex items-start gap-2 text-red-800 dark:text-red-200 font-medium">
                  <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
                  <span>
                    {lang === 'bn'
                      ? 'সতর্কতা: এটি ডেমোসহ আপনার দোকানের সব প্রোডাক্ট, ডিলার, সেলস মেমো, খরচ, RMA ও পার্চেজ স্থায়ীভাবে মুছে দোকান একদম খালি করে দিবে (দোকানের নাম, সেটিংস ও ইউজার ঠিক থাকবে)। নিশ্চিত করতে নিচে DELETE লিখুন:'
                      : 'Warning: This permanently deletes ALL products, dealers, sales, expenses, RMA & purchases for this store (keeps settings & users). Type DELETE to confirm:'}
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
                          lang === 'bn'
                            ? `মোট ${res.deletedCount}টি রেকর্ড স্থায়ীভাবে মুছে ফেলা হয়েছে।${
                                res.skippedReceivedShipments > 0
                                  ? ` (${res.skippedReceivedShipments}টি রিসিভড শিপমেন্ট সুরক্ষার জন্য রাখা হয়েছে)`
                                  : ''
                              }`
                            : `Permanently cleared ${res.deletedCount} store records.${
                                res.skippedReceivedShipments > 0
                                  ? ` (${res.skippedReceivedShipments} received shipment(s) preserved)`
                                  : ''
                              }`
                        );
                      } catch (err) {
                        setDemoActionMsg(
                          err instanceof Error ? err.message : 'Failed to clear store data'
                        );
                      } finally {
                        setResettingAll(false);
                      }
                    }}
                    className="px-3.5 py-1.5 rounded-lg bg-red-600 hover:bg-red-700 text-white font-semibold disabled:opacity-50"
                  >
                    {resettingAll
                      ? t.loading
                      : lang === 'bn'
                      ? 'সব ডাটা স্থায়ীভাবে মুছুন'
                      : 'Clear All Data Permanently'}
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

      <div className="grid grid-cols-1 xl:grid-cols-12 gap-6 items-start">
        {/* Left Column: My Profile + Store & Memo Customization */}
        <div className="xl:col-span-6 space-y-6">
          <form
            onSubmit={handleSaveMyProfile}
            className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5 space-y-4 text-xs"
          >
            <div className="border-b border-slate-200 dark:border-slate-800 pb-3 flex items-center justify-between gap-2">
              <h3 className="text-sm font-semibold flex items-center gap-2">
                <UserCog className="w-4 h-4 text-blue-600" />
                {lang === 'bn'
                  ? 'আমার প্রোফাইল (ছবি, নাম, বায়ো ও তথ্য)'
                  : 'My Profile (Photo, Name, Bio & Info)'}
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
                  title={lang === 'bn' ? 'ছবি পরিবর্তন করুন' : 'Change photo'}
                  className="absolute -bottom-1 -right-1 w-6 h-6 rounded-lg bg-slate-900 dark:bg-blue-600 text-white flex items-center justify-center border-2 border-white dark:border-slate-900 shadow-sm hover:opacity-90 disabled:opacity-50"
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
                      ? lang === 'bn'
                        ? 'প্রসেস হচ্ছে...'
                        : 'Processing...'
                      : lang === 'bn'
                      ? 'ছবি আপলোড'
                      : 'Upload Photo'}
                  </button>

                  {googlePhotoUrl && myPhotoUrl !== googlePhotoUrl && (
                    <button
                      type="button"
                      onClick={() => setMyPhotoUrl(googlePhotoUrl)}
                      className="inline-flex items-center gap-1.5 px-2.5 py-1.5 border border-slate-200 dark:border-slate-700 rounded-lg font-medium hover:bg-slate-50 dark:hover:bg-slate-800"
                    >
                      {lang === 'bn' ? 'Google ছবি নিন' : 'Use Google Photo'}
                    </button>
                  )}

                  <button
                    type="button"
                    onClick={() => setShowPhotoUrlInput((v) => !v)}
                    className="inline-flex items-center gap-1 px-2.5 py-1.5 border border-slate-200 dark:border-slate-700 rounded-lg font-medium hover:bg-slate-50 dark:hover:bg-slate-800"
                  >
                    <Link2 className="w-3.5 h-3.5" />
                    {lang === 'bn' ? 'লিংক' : 'Image URL'}
                  </button>

                  {myPhotoUrl && (
                    <button
                      type="button"
                      onClick={() => setMyPhotoUrl('')}
                      className="inline-flex items-center gap-1 px-2.5 py-1.5 text-red-600 dark:text-red-400 border border-red-200 dark:border-red-900/60 rounded-lg font-medium hover:bg-red-50 dark:hover:bg-red-950/30"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                      {lang === 'bn' ? 'মুছুন' : 'Remove'}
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
                  {lang === 'bn' ? 'আপনার নাম (মেমোতে দেখাবে) *' : 'Display Name (Shown on Memos) *'}
                </label>
                <input
                  required
                  maxLength={120}
                  value={myDisplayName}
                  onChange={(e) => setMyDisplayName(e.target.value)}
                  className="w-full px-3 py-2 border border-slate-200 dark:border-slate-700 rounded-lg bg-slate-50 dark:bg-slate-950"
                />
              </div>
              <div>
                <label className="block font-medium mb-1">
                  {lang === 'bn' ? 'পদবি / Designation' : 'Designation / Role Title'}
                </label>
                <input
                  maxLength={80}
                  value={myDesignation}
                  onChange={(e) => setMyDesignation(e.target.value)}
                  placeholder="Proprietor / Sales Manager"
                  className="w-full px-3 py-2 border border-slate-200 dark:border-slate-700 rounded-lg bg-slate-50 dark:bg-slate-950"
                />
              </div>
              <div>
                <label className="block font-medium mb-1">
                  {lang === 'bn' ? 'ফোন / WhatsApp নম্বর' : 'Phone / WhatsApp'}
                </label>
                <div className="relative">
                  <Phone className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                  <input
                    maxLength={30}
                    value={myPhone}
                    onChange={(e) => setMyPhone(e.target.value)}
                    placeholder="017XX-XXXXXX"
                    className="w-full pl-8 pr-3 py-2 font-mono border border-slate-200 dark:border-slate-700 rounded-lg bg-slate-50 dark:bg-slate-950"
                  />
                </div>
              </div>
              <div>
                <label className="block font-medium mb-1">
                  {lang === 'bn' ? 'ঠিকানা / শহর / কাউন্টার' : 'Location / Counter'}
                </label>
                <div className="relative">
                  <MapPin className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                  <input
                    maxLength={100}
                    value={myLocation}
                    onChange={(e) => setMyLocation(e.target.value)}
                    placeholder={lang === 'bn' ? 'গুলিস্তান, ঢাকা / কাউন্টার ১' : 'Dhaka / Main Counter'}
                    className="w-full pl-8 pr-3 py-2 border border-slate-200 dark:border-slate-700 rounded-lg bg-slate-50 dark:bg-slate-950"
                  />
                </div>
              </div>
              <div className="sm:col-span-2">
                <div className="flex items-center justify-between mb-1">
                  <label className="font-medium">
                    {lang === 'bn' ? 'বায়ো / নিজের সম্পর্কে' : 'Bio / About Me'}
                  </label>
                  <span className="text-[11px] font-mono tabular-nums text-slate-400">
                    {myBio.length}/300
                  </span>
                </div>
                <textarea
                  rows={2}
                  maxLength={300}
                  value={myBio}
                  onChange={(e) => setMyBio(e.target.value)}
                  placeholder={
                    lang === 'bn'
                      ? 'আপনার দোকানের দায়িত্ব, অভিজ্ঞতা বা সংক্ষিপ্ত পরিচিতি লিখুন...'
                      : 'Short introduction or role focus...'
                  }
                  className="w-full px-3 py-2 border border-slate-200 dark:border-slate-700 rounded-lg bg-slate-50 dark:bg-slate-950 resize-none"
                />
              </div>
            </div>

            {profileErr && <p className="text-red-600 font-medium">{profileErr}</p>}
            {profileMsg && <p className="text-emerald-600 font-medium">{profileMsg}</p>}

            <button
              type="submit"
              disabled={savingProfile || uploadingPhoto}
              className="inline-flex items-center gap-2 px-4 py-2 bg-slate-900 dark:bg-blue-600 text-white font-semibold rounded-lg disabled:opacity-50"
            >
              <Save className="w-3.5 h-3.5" />
              {savingProfile
                ? t.loading
                : lang === 'bn'
                ? 'প্রোফাইল আপডেট করুন'
                : 'Update Profile'}
            </button>
          </form>

          {/* Shop & Memo Print Settings */}
          <form
            onSubmit={handleSaveSettings}
            className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5 space-y-4 text-xs"
          >
            <div className="border-b border-slate-200 dark:border-slate-800 pb-3">
              <h3 className="text-sm font-semibold">
                {lang === 'bn'
                  ? 'দোকানের নাম ও প্রিন্ট মেমো কাস্টমাইজেশন'
                  : 'Store Branding & Memo Text Customization'}
              </h3>
              <p className="text-[11px] text-slate-500 mt-0.5">
                {lang === 'bn'
                  ? 'লাইসেন্সধারী দোকানদাররা নিজের দোকানের নাম, মেমো নম্বর প্রিফিক্স, শিরোনাম, বিকাশ নম্বর ও নিচের লেখা ইচ্ছেমতো পরিবর্তন করতে পারবেন।'
                  : 'Customize your shop name, memo number prefix, invoice headers, payment info, footer greeting & signatures.'}
              </p>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div className="sm:col-span-2 p-3 rounded-lg bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 space-y-2">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <label className="font-semibold text-slate-900 dark:text-white">
                    {lang === 'bn' ? 'ব্যবসার ধরন / ইন্ডাস্ট্রি (Multi-Business)' : 'Business Type / Industry'}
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
                      {lang === 'bn' ? 'এই ব্যবসার ডিফল্ট টেক্সট বসান' : 'Apply preset defaults'}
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
                      {lang === 'bn'
                        ? `${preset.labelBn} (${preset.shortEn})`
                        : `${preset.labelEn}`}
                    </option>
                  ))}
                </select>
                <p className="text-[11px] text-slate-500">
                  {lang === 'bn'
                    ? getBusinessPreset(businessType).descriptionBn
                    : getBusinessPreset(businessType).descriptionEn}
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
              </div>
              <div>
                <label className="block font-medium mb-1">Shop Name (বাংলা)</label>
                <input
                  disabled={!isActualAdmin}
                  value={shopNameBn}
                  onChange={(e) => setShopNameBn(e.target.value)}
                  className="w-full px-3 py-2 border border-slate-200 dark:border-slate-700 rounded-lg bg-slate-50 dark:bg-slate-950 disabled:opacity-60"
                />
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
              </div>
              <div>
                <label className="block font-medium mb-1">Trade License / BIN</label>
                <input
                  disabled={!isActualAdmin}
                  value={tradeLicense}
                  onChange={(e) => setTradeLicense(e.target.value)}
                  className="w-full px-3 py-2 font-mono border border-slate-200 dark:border-slate-700 rounded-lg bg-slate-50 dark:bg-slate-950 disabled:opacity-60"
                />
              </div>
              <div>
                <label className="block font-medium mb-1">Default China RMB Rate (৳)</label>
                <input
                  type="number"
                  step="0.05"
                  disabled={!isActualAdmin}
                  value={defaultRmbRate}
                  onChange={(e) => setDefaultRmbRate(Number(e.target.value) || 17)}
                  className="w-full px-3 py-2 font-mono border border-slate-200 dark:border-slate-700 rounded-lg bg-slate-50 dark:bg-slate-950 disabled:opacity-60"
                />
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
              </div>

              {/* Advanced Inventory: VAT / Tax, Dealer Tiers & Loyalty Points */}
              <div className="sm:col-span-2 pt-3 mt-1 border-t border-slate-200 dark:border-slate-800 space-y-3">
                <div className="font-semibold text-slate-900 dark:text-white text-xs">
                  {lang === 'bn'
                    ? 'অ্যাডভান্সড প্রাইসিং: ভ্যাট/ট্যাক্স, ডিলার টিয়ার ও লয়ালটি পয়েন্ট'
                    : 'Advanced Pricing: VAT/Tax, Dealer Tiers & Loyalty Points'}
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
                    <span>{lang === 'bn' ? 'POS মেমোতে ঐচ্ছিক ভ্যাট / ট্যাক্স চালু করুন' : 'Enable Optional VAT / Tax on POS'}</span>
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
                      </div>
                    </div>
                  )}
                </div>

                {/* Dealer Tier Pricing */}
                <div className="p-3 rounded-lg bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 space-y-2">
                  <div className="font-medium text-slate-700 dark:text-slate-300">
                    {lang === 'bn'
                      ? 'ডিলার টিয়ার অটো রেট (+ মানে ডিসকাউন্ট, - মানে বাড়তি %)'
                      : 'Auto Tier Pricing Adjustment (+% discount, -% markup vs Wholesale)'}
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
                    <span>{lang === 'bn' ? 'কাস্টমার লয়ালটি / রিওয়ার্ড পয়েন্ট চালু করুন' : 'Enable Customer Loyalty / Reward Points'}</span>
                  </label>
                  {loyaltyEnabled && (
                    <div className="grid grid-cols-2 gap-2 pt-1">
                      <div>
                        <label className="block text-[11px] text-slate-500 mb-0.5">BDT spent per 1 pt</label>
                        <input
                          type="number"
                          min={1}
                          disabled={!isActualAdmin}
                          value={loyaltySpendPerPoint}
                          onChange={(e) => setLoyaltySpendPerPoint(Number(e.target.value) || 100)}
                          className="w-full px-2.5 py-1.5 font-mono border border-slate-200 dark:border-slate-700 rounded bg-white dark:bg-slate-900"
                        />
                      </div>
                      <div>
                        <label className="block text-[11px] text-slate-500 mb-0.5">1 pt redeem value (৳)</label>
                        <input
                          type="number"
                          min={0.1}
                          step="0.5"
                          disabled={!isActualAdmin}
                          value={loyaltyPointValueBdt}
                          onChange={(e) => setLoyaltyPointValueBdt(Number(e.target.value) || 1)}
                          className="w-full px-2.5 py-1.5 font-mono border border-slate-200 dark:border-slate-700 rounded bg-white dark:bg-slate-900"
                        />
                      </div>
                    </div>
                  )}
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
        </div>

        {/* User Roles & Pre-Approve Invites */}
        <div className="xl:col-span-6 space-y-6">
          {isActualAdmin && (
            <form
              onSubmit={handleCreateInvite}
              className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5 space-y-3 text-xs"
            >
              <div className="flex items-center gap-2 font-semibold text-sm">
                <MailPlus className="w-4 h-4 text-blue-600" />
                <span>
                  {lang === 'bn'
                    ? 'স্টাফ বা কো-অ্যাডমিন ইমেইল প্রি-অ্যাপ্রুভ করুন'
                    : 'Pre-Approve Staff or Co-Admin by Gmail'}
                </span>
              </div>
              <p className="text-slate-500">
                {lang === 'bn'
                  ? 'এখানে ইমেইল যোগ করে রাখলে ওই ইউজার Google দিয়ে লগইন করার সাথে সাথেই আপনার দোকানে অ্যাক্সেস পেয়ে যাবে।'
                  : 'Pre-approved users automatically join your shop on their first Google sign-in without waiting for approval.'}
              </p>
              <div className="flex flex-wrap gap-2">
                <input
                  type="email"
                  required
                  value={inviteEmail}
                  onChange={(e) => setInviteEmail(e.target.value)}
                  placeholder="staff@gmail.com"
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
                      <div>
                        <span className="font-mono font-medium">{inv.email}</span>
                        <span className="ml-2 text-slate-500 uppercase">· {inv.role}</span>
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
                {lang === 'bn' ? 'অ্যাডমিন ও স্টাফ ইউজার রোল' : 'Registered Users & Approval'}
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

                      <div className="flex items-center gap-2">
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
      </div>

      {/* Google Drive & Master Merge Backup Card */}
      {onOpenDriveBackup && (
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5 flex flex-wrap items-center justify-between gap-4 text-xs">
          <div className="flex items-start gap-3">
            <div className="w-10 h-10 rounded-xl bg-emerald-600 text-white flex items-center justify-center shrink-0">
              <CloudUpload className="w-5 h-5" />
            </div>
            <div className="space-y-0.5">
              <div className="font-bold text-slate-900 dark:text-white text-sm">
                {lang === 'bn'
                  ? 'Google Drive ও মাস্টার ডাটা ব্যাকআপ (Merge)'
                  : 'Google Drive & Master Backup (Merge)'}
              </div>
              <p className="text-slate-500">
                {lang === 'bn'
                  ? `আপনার লগইন করা Gmail (${profile.email}) এর Google Drive-এ এক ফাইলেই আগের ব্যাকআপের সাথে নতুন ডাটা মার্জ করে রাখুন, অথবা মাস্টার JSON সেভ করুন।`
                  : `Merge & save your store backup directly inside your Google Drive (${profile.email}) or download a Master JSON file anytime.`}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onOpenDriveBackup}
            className="min-h-[42px] inline-flex items-center gap-2 px-4 py-2 bg-emerald-600 hover:bg-emerald-700 text-white font-semibold rounded-xl"
          >
            <CloudUpload className="w-4 h-4" />
            <span>{lang === 'bn' ? 'Google Drive ব্যাকআপ' : 'Open Drive Backup'}</span>
          </button>
        </div>
      )}

      {/* Mobile APK & Desktop EXE Install Card */}
      {onOpenInstallModal && (
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5 flex flex-wrap items-center justify-between gap-4 text-xs">
          <div className="flex items-start gap-3">
            <div className="w-10 h-10 rounded-xl bg-blue-600 text-white flex items-center justify-center shrink-0">
              <Smartphone className="w-5 h-5" />
            </div>
            <div className="space-y-0.5">
              <div className="font-bold text-slate-900 dark:text-white text-sm">
                {lang === 'bn'
                  ? 'মোবাইল অ্যাপ (Android APK / PWA) ও ডেস্কটপ EXE ডাউনলোড'
                  : 'Mobile App (Android APK / iOS) & Desktop EXE Installer'}
              </div>
              <p className="text-slate-500">
                {lang === 'bn'
                  ? 'ফোন এবং কম্পিউটারে ব্রাউজার ছাড়াই নেটিভ অ্যাপ হিসেবে ইনস্টল বা ডাউনলোড করুন।'
                  : 'Install HishabDesk directly on your phone or download the Windows Desktop EXE.'}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onOpenInstallModal}
            className="min-h-[42px] inline-flex items-center gap-2 px-4 py-2 bg-blue-600 hover:bg-blue-700 text-white font-semibold rounded-xl"
          >
            <Download className="w-4 h-4" />
            <span>{lang === 'bn' ? 'ডাউনলোড / ইনস্টল অপশন' : 'Open App Downloads'}</span>
          </button>
        </div>
      )}

      {/* Help Desk Phone & WhatsApp Support Card */}
      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5 flex flex-wrap items-center justify-between gap-4 text-xs">
        <div className="flex items-start gap-3">
          <div className="w-10 h-10 rounded-xl bg-slate-900 dark:bg-emerald-600 text-white flex items-center justify-center shrink-0">
            <Headphones className="w-5 h-5" />
          </div>
          <div className="space-y-0.5">
            <div className="font-bold text-slate-900 dark:text-white text-sm">
              {lang === 'bn'
                ? 'HishabDesk হেল্প ডেস্ক — কল ও WhatsApp সাপোর্ট'
                : 'HishabDesk Help Desk — Phone & WhatsApp Support'}
            </div>
            <div className="text-slate-500">
              {lang === 'bn'
                ? 'সাপোর্ট নম্বর ও বিকাশ/নগদ পেমেন্ট:'
                : 'Support Hotline & Payment Number:'}{' '}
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
            <span>{lang === 'bn' ? 'কল করুন' : 'Call Support'}</span>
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
            <span>{copiedSupport ? 'Copied' : lang === 'bn' ? 'কপি' : 'Copy'}</span>
          </button>
          {onOpenHelpDesk && (
            <button
              type="button"
              onClick={onOpenHelpDesk}
              className="min-h-[40px] inline-flex items-center gap-1.5 px-3.5 py-2 bg-slate-900 dark:bg-blue-600 text-white font-semibold rounded-xl"
            >
              <span>{lang === 'bn' ? 'হেল্প ডেস্ক খুলুন' : 'Open Help Desk'}</span>
            </button>
          )}
        </div>
      </div>

      {/* Referral & Partner Commission Program */}
      {(() => {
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
          ? `HishabDesk POS & ERP দিয়ে আপনার দোকানের হিসাব সহজ করুন! ১৫ দিনের ফ্রি ট্রায়াল শুরু করুন এই লিংকে: ${refUrl} (রেফারেল কোড: ${refCode})`
          : '';

        return (
          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5 space-y-4 text-xs">
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div className="space-y-1">
                <h3 className="text-sm font-semibold flex items-center gap-2 text-slate-900 dark:text-white">
                  <Gift className="w-4 h-4 text-emerald-600" />
                  <span>
                    {lang === 'bn'
                      ? `রেফারেল ও পার্টনার কমিশন (${Math.round(REFERRAL_COMMISSION_RATE * 100)}% কমিশন)`
                      : `Referral & Partner Program (${Math.round(REFERRAL_COMMISSION_RATE * 100)}% Commission)`}
                  </span>
                </h3>
                <p className="text-slate-500">
                  {lang === 'bn'
                    ? `আপনার লিংক বা কোড দিয়ে কোনো দোকানদার ১ বছরের সাবস্ক্রিপশন নিলে প্রতি দোকানে আপনি পাবেন ${formatBdt(perShopBonus)} কমিশন।`
                    : `Share your link — earn ${formatBdt(perShopBonus)} for every referred shop that activates a yearly license.`}
                </p>
              </div>
              {refCode ? (
                <div className="text-right font-mono">
                  <div className="text-[10px] uppercase tracking-wider text-slate-500">
                    Your Referral Code
                  </div>
                  <div className="text-base font-bold text-emerald-700 dark:text-emerald-400">
                    {refCode}
                  </div>
                </div>
              ) : (
                <span className="text-[11px] text-slate-500">
                  {lang === 'bn'
                    ? 'অ্যাডমিন প্যানেল থেকে কোড চালু করতে সাপোর্টে যোগাযোগ করুন'
                    : 'Contact support to generate your partner code'}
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
                  <span>{copiedRef ? 'Copied' : lang === 'bn' ? 'লিংক কপি' : 'Copy Link'}</span>
                </button>
                <a
                  href={`https://wa.me/?text=${encodeURIComponent(shareText)}`}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 bg-emerald-600 hover:bg-emerald-700 text-white rounded-lg font-semibold whitespace-nowrap"
                >
                  <MessageCircle className="w-3.5 h-3.5" />
                  <span>{lang === 'bn' ? 'WhatsApp-এ শেয়ার' : 'Share on WhatsApp'}</span>
                </a>
              </div>
            )}

            <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 pt-2 border-t border-slate-100 dark:border-slate-800 font-mono tabular-nums">
              <div>
                <div className="text-[11px] text-slate-500 font-sans">
                  {lang === 'bn' ? 'সফল রেফারেল' : 'Referred Shops'}
                </div>
                <div className="text-base font-bold text-slate-900 dark:text-white">{refCount}</div>
              </div>
              <div>
                <div className="text-[11px] text-slate-500 font-sans">
                  {lang === 'bn' ? 'মোট আয়' : 'Total Earned'}
                </div>
                <div className="text-base font-bold text-emerald-700 dark:text-emerald-400">
                  {formatBdt(earned)}
                </div>
              </div>
              <div>
                <div className="text-[11px] text-slate-500 font-sans">
                  {lang === 'bn' ? 'পরিশোধিত' : 'Paid Out'}
                </div>
                <div className="text-base font-bold text-slate-700 dark:text-slate-300">
                  {formatBdt(paid)}
                </div>
              </div>
              <div>
                <div className="text-[11px] text-slate-500 font-sans">
                  {lang === 'bn' ? 'বাকি কমিশন' : 'Pending Payout'}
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
      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5 flex flex-wrap items-center justify-between gap-4 text-xs">
        <div className="flex items-center gap-3">
          <HishabDeskLogo size="md" />
          <div className="space-y-0.5">
            <div className="font-bold text-slate-900 dark:text-white text-sm">
              HishabDesk — Commercial Cloud POS &amp; Wholesale ERP
            </div>
            <div className="text-slate-500">
              Software Company:{' '}
              <span className="font-semibold text-slate-700 dark:text-slate-300">RahelITbd</span>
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
          <div className="text-[11px] text-slate-400 mt-0.5">
            © {new Date().getFullYear()} Al Amin Hardware Academy. All rights reserved.
          </div>
        </div>
      </div>
    </div>
  );
}
