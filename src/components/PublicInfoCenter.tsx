import {
  ArrowLeft,
  ArrowRight,
  Check,
  Copy,
  FileText,
  Headphones,
  Lock,
  MessageCircle,
  PhoneCall,
  Printer,
  ShoppingCart,
  Smartphone,
  X,
} from 'lucide-react';
import { useMemo, useState } from 'react';
import { YEARLY_SUBSCRIPTION_FEE_BDT } from '../services/erpService';
import type { LangCode } from '../types';
import { formatBdt } from '../utils/format';
import {
  HishabDeskLogo,
  SUPPORT_PHONE_DISPLAY,
  SUPPORT_PHONE_RAW,
  SUPPORT_TEL_HREF,
  SUPPORT_WHATSAPP_HREF,
} from './HishabDeskLogo';

export type PublicInfoTab = 'features' | 'help' | 'terms' | 'privacy';

interface FeatureCategory {
  id: 'pos' | 'inventory' | 'dealers' | 'finance' | 'platform';
  labelBn: string;
  labelEn: string;
}

interface FeatureItem {
  id: string;
  num: string;
  category: FeatureCategory['id'];
  titleBn: string;
  titleEn: string;
  benefitBn: string;
  benefitEn: string;
  pointsBn: string[];
  pointsEn: string[];
}

const FEATURE_CATEGORIES: FeatureCategory[] = [
  { id: 'pos', labelBn: 'POS ও বিলিং', labelEn: 'POS & Billing' },
  { id: 'inventory', labelBn: 'স্টক ও চায়না ইমপোর্ট', labelEn: 'Stock & Import' },
  { id: 'dealers', labelBn: '৬৪ জেলা ডিলার ও সাপ্লায়ার', labelEn: 'Dealers & Suppliers' },
  { id: 'finance', labelBn: 'ক্যাশবুক ও Z-রিপোর্ট', labelEn: 'Cashbook & Z-Report' },
  { id: 'platform', labelBn: 'অ্যাপ, নিরাপত্তা ও সাপোর্ট', labelEn: 'Apps & Security' },
];

