import { onAuthStateChanged, signInWithPopup, signOut, type User } from 'firebase/auth';
import { doc, onSnapshot } from 'firebase/firestore';
import {
  BarChart3,
  BookOpen,
  Building2,
  Check,
  CloudUpload,
  Copy,
  CreditCard,
  Download,
  Headphones,
  KeyRound,
  LayoutDashboard,
  LogOut,
  Menu,
  MessageCircle,
  Moon,
  Package,
  Pencil,
  PhoneCall,
  RefreshCw,
  RotateCcw,
  RotateCw,
  Settings,
  Ship,
  ShoppingBag,
  ShoppingCart,
  Sun,
  X,
} from 'lucide-react';
import { useCallback, useEffect, useState } from 'react';
import {
  AppInstallModal,
  OfflineIndicator,
  PWAInstallButton,
} from './components/AppInstallCenter';
import { BackupCenterModal } from './components/BackupCenterModal';
import {
  HishabDeskLogo,
  SUPPORT_PHONE_DISPLAY,
  SUPPORT_PHONE_RAW,
  SUPPORT_TEL_HREF,
  SUPPORT_WHATSAPP_HREF,
} from './components/HishabDeskLogo';
import { PrintMemoModal, type PrintFormat } from './components/PrintCenter';
import { DigitalMemoVerifyView } from './components/DigitalMemoVerifyView';
import { ProfileEditModal } from './components/ProfileEditModal';
import { PublicInfoModal, type PublicInfoTab } from './components/PublicInfoCenter';
import { ShopSetupWizard } from './components/ShopSetupWizard';
import { UserAvatar } from './components/UserAvatar';
import {
  GuideHintsContext,
  TabGuideBar,
  UserManualModal,
} from './components/UserManualCenter';
import { getBusinessPreset } from './config/businessPresets';
import { auth, clearGoogleAccessToken, db, googleProvider } from './firebase';
import { useT } from './i18n';
import { DashboardPage, type NavTab } from './pages/DashboardPage';
import { DealersPage } from './pages/DealersPage';
import { InventoryPage } from './pages/InventoryPage';
import { PosMemoPage } from './pages/PosMemoPage';
import { PurchasesPage } from './pages/PurchasesPage';
import { ReportsCashbookPage } from './pages/ReportsCashbookPage';
import { RmaPage } from './pages/RmaPage';
import { SettingsUsersPage } from './pages/SettingsUsersPage';
import { ShipmentsPage } from './pages/ShipmentsPage';
import { SuperAdminPage } from './pages/SuperAdminPage';
import {
  DEFAULT_ORG_ID,
  DEFAULT_SETTINGS,
  deleteAllStoreBusinessData,
  deleteDemoErpData,
  fetchAuditLogs,
  fetchBranches,
  fetchCashClosings,
  fetchDealers,
  fetchLedgerEntries,
  fetchLocalPurchases,
  fetchPayrolls,
  fetchProducts,
  fetchProductBundles,
  fetchPurchaseOrders,
  fetchPurchaseReturns,
  fetchRmaClaims,
  fetchSales,
  fetchShipments,
  fetchShopTenant,
  fetchStockAdjustments,
  fetchStockMovements,
  fetchStockTransfers,
  fetchSuppliers,
  getShopStatusSummary,
  isDemoSampleDocId,
  isSuperAdminEmail,
  listUsers,
  loadOrInitSettings,
  redeemYearlyLicenseKey,
  seedSampleErpData,
  submitShopPaymentTrx,
  syncUserProfileOnLogin,
  YEARLY_SUBSCRIPTION_FEE_BDT,
} from './services/erpService';
import type {
  AuditLog,
  Branch,
  CashClosing,
  ChinaShipment,
  Dealer,
  LangCode,
  LedgerTransaction,
  LocalPurchase,
  Product,
  ProductBundle,
  PurchaseOrder,
  PurchaseReturn,
  RmaClaim,
  SaleMemo,
  ShopTenant,
  StaffPayroll,
  StockAdjustment,
  StockMovement,
  StockTransfer,
  StoreSettings,
  Supplier,
  UserProfile,
} from './types';
import { formatBdt, formatDateOnly } from './utils/format';
import {
  decodeDigitalMemoParam,
  normalizeReferralCode,
  REFERRAL_STORAGE_KEY,
  type DigitalMemoPayload,
} from './utils/digitalMemo';

