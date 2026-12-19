import {
  AlertTriangle,
  Banknote,
  BookOpen,
  Clock,
  Download,
  Edit3,
  MessageCircle,
  Plus,
  Printer,
  Search,
  Upload,
  X,
} from 'lucide-react';
import { useMemo, useState } from 'react';
import { CsvImportModal } from '../components/CsvImportModal';
import { ButtonHint } from '../components/UserManualCenter';
import { getBusinessPreset, type BusinessPreset } from '../config/businessPresets';
import { useT } from '../i18n';
import {
  markDealerReminded,
  recordLedgerEntry,
  saveDealer,
  saveDealersBulk,
} from '../services/erpService';
import {
  BANGLADESH_DISTRICTS,
  COURIERS,
  type Dealer,
  type DealerTier,
  type LangCode,
  type LedgerPaymentMethod,
  type LedgerTransaction,
  type SaleMemo,
} from '../types';
import {
  buildDueWhatsAppText,
  buildWhatsAppUrl,
  exportCsvFile,
  formatBdt,
  formatDateTime,
  getDealerDueStatus,
} from '../utils/format';

interface DealersPageProps {
  lang: LangCode;
  orgId: string;
  uid: string;
  userName: string;
  shopName?: string;
  businessPreset?: BusinessPreset;
  paymentBkashNagad?: string;
  storePhone?: string;
  dealers: Dealer[];
  sales: SaleMemo[];
  ledgerEntries: LedgerTransaction[];
  onRefresh: () => Promise<void>;
  onPrintSale: (sale: SaleMemo) => void;
}

