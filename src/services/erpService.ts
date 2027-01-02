import { deleteUser, GoogleAuthProvider, reauthenticateWithPopup, signOut } from 'firebase/auth';
import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  increment,
  limit,
  query,
  serverTimestamp,
  setDoc,
  Timestamp,
  updateDoc,
  where,
  writeBatch,
  type QueryConstraint,
} from 'firebase/firestore';
import {
  auth,
  clearGoogleAccessToken,
  db,
  handleFirestoreError,
  OperationType,
  SUPER_ADMIN_EMAILS,
} from '../firebase';
import { normalizeReferralCode, REFERRAL_COMMISSION_RATE } from '../utils/digitalMemo';
import { getCategoryDemoDataset } from '../config/categoryDemoData';
import { getPlanPrice, isPaidPlan } from '../config/subscriptionPlans';
import { getActiveCurrencySymbol } from '../utils/format';
import { getTodayIsoLocal, sanitizeInstallmentPlan } from '../utils/installments';
import {
  clearDeltaCacheForOrg,
  removeDocByIdFromDeltaCache,
} from '../utils/deltaSync';
import {
  commitBatchOfflineSafe,
  getDocOfflineFirst,
  getDocsOfflineFirst,
} from '../utils/offlineSync';
import type {
  AccountingPeriodLock,
  AuditLog,
  AttendanceStatus,
  BillingCycle,
  Branch,
  BusinessType,
  CashClosing,
  ChinaShipment,
  CodStatus,
  CommissionSlab,
  ContraEntry,
  CountryCode,
  CourierDealerAdjustment,
  CourierSettlement,
  Dealer,
  DealerTier,
  ExpenseBudget,
  FxContract,
  ImportOriginCode,
  LedgerEntryType,
  LedgerPaymentMethod,
  LedgerTransaction,
  LicenseKey,
  LocalPurchase,
  LocalPurchaseItem,
  PaidShopPlan,
  Partner,
  PartnerTransaction,
  PartnerTransactionType,
  PaymentMethod,
  PdcCheque,
  PlatformPaymentAccount,
  PlatformPaymentConfig,
  PriceBookRule,
  Product,
  ProductBatch,
  ProductBundle,
  PurchaseOrder,
  PurchaseOrderItem,
  PurchaseOrderStatus,
  PurchaseReturn,
  Quotation,
  QuotationStatus,
  RecurringExpense,
  RecurringFrequency,
  RmaClaim,
  RmaResolution,
  SaleMemo,
  SaleReturn,
  SaleReturnItem,
  SaleReturnSettlement,
  ShipmentItem,
  ShipmentStatus,
  ShippingMode,
  ShopTenant,
  StaffAttendance,
  StaffInvite,
  StaffPayroll,
  StaffTarget,
  StockAdjustment,
  StockAdjustmentReason,
  StockMovement,
  StockMovementType,
  StockTransfer,
  StoreSettings,
  Supplier,
  UserProfile,
  UserRole,
} from '../types';

export const DEFAULT_ORG_ID = 'default_store' as const;
export const YEARLY_SUBSCRIPTION_FEE_BDT = 3000;

export function makeId(prefix: string): string {
  const rand = Math.random().toString(36).slice(2, 8);
  return `${prefix}_${Date.now()}_${rand}`.replace(/[^a-zA-Z0-9_-]/g, '_');
}

export function emailToInviteId(email: string): string {
  return email.trim().toLowerCase().replace(/[^a-zA-Z0-9_-]/g, '_').slice(0, 128);
}

export function tsMillis(
  ts?: { toMillis?: () => number; seconds?: number; nanoseconds?: number } | null
): number {
  if (!ts) return 0;
  if (typeof ts.toMillis === 'function') return ts.toMillis();
  if (typeof ts.seconds === 'number') {
    return ts.seconds * 1000 + Math.floor((ts.nanoseconds || 0) / 1e6);
  }
  return 0;
}

export function isSuperAdminEmail(email?: string | null): boolean {
  const normalized = (email || '').trim().toLowerCase();
  return SUPER_ADMIN_EMAILS.some((e) => e.toLowerCase() === normalized);
}

export function getShopStatusSummary(shop: ShopTenant | null): {
  isActive: boolean;
  daysLeft: number;
  reason: 'active' | 'pending' | 'expired' | 'suspended';
} {
  if (!shop) return { isActive: false, daysLeft: 0, reason: 'pending' };
  if (shop.plan === 'owner_lifetime' || shop.shopId === DEFAULT_ORG_ID) {
    return { isActive: true, daysLeft: 3650, reason: 'active' };
  }
  if (shop.status === 'suspended') {
    return { isActive: false, daysLeft: 0, reason: 'suspended' };
  }
  if (shop.status === 'pending') {
    return { isActive: false, daysLeft: 0, reason: 'pending' };
  }
  const expMs = tsMillis(shop.expiresAt);
  const nowMs = Date.now();
  if (shop.status === 'expired' || expMs <= nowMs) {
    return { isActive: false, daysLeft: 0, reason: 'expired' };
  }
  const daysLeft = Math.max(1, Math.ceil((expMs - nowMs) / 86400000));
  return { isActive: true, daysLeft, reason: 'active' };
}

// ------------------------------------------------------------------
// User Profile, Multi-Tenant Shop Onboarding & RBAC
// ------------------------------------------------------------------
export async function syncUserProfileOnLogin(params: {
  uid: string;
  email: string;
  displayName: string;
  photoUrl?: string;
}): Promise<{ profile: UserProfile | null; shop: ShopTenant | null }> {
  const { uid, email, displayName } = params;
  const cleanInitialPhoto =
    params.photoUrl && /^https:\/\//i.test(params.photoUrl.trim())
      ? params.photoUrl.trim().slice(0, 2000)
      : '';
  const userPath = `users/${uid}`;
  const normalizedEmail = email.trim().toLowerCase();
  const isRootAdmin = isSuperAdminEmail(normalizedEmail);

  try {
    const [userSnap, inviteSnap] = await Promise.all([
      getDocOfflineFirst(doc(db, 'users', uid)),
      normalizedEmail
        ? getDocOfflineFirst(doc(db, 'invites', emailToInviteId(normalizedEmail))).catch(() => null)
        : Promise.resolve(null),
    ]);

    const invite = inviteSnap && inviteSnap.exists() ? (inviteSnap.data() as StaffInvite) : null;

    // 1. Platform Owner / Super Admin (A B Combo flagship store)
    if (isRootAdmin) {
      const ownerShopRef = doc(db, 'shops', DEFAULT_ORG_ID);
      const ownerSettingsRef = doc(db, 'settings', DEFAULT_ORG_ID);
      const [ownerShopSnap, ownerSettingsSnap] = await Promise.all([
        getDoc(ownerShopRef),
        getDoc(ownerSettingsRef),
      ]);

      const batch = writeBatch(db);
      let needsCommit = false;

      const ownerProfile: Omit<UserProfile, 'createdAt' | 'updatedAt'> = {
        uid,
        email: normalizedEmail.slice(0, 200),
        displayName: (displayName || 'HishabDesk Owner').slice(0, 120),
        role: 'admin',
        designation: 'Platform Owner & Super Admin',
        ...(cleanInitialPhoto ? { photoUrl: cleanInitialPhoto } : {}),
        active: true,
        orgId: DEFAULT_ORG_ID,
      };

      if (!userSnap.exists()) {
        batch.set(doc(db, 'users', uid), {
          ...ownerProfile,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
        needsCommit = true;
      } else {
        const cur = userSnap.data() as UserProfile;
        if (cur.role !== 'admin' || !cur.active || cur.orgId !== DEFAULT_ORG_ID) {
          batch.update(doc(db, 'users', uid), {
            role: 'admin',
            active: true,
            orgId: DEFAULT_ORG_ID,
            updatedAt: serverTimestamp(),
          });
          needsCommit = true;
        }
      }

      batch.set(doc(db, 'admins', uid), {
        uid,
        email: normalizedEmail.slice(0, 200),
        orgId: DEFAULT_ORG_ID,
        grantedAt: serverTimestamp(),
      });
      needsCommit = true;

      let shopData: ShopTenant;
      if (!ownerShopSnap.exists()) {
        const lifetimeExpires = Timestamp.fromMillis(Date.now() + 3650 * 86400000);
        shopData = {
          shopId: DEFAULT_ORG_ID,
          shopName: 'A B Combo',
          ownerUid: uid,
          ownerName: ownerProfile.displayName,
          ownerEmail: normalizedEmail,
          phone: DEFAULT_SETTINGS.phone,
          district: 'Dhaka',
          address: DEFAULT_SETTINGS.address,
          plan: 'owner_lifetime',
          status: 'active',
          annualFeeBdt: 0,
          expiresAt: lifetimeExpires,
        };
        batch.set(ownerShopRef, {
          ...shopData,
          activatedAt: serverTimestamp(),
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
        needsCommit = true;
      } else {
        shopData = ownerShopSnap.data() as ShopTenant;
      }

      if (!ownerSettingsSnap.exists()) {
        batch.set(ownerSettingsRef, {
          ...DEFAULT_SETTINGS,
          orgId: DEFAULT_ORG_ID,
          updatedBy: uid,
          updatedAt: serverTimestamp(),
        });
        needsCommit = true;
      }

      if (needsCommit) {
        await batch.commit();
      }
      const finalProf = userSnap.exists()
        ? { ...(userSnap.data() as UserProfile), role: 'admin' as const, active: true, orgId: DEFAULT_ORG_ID }
        : (ownerProfile as UserProfile);
      return { profile: finalProf, shop: shopData };
    }

    // 2. Existing registered user profile
    if (userSnap.exists()) {
      let existing = userSnap.data() as UserProfile;

      // Auto-activate if a pre-approved invite matches
      if (!existing.active && invite) {
        const cleanBranchId = (invite.assignedBranchId || '').trim().slice(0, 128);
        const cleanBranchName = (invite.assignedBranchName || '').trim().slice(0, 100);
        await updateDoc(doc(db, 'users', uid), {
          orgId: invite.orgId,
          role: invite.role,
          active: true,
          designation:
            invite.designation ||
            (cleanBranchName
              ? `Branch Head · ${cleanBranchName}`.slice(0, 80)
              : invite.role === 'admin'
              ? 'Manager / Admin'
              : 'Sales Staff'),
          ...(cleanBranchId ? { assignedBranchId: cleanBranchId, assignedBranchName: cleanBranchName } : {}),
          updatedAt: serverTimestamp(),
        });
        if (invite.role === 'admin') {
          await setDoc(doc(db, 'admins', uid), {
            uid,
            email: normalizedEmail.slice(0, 200),
            orgId: invite.orgId,
            grantedAt: serverTimestamp(),
          });
        }
        existing = {
          ...existing,
          orgId: invite.orgId,
          role: invite.role,
          active: true,
          ...(cleanBranchId ? { assignedBranchId: cleanBranchId, assignedBranchName: cleanBranchName } : {}),
        };
      }

      const shopSnap = await getDoc(doc(db, 'shops', existing.orgId)).catch(() => null);
      const shop = shopSnap && shopSnap.exists() ? (shopSnap.data() as ShopTenant) : null;
      return { profile: existing, shop };
    }

    // 3. New user with pre-approved staff/admin invite from a shop
    if (invite) {
      const cleanBranchId = (invite.assignedBranchId || '').trim().slice(0, 128);
      const cleanBranchName = (invite.assignedBranchName || '').trim().slice(0, 100);
      const profile: Omit<UserProfile, 'createdAt' | 'updatedAt'> = {
        uid,
        email: normalizedEmail.slice(0, 200),
        displayName: (displayName || email.split('@')[0] || 'Staff').slice(0, 120),
        role: invite.role,
        designation:
          invite.designation ||
          (cleanBranchName
            ? `Branch Head · ${cleanBranchName}`.slice(0, 80)
            : invite.role === 'admin'
            ? 'Manager / Admin'
            : 'Sales Staff'),
        ...(cleanBranchId ? { assignedBranchId: cleanBranchId, assignedBranchName: cleanBranchName } : {}),
        ...(cleanInitialPhoto ? { photoUrl: cleanInitialPhoto } : {}),
        active: true,
        orgId: invite.orgId,
      };
      await setDoc(doc(db, 'users', uid), {
        ...profile,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
      if (invite.role === 'admin') {
        await setDoc(doc(db, 'admins', uid), {
          uid,
          email: normalizedEmail.slice(0, 200),
          orgId: invite.orgId,
          grantedAt: serverTimestamp(),
        });
      }
      const shopSnap = await getDoc(doc(db, 'shops', invite.orgId)).catch(() => null);
      const shop = shopSnap && shopSnap.exists() ? (shopSnap.data() as ShopTenant) : null;
      return { profile: profile as UserProfile, shop };
    }

    // 4. Brand new unattached user -> show Shop Registration / Join Existing Shop onboarding
    return { profile: null, shop: null };
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, userPath);
  }
}

export function createReferralCodeString(): string {
  const alphabet = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  const bytes = new Uint8Array(6);
  globalThis.crypto.getRandomValues(bytes);
  return `HD-${Array.from(bytes, (b) => alphabet[b % alphabet.length]).join('')}`;
}

export async function registerNewShopTenant(params: {
  uid: string;
  email: string;
  ownerName: string;
  shopName: string;
  shopNameBn?: string;
  businessType?: BusinessType;
  tagline?: string;
  phone: string;
  district: string;
  address: string;
  defaultRmbRate?: number;
  memoPrefix?: string;
  paymentBkashNagad?: string;
  warrantyNotice?: string;
  memoFooterText?: string;
  referredByCode?: string;
  countryCode?: CountryCode;
  currencyCode?: string;
  currencySymbol?: string;
  phoneDialCode?: string;
  vatLabel?: string;
  defaultImportCountry?: ImportOriginCode;
  defaultImportCurrency?: string;
  defaultImportRate?: number;
}): Promise<{ profile: UserProfile; shop: ShopTenant }> {
  const shopId = `shop_${params.uid}`.slice(0, 128);
  const cleanEmail = params.email.trim().toLowerCase().slice(0, 200);
  const cleanShop = params.shopName.trim().slice(0, 120);
  const cleanShopBn = (params.shopNameBn || cleanShop).trim().slice(0, 120);
  const cleanOwner = params.ownerName.trim().slice(0, 120) || 'Shop Owner';
  const cleanPhone = params.phone.trim().slice(0, 30);
  const cleanDistrict = params.district.trim().slice(0, 60);
  const cleanCountry: CountryCode = params.countryCode || 'BD';
  const countryDefaultName =
    cleanCountry === 'IN' ? 'India' : cleanCountry === 'PK' ? 'Pakistan' : cleanCountry === 'OTHER' ? '' : 'Bangladesh';
  const cleanAddress = (
    params.address.trim() || [cleanDistrict, countryDefaultName].filter(Boolean).join(', ')
  ).slice(0, 250);
  const cleanPrefix =
    (params.memoPrefix || 'HD')
      .trim()
      .toUpperCase()
      .replace(/[^A-Z0-9_-]/g, '')
      .slice(0, 16) || 'HD';
  const cleanRmbRate =
    Number(params.defaultRmbRate) > 0 && Number(params.defaultRmbRate) <= 10000
      ? Number(params.defaultRmbRate)
      : 17.2;
  const cleanImportRate =
    Number(params.defaultImportRate) > 0 && Number(params.defaultImportRate) <= 10000
      ? Number(params.defaultImportRate)
      : cleanRmbRate;
  const cleanReferredBy = normalizeReferralCode(params.referredByCode || '');
  const referralCode = createReferralCodeString();

  try {
    const existingUserSnap = await getDoc(doc(db, 'users', params.uid));
    const batch = writeBatch(db);
    const trialExpiresAt = Timestamp.fromMillis(Date.now() + 15 * 86400000);

    const cleanBusinessType: BusinessType = params.businessType || 'mobile_parts';

    const shopDoc: Omit<ShopTenant, 'createdAt' | 'updatedAt'> = {
      shopId,
      shopName: cleanShop,
      ownerUid: params.uid,
      ownerName: cleanOwner,
      ownerEmail: cleanEmail,
      phone: cleanPhone,
      district: cleanDistrict,
      address: cleanAddress,
      businessType: cleanBusinessType,
      countryCode: cleanCountry,
      currencyCode: (params.currencyCode || 'BDT').slice(0, 8),
      currencySymbol: (params.currencySymbol || '৳').slice(0, 8),
      plan: 'trial',
      status: 'active',
      annualFeeBdt: YEARLY_SUBSCRIPTION_FEE_BDT,
      referralCode,
      ...(cleanReferredBy && cleanReferredBy !== referralCode
        ? { referredByCode: cleanReferredBy }
        : {}),
      expiresAt: trialExpiresAt,
    };

    batch.set(doc(db, 'shops', shopId), {
      ...shopDoc,
      activatedAt: serverTimestamp(),
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });

    const userProfile: Omit<UserProfile, 'createdAt' | 'updatedAt'> = {
      uid: params.uid,
      email: cleanEmail,
      displayName: cleanOwner,
      role: 'admin',
      designation: 'Shop Proprietor',
      active: true,
      orgId: shopId,
    };

    if (existingUserSnap.exists()) {
      batch.update(doc(db, 'users', params.uid), {
        ...userProfile,
        updatedAt: serverTimestamp(),
      });
    } else {
      batch.set(doc(db, 'users', params.uid), {
        ...userProfile,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    }

    batch.set(doc(db, 'admins', params.uid), {
      uid: params.uid,
      email: cleanEmail,
      orgId: shopId,
      grantedAt: serverTimestamp(),
    });

    batch.set(doc(db, 'settings', shopId), {
      orgId: shopId,
      businessType: cleanBusinessType,
      shopName: cleanShop,
      shopNameBn: cleanShopBn,
      tagline: (params.tagline || 'Wholesale & Retail Business Store').trim().slice(0, 160),
      address: cleanAddress,
      phone: cleanPhone,
      tradeLicense: '',
      defaultRmbRate: cleanRmbRate,
      warrantyNotice: (params.warrantyNotice || DEFAULT_SETTINGS.warrantyNotice || '')
        .trim()
        .slice(0, 400),
      nextMemoSeq: 1001,
      memoPrefix: cleanPrefix,
      wholesaleMemoTitle: 'WHOLESALE MEMO / CHALLAN',
      retailMemoTitle: 'RETAIL SALES MEMO',
      memoFooterText: (params.memoFooterText || 'Thank you for your business!')
        .trim()
        .slice(0, 250),
      paymentBkashNagad: (params.paymentBkashNagad || '').trim().slice(0, 120),
      signLeftLabel: 'Customer / Receiver Signature',
      signRightLabel: 'Authorized Signature',
      vatLabel: (params.vatLabel || (cleanCountry === 'BD' ? 'VAT' : cleanCountry === 'OTHER' ? 'Tax' : 'GST'))
        .trim()
        .slice(0, 40),
      countryCode: cleanCountry,
      currencyCode: (params.currencyCode || 'BDT').slice(0, 8),
      currencySymbol: (params.currencySymbol || '৳').slice(0, 8),
      phoneDialCode: (params.phoneDialCode ?? '880').slice(0, 8),
      defaultImportCountry: params.defaultImportCountry || 'CN',
      defaultImportCurrency: (params.defaultImportCurrency || 'CNY').slice(0, 8),
      defaultImportRate: cleanImportRate,
      updatedBy: params.uid,
      updatedAt: serverTimestamp(),
    });

    await batch.commit();
    return {
      profile: userProfile as UserProfile,
      shop: shopDoc as ShopTenant,
    };
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, `shops/${shopId}`);
  }
}

export async function requestStaffJoinShop(params: {
  uid: string;
  email: string;
  displayName: string;
  orgId: string;
}): Promise<UserProfile> {
  const cleanOrg = params.orgId.trim().slice(0, 128);
  const cleanEmail = params.email.trim().toLowerCase().slice(0, 200);
  const profile: Omit<UserProfile, 'createdAt' | 'updatedAt'> = {
    uid: params.uid,
    email: cleanEmail,
    displayName: (params.displayName || cleanEmail.split('@')[0] || 'Staff').slice(0, 120),
    role: 'staff',
    designation: 'Sales Staff',
    active: false,
    orgId: cleanOrg,
  };
  try {
    await setDoc(doc(db, 'users', params.uid), {
      ...profile,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    return profile as UserProfile;
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, `users/${params.uid}`);
  }
}

export async function fetchShopTenant(shopId: string): Promise<ShopTenant | null> {
  try {
    const snap = await getDoc(doc(db, 'shops', shopId));
    return snap.exists() ? (snap.data() as ShopTenant) : null;
  } catch (err) {
    handleFirestoreError(err, OperationType.GET, `shops/${shopId}`);
  }
}

export async function submitShopPaymentTrx(
  shopId: string,
  paymentMethod: string,
  trxId: string,
  requestedPlan?: PaidShopPlan,
  requestedCycle?: BillingCycle
): Promise<void> {
  try {
    await updateDoc(doc(db, 'shops', shopId), {
      paymentMethod: paymentMethod.trim().slice(0, 40),
      paymentTrxId: trxId.trim().slice(0, 80),
      ...(requestedPlan ? { requestedPlan } : {}),
      ...(requestedCycle ? { requestedCycle } : {}),
      updatedAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, `shops/${shopId}`);
  }
}

export const PLATFORM_PAYMENT_CONFIG_DOC_ID = 'payment_accounts';

export async function fetchPlatformPaymentConfig(): Promise<PlatformPaymentConfig | null> {
  try {
    const snap = await getDoc(doc(db, 'platform_config', PLATFORM_PAYMENT_CONFIG_DOC_ID));
    if (!snap.exists()) return null;
    const raw = snap.data() as PlatformPaymentConfig;
    return {
      accounts: Array.isArray(raw.accounts) ? raw.accounts : [],
      instructions: typeof raw.instructions === 'string' ? raw.instructions : undefined,
      updatedBy: raw.updatedBy || '',
      updatedAt: raw.updatedAt,
    };
  } catch (err) {
    console.warn('[HishabDesk] Payment accounts config unavailable, using default support phone:', err);
    return null;
  }
}

export async function savePlatformPaymentConfig(params: {
  accounts: PlatformPaymentAccount[];
  instructions?: string;
  adminUid: string;
}): Promise<PlatformPaymentConfig> {
  const validTypes = new Set(['Personal', 'Merchant', 'Agent', 'Bank', 'UPI / ID']);
  const sanitizedAccounts: PlatformPaymentAccount[] = params.accounts
    .slice(0, 15)
    .map((acc, idx) => {
      const cleanNumber = acc.accountNumber.trim().slice(0, 80);
      const cleanProvider = acc.provider.trim().slice(0, 40) || 'bKash';
      const cleanType = validTypes.has(acc.accountType) ? acc.accountType : 'Personal';
      const cleanName = (acc.accountName || '').trim().slice(0, 80);
      const cleanNote = (acc.note || '').trim().slice(0, 120);
      const base: PlatformPaymentAccount = {
        id: (acc.id || `acc_${Date.now()}_${idx}`).trim().slice(0, 64),
        provider: cleanProvider,
        accountType: cleanType,
        accountNumber: cleanNumber,
        enabled: Boolean(acc.enabled),
      };
      if (cleanName) base.accountName = cleanName;
      if (cleanNote) base.note = cleanNote;
      return base;
    })
    .filter((acc) => acc.accountNumber.length > 0);

  const cleanInstructions = (params.instructions || '').trim().slice(0, 400);
  const payload: Record<string, unknown> = {
    accounts: sanitizedAccounts,
    updatedBy: params.adminUid,
    updatedAt: serverTimestamp(),
  };
  if (cleanInstructions) {
    payload.instructions = cleanInstructions;
  }

  try {
    await setDoc(doc(db, 'platform_config', PLATFORM_PAYMENT_CONFIG_DOC_ID), payload);
    return {
      accounts: sanitizedAccounts,
      ...(cleanInstructions ? { instructions: cleanInstructions } : {}),
      updatedBy: params.adminUid,
    };
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, `platform_config/${PLATFORM_PAYMENT_CONFIG_DOC_ID}`);
  }
}

export async function redeemYearlyLicenseKey(params: {
  shopId: string;
  uid: string;
  rawKeyCode: string;
}): Promise<ShopTenant> {
  const keyCode = params.rawKeyCode.trim().toUpperCase().replace(/[^a-zA-Z0-9_-]/g, '');
  if (!keyCode || keyCode.length < 6) {
    throw new Error('Invalid license key format');
  }

  try {
    const keyRef = doc(db, 'license_keys', keyCode);
    const keySnap = await getDoc(keyRef);
    if (!keySnap.exists()) {
      throw new Error('License key not found. Please check with HishabDesk / RaheeliTbd.');
    }
    const keyData = keySnap.data() as LicenseKey;
    if (keyData.status !== 'unused') {
      throw new Error(`This license key is already ${keyData.status}.`);
    }

    const cappedDays = Math.min(365, Math.max(1, keyData.durationDays || 365));
    const expiresAt = Timestamp.fromMillis(Date.now() + cappedDays * 86400000);
    const cycle: BillingCycle = cappedDays >= 300 ? 'yearly' : 'monthly';

    const batch = writeBatch(db);
    batch.update(keyRef, {
      status: 'used',
      redeemedByOrgId: params.shopId,
      redeemedByUid: params.uid,
      redeemedAt: serverTimestamp(),
    });
    batch.update(doc(db, 'shops', params.shopId), {
      status: 'active',
      plan: keyData.plan,
      ...(keyData.plan !== 'trial' ? { billingCycle: cycle } : {}),
      licenseKey: keyCode,
      activatedAt: serverTimestamp(),
      expiresAt,
      updatedAt: serverTimestamp(),
    });

    await batch.commit();
    const updatedShop = await fetchShopTenant(params.shopId);
    if (!updatedShop) throw new Error('Shop activation updated but reload failed');
    return updatedShop;
  } catch (err) {
    if (err instanceof Error && !err.message.includes('permission')) {
      throw err;
    }
    handleFirestoreError(err, OperationType.UPDATE, `license_keys/${keyCode}`);
  }
}

// ------------------------------------------------------------------
// A B Combo Super Admin Console APIs
// ------------------------------------------------------------------
export async function listAllShops(maxRows = 200): Promise<ShopTenant[]> {
  try {
    const q = query(collection(db, 'shops'), limit(maxRows));
    const snap = await getDocs(q);
    return snap.docs
      .map((d) => d.data() as ShopTenant)
      .sort((a, b) => tsMillis(b.createdAt) - tsMillis(a.createdAt));
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, 'shops');
  }
}

export async function adminActivateOrRenewShop(params: {
  shop: ShopTenant;
  durationDays: number;
  plan?: ShopTenant['plan'];
  billingCycle?: BillingCycle;
}): Promise<void> {
  const { shop, durationDays } = params;
  const nowMs = Date.now();
  const currentExpMs = tsMillis(shop.expiresAt);
  const baseMs = shop.status === 'active' && currentExpMs > nowMs ? currentExpMs : nowMs;
  const nextExpires = Timestamp.fromMillis(baseMs + durationDays * 86400000);
  const resolvedPlan: ShopTenant['plan'] =
    params.plan || (durationDays >= 30 ? 'yearly_pro' : 'trial');
  const resolvedCycle: BillingCycle = params.billingCycle || (durationDays >= 300 ? 'yearly' : 'monthly');

  try {
    await updateDoc(doc(db, 'shops', shop.shopId), {
      status: 'active',
      plan: resolvedPlan,
      ...(resolvedPlan !== 'trial' && resolvedPlan !== 'owner_lifetime'
        ? {
            billingCycle: resolvedCycle,
            annualFeeBdt: getPlanPrice(resolvedPlan, resolvedCycle),
          }
        : {}),
      activatedAt: serverTimestamp(),
      expiresAt: nextExpires,
      updatedAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, `shops/${shop.shopId}`);
  }
}

export async function adminSetShopStatus(
  shopId: string,
  status: ShopTenant['status']
): Promise<void> {
  try {
    await updateDoc(doc(db, 'shops', shopId), {
      status,
      updatedAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, `shops/${shopId}`);
  }
}

export async function listLicenseKeys(maxRows = 200): Promise<LicenseKey[]> {
  try {
    const q = query(collection(db, 'license_keys'), limit(maxRows));
    const snap = await getDocs(q);
    return snap.docs
      .map((d) => d.data() as LicenseKey)
      .sort((a, b) => tsMillis(b.createdAt) - tsMillis(a.createdAt));
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, 'license_keys');
  }
}

function createKeyCodeString(): string {
  const alphabet = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  const bytes = new Uint8Array(12);
  globalThis.crypto.getRandomValues(bytes);
  const chars = Array.from(bytes, (b) => alphabet[b % alphabet.length]).join('');
  return `ABC-${new Date().getFullYear()}-${chars.slice(0, 6)}-${chars.slice(6, 12)}`;
}

export async function adminApprovePaymentAndIssueKey(params: {
  shop: ShopTenant;
  adminUid: string;
  durationDays?: number;
  plan?: PaidShopPlan | 'trial';
  billingCycle?: BillingCycle;
}): Promise<string> {
  const { shop, adminUid } = params;
  const resolvedCycle: BillingCycle =
    params.billingCycle ||
    (params.durationDays && params.durationDays < 300 ? 'monthly' : shop.requestedCycle || 'yearly');
  const durationDays = Math.max(
    1,
    Math.min(365, Math.round(params.durationDays || (resolvedCycle === 'monthly' ? 30 : 365)))
  );
  const plan: PaidShopPlan | 'trial' =
    params.plan || (durationDays >= 28 ? shop.requestedPlan || 'yearly_pro' : 'trial');
  const keyCode = createKeyCodeString();
  const nowMs = Date.now();
  const currentExpMs = tsMillis(shop.expiresAt);
  const baseMs =
    shop.status === 'active' && isPaidPlan(shop.plan) && currentExpMs > nowMs
      ? currentExpMs
      : nowMs;
  const nextExpires = Timestamp.fromMillis(baseMs + durationDays * 86400000);

  try {
    const batch = writeBatch(db);
    const feeBdt =
      plan === 'trial'
        ? 0
        : getPlanPrice(plan, resolvedCycle);
    batch.set(doc(db, 'license_keys', keyCode), {
      keyCode,
      durationDays,
      plan,
      status: 'used',
      priceBdt: feeBdt,
      issuedNote: `Auto-approved: ${shop.shopName} (${plan}${plan !== 'trial' ? ` · ${resolvedCycle}` : ''})${
        shop.paymentTrxId ? ` [${shop.paymentMethod || 'Pay'}: ${shop.paymentTrxId}]` : ''
      }`.slice(0, 140),
      redeemedByOrgId: shop.shopId,
      redeemedByUid: shop.ownerUid,
      createdBy: adminUid,
      createdAt: serverTimestamp(),
      redeemedAt: serverTimestamp(),
    });
    batch.update(doc(db, 'shops', shop.shopId), {
      status: 'active',
      plan,
      ...(plan !== 'trial'
        ? {
            billingCycle: resolvedCycle,
            annualFeeBdt: feeBdt,
          }
        : {}),
      licenseKey: keyCode,
      activatedAt: serverTimestamp(),
      expiresAt: nextExpires,
      updatedAt: serverTimestamp(),
    });

    // Credit referrer commission (default 20%) when a referred shop activates any paid tier
    const refCode = normalizeReferralCode(shop.referredByCode || '');
    if (isPaidPlan(plan) && refCode && feeBdt > 0) {
      const refSnap = await getDocs(
        query(collection(db, 'shops'), where('referralCode', '==', refCode), limit(1))
      );
      if (!refSnap.empty) {
        const refDoc = refSnap.docs[0];
        const refData = refDoc.data() as Partial<ShopTenant>;
        if (refDoc.id !== shop.shopId && refData.ownerUid !== shop.ownerUid) {
          const commissionAmount = Math.round(feeBdt * REFERRAL_COMMISSION_RATE);
          if (commissionAmount > 0) {
            batch.update(refDoc.ref, {
              referralCount: increment(1),
              commissionEarnedBdt: increment(commissionAmount),
              updatedAt: serverTimestamp(),
            });
          }
        }
      }
    }

    await batch.commit();
    return keyCode;
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, `shops/${shop.shopId}`);
  }
}

export async function adminMarkReferralCommissionPaid(
  shopId: string,
  nextPaidTotalBdt: number
): Promise<void> {
  try {
    await updateDoc(doc(db, 'shops', shopId), {
      commissionPaidBdt: Math.max(0, Math.round(nextPaidTotalBdt)),
      updatedAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, `shops/${shopId}`);
  }
}

export async function adminEnsureReferralCode(shopId: string): Promise<string> {
  const code = createReferralCodeString();
  try {
    await updateDoc(doc(db, 'shops', shopId), {
      referralCode: code,
      updatedAt: serverTimestamp(),
    });
    return code;
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, `shops/${shopId}`);
  }
}

export async function generateLicenseKey(params: {
  durationDays: number;
  plan: PaidShopPlan | 'trial';
  priceBdt: number;
  issuedNote?: string;
  createdBy: string;
}): Promise<string> {
  const keyCode = createKeyCodeString();
  try {
    await setDoc(doc(db, 'license_keys', keyCode), {
      keyCode,
      durationDays: Math.max(1, Math.min(365, Math.round(params.durationDays))),
      plan: params.plan,
      status: 'unused',
      priceBdt: Math.max(0, Number(params.priceBdt) || 0),
      issuedNote: (params.issuedNote || '').trim().slice(0, 140),
      createdBy: params.createdBy,
      createdAt: serverTimestamp(),
    });
    return keyCode;
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, `license_keys/${keyCode}`);
  }
}

export async function revokeLicenseKey(keyCode: string): Promise<void> {
  try {
    await updateDoc(doc(db, 'license_keys', keyCode), {
      status: 'revoked',
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, `license_keys/${keyCode}`);
  }
}

// ------------------------------------------------------------------
// Shop-Scoped User & Invite Management
// ------------------------------------------------------------------
export async function listUsers(orgId: string): Promise<UserProfile[]> {
  try {
    const q = query(collection(db, 'users'), where('orgId', '==', orgId), limit(100));
    const snap = await getDocs(q);
    return snap.docs.map((d) => d.data() as UserProfile);
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, 'users');
  }
}

export async function listStaffInvites(orgId: string): Promise<StaffInvite[]> {
  try {
    const q = query(collection(db, 'invites'), where('orgId', '==', orgId), limit(100));
    const snap = await getDocs(q);
    return snap.docs.map((d) => ({ id: d.id, ...d.data() } as StaffInvite));
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, 'invites');
  }
}

export async function createStaffInvite(params: {
  orgId: string;
  email: string;
  role: UserRole;
  designation?: string;
  assignedBranchId?: string;
  assignedBranchName?: string;
  invitedBy: string;
}): Promise<void> {
  const cleanEmail = params.email.trim().toLowerCase().slice(0, 200);
  const id = emailToInviteId(cleanEmail);
  const cleanBranchId = (params.assignedBranchId || '').trim().slice(0, 128);
  const cleanBranchName = (params.assignedBranchName || '').trim().slice(0, 100);
  try {
    await setDoc(doc(db, 'invites', id), {
      orgId: params.orgId,
      email: cleanEmail,
      role: params.role,
      designation: (
        params.designation ||
        (cleanBranchName
          ? `Branch Head · ${cleanBranchName}`
          : params.role === 'admin'
          ? 'Manager / Admin'
          : 'Sales Staff')
      ).slice(0, 80),
      ...(cleanBranchId ? { assignedBranchId: cleanBranchId, assignedBranchName: cleanBranchName } : {}),
      invitedBy: params.invitedBy,
      createdAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, `invites/${id}`);
  }
}

export async function deleteStaffInvite(inviteId: string): Promise<void> {
  try {
    await deleteDoc(doc(db, 'invites', inviteId));
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, `invites/${inviteId}`);
  }
}

export async function updateUserAccess(
  orgId: string,
  targetUid: string,
  targetEmail: string,
  role: UserRole,
  active: boolean,
  designation?: string,
  assignedBranchId?: string,
  assignedBranchName?: string
): Promise<void> {
  try {
    const batch = writeBatch(db);
    const updateData: Record<string, unknown> = {
      role,
      active,
      designation: (
        designation ||
        (assignedBranchName
          ? `Branch Head · ${assignedBranchName}`
          : role === 'admin'
          ? 'Manager / Admin'
          : 'Sales Staff')
      ).slice(0, 80),
      updatedAt: serverTimestamp(),
    };
    if (typeof assignedBranchId === 'string') {
      updateData.assignedBranchId = assignedBranchId.trim().slice(0, 128);
      updateData.assignedBranchName = (assignedBranchName || '').trim().slice(0, 100);
    }
    batch.update(doc(db, 'users', targetUid), updateData);
    if (role === 'admin' && active) {
      batch.set(doc(db, 'admins', targetUid), {
        uid: targetUid,
        email: targetEmail.slice(0, 200),
        orgId,
        grantedAt: serverTimestamp(),
      });
    } else {
      batch.delete(doc(db, 'admins', targetUid));
    }
    await batch.commit();
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, `users/${targetUid}`);
  }
}

export interface UpdateMyProfileInput {
  displayName: string;
  designation?: string;
  photoUrl?: string;
  bio?: string;
  phone?: string;
  location?: string;
}

export interface SanitizedUserProfileUpdate {
  displayName: string;
  designation: string;
  photoUrl: string;
  bio: string;
  phone: string;
  location: string;
}

export function sanitizeProfilePhotoUrl(raw?: string): string {
  const trimmed = (raw || '').trim();
  if (!trimmed) return '';
  if (/^https:\/\//i.test(trimmed)) {
    return trimmed.slice(0, 2000);
  }
  if (/^data:image\/(jpeg|jpg|png|webp);base64,[a-zA-Z0-9+/=]+$/i.test(trimmed)) {
    if (trimmed.length > 35000) {
      throw new Error('Profile image is too large. Please choose a smaller image.');
    }
    return trimmed;
  }
  throw new Error('Invalid profile image format. Upload an image or paste an https:// link.');
}

export async function updateMyUserProfile(
  uid: string,
  input: UpdateMyProfileInput
): Promise<SanitizedUserProfileUpdate> {
  const cleanName = input.displayName.trim().slice(0, 120);
  if (!cleanName) throw new Error('Display name is required');
  const cleanDesignation = (input.designation || '').trim().slice(0, 80);
  const cleanPhotoUrl = sanitizeProfilePhotoUrl(input.photoUrl);
  const cleanBio = (input.bio || '').trim().slice(0, 300);
  const cleanPhone = (input.phone || '').trim().slice(0, 30);
  const cleanLocation = (input.location || '').trim().slice(0, 100);

  try {
    await updateDoc(doc(db, 'users', uid), {
      displayName: cleanName,
      designation: cleanDesignation,
      photoUrl: cleanPhotoUrl,
      bio: cleanBio,
      phone: cleanPhone,
      location: cleanLocation,
      updatedAt: serverTimestamp(),
    });
    return {
      displayName: cleanName,
      designation: cleanDesignation,
      photoUrl: cleanPhotoUrl,
      bio: cleanBio,
      phone: cleanPhone,
      location: cleanLocation,
    };
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, `users/${uid}`);
  }
}

// ------------------------------------------------------------------
// Store Settings (Per Tenant Shop)
// ------------------------------------------------------------------
export const DEFAULT_SETTINGS: Omit<StoreSettings, 'updatedBy' | 'updatedAt'> = {
  orgId: DEFAULT_ORG_ID,
  shopName: 'A B Combo',
  shopNameBn: 'এ বি কম্বো — টাচ ও ডিসপ্লে পাইকারি',
  tagline: 'China Direct Mobile Touch, OLED & Original Display Importer',
  address: 'Shop 412, Level 4, Sundarban Square Super Market, Gulistan, Dhaka-1000',
  phone: '+880 1711-000000',
  tradeLicense: 'TRAD/DSCC/004892/2026',
  defaultRmbRate: 17.2,
  warrantyNotice:
    'ওয়ারেন্টি নীতিমালা: ডিসপ্লে পেস্ট বা গাম লাগানোর পূর্বে ভালোভাবে টেস্ট করে নিন। ওয়ারেন্টি সিল/স্টিকার ছিঁড়ে গেলে বা ফিজিক্যাল ড্যামেজ হলে কোনো অবস্থাতেই পরিবর্তনযোগ্য নয়।',
  nextMemoSeq: 1001,
  memoPrefix: 'DP',
  wholesaleMemoTitle: 'WHOLESALE MEMO / CHALLAN',
  retailMemoTitle: 'RETAIL SALES MEMO',
  memoFooterText: 'Thank you for your business!',
  paymentBkashNagad: '',
  signLeftLabel: 'Customer / Receiver Signature',
  signRightLabel: 'Authorized Signature',
};

export async function loadOrInitSettings(
  orgId: string,
  uid: string,
  isAdmin: boolean
): Promise<StoreSettings> {
  try {
    const ref = doc(db, 'settings', orgId);
    const snap = await getDocOfflineFirst(ref);
    if (snap.exists()) {
      return snap.data() as StoreSettings;
    }
    const payload: StoreSettings = {
      ...DEFAULT_SETTINGS,
      orgId,
      shopName: orgId === DEFAULT_ORG_ID ? 'A B Combo' : 'My Display Store',
      shopNameBn: orgId === DEFAULT_ORG_ID ? DEFAULT_SETTINGS.shopNameBn : '',
      updatedBy: uid,
    };
    const isOnline = typeof navigator === 'undefined' || navigator.onLine;
    if (isAdmin && isOnline) {
      await setDoc(ref, {
        ...payload,
        updatedAt: serverTimestamp(),
      });
    }
    return payload;
  } catch (err) {
    handleFirestoreError(err, OperationType.GET, `settings/${orgId}`);
  }
}

export async function saveSettings(
  orgId: string,
  settings: Omit<StoreSettings, 'orgId' | 'updatedAt'>
): Promise<void> {
  const cleanPrefix =
    (settings.memoPrefix || 'DP')
      .trim()
      .toUpperCase()
      .replace(/[^A-Z0-9_-]/g, '')
      .slice(0, 16) || 'DP';
  try {
    await setDoc(
      doc(db, 'settings', orgId),
      {
        orgId,
        businessType: (settings.businessType || 'mobile_parts').slice(0, 40),
        shopName: settings.shopName.trim().slice(0, 120) || 'My Store',
        shopNameBn: (settings.shopNameBn || '').trim().slice(0, 120),
        tagline: (settings.tagline || '').trim().slice(0, 160),
        address: settings.address.trim().slice(0, 250) || 'Bangladesh',
        phone: settings.phone.trim().slice(0, 60) || '+880',
        tradeLicense: (settings.tradeLicense || '').trim().slice(0, 80),
        defaultRmbRate: Number(settings.defaultRmbRate) || 17.2,
        warrantyNotice: (settings.warrantyNotice || '').trim().slice(0, 400),
        nextMemoSeq: Math.max(1, Math.round(Number(settings.nextMemoSeq) || 1001)),
        memoPrefix: cleanPrefix,
        wholesaleMemoTitle: (settings.wholesaleMemoTitle || 'WHOLESALE MEMO / CHALLAN')
          .trim()
          .slice(0, 80),
        retailMemoTitle: (settings.retailMemoTitle || 'RETAIL SALES MEMO')
          .trim()
          .slice(0, 80),
        memoFooterText: (settings.memoFooterText || 'Thank you for your business!')
          .trim()
          .slice(0, 250),
        paymentBkashNagad: (settings.paymentBkashNagad || '').trim().slice(0, 120),
        signLeftLabel: (settings.signLeftLabel || 'Customer / Receiver Signature')
          .trim()
          .slice(0, 60),
        signRightLabel: (settings.signRightLabel || 'Authorized Signature')
          .trim()
          .slice(0, 60),
        vatEnabled: Boolean(settings.vatEnabled),
        vatPercent: Math.min(50, Math.max(0, Number(settings.vatPercent) || 0)),
        vatLabel: (settings.vatLabel || 'VAT').trim().slice(0, 40),
        subDealerDiscountPct: Math.min(
          50,
          Math.max(-50, Number(settings.subDealerDiscountPct) || 0)
        ),
        technicianDiscountPct: Math.min(
          50,
          Math.max(-50, Number(settings.technicianDiscountPct) || 0)
        ),
        loyaltyEnabled: Boolean(settings.loyaltyEnabled),
        loyaltySpendPerPoint: Math.min(
          100000,
          Math.max(1, Number(settings.loyaltySpendPerPoint) || 100)
        ),
        loyaltyPointValueBdt: Math.min(
          10000,
          Math.max(0, Number(settings.loyaltyPointValueBdt) || 1)
        ),
        ...(typeof settings.installmentEnabled === 'boolean'
          ? { installmentEnabled: settings.installmentEnabled }
          : {}),
        ...(settings.countryCode ? { countryCode: settings.countryCode } : {}),
        ...(settings.currencyCode ? { currencyCode: settings.currencyCode.slice(0, 8) } : {}),
        ...(settings.currencySymbol ? { currencySymbol: settings.currencySymbol.slice(0, 8) } : {}),
        ...(typeof settings.phoneDialCode === 'string'
          ? { phoneDialCode: settings.phoneDialCode.slice(0, 8) }
          : {}),
        ...(settings.defaultImportCountry
          ? { defaultImportCountry: settings.defaultImportCountry }
          : {}),
        ...(settings.defaultImportCurrency
          ? { defaultImportCurrency: settings.defaultImportCurrency.slice(0, 8) }
          : {}),
        ...(typeof settings.defaultImportRate === 'number' && settings.defaultImportRate > 0
          ? { defaultImportRate: Math.min(10000, settings.defaultImportRate) }
          : {}),
        ...(typeof settings.minMarginPercent === 'number'
          ? { minMarginPercent: Math.min(90, Math.max(0, settings.minMarginPercent)) }
          : {}),
        ...(typeof settings.blockBelowCostSale === 'boolean'
          ? { blockBelowCostSale: settings.blockBelowCostSale }
          : {}),
        ...(typeof settings.requireAdminPinForLowMargin === 'boolean'
          ? { requireAdminPinForLowMargin: settings.requireAdminPinForLowMargin }
          : {}),
        ...(typeof settings.adminOverridePinHash === 'string'
          ? { adminOverridePinHash: settings.adminOverridePinHash.slice(0, 128) }
          : {}),
        updatedBy: settings.updatedBy,
        updatedAt: serverTimestamp(),
      },
      { merge: true }
    );
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, `settings/${orgId}`);
  }
}

export async function saveMarginGuardSettings(
  orgId: string,
  patch: {
    minMarginPercent: number;
    blockBelowCostSale: boolean;
    requireAdminPinForLowMargin: boolean;
    adminOverridePinHash?: string;
    updatedBy: string;
  }
): Promise<void> {
  const payload: Record<string, unknown> = {
    orgId,
    minMarginPercent: Math.min(90, Math.max(0, Number(patch.minMarginPercent) || 0)),
    blockBelowCostSale: Boolean(patch.blockBelowCostSale),
    requireAdminPinForLowMargin: Boolean(patch.requireAdminPinForLowMargin),
    updatedBy: patch.updatedBy,
    updatedAt: serverTimestamp(),
  };
  if (typeof patch.adminOverridePinHash === 'string') {
    payload.adminOverridePinHash = patch.adminOverridePinHash.slice(0, 128);
  }
  try {
    await setDoc(doc(db, 'settings', orgId), payload, { merge: true });
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, `settings/${orgId}`);
  }
}

