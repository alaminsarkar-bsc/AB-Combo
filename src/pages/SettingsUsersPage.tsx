import {
  Check,
  Copy,
  Database,
  Download,
  Eye,
  KeyRound,
  MailPlus,
  Save,
  ShieldCheck,
  Trash2,
  UserCheck,
  Users,
} from 'lucide-react';
import { useEffect, useState } from 'react';
import { BOOTSTRAPPED_ADMIN_EMAIL } from '../firebase';
import { useT } from '../i18n';
import {
  createStaffInvite,
  deleteStaffInvite,
  downloadFullShopBackupJson,
  getShopStatusSummary,
  listStaffInvites,
  listUsers,
  redeemYearlyLicenseKey,
  saveSettings,
  updateUserAccess,
} from '../services/erpService';
import type {
  LangCode,
  ShopTenant,
  StaffInvite,
  StoreSettings,
  UserProfile,
  UserRole,
} from '../types';
import { formatDateOnly } from '../utils/format';

interface SettingsUsersPageProps {
  lang: LangCode;
  orgId: string;
  uid: string;
  isActualAdmin: boolean;
  staffPreview: boolean;
  onToggleStaffPreview: () => void;
  settings: StoreSettings;
  shopTenant: ShopTenant | null;
  onRefresh: () => Promise<void>;
  onShopUpdated: (shop: ShopTenant) => void;
  onSeedDemo: () => Promise<void>;
  seeding: boolean;
}