const ALL_FEATURES: FeatureItem[] = [
  {
    id: 'pos-billing',
    num: '01',
    category: 'pos',
    titleBn: 'পাইকারি মেমো ও খুচরা কাউন্টার POS',
    titleEn: 'Wholesale Challan & Retail Counter POS',
    benefitBn: 'কাউন্টারে ভিড় কমবে ও প্রতি বিলে ভুল শূন্যে নামবে।',
    benefitEn: 'Eliminates manual billing errors and speeds up counter checkout.',
    pointsBn: [
      'জেলাভিত্তিক পাইকারি মেমো ও রিটেইল কাউন্টার POS মোড',
      'USB এবং মোবাইল ক্যামেরা বারকোড স্ক্যানিং সাপোর্ট',
      'A4 পাইকারি মেমো, 80mm থার্মাল রিসিট, কুরিয়ার স্লিপ ও প্রাইস কোটেশন প্রিন্ট',
      '১-ক্লিকে কাস্টমারের WhatsApp-এ মেমো ও পেমেন্ট তথ্য পাঠানো',
    ],
    pointsEn: [
      'Dedicated District Wholesale Memo & Retail Counter POS modes',
      'USB barcode scanner & mobile camera scan support',
      'A4 wholesale invoice, 80mm thermal receipt, courier slip & price quotation printing',
      'One-click WhatsApp memo and payment detail sharing',
    ],
  },
  {
    id: 'courier-cod',
    num: '02',
    category: 'pos',
    titleBn: 'কুরিয়ার CN ট্র্যাকিং ও কন্ডিশন (COD) হিসাব',
    titleEn: 'Courier CN Tracking & COD Condition Control',
    benefitBn: 'কুরিয়ারে পাঠানো কোনো পার্সেল বা কন্ডিশনের টাকা আর হারিয়ে যাবে না।',
    benefitEn: 'Tracks every courier parcel and pending Cash-on-Delivery settlement.',
    pointsBn: [
      'সুন্দরবন, এসএ পরিবহন, RedX, পাঠাও ও স্টেডফাস্ট কুরিয়ার সাপোর্ট',
      'কার্টন সংখ্যা, মেমো নম্বর ও CN স্লিপ নম্বর সংরক্ষণ',
      'বিক্রয় মেমো রিটার্ন ও অটোমেটিক স্টক-ডিলার ব্যালেন্স সমন্বয়',
    ],
    pointsEn: [
      'Built-in support for Sundarban, SA Paribahan, RedX, Pathao & Steadfast',
      'Tracks carton count, CN slip number & courier condition amounts',
      'Full memo reversal & automatic stock + dealer due restoration',
    ],
  },
  {
    id: 'china-import',
    num: '03',
    category: 'inventory',
    titleBn: 'চায়না ইমপোর্ট ও RMB-টু-BDT ল্যান্ডেড কস্টিং',
    titleEn: 'China Import & Automated RMB Landed Costing',
    benefitBn: 'কেজি ও ফ্রেইট খরচ সহ প্রতিটি পণ্যের আসল ক্রয়মূল্য মুহূর্তেই বের হবে।',
    benefitEn: 'Knows exact per-unit landed BDT cost including air/sea freight & customs.',
    pointsBn: [
      'Air Cargo ও Sea Cargo শিপমেন্ট ট্র্যাকিং ও অর্ডার স্ট্যাটাস আপডেট',
      'RMB রেট, ওজন (Kg), ফ্রেইট ও কাস্টমস খরচ অটোমেটিক প্রতিটি পিস-এ ভাগ',
      'রিসিভ করার সাথে সাথে মূল স্টক, ড্যামেজ স্টক ও গড় ক্রয়মূল্য আপডেট',
    ],
    pointsEn: [
      'Air & Sea cargo shipment pipeline tracking from order to warehouse receipt',
      'Automatically splits freight & customs across units by RMB value',
      'Updates sellable stock, damaged count & weighted landed cost on receipt',
    ],
  },
  {
    id: 'multi-branch',
    num: '04',
    category: 'inventory',
    titleBn: 'মাল্টি-ব্রাঞ্চ / গোডাউন ও স্টক ট্রান্সফার',
    titleEn: 'Multi-Branch / Godown & Inter-Branch Transfers',
    benefitBn: 'মেইন শোরুম, গোডাউন ও সার্ভিস সেন্টারের স্টক আলাদাভাবে নিয়ন্ত্রণ করা যাবে।',
    benefitEn: 'Track stock across main showroom, warehouse godowns & service points.',
    pointsBn: [
      'শোরুম, গোডাউন ও সার্ভিস পয়েন্ট অনুযায়ী আলাদা স্টক হিসাব',
      'এক ব্রাঞ্চ থেকে অন্য ব্রাঞ্চে পার্সেল ট্রান্সফার ভাউচার ও ইতিহাস',
      'বারকোড স্টিকার লেবেল প্রিন্ট, বাল্ক CSV ইমপোর্ট ও লো-স্টক অ্যালার্ট',
    ],
    pointsEn: [
      'Location-level stock quantities across showrooms, godowns & service centers',
      'Atomic stock transfer vouchers with full movement audit log',
      'Barcode sticker printing, bulk CSV SKU import & low-stock reorder alerts',
    ],
  },
  {
    id: 'dealer-khata',
    num: '05',
    category: 'dealers',
    titleBn: '৬৪ জেলা ডিলার খাতা ও অটো বাকি ডেডলাইন রিমাইন্ডার',
    titleEn: '64-District Dealer Khata & Automated Due Reminders',
    benefitBn: 'বকেয়া আদায় দ্রুত হবে এবং মেয়াদোত্তীর্ণ বাকি ড্যাশবোর্ডেই চোখে পড়বে।',
    benefitEn: 'Speeds up due collection with automatic overdue & upcoming deadline alerts.',
    pointsBn: [
      '৬৪ জেলা ফিল্টার, ক্রেডিট লিমিট ও প্রতি ডিলারের পূর্ণাঙ্গ মেমো-পেমেন্ট খাতা',
      'বাকি পরিশোধের শেষ তারিখ (+7d/+15d/+30d) ও মেয়াদোত্তীর্ণ অ্যালার্ট ব্যাজ',
      'ড্যাশবোর্ড থেকেই ১-ক্লিকে WhatsApp বকেয়া তাগাদা ও রিমাইন্ডার সময় রেকর্ড',
    ],
    pointsEn: [
      '64-district filter, credit limits & complete dealer memo/payment ledger',
      'Due payment deadlines (+7d/+15d/+30d) with Overdue & Upcoming indicators',
      'Dashboard overdue alert panel with 1-click WhatsApp reminder tracking',
    ],
  },
  {
    id: 'local-purchase-return',
    num: '06',
    category: 'dealers',
    titleBn: 'লোকাল সাপ্লায়ার ক্রয়, বাকি ও পারচেজ রিটার্ন',
    titleEn: 'Local Market Purchases, Payables & Purchase Returns',
    benefitBn: 'দেশি পাইকারদের ক্রয়, দেনা পরিশোধ ও ফেরত মালের হিসাব স্বচ্ছ থাকবে।',
    benefitEn: 'Keeps local market supplier bills, payable balances & returns accurate.',
    pointsBn: [
      'সাপ্লায়ার ডিরেক্টরি, ক্রয় বিল তৈরি ও গড় ক্রয়মূল্য স্বয়ংক্রিয় আপডেট',
      'সাপ্লায়ার দেনা পরিশোধ ও লেজার ট্র্যাকিং',
      'নষ্ট বা ভুল পণ্য সাপ্লায়ারকে রিটার্ন করে বাকি সমন্বয় বা ক্যাশ রিফান্ড গ্রহণ',
    ],
    pointsEn: [
      'Supplier directory, purchase bill entry & automatic weighted cost update',
      'Supplier due payment recording linked directly to wallet cashbook',
      'Purchase Return vouchers reducing stock & adjusting supplier due or wallet cash',
    ],
  },
  {
    id: 'cashbook-zreport',
    num: '07',
    category: 'finance',
    titleBn: 'লাইভ ওয়ালেট, ডেইলি ক্যাশ ক্লোজিং (Z-রিপোর্ট) ও প্রফিট',
    titleEn: 'Multi-Wallet Cashbook, Daily Z-Report & Profit Analytics',
    benefitBn: 'দিনশেষে ড্রয়ারের নগদ টাকা ও বিকাশ/নগদ ব্যালেন্সে এক টাকাও গরমিল হবে না।',
    benefitEn: 'Reconciles physical cash drawer vs digital wallets at every shift close.',
    pointsBn: [
      'Cash, bKash, Nagad, Rocket, Bank ও Courier Condition ওয়ালেট ব্যালেন্স',
      'ডেইলি ক্যাশ রেজিস্টার ক্লোজিং (Opening Cash + ইনফ্লো - আউটফ্লো vs হাতে গোনা ক্যাশ)',
      'সত্যিকারের নেট প্রফিট, দোকানের খরচ, ওনার ডিপোজিট/উত্তোলন ও স্টাফ পে-রোল',
    ],
    pointsEn: [
      'Live balances across Cash, bKash, Nagad, Rocket, Bank & Courier COD',
      'Daily Shift / Z-Report drawer closing with over/short discrepancy calculation',
      'True net profit reports, daily expenses, owner cash adjustments & staff payroll',
    ],
  },
  {
    id: 'rma-audit',
    num: '08',
    category: 'finance',
    titleBn: 'ওয়ারেন্টি RMA ট্র্যাকিং ও পূর্ণাঙ্গ অডিট লগ',
    titleEn: 'Warranty RMA Claims & Full Activity Audit Log',
    benefitBn: 'কোনো স্টাফ কখন কী পরিবর্তন করল তা সবসময় অ্যাডমিনের নজরে থাকবে।',
    benefitEn: 'Prevents warranty fraud and logs every sensitive action for the owner.',
    pointsBn: [
      'সিল অক্ষত ও পেস্টবিহীন শর্ত যাচাইসহ কাস্টমার ও ডিলার RMA ম্যানেজমেন্ট',
      'প্রতিটি বিক্রি, রিটার্ন, স্টক ট্রান্সফার ও ক্যাশ ক্লোজিংয়ের অডিট লগ',
      '১-ক্লিকে পুরো দোকানের ডেটা JSON ব্যাকআপ এবং Excel/CSV এক্সপোর্ট',
    ],
    pointsEn: [
      'Warranty seal & paste verification workflow for replacements or credit notes',
      'Tamper-evident audit trail for sales, returns, transfers & cash closings',
      'One-click full store JSON backup & CSV exports for every report',
    ],
  },
  {
    id: 'multiplatform-security',
    num: '09',
    category: 'platform',
    titleBn: 'মোবাইল, পিসি EXE, রোল সিকিউরিটি ও বাংলা-ইংরেজি মোড',
    titleEn: 'Android App, Windows EXE, RBAC Security & Bilingual UI',
    benefitBn: 'যেকোনো ডিভাইস থেকে নিরাপদ রিয়েল-টাইম ক্লাউড সিঙ্ক ও স্টাফ নিয়ন্ত্রণ।',
    benefitEn: 'Run smoothly on Android, Windows Desktop & Web with strict staff permissions.',
    pointsBn: [
      'মালিক/অ্যাডমিন অনুমোদন ছাড়া স্টাফ প্রবেশ অসম্ভব + ক্রয়মূল্য ও প্রফিট হাইড (Staff Mode)',
      'বাংলা ও English ভাষা এবং Light/Dark মোড (ব্রাউজারে সেভ থাকে)',
      'অ্যান্ড্রয়েড অ্যাপ ও অটো-আপডেটেবল Windows Desktop EXE ইনস্টলার সাপোর্ট',
    ],
    pointsEn: [
      'Admin approval gate for staff accounts + cost/profit privacy toggle',
      'Instant Bangla & English switch plus persisted Light/Dark theme',
      'Installable mobile experience & auto-updating Windows Desktop EXE support',
    ],
  },
];

interface PublicInfoModalProps {
  open: boolean;
  tab: PublicInfoTab;
  lang: LangCode;
  isSignedIn: boolean;
  onChangeTab: (tab: PublicInfoTab) => void;
  onClose: () => void;
  onStartTrial?: () => void;
}

