import {
  getRedirectResult,
  GoogleAuthProvider,
  onAuthStateChanged,
  signInWithCredential,
  signInWithPopup,
  signInWithRedirect,
  signOut,
  type User,
} from 'firebase/auth';
import { collection, doc, onSnapshot } from 'firebase/firestore';
import {
  BarChart3,
  BellRing,
  BookOpen,
  Building2,
  CloudUpload,
  CreditCard,
  Download,
  ExternalLink,
  Fingerprint,
  Headphones,
  KeyRound,
  LayoutDashboard,
  Loader2,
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
import { useCallback, useEffect, useRef, useState } from 'react';
import {
  AppInstallModal,
  DIRECT_APK_DOWNLOAD_URL,
  OfflineIndicator,
  PWAInstallButton,
} from './components/AppInstallCenter';
import { BackupCenterModal } from './components/BackupCenterModal';
import { BiometricLockModal } from './components/BiometricLockModal';
import { DeleteAccountModal } from './components/DeleteAccountModal';
import { OptionalPinSetupModal } from './components/OptionalPinSetupModal';
import {
  fetchUserSecurity,
  type UserSecurityRecord,
} from './services/userSecurityService';
import {
  getLastBiometricDeviceHint,
  isBiometricEnabled,
  recordAppHidden,
  shouldAutoLockAfterResume,
} from './utils/biometricAuth';
import {
  HishabDeskLogo,
  SUPPORT_PHONE_DISPLAY,
  SUPPORT_PHONE_RAW,
  SUPPORT_TEL_HREF,
  SUPPORT_WHATSAPP_HREF,
} from './components/HishabDeskLogo';
import { HishabDeskLoader, TopSyncProgressBar } from './components/HishabDeskLoader';
import { PrintMemoModal, type PrintFormat } from './components/PrintCenter';
import { DigitalMemoVerifyView } from './components/DigitalMemoVerifyView';
import { LoginShowcase } from './components/LoginShowcase';
import {
  getPaymentMethodOptions,
  PaymentAccountsBox,
} from './components/PaymentAccountsBox';
import { ProfileEditModal } from './components/ProfileEditModal';
import { PricingPlansSelector } from './components/PricingPlansSelector';
import { PublicInfoModal, type PublicInfoTab } from './components/PublicInfoCenter';
import { ShopSetupWizard } from './components/ShopSetupWizard';
import { UserAvatar } from './components/UserAvatar';
import { APP_VERSION_LABEL } from './config/appVersion';
import {
  GuideHintsContext,
  TabGuideBar,
  UserManualModal,
} from './components/UserManualCenter';
import { getBusinessPreset, getPresetShort } from './config/businessPresets';
import { getCountryPreset } from './config/countries';
import {
  getCycleLabel,
  getPlanPrice,
  getPlanShortLabel,
  isPaidPlan,
} from './config/subscriptionPlans';
import {
  auth,
  clearGoogleAccessToken,
  db,
  getGoogleAccessToken,
  googleProvider,
} from './firebase';
import {
  findExistingShopBackup,
  uploadShopBackupToDrive,
} from './services/driveBackupService';
import {
  dismissDailyBackupToday,
  isDailyBackupDue,
  markDriveBackupDone,
} from './utils/dailyAutoBackup';
import { useBackHandler, useRootMobileBack } from './hooks/useMobileBack';
import { formatUserError } from './utils/friendlyError';
import {
  hasNativeGoogleSignIn,
  hideNativeSplashScreen,
  isAndroidWebView,
  isNativeAppShell,
  LIVE_WEB_APP_URL,
  openExternalUrl,
  signInWithNativeGoogle,
  signOutNativeGoogle,
  syncNativeStatusBar,
} from './utils/platform';
import {
  clearOfflineSessionSnapshot,
  flushPendingOfflineWrites,
  isLikelyOfflineError,
  loadAnyOfflineSessionSnapshot,
  loadOfflineSessionSnapshot,
  requestPersistentDeviceStorage,
  saveOfflineSessionSnapshot,
} from './utils/offlineSync';
import {
  clearMemoryDeltaCache,
  COLD_COOLDOWN_MS,
  COLD_FULL_RECONCILE_MS,
  isCollectionInScope,
  syncCollectionDelta,
  WARM_COOLDOWN_MS,
  type CollectionKey,
  type SyncScope,
} from './utils/deltaSync';
import { getLangDir, LANG_OPTIONS, makeL, useT } from './i18n';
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
  fetchCommissionSlabs,
  fetchContraEntries,
  fetchCourierSettlements,
  fetchDealers,
  fetchExpenseBudgets,
  fetchFxContracts,
  fetchLedgerEntries,
  fetchLocalPurchases,
  fetchPartners,
  fetchPartnerTransactions,
  fetchPayrolls,
  fetchPdcCheques,
  fetchPeriodLocks,
  fetchPlatformPaymentConfig,
  fetchPriceRules,
  fetchProducts,
  fetchProductBundles,
  fetchPurchaseOrders,
  fetchPurchaseReturns,
  fetchQuotations,
  fetchRecurringExpenses,
  fetchRmaClaims,
  fetchSaleReturns,
  fetchSales,
  fetchShipments,
  fetchShopTenant,
  fetchStaffAttendance,
  fetchStaffTargets,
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
  tsMillis,
  YEARLY_SUBSCRIPTION_FEE_BDT,
} from './services/erpService';
import type {
  AccountingPeriodLock,
  AuditLog,
  BillingCycle,
  Branch,
  CashClosing,
  ChinaShipment,
  CommissionSlab,
  ContraEntry,
  CourierSettlement,
  Dealer,
  ExpenseBudget,
  FxContract,
  LangCode,
  LedgerTransaction,
  LocalPurchase,
  PaidShopPlan,
  Partner,
  PartnerTransaction,
  PdcCheque,
  PlatformPaymentConfig,
  PriceBookRule,
  Product,
  ProductBundle,
  PurchaseOrder,
  PurchaseReturn,
  Quotation,
  RecurringExpense,
  RmaClaim,
  SaleMemo,
  SaleReturn,
  ShopTenant,
  StaffAttendance,
  StaffPayroll,
  StaffTarget,
  StockAdjustment,
  StockMovement,
  StockTransfer,
  StoreSettings,
  Supplier,
  UserProfile,
} from './types';
import { formatBdt, formatDateOnly, setActiveStoreLocale } from './utils/format';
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
      if (saved === 'en' || saved === 'hi' || saved === 'ur' || saved === 'bn') {
        return saved;
      }
      return 'bn';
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
  const [dailyBackupDue, setDailyBackupDue] = useState(false);
  const [dailyAutoBackupDoneMsg, setDailyAutoBackupDoneMsg] = useState(false);
  const [profileModalOpen, setProfileModalOpen] = useState(false);
  const [lockedDeleteOpen, setLockedDeleteOpen] = useState(false);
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
  const L = makeL(lang);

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
  const [paymentConfig, setPaymentConfig] = useState<PlatformPaymentConfig | null>(null);
  const [authError, setAuthError] = useState('');
  const [signingIn, setSigningIn] = useState(false);
  const [needsExternalAuth, setNeedsExternalAuth] = useState(false);
  const [staffPreview, setStaffPreview] = useState(false);
  const [biometricEnabled, setBiometricEnabled] = useState(false);
  const [biometricLocked, setBiometricLocked] = useState(false);
  const [securityChecking, setSecurityChecking] = useState(false);
  const [userSecurity, setUserSecurity] = useState<UserSecurityRecord | null>(null);
  const [pinSetupPromptOpen, setPinSetupPromptOpen] = useState(false);
  const biometricBootCheckedUidRef = useRef<string | null>(null);
  const freshGoogleSignInRef = useRef(false);

  // Subscription Activation Gate state
  const [licenseInput, setLicenseInput] = useState('');
  const [selectedPlan, setSelectedPlan] = useState<PaidShopPlan>('yearly_pro');
  const [selectedCycle, setSelectedCycle] = useState<BillingCycle>('yearly');
  const gatePaymentMethodOptions = getPaymentMethodOptions(paymentConfig);
  const [payMethod, setPayMethod] = useState('bKash');
  const [payTrxId, setPayTrxId] = useState('');
  const [actBusy, setActBusy] = useState(false);
  const [actMsg, setActMsg] = useState('');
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
    const opts = getPaymentMethodOptions(paymentConfig);
    if (!opts.includes(payMethod)) {
      setPayMethod(opts[0] || 'bKash');
    }
  }, [paymentConfig, payMethod]);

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

  // ERP Data state
  const [dataLoading, setDataLoading] = useState(false);
  const [hasLoadedWorkspace, setHasLoadedWorkspace] = useState(false);
  const [syncProgress, setSyncProgress] = useState<{ done: number; total: number }>({
    done: 0,
    total: 26,
  });
  const [failedCollections, setFailedCollections] = useState<string[]>([]);
  const [dataErrorDetail, setDataErrorDetail] = useState('');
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
  const [quotations, setQuotations] = useState<Quotation[]>([]);
  const [saleReturns, setSaleReturns] = useState<SaleReturn[]>([]);
  const [recurringExpenses, setRecurringExpenses] = useState<RecurringExpense[]>([]);
  const [partners, setPartners] = useState<Partner[]>([]);
  const [partnerTransactions, setPartnerTransactions] = useState<PartnerTransaction[]>([]);
  const [courierSettlements, setCourierSettlements] = useState<CourierSettlement[]>([]);
  const [periodLocks, setPeriodLocks] = useState<AccountingPeriodLock[]>([]);
  const [pdcCheques, setPdcCheques] = useState<PdcCheque[]>([]);
  const [contraEntries, setContraEntries] = useState<ContraEntry[]>([]);
  const [fxContracts, setFxContracts] = useState<FxContract[]>([]);
  const [commissionSlabs, setCommissionSlabs] = useState<CommissionSlab[]>([]);
  const [priceRules, setPriceRules] = useState<PriceBookRule[]>([]);
  const [staffAttendances, setStaffAttendances] = useState<StaffAttendance[]>([]);
  const [staffTargets, setStaffTargets] = useState<StaffTarget[]>([]);
  const [expenseBudgets, setExpenseBudgets] = useState<ExpenseBudget[]>([]);
  const [adminPendingTrxCount, setAdminPendingTrxCount] = useState(0);
  const [adminExpiringCount, setAdminExpiringCount] = useState(0);

  // Print Modal state
  const [printSale, setPrintSale] = useState<SaleMemo | null>(null);
  const [printFormat, setPrintFormat] = useState<PrintFormat>('a4');
  const [printIsQuotation, setPrintIsQuotation] = useState(false);

  // Native-feel mobile/PWA Back button & gesture navigation
  const hasMainTabs = Boolean(firebaseUser && profile && profile.active);
  const { showExitToast } = useRootMobileBack({
    activeTab,
    hasTabNavigation: hasMainTabs,
    onNavigateTab: (tab) => setActiveTab(tab),
  });

  // Register drawer first (lowest priority), then modals (LIFO: last opened closes first)
  useBackHandler(mobileMenuOpen, () => setMobileMenuOpen(false));
  useBackHandler(installModalOpen, () => setInstallModalOpen(false));
  useBackHandler(driveModalOpen, () => setDriveModalOpen(false));
  useBackHandler(profileModalOpen, () => setProfileModalOpen(false));
  useBackHandler(manualModalOpen, () => setManualModalOpen(false));
  useBackHandler(publicInfoOpen, () => setPublicInfoOpen(false));
  useBackHandler(lockedDeleteOpen, () => setLockedDeleteOpen(false));
  useBackHandler(Boolean(printSale), () => {
    setPrintSale(null);
    setPrintIsQuotation(false);
  });

  const backExitToast = showExitToast ? (
    <div
      role="status"
      aria-live="polite"
      className="no-print fixed bottom-[80px] sm:bottom-6 left-1/2 -translate-x-1/2 z-[100] px-4 py-2 rounded-xl bg-slate-900/95 dark:bg-slate-800/95 text-white text-xs font-medium shadow-lg border border-slate-700/60 whitespace-nowrap pointer-events-none hd-slide-in"
    >
      {L(
        'অ্যাপ থেকে বের হতে আবার ব্যাক চাপুন',
        'Press back again to exit',
        'ऐप से बाहर निकलने के लिए फिर से बैक दबाएँ',
        'ایپ سے باہر نکلنے کے لیے دوبارہ بیک دبائیں'
      )}
    </div>
  ) : null;

  useEffect(() => {
    document.documentElement.classList.toggle('dark', darkMode);
    document.documentElement.style.colorScheme = darkMode ? 'dark' : 'light';
    const metaTheme = document.querySelector('meta[name="theme-color"]');
    if (metaTheme) {
      metaTheme.setAttribute('content', darkMode ? '#020617' : '#f8fafc');
    }
    syncNativeStatusBar(darkMode);
    try {
      localStorage.setItem('hishabdesk_dark_mode', String(darkMode));
    } catch {
      // ignore storage errors
    }
  }, [darkMode]);

  useEffect(() => {
    document.documentElement.lang = lang;
    document.documentElement.dir = getLangDir(lang);
    try {
      localStorage.setItem('hishabdesk_lang', lang);
    } catch {
      // ignore storage errors
    }
  }, [lang]);

  useEffect(() => {
    const activeCountry = settings.countryCode || shopTenant?.countryCode;
    setActiveStoreLocale({
      countryCode: activeCountry,
      currencyCode: settings.currencyCode || shopTenant?.currencyCode,
      currencySymbol: settings.currencySymbol || shopTenant?.currencySymbol,
      phoneDialCode:
        settings.phoneDialCode ||
        getCountryPreset(activeCountry).phoneDialCode,
    });
  }, [
    settings.countryCode,
    settings.currencyCode,
    settings.currencySymbol,
    settings.phoneDialCode,
    shopTenant?.countryCode,
    shopTenant?.currencyCode,
    shopTenant?.currencySymbol,
  ]);

  useEffect(() => {
    void requestPersistentDeviceStorage();
  }, []);

  const syncCurrentUserProfile = useCallback(async (user: User) => {
    setAuthError('');
    const cachedSession = loadOfflineSessionSnapshot(user.uid);
    const isOfflineNow = typeof navigator !== 'undefined' && !navigator.onLine;

    // Instant native-like startup when device is offline
    if (isOfflineNow && cachedSession) {
      setProfile(cachedSession.profile);
      setShopTenant(cachedSession.shop);
      setProfileLoading(false);
      return;
    }

    // Hydrate immediately from device cache so there is no blank wait screen
    if (cachedSession) {
      setProfile((prev) => prev || cachedSession.profile);
      setShopTenant((prev) => prev || cachedSession.shop);
      setProfileLoading(false);
    } else {
      setProfileLoading(true);
    }

    try {
      const [{ profile: userProf, shop }, pCfg] = await Promise.all([
        syncUserProfileOnLogin({
          uid: user.uid,
          email: user.email || '',
          displayName: user.displayName || 'Store User',
          photoUrl: user.photoURL || undefined,
        }),
        fetchPlatformPaymentConfig().catch(() => null),
      ]);
      setProfile(userProf);
      setShopTenant(shop);
      if (pCfg) setPaymentConfig(pCfg);
      saveOfflineSessionSnapshot(user.uid, userProf, shop, {
        uid: user.uid,
        email: user.email || '',
        displayName: user.displayName || userProf?.displayName || 'Store User',
        photoURL: user.photoURL || userProf?.photoUrl || null,
      });
    } catch (err) {
      if (cachedSession && isLikelyOfflineError(err)) {
        setProfile(cachedSession.profile);
        setShopTenant(cachedSession.shop);
      } else {
        setAuthError(formatUserError(err, lang));
      }
    } finally {
      setProfileLoading(false);
    }
  }, [lang]);

  useEffect(() => {
    let settled = false;
    const offlineSnapAtBoot =
      typeof navigator !== 'undefined' && !navigator.onLine
        ? loadAnyOfflineSessionSnapshot()
        : null;

    // When launching the closed app completely offline with a saved session,
    // immediately open the workspace in <100ms instead of showing the login screen.
    if (offlineSnapAtBoot) {
      settled = true;
      setFirebaseUser(offlineSnapAtBoot.authUser as unknown as User);
      setProfile(offlineSnapAtBoot.profile);
      setShopTenant(offlineSnapAtBoot.shop);
      setProfileLoading(false);
      setAuthReady(true);
    }

    // Recover redirect sign-in results (non-blocking) if returning from OAuth redirect
    if (typeof navigator === 'undefined' || navigator.onLine) {
      getRedirectResult(auth)
        .then((res) => {
          if (res?.user) {
            freshGoogleSignInRef.current = true;
          }
        })
        .catch(() => {
          // Ignore benign empty redirect results
        });
    }

    const fallbackTimer = setTimeout(() => {
      if (!settled) {
        const savedSnap = loadAnyOfflineSessionSnapshot();
        if (savedSnap) {
          setFirebaseUser(savedSnap.authUser as unknown as User);
          setProfile(savedSnap.profile);
          setShopTenant(savedSnap.shop);
          setProfileLoading(false);
        }
        setAuthReady(true);
        hideNativeSplashScreen();
      }
    }, 2200);

    const unsub = onAuthStateChanged(
      auth,
      async (user) => {
        settled = true;
        clearTimeout(fallbackTimer);
        if (!user) {
          const isOfflineNow = typeof navigator !== 'undefined' && !navigator.onLine;
          const savedSnap = isOfflineNow ? loadAnyOfflineSessionSnapshot() : null;
          if (savedSnap) {
            // Stay inside the saved offline session instead of kicking user to login screen
            setFirebaseUser(savedSnap.authUser as unknown as User);
            setProfile(savedSnap.profile);
            setShopTenant(savedSnap.shop);
            setProfileLoading(false);
            setAuthReady(true);
            return;
          }
          clearOfflineSessionSnapshot();
          setFirebaseUser(null);
          setProfile(null);
          setShopTenant(null);
          setPaymentConfig(null);
          setProfileLoading(false);
          setAuthReady(true);
          return;
        }
        setFirebaseUser(user);
        setAuthReady(true);
        hideNativeSplashScreen();
        await syncCurrentUserProfile(user);
      },
      (err) => {
        settled = true;
        clearTimeout(fallbackTimer);
        const savedSnap = loadAnyOfflineSessionSnapshot();
        if (savedSnap && isLikelyOfflineError(err)) {
          setFirebaseUser(savedSnap.authUser as unknown as User);
          setProfile(savedSnap.profile);
          setShopTenant(savedSnap.shop);
          setProfileLoading(false);
        } else {
          setAuthError(formatUserError(err, lang));
          setProfileLoading(false);
        }
        setAuthReady(true);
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

  // Live payment TrxID & expiring-soon counter ONLY for Super Admin
  useEffect(() => {
    if (!firebaseUser || !isSuperAdmin) {
      setAdminPendingTrxCount(0);
      setAdminExpiringCount(0);
      return;
    }
    const unsub = onSnapshot(
      collection(db, 'shops'),
      (snap) => {
        let pending = 0;
        let expiring = 0;
        snap.docs.forEach((d) => {
          const s = { ...(d.data() as ShopTenant), id: d.id };
          if (s.id === DEFAULT_ORG_ID || s.plan === 'owner_lifetime') return;
          const sum = getShopStatusSummary(s);
          if (s.paymentTrxId && (s.plan === 'trial' || !sum.isActive)) {
            pending += 1;
          }
          if (sum.isActive && sum.daysLeft >= 0 && sum.daysLeft <= 7) {
            expiring += 1;
          }
        });
        setAdminPendingTrxCount(pending);
        setAdminExpiringCount(expiring);
      },
      () => {
        // Silent listener error; Super Admin tab still refreshes manually
      }
    );
    return () => unsub();
  }, [firebaseUser, isSuperAdmin]);

  const refreshAllData = useCallback(async (opts?: { forceFull?: boolean; scope?: SyncScope }) => {
    if (!firebaseUser || !profile?.active || !canAccessWorkspace) return;
    const forceFull = Boolean(opts?.forceFull);
    const scope: SyncScope = opts?.scope || (forceFull ? 'full' : 'boot');
    const orgId = profile.orgId;
    const isAdmin = profile.role === 'admin';
    const totalTasks = isAdmin ? 35 : 24;
    let completedTasks = 0;
    setDataLoading(true);
    setSyncProgress({ done: 0, total: totalTasks });
    setFailedCollections([]);
    setDataErrorDetail('');
    // Never trap the user on the full-screen buffering loader offline or on dead Wi-Fi
    const offlineBootReleaseTimer = window.setTimeout(() => {
      setHasLoadedWorkspace(true);
      setDataLoading(false);
    }, typeof navigator !== 'undefined' && !navigator.onLine ? 1200 : 4500);
    try {
      const failedLabels: string[] = [];
      const readOrTrack = async <T,>(label: string, promise: Promise<T>, fallback: T): Promise<T> => {
        try {
          return await promise;
        } catch (err) {
          failedLabels.push(label);
          console.error(`[HishabDesk] Failed to load ${label} (org=${orgId}):`, err);
          return fallback;
        } finally {
          completedTasks += 1;
          setSyncProgress({ done: completedTasks, total: totalTasks });
        }
      };

      const shouldLoadSettings =
        forceFull || scope === 'full' || scope === 'boot' || scope === 'pos' || scope === 'settings';
      const byCreatedDesc = <T extends { createdAt?: { toMillis?: () => number; seconds?: number; nanoseconds?: number } }>(a: T, b: T) =>
        tsMillis(b.createdAt) - tsMillis(a.createdAt);
      const byUpdatedDesc = <T extends { updatedAt?: { toMillis?: () => number; seconds?: number; nanoseconds?: number } }>(a: T, b: T) =>
        tsMillis(b.updatedAt) - tsMillis(a.updatedAt);

      const delta = <T extends { id: string }>(
        key: CollectionKey,
        tsField: 'updatedAt' | 'createdAt',
        maxRows: number,
        cooldownMs: number,
        fullFetcher: () => Promise<T[]>,
        sortFn: (a: T, b: T) => number,
        fullReconcileMs?: number
      ) =>
        syncCollectionDelta<T>({
          orgId,
          key,
          tsField,
          maxRows,
          forceFull,
          inScope: isCollectionInScope(key, scope),
          cooldownMs,
          fullReconcileMs,
          fullFetcher,
          sortFn,
        });

      const deltaUsers = () =>
        delta<UserProfile & { id: string }>(
          'users',
          'updatedAt',
          100,
          COLD_COOLDOWN_MS,
          async () => {
            const list = await listUsers(orgId);
            return list.map((u) => ({ ...u, id: u.uid }));
          },
          (a, b) => (a.displayName || '').localeCompare(b.displayName || ''),
          COLD_FULL_RECONCILE_MS
        );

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
        qts,
        atts,
        tgts,
        bdgs,
        srets,
        recexps,
        prts,
        ptxs,
        csetts,
        plocks,
        pdcs,
        contras,
        fxs,
        cslabs,
        prules,
      ] = await Promise.all([
        shouldLoadSettings
          ? readOrTrack<StoreSettings>(
              'settings',
              loadOrInitSettings(orgId, firebaseUser.uid, isAdmin),
              settings
            )
          : readOrTrack<StoreSettings>('settings', Promise.resolve(settings), settings),
        readOrTrack('products', delta('products', 'updatedAt', 400, 0, () => fetchProducts(orgId), byUpdatedDesc), products),
        readOrTrack('dealers', delta('dealers', 'updatedAt', 300, 0, () => fetchDealers(orgId), (a, b) => a.name.localeCompare(b.name)), dealers),
        readOrTrack('sales', delta('sales', 'updatedAt', 250, 0, () => fetchSales(orgId), byCreatedDesc), sales),
        readOrTrack('shipments', delta('shipments', 'updatedAt', 120, WARM_COOLDOWN_MS, () => fetchShipments(orgId), byCreatedDesc), shipments),
        readOrTrack('rma_claims', delta('rma_claims', 'updatedAt', 150, WARM_COOLDOWN_MS, () => fetchRmaClaims(orgId), byCreatedDesc), rmaClaims),
        readOrTrack('ledger_entries', delta('ledger_entries', 'createdAt', 250, 0, () => fetchLedgerEntries(orgId), byCreatedDesc), ledgerEntries),
        readOrTrack('suppliers', delta('suppliers', 'updatedAt', 200, WARM_COOLDOWN_MS, () => fetchSuppliers(orgId), (a, b) => a.shopName.localeCompare(b.shopName)), suppliers),
        readOrTrack('purchases', delta('purchases', 'createdAt', 200, WARM_COOLDOWN_MS, () => fetchLocalPurchases(orgId), byCreatedDesc), purchases),
        isAdmin ? readOrTrack('payrolls', delta('payrolls', 'createdAt', 200, WARM_COOLDOWN_MS, () => fetchPayrolls(orgId), byCreatedDesc), payrolls) : Promise.resolve([]),
        isAdmin ? readOrTrack('audit_logs', delta('audit_logs', 'createdAt', 120, WARM_COOLDOWN_MS, () => fetchAuditLogs(orgId), byCreatedDesc), auditLogs) : Promise.resolve([]),
        isAdmin ? readOrTrack('users', deltaUsers(), staffUsers.map((u) => ({ ...u, id: u.uid }))) : Promise.resolve([]),
        readOrTrack('cash_closings', delta('cash_closings', 'createdAt', 120, WARM_COOLDOWN_MS, () => fetchCashClosings(orgId), byCreatedDesc), cashClosings),
        readOrTrack('branches', delta('branches', 'updatedAt', 30, COLD_COOLDOWN_MS, () => fetchBranches(orgId), (a, b) => Number(b.isDefault) - Number(a.isDefault) || a.name.localeCompare(b.name), COLD_FULL_RECONCILE_MS), branches),
        readOrTrack('stock_transfers', delta('stock_transfers', 'createdAt', 150, WARM_COOLDOWN_MS, () => fetchStockTransfers(orgId), byCreatedDesc), stockTransfers),
        readOrTrack('purchase_returns', delta('purchase_returns', 'createdAt', 150, WARM_COOLDOWN_MS, () => fetchPurchaseReturns(orgId), byCreatedDesc), purchaseReturns),
        readOrTrack('stock_adjustments', delta('stock_adjustments', 'createdAt', 200, WARM_COOLDOWN_MS, () => fetchStockAdjustments(orgId), byCreatedDesc), stockAdjustments),
        readOrTrack('stock_movements', delta('stock_movements', 'createdAt', 350, 0, () => fetchStockMovements(orgId), byCreatedDesc), stockMovements),
        readOrTrack('purchase_orders', delta('purchase_orders', 'updatedAt', 150, WARM_COOLDOWN_MS, () => fetchPurchaseOrders(orgId), byCreatedDesc), purchaseOrders),
        readOrTrack('product_bundles', delta('product_bundles', 'updatedAt', 100, COLD_COOLDOWN_MS, () => fetchProductBundles(orgId), (a, b) => a.name.localeCompare(b.name), COLD_FULL_RECONCILE_MS), productBundles),
        readOrTrack('quotations', delta('quotations', 'updatedAt', 200, WARM_COOLDOWN_MS, () => fetchQuotations(orgId), byCreatedDesc), quotations),
        readOrTrack('staff_attendance', delta('staff_attendance', 'createdAt', 250, WARM_COOLDOWN_MS, () => fetchStaffAttendance(orgId), (a, b) => b.date.localeCompare(a.date) || a.staffName.localeCompare(b.staffName)), staffAttendances),
        readOrTrack('staff_targets', delta('staff_targets', 'updatedAt', 100, COLD_COOLDOWN_MS, () => fetchStaffTargets(orgId), byCreatedDesc, COLD_FULL_RECONCILE_MS), staffTargets),
        isAdmin ? readOrTrack('expense_budgets', delta('expense_budgets', 'updatedAt', 100, COLD_COOLDOWN_MS, () => fetchExpenseBudgets(orgId), (a, b) => b.month.localeCompare(a.month), COLD_FULL_RECONCILE_MS), expenseBudgets) : Promise.resolve([]),
        readOrTrack('sale_returns', delta('sale_returns', 'createdAt', 200, WARM_COOLDOWN_MS, () => fetchSaleReturns(orgId), byCreatedDesc), saleReturns),
        isAdmin ? readOrTrack('recurring_expenses', delta('recurring_expenses', 'updatedAt', 100, COLD_COOLDOWN_MS, () => fetchRecurringExpenses(orgId), byCreatedDesc, COLD_FULL_RECONCILE_MS), recurringExpenses) : Promise.resolve([]),
        isAdmin ? readOrTrack('partners', delta('partners', 'updatedAt', 100, COLD_COOLDOWN_MS, () => fetchPartners(orgId), (a, b) => (a.name || '').localeCompare(b.name || ''), COLD_FULL_RECONCILE_MS), partners) : Promise.resolve([]),
        isAdmin ? readOrTrack('partner_transactions', delta('partner_transactions', 'createdAt', 200, COLD_COOLDOWN_MS, () => fetchPartnerTransactions(orgId), byCreatedDesc, COLD_FULL_RECONCILE_MS), partnerTransactions) : Promise.resolve([]),
        isAdmin ? readOrTrack('courier_settlements', delta('courier_settlements', 'createdAt', 150, WARM_COOLDOWN_MS, () => fetchCourierSettlements(orgId), byCreatedDesc), courierSettlements) : Promise.resolve([]),
        readOrTrack('period_locks', delta('period_locks', 'updatedAt', 100, COLD_COOLDOWN_MS, () => fetchPeriodLocks(orgId), (a, b) => b.monthLabel.localeCompare(a.monthLabel), COLD_FULL_RECONCILE_MS), periodLocks),
        isAdmin ? readOrTrack('pdc_cheques', delta('pdc_cheques', 'updatedAt', 150, WARM_COOLDOWN_MS, () => fetchPdcCheques(orgId), (a, b) => a.maturityDate.localeCompare(b.maturityDate)), pdcCheques) : Promise.resolve([]),
        isAdmin ? readOrTrack('contra_entries', delta('contra_entries', 'createdAt', 150, COLD_COOLDOWN_MS, () => fetchContraEntries(orgId), byCreatedDesc, COLD_FULL_RECONCILE_MS), contraEntries) : Promise.resolve([]),
        isAdmin ? readOrTrack('fx_contracts', delta('fx_contracts', 'updatedAt', 150, COLD_COOLDOWN_MS, () => fetchFxContracts(orgId), (a, b) => b.contractDate.localeCompare(a.contractDate), COLD_FULL_RECONCILE_MS), fxContracts) : Promise.resolve([]),
        readOrTrack('commission_slabs', delta('commission_slabs', 'updatedAt', 100, COLD_COOLDOWN_MS, () => fetchCommissionSlabs(orgId), (a, b) => a.metric.localeCompare(b.metric) || a.minAmount - b.minAmount, COLD_FULL_RECONCILE_MS), commissionSlabs),
        readOrTrack('price_rules', delta('price_rules', 'updatedAt', 100, COLD_COOLDOWN_MS, () => fetchPriceRules(orgId), (a, b) => b.minQty - a.minQty, COLD_FULL_RECONCILE_MS), priceRules),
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
      setQuotations(qts);
      setStaffAttendances(atts);
      setStaffTargets(tgts);
      setExpenseBudgets(bdgs);
      setSaleReturns(srets);
      setRecurringExpenses(recexps);
      setPartners(prts);
      setPartnerTransactions(ptxs);
      setCourierSettlements(csetts);
      setPeriodLocks(plocks);
      setPdcCheques(pdcs);
      setContraEntries(contras);
      setFxContracts(fxs);
      setCommissionSlabs(cslabs);
      setPriceRules(prules);

      if (failedLabels.length > 0) {
        setFailedCollections(failedLabels);
      }
    } catch (err) {
      setDataErrorDetail(formatUserError(err, lang));
    } finally {
      window.clearTimeout(offlineBootReleaseTimer);
      setDataLoading(false);
      setHasLoadedWorkspace(true);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [firebaseUser, profile, canAccessWorkspace, lang]);

  const refreshFull = useCallback(() => refreshAllData({ forceFull: true, scope: 'full' }), [refreshAllData]);
  const refreshDashboard = useCallback(() => refreshAllData({ scope: 'dashboard' }), [refreshAllData]);
  const refreshPos = useCallback(() => refreshAllData({ scope: 'pos' }), [refreshAllData]);
  const refreshInventory = useCallback(() => refreshAllData({ scope: 'inventory' }), [refreshAllData]);
  const refreshPurchases = useCallback(() => refreshAllData({ scope: 'purchases' }), [refreshAllData]);
  const refreshShipments = useCallback(() => refreshAllData({ scope: 'shipments' }), [refreshAllData]);
  const refreshDealers = useCallback(() => refreshAllData({ scope: 'dealers' }), [refreshAllData]);
  const refreshRma = useCallback(() => refreshAllData({ scope: 'rma' }), [refreshAllData]);
  const refreshReports = useCallback(() => refreshAllData({ scope: 'reports' }), [refreshAllData]);
  const refreshSettings = useCallback(() => refreshAllData({ scope: 'settings' }), [refreshAllData]);

  useEffect(() => {
    if (authReady && canAccessWorkspace) {
      void refreshAllData({ scope: 'boot' });
    }
  }, [authReady, canAccessWorkspace, refreshAllData]);

  // Daily Google Drive Auto-Backup check: runs silently when an in-memory Drive token is active,
  // or surfaces a slim dismissible 1-tap reminder once per day when online.
  useEffect(() => {
    if (!authReady || !canAccessWorkspace || !profile?.orgId) {
      setDailyBackupDue(false);
      return;
    }
    const orgId = profile.orgId;
    let running = false;

    const evaluateDailyBackup = async () => {
      if (running) return;
      const online = typeof navigator === 'undefined' ? true : navigator.onLine;
      if (!online) {
        setDailyBackupDue(false);
        return;
      }
      if (!isDailyBackupDue(orgId)) {
        setDailyBackupDue(false);
        return;
      }
      const token = getGoogleAccessToken();
      if (!token) {
        setDailyBackupDue(true);
        return;
      }
      running = true;
      try {
        const existing = await findExistingShopBackup(token, orgId);
        await uploadShopBackupToDrive({
          accessToken: token,
          orgId,
          settings,
          existingFileId: existing?.id,
          fallback: {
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
          },
        });
        markDriveBackupDone(orgId);
        setDailyBackupDue(false);
        setDailyAutoBackupDoneMsg(true);
        window.setTimeout(() => setDailyAutoBackupDoneMsg(false), 5000);
      } catch {
        setDailyBackupDue(true);
      } finally {
        running = false;
      }
    };

    const timer = window.setTimeout(() => {
      void evaluateDailyBackup();
    }, 3000);
    const onOnline = () => {
      void evaluateDailyBackup();
    };
    window.addEventListener('online', onOnline);
    return () => {
      window.clearTimeout(timer);
      window.removeEventListener('online', onOnline);
    };
  }, [authReady, canAccessWorkspace, profile?.orgId]);

  const handleGoogleSignIn = async () => {
    if (signingIn) return;
    setAuthError('');
    setNeedsExternalAuth(false);

    // 1. Native Android APK path: use Android Credential Manager + Firebase signInWithCredential()
    if (hasNativeGoogleSignIn()) {
      setSigningIn(true);
      freshGoogleSignInRef.current = true;
      const safetyReset = window.setTimeout(() => {
        setSigningIn(false);
      }, 25000);
      try {
        const { idToken } = await signInWithNativeGoogle();
        const credential = GoogleAuthProvider.credential(idToken);
        await signInWithCredential(auth, credential);
      } catch (err) {
        freshGoogleSignInRef.current = false;
        const msg = err instanceof Error ? err.message : String(err || '');
        const lower = msg.toLowerCase();
        // Benign user cancellation from native Google account picker
        if (lower.includes('cancel') || lower.includes('12501')) {
          return;
        }
        setAuthError(formatUserError(err, lang));
      } finally {
        window.clearTimeout(safetyReset);
        setSigningIn(false);
      }
      return;
    }

    // 2. Embedded Android WebView without native plugin: guide user to Chrome safely
    if (isNativeAppShell() && isAndroidWebView()) {
      setNeedsExternalAuth(true);
      setAuthError(
        L(
          'Google-এর নিরাপত্তার কারণে Android APK WebView-এর ভেতরে সরাসরি Google পপআপ লগইন ব্লক থাকে। নিচের "Chrome ব্রাউজারে খুলুন" বাটনে ট্যাপ করে নিরাপদে লগইন করুন অথবা সরাসরি ফোন অ্যাপ হিসেবে ইনস্টল করুন।',
          'For security, Google blocks sign-in popups inside embedded Android WebView APKs. Tap "Open in Chrome" below to sign in safely or install directly as a web app.',
          'सुरक्षा कारणों से Google Android WebView APK के अंदर साइन-इन पॉपअप ब्लॉक करता है। सुरक्षित लॉगिन के लिए नीचे "Chrome में खोलें" पर टैप करें।',
          'سیکیورٹی کی وجہ سے Google Android WebView APK کے اندر سائن ان پاپ اپ بلاک کرتا ہے۔ محفوظ لاگ ان کے لیے نیچے "Chrome میں کھولیں" پر ٹیپ کریں۔'
        )
      );
      return;
    }

    // 3. Standard Web / Desktop EXE popup flow with redirect fallback
    setSigningIn(true);
    freshGoogleSignInRef.current = true;
    const safetyReset = window.setTimeout(() => {
      setSigningIn(false);
    }, 15000);
    try {
      await signInWithPopup(auth, googleProvider);
    } catch (err) {
      freshGoogleSignInRef.current = false;
      const code =
        err && typeof err === 'object' && 'code' in err
          ? String((err as { code?: unknown }).code || '')
          : '';
      const msg = err instanceof Error ? err.message : String(err || '');
      const combined = `${code} ${msg}`.toLowerCase();

      if (
        combined.includes('disallowed_useragent') ||
        combined.includes('operation-not-supported-in-this-environment')
      ) {
        setNeedsExternalAuth(true);
      } else if (combined.includes('popup-blocked')) {
        try {
          await signInWithRedirect(auth, googleProvider);
          return;
        } catch (redirectErr) {
          setAuthError(formatUserError(redirectErr, lang));
          return;
        }
      }
      setAuthError(formatUserError(err, lang));
    } finally {
      window.clearTimeout(safetyReset);
      setSigningIn(false);
    }
  };

  useEffect(() => {
    if (!authReady || !firebaseUser?.uid || !profile?.active) {
      if (!firebaseUser) {
        biometricBootCheckedUidRef.current = null;
        setBiometricEnabled(false);
        setBiometricLocked(false);
        setSecurityChecking(false);
        setUserSecurity(null);
        setPinSetupPromptOpen(false);
      }
      return;
    }

    const uid = firebaseUser.uid;
    const localEnabled = isBiometricEnabled(uid);
    if (localEnabled) {
      setBiometricEnabled(true);
    }

    if (biometricBootCheckedUidRef.current === uid) {
      return;
    }
    biometricBootCheckedUidRef.current = uid;
    const isFreshLogin = freshGoogleSignInRef.current;
    freshGoogleSignInRef.current = false;

    // Immediate local lock on reopen/reload/re-login if local biometric exists
    if (localEnabled) {
      setBiometricLocked(true);
    }

    // Hold workspace behind a brief security verification overlay so dashboard never flashes
    setSecurityChecking(true);
    let active = true;
    void fetchUserSecurity(uid, true)
      .then((sec) => {
        if (!active) return;
        setUserSecurity(sec);
        const anyEnabled = Boolean(sec.pinEnabled || sec.passkeys.length > 0 || localEnabled);
        setBiometricEnabled(anyEnabled);
        if (anyEnabled) {
          // Always require PIN / Passkey on sign-in, re-login, and app reopen when configured
          setBiometricLocked(true);
          setPinSetupPromptOpen(false);
        } else {
          setBiometricLocked(false);
          if (isFreshLogin && !sec.pinPromptDismissed) {
            setPinSetupPromptOpen(true);
          }
        }
      })
      .catch(() => {
        // Keep graceful offline fallback if security doc unreachable
      })
      .finally(() => {
        if (active) setSecurityChecking(false);
      });

    return () => {
      active = false;
    };
  }, [authReady, firebaseUser, profile?.active]);

  useEffect(() => {
    const uid = firebaseUser?.uid;
    if (!uid || !biometricEnabled) return;
    const onVisibilityChange = () => {
      if (document.visibilityState === 'hidden') {
        recordAppHidden();
      } else if (document.visibilityState === 'visible') {
        if (shouldAutoLockAfterResume(uid, userSecurity?.autoLockMinutes)) {
          setBiometricLocked(true);
        }
      }
    };
    document.addEventListener('visibilitychange', onVisibilityChange);
    return () => document.removeEventListener('visibilitychange', onVisibilityChange);
  }, [firebaseUser?.uid, biometricEnabled, userSecurity?.autoLockMinutes]);

  useEffect(() => {
    const handleBackOnline = async () => {
      if (!firebaseUser || !profile?.active || !canAccessWorkspace) return;
      const flushed = await flushPendingOfflineWrites();
      if (flushed) {
        await refreshAllData({ scope: 'boot' });
      }
    };
    window.addEventListener('online', handleBackOnline);
    return () => window.removeEventListener('online', handleBackOnline);
  }, [firebaseUser, profile?.active, canAccessWorkspace, refreshAllData]);

  const resetClientWorkspaceState = () => {
    setProfile(null);
    setShopTenant(null);
    setAuthError('');
    setFailedCollections([]);
    setDataErrorDetail('');
    setHasLoadedWorkspace(false);
    setSyncProgress({ done: 0, total: 35 });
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
    setQuotations([]);
    setSaleReturns([]);
    setRecurringExpenses([]);
    setPartners([]);
    setPartnerTransactions([]);
    setCourierSettlements([]);
    setPeriodLocks([]);
    setPdcCheques([]);
    setContraEntries([]);
    setFxContracts([]);
    setCommissionSlabs([]);
    setPriceRules([]);
    setStaffAttendances([]);
    setStaffTargets([]);
    setExpenseBudgets([]);
    setAdminPendingTrxCount(0);
    setAdminExpiringCount(0);
    setLockedDeleteOpen(false);
    setBiometricLocked(false);
    setBiometricEnabled(false);
    setSecurityChecking(false);
    setUserSecurity(null);
    setPinSetupPromptOpen(false);
    biometricBootCheckedUidRef.current = null;
    freshGoogleSignInRef.current = false;
  };

  const handleSignOut = async () => {
    clearGoogleAccessToken();
    clearOfflineSessionSnapshot();
    clearMemoryDeltaCache();
    await signOutNativeGoogle();
    await signOut(auth);
    resetClientWorkspaceState();
  };

  const handleAfterAccountDeleted = () => {
    clearGoogleAccessToken();
    clearOfflineSessionSnapshot();
    clearMemoryDeltaCache();
    resetClientWorkspaceState();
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
      await seedSampleErpData(
        profile.orgId,
        firebaseUser.uid,
        profile.displayName,
        settings.businessType || shopTenant?.businessType
      );
      markDemoHandled(profile.orgId);
      await refreshAllData({ forceFull: true, scope: 'full' });
    } finally {
      setSeeding(false);
    }
  };

  const handleDeleteDemoData = async () => {
    if (!firebaseUser || !profile) return { deletedCount: 0 };
    const result = await deleteDemoErpData(profile.orgId, firebaseUser.uid, profile.displayName);
    markDemoHandled(profile.orgId);
    await refreshAllData({ forceFull: true, scope: 'full' });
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
    await refreshAllData({ forceFull: true, scope: 'full' });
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
      setActMsg(
        formatUserError(
          err,
          lang,
          L('লাইসেন্স চালু করা যায়নি।', 'License activation failed.', 'लाइसेंस सक्रिय नहीं हो सका।', 'لائسنس فعال نہیں ہو سکا۔')
        )
      );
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
      await submitShopPaymentTrx(profile.orgId, payMethod, payTrxId, selectedPlan, selectedCycle);
      const refreshed = await fetchShopTenant(profile.orgId);
      setShopTenant(refreshed);
      const planText = `${getPlanShortLabel(selectedPlan, lang)} · ${getCycleLabel(selectedCycle, lang)} (${formatBdt(
        getPlanPrice(selectedPlan, selectedCycle)
      )})`;
      setActMsg(
        L(
          `পেমেন্ট TrxID জমা হয়েছে (${planText})! HishabDesk অ্যাডমিন যাচাই করে আপনার প্ল্যান চালু করে দিবেন।`,
          `Payment TrxID submitted (${planText})! HishabDesk Admin will verify and activate your selected plan shortly.`,
          `भुगतान TrxID जमा हो गया (${planText})! HishabDesk एडमिन जांच कर आपका प्लान सक्रिय कर देंगे।`,
          `ادائیگی TrxID جمع ہو گیا (${planText})! HishabDesk ایڈمن تصدیق کر کے آپ کا پلان فعال کر دیں گے۔`
        )
      );
    } catch (err) {
      setActMsg(
        formatUserError(
          err,
          lang,
          L('TrxID জমা দেওয়া যায়নি।', 'Failed to submit TrxID.', 'TrxID जमा नहीं हो सका।', 'TrxID جمع نہیں ہو سکا۔')
        )
      );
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
          L(
            'লাইসেন্স এখনো অ্যাক্টিভ হয়নি। অ্যাডমিন অনুমোদনের পর আবার চেক করুন অথবা লাইসেন্স কী দিন।',
            'License is not active yet. Enter an activation key or wait for HishabDesk approval.',
            'लाइसेंस अभी सक्रिय नहीं है। लाइसेंस कुंजी दर्ज करें या एडमिन अनुमोदन की प्रतीक्षा करें।',
            'لائسنس ابھی فعال نہیں ہے۔ لائسنس کی درج کریں یا ایڈمن منظوری کا انتظار کریں۔'
          )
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
    return <HishabDeskLoader lang={lang} mode="boot" />;
  }

  // 1. Unauthenticated Commercial SaaS Landing & Sign-In Screen
  if (!firebaseUser) {
    return (
      <div className="min-h-[100dvh] bg-slate-100/80 dark:bg-slate-950 flex items-center justify-center p-4 sm:p-6 lg:p-10 pt-[max(1rem,env(safe-area-inset-top,0px))] pb-[max(1rem,env(safe-area-inset-bottom,0px))]">
        <div className="max-w-6xl w-full grid grid-cols-1 lg:grid-cols-12 gap-5 lg:gap-6 items-stretch">
          {/* Left: Interactive Live Prototype Carousel */}
          <LoginShowcase
            lang={lang}
            yearlyFeeBdt={YEARLY_SUBSCRIPTION_FEE_BDT}
            onOpenFeatures={() => openPublicInfo('features')}
          />

          {/* Right: Google Sign-In Card */}
          <div className="lg:col-span-5 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-6 sm:p-8 flex flex-col justify-between gap-6">
            <div className="space-y-3">
              <div className="flex items-center justify-between gap-2">
                <div className="text-xs font-semibold text-blue-600 dark:text-blue-400">
                  {L('১৫ দিনের ফ্রি ট্রায়াল', '15 Days Free Trial', '15 दिन निःशुल्क ट्रायल', '15 دن مفت ٹرائل')}
                </div>
                <div className="flex items-center gap-1.5 shrink-0">
                  <button
                    type="button"
                    onClick={() => setDarkMode((d) => !d)}
                    aria-label={darkMode ? 'Switch to light mode' : 'Switch to dark mode'}
                    title={darkMode ? L('লাইট মোড চালু করুন', 'Switch to Light Mode') : L('ডার্ক মোড চালু করুন', 'Switch to Dark Mode')}
                    className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-semibold border border-slate-200 dark:border-slate-700 rounded-lg bg-slate-50 dark:bg-slate-950 text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors"
                  >
                    {darkMode ? (
                      <Sun className="w-3.5 h-3.5 text-amber-400" />
                    ) : (
                      <Moon className="w-3.5 h-3.5 text-slate-600" />
                    )}
                    <span className="hidden sm:inline">{darkMode ? L('লাইট', 'Light') : L('ডার্ক', 'Dark')}</span>
                  </button>
                  <select
                    value={lang}
                    onChange={(e) => setLang(e.target.value as LangCode)}
                    aria-label="Language"
                    className="px-2.5 py-1.5 text-xs font-semibold border border-slate-200 dark:border-slate-700 rounded-lg bg-slate-50 dark:bg-slate-950 text-slate-800 dark:text-slate-200"
                  >
                    {LANG_OPTIONS.map((opt) => (
                      <option key={opt.code} value={opt.code}>
                        {opt.nativeLabel}
                      </option>
                    ))}
                  </select>
                </div>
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
                  {L('দোকানদার, ব্রাঞ্চ ও স্টাফদের জন্য সহজ লগইন:', 'For Shop Owners, Branches & Staff:', 'दुकानदार, ब्रांच व स्टाफ के लिए लॉगिन:', 'دکاندار، برانچ اور اسٹاف کے لیے لاگ ان:')}
                </div>
                <div>• {L('নতুন দোকানদার: Google দিয়ে লগইন করে ১৫ দিনের ফ্রি ট্রায়ালে নিজের দোকান চালু করুন।', 'New Shopkeepers: Sign in with Google to start your 15-day free trial.', 'नए दुकानदार: Google से लॉगिन कर 15 दिन का निःशुल्क ट्रायल शुरू करें।', 'نئے دکاندار: Google سے لاگ ان کر کے 15 دن کا مفت ٹرائل شروع کریں۔')}</div>
                <div>• {L('ব্রাঞ্চ হেড / প্রি-অ্যাপ্রুভড স্টাফ: মালিক আপনার Gmail যোগ করে দিলে সেই Gmail দিয়ে লগইন করলেই সরাসরি আপনার ব্রাঞ্চ ও শেয়ার্ড বাকি খাতা খুলে যাবে।', 'Branch Head / Invited Staff: Sign in with the Gmail added by the owner to access your locked branch POS & shared due khata.', 'ब्रांच हेड / आमंत्रित स्टाफ: मालिक द्वारा जोड़े गए Gmail से लॉगिन कर अपनी शाखा व साझा खाता खोलें।', 'برانچ ہیڈ / مدعو اسٹاف: مالک کے شامل کردہ Gmail سے لاگ ان کر کے اپنی برانچ اور مشترکہ کھاتہ کھولیں۔')}</div>
                <div>• {L('অন্যান্য স্টাফ: লগইনের পর দোকানের Shop ID দিয়ে অনুমোদনের রিকোয়েস্ট পাঠান।', 'Other Staff: Enter your Shop ID after login to request counter access.', 'अन्य स्टाफ: लॉगिन के बाद अपनी Shop ID दर्ज कर अनुमति का अनुरोध करें।', 'دیگر اسٹاف: لاگ ان کے بعد اپنی Shop ID درج کر کے رسائی کی درخواست دیں۔')}</div>
              </div>

              {authError && (
                <div className="p-3 rounded-lg bg-red-50 dark:bg-red-950/40 border border-red-200 dark:border-red-900 text-xs text-red-700 dark:text-red-300 break-words space-y-2.5">
                  <div>{authError}</div>
                  {needsExternalAuth && (
                    <button
                      type="button"
                      onClick={() => void openExternalUrl(LIVE_WEB_APP_URL)}
                      className="w-full min-h-[40px] py-2 px-3 bg-blue-600 hover:bg-blue-700 text-white text-xs font-semibold rounded-lg inline-flex items-center justify-center gap-2 transition-colors"
                    >
                      <ExternalLink className="w-3.5 h-3.5 shrink-0" />
                      <span>
                        {L(
                          'Chrome ব্রাউজারে খুলুন (লগইন ও অ্যাপ ইনস্টল)',
                          'Open in Chrome (Sign In & Install App)',
                          'Chrome में खोलें (लॉगिन व इंस्टॉल)',
                          'Chrome میں کھولیں (لاگ ان اور انسٹال)'
                        )}
                      </span>
                    </button>
                  )}
                </div>
              )}

              <button
                type="button"
                disabled={signingIn}
                onClick={handleGoogleSignIn}
                className="w-full min-h-[48px] py-3 px-4 bg-slate-900 hover:bg-slate-800 dark:bg-blue-600 dark:hover:bg-blue-700 disabled:opacity-70 text-white text-sm font-semibold rounded-xl inline-flex items-center justify-center gap-2.5 transition-colors"
              >
                {signingIn ? (
                  <Loader2 className="w-4 h-4 shrink-0 animate-spin" />
                ) : (
                  <svg className="w-4 h-4 shrink-0" viewBox="0 0 24 24" aria-hidden="true">
                    <path fill="#EA4335" d="M12 5.38c1.62 0 3.06.56 4.21 1.64l3.15-3.15C17.45 2.09 14.97 1 12 1 7.7 1 3.99 3.47 2.18 7.07l3.66 2.84c.87-2.6 3.3-4.53 6.16-4.53z" />
                    <path fill="#4285F4" d="M22.56 12.25c0-.78-.07-1.53-.2-2.25H12v4.26h5.92c-.26 1.37-1.04 2.53-2.21 3.31v2.77h3.57c2.08-1.92 3.28-4.74 3.28-8.09z" />
                    <path fill="#FBBC05" d="M5.84 14.09c-.22-.66-.35-1.36-.35-2.09s.13-1.43.35-2.09V7.07H2.18C1.43 8.55 1 10.22 1 12s.43 3.45 1.18 4.93l2.85-2.22.81-.62z" />
                    <path fill="#34A853" d="M12 23c2.97 0 5.46-.98 7.28-2.66l-3.57-2.77c-.98.66-2.23 1.06-3.71 1.06-2.86 0-5.29-1.93-6.16-4.53H2.18v2.84C3.99 20.53 7.7 23 12 23z" />
                  </svg>
                )}
                <span>
                  {signingIn
                    ? L('Google সাইন-ইন খোলা হচ্ছে...', 'Opening Google Sign-In...', 'Google साइन-इन खुल रहा है...', 'Google سائن ان کھل رہا ہے...')
                    : t.signInBtn}
                </span>
              </button>

              {(() => {
                const bioHint = getLastBiometricDeviceHint();
                if (!bioHint) return null;
                return (
                  <div className="flex items-center justify-center gap-1.5 text-[11px] text-blue-700 dark:text-blue-300 bg-blue-50/70 dark:bg-blue-950/30 border border-blue-200 dark:border-blue-900/60 rounded-lg px-2.5 py-1.5">
                    <Fingerprint className="w-3.5 h-3.5 shrink-0" />
                    <span className="truncate">
                      {L(
                        `এই ডিভাইসে ফিঙ্গারপ্রিন্ট লক সেট করা আছে (${bioHint.email}) — Gmail-এ ঢুকলেই সরাসরি কাজ করবে।`,
                        `Fingerprint lock configured on this device (${bioHint.email}).`,
                        `इस डिवाइस पर फ़िंगरप्रिंट लॉक सेट है (${bioHint.email})।`,
                        `اس ڈیوائس پر فنگر پرنٹ لاک سیٹ ہے (${bioHint.email})۔`
                      )}
                    </span>
                  </div>
                );
              })()}

              <button
                type="button"
                onClick={() => openPublicInfo('features')}
                className="w-full min-h-[42px] py-2.5 px-4 border border-slate-200 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800 text-slate-800 dark:text-slate-100 text-xs font-semibold rounded-xl transition-colors"
              >
                {L(
                  'কেনার আগে এক নজরে সব ফিচার ও সুবিধা দেখুন',
                  'Explore All Features & Purchase Benefits',
                  'खरीदने से पहले सभी फीचर्स और लाभ देखें',
                  'خریدنے سے پہلے تمام فیچرز اور فوائد دیکھیں'
                )}
              </button>

              <div className="p-3 rounded-xl bg-emerald-50/70 dark:bg-emerald-950/20 border border-emerald-200 dark:border-emerald-900/60 flex flex-wrap items-center justify-between gap-2 text-xs">
                <div className="flex items-center gap-2 min-w-0">
                  <Headphones className="w-4 h-4 text-emerald-600 dark:text-emerald-400 shrink-0" />
                  <div className="min-w-0">
                    <div className="font-semibold text-slate-900 dark:text-white">
                      {L('হেল্প ডেস্ক সাপোর্ট', 'Help Desk Support', 'हेल्प डेस्क सहायता', 'ہیلپ ڈیسک سپورٹ')}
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
                    <span>{L('কল', 'Call', 'कॉल', 'کال')}</span>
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
                    {L('গাইড', 'Desk', 'गाइड', 'گائیڈ')}
                  </button>
                </div>
              </div>

              <p className="text-[11px] text-slate-500 dark:text-slate-400 leading-relaxed text-center pt-1">
                {L('সাইন ইন করার মাধ্যমে আপনি আমাদের ', 'By signing in, you agree to our ', 'साइन इन करके आप हमारी ', 'سائن ان کر کے آپ ہماری ')}
                <button
                  type="button"
                  onClick={() => openPublicInfo('terms')}
                  className="text-blue-600 dark:text-blue-400 hover:underline font-medium"
                >
                  {L('শর্তাবলী (Terms)', 'Terms & Conditions', 'नियम व शर्तें (Terms)', 'شرائط و ضوابط (Terms)')}
                </button>
                {L(' এবং ', ' and ', ' और ', ' اور ')}
                <button
                  type="button"
                  onClick={() => openPublicInfo('privacy')}
                  className="text-blue-600 dark:text-blue-400 hover:underline font-medium"
                >
                  {L('প্রাইভেসি পলিসি', 'Privacy Policy', 'गोपनीयता नीति (Privacy)', 'پرائیویسی پالیسی')}
                </button>
                {L('-তে সম্মতি দিচ্ছেন।', '.', ' से सहमत होते हैं।', ' سے اتفاق کرتے ہیں۔')}
              </p>
            </div>

            <div className="pt-3 border-t border-slate-100 dark:border-slate-800 space-y-2 text-xs text-slate-500">
              <div className="flex items-center justify-between gap-2">
                <span className="font-medium text-slate-700 dark:text-slate-300">
                  HishabDesk by RaheeliTbd{' '}
                  <span className="font-mono text-[11px] text-slate-400 dark:text-slate-500">
                    {APP_VERSION_LABEL}
                  </span>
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
                    onClick={() =>
                      setLang((cur) => {
                        const order: LangCode[] = ['bn', 'en', 'hi', 'ur'];
                        return order[(order.indexOf(cur) + 1) % order.length];
                      })
                    }
                    className="hover:text-slate-900 dark:hover:text-white underline font-semibold"
                  >
                    {LANG_OPTIONS.find((o) => o.code === lang)?.nativeLabel} →
                  </button>
                </div>
              </div>
              <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-slate-500 dark:text-slate-400">
                <span>© {new Date().getFullYear()} Al Amin Hardware Academy</span>
                <div className="flex items-center gap-3">
                  <button
                    type="button"
                    onClick={() => openPublicInfo('help')}
                    className="hover:text-slate-700 dark:hover:text-slate-200 hover:underline font-medium text-emerald-600 dark:text-emerald-400"
                  >
                    {L(`হেল্প ডেস্ক · ${SUPPORT_PHONE_RAW}`, `Help Desk · ${SUPPORT_PHONE_RAW}`, `हेल्प डेस्क · ${SUPPORT_PHONE_RAW}`, `ہیلپ ڈیسک · ${SUPPORT_PHONE_RAW}`)}
                  </button>
                  <button
                    type="button"
                    onClick={() => openPublicInfo('features')}
                    className="hover:text-slate-700 dark:hover:text-slate-200 hover:underline"
                  >
                    {L('সকল ফিচার', 'Features', 'फीचर्स', 'فیچرز')}
                  </button>
                  <button
                    type="button"
                    onClick={() => openPublicInfo('terms')}
                    className="hover:text-slate-700 dark:hover:text-slate-200 hover:underline"
                  >
                    Terms
                  </button>
                  <button
                    type="button"
                    onClick={() => openPublicInfo('privacy')}
                    className="hover:text-slate-700 dark:hover:text-slate-200 hover:underline"
                  >
                    Privacy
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

        <OfflineIndicator lang={lang} />
        {backExitToast}
      </div>
    );
  }

  // 2. Syncing authenticated user's profile from Firestore
  if (profileLoading && !profile) {
    return (
      <HishabDeskLoader
        lang={lang}
        mode="profile"
        email={firebaseUser.email}
        onSignOut={handleSignOut}
        signOutLabel={t.signOut}
      />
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
          setHasLoadedWorkspace(false);
        }}
        onStaffJoined={(newProf) => {
          setProfile(newProf);
        }}
        onSignOut={handleSignOut}
        onChangeLang={setLang}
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
            {L(
              'দোকানের অ্যাডমিন Settings & Users > Approve Now এ ক্লিক করার পর নিচের "স্ট্যাটাস চেক করুন" বাটনে চাপুন।',
              'Once the shop Admin approves your email in Settings & Users, click Check Approval Status below.',
              'दुकान एडमिन द्वारा Settings & Users में अनुमोदन के बाद नीचे चेक बटन दबाएं।',
              'دکان کے ایڈمن کی جانب سے Settings & Users میں منظوری کے بعد نیچے چیک بٹن دبائیں۔'
            )}
          </p>
          <div className="flex flex-col gap-2 pt-1">
            <button
              type="button"
              onClick={() => syncCurrentUserProfile(firebaseUser)}
              className="w-full py-2.5 px-4 bg-blue-600 hover:bg-blue-700 text-white rounded-xl text-sm font-semibold"
            >
              {L('স্ট্যাটাস চেক করুন (Refresh)', 'Check Approval Status', 'अनुमोदन स्थिति जांचें', 'منظوری کی حیثیت چیک کریں')}
            </button>
            <button
              type="button"
              onClick={handleSwitchAccount}
              className="w-full py-2.5 px-4 border border-slate-200 dark:border-slate-700 rounded-xl text-sm font-medium hover:bg-slate-50 dark:hover:bg-slate-800"
            >
              {L('অন্য Google অ্যাকাউন্ট দিয়ে লগইন করুন', 'Switch Google Account', 'अन्य Google खाता चुनें', 'دوسرا Google اکاؤنٹ منتخب کریں')}
            </button>
            <button
              type="button"
              onClick={handleSignOut}
              className="w-full py-2 px-4 text-xs text-slate-500 hover:text-slate-900 dark:hover:text-white"
            >
              {t.signOut}
            </button>
            {!isSuperAdmin && profile.orgId !== DEFAULT_ORG_ID && (
              <button
                type="button"
                onClick={() => setLockedDeleteOpen(true)}
                className="w-full py-1.5 px-4 text-xs font-medium text-red-600 hover:text-red-700 dark:text-red-400"
              >
                {L(
                  'অ্যাকাউন্ট বাতিল করে নতুন করে শুরু করুন',
                  'Delete Account & Start Fresh',
                  'खाता हटाकर नए सिरे से शुरू करें',
                  'اکاؤنٹ حذف کر کے دوبارہ شروع کریں'
                )}
              </button>
            )}
          </div>
          <div className="pt-3 border-t border-slate-100 dark:border-slate-800 flex items-center justify-between gap-2 text-xs text-slate-500">
            <span>
              Help Desk: <strong className="font-mono text-slate-800 dark:text-slate-200">{SUPPORT_PHONE_RAW}</strong>
            </span>
            <div className="flex items-center gap-2">
              <a href={SUPPORT_TEL_HREF} className="text-blue-600 hover:underline font-medium">
                {L('কল', 'Call', 'कॉल', 'کال')}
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
        {!isSuperAdmin && profile.orgId !== DEFAULT_ORG_ID && (
          <DeleteAccountModal
            open={lockedDeleteOpen}
            onClose={() => setLockedDeleteOpen(false)}
            lang={lang}
            orgId={profile.orgId}
            uid={firebaseUser.uid}
            email={profile.email}
            shopName={shopTenant?.shopName}
            isOwner={profile.orgId === `shop_${firebaseUser.uid}`}
            onDeleted={handleAfterAccountDeleted}
          />
        )}
        {backExitToast}
      </div>
    );
  }

  // 4. Yearly Subscription Activation Gate for Subscriber Shops
  if (!isSuperAdmin && profile.orgId !== DEFAULT_ORG_ID && !shopSummary.isActive) {
    const isOwner = shopTenant?.ownerUid === firebaseUser.uid || profile.role === 'admin';
    const isTrialEnded = shopTenant?.plan === 'trial' && shopSummary.reason === 'expired';
    return (
      <div className="min-h-screen bg-slate-50 dark:bg-slate-950 flex items-center justify-center p-4 sm:p-6">
        <div className={`${isOwner ? 'max-w-2xl' : 'max-w-lg'} w-full bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-6 sm:p-8 space-y-5`}>
          <div className="flex items-start gap-3">
            <HishabDeskLogo size="md" />
            <div className="space-y-1 min-w-0 flex-1">
              <div className="text-xs font-bold text-amber-600 uppercase tracking-wider">
                {shopSummary.reason === 'suspended'
                  ? 'ACCOUNT SUSPENDED'
                  : isTrialEnded
                  ? L('১৫ দিনের ফ্রি ট্রায়াল শেষ হয়েছে', '15-DAY FREE TRIAL ENDED', '15 दिन का निःशुल्क ट्रायल समाप्त', '15 دن کا مفت ٹرائل ختم ہو گیا')
                  : shopSummary.reason === 'expired'
                  ? L('সাবস্ক্রিপশনের মেয়াদ শেষ', 'SUBSCRIPTION EXPIRED', 'सब्सक्रिप्शन समाप्त', 'سبسکرپشن ختم')
                  : L('সাবস্ক্রিপশন সক্রিয় করুন', 'ACTIVATION REQUIRED', 'सक्रियण आवश्यक', 'ایکٹیویشن درکار')}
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
              {L(
                `আপনার ১৫ দিনের ফ্রি ট্রায়ালের মেয়াদ শেষ হয়েছে। দোকানের সকল ডাটা নিরাপদ আছে — নিচ থেকে আপনার পছন্দমতো প্ল্যান বেছে নিয়ে (৳১৯৯/মাস থেকে শুরু) পেমেন্ট করে TrxID জমা দিন।`,
                `Your 15-day free trial has ended. All store records are safe. Pick a plan below (starting at ৳199/month) and submit your payment TrxID to activate.`,
                `आपका 15 दिन का ट्रायल समाप्त हो गया है। सारा डेटा सुरक्षित है — नीचे से अपना प्लान चुनकर (৳199/माह से शुरू) TrxID जमा करें।`,
                `آپ کا 15 دن کا ٹرائل ختم ہو گیا ہے۔ تمام ڈیٹا محفوظ ہے — نیچے سے اپنا پلان منتخب کر کے (৳199/ماہ سے شروع) TrxID جمع کریں۔`
              )}
            </div>
          )}

          {shopSummary.reason === 'suspended' ? (
            <div className="p-4 rounded-xl bg-red-50 dark:bg-red-950/30 border border-red-200 dark:border-red-900 text-xs text-red-700 dark:text-red-300">
              {L(
                'আপনার দোকানের সাবস্ক্রিপশন সাময়িকভাবে স্থগিত করা হয়েছে। অনুগ্রহ করে HishabDesk হেল্প ডেস্কে যোগাযোগ করুন।',
                'This shop subscription has been suspended. Please contact HishabDesk Help Desk.',
                'इस दुकान की सदस्यता अस्थायी रूप से निलंबित है। कृपया HishabDesk हेल्प डेस्क से संपर्क करें।',
                'اس دکان کی سبسکرپشن عارضی طور پر معطل ہے۔ براہ کرم HishabDesk ہیلپ ڈیسک سے رابطہ کریں۔'
              )}
            </div>
          ) : isOwner ? (
            <div className="space-y-4 text-xs">
              <form
                onSubmit={handleRedeemKey}
                className="p-4 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 space-y-2.5"
              >
                <div className="font-semibold text-sm flex items-center gap-2 text-slate-900 dark:text-white">
                  <KeyRound className="w-4 h-4 text-blue-600" />
                  <span>
                    {L('১. লাইসেন্স কী দিয়ে সাথে সাথে চালু করুন', '1. Activate Immediately with License Key', '1. लाइसेंस कुंजी से तुरंत सक्रिय करें', '1. لائسنس کی سے فوری فعال کریں')}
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
                    {actBusy ? '...' : L('এক্টিভেট', 'Activate', 'सक्रिय करें', 'فعال کریں')}
                  </button>
                </div>
              </form>

              <form
                onSubmit={handleSubmitPaymentTrx}
                className="p-4 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 space-y-3"
              >
                <div className="font-semibold text-sm flex items-center gap-2 text-slate-900 dark:text-white">
                  <CreditCard className="w-4 h-4 text-emerald-600" />
                  <span>
                    {L(
                      `২. প্ল্যান বেছে নিয়ে পেমেন্ট TrxID জমা দিন (${getPlanShortLabel(selectedPlan, lang)} · ${formatBdt(
                        getPlanPrice(selectedPlan, selectedCycle)
                      )})`,
                      `2. Pick Plan & Submit Payment TrxID (${getPlanShortLabel(selectedPlan, lang)} · ${formatBdt(
                        getPlanPrice(selectedPlan, selectedCycle)
                      )})`,
                      `2. प्लान चुनें और भुगतान TrxID जमा करें (${getPlanShortLabel(selectedPlan, lang)} · ${formatBdt(
                        getPlanPrice(selectedPlan, selectedCycle)
                      )})`,
                      `2. پلان منتخب کریں اور ادائیگی TrxID جمع کریں (${getPlanShortLabel(selectedPlan, lang)} · ${formatBdt(
                        getPlanPrice(selectedPlan, selectedCycle)
                      )})`
                    )}
                  </span>
                </div>

                <PricingPlansSelector
                  lang={lang}
                  selectedPlan={selectedPlan}
                  selectedCycle={selectedCycle}
                  onSelectPlan={setSelectedPlan}
                  onSelectCycle={setSelectedCycle}
                  compact
                />

                <PaymentAccountsBox
                  lang={lang}
                  config={paymentConfig}
                  selectedMethod={payMethod}
                  onSelectMethod={setPayMethod}
                  amountBdt={getPlanPrice(selectedPlan, selectedCycle)}
                />

                {shopTenant?.paymentTrxId && (
                  <div className="p-2.5 rounded-lg bg-amber-50 dark:bg-amber-950/30 border border-amber-200 dark:border-amber-900 text-amber-800 dark:text-amber-300 font-mono">
                    Submitted: {shopTenant.paymentMethod} · {shopTenant.paymentTrxId}
                    {shopTenant.requestedPlan
                      ? ` · ${getPlanShortLabel(shopTenant.requestedPlan, lang)} (${getCycleLabel(
                          shopTenant.requestedCycle || 'yearly',
                          lang
                        )})`
                      : ''}{' '}
                    (Pending Admin Approval)
                  </div>
                )}

                <div className="flex flex-wrap sm:flex-nowrap gap-2">
                  <select
                    value={payMethod}
                    onChange={(e) => setPayMethod(e.target.value)}
                    className="px-3 py-2 border border-slate-200 dark:border-slate-700 rounded-lg bg-white dark:bg-slate-900"
                  >
                    {gatePaymentMethodOptions.map((method) => (
                      <option key={method} value={method}>
                        {method}
                      </option>
                    ))}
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
                    {L('জমা দিন', 'Submit', 'जमा करें', 'جمع کریں')}
                  </button>
                </div>
              </form>
            </div>
          ) : (
            <div className="p-4 rounded-xl bg-amber-50 dark:bg-amber-950/30 border border-amber-200 dark:border-amber-900 text-xs text-amber-800 dark:text-amber-300">
              {L(
                'এই দোকানের বার্ষিক সাবস্ক্রিপশন এখনো চালু হয়নি। অনুগ্রহ করে দোকানের মালিককে পেমেন্ট বা লাইসেন্স এক্টিভ করতে বলুন।',
                'This shop yearly subscription is currently inactive. Ask your shop owner to submit payment or activate a key.',
                'इस दुकान की वार्षिक सदस्यता निष्क्रिय है। कृपया दुकान मालिक से भुगतान या सक्रियण करने को कहें।',
                'اس دکان کی سالانہ سبسکرپشن غیر فعال ہے۔ براہ کرم دکان کے مالک سے ادائیگی یا ایکٹیویشن کا کہیں۔'
              )}
            </div>
          )}

          {actMsg && (
            <div className="p-3 rounded-lg bg-blue-50 dark:bg-blue-950/40 border border-blue-200 dark:border-blue-900 text-xs text-blue-800 dark:text-blue-200">
              {actMsg}
            </div>
          )}

          <div className="p-3 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 flex flex-wrap items-center justify-between gap-2 text-xs">
            <div className="flex items-center gap-2">
              <Headphones className="w-4 h-4 text-blue-600 shrink-0" />
              <span className="text-slate-600 dark:text-slate-300">
                {L('সাপোর্ট / WhatsApp:', 'Help Desk:', 'सहायता / WhatsApp:', 'سپورٹ / WhatsApp:')}{' '}
                <strong className="font-mono text-slate-900 dark:text-white">{SUPPORT_PHONE_RAW}</strong>
              </span>
            </div>
            <div className="flex items-center gap-2">
              <a
                href={SUPPORT_TEL_HREF}
                className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 font-semibold hover:bg-slate-100"
              >
                <PhoneCall className="w-3.5 h-3.5 text-blue-600" />
                <span>{L('কল করুন', 'Call', 'कॉल करें', 'کال کریں')}</span>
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
              {L('এক্টিভেশন স্ট্যাটাস চেক করুন', 'Check Activation Status', 'सक्रियण स्थिति जांचें', 'ایکٹیویشن حیثیت چیک کریں')}
            </button>
            <button
              type="button"
              onClick={handleSwitchAccount}
              className="py-2.5 px-4 border border-slate-200 dark:border-slate-700 rounded-xl text-xs font-medium"
            >
              {L('অ্যাকাউন্ট পরিবর্তন', 'Switch Account', 'खाता बदलें', 'اکاؤنٹ تبدیل کریں')}
            </button>
            <button
              type="button"
              onClick={handleSignOut}
              className="py-2.5 px-4 text-xs text-slate-500 hover:text-slate-900 dark:hover:text-white"
            >
              {t.signOut}
            </button>
          </div>
          <div className="text-center pt-1">
            <button
              type="button"
              onClick={() => setLockedDeleteOpen(true)}
              className="text-xs font-medium text-red-600 hover:text-red-700 dark:text-red-400 hover:underline"
            >
              {L(
                'সব ডাটাসহ অ্যাকাউন্ট বাতিল করে নতুন করে খুলুন',
                'Delete Account & All Data (Start Fresh)',
                'सारे डेटा सहित खाता हटाएँ (नया खाता बनाएं)',
                'تمام ڈیٹا سمیت اکاؤنٹ حذف کریں (دوبارہ شروع کریں)'
              )}
            </button>
          </div>
        </div>
        <DeleteAccountModal
          open={lockedDeleteOpen}
          onClose={() => setLockedDeleteOpen(false)}
          lang={lang}
          orgId={profile.orgId}
          uid={firebaseUser.uid}
          email={profile.email}
          shopName={shopTenant?.shopName}
          settings={settings}
          isOwner={profile.orgId === `shop_${firebaseUser.uid}`}
          onDeleted={handleAfterAccountDeleted}
        />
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
      label: L(businessPreset.navInventoryBn, businessPreset.navInventoryEn, t.navInventory, t.navInventory),
      icon: Package,
    },
    { id: 'purchases', label: t.navPurchases, icon: ShoppingBag },
    {
      id: 'shipments',
      label: L(businessPreset.navShipmentsBn, businessPreset.navShipmentsEn, t.navShipments, t.navShipments),
      icon: Ship,
    },
    {
      id: 'dealers',
      label: L(businessPreset.navDealersBn, businessPreset.navDealersEn, t.navDealers, t.navDealers),
      icon: BookOpen,
    },
    {
      id: 'rma',
      label: L(businessPreset.navRmaBn, businessPreset.navRmaEn, t.navRma, t.navRma),
      icon: RotateCcw,
    },
    { id: 'reports', label: t.navReports, icon: BarChart3 },
    { id: 'settings', label: t.navSettings, icon: Settings },
    ...(isSuperAdmin
      ? [{ id: 'super_admin' as NavTab, label: t.navSuperAdmin, icon: Building2 }]
      : []),
  ];

  const activeTitle = navItems.find((n) => n.id === activeTab)?.label || t.appName;

  if (!hasLoadedWorkspace && dataLoading) {
    return (
      <HishabDeskLoader
        lang={lang}
        mode="workspace"
        shopName={settings.shopName || shopTenant?.shopName}
        progress={syncProgress}
        email={firebaseUser.email}
        onSignOut={handleSignOut}
        signOutLabel={t.signOut}
      />
    );
  }

  return (
    <div className="min-h-screen w-full max-w-full overflow-x-clip bg-slate-50 dark:bg-slate-950 flex">
      {/* Desktop Sidebar */}
      <aside className="no-print hidden lg:flex lg:w-64 lg:flex-col lg:sticky lg:top-0 lg:h-screen lg:overflow-y-auto bg-slate-950 text-slate-200 border-e border-slate-800/80 shrink-0">
        <div className="px-5 py-4 border-b border-slate-800/80 flex items-center gap-3">
          <HishabDeskLogo size="md" />
          <div className="min-w-0 flex-1">
            <div className="text-[15px] font-bold tracking-tight text-white truncate">
              {profile.orgId === DEFAULT_ORG_ID ? t.appName : settings.shopName || t.appName}
            </div>
            <div className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5 truncate">
              {getPresetShort(businessPreset, lang)} ·{' '}
              {profile.orgId === DEFAULT_ORG_ID ? settings.shopName : 'HishabDesk'}
            </div>
          </div>
        </div>

        <nav className="flex-1 px-3 py-4 space-y-0.5">
          {navItems.map((item) => {
            const Icon = item.icon;
            const active = activeTab === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => setActiveTab(item.id)}
                className={`w-full flex items-center gap-3 px-3 py-2.5 rounded-lg text-[13px] font-medium transition-colors whitespace-nowrap ${
                  active
                    ? 'bg-blue-600 text-white shadow-xs'
                    : 'text-slate-300/90 hover:bg-slate-800/70 hover:text-white'
                }`}
              >
                <Icon className={`w-4 h-4 shrink-0 ${active ? 'text-white' : 'text-slate-400'}`} />
                <span className="truncate flex-1 text-start">{item.label}</span>
                {item.id === 'super_admin' && adminPendingTrxCount > 0 && (
                  <span className="shrink-0 min-w-[20px] h-5 px-1.5 rounded-md bg-amber-500 text-slate-950 text-[10px] font-bold inline-flex items-center justify-center tabular-nums">
                    {adminPendingTrxCount}
                  </span>
                )}
              </button>
            );
          })}

          <div className="pt-3 mt-3 border-t border-slate-800/80 space-y-0.5">
            <div className="px-3 pb-1 text-[11px] font-medium text-slate-500">
              {L('সিস্টেম ও সহায়তা', 'Tools & Support', 'टूल्स व सहायता', 'ٹولز اور سپورٹ')}
            </div>
            <button
              type="button"
              onClick={refreshFull}
              disabled={dataLoading}
              className="w-full flex items-center gap-3 px-3 py-2 rounded-lg text-xs font-medium text-slate-300 hover:bg-slate-800/70 hover:text-white transition-colors whitespace-nowrap disabled:opacity-60"
            >
              <RefreshCw className={`w-4 h-4 shrink-0 text-slate-400 ${dataLoading ? 'animate-spin text-blue-400' : ''}`} />
              <span>{L('ডাটা রিফ্রেশ (Sync)', 'Refresh Data', 'डेटा रीफ़्रेश करें', 'ڈیٹا ریفریش کریں')}</span>
            </button>
            <button
              type="button"
              onClick={() => window.location.reload()}
              className="w-full flex items-center gap-3 px-3 py-2 rounded-lg text-xs font-medium text-slate-300 hover:bg-slate-800/70 hover:text-white transition-colors whitespace-nowrap"
            >
              <RotateCw className="w-4 h-4 shrink-0 text-slate-400" />
              <span>{L('অ্যাপ রিলোড (Reload)', 'Reload App', 'ऐप रीलोड करें', 'ایپ ری لوڈ کریں')}</span>
            </button>
            <button
              type="button"
              onClick={() => setDriveModalOpen(true)}
              className="w-full flex items-center gap-3 px-3 py-2 rounded-lg text-xs font-medium text-slate-300 hover:bg-slate-800/70 hover:text-white transition-colors whitespace-nowrap"
            >
              <CloudUpload className="w-4 h-4 shrink-0 text-emerald-400" />
              <span>{L('Google Drive / ব্যাকআপ', 'Drive & Cloud Backup', 'ड्राइव व क्लाउड बैकअप', 'ڈرائیو اور کلاؤڈ بیک اپ')}</span>
            </button>
            {biometricEnabled && (
              <button
                type="button"
                onClick={() => setBiometricLocked(true)}
                className="w-full flex items-center gap-3 px-3 py-2 rounded-lg text-xs font-medium text-blue-300 hover:bg-slate-800/70 hover:text-white transition-colors whitespace-nowrap"
              >
                <Fingerprint className="w-4 h-4 shrink-0 text-blue-400" />
                <span>{L('অ্যাপ লক করুন (PIN/Passkey)', 'Lock ERP', 'ERP लॉक करें', 'ERP لاک کریں')}</span>
              </button>
            )}
            <button
              type="button"
              onClick={() => setManualModalOpen(true)}
              className="w-full flex items-center gap-3 px-3 py-2 rounded-lg text-xs font-medium text-slate-300 hover:bg-slate-800/70 hover:text-white transition-colors whitespace-nowrap"
            >
              <BookOpen className="w-4 h-4 shrink-0 text-amber-400" />
              <span>{L('ইউজার ম্যানুয়াল (গাইড)', 'User Manual & Guide', 'यूज़र मैनुअल व गाइड', 'یوزر مینوئل اور گائیڈ')}</span>
            </button>
            <button
              type="button"
              onClick={() => openPublicInfo('help')}
              className="w-full flex items-center gap-3 px-3 py-2 rounded-lg text-xs font-medium text-slate-300 hover:bg-slate-800/70 hover:text-white transition-colors whitespace-nowrap"
            >
              <Headphones className="w-4 h-4 shrink-0 text-blue-400" />
              <span className="truncate">
                {L(`হেল্প ডেস্ক · ${SUPPORT_PHONE_RAW}`, `Help Desk · ${SUPPORT_PHONE_RAW}`, `सहायता · ${SUPPORT_PHONE_RAW}`, `سپورٹ · ${SUPPORT_PHONE_RAW}`)}
              </span>
            </button>
          </div>
        </nav>

        <div className="p-4 border-t border-slate-800 space-y-3">
          <div className="flex items-start justify-between gap-2.5">
            <button
              type="button"
              onClick={() => setProfileModalOpen(true)}
              className="flex items-center gap-2.5 min-w-0 flex-1 text-start group rounded-lg hover:bg-slate-800/50 p-1 -m-1 transition-colors"
              title={L('প্রোফাইল এডিট করুন', 'Edit Profile', 'प्रोफ़ाइल संपादित करें', 'پروفائل ترمیم کریں')}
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
                <div className="text-[11px] text-slate-500 dark:text-slate-400 truncate">
                  {profile.designation ||
                    (isSuperAdmin ? 'Platform Owner' : isAdminView ? t.adminRole : t.staffRole)}
                  {staffPreview ? ' (Preview)' : ''}
                </div>
                {profile.bio && (
                  <div className="text-[10px] text-slate-500 dark:text-slate-400 truncate mt-0.5">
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
          <button
            type="button"
            onClick={handleSignOut}
            className="w-full inline-flex items-center justify-center gap-2 px-3 py-2 text-xs font-medium text-slate-300 hover:text-white bg-slate-800/70 hover:bg-slate-800 rounded-lg"
          >
            <LogOut className="w-3.5 h-3.5" />
            {t.signOut}
          </button>
          <div className="text-[10px] text-slate-500 leading-tight pt-1">
            © {new Date().getFullYear()} Al Amin Hardware Academy · RaheeliTbd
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
                  <span>{L('প্রোফাইল', 'Profile', 'प्रोफ़ाइल', 'پروفائل')}</span>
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
                    <span className="truncate flex-1 text-start">{item.label}</span>
                    {item.id === 'super_admin' && adminPendingTrxCount > 0 && (
                      <span className="shrink-0 min-w-[20px] h-5 px-1.5 rounded-md bg-amber-500 text-slate-950 text-[10px] font-bold inline-flex items-center justify-center tabular-nums">
                        {adminPendingTrxCount}
                      </span>
                    )}
                  </button>
                );
              })}
            </div>

            <div className="grid grid-cols-2 gap-2.5 pt-1">
              <button
                type="button"
                onClick={() => {
                  setMobileMenuOpen(false);
                  void refreshFull();
                }}
                disabled={dataLoading}
                className="min-h-[44px] inline-flex items-center justify-center gap-2 px-3 py-2 bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 rounded-xl text-xs font-semibold disabled:opacity-60"
              >
                <RefreshCw className={`w-4 h-4 ${dataLoading ? 'animate-spin' : ''}`} />
                <span>{L('ডাটা রিফ্রেশ', 'Refresh Data', 'डेटा रीफ़्रेश', 'ڈیٹا ریفریش')}</span>
              </button>
              <button
                type="button"
                onClick={() => window.location.reload()}
                className="min-h-[44px] inline-flex items-center justify-center gap-2 px-3 py-2 bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 rounded-xl text-xs font-semibold"
              >
                <RotateCw className="w-4 h-4" />
                <span>{L('অ্যাপ রিলোড', 'Reload App', 'ऐप रीलोड', 'ایپ ری لوڈ')}</span>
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
                <span>{L('Google Drive ও মাস্টার ব্যাকআপ', 'Google Drive & Master Backup', 'Google Drive और मास्टर बैकअप', 'گوگل ڈرائیو اور ماسٹر بیک اپ')}</span>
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
                <span>{L('ইউজার ম্যানুয়াল ও সব ট্যাবের গাইড', 'User Manual & Tab Guides', 'यूज़र मैनुअल और सभी टैब गाइड', 'یوزر مینوئل اور تمام ٹیب گائیڈز')}</span>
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
                  {L(`হেল্প ডেস্ক & WhatsApp · ${SUPPORT_PHONE_RAW}`, `Help Desk & WhatsApp · ${SUPPORT_PHONE_RAW}`, `सहायता व WhatsApp · ${SUPPORT_PHONE_RAW}`, `سپورٹ اور WhatsApp · ${SUPPORT_PHONE_RAW}`)}
                </span>
              </button>
              {isSuperAdmin ? (
                <button
                  type="button"
                  onClick={() => {
                    setMobileMenuOpen(false);
                    setInstallModalOpen(true);
                  }}
                  className="min-h-[44px] inline-flex items-center justify-center gap-2 px-3 py-2 bg-blue-50 dark:bg-blue-950/40 border border-blue-200 dark:border-blue-800 text-blue-700 dark:text-blue-300 rounded-xl text-xs font-semibold"
                >
                  <Download className="w-4 h-4" />
                  <span>{L('APK / EXE কিট', 'App Kit', 'ऐप किट', 'ایپ کٹ')}</span>
                </button>
              ) : (
                <a
                  href={DIRECT_APK_DOWNLOAD_URL}
                  target="_blank"
                  rel="noopener noreferrer"
                  download="HishabDesk-Android.apk"
                  onClick={() => setMobileMenuOpen(false)}
                  className="min-h-[44px] inline-flex items-center justify-center gap-2 px-3 py-2 bg-blue-50 dark:bg-blue-950/40 border border-blue-200 dark:border-blue-800 text-blue-700 dark:text-blue-300 rounded-xl text-xs font-semibold"
                >
                  <Download className="w-4 h-4" />
                  <span>{L('APK ডাউনলোড', 'Download APK', 'APK डाउनलोड', 'APK ڈاؤن لوڈ')}</span>
                </a>
              )}
              <select
                value={lang}
                onChange={(e) => setLang(e.target.value as LangCode)}
                aria-label="Language"
                className="min-h-[44px] px-3 py-2 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-xl text-xs font-semibold"
              >
                {LANG_OPTIONS.map((opt) => (
                  <option key={opt.code} value={opt.code}>
                    {opt.nativeLabel}
                  </option>
                ))}
              </select>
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
        <header className="no-print sticky top-0 z-30 lg:static bg-white/95 dark:bg-slate-900/95 backdrop-blur-md border-b border-slate-200/80 dark:border-slate-800/80 px-3 sm:px-4 lg:px-6 h-14 lg:h-[64px] flex items-center justify-between gap-3 min-w-0 w-full">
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
                        ? L(
                            `১৫ দিন ফ্রি ট্রায়াল (${shopSummary.daysLeft} দিন বাকি)`,
                            `Free Trial (${shopSummary.daysLeft}d left)`,
                            `15 दिन निःशुल्क ट्रायल (${shopSummary.daysLeft} दिन शेष)`,
                            `15 دن مفت ٹرائل (${shopSummary.daysLeft} دن باقی)`
                          )
                        : `${shopSummary.daysLeft}d`}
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
              isSuperAdmin={isSuperAdmin}
              onOpenCenter={() => setInstallModalOpen(true)}
            />
            <button
              type="button"
              onClick={() => toggleGuideEnabled()}
              title={
                guideEnabled
                  ? L('ব্যবহার গাইড বন্ধ করুন', 'Hide inline guides', 'गाइड छुपाएं', 'گائیڈ چھپائیں')
                  : L('ব্যবহার গাইড চালু করুন', 'Show inline guides', 'गाइड दिखाएं', 'گائیڈ دکھائیں')
              }
              aria-label={L('ব্যবহার গাইড', 'Toggle Guide', 'गाइड टॉगल करें', 'گائیڈ ٹوگل کریں')}
              className={`min-h-[36px] min-w-[36px] inline-flex items-center justify-center gap-1.5 px-2 sm:px-2.5 py-1.5 rounded-lg border text-xs font-medium whitespace-nowrap shrink-0 transition-colors ${
                guideEnabled
                  ? 'border-blue-300 dark:border-blue-700 bg-blue-50 dark:bg-blue-950/40 text-blue-700 dark:text-blue-300'
                  : 'border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800'
              }`}
            >
              <BookOpen className="w-3.5 h-3.5 shrink-0" />
              <span className="hidden md:inline">
                {guideEnabled
                  ? L('গাইড: চালু', 'Guide: On', 'गाइड: चालू', 'گائیڈ: آن')
                  : L('গাইড', 'Guide', 'गाइड', 'گائیڈ')}
              </span>
            </button>
            <button
              type="button"
              onClick={refreshFull}
              disabled={dataLoading}
              title="Sync Database"
              aria-label="Sync Database"
              className="min-h-[36px] min-w-[36px] flex items-center justify-center rounded-lg border border-slate-200 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800 text-slate-600 dark:text-slate-300"
            >
              <RefreshCw className={`w-4 h-4 ${dataLoading ? 'animate-spin' : ''}`} />
            </button>
            <select
              value={lang}
              onChange={(e) => setLang(e.target.value as LangCode)}
              aria-label="Language"
              className="hidden sm:inline-flex min-h-[36px] px-2 py-1.5 text-xs font-semibold bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-lg hover:bg-slate-50 dark:hover:bg-slate-800 shrink-0"
            >
              {LANG_OPTIONS.map((opt) => (
                <option key={opt.code} value={opt.code}>
                  {opt.shortLabel} · {opt.nativeLabel}
                </option>
              ))}
            </select>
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
              title={L('প্রোফাইল এডিট করুন', 'Edit Profile', 'प्रोफ़ाइल संपादित करें', 'پروفائل ترمیم کریں')}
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
        <TopSyncProgressBar active={dataLoading && hasLoadedWorkspace} />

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
                  {L(
                    `আপনার বাৎসরিক লাইসেন্সের মেয়াদ আর মাত্র ${shopSummary.daysLeft} দিন বাকি আছে। নিরবচ্ছিন্ন সেবার জন্য লাইসেন্স রিনিউ করুন।`,
                    `Your yearly store license expires in ${shopSummary.daysLeft} day(s). Renew early to avoid counter interruption.`,
                    `आपका वार्षिक स्टोर लाइसेंस ${shopSummary.daysLeft} दिन में समाप्त हो रहा है। कृपया समय पर नवीनीकरण करें।`,
                    `آپ کا سالانہ اسٹور لائسنس ${shopSummary.daysLeft} دن میں ختم ہو رہا ہے۔ براہ کرم وقت پر تجدید کریں۔`
                  )}
                </span>
              </div>
              <button
                type="button"
                onClick={() => setActiveTab('settings')}
                className="px-3 py-1 bg-amber-600 hover:bg-amber-700 text-white font-semibold rounded-md whitespace-nowrap"
              >
                {L('লাইসেন্স রিনিউ করুন', 'Renew License', 'लाइसेंस नवीनीकरण करें', 'لائسنس کی تجدید کریں')}
              </button>
            </div>
          )}

        <GuideHintsContext.Provider value={guideEnabled}>
        <main className="no-print flex-1 p-3 sm:p-4 lg:p-6 pb-20 lg:pb-6 max-w-[1440px] w-full min-w-0 mx-auto overflow-x-clip">
          {dailyAutoBackupDoneMsg && (
            <div className="mb-3 px-3.5 py-2.5 rounded-xl bg-emerald-50 dark:bg-emerald-950/50 border border-emerald-200 dark:border-emerald-800 flex items-center gap-2 text-xs font-medium text-emerald-800 dark:text-emerald-200">
              <CloudUpload className="w-4 h-4 shrink-0" />
              <span>
                {L(
                  'আজকের অটো Google Drive ব্যাকআপ সফলভাবে সম্পন্ন হয়েছে।',
                  'Today’s automatic Google Drive backup completed.',
                  'आज का ऑटो Google Drive बैकअप पूरा हुआ।',
                  'آج کا آٹو Google Drive بیک اپ مکمل ہو گیا۔'
                )}
              </span>
            </div>
          )}
          {dailyBackupDue && !dailyAutoBackupDoneMsg && (
            <div className="mb-3 px-3.5 py-2.5 rounded-xl bg-blue-50 dark:bg-blue-950/40 border border-blue-200 dark:border-blue-800 flex flex-wrap items-center justify-between gap-2.5 text-xs text-blue-900 dark:text-blue-100">
              <div className="flex items-center gap-2 min-w-0 flex-1">
                <CloudUpload className="w-4 h-4 text-blue-600 dark:text-blue-400 shrink-0" />
                <span className="font-medium">
                  {L(
                    'আজকের Google Drive ব্যাকআপ এখনো নেওয়া হয়নি।',
                    'Today’s Google Drive backup is pending.',
                    'आज का Google Drive बैकअप बाकी है।',
                    'آج کا Google Drive بیک اپ باقی ہے۔'
                  )}
                </span>
              </div>
              <div className="flex items-center gap-1.5 shrink-0">
                <button
                  type="button"
                  onClick={() => setDriveModalOpen(true)}
                  className="px-3 py-1.5 bg-blue-600 hover:bg-blue-700 text-white font-semibold rounded-lg whitespace-nowrap"
                >
                  {L('এখনই ব্যাকআপ', 'Back Up Now', 'अभी बैकअप लें', 'ابھی بیک اپ لیں')}
                </button>
                <button
                  type="button"
                  onClick={() => {
                    if (profile?.orgId) dismissDailyBackupToday(profile.orgId);
                    setDailyBackupDue(false);
                  }}
                  aria-label="Dismiss"
                  className="p-1.5 rounded-lg hover:bg-blue-100 dark:hover:bg-blue-900/60 text-blue-700 dark:text-blue-300"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              </div>
            </div>
          )}
          {(failedCollections.length > 0 || dataErrorDetail) && (
            <div className="mb-4 p-3.5 rounded-xl bg-red-50 dark:bg-red-950/40 border border-red-200 dark:border-red-900 flex flex-wrap items-center justify-between gap-3 text-xs text-red-800 dark:text-red-200">
              <span className="font-medium break-words flex-1 min-w-[200px]">
                {failedCollections.length > 0
                  ? L(
                      'কিছু তথ্য এই মুহূর্তে লোড করা যায়নি। ইন্টারনেট সংযোগ চেক করে আবার চেষ্টা করুন।',
                      'Some store data could not be loaded right now. Please check your internet connection and retry.',
                      'कुछ डेटा अभी लोड नहीं हो सका। कृपया इंटरनेट जांचकर पुनः प्रयास करें।',
                      'کچھ ڈیٹا اس وقت لوڈ نہیں ہو سکا۔ براہ کرم انٹرنیٹ چیک کر کے دوبارہ کوشش کریں۔'
                    )
                  : L(
                      `তথ্য সিঙ্ক করা যায়নি: ${dataErrorDetail}`,
                      `Could not sync data: ${dataErrorDetail}`,
                      `डेटा सिंक नहीं हो सका: ${dataErrorDetail}`,
                      `ڈیٹا سنک نہیں ہو سکا: ${dataErrorDetail}`
                    )}
              </span>
              <button
                type="button"
                onClick={refreshFull}
                disabled={dataLoading}
                className="px-3 py-1.5 bg-red-600 hover:bg-red-700 text-white font-semibold rounded-lg whitespace-nowrap shrink-0 disabled:opacity-60"
              >
                {L('আবার চেষ্টা করুন', 'Retry Sync', 'पुनः प्रयास करें', 'دوبارہ کوشش کریں')}
              </button>
            </div>
          )}
          {isSuperAdmin &&
            activeTab !== 'super_admin' &&
            (adminPendingTrxCount > 0 || adminExpiringCount > 0) && (
              <div className="no-print mb-4 p-3.5 rounded-xl bg-amber-50 dark:bg-amber-950/40 border border-amber-300 dark:border-amber-800 flex flex-wrap items-center justify-between gap-3 text-xs text-amber-950 dark:text-amber-100">
                <div className="flex items-center gap-2 font-medium flex-1 min-w-[220px]">
                  <BellRing className="w-4 h-4 text-amber-600 dark:text-amber-400 shrink-0" />
                  <span>
                    {adminPendingTrxCount > 0 && adminExpiringCount > 0
                      ? L(
                          `${adminPendingTrxCount}টি নতুন পেমেন্ট TrxID যাচাইয়ের অপেক্ষায় এবং ${adminExpiringCount}টি দোকানের মেয়াদ ৭ দিনের মধ্যে শেষ হচ্ছে।`,
                          `${adminPendingTrxCount} new payment TrxID(s) pending review and ${adminExpiringCount} shop(s) expiring within 7 days.`,
                          `${adminPendingTrxCount} नए भुगतान TrxID समीक्षा में हैं और ${adminExpiringCount} दुकानें 7 दिनों में समाप्त हो रही हैं।`,
                          `${adminPendingTrxCount} نئے ادائیگی TrxID جائزے کے منتظر ہیں اور ${adminExpiringCount} دکانیں 7 دن میں ختم ہو رہی ہیں۔`
                        )
                      : adminPendingTrxCount > 0
                        ? L(
                            `${adminPendingTrxCount}টি নতুন পেমেন্ট TrxID যাচাইয়ের অপেক্ষায় আছে।`,
                            `${adminPendingTrxCount} new payment TrxID(s) waiting for approval.`,
                            `${adminPendingTrxCount} नए भुगतान TrxID स्वीकृति की प्रतीक्षा में हैं।`,
                            `${adminPendingTrxCount} نئے ادائیگی TrxID منظوری کے منتظر ہیں۔`
                          )
                        : L(
                            `${adminExpiringCount}টি দোকানের মেয়াদ আগামী ৭ দিনের মধ্যে শেষ হচ্ছে।`,
                            `${adminExpiringCount} active shop(s) expiring within 7 days.`,
                            `${adminExpiringCount} सक्रिय दुकानें 7 दिनों में समाप्त हो रही हैं।`,
                            `${adminExpiringCount} فعال دکانیں 7 دن میں ختم ہو رہی ہیں۔`
                          )}
                  </span>
                </div>
                <button
                  type="button"
                  onClick={() => setActiveTab('super_admin')}
                  className="px-3 py-1.5 bg-amber-600 hover:bg-amber-700 text-white font-semibold rounded-lg whitespace-nowrap shrink-0"
                >
                  {L('সুপার অ্যাডমিনে দেখুন', 'Open Super Admin', 'सुपर एडमिन खोलें', 'سپر ایڈمن کھولیں')}
                </button>
              </div>
            )}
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
              onRefresh={refreshDashboard}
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
              branches={branches}
              assignedBranchId={
                isSuperAdmin || profile.orgId === `shop_${firebaseUser.uid}`
                  ? ''
                  : profile.assignedBranchId || ''
              }
              assignedBranchName={
                isSuperAdmin || profile.orgId === `shop_${firebaseUser.uid}`
                  ? ''
                  : profile.assignedBranchName || ''
              }
              dealers={dealers}
              sales={sales}
              quotations={quotations}
              saleReturns={saleReturns}
              bundles={productBundles}
              periodLocks={periodLocks}
              priceRules={priceRules}
              onRefresh={refreshPos}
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
              assignedBranchId={
                isSuperAdmin || profile.orgId === `shop_${firebaseUser.uid}`
                  ? ''
                  : profile.assignedBranchId || ''
              }
              onRefresh={refreshInventory}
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
              defaultBranchId={(branches.find((b) => b.isDefault) || branches[0])?.id}
              onRefresh={refreshPurchases}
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
              defaultBranchId={(branches.find((b) => b.isDefault) || branches[0])?.id}
              onRefresh={refreshShipments}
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
              onRefresh={refreshDealers}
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
              defaultBranchId={(branches.find((b) => b.isDefault) || branches[0])?.id}
              onRefresh={refreshRma}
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
              saleReturns={saleReturns}
              ledgerEntries={ledgerEntries}
              payrolls={payrolls}
              auditLogs={auditLogs}
              cashClosings={cashClosings}
              staffUsers={staffUsers}
              stockAdjustments={stockAdjustments}
              branches={branches}
              staffAttendances={staffAttendances}
              staffTargets={staffTargets}
              expenseBudgets={expenseBudgets}
              recurringExpenses={recurringExpenses}
              partners={partners}
              partnerTransactions={partnerTransactions}
              courierSettlements={courierSettlements}
              products={products}
              dealers={dealers}
              suppliers={suppliers}
              purchases={purchases}
              shipments={shipments}
              settings={settings}
              periodLocks={periodLocks}
              pdcCheques={pdcCheques}
              contraEntries={contraEntries}
              fxContracts={fxContracts}
              commissionSlabs={commissionSlabs}
              priceRules={priceRules}
              onRefresh={refreshReports}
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
              isSuperAdmin={isSuperAdmin}
              staffPreview={staffPreview}
              onToggleStaffPreview={() => setStaffPreview((v) => !v)}
              settings={settings}
              shopTenant={shopTenant}
              paymentConfig={paymentConfig}
              branches={branches}
              onRefresh={refreshSettings}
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
              onAccountDeleted={handleAfterAccountDeleted}
              security={userSecurity}
              onSecurityUpdated={(next) => {
                setUserSecurity(next);
                setBiometricEnabled(Boolean(next.pinEnabled || next.passkeys.length > 0 || isBiometricEnabled(firebaseUser.uid)));
              }}
              onBiometricChanged={(enabled) => setBiometricEnabled(enabled)}
              onLockNow={() => setBiometricLocked(true)}
            />
          )}

          {activeTab === 'super_admin' && isSuperAdmin && (
            <SuperAdminPage
              lang={lang}
              uid={firebaseUser.uid}
              onPaymentConfigUpdated={setPaymentConfig}
            />
          )}
        </main>
        </GuideHintsContext.Provider>

        <footer className="no-print border-t border-slate-200 dark:border-slate-800 px-3 sm:px-4 lg:px-6 py-3 pb-20 lg:pb-3 text-[11px] text-slate-500 flex flex-col sm:flex-row sm:flex-wrap items-center justify-between gap-2 text-center sm:text-start">
          <span className="truncate max-w-full">
            © {new Date().getFullYear()} Al Amin Hardware Academy
          </span>
          <div className="flex flex-wrap items-center justify-center gap-x-2.5 gap-y-1">
            <button
              type="button"
              onClick={() => openPublicInfo('help')}
              className="font-semibold text-emerald-600 dark:text-emerald-400 hover:underline whitespace-nowrap"
            >
              {L(`হেল্প · ${SUPPORT_PHONE_RAW}`, `Help · ${SUPPORT_PHONE_RAW}`, `सहायता · ${SUPPORT_PHONE_RAW}`, `سپورٹ · ${SUPPORT_PHONE_RAW}`)}
            </button>
            <span aria-hidden="true">·</span>
            <button
              type="button"
              onClick={() => openPublicInfo('features')}
              className="hover:text-slate-900 dark:hover:text-white hover:underline whitespace-nowrap"
            >
              {L('ফিচার', 'Features', 'विशेषताएं', 'خصوصیات')}
            </button>
            <span aria-hidden="true">·</span>
            <button
              type="button"
              onClick={() => openPublicInfo('terms')}
              className="hover:text-slate-900 dark:hover:text-white hover:underline whitespace-nowrap"
            >
              {L('শর্তাবলী', 'Terms', 'शर्तें', 'شرائط')}
            </button>
            <span aria-hidden="true">·</span>
            <button
              type="button"
              onClick={() => openPublicInfo('privacy')}
              className="hover:text-slate-900 dark:hover:text-white hover:underline whitespace-nowrap"
            >
              {L('প্রাইভেসি', 'Privacy', 'गोपनीयता', 'رازداری')}
            </button>
          </div>
          <span>
            HishabDesk · <strong className="text-slate-700 dark:text-slate-300">RaheeliTbd</strong>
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
                label: L('হোম', 'Home', 'होम', 'ہوم'),
                icon: LayoutDashboard,
              },
              {
                id: 'pos' as NavTab,
                label: L('মেমো/POS', 'POS', 'बिल/POS', 'بل/POS'),
                icon: ShoppingCart,
              },
              {
                id: 'inventory' as NavTab,
                label: L('স্টক', 'Stock', 'स्टॉक', 'اسٹاک'),
                icon: Package,
              },
              {
                id: 'dealers' as NavTab,
                label: L('ডিলার', 'Dealers', 'डीलर', 'ڈیلر'),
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
              {L('মেনু', 'More', 'मेनू', 'مینو')}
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
        isSuperAdmin={isSuperAdmin}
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
        onRefreshSync={refreshFull}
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
        onBackupDone={() => {
          setDailyBackupDue(profile?.orgId ? isDailyBackupDue(profile.orgId) : false);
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

      <OptionalPinSetupModal
        open={pinSetupPromptOpen && !biometricLocked && !securityChecking && canAccessWorkspace}
        lang={lang}
        uid={firebaseUser.uid}
        security={userSecurity}
        onSaved={(next) => {
          setUserSecurity(next);
          setBiometricEnabled(true);
          setPinSetupPromptOpen(false);
        }}
        onSkipped={(next) => {
          setUserSecurity(next);
          setPinSetupPromptOpen(false);
        }}
      />

      {securityChecking && !biometricLocked && (
        <div className="fixed inset-0 z-[95] bg-slate-950/95 flex items-center justify-center p-4">
          <div className="flex flex-col items-center gap-3 text-white">
            <HishabDeskLogo size="lg" />
            <p className="text-xs text-slate-300 font-medium">
              {L(
                'নিরাপত্তা যাচাই হচ্ছে...',
                'Checking account security...',
                'सुरक्षा की जाँच हो रही है...',
                'اکاؤنٹ سیکیورٹی چیک ہو رہی ہے...'
              )}
            </p>
          </div>
        </div>
      )}

      <BiometricLockModal
        open={biometricLocked && biometricEnabled}
        lang={lang}
        uid={firebaseUser.uid}
        email={profile.email}
        displayName={profile.displayName}
        shopName={settings.shopName || shopTenant?.shopName}
        security={userSecurity}
        onSecurityUpdated={(next) => {
          setUserSecurity(next);
          setBiometricEnabled(Boolean(next.pinEnabled || next.passkeys.length > 0 || isBiometricEnabled(firebaseUser.uid)));
        }}
        onUnlocked={() => setBiometricLocked(false)}
        onSignOut={handleSignOut}
      />

      <OfflineIndicator lang={lang} onSyncRefresh={refreshDashboard} />
      {backExitToast}
    </div>
  );
}