// ------------------------------------------------------------------
// Tenant-Scoped List Fetchers
// ------------------------------------------------------------------
export async function fetchProducts(orgId: string, maxRows = 400): Promise<Product[]> {
  try {
    const q = query(collection(db, 'products'), where('orgId', '==', orgId), limit(maxRows));
    const snap = await getDocsOfflineFirst(q);
    return snap.docs
      .map((d) => ({ id: d.id, ...d.data() } as Product))
      .sort((a, b) => tsMillis(b.updatedAt) - tsMillis(a.updatedAt));
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, 'products');
  }
}

export async function fetchDealers(orgId: string, maxRows = 300): Promise<Dealer[]> {
  try {
    const q = query(collection(db, 'dealers'), where('orgId', '==', orgId), limit(maxRows));
    const snap = await getDocsOfflineFirst(q);
    return snap.docs
      .map((d) => ({ id: d.id, ...d.data() } as Dealer))
      .sort((a, b) => a.name.localeCompare(b.name));
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, 'dealers');
  }
}

export async function fetchSales(
  orgId: string,
  maxRows = 250,
  extraConstraints: QueryConstraint[] = []
): Promise<SaleMemo[]> {
  try {
    const q = query(
      collection(db, 'sales'),
      where('orgId', '==', orgId),
      ...extraConstraints,
      limit(maxRows)
    );
    const snap = await getDocsOfflineFirst(q);
    return snap.docs
      .map((d) => ({ id: d.id, ...d.data() } as SaleMemo))
      .sort((a, b) => tsMillis(b.createdAt) - tsMillis(a.createdAt));
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, 'sales');
  }
}

export async function fetchShipments(orgId: string, maxRows = 120): Promise<ChinaShipment[]> {
  try {
    const q = query(collection(db, 'shipments'), where('orgId', '==', orgId), limit(maxRows));
    const snap = await getDocsOfflineFirst(q);
    return snap.docs
      .map((d) => ({ id: d.id, ...d.data() } as ChinaShipment))
      .sort((a, b) => tsMillis(b.createdAt) - tsMillis(a.createdAt));
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, 'shipments');
  }
}

export async function fetchRmaClaims(orgId: string, maxRows = 150): Promise<RmaClaim[]> {
  try {
    const q = query(collection(db, 'rma_claims'), where('orgId', '==', orgId), limit(maxRows));
    const snap = await getDocsOfflineFirst(q);
    return snap.docs
      .map((d) => ({ id: d.id, ...d.data() } as RmaClaim))
      .sort((a, b) => tsMillis(b.createdAt) - tsMillis(a.createdAt));
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, 'rma_claims');
  }
}

export async function fetchLedgerEntries(orgId: string, maxRows = 250): Promise<LedgerTransaction[]> {
  try {
    const q = query(
      collection(db, 'ledger_entries'),
      where('orgId', '==', orgId),
      limit(maxRows)
    );
    const snap = await getDocsOfflineFirst(q);
    return snap.docs
      .map((d) => ({ id: d.id, ...d.data() } as LedgerTransaction))
      .sort((a, b) => tsMillis(b.createdAt) - tsMillis(a.createdAt));
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, 'ledger_entries');
  }
}

export async function fetchSuppliers(orgId: string, maxRows = 200): Promise<Supplier[]> {
  try {
    const q = query(collection(db, 'suppliers'), where('orgId', '==', orgId), limit(maxRows));
    const snap = await getDocsOfflineFirst(q);
    return snap.docs
      .map((d) => ({ id: d.id, ...d.data() } as Supplier))
      .sort((a, b) => a.shopName.localeCompare(b.shopName));
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, 'suppliers');
  }
}

export async function fetchLocalPurchases(orgId: string, maxRows = 200): Promise<LocalPurchase[]> {
  try {
    const q = query(collection(db, 'purchases'), where('orgId', '==', orgId), limit(maxRows));
    const snap = await getDocsOfflineFirst(q);
    return snap.docs
      .map((d) => ({ id: d.id, ...d.data() } as LocalPurchase))
      .sort((a, b) => tsMillis(b.createdAt) - tsMillis(a.createdAt));
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, 'purchases');
  }
}

export async function fetchPayrolls(orgId: string, maxRows = 200): Promise<StaffPayroll[]> {
  try {
    const q = query(collection(db, 'payrolls'), where('orgId', '==', orgId), limit(maxRows));
    const snap = await getDocsOfflineFirst(q);
    return snap.docs
      .map((d) => ({ id: d.id, ...d.data() } as StaffPayroll))
      .sort((a, b) => tsMillis(b.createdAt) - tsMillis(a.createdAt));
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, 'payrolls');
  }
}

export async function fetchAuditLogs(orgId: string, maxRows = 120): Promise<AuditLog[]> {
  try {
    const q = query(collection(db, 'audit_logs'), where('orgId', '==', orgId), limit(maxRows));
    const snap = await getDocsOfflineFirst(q);
    return snap.docs
      .map((d) => ({ id: d.id, ...d.data() } as AuditLog))
      .sort((a, b) => tsMillis(b.createdAt) - tsMillis(a.createdAt));
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, 'audit_logs');
  }
}

export async function fetchCashClosings(orgId: string, maxRows = 120): Promise<CashClosing[]> {
  try {
    const q = query(collection(db, 'cash_closings'), where('orgId', '==', orgId), limit(maxRows));
    const snap = await getDocsOfflineFirst(q);
    return snap.docs
      .map((d) => ({ id: d.id, ...d.data() } as CashClosing))
      .sort((a, b) => tsMillis(b.createdAt) - tsMillis(a.createdAt));
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, 'cash_closings');
  }
}

export async function fetchBranches(orgId: string, maxRows = 30): Promise<Branch[]> {
  try {
    const q = query(collection(db, 'branches'), where('orgId', '==', orgId), limit(maxRows));
    const snap = await getDocsOfflineFirst(q);
    return snap.docs
      .map((d) => ({ id: d.id, ...d.data() } as Branch))
      .sort((a, b) => Number(b.isDefault) - Number(a.isDefault) || a.name.localeCompare(b.name));
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, 'branches');
  }
}

export async function fetchStockTransfers(
  orgId: string,
  maxRows = 150
): Promise<StockTransfer[]> {
  try {
    const q = query(collection(db, 'stock_transfers'), where('orgId', '==', orgId), limit(maxRows));
    const snap = await getDocs(q);
    return snap.docs
      .map((d) => ({ id: d.id, ...d.data() } as StockTransfer))
      .sort((a, b) => tsMillis(b.createdAt) - tsMillis(a.createdAt));
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, 'stock_transfers');
  }
}

export async function fetchPurchaseReturns(
  orgId: string,
  maxRows = 150
): Promise<PurchaseReturn[]> {
  try {
    const q = query(collection(db, 'purchase_returns'), where('orgId', '==', orgId), limit(maxRows));
    const snap = await getDocs(q);
    return snap.docs
      .map((d) => ({ id: d.id, ...d.data() } as PurchaseReturn))
      .sort((a, b) => tsMillis(b.createdAt) - tsMillis(a.createdAt));
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, 'purchase_returns');
  }
}

export async function fetchStockAdjustments(
  orgId: string,
  maxRows = 200
): Promise<StockAdjustment[]> {
  try {
    const q = query(collection(db, 'stock_adjustments'), where('orgId', '==', orgId), limit(maxRows));
    const snap = await getDocs(q);
    return snap.docs
      .map((d) => ({ id: d.id, ...d.data() } as StockAdjustment))
      .sort((a, b) => tsMillis(b.createdAt) - tsMillis(a.createdAt));
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, 'stock_adjustments');
  }
}

export async function fetchStockMovements(
  orgId: string,
  maxRows = 350
): Promise<StockMovement[]> {
  try {
    const q = query(collection(db, 'stock_movements'), where('orgId', '==', orgId), limit(maxRows));
    const snap = await getDocs(q);
    return snap.docs
      .map((d) => ({ id: d.id, ...d.data() } as StockMovement))
      .sort((a, b) => tsMillis(b.createdAt) - tsMillis(a.createdAt));
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, 'stock_movements');
  }
}

export async function fetchPurchaseOrders(
  orgId: string,
  maxRows = 150
): Promise<PurchaseOrder[]> {
  try {
    const q = query(collection(db, 'purchase_orders'), where('orgId', '==', orgId), limit(maxRows));
    const snap = await getDocs(q);
    return snap.docs
      .map((d) => ({ id: d.id, ...d.data() } as PurchaseOrder))
      .sort((a, b) => tsMillis(b.createdAt) - tsMillis(a.createdAt));
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, 'purchase_orders');
  }
}

export async function fetchProductBundles(
  orgId: string,
  maxRows = 100
): Promise<ProductBundle[]> {
  try {
    const q = query(collection(db, 'product_bundles'), where('orgId', '==', orgId), limit(maxRows));
    const snap = await getDocs(q);
    return snap.docs
      .map((d) => ({ id: d.id, ...d.data() } as ProductBundle))
      .sort((a, b) => a.name.localeCompare(b.name));
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, 'product_bundles');
  }
}

function appendStockMovementToBatch(
  batch: ReturnType<typeof writeBatch>,
  params: {
    orgId: string;
    productId: string;
    sku: string;
    modelName: string;
    movementType: StockMovementType;
    qtyDelta: number;
    balanceAfter: number;
    referenceNo?: string;
    note?: string;
    actorName?: string;
    createdBy: string;
  }
): void {
  const movId = makeId('mov');
  batch.set(doc(db, 'stock_movements', movId), {
    orgId: params.orgId,
    productId: params.productId,
    sku: (params.sku || 'SKU').trim().slice(0, 64),
    modelName: (params.modelName || 'Product').trim().slice(0, 140),
    movementType: params.movementType,
    qtyDelta: Math.round(params.qtyDelta),
    balanceAfter: Math.max(0, Math.round(params.balanceAfter)),
    referenceNo: (params.referenceNo || '').trim().slice(0, 60),
    note: (params.note || '').trim().slice(0, 240),
    actorName: (params.actorName || '').trim().slice(0, 120),
    createdBy: params.createdBy,
    createdAt: serverTimestamp(),
  });
}

function appendAuditToBatch(
  batch: ReturnType<typeof writeBatch>,
  params: {
    orgId: string;
    actorUid: string;
    actorName: string;
    action: string;
    targetName: string;
    details: string;
  }
): void {
  const auditId = makeId('aud');
  batch.set(doc(db, 'audit_logs', auditId), {
    orgId: params.orgId,
    actorUid: params.actorUid,
    actorName: (params.actorName || 'Store User').trim().slice(0, 120) || 'Store User',
    action: params.action.trim().slice(0, 60),
    targetName: params.targetName.trim().slice(0, 160) || 'Record',
    details: params.details.trim().slice(0, 300),
    createdAt: serverTimestamp(),
  });
}

async function writeAuditLogBestEffort(params: {
  orgId: string;
  actorUid: string;
  actorName: string;
  action: string;
  targetName: string;
  details: string;
}): Promise<void> {
  try {
    const auditId = makeId('aud');
    await setDoc(doc(db, 'audit_logs', auditId), {
      orgId: params.orgId,
      actorUid: params.actorUid,
      actorName: (params.actorName || 'Store User').trim().slice(0, 120) || 'Store User',
      action: params.action.trim().slice(0, 60),
      targetName: params.targetName.trim().slice(0, 160) || 'Record',
      details: params.details.trim().slice(0, 300),
      createdAt: serverTimestamp(),
    });
  } catch {
    // Non-blocking audit write
  }
}

// ------------------------------------------------------------------
// Product CRUD
// ------------------------------------------------------------------
// Keeps branchStocks[defaultBranchId] aligned with stockQty changes once a product is split across branches
function buildBranchDeltaUpdate(
  prod: Product | undefined,
  delta: number,
  defaultBranchId?: string
): Record<string, number> | undefined {
  if (!prod || !prod.branchStocks || Object.keys(prod.branchStocks).length === 0 || delta === 0) {
    return undefined;
  }
  const targetBranch = defaultBranchId || Object.keys(prod.branchStocks)[0];
  if (!targetBranch) return undefined;
  const next: Record<string, number> = { ...prod.branchStocks };
  next[targetBranch] = Math.max(0, Math.round((next[targetBranch] || 0) + delta));
  return next;
}