export default function App() {
  const [lang, setLang] = useState<LangCode>(() => {
    try {
      const saved = localStorage.getItem('hishabdesk_lang');
      return saved === 'en' ? 'en' : 'bn';
    } catch {
      return 'bn';
    }
  });
  const [darkMode, setDarkMode] = useState<boolean>(() => {
    try {
      return localStorage.getItem('hishabdesk_dark_mode') === 'true';
    } catch {
      return false;
    }
  });
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [installModalOpen, setInstallModalOpen] = useState(false);
  const [driveModalOpen, setDriveModalOpen] = useState(false);
  const [profileModalOpen, setProfileModalOpen] = useState(false);
  const [publicInfoOpen, setPublicInfoOpen] = useState(false);
  const [publicInfoTab, setPublicInfoTab] = useState<PublicInfoTab>('features');
  const [manualModalOpen, setManualModalOpen] = useState(false);
  const [guideEnabled, setGuideEnabled] = useState<boolean>(() => {
    try {
      const saved = localStorage.getItem('hishabdesk_guide_enabled');
      return saved === null ? true : saved === 'true';
    } catch {
      return true;
    }
  });
  const [activeTab, setActiveTab] = useState<NavTab>('dashboard');
  const t = useT(lang);

  const toggleGuideEnabled = (next?: boolean) => {
    setGuideEnabled((prev) => {
      const val = typeof next === 'boolean' ? next : !prev;
      try {
        localStorage.setItem('hishabdesk_guide_enabled', String(val));
      } catch {
        // ignore storage errors
      }
      return val;
    });
  };

  const openPublicInfo = (tab: PublicInfoTab) => {
    setPublicInfoTab(tab);
    setPublicInfoOpen(true);
  };

  // Auth, Tenant & Profile state
  const [authReady, setAuthReady] = useState(false);
  const [profileLoading, setProfileLoading] = useState(false);
  const [firebaseUser, setFirebaseUser] = useState<User | null>(null);
  const [profile, setProfile] = useState<UserProfile | null>(null);
  const [shopTenant, setShopTenant] = useState<ShopTenant | null>(null);
  const [authError, setAuthError] = useState('');
  const [staffPreview, setStaffPreview] = useState(false);

  // Yearly Activation Gate state
  const [licenseInput, setLicenseInput] = useState('');
  const [payMethod, setPayMethod] = useState('bKash');
  const [payTrxId, setPayTrxId] = useState('');
  const [actBusy, setActBusy] = useState(false);
  const [actMsg, setActMsg] = useState('');
  const [copiedSupport, setCopiedSupport] = useState(false);
  const [, setDemoHandledTick] = useState(0);
  const [verifiedMemo, setVerifiedMemo] = useState<DigitalMemoPayload | null>(() => {
    try {
      const params = new URLSearchParams(window.location.search);
      return decodeDigitalMemoParam(params.get('verify'));
    } catch {
      return null;
    }
  });

  useEffect(() => {
    try {
      const params = new URLSearchParams(window.location.search);
      const rawRef = params.get('ref');
      if (rawRef) {
        const cleanRef = normalizeReferralCode(rawRef);
        if (cleanRef.length >= 3) {
          localStorage.setItem(REFERRAL_STORAGE_KEY, cleanRef);
        }
      }
    } catch {
      // ignore storage/URL errors
    }
  }, []);

  const handleCopySupport = () => {
    navigator.clipboard?.writeText(SUPPORT_PHONE_RAW).catch(() => {});
    setCopiedSupport(true);
    window.setTimeout(() => setCopiedSupport(false), 1800);
  };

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
  const [suppliers, setSuppliers] = useState<Supplier[]>([]);
  const [purchases, setPurchases] = useState<LocalPurchase[]>([]);
  const [payrolls, setPayrolls] = useState<StaffPayroll[]>([]);
  const [auditLogs, setAuditLogs] = useState<AuditLog[]>([]);
  const [staffUsers, setStaffUsers] = useState<UserProfile[]>([]);
  const [cashClosings, setCashClosings] = useState<CashClosing[]>([]);
  const [branches, setBranches] = useState<Branch[]>([]);
  const [stockTransfers, setStockTransfers] = useState<StockTransfer[]>([]);
  const [purchaseReturns, setPurchaseReturns] = useState<PurchaseReturn[]>([]);
  const [stockAdjustments, setStockAdjustments] = useState<StockAdjustment[]>([]);
  const [stockMovements, setStockMovements] = useState<StockMovement[]>([]);
  const [purchaseOrders, setPurchaseOrders] = useState<PurchaseOrder[]>([]);
  const [productBundles, setProductBundles] = useState<ProductBundle[]>([]);

  // Print Modal state
  const [printSale, setPrintSale] = useState<SaleMemo | null>(null);
  const [printFormat, setPrintFormat] = useState<PrintFormat>('a4');
  const [printIsQuotation, setPrintIsQuotation] = useState(false);

  useEffect(() => {
    document.documentElement.classList.toggle('dark', darkMode);
    try {
      localStorage.setItem('hishabdesk_dark_mode', String(darkMode));
    } catch {
      // ignore storage errors
    }
  }, [darkMode]);

  useEffect(() => {
    document.documentElement.lang = lang;
    try {
      localStorage.setItem('hishabdesk_lang', lang);
    } catch {
      // ignore storage errors
    }
  }, [lang]);

  const syncCurrentUserProfile = useCallback(async (user: User) => {
    setAuthError('');
    setProfileLoading(true);
    try {
      const { profile: userProf, shop } = await syncUserProfileOnLogin({
        uid: user.uid,
        email: user.email || '',
        displayName: user.displayName || 'Store User',
        photoUrl: user.photoURL || undefined,
      });
      setProfile(userProf);
      setShopTenant(shop);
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

  // Live single-doc listener ONLY while locked on Activation Gate so admin approval unlocks immediately
  useEffect(() => {
    if (
      !firebaseUser ||
      !profile?.active ||
      isSuperAdmin ||
      profile.orgId === DEFAULT_ORG_ID ||
      shopSummary.isActive
    ) {
      return;
    }
    const shopRef = doc(db, 'shops', profile.orgId);
    const unsub = onSnapshot(
      shopRef,
      (snap) => {
        if (snap.exists()) {
          setShopTenant(snap.data() as ShopTenant);
        }
      },
      () => {
        // Silent listener error; manual Check Activation button remains available
      }
    );
    return () => unsub();
  }, [firebaseUser, profile?.active, profile?.orgId, isSuperAdmin, shopSummary.isActive]);

  const refreshAllData = useCallback(async () => {
    if (!firebaseUser || !profile?.active || !canAccessWorkspace) return;
    const orgId = profile.orgId;
    setDataLoading(true);
    try {
      const isAdmin = profile.role === 'admin';
      const [
        st,
        prod,
        dlr,
        sls,
        shp,
        rma,
        ldg,
        sup,
        pur,
        pay,
        aud,
        usrs,
        closings,
        brns,
        transfers,
        pret,
        stAdj,
        stMov,
        pos,
        bndls,
      ] = await Promise.all([
        loadOrInitSettings(orgId, firebaseUser.uid, isAdmin),
        fetchProducts(orgId),
        fetchDealers(orgId),
        fetchSales(orgId),
        fetchShipments(orgId),
        fetchRmaClaims(orgId),
        fetchLedgerEntries(orgId),
        fetchSuppliers(orgId).catch(() => []),
        fetchLocalPurchases(orgId).catch(() => []),
        isAdmin ? fetchPayrolls(orgId).catch(() => []) : Promise.resolve([]),
        isAdmin ? fetchAuditLogs(orgId).catch(() => []) : Promise.resolve([]),
        isAdmin ? listUsers(orgId).catch(() => []) : Promise.resolve([]),
        fetchCashClosings(orgId).catch(() => []),
        fetchBranches(orgId).catch(() => []),
        fetchStockTransfers(orgId).catch(() => []),
        fetchPurchaseReturns(orgId).catch(() => []),
        fetchStockAdjustments(orgId).catch(() => []),
        fetchStockMovements(orgId).catch(() => []),
        fetchPurchaseOrders(orgId).catch(() => []),
        fetchProductBundles(orgId).catch(() => []),
      ]);
      setSettings(st);
      setProducts(prod);
      setDealers(dlr);
      setSales(sls);
      setShipments(shp);
      setRmaClaims(rma);
      setLedgerEntries(ldg);
      setSuppliers(sup);
      setPurchases(pur);
      setPayrolls(pay);
      setAuditLogs(aud);
      setStaffUsers(usrs);
      setCashClosings(closings);
      setBranches(brns);
      setStockTransfers(transfers);
      setPurchaseReturns(pret);
      setStockAdjustments(stAdj);
      setStockMovements(stMov);
      setPurchaseOrders(pos);
      setProductBundles(bndls);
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
    clearGoogleAccessToken();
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
    setSuppliers([]);
    setPurchases([]);
    setPayrolls([]);
    setAuditLogs([]);
    setStaffUsers([]);
    setCashClosings([]);
    setBranches([]);
    setStockTransfers([]);
    setPurchaseReturns([]);
    setStockAdjustments([]);
    setStockMovements([]);
    setPurchaseOrders([]);
    setProductBundles([]);
  };

  const handleSwitchAccount = async () => {
    await handleSignOut();
    await handleGoogleSignIn();
  };

  const markDemoHandled = (orgId: string) => {
    try {
      localStorage.setItem(`hishabdesk_demo_handled_${orgId}`, '1');
    } catch {
      // ignore storage errors
    }
    setDemoHandledTick((n) => n + 1);
  };

  const handleSeedDemo = async () => {
    if (!firebaseUser || !profile) return;
    setSeeding(true);
    try {
      await seedSampleErpData(profile.orgId, firebaseUser.uid, profile.displayName);
      markDemoHandled(profile.orgId);
      await refreshAllData();
    } finally {
      setSeeding(false);
    }
  };

  const handleDeleteDemoData = async () => {
    if (!firebaseUser || !profile) return { deletedCount: 0 };
    const result = await deleteDemoErpData(profile.orgId, firebaseUser.uid, profile.displayName);
    markDemoHandled(profile.orgId);
    await refreshAllData();
    return result;
  };

  const handleDeleteAllStoreData = async () => {
    if (!firebaseUser || !profile) {
      return { deletedCount: 0, skippedReceivedShipments: 0 };
    }
    const result = await deleteAllStoreBusinessData(
      profile.orgId,
      firebaseUser.uid,
      profile.displayName
    );
    markDemoHandled(profile.orgId);
    await refreshAllData();
    return result;
  };

  const hasDemoData =
    products.some((x) => isDemoSampleDocId(x.id)) ||
    dealers.some((x) => isDemoSampleDocId(x.id)) ||
    sales.some((x) => isDemoSampleDocId(x.id)) ||
    shipments.some((x) => isDemoSampleDocId(x.id)) ||
    rmaClaims.some((x) => isDemoSampleDocId(x.id)) ||
    ledgerEntries.some((x) => isDemoSampleDocId(x.id));

  const openPrintModal = (sale: SaleMemo, format: PrintFormat = 'a4', isQuotation = false) => {
    setPrintFormat(format);
    setPrintIsQuotation(isQuotation);
    setPrintSale(sale);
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
          ? 'পেমেন্ট TrxID জমা হয়েছে! HishabDesk অ্যাডমিন যাচাই করে ৩৬৫ দিনের লাইসেন্স চালু করে দিবেন।'
          : 'Payment TrxID submitted! HishabDesk Super Admin will verify and activate your 1-year license shortly.'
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
            : 'License is not active yet. Enter an activation key or wait for HishabDesk approval.'
        );
      }
    } finally {
      setActBusy(false);
    }
  };

  if (verifiedMemo) {
    return (
      <DigitalMemoVerifyView
        memo={verifiedMemo}
        onClose={() => {
          try {
            const url = new URL(window.location.href);
            url.searchParams.delete('verify');
            window.history.replaceState({}, '', url.pathname + url.search);
          } catch {
            // ignore history errors
          }
          setVerifiedMemo(null);
        }}
      />
    );
  }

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
              <div className="flex items-center gap-3 text-blue-400 font-bold text-sm tracking-tight">
                <HishabDeskLogo size="md" />
                <div>
                  <div className="text-white font-bold text-base leading-tight">HishabDesk</div>
                  <div className="text-[11px] text-blue-400 font-medium">Commercial Cloud ERP</div>
                </div>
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
                <div className="text-2xl font-bold font-mono tabular-nums text-white">
                  {formatBdt(YEARLY_SUBSCRIPTION_FEE_BDT)}{' '}
                  <span className="text-xs font-normal text-slate-400">
                    / {lang === 'bn' ? 'বছর (৩৬৫ দিন)' : 'year (365 days)'}
                  </span>
                </div>
              </div>
              <div className="flex flex-wrap items-center gap-3">
                <div className="text-xs text-slate-300 space-y-0.5">
                  <div>Unlimited SKUs &amp; Memos</div>
                  <div>bKash / Nagad / License Key Activation</div>
                </div>
                <button
                  type="button"
                  onClick={() => openPublicInfo('features')}
                  className="min-h-[40px] px-4 py-2 bg-slate-800 hover:bg-slate-700 border border-slate-700 text-white text-xs font-semibold rounded-xl whitespace-nowrap shrink-0"
                >
                  {lang === 'bn' ? 'এক নজরে সব ফিচার ও সুবিধা দেখুন →' : 'See All Features & Benefits →'}
                </button>
              </div>
            </div>
          </div>

          {/* Right: Google Sign-In Card */}
          <div className="lg:col-span-5 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-7 sm:p-8 flex flex-col justify-between space-y-6">
            <div className="space-y-3">
              <div className="text-xs font-bold uppercase tracking-wider text-blue-600">
                HishabDesk Workspace · 15 Days Free Trial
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
                <div>• {lang === 'bn' ? 'নতুন দোকানদার: Google দিয়ে লগইন করে ১৫ দিনের ফ্রি ট্রায়ালে নিজের দোকান চালু করুন।' : 'New Shopkeepers: Sign in with Google to start your 15-day free trial.'}</div>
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
                className="w-full min-h-[48px] py-3.5 px-4 bg-blue-600 hover:bg-blue-700 text-white text-sm font-semibold rounded-xl transition-colors"
              >
                {t.signInBtn}
              </button>

              <button
                type="button"
                onClick={() => openPublicInfo('features')}
                className="w-full min-h-[42px] py-2.5 px-4 border border-slate-200 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800 text-slate-800 dark:text-slate-100 text-xs font-semibold rounded-xl transition-colors"
              >
                {lang === 'bn'
                  ? 'কেনার আগে এক নজরে সব ফিচার ও সুবিধা দেখুন'
                  : 'Explore All Features & Purchase Benefits'}
              </button>

              <div className="p-3 rounded-xl bg-emerald-50/70 dark:bg-emerald-950/20 border border-emerald-200 dark:border-emerald-900/60 flex flex-wrap items-center justify-between gap-2 text-xs">
                <div className="flex items-center gap-2 min-w-0">
                  <Headphones className="w-4 h-4 text-emerald-600 dark:text-emerald-400 shrink-0" />
                  <div className="min-w-0">
                    <div className="font-semibold text-slate-900 dark:text-white">
                      {lang === 'bn' ? 'হেল্প ডেস্ক সাপোর্ট' : 'Help Desk Support'}
                    </div>
                    <div className="font-mono font-bold tabular-nums text-emerald-700 dark:text-emerald-300">
                      {SUPPORT_PHONE_RAW}
                    </div>
                  </div>
                </div>
                <div className="flex items-center gap-1.5 shrink-0">
                  <a
                    href={SUPPORT_TEL_HREF}
                    className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-slate-800 dark:text-slate-200 font-semibold hover:bg-slate-50"
                  >
                    <PhoneCall className="w-3.5 h-3.5 text-blue-600" />
                    <span>{lang === 'bn' ? 'কল' : 'Call'}</span>
                  </a>
                  <a
                    href={SUPPORT_WHATSAPP_HREF}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white font-semibold"
                  >
                    <MessageCircle className="w-3.5 h-3.5" />
                    <span>WhatsApp</span>
                  </a>
                  <button
                    type="button"
                    onClick={() => openPublicInfo('help')}
                    className="px-2.5 py-1.5 rounded-lg border border-emerald-300 dark:border-emerald-800 text-emerald-800 dark:text-emerald-300 font-semibold hover:bg-emerald-100/60"
                  >
                    {lang === 'bn' ? 'গাইড' : 'Desk'}
                  </button>
                </div>
              </div>

              <PWAInstallButton
                lang={lang}
                variant="full"
                onOpenCenter={() => setInstallModalOpen(true)}
              />

              <p className="text-[11px] text-slate-500 dark:text-slate-400 leading-relaxed text-center pt-1">
                {lang === 'bn' ? 'সাইন ইন করার মাধ্যমে আপনি আমাদের ' : 'By signing in, you agree to our '}
                <button
                  type="button"
                  onClick={() => openPublicInfo('terms')}
                  className="text-blue-600 dark:text-blue-400 hover:underline font-medium"
                >
                  {lang === 'bn' ? 'শর্তাবলী (Terms)' : 'Terms & Conditions'}
                </button>
                {lang === 'bn' ? ' এবং ' : ' and '}
                <button
                  type="button"
                  onClick={() => openPublicInfo('privacy')}
                  className="text-blue-600 dark:text-blue-400 hover:underline font-medium"
                >
                  {lang === 'bn' ? 'প্রাইভেসি পলিসি' : 'Privacy Policy'}
                </button>
                {lang === 'bn' ? '-তে সম্মতি দিচ্ছেন।' : '.'}
              </p>
            </div>

            <div className="pt-3 border-t border-slate-100 dark:border-slate-800 space-y-2 text-xs text-slate-500">
              <div className="flex items-center justify-between gap-2">
                <span className="font-medium text-slate-700 dark:text-slate-300">
                  HishabDesk by RahelITbd
                </span>
                <div className="flex items-center gap-3">
                  <button
                    type="button"
                    onClick={() => setDarkMode((d) => !d)}
                    className="inline-flex items-center gap-1 hover:text-slate-900 dark:hover:text-white"
                    title="Toggle Theme"
                  >
                    {darkMode ? <Sun className="w-3.5 h-3.5" /> : <Moon className="w-3.5 h-3.5" />}
                    <span>{darkMode ? 'Light' : 'Dark'}</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => setLang(lang === 'bn' ? 'en' : 'bn')}
                    className="hover:text-slate-900 dark:hover:text-white underline"
                  >
                    {lang === 'bn' ? 'Switch to English' : 'বাংলা ভাষায় দেখুন'}
                  </button>
                </div>
              </div>
              <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-slate-400">
                <span>© {new Date().getFullYear()} Al Amin Hardware Academy</span>
                <div className="flex items-center gap-3">
                  <button
                    type="button"
                    onClick={() => openPublicInfo('help')}
                    className="hover:text-slate-700 dark:hover:text-slate-200 hover:underline font-medium text-emerald-600 dark:text-emerald-400"
                  >
                    {lang === 'bn' ? `হেল্প ডেস্ক · ${SUPPORT_PHONE_RAW}` : `Help Desk · ${SUPPORT_PHONE_RAW}`}
                  </button>
                  <button
                    type="button"
                    onClick={() => openPublicInfo('features')}
                    className="hover:text-slate-700 dark:hover:text-slate-200 hover:underline"
                  >
                    {lang === 'bn' ? 'সকল ফিচার' : 'Features'}
                  </button>
                  <button
                    type="button"
                    onClick={() => openPublicInfo('terms')}
                    className="hover:text-slate-700 dark:hover:text-slate-200 hover:underline"
                  >
                    {lang === 'bn' ? 'Terms' : 'Terms'}
                  </button>
                  <button
                    type="button"
                    onClick={() => openPublicInfo('privacy')}
                    className="hover:text-slate-700 dark:hover:text-slate-200 hover:underline"
                  >
                    {lang === 'bn' ? 'Privacy' : 'Privacy'}
                  </button>
                </div>
              </div>
            </div>
          </div>
        </div>

        <PublicInfoModal
          open={publicInfoOpen}
          tab={publicInfoTab}
          lang={lang}
          isSignedIn={false}
          onChangeTab={setPublicInfoTab}
          onClose={() => setPublicInfoOpen(false)}
          onStartTrial={handleGoogleSignIn}
        />

        <AppInstallModal
          open={installModalOpen}
          onClose={() => setInstallModalOpen(false)}
          lang={lang}
        />
        <OfflineIndicator lang={lang} />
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

  // 3. Signed-in without a profile -> 3-Step Store Setup Wizard (15-Day Free Trial) or Join Existing Shop
  if (!profile) {
    return (
      <ShopSetupWizard
        lang={lang}
        uid={firebaseUser.uid}
        email={firebaseUser.email || ''}
        defaultOwnerName={firebaseUser.displayName || ''}
        initialError={authError}
        onShopCreated={(newProf, shop) => {
          setProfile(newProf);
          setShopTenant(shop);
          setActiveTab('dashboard');
        }}
        onStaffJoined={(newProf) => {
          setProfile(newProf);
        }}
        onSignOut={handleSignOut}
        onToggleLang={() => setLang((l) => (l === 'bn' ? 'en' : 'bn'))}
      />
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
          <div className="pt-3 border-t border-slate-100 dark:border-slate-800 flex items-center justify-between gap-2 text-xs text-slate-500">
            <span>
              Help Desk: <strong className="font-mono text-slate-800 dark:text-slate-200">{SUPPORT_PHONE_RAW}</strong>
            </span>
            <div className="flex items-center gap-2">
              <a href={SUPPORT_TEL_HREF} className="text-blue-600 hover:underline font-medium">
                {lang === 'bn' ? 'কল' : 'Call'}
              </a>
              <span aria-hidden="true">·</span>
              <a
                href={SUPPORT_WHATSAPP_HREF}
                target="_blank"
                rel="noopener noreferrer"
                className="text-emerald-600 hover:underline font-medium"
              >
                WhatsApp
              </a>
            </div>
          </div>
        </div>
      </div>
    );
  }

  // 4. Yearly Subscription Activation Gate for Subscriber Shops
  if (!isSuperAdmin && profile.orgId !== DEFAULT_ORG_ID && !shopSummary.isActive) {
    const isOwner = shopTenant?.ownerUid === firebaseUser.uid || profile.role === 'admin';
    const isTrialEnded = shopTenant?.plan === 'trial' && shopSummary.reason === 'expired';
    return (
      <div className="min-h-screen bg-slate-50 dark:bg-slate-950 flex items-center justify-center p-4 sm:p-6">
        <div className="max-w-lg w-full bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-6 sm:p-8 space-y-5">
          <div className="flex items-start gap-3">
            <HishabDeskLogo size="md" />
            <div className="space-y-1 min-w-0 flex-1">
              <div className="text-xs font-bold text-amber-600 uppercase tracking-wider">
                {shopSummary.reason === 'suspended'
                  ? 'ACCOUNT SUSPENDED'
                  : isTrialEnded
                  ? lang === 'bn'
                    ? '১৫ দিনের ফ্রি ট্রায়াল শেষ হয়েছে'
                    : '15-DAY FREE TRIAL ENDED'
                  : shopSummary.reason === 'expired'
                  ? 'YEARLY LICENSE EXPIRED'
                  : 'YEARLY ACTIVATION REQUIRED'}
              </div>
              <h2 className="text-xl font-bold text-slate-900 dark:text-white truncate">
                {shopTenant?.shopName || 'Subscriber Store'}
              </h2>
              <p className="text-xs text-slate-500 font-mono truncate">
                Shop ID: {profile.orgId} · {profile.email}
              </p>
            </div>
          </div>

          {isTrialEnded && (
            <div className="p-3.5 rounded-xl bg-amber-50 dark:bg-amber-950/30 border border-amber-200 dark:border-amber-900 text-xs text-amber-900 dark:text-amber-200 leading-relaxed">
              {lang === 'bn'
                ? `আপনার ১৫ দিনের ফ্রি ট্রায়ালের মেয়াদ শেষ হয়েছে। দোকানের সকল ডাটা নিরাপদ আছে — ${formatBdt(
                    shopTenant?.annualFeeBdt || YEARLY_SUBSCRIPTION_FEE_BDT
                  )} পেমেন্ট করে TrxID জমা দিন। HishabDesk অ্যাডমিন প্যানেল থেকে এপ্রুভ করার সাথে সাথেই আপনার অটো লাইসেন্স কী তৈরি হয়ে দোকান চালু হয়ে যাবে।`
                : `Your 15-day free trial has ended. All store records are safe. Send ${formatBdt(
                    shopTenant?.annualFeeBdt || YEARLY_SUBSCRIPTION_FEE_BDT
                  )} and submit your TrxID below — once approved in Admin Panel, your auto-generated license key activates your store instantly.`}
            </div>
          )}

          {shopSummary.reason === 'suspended' ? (
            <div className="p-4 rounded-xl bg-red-50 dark:bg-red-950/30 border border-red-200 dark:border-red-900 text-xs text-red-700 dark:text-red-300">
              {lang === 'bn'
                ? 'আপনার দোকানের সাবস্ক্রিপশন সাময়িকভাবে স্থগিত করা হয়েছে। অনুগ্রহ করে HishabDesk হেল্প ডেস্কে যোগাযোগ করুন।'
                : 'This shop subscription has been suspended. Please contact HishabDesk Help Desk.'}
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

              {/* Option B: Pay to 01411170955 & Submit Payment TrxID to HishabDesk */}
              <form
                onSubmit={handleSubmitPaymentTrx}
                className="p-4 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 space-y-3"
              >
                <div className="font-semibold text-sm flex items-center gap-2 text-slate-900 dark:text-white">
                  <CreditCard className="w-4 h-4 text-emerald-600" />
                  <span>
                    {lang === 'bn'
                      ? `২. বিকাশ / নগদ পেমেন্ট TrxID জমা দিন (${formatBdt(
                          shopTenant?.annualFeeBdt || YEARLY_SUBSCRIPTION_FEE_BDT
                        )} / বছর)`
                      : `2. Pay & Submit bKash / Nagad TrxID (${formatBdt(
                          shopTenant?.annualFeeBdt || YEARLY_SUBSCRIPTION_FEE_BDT
                        )} / year)`}
                  </span>
                </div>

                <div className="p-3 rounded-lg bg-emerald-50 dark:bg-emerald-950/30 border border-emerald-200 dark:border-emerald-900 flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <div className="text-[11px] text-emerald-800 dark:text-emerald-300 font-medium">
                      {lang === 'bn'
                        ? 'পেমেন্ট ও হেল্প ডেস্ক নম্বর (bKash / Nagad / Rocket):'
                        : 'Payment & Support Number (bKash / Nagad / Rocket):'}
                    </div>
                    <div className="text-base font-bold font-mono tabular-nums text-emerald-700 dark:text-emerald-300">
                      {SUPPORT_PHONE_RAW}{' '}
                      <span className="text-[11px] font-sans font-normal text-slate-500">
                        ({SUPPORT_PHONE_DISPLAY})
                      </span>
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={handleCopySupport}
                    className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-white dark:bg-slate-900 border border-emerald-300 dark:border-emerald-800 text-emerald-700 dark:text-emerald-300 font-semibold"
                  >
                    {copiedSupport ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
                    <span>{copiedSupport ? 'Copied' : lang === 'bn' ? 'নম্বর কপি' : 'Copy'}</span>
                  </button>
                </div>

                <p className="text-slate-500 leading-relaxed">
                  {lang === 'bn'
                    ? 'উপরের নম্বরে পেমেন্ট করে TrxID সাবমিট করলে HishabDesk অ্যাডমিন প্যানেল থেকে এপ্রুভ করার সাথে সাথেই অটো লাইসেন্স কী জেনারেট হয়ে আপনার দোকান চালু হয়ে যাবে।'
                    : 'Send fee to the number above and submit TrxID. When HishabDesk Admin approves it, an auto-generated license key activates your store automatically.'}
                </p>

                {shopTenant?.paymentTrxId && (
                  <div className="p-2.5 rounded-lg bg-amber-50 dark:bg-amber-950/30 border border-amber-200 dark:border-amber-900 text-amber-800 dark:text-amber-300 font-mono">
                    Submitted: {shopTenant.paymentMethod} · {shopTenant.paymentTrxId} (Pending Admin Approval)
                  </div>
                )}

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
                    placeholder="Payment TrxID"
                    className="flex-1 min-w-[140px] px-3 py-2 font-mono border border-slate-200 dark:border-slate-700 rounded-lg bg-white dark:bg-slate-900"
                  />
                  <button
                    type="submit"
                    disabled={actBusy}
                    className="px-4 py-2 bg-slate-900 dark:bg-emerald-600 text-white font-semibold rounded-lg disabled:opacity-50 whitespace-nowrap"
                  >
                    {lang === 'bn' ? 'জমা দিন' : 'Submit'}
                  </button>
                </div>
              </form>
            </div>
          ) : (
            <div className="p-4 rounded-xl bg-amber-50 dark:bg-amber-950/30 border border-amber-200 dark:border-amber-900 text-xs text-amber-800 dark:text-amber-300">
              {lang === 'bn'
                ? 'এই দোকানের বার্ষিক সাবস্ক্রিপশন এখনো চালু হয়নি। অনুগ্রহ করে দোকানের মালিককে পেমেন্ট বা লাইসেন্স এক্টিভ করতে বলুন।'
                : 'This shop yearly subscription is currently inactive. Ask your shop owner to submit payment or activate a key.'}
            </div>
          )}

          {actMsg && (
            <div className="p-3 rounded-lg bg-blue-50 dark:bg-blue-950/40 border border-blue-200 dark:border-blue-900 text-xs text-blue-800 dark:text-blue-200">
              {actMsg}
            </div>
          )}

          {/* Direct Help Desk Support Bar */}
          <div className="p-3 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 flex flex-wrap items-center justify-between gap-2 text-xs">
            <div className="flex items-center gap-2">
              <Headphones className="w-4 h-4 text-blue-600 shrink-0" />
              <span className="text-slate-600 dark:text-slate-300">
                {lang === 'bn' ? 'সাপোর্ট / WhatsApp:' : 'Help Desk:'}{' '}
                <strong className="font-mono text-slate-900 dark:text-white">{SUPPORT_PHONE_RAW}</strong>
              </span>
            </div>
            <div className="flex items-center gap-2">
              <a
                href={SUPPORT_TEL_HREF}
                className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 font-semibold hover:bg-slate-100"
              >
                <PhoneCall className="w-3.5 h-3.5 text-blue-600" />
                <span>{lang === 'bn' ? 'কল করুন' : 'Call'}</span>
              </a>
              <a
                href={SUPPORT_WHATSAPP_HREF}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white font-semibold"
              >
                <MessageCircle className="w-3.5 h-3.5" />
                <span>WhatsApp</span>
              </a>
            </div>
          </div>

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
  const businessPreset = getBusinessPreset(settings.businessType || shopTenant?.businessType);

  let demoHandledInStorage = false;
  try {
    demoHandledInStorage = localStorage.getItem(`hishabdesk_demo_handled_${profile.orgId}`) === '1';
  } catch {
    demoHandledInStorage = false;
  }
  const hasPaymentOrLicense = Boolean(
    shopTenant?.plan === 'yearly_pro' ||
      shopTenant?.plan === 'owner_lifetime' ||
      shopTenant?.paymentTrxId ||
      shopTenant?.licenseKey ||
      profile.orgId === DEFAULT_ORG_ID
  );
  const showDashboardDemoBanner = !demoHandledInStorage && !hasPaymentOrLicense;

  const navItems: { id: NavTab; label: string; icon: React.ComponentType<{ className?: string }> }[] = [
    { id: 'dashboard', label: t.navDashboard, icon: LayoutDashboard },
    { id: 'pos', label: t.navPos, icon: ShoppingCart },
    {
      id: 'inventory',
      label: lang === 'bn' ? businessPreset.navInventoryBn : businessPreset.navInventoryEn,
      icon: Package,
    },
    { id: 'purchases', label: t.navPurchases, icon: ShoppingBag },
    {
      id: 'shipments',
      label: lang === 'bn' ? businessPreset.navShipmentsBn : businessPreset.navShipmentsEn,
      icon: Ship,
    },
    {
      id: 'dealers',
      label: lang === 'bn' ? businessPreset.navDealersBn : businessPreset.navDealersEn,
      icon: BookOpen,
    },
    {
      id: 'rma',
      label: lang === 'bn' ? businessPreset.navRmaBn : businessPreset.navRmaEn,
      icon: RotateCcw,
    },
    { id: 'reports', label: t.navReports, icon: BarChart3 },
    { id: 'settings', label: t.navSettings, icon: Settings },
    ...(isSuperAdmin
      ? [{ id: 'super_admin' as NavTab, label: t.navSuperAdmin, icon: Building2 }]
      : []),
  ];

  const activeTitle = navItems.find((n) => n.id === activeTab)?.label || t.appName;

  return (
    <div className="min-h-screen w-full max-w-full overflow-x-clip bg-slate-50 dark:bg-slate-950 flex">
      {/* Desktop Sidebar */}
      <aside className="no-print hidden lg:flex lg:w-64 lg:flex-col lg:sticky lg:top-0 lg:h-screen lg:overflow-y-auto bg-slate-900 text-slate-200 border-r border-slate-800 shrink-0">
        <div className="px-5 py-5 border-b border-slate-800 flex items-center gap-3">
          <HishabDeskLogo size="md" />
          <div className="min-w-0 flex-1">
            <div className="text-base font-bold tracking-tight text-white truncate">
              {profile.orgId === DEFAULT_ORG_ID ? t.appName : settings.shopName || t.appName}
            </div>
            <div className="text-[11px] text-slate-400 mt-0.5 truncate">
              {lang === 'bn' ? businessPreset.shortBn : businessPreset.shortEn} ·{' '}
              {profile.orgId === DEFAULT_ORG_ID ? settings.shopName : 'HishabDesk'}
            </div>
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

          <div className="pt-3 mt-3 border-t border-slate-800 space-y-1">
            <button
              type="button"
              onClick={refreshAllData}
              disabled={dataLoading}
              className="w-full flex items-center gap-3 px-3 py-2.5 rounded-lg text-xs font-medium text-slate-300 hover:bg-slate-800/80 hover:text-white transition-colors whitespace-nowrap disabled:opacity-60"
            >
              <RefreshCw className={`w-4 h-4 shrink-0 ${dataLoading ? 'animate-spin text-blue-400' : ''}`} />
              <span>{lang === 'bn' ? 'ডাটা রিফ্রেশ (Sync)' : 'Refresh Data'}</span>
            </button>
            <button
              type="button"
              onClick={() => window.location.reload()}
              className="w-full flex items-center gap-3 px-3 py-2.5 rounded-lg text-xs font-medium text-slate-300 hover:bg-slate-800/80 hover:text-white transition-colors whitespace-nowrap"
            >
              <RotateCw className="w-4 h-4 shrink-0" />
              <span>{lang === 'bn' ? 'অ্যাপ রিলোড (Reload)' : 'Reload App'}</span>
            </button>
            <button
              type="button"
              onClick={() => setDriveModalOpen(true)}
              className="w-full flex items-center gap-3 px-3 py-2.5 rounded-lg text-xs font-medium text-emerald-300 hover:bg-emerald-950/50 hover:text-emerald-200 transition-colors whitespace-nowrap"
            >
              <CloudUpload className="w-4 h-4 shrink-0" />
              <span>{lang === 'bn' ? 'Google Drive / ব্যাকআপ' : 'Drive & Cloud Backup'}</span>
            </button>
            <button
              type="button"
              onClick={() => setManualModalOpen(true)}
              className="w-full flex items-center gap-3 px-3 py-2.5 rounded-lg text-xs font-medium text-amber-300 hover:bg-amber-950/40 hover:text-amber-200 transition-colors whitespace-nowrap"
            >
              <BookOpen className="w-4 h-4 shrink-0" />
              <span>{lang === 'bn' ? 'ইউজার ম্যানুয়াল (গাইড)' : 'User Manual & Guide'}</span>
            </button>
            <button
              type="button"
              onClick={() => openPublicInfo('help')}
              className="w-full flex items-center gap-3 px-3 py-2.5 rounded-lg text-xs font-medium text-blue-300 hover:bg-blue-950/50 hover:text-blue-200 transition-colors whitespace-nowrap"
            >
              <Headphones className="w-4 h-4 shrink-0" />
              <span className="truncate">
                {lang === 'bn' ? `হেল্প ডেস্ক · ${SUPPORT_PHONE_RAW}` : `Help Desk · ${SUPPORT_PHONE_RAW}`}
              </span>
            </button>
          </div>
        </nav>

        <div className="p-4 border-t border-slate-800 space-y-3">
          <div className="flex items-start justify-between gap-2.5">
            <button
              type="button"
              onClick={() => setProfileModalOpen(true)}
              className="flex items-center gap-2.5 min-w-0 flex-1 text-left group rounded-lg hover:bg-slate-800/50 p-1 -m-1 transition-colors"
              title={lang === 'bn' ? 'প্রোফাইল এডিট করুন' : 'Edit Profile'}
            >
              <UserAvatar
                photoUrl={profile.photoUrl}
                name={profile.displayName}
                size="md"
              />
              <div className="text-xs min-w-0 flex-1">
                <div className="font-semibold text-white truncate group-hover:text-blue-300 transition-colors">
                  {profile.displayName}
                </div>
                <div className="text-[11px] text-slate-400 truncate">
                  {profile.designation ||
                    (isSuperAdmin ? 'Platform Owner' : isAdminView ? t.adminRole : t.staffRole)}
                  {staffPreview ? ' (Preview)' : ''}
                </div>
                {profile.bio && (
                  <div className="text-[10px] text-slate-400 truncate mt-0.5">
                    {profile.bio}
                  </div>
                )}
                {!isSuperAdmin && shopTenant?.expiresAt && (
                  <div className="text-[10px] text-slate-500 font-mono mt-0.5">
                    Valid: {formatDateOnly(shopTenant.expiresAt)}
                  </div>
                )}
              </div>
              <Pencil className="w-3.5 h-3.5 text-slate-400 group-hover:text-white shrink-0" />
            </button>
          </div>
          <PWAInstallButton
            lang={lang}
            variant="full"
            onOpenCenter={() => setInstallModalOpen(true)}
          />
          <button
            type="button"
            onClick={handleSignOut}
            className="w-full inline-flex items-center justify-center gap-2 px-3 py-2 text-xs font-medium text-slate-300 hover:text-white bg-slate-800/70 hover:bg-slate-800 rounded-lg"
          >
            <LogOut className="w-3.5 h-3.5" />
            {t.signOut}
          </button>
          <div className="text-[10px] text-slate-500 leading-tight pt-1">
            © {new Date().getFullYear()} Al Amin Hardware Academy · RahelITbd
          </div>
        </div>
      </aside>

      {/* Mobile Native Bottom Action Sheet ("More" Menu) */}
      {mobileMenuOpen && (
        <div className="no-print fixed inset-0 z-50 lg:hidden bg-slate-950/60 backdrop-blur-xs flex items-end">
          <div
            className="flex-1 self-stretch"
            onClick={() => setMobileMenuOpen(false)}
          />
          <div className="fixed inset-x-0 bottom-0 bg-white dark:bg-slate-900 rounded-t-3xl border-t border-slate-200 dark:border-slate-800 p-5 pb-safe space-y-4 max-h-[85vh] overflow-y-auto shadow-2xl">
            <div className="w-10 h-1.5 bg-slate-300 dark:bg-slate-700 rounded-full mx-auto -mt-1" />

            <div className="flex items-center justify-between gap-3 border-b border-slate-100 dark:border-slate-800 pb-3">
              <div className="flex items-center gap-3 min-w-0">
                <UserAvatar
                  photoUrl={profile.photoUrl}
                  name={profile.displayName}
                  size="md"
                />
                <div className="min-w-0">
                  <div className="font-bold text-base text-slate-900 dark:text-white truncate">
                    {profile.orgId === DEFAULT_ORG_ID ? t.appName : settings.shopName || t.appName}
                  </div>
                  <div className="text-xs text-slate-500 truncate">
                    {profile.displayName} · {profile.designation || (isSuperAdmin ? 'Platform Owner' : isAdminView ? t.adminRole : t.staffRole)}
                  </div>
                </div>
              </div>
              <div className="flex items-center gap-2 shrink-0">
                <button
                  type="button"
                  onClick={() => {
                    setMobileMenuOpen(false);
                    setProfileModalOpen(true);
                  }}
                  className="min-h-[38px] inline-flex items-center gap-1.5 px-3 rounded-xl bg-blue-50 dark:bg-blue-950/40 border border-blue-200 dark:border-blue-800 text-blue-700 dark:text-blue-300 text-xs font-semibold"
                >
                  <Pencil className="w-3.5 h-3.5" />
                  <span>{lang === 'bn' ? 'প্রোফাইল' : 'Profile'}</span>
                </button>
                <button
                  type="button"
                  onClick={() => setMobileMenuOpen(false)}
                  className="min-h-[40px] min-w-[40px] flex items-center justify-center rounded-xl bg-slate-100 dark:bg-slate-800"
                  aria-label="Close Menu"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
            </div>

            <div className="grid grid-cols-2 gap-2.5">
              {navItems.map((item) => {
                const Icon = item.icon;
                const active = activeTab === item.id;
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => {
                      setActiveTab(item.id);
                      setMobileMenuOpen(false);
                    }}
                    className={`min-h-[48px] flex items-center gap-2.5 px-3.5 py-2.5 rounded-2xl text-xs font-semibold border transition-colors ${
                      active
                        ? 'bg-blue-600 border-blue-600 text-white'
                        : 'bg-slate-50 dark:bg-slate-950 border-slate-200 dark:border-slate-800 text-slate-700 dark:text-slate-200'
                    }`}
                  >
                    <Icon className="w-4 h-4 shrink-0" />
                    <span className="truncate">{item.label}</span>
                  </button>
                );
              })}
            </div>

            <div className="grid grid-cols-2 gap-2.5 pt-1">
              <button
                type="button"
                onClick={() => {
                  setMobileMenuOpen(false);
                  void refreshAllData();
                }}
                disabled={dataLoading}
                className="min-h-[44px] inline-flex items-center justify-center gap-2 px-3 py-2 bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 rounded-xl text-xs font-semibold disabled:opacity-60"
              >
                <RefreshCw className={`w-4 h-4 ${dataLoading ? 'animate-spin' : ''}`} />
                <span>{lang === 'bn' ? 'ডাটা রিফ্রেশ' : 'Refresh Data'}</span>
              </button>
              <button
                type="button"
                onClick={() => window.location.reload()}
                className="min-h-[44px] inline-flex items-center justify-center gap-2 px-3 py-2 bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 rounded-xl text-xs font-semibold"
              >
                <RotateCw className="w-4 h-4" />
                <span>{lang === 'bn' ? 'অ্যাপ রিলোড' : 'Reload App'}</span>
              </button>
              <button
                type="button"
                onClick={() => {
                  setMobileMenuOpen(false);
                  setDriveModalOpen(true);
                }}
                className="col-span-2 min-h-[44px] inline-flex items-center justify-center gap-2 px-3 py-2 bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-200 dark:border-emerald-800 text-emerald-700 dark:text-emerald-300 rounded-xl text-xs font-semibold"
              >
                <CloudUpload className="w-4 h-4" />
                <span>{lang === 'bn' ? 'Google Drive ও মাস্টার ব্যাকআপ' : 'Google Drive & Master Backup'}</span>
              </button>
              <button
                type="button"
                onClick={() => {
                  setMobileMenuOpen(false);
                  setManualModalOpen(true);
                }}
                className="col-span-2 min-h-[44px] inline-flex items-center justify-center gap-2 px-3 py-2 bg-amber-50 dark:bg-amber-950/30 border border-amber-200 dark:border-amber-800 text-amber-800 dark:text-amber-200 rounded-xl text-xs font-semibold"
              >
                <BookOpen className="w-4 h-4" />
                <span>{lang === 'bn' ? 'ইউজার ম্যানুয়াল ও সব ট্যাবের গাইড' : 'User Manual & Tab Guides'}</span>
              </button>
              <button
                type="button"
                onClick={() => {
                  setMobileMenuOpen(false);
                  openPublicInfo('help');
                }}
                className="col-span-2 min-h-[44px] inline-flex items-center justify-center gap-2 px-3 py-2 bg-slate-100 dark:bg-slate-800/80 border border-slate-200 dark:border-slate-700 text-slate-800 dark:text-slate-100 rounded-xl text-xs font-semibold"
              >
                <Headphones className="w-4 h-4 text-blue-600" />
                <span>
                  {lang === 'bn'
                    ? `হেল্প ডেস্ক & WhatsApp · ${SUPPORT_PHONE_RAW}`
                    : `Help Desk & WhatsApp · ${SUPPORT_PHONE_RAW}`}
                </span>
              </button>
              <button
                type="button"
                onClick={() => {
                  setMobileMenuOpen(false);
                  setInstallModalOpen(true);
                }}
                className="min-h-[44px] inline-flex items-center justify-center gap-2 px-3 py-2 bg-blue-50 dark:bg-blue-950/40 border border-blue-200 dark:border-blue-800 text-blue-700 dark:text-blue-300 rounded-xl text-xs font-semibold"
              >
                <Download className="w-4 h-4" />
                <span>{lang === 'bn' ? 'APK / EXE ডাউনলোড' : 'Install App'}</span>
              </button>
              <button
                type="button"
                onClick={() => setLang(lang === 'bn' ? 'en' : 'bn')}
                className="min-h-[44px] inline-flex items-center justify-center gap-2 px-3 py-2 border border-slate-200 dark:border-slate-700 rounded-xl text-xs font-semibold"
              >
                <span>{lang === 'bn' ? 'English ভাষা' : 'বাংলা ভাষা'}</span>
              </button>
            </div>

            <button
              type="button"
              onClick={handleSignOut}
              className="w-full min-h-[44px] inline-flex items-center justify-center gap-2 py-2.5 text-xs font-semibold text-red-600 dark:text-red-400 bg-red-50 dark:bg-red-950/30 border border-red-200 dark:border-red-900 rounded-xl"
            >
              <LogOut className="w-4 h-4" />
              <span>{t.signOut}</span>
            </button>
          </div>
        </div>
      )}

      {/* Main Content Area */}
      <div className="flex-1 flex flex-col min-w-0 w-full max-w-full overflow-x-clip">
        <header className="no-print sticky top-0 z-30 lg:static bg-white/95 dark:bg-slate-900/95 backdrop-blur-md border-b border-slate-200 dark:border-slate-800 px-3 sm:px-4 lg:px-6 h-14 lg:h-auto lg:py-3 flex items-center justify-between gap-2 min-w-0 w-full">
          <div className="flex items-center gap-2 min-w-0 flex-1">
            <HishabDeskLogo size="sm" className="lg:hidden shrink-0" />
            <div className="min-w-0 flex-1">
              <h1 className="text-sm sm:text-base font-bold text-slate-900 dark:text-white truncate leading-tight">
                {activeTitle}
              </h1>
              <div className="text-[11px] text-slate-500 flex items-center gap-1.5 truncate leading-tight">
                <span className="truncate">{settings.shopName}</span>
                <span aria-hidden="true" className="hidden sm:inline">·</span>
                <span className="hidden sm:inline">
                  {isSuperAdmin ? 'Platform Owner' : isAdminView ? t.adminRole : t.staffRole}
                </span>
                {!isSuperAdmin && shopTenant && (
                  <>
                    <span aria-hidden="true" className="hidden sm:inline">·</span>
                    <span
                      className={`hidden sm:inline font-mono ${
                        shopTenant.plan === 'trial' ? 'text-emerald-600 dark:text-emerald-400 font-semibold' : ''
                      }`}
                    >
                      {shopTenant.plan === 'trial'
                        ? lang === 'bn'
                          ? `১৫ দিন ফ্রি ট্রায়াল (${shopSummary.daysLeft} দিন বাকি)`
                          : `Free Trial (${shopSummary.daysLeft}d left)`
                        : `${shopSummary.daysLeft}d license left`}
                    </span>
                  </>
                )}
              </div>
            </div>
          </div>

          <div className="flex items-center gap-1 sm:gap-2 shrink-0">
            <PWAInstallButton
              lang={lang}
              variant="compact"
              onOpenCenter={() => setInstallModalOpen(true)}
            />
            <button
              type="button"
              onClick={() => toggleGuideEnabled()}
              title={
                guideEnabled
                  ? lang === 'bn'
                    ? 'ব্যবহার গাইড বন্ধ করুন'
                    : 'Hide inline guides'
                  : lang === 'bn'
                  ? 'ব্যবহার গাইড চালু করুন'
                  : 'Show inline guides'
              }
              aria-label={lang === 'bn' ? 'ব্যবহার গাইড' : 'Toggle Guide'}
              className={`min-h-[36px] min-w-[36px] inline-flex items-center justify-center gap-1.5 px-2 sm:px-2.5 py-1.5 rounded-lg border text-xs font-medium whitespace-nowrap shrink-0 transition-colors ${
                guideEnabled
                  ? 'border-blue-300 dark:border-blue-700 bg-blue-50 dark:bg-blue-950/40 text-blue-700 dark:text-blue-300'
                  : 'border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800'
              }`}
            >
              <BookOpen className="w-3.5 h-3.5 shrink-0" />
              <span className="hidden md:inline">
                {guideEnabled
                  ? lang === 'bn'
                    ? 'গাইড: চালু'
                    : 'Guide: On'
                  : lang === 'bn'
                  ? 'গাইড'
                  : 'Guide'}
              </span>
            </button>
            <button
              type="button"
              onClick={refreshAllData}
              disabled={dataLoading}
              title="Sync Database"
              aria-label="Sync Database"
              className="min-h-[36px] min-w-[36px] flex items-center justify-center rounded-lg border border-slate-200 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800 text-slate-600 dark:text-slate-300"
            >
              <RefreshCw className={`w-4 h-4 ${dataLoading ? 'animate-spin' : ''}`} />
            </button>
            <button
              type="button"
              onClick={() => setLang(lang === 'bn' ? 'en' : 'bn')}
              className="hidden sm:inline-flex min-h-[36px] items-center px-2.5 py-1.5 text-xs font-semibold border border-slate-200 dark:border-slate-700 rounded-lg hover:bg-slate-50 dark:hover:bg-slate-800 whitespace-nowrap shrink-0"
            >
              {lang === 'bn' ? 'EN' : 'বাংলা'}
            </button>
            <button
              type="button"
              onClick={() => setDarkMode((d) => !d)}
              className="min-h-[36px] min-w-[36px] flex items-center justify-center rounded-lg border border-slate-200 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800 text-slate-600 dark:text-slate-300"
              title="Toggle Theme"
              aria-label="Toggle Theme"
            >
              {darkMode ? <Sun className="w-4 h-4" /> : <Moon className="w-4 h-4" />}
            </button>
            <button
              type="button"
              onClick={() => setProfileModalOpen(true)}
              className="hidden sm:inline-flex min-h-[36px] items-center gap-2 px-1.5 sm:px-2 py-1 rounded-lg border border-slate-200 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800 text-slate-700 dark:text-slate-200 shrink-0"
              title={lang === 'bn' ? 'প্রোফাইল এডিট করুন' : 'Edit Profile'}
            >
              <UserAvatar
                photoUrl={profile.photoUrl}
                name={profile.displayName}
                size="xs"
              />
              <span className="hidden xl:inline text-xs font-medium max-w-[110px] truncate">
                {profile.displayName}
              </span>
            </button>
            <button
              type="button"
              onClick={() => setActiveTab('pos')}
              className="hidden sm:inline-flex min-h-[36px] items-center gap-1.5 px-3.5 py-1.5 bg-blue-600 hover:bg-blue-700 text-white text-xs font-semibold rounded-lg whitespace-nowrap shrink-0"
            >
              <ShoppingCart className="w-3.5 h-3.5" />
              {t.newMemo}
            </button>
          </div>
        </header>

        {!isSuperAdmin &&
          profile.orgId !== DEFAULT_ORG_ID &&
          shopTenant &&
          shopTenant.plan !== 'owner_lifetime' &&
          !shopTenant.paymentTrxId &&
          !shopTenant.licenseKey &&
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

        <GuideHintsContext.Provider value={guideEnabled}>
        <main className="no-print flex-1 p-3 sm:p-4 lg:p-6 pb-20 lg:pb-6 max-w-[1440px] w-full min-w-0 mx-auto overflow-x-clip">
          <TabGuideBar
            tab={activeTab}
            lang={lang}
            showGuide={guideEnabled}
            onHideGuide={() => toggleGuideEnabled(false)}
            onOpenFullManual={() => setManualModalOpen(true)}
          />
          {activeTab === 'dashboard' && (
            <DashboardPage
              lang={lang}
              isAdminView={isAdminView}
              shopName={settings.shopName}
              businessPreset={businessPreset}
              paymentBkashNagad={settings.paymentBkashNagad}
              storePhone={settings.phone}
              products={products}
              dealers={dealers}
              sales={sales}
              shipments={shipments}
              rmaClaims={rmaClaims}
              ledgerEntries={ledgerEntries}
              onNavigate={setActiveTab}
              onPrintSale={(s) => openPrintModal(s, 'a4', false)}
              onSeedDemo={handleSeedDemo}
              onDeleteDemoData={handleDeleteDemoData}
              hasDemoData={hasDemoData}
              showDemoBanner={showDashboardDemoBanner}
              onRefresh={refreshAllData}
              onOpenPublicInfo={openPublicInfo}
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
              bundles={productBundles}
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
              userName={profile.displayName}
              shopName={settings.shopName}
              businessPreset={businessPreset}
              defaultRmbRate={settings.defaultRmbRate}
              products={products}
              branches={branches}
              stockTransfers={stockTransfers}
              sales={sales}
              purchases={purchases}
              purchaseReturns={purchaseReturns}
              shipments={shipments}
              stockAdjustments={stockAdjustments}
              stockMovements={stockMovements}
              bundles={productBundles}
              suppliers={suppliers}
              onRefresh={refreshAllData}
            />
          )}

          {activeTab === 'purchases' && (
            <PurchasesPage
              lang={lang}
              isAdminView={isAdminView}
              orgId={profile.orgId}
              uid={firebaseUser.uid}
              userName={profile.displayName}
              products={products}
              suppliers={suppliers}
              purchases={purchases}
              purchaseReturns={purchaseReturns}
              purchaseOrders={purchaseOrders}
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
              businessPreset={businessPreset}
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
              businessPreset={businessPreset}
              paymentBkashNagad={settings.paymentBkashNagad}
              storePhone={settings.phone}
              dealers={dealers}
              sales={sales}
              ledgerEntries={ledgerEntries}
              onRefresh={refreshAllData}
              onPrintSale={(s) => openPrintModal(s, 'a4', false)}
            />
          )}

          {activeTab === 'rma' && (
            <RmaPage
              lang={lang}
              orgId={profile.orgId}
              uid={firebaseUser.uid}
              businessPreset={businessPreset}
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
              payrolls={payrolls}
              auditLogs={auditLogs}
              cashClosings={cashClosings}
              staffUsers={staffUsers}
              stockAdjustments={stockAdjustments}
              onRefresh={refreshAllData}
            />
          )}

          {activeTab === 'settings' && (
            <SettingsUsersPage
              lang={lang}
              orgId={profile.orgId}
              uid={firebaseUser.uid}
              profile={profile}
              googlePhotoUrl={firebaseUser.photoURL || ''}
              isActualAdmin={isActualAdmin}
              staffPreview={staffPreview}
              onToggleStaffPreview={() => setStaffPreview((v) => !v)}
              settings={settings}
              shopTenant={shopTenant}
              onRefresh={refreshAllData}
              onShopUpdated={setShopTenant}
              onProfileUpdated={(updated) =>
                setProfile((prev) =>
                  prev ? { ...prev, ...updated } : prev
                )
              }
              onSeedDemo={handleSeedDemo}
              onDeleteDemoData={handleDeleteDemoData}
              onDeleteAllStoreData={handleDeleteAllStoreData}
              hasDemoData={hasDemoData}
              seeding={seeding}
              onOpenInstallModal={() => setInstallModalOpen(true)}
              onOpenDriveBackup={() => setDriveModalOpen(true)}
              onOpenHelpDesk={() => openPublicInfo('help')}
            />
          )}

          {activeTab === 'super_admin' && isSuperAdmin && (
            <SuperAdminPage lang={lang} uid={firebaseUser.uid} />
          )}
        </main>
        </GuideHintsContext.Provider>

        <footer className="no-print border-t border-slate-200 dark:border-slate-800 px-3 sm:px-4 lg:px-6 py-3 pb-20 lg:pb-3 text-[11px] text-slate-500 flex flex-col sm:flex-row sm:flex-wrap items-center justify-between gap-2 text-center sm:text-left">
          <span className="truncate max-w-full">
            © {new Date().getFullYear()} Al Amin Hardware Academy
          </span>
          <div className="flex flex-wrap items-center justify-center gap-x-2.5 gap-y-1">
            <button
              type="button"
              onClick={() => openPublicInfo('help')}
              className="font-semibold text-emerald-600 dark:text-emerald-400 hover:underline whitespace-nowrap"
            >
              {lang === 'bn' ? `হেল্প · ${SUPPORT_PHONE_RAW}` : `Help · ${SUPPORT_PHONE_RAW}`}
            </button>
            <span aria-hidden="true">·</span>
            <button
              type="button"
              onClick={() => openPublicInfo('features')}
              className="hover:text-slate-900 dark:hover:text-white hover:underline whitespace-nowrap"
            >
              {lang === 'bn' ? 'ফিচার' : 'Features'}
            </button>
            <span aria-hidden="true">·</span>
            <button
              type="button"
              onClick={() => openPublicInfo('terms')}
              className="hover:text-slate-900 dark:hover:text-white hover:underline whitespace-nowrap"
            >
              Terms
            </button>
            <span aria-hidden="true">·</span>
            <button
              type="button"
              onClick={() => openPublicInfo('privacy')}
              className="hover:text-slate-900 dark:hover:text-white hover:underline whitespace-nowrap"
            >
              Privacy
            </button>
          </div>
          <span>
            HishabDesk · <strong className="text-slate-700 dark:text-slate-300">RahelITbd</strong>
          </span>
        </footer>
      </div>

      {/* Mobile Native Bottom Tab Bar */}
      <nav
        aria-label="Mobile Navigation"
        className="no-print lg:hidden fixed bottom-0 left-0 right-0 z-40 bg-white/95 dark:bg-slate-900/95 backdrop-blur-md border-t border-slate-200 dark:border-slate-800 pb-safe"
      >
        <div className="grid grid-cols-5 h-16 items-center">
          {(
            [
              {
                id: 'dashboard' as NavTab,
                label: lang === 'bn' ? 'হোম' : 'Home',
                icon: LayoutDashboard,
              },
              {
                id: 'pos' as NavTab,
                label: lang === 'bn' ? 'মেমো/POS' : 'POS',
                icon: ShoppingCart,
              },
              {
                id: 'inventory' as NavTab,
                label: lang === 'bn' ? 'স্টক' : 'Stock',
                icon: Package,
              },
              {
                id: 'dealers' as NavTab,
                label: lang === 'bn' ? 'ডিলার' : 'Dealers',
                icon: BookOpen,
              },
            ] as const
          ).map((tab) => {
            const Icon = tab.icon;
            const active = activeTab === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                onClick={() => setActiveTab(tab.id)}
                className={`min-h-[48px] flex flex-col items-center justify-center gap-0.5 transition-colors active:scale-95 ${
                  active
                    ? 'text-blue-600 dark:text-blue-400 font-semibold'
                    : 'text-slate-500 dark:text-slate-400 font-medium'
                }`}
              >
                <Icon className="w-5 h-5" />
                <span className="text-[10px] tracking-tight truncate max-w-[64px]">
                  {tab.label}
                </span>
              </button>
            );
          })}

          <button
            type="button"
            onClick={() => setMobileMenuOpen(true)}
            className={`min-h-[48px] flex flex-col items-center justify-center gap-0.5 transition-colors active:scale-95 ${
              ['purchases', 'shipments', 'rma', 'reports', 'settings', 'super_admin'].includes(activeTab)
                ? 'text-blue-600 dark:text-blue-400 font-semibold'
                : 'text-slate-500 dark:text-slate-400 font-medium'
            }`}
          >
            <Menu className="w-5 h-5" />
            <span className="text-[10px] tracking-tight">
              {lang === 'bn' ? 'মেনু' : 'More'}
            </span>
          </button>
        </div>
      </nav>

      <PrintMemoModal
        sale={printSale}
        settings={settings}
        initialFormat={printFormat}
        isQuotation={printIsQuotation}
        onClose={() => {
          setPrintSale(null);
          setPrintIsQuotation(false);
        }}
      />

      <AppInstallModal
        open={installModalOpen}
        onClose={() => setInstallModalOpen(false)}
        lang={lang}
      />

      <PublicInfoModal
        open={publicInfoOpen}
        tab={publicInfoTab}
        lang={lang}
        isSignedIn={true}
        onChangeTab={setPublicInfoTab}
        onClose={() => setPublicInfoOpen(false)}
      />

      <UserManualModal
        open={manualModalOpen}
        initialTab={activeTab}
        lang={lang}
        isSuperAdmin={isSuperAdmin}
        onClose={() => setManualModalOpen(false)}
        onNavigateTab={setActiveTab}
      />

      <BackupCenterModal
        open={driveModalOpen}
        onClose={() => setDriveModalOpen(false)}
        lang={lang}
        orgId={profile.orgId}
        userEmail={profile.email}
        settings={settings}
        onRefreshSync={refreshAllData}
        fallbackSnapshot={{
          products,
          dealers,
          sales,
          shipments,
          rmaClaims,
          ledgerEntries,
          suppliers,
          purchases,
          purchaseReturns,
          payrolls,
          cashClosings,
          branches,
          stockTransfers,
          stockAdjustments,
          stockMovements,
          purchaseOrders,
          productBundles,
        }}
      />

      <ProfileEditModal
        open={profileModalOpen}
        onClose={() => setProfileModalOpen(false)}
        lang={lang}
        uid={firebaseUser.uid}
        profile={profile}
        googlePhotoUrl={firebaseUser.photoURL || ''}
        onSaved={(updated) =>
          setProfile((prev) => (prev ? { ...prev, ...updated } : prev))
        }
      />

      <OfflineIndicator lang={lang} />
    </div>
  );
}
