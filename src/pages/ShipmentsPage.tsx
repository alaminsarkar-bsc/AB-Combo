import { CheckCircle2, Download, PackageCheck, Plus, Ship, Trash2, Upload, X } from 'lucide-react';
import { useState } from 'react';
import { CsvImportModal } from '../components/CsvImportModal';
import { ButtonHint } from '../components/UserManualCenter';
import { getBusinessPreset, type BusinessPreset } from '../config/businessPresets';
import {
  getDefaultExchangeRate,
  getImportOrigin,
  getOriginLabel,
  IMPORT_ORIGINS,
} from '../config/countries';
import { makeL, useT } from '../i18n';
import { useBackHandler } from '../hooks/useMobileBack';
import {
  advanceShipmentStatus,
  createChinaShipment,
  receiveShipmentIntoStock,
  saveShipmentsBulk,
} from '../services/erpService';
import type {
  ChinaShipment,
  ImportOriginCode,
  LangCode,
  Product,
  ShipmentItem,
  ShippingMode,
} from '../types';
import {
  exportCsvFile,
  formatBdt,
  formatDateOnly,
  formatImportCurrency,
  getActiveCurrencyCode,
  getActiveCurrencySymbol,
} from '../utils/format';

interface ShipmentsPageProps {
  lang: LangCode;
  isAdminView: boolean;
  orgId: string;
  uid: string;
  defaultRmbRate: number;
  defaultImportCountry?: ImportOriginCode;
  businessPreset?: BusinessPreset;
  products: Product[];
  shipments: ChinaShipment[];
  defaultBranchId?: string;
  onRefresh: () => Promise<void>;
}

