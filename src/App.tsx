import { onAuthStateChanged, signInWithPopup, signOut, type User } from 'firebase/auth';
import {
  BarChart3,
  BookOpen,
  Building2,
  CreditCard,
  KeyRound,
  LayoutDashboard,
  LogOut,
  Menu,
  Moon,
  Package,
  RefreshCw,
  RotateCcw,
  Settings,
  ShieldCheck,
  Ship,
  ShoppingCart,
  Store,
  Sun,
  X,
} from 'lucide-react';
import { useCallback, useEffect, useState } from 'react';
import { PrintMemoModal, type PrintFormat } from './components/PrintCenter';
import { auth, googleProvider } from './firebase';
import { useT } from './i18n';
import { DashboardPage, type NavTab } from './pages/DashboardPage';
import { DealersPage } from './pages/DealersPage';
import { InventoryPage } from './pages/InventoryPage';
import { PosMemoPage } from './pages/PosMemoPage';
import { ReportsCashbookPage } from './pages/ReportsCashbookPage';
import { RmaPage } from './pages/RmaPage';
import { SettingsUsersPage } from './pages/SettingsUsersPage';
import { ShipmentsPage } from './pages/ShipmentsPage';
import { SuperAdminPage } from './pages/SuperAdminPage';
import {
  DEFAULT_ORG_ID,
  DEFAULT_SETTINGS,
  fetchDealers,
  fetchLedgerEntries,
  fetchProducts,
  fetchRmaClaims,
  fetchSales,
  fetchShipments,
  fetchShopTenant,
  getShopStatusSummary,
  isSuperAdminEmail,
  loadOrInitSettings,
  redeemYearlyLicenseKey,
  registerNewShopTenant,
  requestStaffJoinShop,
  seedSampleErpData,
  submitShopPaymentTrx,
  syncUserProfileOnLogin,
  YEARLY_SUBSCRIPTION_FEE_BDT,
} from './services/erpService';
import {
  BANGLADESH_DISTRICTS,
  type ChinaShipment,
  type Dealer,
  type LangCode,
  type LedgerTransaction,
  type Product,
  type RmaClaim,
  type SaleMemo,
  type ShopTenant,
  type StoreSettings,
  type UserProfile,
} from './types';
import { formatBdt, formatDateOnly } from './utils/format';