export function SettingsUsersPage({
  lang,
  orgId,
  uid,
  isActualAdmin,
  staffPreview,
  onToggleStaffPreview,
  settings,
  shopTenant,
  onRefresh,
  onShopUpdated,
  onSeedDemo,
  seeding,
}: SettingsUsersPageProps) {
  const t = useT(lang);
  const [shopName, setShopName] = useState(settings.shopName);
  const [shopNameBn, setShopNameBn] = useState(settings.shopNameBn || '');
  const [tagline, setTagline] = useState(settings.tagline || '');
  const [address, setAddress] = useState(settings.address);
  const [phone, setPhone] = useState(settings.phone);
  const [tradeLicense, setTradeLicense] = useState(settings.tradeLicense || '');
  const [defaultRmbRate, setDefaultRmbRate] = useState(settings.defaultRmbRate);
  const [warrantyNotice, setWarrantyNotice] = useState(settings.warrantyNotice || '');
  const [nextMemoSeq, setNextMemoSeq] = useState(settings.nextMemoSeq);
  const [saving, setSaving] = useState(false);
  const [savedMsg, setSavedMsg] = useState('');

  const [users, setUsers] = useState<UserProfile[]>([]);
  const [invites, setInvites] = useState<StaffInvite[]>([]);
  const [inviteEmail, setInviteEmail] = useState('');
  const [inviteRole, setInviteRole] = useState<UserRole>('staff');
  const [inviting, setInviting] = useState(false);

  const [copiedId, setCopiedId] = useState(false);
  const [renewKey, setRenewKey] = useState('');
  const [renewing, setRenewing] = useState(false);
  const [renewMsg, setRenewMsg] = useState('');
  const [backingUp, setBackingUp] = useState(false);

  useEffect(() => {
    setShopName(settings.shopName);
    setShopNameBn(settings.shopNameBn || '');
    setTagline(settings.tagline || '');
    setAddress(settings.address);
    setPhone(settings.phone);
    setTradeLicense(settings.tradeLicense || '');
    setDefaultRmbRate(settings.defaultRmbRate);
    setWarrantyNotice(settings.warrantyNotice || '');
    setNextMemoSeq(settings.nextMemoSeq);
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

  const handleSaveSettings = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    setSavedMsg('');
    try {
      await saveSettings(orgId, {
        shopName,
        shopNameBn,
        tagline,
        address,
        phone,
        tradeLicense,
        defaultRmbRate,
        warrantyNotice,
        nextMemoSeq,
        updatedBy: uid,
      });
      await onRefresh();
      setSavedMsg('Settings saved & synced across all memos.');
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

  const summary = getShopStatusSummary(shopTenant);
  const isOwnerFlagship = shopTenant?.plan === 'owner_lifetime' || orgId === 'default_store';

  return (
    <div className="space-y-6">
      {/* Subscription & Shop ID Panel */}
      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5 flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div className="space-y-1.5">
          <div className="flex flex-wrap items-center gap-2 text-xs">
            <span className="font-semibold text-slate-900 dark:text-white text-sm">
              {isOwnerFlagship
                ? lang === 'bn'
                  ? 'A B Combo — প্ল্যাটফর্ম মালিক (লাইফটাইম)'
                  : 'A B Combo — Platform Owner (Lifetime)'
                : lang === 'bn'
                ? 'বার্ষিক সাবস্ক্রিপশন ও শপ লাইসেন্স'
                : 'Yearly Shop Subscription & License'}
            </span>
            <span className="font-mono text-[11px] text-emerald-600 dark:text-emerald-400 font-semibold">
              {isOwnerFlagship
                ? 'OWNER_LIFETIME · ACTIVE'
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
          </div>
        </div>

        {!isOwnerFlagship && isActualAdmin && (
          <form onSubmit={handleRenewLicense} className="flex flex-wrap items-center gap-2 text-xs">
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
              {renewing ? t.loading : lang === 'bn' ? 'রিনিউ / এক্টিভেট' : 'Renew Key'}
            </button>
            {renewMsg && (
              <span className="text-xs font-medium text-blue-600 dark:text-blue-400 w-full">
                {renewMsg}
              </span>
            )}
          </form>
        )}
      </div>

      {/* Admin Controls Strip */}
      {isActualAdmin && (
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5 flex flex-wrap items-center justify-between gap-4">
          <div className="space-y-1">
            <h3 className="text-sm font-semibold flex items-center gap-2">
              <ShieldCheck className="w-4 h-4 text-blue-600" />
              Administrator Tools
            </h3>
            <p className="text-xs text-slate-500">
              Preview how regular Store Staff see the app (China RMB &amp; profit margins hidden) or load sample inventory.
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
                try {
                  await downloadFullShopBackupJson(orgId, settings);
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
              onClick={onSeedDemo}
              disabled={seeding}
              className="inline-flex items-center gap-2 px-3.5 py-2 text-xs font-semibold bg-slate-900 dark:bg-blue-600 text-white rounded-lg disabled:opacity-50"
            >
              <Database className="w-4 h-4" />
              {seeding ? t.loading : t.seedDemo}
            </button>
          </div>
        </div>
      )}

      <div className="grid grid-cols-1 xl:grid-cols-12 gap-6 items-start">
        {/* Shop & Memo Print Settings */}
        <form
          onSubmit={handleSaveSettings}
          className="xl:col-span-6 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5 space-y-4 text-xs"
        >
          <div className="border-b border-slate-200 dark:border-slate-800 pb-3">
            <h3 className="text-sm font-semibold">
              {lang === 'bn' ? 'দোকান ও প্রিন্ট মেমো সেটিংস' : 'Shop & Memo Print Configuration'}
            </h3>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block font-medium mb-1">Shop Name (English)</label>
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
              <label className="block font-medium mb-1">Market Address</label>
              <input
                required
                disabled={!isActualAdmin}
                value={address}
                onChange={(e) => setAddress(e.target.value)}
                className="w-full px-3 py-2 border border-slate-200 dark:border-slate-700 rounded-lg bg-slate-50 dark:bg-slate-950 disabled:opacity-60"
              />
            </div>
            <div>
              <label className="block font-medium mb-1">Hotline / Phone</label>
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
            <div>
              <label className="block font-medium mb-1">Next Memo Sequence</label>
              <input
                type="number"
                min={1}
                disabled={!isActualAdmin}
                value={nextMemoSeq}
                onChange={(e) => setNextMemoSeq(Number(e.target.value) || 1001)}
                className="w-full px-3 py-2 font-mono border border-slate-200 dark:border-slate-700 rounded-lg bg-slate-50 dark:bg-slate-950 disabled:opacity-60"
              />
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
            <div className="sm:col-span-2">
              <label className="block font-medium mb-1">Memo Warranty Notice</label>
              <textarea
                rows={3}
                disabled={!isActualAdmin}
                value={warrantyNotice}
                onChange={(e) => setWarrantyNotice(e.target.value)}
                className="w-full px-3 py-2 border border-slate-200 dark:border-slate-700 rounded-lg bg-slate-50 dark:bg-slate-950 disabled:opacity-60"
              />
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
                  const isRoot =
                    u.email.toLowerCase() === BOOTSTRAPPED_ADMIN_EMAIL.toLowerCase() ||
                    u.uid === uid;
                  return (
                    <div
                      key={u.uid}
                      className="px-5 py-3.5 flex flex-wrap items-center justify-between gap-3"
                    >
                      <div>
                        <div className="font-semibold text-slate-900 dark:text-white">
                          {u.displayName} {u.uid === uid ? '(You)' : ''}
                        </div>
                        <div className="text-[11px] font-mono text-slate-500">{u.email}</div>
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
    </div>
  );
}