export async function saveProduct(
  orgId: string,
  input: Omit<Product, 'id' | 'orgId' | 'createdAt' | 'updatedAt'>,
  existingId?: string,
  existingProduct?: Product,
  defaultBranchId?: string
): Promise<string> {
  const id = existingId || makeId('prod');
  const nextStockQty = Math.max(0, Math.round(Number(input.stockQty) || 0));
  const syncedBranchStocks =
    existingId && existingProduct
      ? buildBranchDeltaUpdate(
          existingProduct,
          nextStockQty - Math.max(0, Math.round(existingProduct.stockQty || 0)),
          defaultBranchId
        )
      : undefined;
  const payload = {
    orgId,
    sku: input.sku.trim().slice(0, 64),
    barcode: input.barcode.trim().slice(0, 64),
    brand: input.brand.trim().slice(0, 60),
    modelName: input.modelName.trim().slice(0, 140),
    partType: (input.partType || 'General').trim().slice(0, 60) || 'General',
    qualityGrade: (input.qualityGrade || 'Standard').trim().slice(0, 60) || 'Standard',
    colorVariant: (input.colorVariant || 'Black').slice(0, 60),
    rackLocation: (input.rackLocation || '').slice(0, 40),
    chinaPriceRmb: Number(input.chinaPriceRmb) || 0,
    landedCostBdt: Number(input.landedCostBdt) || 0,
    wholesalePrice: Number(input.wholesalePrice) || 0,
    dealerMinPrice: Number(input.dealerMinPrice ?? input.wholesalePrice) || 0,
    retailPrice: Number(input.retailPrice) || 0,
    stockQty: nextStockQty,
    ...(syncedBranchStocks ? { branchStocks: syncedBranchStocks } : {}),
    damagedQty: Math.max(0, Math.round(Number(input.damagedQty) || 0)),
    reorderLevel: Math.max(0, Math.round(Number(input.reorderLevel) || 0)),
    warrantyDays: Math.min(365, Math.max(0, Math.round(Number(input.warrantyDays) || 0))),
    batchNo: (input.batchNo || '').trim().slice(0, 60),
    expiryDate: (input.expiryDate || '').trim().slice(0, 20),
    trackSerial: Boolean(input.trackSerial),
    supplierName: (input.supplierName || '').slice(0, 100),
    baseUnit: (input.baseUnit || 'pcs').trim().slice(0, 24) || 'pcs',
    purchaseUnit: (input.purchaseUnit || '').trim().slice(0, 24),
    unitConversionFactor: Math.min(
      100000,
      Math.max(1, Number(input.unitConversionFactor) || 1)
    ),
    ...(Array.isArray(input.batches)
      ? {
          batches: input.batches.slice(0, 25).map((b) => ({
            id: (b.id || makeId('bat')).slice(0, 64),
            batchNo: (b.batchNo || '').trim().slice(0, 60),
            expiryDate: (b.expiryDate || '').trim().slice(0, 20),
            qty: Math.max(0, Math.round(Number(b.qty) || 0)),
            unitCostBdt: Math.max(0, Number(b.unitCostBdt) || 0),
            receivedAt: (b.receivedAt || '').trim().slice(0, 20),
          })),
        }
      : {}),
    ...(Array.isArray(input.availableSerials)
      ? {
          availableSerials: Array.from(
            new Set(
              input.availableSerials
                .map((s) => String(s).trim().slice(0, 80))
                .filter(Boolean)
            )
          ).slice(0, 150),
        }
      : {}),
    createdBy: input.createdBy,
  };

  try {
    if (existingId) {
      await updateDoc(doc(db, 'products', existingId), {
        ...payload,
        updatedAt: serverTimestamp(),
      });
      await writeAuditLogBestEffort({
        orgId,
        actorUid: input.createdBy,
        actorName: 'Admin',
        action: 'PRODUCT_UPDATED',
        targetName: `${payload.brand} ${payload.modelName}`,
        details: `SKU ${payload.sku} · Stock ${payload.stockQty} · W:${getActiveCurrencySymbol()}${payload.wholesalePrice}`,
      });
    } else {
      await setDoc(doc(db, 'products', id), {
        ...payload,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
      await writeAuditLogBestEffort({
        orgId,
        actorUid: input.createdBy,
        actorName: 'Admin',
        action: 'PRODUCT_CREATED',
        targetName: `${payload.brand} ${payload.modelName}`,
        details: `SKU ${payload.sku} · Opening Stock ${payload.stockQty}`,
      });
    }
    return id;
  } catch (err) {
    handleFirestoreError(err, existingId ? OperationType.UPDATE : OperationType.CREATE, `products/${id}`);
  }
}

export async function quickAdjustProductStock(
  product: Product,
  stockDelta: number,
  damagedDelta = 0,
  defaultBranchId?: string
): Promise<void> {
  const nextStock = Math.max(0, Math.round((product.stockQty || 0) + stockDelta));
  const actualDelta = nextStock - Math.max(0, Math.round(product.stockQty || 0));
  const syncedBranchStocks = buildBranchDeltaUpdate(product, actualDelta, defaultBranchId);
  const nextDamaged = Math.max(0, Math.round((product.damagedQty || 0) + damagedDelta));
  try {
    await updateDoc(doc(db, 'products', product.id), {
      stockQty: nextStock,
      ...(syncedBranchStocks ? { branchStocks: syncedBranchStocks } : {}),
      damagedQty: nextDamaged,
      updatedAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, `products/${product.id}`);
  }
}

export async function deleteProductById(productId: string): Promise<void> {
  try {
    await deleteDoc(doc(db, 'products', productId));
    removeDocByIdFromDeltaCache('products', productId);
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, `products/${productId}`);
  }
}

export async function saveProductsBulk(
  orgId: string,
  uid: string,
  items: Omit<Product, 'id' | 'orgId' | 'createdAt' | 'updatedAt'>[]
): Promise<number> {
  if (items.length === 0) return 0;
  let savedCount = 0;
  const chunkSize = 400;

  try {
    for (let i = 0; i < items.length; i += chunkSize) {
      const chunk = items.slice(i, i + chunkSize);
      const batch = writeBatch(db);
      for (const input of chunk) {
        const id = makeId('prod');
        const cleanSku = input.sku.trim().slice(0, 64) || `SKU-${Math.floor(1000 + Math.random() * 8999)}`;
        const cleanBarcode = (input.barcode || cleanSku).trim().slice(0, 64);
        batch.set(doc(db, 'products', id), {
          orgId,
          sku: cleanSku.length >= 2 ? cleanSku : `${cleanSku}01`,
          barcode: cleanBarcode.length >= 2 ? cleanBarcode : `${cleanBarcode}01`,
          brand: (input.brand.trim() || 'Generic').slice(0, 60),
          modelName: input.modelName.trim().slice(0, 140),
          partType: (input.partType || 'General').trim().slice(0, 60) || 'General',
          qualityGrade: (input.qualityGrade || 'Standard').trim().slice(0, 60) || 'Standard',
          colorVariant: (input.colorVariant || 'Black').slice(0, 60),
          rackLocation: (input.rackLocation || '').slice(0, 40),
          chinaPriceRmb: Math.max(0, Number(input.chinaPriceRmb) || 0),
          landedCostBdt: Math.max(0, Number(input.landedCostBdt) || 0),
          wholesalePrice: Math.max(0, Number(input.wholesalePrice) || 0),
          dealerMinPrice: Math.max(0, Number(input.dealerMinPrice ?? input.wholesalePrice) || 0),
          retailPrice: Math.max(0, Number(input.retailPrice) || 0),
          stockQty: Math.max(0, Math.round(Number(input.stockQty) || 0)),
          damagedQty: Math.max(0, Math.round(Number(input.damagedQty) || 0)),
          reorderLevel: Math.max(0, Math.round(Number(input.reorderLevel) || 5)),
          warrantyDays: Math.min(365, Math.max(0, Math.round(Number(input.warrantyDays) || 7))),
          batchNo: (input.batchNo || '').trim().slice(0, 60),
          expiryDate: (input.expiryDate || '').trim().slice(0, 20),
          trackSerial: Boolean(input.trackSerial),
          baseUnit: (input.baseUnit || 'pcs').trim().slice(0, 24) || 'pcs',
          purchaseUnit: (input.purchaseUnit || '').trim().slice(0, 24),
          unitConversionFactor: Math.min(100000, Math.max(1, Number(input.unitConversionFactor) || 1)),
          supplierName: (input.supplierName || '').slice(0, 100),
          ...(input.branchStocks && Object.keys(input.branchStocks).length > 0
            ? { branchStocks: input.branchStocks }
            : {}),
          createdBy: uid,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
        savedCount += 1;
      }
      await batch.commit();
    }
    return savedCount;
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, 'products_bulk');
  }
}

// ------------------------------------------------------------------
// Dealer CRUD
// ------------------------------------------------------------------
export async function saveDealer(
  orgId: string,
  input: Omit<Dealer, 'id' | 'orgId' | 'createdAt' | 'updatedAt'>,
  existingId?: string
): Promise<string> {
  const id = existingId || makeId('dlr');
  const payload: Record<string, unknown> = {
    orgId,
    name: input.name.trim().slice(0, 120),
    shopName: input.shopName.trim().slice(0, 140),
    phone: input.phone.trim().slice(0, 30),
    district: input.district.trim().slice(0, 60),
    address: (input.address || '').slice(0, 250),
    preferredCourier: (input.preferredCourier || 'Sundarban Courier').slice(0, 80),
    tier: input.tier,
    creditLimit: Math.max(0, Number(input.creditLimit) || 0),
    currentDue: Number(input.currentDue) || 0,
    totalPurchased: Math.max(0, Number(input.totalPurchased) || 0),
    dueDate: (input.dueDate || '').trim().slice(0, 20),
    createdBy: input.createdBy,
  };

  try {
    if (existingId) {
      await updateDoc(doc(db, 'dealers', existingId), {
        ...payload,
        updatedAt: serverTimestamp(),
      });
    } else {
      await setDoc(doc(db, 'dealers', id), {
        ...payload,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    }
    return id;
  } catch (err) {
    handleFirestoreError(err, existingId ? OperationType.UPDATE : OperationType.CREATE, `dealers/${id}`);
  }
}

export async function markDealerReminded(dealerId: string): Promise<void> {
  try {
    await updateDoc(doc(db, 'dealers', dealerId), {
      lastRemindedAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, `dealers/${dealerId}`);
  }
}

// ------------------------------------------------------------------
// Atomic Sale / Memo Checkout
// ------------------------------------------------------------------
export async function commitSaleMemo(
  orgId: string,
  memoInput: Omit<SaleMemo, 'id' | 'orgId' | 'createdAt' | 'updatedAt'>,
  nextMemoSeq: number,
  currentProducts: Product[] = [],
  defaultBranchId?: string
): Promise<string> {
  const saleId = makeId('memo');
  const prodMap = new Map(currentProducts.map((p) => [p.id, p]));
  try {
    const batch = writeBatch(db);
    const vatAmount = Math.max(0, Number(memoInput.vatAmount) || 0);
    const loyaltyDiscountAmount = Math.max(0, Number(memoInput.loyaltyDiscountAmount) || 0);
    const loyaltyEarned = Math.max(0, Math.round(Number(memoInput.loyaltyPointsEarned) || 0));
    const loyaltyRedeemed = Math.max(0, Math.round(Number(memoInput.loyaltyPointsRedeemed) || 0));
    const cleanBranchId = (memoInput.branchId || '').trim().slice(0, 128);
    const cleanBranchName = (memoInput.branchName || '').trim().slice(0, 100);

    const rawSubtotal = Math.max(0, Number(memoInput.subtotal) || 0);
    const cleanDiscount = Math.min(rawSubtotal, Math.max(0, Number(memoInput.discount) || 0));
    const cleanPrevDue = Number(memoInput.previousDue) || 0;
    const cleanPaid = Math.max(0, Number(memoInput.paidAmount) || 0);
    const cleanGrand = Number(memoInput.grandTotal) || 0;
    const cleanDue = Math.max(0, Number(memoInput.dueAmount) || 0);

    batch.set(doc(db, 'sales', saleId), {
      orgId,
      memoNo: memoInput.memoNo.slice(0, 40),
      saleType: memoInput.saleType,
      ...(cleanBranchId ? { branchId: cleanBranchId } : {}),
      ...(cleanBranchName ? { branchName: cleanBranchName } : {}),
      customerId: (memoInput.customerId || '').slice(0, 128),
      customerName: memoInput.customerName.slice(0, 120),
      customerShop: (memoInput.customerShop || '').slice(0, 140),
      customerPhone: (memoInput.customerPhone || '').slice(0, 30),
      district: (memoInput.district || '').slice(0, 60),
      courierName: (memoInput.courierName || '').slice(0, 80),
      courierSlipNo: (memoInput.courierSlipNo || '').slice(0, 80),
      cartonCount: Math.max(0, Math.round(Number(memoInput.cartonCount) || 0)),
      courierConditionAmount: Math.max(0, Number(memoInput.courierConditionAmount) || 0),
      items: memoInput.items.slice(0, 100),
      subtotal: rawSubtotal,
      discount: cleanDiscount,
      vatPercent: Math.max(0, Number(memoInput.vatPercent) || 0),
      vatAmount,
      loyaltyPointsEarned: loyaltyEarned,
      loyaltyPointsRedeemed: loyaltyRedeemed,
      loyaltyDiscountAmount,
      courierCharge: Math.max(0, Number(memoInput.courierCharge) || 0),
      previousDue: cleanPrevDue,
      grandTotal: cleanGrand,
      paidAmount: cleanPaid,
      dueAmount: cleanDue,
      totalLandedCost: Math.max(0, Number(memoInput.totalLandedCost) || 0),
      paymentMethod: memoInput.paymentMethod,
      paymentStatus: memoInput.paymentStatus,
      ...(memoInput.installmentPlan && memoInput.installmentPlan.rows.length > 0
        ? { installmentPlan: sanitizeInstallmentPlan(memoInput.installmentPlan) }
        : {}),
      notes: (memoInput.notes || '').slice(0, 300),
      createdBy: memoInput.createdBy,
      createdByName: (memoInput.createdByName || '').slice(0, 120),
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });

    // Aggregate per-product stock, batch & serial deductions so repeated SKU rows commit cleanly
    const prodAgg = new Map<
      string,
      { qty: number; sku: string; modelName: string; isBundle: boolean; batchId?: string; serials: string[] }
    >();
    for (const item of memoInput.items) {
      if (!item.productId) continue;
      const qty = Math.abs(Math.round(item.qty));
      const existingAgg = prodAgg.get(item.productId) || {
        qty: 0,
        sku: item.sku,
        modelName: item.modelName,
        isBundle: Boolean(item.bundleName),
        batchId: item.batchId,
        serials: [],
      };
      existingAgg.qty += qty;
      if (item.batchId && !existingAgg.batchId) existingAgg.batchId = item.batchId;
      if (item.serialNo) {
        item.serialNo
          .split(',')
          .map((s) => s.trim())
          .filter(Boolean)
          .forEach((s) => existingAgg.serials.push(s));
      }
      prodAgg.set(item.productId, existingAgg);
    }

    for (const [productId, agg] of prodAgg.entries()) {
      const prod = prodMap.get(productId);
      const updatePayload: Record<string, unknown> = {
        stockQty: increment(-agg.qty),
        updatedAt: serverTimestamp(),
      };

      // Branch-level stock validation & deduction when selling from a specific branch
      if (cleanBranchId && prod) {
        const hasBranchMap = Boolean(prod.branchStocks && Object.keys(prod.branchStocks).length > 0);
        const nextBranchStocks: Record<string, number> = { ...(prod.branchStocks || {}) };
        if (!hasBranchMap) {
          if (defaultBranchId && cleanBranchId !== defaultBranchId) {
            throw new Error(
              `Insufficient stock in ${cleanBranchName || 'selected branch'} for ${agg.modelName}. Transfer stock first.`
            );
          }
          const initBranch = defaultBranchId || cleanBranchId;
          nextBranchStocks[initBranch] = Math.max(0, prod.stockQty || 0);
        }
        const currentBranchQty = Math.max(0, nextBranchStocks[cleanBranchId] || 0);
        if (currentBranchQty < agg.qty) {
          throw new Error(
            `Insufficient stock in ${cleanBranchName || 'selected branch'} for ${agg.modelName} (available: ${currentBranchQty}).`
          );
        }
        nextBranchStocks[cleanBranchId] = currentBranchQty - agg.qty;
        updatePayload.branchStocks = nextBranchStocks;
      }

      // FEFO / selected batch deduction when product tracks multi-batch stock
      if (prod?.batches && prod.batches.length > 0) {
        let remaining = agg.qty;
        const nextBatches: ProductBatch[] = prod.batches.map((b) => ({ ...b }));
        if (agg.batchId) {
          const target = nextBatches.find((b) => b.id === agg.batchId);
          if (target && target.qty > 0) {
            const take = Math.min(target.qty, remaining);
            target.qty -= take;
            remaining -= take;
          }
        }
        if (remaining > 0) {
          const ordered = [...nextBatches].sort((a, b) =>
            (a.expiryDate || '9999-12-31').localeCompare(b.expiryDate || '9999-12-31')
          );
          for (const b of ordered) {
            if (remaining <= 0) break;
            if (b.qty <= 0) continue;
            const take = Math.min(b.qty, remaining);
            b.qty -= take;
            remaining -= take;
          }
        }
        updatePayload.batches = nextBatches.slice(0, 25);
      }

      // Remove sold IMEI/serial(s) from availableSerials pool
      if (prod?.availableSerials && prod.availableSerials.length > 0 && agg.serials.length > 0) {
        const soldSet = new Set(agg.serials.map((s) => s.toLowerCase()));
        updatePayload.availableSerials = prod.availableSerials
          .filter((s) => !soldSet.has(s.toLowerCase()))
          .slice(0, 150);
      }

      batch.update(doc(db, 'products', productId), updatePayload);

      const estBalance = Math.max(0, (prod?.stockQty ?? agg.qty) - agg.qty);
      appendStockMovementToBatch(batch, {
        orgId,
        productId,
        sku: agg.sku,
        modelName: agg.modelName,
        movementType: agg.isBundle ? 'bundle_sale' : 'sale',
        qtyDelta: -agg.qty,
        balanceAfter: estBalance,
        referenceNo: memoInput.memoNo,
        note: `${memoInput.customerShop || memoInput.customerName} (${memoInput.saleType}${
          cleanBranchName ? ` · ${cleanBranchName}` : ''
        })`.slice(0, 240),
        actorName: memoInput.createdByName || 'Store Staff',
        createdBy: memoInput.createdBy,
      });
    }

    if (memoInput.customerId) {
      const installmentCharge = Math.max(
        0,
        Number(memoInput.installmentPlan?.serviceChargeAmount) || 0
      );
      const currentBillNet = Math.max(
        0,
        rawSubtotal -
          cleanDiscount -
          loyaltyDiscountAmount +
          vatAmount +
          Math.max(0, Number(memoInput.courierCharge) || 0) +
          installmentCharge
      );
      const netPtsDelta = loyaltyEarned - loyaltyRedeemed;
      // Atomic delta avoids overwriting concurrent dealer payments made on another device
      const dueDelta = Number((cleanDue - cleanPrevDue).toFixed(2));
      batch.update(doc(db, 'dealers', memoInput.customerId), {
        ...(dueDelta !== 0 ? { currentDue: increment(dueDelta) } : {}),
        totalPurchased: increment(currentBillNet),
        ...(netPtsDelta !== 0 ? { loyaltyPoints: increment(netPtsDelta) } : {}),
        updatedAt: serverTimestamp(),
      });
    }

    batch.update(doc(db, 'settings', orgId), {
      nextMemoSeq,
      updatedBy: memoInput.createdBy,
      updatedAt: serverTimestamp(),
    });

    appendAuditToBatch(batch, {
      orgId,
      actorUid: memoInput.createdBy,
      actorName: memoInput.createdByName || 'Store Staff',
      action: 'SALE_MEMO_CREATED',
      targetName: `${memoInput.memoNo} (${memoInput.customerShop || memoInput.customerName})`,
      details: `${memoInput.saleType.toUpperCase()} · Bill ${getActiveCurrencySymbol()}${Math.round(memoInput.grandTotal)} · Paid ${getActiveCurrencySymbol()}${Math.round(memoInput.paidAmount)} (${memoInput.paymentMethod})`,
    });

    await commitBatchOfflineSafe(batch, {
      kind: 'sale',
      label: `Memo ${memoInput.memoNo}`,
    });
    return saleId;
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, `sales/${saleId}`);
  }
}

export async function updateSaleDispatchOrPayment(
  sale: SaleMemo,
  updates: { paidDelta?: number; courierName?: string; courierSlipNo?: string }
): Promise<void> {
  try {
    const paidDelta = Math.max(0, Number(updates.paidDelta) || 0);
    const newPaid = sale.paidAmount + paidDelta;
    const newDue = Math.max(0, sale.grandTotal - newPaid);
    const newStatus: SaleMemo['paymentStatus'] =
      newDue <= 0 ? 'paid' : newPaid > 0 ? 'partial' : 'due';

    const batch = writeBatch(db);
    batch.update(doc(db, 'sales', sale.id), {
      paidAmount: newPaid,
      dueAmount: newDue,
      paymentStatus: newStatus,
      courierName: (updates.courierName ?? sale.courierName ?? '').slice(0, 80),
      courierSlipNo: (updates.courierSlipNo ?? sale.courierSlipNo ?? '').slice(0, 80),
      updatedAt: serverTimestamp(),
    });

    if (sale.customerId && paidDelta > 0) {
      batch.update(doc(db, 'dealers', sale.customerId), {
        currentDue: increment(-paidDelta),
        updatedAt: serverTimestamp(),
      });
    }

    await commitBatchOfflineSafe(batch, {
      kind: 'payment',
      label: `Sale ${sale.memoNo}`,
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, `sales/${sale.id}`);
  }
}

export async function collectInstallmentPayment(
  orgId: string,
  params: {
    sale: SaleMemo;
    rowNo: number;
    amount: number;
    lateFeeAmount?: number;
    paymentMethod: LedgerPaymentMethod;
    referenceNo?: string;
    note?: string;
    actorUid: string;
    actorName?: string;
  }
): Promise<void> {
  const { sale, rowNo, paymentMethod, referenceNo, note, actorUid, actorName } = params;
  const plan = sale.installmentPlan;
  if (!plan || !Array.isArray(plan.rows) || plan.rows.length === 0) {
    throw new Error('No installment plan found on this memo.');
  }
  const collectAmt = Math.max(0, Math.round((Number(params.amount) || 0) * 100) / 100);
  const lateFeeAmt = Math.max(0, Math.round((Number(params.lateFeeAmount) || 0) * 100) / 100);
  if (collectAmt <= 0 && lateFeeAmt <= 0) {
    throw new Error('Collection amount must be greater than zero.');
  }

  const paidDate = getTodayIsoLocal();
  const cleanNote = (note || '').trim().slice(0, 120);
  let remainingToApply = collectAmt;

  // Apply to target row first; carry any overpayment cleanly to subsequent unpaid rows
  const nextRows = plan.rows.map((r) => ({ ...r }));
  const targetIdx = nextRows.findIndex((r) => r.no === rowNo);
  const startIdx = targetIdx >= 0 ? targetIdx : 0;

  if (lateFeeAmt > 0 && nextRows[startIdx]) {
    nextRows[startIdx].lateFeePaid =
      Math.round(((nextRows[startIdx].lateFeePaid || 0) + lateFeeAmt) * 100) / 100;
    nextRows[startIdx].paidDate = paidDate;
    nextRows[startIdx].paymentMethod = paymentMethod;
    if (cleanNote) nextRows[startIdx].note = cleanNote;
  }

  for (let i = startIdx; i < nextRows.length && remainingToApply > 0.009; i++) {
    const row = nextRows[i];
    const rowDue = Math.max(0, Math.round((row.amount - row.paidAmount) * 100) / 100);
    if (rowDue <= 0) continue;
    const applyAmt = Math.min(rowDue, remainingToApply);
    row.paidAmount = Math.round((row.paidAmount + applyAmt) * 100) / 100;
    row.paidDate = paidDate;
    row.paymentMethod = paymentMethod;
    if (cleanNote && i === startIdx) row.note = cleanNote;
    remainingToApply = Math.round((remainingToApply - applyAmt) * 100) / 100;
  }

  const sanitizedPlan = sanitizeInstallmentPlan({ ...plan, rows: nextRows });
  const newPaid = Math.round((sale.paidAmount + collectAmt) * 100) / 100;
  const newDue = Math.max(0, Math.round((sale.grandTotal - newPaid) * 100) / 100);
  const newStatus: SaleMemo['paymentStatus'] =
    newDue <= 0.01 ? 'paid' : newPaid > 0 ? 'partial' : 'due';

  const ledgerId = makeId('led');
  const lateFeeLedgerId = makeId('led');
  try {
    const batch = writeBatch(db);
    batch.update(doc(db, 'sales', sale.id), {
      installmentPlan: sanitizedPlan,
      paidAmount: newPaid,
      dueAmount: newDue,
      paymentStatus: newStatus,
      updatedAt: serverTimestamp(),
    });

    if (sale.customerId && collectAmt > 0) {
      batch.update(doc(db, 'dealers', sale.customerId), {
        currentDue: increment(-collectAmt),
        updatedAt: serverTimestamp(),
      });
    }

    if (collectAmt > 0) {
      batch.set(doc(db, 'ledger', ledgerId), {
        orgId,
        entryType: 'dealer_payment',
        ...(sale.customerId ? { dealerId: sale.customerId } : {}),
        dealerName: (sale.customerShop || sale.customerName).slice(0, 120),
        category: 'Installment / Kisti Collection',
        amount: collectAmt,
        paymentMethod,
        referenceNo: (referenceNo?.trim() || `${sale.memoNo} #${rowNo}`).slice(0, 80),
        notes: (cleanNote || `Installment #${rowNo}/${plan.rows.length} · ${sale.memoNo}`).slice(0, 250),
        createdBy: actorUid,
        createdByName: (actorName || 'Store Staff').slice(0, 120),
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    }

    if (lateFeeAmt > 0) {
      batch.set(doc(db, 'ledger', lateFeeLedgerId), {
        orgId,
        entryType: 'cash_adjustment',
        ...(sale.customerId ? { dealerId: sale.customerId } : {}),
        dealerName: (sale.customerShop || sale.customerName).slice(0, 120),
        category: 'EMI Late Fee',
        amount: lateFeeAmt,
        paymentMethod,
        referenceNo: (referenceNo?.trim() || `${sale.memoNo} #${rowNo} LF`).slice(0, 80),
        notes: `Late fee on installment #${rowNo}/${plan.rows.length} · ${sale.memoNo}`.slice(0, 250),
        createdBy: actorUid,
        createdByName: (actorName || 'Store Staff').slice(0, 120),
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    }

    appendAuditToBatch(batch, {
      orgId,
      actorUid,
      actorName: actorName || 'Store Staff',
      action: 'INSTALLMENT_COLLECTED',
      targetName: `${sale.memoNo} #${rowNo} (${sale.customerShop || sale.customerName})`,
      details: `Collected ${getActiveCurrencySymbol()}${Math.round(collectAmt)}${
        lateFeeAmt > 0 ? ` + Late Fee ${getActiveCurrencySymbol()}${Math.round(lateFeeAmt)}` : ''
      } (${paymentMethod}) · Remaining due ${getActiveCurrencySymbol()}${Math.round(newDue)}`,
    });

    await commitBatchOfflineSafe(batch, {
      kind: 'payment',
      label: `Kisti ${sale.memoNo} #${rowNo}`,
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, `sales/${sale.id}`);
  }
}

export async function settleFullInstallmentPlan(
  orgId: string,
  params: {
    sale: SaleMemo;
    paymentMethod: LedgerPaymentMethod;
    referenceNo?: string;
    note?: string;
    actorUid: string;
    actorName?: string;
  }
): Promise<void> {
  const { sale, paymentMethod, referenceNo, note, actorUid, actorName } = params;
  const plan = sale.installmentPlan;
  if (!plan || !Array.isArray(plan.rows) || plan.rows.length === 0) {
    throw new Error('No installment plan found on this memo.');
  }

  const paidDate = getTodayIsoLocal();
  const cleanNote = (note || 'Early full settlement').trim().slice(0, 120);
  let totalRemaining = 0;

  const nextRows = plan.rows.map((r) => {
    const rowDue = Math.max(0, Math.round((r.amount - r.paidAmount) * 100) / 100);
    if (rowDue <= 0.01) return { ...r };
    totalRemaining = Math.round((totalRemaining + rowDue) * 100) / 100;
    return {
      ...r,
      paidAmount: r.amount,
      paidDate,
      paymentMethod,
      note: cleanNote,
    };
  });

  if (totalRemaining <= 0.01) {
    throw new Error('This installment plan is already fully settled.');
  }

  const sanitizedPlan = sanitizeInstallmentPlan({ ...plan, rows: nextRows });
  const newPaid = Math.round((sale.paidAmount + totalRemaining) * 100) / 100;
  const ledgerId = makeId('led');

  try {
    const batch = writeBatch(db);
    batch.update(doc(db, 'sales', sale.id), {
      installmentPlan: sanitizedPlan,
      paidAmount: newPaid,
      dueAmount: 0,
      paymentStatus: 'paid',
      updatedAt: serverTimestamp(),
    });

    if (sale.customerId) {
      batch.update(doc(db, 'dealers', sale.customerId), {
        currentDue: increment(-totalRemaining),
        updatedAt: serverTimestamp(),
      });
    }

    batch.set(doc(db, 'ledger', ledgerId), {
      orgId,
      entryType: 'dealer_payment',
      ...(sale.customerId ? { dealerId: sale.customerId } : {}),
      dealerName: (sale.customerShop || sale.customerName).slice(0, 120),
      category: 'Installment Full Settlement',
      amount: totalRemaining,
      paymentMethod,
      referenceNo: (referenceNo?.trim() || `${sale.memoNo} FULL`).slice(0, 80),
      notes: (cleanNote || `Early full payoff · ${sale.memoNo}`).slice(0, 250),
      createdBy: actorUid,
      createdByName: (actorName || 'Store Staff').slice(0, 120),
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });

    appendAuditToBatch(batch, {
      orgId,
      actorUid,
      actorName: actorName || 'Store Staff',
      action: 'INSTALLMENT_SETTLED_FULL',
      targetName: `${sale.memoNo} (${sale.customerShop || sale.customerName})`,
      details: `Full payoff ${getActiveCurrencySymbol()}${Math.round(totalRemaining)} (${paymentMethod}) · Plan closed`,
    });

    await commitBatchOfflineSafe(batch, {
      kind: 'payment',
      label: `Settle ${sale.memoNo}`,
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, `sales/${sale.id}`);
  }
}

export async function reverseSaleMemo(sale: SaleMemo, uid: string): Promise<void> {
  if (sale.paymentStatus === 'returned') return;
  try {
    const productIds = Array.from(
      new Set(sale.items.map((it) => it.productId).filter(Boolean))
    );
    const [productSnaps, dealerSnap] = await Promise.all([
      Promise.all(productIds.map((id) => getDoc(doc(db, 'products', id)))),
      sale.customerId ? getDoc(doc(db, 'dealers', sale.customerId)) : Promise.resolve(null),
    ]);

    const existingProductIds = new Set(
      productSnaps.filter((s) => s.exists()).map((s) => s.id)
    );

    const prodDataMap = new Map(
      productSnaps.filter((s) => s.exists()).map((s) => [s.id, s.data() as Product])
    );

    const batch = writeBatch(db);
    const returnNote = `${sale.notes ? `${sale.notes} | ` : ''}RETURNED (${uid.slice(0, 6)})`.slice(0, 300);

    batch.update(doc(db, 'sales', sale.id), {
      paymentStatus: 'returned',
      dueAmount: 0,
      notes: returnNote,
      updatedAt: serverTimestamp(),
    });

    const retAgg = new Map<
      string,
      { qty: number; sku: string; modelName: string; serials: string[] }
    >();
    for (const item of sale.items) {
      if (!item.productId || !existingProductIds.has(item.productId)) continue;
      const retQty = Math.max(0, Math.round(item.qty));
      if (retQty <= 0) continue;
      const prev = retAgg.get(item.productId) || {
        qty: 0,
        sku: item.sku,
        modelName: item.modelName,
        serials: [],
      };
      prev.qty += retQty;
      if (item.serialNo) {
        item.serialNo
          .split(',')
          .map((s) => s.trim())
          .filter(Boolean)
          .forEach((s) => prev.serials.push(s));
      }
      retAgg.set(item.productId, prev);
    }

    for (const [productId, agg] of retAgg.entries()) {
      const prod = prodDataMap.get(productId);
      const updateObj: Record<string, unknown> = {
        stockQty: increment(agg.qty),
        updatedAt: serverTimestamp(),
      };
      if (sale.branchId && prod?.branchStocks && Object.keys(prod.branchStocks).length > 0) {
        const nextBranchStocks: Record<string, number> = { ...prod.branchStocks };
        nextBranchStocks[sale.branchId] = Math.max(0, nextBranchStocks[sale.branchId] || 0) + agg.qty;
        updateObj.branchStocks = nextBranchStocks;
      }
      if (prod?.trackSerial && agg.serials.length > 0) {
        updateObj.availableSerials = Array.from(
          new Set([...(prod.availableSerials || []), ...agg.serials])
        ).slice(0, 150);
      }
      batch.update(doc(db, 'products', productId), updateObj);
      appendStockMovementToBatch(batch, {
        orgId: sale.orgId,
        productId,
        sku: agg.sku,
        modelName: agg.modelName,
        movementType: 'sale_return',
        qtyDelta: agg.qty,
        balanceAfter: Math.max(0, (prod?.stockQty || 0) + agg.qty),
        referenceNo: sale.memoNo,
        note: `Returned memo · ${sale.customerShop || sale.customerName}${
          sale.branchName ? ` · ${sale.branchName}` : ''
        }`.slice(0, 240),
        actorName: 'Admin',
        createdBy: uid,
      });
    }

    if (sale.customerId && dealerSnap && dealerSnap.exists()) {
      const dealer = dealerSnap.data() as Dealer;
      const billNet = Math.max(
        0,
        sale.subtotal -
          sale.discount -
          (sale.loyaltyDiscountAmount || 0) +
          (sale.vatAmount || 0) +
          sale.courierCharge
      );
      const nextPurchased = Math.max(0, (dealer.totalPurchased || 0) - billNet);
      const nextDue = Math.max(0, (dealer.currentDue || 0) - Math.max(0, sale.dueAmount || 0));
      const nextLoyalty = Math.max(
        0,
        (dealer.loyaltyPoints || 0) -
          (sale.loyaltyPointsEarned || 0) +
          (sale.loyaltyPointsRedeemed || 0)
      );
      batch.update(doc(db, 'dealers', sale.customerId), {
        currentDue: nextDue,
        totalPurchased: nextPurchased,
        loyaltyPoints: nextLoyalty,
        updatedAt: serverTimestamp(),
      });
    }

    appendAuditToBatch(batch, {
      orgId: sale.orgId,
      actorUid: uid,
      actorName: 'Admin',
      action: 'SALE_MEMO_RETURNED',
      targetName: `${sale.memoNo} (${sale.customerShop || sale.customerName})`,
      details: `Reversed ${sale.items.length} line items and restored stock`,
    });

    await batch.commit();
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, `sales/${sale.id}`);
  }
}

// ------------------------------------------------------------------
// China Shipments
// ------------------------------------------------------------------
export async function createChinaShipment(
  orgId: string,
  input: Omit<ChinaShipment, 'id' | 'orgId' | 'createdAt' | 'updatedAt'>
): Promise<string> {
  const id = makeId('ship');
  try {
    await setDoc(doc(db, 'shipments', id), {
      orgId,
      shipmentNo: input.shipmentNo.slice(0, 40),
      supplierName: input.supplierName.slice(0, 120),
      supplierCity: (input.supplierCity || 'Shenzhen Huaqiangbei').slice(0, 80),
      shippingMode: input.shippingMode,
      cargoAgent: (input.cargoAgent || '').slice(0, 100),
      originCountry: input.originCountry || 'CN',
      importCurrency: (input.importCurrency || 'CNY').slice(0, 8),
      rmbRate: Number(input.rmbRate) || 17.2,
      weightKg: Number(input.weightKg) || 0,
      freightCostBdt: Number(input.freightCostBdt) || 0,
      customsOtherBdt: Number(input.customsOtherBdt) || 0,
      totalGoodsRmb: Number(input.totalGoodsRmb) || 0,
      totalLandedBdt: Number(input.totalLandedBdt) || 0,
      status: input.status,
      items: input.items.slice(0, 100),
      notes: (input.notes || '').slice(0, 300),
      createdBy: input.createdBy,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    return id;
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, `shipments/${id}`);
  }
}

export async function advanceShipmentStatus(
  shipmentId: string,
  status: ChinaShipment['status']
): Promise<void> {
  try {
    await updateDoc(doc(db, 'shipments', shipmentId), {
      status,
      updatedAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, `shipments/${shipmentId}`);
  }
}

export async function receiveShipmentIntoStock(
  shipment: ChinaShipment,
  receivedItems: ShipmentItem[],
  currentProducts: Product[] = [],
  defaultBranchId?: string
): Promise<void> {
  const prodMap = new Map(currentProducts.map((p) => [p.id, p]));
  try {
    const batch = writeBatch(db);
    batch.update(doc(db, 'shipments', shipment.id), {
      status: 'received',
      items: receivedItems,
      updatedAt: serverTimestamp(),
    });

    for (const item of receivedItems) {
      if (item.productId) {
        const goodQty = Math.max(0, Math.round(item.qtyReceived));
        const dmgQty = Math.max(0, Math.round(item.qtyDamaged));
        const syncedBranchStocks = buildBranchDeltaUpdate(
          prodMap.get(item.productId),
          goodQty,
          defaultBranchId
        );
        batch.update(doc(db, 'products', item.productId), {
          stockQty: increment(goodQty),
          ...(syncedBranchStocks ? { branchStocks: syncedBranchStocks } : {}),
          damagedQty: increment(dmgQty),
          chinaPriceRmb: item.unitRmb,
          landedCostBdt: Math.round(item.allocatedCostBdt),
          updatedAt: serverTimestamp(),
        });
      }
    }

    await batch.commit();
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, `shipments/${shipment.id}`);
  }
}

// ------------------------------------------------------------------
// Dealer Due Collections & Shop Expenses (Ledger)
// ------------------------------------------------------------------
export async function recordLedgerEntry(
  orgId: string,
  input: Omit<LedgerTransaction, 'id' | 'orgId' | 'createdAt' | 'updatedAt'>
): Promise<string> {
  const id = makeId('ldg');
  try {
    const batch = writeBatch(db);
    batch.set(doc(db, 'ledger_entries', id), {
      orgId,
      entryType: input.entryType,
      dealerId: (input.dealerId || '').slice(0, 128),
      dealerName: (input.dealerName || '').slice(0, 120),
      partyId: (input.partyId || '').slice(0, 128),
      partyName: (input.partyName || '').slice(0, 120),
      category: input.category.slice(0, 80),
      amount: Math.max(1, Number(input.amount) || 0),
      paymentMethod: input.paymentMethod,
      referenceNo: (input.referenceNo || '').slice(0, 80),
      notes: (input.notes || '').slice(0, 250),
      createdBy: input.createdBy,
      createdByName: (input.createdByName || '').slice(0, 120),
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });

    if (input.entryType === 'dealer_payment' && input.dealerId) {
      batch.update(doc(db, 'dealers', input.dealerId), {
        currentDue: increment(-Math.abs(Number(input.amount) || 0)),
        updatedAt: serverTimestamp(),
      });
    }

    appendAuditToBatch(batch, {
      orgId,
      actorUid: input.createdBy,
      actorName: input.createdByName || 'Store Staff',
      action: input.entryType.toUpperCase(),
      targetName: input.dealerName || input.partyName || input.category,
      details: `${input.paymentMethod} · ${getActiveCurrencySymbol()}${Math.round(Number(input.amount) || 0)}${input.notes ? ` · ${input.notes}` : ''}`,
    });

    await commitBatchOfflineSafe(batch, {
      kind: 'ledger',
      label: `${input.category} (${input.paymentMethod})`,
    });
    return id;
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, `ledger_entries/${id}`);
  }
}

// ------------------------------------------------------------------
// Local Suppliers, Local Purchases & Staff Payroll
// ------------------------------------------------------------------
export async function saveSupplier(
  orgId: string,
  input: Omit<Supplier, 'id' | 'orgId' | 'createdAt' | 'updatedAt'>,
  existingId?: string
): Promise<string> {
  const id = existingId || makeId('sup');
  const basePayload = {
    orgId,
    name: input.name.trim().slice(0, 120),
    shopName: input.shopName.trim().slice(0, 140),
    phone: input.phone.trim().slice(0, 30),
    address: (input.address || '').trim().slice(0, 250),
    notes: (input.notes || '').trim().slice(0, 300),
    currentDue: Number(input.currentDue) || 0,
    totalPurchased: Math.max(0, Number(input.totalPurchased) || 0),
    paymentDueDate: (input.paymentDueDate || '').trim().slice(0, 20),
  };
  try {
    if (existingId) {
      await updateDoc(doc(db, 'suppliers', existingId), {
        ...basePayload,
        updatedAt: serverTimestamp(),
      });
    } else {
      await setDoc(doc(db, 'suppliers', id), {
        ...basePayload,
        createdBy: input.createdBy,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    }
    return id;
  } catch (err) {
    handleFirestoreError(err, existingId ? OperationType.UPDATE : OperationType.CREATE, `suppliers/${id}`);
  }
}

export async function updateSupplierDueDate(
  supplierId: string,
  paymentDueDate: string
): Promise<void> {
  try {
    await updateDoc(doc(db, 'suppliers', supplierId), {
      paymentDueDate: paymentDueDate.trim().slice(0, 20),
      updatedAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, `suppliers/${supplierId}`);
  }
}

export async function createLocalPurchase(
  orgId: string,
  input: Omit<LocalPurchase, 'id' | 'orgId' | 'createdAt' | 'updatedAt'>,
  currentProducts: Product[],
  defaultBranchId?: string
): Promise<string> {
  const purchaseId = makeId('pur');
  const prodMap = new Map(currentProducts.map((p) => [p.id, p]));
  try {
    const batch = writeBatch(db);
    const rawSubtotal = Math.max(0, Number(input.subtotal) || 0);
    const cleanDiscount = Math.min(rawSubtotal, Math.max(0, Number(input.discount) || 0));
    const grandTotal = Math.max(0, rawSubtotal - cleanDiscount);
    const paidAmount = Math.max(0, Number(input.paidAmount) || 0);
    const dueAmount = Math.max(0, grandTotal - paidAmount);

    batch.set(doc(db, 'purchases', purchaseId), {
      orgId,
      invoiceNo: input.invoiceNo.trim().slice(0, 40),
      supplierId: input.supplierId,
      supplierName: input.supplierName.trim().slice(0, 140),
      items: input.items.slice(0, 100),
      subtotal: rawSubtotal,
      discount: cleanDiscount,
      grandTotal,
      paidAmount,
      dueAmount,
      paymentMethod: input.paymentMethod,
      notes: (input.notes || '').trim().slice(0, 300),
      createdBy: input.createdBy,
      createdByName: (input.createdByName || 'Admin').slice(0, 120),
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });

    for (const item of input.items) {
      if (!item.productId) continue;
      const existingProd = prodMap.get(item.productId);
      const oldQty = Math.max(0, existingProd?.stockQty || 0);
      const oldCost = Math.max(0, existingProd?.landedCostBdt || 0);
      const buyQty = Math.max(1, Math.round(item.qty));
      const newUnitCost = Math.max(0, Number(item.unitCostBdt) || 0);
      const weightedCost =
        oldQty + buyQty > 0
          ? Math.round((oldQty * oldCost + buyQty * newUnitCost) / (oldQty + buyQty))
          : Math.round(newUnitCost);

      const syncedBranchStocks = buildBranchDeltaUpdate(existingProd, buyQty, defaultBranchId);
      batch.update(doc(db, 'products', item.productId), {
        stockQty: increment(buyQty),
        ...(syncedBranchStocks ? { branchStocks: syncedBranchStocks } : {}),
        landedCostBdt: weightedCost,
        updatedAt: serverTimestamp(),
      });
    }

    batch.update(doc(db, 'suppliers', input.supplierId), {
      totalPurchased: increment(grandTotal),
      currentDue: increment(dueAmount),
      updatedAt: serverTimestamp(),
    });

    if (paidAmount > 0) {
      const ldgId = makeId('ldg');
      batch.set(doc(db, 'ledger_entries', ldgId), {
        orgId,
        entryType: 'supplier_payment',
        dealerId: '',
        dealerName: '',
        partyId: input.supplierId,
        partyName: input.supplierName.trim().slice(0, 120),
        category: 'Local Stock Purchase',
        amount: paidAmount,
        paymentMethod: input.paymentMethod,
        referenceNo: input.invoiceNo.trim().slice(0, 80),
        notes: (input.notes || `Purchase Invoice ${input.invoiceNo}`).slice(0, 250),
        createdBy: input.createdBy,
        createdByName: (input.createdByName || 'Admin').slice(0, 120),
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    }

    appendAuditToBatch(batch, {
      orgId,
      actorUid: input.createdBy,
      actorName: input.createdByName || 'Admin',
      action: 'LOCAL_PURCHASE_CREATED',
      targetName: `${input.invoiceNo} (${input.supplierName})`,
      details: `${input.items.length} SKUs · Total ${getActiveCurrencySymbol()}${Math.round(grandTotal)} · Paid ${getActiveCurrencySymbol()}${Math.round(paidAmount)} (${input.paymentMethod})`,
    });

    await batch.commit();
    return purchaseId;
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, `purchases/${purchaseId}`);
  }
}

export async function recordSupplierDuePayment(params: {
  orgId: string;
  supplier: Supplier;
  amount: number;
  paymentMethod: LedgerPaymentMethod;
  referenceNo?: string;
  notes?: string;
  uid: string;
  userName: string;
}): Promise<void> {
  const cleanAmount = Math.max(1, Number(params.amount) || 0);
  const ldgId = makeId('ldg');
  try {
    const batch = writeBatch(db);
    batch.update(doc(db, 'suppliers', params.supplier.id), {
      currentDue: increment(-cleanAmount),
      updatedAt: serverTimestamp(),
    });
    batch.set(doc(db, 'ledger_entries', ldgId), {
      orgId: params.orgId,
      entryType: 'supplier_payment',
      dealerId: '',
      dealerName: '',
      partyId: params.supplier.id,
      partyName: params.supplier.shopName.slice(0, 120),
      category: 'Supplier Due Payment',
      amount: cleanAmount,
      paymentMethod: params.paymentMethod,
      referenceNo: (params.referenceNo || '').slice(0, 80),
      notes: (params.notes || '').slice(0, 250),
      createdBy: params.uid,
      createdByName: params.userName.slice(0, 120),
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    appendAuditToBatch(batch, {
      orgId: params.orgId,
      actorUid: params.uid,
      actorName: params.userName,
      action: 'SUPPLIER_DUE_PAID',
      targetName: params.supplier.shopName,
      details: `Paid ${getActiveCurrencySymbol()}${Math.round(cleanAmount)} via ${params.paymentMethod}`,
    });
    await batch.commit();
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, `suppliers/${params.supplier.id}`);
  }
}

export async function recordStaffPayroll(
  orgId: string,
  input: Omit<StaffPayroll, 'id' | 'orgId' | 'createdAt' | 'updatedAt'>
): Promise<string> {
  const payrollId = makeId('pay');
  const ldgId = makeId('ldg');
  const cleanAmount = Math.max(1, Number(input.amount) || 0);
  try {
    const batch = writeBatch(db);
    batch.set(doc(db, 'payrolls', payrollId), {
      orgId,
      staffUid: (input.staffUid || '').slice(0, 128),
      staffName: input.staffName.trim().slice(0, 120),
      payoutType: input.payoutType,
      monthLabel: input.monthLabel.trim().slice(0, 20),
      amount: cleanAmount,
      paymentMethod: input.paymentMethod,
      notes: (input.notes || '').trim().slice(0, 250),
      createdBy: input.createdBy,
      createdByName: (input.createdByName || 'Admin').slice(0, 120),
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });

    batch.set(doc(db, 'ledger_entries', ldgId), {
      orgId,
      entryType: 'salary_payout',
      dealerId: '',
      dealerName: '',
      partyId: (input.staffUid || '').slice(0, 128),
      partyName: input.staffName.trim().slice(0, 120),
      category: `Staff ${input.payoutType}`,
      amount: cleanAmount,
      paymentMethod: input.paymentMethod,
      referenceNo: input.monthLabel.trim().slice(0, 80),
      notes: (input.notes || `${input.payoutType} (${input.monthLabel})`).slice(0, 250),
      createdBy: input.createdBy,
      createdByName: (input.createdByName || 'Admin').slice(0, 120),
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });

    appendAuditToBatch(batch, {
      orgId,
      actorUid: input.createdBy,
      actorName: input.createdByName || 'Admin',
      action: 'STAFF_PAYROLL_PAID',
      targetName: `${input.staffName} (${input.payoutType})`,
      details: `${input.monthLabel} · ${getActiveCurrencySymbol()}${Math.round(cleanAmount)} via ${input.paymentMethod}`,
    });

    await batch.commit();
    return payrollId;
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, `payrolls/${payrollId}`);
  }
}

export interface WalletBalanceSummary {
  method: LedgerPaymentMethod | 'Card';
  inflows: number;
  outflows: number;
  balance: number;
}

export function computeWalletBalances(
  sales: SaleMemo[],
  ledgerEntries: LedgerTransaction[]
): WalletBalanceSummary[] {
  const methods: (LedgerPaymentMethod | 'Card')[] = [
    'Cash',
    'bKash',
    'Nagad',
    'Rocket',
    'Bank Transfer',
    'Courier Condition',
    'Card',
  ];
  const map = new Map<string, { inflows: number; outflows: number }>();
  for (const m of methods) {
    map.set(m, { inflows: 0, outflows: 0 });
  }

  for (const s of sales) {
    if (s.paymentStatus === 'returned' || s.paidAmount <= 0) continue;
    const key =
      s.paymentMethod === 'Due / Credit' || s.paymentMethod === 'Mixed'
        ? 'Cash'
        : s.paymentMethod;
    const cur = map.get(key) || { inflows: 0, outflows: 0 };
    cur.inflows += s.paidAmount;
    map.set(key, cur);
  }

  for (const l of ledgerEntries) {
    const cur = map.get(l.paymentMethod) || { inflows: 0, outflows: 0 };
    if (l.entryType === 'dealer_payment') {
      cur.inflows += l.amount;
    } else if (l.entryType === 'cash_adjustment') {
      if (l.category === 'Owner Withdrawal') {
        cur.outflows += l.amount;
      } else {
        cur.inflows += l.amount;
      }
    } else if (
      l.entryType === 'expense' ||
      l.entryType === 'supplier_payment' ||
      l.entryType === 'salary_payout' ||
      l.entryType === 'partner_withdrawal' ||
      l.entryType === 'profit_distribution'
    ) {
      cur.outflows += l.amount;
    }
    map.set(l.paymentMethod, cur);
  }

  const allKeys = new Set<string>(methods);
  for (const k of map.keys()) {
    allKeys.add(k);
  }
  const coreSet = new Set<string>(['Cash', 'bKash', 'Nagad', 'Rocket', 'Bank Transfer', 'Courier Condition']);

  return Array.from(allKeys)
    .map((method) => {
      const stats = map.get(method) || { inflows: 0, outflows: 0 };
      return {
        method: method as LedgerPaymentMethod | 'Card',
        inflows: stats.inflows,
        outflows: stats.outflows,
        balance: stats.inflows - stats.outflows,
      };
    })
    .filter((w) => coreSet.has(w.method) || w.inflows > 0 || w.outflows > 0);
}

// ------------------------------------------------------------------
// Enterprise Features: Daily Cash Closing, Multi-Branch & Purchase Return
// ------------------------------------------------------------------
export async function recordCashClosing(
  orgId: string,
  input: Omit<CashClosing, 'id' | 'orgId' | 'createdAt' | 'updatedAt'>
): Promise<string> {
  const id = makeId('zrep');
  try {
    const batch = writeBatch(db);
    batch.set(doc(db, 'cash_closings', id), {
      orgId,
      closingDate: input.closingDate.trim().slice(0, 20),
      shiftLabel: input.shiftLabel,
      openingCash: Math.max(0, Number(input.openingCash) || 0),
      cashInflows: Number(input.cashInflows) || 0,
      cashOutflows: Number(input.cashOutflows) || 0,
      expectedCash: Number(input.expectedCash) || 0,
      countedCash: Math.max(0, Number(input.countedCash) || 0),
      discrepancy: Number(input.discrepancy) || 0,
      digitalTotal: Number(input.digitalTotal) || 0,
      notes: (input.notes || '').trim().slice(0, 300),
      closedBy: input.closedBy,
      closedByName: (input.closedByName || 'Store Staff').trim().slice(0, 120),
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });

    appendAuditToBatch(batch, {
      orgId,
      actorUid: input.closedBy,
      actorName: input.closedByName || 'Store Staff',
      action: 'CASH_SHIFT_CLOSED',
      targetName: `${input.closingDate} (${input.shiftLabel})`,
      details: `Expected ${getActiveCurrencySymbol()}${Math.round(input.expectedCash)} · Counted ${getActiveCurrencySymbol()}${Math.round(input.countedCash)} · Diff ${getActiveCurrencySymbol()}${Math.round(input.discrepancy)}`,
    });

    await batch.commit();
    return id;
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, `cash_closings/${id}`);
  }
}

export async function saveBranch(
  orgId: string,
  input: Omit<Branch, 'id' | 'orgId' | 'createdAt' | 'updatedAt'>,
  existingId?: string
): Promise<string> {
  const id = existingId || makeId('brn');
  const payload = {
    orgId,
    name: input.name.trim().slice(0, 100),
    branchType: input.branchType,
    address: (input.address || '').trim().slice(0, 200),
    phone: (input.phone || '').trim().slice(0, 30),
    isDefault: Boolean(input.isDefault),
    createdBy: input.createdBy,
  };
  try {
    if (existingId) {
      await updateDoc(doc(db, 'branches', existingId), {
        ...payload,
        updatedAt: serverTimestamp(),
      });
    } else {
      await setDoc(doc(db, 'branches', id), {
        ...payload,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    }
    return id;
  } catch (err) {
    handleFirestoreError(err, existingId ? OperationType.UPDATE : OperationType.CREATE, `branches/${id}`);
  }
}

export async function deleteBranch(branchId: string): Promise<void> {
  try {
    await deleteDoc(doc(db, 'branches', branchId));
    removeDocByIdFromDeltaCache('branches', branchId);
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, `branches/${branchId}`);
  }
}

export async function createStockTransfer(
  orgId: string,
  input: Omit<StockTransfer, 'id' | 'orgId' | 'createdAt' | 'updatedAt'>,
  currentProducts: Product[],
  defaultBranchId?: string
): Promise<string> {
  const transferId = makeId('trf');
  const prodMap = new Map(currentProducts.map((p) => [p.id, p]));

  const plannedMoves: Array<{
    prod: Product;
    item: StockTransfer['items'][number];
    actualMove: number;
    nextMap: Record<string, number>;
  }> = [];

  for (const item of input.items) {
    const prod = prodMap.get(item.productId);
    if (!prod) continue;
    const moveQty = Math.max(1, Math.round(item.qty));
    const existingMap: Record<string, number> = { ...(prod.branchStocks || {}) };

    // Initialize default branch stock if product had no branch map yet
    if (Object.keys(existingMap).length === 0) {
      const initBranch = defaultBranchId || input.fromBranchId;
      existingMap[initBranch] = Math.max(0, prod.stockQty || 0);
    }

    const fromAvail = Math.max(0, existingMap[input.fromBranchId] ?? 0);
    const actualMove = Math.min(moveQty, fromAvail);
    if (actualMove <= 0) continue;

    existingMap[input.fromBranchId] = fromAvail - actualMove;
    existingMap[input.toBranchId] = (existingMap[input.toBranchId] || 0) + actualMove;
    plannedMoves.push({
      prod,
      item: { ...item, qty: actualMove },
      actualMove,
      nextMap: existingMap,
    });
  }

  const actualTotalQty = plannedMoves.reduce((s, m) => s + m.actualMove, 0);
  if (actualTotalQty <= 0) {
    throw new Error(`Insufficient stock in ${input.fromBranchName} for transfer.`);
  }

  try {
    const batch = writeBatch(db);

    batch.set(doc(db, 'stock_transfers', transferId), {
      orgId,
      transferNo: input.transferNo.trim().slice(0, 40),
      fromBranchId: input.fromBranchId,
      fromBranchName: input.fromBranchName.trim().slice(0, 100),
      toBranchId: input.toBranchId,
      toBranchName: input.toBranchName.trim().slice(0, 100),
      items: plannedMoves.map((m) => m.item).slice(0, 100),
      totalQty: actualTotalQty,
      notes: (input.notes || '').trim().slice(0, 300),
      createdBy: input.createdBy,
      createdByName: (input.createdByName || 'Store Staff').trim().slice(0, 120),
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });

    for (const move of plannedMoves) {
      batch.update(doc(db, 'products', move.prod.id), {
        branchStocks: move.nextMap,
        updatedAt: serverTimestamp(),
      });
    }

    appendAuditToBatch(batch, {
      orgId,
      actorUid: input.createdBy,
      actorName: input.createdByName || 'Store Staff',
      action: 'STOCK_TRANSFERRED',
      targetName: `${input.transferNo}: ${input.fromBranchName} → ${input.toBranchName}`,
      details: `${plannedMoves.length} SKUs · ${actualTotalQty} pcs moved`,
    });

    await batch.commit();
    return transferId;
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, `stock_transfers/${transferId}`);
  }
}

export async function createPurchaseReturn(
  orgId: string,
  input: Omit<PurchaseReturn, 'id' | 'orgId' | 'createdAt' | 'updatedAt'>,
  currentProducts: Product[],
  defaultBranchId?: string
): Promise<string> {
  const returnId = makeId('pret');
  const prodMap = new Map(currentProducts.map((p) => [p.id, p]));
  const cleanTotal = Math.max(1, Number(input.totalAmount) || 0);

  try {
    const batch = writeBatch(db);
    batch.set(doc(db, 'purchase_returns', returnId), {
      orgId,
      returnNo: input.returnNo.trim().slice(0, 40),
      supplierId: input.supplierId,
      supplierName: input.supplierName.trim().slice(0, 140),
      purchaseInvoiceNo: (input.purchaseInvoiceNo || '').trim().slice(0, 40),
      items: input.items.slice(0, 100),
      totalAmount: cleanTotal,
      refundMode: input.refundMode,
      paymentMethod: input.paymentMethod,
      notes: (input.notes || '').trim().slice(0, 300),
      createdBy: input.createdBy,
      createdByName: (input.createdByName || 'Admin').trim().slice(0, 120),
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });

    for (const item of input.items) {
      if (!item.productId) continue;
      const prod = prodMap.get(item.productId);
      const retQty = Math.max(1, Math.round(item.qty));
      const nextStock = Math.max(0, (prod?.stockQty || 0) - retQty);
      const actualDelta = nextStock - Math.max(0, Math.round(prod?.stockQty || 0));
      const syncedBranchStocks = buildBranchDeltaUpdate(prod, actualDelta, defaultBranchId);
      batch.update(doc(db, 'products', item.productId), {
        stockQty: nextStock,
        ...(syncedBranchStocks ? { branchStocks: syncedBranchStocks } : {}),
        updatedAt: serverTimestamp(),
      });
    }

    if (input.refundMode === 'reduce_due') {
      batch.update(doc(db, 'suppliers', input.supplierId), {
        currentDue: increment(-cleanTotal),
        updatedAt: serverTimestamp(),
      });
    } else {
      const ldgId = makeId('ldg');
      batch.set(doc(db, 'ledger_entries', ldgId), {
        orgId,
        entryType: 'cash_adjustment',
        dealerId: '',
        dealerName: '',
        partyId: input.supplierId,
        partyName: input.supplierName.trim().slice(0, 120),
        category: 'Purchase Return Refund',
        amount: cleanTotal,
        paymentMethod: input.paymentMethod,
        referenceNo: input.returnNo.trim().slice(0, 80),
        notes: (input.notes || `Supplier Return ${input.returnNo}`).slice(0, 250),
        createdBy: input.createdBy,
        createdByName: (input.createdByName || 'Admin').trim().slice(0, 120),
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    }

    appendAuditToBatch(batch, {
      orgId,
      actorUid: input.createdBy,
      actorName: input.createdByName || 'Admin',
      action: 'PURCHASE_RETURN_CREATED',
      targetName: `${input.returnNo} (${input.supplierName})`,
      details: `${input.items.length} SKUs · ${getActiveCurrencySymbol()}${Math.round(cleanTotal)} (${input.refundMode === 'reduce_due' ? 'Due Adjusted' : `Refund via ${input.paymentMethod}`})`,
    });

    await batch.commit();
    return returnId;
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, `purchase_returns/${returnId}`);
  }
}

// ------------------------------------------------------------------
// Advanced Inventory: Stocktake, Damage Write-Off, PO/GRN & Bundles
// ------------------------------------------------------------------
export interface StocktakeAdjustmentInput {
  product: Product;
  countedQty: number;
  reason: StockAdjustmentReason;
  notes?: string;
}

export async function applyStocktakeAdjustments(params: {
  orgId: string;
  uid: string;
  userName: string;
  adjustmentNo: string;
  items: StocktakeAdjustmentInput[];
  defaultBranchId?: string;
}): Promise<number> {
  const changed = params.items.filter(
    (it) => Math.max(0, Math.round(it.countedQty)) !== Math.max(0, Math.round(it.product.stockQty || 0))
  );
  if (changed.length === 0) return 0;

  const chunkSize = 120; // 3 writes/item = 360 ops < 500 Firestore batch limit
  try {
    for (let i = 0; i < changed.length; i += chunkSize) {
      const chunk = changed.slice(i, i + chunkSize);
      const isLastChunk = i + chunkSize >= changed.length;
      const batch = writeBatch(db);
      for (const entry of chunk) {
        const sysQty = Math.max(0, Math.round(entry.product.stockQty || 0));
        const cntQty = Math.max(0, Math.round(entry.countedQty));
        const varianceQty = cntQty - sysQty;
        const unitCost = Math.max(0, Number(entry.product.landedCostBdt) || 0);
        const varianceValue = Math.round(varianceQty * unitCost);
        const adjId = makeId('adj');

        batch.set(doc(db, 'stock_adjustments', adjId), {
          orgId: params.orgId,
          adjustmentNo: params.adjustmentNo.trim().slice(0, 40),
          productId: entry.product.id,
          sku: entry.product.sku.slice(0, 64),
          modelName: entry.product.modelName.slice(0, 140),
          brand: entry.product.brand.slice(0, 60),
          systemQty: sysQty,
          countedQty: cntQty,
          varianceQty,
          unitCostBdt: unitCost,
          varianceValueBdt: varianceValue,
          reason: entry.reason,
          notes: (entry.notes || '').trim().slice(0, 300),
          createdBy: params.uid,
          createdByName: (params.userName || 'Admin').slice(0, 120),
          createdAt: serverTimestamp(),
        });

        const syncedBranchStocks = buildBranchDeltaUpdate(
          entry.product,
          varianceQty,
          params.defaultBranchId
        );
        batch.update(doc(db, 'products', entry.product.id), {
          stockQty: cntQty,
          ...(syncedBranchStocks ? { branchStocks: syncedBranchStocks } : {}),
          updatedAt: serverTimestamp(),
        });

        appendStockMovementToBatch(batch, {
          orgId: params.orgId,
          productId: entry.product.id,
          sku: entry.product.sku,
          modelName: entry.product.modelName,
          movementType: 'stocktake',
          qtyDelta: varianceQty,
          balanceAfter: cntQty,
          referenceNo: params.adjustmentNo,
          note: `Audit (${entry.reason}): ${sysQty} → ${cntQty}${entry.notes ? ` · ${entry.notes}` : ''}`,
          actorName: params.userName,
          createdBy: params.uid,
        });
      }

      if (isLastChunk) {
        appendAuditToBatch(batch, {
          orgId: params.orgId,
          actorUid: params.uid,
          actorName: params.userName,
          action: 'STOCKTAKE_APPLIED',
          targetName: `${params.adjustmentNo} (${changed.length} SKUs)`,
          details: `Applied physical stocktake variance adjustments`,
        });
      }

      await batch.commit();
    }
    return changed.length;
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, 'stock_adjustments');
  }
}

export async function writeOffDamagedStock(params: {
  orgId: string;
  uid: string;
  userName: string;
  product: Product;
  qty: number;
  reason: 'damaged' | 'expired';
  notes?: string;
}): Promise<void> {
  const maxDmg = Math.max(0, Math.round(params.product.damagedQty || 0));
  const writeQty = Math.min(maxDmg, Math.max(1, Math.round(params.qty)));
  if (writeQty <= 0) throw new Error('No damaged quantity to write off');

  const unitCost = Math.max(0, Number(params.product.landedCostBdt) || 0);
  const lossValue = Math.round(writeQty * unitCost);
  const adjNo = `WO-${String(Date.now()).slice(-6)}`;
  const adjId = makeId('adj');

  try {
    const batch = writeBatch(db);
    batch.set(doc(db, 'stock_adjustments', adjId), {
      orgId: params.orgId,
      adjustmentNo: adjNo,
      productId: params.product.id,
      sku: params.product.sku.slice(0, 64),
      modelName: params.product.modelName.slice(0, 140),
      brand: params.product.brand.slice(0, 60),
      systemQty: maxDmg,
      countedQty: maxDmg - writeQty,
      varianceQty: -writeQty,
      unitCostBdt: unitCost,
      varianceValueBdt: -lossValue,
      reason: params.reason,
      notes: (params.notes || `Disposed ${writeQty} ${params.reason} unit(s)`).trim().slice(0, 300),
      createdBy: params.uid,
      createdByName: (params.userName || 'Admin').slice(0, 120),
      createdAt: serverTimestamp(),
    });

    batch.update(doc(db, 'products', params.product.id), {
      damagedQty: Math.max(0, maxDmg - writeQty),
      updatedAt: serverTimestamp(),
    });

    appendStockMovementToBatch(batch, {
      orgId: params.orgId,
      productId: params.product.id,
      sku: params.product.sku,
      modelName: params.product.modelName,
      movementType: 'damage_writeoff',
      qtyDelta: -writeQty,
      balanceAfter: Math.max(0, params.product.stockQty || 0),
      referenceNo: adjNo,
      note: `${params.reason} write-off (loss ${getActiveCurrencySymbol()}${lossValue})${params.notes ? ` · ${params.notes}` : ''}`,
      actorName: params.userName,
      createdBy: params.uid,
    });

    appendAuditToBatch(batch, {
      orgId: params.orgId,
      actorUid: params.uid,
      actorName: params.userName,
      action: 'DAMAGE_WRITEOFF',
      targetName: `${params.product.brand} ${params.product.modelName}`,
      details: `${writeQty} unit(s) written off (${params.reason}) · Non-cash loss ${getActiveCurrencySymbol()}${lossValue}`,
    });

    await batch.commit();
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, `products/${params.product.id}`);
  }
}

export async function createPurchaseOrder(
  orgId: string,
  input: Omit<PurchaseOrder, 'id' | 'orgId' | 'createdAt' | 'updatedAt'>
): Promise<string> {
  const poId = makeId('po');
  try {
    await setDoc(doc(db, 'purchase_orders', poId), {
      orgId,
      poNo: input.poNo.trim().slice(0, 40),
      supplierId: input.supplierId,
      supplierName: input.supplierName.trim().slice(0, 140),
      status: input.status,
      items: input.items.slice(0, 100),
      expectedDate: (input.expectedDate || '').trim().slice(0, 20),
      totalEstimatedBdt: Math.max(0, Number(input.totalEstimatedBdt) || 0),
      notes: (input.notes || '').trim().slice(0, 300),
      createdBy: input.createdBy,
      createdByName: (input.createdByName || 'Admin').slice(0, 120),
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    return poId;
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, `purchase_orders/${poId}`);
  }
}

export async function updatePurchaseOrderStatus(
  poId: string,
  status: PurchaseOrderStatus
): Promise<void> {
  try {
    await updateDoc(doc(db, 'purchase_orders', poId), {
      status,
      updatedAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, `purchase_orders/${poId}`);
  }
}

export async function receivePurchaseOrderGrn(params: {
  orgId: string;
  uid: string;
  userName: string;
  po: PurchaseOrder;
  receiveQtyMap: Record<string, number>;
  currentProducts: Product[];
  addSupplierDue?: boolean;
  defaultBranchId?: string;
}): Promise<void> {
  const { po, receiveQtyMap, currentProducts } = params;
  const prodMap = new Map(currentProducts.map((p) => [p.id, p]));
  const updatedItems: PurchaseOrderItem[] = [];
  let totalReceivedNow = 0;
  let totalReceivedValueNow = 0;

  for (const item of po.items) {
    const remaining = Math.max(0, item.orderedQty - item.receivedQty);
    const rcvNow = Math.min(remaining, Math.max(0, Math.round(receiveQtyMap[item.productId] || 0)));
    updatedItems.push({
      ...item,
      receivedQty: item.receivedQty + rcvNow,
    });
    totalReceivedNow += rcvNow;
    totalReceivedValueNow += rcvNow * Math.max(0, Number(item.unitCostBdt) || 0);
  }

  if (totalReceivedNow <= 0) {
    throw new Error('Enter at least 1 unit to receive');
  }

  const allDone = updatedItems.every((it) => it.receivedQty >= it.orderedQty);
  const nextStatus: PurchaseOrderStatus = allDone ? 'received' : 'partial';
  const grnNo = `GRN-${String(Date.now()).slice(-6)}`;

  try {
    const batch = writeBatch(db);
    batch.update(doc(db, 'purchase_orders', po.id), {
      items: updatedItems,
      status: nextStatus,
      updatedAt: serverTimestamp(),
    });

    for (const item of po.items) {
      const remaining = Math.max(0, item.orderedQty - item.receivedQty);
      const rcvNow = Math.min(remaining, Math.max(0, Math.round(receiveQtyMap[item.productId] || 0)));
      if (rcvNow <= 0 || !item.productId) continue;

      const existingProd = prodMap.get(item.productId);
      const oldQty = Math.max(0, existingProd?.stockQty || 0);
      const oldCost = Math.max(0, existingProd?.landedCostBdt || 0);
      const newCost = Math.max(0, Number(item.unitCostBdt) || 0);
      const weightedCost =
        oldQty + rcvNow > 0
          ? Math.round((oldQty * oldCost + rcvNow * newCost) / (oldQty + rcvNow))
          : Math.round(newCost);

      const syncedBranchStocks = buildBranchDeltaUpdate(
        existingProd,
        rcvNow,
        params.defaultBranchId
      );
      batch.update(doc(db, 'products', item.productId), {
        stockQty: increment(rcvNow),
        ...(syncedBranchStocks ? { branchStocks: syncedBranchStocks } : {}),
        landedCostBdt: weightedCost,
        updatedAt: serverTimestamp(),
      });

      appendStockMovementToBatch(batch, {
        orgId: params.orgId,
        productId: item.productId,
        sku: item.sku,
        modelName: item.modelName,
        movementType: 'grn_in',
        qtyDelta: rcvNow,
        balanceAfter: oldQty + rcvNow,
        referenceNo: `${po.poNo}/${grnNo}`,
        note: `GRN received from ${po.supplierName}`,
        actorName: params.userName,
        createdBy: params.uid,
      });
    }

    if (params.addSupplierDue && totalReceivedValueNow > 0 && po.supplierId) {
      batch.update(doc(db, 'suppliers', po.supplierId), {
        totalPurchased: increment(Math.round(totalReceivedValueNow)),
        currentDue: increment(Math.round(totalReceivedValueNow)),
        updatedAt: serverTimestamp(),
      });
    }

    appendAuditToBatch(batch, {
      orgId: params.orgId,
      actorUid: params.uid,
      actorName: params.userName,
      action: 'PO_GRN_RECEIVED',
      targetName: `${po.poNo} → ${grnNo}`,
      details: `Received ${totalReceivedNow} pcs (${nextStatus}) · Est. ${getActiveCurrencySymbol()}${Math.round(totalReceivedValueNow)}`,
    });

    await batch.commit();
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, `purchase_orders/${po.id}`);
  }
}

export async function saveProductBundle(
  orgId: string,
  input: Omit<ProductBundle, 'id' | 'orgId' | 'createdAt' | 'updatedAt'>,
  existingId?: string
): Promise<string> {
  const id = existingId || makeId('bnd');
  const payload = {
    orgId,
    name: input.name.trim().slice(0, 140),
    sku: input.sku.trim().slice(0, 64),
    bundlePrice: Math.max(0, Number(input.bundlePrice) || 0),
    retailPrice: Math.max(0, Number(input.retailPrice) || 0),
    components: input.components.slice(0, 30),
    active: Boolean(input.active),
    notes: (input.notes || '').trim().slice(0, 240),
    createdBy: input.createdBy,
  };
  try {
    if (existingId) {
      await updateDoc(doc(db, 'product_bundles', existingId), {
        ...payload,
        updatedAt: serverTimestamp(),
      });
    } else {
      await setDoc(doc(db, 'product_bundles', id), {
        ...payload,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    }
    return id;
  } catch (err) {
    handleFirestoreError(
      err,
      existingId ? OperationType.UPDATE : OperationType.CREATE,
      `product_bundles/${id}`
    );
  }
}

export async function deleteProductBundle(bundleId: string): Promise<void> {
  try {
    await deleteDoc(doc(db, 'product_bundles', bundleId));
    removeDocByIdFromDeltaCache('product_bundles', bundleId);
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, `product_bundles/${bundleId}`);
  }
}

// ------------------------------------------------------------------
// RMA & Warranty Claims
// ------------------------------------------------------------------
export async function createRmaClaim(
  orgId: string,
  input: Omit<RmaClaim, 'id' | 'orgId' | 'createdAt' | 'updatedAt'>
): Promise<string> {
  const id = makeId('rma');
  try {
    await setDoc(doc(db, 'rma_claims', id), {
      orgId,
      claimNo: input.claimNo.slice(0, 40),
      memoNo: (input.memoNo || '').slice(0, 40),
      dealerId: (input.dealerId || '').slice(0, 128),
      customerName: input.customerName.slice(0, 120),
      productId: input.productId,
      productName: input.productName.slice(0, 140),
      sku: (input.sku || '').slice(0, 64),
      qty: Math.max(1, Math.round(Number(input.qty) || 1)),
      issueType: input.issueType,
      sealIntact: Boolean(input.sealIntact),
      notPasted: Boolean(input.notPasted),
      resolution: input.resolution,
      notes: (input.notes || '').slice(0, 300),
      createdBy: input.createdBy,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    return id;
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, `rma_claims/${id}`);
  }
}

export async function resolveRmaClaim(
  claim: RmaClaim,
  resolution: RmaResolution,
  notes: string,
  creditAmount = 0,
  product?: Product,
  defaultBranchId?: string
): Promise<void> {
  try {
    const batch = writeBatch(db);
    batch.update(doc(db, 'rma_claims', claim.id), {
      resolution,
      notes: notes.slice(0, 300),
      updatedAt: serverTimestamp(),
    });

    if (resolution === 'replaced' && claim.productId) {
      const syncedBranchStocks = buildBranchDeltaUpdate(product, -claim.qty, defaultBranchId);
      batch.update(doc(db, 'products', claim.productId), {
        stockQty: increment(-claim.qty),
        ...(syncedBranchStocks ? { branchStocks: syncedBranchStocks } : {}),
        damagedQty: increment(claim.qty),
        updatedAt: serverTimestamp(),
      });
    } else if (resolution === 'china_return' && claim.productId) {
      batch.update(doc(db, 'products', claim.productId), {
        damagedQty: increment(claim.qty),
        updatedAt: serverTimestamp(),
      });
    } else if (resolution === 'credited' && claim.dealerId && creditAmount > 0) {
      batch.update(doc(db, 'dealers', claim.dealerId), {
        currentDue: increment(-creditAmount),
        updatedAt: serverTimestamp(),
      });
    }

    await batch.commit();
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, `rma_claims/${claim.id}`);
  }
}

// ------------------------------------------------------------------
// Explicit Sample Business Data Seeder (Tenant-Isolated)
// ------------------------------------------------------------------
export async function seedSampleErpData(
  orgId: string,
  uid: string,
  userName: string,
  businessType?: BusinessType
): Promise<void> {
  const pfx = `${orgId}_`.replace(/[^a-zA-Z0-9_-]/g, '_');
  const dataset = getCategoryDemoDataset(businessType);
  try {
    const batch = writeBatch(db);

    const productIds = dataset.products.map((_, idx) => `${pfx}demo_prod_${idx + 1}`);
    dataset.products.forEach((p, idx) => {
      batch.set(doc(db, 'products', productIds[idx]), {
        ...p,
        orgId,
        createdBy: uid,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    });

    const dealerIds = dataset.dealers.map((_, idx) => `${pfx}demo_dlr_${idx + 1}`);
    dataset.dealers.forEach((d, idx) => {
      batch.set(doc(db, 'dealers', dealerIds[idx]), {
        ...d,
        orgId,
        createdBy: uid,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    });

    const p1 = dataset.products[0];
    const p3 = dataset.products[2];
    const p1Id = productIds[0];
    const p3Id = productIds[2];
    const d1 = dataset.dealers[0];
    const d1Id = dealerIds[0];

    batch.set(doc(db, 'shipments', `${pfx}demo_ship_1`), {
      orgId,
      shipmentNo: dataset.shipment.shipmentNo,
      supplierName: dataset.shipment.supplierName,
      supplierCity: dataset.shipment.supplierCity,
      shippingMode: dataset.shipment.shippingMode,
      cargoAgent: dataset.shipment.cargoAgent,
      rmbRate: dataset.shipment.rmbRate,
      weightKg: dataset.shipment.weightKg,
      freightCostBdt: dataset.shipment.freightCostBdt,
      customsOtherBdt: dataset.shipment.customsOtherBdt,
      totalGoodsRmb: dataset.shipment.totalGoodsRmb,
      totalLandedBdt: dataset.shipment.totalLandedBdt,
      status: 'in_transit',
      items: [
        {
          productId: p1Id,
          sku: p1.sku,
          modelName: p1.modelName,
          qualityGrade: p1.qualityGrade,
          qtyOrdered: dataset.shipment.qtyOrderedA,
          qtyReceived: 0,
          qtyDamaged: 0,
          unitRmb: dataset.shipment.unitRmbA,
          allocatedCostBdt: p1.landedCostBdt,
        },
        {
          productId: p3Id,
          sku: p3.sku,
          modelName: p3.modelName,
          qualityGrade: p3.qualityGrade,
          qtyOrdered: dataset.shipment.qtyOrderedB,
          qtyReceived: 0,
          qtyDamaged: 0,
          unitRmb: dataset.shipment.unitRmbB,
          allocatedCostBdt: p3.landedCostBdt,
        },
      ],
      notes: dataset.shipment.notes,
      createdBy: uid,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });

    const lineTotalA = dataset.memo.qtyA * p3.wholesalePrice;
    const lineTotalB = dataset.memo.qtyB * p1.wholesalePrice;
    const subtotal = lineTotalA + lineTotalB;
    const totalLandedCost =
      dataset.memo.qtyA * p3.landedCostBdt + dataset.memo.qtyB * p1.landedCostBdt;
    const netBill = Math.max(0, subtotal - dataset.memo.discount + dataset.memo.courierCharge);
    const paidAmount = Math.min(netBill, dataset.memo.paidAmount);
    const dueAmount = Math.max(0, netBill - paidAmount);
    const previousDue = Math.max(0, d1.currentDue - dueAmount);
    const grandTotal = netBill + previousDue;

    batch.set(doc(db, 'sales', `${pfx}demo_memo_1`), {
      orgId,
      memoNo: dataset.memo.memoNo,
      saleType: dataset.memo.saleType,
      customerId: d1Id,
      customerName: d1.name,
      customerShop: d1.shopName,
      customerPhone: d1.phone,
      district: d1.district,
      courierName: d1.preferredCourier,
      courierSlipNo: dataset.memo.courierSlipNo,
      cartonCount: dataset.memo.cartonCount,
      courierConditionAmount: dueAmount,
      items: [
        {
          productId: p3Id,
          sku: p3.sku,
          barcode: p3.barcode,
          modelName: p3.modelName,
          brand: p3.brand,
          qualityGrade: p3.qualityGrade,
          partType: p3.partType,
          qty: dataset.memo.qtyA,
          unitPrice: p3.wholesalePrice,
          landedCost: p3.landedCostBdt,
          lineTotal: lineTotalA,
          warrantyDays: p3.warrantyDays,
        },
        {
          productId: p1Id,
          sku: p1.sku,
          barcode: p1.barcode,
          modelName: p1.modelName,
          brand: p1.brand,
          qualityGrade: p1.qualityGrade,
          partType: p1.partType,
          qty: dataset.memo.qtyB,
          unitPrice: p1.wholesalePrice,
          landedCost: p1.landedCostBdt,
          lineTotal: lineTotalB,
          warrantyDays: p1.warrantyDays,
        },
      ],
      subtotal,
      discount: dataset.memo.discount,
      courierCharge: dataset.memo.courierCharge,
      previousDue,
      grandTotal,
      paidAmount,
      dueAmount: grandTotal - paidAmount,
      totalLandedCost,
      paymentMethod: 'bKash',
      paymentStatus: paidAmount >= grandTotal ? 'paid' : paidAmount > 0 ? 'partial' : 'due',
      notes: dataset.memo.notes,
      createdBy: uid,
      createdByName: userName,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });

    batch.set(doc(db, 'rma_claims', `${pfx}demo_rma_1`), {
      orgId,
      claimNo: dataset.rma.claimNo,
      memoNo: dataset.memo.memoNo,
      dealerId: d1Id,
      customerName: d1.shopName,
      productId: p3Id,
      productName: p3.modelName,
      sku: p3.sku,
      qty: 1,
      issueType: dataset.rma.issueType,
      sealIntact: dataset.rma.sealIntact,
      notPasted: dataset.rma.notPasted,
      resolution: 'pending',
      notes: dataset.rma.notes,
      createdBy: uid,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });

    batch.set(doc(db, 'ledger_entries', `${pfx}demo_ldg_1`), {
      orgId,
      entryType: 'expense',
      dealerId: '',
      dealerName: '',
      category: dataset.expense.category,
      amount: dataset.expense.amount,
      paymentMethod: 'Cash',
      referenceNo: dataset.expense.referenceNo,
      notes: dataset.expense.notes,
      createdBy: uid,
      createdByName: userName,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });

    await batch.commit();
    await clearDeltaCacheForOrg(orgId);
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, 'seed_sample_data');
  }
}

const DEMO_SAMPLE_DEFINITIONS: ReadonlyArray<{ col: string; suffix: string }> = [
  // Category-aware demo record IDs
  { col: 'products', suffix: 'demo_prod_1' },
  { col: 'products', suffix: 'demo_prod_2' },
  { col: 'products', suffix: 'demo_prod_3' },
  { col: 'products', suffix: 'demo_prod_4' },
  { col: 'products', suffix: 'demo_prod_5' },
  { col: 'products', suffix: 'demo_prod_6' },
  { col: 'dealers', suffix: 'demo_dlr_1' },
  { col: 'dealers', suffix: 'demo_dlr_2' },
  { col: 'dealers', suffix: 'demo_dlr_3' },
  { col: 'dealers', suffix: 'demo_dlr_4' },
  { col: 'shipments', suffix: 'demo_ship_1' },
  { col: 'sales', suffix: 'demo_memo_1' },
  { col: 'rma_claims', suffix: 'demo_rma_1' },
  { col: 'ledger_entries', suffix: 'demo_ldg_1' },
  // Legacy mobile-parts demo IDs (backward compatibility)
  { col: 'products', suffix: 'prod_sam_a54_sp' },
  { col: 'products', suffix: 'prod_ip14p_soft' },
  { col: 'products', suffix: 'prod_redmi_n12_incell' },
  { col: 'products', suffix: 'prod_vivo_y21_og' },
  { col: 'products', suffix: 'prod_oppo_a17_tft' },
  { col: 'products', suffix: 'prod_sam_a14_touch' },
  { col: 'dealers', suffix: 'dlr_bogura_01' },
  { col: 'dealers', suffix: 'dlr_ctg_02' },
  { col: 'dealers', suffix: 'dlr_sylhet_03' },
  { col: 'dealers', suffix: 'dlr_rajshahi_04' },
  { col: 'shipments', suffix: 'ship_cn_2026_089' },
  { col: 'sales', suffix: 'memo_sample_1001' },
  { col: 'rma_claims', suffix: 'rma_sample_01' },
  { col: 'ledger_entries', suffix: 'ldg_sample_01' },
];

export function isDemoSampleDocId(id: string): boolean {
  return DEMO_SAMPLE_DEFINITIONS.some((item) => id.endsWith(`_${item.suffix}`));
}

export async function deleteDemoErpData(
  orgId: string,
  uid: string,
  userName: string
): Promise<{ deletedCount: number }> {
  const pfx = `${orgId}_`.replace(/[^a-zA-Z0-9_-]/g, '_');
  try {
    const snaps = await Promise.all(
      DEMO_SAMPLE_DEFINITIONS.map((item) =>
        getDoc(doc(db, item.col, `${pfx}${item.suffix}`)).catch(() => null)
      )
    );
    const existingSnaps = snaps.filter((s): s is NonNullable<typeof s> => Boolean(s && s.exists()));
    if (existingSnaps.length === 0) {
      return { deletedCount: 0 };
    }

    const batch = writeBatch(db);
    for (const s of existingSnaps) {
      batch.delete(s.ref);
    }
    appendAuditToBatch(batch, {
      orgId,
      actorUid: uid,
      actorName: userName,
      action: 'DELETE_DEMO_DATA',
      targetName: 'Sample / Demo Records',
      details: `Permanently deleted ${existingSnaps.length} demo/example records.`,
    });
    await batch.commit();
    await clearDeltaCacheForOrg(orgId);
    return { deletedCount: existingSnaps.length };
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, 'delete_demo_data');
  }
}

const STORE_RESET_COLLECTIONS = [
  'products',
  'dealers',
  'sales',
  'shipments',
  'rma_claims',
  'ledger_entries',
  'suppliers',
  'purchases',
  'purchase_returns',
  'payrolls',
  'cash_closings',
  'branches',
  'stock_transfers',
  'stock_adjustments',
  'stock_movements',
  'purchase_orders',
  'product_bundles',
  'quotations',
  'sale_returns',
  'staff_attendance',
  'staff_targets',
  'expense_budgets',
  'recurring_expenses',
  'partners',
  'partner_transactions',
  'courier_settlements',
  'period_locks',
  'pdc_cheques',
  'contra_entries',
  'fx_contracts',
  'commission_slabs',
  'price_rules',
] as const;

export async function deleteAllStoreBusinessData(
  orgId: string,
  uid: string,
  userName: string
): Promise<{ deletedCount: number; skippedReceivedShipments: number }> {
  try {
    const snapshots = await Promise.all(
      STORE_RESET_COLLECTIONS.map((colName) =>
        getDocs(query(collection(db, colName), where('orgId', '==', orgId), limit(500)))
      )
    );

    const refsToDelete: ReturnType<typeof doc>[] = [];
    let skippedReceivedShipments = 0;

    snapshots.forEach((snap, idx) => {
      const colName = STORE_RESET_COLLECTIONS[idx];
      snap.docs.forEach((d) => {
        if (
          colName === 'shipments' &&
          d.data()?.status === 'received' &&
          !d.id.endsWith('_ship_cn_2026_089')
        ) {
          skippedReceivedShipments += 1;
          return;
        }
        refsToDelete.push(d.ref);
      });
    });

    for (let i = 0; i < refsToDelete.length; i += 450) {
      const chunk = refsToDelete.slice(i, i + 450);
      const batch = writeBatch(db);
      for (const ref of chunk) {
        batch.delete(ref);
      }
      await batch.commit();
    }

    if (refsToDelete.length > 0) {
      await clearDeltaCacheForOrg(orgId);
      await writeAuditLogBestEffort({
        orgId,
        actorUid: uid,
        actorName: userName,
        action: 'CLEAR_ALL_STORE_DATA',
        targetName: 'All Store Business Data',
        details: `Permanently cleared ${refsToDelete.length} store records.`,
      });
    }

    return { deletedCount: refsToDelete.length, skippedReceivedShipments };
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, 'clear_all_store_data');
  }
}

export interface FullShopBackupPayload {
  filename: string;
  jsonString: string;
  exportedAt: string;
  counts: Record<string, number>;
}

export interface BackupFallbackSnapshot {
  products?: Product[];
  dealers?: Dealer[];
  sales?: SaleMemo[];
  shipments?: ChinaShipment[];
  rmaClaims?: RmaClaim[];
  ledgerEntries?: LedgerTransaction[];
  suppliers?: Supplier[];
  purchases?: LocalPurchase[];
  purchaseReturns?: PurchaseReturn[];
  payrolls?: StaffPayroll[];
  cashClosings?: CashClosing[];
  branches?: Branch[];
  stockTransfers?: StockTransfer[];
  stockAdjustments?: StockAdjustment[];
  stockMovements?: StockMovement[];
  purchaseOrders?: PurchaseOrder[];
  productBundles?: ProductBundle[];
  quotations?: Quotation[];
  saleReturns?: SaleReturn[];
  recurringExpenses?: RecurringExpense[];
  partners?: Partner[];
  partnerTransactions?: PartnerTransaction[];
  courierSettlements?: CourierSettlement[];
  periodLocks?: AccountingPeriodLock[];
  pdcCheques?: PdcCheque[];
  contraEntries?: ContraEntry[];
  fxContracts?: FxContract[];
  commissionSlabs?: CommissionSlab[];
  priceRules?: PriceBookRule[];
}

export async function buildFullShopBackupPayload(
  orgId: string,
  settings: StoreSettings,
  fallback?: BackupFallbackSnapshot
): Promise<FullShopBackupPayload> {
  const [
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
    quotations,
    saleReturns,
    recurringExpenses,
    partners,
    partnerTransactions,
    courierSettlements,
    periodLocks,
    pdcCheques,
    contraEntries,
    fxContracts,
    commissionSlabs,
    priceRules,
  ] = await Promise.all([
    fetchProducts(orgId, 1000).catch(() => fallback?.products || []),
    fetchDealers(orgId, 1000).catch(() => fallback?.dealers || []),
    fetchSales(orgId, 1000).catch(() => fallback?.sales || []),
    fetchShipments(orgId, 500).catch(() => fallback?.shipments || []),
    fetchRmaClaims(orgId, 500).catch(() => fallback?.rmaClaims || []),
    fetchLedgerEntries(orgId, 1000).catch(() => fallback?.ledgerEntries || []),
    fetchSuppliers(orgId, 500).catch(() => fallback?.suppliers || []),
    fetchLocalPurchases(orgId, 500).catch(() => fallback?.purchases || []),
    fetchPurchaseReturns(orgId, 500).catch(() => fallback?.purchaseReturns || []),
    fetchPayrolls(orgId, 500).catch(() => fallback?.payrolls || []),
    fetchCashClosings(orgId, 500).catch(() => fallback?.cashClosings || []),
    fetchBranches(orgId, 100).catch(() => fallback?.branches || []),
    fetchStockTransfers(orgId, 500).catch(() => fallback?.stockTransfers || []),
    fetchStockAdjustments(orgId, 1000).catch(() => fallback?.stockAdjustments || []),
    fetchStockMovements(orgId, 2000).catch(() => fallback?.stockMovements || []),
    fetchPurchaseOrders(orgId, 500).catch(() => fallback?.purchaseOrders || []),
    fetchProductBundles(orgId, 500).catch(() => fallback?.productBundles || []),
    fetchQuotations(orgId).catch(() => fallback?.quotations || []),
    fetchSaleReturns(orgId).catch(() => fallback?.saleReturns || []),
    fetchRecurringExpenses(orgId).catch(() => fallback?.recurringExpenses || []),
    fetchPartners(orgId).catch(() => fallback?.partners || []),
    fetchPartnerTransactions(orgId).catch(() => fallback?.partnerTransactions || []),
    fetchCourierSettlements(orgId).catch(() => fallback?.courierSettlements || []),
    fetchPeriodLocks(orgId).catch(() => fallback?.periodLocks || []),
    fetchPdcCheques(orgId).catch(() => fallback?.pdcCheques || []),
    fetchContraEntries(orgId).catch(() => fallback?.contraEntries || []),
    fetchFxContracts(orgId).catch(() => fallback?.fxContracts || []),
    fetchCommissionSlabs(orgId).catch(() => fallback?.commissionSlabs || []),
    fetchPriceRules(orgId).catch(() => fallback?.priceRules || []),
  ]);

  const exportedAt = new Date().toISOString();
  const counts = {
    products: products.length,
    dealers: dealers.length,
    sales: sales.length,
    shipments: shipments.length,
    rmaClaims: rmaClaims.length,
    ledgerEntries: ledgerEntries.length,
    suppliers: suppliers.length,
    purchases: purchases.length,
    purchaseReturns: purchaseReturns.length,
    payrolls: payrolls.length,
    cashClosings: cashClosings.length,
    branches: branches.length,
    stockTransfers: stockTransfers.length,
    stockAdjustments: stockAdjustments.length,
    stockMovements: stockMovements.length,
    purchaseOrders: purchaseOrders.length,
    productBundles: productBundles.length,
    quotations: quotations.length,
    saleReturns: saleReturns.length,
    recurringExpenses: recurringExpenses.length,
    partners: partners.length,
    partnerTransactions: partnerTransactions.length,
    courierSettlements: courierSettlements.length,
    periodLocks: periodLocks.length,
    pdcCheques: pdcCheques.length,
    contraEntries: contraEntries.length,
    fxContracts: fxContracts.length,
    commissionSlabs: commissionSlabs.length,
    priceRules: priceRules.length,
  };

  const backup = {
    exportedAt,
    orgId,
    shopName: settings.shopName,
    settings: { ...settings, adminOverridePinHash: '' },
    counts,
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
    quotations,
    saleReturns,
    recurringExpenses,
    partners,
    partnerTransactions,
    courierSettlements,
    periodLocks,
    pdcCheques,
    contraEntries,
    fxContracts,
    commissionSlabs,
    priceRules,
  };

  const safeName = settings.shopName.toLowerCase().replace(/[^a-z0-9]+/g, '_') || orgId;
  const filename = `${safeName}_master_backup.json`;

  return {
    filename,
    jsonString: JSON.stringify(backup, null, 2),
    exportedAt,
    counts,
  };
}

function triggerJsonFileDownload(filename: string, jsonString: string): void {
  const blob = new Blob([jsonString], {
    type: 'application/json;charset=utf-8',
  });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  a.rel = 'noopener noreferrer';
  a.style.display = 'none';
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  // Delay revocation so browsers/Electron/iframes have time to start the blob download
  window.setTimeout(() => URL.revokeObjectURL(url), 15000);
}

export async function downloadFullShopBackupJson(
  orgId: string,
  settings: StoreSettings,
  fallback?: BackupFallbackSnapshot
): Promise<{ filename: string; counts: Record<string, number>; jsonString: string }> {
  const payload = await buildFullShopBackupPayload(orgId, settings, fallback);
  triggerJsonFileDownload(payload.filename, payload.jsonString);
  return { filename: payload.filename, counts: payload.counts, jsonString: payload.jsonString };
}

const MERGE_BACKUP_KEYS = [
  'products',
  'dealers',
  'sales',
  'shipments',
  'rmaClaims',
  'ledgerEntries',
  'suppliers',
  'purchases',
  'purchaseReturns',
  'payrolls',
  'cashClosings',
  'branches',
  'stockTransfers',
  'stockAdjustments',
  'stockMovements',
  'purchaseOrders',
  'productBundles',
] as const;

function getBackupRecordKey(item: unknown, fallbackIdx: number): string {
  if (item && typeof item === 'object') {
    const rec = item as Record<string, unknown>;
    if (typeof rec.id === 'string' && rec.id.trim()) return `id:${rec.id}`;
    if (typeof rec.memoNo === 'string' && rec.memoNo.trim()) return `memo:${rec.memoNo}`;
    if (typeof rec.sku === 'string' && rec.sku.trim()) return `sku:${rec.sku}`;
    if (typeof rec.shipmentNo === 'string' && rec.shipmentNo.trim()) return `shp:${rec.shipmentNo}`;
    if (typeof rec.claimNo === 'string' && rec.claimNo.trim()) return `rma:${rec.claimNo}`;
    if (typeof rec.invoiceNo === 'string' && rec.invoiceNo.trim()) return `inv:${rec.invoiceNo}`;
  }
  return `idx:${fallbackIdx}`;
}

export async function mergeAndDownloadShopBackupJson(params: {
  orgId: string;
  settings: StoreSettings;
  previousFile: File;
  fallback?: BackupFallbackSnapshot;
}): Promise<{
  filename: string;
  counts: Record<string, number>;
  addedRecords: number;
  updatedRecords: number;
  mergeCount: number;
  jsonString: string;
}> {
  const { orgId, settings, previousFile, fallback } = params;
  const previousText = await previousFile.text();
  let previousRaw: Record<string, unknown>;
  try {
    previousRaw = JSON.parse(previousText) as Record<string, unknown>;
  } catch {
    throw new Error('Invalid JSON backup file. Please select a valid HishabDesk backup (.json).');
  }

  if (!previousRaw || typeof previousRaw !== 'object') {
    throw new Error('Invalid HishabDesk backup file format.');
  }

  const currentPayload = await buildFullShopBackupPayload(orgId, settings, fallback);
  const currentRaw = JSON.parse(currentPayload.jsonString) as Record<string, unknown>;

  let addedRecords = 0;
  let updatedRecords = 0;
  const mergedCollections: Record<string, unknown[]> = {};
  const counts: Record<string, number> = {};

  for (const key of MERGE_BACKUP_KEYS) {
    const prevList = Array.isArray(previousRaw[key]) ? (previousRaw[key] as unknown[]) : [];
    const currList = Array.isArray(currentRaw[key]) ? (currentRaw[key] as unknown[]) : [];
    const mergedMap = new Map<string, unknown>();

    prevList.forEach((item, idx) => {
      mergedMap.set(getBackupRecordKey(item, idx), item);
    });
    currList.forEach((item, idx) => {
      const k = getBackupRecordKey(item, idx);
      if (mergedMap.has(k)) updatedRecords += 1;
      else addedRecords += 1;
      mergedMap.set(k, item);
    });

    const combined = Array.from(mergedMap.values());
    mergedCollections[key] = combined;
    counts[key] = combined.length;
  }

  const mergeCount = (Number(previousRaw.mergeCount) || 1) + 1;
  const nowIso = String(currentRaw.exportedAt || new Date().toISOString());

  const mergedPayload = {
    exportedAt: nowIso,
    firstBackedUpAt: previousRaw.firstBackedUpAt || previousRaw.exportedAt || nowIso,
    lastMergedAt: nowIso,
    mergeCount,
    orgId,
    shopName: settings.shopName,
    settings: {
      ...((previousRaw.settings as Record<string, unknown>) || {}),
      ...((currentRaw.settings as Record<string, unknown>) || {}),
    },
    counts,
    ...mergedCollections,
  };

  const mergedJsonString = JSON.stringify(mergedPayload, null, 2);
  triggerJsonFileDownload(currentPayload.filename, mergedJsonString);

  return {
    filename: currentPayload.filename,
    counts,
    addedRecords,
    updatedRecords,
    mergeCount,
    jsonString: mergedJsonString,
  };
}

// ------------------------------------------------------------------
// Bulk CSV Importers for Multi-Business ERP Sections
// ------------------------------------------------------------------

const VALID_DEALER_TIERS: DealerTier[] = ['District Wholesale', 'Sub-Dealer', 'Technician'];
const VALID_SALE_PAYMENT_METHODS: PaymentMethod[] = [
  'Cash',
  'bKash',
  'Nagad',
  'Rocket',
  'UPI',
  'Paytm / PhonePe',
  'JazzCash',
  'Easypaisa',
  'Bank Transfer',
  'Card',
  'Due / Credit',
  'Mixed',
];
const VALID_LEDGER_METHODS: LedgerPaymentMethod[] = [
  'Cash',
  'bKash',
  'Nagad',
  'Rocket',
  'UPI',
  'JazzCash',
  'Easypaisa',
  'Bank Transfer',
  'Courier Condition',
];
const VALID_SHIPPING_MODES: ShippingMode[] = [
  'Air Express',
  'Air Cargo',
  'Sea Freight',
  'Hand Carry',
];
const VALID_SHIPMENT_STATUSES: ShipmentStatus[] = [
  'ordered',
  'in_transit',
  'customs',
  'received',
];

function normalizePhoneStrict(raw: string): string {
  const trimmed = (raw || '').trim();
  if (trimmed.length >= 6) return trimmed.slice(0, 30);
  return '01700000000';
}

export async function saveDealersBulk(
  orgId: string,
  uid: string,
  rows: Array<{
    name: string;
    shopName: string;
    phone: string;
    district: string;
    address?: string;
    preferredCourier?: string;
    tier?: string;
    creditLimit?: number;
    currentDue?: number;
    totalPurchased?: number;
    dueDate?: string;
  }>
): Promise<number> {
  if (rows.length === 0) return 0;
  let saved = 0;
  const chunkSize = 400;
  try {
    for (let i = 0; i < rows.length; i += chunkSize) {
      const chunk = rows.slice(i, i + chunkSize);
      const batch = writeBatch(db);
      for (const r of chunk) {
        const cleanName = (r.name || r.shopName || '').trim().slice(0, 120);
        if (!cleanName) continue;
        const cleanShop = (r.shopName || cleanName).trim().slice(0, 140);
        const tier =
          VALID_DEALER_TIERS.find((t) => t.toLowerCase() === (r.tier || '').trim().toLowerCase()) ||
          'District Wholesale';
        const id = makeId('dlr');
        batch.set(doc(db, 'dealers', id), {
          orgId,
          name: cleanName,
          shopName: cleanShop,
          phone: normalizePhoneStrict(r.phone),
          district: (r.district || 'Dhaka').trim().slice(0, 60) || 'Dhaka',
          address: (r.address || '').trim().slice(0, 250),
          preferredCourier: (r.preferredCourier || 'Sundarban Courier').trim().slice(0, 80),
          tier,
          creditLimit: Math.max(0, Number(r.creditLimit) || 0),
          currentDue: Number(r.currentDue) || 0,
          totalPurchased: Math.max(0, Number(r.totalPurchased) || 0),
          dueDate: (r.dueDate || '').trim().slice(0, 20),
          createdBy: uid,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
        saved += 1;
      }
      await batch.commit();
    }
    return saved;
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, 'dealers_bulk');
  }
}

export async function saveSuppliersBulk(
  orgId: string,
  uid: string,
  rows: Array<{
    name: string;
    shopName: string;
    phone: string;
    address?: string;
    notes?: string;
    currentDue?: number;
    totalPurchased?: number;
  }>
): Promise<number> {
  if (rows.length === 0) return 0;
  let saved = 0;
  const chunkSize = 400;
  try {
    for (let i = 0; i < rows.length; i += chunkSize) {
      const chunk = rows.slice(i, i + chunkSize);
      const batch = writeBatch(db);
      for (const r of chunk) {
        const cleanName = (r.name || r.shopName || '').trim().slice(0, 120);
        if (!cleanName) continue;
        const cleanShop = (r.shopName || cleanName).trim().slice(0, 140);
        const id = makeId('sup');
        batch.set(doc(db, 'suppliers', id), {
          orgId,
          name: cleanName,
          shopName: cleanShop,
          phone: normalizePhoneStrict(r.phone),
          address: (r.address || '').trim().slice(0, 250),
          notes: (r.notes || '').trim().slice(0, 300),
          currentDue: Number(r.currentDue) || 0,
          totalPurchased: Math.max(0, Number(r.totalPurchased) || 0),
          createdBy: uid,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
        saved += 1;
      }
      await batch.commit();
    }
    return saved;
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, 'suppliers_bulk');
  }
}

export async function savePurchasesBulk(
  orgId: string,
  uid: string,
  userName: string,
  rows: Array<{
    invoiceNo: string;
    supplierName: string;
    itemName?: string;
    qty?: number;
    unitCostBdt?: number;
    discount?: number;
    paidAmount?: number;
    paymentMethod?: string;
    notes?: string;
  }>
): Promise<number> {
  if (rows.length === 0) return 0;
  let saved = 0;
  const chunkSize = 400;
  try {
    for (let i = 0; i < rows.length; i += chunkSize) {
      const chunk = rows.slice(i, i + chunkSize);
      const batch = writeBatch(db);
      for (const r of chunk) {
        const inv = (r.invoiceNo || `PB-${Math.floor(1000 + Math.random() * 8999)}`).trim().slice(0, 40);
        const supName = (r.supplierName || '').trim().slice(0, 140);
        if (!supName || inv.length < 2) continue;
        const qty = Math.max(1, Math.round(Number(r.qty) || 1));
        const unitCost = Math.max(0, Number(r.unitCostBdt) || 0);
        const subtotal = qty * unitCost;
        const discount = Math.max(0, Number(r.discount) || 0);
        const grandTotal = Math.max(0, subtotal - discount);
        const paidAmount = Math.max(0, Number(r.paidAmount) || 0);
        const dueAmount = grandTotal - paidAmount;
        const paymentMethod =
          VALID_LEDGER_METHODS.find((m) => m.toLowerCase() === (r.paymentMethod || '').trim().toLowerCase()) ||
          'Cash';
        const id = makeId('pur');
        batch.set(doc(db, 'purchases', id), {
          orgId,
          invoiceNo: inv,
          supplierId: 'csv_import_supplier',
          supplierName: supName,
          items: [
            {
              productId: 'csv_import',
              sku: 'CSV-ITEM',
              modelName: (r.itemName || 'Imported Purchase Item').trim().slice(0, 120),
              brand: 'Imported',
              qualityGrade: 'Standard',
              qty,
              unitCostBdt: unitCost,
              lineTotal: subtotal,
            },
          ],
          subtotal,
          discount,
          grandTotal,
          paidAmount,
          dueAmount,
          paymentMethod,
          notes: (r.notes || 'CSV Import').trim().slice(0, 300),
          createdBy: uid,
          createdByName: (userName || 'Admin').slice(0, 120),
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
        saved += 1;
      }
      await batch.commit();
    }
    return saved;
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, 'purchases_bulk');
  }
}

export async function saveSalesBulk(
  orgId: string,
  uid: string,
  userName: string,
  rows: Array<{
    memoNo: string;
    saleType?: string;
    customerName: string;
    customerShop?: string;
    customerPhone?: string;
    district?: string;
    itemName?: string;
    qty?: number;
    unitPrice?: number;
    discount?: number;
    courierCharge?: number;
    paidAmount?: number;
    paymentMethod?: string;
    notes?: string;
  }>
): Promise<number> {
  if (rows.length === 0) return 0;
  let saved = 0;
  const chunkSize = 400;
  try {
    for (let i = 0; i < rows.length; i += chunkSize) {
      const chunk = rows.slice(i, i + chunkSize);
      const batch = writeBatch(db);
      for (const r of chunk) {
        const memoNo = (r.memoNo || `IMP-${Math.floor(1000 + Math.random() * 8999)}`).trim().slice(0, 40);
        const customerName = (r.customerName || r.customerShop || 'Walk-in Customer').trim().slice(0, 120);
        if (memoNo.length < 3 || !customerName) continue;
        const saleType: 'wholesale' | 'retail' =
          (r.saleType || '').toLowerCase().includes('whole') ? 'wholesale' : 'retail';
        const qty = Math.max(1, Math.round(Number(r.qty) || 1));
        const unitPrice = Math.max(0, Number(r.unitPrice) || 0);
        const subtotal = qty * unitPrice;
        const discount = Math.max(0, Number(r.discount) || 0);
        const courierCharge = Math.max(0, Number(r.courierCharge) || 0);
        const grandTotal = Math.max(0, subtotal - discount + courierCharge);
        const paidAmount = Math.max(0, Number(r.paidAmount) || 0);
        const dueAmount = Math.max(0, grandTotal - paidAmount);
        const paymentStatus: 'paid' | 'partial' | 'due' =
          dueAmount <= 0 ? 'paid' : paidAmount > 0 ? 'partial' : 'due';
        const paymentMethod =
          VALID_SALE_PAYMENT_METHODS.find(
            (m) => m.toLowerCase() === (r.paymentMethod || '').trim().toLowerCase()
          ) || 'Cash';
        const id = makeId('sale');
        batch.set(doc(db, 'sales', id), {
          orgId,
          memoNo,
          saleType,
          customerName,
          customerShop: (r.customerShop || '').trim().slice(0, 140),
          customerPhone: (r.customerPhone || '').trim().slice(0, 30),
          district: (r.district || '').trim().slice(0, 60),
          items: [
            {
              productId: 'csv_import',
              sku: 'CSV-ITEM',
              brand: 'Imported',
              modelName: (r.itemName || 'Imported Sale Item').trim().slice(0, 120),
              qualityGrade: 'Standard',
              partType: 'General',
              qty,
              unitPrice,
              landedCost: 0,
              warrantyDays: 0,
              lineTotal: subtotal,
            },
          ],
          subtotal,
          discount,
          courierCharge,
          previousDue: 0,
          grandTotal,
          paidAmount,
          dueAmount,
          totalLandedCost: 0,
          paymentMethod,
          paymentStatus,
          notes: (r.notes || 'CSV Import').trim().slice(0, 300),
          createdBy: uid,
          createdByName: (userName || 'Admin').slice(0, 120),
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
        saved += 1;
      }
      await batch.commit();
    }
    return saved;
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, 'sales_bulk');
  }
}

export async function saveShipmentsBulk(
  orgId: string,
  uid: string,
  rows: Array<{
    shipmentNo: string;
    supplierName: string;
    supplierCity?: string;
    shippingMode?: string;
    cargoAgent?: string;
    rmbRate?: number;
    weightKg?: number;
    freightCostBdt?: number;
    customsOtherBdt?: number;
    totalGoodsRmb?: number;
    itemName?: string;
    qtyOrdered?: number;
    status?: string;
    notes?: string;
  }>
): Promise<number> {
  if (rows.length === 0) return 0;
  let saved = 0;
  const chunkSize = 400;
  try {
    for (let i = 0; i < rows.length; i += chunkSize) {
      const chunk = rows.slice(i, i + chunkSize);
      const batch = writeBatch(db);
      for (const r of chunk) {
        const shipNo = (r.shipmentNo || `LOT-${Math.floor(100 + Math.random() * 899)}`).trim().slice(0, 40);
        const supName = (r.supplierName || '').trim().slice(0, 120);
        if (shipNo.length < 3 || !supName) continue;
        const rmbRate = Number(r.rmbRate) > 0 ? Number(r.rmbRate) : 17.2;
        const weightKg = Math.max(0, Number(r.weightKg) || 0);
        const freightCostBdt = Math.max(0, Number(r.freightCostBdt) || 0);
        const customsOtherBdt = Math.max(0, Number(r.customsOtherBdt) || 0);
        const totalGoodsRmb = Math.max(0, Number(r.totalGoodsRmb) || 0);
        const totalLandedBdt = Math.max(0, Math.round(totalGoodsRmb * rmbRate + freightCostBdt + customsOtherBdt));
        const shippingMode =
          VALID_SHIPPING_MODES.find((m) => m.toLowerCase() === (r.shippingMode || '').trim().toLowerCase()) ||
          'Air Express';
        const status =
          VALID_SHIPMENT_STATUSES.find((s) => s.toLowerCase() === (r.status || '').trim().toLowerCase()) ||
          'ordered';
        const qtyOrdered = Math.max(1, Math.round(Number(r.qtyOrdered) || 1));
        const id = makeId('ship');
        batch.set(doc(db, 'shipments', id), {
          orgId,
          shipmentNo: shipNo,
          supplierName: supName,
          supplierCity: (r.supplierCity || '').trim().slice(0, 80),
          shippingMode,
          cargoAgent: (r.cargoAgent || '').trim().slice(0, 100),
          rmbRate,
          weightKg,
          freightCostBdt,
          customsOtherBdt,
          totalGoodsRmb,
          totalLandedBdt,
          status,
          items: [
            {
              productId: 'csv_import',
              sku: 'CSV-LOT',
              modelName: (r.itemName || 'Imported Lot Item').trim().slice(0, 120),
              qualityGrade: 'Standard',
              qtyOrdered,
              qtyReceived: status === 'received' ? qtyOrdered : 0,
              qtyDamaged: 0,
              unitRmb: qtyOrdered > 0 ? Number((totalGoodsRmb / qtyOrdered).toFixed(2)) : 0,
              allocatedCostBdt: qtyOrdered > 0 ? Math.round(totalLandedBdt / qtyOrdered) : 0,
            },
          ],
          notes: (r.notes || 'CSV Import').trim().slice(0, 300),
          createdBy: uid,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
        saved += 1;
      }
      await batch.commit();
    }
    return saved;
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, 'shipments_bulk');
  }
}

export async function saveRmaClaimsBulk(
  orgId: string,
  uid: string,
  rows: Array<{
    claimNo: string;
    memoNo?: string;
    customerName: string;
    productName: string;
    sku?: string;
    qty?: number;
    issueType?: string;
    sealIntact?: boolean;
    notPasted?: boolean;
    resolution?: string;
    notes?: string;
  }>
): Promise<number> {
  if (rows.length === 0) return 0;
  const validResolutions: RmaResolution[] = ['pending', 'replaced', 'credited', 'china_return', 'rejected'];
  let saved = 0;
  const chunkSize = 400;
  try {
    for (let i = 0; i < rows.length; i += chunkSize) {
      const chunk = rows.slice(i, i + chunkSize);
      const batch = writeBatch(db);
      for (const r of chunk) {
        const claimNo = (r.claimNo || `RMA-${Math.floor(1000 + Math.random() * 8999)}`).trim().slice(0, 40);
        const customerName = (r.customerName || 'Walk-in Customer').trim().slice(0, 120);
        const productName = (r.productName || '').trim().slice(0, 140);
        if (claimNo.length < 3 || !customerName || !productName) continue;
        const resolution =
          validResolutions.find((x) => x === (r.resolution || '').trim().toLowerCase().replace(/\s+/g, '_')) ||
          'pending';
        const id = makeId('rma');
        batch.set(doc(db, 'rma_claims', id), {
          orgId,
          claimNo,
          memoNo: (r.memoNo || '').trim().slice(0, 40),
          customerName,
          productId: 'csv_import',
          productName,
          sku: (r.sku || '').trim().slice(0, 64),
          qty: Math.min(1000, Math.max(1, Math.round(Number(r.qty) || 1))),
          issueType: (r.issueType || 'Return Request').trim().slice(0, 60) || 'Return Request',
          sealIntact: r.sealIntact !== false,
          notPasted: r.notPasted !== false,
          resolution,
          notes: (r.notes || 'CSV Import').trim().slice(0, 300),
          createdBy: uid,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
        saved += 1;
      }
      await batch.commit();
    }
    return saved;
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, 'rma_claims_bulk');
  }
}

export async function saveLedgerEntriesBulk(
  orgId: string,
  uid: string,
  userName: string,
  rows: Array<{
    entryType?: string;
    partyName?: string;
    category: string;
    amount: number;
    paymentMethod?: string;
    referenceNo?: string;
    notes?: string;
  }>
): Promise<number> {
  if (rows.length === 0) return 0;
  const validTypes: LedgerEntryType[] = [
    'dealer_payment',
    'expense',
    'cash_adjustment',
    'supplier_payment',
    'salary_payout',
  ];
  let saved = 0;
  const chunkSize = 400;
  try {
    for (let i = 0; i < rows.length; i += chunkSize) {
      const chunk = rows.slice(i, i + chunkSize);
      const batch = writeBatch(db);
      for (const r of chunk) {
        const amount = Number(r.amount) || 0;
        const category = (r.category || '').trim().slice(0, 80);
        if (amount <= 0 || !category) continue;
        const rawType = (r.entryType || 'expense').trim().toLowerCase().replace(/\s+/g, '_');
        const entryType: LedgerEntryType =
          validTypes.find((t) => t === rawType) ||
          (rawType.includes('due') || rawType.includes('dealer') || rawType.includes('collect')
            ? 'dealer_payment'
            : rawType.includes('sup')
            ? 'supplier_payment'
            : rawType.includes('sal')
            ? 'salary_payout'
            : rawType.includes('cash') || rawType.includes('adj')
            ? 'cash_adjustment'
            : 'expense');
        const paymentMethod =
          VALID_LEDGER_METHODS.find((m) => m.toLowerCase() === (r.paymentMethod || '').trim().toLowerCase()) ||
          'Cash';
        const partyName = (r.partyName || '').trim().slice(0, 120);
        const id = makeId('led');
        const docData: Record<string, unknown> = {
          orgId,
          entryType,
          category,
          amount,
          paymentMethod,
          referenceNo: (r.referenceNo || '').trim().slice(0, 80),
          notes: (r.notes || 'CSV Import').trim().slice(0, 250),
          createdBy: uid,
          createdByName: (userName || 'Admin').slice(0, 120),
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        };
        if (entryType === 'dealer_payment' && partyName) docData.dealerName = partyName;
        if (partyName) docData.partyName = partyName;
        batch.set(doc(db, 'ledger_entries', id), docData);
        saved += 1;
      }
      await batch.commit();
    }
    return saved;
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, 'ledger_entries_bulk');
  }
}

export interface MemoScanStockInRow {
  matchedProductId?: string;
  sku: string;
  barcode?: string;
  brand: string;
  modelName: string;
  partType: string;
  qualityGrade: string;
  baseUnit?: string;
  qty: number;
  unitCostBdt: number;
  wholesalePrice: number;
  retailPrice: number;
}

export async function applyMemoScanStockIn(params: {
  orgId: string;
  uid: string;
  userName: string;
  supplierId?: string;
  supplierName?: string;
  invoiceNo?: string;
  discount?: number;
  paidAmount?: number;
  paymentMethod?: LedgerPaymentMethod;
  notes?: string;
  recordPurchaseBill?: boolean;
  updateExistingSalePrices?: boolean;
  rows: MemoScanStockInRow[];
  currentProducts: Product[];
}): Promise<{ createdCount: number; updatedCount: number; totalUnitsAdded: number; purchaseId?: string }> {
  const {
    orgId,
    uid,
    userName,
    supplierId,
    supplierName = '',
    invoiceNo = '',
    discount = 0,
    paidAmount = 0,
    paymentMethod = 'Cash',
    notes = '',
    recordPurchaseBill = false,
    updateExistingSalePrices = false,
    rows,
    currentProducts,
  } = params;

  const validRows = rows.filter((r) => r.modelName.trim().length > 0 && Math.round(r.qty) > 0);
  if (validRows.length === 0) {
    return { createdCount: 0, updatedCount: 0, totalUnitsAdded: 0 };
  }

  const prodMap = new Map(currentProducts.map((p) => [p.id, p]));
  const refNo = invoiceNo.trim().slice(0, 40) || `SCAN-${Date.now().toString().slice(-6)}`;
  const cleanSupplier = supplierName.trim().slice(0, 120);

  let createdCount = 0;
  let updatedCount = 0;
  let totalUnitsAdded = 0;
  const purchaseItems: LocalPurchaseItem[] = [];

  const runningStockMap = new Map<string, number>();
  const runningCostMap = new Map<string, number>();

  // Process in chunks of 180 rows (2 writes per row = 360 ops < 500 Firestore batch limit)
  const chunkSize = 180;
  try {
    for (let i = 0; i < validRows.length; i += chunkSize) {
      const chunk = validRows.slice(i, i + chunkSize);
      const batch = writeBatch(db);
      const batchProductAgg = new Map<
        string,
        {
          totalQty: number;
          weightedCost: number;
          wholesalePrice?: number;
          retailPrice?: number;
        }
      >();

      for (const row of chunk) {
        const qty = Math.max(1, Math.round(Number(row.qty) || 1));
        const unitCost = Math.max(0, Math.round(Number(row.unitCostBdt) || 0));
        const wholesalePrice = Math.max(0, Math.round(Number(row.wholesalePrice) || Math.round(unitCost * 1.15)));
        const retailPrice = Math.max(0, Math.round(Number(row.retailPrice) || Math.round(unitCost * 1.3)));
        const brand = (row.brand.trim() || 'Generic').slice(0, 60);
        const modelName = row.modelName.trim().slice(0, 140);
        const cleanSkuRaw = row.sku.trim().slice(0, 64);
        const baseUnit = (row.baseUnit || 'pcs').trim().slice(0, 24) || 'pcs';
        const partType = (row.partType || 'General').trim().slice(0, 60) || 'General';
        const qualityGrade = (row.qualityGrade || 'Standard').trim().slice(0, 60) || 'Standard';

        const existing = row.matchedProductId ? prodMap.get(row.matchedProductId) : undefined;
        totalUnitsAdded += qty;

        if (existing) {
          const oldQty = runningStockMap.has(existing.id)
            ? runningStockMap.get(existing.id)!
            : Math.max(0, existing.stockQty || 0);
          const oldCost = runningCostMap.has(existing.id)
            ? runningCostMap.get(existing.id)!
            : Math.max(0, existing.landedCostBdt || 0);
          const newBalance = oldQty + qty;
          const weightedCost =
            newBalance > 0 && unitCost > 0
              ? Math.round((oldQty * oldCost + qty * unitCost) / newBalance)
              : oldCost || unitCost;

          runningStockMap.set(existing.id, newBalance);
          runningCostMap.set(existing.id, weightedCost);

          const prevAgg = batchProductAgg.get(existing.id);
          batchProductAgg.set(existing.id, {
            totalQty: (prevAgg?.totalQty || 0) + qty,
            weightedCost,
            ...(updateExistingSalePrices && wholesalePrice > 0
              ? { wholesalePrice }
              : prevAgg?.wholesalePrice !== undefined
              ? { wholesalePrice: prevAgg.wholesalePrice }
              : {}),
            ...(updateExistingSalePrices && retailPrice > 0
              ? { retailPrice }
              : prevAgg?.retailPrice !== undefined
              ? { retailPrice: prevAgg.retailPrice }
              : {}),
          });

          appendStockMovementToBatch(batch, {
            orgId,
            productId: existing.id,
            sku: existing.sku,
            modelName: existing.modelName,
            movementType: 'purchase',
            qtyDelta: qty,
            balanceAfter: newBalance,
            referenceNo: refNo,
            note: `Memo Photo Scan${cleanSupplier ? ` · ${cleanSupplier}` : ''}`,
            actorName: userName,
            createdBy: uid,
          });
          purchaseItems.push({
            productId: existing.id,
            sku: existing.sku,
            modelName: existing.modelName,
            brand: existing.brand,
            qualityGrade: existing.qualityGrade,
            qty,
            unitCostBdt: unitCost,
            lineTotal: qty * unitCost,
          });
          updatedCount += 1;
        } else {
          const newId = makeId('prod');
          const fallbackSku = `SCN-${Date.now().toString().slice(-4)}${Math.floor(10 + Math.random() * 89)}-${createdCount + 1}`;
          const finalSku = (cleanSkuRaw.length >= 2 ? cleanSkuRaw : fallbackSku).slice(0, 64);
          const finalBarcode = ((row.barcode || '').trim() || finalSku).slice(0, 64);

          batch.set(doc(db, 'products', newId), {
            orgId,
            sku: finalSku,
            barcode: finalBarcode.length >= 2 ? finalBarcode : `${finalBarcode}01`,
            brand,
            modelName,
            partType,
            qualityGrade,
            colorVariant: 'Black',
            rackLocation: '',
            chinaPriceRmb: 0,
            landedCostBdt: unitCost,
            wholesalePrice,
            dealerMinPrice: wholesalePrice,
            retailPrice,
            stockQty: qty,
            damagedQty: 0,
            reorderLevel: 5,
            warrantyDays: 7,
            batchNo: '',
            expiryDate: '',
            trackSerial: false,
            baseUnit,
            purchaseUnit: '',
            unitConversionFactor: 1,
            supplierName: cleanSupplier.slice(0, 100),
            createdBy: uid,
            createdAt: serverTimestamp(),
            updatedAt: serverTimestamp(),
          });

          appendStockMovementToBatch(batch, {
            orgId,
            productId: newId,
            sku: finalSku,
            modelName,
            movementType: 'purchase',
            qtyDelta: qty,
            balanceAfter: qty,
            referenceNo: refNo,
            note: `Memo Photo Scan (New SKU)${cleanSupplier ? ` · ${cleanSupplier}` : ''}`,
            actorName: userName,
            createdBy: uid,
          });

          purchaseItems.push({
            productId: newId,
            sku: finalSku,
            modelName,
            brand,
            qualityGrade,
            qty,
            unitCostBdt: unitCost,
            lineTotal: qty * unitCost,
          });
          createdCount += 1;
        }
      }

      for (const [productId, agg] of batchProductAgg.entries()) {
        const updatePayload: Record<string, unknown> = {
          stockQty: increment(agg.totalQty),
          landedCostBdt: agg.weightedCost,
          updatedAt: serverTimestamp(),
        };
        if (agg.wholesalePrice !== undefined) updatePayload.wholesalePrice = agg.wholesalePrice;
        if (agg.retailPrice !== undefined) updatePayload.retailPrice = agg.retailPrice;
        batch.update(doc(db, 'products', productId), updatePayload);
      }

      await batch.commit();
    }

    let purchaseId: string | undefined;
    const finalBatch = writeBatch(db);
    const savedBillItems = purchaseItems.slice(0, 100);
    const billTruncatedNote =
      purchaseItems.length > 100
        ? ` [First 100 of ${purchaseItems.length} rows listed on bill; all ${purchaseItems.length} rows added to stock.]`
        : '';
    const subtotal = savedBillItems.reduce((sum, it) => sum + it.lineTotal, 0);
    const cleanDiscount = Math.max(0, Math.round(Number(discount) || 0));
    const grandTotal = Math.max(0, subtotal - cleanDiscount);
    const cleanPaid = Math.min(grandTotal, Math.max(0, Math.round(Number(paidAmount) || 0)));
    const dueAmount = Math.max(0, grandTotal - cleanPaid);

    if (recordPurchaseBill && supplierId) {
      purchaseId = makeId('pur');
      finalBatch.set(doc(db, 'purchases', purchaseId), {
        orgId,
        invoiceNo: refNo,
        supplierId,
        supplierName: cleanSupplier || 'Local Supplier',
        items: savedBillItems,
        subtotal,
        discount: cleanDiscount,
        grandTotal,
        paidAmount: cleanPaid,
        dueAmount,
        paymentMethod,
        notes: `${notes || `Auto-stocked from purchase memo photo (${createdCount} new, ${updatedCount} restocked)`}${billTruncatedNote}`.slice(0, 300),
        createdBy: uid,
        createdByName: (userName || 'Admin').slice(0, 120),
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });

      finalBatch.update(doc(db, 'suppliers', supplierId), {
        totalPurchased: increment(grandTotal),
        currentDue: increment(dueAmount),
        updatedAt: serverTimestamp(),
      });

      if (cleanPaid > 0) {
        finalBatch.set(doc(db, 'ledger_entries', makeId('ldg')), {
          orgId,
          entryType: 'supplier_payment',
          dealerId: '',
          dealerName: '',
          partyId: supplierId,
          partyName: cleanSupplier || 'Local Supplier',
          category: 'Memo Scan Stock Purchase',
          amount: cleanPaid,
          paymentMethod,
          referenceNo: refNo,
          notes: (notes || `Memo Photo Scan Bill ${refNo}`).slice(0, 250),
          createdBy: uid,
          createdByName: (userName || 'Admin').slice(0, 120),
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
      }
    }

    appendAuditToBatch(finalBatch, {
      orgId,
      actorUid: uid,
      actorName: userName || 'Admin',
      action: 'MEMO_PHOTO_STOCK_IN',
      targetName: purchaseId || refNo,
      details: `Memo scan ${refNo}: ${createdCount} new SKU(s), ${updatedCount} restocked, ${totalUnitsAdded} total unit(s).`,
    });

    await finalBatch.commit();
    return { createdCount, updatedCount, totalUnitsAdded, purchaseId };
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, 'memo_scan_stock_in');
  }
}

export type AccountDeletionStep =
  | 'reauth'
  | 'deleting_data'
  | 'deleting_shop'
  | 'deleting_auth'
  | 'done';

async function deleteDocsByOrgInChunks(colName: string, orgId: string): Promise<number> {
  let deleted = 0;
  // Repeat in bounded chunks so stores with >450 documents are fully removed.
  for (let round = 0; round < 20; round++) {
    const snap = await getDocs(
      query(collection(db, colName), where('orgId', '==', orgId), limit(450))
    );
    if (snap.empty) break;
    const batch = writeBatch(db);
    snap.docs.forEach((d) => batch.delete(d.ref));
    await batch.commit();
    deleted += snap.size;
    if (snap.size < 450) break;
  }
  return deleted;
}

/**
 * Permanently deletes the current user's account and — when the user is the
 * owner of a tenant shop (`shop_${uid}`) — wipes all shop collections, staff
 * links, settings, shop record, user profile, and Firebase Auth user so the
 * same Gmail can immediately register a brand-new account.
 */
export async function deleteAccountAndAllData(
  orgId: string,
  uid: string,
  onStep?: (step: AccountDeletionStep) => void
): Promise<{ deletedDocs: number; isOwnerDelete: boolean }> {
  const currentUser = auth.currentUser;
  if (!currentUser || currentUser.uid !== uid) {
    throw new Error('No matching signed-in account found. Please sign in again.');
  }
  if (isSuperAdminEmail(currentUser.email)) {
    throw new Error('Platform owner Super Admin account cannot be self-deleted.');
  }

  const isOwnerDelete = orgId === `shop_${uid}` && orgId !== 'default_store';

  // Step 1: Re-authenticate FIRST before wiping any Firestore record.
  // If the user cancels the Google popup, zero data is lost.
  onStep?.('reauth');
  const reauthProvider = new GoogleAuthProvider();
  if (currentUser.email) {
    reauthProvider.setCustomParameters({
      login_hint: currentUser.email,
      prompt: 'select_account',
    });
  }
  await reauthenticateWithPopup(currentUser, reauthProvider);

  let deletedDocs = 0;

  // Step 2: Wipe all shop-scoped collections if this user owns the shop.
  if (isOwnerDelete) {
    onStep?.('deleting_data');
    const ownerCollections = [...STORE_RESET_COLLECTIONS, 'audit_logs', 'invites'];
    for (const colName of ownerCollections) {
      deletedDocs += await deleteDocsByOrgInChunks(colName, orgId);
    }

    // Remove other staff member profiles attached to this shop (keep owner doc until last).
    for (let round = 0; round < 5; round++) {
      const usersSnap = await getDocs(
        query(collection(db, 'users'), where('orgId', '==', orgId), limit(450))
      );
      const otherUsers = usersSnap.docs.filter((d) => d.id !== uid);
      if (otherUsers.length === 0) break;
      const batch = writeBatch(db);
      otherUsers.forEach((d) => {
        batch.delete(d.ref);
        batch.delete(doc(db, 'admins', d.id));
      });
      await batch.commit();
      deletedDocs += otherUsers.length;
      if (usersSnap.size < 450) break;
    }

    // Step 3: Remove store settings, admin marker, and tenant shop document.
    onStep?.('deleting_shop');
    try {
      await deleteDoc(doc(db, 'settings', orgId));
      deletedDocs += 1;
    } catch {
      // ignore if already absent
    }
    try {
      await deleteDoc(doc(db, 'admins', uid));
      deletedDocs += 1;
    } catch {
      // ignore if absent
    }
    try {
      await deleteDoc(doc(db, 'shops', orgId));
      deletedDocs += 1;
    } catch {
      // ignore if absent
    }
  } else {
    onStep?.('deleting_shop');
    try {
      await deleteDoc(doc(db, 'admins', uid));
      deletedDocs += 1;
    } catch {
      // ignore if absent
    }
  }

  // Step 4: Remove the user's own profile document.
  await deleteDoc(doc(db, 'users', uid));
  deletedDocs += 1;

  // Step 5: Delete the Firebase Auth account so the exact same Gmail can register fresh.
  onStep?.('deleting_auth');
  try {
    await deleteUser(currentUser);
  } catch (err) {
    const code = (err as { code?: string })?.code || '';
    if (code === 'auth/requires-recent-login') {
      await reauthenticateWithPopup(currentUser, reauthProvider);
      await deleteUser(currentUser);
    } else {
      throw err;
    }
  }

  clearGoogleAccessToken();
  try {
    await signOut(auth);
  } catch {
    // deleteUser already signs out in most browsers
  }

  onStep?.('done');
  return { deletedDocs, isOwnerDelete };
}

// =====================================================================
// Quotations / Estimates
// =====================================================================

export async function fetchQuotations(orgId: string): Promise<Quotation[]> {
  try {
    const q = query(collection(db, 'quotations'), where('orgId', '==', orgId), limit(300));
    const snap = await getDocs(q);
    return snap.docs
      .map((d) => ({ id: d.id, ...(d.data() as Omit<Quotation, 'id'>) }))
      .sort((a, b) => tsMillis(b.createdAt) - tsMillis(a.createdAt));
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, 'quotations');
  }
}

export async function createQuotation(
  params: Omit<Quotation, 'id' | 'createdAt' | 'updatedAt'>
): Promise<string> {
  const id = makeId('qtn');
  const payload: Record<string, unknown> = {
    orgId: params.orgId,
    quoteNo: params.quoteNo.trim().slice(0, 40),
    saleType: params.saleType,
    customerName: params.customerName.trim().slice(0, 120) || 'Walk-in Customer',
    items: params.items.slice(0, 100),
    subtotal: Math.max(0, Number(params.subtotal) || 0),
    discount: Math.max(0, Number(params.discount) || 0),
    courierCharge: Math.max(0, Number(params.courierCharge) || 0),
    grandTotal: Math.max(0, Number(params.grandTotal) || 0),
    status: params.status || 'draft',
    createdBy: params.createdBy,
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  };
  if (params.branchId) payload.branchId = params.branchId.slice(0, 128);
  if (params.branchName) payload.branchName = params.branchName.slice(0, 100);
  if (params.customerId) payload.customerId = params.customerId.slice(0, 128);
  if (params.customerShop) payload.customerShop = params.customerShop.trim().slice(0, 140);
  if (params.customerPhone) payload.customerPhone = params.customerPhone.trim().slice(0, 30);
  if (params.district) payload.district = params.district.trim().slice(0, 60);
  if (typeof params.vatPercent === 'number' && params.vatPercent >= 0) {
    payload.vatPercent = Math.min(50, params.vatPercent);
  }
  if (typeof params.vatAmount === 'number' && params.vatAmount >= 0) {
    payload.vatAmount = params.vatAmount;
  }
  if (params.validUntil) payload.validUntil = params.validUntil.trim().slice(0, 20);
  if (params.notes) payload.notes = params.notes.trim().slice(0, 400);
  if (params.createdByName) payload.createdByName = params.createdByName.trim().slice(0, 120);

  try {
    await setDoc(doc(db, 'quotations', id), payload);
    return id;
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, `quotations/${id}`);
  }
}

export async function updateQuotationStatus(
  quoteId: string,
  status: QuotationStatus,
  convertedMemoNo?: string
): Promise<void> {
  const patch: Record<string, unknown> = {
    status,
    updatedAt: serverTimestamp(),
  };
  if (convertedMemoNo) {
    patch.convertedMemoNo = convertedMemoNo.trim().slice(0, 40);
  }
  try {
    await updateDoc(doc(db, 'quotations', quoteId), patch);
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, `quotations/${quoteId}`);
  }
}

export async function deleteQuotation(quoteId: string): Promise<void> {
  try {
    await deleteDoc(doc(db, 'quotations', quoteId));
    removeDocByIdFromDeltaCache('quotations', quoteId);
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, `quotations/${quoteId}`);
  }
}

// =====================================================================
// Staff Attendance & Sales Targets / Commission
// =====================================================================

export async function fetchStaffAttendance(orgId: string): Promise<StaffAttendance[]> {
  try {
    const q = query(collection(db, 'staff_attendance'), where('orgId', '==', orgId), limit(500));
    const snap = await getDocs(q);
    return snap.docs
      .map((d) => ({ id: d.id, ...(d.data() as Omit<StaffAttendance, 'id'>) }))
      .sort((a, b) => b.date.localeCompare(a.date) || a.staffName.localeCompare(b.staffName));
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, 'staff_attendance');
  }
}

export async function upsertStaffAttendance(params: {
  orgId: string;
  staffUid: string;
  staffName: string;
  date: string; // YYYY-MM-DD
  status: AttendanceStatus;
  checkInTime?: string;
  checkOutTime?: string;
  note?: string;
  actorUid: string;
}): Promise<string> {
  const safeDate = params.date.slice(0, 10);
  const id = `${params.orgId}_${params.staffUid}_${safeDate}`.replace(/[^a-zA-Z0-9_-]/g, '_').slice(0, 128);
  const ref = doc(db, 'staff_attendance', id);
  try {
    const existingSnap = await getDoc(ref);
    const payload: Record<string, unknown> = {
      orgId: params.orgId,
      staffUid: params.staffUid,
      staffName: params.staffName.trim().slice(0, 120) || 'Staff',
      date: safeDate,
      status: params.status,
      updatedAt: serverTimestamp(),
    };
    if (params.checkInTime) payload.checkInTime = params.checkInTime.trim().slice(0, 10);
    if (params.checkOutTime) payload.checkOutTime = params.checkOutTime.trim().slice(0, 10);
    if (params.note) payload.note = params.note.trim().slice(0, 200);

    if (existingSnap.exists()) {
      const prev = existingSnap.data() as StaffAttendance;
      payload.createdBy = prev.createdBy;
      payload.createdAt = prev.createdAt || serverTimestamp();
      if (!payload.checkInTime && prev.checkInTime) payload.checkInTime = prev.checkInTime;
      if (!payload.checkOutTime && prev.checkOutTime) payload.checkOutTime = prev.checkOutTime;
      await updateDoc(ref, payload);
    } else {
      payload.createdBy = params.actorUid;
      payload.createdAt = serverTimestamp();
      await setDoc(ref, payload);
    }
    return id;
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, `staff_attendance/${id}`);
  }
}

export async function deleteStaffAttendance(attId: string): Promise<void> {
  try {
    await deleteDoc(doc(db, 'staff_attendance', attId));
    removeDocByIdFromDeltaCache('staff_attendance', attId);
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, `staff_attendance/${attId}`);
  }
}

export async function fetchStaffTargets(orgId: string): Promise<StaffTarget[]> {
  try {
    const q = query(collection(db, 'staff_targets'), where('orgId', '==', orgId), limit(300));
    const snap = await getDocs(q);
    return snap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<StaffTarget, 'id'>) }));
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, 'staff_targets');
  }
}

export async function upsertStaffTarget(params: {
  orgId: string;
  staffUid: string;
  staffName: string;
  month: string; // YYYY-MM
  dailyTargetBdt: number;
  monthlyTargetBdt: number;
  commissionPct: number;
  notes?: string;
  updatedBy: string;
}): Promise<string> {
  const safeMonth = params.month.slice(0, 7);
  const id = `${params.orgId}_${params.staffUid}_${safeMonth}`.replace(/[^a-zA-Z0-9_-]/g, '_').slice(0, 128);
  const ref = doc(db, 'staff_targets', id);
  try {
    const existingSnap = await getDoc(ref);
    const payload: Record<string, unknown> = {
      orgId: params.orgId,
      staffUid: params.staffUid,
      staffName: params.staffName.trim().slice(0, 120) || 'Staff',
      month: safeMonth,
      dailyTargetBdt: Math.max(0, Number(params.dailyTargetBdt) || 0),
      monthlyTargetBdt: Math.max(0, Number(params.monthlyTargetBdt) || 0),
      commissionPct: Math.min(50, Math.max(0, Number(params.commissionPct) || 0)),
      updatedBy: params.updatedBy,
      updatedAt: serverTimestamp(),
    };
    if (params.notes) payload.notes = params.notes.trim().slice(0, 200);
    if (existingSnap.exists()) {
      const prev = existingSnap.data() as StaffTarget;
      payload.createdAt = prev.createdAt || serverTimestamp();
      await updateDoc(ref, payload);
    } else {
      payload.createdAt = serverTimestamp();
      await setDoc(ref, payload);
    }
    return id;
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, `staff_targets/${id}`);
  }
}

// =====================================================================
// Monthly Expense Budgets
// =====================================================================

export async function fetchExpenseBudgets(orgId: string): Promise<ExpenseBudget[]> {
  try {
    const q = query(collection(db, 'expense_budgets'), where('orgId', '==', orgId), limit(60));
    const snap = await getDocs(q);
    return snap.docs
      .map((d) => ({ id: d.id, ...(d.data() as Omit<ExpenseBudget, 'id'>) }))
      .sort((a, b) => b.month.localeCompare(a.month));
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, 'expense_budgets');
  }
}

export async function upsertExpenseBudget(params: {
  orgId: string;
  month: string; // YYYY-MM
  totalBudgetBdt: number;
  categoryLimits: Record<string, number>;
  notes?: string;
  updatedBy: string;
}): Promise<string> {
  const safeMonth = params.month.slice(0, 7);
  const id = `${params.orgId}_${safeMonth}`.replace(/[^a-zA-Z0-9_-]/g, '_').slice(0, 128);
  const ref = doc(db, 'expense_budgets', id);
  const cleanLimits: Record<string, number> = {};
  Object.entries(params.categoryLimits || {})
    .slice(0, 25)
    .forEach(([k, v]) => {
      const num = Math.max(0, Number(v) || 0);
      if (k.trim() && num > 0) cleanLimits[k.trim().slice(0, 60)] = num;
    });

  try {
    const existingSnap = await getDoc(ref);
    const payload: Record<string, unknown> = {
      orgId: params.orgId,
      month: safeMonth,
      totalBudgetBdt: Math.max(0, Number(params.totalBudgetBdt) || 0),
      categoryLimits: cleanLimits,
      updatedBy: params.updatedBy,
      updatedAt: serverTimestamp(),
    };
    if (params.notes) payload.notes = params.notes.trim().slice(0, 300);
    if (existingSnap.exists()) {
      const prev = existingSnap.data() as ExpenseBudget;
      payload.createdAt = prev.createdAt || serverTimestamp();
      await updateDoc(ref, payload);
    } else {
      payload.createdAt = serverTimestamp();
      await setDoc(ref, payload);
    }
    return id;
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, `expense_budgets/${id}`);
  }
}

// ------------------------------------------------------------------
// Partial Sales Returns & Credit Notes
// ------------------------------------------------------------------
export async function fetchSaleReturns(orgId: string, maxRows = 200): Promise<SaleReturn[]> {
  try {
    const q = query(
      collection(db, 'sale_returns'),
      where('orgId', '==', orgId),
      limit(maxRows)
    );
    const snap = await getDocs(q);
    return snap.docs
      .map((d) => ({ id: d.id, ...(d.data() as Omit<SaleReturn, 'id'>) }))
      .sort((a, b) => (b.createdAt?.toMillis?.() || 0) - (a.createdAt?.toMillis?.() || 0));
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, 'sale_returns');
  }
}

export async function createSaleReturnAndCreditNote(params: {
  orgId: string;
  uid: string;
  userName: string;
  sale: SaleMemo;
  items: SaleReturnItem[];
  settlement: SaleReturnSettlement;
  refundMethod?: LedgerPaymentMethod;
  reason?: string;
  notes?: string;
  currentProducts: Product[];
  dealer?: Dealer;
}): Promise<SaleReturn> {
  const { orgId, uid, userName, sale, items, settlement, refundMethod, reason, notes, currentProducts, dealer } = params;
  const retId = makeId('cn');
  const creditNoteNo = `CN-${Date.now().toString().slice(-6)}`;
  if (!items || items.length === 0) {
    throw new Error('Select at least 1 item to return.');
  }
  const totalAmount = Math.max(
    0,
    Math.round(items.reduce((sum, it) => sum + Math.max(0, Number(it.lineTotal) || 0), 0))
  );
  if (totalAmount <= 0) {
    throw new Error('Return total must be greater than zero.');
  }
  const prodMap = new Map(currentProducts.map((p) => [p.id, p]));
  const batch = writeBatch(db);

  const payload: Record<string, unknown> = {
    orgId,
    creditNoteNo,
    saleId: sale.id,
    memoNo: sale.memoNo,
    customerName: (sale.customerName || 'Walk-in Customer').trim().slice(0, 140),
    items: items.slice(0, 100),
    totalAmount,
    settlement,
    createdBy: uid,
    createdByName: (userName || 'Staff').slice(0, 120),
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  };
  if (sale.branchId) payload.branchId = sale.branchId.slice(0, 128);
  if (sale.branchName) payload.branchName = sale.branchName.slice(0, 100);
  if (sale.customerId) payload.customerId = sale.customerId.slice(0, 128);
  if (sale.customerPhone) payload.customerPhone = sale.customerPhone.slice(0, 30);
  if (refundMethod) payload.refundMethod = refundMethod;
  if (reason?.trim()) payload.reason = reason.trim().slice(0, 120);
  if (notes?.trim()) payload.notes = notes.trim().slice(0, 300);

  batch.set(doc(db, 'sale_returns', retId), payload);

  // Aggregate by productId so duplicate lines never overwrite branchStocks or balanceAfter
  const retAgg = new Map<string, { qty: number; sku: string; modelName: string }>();
  for (const it of items) {
    const qty = Math.max(0, Math.round(Number(it.qty) || 0));
    if (qty <= 0 || !it.productId || it.productId.startsWith('bundle_')) continue;
    const prev = retAgg.get(it.productId) || { qty: 0, sku: it.sku, modelName: it.modelName };
    prev.qty += qty;
    retAgg.set(it.productId, prev);
  }

  // Restore inventory stock & log stock_movements
  for (const [productId, agg] of retAgg.entries()) {
    const prod = prodMap.get(productId);
    if (!prod) continue;
    const nextStock = Math.max(0, (prod.stockQty || 0) + agg.qty);
    const prodPatch: Record<string, unknown> = {
      stockQty: increment(agg.qty),
      updatedAt: serverTimestamp(),
    };
    if (sale.branchId) {
      const nextBranchStocks: Record<string, number> = { ...(prod.branchStocks || {}) };
      nextBranchStocks[sale.branchId] = Math.max(0, (Number(nextBranchStocks[sale.branchId]) || 0) + agg.qty);
      prodPatch.branchStocks = nextBranchStocks;
    }
    batch.update(doc(db, 'products', prod.id), prodPatch);

    const movId = makeId('mov');
    batch.set(doc(db, 'stock_movements', movId), {
      orgId,
      productId: prod.id,
      sku: (agg.sku || prod.sku).slice(0, 64),
      modelName: (agg.modelName || prod.modelName).slice(0, 140),
      movementType: 'sale_return',
      qtyDelta: agg.qty,
      balanceAfter: nextStock,
      referenceNo: creditNoteNo.slice(0, 60),
      note: `Return from ${sale.memoNo}${reason ? ` · ${reason}` : ''}`.slice(0, 240),
      actorName: (userName || 'Staff').slice(0, 120),
      createdBy: uid,
      createdAt: serverTimestamp(),
    });
  }

  // Financial settlement (atomic increment prevents overwriting concurrent dealer payments)
  if (settlement === 'reduce_due' && dealer && totalAmount > 0) {
    batch.update(doc(db, 'dealers', dealer.id), {
      currentDue: increment(-totalAmount),
      updatedAt: serverTimestamp(),
    });
  } else if (settlement === 'cash_refund' && totalAmount > 0) {
    const ldgId = makeId('ldg');
    const ldgPayload: Record<string, unknown> = {
      orgId,
      entryType: 'expense',
      category: 'Sales Return Refund',
      amount: totalAmount,
      paymentMethod: refundMethod || 'Cash',
      partyName: (sale.customerName || 'Customer').slice(0, 120),
      referenceNo: creditNoteNo,
      notes: `Credit Note ${creditNoteNo} for memo ${sale.memoNo}`.slice(0, 250),
      createdBy: uid,
      createdByName: (userName || 'Staff').slice(0, 120),
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    };
    if (dealer) {
      ldgPayload.dealerId = dealer.id;
      ldgPayload.dealerName = dealer.name.slice(0, 120);
    }
    batch.set(doc(db, 'ledger_entries', ldgId), ldgPayload);
  }

  try {
    await batch.commit();
    return {
      id: retId,
      orgId,
      creditNoteNo,
      saleId: sale.id,
      memoNo: sale.memoNo,
      branchId: sale.branchId,
      branchName: sale.branchName,
      customerId: sale.customerId,
      customerName: sale.customerName,
      customerPhone: sale.customerPhone,
      items,
      totalAmount,
      settlement,
      refundMethod,
      reason,
      notes,
      createdBy: uid,
      createdByName: userName,
    };
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, `sale_returns/${retId}`);
  }
}

export async function deleteSaleReturn(retId: string): Promise<void> {
  try {
    await deleteDoc(doc(db, 'sale_returns', retId));
    removeDocByIdFromDeltaCache('sale_returns', retId);
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, `sale_returns/${retId}`);
  }
}

// ------------------------------------------------------------------
// Recurring Expenses & 1-Click Bill Recording
// ------------------------------------------------------------------
export function advanceRecurringDate(currentDateStr: string, freq: RecurringFrequency): string {
  const parts = currentDateStr.split('-').map((n) => Number(n));
  const valid = parts.length === 3 && parts.every((n) => Number.isFinite(n) && n > 0);
  const now = new Date();
  let year = valid ? parts[0] : now.getFullYear();
  let monthIdx = valid ? parts[1] - 1 : now.getMonth();
  const day = valid ? parts[2] : now.getDate();

  if (freq === 'weekly') {
    const dt = new Date(year, monthIdx, day + 7);
    return `${dt.getFullYear()}-${String(dt.getMonth() + 1).padStart(2, '0')}-${String(dt.getDate()).padStart(2, '0')}`;
  }

  if (freq === 'yearly') {
    year += 1;
  } else {
    monthIdx += 1;
    year += Math.floor(monthIdx / 12);
    monthIdx = ((monthIdx % 12) + 12) % 12;
  }
  // Clamp day so Jan 31 + 1 month => Feb 28/29 instead of overflowing into March
  const lastDayOfTargetMonth = new Date(year, monthIdx + 1, 0).getDate();
  const clampedDay = Math.min(day, lastDayOfTargetMonth);
  return `${year}-${String(monthIdx + 1).padStart(2, '0')}-${String(clampedDay).padStart(2, '0')}`;
}

export async function fetchRecurringExpenses(
  orgId: string,
  maxRows = 100
): Promise<RecurringExpense[]> {
  try {
    const q = query(
      collection(db, 'recurring_expenses'),
      where('orgId', '==', orgId),
      limit(maxRows)
    );
    const snap = await getDocs(q);
    return snap.docs
      .map((d) => ({ id: d.id, ...(d.data() as Omit<RecurringExpense, 'id'>) }))
      .sort((a, b) => (a.nextDueDate || '').localeCompare(b.nextDueDate || ''));
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, 'recurring_expenses');
  }
}

export async function saveRecurringExpense(
  orgId: string,
  input: Omit<RecurringExpense, 'id' | 'orgId' | 'createdAt' | 'updatedAt'>,
  existingId?: string
): Promise<string> {
  const id = existingId || makeId('rec');
  const cleanAmount = Math.round((Number(input.amount) || 0) * 100) / 100;
  if (cleanAmount <= 0) {
    throw new Error('Recurring bill amount must be greater than zero.');
  }
  const basePayload: Record<string, unknown> = {
    orgId,
    title: input.title.trim().slice(0, 120),
    category: input.category.trim().slice(0, 80),
    amount: cleanAmount,
    paymentMethod: input.paymentMethod,
    frequency: input.frequency,
    nextDueDate: input.nextDueDate.trim().slice(0, 10),
    active: Boolean(input.active),
    updatedAt: serverTimestamp(),
  };
  if (input.lastPaidDate) basePayload.lastPaidDate = input.lastPaidDate.trim().slice(0, 10);
  if (input.notes?.trim()) basePayload.notes = input.notes.trim().slice(0, 300);

  try {
    if (existingId) {
      await updateDoc(doc(db, 'recurring_expenses', existingId), basePayload);
    } else {
      await setDoc(doc(db, 'recurring_expenses', id), {
        ...basePayload,
        createdBy: input.createdBy,
        createdAt: serverTimestamp(),
      });
    }
    return id;
  } catch (err) {
    handleFirestoreError(
      err,
      existingId ? OperationType.UPDATE : OperationType.CREATE,
      `recurring_expenses/${id}`
    );
  }
}

export async function deleteRecurringExpense(recId: string): Promise<void> {
  try {
    await deleteDoc(doc(db, 'recurring_expenses', recId));
    removeDocByIdFromDeltaCache('recurring_expenses', recId);
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, `recurring_expenses/${recId}`);
  }
}

export async function payRecurringExpenseNow(params: {
  orgId: string;
  uid: string;
  userName: string;
  expense: RecurringExpense;
}): Promise<string> {
  const { orgId, uid, userName, expense } = params;
  const today = new Date();
  const todayStr = `${today.getFullYear()}-${String(today.getMonth() + 1).padStart(2, '0')}-${String(today.getDate()).padStart(2, '0')}`;
  const cleanAmount = Math.round((Number(expense.amount) || 0) * 100) / 100;
  if (cleanAmount <= 0) {
    throw new Error('Recurring bill amount must be greater than zero.');
  }
  const nextDue = advanceRecurringDate(expense.nextDueDate || todayStr, expense.frequency);
  const ldgId = makeId('ldg');
  const batch = writeBatch(db);

  batch.set(doc(db, 'ledger_entries', ldgId), {
    orgId,
    entryType: 'expense',
    category: expense.category.slice(0, 80),
    amount: cleanAmount,
    paymentMethod: expense.paymentMethod,
    partyName: expense.title.slice(0, 120),
    referenceNo: `REC-${todayStr}`,
    notes: `${expense.title} (${expense.frequency})${expense.notes ? ` · ${expense.notes}` : ''}`.slice(0, 250),
    createdBy: uid,
    createdByName: (userName || 'Admin').slice(0, 120),
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  });

  batch.update(doc(db, 'recurring_expenses', expense.id), {
    lastPaidDate: todayStr,
    nextDueDate: nextDue,
    updatedAt: serverTimestamp(),
  });

  try {
    await batch.commit();
    return nextDue;
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, `recurring_expenses/${expense.id}`);
  }
}

// ------------------------------------------------------------------
// Partner Capital / Equity & Profit Distribution Ledger (Admin-only)
// ------------------------------------------------------------------
export async function fetchPartners(orgId: string, maxRows = 100): Promise<Partner[]> {
  try {
    const q = query(collection(db, 'partners'), where('orgId', '==', orgId), limit(maxRows));
    const snap = await getDocs(q);
    return snap.docs
      .map((d) => ({ id: d.id, ...(d.data() as Omit<Partner, 'id'>) }))
      .sort((a, b) => {
        if (a.active !== b.active) return a.active ? -1 : 1;
        if ((b.sharePercent || 0) !== (a.sharePercent || 0)) {
          return (b.sharePercent || 0) - (a.sharePercent || 0);
        }
        return (a.name || '').localeCompare(b.name || '');
      });
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, 'partners');
  }
}