export default function App() {
  const [lang, setLang] = useState<LangCode>('bn');
  const [darkMode, setDarkMode] = useState(false);
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [activeTab, setActiveTab] = useState<NavTab>('dashboard');
  const t = useT(lang);

  // Auth, Tenant & Profile state
  const [authReady, setAuthReady] = useState(false);
  const [profileLoading, setProfileLoading] = useState(false);
  const [firebaseUser, setFirebaseUser] = useState<User | null>(null);
  const [profile, setProfile] = useState<UserProfile | null>(null);
  const [shopTenant, setShopTenant] = useState<ShopTenant | null>(null);
  const [authError, setAuthError] = useState('');
  const [staffPreview, setStaffPreview] = useState(false);

  // Onboarding (New Shop Registration or Staff Join)
  const [onboardMode, setOnboardMode] = useState<'new_shop' | 'join_staff'>('new_shop');
  const [regShopName, setRegShopName] = useState('');
  const [regOwnerName, setRegOwnerName] = useState('');
  const [regPhone, setRegPhone] = useState('');
  const [regDistrict, setRegDistrict] = useState('Dhaka');
  const [regAddress, setRegAddress] = useState('');
  const [joinOrgId, setJoinOrgId] = useState<string>(DEFAULT_ORG_ID);
  const [regBusy, setRegBusy] = useState(false);

  // Yearly Activation Gate state
  const [licenseInput, setLicenseInput] = useState('');
  const [payMethod, setPayMethod] = useState('bKash');
  const [payTrxId, setPayTrxId] = useState('');
  const [actBusy, setActBusy] = useState(false);
  const [actMsg, setActMsg] = useState('');

  // ERP Data state
  const [dataLoading, setDataLoading] = useState(false);
  const [seeding, setSeeding] = useState(false);
  const [settings, setSettings] = useState<StoreSettings>({
    ...DEFAULT_SETTINGS,
    updatedBy: '',
  });
  const [products, setProducts] = useState<Product[]>([]);
  const [dealers, setDealers] = useState<Dealer[]>([]);
  const [sales, setSales] = useState<SaleMemo[]>([]);
  const [shipments, setShipments] = useState<ChinaShipment[]>([]);
  const [rmaClaims, setRmaClaims] = useState<RmaClaim[]>([]);
  const [ledgerEntries, setLedgerEntries] = useState<LedgerTransaction[]>([]);

  // Print Modal state
  const [printSale, setPrintSale] = useState<SaleMemo | null>(null);
  const [printFormat, setPrintFormat] = useState<PrintFormat>('a4');

  useEffect(() => {
    document.documentElement.classList.toggle('dark', darkMode);
  }, [darkMode]);

  const syncCurrentUserProfile = useCallback(async (user: User) => {
    setAuthError('');
    setProfileLoading(true);
    try {
      const { profile: userProf, shop } = await syncUserProfileOnLogin({
        uid: user.uid,
        email: user.email || '',
        displayName: user.displayName || 'Store User',
      });
      setProfile(userProf);
      setShopTenant(shop);
      if (!userProf) {
        setRegOwnerName(user.displayName || '');
      }
    } catch (err) {
      setAuthError(err instanceof Error ? err.message : 'Profile sync failed');
    } finally {
      setProfileLoading(false);
    }
  }, []);

  useEffect(() => {
    let settled = false;
    const fallbackTimer = setTimeout(() => {
      if (!settled) setAuthReady(true);
    }, 3500);

    const unsub = onAuthStateChanged(
      auth,
      async (user) => {
        settled = true;
        clearTimeout(fallbackTimer);
        setFirebaseUser(user);
        setAuthReady(true);
        if (!user) {
          setProfile(null);
          setShopTenant(null);
          setProfileLoading(false);
          return;
        }
        await syncCurrentUserProfile(user);
      },
      (err) => {
        settled = true;
        clearTimeout(fallbackTimer);
        setAuthError(err.message || 'Authentication state check failed');
        setAuthReady(true);
        setProfileLoading(false);
      }
    );
    return () => {
      clearTimeout(fallbackTimer);
      unsub();
    };
  }, [syncCurrentUserProfile]);

  const isSuperAdmin = isSuperAdminEmail(firebaseUser?.email);
  const shopSummary = getShopStatusSummary(shopTenant);
  const canAccessWorkspace = Boolean(
    firebaseUser &&
      profile?.active &&
      (isSuperAdmin || profile.orgId === DEFAULT_ORG_ID || shopSummary.isActive)
  );

  const refreshAllData = useCallback(async () => {
    if (!firebaseUser || !profile?.active || !canAccessWorkspace) return;
    const orgId = profile.orgId;
    setDataLoading(true);
    try {
      const [st, prod, dlr, sls, shp, rma, ldg] = await Promise.all([
        loadOrInitSettings(orgId, firebaseUser.uid, profile.role === 'admin'),
        fetchProducts(orgId),
        fetchDealers(orgId),
        fetchSales(orgId),
        fetchShipments(orgId),
        fetchRmaClaims(orgId),
        fetchLedgerEntries(orgId),
      ]);
      setSettings(st);
      setProducts(prod);
      setDealers(dlr);
      setSales(sls);
      setShipments(shp);
      setRmaClaims(rma);
      setLedgerEntries(ldg);
    } finally {
      setDataLoading(false);
    }
  }, [firebaseUser, profile, canAccessWorkspace]);

  useEffect(() => {
    if (authReady && canAccessWorkspace) {
      refreshAllData();
    }
  }, [authReady, canAccessWorkspace, refreshAllData]);

  const handleGoogleSignIn = async () => {
    setAuthError('');
    try {
      await signInWithPopup(auth, googleProvider);
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Sign-in failed';
      if (msg.includes('popup-blocked')) {
        setAuthError(
          lang === 'bn'
            ? 'ব্রাউজারের পপ-আপ ব্লক করা আছে। অনুগ্রহ করে পপ-আপ Allow করে আবার চেষ্টা করুন।'
            : 'Browser blocked the Google login popup. Please allow popups for this site and try again.'
        );
      } else {
        setAuthError(msg);
      }
    }
  };

  const handleSignOut = async () => {
    await signOut(auth);
    setProfile(null);
    setShopTenant(null);
    setAuthError('');
    setActiveTab('dashboard');
    setProducts([]);
    setDealers([]);
    setSales([]);
    setShipments([]);
    setRmaClaims([]);
    setLedgerEntries([]);
  };

  const handleSwitchAccount = async () => {
    await handleSignOut();
    await handleGoogleSignIn();
  };

  const handleSeedDemo = async () => {
    if (!firebaseUser || !profile) return;
    setSeeding(true);
    try {
      await seedSampleErpData(profile.orgId, firebaseUser.uid, profile.displayName);
      await refreshAllData();
    } finally {
      setSeeding(false);
    }
  };

  const openPrintModal = (sale: SaleMemo, format: PrintFormat = 'a4') => {
    setPrintFormat(format);
    setPrintSale(sale);
  };

  const handleRegisterShopSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!firebaseUser || !regShopName.trim() || regPhone.trim().length < 6) return;
    setRegBusy(true);
    setAuthError('');
    try {
      const { profile: newProf, shop } = await registerNewShopTenant({
        uid: firebaseUser.uid,
        email: firebaseUser.email || '',
        ownerName: regOwnerName || firebaseUser.displayName || 'Shop Owner',
        shopName: regShopName,
        phone: regPhone,
        district: regDistrict,
        address: regAddress,
      });
      setProfile(newProf);
      setShopTenant(shop);
    } catch (err) {
      setAuthError(err instanceof Error ? err.message : 'Shop registration failed');
    } finally {
      setRegBusy(false);
    }
  };

  const handleJoinStaffSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!firebaseUser || !joinOrgId.trim()) return;
    setRegBusy(true);
    setAuthError('');
    try {
      const newProf = await requestStaffJoinShop({
        uid: firebaseUser.uid,
        email: firebaseUser.email || '',
        displayName: firebaseUser.displayName || 'Staff',
        orgId: joinOrgId,
      });
      setProfile(newProf);
    } catch (err) {
      setAuthError(err instanceof Error ? err.message : 'Staff request failed');
    } finally {
      setRegBusy(false);
    }
  };

  const handleRedeemKey = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!firebaseUser || !profile || !licenseInput.trim()) return;
    setActBusy(true);
    setActMsg('');
    try {
      const updated = await redeemYearlyLicenseKey({
        shopId: profile.orgId,
        uid: firebaseUser.uid,
        rawKeyCode: licenseInput,
      });
      setShopTenant(updated);
      setLicenseInput('');
    } catch (err) {
      setActMsg(err instanceof Error ? err.message : 'License activation failed');
    } finally {
      setActBusy(false);
    }
  };

  const handleSubmitPaymentTrx = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!profile || !payTrxId.trim()) return;
    setActBusy(true);
    setActMsg('');
    try {
      await submitShopPaymentTrx(profile.orgId, payMethod, payTrxId);
      const refreshed = await fetchShopTenant(profile.orgId);
      setShopTenant(refreshed);
      setActMsg(
        lang === 'bn'
          ? 'পেমেন্ট TrxID জমা হয়েছে! A B Combo অ্যাডমিন যাচাই করে ৩৬৫ দিনের লাইসেন্স চালু করে দিবেন।'
          : 'Payment TrxID submitted! A B Combo Super Admin will verify and activate your 1-year license shortly.'
      );
    } catch (err) {
      setActMsg(err instanceof Error ? err.message : 'Failed to submit TrxID');
    } finally {
      setActBusy(false);
    }
  };

  const handleRefreshShopStatus = async () => {
    if (!profile) return;
    setActBusy(true);
    setActMsg('');
    try {
      const refreshed = await fetchShopTenant(profile.orgId);
      setShopTenant(refreshed);
      if (refreshed && !getShopStatusSummary(refreshed).isActive) {
        setActMsg(
          lang === 'bn'
            ? 'লাইসেন্স এখনো অ্যাক্টিভ হয়নি। অ্যাডমিন অনুমোদনের পর আবার চেক করুন অথবা লাইসেন্স কী দিন।'
            : 'License is not active yet. Enter an activation key or wait for A B Combo approval.'
        );
      }
    } finally {
      setActBusy(false);
    }
  };

  if (!authReady) {
    return (
      <div className="min-h-screen bg-slate-50 dark:bg-slate-950 flex items-center justify-center">
        <div className="text-sm font-medium text-slate-600 dark:text-slate-300">
          {t.loading}
        </div>
      </div>
    );
  }

  // 1. Unauthenticated Commercial SaaS Landing & Sign-In Screen
  if (!firebaseUser) {
    return (
      <div className="min-h-screen bg-slate-50 dark:bg-slate-950 flex items-center justify-center p-4 sm:p-8">
        <div className="max-w-5xl w-full grid grid-cols-1 lg:grid-cols-12 gap-6 items-stretch">
          {/* Left: Commercial Marketing Showcase */}
          <div className="lg:col-span-7 bg-slate-900 text-slate-100 rounded-2xl p-7 sm:p-9 flex flex-col justify-between space-y-6 border border-slate-800">
            <div className="space-y-4">
              <div className="inline-flex items-center gap-2 text-blue-400 font-bold text-sm tracking-tight">
                <ShieldCheck className="w-5 h-5" />
                <span>A B Combo · Commercial SaaS ERP</span>
              </div>
              <h1 className="text-2xl sm:text-3xl font-bold tracking-tight text-white leading-tight">
                {lang === 'bn'
                  ? 'মোবাইল টাচ, ডিসপ্লে ও চায়না ইমপোর্ট ব্যবসার পূর্ণাঙ্গ পাইকারি ও খুচরা সফটওয়্যার'
                  : 'Complete Wholesale, Retail POS & China Import ERP for Mobile Display Stores'}
              </h1>
              <p className="text-sm text-slate-300 leading-relaxed">
                {lang === 'bn'
                  ? '৬৪ জেলার ডিলার বাকি খাতা, কুরিয়ার কন্ডিশন (COD) ট্র্যাকিং, RMB-টু-BDT ল্যান্ডেড কস্টিং, WhatsApp মেমো ও বাৎসরিক লাইসেন্সসহ আপনার সম্পূর্ণ দোকান অনলাইনে সুরক্ষিত রাখুন।'
                  : 'Manage 64-district wholesale khata, courier COD tracking, China RMB landed cost calculations, barcode POS, and 1-click WhatsApp memos in one cloud-synced system.'}
              </p>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-2 text-xs">
                <div className="p-3.5 rounded-xl bg-slate-800/70 border border-slate-700/70 space-y-1">
                  <div className="font-semibold text-white">01. China Import &amp; RMB Costing</div>
                  <div className="text-slate-400">
                    Air Cargo freight &amp; customs split per display unit automatically.
                  </div>
                </div>
                <div className="p-3.5 rounded-xl bg-slate-800/70 border border-slate-700/70 space-y-1">
                  <div className="font-semibold text-white">02. 64-District Wholesale &amp; COD</div>
                  <div className="text-slate-400">
                    Sundarban, SA Paribahan, CN tracking, Courier Condition settlement &amp; Khata.
                  </div>
                </div>
                <div className="p-3.5 rounded-xl bg-slate-800/70 border border-slate-700/70 space-y-1">
                  <div className="font-semibold text-white">03. Retail Counter POS &amp; Scan</div>
                  <div className="text-slate-400">
                    USB &amp; Camera barcode scan, 80mm thermal / A4 memo, 1-click WhatsApp share.
                  </div>
                </div>
                <div className="p-3.5 rounded-xl bg-slate-800/70 border border-slate-700/70 space-y-1">
                  <div className="font-semibold text-white">04. Cloud Sync &amp; Offline Ready</div>
                  <div className="text-slate-400">
                    Multi-device Firestore sync, CSV bulk import &amp; JSON backup download.
                  </div>
                </div>
              </div>
            </div>

            <div className="pt-4 border-t border-slate-800 flex flex-wrap items-center justify-between gap-4">
              <div>
                <div className="text-[11px] uppercase tracking-wider text-slate-400">
                  {lang === 'bn' ? 'বাৎসরিক ব্যবসায়িক প্ল্যান' : 'Commercial Yearly License'}
                </div>
                <div className="text-2xl font-bold font-mono text-white">
                  {formatBdt(YEARLY_SUBSCRIPTION_FEE_BDT)}{' '}
                  <span className="text-xs font-normal text-slate-400">
                    / {lang === 'bn' ? 'বছর (৩৬৫ দিন)' : 'year (365 days)'}
                  </span>
                </div>
              </div>
              <div className="text-xs text-slate-300 space-y-0.5">
                <div>Unlimited SKUs &amp; Memos</div>
                <div>bKash / Nagad / License Key Activation</div>
              </div>
            </div>
          </div>

          {/* Right: Google Sign-In Card */}
          <div className="lg:col-span-5 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-7 sm:p-8 flex flex-col justify-between space-y-6">
            <div className="space-y-3">
              <div className="text-xs font-bold uppercase tracking-wider text-blue-600">
                A B Combo Workspace
              </div>
              <h2 className="text-xl font-bold tracking-tight text-slate-900 dark:text-white">
                {t.signInTitle}
              </h2>
              <p className="text-xs text-slate-600 dark:text-slate-400 leading-relaxed">
                {t.signInDesc}
              </p>
            </div>

            <div className="space-y-3">
              <div className="p-3.5 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 text-xs text-slate-600 dark:text-slate-300 space-y-1.5">
                <div className="font-semibold text-slate-900 dark:text-white">
                  {lang === 'bn' ? 'দোকানদার ও স্টাফদের জন্য সহজ লগইন:' : 'For Shop Owners & Staff:'}
                </div>
                <div>• {lang === 'bn' ? 'নতুন দোকানদার: Google দিয়ে লগইন করে নিজের দোকান তৈরি করুন।' : 'New Shopkeepers: Sign in with Google to register your own isolated store.'}</div>
                <div>• {lang === 'bn' ? 'স্টাফ: দোকানের Shop ID দিয়ে স্টাফ অনুমোদনের রিকোয়েস্ট পাঠান।' : 'Staff: Enter your Shop ID after login to request counter access.'}</div>
              </div>

              {authError && (
                <div className="p-3 rounded-lg bg-red-50 dark:bg-red-950/40 border border-red-200 dark:border-red-900 text-xs text-red-700 dark:text-red-300 break-words">
                  {authError}
                </div>
              )}

              <button
                type="button"
                onClick={handleGoogleSignIn}
                className="w-full py-3.5 px-4 bg-blue-600 hover:bg-blue-700 text-white text-sm font-semibold rounded-xl transition-colors"
              >
                {t.signInBtn}
              </button>
            </div>

            <div className="flex items-center justify-between pt-3 border-t border-slate-100 dark:border-slate-800 text-xs text-slate-500">
              <span>© {new Date().getFullYear()} A B Combo</span>
              <button
                type="button"
                onClick={() => setLang(lang === 'bn' ? 'en' : 'bn')}
                className="hover:text-slate-900 dark:hover:text-white underline"
              >
                {lang === 'bn' ? 'Switch to English' : 'বাংলা ভাষায় দেখুন'}
              </button>
            </div>
          </div>
        </div>
      </div>
    );
  }

  // 2. Syncing authenticated user's profile from Firestore
  if (profileLoading && !profile) {
    return (
      <div className="min-h-screen bg-slate-50 dark:bg-slate-950 flex items-center justify-center p-6">
        <div className="max-w-sm w-full bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-6 text-center space-y-4">
          <div className="text-sm font-semibold text-slate-900 dark:text-white">
            {t.loading}
          </div>
          <p className="text-xs font-mono text-slate-500">{firebaseUser.email}</p>
          <button
            type="button"
            onClick={handleSignOut}
            className="text-xs text-slate-500 hover:text-slate-900 dark:hover:text-white underline"
          >
            {t.signOut}
          </button>
        </div>
      </div>
    );
  }

  // 3. Signed-in without a profile -> New Shopkeeper Registration or Join Existing Shop
  if (!profile) {
    return (
      <div className="min-h-screen bg-slate-50 dark:bg-slate-950 flex items-center justify-center p-6">
        <div className="max-w-lg w-full bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-6 sm:p-8 space-y-5">
          <div className="flex items-start justify-between gap-3">
            <div>
              <div className="text-xs font-bold text-blue-600 uppercase tracking-wider">
                A B Combo Commercial Platform
              </div>
              <h2 className="text-xl font-bold text-slate-900 dark:text-white mt-1">
                {lang === 'bn'
                  ? 'নতুন দোকান তৈরি করুন বা স্টাফ হিসেবে যোগ দিন'
                  : 'Create Your Shop Account or Join as Staff'}
              </h2>
              <p className="text-xs font-mono text-slate-500 mt-1">{firebaseUser.email}</p>
            </div>
            <button
              type="button"
              onClick={handleSignOut}
              className="text-xs text-slate-500 hover:text-slate-900 dark:hover:text-white underline shrink-0"
            >
              {t.signOut}
            </button>
          </div>

          <div className="grid grid-cols-2 gap-1 p-1 bg-slate-100 dark:bg-slate-950 rounded-xl text-xs font-semibold">
            <button
              type="button"
              onClick={() => setOnboardMode('new_shop')}
              className={`py-2 px-3 rounded-lg transition-colors ${
                onboardMode === 'new_shop'
                  ? 'bg-white dark:bg-slate-800 text-slate-900 dark:text-white shadow-xs'
                  : 'text-slate-500'
              }`}
            >
              {lang === 'bn' ? 'নতুন দোকান খুলুন (Yearly)' : 'Open New Shop (Yearly)'}
            </button>
            <button
              type="button"
              onClick={() => setOnboardMode('join_staff')}
              className={`py-2 px-3 rounded-lg transition-colors ${
                onboardMode === 'join_staff'
                  ? 'bg-white dark:bg-slate-800 text-slate-900 dark:text-white shadow-xs'
                  : 'text-slate-500'
              }`}
            >
              {lang === 'bn' ? 'বিদ্যমান দোকানের স্টাফ' : 'Join Existing Shop'}
            </button>
          </div>

          {authError && (
            <div className="p-3 rounded-lg bg-red-50 dark:bg-red-950/40 border border-red-200 dark:border-red-900 text-xs text-red-700 dark:text-red-300 break-words">
              {authError}
            </div>
          )}

          {onboardMode === 'new_shop' ? (
            <form onSubmit={handleRegisterShopSubmit} className="space-y-3 text-xs">
              <div className="p-3 rounded-lg bg-blue-50 dark:bg-blue-950/30 border border-blue-200 dark:border-blue-900 text-blue-900 dark:text-blue-200">
                {lang === 'bn'
                  ? `বার্ষিক সাবস্ক্রিপশন ফি: ${formatBdt(YEARLY_SUBSCRIPTION_FEE_BDT)} / বছর। রেজিস্ট্রেশনের পর লাইসেন্স কী অথবা বিকাশ/নগদ TrxID দিয়ে অ্যাক্টিভ করুন।`
                  : `Yearly Subscription: ${formatBdt(YEARLY_SUBSCRIPTION_FEE_BDT)}/year. Activate immediately after signup with a License Key or bKash/Nagad TrxID.`}
              </div>

              <div>
                <label className="block font-medium mb-1">
                  {lang === 'bn' ? 'দোকানের নাম (Shop Name) *' : 'Shop / Business Name *'}
                </label>
                <input
                  required
                  value={regShopName}
                  onChange={(e) => setRegShopName(e.target.value)}
                  placeholder="e.g. Dhaka Touch & Display House"
                  className="w-full px-3 py-2 border border-slate-200 dark:border-slate-700 rounded-lg bg-slate-50 dark:bg-slate-950"
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block font-medium mb-1">
                    {lang === 'bn' ? 'মালিকের নাম *' : 'Owner Name *'}
                  </label>
                  <input
                    required
                    value={regOwnerName}
                    onChange={(e) => setRegOwnerName(e.target.value)}
                    className="w-full px-3 py-2 border border-slate-200 dark:border-slate-700 rounded-lg bg-slate-50 dark:bg-slate-950"
                  />
                </div>
                <div>
                  <label className="block font-medium mb-1">
                    {lang === 'bn' ? 'মোবাইল নম্বর *' : 'Mobile Number *'}
                  </label>
                  <input
                    required
                    minLength={6}
                    value={regPhone}
                    onChange={(e) => setRegPhone(e.target.value)}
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
                    value={regDistrict}
                    onChange={(e) => setRegDistrict(e.target.value)}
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
                    {lang === 'bn' ? 'মার্কেট / ঠিকানা' : 'Market / Address'}
                  </label>
                  <input
                    value={regAddress}
                    onChange={(e) => setRegAddress(e.target.value)}
                    placeholder="Market / Road"
                    className="w-full px-3 py-2 border border-slate-200 dark:border-slate-700 rounded-lg bg-slate-50 dark:bg-slate-950"
                  />
                </div>
              </div>

              <button
                type="submit"
                disabled={regBusy}
                className="w-full inline-flex items-center justify-center gap-2 py-2.5 px-4 bg-blue-600 hover:bg-blue-700 text-white font-semibold rounded-xl disabled:opacity-50"
              >
                <Store className="w-4 h-4" />
                {regBusy
                  ? t.loading
                  : lang === 'bn'
                  ? 'দোকান অ্যাকাউন্ট তৈরি করুন'
                  : 'Create Shop Account'}
              </button>
            </form>
          ) : (
            <form onSubmit={handleJoinStaffSubmit} className="space-y-3 text-xs">
              <p className="text-slate-600 dark:text-slate-400">
                {lang === 'bn'
                  ? 'আপনার দোকানের মালিকের কাছ থেকে Shop ID নিয়ে এখানে দিন অথবা অ্যাডমিনকে আপনার Gmail প্রি-অ্যাপ্রুভ করতে বলুন।'
                  : 'Enter the Shop ID provided by your shop owner (or use default_store for A B Combo).'}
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
                disabled={regBusy}
                className="w-full py-2.5 px-4 bg-slate-900 dark:bg-blue-600 text-white font-semibold rounded-xl disabled:opacity-50"
              >
                {regBusy
                  ? t.loading
                  : lang === 'bn'
                  ? 'স্টাফ অনুমোদনের রিকোয়েস্ট পাঠান'
                  : 'Request Staff Access'}
              </button>
            </form>
          )}
        </div>
      </div>
    );
  }

  // 3. Pending Admin Approval Gate for Staff
  if (!profile.active) {
    return (
      <div className="min-h-screen bg-slate-50 dark:bg-slate-950 flex items-center justify-center p-6">
        <div className="max-w-md w-full bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-8 space-y-4">
          <h2 className="text-xl font-bold text-slate-900 dark:text-white">
            {t.pendingTitle}
          </h2>
          <p className="text-sm text-slate-600 dark:text-slate-400">{t.pendingDesc}</p>
          <div className="p-3 rounded-lg bg-slate-100 dark:bg-slate-950 font-mono text-xs text-slate-800 dark:text-slate-200 space-y-1">
            <div>Email: {profile.email}</div>
            <div>Shop ID: {profile.orgId}</div>
          </div>
          <p className="text-xs text-slate-500 dark:text-slate-400">
            {lang === 'bn'
              ? 'দোকানের অ্যাডমিন Settings & Users > Approve Now এ ক্লিক করার পর নিচের "স্ট্যাটাস চেক করুন" বাটনে চাপুন।'
              : 'Once the shop Admin approves your email in Settings & Users, click Check Approval Status below.'}
          </p>
          <div className="flex flex-col gap-2 pt-1">
            <button
              type="button"
              onClick={() => syncCurrentUserProfile(firebaseUser)}
              className="w-full py-2.5 px-4 bg-blue-600 hover:bg-blue-700 text-white rounded-xl text-sm font-semibold"
            >
              {lang === 'bn' ? 'স্ট্যাটাস চেক করুন (Refresh)' : 'Check Approval Status'}
            </button>
            <button
              type="button"
              onClick={handleSwitchAccount}
              className="w-full py-2.5 px-4 border border-slate-200 dark:border-slate-700 rounded-xl text-sm font-medium hover:bg-slate-50 dark:hover:bg-slate-800"
            >
              {lang === 'bn' ? 'অন্য Google অ্যাকাউন্ট দিয়ে লগইন করুন' : 'Switch Google Account'}
            </button>
            <button
              type="button"
              onClick={handleSignOut}
              className="w-full py-2 px-4 text-xs text-slate-500 hover:text-slate-900 dark:hover:text-white"
            >
              {t.signOut}
            </button>
          </div>
        </div>
      </div>
    );
  }

  // 4. Yearly Subscription Activation Gate for Subscriber Shops
  if (!isSuperAdmin && profile.orgId !== DEFAULT_ORG_ID && !shopSummary.isActive) {
    const isOwner = shopTenant?.ownerUid === firebaseUser.uid || profile.role === 'admin';
    return (
      <div className="min-h-screen bg-slate-50 dark:bg-slate-950 flex items-center justify-center p-6">
        <div className="max-w-lg w-full bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-6 sm:p-8 space-y-5">
          <div className="space-y-1">
            <div className="text-xs font-bold text-amber-600 uppercase tracking-wider">
              {shopSummary.reason === 'suspended'
                ? 'ACCOUNT SUSPENDED'
                : shopSummary.reason === 'expired'
                ? 'YEARLY LICENSE EXPIRED'
                : 'YEARLY ACTIVATION REQUIRED'}
            </div>
            <h2 className="text-xl font-bold text-slate-900 dark:text-white">
              {shopTenant?.shopName || 'Subscriber Store'}
            </h2>
            <p className="text-xs text-slate-500 font-mono">
              Shop ID: {profile.orgId} · {profile.email}
            </p>
          </div>

          {shopSummary.reason === 'suspended' ? (
            <div className="p-4 rounded-xl bg-red-50 dark:bg-red-950/30 border border-red-200 dark:border-red-900 text-xs text-red-700 dark:text-red-300">
              {lang === 'bn'
                ? 'আপনার দোকানের সাবস্ক্রিপশন সাময়িকভাবে স্থগিত করা হয়েছে। অনুগ্রহ করে A B Combo অ্যাডমিনের সাথে যোগাযোগ করুন।'
                : 'This shop subscription has been suspended. Please contact A B Combo support.'}
            </div>
          ) : isOwner ? (
            <div className="space-y-4 text-xs">
              {/* Option A: Instant License Key */}
              <form
                onSubmit={handleRedeemKey}
                className="p-4 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 space-y-2.5"
              >
                <div className="font-semibold text-sm flex items-center gap-2 text-slate-900 dark:text-white">
                  <KeyRound className="w-4 h-4 text-blue-600" />
                  <span>
                    {lang === 'bn'
                      ? '১. লাইসেন্স কী দিয়ে সাথে সাথে চালু করুন'
                      : '1. Activate Immediately with License Key'}
                  </span>
                </div>
                <div className="flex gap-2">
                  <input
                    required
                    value={licenseInput}
                    onChange={(e) => setLicenseInput(e.target.value)}
                    placeholder="ABC-2026-XXXX-XXXX"
                    className="flex-1 px-3 py-2 font-mono uppercase border border-slate-200 dark:border-slate-700 rounded-lg bg-white dark:bg-slate-900"
                  />
                  <button
                    type="submit"
                    disabled={actBusy}
                    className="px-4 py-2 bg-blue-600 hover:bg-blue-700 text-white font-semibold rounded-lg disabled:opacity-50"
                  >
                    {actBusy ? '...' : lang === 'bn' ? 'এক্টিভেট' : 'Activate'}
                  </button>
                </div>
              </form>

              {/* Option B: Submit Payment TrxID to A B Combo */}
              <form
                onSubmit={handleSubmitPaymentTrx}
                className="p-4 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 space-y-2.5"
              >
                <div className="font-semibold text-sm flex items-center gap-2 text-slate-900 dark:text-white">
                  <CreditCard className="w-4 h-4 text-emerald-600" />
                  <span>
                    {lang === 'bn'
                      ? `২. বিকাশ / নগদ পেমেন্ট TrxID জমা দিন (${formatBdt(
                          shopTenant?.annualFeeBdt || YEARLY_SUBSCRIPTION_FEE_BDT
                        )} / বছর)`
                      : `2. Submit bKash / Nagad TrxID (${formatBdt(
                          shopTenant?.annualFeeBdt || YEARLY_SUBSCRIPTION_FEE_BDT
                        )} / year)`}
                  </span>
                </div>
                <p className="text-slate-500">
                  {lang === 'bn'
                    ? 'পেমেন্ট করে TrxID সাবমিট করলে A B Combo প্ল্যাটফর্ম অ্যাডমিন যাচাই করে ৩৬৫ দিনের এক্টিভেশন চালু করে দিবেন।'
                    : 'Submit your payment TrxID so A B Combo Super Admin can verify and activate your 365-day license.'}
                </p>
                {shopTenant?.paymentTrxId && (
                  <div className="p-2 rounded bg-amber-50 dark:bg-amber-950/30 text-amber-800 dark:text-amber-300 font-mono">
                    Submitted: {shopTenant.paymentMethod} · {shopTenant.paymentTrxId} (Pending Review)
                  </div>
                )}
                <div className="flex gap-2">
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
                    placeholder="Payment TrxID"
                    className="flex-1 px-3 py-2 font-mono border border-slate-200 dark:border-slate-700 rounded-lg bg-white dark:bg-slate-900"
                  />
                  <button
                    type="submit"
                    disabled={actBusy}
                    className="px-4 py-2 bg-slate-900 dark:bg-emerald-600 text-white font-semibold rounded-lg disabled:opacity-50"
                  >
                    {lang === 'bn' ? 'জমা দিন' : 'Submit'}
                  </button>
                </div>
              </form>
            </div>
          ) : (
            <div className="p-4 rounded-xl bg-amber-50 dark:bg-amber-950/30 border border-amber-200 dark:border-amber-900 text-xs text-amber-800 dark:text-amber-300">
              {lang === 'bn'
                ? 'এই দোকানের বার্ষিক সাবস্ক্রিপশন এখনো চালু হয়নি। অনুগ্রহ করে দোকানের মালিককে লাইসেন্স এক্টিভ করতে বলুন।'
                : 'This shop yearly subscription is currently inactive. Ask your shop owner to activate it.'}
            </div>
          )}

          {actMsg && (
            <div className="p-3 rounded-lg bg-blue-50 dark:bg-blue-950/40 border border-blue-200 dark:border-blue-900 text-xs text-blue-800 dark:text-blue-200">
              {actMsg}
            </div>
          )}

          <div className="flex flex-col sm:flex-row gap-2 pt-1">
            <button
              type="button"
              disabled={actBusy}
              onClick={handleRefreshShopStatus}
              className="flex-1 py-2.5 px-4 bg-blue-600 hover:bg-blue-700 text-white rounded-xl text-xs font-semibold"
            >
              {lang === 'bn' ? 'এক্টিভেশন স্ট্যাটাস চেক করুন' : 'Check Activation Status'}
            </button>
            <button
              type="button"
              onClick={handleSwitchAccount}
              className="py-2.5 px-4 border border-slate-200 dark:border-slate-700 rounded-xl text-xs font-medium"
            >
              {lang === 'bn' ? 'অ্যাকাউন্ট পরিবর্তন' : 'Switch Account'}
            </button>
            <button
              type="button"
              onClick={handleSignOut}
              className="py-2.5 px-4 text-xs text-slate-500 hover:text-slate-900 dark:hover:text-white"
            >
              {t.signOut}
            </button>
          </div>
        </div>
      </div>
    );
  }

  const isActualAdmin = profile.role === 'admin';
  const isAdminView = isActualAdmin && !staffPreview;

  const navItems: { id: NavTab; label: string; icon: React.ComponentType<{ className?: string }> }[] = [
    { id: 'dashboard', label: t.navDashboard, icon: LayoutDashboard },
    { id: 'pos', label: t.navPos, icon: ShoppingCart },
    { id: 'inventory', label: t.navInventory, icon: Package },
    { id: 'shipments', label: t.navShipments, icon: Ship },
    { id: 'dealers', label: t.navDealers, icon: BookOpen },
    { id: 'rma', label: t.navRma, icon: RotateCcw },
    { id: 'reports', label: t.navReports, icon: BarChart3 },
    { id: 'settings', label: t.navSettings, icon: Settings },
    ...(isSuperAdmin
      ? [{ id: 'super_admin' as NavTab, label: t.navSuperAdmin, icon: Building2 }]
      : []),
  ];

  const activeTitle = navItems.find((n) => n.id === activeTab)?.label || t.appName;

  return (
    <div className="min-h-screen bg-slate-50 dark:bg-slate-950 flex">
      {/* Desktop Sidebar */}
      <aside className="no-print hidden lg:flex lg:w-64 lg:flex-col bg-slate-900 text-slate-200 border-r border-slate-800 shrink-0">
        <div className="px-5 py-5 border-b border-slate-800">
          <div className="text-base font-bold tracking-tight text-white truncate">
            {profile.orgId === DEFAULT_ORG_ID ? t.appName : settings.shopName || t.appName}
          </div>
          <div className="text-[11px] text-slate-400 mt-0.5 truncate">
            {profile.orgId === DEFAULT_ORG_ID ? settings.shopName : 'Powered by A B Combo'}
          </div>
        </div>

        <nav className="flex-1 px-3 py-4 space-y-1">
          {navItems.map((item) => {
            const Icon = item.icon;
            const active = activeTab === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => setActiveTab(item.id)}
                className={`w-full flex items-center gap-3 px-3 py-2.5 rounded-lg text-xs font-medium transition-colors whitespace-nowrap ${
                  active
                    ? 'bg-blue-600 text-white'
                    : 'text-slate-300 hover:bg-slate-800/80 hover:text-white'
                }`}
              >
                <Icon className="w-4 h-4 shrink-0" />
                <span>{item.label}</span>
              </button>
            );
          })}
        </nav>

        <div className="p-4 border-t border-slate-800 space-y-3">
          <div className="text-xs">
            <div className="font-semibold text-white truncate">{profile.displayName}</div>
            <div className="text-[11px] text-slate-400">
              {isSuperAdmin ? 'Platform Owner' : isAdminView ? t.adminRole : t.staffRole}
              {staffPreview ? ' (Preview)' : ''}
            </div>
            {!isSuperAdmin && shopTenant?.expiresAt && (
              <div className="text-[11px] text-slate-500 font-mono mt-0.5">
                Valid: {formatDateOnly(shopTenant.expiresAt)}
              </div>
            )}
          </div>
          <button
            type="button"
            onClick={handleSignOut}
            className="w-full inline-flex items-center justify-center gap-2 px-3 py-2 text-xs font-medium text-slate-300 hover:text-white bg-slate-800/70 hover:bg-slate-800 rounded-lg"
          >
            <LogOut className="w-3.5 h-3.5" />
            {t.signOut}
          </button>
        </div>
      </aside>

      {/* Mobile Drawer */}
      {mobileMenuOpen && (
        <div className="no-print fixed inset-0 z-50 lg:hidden bg-slate-950/70 flex">
          <div className="w-64 bg-slate-900 text-slate-100 h-full flex flex-col">
            <div className="px-4 py-4 border-b border-slate-800 flex items-center justify-between gap-2">
              <span className="font-bold truncate">
                {profile.orgId === DEFAULT_ORG_ID ? t.appName : settings.shopName || t.appName}
              </span>
              <button
                type="button"
                onClick={() => setMobileMenuOpen(false)}
                className="p-1 rounded hover:bg-slate-800"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <nav className="flex-1 p-3 space-y-1">
              {navItems.map((item) => {
                const Icon = item.icon;
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => {
                      setActiveTab(item.id);
                      setMobileMenuOpen(false);
                    }}
                    className={`w-full flex items-center gap-3 px-3 py-2.5 rounded-lg text-xs font-medium ${
                      activeTab === item.id
                        ? 'bg-blue-600 text-white'
                        : 'text-slate-300 hover:bg-slate-800'
                    }`}
                  >
                    <Icon className="w-4 h-4" />
                    <span>{item.label}</span>
                  </button>
                );
              })}
            </nav>
            <div className="p-4 border-t border-slate-800">
              <button
                type="button"
                onClick={handleSignOut}
                className="w-full py-2 text-xs font-medium bg-slate-800 rounded-lg"
              >
                {t.signOut}
              </button>
            </div>
          </div>
          <div className="flex-1" onClick={() => setMobileMenuOpen(false)} />
        </div>
      )}

      {/* Main Content Area */}
      <div className="flex-1 flex flex-col min-w-0">
        <header className="no-print bg-white dark:bg-slate-900 border-b border-slate-200 dark:border-slate-800 px-4 lg:px-6 py-3 flex items-center justify-between gap-4">
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              onClick={() => setMobileMenuOpen(true)}
              className="lg:hidden p-2 rounded-lg border border-slate-200 dark:border-slate-700"
            >
              <Menu className="w-4 h-4" />
            </button>
            <div className="min-w-0">
              <h1 className="text-base font-bold text-slate-900 dark:text-white truncate">
                {activeTitle}
              </h1>
              <div className="text-[11px] text-slate-500 hidden sm:flex items-center gap-1.5">
                <span>{settings.shopName}</span>
                <span aria-hidden="true">·</span>
                <span>{isSuperAdmin ? 'Platform Owner' : isAdminView ? t.adminRole : t.staffRole}</span>
                {!isSuperAdmin && shopTenant && (
                  <>
                    <span aria-hidden="true">·</span>
                    <span className="font-mono">{shopSummary.daysLeft}d license left</span>
                  </>
                )}
              </div>
            </div>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={refreshAllData}
              disabled={dataLoading}
              title="Sync Database"
              className="p-2 rounded-lg border border-slate-200 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800 text-slate-600 dark:text-slate-300"
            >
              <RefreshCw className={`w-4 h-4 ${dataLoading ? 'animate-spin' : ''}`} />
            </button>
            <button
              type="button"
              onClick={() => setLang(lang === 'bn' ? 'en' : 'bn')}
              className="px-2.5 py-1.5 text-xs font-semibold border border-slate-200 dark:border-slate-700 rounded-lg hover:bg-slate-50 dark:hover:bg-slate-800 whitespace-nowrap shrink-0"
            >
              {lang === 'bn' ? 'EN' : 'বাংলা'}
            </button>
            <button
              type="button"
              onClick={() => setDarkMode((d) => !d)}
              className="p-2 rounded-lg border border-slate-200 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800 text-slate-600 dark:text-slate-300"
              title="Toggle Theme"
            >
              {darkMode ? <Sun className="w-4 h-4" /> : <Moon className="w-4 h-4" />}
            </button>
            <button
              type="button"
              onClick={() => setActiveTab('pos')}
              className="hidden sm:inline-flex items-center gap-1.5 px-3.5 py-2 bg-blue-600 hover:bg-blue-700 text-white text-xs font-semibold rounded-lg whitespace-nowrap shrink-0"
            >
              <ShoppingCart className="w-3.5 h-3.5" />
              {t.newMemo}
            </button>
          </div>
        </header>

        {!isSuperAdmin &&
          profile.orgId !== DEFAULT_ORG_ID &&
          shopTenant &&
          shopSummary.daysLeft <= 7 && (
            <div className="no-print bg-amber-50 dark:bg-amber-950/40 border-b border-amber-200 dark:border-amber-800 px-4 lg:px-6 py-2.5 flex flex-wrap items-center justify-between gap-3 text-xs text-amber-900 dark:text-amber-200">
              <div className="flex items-center gap-2 font-medium">
                <KeyRound className="w-4 h-4 text-amber-600 shrink-0" />
                <span>
                  {lang === 'bn'
                    ? `আপনার বাৎসরিক লাইসেন্সের মেয়াদ আর মাত্র ${shopSummary.daysLeft} দিন বাকি আছে। নিরবচ্ছিন্ন সেবার জন্য লাইসেন্স রিনিউ করুন।`
                    : `Your yearly store license expires in ${shopSummary.daysLeft} day(s). Renew early to avoid counter interruption.`}
                </span>
              </div>
              <button
                type="button"
                onClick={() => setActiveTab('settings')}
                className="px-3 py-1 bg-amber-600 hover:bg-amber-700 text-white font-semibold rounded-md whitespace-nowrap"
              >
                {lang === 'bn' ? 'লাইসেন্স রিনিউ করুন' : 'Renew License'}
              </button>
            </div>
          )}

        <main className="no-print flex-1 p-4 lg:p-6 max-w-[1440px] w-full mx-auto">
          {activeTab === 'dashboard' && (
            <DashboardPage
              lang={lang}
              isAdminView={isAdminView}
              products={products}
              dealers={dealers}
              sales={sales}
              shipments={shipments}
              rmaClaims={rmaClaims}
              onNavigate={setActiveTab}
              onPrintSale={(s) => openPrintModal(s, 'a4')}
              onSeedDemo={handleSeedDemo}
              seeding={seeding}
            />
          )}

          {activeTab === 'pos' && (
            <PosMemoPage
              lang={lang}
              isAdminView={isAdminView}
              orgId={profile.orgId}
              uid={firebaseUser.uid}
              userName={profile.displayName}
              settings={settings}
              products={products}
              dealers={dealers}
              sales={sales}
              onRefresh={refreshAllData}
              onPrintSale={openPrintModal}
            />
          )}

          {activeTab === 'inventory' && (
            <InventoryPage
              lang={lang}
              isAdminView={isAdminView}
              orgId={profile.orgId}
              uid={firebaseUser.uid}
              shopName={settings.shopName}
              defaultRmbRate={settings.defaultRmbRate}
              products={products}
              onRefresh={refreshAllData}
            />
          )}

          {activeTab === 'shipments' && (
            <ShipmentsPage
              lang={lang}
              isAdminView={isAdminView}
              orgId={profile.orgId}
              uid={firebaseUser.uid}
              defaultRmbRate={settings.defaultRmbRate}
              products={products}
              shipments={shipments}
              onRefresh={refreshAllData}
            />
          )}

          {activeTab === 'dealers' && (
            <DealersPage
              lang={lang}
              orgId={profile.orgId}
              uid={firebaseUser.uid}
              userName={profile.displayName}
              shopName={settings.shopName}
              dealers={dealers}
              sales={sales}
              ledgerEntries={ledgerEntries}
              onRefresh={refreshAllData}
              onPrintSale={(s) => openPrintModal(s, 'a4')}
            />
          )}

          {activeTab === 'rma' && (
            <RmaPage
              lang={lang}
              orgId={profile.orgId}
              uid={firebaseUser.uid}
              products={products}
              dealers={dealers}
              rmaClaims={rmaClaims}
              onRefresh={refreshAllData}
            />
          )}

          {activeTab === 'reports' && (
            <ReportsCashbookPage
              lang={lang}
              isAdminView={isAdminView}
              orgId={profile.orgId}
              uid={firebaseUser.uid}
              userName={profile.displayName}
              sales={sales}
              ledgerEntries={ledgerEntries}
              onRefresh={refreshAllData}
            />
          )}

          {activeTab === 'settings' && (
            <SettingsUsersPage
              lang={lang}
              orgId={profile.orgId}
              uid={firebaseUser.uid}
              profile={profile}
              isActualAdmin={isActualAdmin}
              staffPreview={staffPreview}
              onToggleStaffPreview={() => setStaffPreview((v) => !v)}
              settings={settings}
              shopTenant={shopTenant}
              onRefresh={refreshAllData}
              onShopUpdated={setShopTenant}
              onProfileUpdated={(displayName, designation) =>
                setProfile((prev) =>
                  prev ? { ...prev, displayName, designation } : prev
                )
              }
              onSeedDemo={handleSeedDemo}
              seeding={seeding}
            />
          )}

          {activeTab === 'super_admin' && isSuperAdmin && (
            <SuperAdminPage lang={lang} uid={firebaseUser.uid} />
          )}
        </main>
      </div>

      <PrintMemoModal
        sale={printSale}
        settings={settings}
        initialFormat={printFormat}
        onClose={() => setPrintSale(null)}
      />
    </div>
  );
}
