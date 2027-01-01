import { CheckCircle2, Download, Plus, RotateCcw, ShieldAlert, Upload, X } from 'lucide-react';
import { useState } from 'react';
import { CsvImportModal } from '../components/CsvImportModal';
import { ButtonHint } from '../components/UserManualCenter';
import { getBusinessPreset, type BusinessPreset } from '../config/businessPresets';
import { makeL, useT } from '../i18n';
import { useBackHandler } from '../hooks/useMobileBack';
import { createRmaClaim, resolveRmaClaim, saveRmaClaimsBulk } from '../services/erpService';
import type {
  Dealer,
  LangCode,
  Product,
  RmaClaim,
  RmaIssueType,
  RmaResolution,
} from '../types';
import { exportCsvFile, formatDateTime } from '../utils/format';

interface RmaPageProps {
  lang: LangCode;
  orgId: string;
  uid: string;
  businessPreset?: BusinessPreset;
  products: Product[];
  dealers: Dealer[];
  rmaClaims: RmaClaim[];
  defaultBranchId?: string;
  onRefresh: () => Promise<void>;
}

export function RmaPage({
  lang,
  orgId,
  uid,
  businessPreset,
  products,
  dealers,
  rmaClaims,
  defaultBranchId,
  onRefresh,
}: RmaPageProps) {
  const t = useT(lang);
  const L = makeL(lang);
  const preset = businessPreset || getBusinessPreset('mobile_parts');
  const issueTypes = preset.issueTypes;
  const [modalOpen, setModalOpen] = useState(false);
  const [csvImportOpen, setCsvImportOpen] = useState(false);
  const [filter, setFilter] = useState<'all' | 'pending' | 'resolved'>('all');
  const [saving, setSaving] = useState(false);

  useBackHandler(modalOpen, () => setModalOpen(false));

  const [memoNo, setMemoNo] = useState('');
  const [dealerId, setDealerId] = useState('');
  const [customerName, setCustomerName] = useState('');
  const [productId, setProductId] = useState(products[0]?.id || '');
  const [qty, setQty] = useState(1);
  const [issueType, setIssueType] = useState<RmaIssueType>(issueTypes[0] || 'Return Request');
  const [sealIntact, setSealIntact] = useState(true);
  const [notPasted, setNotPasted] = useState(true);
  const [notes, setNotes] = useState('');

  const filtered = rmaClaims.filter((c) => {
    if (filter === 'pending') return c.resolution === 'pending';
    if (filter === 'resolved') return c.resolution !== 'pending';
    return true;
  });

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const prod = products.find((p) => p.id === productId);
    if (!prod) return;
    const dealer = dealers.find((d) => d.id === dealerId);
    setSaving(true);
    try {
      await createRmaClaim(orgId, {
        claimNo: `RMA-${Math.floor(1000 + Math.random() * 8999)}`,
        memoNo,
        dealerId,
        customerName: dealer ? dealer.shopName : customerName || 'Walk-in Customer',
        productId: prod.id,
        productName: `${prod.brand} ${prod.modelName}`,
        sku: prod.sku,
        qty,
        issueType,
        sealIntact,
        notPasted,
        resolution: 'pending',
        notes,
        createdBy: uid,
      });
      setModalOpen(false);
      setMemoNo('');
      setNotes('');
      await onRefresh();
    } finally {
      setSaving(false);
    }
  };

  const handleResolve = async (claim: RmaClaim, resolution: RmaResolution) => {
    const prod = products.find((p) => p.id === claim.productId);
    const credit = prod ? prod.wholesalePrice * claim.qty : 0;
    await resolveRmaClaim(
      claim,
      resolution,
      `${claim.notes || ''} [Resolved: ${resolution}]`.trim(),
      credit,
      prod,
      defaultBranchId
    );
    await onRefresh();
  };

  return (
    <div className="space-y-4">
      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-4 flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-base font-semibold text-slate-900 dark:text-white">
            {L(preset.navRmaBn, preset.navRmaEn, 'वारंटी और RMA', 'وارنٹی اور RMA')}
          </h2>
          <p className="text-xs text-slate-500">
            {L(
              'রিটার্ন, রিপ্লেসমেন্ট ও ওয়ারেন্টি ক্লেইম ট্র্যাকিং এবং CSV ইমপোর্ট/এক্সপোর্ট।',
              'Verify condition & manage returns, exchanges, or warranty claims with CSV tools.',
              'रिटर्न, रिप्लेसमेंट और वारंटी क्लेम ट्रैक करें व CSV से डेटा मैनेज करें।',
              'واپسی، تبدیلی اور وارنٹی کلیمز کو ٹریک کریں اور CSV سے ڈیٹا منظم کریں۔'
            )}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="flex items-center gap-1 p-1 bg-slate-100 dark:bg-slate-950 rounded-lg">
            {(['all', 'pending', 'resolved'] as const).map((k) => (
              <button
                key={k}
                type="button"
                onClick={() => setFilter(k)}
                className={`px-3 py-1 text-xs font-medium rounded-md capitalize ${
                  filter === k
                    ? 'bg-white dark:bg-slate-800 text-slate-900 dark:text-white shadow-xs'
                    : 'text-slate-500'
                }`}
              >
                {k}
              </button>
            ))}
          </div>

          <ButtonHint text={L('রিটার্ন তালিকা CSV নিন', 'Export RMA CSV', 'रिटर्न सूची CSV सेव करें', 'واپسی فہرست CSV محفوظ کریں')}>
            <button
              type="button"
              onClick={() =>
                exportCsvFile(
                  'hishabdesk_rma_returns.csv',
                  ['Claim No', 'Memo No', 'Customer', 'Product', 'SKU', 'Qty', 'Issue Type', 'Seal Intact', 'Not Pasted', 'Status', 'Notes'],
                  filtered.map((c) => [
                    c.claimNo,
                    c.memoNo || '',
                    c.customerName,
                    c.productName,
                    c.sku || '',
                    c.qty,
                    c.issueType,
                    c.sealIntact ? 'Yes' : 'No',
                    c.notPasted ? 'Yes' : 'No',
                    c.resolution,
                    c.notes || '',
                  ])
                )
              }
              className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium border border-slate-200 dark:border-slate-700 rounded-lg hover:bg-slate-50 dark:hover:bg-slate-800"
            >
              <Download className="w-3.5 h-3.5" />
              {L('CSV এক্সপোর্ট', 'Export', 'एक्सपोर्ट', 'ایکسپورٹ')}
            </button>
          </ButtonHint>

          <ButtonHint text={L('ক্লেইম একসাথে তুলুন', 'Bulk import claims', 'एक साथ क्लेम जोड़ें', 'ایک ساتھ کلیمز امپورٹ کریں')}>
            <button
              type="button"
              onClick={() => setCsvImportOpen(true)}
              className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium border border-slate-200 dark:border-slate-700 rounded-lg hover:bg-slate-50 dark:hover:bg-slate-800"
            >
              <Upload className="w-3.5 h-3.5" />
              {L('ইমপোর্ট', 'Import', 'इम्पोर्ट', 'امپورٹ')}
            </button>
          </ButtonHint>

          <ButtonHint text={L('সিল যাচাই ও ট্র্যাকিং', 'Track warranty seal', 'वारंटी सील जाँचें', 'وارنٹی سیل کی تصدیق')}>
            <button
              type="button"
              onClick={() => {
                if (!productId && products[0]) setProductId(products[0].id);
                setIssueType(issueTypes[0] || 'Return Request');
                setModalOpen(true);
              }}
              className="inline-flex items-center gap-1.5 px-4 py-2 bg-blue-600 hover:bg-blue-700 text-white text-xs font-semibold rounded-lg"
            >
              <Plus className="w-4 h-4" />
              {t.newRma}
            </button>
          </ButtonHint>
        </div>
      </div>

      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-xs">
            <thead className="bg-slate-50 dark:bg-slate-950/60 text-slate-500 border-b border-slate-200 dark:border-slate-800">
              <tr>
                <th className="px-4 py-3 text-left font-medium">Claim / Memo</th>
                <th className="px-4 py-3 text-left font-medium">Party &amp; Product</th>
                <th className="px-4 py-3 text-left font-medium">Issue &amp; QC Check</th>
                <th className="px-4 py-3 text-center font-medium">Status</th>
                <th className="px-4 py-3 text-right font-medium">Resolution Action</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
              {filtered.map((claim) => {
                const eligible = claim.sealIntact && claim.notPasted;
                return (
                  <tr key={claim.id} className="hover:bg-slate-50/70 dark:hover:bg-slate-800/40">
                    <td className="px-4 py-3">
                      <div className="font-mono font-bold text-slate-900 dark:text-white">
                        {claim.claimNo}
                      </div>
                      <div className="text-[11px] text-slate-500 font-mono">
                        Memo: {claim.memoNo || '—'} · {formatDateTime(claim.createdAt)}
                      </div>
                    </td>
                    <td className="px-4 py-3">
                      <div className="font-semibold">{claim.customerName}</div>
                      <div className="text-[11px] text-slate-500">
                        {claim.productName} ({claim.qty} pcs)
                      </div>
                    </td>
                    <td className="px-4 py-3">
                      <div className="font-medium text-slate-900 dark:text-slate-100">
                        {claim.issueType}
                      </div>
                      <div className="text-[11px] flex items-center gap-1.5 mt-0.5">
                        {eligible ? (
                          <span className="text-emerald-600 inline-flex items-center gap-1">
                            <CheckCircle2 className="w-3 h-3" /> Seal Intact · Not Pasted
                          </span>
                        ) : (
                          <span className="text-red-600 inline-flex items-center gap-1">
                            <ShieldAlert className="w-3 h-3" /> Seal/Paste Violation
                          </span>
                        )}
                      </div>
                    </td>
                    <td className="px-4 py-3 text-center font-mono font-semibold uppercase">
                      <span
                        className={
                          claim.resolution === 'pending'
                            ? 'text-amber-600'
                            : claim.resolution === 'rejected'
                            ? 'text-red-600'
                            : 'text-emerald-600'
                        }
                      >
                        {claim.resolution.replace('_', ' ')}
                      </span>
                    </td>
                    <td className="px-4 py-3 text-right">
                      {claim.resolution === 'pending' ? (
                        <div className="inline-flex flex-wrap justify-end gap-1">
                          <button
                            type="button"
                            onClick={() => handleResolve(claim, 'replaced')}
                            className="px-2 py-1 text-[11px] bg-emerald-600 text-white rounded hover:bg-emerald-700"
                          >
                            Swap Stock
                          </button>
                          {claim.dealerId && (
                            <button
                              type="button"
                              onClick={() => handleResolve(claim, 'credited')}
                              className="px-2 py-1 text-[11px] bg-blue-600 text-white rounded hover:bg-blue-700"
                            >
                              Credit Khata
                            </button>
                          )}
                          <button
                            type="button"
                            onClick={() => handleResolve(claim, 'china_return')}
                            className="px-2 py-1 text-[11px] border border-slate-300 dark:border-slate-700 rounded"
                          >
                            {L('সাপ্লায়ার রিটার্ন', 'Supplier Return', 'सप्लायर रिटर्न', 'سپلائر واپسی')}
                          </button>
                          <button
                            type="button"
                            onClick={() => handleResolve(claim, 'rejected')}
                            className="px-2 py-1 text-[11px] text-red-600 border border-red-200 dark:border-red-900 rounded"
                          >
                            Reject
                          </button>
                        </div>
                      ) : (
                        <span className="text-[11px] text-slate-500 dark:text-slate-400 inline-flex items-center gap-1">
                          <RotateCcw className="w-3 h-3" /> Closed
                        </span>
                      )}
                    </td>
                  </tr>
                );
              })}
              {filtered.length === 0 && (
                <tr>
                  <td colSpan={5} className="px-4 py-10 text-center text-slate-500">
                    {t.noData}
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </div>

      {modalOpen && (
        <div className="fixed inset-0 z-50 bg-slate-950/70 flex items-center justify-center p-4">
          <form
            onSubmit={handleSubmit}
            className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl w-full max-w-lg overflow-hidden"
          >
            <div className="px-5 py-4 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between">
              <h3 className="text-base font-semibold">{t.newRma}</h3>
              <button
                type="button"
                onClick={() => setModalOpen(false)}
                className="p-1.5 rounded-lg hover:bg-slate-100 dark:hover:bg-slate-800"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="p-5 space-y-3 text-xs">
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block font-medium mb-1">Dealer (Optional)</label>
                  <select
                    value={dealerId}
                    onChange={(e) => setDealerId(e.target.value)}
                    className="w-full px-3 py-2 border border-slate-200 dark:border-slate-700 rounded-lg bg-white dark:bg-slate-950"
                  >
                    <option value="">Walk-in / Counter</option>
                    {dealers.map((d) => (
                      <option key={d.id} value={d.id}>
                        {d.shopName} ({d.district})
                      </option>
                    ))}
                  </select>
                  <p className="mt-1 text-[10px] text-slate-500 dark:text-slate-400 leading-snug">
                    {L('ঐচ্ছিক: ডিলার হলে বাছুন; সাধারণ ক্রেতা হলে Walk-in রাখুন।', 'Pick dealer or leave Walk-in for counter customer.')}
                  </p>
                </div>
                <div>
                  <label className="block font-medium mb-1">Original Memo No</label>
                  <input
                    value={memoNo}
                    onChange={(e) => setMemoNo(e.target.value)}
                    placeholder="DP-1001"
                    className="w-full px-3 py-2 font-mono border border-slate-200 dark:border-slate-700 rounded-lg bg-white dark:bg-slate-950"
                  />
                  <p className="mt-1 text-[10px] text-slate-500 dark:text-slate-400 leading-snug">
                    {L('ঐচ্ছিক: আগের বিক্রির মেমো নম্বর (যাচাই করতে লাগে)।', 'Optional original memo ID for verification.')}
                  </p>
                </div>
              </div>

              {!dealerId && (
                <div>
                  <label className="block font-medium mb-1">Customer / Technician Name *</label>
                  <input
                    required
                    value={customerName}
                    onChange={(e) => setCustomerName(e.target.value)}
                    className="w-full px-3 py-2 border border-slate-200 dark:border-slate-700 rounded-lg bg-white dark:bg-slate-950"
                  />
                  <p className="mt-1 text-[10px] text-slate-500 dark:text-slate-400 leading-snug">
                    {L('আবশ্যক: ক্রেতা বা টেকনিশিয়ানের নাম লিখুন।', 'Required: customer or technician name.')}
                  </p>
                </div>
              )}

              <div>
                <label className="block font-medium mb-1">Defective Display / Touch SKU *</label>
                <select
                  required
                  value={productId}
                  onChange={(e) => setProductId(e.target.value)}
                  className="w-full px-3 py-2 border border-slate-200 dark:border-slate-700 rounded-lg bg-white dark:bg-slate-950"
                >
                  {products.map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.brand} {p.modelName} ({p.qualityGrade})
                    </option>
                  ))}
                </select>
                <p className="mt-1 text-[10px] text-slate-500 dark:text-slate-400 leading-snug">
                  {L('আবশ্যক: যে পণ্যটিতে সমস্যা হয়েছে সেটি তালিকা থেকে বাছুন।', 'Required: select the defective product.')}
                </p>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block font-medium mb-1">Defect / Issue Type</label>
                  <select
                    value={issueType}
                    onChange={(e) => setIssueType(e.target.value as RmaIssueType)}
                    className="w-full px-3 py-2 border border-slate-200 dark:border-slate-700 rounded-lg bg-white dark:bg-slate-950"
                  >
                    {issueTypes.map((it) => (
                      <option key={it} value={it}>
                        {it}
                      </option>
                    ))}
                  </select>
                  <p className="mt-1 text-[10px] text-slate-500 dark:text-slate-400 leading-snug">
                    {L('সমস্যার ধরন বাছুন।', 'Select defect/issue category.')}
                  </p>
                </div>
                <div>
                  <label className="block font-medium mb-1">Quantity</label>
                  <input
                    type="number"
                    min={1}
                    value={qty}
                    onChange={(e) => setQty(Number(e.target.value) || 1)}
                    className="w-full px-3 py-2 font-mono border border-slate-200 dark:border-slate-700 rounded-lg bg-white dark:bg-slate-950"
                  />
                  <p className="mt-1 text-[10px] text-slate-500 dark:text-slate-400 leading-snug">
                    {L('কয় পিস ফেরত এসেছে।', 'Number of defective units.')}
                  </p>
                </div>
              </div>

              <div className="flex flex-wrap gap-4 pt-1">
                <label className="inline-flex items-center gap-2 font-medium">
                  <input
                    type="checkbox"
                    checked={sealIntact}
                    onChange={(e) => setSealIntact(e.target.checked)}
                  />
                  Warranty Sticker / Seal Intact
                </label>
                <label className="inline-flex items-center gap-2 font-medium">
                  <input
                    type="checkbox"
                    checked={notPasted}
                    onChange={(e) => setNotPasted(e.target.checked)}
                  />
                  No Glue / Not Pasted
                </label>
              </div>
              <p className="-mt-1 text-[10px] text-slate-500 dark:text-slate-400 leading-snug">
                {L('স্টিকার অক্ষত ও আঠা ছাড়া থাকলেই সাধারণত ওয়ারেন্টি প্রযোজ্য হয়।', 'Confirm sticker and physical condition before approval.')}
              </p>

              <div>
                <label className="block font-medium mb-1">Testing Notes</label>
                <textarea
                  rows={2}
                  value={notes}
                  onChange={(e) => setNotes(e.target.value)}
                  className="w-full px-3 py-2 border border-slate-200 dark:border-slate-700 rounded-lg bg-white dark:bg-slate-950"
                />
                <p className="mt-1 text-[10px] text-slate-500 dark:text-slate-400 leading-snug">
                  {L('ঐচ্ছিক: টেস্ট করে যা পেলেন সংক্ষেপে লিখুন। ফাঁকা রাখলেও হবে।', 'Optional test notes; safe to leave blank.')}
                </p>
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
                {saving ? t.loading : 'Log RMA Claim'}
              </button>
            </div>
          </form>
        </div>
      )}

      <CsvImportModal
        open={csvImportOpen}
        onClose={() => setCsvImportOpen(false)}
        lang={lang}
        title={L(
          `${preset.navRmaBn} তালিকা ইমপোর্ট (CSV)`,
          `Bulk Import ${preset.navRmaEn} (CSV)`,
          'वारंटी और RMA इम्पोर्ट (CSV)',
          'وارنٹی اور RMA امپورٹ (CSV)'
        )}
        templateFilename="hishabdesk_rma_template.csv"
        templateHeaders={[
          'Claim No',
          'Memo No',
          'Customer Name',
          'Product Name',
          'SKU',
          'Qty',
          'Issue Type',
          'Seal Intact',
          'Not Pasted',
          'Status',
          'Notes',
        ]}
        templateSampleRows={[
          ['RMA-2001', 'HD-1001', 'Rahim Store', preset.sampleCsvRows[0]?.model || 'Sample Product', preset.sampleCsvRows[0]?.sku || 'SKU-01', 1, issueTypes[0] || 'Return Request', 'Yes', 'Yes', 'pending', ''],
        ]}
        previewColumns={[
          { key: 'claimNo', label: 'Claim No' },
          { key: 'customerName', label: 'Customer' },
          { key: 'productName', label: 'Product' },
          { key: 'qty', label: 'Qty', align: 'right' },
          { key: 'issueType', label: 'Issue' },
        ]}
        parseRows={(rows) => {
          const firstLower = rows[0].map((c) => c.toLowerCase());
          const hasHeader = firstLower.some(
            (c) => c.includes('claim') || c.includes('customer') || c.includes('product')
          );
          const dataRows = hasHeader ? rows.slice(1) : rows;
          const col = (aliases: string[], fb: number) => {
            if (!hasHeader) return fb;
            const i = firstLower.findIndex((h) => aliases.some((a) => h.includes(a)));
            return i >= 0 ? i : fb;
          };
          const items: Array<Record<string, unknown>> = [];
          let skippedCount = 0;
          for (const r of dataRows) {
            const productName = (r[col(['product'], 3)] || '').trim();
            if (!productName) {
              skippedCount += 1;
              continue;
            }
            const sealStr = (r[col(['seal'], 7)] || 'yes').toLowerCase();
            const pasteStr = (r[col(['paste'], 8)] || 'yes').toLowerCase();
            items.push({
              claimNo: (r[col(['claim'], 0)] || `RMA-${Math.floor(1000 + Math.random() * 8999)}`).trim(),
              memoNo: (r[col(['memo'], 1)] || '').trim(),
              customerName: (r[col(['customer'], 2)] || 'Walk-in Customer').trim(),
              productName,
              sku: (r[col(['sku'], 4)] || '').trim(),
              qty: Math.max(1, Number(r[col(['qty'], 5)]) || 1),
              issueType: (r[col(['issue'], 6)] || issueTypes[0] || 'Return Request').trim(),
              sealIntact: sealStr !== 'no' && sealStr !== 'false',
              notPasted: pasteStr !== 'no' && pasteStr !== 'false',
              resolution: (r[col(['status', 'resolution'], 9)] || 'pending').trim(),
              notes: (r[col(['note'], 10)] || '').trim(),
            });
          }
          return { items, skippedCount };
        }}
        onImport={async (items) => {
          const count = await saveRmaClaimsBulk(
            orgId,
            uid,
            items as Parameters<typeof saveRmaClaimsBulk>[2]
          );
          await onRefresh();
          return count;
        }}
      />
    </div>
  );
}