export function ShipmentsPage({
  lang,
  isAdminView,
  orgId,
  uid,
  defaultRmbRate,
  defaultImportCountry = 'CN',
  businessPreset,
  products,
  shipments,
  defaultBranchId,
  onRefresh,
}: ShipmentsPageProps) {
  const t = useT(lang);
  const L = makeL(lang);
  const curSym = getActiveCurrencySymbol();
  const storeCurCode = getActiveCurrencyCode();
  const preset = businessPreset || getBusinessPreset('mobile_parts');
  const [createOpen, setCreateOpen] = useState(false);
  const [csvImportOpen, setCsvImportOpen] = useState(false);
  const [receiving, setReceiving] = useState<ChinaShipment | null>(null);
  const [receiveLines, setReceiveLines] = useState<ShipmentItem[]>([]);
  const [saving, setSaving] = useState(false);

  useBackHandler(createOpen, () => setCreateOpen(false));
  useBackHandler(Boolean(receiving), () => setReceiving(null));

  // Create shipment state
  const [originCountry, setOriginCountry] = useState<ImportOriginCode>(defaultImportCountry);
  const activeOrigin = getImportOrigin(originCountry);
  const [shipmentNo, setShipmentNo] = useState(
    `${defaultImportCountry}-${new Date().getFullYear()}-${Math.floor(100 + Math.random() * 899)}`
  );
  const [supplierName, setSupplierName] = useState('');
  const [supplierCity, setSupplierCity] = useState(activeOrigin.sampleCities[0] || '');
  const [shippingMode, setShippingMode] = useState<ShippingMode>('Air Express');
  const [cargoAgent, setCargoAgent] = useState('');
  const [rmbRate, setRmbRate] = useState(defaultRmbRate || 1);
  const [weightKg, setWeightKg] = useState(15);
  const [freightCostBdt, setFreightCostBdt] = useState(0);
  const [customsOtherBdt, setCustomsOtherBdt] = useState(0);
  const [notes, setNotes] = useState('');
  const [draftItems, setDraftItems] = useState<
    { productId: string; qtyOrdered: number; unitRmb: number }[]
  >([]);

  const handleSelectOrigin = (nextOrigin: ImportOriginCode) => {
    const origin = getImportOrigin(nextOrigin);
    setOriginCountry(nextOrigin);
    setSupplierCity(origin.sampleCities[0] || '');
    setRmbRate(getDefaultExchangeRate(origin.currencyCode, storeCurCode));
    setShipmentNo(`${nextOrigin}-${new Date().getFullYear()}-${Math.floor(100 + Math.random() * 899)}`);
  };

  const addDraftLine = () => {
    if (products.length === 0) return;
    const p = products[0];
    setDraftItems((prev) => [
      ...prev,
      { productId: p.id, qtyOrdered: 20, unitRmb: p.chinaPriceRmb || 45 },
    ]);
  };

  const totalGoodsRmb = draftItems.reduce((s, x) => s + x.qtyOrdered * x.unitRmb, 0);
  const totalGoodsBdt = totalGoodsRmb * rmbRate;
  const overheadBdt = freightCostBdt + customsOtherBdt;
  const totalLandedBdt = totalGoodsBdt + overheadBdt;

  const computeAllocatedCost = (unitRmb: number) => {
    if (totalGoodsRmb <= 0) return unitRmb * rmbRate;
    const lineShareRatio = (unitRmb * rmbRate) / totalGoodsBdt;
    return unitRmb * rmbRate + lineShareRatio * overheadBdt;
  };

  const handleCreateShipment = async (e: React.FormEvent) => {
    e.preventDefault();
    if (draftItems.length === 0) return;
    setSaving(true);
    try {
      const items: ShipmentItem[] = draftItems.map((line) => {
        const prod = products.find((p) => p.id === line.productId)!;
        return {
          productId: prod.id,
          sku: prod.sku,
          modelName: `${prod.brand} ${prod.modelName}`,
          qualityGrade: prod.qualityGrade,
          qtyOrdered: line.qtyOrdered,
          qtyReceived: 0,
          qtyDamaged: 0,
          unitRmb: line.unitRmb,
          allocatedCostBdt: Math.round(computeAllocatedCost(line.unitRmb)),
        };
      });

      await createChinaShipment(orgId, {
        shipmentNo,
        supplierName,
        supplierCity,
        shippingMode,
        cargoAgent,
        originCountry,
        importCurrency: activeOrigin.currencyCode,
        rmbRate,
        weightKg,
        freightCostBdt,
        customsOtherBdt,
        totalGoodsRmb,
        totalLandedBdt,
        status: 'ordered',
        items,
        notes,
        createdBy: uid,
      });
      setCreateOpen(false);
      setDraftItems([]);
      await onRefresh();
    } finally {
      setSaving(false);
    }
  };

  const openReceiveModal = (ship: ChinaShipment) => {
    setReceiving(ship);
    setReceiveLines(
      ship.items.map((it) => ({
        ...it,
        qtyReceived: it.qtyOrdered,
        qtyDamaged: 0,
      }))
    );
  };

  const handleConfirmReceive = async () => {
    if (!receiving) return;
    setSaving(true);
    try {
      await receiveShipmentIntoStock(receiving, receiveLines, products, defaultBranchId);
      setReceiving(null);
      await onRefresh();
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="space-y-4">
      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-4 flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-base font-semibold text-slate-900 dark:text-white">
            {L(
              'মাল্টি-কান্ট্রি ইমপোর্ট ও ল্যান্ডেড কস্ট',
              'Multi-Country Imports & Landed Costing',
              'मल्टी-कंट्री इम्पोर्ट और लैंडेड कॉस्ट',
              'ملٹی کنٹری امپورٹ اور لینڈڈ کاسٹ'
            )}
          </h2>
          <p className="text-xs text-slate-500">
            {L(
              'চায়না, ভারত, দুবাই, থাইল্যান্ড বা লোকাল সাপ্লায়ার লট — ভাড়া ও ক্লিয়ারিং খরচ সহ প্রতি পিস প্রকৃত ক্রয়মূল্য।',
              'Import from China, India, Dubai, Thailand or local hubs with automatic currency, freight & clearing cost split.',
              'चीन, भारत, दुबई, थाईलैंड या स्थानीय सप्लायर से भाड़ा व क्लियरिंग खर्च सहित सही प्रति-पीस लागत निकालें।',
              'چین، بھارت، دبئی، تھائی لینڈ یا مقامی سپلائر سے کرایہ اور کلیئرنگ لاگت سمیت فی پیس اصل قیمت نکالیں۔'
            )}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <ButtonHint text={L('শিপমেন্ট হিসাব এক্সেলে নিন', 'Export lots to CSV', 'शिपमेंट Excel में सेव करें', 'شپمنٹ Excel میں محفوظ کریں')}>
            <button
              type="button"
              onClick={() =>
                exportCsvFile(
                  'hishabdesk_shipments.csv',
                  ['Shipment No', 'Origin', 'Supplier', 'City', 'Mode', 'Agent', 'Currency', 'FX Rate', 'Weight KG', 'Goods Amount', 'Freight', 'Customs', 'Total Landed', 'Status', 'Notes'],
                  shipments.map((s) => [
                    s.shipmentNo,
                    s.originCountry || 'CN',
                    s.supplierName,
                    s.supplierCity || '',
                    s.shippingMode,
                    s.cargoAgent || '',
                    s.importCurrency || 'CNY',
                    s.rmbRate,
                    s.weightKg,
                    s.totalGoodsRmb,
                    s.freightCostBdt,
                    s.customsOtherBdt,
                    s.totalLandedBdt,
                    s.status,
                    s.notes || '',
                  ])
                )
              }
              className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium border border-slate-200 dark:border-slate-700 rounded-lg hover:bg-slate-50 dark:hover:bg-slate-800"
            >
              <Download className="w-3.5 h-3.5" />
              {L('CSV এক্সপোর্ট', 'Export CSV', 'CSV एक्सपोर्ट', 'CSV ایکسپورٹ')}
            </button>
          </ButtonHint>

          {isAdminView && (
            <>
              <ButtonHint text={L('CSV দিয়ে লট এন্ট্রি করুন', 'Bulk import lots', 'CSV से लॉट जोड़ें', 'CSV سے لاٹ شامل کریں')}>
                <button
                  type="button"
                  onClick={() => setCsvImportOpen(true)}
                  className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium border border-slate-200 dark:border-slate-700 rounded-lg hover:bg-slate-50 dark:hover:bg-slate-800"
                >
                  <Upload className="w-3.5 h-3.5" />
                  {L('CSV ইমপোর্ট', 'Import CSV', 'CSV इम्पोर्ट', 'CSV امپورٹ')}
                </button>
              </ButtonHint>
              <ButtonHint text={L('ল্যান্ডেড কস্ট অটো হিসাব', 'Auto landed cost split', 'ऑटो लैंडेड कॉस्ट', 'آٹو لینڈڈ کاسٹ')}>
                <button
                  type="button"
                  onClick={() => {
                    if (draftItems.length === 0 && products.length > 0) {
                      setDraftItems([
                        {
                          productId: products[0].id,
                          qtyOrdered: 25,
                          unitRmb: products[0].chinaPriceRmb || 50,
                        },
                      ]);
                    }
                    setCreateOpen(true);
                  }}
                  className="inline-flex items-center gap-2 px-4 py-2 bg-blue-600 hover:bg-blue-700 text-white text-xs font-semibold rounded-lg"
                >
                  <Plus className="w-4 h-4" />
                  {t.newShipment}
                </button>
              </ButtonHint>
            </>
          )}
        </div>
      </div>

      {/* Shipments List */}
      <div className="space-y-3">
        {shipments.map((ship) => (
          <div
            key={ship.id}
            className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5 space-y-4"
          >
            <div className="flex flex-wrap items-start justify-between gap-4">
              <div className="space-y-1">
                <div className="flex items-center gap-2.5">
                  <Ship className="w-4 h-4 text-blue-600" />
                  <span className="font-mono font-bold text-sm text-slate-900 dark:text-white">
                    {ship.shipmentNo}
                  </span>
                  <span className="text-xs text-slate-500">
                    · {ship.shippingMode} · {ship.cargoAgent || 'Cargo'}
                  </span>
                </div>
                <div className="text-xs text-slate-600 dark:text-slate-300">
                  {L('সাপ্লায়ার:', 'Supplier:', 'सप्लायर:', 'سپلائر:')} {ship.supplierName} ({ship.supplierCity || getOriginLabel(getImportOrigin(ship.originCountry), lang)}) ·{' '}
                  {formatDateOnly(ship.createdAt)}
                </div>
              </div>

              <div className="flex flex-wrap items-center gap-3">
                {isAdminView && (
                  <div className="text-right font-mono tabular-nums text-xs">
                    <div className="font-bold text-slate-900 dark:text-white">
                      {L('ল্যান্ডেড', 'Landed', 'लैंडेड', 'لینڈڈ')} {formatBdt(ship.totalLandedBdt)}
                    </div>
                    <div className="text-[11px] text-slate-500">
                      {formatImportCurrency(ship.totalGoodsRmb, ship.importCurrency)} @ {curSym}{ship.rmbRate} · {ship.weightKg}kg
                    </div>
                  </div>
                )}

                {isAdminView && ship.status !== 'received' && (
                  <div className="flex items-center gap-2">
                    <select
                      value={ship.status}
                      onChange={async (e) => {
                        await advanceShipmentStatus(
                          ship.id,
                          e.target.value as ChinaShipment['status']
                        );
                        await onRefresh();
                      }}
                      className="px-2.5 py-1.5 text-xs border border-slate-200 dark:border-slate-700 rounded-lg bg-slate-50 dark:bg-slate-950"
                    >
                      <option value="ordered">{L('অর্ডারকৃত', 'Ordered', 'ऑर्डर किया', 'آرڈر شدہ')}</option>
                      <option value="in_transit">{L('পথে আছে', 'In Transit', 'रास्ते में', 'راستے میں')}</option>
                      <option value="customs">{L('কাস্টমস / ক্লিয়ারিং', 'Customs / Clearing', 'कस्टम / क्लियरिंग', 'کسٹمز / کلیئرنگ')}</option>
                    </select>
                    <button
                      type="button"
                      onClick={() => openReceiveModal(ship)}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold rounded-lg"
                    >
                      <PackageCheck className="w-3.5 h-3.5" />
                      Receive &amp; QC
                    </button>
                  </div>
                )}

                {ship.status === 'received' && (
                  <div className="inline-flex items-center gap-1.5 text-xs font-semibold text-emerald-600 dark:text-emerald-400">
                    <CheckCircle2 className="w-4 h-4" />
                    Received in Stock
                  </div>
                )}
              </div>
            </div>

            <div className="overflow-x-auto border border-slate-100 dark:border-slate-800 rounded-lg">
              <table className="w-full text-xs">
                <thead className="bg-slate-50 dark:bg-slate-950/60 text-slate-500">
                  <tr>
                    <th className="px-3 py-2 text-left font-medium">Item / SKU</th>
                    <th className="px-3 py-2 text-left font-medium">Grade</th>
                    <th className="px-3 py-2 text-right font-medium">Ordered</th>
                    <th className="px-3 py-2 text-right font-medium">Good / Dmg</th>
                    {isAdminView && (
                      <>
                        <th className="px-3 py-2 text-right font-medium">{ship.importCurrency || 'CNY'}</th>
                        <th className="px-3 py-2 text-right font-medium">{L('ল্যান্ডেড / পিস', 'Landed Cost/pc', 'लागत/पीस', 'لاگت/پیس')}</th>
                      </>
                    )}
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                  {ship.items.map((it, idx) => (
                    <tr key={`${it.productId}_${idx}`}>
                      <td className="px-3 py-2">
                        <span className="font-medium text-slate-900 dark:text-white">
                          {it.modelName}
                        </span>
                        <span className="ms-2 font-mono text-[11px] text-slate-500">{it.sku}</span>
                      </td>
                      <td className="px-3 py-2 text-slate-600 dark:text-slate-300">
                        {it.qualityGrade}
                      </td>
                      <td className="px-3 py-2 text-right font-mono tabular-nums">
                        {it.qtyOrdered}
                      </td>
                      <td className="px-3 py-2 text-right font-mono tabular-nums">
                        {ship.status === 'received'
                          ? `${it.qtyReceived} ok / ${it.qtyDamaged} dmg`
                          : 'Pending'}
                      </td>
                      {isAdminView && (
                        <>
                          <td className="px-3 py-2 text-right font-mono tabular-nums">
                            {formatImportCurrency(it.unitRmb, ship.importCurrency)}
                          </td>
                          <td className="px-3 py-2 text-right font-mono tabular-nums font-semibold">
                            {formatBdt(it.allocatedCostBdt)}
                          </td>
                        </>
                      )}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        ))}

        {shipments.length === 0 && (
          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-10 text-center text-xs text-slate-500">
            {t.noData}
          </div>
        )}
      </div>

      {/* Create Shipment Modal */}
      {createOpen && (
        <div className="fixed inset-0 z-50 bg-slate-950/70 flex items-center justify-center p-4 overflow-y-auto">
          <form
            onSubmit={handleCreateShipment}
            className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl w-full max-w-3xl my-8 overflow-hidden"
          >
            <div className="px-5 py-4 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between">
              <h3 className="text-base font-semibold">{t.newShipment}</h3>
              <button
                type="button"
                onClick={() => setCreateOpen(false)}
                className="p-1.5 rounded-lg hover:bg-slate-100 dark:hover:bg-slate-800"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="p-5 space-y-4 text-xs">
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div>
                  <label className="block font-medium mb-1">
                    {L('ইমপোর্ট দেশ (Origin) *', 'Origin Country *', 'इम्पोर्ट देश *', 'امپورٹ ملک *')}
                  </label>
                  <select
                    value={originCountry}
                    onChange={(e) => handleSelectOrigin(e.target.value as ImportOriginCode)}
                    className="w-full px-3 py-2 border border-slate-200 dark:border-slate-700 rounded-lg bg-white dark:bg-slate-950"
                  >
                    {IMPORT_ORIGINS.map((o) => (
                      <option key={o.code} value={o.code}>
                        {getOriginLabel(o, lang)} ({o.currencyCode})
                      </option>
                    ))}
                  </select>
                  <p className="mt-1 text-[10px] text-slate-500 dark:text-slate-400 leading-snug">
                    {L('আবশ্যক: কোন দেশ থেকে মাল আসছে। মুদ্রা ও রেট অটো বসবে।', 'Required: origin country (auto-sets currency).')}
                  </p>
                </div>
                <div>
                  <label className="block font-medium mb-1">{L('শিপমেন্ট / লট নম্বর *', 'Shipment / Lot No *', 'शिपमेंट / लॉट नंबर *', 'شپمنٹ / لاٹ نمبر *')}</label>
                  <input
                    required
                    value={shipmentNo}
                    onChange={(e) => setShipmentNo(e.target.value)}
                    className="w-full px-3 py-2 font-mono border border-slate-200 dark:border-slate-700 rounded-lg bg-white dark:bg-slate-950"
                  />
                  <p className="mt-1 text-[10px] text-slate-500 dark:text-slate-400 leading-snug">
                    {L('আবশ্যক: এই লটের নিজস্ব আইডি বা শিপমেন্ট নম্বর।', 'Required: unique lot/shipment number.')}
                  </p>
                </div>
                <div>
                  <label className="block font-medium mb-1">{L('সাপ্লায়ার নাম *', 'Supplier Name *', 'सप्लायर का नाम *', 'سپلائر کا نام *')}</label>
                  <input
                    required
                    value={supplierName}
                    onChange={(e) => setSupplierName(e.target.value)}
                    placeholder={activeOrigin.sampleCities[0] || 'Supplier'}
                    className="w-full px-3 py-2 border border-slate-200 dark:border-slate-700 rounded-lg bg-white dark:bg-slate-950"
                  />
                  <p className="mt-1 text-[10px] text-slate-500 dark:text-slate-400 leading-snug">
                    {L('আবশ্যক: বিদেশি সাপ্লায়ার বা কোম্পানির নাম।', 'Required: overseas supplier name.')}
                  </p>
                </div>
                <div>
                  <label className="block font-medium mb-1">{L('শহর / মার্কেট', 'Origin City / Market', 'शहर / मार्केट', 'شہر / مارکیٹ')}</label>
                  <input
                    value={supplierCity}
                    onChange={(e) => setSupplierCity(e.target.value)}
                    className="w-full px-3 py-2 border border-slate-200 dark:border-slate-700 rounded-lg bg-white dark:bg-slate-950"
                  />
                  <p className="mt-1 text-[10px] text-slate-500 dark:text-slate-400 leading-snug">
                    {L('ঐচ্ছিক: শহর বা মার্কেটের নাম। ফাঁকা রাখলেও হবে।', 'Optional city/market; safe to leave blank.')}
                  </p>
                </div>
                <div>
                  <label className="block font-medium mb-1">{L('শিপিং মোড', 'Shipping Mode', 'शिपिंग मोड', 'شپنگ موڈ')}</label>
                  <select
                    value={shippingMode}
                    onChange={(e) => setShippingMode(e.target.value as ShippingMode)}
                    className="w-full px-3 py-2 border border-slate-200 dark:border-slate-700 rounded-lg bg-white dark:bg-slate-950"
                  >
                    <option value="Air Express">Air Express</option>
                    <option value="Air Cargo">Air Cargo</option>
                    <option value="Sea Freight">Sea Freight</option>
                    <option value="Hand Carry">Hand Carry / Road</option>
                  </select>
                  <p className="mt-1 text-[10px] text-slate-500 dark:text-slate-400 leading-snug">
                    {L('মাল আকাশপথ, নৌপথ নাকি হ্যান্ড ক্যারিতে আসছে।', 'Choose air, sea, or hand-carry transport.')}
                  </p>
                </div>
                <div>
                  <label className="block font-medium mb-1">
                    {L(`রেট (1 ${activeOrigin.currencyCode} → ${curSym})`, `FX Rate (1 ${activeOrigin.currencyCode} → ${curSym})`, `दर (1 ${activeOrigin.currencyCode} → ${curSym})`, `ریٹ (1 ${activeOrigin.currencyCode} → ${curSym})`)}
                  </label>
                  <input
                    type="number"
                    step="0.01"
                    value={rmbRate}
                    onChange={(e) => setRmbRate(Number(e.target.value) || 1)}
                    className="w-full px-3 py-2 font-mono border border-slate-200 dark:border-slate-700 rounded-lg bg-white dark:bg-slate-950"
                  />
                  <p className="mt-1 text-[10px] text-slate-500 dark:text-slate-400 leading-snug">
                    {L(`১ ${activeOrigin.currencyCode} সমান কত ${curSym}। এটি দিয়েই আসল খরচ হিসাব হয়।`, `Exchange rate used to convert foreign cost to ${curSym}.`)}
                  </p>
                </div>
                <div>
                  <label className="block font-medium mb-1">{L(`ওজন (KG) ও ভাড়া (${curSym})`, `Weight (KG) & Freight (${curSym})`, `वज़न (KG) और भाड़ा (${curSym})`, `وزن (KG) اور کرایہ (${curSym})`)}</label>
                  <div className="flex gap-2">
                    <input
                      type="number"
                      step="0.5"
                      value={weightKg}
                      onChange={(e) => setWeightKg(Number(e.target.value))}
                      className="w-20 px-2 py-2 font-mono border border-slate-200 dark:border-slate-700 rounded-lg bg-white dark:bg-slate-950"
                      placeholder="KG"
                    />
                    <input
                      type="number"
                      value={freightCostBdt}
                      onChange={(e) => setFreightCostBdt(Number(e.target.value))}
                      className="flex-1 px-3 py-2 font-mono border border-slate-200 dark:border-slate-700 rounded-lg bg-white dark:bg-slate-950"
                      placeholder={`Freight ${curSym}`}
                    />
                  </div>
                  <p className="mt-1 text-[10px] text-slate-500 dark:text-slate-400 leading-snug">
                    {L('মোট কেজি ও কার্গো ভাড়া দিলে পিসপ্রতি ল্যান্ডেড দর অটো বের হবে।', 'Freight auto-allocates into landed cost per piece.')}
                  </p>
                </div>
                <div>
                  <label className="block font-medium mb-1">{L(`কাস্টমস ও ক্লিয়ারিং (${curSym})`, `Customs & Clearing (${curSym})`, `कस्टम और क्लियरिंग (${curSym})`, `کسٹمز اور کلیئرنگ (${curSym})`)}</label>
                  <input
                    type="number"
                    value={customsOtherBdt}
                    onChange={(e) => setCustomsOtherBdt(Number(e.target.value))}
                    className="w-full px-3 py-2 font-mono border border-slate-200 dark:border-slate-700 rounded-lg bg-white dark:bg-slate-950"
                  />
                  <p className="mt-1 text-[10px] text-slate-500 dark:text-slate-400 leading-snug">
                    {L('শুল্ক/সিঅ্যান্ডএফ খরচ। না থাকলে 0 রাখুন।', 'Customs/clearing cost; 0 if none.')}
                  </p>
                </div>
                <div>
                  <label className="block font-medium mb-1">{L('কার্গো এজেন্ট', 'Cargo Agent', 'कार्गो एजेंट', 'کارگو ایجنٹ')}</label>
                  <input
                    value={cargoAgent}
                    onChange={(e) => setCargoAgent(e.target.value)}
                    className="w-full px-3 py-2 border border-slate-200 dark:border-slate-700 rounded-lg bg-white dark:bg-slate-950"
                  />
                  <p className="mt-1 text-[10px] text-slate-500 dark:text-slate-400 leading-snug">
                    {L('ঐচ্ছিক: কুরিয়ার/কার্গো এজেন্টের নাম। ফাঁকা রাখলেও হবে।', 'Optional cargo agent; safe to leave blank.')}
                  </p>
                </div>
              </div>

              <div className="space-y-2">
                <div className="flex items-center justify-between">
                  <span className="font-semibold">Display Items in Shipment</span>
                  <button
                    type="button"
                    onClick={addDraftLine}
                    className="text-blue-600 font-semibold hover:underline"
                  >
                    + Add SKU Line
                  </button>
                </div>

                <div className="space-y-2 max-h-56 overflow-y-auto">
                  {draftItems.map((line, idx) => (
                    <div
                      key={idx}
                      className="grid grid-cols-12 gap-2 items-center bg-slate-50 dark:bg-slate-950 p-2 rounded-lg border border-slate-200 dark:border-slate-800"
                    >
                      <select
                        value={line.productId}
                        onChange={(e) => {
                          const prod = products.find((p) => p.id === e.target.value);
                          setDraftItems((prev) =>
                            prev.map((x, i) =>
                              i === idx
                                ? {
                                    ...x,
                                    productId: e.target.value,
                                    unitRmb: prod?.chinaPriceRmb || x.unitRmb,
                                  }
                                : x
                            )
                          );
                        }}
                        className="col-span-6 px-2 py-1.5 border border-slate-200 dark:border-slate-700 rounded bg-white dark:bg-slate-900"
                      >
                        {products.map((p) => (
                          <option key={p.id} value={p.id}>
                            {p.brand} {p.modelName} ({p.qualityGrade})
                          </option>
                        ))}
                      </select>
                      <input
                        type="number"
                        min={1}
                        value={line.qtyOrdered}
                        onChange={(e) =>
                          setDraftItems((prev) =>
                            prev.map((x, i) =>
                              i === idx ? { ...x, qtyOrdered: Number(e.target.value) || 1 } : x
                            )
                          )
                        }
                        className="col-span-2 px-2 py-1.5 font-mono border border-slate-200 dark:border-slate-700 rounded bg-white dark:bg-slate-900"
                        placeholder="Qty"
                      />
                      <input
                        type="number"
                        step="0.5"
                        min={0}
                        value={line.unitRmb}
                        onChange={(e) =>
                          setDraftItems((prev) =>
                            prev.map((x, i) =>
                              i === idx ? { ...x, unitRmb: Number(e.target.value) || 0 } : x
                            )
                          )
                        }
                        className="col-span-2 px-2 py-1.5 font-mono border border-slate-200 dark:border-slate-700 rounded bg-white dark:bg-slate-900"
                        placeholder="RMB"
                      />
                      <div className="col-span-1 text-right font-mono text-[11px] font-semibold">
                        {formatBdt(computeAllocatedCost(line.unitRmb))}
                      </div>
                      <button
                        type="button"
                        onClick={() =>
                          setDraftItems((prev) => prev.filter((_, i) => i !== idx))
                        }
                        className="col-span-1 flex justify-end text-red-500"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  ))}
                </div>
              </div>

              <div className="flex flex-wrap items-center justify-between bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg p-3 font-mono tabular-nums">
                <span>Goods: {formatImportCurrency(totalGoodsRmb, activeOrigin.currencyCode)} ({formatBdt(totalGoodsBdt)})</span>
                <span>Freight + Customs: {formatBdt(overheadBdt)}</span>
                <span className="font-bold text-slate-900 dark:text-white">
                  Total Landed: {formatBdt(totalLandedBdt)}
                </span>
              </div>
            </div>

            <div className="px-5 py-4 border-t border-slate-200 dark:border-slate-800 flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setCreateOpen(false)}
                className="px-4 py-2 text-xs font-medium border border-slate-200 dark:border-slate-700 rounded-lg"
              >
                {t.cancel}
              </button>
              <button
                type="submit"
                disabled={saving || draftItems.length === 0}
                className="px-5 py-2 text-xs font-semibold bg-blue-600 hover:bg-blue-700 text-white rounded-lg disabled:opacity-50"
              >
                {saving ? t.loading : 'Save Shipment'}
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Receive & QC Check Modal */}
      {receiving && (
        <div className="fixed inset-0 z-50 bg-slate-950/70 flex items-center justify-center p-4 overflow-y-auto">
          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl w-full max-w-2xl overflow-hidden">
            <div className="px-5 py-4 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between">
              <h3 className="text-base font-semibold">
                Receive &amp; QC Check — {receiving.shipmentNo}
              </h3>
              <button
                type="button"
                onClick={() => setReceiving(null)}
                className="p-1.5 rounded-lg hover:bg-slate-100 dark:hover:bg-slate-800"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="p-5 space-y-3 text-xs">
              <p className="text-slate-500">
                Verify physical good pieces vs transit-broken displays. Confirming will add good
                pieces directly to live inventory and update landed costs.
              </p>
              {receiveLines.map((line, idx) => (
                <div
                  key={line.productId}
                  className="grid grid-cols-12 gap-2 items-center border border-slate-200 dark:border-slate-800 rounded-lg p-2.5"
                >
                  <div className="col-span-6">
                    <div className="font-semibold">{line.modelName}</div>
                    <div className="text-[11px] font-mono text-slate-500">
                      Ordered: {line.qtyOrdered} · Cost: {formatBdt(line.allocatedCostBdt)}
                    </div>
                  </div>
                  <div className="col-span-3">
                    <label className="block text-[10px] text-emerald-600 font-semibold">
                      Good Qty
                    </label>
                    <input
                      type="number"
                      min={0}
                      value={line.qtyReceived}
                      onChange={(e) =>
                        setReceiveLines((prev) =>
                          prev.map((x, i) =>
                            i === idx ? { ...x, qtyReceived: Number(e.target.value) || 0 } : x
                          )
                        )
                      }
                      className="w-full px-2 py-1 font-mono border border-slate-200 dark:border-slate-700 rounded bg-white dark:bg-slate-950"
                    />
                  </div>
                  <div className="col-span-3">
                    <label className="block text-[10px] text-red-600 font-semibold">
                      Transit Broken
                    </label>
                    <input
                      type="number"
                      min={0}
                      value={line.qtyDamaged}
                      onChange={(e) =>
                        setReceiveLines((prev) =>
                          prev.map((x, i) =>
                            i === idx ? { ...x, qtyDamaged: Number(e.target.value) || 0 } : x
                          )
                        )
                      }
                      className="w-full px-2 py-1 font-mono border border-slate-200 dark:border-slate-700 rounded bg-white dark:bg-slate-950"
                    />
                  </div>
                </div>
              ))}
            </div>
            <div className="px-5 py-4 border-t border-slate-200 dark:border-slate-800 flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setReceiving(null)}
                className="px-4 py-2 text-xs font-medium border border-slate-200 dark:border-slate-700 rounded-lg"
              >
                {t.cancel}
              </button>
              <button
                type="button"
                disabled={saving}
                onClick={handleConfirmReceive}
                className="px-5 py-2 text-xs font-semibold bg-emerald-600 hover:bg-emerald-700 text-white rounded-lg disabled:opacity-50"
              >
                {saving ? t.loading : 'Confirm & Update Stock'}
              </button>
            </div>
          </div>
        </div>
      )}

      <CsvImportModal
        open={csvImportOpen}
        onClose={() => setCsvImportOpen(false)}
        lang={lang}
        title={L(
          'শিপমেন্ট / বাল্ক লট ইমপোর্ট (CSV)',
          'Bulk Import Shipments (CSV)',
          'शिपमेंट / बल्क लॉट इम्पोर्ट (CSV)',
          'شپمنٹ / بلک لاٹ امپورٹ (CSV)'
        )}
        subtitle={L(
          'পূর্ববর্তী শিপমেন্ট বা বাল্ক অর্ডারের রেকর্ড CSV থেকে যোগ করুন।',
          'Import shipment / cargo lot records from Excel or CSV.',
          'पिछले शिपमेंट या बल्क ऑर्डर CSV से जोड़ें।',
          'پچھلی شپمنٹ یا بلک آرڈرز CSV سے شامل کریں۔'
        )}
        templateFilename="hishabdesk_shipments_template.csv"
        templateHeaders={[
          'Shipment No',
          'Supplier Name',
          'City',
          'Shipping Mode',
          'Cargo Agent',
          'RMB Rate',
          'Weight KG',
          'Total Goods RMB',
          'Freight BDT',
          'Customs BDT',
          'Item Summary',
          'Qty Ordered',
          'Status',
        ]}
        templateSampleRows={[
          ['LOT-2026-101', 'Shenzhen Global Trade', 'Shenzhen', 'Air Express', 'Dragon Cargo', 17.2, 12, 4500, 15000, 4500, 'Mixed Accessories Lot', 120, 'ordered'],
        ]}
        previewColumns={[
          { key: 'shipmentNo', label: 'Lot No' },
          { key: 'supplierName', label: 'Supplier' },
          { key: 'shippingMode', label: 'Mode' },
          { key: 'totalGoodsRmb', label: 'Goods RMB', align: 'right' },
          { key: 'status', label: 'Status' },
        ]}
        parseRows={(rows) => {
          const firstLower = rows[0].map((c) => c.toLowerCase());
          const hasHeader = firstLower.some(
            (c) => c.includes('shipment') || c.includes('supplier') || c.includes('lot')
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
            const shipmentNo = (r[col(['shipment', 'lot'], 0)] || '').trim();
            const supplierName = (r[col(['supplier'], 1)] || '').trim();
            if (!shipmentNo || !supplierName) {
              skippedCount += 1;
              continue;
            }
            items.push({
              shipmentNo,
              supplierName,
              supplierCity: (r[col(['city'], 2)] || '').trim(),
              shippingMode: (r[col(['mode'], 3)] || 'Air Express').trim(),
              cargoAgent: (r[col(['agent'], 4)] || '').trim(),
              rmbRate: Number(r[col(['rate'], 5)]) || defaultRmbRate,
              weightKg: Number(r[col(['weight', 'kg'], 6)]) || 0,
              totalGoodsRmb: Number(r[col(['goods', 'rmb'], 7)]) || 0,
              freightCostBdt: Number(r[col(['freight'], 8)]) || 0,
              customsOtherBdt: Number(r[col(['customs'], 9)]) || 0,
              itemName: (r[col(['item', 'summary'], 10)] || 'Imported Lot Item').trim(),
              qtyOrdered: Math.max(1, Number(r[col(['qty'], 11)]) || 1),
              status: (r[col(['status'], 12)] || 'ordered').trim(),
            });
          }
          return { items, skippedCount };
        }}
        onImport={async (items) => {
          const count = await saveShipmentsBulk(
            orgId,
            uid,
            items as Parameters<typeof saveShipmentsBulk>[2]
          );
          await onRefresh();
          return count;
        }}
      />
    </div>
  );
}