export async function fetchPartnerTransactions(
  orgId: string,
  maxRows = 400
): Promise<PartnerTransaction[]> {
  try {
    const q = query(
      collection(db, 'partner_transactions'),
      where('orgId', '==', orgId),
      limit(maxRows)
    );
    const snap = await getDocs(q);
    return snap.docs
      .map((d) => ({ id: d.id, ...(d.data() as Omit<PartnerTransaction, 'id'>) }))
      .sort((a, b) => tsMillis(b.createdAt) - tsMillis(a.createdAt));
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, 'partner_transactions');
  }
}

export async function savePartner(params: {
  orgId: string;
  uid: string;
  userName: string;
  existingId?: string;
  name: string;
  phone?: string;
  nidOrRef?: string;
  roleTitle?: string;
  sharePercent: number;
  openingCapital: number;
  joinedDate?: string;
  active: boolean;
  notes?: string;
}): Promise<string> {
  const {
    orgId,
    uid,
    userName,
    existingId,
    name,
    phone,
    nidOrRef,
    roleTitle,
    sharePercent,
    openingCapital,
    joinedDate,
    active,
    notes,
  } = params;
  const cleanName = name.trim().slice(0, 120);
  if (!cleanName) throw new Error('Partner name is required.');
  const cleanShare = Math.min(100, Math.max(0, Math.round((Number(sharePercent) || 0) * 100) / 100));
  const cleanOpening = Math.max(0, Math.round((Number(openingCapital) || 0) * 100) / 100);
  const cleanDate = (joinedDate || '').trim().slice(0, 10);
  if (cleanDate && !/^\d{4}-\d{2}-\d{2}$/.test(cleanDate)) {
    throw new Error('Joined date must be in YYYY-MM-DD format.');
  }

  const id = existingId || makeId('prt');
  const commonPayload: Record<string, unknown> = {
    name: cleanName,
    sharePercent: cleanShare,
    openingCapital: cleanOpening,
    active: Boolean(active),
    updatedAt: serverTimestamp(),
  };
  if (phone?.trim()) commonPayload.phone = phone.trim().slice(0, 30);
  if (nidOrRef?.trim()) commonPayload.nidOrRef = nidOrRef.trim().slice(0, 60);
  if (roleTitle?.trim()) commonPayload.roleTitle = roleTitle.trim().slice(0, 80);
  if (cleanDate) commonPayload.joinedDate = cleanDate;
  if (notes?.trim()) commonPayload.notes = notes.trim().slice(0, 300);

  const batch = writeBatch(db);
  if (existingId) {
    // Omit createdBy & running atomic totals so concurrent investments/drawings are never clobbered
    batch.update(doc(db, 'partners', existingId), commonPayload);
  } else {
    batch.set(doc(db, 'partners', id), {
      orgId,
      ...commonPayload,
      totalInvested: 0,
      totalWithdrawn: 0,
      totalProfitPaid: 0,
      totalProfitReinvested: 0,
      createdBy: uid,
      createdAt: serverTimestamp(),
    });
  }

  const auditId = makeId('aud');
  batch.set(doc(db, 'audit_logs', auditId), {
    orgId,
    actorUid: uid,
    actorName: (userName || 'Admin').slice(0, 120),
    action: existingId ? 'UPDATE_PARTNER' : 'CREATE_PARTNER',
    targetName: cleanName,
    details: `${existingId ? 'Updated' : 'Added'} partner (${cleanShare}% share, opening capital ${getActiveCurrencySymbol()}${cleanOpening.toLocaleString()})`,
    createdAt: serverTimestamp(),
  });

  try {
    await batch.commit();
    return id;
  } catch (err) {
    handleFirestoreError(
      err,
      existingId ? OperationType.UPDATE : OperationType.CREATE,
      `partners/${id}`
    );
  }
}