export function PublicInfoModal({
  open,
  tab,
  lang,
  isSignedIn,
  onChangeTab,
  onClose,
  onStartTrial,
}: PublicInfoModalProps) {
  const [featureFilter, setFeatureFilter] = useState<'all' | FeatureCategory['id']>('all');
  const [copiedList, setCopiedList] = useState(false);
  const [copiedSupport, setCopiedSupport] = useState(false);

  const visibleFeatures = useMemo(() => {
    if (featureFilter === 'all') return ALL_FEATURES;
    return ALL_FEATURES.filter((f) => f.category === featureFilter);
  }, [featureFilter]);

  if (!open) return null;

  const handleCopyFeatureSummary = async () => {
    const lines = [
      lang === 'bn'
        ? `HishabDesk — সম্পূর্ণ ব্যবসা ও শোরুম ম্যানেজমেন্ট সফটওয়্যার`
        : `HishabDesk — Complete Wholesale, Retail POS & Import ERP`,
      lang === 'bn'
        ? `১৫ দিন ফ্রি ট্রায়াল | বাৎসরিক প্যাকেজ: ${formatBdt(YEARLY_SUBSCRIPTION_FEE_BDT)} / বছর`
        : `15-Day Free Trial | Yearly Plan: ${formatBdt(YEARLY_SUBSCRIPTION_FEE_BDT)} / Year`,
      '',
      ...ALL_FEATURES.map((f) =>
        lang === 'bn'
          ? `${f.num}. ${f.titleBn}\n   সুবিধা: ${f.benefitBn}\n   ${f.pointsBn.map((p) => `- ${p}`).join('\n   ')}`
          : `${f.num}. ${f.titleEn}\n   Benefit: ${f.benefitEn}\n   ${f.pointsEn.map((p) => `- ${p}`).join('\n   ')}`
      ),
    ];
    try {
      await navigator.clipboard.writeText(lines.join('\n'));
      setCopiedList(true);
      setTimeout(() => setCopiedList(false), 2500);
    } catch {
      // Clipboard fallback ignored if blocked
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 bg-slate-50 dark:bg-slate-950 text-slate-900 dark:text-slate-100 overflow-y-auto"
      role="dialog"
      aria-modal="true"
      aria-label="HishabDesk Features and Legal Information"
    >
      {/* Top Bar (3-zone contract) */}
      <header className="sticky top-0 z-30 bg-white/95 dark:bg-slate-900/95 backdrop-blur-md border-b border-slate-200 dark:border-slate-800">
        <div className="max-w-6xl mx-auto px-4 sm:px-6 h-16 flex items-center justify-between gap-4 sm:gap-8">
          <button
            type="button"
            onClick={onClose}
            className="text-base sm:text-lg font-bold tracking-tight text-slate-900 dark:text-white whitespace-nowrap shrink-0 inline-flex items-center gap-2.5"
          >
            <ArrowLeft className="w-4 h-4 text-slate-500" />
            <HishabDeskLogo size="sm" />
            <span>HishabDesk</span>
          </button>

          <nav className="flex items-center gap-4 sm:gap-6 text-xs sm:text-sm font-medium overflow-x-auto">
            <button
              type="button"
              onClick={() => onChangeTab('features')}
              className={`whitespace-nowrap shrink-0 py-1 border-b-2 transition-colors ${
                tab === 'features'
                  ? 'border-blue-600 text-blue-600 dark:text-blue-400 font-semibold'
                  : 'border-transparent text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
              }`}
            >
              {lang === 'bn' ? 'সকল ফিচার ও সুবিধা' : 'All Features'}
            </button>
            <button
              type="button"
              onClick={() => onChangeTab('help')}
              className={`whitespace-nowrap shrink-0 py-1 border-b-2 transition-colors ${
                tab === 'help'
                  ? 'border-blue-600 text-blue-600 dark:text-blue-400 font-semibold'
                  : 'border-transparent text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
              }`}
            >
              {lang === 'bn' ? 'হেল্প ডেস্ক (সাপোর্ট)' : 'Help Desk'}
            </button>
            <button
              type="button"
              onClick={() => onChangeTab('terms')}
              className={`whitespace-nowrap shrink-0 py-1 border-b-2 transition-colors ${
                tab === 'terms'
                  ? 'border-blue-600 text-blue-600 dark:text-blue-400 font-semibold'
                  : 'border-transparent text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
              }`}
            >
              {lang === 'bn' ? 'শর্তাবলী (Terms)' : 'Terms & Conditions'}
            </button>
            <button
              type="button"
              onClick={() => onChangeTab('privacy')}
              className={`whitespace-nowrap shrink-0 py-1 border-b-2 transition-colors ${
                tab === 'privacy'
                  ? 'border-blue-600 text-blue-600 dark:text-blue-400 font-semibold'
                  : 'border-transparent text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
              }`}
            >
              {lang === 'bn' ? 'প্রাইভেসি পলিসি' : 'Privacy Policy'}
            </button>
          </nav>

          <div className="flex items-center gap-2 shrink-0">
            {!isSignedIn && onStartTrial ? (
              <button
                type="button"
                onClick={() => {
                  onClose();
                  onStartTrial();
                }}
                className="hidden sm:inline-flex items-center gap-1.5 px-4 py-2 bg-blue-600 hover:bg-blue-700 text-white text-xs font-semibold rounded-lg whitespace-nowrap shrink-0"
              >
                <span>{lang === 'bn' ? '১৫ দিন ফ্রি শুরু করুন' : 'Start Free Trial'}</span>
                <ArrowRight className="w-3.5 h-3.5" />
              </button>
            ) : null}
            <button
              type="button"
              onClick={onClose}
              className="min-h-[40px] min-w-[40px] inline-flex items-center justify-center rounded-lg border border-slate-200 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800"
              aria-label="Close"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>
      </header>

      <main className="max-w-6xl mx-auto px-4 sm:px-6 py-8 sm:py-10 space-y-8">
        {/* TAB 1: FEATURES & PURCHASE BENEFITS */}
        {tab === 'features' && (
          <div className="space-y-8">
            {/* Hero Value Proposition */}
            <section className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-6 sm:p-8 space-y-6">
              <div className="flex flex-col lg:flex-row lg:items-end justify-between gap-6">
                <div className="space-y-3 max-w-3xl">
                  <div className="text-xs font-medium text-slate-500 dark:text-slate-400 flex flex-wrap items-center gap-2">
                    <span>HishabDesk Commercial Cloud ERP</span>
                    <span aria-hidden="true">·</span>
                    <span>{lang === 'bn' ? 'মোবাইল, ডিসপ্লে ও পার্টস ব্যবসার পূর্ণাঙ্গ সমাধান' : 'Built for Display, Wholesale & Retail Stores'}</span>
                  </div>
                  <h1 className="text-2xl sm:text-4xl font-bold tracking-tight text-slate-900 dark:text-white leading-tight [text-wrap:balance]">
                    {lang === 'bn'
                      ? 'এই সফটওয়্যারটি নিলে আপনার দোকানে কী কী সুবিধা পাবেন — এক নজরে সম্পূর্ণ তালিকা'
                      : 'Everything You Get With HishabDesk — Complete Features & Business Benefits'}
                  </h1>
                  <p className="text-sm sm:text-base text-slate-600 dark:text-slate-300 leading-relaxed">
                    {lang === 'bn'
                      ? 'খাতা-কলম বা একাধিক এক্সেল শিটের ঝামেলা বাদ দিয়ে চায়না ইমপোর্ট কস্টিং, ৬৪ জেলার ডিলার বাকি, কুরিয়ার কন্ডিশন, মাল্টি-ব্রাঞ্চ স্টক এবং ডেইলি ক্যাশ ক্লোজিং এক জায়গা থেকে পরিচালনা করুন।'
                      : 'Replace manual ledgers and scattered spreadsheets with automated China import costing, 64-district dealer khata, courier COD tracking, multi-branch stock transfers, and daily Z-report cash closing.'}
                  </p>
                </div>

                <div className="flex flex-wrap items-center gap-2.5 shrink-0">
                  <button
                    type="button"
                    onClick={handleCopyFeatureSummary}
                    className="min-h-[42px] inline-flex items-center gap-2 px-4 py-2 border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 hover:bg-slate-100 dark:hover:bg-slate-700 rounded-xl text-xs font-semibold whitespace-nowrap shrink-0"
                  >
                    {copiedList ? (
                      <>
                        <Check className="w-4 h-4 text-emerald-600" />
                        <span>{lang === 'bn' ? 'ফিচার লিস্ট কপি হয়েছে' : 'Feature List Copied'}</span>
                      </>
                    ) : (
                      <>
                        <Copy className="w-4 h-4" />
                        <span>{lang === 'bn' ? 'ফিচার লিস্ট কপি করুন' : 'Copy Feature List'}</span>
                      </>
                    )}
                  </button>
                  <button
                    type="button"
                    onClick={() => window.print()}
                    className="min-h-[42px] inline-flex items-center gap-2 px-4 py-2 border border-slate-200 dark:border-slate-700 rounded-xl text-xs font-semibold hover:bg-slate-50 dark:hover:bg-slate-800 whitespace-nowrap shrink-0"
                  >
                    <Printer className="w-4 h-4" />
                    <span>{lang === 'bn' ? 'লিস্ট প্রিন্ট' : 'Print List'}</span>
                  </button>
                </div>
              </div>

              {/* Concrete Plan & KPI Row (no pill clutter, clean hairline dividers) */}
              <div className="grid grid-cols-2 lg:grid-cols-4 gap-4 pt-5 border-t border-slate-200 dark:border-slate-800">
                <div>
                  <div className="text-xs text-slate-500 dark:text-slate-400">
                    {lang === 'bn' ? 'বাৎসরিক ব্যবসায়িক ফি' : 'Yearly Commercial License'}
                  </div>
                  <div className="text-xl sm:text-2xl font-bold font-mono tabular-nums text-slate-900 dark:text-white mt-0.5">
                    {formatBdt(YEARLY_SUBSCRIPTION_FEE_BDT)}
                    <span className="text-xs font-normal text-slate-500 ml-1">
                      / {lang === 'bn' ? '৩৬৫ দিন' : '365 days'}
                    </span>
                  </div>
                </div>
                <div>
                  <div className="text-xs text-slate-500 dark:text-slate-400">
                    {lang === 'bn' ? 'শুরুতে ফ্রি ট্রায়াল' : 'Free Store Trial'}
                  </div>
                  <div className="text-xl sm:text-2xl font-bold font-mono tabular-nums text-emerald-600 dark:text-emerald-400 mt-0.5">
                    {lang === 'bn' ? '১৫ দিন ফ্রি' : '15 Days Free'}
                  </div>
                </div>
                <div>
                  <div className="text-xs text-slate-500 dark:text-slate-400">
                    {lang === 'bn' ? 'মোট মডিউল ও সক্ষমতা' : 'Built-in ERP Modules'}
                  </div>
                  <div className="text-xl sm:text-2xl font-bold font-mono tabular-nums text-slate-900 dark:text-white mt-0.5">
                    {ALL_FEATURES.length} {lang === 'bn' ? 'টি পূর্ণাঙ্গ সিস্টেম' : 'Core Systems'}
                  </div>
                </div>
                <div>
                  <div className="text-xs text-slate-500 dark:text-slate-400">
                    {lang === 'bn' ? 'ব্যবহারযোগ্য ডিভাইস' : 'Supported Platforms'}
                  </div>
                  <div className="text-sm sm:text-base font-semibold text-slate-900 dark:text-white mt-1.5">
                    Web · Android · Windows EXE
                  </div>
                </div>
              </div>
            </section>

            {/* Interactive Category Filter */}
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="flex flex-wrap items-center gap-1 p-1 bg-slate-200/70 dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800">
                <button
                  type="button"
                  onClick={() => setFeatureFilter('all')}
                  className={`px-3.5 py-2 text-xs font-semibold rounded-lg transition-colors whitespace-nowrap shrink-0 ${
                    featureFilter === 'all'
                      ? 'bg-white dark:bg-slate-800 text-slate-900 dark:text-white shadow-xs'
                      : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
                  }`}
                >
                  {lang === 'bn' ? `সব ফিচার (${ALL_FEATURES.length})` : `All (${ALL_FEATURES.length})`}
                </button>
                {FEATURE_CATEGORIES.map((cat) => (
                  <button
                    key={cat.id}
                    type="button"
                    onClick={() => setFeatureFilter(cat.id)}
                    className={`px-3.5 py-2 text-xs font-semibold rounded-lg transition-colors whitespace-nowrap shrink-0 ${
                      featureFilter === cat.id
                        ? 'bg-white dark:bg-slate-800 text-slate-900 dark:text-white shadow-xs'
                        : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
                    }`}
                  >
                    {lang === 'bn' ? cat.labelBn : cat.labelEn}
                  </button>
                ))}
              </div>
              <div className="text-xs text-slate-500 font-mono tabular-nums">
                {lang === 'bn'
                  ? `দেখানো হচ্ছে ${visibleFeatures.length}টি মডিউল`
                  : `Showing ${visibleFeatures.length} modules`}
              </div>
            </div>

            {/* Feature Modules Grid */}
            <section className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
              {visibleFeatures.map((feat) => (
                <article
                  key={feat.id}
                  className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5 flex flex-col justify-between space-y-4"
                >
                  <div className="space-y-3">
                    <div className="flex items-center justify-between text-xs text-slate-500 dark:text-slate-400">
                      <span className="font-mono font-semibold text-blue-600 dark:text-blue-400">
                        {feat.num}
                      </span>
                      <span>
                        {lang === 'bn'
                          ? FEATURE_CATEGORIES.find((c) => c.id === feat.category)?.labelBn
                          : FEATURE_CATEGORIES.find((c) => c.id === feat.category)?.labelEn}
                      </span>
                    </div>

                    <h2 className="text-base font-bold text-slate-900 dark:text-white leading-snug">
                      {lang === 'bn' ? feat.titleBn : feat.titleEn}
                    </h2>

                    <p className="text-xs font-medium text-emerald-700 dark:text-emerald-400 leading-relaxed">
                      {lang === 'bn' ? feat.benefitBn : feat.benefitEn}
                    </p>

                    <ul className="space-y-1.5 pt-2 border-t border-slate-100 dark:border-slate-800 text-xs text-slate-600 dark:text-slate-300">
                      {(lang === 'bn' ? feat.pointsBn : feat.pointsEn).map((pt, idx) => (
                        <li key={idx} className="flex items-start gap-2">
                          <Check className="w-3.5 h-3.5 text-blue-600 dark:text-blue-400 shrink-0 mt-0.5" />
                          <span>{pt}</span>
                        </li>
                      ))}
                    </ul>
                  </div>
                </article>
              ))}
            </section>

            {/* Purchase Value & Comparison Table */}
            <section className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl overflow-hidden">
              <div className="px-6 py-5 border-b border-slate-200 dark:border-slate-800 flex flex-wrap items-center justify-between gap-4">
                <div>
                  <h2 className="text-base sm:text-lg font-bold text-slate-900 dark:text-white">
                    {lang === 'bn'
                      ? 'প্যাকেজ ক্রয় করলে যে সকল সুবিধা ও গ্যারান্টি পাবেন'
                      : 'What Is Included in Your Commercial Store License'}
                  </h2>
                  <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                    {lang === 'bn'
                      ? 'কোনো লুকানো চার্জ বা প্রতি মেমোতে আলাদা ফি নেই — এক বাৎসরিক ফিতে সব সুবিধা'
                      : 'Transparent single yearly fee with zero per-invoice charges or hidden add-ons'}
                  </p>
                </div>
                {!isSignedIn && onStartTrial && (
                  <button
                    type="button"
                    onClick={() => {
                      onClose();
                      onStartTrial();
                    }}
                    className="min-h-[42px] inline-flex items-center gap-2 px-5 py-2.5 bg-blue-600 hover:bg-blue-700 text-white text-xs font-semibold rounded-xl whitespace-nowrap shrink-0"
                  >
                    <span>
                      {lang === 'bn' ? 'Google দিয়ে ১৫ দিন ফ্রি ট্রায়াল নিন' : 'Get 15-Day Free Trial Now'}
                    </span>
                    <ArrowRight className="w-4 h-4" />
                  </button>
                )}
              </div>

              <div className="grid grid-cols-1 md:grid-cols-2 divide-y md:divide-y-0 md:divide-x divide-slate-200 dark:divide-slate-800">
                <div className="p-6 space-y-3 text-xs">
                  <div className="font-bold text-sm text-slate-900 dark:text-white flex items-center gap-2">
                    <ShoppingCart className="w-4 h-4 text-blue-600" />
                    <span>{lang === 'bn' ? 'ব্যবসায়িক ও পরিচালনাগত সুবিধা' : 'Operational Advantages'}</span>
                  </div>
                  <ul className="space-y-2 text-slate-600 dark:text-slate-300">
                    <li className="flex items-start gap-2">
                      <Check className="w-4 h-4 text-emerald-600 shrink-0 mt-0.5" />
                      <span>
                        {lang === 'bn'
                          ? 'আনলিমিটেড প্রোডাক্ট (SKU), পাইকারি মেমো, খুচরা ইনভয়েস ও ডিলার খাতা।'
                          : 'Unlimited products (SKUs), wholesale memos, retail invoices & dealer accounts.'}
                      </span>
                    </li>
                    <li className="flex items-start gap-2">
                      <Check className="w-4 h-4 text-emerald-600 shrink-0 mt-0.5" />
                      <span>
                        {lang === 'bn'
                          ? 'স্টাফ অ্যাকাউন্ট আলাদা লগইন — অ্যাডমিন চাইলে স্টাফদের কাছ থেকে ক্রয়মূল্য ও আসল প্রফিট গোপন রাখতে পারবেন।'
                          : 'Multi-staff login with strict role access — hide China/landed cost & profit margins from counter staff.'}
                      </span>
                    </li>
                    <li className="flex items-start gap-2">
                      <Check className="w-4 h-4 text-emerald-600 shrink-0 mt-0.5" />
                      <span>
                        {lang === 'bn'
                          ? 'bKash, Nagad অথবা সরাসরি লাইসেন্স কী দিয়ে ১ মিনিটে ৩৬৫ দিনের এক্টিভেশন।'
                          : 'Instant 365-day activation via license key or verified bKash / Nagad TrxID.'}
                      </span>
                    </li>
                  </ul>
                </div>

                <div className="p-6 space-y-3 text-xs">
                  <div className="font-bold text-sm text-slate-900 dark:text-white flex items-center gap-2">
                    <Smartphone className="w-4 h-4 text-blue-600" />
                    <span>{lang === 'bn' ? 'ডেটা নিরাপত্তা ও ডিভাইস সুবিধা' : 'Cloud Backup & Multi-Device Freedom'}</span>
                  </div>
                  <ul className="space-y-2 text-slate-600 dark:text-slate-300">
                    <li className="flex items-start gap-2">
                      <Check className="w-4 h-4 text-emerald-600 shrink-0 mt-0.5" />
                      <span>
                        {lang === 'bn'
                          ? 'মোবাইল ও কম্পিউটারে রিয়েল-টাইম ক্লাউড সিঙ্ক — পিসি নষ্ট হলেও আপনার হিসাব হারাবে না।'
                          : 'Real-time Google Cloud Firestore sync — your store data stays safe even if a PC or phone breaks.'}
                      </span>
                    </li>
                    <li className="flex items-start gap-2">
                      <Check className="w-4 h-4 text-emerald-600 shrink-0 mt-0.5" />
                      <span>
                        {lang === 'bn'
                          ? 'যেকোনো সময় ১ ক্লিকে সম্পূর্ণ দোকানের JSON ব্যাকআপ এবং Excel CSV রিপোর্ট ডাউনলোড।'
                          : 'Full store JSON backup and Excel-ready CSV downloads anytime with zero lock-in.'}
                      </span>
                    </li>
                    <li className="flex items-start gap-2">
                      <Check className="w-4 h-4 text-emerald-600 shrink-0 mt-0.5" />
                      <span>
                        {lang === 'bn'
                          ? 'অফলাইন রেডি PWA মোবাইল সাপোর্ট ও অটো-আপডেট Windows Desktop EXE অ্যাপ্লিকেশন।'
                          : 'Installable mobile PWA and auto-updating Windows Desktop EXE support.'}
                      </span>
                    </li>
                  </ul>
                </div>
              </div>
            </section>

            {/* Quick Help Desk Bar inside Features */}
            <section className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-6 flex flex-wrap items-center justify-between gap-4">
              <div className="space-y-1">
                <div className="text-xs font-semibold text-blue-600 flex items-center gap-1.5">
                  <Headphones className="w-4 h-4" />
                  <span>{lang === 'bn' ? 'সরাসরি হেল্প ডেস্ক ও সাপোর্ট' : 'Direct Help Desk & Support'}</span>
                </div>
                <div className="text-sm font-bold text-slate-900 dark:text-white">
                  {lang === 'bn'
                    ? `কল বা WhatsApp করুন: ${SUPPORT_PHONE_RAW} (${SUPPORT_PHONE_DISPLAY})`
                    : `Call or WhatsApp: ${SUPPORT_PHONE_RAW} (${SUPPORT_PHONE_DISPLAY})`}
                </div>
              </div>
              <div className="flex flex-wrap items-center gap-2.5 text-xs">
                <a
                  href={SUPPORT_TEL_HREF}
                  className="min-h-[40px] inline-flex items-center gap-1.5 px-4 py-2 bg-slate-900 dark:bg-blue-600 text-white font-semibold rounded-xl"
                >
                  <PhoneCall className="w-3.5 h-3.5" />
                  <span>{lang === 'bn' ? 'সরাসরি কল' : 'Call Support'}</span>
                </a>
                <a
                  href={`${SUPPORT_WHATSAPP_HREF}?text=${encodeURIComponent('Hello HishabDesk Support, I need help with my store account.')}`}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="min-h-[40px] inline-flex items-center gap-1.5 px-4 py-2 bg-emerald-600 hover:bg-emerald-700 text-white font-semibold rounded-xl"
                >
                  <MessageCircle className="w-3.5 h-3.5" />
                  <span>WhatsApp ({SUPPORT_PHONE_RAW})</span>
                </a>
              </div>
            </section>
          </div>
        )}

        {/* TAB 2: HELP DESK & SUPPORT */}
        {tab === 'help' && (
          <div className="max-w-4xl mx-auto space-y-6">
            <section className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-6 sm:p-8 space-y-6">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 border-b border-slate-200 dark:border-slate-800 pb-5">
                <div className="flex items-center gap-3.5">
                  <HishabDeskLogo size="lg" />
                  <div>
                    <div className="text-xs font-medium text-blue-600 dark:text-blue-400">
                      HishabDesk Help Desk · RahelITbd
                    </div>
                    <h1 className="text-xl sm:text-2xl font-bold text-slate-900 dark:text-white">
                      {lang === 'bn'
                        ? 'সাপোর্ট, পেমেন্ট ও ট্রায়াল এক্টিভেশন হেল্প ডেস্ক'
                        : 'Help Desk, Support Phone & Activation Guide'}
                    </h1>
                  </div>
                </div>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                <div className="p-5 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 space-y-3">
                  <div className="flex items-center gap-2 text-xs font-semibold text-slate-600 dark:text-slate-300">
                    <PhoneCall className="w-4 h-4 text-blue-600" />
                    <span>{lang === 'bn' ? 'অফিসিয়াল সাপোর্ট ফোন ও পেমেন্ট নম্বর' : 'Official Support Phone Number'}</span>
                  </div>
                  <div className="text-2xl sm:text-3xl font-bold font-mono tabular-nums text-slate-900 dark:text-white">
                    {SUPPORT_PHONE_RAW}
                  </div>
                  <p className="text-xs text-slate-500">
                    {lang === 'bn'
                      ? 'সফটওয়্যার সেটআপ, স্টাফ অনুমোদন, কিংবা বাৎসরিক লাইসেন্স পেমেন্ট সংক্রান্ত যেকোনো সহায়তার জন্য সরাসরি কল করুন।'
                      : 'Call directly for onboarding assistance, staff setup, or yearly license activation support.'}
                  </p>
                  <div className="flex flex-wrap gap-2 pt-1 text-xs">
                    <a
                      href={SUPPORT_TEL_HREF}
                      className="min-h-[40px] inline-flex items-center gap-1.5 px-4 py-2 bg-blue-600 hover:bg-blue-700 text-white font-semibold rounded-lg"
                    >
                      <PhoneCall className="w-3.5 h-3.5" />
                      <span>{lang === 'bn' ? 'এখনই কল করুন' : 'Call Now'}</span>
                    </a>
                    <button
                      type="button"
                      onClick={() => {
                        navigator.clipboard?.writeText(SUPPORT_PHONE_RAW);
                        setCopiedSupport(true);
                        setTimeout(() => setCopiedSupport(false), 2000);
                      }}
                      className="min-h-[40px] inline-flex items-center gap-1.5 px-3.5 py-2 border border-slate-200 dark:border-slate-700 rounded-lg font-medium hover:bg-slate-100 dark:hover:bg-slate-800"
                    >
                      {copiedSupport ? <Check className="w-3.5 h-3.5 text-emerald-600" /> : <Copy className="w-3.5 h-3.5" />}
                      <span>{copiedSupport ? (lang === 'bn' ? 'কপি হয়েছে' : 'Copied') : (lang === 'bn' ? 'নম্বর কপি' : 'Copy Number')}</span>
                    </button>
                  </div>
                </div>

                <div className="p-5 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 space-y-3">
                  <div className="flex items-center gap-2 text-xs font-semibold text-emerald-700 dark:text-emerald-400">
                    <MessageCircle className="w-4 h-4" />
                    <span>{lang === 'bn' ? 'WhatsApp হেল্প ডেস্ক ও TrxID ভেরিফিকেশন' : 'WhatsApp Help Desk & Verification'}</span>
                  </div>
                  <div className="text-2xl sm:text-3xl font-bold font-mono tabular-nums text-slate-900 dark:text-white">
                    +88 {SUPPORT_PHONE_RAW}
                  </div>
                  <p className="text-xs text-slate-500">
                    {lang === 'bn'
                      ? 'WhatsApp-এ আপনার দোকানের নাম, Shop ID অথবা পেমেন্ট স্ক্রিনশট/TrxID পাঠালে দ্রুত অ্যাক্টিভেশন করে দেওয়া হয়।'
                      : 'Send your shop name, Shop ID, or payment TrxID screenshot on WhatsApp for fast approval.'}
                  </p>
                  <div className="pt-1 text-xs">
                    <a
                      href={`${SUPPORT_WHATSAPP_HREF}?text=${encodeURIComponent('আসসালামু আলাইকুম, আমি HishabDesk সাপোর্ট/লাইসেন্স সংক্রান্ত সহায়তা চাচ্ছি।')}`}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="min-h-[40px] inline-flex items-center gap-2 px-4 py-2 bg-emerald-600 hover:bg-emerald-700 text-white font-semibold rounded-lg"
                    >
                      <MessageCircle className="w-4 h-4" />
                      <span>{lang === 'bn' ? 'WhatsApp-এ মেসেজ দিন' : 'Chat on WhatsApp'}</span>
                    </a>
                  </div>
                </div>
              </div>

              {/* 15-Day Trial & Yearly Activation Steps */}
              <div className="pt-4 border-t border-slate-200 dark:border-slate-800 space-y-4">
                <h2 className="text-sm sm:text-base font-bold text-slate-900 dark:text-white">
                  {lang === 'bn'
                    ? '১৫ দিনের ফ্রি ট্রায়াল শেষে কীভাবে পেমেন্ট করে ১ বছরের অ্যাক্টিভেশন পাবেন?'
                    : 'How to Pay & Receive Auto-Activation After Your 15-Day Free Trial'}
                </h2>
                <div className="grid grid-cols-1 md:grid-cols-3 gap-4 text-xs">
                  <div className="p-4 rounded-xl border border-slate-200 dark:border-slate-800 space-y-1.5">
                    <div className="font-mono font-bold text-blue-600">01</div>
                    <div className="font-bold text-slate-900 dark:text-white">
                      {lang === 'bn' ? 'bKash / Nagad-এ পেমেন্ট করুন' : 'Send Yearly Fee'}
                    </div>
                    <p className="text-slate-600 dark:text-slate-400 leading-relaxed">
                      {lang === 'bn'
                        ? `ট্রায়াল শেষ হলে (অথবা আগেই) ${SUPPORT_PHONE_RAW} নম্বরে bKash / Nagad / Rocket-এ বাৎসরিক ${formatBdt(YEARLY_SUBSCRIPTION_FEE_BDT)} পাঠান।`
                        : `Send ${formatBdt(YEARLY_SUBSCRIPTION_FEE_BDT)} via bKash / Nagad / Rocket to ${SUPPORT_PHONE_RAW}.`}
                    </p>
                  </div>
                  <div className="p-4 rounded-xl border border-slate-200 dark:border-slate-800 space-y-1.5">
                    <div className="font-mono font-bold text-blue-600">02</div>
                    <div className="font-bold text-slate-900 dark:text-white">
                      {lang === 'bn' ? 'অ্যাপে TrxID জমা দিন' : 'Submit TrxID in App'}
                    </div>
                    <p className="text-slate-600 dark:text-slate-400 leading-relaxed">
                      {lang === 'bn'
                        ? 'আপনার দোকানের এক্টিভেশন স্ক্রিনে অথবা Settings পেজে গিয়ে পেমেন্ট মাধ্যম ও TrxID জমা দিন।'
                        : 'Submit your payment method and TrxID right inside the renewal screen or Settings.'}
                    </p>
                  </div>
                  <div className="p-4 rounded-xl border border-slate-200 dark:border-slate-800 space-y-1.5">
                    <div className="font-mono font-bold text-emerald-600">03</div>
                    <div className="font-bold text-slate-900 dark:text-white">
                      {lang === 'bn' ? 'অ্যাডমিন অনুমোদন ও অটো-কী' : 'Admin Approval & Auto Key'}
                    </div>
                    <p className="text-slate-600 dark:text-slate-400 leading-relaxed">
                      {lang === 'bn'
                        ? 'অ্যাডমিন প্যানেল থেকে Approve করার সাথে সাথেই আপনার অটো-লাইসেন্স কী ইস্যু হবে এবং ৩৬৫ দিনের অ্যাক্সেস চালু হয়ে যাবে!'
                        : 'As soon as Super Admin approves, your auto-issued license key is attached and 365 days unlock automatically!'}
                    </p>
                  </div>
                </div>
              </div>
            </section>
          </div>
        )}

        {/* TAB 2: TERMS & CONDITIONS */}
        {tab === 'terms' && (
          <article className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-6 sm:p-8 space-y-6 max-w-4xl mx-auto">
            <div className="space-y-2 border-b border-slate-200 dark:border-slate-800 pb-5">
              <div className="text-xs font-medium text-slate-500 dark:text-slate-400 flex items-center gap-2">
                <FileText className="w-3.5 h-3.5 text-blue-600" />
                <span>HishabDesk Legal Documentation</span>
                <span aria-hidden="true">·</span>
                <span>Effective: 2026</span>
              </div>
              <h1 className="text-2xl sm:text-3xl font-bold text-slate-900 dark:text-white">
                {lang === 'bn' ? 'ব্যবহারের শর্তাবলী (Terms & Conditions)' : 'Terms & Conditions'}
              </h1>
              <p className="text-xs sm:text-sm text-slate-600 dark:text-slate-300">
                {lang === 'bn'
                  ? 'HishabDesk (RahelITbd এবং Al Amin Hardware Academy কর্তৃক পরিচালিত) ক্লাউড ERP ও POS সফটওয়্যার ব্যবহারের নিয়মাবলী নিচে উল্লেখ করা হলো।'
                  : 'Please read these terms carefully before creating a store workspace or purchasing a commercial yearly license for HishabDesk.'}
              </p>
            </div>

            <div className="space-y-5 text-xs sm:text-sm text-slate-700 dark:text-slate-300 leading-relaxed">
              <section className="space-y-1.5">
                <h2 className="text-sm sm:text-base font-bold text-slate-900 dark:text-white">
                  {lang === 'bn' ? '১. সেবা ও সফটওয়্যার লাইসেন্স' : '1. Service & Commercial License'}
                </h2>
                <p>
                  {lang === 'bn'
                    ? `HishabDesk একটি সাবস্ক্রিপশন-ভিত্তিক কমার্শিয়াল Cloud POS ও ব্যবসা ম্যানেজমেন্ট সফটওয়্যার। প্রতিটি নতুন দোকান ১৫ দিনের সম্পূর্ণ ফ্রি ট্রায়াল পায়। ট্রায়াল শেষে নিরবচ্ছিন্ন ব্যবহারের জন্য বাৎসরিক ${formatBdt(
                        YEARLY_SUBSCRIPTION_FEE_BDT
                      )} (৩৬৫ দিন) লাইসেন্স রিনিউ করতে হবে।`
                    : `HishabDesk is a subscription-based cloud ERP & POS platform. Every new store receives a 15-day free trial. Continued access after the trial requires a ${formatBdt(
                        YEARLY_SUBSCRIPTION_FEE_BDT
                      )} per-year (365-day) commercial store license.`}
                </p>
              </section>

              <section className="space-y-1.5">
                <h2 className="text-sm sm:text-base font-bold text-slate-900 dark:text-white">
                  {lang === 'bn' ? '২. অ্যাকাউন্ট, স্টাফ ও নিরাপত্তা দায়িত্ব' : '2. Store Accounts, Staff & Security'}
                </h2>
                <p>
                  {lang === 'bn'
                    ? 'দোকানের মালিক (Admin) তার দোকানের Shop ID ও স্টাফ অনুমোদনের (Approve/Revoke) পূর্ণ নিয়ন্ত্রণ রাখেন। কোন স্টাফকে কতটুকু অ্যাক্সেস দেওয়া হবে এবং স্টাফ অ্যাকাউন্টের নিরাপত্তার দায়িত্ব দোকান মালিকের।'
                    : 'The store owner (Admin) retains full authority over their Shop ID and staff approvals. You are responsible for managing staff permissions and safeguarding the Google accounts authorized to access your workspace.'}
                </p>
              </section>

              <section className="space-y-1.5">
                <h2 className="text-sm sm:text-base font-bold text-slate-900 dark:text-white">
                  {lang === 'bn' ? '৩. পেমেন্ট, রিনিউয়াল ও রিফান্ড নীতি' : '3. Payments, Activation & Refund Policy'}
                </h2>
                <p>
                  {lang === 'bn'
                    ? 'বিকাশ, নগদ, রকেট বা অনুমোদিত লাইসেন্স কী-এর মাধ্যমে বাৎসরিক সাবস্ক্রিপশন চালু করা যায়। যেহেতু ব্যবহারের পূর্বে ১৫ দিনের ফ্রি ট্রায়ালের মাধ্যমে সকল ফিচার যাচাইয়ের সুযোগ রয়েছে, তাই ৩৬৫ দিনের লাইসেন্স অ্যাক্টিভ হওয়ার পর সাবস্ক্রিপশন ফি অফেরতযোগ্য।'
                    : 'Yearly licenses can be activated via official license keys or verified bKash/Nagad payments. Because a full 15-day free trial is provided to evaluate every module prior to purchase, activated 365-day license fees are non-refundable.'}
                </p>
              </section>

              <section className="space-y-1.5">
                <h2 className="text-sm sm:text-base font-bold text-slate-900 dark:text-white">
                  {lang === 'bn' ? '৪. ডেটা মালিকানা ও ব্যাকআপ' : '4. Data Ownership & Backups'}
                </h2>
                <p>
                  {lang === 'bn'
                    ? 'সিস্টেমে এন্ট্রি করা আপনার দোকানের সকল পণ্য, ডিলার খাতা, বিক্রি ও ক্যাশবুকের মালিকানা সম্পূর্ণ আপনার। আপনি যেকোনো সময় Settings ও Reports থেকে আপনার সম্পূর্ণ ডেটা JSON ও CSV আকারে ডাউনলোড করতে পারবেন।'
                    : 'You retain 100% ownership of all inventory, dealer, invoice, and financial data entered into your store workspace. You may export complete JSON backups and CSV spreadsheets at any time.'}
                </p>
              </section>

              <section className="space-y-1.5">
                <h2 className="text-sm sm:text-base font-bold text-slate-900 dark:text-white">
                  {lang === 'bn' ? '৫. গ্রহণযোগ্য ব্যবহার ও মেধাস্বত্ব' : '5. Acceptable Use & Intellectual Property'}
                </h2>
                <p>
                  {lang === 'bn'
                    ? 'HishabDesk সফটওয়্যারের সোর্স কোড, ডিজাইন এবং ব্র্যান্ডিং RahelITbd ও Al Amin Hardware Academy-এর মেধাস্বত্ব দ্বারা সংরক্ষিত। সফটওয়্যারের লাইসেন্স কী অনুমোদন ছাড়া পুনঃবিক্রয়, অবৈধভাবে ব্যবহার বা সিস্টেমের নিরাপত্তা ভাঙার চেষ্টা করা যাবে না।'
                    : 'All software source code, UI assets, and trademarks belong to RahelITbd and Al Amin Hardware Academy. Reselling unauthorized license keys, reverse-engineering, or attempting to bypass tenant security controls is strictly prohibited.'}
                </p>
              </section>
            </div>
          </article>
        )}

        {/* TAB 3: PRIVACY POLICY */}
        {tab === 'privacy' && (
          <article className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-6 sm:p-8 space-y-6 max-w-4xl mx-auto">
            <div className="space-y-2 border-b border-slate-200 dark:border-slate-800 pb-5">
              <div className="text-xs font-medium text-slate-500 dark:text-slate-400 flex items-center gap-2">
                <Lock className="w-3.5 h-3.5 text-emerald-600" />
                <span>Data Protection &amp; Tenant Privacy</span>
                <span aria-hidden="true">·</span>
                <span>Updated: 2026</span>
              </div>
              <h1 className="text-2xl sm:text-3xl font-bold text-slate-900 dark:text-white">
                {lang === 'bn' ? 'গোপনীয়তা নীতি (Privacy Policy)' : 'Privacy Policy'}
              </h1>
              <p className="text-xs sm:text-sm text-slate-600 dark:text-slate-300">
                {lang === 'bn'
                  ? 'আপনার দোকানের হিসাব, কাস্টমার তথ্য এবং ব্যক্তিগত গোপনীয়তা কীভাবে সুরক্ষিত রাখা হয় তার বিস্তারিত এখানে দেওয়া হলো।'
                  : 'How HishabDesk collects, isolates, protects, and lets you control your personal and store business data.'}
              </p>
            </div>

            <div className="space-y-5 text-xs sm:text-sm text-slate-700 dark:text-slate-300 leading-relaxed">
              <section className="space-y-1.5">
                <h2 className="text-sm sm:text-base font-bold text-slate-900 dark:text-white">
                  {lang === 'bn' ? '১. আমরা কী কী তথ্য সংগ্রহ করি' : '1. Information We Collect'}
                </h2>
                <p>
                  {lang === 'bn'
                    ? 'নিরাপদ লগইনের জন্য আমরা Google Sign-In থেকে শুধুমাত্র আপনার নাম, ইমেইল ঠিকানা এবং ইউজার আইডি (UID) গ্রহণ করি। এছাড়া আপনার ব্যবসার প্রয়োজনে আপনি যে দোকানের নাম, ঠিকানা, পণ্য, ডিলার, সাপ্লায়ার ও লেনদেনের তথ্য এন্ট্রি করেন তা আপনার নিজস্ব ওয়ার্কস্পেসে সংরক্ষিত থাকে।'
                    : 'For authentication, we receive only your display name, email address, and Google UID. All store details, products, dealer ledgers, supplier bills, and sales records you enter are stored strictly within your shop workspace.'}
                </p>
              </section>

              <section className="space-y-1.5">
                <h2 className="text-sm sm:text-base font-bold text-slate-900 dark:text-white">
                  {lang === 'bn' ? '২. ডেটা আইসোলেশন ও ক্লাউড নিরাপত্তা' : '2. Tenant Isolation & Cloud Security'}
                </h2>
                <p>
                  {lang === 'bn'
                    ? 'আপনার দোকানের প্রতিটি ডেটা আলাদা Shop ID (orgId) ও ফায়ারবেস সিকিউরিটি রুলস দিয়ে সুরক্ষিত। এক দোকানের কাস্টমার লিস্ট, ক্রয়মূল্য বা বিক্রয় হিসাব অন্য কোনো দোকান বা অনুমোদনহীন ব্যক্তি দেখতে পারে না।'
                    : 'Every document in Google Cloud Firestore is isolated by your Shop ID (orgId) and protected by role-based Firestore Security Rules. Other tenant stores cannot view or modify your business records.'}
                </p>
              </section>

              <section className="space-y-1.5">
                <h2 className="text-sm sm:text-base font-bold text-slate-900 dark:text-white">
                  {lang === 'bn' ? '৩. তৃতীয় পক্ষের সাথে তথ্য শেয়ার না করা' : '3. Zero Third-Party Data Selling'}
                </h2>
                <p>
                  {lang === 'bn'
                    ? 'আমরা কখনোই আপনার দোকানের ব্যবসায়িক তথ্য, কাস্টমার বা ডিলারের ফোন নম্বর বা আর্থিক হিসাব কোনো বিজ্ঞাপনদাতা বা তৃতীয় পক্ষের কাছে বিক্রি বা হস্তান্তর করি না। WhatsApp শেয়ারিং ফিচার শুধু আপনার নিজের ডিভাইস থেকেই সরাসরি কাজ করে।'
                    : 'We never sell, rent, or disclose your store inventory, customer phone numbers, or financial data to advertisers or third parties. WhatsApp sharing links operate strictly from your own device when you click them.'}
                </p>
              </section>

              <section className="space-y-1.5">
                <h2 className="text-sm sm:text-base font-bold text-slate-900 dark:text-white">
                  {lang === 'bn' ? '৪. লোকাল স্টোরেজ ও ব্রাউজার পছন্দ' : '4. Local Storage & Preferences'}
                </h2>
                <p>
                  {lang === 'bn'
                    ? 'আপনার পছন্দের ভাষা (বাংলা / English) এবং থিম (Dark / Light মোড) মনে রাখার জন্য ব্রাউজারের localStorage ব্যবহার করা হয়, যাতে প্রতিবার রিফ্রেশে আপনার সেটিংস ঠিক থাকে।'
                    : 'Browser localStorage is used solely to remember your UI language preference (Bangla / English), Light/Dark theme choice, and offline PWA caching.'}
                </p>
              </section>

              <section className="space-y-1.5">
                <h2 className="text-sm sm:text-base font-bold text-slate-900 dark:text-white">
                  {lang === 'bn' ? '৫. ডেটা এক্সপোর্ট ও মুছে ফেলার অধিকার' : '5. Your Control, Export & Deletion Rights'}
                </h2>
                <p>
                  {lang === 'bn'
                    ? 'দোকানের মালিক যেকোনো সময় সম্পূর্ণ ডেটা ব্যাকআপ ডাউনলোড করতে পারেন অথবা সাপোর্টে যোগাযোগ করে নিজ দোকানের অ্যাকাউন্ট ও ডেটা মুছে ফেলার অনুরোধ জানাতে পারেন।'
                    : 'Store owners can export full workspace backups anytime or contact HishabDesk administration to request workspace deactivation and data removal.'}
                </p>
              </section>
            </div>
          </article>
        )}
      </main>

      <footer className="border-t border-slate-200 dark:border-slate-800 mt-10">
        <div className="max-w-6xl mx-auto px-4 sm:px-6 py-5 flex flex-wrap items-center justify-between gap-3 text-xs text-slate-500">
          <div className="flex flex-wrap items-center gap-3">
            <span className="font-semibold text-slate-700 dark:text-slate-300">HishabDesk</span>
            <span aria-hidden="true">·</span>
            <span>Help Desk: {SUPPORT_PHONE_RAW}</span>
            <span aria-hidden="true">·</span>
            <span>© {new Date().getFullYear()} Al Amin Hardware Academy · RahelITbd</span>
          </div>
          <div className="flex flex-wrap items-center gap-4">
            <button
              type="button"
              onClick={() => onChangeTab('features')}
              className="hover:text-slate-900 dark:hover:text-white hover:underline"
            >
              {lang === 'bn' ? 'সকল ফিচার' : 'Features'}
            </button>
            <button
              type="button"
              onClick={() => onChangeTab('help')}
              className="hover:text-slate-900 dark:hover:text-white hover:underline"
            >
              {lang === 'bn' ? 'হেল্প ডেস্ক' : 'Help Desk'}
            </button>
            <button
              type="button"
              onClick={() => onChangeTab('terms')}
              className="hover:text-slate-900 dark:hover:text-white hover:underline"
            >
              {lang === 'bn' ? 'শর্তাবলী' : 'Terms & Conditions'}
            </button>
            <button
              type="button"
              onClick={() => onChangeTab('privacy')}
              className="hover:text-slate-900 dark:hover:text-white hover:underline"
            >
              {lang === 'bn' ? 'প্রাইভেসি পলিসি' : 'Privacy Policy'}
            </button>
          </div>
        </div>
      </footer>
    </div>
  );
}
