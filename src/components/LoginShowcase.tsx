import {
  Camera,
  ChevronLeft,
  ChevronRight,
  CreditCard,
  Package,
  Printer,
  ScanLine,
  Ship,
  ShoppingCart,
  TrendingUp,
} from 'lucide-react';
import { useEffect, useState } from 'react';
import { HishabDeskLogo } from './HishabDeskLogo';
import { makeL } from '../i18n';
import type { LangCode } from '../types';
import { formatBdt } from '../utils/format';

interface LoginShowcaseProps {
  lang: LangCode;
  yearlyFeeBdt: number;
  onOpenFeatures: () => void;
}

interface SlideItem {
  id: 'pos' | 'memo' | 'import' | 'khata';
  kicker: string;
  title: string;
  desc: string;
  tabLabel: string;
  icon: typeof ShoppingCart;
}

export function LoginShowcase({ lang, yearlyFeeBdt, onOpenFeatures }: LoginShowcaseProps) {
  const L = makeL(lang);
  const [activeIndex, setActiveIndex] = useState(0);
  const [paused, setPaused] = useState(false);

  const slides: SlideItem[] = [
    {
      id: 'pos',
      tabLabel: L('POS ও মেমো', 'POS & Memo', 'POS व मेमो', 'POS اور میمو'),
      kicker: L('০১ · স্মার্ট কাউন্টার বিলিং', '01 · Smart Counter Billing', '01 · स्मार्ट बिलिंग', '01 · سمارٹ بلنگ'),
      title: L(
        'বারকোড স্ক্যান করে মুহূর্তেই পাইকারি ও খুচরা মেমো তৈরি',
        'Instant Wholesale & Retail Memos with Barcode Scan',
        'बारकोड स्कैन से तुरंत थोक व खुदरा मेमो बनाएं',
        'بارکوڈ اسکین سے فوراً تھوک اور پرچون میمو بنائیں'
      ),
      desc: L(
        '৮০মিমি থার্মাল রসিদ, A4 মেমো প্রিন্ট ও এক ক্লিকেই WhatsApp শেয়ার।',
        'Print 80mm thermal receipts or A4 memos and share on WhatsApp in one tap.',
        '80mm थर्मल रसीद, A4 मेमो प्रिंट और 1-क्लिक WhatsApp शेयर।',
        '80mm تھرمل رسید، A4 میمو پرنٹ اور 1-کلک WhatsApp شیئر۔'
      ),
      icon: ShoppingCart,
    },
    {
      id: 'memo',
      tabLabel: L('মেমো স্ক্যান', 'Memo Scan', 'मेमो स्कैन', 'میمو اسکین'),
      kicker: L('০২ · ক্যামেরা থেকে সরাসরি স্টক', '02 · Photo-to-Stock Entry', '02 · फ़ोटो से स्टॉक', '02 · تصویر سے اسٹاک'),
      title: L(
        'সাপ্লায়ার মেমোর ছবি তুলুন, পণ্যের তালিকা তৈরি হবে নিজেই',
        'Snap Supplier Memos & Build Structured Stock Tables',
        'सप्लायर मेमो की फ़ोटो लें और तुरंत स्टॉक सूची बनाएं',
        'سپلائر میمو کی تصویر لیں اور فوری اسٹاک فہرست بنائیں'
      ),
      desc: L(
        'বাংলা ও ইংরেজি মেমো পড়ে দাম, পরিমাণ ও মোট হিসাব এডিটযোগ্য টেবিলে নিয়ে আসে।',
        'Reads Bengali & English purchase memos into an editable review table for 1-click stock-in.',
        'बंगाली व अंग्रेज़ी मेमो पढ़कर एडिट योग्य टेबल में मात्रा और दर लाता है।',
        'بنگالی اور انگریزی میمو پڑھ کر قابل ترمیم ٹیبل میں مقدار اور نرخ لاتا ہے۔'
      ),
      icon: Camera,
    },
    {
      id: 'import',
      tabLabel: L('ইমপোর্ট কস্টিং', 'Import Cost', 'इम्पोर्ट लागत', 'امپورٹ لاگت'),
      title: L(
        'চায়না, ইন্ডিয়া ও গ্লোবাল কার্গো খরচের অটো হিসাব',
        'Automatic Landed Cost for China, India & Global Imports',
        'चीन, भारत व ग्लोबल आयात की स्वचालित लैंडेड लागत',
        'چین، بھارت اور عالمی امپورٹ کی خودکار لینڈڈ لاگت'
      ),
      kicker: L('০৩ · মাল্টি-কারেন্সি ইমপোর্ট', '03 · Multi-Currency Import', '03 · मल्टी-करेंसी इम्पोर्ट', '03 · ملٹی کرنسی امپورٹ'),
      desc: L(
        'RMB / INR / USD রেট এবং ফ্রেইট খরচ প্রতিটি পণ্যে সমানভাবে ভাগ করে আসল ক্রয়মূল্য বের করে।',
        'Splits RMB / INR / USD rates and freight across every SKU to reveal your true unit cost.',
        'RMB / INR / USD दर और फ्रेट खर्च को हर आइटम पर बराबर बांटता है।',
        'RMB / INR / USD ریٹ اور فریٹ لاگت ہر آئٹم میں خودکار تقسیم کرتا ہے۔'
      ),
      icon: Ship,
    },
    {
      id: 'khata',
      tabLabel: L('বাকি ও ডিলার', 'Due & COD', 'बकाया व डीलर', 'بقایا اور ڈیلر'),
      kicker: L('০৪ · পাইকারি খাতা ও কুরিয়ার', '04 · Dealer Ledger & COD', '04 · डीलर खाता व COD', '04 · ڈیلر کھاتہ اور COD'),
      title: L(
        'মাল্টি-ব্রাঞ্চ স্টক, ডিলার বাকি ও কুরিয়ার COD ট্র্যাকিং',
        'Multi-Branch Stock, Dealer Dues & Courier COD Tracking',
        'मल्टी-ब्रांच स्टॉक, डीलर बकाया और कूरियर COD ट्रैकिंग',
        'ملٹی برانچ اسٹاک، ڈیلر بقایا اور کورئیر COD ٹریکنگ'
      ),
      desc: L(
        'আলাদা ব্রাঞ্চ সেলার লগইন, প্রতিদিনের বিক্রি, বকেয়া আদায় ও এক ক্লিকে WhatsApp তাগাদা।',
        'Dedicated branch seller logins, daily profit, shared due khata & 1-click WhatsApp reminders.',
        'अलग ब्रांच सेलर लॉगिन, दैनिक बिक्री, साझा उधार खाता और 1-क्लिक WhatsApp रिमाइंडर।',
        'الگ برانچ سیلر لاگ ان، روزانہ فروخت، مشترکہ ادھار کھاتہ اور 1-کلک WhatsApp یاددہانی۔'
      ),
      icon: TrendingUp,
    },
  ];

  useEffect(() => {
    if (paused) return;
    const timer = window.setInterval(() => {
      setActiveIndex((cur) => (cur + 1) % slides.length);
    }, 4800);
    return () => window.clearInterval(timer);
  }, [paused, slides.length]);

  const current = slides[activeIndex];
  const goPrev = () => setActiveIndex((cur) => (cur - 1 + slides.length) % slides.length);
  const goNext = () => setActiveIndex((cur) => (cur + 1) % slides.length);

  return (
    <div
      onMouseEnter={() => setPaused(true)}
      onMouseLeave={() => setPaused(false)}
      className="lg:col-span-7 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100 rounded-2xl p-6 sm:p-8 lg:p-9 flex flex-col justify-between gap-6 border border-slate-200 dark:border-slate-800/90 overflow-hidden shadow-sm dark:shadow-none transition-colors"
    >
      {/* Top Brand Header */}
      <div className="space-y-4">
        <div className="flex items-center justify-between gap-3">
          <div className="flex items-center gap-3 min-w-0">
            <HishabDeskLogo size="md" className="shrink-0" />
            <div className="min-w-0">
              <div className="text-slate-900 dark:text-white font-bold text-base leading-tight truncate">
                HishabDesk
              </div>
              <div className="text-[11px] text-slate-500 dark:text-slate-400 truncate">
                {L('কমার্শিয়াল ক্লাউড POS ও ERP', 'Commercial Cloud POS & ERP', 'कमर्शियल क्लाउड POS व ERP', 'کمرشل کلاؤڈ POS اور ERP')}
              </div>
            </div>
          </div>

          <div className="flex items-center gap-1.5 shrink-0">
            <button
              type="button"
              onClick={goPrev}
              aria-label="Previous slide"
              className="w-8 h-8 flex items-center justify-center rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-900 hover:bg-slate-100 dark:hover:bg-slate-800 text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white transition-colors"
            >
              <ChevronLeft className="w-4 h-4" />
            </button>
            <button
              type="button"
              onClick={goNext}
              aria-label="Next slide"
              className="w-8 h-8 flex items-center justify-center rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-900 hover:bg-slate-100 dark:hover:bg-slate-800 text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white transition-colors"
            >
              <ChevronRight className="w-4 h-4" />
            </button>
          </div>
        </div>

        {/* Slide Copy */}
        <div key={`copy-${current.id}`} className="hd-slide-in space-y-2.5">
          <div className="text-xs font-semibold text-blue-600 dark:text-blue-400">{current.kicker}</div>
          <h1 className="text-xl sm:text-2xl lg:text-[26px] font-bold text-slate-900 dark:text-white leading-snug text-balance">
            {current.title}
          </h1>
          <p className="text-xs sm:text-sm text-slate-600 dark:text-slate-300 leading-relaxed max-w-xl">
            {current.desc}
          </p>
        </div>

        {/* Interactive Prototype Viewport */}
        <div className="rounded-xl bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-4 min-h-[210px] flex flex-col justify-between transition-colors">
          <div key={`proto-${current.id}`} className="hd-slide-in space-y-3">
            {/* Prototype mini window bar */}
            <div className="flex items-center justify-between gap-2 pb-2.5 border-b border-slate-200 dark:border-slate-800/80 text-[11px] text-slate-500 dark:text-slate-400">
              <div className="flex items-center gap-2 font-medium text-slate-800 dark:text-slate-200">
                <current.icon className="w-3.5 h-3.5 text-blue-600 dark:text-blue-400 shrink-0" />
                <span>{current.tabLabel}</span>
              </div>
              <span className="font-mono text-[10px] text-slate-500">
                {activeIndex + 1} / {slides.length}
              </span>
            </div>

            {/* Slide 1: POS Prototype */}
            {current.id === 'pos' && (
              <div className="space-y-2.5 text-xs">
                <div className="flex items-center justify-between py-1.5 border-b border-slate-200/80 dark:border-slate-800/60">
                  <div>
                    <div className="font-medium text-slate-900 dark:text-slate-100">Samsung A54 OLED Display</div>
                    <div className="text-[11px] text-slate-500 font-mono">SKU: DP-A54 · 4 × 1,850</div>
                  </div>
                  <div className="font-mono font-semibold text-slate-900 dark:text-white tabular-nums">৳ 7,400</div>
                </div>
                <div className="flex items-center justify-between py-1.5 border-b border-slate-200/80 dark:border-slate-800/60">
                  <div>
                    <div className="font-medium text-slate-900 dark:text-slate-100">iPhone 13 Battery Original</div>
                    <div className="text-[11px] text-slate-500 font-mono">SKU: BT-IP13 · 2 × 1,250</div>
                  </div>
                  <div className="font-mono font-semibold text-slate-900 dark:text-white tabular-nums">৳ 2,500</div>
                </div>
                <div className="flex items-center justify-between pt-1.5">
                  <div className="inline-flex items-center gap-2 text-[11px] text-emerald-700 dark:text-emerald-400 font-medium">
                    <Printer className="w-3.5 h-3.5" />
                    <span>{L('A4 ও ৮০মিমি প্রিন্ট প্রস্তুত', '80mm & A4 Ready', '80mm व A4 तैयार', '80mm اور A4 تیار')}</span>
                  </div>
                  <div className="text-right">
                    <span className="text-[11px] text-slate-500 dark:text-slate-400 mr-2">{L('মোট:', 'Total:', 'कुल:', 'کل:')}</span>
                    <span className="font-mono text-base font-bold text-slate-900 dark:text-white tabular-nums">৳ 9,900</span>
                  </div>
                </div>
              </div>
            )}

            {/* Slide 2: Memo Scanner Prototype */}
            {current.id === 'memo' && (
              <div className="space-y-2.5 text-xs">
                <div className="flex items-center justify-between text-[11px] text-slate-500 dark:text-slate-400 pb-1">
                  <span className="inline-flex items-center gap-1.5 text-emerald-700 dark:text-emerald-400 font-medium">
                    <ScanLine className="w-3.5 h-3.5" />
                    {L('মেমো সারি শনাক্ত হয়েছে', 'Rows Extracted Automatically', 'पंक्तियां पहचानी गईं', 'قطاریں شناخت ہو گئیں')}
                  </span>
                  <span className="font-mono">MEMO-204</span>
                </div>
                <div className="grid grid-cols-12 gap-2 text-[11px] text-slate-500 font-medium pb-1 border-b border-slate-200 dark:border-slate-800/70">
                  <div className="col-span-6">{L('পণ্যের নাম', 'Product', 'उत्पाद', 'پروڈکٹ')}</div>
                  <div className="col-span-2 text-right">{L('পরিমাণ', 'Qty', 'मात्रा', 'مقدار')}</div>
                  <div className="col-span-4 text-right">{L('দর / মোট', 'Rate', 'दर', 'نرخ')}</div>
                </div>
                <div className="grid grid-cols-12 gap-2 text-slate-800 dark:text-slate-200 items-center py-1">
                  <div className="col-span-6 truncate">Redmi Note 12 LCD</div>
                  <div className="col-span-2 text-right font-mono tabular-nums">10 pcs</div>
                  <div className="col-span-4 text-right font-mono tabular-nums text-emerald-700 dark:text-emerald-400 font-semibold">৳ 1,120</div>
                </div>
                <div className="grid grid-cols-12 gap-2 text-slate-800 dark:text-slate-200 items-center py-1">
                  <div className="col-span-6 truncate">Type-C Fast Charger 65W</div>
                  <div className="col-span-2 text-right font-mono tabular-nums">25 pcs</div>
                  <div className="col-span-4 text-right font-mono tabular-nums text-emerald-700 dark:text-emerald-400 font-semibold">৳ 340</div>
                </div>
              </div>
            )}

            {/* Slide 3: Multi-Origin Import Prototype */}
            {current.id === 'import' && (
              <div className="space-y-3 text-xs">
                <div className="grid grid-cols-3 gap-2.5">
                  <div className="p-2.5 rounded-lg bg-white dark:bg-slate-950/80 border border-slate-200 dark:border-slate-800">
                    <div className="text-[11px] text-slate-500 dark:text-slate-400">China (RMB)</div>
                    <div className="font-mono font-bold text-slate-900 dark:text-white tabular-nums mt-0.5">¥ 4,800</div>
                  </div>
                  <div className="p-2.5 rounded-lg bg-white dark:bg-slate-950/80 border border-slate-200 dark:border-slate-800">
                    <div className="text-[11px] text-slate-500 dark:text-slate-400">Rate · Freight</div>
                    <div className="font-mono font-bold text-blue-600 dark:text-blue-400 tabular-nums mt-0.5">× 17.50</div>
                  </div>
                  <div className="p-2.5 rounded-lg bg-white dark:bg-slate-950/80 border border-slate-200 dark:border-slate-800">
                    <div className="text-[11px] text-slate-500 dark:text-slate-400">Landed / pc</div>
                    <div className="font-mono font-bold text-emerald-700 dark:text-emerald-400 tabular-nums mt-0.5">৳ 912</div>
                  </div>
                </div>
                <div className="flex items-center justify-between text-[11px] text-slate-500 dark:text-slate-400 pt-1">
                  <span className="inline-flex items-center gap-1.5">
                    <Package className="w-3.5 h-3.5 text-slate-500 dark:text-slate-400" />
                    China · India · Pakistan · UAE · Local
                  </span>
                  <span className="font-mono text-emerald-700 dark:text-emerald-400 font-semibold">+28% margin</span>
                </div>
              </div>
            )}

            {/* Slide 4: Dealer Khata & COD Prototype */}
            {current.id === 'khata' && (
              <div className="space-y-2.5 text-xs">
                <div className="grid grid-cols-2 gap-2.5">
                  <div className="p-2.5 rounded-lg bg-white dark:bg-slate-950/80 border border-slate-200 dark:border-slate-800">
                    <div className="text-[11px] text-slate-500 dark:text-slate-400">{L('আজকের বিক্রি', 'Today Sales', 'आज की बिक्री', 'آج کی فروخت')}</div>
                    <div className="font-mono text-base font-bold text-slate-900 dark:text-white tabular-nums mt-0.5">৳ 48,500</div>
                  </div>
                  <div className="p-2.5 rounded-lg bg-white dark:bg-slate-950/80 border border-slate-200 dark:border-slate-800">
                    <div className="text-[11px] text-slate-500 dark:text-slate-400">{L('মোট বকেয়া', 'Receivable Due', 'कुल बकाया', 'کل بقایا')}</div>
                    <div className="font-mono text-base font-bold text-amber-600 dark:text-amber-400 tabular-nums mt-0.5">৳ 18,200</div>
                  </div>
                </div>
                <div className="flex items-center justify-between pt-1.5 text-[11px] text-slate-700 dark:text-slate-300">
                  <span className="inline-flex items-center gap-1.5">
                    <CreditCard className="w-3.5 h-3.5 text-blue-600 dark:text-blue-400" />
                    <span>bKash · Nagad · UPI · JazzCash · Cash</span>
                  </span>
                  <span className="text-emerald-700 dark:text-emerald-400 font-medium">
                    {L('WhatsApp তাগাদা', 'Due Reminder', 'बकाया रिमाइंडर', 'یاددہانی')}
                  </span>
                </div>
              </div>
            )}
          </div>

          {/* Slide Selector Tabs */}
          <div className="grid grid-cols-4 gap-1.5 pt-4 mt-2 border-t border-slate-200 dark:border-slate-800/80">
            {slides.map((sl, idx) => {
              const active = idx === activeIndex;
              return (
                <button
                  key={sl.id}
                  type="button"
                  onClick={() => setActiveIndex(idx)}
                  className={`px-2 py-1.5 rounded-lg text-[11px] font-medium whitespace-nowrap truncate transition-colors ${
                    active
                      ? 'bg-blue-600 text-white'
                      : 'bg-white dark:bg-slate-950/70 border border-slate-200/80 dark:border-transparent text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white hover:bg-slate-100 dark:hover:bg-slate-800'
                  }`}
                >
                  {sl.tabLabel}
                </button>
              );
            })}
          </div>
        </div>
      </div>

      {/* Bottom Commercial Footer */}
      <div className="pt-4 border-t border-slate-200 dark:border-slate-800/80 flex flex-wrap items-center justify-between gap-4">
        <div>
          <div className="text-[11px] text-slate-500 dark:text-slate-400">
            {L(
              'মাসিক ও বাৎসরিক প্ল্যান · ১৫ দিন ফ্রি ট্রায়াল',
              'Monthly & Yearly Plans · 15-Day Free Trial',
              'मासिक व वार्षिक प्लान · 15 दिन ट्रायल',
              'ماہانہ اور سالانہ پلانز · 15 دن مفت ٹرائل'
            )}
          </div>
          <div className="text-2xl font-bold font-mono tabular-nums text-slate-900 dark:text-white mt-0.5">
            {formatBdt(199)}{' '}
            <span className="text-xs font-normal text-slate-500 dark:text-slate-400">
              / {L('মাস থেকে শুরু', 'mo starting', 'माह से शुरू', 'ماہ سے شروع')}
            </span>
          </div>
          <div className="text-[11px] text-slate-500 dark:text-slate-400 mt-1">
            {L(
              `স্টার্টার ${formatBdt(199)} · প্রো ${formatBdt(yearlyFeeBdt / 10)} · মাল্টি-ব্রাঞ্চ ${formatBdt(600)} / মাস`,
              `Starter ${formatBdt(199)} · Pro ${formatBdt(yearlyFeeBdt / 10)} · Multi-Branch ${formatBdt(600)} / mo`,
              `स्टार्टर ${formatBdt(199)} · प्रो ${formatBdt(yearlyFeeBdt / 10)} · मल्टी-ब्रांच ${formatBdt(600)} / माह`,
              `اسٹارٹر ${formatBdt(199)} · پرو ${formatBdt(yearlyFeeBdt / 10)} · ملٹی برانچ ${formatBdt(600)} / ماہ`
            )}
          </div>
        </div>

        <button
          type="button"
          onClick={onOpenFeatures}
          className="min-h-[40px] px-4 py-2 bg-slate-900 hover:bg-slate-800 dark:bg-slate-900 dark:hover:bg-slate-800 border border-slate-900 dark:border-slate-700 text-white text-xs font-semibold rounded-xl whitespace-nowrap shrink-0 transition-colors"
        >
          {L('সব ফিচার ও সুবিধা দেখুন →', 'Explore All Features →', 'सभी फीचर्स देखें →', 'تمام فیچرز دیکھیں →')}
        </button>
      </div>
    </div>
  );
}