export async function togglePartnerActive(params: {
  orgId: string;
  partnerId: string;
  partnerName: string;
  active: boolean;
  uid: string;
  userName: string;
}): Promise<void> {
  const { orgId, partnerId, partnerName, active, uid, userName } = params;
  const batch = writeBatch(db);
  batch.update(doc(db, 'partners', partnerId), {
    active,
    updatedAt: serverTimestamp(),
  });
  batch.set(doc(db, 'audit_logs', makeId('aud')), {
    orgId,
    actorUid: uid,
    actorName: (userName || 'Admin').slice(0, 120),
    action: active ? 'ACTIVATE_PARTNER' : 'DEACTIVATE_PARTNER',
    targetName: partnerName.slice(0, 120),
    details: `Marked partner as ${active ? 'Active' : 'Inactive'}.`,
    createdAt: serverTimestamp(),
  });
  try {
    await batch.commit();
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, `partners/${partnerId}`);
  }
}

export async function deletePartner(params: {
  orgId: string;
  partnerId: string;
  partnerName: string;
  uid: string;
  userName: string;
}): Promise<void> {
  const { orgId, partnerId, partnerName, uid, userName } = params;
  const txSnap = await getDocs(
    query(
      collection(db, 'partner_transactions'),
      where('orgId', '==', orgId),
      where('partnerId', '==', partnerId),
      limit(1)
    )
  );
  if (!txSnap.empty) {
    throw new Error(
      'Cannot delete a partner with existing capital/profit transactions. Mark them Inactive instead to preserve the accounting trail.'
    );
  }
  const batch = writeBatch(db);
  batch.delete(doc(db, 'partners', partnerId));
  batch.set(doc(db, 'audit_logs', makeId('aud')), {
    orgId,
    actorUid: uid,
    actorName: (userName || 'Admin').slice(0, 120),
    action: 'DELETE_PARTNER',
    targetName: partnerName.slice(0, 120),
    details: 'Removed partner profile with zero transaction history.',
    createdAt: serverTimestamp(),
  });
  try {
    await batch.commit();
    removeDocByIdFromDeltaCache('partners', partnerId);
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, `partners/${partnerId}`);
  }
}