export function DealersPage({
  lang,
  orgId,
  uid,
  userName,
  shopName: storeShopName = 'HishabDesk',
  businessPreset,
  paymentBkashNagad,
  storePhone,
  dealers,
  sales,
  ledgerEntries,
  onRefresh,
  onPrintSale,
}: DealersPageProps) {
  const t = useT(lang);
  const preset = businessPreset || getBusinessPreset('mobile_parts');
  const [search, setSearch] = useState('');
  const [districtFilter, setDistrictFilter] = useState('all');
  const [dueOnly, setDueOnly] = useState(false);
  const [attentionOnly, setAttentionOnly] = useState(false);
  const [csvImportOpen, setCsvImportOpen] = useState(false);

  // Add/Edit Dealer modal
  const [modalOpen, setModalOpen] = useState(false);
  const [editing, setEditing] = useState<Dealer | null>(null);
  const [name, setName] = useState('');
  const [shopName, setShopName] = useState('');
  const [phone, setPhone] = useState('');
  const [district, setDistrict] = useState('Bogura');
  const [address, setAddress] = useState('');
  const [preferredCourier, setPreferredCourier] = useState<string>('Sundarban Courier');
  const [tier, setTier] = useState<DealerTier>('District Wholesale');
  const [creditLimit, setCreditLimit] = useState(200000);
  const [currentDue, setCurrentDue] = useState(0);
  const [dueDate, setDueDate] = useState('');
  const [saving, setSaving] = useState(false);

  // Khata & Payment modal
  const [activeDealer, setActiveDealer] = useState<Dealer | null>(null);
  const [collectAmount, setCollectAmount] = useState(0);
  const [collectMethod, setCollectMethod] = useState<LedgerPaymentMethod>('bKash');
  const [collectRef, setCollectRef] = useState('');
  const [collectNote, setCollectNote] = useState('');

  const attentionCount = useMemo(
    () =>
      dealers.filter((d) => {
        const st = getDealerDueStatus(d).status;
        return st === 'overdue' || st === 'upcoming';
      }).length,
    [dealers]
  );

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return dealers.filter((d) => {
      if (districtFilter !== 'all' && d.district !== districtFilter) return false;
      if (dueOnly && d.currentDue <= 0) return false;
      if (attentionOnly) {
        const st = getDealerDueStatus(d).status;
        if (st !== 'overdue' && st !== 'upcoming') return false;
      }
      if (!q) return true;
      return (
        d.name.toLowerCase().includes(q) ||
        d.shopName.toLowerCase().includes(q) ||
        d.phone.toLowerCase().includes(q) ||
        d.district.toLowerCase().includes(q)
      );
    });
  }, [dealers, search, districtFilter, dueOnly, attentionOnly]);

  const totalDue = filtered.reduce((s, d) => s + Math.max(0, d.currentDue), 0);

  const openNew = () => {
    setEditing(null);
    setName('');
    setShopName('');
    setPhone('');
    setDistrict('Bogura');
    setAddress('');
    setPreferredCourier('Sundarban Courier');
    setTier('District Wholesale');
    setCreditLimit(200000);
    setCurrentDue(0);
    setDueDate('');
    setModalOpen(true);
  };

  const openEdit = (d: Dealer) => {
    setEditing(d);
    setName(d.name);
    setShopName(d.shopName);
    setPhone(d.phone);
    setDistrict(d.district);
    setAddress(d.address || '');
    setPreferredCourier(d.preferredCourier || 'Sundarban Courier');
    setTier(d.tier);
    setCreditLimit(d.creditLimit);
    setCurrentDue(d.currentDue);
    setDueDate(d.dueDate || '');
    setModalOpen(true);
  };

  const setQuickDueDate = (daysAhead: number) => {
    const d = new Date();
    d.setDate(d.getDate() + daysAhead);
    setDueDate(d.toISOString().slice(0, 10));
  };

  const handleSaveDealer = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    try {
      await saveDealer(
        orgId,
        {
          name,
          shopName,
          phone,
          district,
          address,
          preferredCourier,
          tier,
          creditLimit,
          currentDue,
          dueDate,
          totalPurchased: editing?.totalPurchased ?? 0,
          createdBy: editing?.createdBy ?? uid,
        },
        editing?.id
      );
      setModalOpen(false);
      await onRefresh();
    } finally {
      setSaving(false);
    }
  };

  const handleCollectDue = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeDealer || collectAmount <= 0) return;
    setSaving(true);
    try {
      await recordLedgerEntry(orgId, {
        entryType: 'dealer_payment',
        dealerId: activeDealer.id,
        dealerName: activeDealer.shopName,
        category: 'Dealer Due Collection',
        amount: collectAmount,
        paymentMethod: collectMethod,
        referenceNo: collectRef,
        notes: collectNote,
        createdBy: uid,
        createdByName: userName,
      });
      setCollectAmount(0);
      setCollectRef('');
      setCollectNote('');
      await onRefresh();
      setActiveDealer((prev) =>
        prev ? { ...prev, currentDue: prev.currentDue - collectAmount } : null
      );
    } finally {
      setSaving(false);
    }
  };

  const dealerSales = activeDealer
    ? sales.filter((s) => s.customerId === activeDealer.id)
    : [];
  const dealerPayments = activeDealer
    ? ledgerEntries.filter(
        (l) => l.entryType === 'dealer_payment' && l.dealerId === activeDealer.id
      )
    : [];

  return (
    <div className="space-y-4">
      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-4 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="relative flex-1 min-w-[240px]">
            <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search district, shop name, dealer, or phone..."
              className="w-full pl-9 pr-3 py-2 text-xs bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-700 rounded-lg"
            />
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <select
              value={districtFilter}
              onChange={(e) => setDistrictFilter(e.target.value)}
              className="px-3 py-2 text-xs bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-700 rounded-lg"
            >
              <option value="all">All 64 Districts</option>
              {BANGLADESH_DISTRICTS.map((dist) => (
                <option key={dist} value={dist}>
                  {dist}
                </option>
              ))}
            </select>

            <button
              type="button"
              onClick={() => setDueOnly((v) => !v)}
              className={`px-3 py-2 text-xs font-medium rounded-lg border ${
                dueOnly
                  ? 'bg-amber-50 dark:bg-amber-950/40 border-amber-300 text-amber-800 dark:text-amber-300'
                  : 'border-slate-200 dark:border-slate-700'
              }`}
            >
              Due Only ({formatBdt(totalDue)})
            </button>

            <button
              type="button"
              onClick={() => setAttentionOnly((v) => !v)}
              className={`inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium rounded-lg border ${
                attentionOnly
                  ? 'bg-rose-50 dark:bg-rose-950/40 border-rose-300 text-rose-700 dark:text-rose-300'
                  : 'border-slate-200 dark:border-slate-700'
              }`}
            >
              <AlertTriangle className="w-3.5 h-3.5 text-rose-500" />
              {lang === 'bn'
                ? `মেয়াদোত্তীর্ণ / আসন্ন (${attentionCount})`
                : `Overdue / Upcoming (${attentionCount})`}
            </button>

            <ButtonHint text={lang === 'bn' ? 'এক্সেলে বাকি তালিকা নিন' : 'Save dues to Excel'}>
              <button
                type="button"
                onClick={() =>
                  exportCsvFile(
                    'district_dealers_khata.csv',
                    ['District', 'Shop', 'Owner', 'Phone', 'Courier', 'Due Deadline', 'Total Purchased', 'Current Due', 'Loyalty Points'],
                    filtered.map((d) => [
                      d.district,
                      d.shopName,
                      d.name,
                      d.phone,
                      d.preferredCourier || '',
                      d.dueDate || '',
                      d.totalPurchased,
                      d.currentDue,
                      d.loyaltyPoints || 0,
                    ])
                  )
                }
                className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium border border-slate-200 dark:border-slate-700 rounded-lg"
              >
                <Download className="w-3.5 h-3.5" />
                {lang === 'bn' ? 'CSV এক্সপোর্ট' : 'Export CSV'}
              </button>
            </ButtonHint>

            <ButtonHint text={lang === 'bn' ? 'একসাথে অনেক কাস্টমার তুলুন' : 'Upload customer list'}>
              <button
                type="button"
                onClick={() => setCsvImportOpen(true)}
                className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium border border-slate-200 dark:border-slate-700 rounded-lg hover:bg-slate-50 dark:hover:bg-slate-800"
              >
                <Upload className="w-3.5 h-3.5" />
                {lang === 'bn' ? 'CSV ইমপোর্ট' : 'Import CSV'}
              </button>
            </ButtonHint>

            <ButtonHint text={lang === 'bn' ? 'বাকি খাতা ও তাগাদা অটো চালু হবে' : 'Auto due ledger & alerts'}>
              <button
                type="button"
                onClick={openNew}
                className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold bg-blue-600 hover:bg-blue-700 text-white rounded-lg"
              >
                <Plus className="w-4 h-4" />
                {lang === 'bn' ? `${preset.dealerSingularBn} যোগ করুন` : `Add ${preset.dealerSingularEn}`}
              </button>
            </ButtonHint>
          </div>
        </div>
      </div>

      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-xs">
            <thead className="bg-slate-50 dark:bg-slate-950/60 text-slate-500 border-b border-slate-200 dark:border-slate-800">
              <tr>
                <th className="px-4 py-3 text-left font-medium">District &amp; Shop</th>
                <th className="px-4 py-3 text-left font-medium">Owner / Phone</th>
                <th className="px-4 py-3 text-left font-medium">Courier / Tier</th>
                <th className="px-4 py-3 text-right font-medium">Total Purchased</th>
                <th className="px-4 py-3 text-right font-medium">Current Due (বকেয়া)</th>
                <th className="px-4 py-3 text-right font-medium">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
              {filtered.map((d) => {
                const dueStatus = getDealerDueStatus(d);
                return (
                  <tr key={d.id} className="hover:bg-slate-50/70 dark:hover:bg-slate-800/40">
                    <td className="px-4 py-3">
                      <div className="font-semibold text-slate-900 dark:text-white">
                        {d.shopName}
                      </div>
                      <div className="text-[11px] text-slate-500">
                        {d.district} · {d.address || 'District Hub'}
                      </div>
                    </td>
                    <td className="px-4 py-3">
                      <div className="font-medium">{d.name}</div>
                      <div className="text-[11px] font-mono text-slate-500">{d.phone}</div>
                    </td>
                    <td className="px-4 py-3">
                      <div>{d.preferredCourier || 'Sundarban Courier'}</div>
                      <div className="text-[11px] text-slate-500">
                        {d.tier}
                        {(d.loyaltyPoints || 0) > 0 && (
                          <span className="ml-1.5 font-mono text-emerald-600 dark:text-emerald-400">
                            · {Math.floor(d.loyaltyPoints || 0)} pts
                          </span>
                        )}
                      </div>
                    </td>
                    <td className="px-4 py-3 text-right font-mono tabular-nums">
                      {formatBdt(d.totalPurchased)}
                    </td>
                    <td className="px-4 py-3 text-right">
                      <div
                        className={`font-mono tabular-nums font-bold ${
                          d.currentDue > 0
                            ? 'text-amber-600 dark:text-amber-400'
                            : 'text-emerald-600'
                        }`}
                      >
                        {formatBdt(d.currentDue)}
                      </div>
                      {d.currentDue > 0 && d.dueDate && (
                        <div className="mt-1 inline-flex items-center gap-1 justify-end">
                          <span
                            className={`px-1.5 py-0.5 rounded text-[10px] font-semibold ${
                              dueStatus.status === 'overdue'
                                ? 'bg-rose-100 dark:bg-rose-950/50 text-rose-700 dark:text-rose-300'
                                : dueStatus.status === 'upcoming'
                                ? 'bg-amber-100 dark:bg-amber-950/50 text-amber-800 dark:text-amber-300'
                                : 'bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300'
                            }`}
                          >
                            {dueStatus.status === 'overdue'
                              ? lang === 'bn'
                                ? `মেয়াদোত্তীর্ণ (${Math.abs(dueStatus.daysLeft ?? 0)}d)`
                                : `Overdue (${Math.abs(dueStatus.daysLeft ?? 0)}d)`
                              : dueStatus.status === 'upcoming'
                              ? lang === 'bn'
                                ? `আসন্ন (${dueStatus.daysLeft}d)`
                                : `Due in ${dueStatus.daysLeft}d`
                              : d.dueDate}
                          </span>
                        </div>
                      )}
                      {d.lastRemindedAt && (
                        <div className="text-[10px] text-slate-400 mt-0.5 flex items-center justify-end gap-1">
                          <Clock className="w-2.5 h-2.5" />
                          <span>WA: {formatDateTime(d.lastRemindedAt)}</span>
                        </div>
                      )}
                    </td>
                    <td className="px-4 py-3 text-right">
                      <div className="inline-flex items-center gap-1.5">
                        {d.currentDue > 0 && (
                          <a
                            href={buildWhatsAppUrl(
                              d.phone,
                              buildDueWhatsAppText(d, storeShopName, {
                                paymentBkashNagad,
                                phone: storePhone,
                              })
                            )}
                            target="_blank"
                            rel="noopener noreferrer"
                            onClick={() => {
                              void markDealerReminded(d.id).then(() => onRefresh());
                            }}
                            className="inline-flex items-center gap-1 px-2.5 py-1 bg-emerald-600 hover:bg-emerald-700 text-white rounded text-[11px] font-medium whitespace-nowrap"
                            title="Send Due Reminder on WhatsApp"
                          >
                            <MessageCircle className="w-3 h-3" />
                            {lang === 'bn' ? 'WA তাগাদা' : 'WA Due'}
                          </a>
                        )}
                        <button
                          type="button"
                          onClick={() => {
                            setActiveDealer(d);
                            setCollectAmount(Math.max(0, d.currentDue));
                          }}
                          className="inline-flex items-center gap-1 px-2.5 py-1 bg-slate-900 dark:bg-slate-800 text-white rounded text-[11px] font-medium whitespace-nowrap"
                        >
                          <BookOpen className="w-3 h-3" />
                          Khata / Pay
                        </button>
                        <button
                          type="button"
                          onClick={() => openEdit(d)}
                          className="p-1.5 rounded hover:bg-slate-100 dark:hover:bg-slate-800"
                        >
                          <Edit3 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </td>
                  </tr>
                );
              })}
              {filtered.length === 0 && (
                <tr>
                  <td colSpan={6} className="px-4 py-10 text-center text-slate-500">
                    {t.noData}
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* Add/Edit Dealer Modal */}
      {modalOpen && (
        <div className="fixed inset-0 z-50 bg-slate-950/70 flex items-center justify-center p-4 overflow-y-auto">
          <form
            onSubmit={handleSaveDealer}
            className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl w-full max-w-xl overflow-hidden"
          >
            <div className="px-5 py-4 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between">
              <h3 className="text-base font-semibold">
                {editing ? 'Edit District Dealer' : t.addDealer}
              </h3>
              <button
                type="button"
                onClick={() => setModalOpen(false)}
                className="p-1.5 rounded-lg hover:bg-slate-100 dark:hover:bg-slate-800"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="p-5 grid grid-cols-1 sm:grid-cols-2 gap-4 text-xs">
              <div>
                <label className="block font-medium mb-1">Shop / Business Name *</label>
                <input
                  required
                  value={shopName}
                  onChange={(e) => setShopName(e.target.value)}
                  className="w-full px-3 py-2 border border-slate-200 dark:border-slate-700 rounded-lg bg-white dark:bg-slate-950"
                />
              </div>
              <div>
                <label className="block font-medium mb-1">Proprietor Name *</label>
                <input
                  required
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  className="w-full px-3 py-2 border border-slate-200 dark:border-slate-700 rounded-lg bg-white dark:bg-slate-950"
                />
              </div>
              <div>
                <label className="block font-medium mb-1">Phone Number *</label>
                <input
                  required
                  value={phone}
                  onChange={(e) => setPhone(e.target.value)}
                  className="w-full px-3 py-2 font-mono border border-slate-200 dark:border-slate-700 rounded-lg bg-white dark:bg-slate-950"
                />
              </div>
              <div>
                <label className="block font-medium mb-1">District *</label>
                <select
                  value={district}
                  onChange={(e) => setDistrict(e.target.value)}
                  className="w-full px-3 py-2 border border-slate-200 dark:border-slate-700 rounded-lg bg-white dark:bg-slate-950"
                >
                  {BANGLADESH_DISTRICTS.map((dist) => (
                    <option key={dist} value={dist}>
                      {dist}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block font-medium mb-1">Preferred Courier</label>
                <select
                  value={preferredCourier}
                  onChange={(e) => setPreferredCourier(e.target.value)}
                  className="w-full px-3 py-2 border border-slate-200 dark:border-slate-700 rounded-lg bg-white dark:bg-slate-950"
                >
                  {COURIERS.map((c) => (
                    <option key={c} value={c}>
                      {c}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block font-medium mb-1">Dealer Tier</label>
                <select
                  value={tier}
                  onChange={(e) => setTier(e.target.value as DealerTier)}
                  className="w-full px-3 py-2 border border-slate-200 dark:border-slate-700 rounded-lg bg-white dark:bg-slate-950"
                >
                  <option value="District Wholesale">District Wholesale</option>
                  <option value="Sub-Dealer">Sub-Dealer</option>
                  <option value="Technician">Technician</option>
                </select>
              </div>
              <div>
                <label className="block font-medium mb-1">Credit Limit (৳)</label>
                <input
                  type="number"
                  min={0}
                  value={creditLimit}
                  onChange={(e) => setCreditLimit(Number(e.target.value))}
                  className="w-full px-3 py-2 font-mono border border-slate-200 dark:border-slate-700 rounded-lg bg-white dark:bg-slate-950"
                />
              </div>
              <div>
                <label className="block font-medium mb-1">Opening / Current Due (৳)</label>
                <input
                  type="number"
                  value={currentDue}
                  onChange={(e) => setCurrentDue(Number(e.target.value))}
                  className="w-full px-3 py-2 font-mono border border-slate-200 dark:border-slate-700 rounded-lg bg-white dark:bg-slate-950"
                />
              </div>
              <div>
                <div className="flex items-center justify-between mb-1">
                  <label className="font-medium">
                    {lang === 'bn' ? 'বাকি পরিশোধের শেষ তারিখ (Deadline)' : 'Due Payment Deadline'}
                  </label>
                  <div className="flex gap-1 text-[10px]">
                    <button
                      type="button"
                      onClick={() => setQuickDueDate(7)}
                      className="text-blue-600 hover:underline font-medium"
                    >
                      +7d
                    </button>
                    <button
                      type="button"
                      onClick={() => setQuickDueDate(15)}
                      className="text-blue-600 hover:underline font-medium"
                    >
                      +15d
                    </button>
                    <button
                      type="button"
                      onClick={() => setQuickDueDate(30)}
                      className="text-blue-600 hover:underline font-medium"
                    >
                      +30d
                    </button>
                  </div>
                </div>
                <input
                  type="date"
                  value={dueDate}
                  onChange={(e) => setDueDate(e.target.value)}
                  className="w-full px-3 py-2 font-mono border border-slate-200 dark:border-slate-700 rounded-lg bg-white dark:bg-slate-950"
                />
              </div>
              <div>
                <label className="block font-medium mb-1">Market / Shop Address</label>
                <input
                  value={address}
                  onChange={(e) => setAddress(e.target.value)}
                  className="w-full px-3 py-2 border border-slate-200 dark:border-slate-700 rounded-lg bg-white dark:bg-slate-950"
                />
              </div>
            </div>

            <div className="px-5 py-4 border-t border-slate-200 dark:border-slate-800 flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setModalOpen(false)}
                className="px-4 py-2 text-xs font-medium border border-slate-200 dark:border-slate-700 rounded-lg"
              >
                {t.cancel}
              </button>
              <button
                type="submit"
                disabled={saving}
                className="px-5 py-2 text-xs font-semibold bg-blue-600 hover:bg-blue-700 text-white rounded-lg"
              >
                {saving ? t.loading : t.save}
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Dealer Khata & Due Collection Modal */}
      {activeDealer && (
        <div className="fixed inset-0 z-50 bg-slate-950/70 flex items-center justify-center p-4 overflow-y-auto">
          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl w-full max-w-3xl my-8 overflow-hidden">
            <div className="px-5 py-4 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between gap-3">
              <div>
                <h3 className="text-base font-semibold">{activeDealer.shopName}</h3>
                <p className="text-xs text-slate-500">
                  {activeDealer.district} · {activeDealer.name} · {activeDealer.phone}
                  {(activeDealer.loyaltyPoints || 0) > 0 && (
                    <span className="ml-2 font-mono font-semibold text-emerald-600 dark:text-emerald-400">
                      · {Math.floor(activeDealer.loyaltyPoints || 0)} pts
                    </span>
                  )}
                </p>
              </div>
              <div className="flex items-center gap-2">
                {activeDealer.currentDue > 0 && (
                  <a
                    href={buildWhatsAppUrl(
                      activeDealer.phone,
                      buildDueWhatsAppText(activeDealer, storeShopName, {
                        paymentBkashNagad,
                        phone: storePhone,
                      })
                    )}
                    target="_blank"
                    rel="noopener noreferrer"
                    onClick={() => {
                      void markDealerReminded(activeDealer.id).then(() => onRefresh());
                    }}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 bg-emerald-600 hover:bg-emerald-700 text-white rounded-lg text-xs font-semibold whitespace-nowrap"
                  >
                    <MessageCircle className="w-3.5 h-3.5" />
                    WhatsApp তাগাদা
                  </a>
                )}
                <button
                  type="button"
                  onClick={() => setActiveDealer(null)}
                  className="p-1.5 rounded-lg hover:bg-slate-100 dark:hover:bg-slate-800"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
            </div>

            <div className="p-5 space-y-5 text-xs">
              {/* Due Collection Form */}
              <form
                onSubmit={handleCollectDue}
                className="bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-xl p-4 space-y-3"
              >
                <div className="flex items-center justify-between">
                  <span className="font-semibold flex items-center gap-1.5">
                    <Banknote className="w-4 h-4 text-emerald-600" />
                    Collect Due Payment (বকেয়া আদায়)
                  </span>
                  <span className="font-mono font-bold text-sm text-amber-600">
                    Outstanding: {formatBdt(activeDealer.currentDue)}
                  </span>
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-4 gap-2">
                  <input
                    type="number"
                    min={1}
                    required
                    value={collectAmount || ''}
                    onChange={(e) => setCollectAmount(Number(e.target.value))}
                    placeholder="Amount (৳)"
                    className="px-3 py-2 font-mono border border-slate-200 dark:border-slate-700 rounded-lg bg-white dark:bg-slate-900"
                  />
                  <select
                    value={collectMethod}
                    onChange={(e) =>
                      setCollectMethod(e.target.value as LedgerPaymentMethod)
                    }
                    className="px-3 py-2 border border-slate-200 dark:border-slate-700 rounded-lg bg-white dark:bg-slate-900"
                  >
                    <option value="bKash">bKash</option>
                    <option value="Nagad">Nagad</option>
                    <option value="Bank Transfer">Bank Transfer</option>
                    <option value="Courier Condition">Courier Condition</option>
                    <option value="Cash">Cash</option>
                  </select>
                  <input
                    value={collectRef}
                    onChange={(e) => setCollectRef(e.target.value)}
                    placeholder="TrxID / Slip No"
                    className="px-3 py-2 font-mono border border-slate-200 dark:border-slate-700 rounded-lg bg-white dark:bg-slate-900"
                  />
                  <button
                    type="submit"
                    disabled={saving || collectAmount <= 0}
                    className="px-4 py-2 bg-emerald-600 hover:bg-emerald-700 text-white font-semibold rounded-lg disabled:opacity-50"
                  >
                    Record Payment
                  </button>
                </div>
              </form>

              {/* Memos & Payments */}
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                <div className="border border-slate-200 dark:border-slate-800 rounded-lg overflow-hidden">
                  <div className="px-3 py-2 bg-slate-50 dark:bg-slate-950 font-semibold border-b border-slate-200 dark:border-slate-800">
                    Wholesale Memos ({dealerSales.length})
                  </div>
                  <div className="divide-y divide-slate-100 dark:divide-slate-800 max-h-56 overflow-y-auto">
                    {dealerSales.map((s) => (
                      <div key={s.id} className="px-3 py-2 flex items-center justify-between">
                        <div>
                          <div className="font-mono font-semibold">{s.memoNo}</div>
                          <div className="text-[11px] text-slate-500">
                            {formatDateTime(s.createdAt)}
                          </div>
                        </div>
                        <div className="flex items-center gap-2 font-mono">
                          <span>{formatBdt(s.subtotal - s.discount + s.courierCharge)}</span>
                          <button
                            type="button"
                            onClick={() => onPrintSale(s)}
                            className="p-1 border border-slate-200 dark:border-slate-700 rounded"
                          >
                            <Printer className="w-3 h-3" />
                          </button>
                        </div>
                      </div>
                    ))}
                    {dealerSales.length === 0 && (
                      <div className="p-4 text-center text-slate-400">No memos yet</div>
                    )}
                  </div>
                </div>

                <div className="border border-slate-200 dark:border-slate-800 rounded-lg overflow-hidden">
                  <div className="px-3 py-2 bg-slate-50 dark:bg-slate-950 font-semibold border-b border-slate-200 dark:border-slate-800">
                    Payment Collections ({dealerPayments.length})
                  </div>
                  <div className="divide-y divide-slate-100 dark:divide-slate-800 max-h-56 overflow-y-auto">
                    {dealerPayments.map((p) => (
                      <div key={p.id} className="px-3 py-2 flex items-center justify-between">
                        <div>
                          <div className="font-medium">
                            {p.paymentMethod} {p.referenceNo ? `· ${p.referenceNo}` : ''}
                          </div>
                          <div className="text-[11px] text-slate-500">
                            {formatDateTime(p.createdAt)}
                          </div>
                        </div>
                        <div className="font-mono font-bold text-emerald-600">
                          -{formatBdt(p.amount)}
                        </div>
                      </div>
                    ))}
                    {dealerPayments.length === 0 && (
                      <div className="p-4 text-center text-slate-400">No payments logged</div>
                    )}
                  </div>
                </div>
              </div>
            </div>
          </div>
        </div>
      )}

      <CsvImportModal
        open={csvImportOpen}
        onClose={() => setCsvImportOpen(false)}
        lang={lang}
        title={
          lang === 'bn'
            ? `বাল্ক ${preset.dealerSingularBn} তালিকা ইমপোর্ট (CSV)`
            : `Bulk Import ${preset.dealerSingularEn} List (CSV)`
        }
        subtitle={
          lang === 'bn'
            ? 'Excel/CSV ফাইল আপলোড করে একসাথে শত শত কাস্টমার/ডিলার ও তাদের বকেয়া যোগ করুন।'
            : 'Upload a CSV file to import customers, dealers, districts, phones, and opening dues.'
        }
        templateFilename="hishabdesk_customers_template.csv"
        templateHeaders={[
          'Name',
          'Shop Name',
          'Phone',
          'District',
          'Address',
          'Courier',
          'Tier',
          'Credit Limit',
          'Current Due',
          'Total Purchased',
          'Due Date',
        ]}
        templateSampleRows={[
          ['Md. Karim Hossain', 'Karim Enterprise', '01711223344', 'Bogura', 'Station Road', 'Sundarban Courier', 'District Wholesale', 200000, 15000, 120000, '2026-12-30'],
          ['Sadia Rahman', 'Rahman Point', '01812334455', 'Chattogram', 'Agrabad', 'Steadfast Courier', 'Sub-Dealer', 100000, 0, 54000, ''],
        ]}
        previewColumns={[
          { key: 'shopName', label: 'Shop / Party' },
          { key: 'name', label: 'Owner' },
          { key: 'phone', label: 'Phone' },
          { key: 'district', label: 'District' },
          { key: 'currentDue', label: 'Due', align: 'right' },
        ]}
        parseRows={(rows) => {
          const firstLower = rows[0].map((c) => c.toLowerCase());
          const hasHeader = firstLower.some(
            (c) => c.includes('name') || c.includes('phone') || c.includes('shop')
          );
          const dataRows = hasHeader ? rows.slice(1) : rows;
          const col = (aliases: string[], fallback: number) => {
            if (!hasHeader) return fallback;
            const i = firstLower.findIndex((h) => aliases.some((a) => h.includes(a)));
            return i >= 0 ? i : fallback;
          };
          const iName = col(['owner', 'name'], 0);
          const iShop = col(['shop', 'business', 'store'], 1);
          const iPhone = col(['phone', 'mobile'], 2);
          const iDist = col(['district', 'city'], 3);
          const iAddr = col(['address'], 4);
          const iCour = col(['courier'], 5);
          const iTier = col(['tier', 'type'], 6);
          const iLimit = col(['limit'], 7);
          const iDue = col(['current due', 'due'], 8);
          const iTotal = col(['total'], 9);
          const iDueDate = col(['deadline', 'due date'], 10);

          const items: Array<Record<string, unknown>> = [];
          let skippedCount = 0;
          for (const r of dataRows) {
            const owner = (r[iName] || '').trim();
            const shop = (r[iShop] || owner).trim();
            if (!owner && !shop) {
              skippedCount += 1;
              continue;
            }
            items.push({
              name: owner || shop,
              shopName: shop || owner,
              phone: (r[iPhone] || '01700000000').trim(),
              district: (r[iDist] || 'Dhaka').trim(),
              address: (r[iAddr] || '').trim(),
              preferredCourier: (r[iCour] || 'Sundarban Courier').trim(),
              tier: (r[iTier] || 'District Wholesale').trim(),
              creditLimit: Math.max(0, Number(r[iLimit]) || 0),
              currentDue: Number(r[iDue]) || 0,
              totalPurchased: Math.max(0, Number(r[iTotal]) || 0),
              dueDate: (r[iDueDate] || '').trim(),
            });
          }
          return { items, skippedCount };
        }}
        onImport={async (items) => {
          const count = await saveDealersBulk(
            orgId,
            uid,
            items as Parameters<typeof saveDealersBulk>[2]
          );
          await onRefresh();
          return count;
        }}
      />
    </div>
  );
}