function partnerDeltaField(txType: PartnerTransactionType): string {
  switch (txType) {
    case 'investment':
      return 'totalInvested';
    case 'drawing':
      return 'totalWithdrawn';
    case 'profit_payout':
      return 'totalProfitPaid';
    case 'profit_reinvest':
      return 'totalProfitReinvested';
  }
}

function partnerLedgerMeta(txType: PartnerTransactionType): {
  entryType: LedgerEntryType;
  category: string;
} | null {
  switch (txType) {
    case 'investment':
      return { entryType: 'cash_adjustment', category: 'Partner Capital Investment' };
    case 'drawing':
      return { entryType: 'partner_withdrawal', category: 'Partner Drawing' };
    case 'profit_payout':
      return { entryType: 'profit_distribution', category: 'Partner Profit Payout' };
    case 'profit_reinvest':
      return null;
  }
}

export async function recordPartnerTransaction(params: {
  orgId: string;
  partner: Partner;
  txType: PartnerTransactionType;
  amount: number;
  paymentMethod: LedgerPaymentMethod;
  monthLabel?: string;
  referenceNo?: string;
  notes?: string;
  syncCashbook: boolean;
  uid: string;
  userName: string;
}): Promise<string> {
  const {
    orgId,
    partner,
    txType,
    amount,
    paymentMethod,
    monthLabel,
    referenceNo,
    notes,
    syncCashbook,
    uid,
    userName,
  } = params;
  const cleanAmount = Math.round((Number(amount) || 0) * 100) / 100;
  if (cleanAmount <= 0) {
    throw new Error('Transaction amount must be greater than zero.');
  }
  const cleanMonth = (monthLabel || '').trim().slice(0, 7);
  if (cleanMonth && !/^\d{4}-\d{2}$/.test(cleanMonth)) {
    throw new Error('Month must be in YYYY-MM format.');
  }

  const txId = makeId('ptx');
  const shouldSyncCashbook = Boolean(syncCashbook && txType !== 'profit_reinvest');
  const ledgerMeta = shouldSyncCashbook ? partnerLedgerMeta(txType) : null;
  const ldgId = ledgerMeta ? makeId('ldg') : '';

  const batch = writeBatch(db);
  const txPayload: Record<string, unknown> = {
    orgId,
    partnerId: partner.id,
    partnerName: partner.name.slice(0, 120),
    txType,
    amount: cleanAmount,
    paymentMethod,
    syncCashbook: Boolean(ledgerMeta),
    createdBy: uid,
    createdByName: (userName || 'Admin').slice(0, 120),
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  };
  if (cleanMonth) txPayload.monthLabel = cleanMonth;
  if (referenceNo?.trim()) txPayload.referenceNo = referenceNo.trim().slice(0, 80);
  if (notes?.trim()) txPayload.notes = notes.trim().slice(0, 300);
  if (ldgId) txPayload.ledgerEntryId = ldgId;

  batch.set(doc(db, 'partner_transactions', txId), txPayload);

  const deltaField = partnerDeltaField(txType);
  batch.update(doc(db, 'partners', partner.id), {
    [deltaField]: increment(cleanAmount),
    updatedAt: serverTimestamp(),
  });

  if (ledgerMeta && ldgId) {
    const ldgPayload: Record<string, unknown> = {
      orgId,
      entryType: ledgerMeta.entryType,
      partyId: partner.id,
      partyName: partner.name.slice(0, 120),
      category: ledgerMeta.category,
      amount: cleanAmount,
      paymentMethod,
      notes: `${ledgerMeta.category}${cleanMonth ? ` (${cleanMonth})` : ''}${notes?.trim() ? ` · ${notes.trim()}` : ''}`.slice(
        0,
        250
      ),
      createdBy: uid,
      createdByName: (userName || 'Admin').slice(0, 120),
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    };
    if (referenceNo?.trim()) ldgPayload.referenceNo = referenceNo.trim().slice(0, 80);
    batch.set(doc(db, 'ledger_entries', ldgId), ldgPayload);
  }

  batch.set(doc(db, 'audit_logs', makeId('aud')), {
    orgId,
    actorUid: uid,
    actorName: (userName || 'Admin').slice(0, 120),
    action: `PARTNER_${txType.toUpperCase()}`,
    targetName: partner.name.slice(0, 120),
    details: `${txType.replace('_', ' ')} ${getActiveCurrencySymbol()}${cleanAmount.toLocaleString()} via ${paymentMethod}${cleanMonth ? ` [${cleanMonth}]` : ''}${ledgerMeta ? ' (Cashbook synced)' : ''}`,
    createdAt: serverTimestamp(),
  });

  try {
    await batch.commit();
    return txId;
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, `partner_transactions/${txId}`);
  }
}

export async function distributeMonthlyProfit(params: {
  orgId: string;
  monthLabel: string;
  allocations: {
    partner: Partner;
    amount: number;
    mode: 'profit_payout' | 'profit_reinvest';
    paymentMethod: LedgerPaymentMethod;
  }[];
  syncCashbook: boolean;
  notes?: string;
  uid: string;
  userName: string;
}): Promise<{ batchId: string; totalDistributed: number; count: number }> {
  const { orgId, monthLabel, allocations, syncCashbook, notes, uid, userName } = params;
  const cleanMonth = monthLabel.trim().slice(0, 7);
  if (!/^\d{4}-\d{2}$/.test(cleanMonth)) {
    throw new Error('Distribution month must be in YYYY-MM format.');
  }
  const validAllocations = allocations
    .map((a) => ({
      ...a,
      amount: Math.round((Number(a.amount) || 0) * 100) / 100,
    }))
    .filter((a) => a.amount > 0);

  if (validAllocations.length === 0) {
    throw new Error('At least one partner must have a positive profit allocation.');
  }

  const batchId = makeId('pdiv');
  const batch = writeBatch(db);
  let totalDistributed = 0;

  for (const alloc of validAllocations) {
    totalDistributed += alloc.amount;
    const txId = makeId('ptx');
    const shouldSync = Boolean(syncCashbook && alloc.mode === 'profit_payout');
    const ldgId = shouldSync ? makeId('ldg') : '';

    const txPayload: Record<string, unknown> = {
      orgId,
      partnerId: alloc.partner.id,
      partnerName: alloc.partner.name.slice(0, 120),
      txType: alloc.mode,
      amount: alloc.amount,
      paymentMethod: alloc.mode === 'profit_reinvest' ? 'Cash' : alloc.paymentMethod,
      monthLabel: cleanMonth,
      distributionBatchId: batchId,
      syncCashbook: shouldSync,
      createdBy: uid,
      createdByName: (userName || 'Admin').slice(0, 120),
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    };
    if (notes?.trim()) txPayload.notes = notes.trim().slice(0, 300);
    if (ldgId) txPayload.ledgerEntryId = ldgId;

    batch.set(doc(db, 'partner_transactions', txId), txPayload);

    const deltaField = partnerDeltaField(alloc.mode);
    batch.update(doc(db, 'partners', alloc.partner.id), {
      [deltaField]: increment(alloc.amount),
      updatedAt: serverTimestamp(),
    });

    if (shouldSync && ldgId) {
      batch.set(doc(db, 'ledger_entries', ldgId), {
        orgId,
        entryType: 'profit_distribution',
        partyId: alloc.partner.id,
        partyName: alloc.partner.name.slice(0, 120),
        category: 'Partner Profit Payout',
        amount: alloc.amount,
        paymentMethod: alloc.paymentMethod,
        referenceNo: batchId,
        notes: `Profit distribution (${cleanMonth}, ${alloc.partner.sharePercent}%)${notes?.trim() ? ` · ${notes.trim()}` : ''}`.slice(
          0,
          250
        ),
        createdBy: uid,
        createdByName: (userName || 'Admin').slice(0, 120),
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    }
  }

  const roundedTotal = Math.round(totalDistributed * 100) / 100;
  batch.set(doc(db, 'audit_logs', makeId('aud')), {
    orgId,
    actorUid: uid,
    actorName: (userName || 'Admin').slice(0, 120),
    action: 'DISTRIBUTE_MONTHLY_PROFIT',
    targetName: `Profit Pool ${cleanMonth}`,
    details: `Distributed ${getActiveCurrencySymbol()}${roundedTotal.toLocaleString()} across ${validAllocations.length} partner(s) [Batch ${batchId}]`,
    createdAt: serverTimestamp(),
  });

  try {
    await batch.commit();
    return { batchId, totalDistributed: roundedTotal, count: validAllocations.length };
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, `partner_transactions/${batchId}`);
  }
}

export async function deletePartnerTransaction(params: {
  orgId: string;
  tx: PartnerTransaction;
  uid: string;
  userName: string;
}): Promise<void> {
  const { orgId, tx, uid, userName } = params;
  const batch = writeBatch(db);
  const deltaField = partnerDeltaField(tx.txType);

  batch.delete(doc(db, 'partner_transactions', tx.id));
  batch.update(doc(db, 'partners', tx.partnerId), {
    [deltaField]: increment(-tx.amount),
    updatedAt: serverTimestamp(),
  });
  if (tx.ledgerEntryId) {
    batch.delete(doc(db, 'ledger_entries', tx.ledgerEntryId));
  }
  batch.set(doc(db, 'audit_logs', makeId('aud')), {
    orgId,
    actorUid: uid,
    actorName: (userName || 'Admin').slice(0, 120),
    action: 'DELETE_PARTNER_TX',
    targetName: tx.partnerName.slice(0, 120),
    details: `Reversed ${tx.txType.replace('_', ' ')} ${getActiveCurrencySymbol()}${tx.amount.toLocaleString()}${tx.ledgerEntryId ? ' (linked Cashbook entry removed)' : ''}`,
    createdAt: serverTimestamp(),
  });

  try {
    await batch.commit();
    removeDocByIdFromDeltaCache('partner_transactions', tx.id);
    if (tx.ledgerEntryId) {
      removeDocByIdFromDeltaCache('ledger_entries', tx.ledgerEntryId);
    }
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, `partner_transactions/${tx.id}`);
  }
}

// ------------------------------------------------------------------
// Courier Condition (COD) Reconciliation & Settlement
// ------------------------------------------------------------------

const roundMoney = (n: number) => Math.round((Number(n) || 0) * 100) / 100;

export async function fetchCourierSettlements(orgId: string): Promise<CourierSettlement[]> {
  try {
    const q = query(
      collection(db, 'courier_settlements'),
      where('orgId', '==', orgId),
      limit(250)
    );
    const snap = await getDocs(q);
    return snap.docs
      .map((d) => ({ id: d.id, ...d.data() } as CourierSettlement))
      .sort((a, b) => tsMillis(b.createdAt) - tsMillis(a.createdAt));
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, 'courier_settlements');
  }
}

export async function updateSaleCodStatus(params: {
  sale: SaleMemo;
  codStatus: Exclude<CodStatus, 'received' | 'partial_received'>;
  courierName?: string;
  courierSlipNo?: string;
  codNotes?: string;
}): Promise<void> {
  const { sale, codStatus, courierName, courierSlipNo, codNotes } = params;
  const payload: Record<string, unknown> = {
    codStatus,
    codNotes: (codNotes ?? sale.codNotes ?? '').slice(0, 250),
    updatedAt: serverTimestamp(),
  };
  if (courierName !== undefined) {
    payload.courierName = courierName.trim().slice(0, 80);
  }
  if (courierSlipNo !== undefined) {
    payload.courierSlipNo = courierSlipNo.trim().slice(0, 80);
  }
  try {
    await updateDoc(doc(db, 'sales', sale.id), payload);
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, `sales/${sale.id}`);
  }
}

export async function bulkUpdateSaleCodStatus(params: {
  updates: Array<{
    saleId: string;
    codStatus: Exclude<CodStatus, 'received' | 'partial_received'>;
    courierSlipNo?: string;
    codNotes?: string;
  }>;
}): Promise<number> {
  const valid = params.updates.slice(0, 400);
  if (valid.length === 0) return 0;
  try {
    const batch = writeBatch(db);
    for (const u of valid) {
      const payload: Record<string, unknown> = {
        codStatus: u.codStatus,
        updatedAt: serverTimestamp(),
      };
      if (u.courierSlipNo !== undefined && u.courierSlipNo.trim()) {
        payload.courierSlipNo = u.courierSlipNo.trim().slice(0, 80);
      }
      if (u.codNotes !== undefined) {
        payload.codNotes = u.codNotes.trim().slice(0, 250);
      }
      batch.update(doc(db, 'sales', u.saleId), payload);
    }
    await batch.commit();
    return valid.length;
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, 'sales/bulk_cod_status');
  }
}

export interface CourierSettlementLineInput {
  sale: SaleMemo;
  grossReceived: number;
  deliveryCharge: number;
  codFee: number;
  returnCharge: number;
  otherCharge: number;
  targetStatus: 'received' | 'partial_received' | 'returned';
  codNotes?: string;
}

export async function settleCourierCodBatch(params: {
  orgId: string;
  uid: string;
  userName: string;
  courierName: string;
  settlementDate: string;
  referenceNo?: string;
  paymentMethod: LedgerPaymentMethod;
  syncCashbook: boolean;
  reduceDealerDue: boolean;
  notes?: string;
  lines: CourierSettlementLineInput[];
}): Promise<{ settlementId: string; batchNo: string; netReceived: number; totalFees: number }> {
  const {
    orgId,
    uid,
    userName,
    courierName,
    settlementDate,
    referenceNo,
    paymentMethod,
    syncCashbook,
    reduceDealerDue,
    notes,
    lines,
  } = params;

  const trimmedLines = lines.slice(0, 100);
  if (trimmedLines.length === 0) {
    throw new Error('Select at least one parcel to settle.');
  }
  const cleanDate = /^\d{4}-\d{2}-\d{2}$/.test(settlementDate)
    ? settlementDate
    : new Date().toISOString().slice(0, 10);
  const cleanCourier = (courierName || 'Courier').trim().slice(0, 80);
  const settlementId = makeId('cods');
  const batchNo = `COD-${cleanDate.replace(/-/g, '')}-${settlementId.slice(-4).toUpperCase()}`.slice(0, 50);

  let totalGross = 0;
  let totalDelivery = 0;
  let totalCodFee = 0;
  let totalReturn = 0;
  let totalOther = 0;
  let dealerDueReduced = 0;
  let walkinInflow = 0;

  const dealerMap = new Map<string, { dealerName: string; amount: number }>();
  const batch = writeBatch(db);
  const saleIds: string[] = [];

  for (const line of trimmedLines) {
    const gross = Math.max(0, roundMoney(line.grossReceived));
    const delivery = Math.max(0, roundMoney(line.deliveryCharge));
    const codFee = Math.max(0, roundMoney(line.codFee));
    const retFee = Math.max(0, roundMoney(line.returnCharge));
    const other = Math.max(0, roundMoney(line.otherCharge));
    const lineFees = delivery + codFee + retFee + other;
    const lineNet = Math.max(0, roundMoney(gross - lineFees));

    totalGross += gross;
    totalDelivery += delivery;
    totalCodFee += codFee;
    totalReturn += retFee;
    totalOther += other;
    saleIds.push(line.sale.id);

    batch.update(doc(db, 'sales', line.sale.id), {
      codStatus: line.targetStatus,
      codGrossReceived: gross,
      codDeliveryCharge: delivery,
      codFeeCharge: codFee,
      codReturnCharge: retFee,
      codOtherCharge: other,
      codNetReceived: lineNet,
      codSettlementId: settlementId,
      codSettledAt: cleanDate,
      codNotes: (line.codNotes ?? line.sale.codNotes ?? '').slice(0, 250),
      updatedAt: serverTimestamp(),
    });

    if (reduceDealerDue && gross > 0 && line.sale.dueAmount > 0) {
      const applied = roundMoney(Math.min(gross, line.sale.dueAmount));
      if (applied > 0) {
        if (line.sale.customerId) {
          const prev = dealerMap.get(line.sale.customerId) || {
            dealerName: (line.sale.customerShop || line.sale.customerName || 'Dealer').slice(0, 120),
            amount: 0,
          };
          prev.amount = roundMoney(prev.amount + applied);
          dealerMap.set(line.sale.customerId, prev);
          dealerDueReduced = roundMoney(dealerDueReduced + applied);
        } else {
          walkinInflow = roundMoney(walkinInflow + applied);
        }
      }
    }
  }

  totalGross = roundMoney(totalGross);
  totalDelivery = roundMoney(totalDelivery);
  totalCodFee = roundMoney(totalCodFee);
  totalReturn = roundMoney(totalReturn);
  totalOther = roundMoney(totalOther);
  const totalFees = roundMoney(totalDelivery + totalCodFee + totalReturn + totalOther);
  const netReceived = Math.max(0, roundMoney(totalGross - totalFees));

  const dealerAdjustments: CourierDealerAdjustment[] = [];
  const ledgerEntryIds: string[] = [];

  for (const [dealerId, info] of dealerMap.entries()) {
    if (info.amount <= 0) continue;
    dealerAdjustments.push({
      dealerId,
      dealerName: info.dealerName,
      amount: info.amount,
    });
    batch.update(doc(db, 'dealers', dealerId), {
      currentDue: increment(-info.amount),
      updatedAt: serverTimestamp(),
    });
    if (syncCashbook) {
      const ldgId = makeId('ldg');
      ledgerEntryIds.push(ldgId);
      batch.set(doc(db, 'ledger_entries', ldgId), {
        orgId,
        entryType: 'dealer_payment',
        dealerId,
        dealerName: info.dealerName,
        category: 'Courier COD Settlement',
        amount: info.amount,
        paymentMethod,
        referenceNo: (referenceNo || batchNo).slice(0, 80),
        notes: `${cleanCourier} COD [${batchNo}]${notes ? ` · ${notes}` : ''}`.slice(0, 250),
        createdBy: uid,
        createdByName: (userName || 'Admin').slice(0, 120),
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    }
  }

  if (syncCashbook && walkinInflow > 0) {
    const ldgId = makeId('ldg');
    ledgerEntryIds.push(ldgId);
    batch.set(doc(db, 'ledger_entries', ldgId), {
      orgId,
      entryType: 'dealer_payment',
      partyName: cleanCourier,
      category: 'Courier COD Settlement',
      amount: walkinInflow,
      paymentMethod,
      referenceNo: (referenceNo || batchNo).slice(0, 80),
      notes: `${cleanCourier} walk-in COD [${batchNo}]`.slice(0, 250),
      createdBy: uid,
      createdByName: (userName || 'Admin').slice(0, 120),
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
  }

  if (syncCashbook && totalFees > 0) {
    const feeId = makeId('ldg');
    ledgerEntryIds.push(feeId);
    const feeParts: string[] = [];
    if (totalDelivery > 0) feeParts.push(`Del:${totalDelivery}`);
    if (totalCodFee > 0) feeParts.push(`COD:${totalCodFee}`);
    if (totalReturn > 0) feeParts.push(`Ret:${totalReturn}`);
    if (totalOther > 0) feeParts.push(`Oth:${totalOther}`);
    batch.set(doc(db, 'ledger_entries', feeId), {
      orgId,
      entryType: 'expense',
      partyName: cleanCourier,
      category: 'Courier & Delivery Charges',
      amount: totalFees,
      paymentMethod,
      referenceNo: (referenceNo || batchNo).slice(0, 80),
      notes: `${cleanCourier} fees (${feeParts.join(', ')}) [${batchNo}]`.slice(0, 250),
      createdBy: uid,
      createdByName: (userName || 'Admin').slice(0, 120),
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
  }

  const settlementDoc: Record<string, unknown> = {
    orgId,
    batchNo,
    courierName: cleanCourier,
    settlementDate: cleanDate,
    saleIds,
    parcelCount: saleIds.length,
    grossCodAmount: totalGross,
    deliveryChargeDeducted: totalDelivery,
    codChargeDeducted: totalCodFee,
    returnChargeDeducted: totalReturn,
    otherDeduction: totalOther,
    netReceivedAmount: netReceived,
    dealerDueReduced,
    dealerAdjustments: dealerAdjustments.slice(0, 100),
    paymentMethod,
    syncCashbook,
    ledgerEntryIds: ledgerEntryIds.slice(0, 100),
    createdBy: uid,
    createdByName: (userName || 'Admin').slice(0, 120),
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  };
  if (referenceNo && referenceNo.trim()) {
    settlementDoc.referenceNo = referenceNo.trim().slice(0, 80);
  }
  if (notes && notes.trim()) {
    settlementDoc.notes = notes.trim().slice(0, 250);
  }

  batch.set(doc(db, 'courier_settlements', settlementId), settlementDoc);

  batch.set(doc(db, 'audit_logs', makeId('aud')), {
    orgId,
    actorUid: uid,
    actorName: (userName || 'Admin').slice(0, 120),
    action: 'COURIER_COD_SETTLEMENT',
    targetName: `${cleanCourier} [${batchNo}]`.slice(0, 120),
    details: `Settled ${saleIds.length} parcel(s): Gross ${getActiveCurrencySymbol()}${totalGross.toLocaleString()}, Fees ${getActiveCurrencySymbol()}${totalFees.toLocaleString()}, Net ${getActiveCurrencySymbol()}${netReceived.toLocaleString()}${syncCashbook ? ' (synced Cashbook)' : ''}`,
    createdAt: serverTimestamp(),
  });

  try {
    await batch.commit();
    return { settlementId, batchNo, netReceived, totalFees };
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, `courier_settlements/${settlementId}`);
  }
}

export async function reverseCourierSettlement(params: {
  orgId: string;
  settlement: CourierSettlement;
  uid: string;
  userName: string;
}): Promise<void> {
  const { orgId, settlement, uid, userName } = params;
  const batch = writeBatch(db);

  batch.delete(doc(db, 'courier_settlements', settlement.id));

  for (const saleId of settlement.saleIds) {
    batch.update(doc(db, 'sales', saleId), {
      codStatus: 'delivered',
      codGrossReceived: 0,
      codDeliveryCharge: 0,
      codFeeCharge: 0,
      codReturnCharge: 0,
      codOtherCharge: 0,
      codNetReceived: 0,
      codSettlementId: '',
      codSettledAt: '',
      updatedAt: serverTimestamp(),
    });
  }

  for (const adj of settlement.dealerAdjustments || []) {
    if (adj.dealerId && adj.amount > 0) {
      batch.update(doc(db, 'dealers', adj.dealerId), {
        currentDue: increment(adj.amount),
        updatedAt: serverTimestamp(),
      });
    }
  }

  for (const ldgId of settlement.ledgerEntryIds || []) {
    if (ldgId) {
      batch.delete(doc(db, 'ledger_entries', ldgId));
    }
  }

  batch.set(doc(db, 'audit_logs', makeId('aud')), {
    orgId,
    actorUid: uid,
    actorName: (userName || 'Admin').slice(0, 120),
    action: 'REVERSE_COURIER_SETTLEMENT',
    targetName: `${settlement.courierName} [${settlement.batchNo}]`.slice(0, 120),
    details: `Reversed settlement of ${settlement.parcelCount} parcel(s), net ${getActiveCurrencySymbol()}${settlement.netReceivedAmount.toLocaleString()} (restored dealer dues & deleted linked Cashbook entries)`,
    createdAt: serverTimestamp(),
  });

  try {
    await batch.commit();
    removeDocByIdFromDeltaCache('courier_settlements', settlement.id);
    for (const ldgId of settlement.ledgerEntryIds || []) {
      if (ldgId) removeDocByIdFromDeltaCache('ledger_entries', ldgId);
    }
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, `courier_settlements/${settlement.id}`);
  }
}

// ------------------------------------------------------------------
// Enterprise ERP Services: Period Lock, PDC, Contra, FX, Slabs, Price Books
// ------------------------------------------------------------------

// 1. Accounting Period Lock
export async function fetchPeriodLocks(orgId: string): Promise<AccountingPeriodLock[]> {
  try {
    const q = query(collection(db, 'period_locks'), where('orgId', '==', orgId), limit(120));
    const snap = await getDocsOfflineFirst(q);
    return snap.docs
      .map((d) => ({ id: d.id, ...d.data() } as AccountingPeriodLock))
      .sort((a, b) => b.monthLabel.localeCompare(a.monthLabel));
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, 'period_locks');
  }
}

export async function lockAccountingPeriod(params: {
  orgId: string;
  monthLabel: string;
  snapshotRevenue: number;
  snapshotExpense: number;
  snapshotNetProfit: number;
  snapshotClosingCash: number;
  notes?: string;
  existingId?: string;
  uid: string;
  userName: string;
}): Promise<string> {
  const { orgId, monthLabel, existingId, uid, userName } = params;
  if (!/^\d{4}-\d{2}$/.test(monthLabel)) throw new Error('Invalid month format (YYYY-MM).');
  const id = existingId || sanitizeDocId(`${orgId}_lock_${monthLabel}`);
  const batch = writeBatch(db);
  if (existingId) {
    batch.update(doc(db, 'period_locks', id), {
      status: 'locked',
      snapshotRevenue: roundMoney(params.snapshotRevenue),
      snapshotExpense: roundMoney(params.snapshotExpense),
      snapshotNetProfit: roundMoney(params.snapshotNetProfit),
      snapshotClosingCash: roundMoney(params.snapshotClosingCash),
      notes: (params.notes || '').slice(0, 250),
      updatedAt: serverTimestamp(),
    });
  } else {
    batch.set(doc(db, 'period_locks', id), {
      orgId,
      monthLabel,
      status: 'locked',
      snapshotRevenue: roundMoney(params.snapshotRevenue),
      snapshotExpense: roundMoney(params.snapshotExpense),
      snapshotNetProfit: roundMoney(params.snapshotNetProfit),
      snapshotClosingCash: roundMoney(params.snapshotClosingCash),
      notes: (params.notes || '').slice(0, 250),
      createdBy: uid,
      createdByName: (userName || 'Admin').slice(0, 120),
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
  }
  batch.set(doc(db, 'audit_logs', makeId('aud')), {
    orgId,
    actorUid: uid,
    actorName: (userName || 'Admin').slice(0, 120),
    action: 'PERIOD_LOCKED',
    targetName: `Period ${monthLabel}`,
    details: `Locked month ${monthLabel} · Rev ${getActiveCurrencySymbol()}${roundMoney(params.snapshotRevenue).toLocaleString()}, Net Profit ${getActiveCurrencySymbol()}${roundMoney(params.snapshotNetProfit).toLocaleString()}`,
    createdAt: serverTimestamp(),
  });
  try {
    await batch.commit();
    return id;
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, `period_locks/${id}`);
  }
}

export async function reopenAccountingPeriod(params: {
  orgId: string;
  lock: AccountingPeriodLock;
  reason: string;
  uid: string;
  userName: string;
}): Promise<void> {
  const { orgId, lock, reason, uid, userName } = params;
  const batch = writeBatch(db);
  batch.update(doc(db, 'period_locks', lock.id), {
    status: 'reopened',
    reopenReason: (reason || 'Admin review').slice(0, 250),
    updatedAt: serverTimestamp(),
  });
  batch.set(doc(db, 'audit_logs', makeId('aud')), {
    orgId,
    actorUid: uid,
    actorName: (userName || 'Admin').slice(0, 120),
    action: 'PERIOD_REOPENED',
    targetName: `Period ${lock.monthLabel}`,
    details: `Reopened month ${lock.monthLabel} · Reason: ${(reason || 'Admin review').slice(0, 180)}`,
    createdAt: serverTimestamp(),
  });
  try {
    await batch.commit();
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, `period_locks/${lock.id}`);
  }
}

// Helper for deterministic safe doc IDs
function sanitizeDocId(raw: string): string {
  return raw.replace(/[^a-zA-Z0-9_-]/g, '_').slice(0, 120);
}

// 2. Post-Dated Cheques (PDC) & Bank Reconciliation
export async function fetchPdcCheques(orgId: string): Promise<PdcCheque[]> {
  try {
    const q = query(collection(db, 'pdc_cheques'), where('orgId', '==', orgId), limit(400));
    const snap = await getDocs(q);
    return snap.docs
      .map((d) => ({ id: d.id, ...d.data() } as PdcCheque))
      .sort((a, b) => a.maturityDate.localeCompare(b.maturityDate));
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, 'pdc_cheques');
  }
}

export async function savePdcCheque(params: {
  orgId: string;
  cheque: Omit<PdcCheque, 'id' | 'orgId' | 'createdBy' | 'createdByName' | 'createdAt' | 'updatedAt'>;
  uid: string;
  userName: string;
}): Promise<string> {
  const id = makeId('pdc');
  const { cheque, orgId, uid, userName } = params;
  const payload: Record<string, unknown> = {
    orgId,
    direction: cheque.direction,
    partyType: cheque.partyType,
    partyName: cheque.partyName.trim().slice(0, 120),
    chequeNo: cheque.chequeNo.trim().slice(0, 60),
    bankName: cheque.bankName.trim().slice(0, 100),
    amount: Math.max(0.01, roundMoney(cheque.amount)),
    issueDate: cheque.issueDate,
    maturityDate: cheque.maturityDate,
    status: cheque.status === 'cleared' || cheque.status === 'bounced' ? 'pending' : cheque.status,
    depositMethod: cheque.depositMethod,
    syncCashbook: Boolean(cheque.syncCashbook),
    createdBy: uid,
    createdByName: (userName || 'Admin').slice(0, 120),
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  };
  if (cheque.partyId) payload.partyId = cheque.partyId;
  if (cheque.branchName) payload.branchName = cheque.branchName.trim().slice(0, 100);
  if (cheque.accountNo) payload.accountNo = cheque.accountNo.trim().slice(0, 60);
  if (cheque.notes) payload.notes = cheque.notes.trim().slice(0, 250);
  try {
    await setDoc(doc(db, 'pdc_cheques', id), payload);
    await writeAuditLogBestEffort({
      orgId,
      actorUid: uid,
      actorName: userName,
      action: 'ADD_PDC_CHEQUE',
      targetName: `${cheque.bankName} #${cheque.chequeNo}`.slice(0, 120),
      details: `${cheque.direction} PDC ${getActiveCurrencySymbol()}${roundMoney(cheque.amount).toLocaleString()} (${cheque.partyName}, due ${cheque.maturityDate})`,
    });
    return id;
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, `pdc_cheques/${id}`);
  }
}

export async function transitionPdcStatus(params: {
  orgId: string;
  cheque: PdcCheque;
  nextStatus: PdcCheque['status'];
  clearedDate?: string;
  bounceReason?: string;
  uid: string;
  userName: string;
}): Promise<void> {
  const { orgId, cheque, nextStatus, clearedDate, bounceReason, uid, userName } = params;
  const wasCleared = cheque.status === 'cleared';
  const batch = writeBatch(db);
  const updateFields: Record<string, unknown> = {
    status: nextStatus,
    updatedAt: serverTimestamp(),
  };
  if (nextStatus === 'cleared') {
    const cDate = clearedDate && /^\d{4}-\d{2}-\d{2}$/.test(clearedDate)
      ? clearedDate
      : new Date().toISOString().slice(0, 10);
    updateFields.clearedDate = cDate;
    if (!wasCleared) {
      if (cheque.partyType === 'dealer' && cheque.partyId && cheque.direction === 'receivable') {
        batch.update(doc(db, 'dealers', cheque.partyId), {
          currentDue: increment(-cheque.amount),
          updatedAt: serverTimestamp(),
        });
      } else if (cheque.partyType === 'supplier' && cheque.partyId && cheque.direction === 'payable') {
        batch.update(doc(db, 'suppliers', cheque.partyId), {
          currentDue: increment(-cheque.amount),
          updatedAt: serverTimestamp(),
        });
      }
      if (cheque.syncCashbook && !cheque.ledgerEntryId) {
        const ldgId = makeId('ldg');
        updateFields.ledgerEntryId = ldgId;
        const entryType: LedgerEntryType =
          cheque.direction === 'receivable'
            ? cheque.partyType === 'dealer'
              ? 'dealer_payment'
              : 'cash_adjustment'
            : cheque.partyType === 'supplier'
            ? 'supplier_payment'
            : 'expense';
        const ldgPayload: Record<string, unknown> = {
          orgId,
          entryType,
          category: cheque.direction === 'receivable' ? 'PDC Cheque Cleared' : 'PDC Cheque Payment',
          amount: roundMoney(cheque.amount),
          paymentMethod: cheque.depositMethod,
          referenceNo: cheque.chequeNo.slice(0, 80),
          notes: `${cheque.bankName} #${cheque.chequeNo} cleared (${cheque.partyName})`.slice(0, 250),
          createdBy: uid,
          createdByName: (userName || 'Admin').slice(0, 120),
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        };
        if (cheque.partyType === 'dealer' && cheque.partyId) {
          ldgPayload.dealerId = cheque.partyId;
          ldgPayload.dealerName = cheque.partyName.slice(0, 120);
        } else {
          ldgPayload.partyName = cheque.partyName.slice(0, 120);
          if (cheque.partyId) ldgPayload.partyId = cheque.partyId;
        }
        batch.set(doc(db, 'ledger_entries', ldgId), ldgPayload);
      }
    }
  } else if (nextStatus === 'bounced' || nextStatus === 'cancelled' || nextStatus === 'pending') {
    if (nextStatus === 'bounced') {
      updateFields.bounceReason = (bounceReason || 'Dishonored / Insufficient funds').slice(0, 200);
    }
    // If reverting from cleared → bounced/cancelled/pending, restore party due & delete linked ledger entry
    if (wasCleared) {
      if (cheque.partyType === 'dealer' && cheque.partyId && cheque.direction === 'receivable') {
        batch.update(doc(db, 'dealers', cheque.partyId), {
          currentDue: increment(cheque.amount),
          updatedAt: serverTimestamp(),
        });
      } else if (cheque.partyType === 'supplier' && cheque.partyId && cheque.direction === 'payable') {
        batch.update(doc(db, 'suppliers', cheque.partyId), {
          currentDue: increment(cheque.amount),
          updatedAt: serverTimestamp(),
        });
      }
      if (cheque.ledgerEntryId) {
        batch.delete(doc(db, 'ledger_entries', cheque.ledgerEntryId));
        updateFields.ledgerEntryId = '';
      }
      updateFields.clearedDate = '';
    }
  }

  batch.update(doc(db, 'pdc_cheques', cheque.id), updateFields);
  batch.set(doc(db, 'audit_logs', makeId('aud')), {
    orgId,
    actorUid: uid,
    actorName: (userName || 'Admin').slice(0, 120),
    action: `PDC_${nextStatus.toUpperCase()}`,
    targetName: `${cheque.bankName} #${cheque.chequeNo}`.slice(0, 120),
    details: `${cheque.partyName} · ${getActiveCurrencySymbol()}${cheque.amount.toLocaleString()} (${cheque.status} → ${nextStatus})${bounceReason ? ` · ${bounceReason}` : ''}`,
    createdAt: serverTimestamp(),
  });

  try {
    await batch.commit();
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, `pdc_cheques/${cheque.id}`);
  }
}

export async function deletePdcCheque(params: {
  orgId: string;
  cheque: PdcCheque;
  uid: string;
  userName: string;
}): Promise<void> {
  const { orgId, cheque, uid, userName } = params;
  const batch = writeBatch(db);
  batch.delete(doc(db, 'pdc_cheques', cheque.id));
  if (cheque.status === 'cleared') {
    if (cheque.partyType === 'dealer' && cheque.partyId && cheque.direction === 'receivable') {
      batch.update(doc(db, 'dealers', cheque.partyId), {
        currentDue: increment(cheque.amount),
        updatedAt: serverTimestamp(),
      });
    } else if (cheque.partyType === 'supplier' && cheque.partyId && cheque.direction === 'payable') {
      batch.update(doc(db, 'suppliers', cheque.partyId), {
        currentDue: increment(cheque.amount),
        updatedAt: serverTimestamp(),
      });
    }
    if (cheque.ledgerEntryId) {
      batch.delete(doc(db, 'ledger_entries', cheque.ledgerEntryId));
    }
  }
  batch.set(doc(db, 'audit_logs', makeId('aud')), {
    orgId,
    actorUid: uid,
    actorName: (userName || 'Admin').slice(0, 120),
    action: 'DELETE_PDC_CHEQUE',
    targetName: `${cheque.bankName} #${cheque.chequeNo}`.slice(0, 120),
    details: `Deleted PDC ${getActiveCurrencySymbol()}${cheque.amount.toLocaleString()} (${cheque.partyName})`,
    createdAt: serverTimestamp(),
  });
  try {
    await batch.commit();
    removeDocByIdFromDeltaCache('pdc_cheques', cheque.id);
    if (cheque.status === 'cleared' && cheque.ledgerEntryId) {
      removeDocByIdFromDeltaCache('ledger_entries', cheque.ledgerEntryId);
    }
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, `pdc_cheques/${cheque.id}`);
  }
}

// 3. Dual-Party Contra / Mutual Offset Netting
export async function fetchContraEntries(orgId: string): Promise<ContraEntry[]> {
  try {
    const q = query(collection(db, 'contra_entries'), where('orgId', '==', orgId), limit(300));
    const snap = await getDocs(q);
    return snap.docs
      .map((d) => ({ id: d.id, ...d.data() } as ContraEntry))
      .sort((a, b) => tsMillis(b.createdAt) - tsMillis(a.createdAt));
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, 'contra_entries');
  }
}

export async function recordContraEntry(params: {
  orgId: string;
  dealer: Dealer;
  supplier: Supplier;
  amount: number;
  date: string;
  notes?: string;
  uid: string;
  userName: string;
}): Promise<string> {
  const { orgId, dealer, supplier, date, notes, uid, userName } = params;
  const amount = roundMoney(params.amount);
  if (amount <= 0) throw new Error('Offset amount must be positive.');
  const id = makeId('cnt');
  const cleanDate = /^\d{4}-\d{2}-\d{2}$/.test(date) ? date : new Date().toISOString().slice(0, 10);
  const entryNo = `CN-${cleanDate.replace(/-/g, '')}-${id.slice(-4).toUpperCase()}`;

  const batch = writeBatch(db);
  batch.set(doc(db, 'contra_entries', id), {
    orgId,
    entryNo,
    date: cleanDate,
    dealerId: dealer.id,
    dealerName: (dealer.shopName || dealer.name).slice(0, 120),
    supplierId: supplier.id,
    supplierName: (supplier.shopName || supplier.name).slice(0, 120),
    amount,
    notes: (notes || '').slice(0, 250),
    createdBy: uid,
    createdByName: (userName || 'Admin').slice(0, 120),
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  });
  batch.update(doc(db, 'dealers', dealer.id), {
    currentDue: increment(-amount),
    updatedAt: serverTimestamp(),
  });
  batch.update(doc(db, 'suppliers', supplier.id), {
    currentDue: increment(-amount),
    updatedAt: serverTimestamp(),
  });
  batch.set(doc(db, 'audit_logs', makeId('aud')), {
    orgId,
    actorUid: uid,
    actorName: (userName || 'Admin').slice(0, 120),
    action: 'CONTRA_NETTING',
    targetName: `${entryNo}`.slice(0, 120),
    details: `Offset ${getActiveCurrencySymbol()}${amount.toLocaleString()} between Dealer (${dealer.shopName || dealer.name}) & Supplier (${supplier.shopName || supplier.name})`,
    createdAt: serverTimestamp(),
  });

  try {
    await batch.commit();
    return id;
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, `contra_entries/${id}`);
  }
}

export async function reverseContraEntry(params: {
  orgId: string;
  entry: ContraEntry;
  uid: string;
  userName: string;
}): Promise<void> {
  const { orgId, entry, uid, userName } = params;
  const batch = writeBatch(db);
  batch.delete(doc(db, 'contra_entries', entry.id));
  batch.update(doc(db, 'dealers', entry.dealerId), {
    currentDue: increment(entry.amount),
    updatedAt: serverTimestamp(),
  });
  batch.update(doc(db, 'suppliers', entry.supplierId), {
    currentDue: increment(entry.amount),
    updatedAt: serverTimestamp(),
  });
  batch.set(doc(db, 'audit_logs', makeId('aud')), {
    orgId,
    actorUid: uid,
    actorName: (userName || 'Admin').slice(0, 120),
    action: 'REVERSE_CONTRA_NETTING',
    targetName: entry.entryNo,
    details: `Reversed offset ${getActiveCurrencySymbol()}${entry.amount.toLocaleString()} (${entry.dealerName} ↔ ${entry.supplierName})`,
    createdAt: serverTimestamp(),
  });
  try {
    await batch.commit();
    removeDocByIdFromDeltaCache('contra_entries', entry.id);
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, `contra_entries/${entry.id}`);
  }
}

// 4. FX Gain/Loss & Import LC/TT Ledger
export async function fetchFxContracts(orgId: string): Promise<FxContract[]> {
  try {
    const q = query(collection(db, 'fx_contracts'), where('orgId', '==', orgId), limit(300));
    const snap = await getDocs(q);
    return snap.docs
      .map((d) => ({ id: d.id, ...d.data() } as FxContract))
      .sort((a, b) => b.contractDate.localeCompare(a.contractDate));
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, 'fx_contracts');
  }
}

export async function saveFxContract(params: {
  orgId: string;
  existingId?: string;
  contract: Omit<FxContract, 'id' | 'orgId' | 'createdBy' | 'createdByName' | 'createdAt' | 'updatedAt' | 'bookedLocalAmount' | 'settledLocalAmount' | 'fxGainLoss' | 'totalLandedLocal'>;
  uid: string;
  userName: string;
}): Promise<string> {
  const { orgId, existingId, contract, uid, userName } = params;
  const id = existingId || makeId('fx');
  const foreignAmount = Math.max(0.01, roundMoney(contract.foreignAmount));
  const bookingRate = Math.max(0.0001, Number(contract.bookingRate) || 1);
  const settlementRate = Math.max(0.0001, Number(contract.settlementRate) || bookingRate);
  const bookedLocalAmount = roundMoney(foreignAmount * bookingRate);
  const settledLocalAmount = roundMoney(foreignAmount * settlementRate);
  // Buying FX: if settlement rate is LOWER than booking rate, we saved money (FX Gain > 0)
  const fxGainLoss = roundMoney(bookedLocalAmount - settledLocalAmount);
  const lcMarginAmount = Math.max(0, roundMoney(contract.lcMarginAmount));
  const bankCharges = Math.max(0, roundMoney(contract.bankCharges));
  const customsDuty = Math.max(0, roundMoney(contract.customsDuty));
  const cnfPortCharges = Math.max(0, roundMoney(contract.cnfPortCharges));
  const totalLandedLocal = roundMoney(settledLocalAmount + bankCharges + customsDuty + cnfPortCharges);

  const payload: Record<string, unknown> = {
    contractNo: contract.contractNo.trim().slice(0, 50),
    contractType: contract.contractType,
    supplierName: contract.supplierName.trim().slice(0, 120),
    currencyCode: contract.currencyCode.trim().toUpperCase().slice(0, 8),
    foreignAmount,
    bookingRate,
    settlementRate,
    bookedLocalAmount,
    settledLocalAmount,
    fxGainLoss,
    lcMarginAmount,
    bankCharges,
    customsDuty,
    cnfPortCharges,
    totalLandedLocal,
    status: contract.status,
    contractDate: contract.contractDate,
    updatedAt: serverTimestamp(),
  };
  if (contract.supplierId) payload.supplierId = contract.supplierId;
  if (contract.settlementDate) payload.settlementDate = contract.settlementDate;
  if (contract.referenceNo) payload.referenceNo = contract.referenceNo.trim().slice(0, 80);
  if (contract.shipmentId) payload.shipmentId = contract.shipmentId;
  if (contract.shipmentNo) payload.shipmentNo = contract.shipmentNo.trim().slice(0, 60);
  if (contract.notes) payload.notes = contract.notes.trim().slice(0, 250);

  try {
    if (existingId) {
      await updateDoc(doc(db, 'fx_contracts', id), payload);
    } else {
      await setDoc(doc(db, 'fx_contracts', id), {
        ...payload,
        orgId,
        createdBy: uid,
        createdByName: (userName || 'Admin').slice(0, 120),
        createdAt: serverTimestamp(),
      });
    }
    await writeAuditLogBestEffort({
      orgId,
      actorUid: uid,
      actorName: userName,
      action: existingId ? 'UPDATE_FX_CONTRACT' : 'CREATE_FX_CONTRACT',
      targetName: `${contract.contractType} ${contract.contractNo}`.slice(0, 120),
      details: `${foreignAmount} ${contract.currencyCode} · FX ${fxGainLoss >= 0 ? 'Gain' : 'Loss'} ${getActiveCurrencySymbol()}${Math.abs(fxGainLoss).toLocaleString()} · Landed ${getActiveCurrencySymbol()}${totalLandedLocal.toLocaleString()}`,
    });
    return id;
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, `fx_contracts/${id}`);
  }
}

export async function deleteFxContract(orgId: string, fxId: string, contractNo: string, uid: string, userName: string): Promise<void> {
  try {
    await deleteDoc(doc(db, 'fx_contracts', fxId));
    removeDocByIdFromDeltaCache('fx_contracts', fxId);
    await writeAuditLogBestEffort({
      orgId,
      actorUid: uid,
      actorName: userName,
      action: 'DELETE_FX_CONTRACT',
      targetName: contractNo.slice(0, 120),
      details: `Deleted FX/LC contract ${contractNo}`,
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, `fx_contracts/${fxId}`);
  }
}

// 5. Tiered Commission Slabs
export async function fetchCommissionSlabs(orgId: string): Promise<CommissionSlab[]> {
  try {
    const q = query(collection(db, 'commission_slabs'), where('orgId', '==', orgId), limit(100));
    const snap = await getDocsOfflineFirst(q);
    return snap.docs
      .map((d) => ({ id: d.id, ...d.data() } as CommissionSlab))
      .sort((a, b) => a.metric.localeCompare(b.metric) || a.minAmount - b.minAmount);
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, 'commission_slabs');
  }
}

export async function saveCommissionSlab(params: {
  orgId: string;
  existingId?: string;
  slab: Omit<CommissionSlab, 'id' | 'orgId' | 'createdBy' | 'createdAt' | 'updatedAt'>;
  uid: string;
}): Promise<string> {
  const { orgId, existingId, slab, uid } = params;
  const id = existingId || makeId('cslb');
  const payload = {
    name: slab.name.trim().slice(0, 100),
    metric: slab.metric,
    minAmount: Math.max(0, roundMoney(slab.minAmount)),
    maxAmount: Math.max(0, roundMoney(slab.maxAmount)),
    ratePercent: Math.min(50, Math.max(0, Number(slab.ratePercent) || 0)),
    bonusAmount: Math.max(0, roundMoney(slab.bonusAmount)),
    active: Boolean(slab.active),
    updatedAt: serverTimestamp(),
  };
  try {
    if (existingId) {
      await updateDoc(doc(db, 'commission_slabs', id), payload);
    } else {
      await setDoc(doc(db, 'commission_slabs', id), {
        ...payload,
        orgId,
        createdBy: uid,
        createdAt: serverTimestamp(),
      });
    }
    return id;
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, `commission_slabs/${id}`);
  }
}

export async function deleteCommissionSlab(slabId: string): Promise<void> {
  try {
    await deleteDoc(doc(db, 'commission_slabs', slabId));
    removeDocByIdFromDeltaCache('commission_slabs', slabId);
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, `commission_slabs/${slabId}`);
  }
}

// 6. Price Book Rules
export async function fetchPriceRules(orgId: string): Promise<PriceBookRule[]> {
  try {
    const q = query(collection(db, 'price_rules'), where('orgId', '==', orgId), limit(250));
    const snap = await getDocsOfflineFirst(q);
    return snap.docs
      .map((d) => ({ id: d.id, ...d.data() } as PriceBookRule))
      .sort((a, b) => b.minQty - a.minQty);
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, 'price_rules');
  }
}

export async function savePriceRule(params: {
  orgId: string;
  existingId?: string;
  rule: Omit<PriceBookRule, 'id' | 'orgId' | 'createdBy' | 'createdAt' | 'updatedAt'>;
  uid: string;
}): Promise<string> {
  const { orgId, existingId, rule, uid } = params;
  const id = existingId || makeId('prl');
  const payload: Record<string, unknown> = {
    name: rule.name.trim().slice(0, 120),
    ruleType: rule.ruleType,
    dealerTier: rule.dealerTier,
    minQty: Math.max(1, Math.min(100000, Math.round(Number(rule.minQty) || 1))),
    discountMode: rule.discountMode,
    value: Math.max(0, roundMoney(rule.value)),
    active: Boolean(rule.active),
    updatedAt: serverTimestamp(),
  };
  if (rule.productId) payload.productId = rule.productId;
  if (rule.productName) payload.productName = rule.productName.trim().slice(0, 140);
  if (rule.notes) payload.notes = rule.notes.trim().slice(0, 250);
  try {
    if (existingId) {
      await updateDoc(doc(db, 'price_rules', id), payload);
    } else {
      await setDoc(doc(db, 'price_rules', id), {
        ...payload,
        orgId,
        createdBy: uid,
        createdAt: serverTimestamp(),
      });
    }
    return id;
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, `price_rules/${id}`);
  }
}

export async function deletePriceRule(ruleId: string): Promise<void> {
  try {
    await deleteDoc(doc(db, 'price_rules', ruleId));
    removeDocByIdFromDeltaCache('price_rules', ruleId);
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, `price_rules/${ruleId}`);
  }
}


