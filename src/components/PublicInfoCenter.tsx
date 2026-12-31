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
import { makeL } from '../i18n';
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
  labelHi: string;
  labelUr: string;
}

interface FeatureItem {
  id: string;
  num: string;
  category: FeatureCategory['id'];
  titleBn: string;
  titleEn: string;
  titleHi: string;
  titleUr: string;
  benefitBn: string;
  benefitEn: string;
  benefitHi: string;
  benefitUr: string;
  pointsBn: string[];
  pointsEn: string[];
  pointsHi: string[];
  pointsUr: string[];
}

const FEATURE_CATEGORIES: FeatureCategory[] = [
  { id: 'pos', labelBn: 'POS ও বিলিং', labelEn: 'POS & Billing', labelHi: 'POS और बिलिंग', labelUr: 'POS اور بلنگ' },
  { id: 'inventory', labelBn: 'স্টক ও মাল্টি-অরিজিন ইমপোর্ট', labelEn: 'Stock & Multi-Origin Import', labelHi: 'स्टॉक व मल्टी-ऑरिजिन इम्पोर्ट', labelUr: 'اسٹاک اور ملٹی اوریجن امپورٹ' },
  { id: 'dealers', labelBn: 'ডিলার ও সাপ্লায়ার', labelEn: 'Dealers & Suppliers', labelHi: 'डीलर व सप्लायर', labelUr: 'ڈیلر اور سپلائر' },
  { id: 'finance', labelBn: 'ক্যাশবুক ও Z-রিপোর্ট', labelEn: 'Cashbook & Z-Report', labelHi: 'कैशबुक व Z-रिपोर्ट', labelUr: 'کیش بک اور Z-رپورٹ' },
  { id: 'platform', labelBn: 'অ্যাপ, ৪ ভাষা ও নিরাপত্তা', labelEn: 'Apps, 4 Languages & Security', labelHi: 'ऐप, 4 भाषाएं व सुरक्षा', labelUr: 'ایپ، 4 زبانیں اور سیکیورٹی' },
];

const ALL_FEATURES: FeatureItem[] = [
  {
    id: 'pos-billing',
    num: '01',
    category: 'pos',
    titleBn: 'পাইকারি মেমো ও খুচরা কাউন্টার POS',
    titleEn: 'Wholesale Challan & Retail Counter POS',
    titleHi: 'थोक चालान व खुदरा काउंटर POS',
    titleUr: 'ہول سیل چالان اور ریٹیل کاؤنٹر POS',
    benefitBn: 'কাউন্টারে ভিড় কমবে ও প্রতি বিলে ভুল শূন্যে নামবে।',
    benefitEn: 'Eliminates manual billing errors and speeds up counter checkout.',
    benefitHi: 'काउंटर पर भीड़ कम होती है और बिलिंग की गलतियां शून्य हो जाती हैं।',
    benefitUr: 'کاؤنٹر پر رش کم اور بلنگ کی غلطیاں صفر ہو جاتی ہیں۔',
    pointsBn: [
      'জেলাভিত্তিক পাইকারি মেমো ও রিটেইল কাউন্টার POS মোড',
      'USB এবং মোবাইল ক্যামেরা বারকোড স্ক্যানিং ও ফিজিক্যাল স্টকটেক অডিট (+1 স্ক্যান)',
      'PC কীবোর্ড শর্টকাট (F2 / F4 / F6 / F8 / F9 / Esc) দিয়ে দ্রুত বিলিং',
      'A4 পাইকারি মেমো, 58mm/80mm Bluetooth সরাসরি ESC/POS থার্মাল প্রিন্ট ও কুরিয়ার স্লিপ',
      '১-ক্লিকে কাস্টমারের WhatsApp-এ মেমো ও পেমেন্ট তথ্য পাঠানো',
    ],
    pointsEn: [
      'Dedicated District Wholesale Memo & Retail Counter POS modes',
      'USB & mobile camera barcode scanning plus Stocktake godown audit (+1 per scan)',
      'Fast desktop PC keyboard shortcuts (F2 / F4 / F6 / F8 / F9 / Esc)',
      'A4 wholesale invoice, direct Bluetooth 58mm/80mm ESC/POS thermal print & courier slips',
      'One-click WhatsApp memo and payment detail sharing',
    ],
    pointsHi: [
      'थोक मेमो और खुदरा काउंटर POS के लिए अलग मोड',
      'USB व मोबाइल कैमरा बारकोड स्कैनिंग और स्टॉकटेक ऑडिट (+1 स्कैन)',
      'तेज़ बिलिंग के लिए PC कीबोर्ड शॉर्टकट (F2 / F4 / F6 / F8 / F9 / Esc)',
      'A4 बिल, डायरेक्ट Bluetooth 58mm/80mm ESC/POS थर्मल प्रिंट व कूरियर स्लिप',
      '1-क्लिक में ग्राहक को WhatsApp पर बिल व भुगतान विवरण भेजें',
    ],
    pointsUr: [
      'ہول سیل میمو اور ریٹیل کاؤنٹر POS کے لیے الگ موڈز',
      'USB اور موبائل کیمرہ بارکوڈ اسکیننگ اور اسٹاک ٹیک آڈٹ (+1 اسکین)',
      'تیز بلنگ کے لیے PC کی بورڈ شارٹ کٹس (F2 / F4 / F6 / F8 / F9 / Esc)',
      'A4 انوائس، براہِ راست Bluetooth 58mm/80mm ESC/POS تھرمل پرنٹ اور کوریئر سلپ',
      '1-کلک میں کسٹمر کو WhatsApp پر بل اور ادائیگی تفصیلات بھیجیں',
    ],
  },
  {
    id: 'courier-cod',
    num: '02',
    category: 'pos',
    titleBn: 'কুরিয়ার CN ট্র্যাকিং ও কন্ডিশন (COD) হিসাব',
    titleEn: 'Courier CN Tracking & COD Condition Control',
    titleHi: 'कूरियर CN ट्रैकिंग व COD नियंत्रण',
    titleUr: 'کوریئر CN ٹریکنگ اور COD کنٹرول',
    benefitBn: 'কুরিয়ারে পাঠানো কোনো পার্সেল বা কন্ডিশনের টাকা আর হারিয়ে যাবে না।',
    benefitEn: 'Tracks every courier parcel and pending Cash-on-Delivery settlement.',
    benefitHi: 'कूरियर में भेजा गया हर पार्सल और COD भुगतान पूरी तरह ट्रैक रहता है।',
    benefitUr: 'کوریئر کا ہر پارسل اور COD ادائیگی مکمل طور پر ٹریک رہتی ہے۔',
    pointsBn: [
      'সুন্দরবন, এসএ পরিবহন, RedX, পাঠাও, স্টেডফাস্ট ও দেশীয় কুরিয়ার সাপোর্ট',
      'কার্টন সংখ্যা, মেমো নম্বর ও CN স্লিপ নম্বর সংরক্ষণ',
      'বিক্রয় মেমো রিটার্ন ও অটোমেটিক স্টক-ডিলার ব্যালেন্স সমন্বয়',
    ],
    pointsEn: [
      'Supports Sundarban, SA Paribahan, RedX, Pathao, Steadfast & regional couriers',
      'Tracks carton count, CN slip number & courier condition amounts',
      'Full memo reversal & automatic stock + dealer due restoration',
    ],
    pointsHi: [
      'विभिन्न क्षेत्रीय और राष्ट्रीय कूरियर सेवाओं का सपोर्ट',
      'कार्टन संख्या, CN स्लिप नंबर व COD राशि ट्रैकिंग',
      'बिल रिटर्न पर स्टॉक और डीलर बकाया का ऑटो समायोजन',
    ],
    pointsUr: [
      'مختلف علاقائی اور قومی کوریئر سروسز کی سپورٹ',
      'کارٹن کی تعداد، CN سلپ نمبر اور COD رقم ٹریکنگ',
      'بل واپسی پر اسٹاک اور ڈیلر بقایا کی خودکار درستگی',
    ],
  },
  {
    id: 'china-import',
    num: '03',
    category: 'inventory',
    titleBn: 'মাল্টি-অরিজিন ইমপোর্ট (চায়না, ভারত, পাকিস্তান, UAE) ও ক্যামেরা মেমো স্ক্যান',
    titleEn: 'Multi-Origin Import (China, India, Pakistan, UAE) & Camera Memo Scan',
    titleHi: 'मल्टी-ऑरिजिन इम्पोर्ट (चीन, भारत, पाकिस्तान, UAE) व कैमरा मेमो स्कैन',
    titleUr: 'ملٹی اوریجن امپورٹ (چین، بھارت، پاکستان، UAE) اور کیمرہ میمو اسکین',
    benefitBn: 'যেকোনো দেশ ও মুদ্রায় কেনা পণ্যের ল্যান্ডেড কস্ট বের হবে এবং মেমোর ছবি তুলে সরাসরি স্টক করা যাবে।',
    benefitEn: 'Computes exact landed cost across any origin/currency and turns memo photos into stock instantly.',
    benefitHi: 'किसी भी देश/मुद्रा की लैंडेड कॉस्ट निकालें और खरीद मेमो की फ़ोटो से सीधे स्टॉक जोड़ें।',
    benefitUr: 'کسی بھی ملک/کرنسی کی لینڈڈ کاسٹ نکالیں اور خریداری میمو کی تصویر سے فوراً اسٹاک شامل کریں۔',
    pointsBn: [
      'Air Cargo ও Sea Cargo শিপমেন্ট ট্র্যাকিং (চায়না, ভারত, পাকিস্তান, UAE ও লোকাল)',
      'RMB / INR / PKR / USD / AED এক্সচেঞ্জ রেট, ওজন, ফ্রেইট ও কাস্টমস অটো ভাগ',
      'ক্যামেরা দিয়ে পারচেজ মেমোর ছবি তুলে সিরিয়াল বাই সিরিয়াল অটো স্টক এন্ট্রি',
    ],
    pointsEn: [
      'Air & Sea cargo tracking across China, India, Pakistan, UAE & local origins',
      'Auto-splits FX rates (RMB/INR/PKR/USD/AED), freight & customs across units',
      'Camera purchase memo photo scanning directly into serial stock & purchase bills',
    ],
    pointsHi: [
      'चीन, भारत, पाकिस्तान, UAE व लोकल स्रोत से एयर/सी कार्गो ट्रैकिंग',
      'RMB / INR / PKR / USD / AED दर, भाड़ा व कस्टम का प्रति यूनिट ऑटो विभाजन',
      'कैमरे से खरीद मेमो की फ़ोटो खींचकर सीधे स्टॉक और खरीद बिल में जोड़ें',
    ],
    pointsUr: [
      'چین، بھارت، پاکستان، UAE اور لوکل ذرائع سے ایئر/سی کارگو ٹریکنگ',
      'RMB / INR / PKR / USD / AED ریٹ، کرایہ اور کسٹمز کی خودکار تقسیم',
      'کیمرے سے خریداری میمو کی تصویر لے کر براہِ راست اسٹاک اور بل میں شامل کریں',
    ],
  },
  {
    id: 'multi-branch',
    num: '04',
    category: 'inventory',
    titleBn: 'মাল্টি-ব্রাঞ্চ / গোডাউন ও স্টক ট্রান্সফার',
    titleEn: 'Multi-Branch / Godown & Inter-Branch Transfers',
    titleHi: 'मल्टी-ब्रांच / गोदाम व स्टॉक ट्रांसफर',
    titleUr: 'ملٹی برانچ / گودام اور اسٹاک ٹرانسفر',
    benefitBn: 'মেইন শোরুম, গোডাউন ও সার্ভিস সেন্টারের স্টক আলাদাভাবে নিয়ন্ত্রণ করা যাবে।',
    benefitEn: 'Track stock across main showroom, warehouse godowns & service points.',
    benefitHi: 'मेन शोरूम, गोदाम और सर्विस सेंटर का स्टॉक अलग-अलग नियंत्रित करें।',
    benefitUr: 'مین شوروم، گودام اور سروس سینٹر کا اسٹاک الگ الگ منظم کریں۔',
    pointsBn: [
      'শোরুম, গোডাউন ও সার্ভিস পয়েন্ট অনুযায়ী আলাদা স্টক হিসাব ও নিরাপদ ট্রান্সফার ভাউচার',
      'Gmail দিয়ে আলাদা Branch Head / সেলার লগইন (তার POS শুধু নিজ ব্রাঞ্চে লক থাকবে)',
      'সকল ব্রাঞ্চ মূল দোকানের একই বাকি খাতা, টাকা আদায়, ডিলার ও মেমো আর্কাইভ শেয়ার করে',
    ],
    pointsEn: [
      'Location-level stock quantities across showrooms, godowns & strict transfer vouchers',
      'Assign a dedicated Branch Head / Seller by Gmail (POS locked to their branch stock)',
      'Every branch shares the main store due khata, collections, dealers & memo archive',
    ],
    pointsHi: [
      'शोरूम, गोदाम व सर्विस प्वाइंट के अनुसार अलग स्टॉक हिसाब व सुरक्षित ट्रांसफर वाउचर',
      'Gmail द्वारा अलग Branch Head / सेलर लॉगिन (POS केवल अपनी शाखा के लिए लॉक)',
      'सभी शाखाएं मुख्य दुकान का वही उधार खाता, वसूली, डीलर और मेमो साझा करती हैं',
    ],
    pointsUr: [
      'شوروم، گودام اور سروس پوائنٹ کے لحاظ سے الگ اسٹاک اور محفوظ ٹرانسفر واؤچر',
      'Gmail کے ذریعے الگ Branch Head / سیلر لاگ ان (POS صرف اپنی برانچ کے لیے لاک)',
      'تمام برانچز مرکزی دکان کا ایک ہی ادھار کھاتہ، وصولی، ڈیلرز اور میمو شیئر کرتی ہیں',
    ],
  },
  {
    id: 'dealer-khata',
    num: '05',
    category: 'dealers',
    titleBn: 'ডিলার / কাস্টমার খাতা ও অটো বাকি ডেডলাইন রিমাইন্ডার',
    titleEn: 'Dealer / Customer Khata & Automated Due Reminders',
    titleHi: 'डीलर / ग्राहक खाता व ऑटो बकाया रिमाइंडर',
    titleUr: 'ڈیلر / کسٹمر کھاتہ اور خودکار بقایا ریمائنڈر',
    benefitBn: 'বকেয়া আদায় দ্রুত হবে এবং মেয়াদোত্তীর্ণ বাকি ড্যাশবোর্ডেই চোখে পড়বে।',
    benefitEn: 'Speeds up due collection with automatic overdue & upcoming deadline alerts.',
    benefitHi: 'बकाया वसूली तेज़ होती है और समय-सीमा पार बकाया डैशबोर्ड पर दिखता है।',
    benefitUr: 'بقایا وصولی تیز ہوتی ہے اور واجب الادا تاریخ ڈیش بورڈ پر نظر آتی ہے۔',
    pointsBn: [
      'এলাকা/জেলা ফিল্টার, ক্রেডিট লিমিট ও প্রতি ডিলারের পূর্ণাঙ্গ মেমো-পেমেন্ট খাতা',
      'বাকি পরিশোধের শেষ তারিখ (+7d/+15d/+30d) ও মেয়াদোত্তীর্ণ অ্যালার্ট ব্যাজ',
      'ড্যাশবোর্ড থেকেই ১-ক্লিকে WhatsApp বকেয়া তাগাদা ও রিমাইন্ডার সময় রেকর্ড',
    ],
    pointsEn: [
      'District/area filter, credit limits & complete dealer memo/payment ledger',
      'Due payment deadlines (+7d/+15d/+30d) with Overdue & Upcoming indicators',
      'Dashboard overdue alert panel with 1-click WhatsApp reminder tracking',
    ],
    pointsHi: [
      'ज़िला/क्षेत्र फ़िल्टर, क्रेडिट लिमिट व हर डीलर का पूर्ण खाता',
      'भुगतान की समय-सीमा (+7d/+15d/+30d) व ओवरड्यू अलर्ट',
      'डैशबोर्ड से 1-क्लिक में WhatsApp बकाया रिमाइंडर भेजें',
    ],
    pointsUr: [
      'ضلع/علاقہ فلٹر، کریڈٹ لمٹ اور ہر ڈیلر کا مکمل کھاتہ',
      'ادائیگی کی آخری تاریخ (+7d/+15d/+30d) اور اوور ڈیو الرٹ',
      'ڈیش بورڈ سے 1-کلک میں WhatsApp بقایا ریمائنڈر بھیجیں',
    ],
  },
  {
    id: 'local-purchase-return',
    num: '06',
    category: 'dealers',
    titleBn: 'লোকাল সাপ্লায়ার ক্রয়, বাকি ও পারচেজ রিটার্ন',
    titleEn: 'Local Market Purchases, Payables & Purchase Returns',
    titleHi: 'लोकल सप्लायर खरीद, देनदारी व खरीद रिटर्न',
    titleUr: 'لوکل سپلائر خریداری، ادائیگی اور پرچیز ریٹرن',
    benefitBn: 'স্থানীয় পাইকারদের ক্রয়, দেনা পরিশোধ ও ফেরত মালের হিসাব স্বচ্ছ থাকবে।',
    benefitEn: 'Keeps local market supplier bills, payable balances & returns accurate.',
    benefitHi: 'स्थानीय थोक विक्रेताओं के बिल, देनदारी व रिटर्न का सटीक हिसाब।',
    benefitUr: 'مقامی سپلائرز کے بل، بقایاجات اور واپسی کا شفاف حساب۔',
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
    pointsHi: [
      'सप्लायर डायरेक्टरी, खरीद बिल व औसत लागत का ऑटो अपडेट',
      'वॉलेट कैशबुक से जुड़ा सप्लायर भुगतान रिकॉर्ड',
      'खराब माल रिटर्न कर बकाया समायोजन या रिफंड पाएं',
    ],
    pointsUr: [
      'سپلائر ڈائریکٹری، خریداری بل اور اوسط لاگت کی خودکار اپ ڈیٹ',
      'والٹ کیش بک سے جڑا سپلائر ادائیگی ریکارڈ',
      'خراب مال واپس کر کے بقایا ایڈجسٹ یا ریفنڈ لیں',
    ],
  },
  {
    id: 'cashbook-zreport',
    num: '07',
    category: 'finance',
    titleBn: 'লাইভ ওয়ালেট, ডেইলি ক্যাশ ক্লোজিং (Z-রিপোর্ট) ও প্রফিট',
    titleEn: 'Multi-Wallet Cashbook, Daily Z-Report & Profit Analytics',
    titleHi: 'मल्टी-वॉलेट कैशबुक, दैनिक Z-रिपोर्ट व लाभ विश्लेषण',
    titleUr: 'ملٹی والٹ کیش بک، روزانہ Z-رپورٹ اور منافع تجزیہ',
    benefitBn: 'দিনশেষে ড্রয়ারের নগদ টাকা ও ডিজিটাল ওয়ালেটে এক পয়সাও গরমিল হবে না।',
    benefitEn: 'Reconciles physical cash drawer vs digital wallets at every shift close.',
    benefitHi: 'दिन के अंत में ड्रॉअर कैश और डिजिटल वॉलेट में कोई अंतर नहीं रहता।',
    benefitUr: 'دن کے آخر میں دراز کیش اور ڈیجیٹل والٹس میں کوئی فرق نہیں رہتا۔',
    pointsBn: [
      'Cash, bKash, Nagad, Rocket, UPI, JazzCash, Easypaisa, Bank ও COD ওয়ালেট',
      'ডেইলি ক্যাশ রেজিস্টার ক্লোজিং (Opening Cash + ইনফ্লো - আউটফ্লো vs হাতে গোনা ক্যাশ)',
      'সত্যিকারের নেট প্রফিট, দোকানের খরচ, ওনার ডিপোজিট/উত্তোলন ও স্টাফ পে-রোল',
    ],
    pointsEn: [
      'Live balances across Cash, UPI, JazzCash, Easypaisa, bKash, Nagad, Rocket, Bank & COD',
      'Daily Shift / Z-Report drawer closing with over/short discrepancy calculation',
      'True net profit reports, daily expenses, owner cash adjustments & staff payroll',
    ],
    pointsHi: [
      'Cash, UPI, JazzCash, Easypaisa, bKash, Nagad, Rocket, Bank व COD वॉलेट',
      'ओपनिंग कैश और गिनी गई नकदी से दैनिक Z-रिपोर्ट मिलान',
      'सही नेट लाभ, दैनिक खर्च, मालिक जमा/निकासी व स्टाफ़ पेरोल',
    ],
    pointsUr: [
      'Cash, JazzCash, Easypaisa, UPI, bKash, Nagad, Rocket, Bank اور COD والٹس',
      'اوپننگ کیش اور گنی ہوئی رقم سے روزانہ Z-رپورٹ ملان',
      'حقیقی خالص منافع، روزانہ اخراجات، مالک کی رقم اور اسٹاف پے رول',
    ],
  },
  {
    id: 'rma-audit',
    num: '08',
    category: 'finance',
    titleBn: 'ওয়ারেন্টি RMA ট্র্যাকিং ও পূর্ণাঙ্গ অডিট লগ',
    titleEn: 'Warranty RMA Claims & Full Activity Audit Log',
    titleHi: 'वारंटी RMA ट्रैकिंग व पूर्ण ऑडिट लॉग',
    titleUr: 'وارنٹی RMA ٹریکنگ اور مکمل آڈٹ لاگ',
    benefitBn: 'কোনো স্টাফ কখন কী পরিবর্তন করল তা সবসময় অ্যাডমিনের নজরে থাকবে।',
    benefitEn: 'Prevents warranty fraud and logs every sensitive action for the owner.',
    benefitHi: 'वारंटी धोखाधड़ी रोकता है और हर महत्वपूर्ण बदलाव का ऑडिट रिकॉर्ड रखता है।',
    benefitUr: 'وارنٹی دھوکہ دہی روکتا ہے اور ہر اہم تبدیلی کا آڈٹ ریکارڈ رکھتا ہے۔',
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
    pointsHi: [
      'वारंटी सील जांच के साथ रिप्लेसमेंट या क्रेडिट नोट प्रबंधन',
      'बिक्री, रिटर्न, ट्रांसफर व कैश क्लोजिंग का पूरा ऑडिट लॉग',
      '1-क्लिक पूरा JSON बैकअप व Excel/CSV एक्सपोर्ट',
    ],
    pointsUr: [
      'وارنٹی سیل تصدیق کے ساتھ ری پلیسمنٹ یا کریڈٹ نوٹ منیجمنٹ',
      'فروخت، واپسی، ٹرانسفر اور کیش کلوزنگ کا مکمل آڈٹ لاگ',
      '1-کلک مکمل JSON بیک اپ اور Excel/CSV ایکسپورٹ',
    ],
  },
  {
    id: 'multiplatform-security',
    num: '09',
    category: 'platform',
    titleBn: '৪ ভাষা (বাংলা/EN/हिन्दी/اردو RTL), মোবাইল, পিসি EXE ও নিরাপত্তা',
    titleEn: '4 Languages (BN/EN/HI/UR RTL), Android, Windows EXE & Security',
    titleHi: '4 भाषाएं (বাংলা/EN/हिन्दी/اردو RTL), मोबाइल, EXE व सुरक्षा',
    titleUr: '4 زبانیں (বাংলা/EN/हिन्दी/اردو RTL)، موبائل، EXE اور سیکیورٹی',
    benefitBn: 'যেকোনো দেশ, ভাষা ও ডিভাইস থেকে নিরাপদ রিয়েল-টাইম ক্লাউড সিঙ্ক ও স্টাফ নিয়ন্ত্রণ।',
    benefitEn: 'Run smoothly in any supported language/currency across Android, Windows & Web.',
    benefitHi: 'किसी भी देश, भाषा व डिवाइस से सुरक्षित रीयल-टाइम क्लाउड सिंक।',
    benefitUr: 'کسی بھی ملک، زبان اور ڈیوائس سے محفوظ ریئل ٹائم کلاؤڈ سنک۔',
    pointsBn: [
      'বাংলা, English, हिन्दी ও اردو (স্বয়ংক্রিয় RTL লেআউট) + Light/Dark মোড',
      'দেশ অনুযায়ী মুদ্রা (৳/₹/Rs/AED) এবং পেমেন্ট (bKash/Nagad/UPI/JazzCash/Easypaisa)',
      'মালিক/অ্যাডমিন অনুমোদন ছাড়া স্টাফ প্রবেশ অসম্ভব + ক্রয়মূল্য ও প্রফিট হাইড (Staff Mode)',
    ],
    pointsEn: [
      'Bangla, English, Hindi & Urdu (full RTL layout) plus persisted Light/Dark theme',
      'Country currency presets (BDT/INR/PKR/AED) & UPI/JazzCash/Easypaisa/bKash/Nagad',
      'Admin approval gate for staff accounts + cost/profit privacy toggle',
    ],
    pointsHi: [
      'বাংলা, English, हिन्दी व اردو (पूर्ण RTL लेआउट) व Light/Dark थीम',
      'देश अनुसार मुद्रा (৳/₹/Rs/AED) और UPI/JazzCash/Easypaisa/bKash/Nagad',
      'स्टाफ़ अनुमोदन गेट व लागत/लाभ गोपनीयता नियंत्रण',
    ],
    pointsUr: [
      'বাংলা، English، हिन्दी اور اردو (مکمل RTL لے آؤٹ) اور Light/Dark تھیم',
      'ملک کے مطابق کرنسی (৳/₹/Rs/AED) اور JazzCash/Easypaisa/UPI/bKash/Nagad',
      'اسٹاف منظوری گیٹ اور لاگت/منافع رازداری کنٹرول',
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
  const L = makeL(lang);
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
      L(
        'HishabDesk — সম্পূর্ণ ব্যবসা ও শোরুম ম্যানেজমেন্ট সফটওয়্যার',
        'HishabDesk — Complete Wholesale, Retail POS & Import ERP',
        'HishabDesk — संपूर्ण थोक, खुदरा POS व इम्पोर्ट ERP',
        'HishabDesk — مکمل ہول سیل، ریٹیل POS اور امپورٹ ERP'
      ),
      L(
        `১৫ দিন ফ্রি ট্রায়াল | স্টার্টার ${formatBdt(199)}/মাস · প্রো ${formatBdt(YEARLY_SUBSCRIPTION_FEE_BDT / 10)}/মাস · মাল্টি-ব্রাঞ্চ ${formatBdt(600)}/মাস (বাৎসরিক পেমেন্টে ২ মাস ফ্রি)`,
        `15-Day Free Trial | Starter ${formatBdt(199)}/mo · Pro ${formatBdt(YEARLY_SUBSCRIPTION_FEE_BDT / 10)}/mo · Multi-Branch ${formatBdt(600)}/mo (2 months free on yearly)`,
        `15 दिन ट्रायल | स्टार्टर ${formatBdt(199)}/माह · प्रो ${formatBdt(YEARLY_SUBSCRIPTION_FEE_BDT / 10)}/माह · मल्टी-ब्रांच ${formatBdt(600)}/माह`,
        `15 دن ٹرائل | اسٹارٹر ${formatBdt(199)}/ماہ · پرو ${formatBdt(YEARLY_SUBSCRIPTION_FEE_BDT / 10)}/ماہ · ملٹی برانچ ${formatBdt(600)}/ماہ`
      ),
      '',
      ...ALL_FEATURES.map((f) => {
        const title = L(f.titleBn, f.titleEn, f.titleHi, f.titleUr);
        const benefit = L(f.benefitBn, f.benefitEn, f.benefitHi, f.benefitUr);
        const pts = lang === 'bn' ? f.pointsBn : lang === 'hi' ? f.pointsHi : lang === 'ur' ? f.pointsUr : f.pointsEn;
        const label = L('সুবিধা', 'Benefit', 'लाभ', 'فائدہ');
        return `${f.num}. ${title}\n   ${label}: ${benefit}\n   ${pts.map((p) => `- ${p}`).join('\n   ')}`;
      }),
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
              {L('সকল ফিচার ও সুবিধা', 'All Features', 'सभी विशेषताएं', 'تمام خصوصیات')}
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
              {L('হেল্প ডেস্ক (সাপোর্ট)', 'Help Desk', 'सहायता डेस्क', 'ہیلپ ڈیسک')}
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
              {L('শর্তাবলী (Terms)', 'Terms & Conditions', 'नियम व शर्तें', 'شرائط و ضوابط')}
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
              {L('প্রাইভেসি পলিসি', 'Privacy Policy', 'गोपनीयता नीति', 'رازداری کی پالیسی')}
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
                <span>{L('১৫ দিন ফ্রি শুরু করুন', 'Start Free Trial', '15 दिन निःशुल्क शुरू करें', '15 دن مفت شروع کریں')}</span>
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
                    <span>{L('মোবাইল, ডিসপ্লে ও পার্টস ব্যবসার পূর্ণাঙ্গ সমাধান', 'Built for Display, Wholesale & Retail Stores', 'थोक, खुदरा व पार्ट्स व्यवसाय के लिए', 'ہول سیل، ریٹیل اور پارٹس کاروبار کے لیے')}</span>
                  </div>
                  <h1 className="text-2xl sm:text-4xl font-bold tracking-tight text-slate-900 dark:text-white leading-tight [text-wrap:balance]">
                    {L(
                      'এই সফটওয়্যারটি নিলে আপনার দোকানে কী কী সুবিধা পাবেন — এক নজরে সম্পূর্ণ তালিকা',
                      'Everything You Get With HishabDesk — Complete Features & Business Benefits',
                      'HishabDesk के साथ आपको क्या मिलता है — सभी सुविधाएं व व्यावसायिक लाभ',
                      'HishabDesk کے ساتھ آپ کو کیا ملتا ہے — تمام خصوصیات اور کاروباری فوائد'
                    )}
                  </h1>
                  <p className="text-sm sm:text-base text-slate-600 dark:text-slate-300 leading-relaxed">
                    {L(
                      'খাতা-কলম বা এক্সেল শিটের ঝামেলা বাদ দিয়ে মাল্টি-অরিজিন ইমপোর্ট কস্টিং (চায়না, ভারত, পাকিস্তান, UAE), ডিলার বাকি, কুরিয়ার কন্ডিশন, মাল্টি-ব্রাঞ্চ স্টক এবং ডেইলি ক্যাশ ক্লোজিং এক জায়গা থেকে পরিচালনা করুন।',
                      'Replace manual ledgers and scattered spreadsheets with multi-origin import costing (China, India, Pakistan, UAE), dealer khata, courier COD tracking, multi-branch stock transfers, and daily Z-report cash closing.',
                      'बही-खातों और स्प्रेडशीट को छोड़कर चीन, भारत, पाकिस्तान व UAE इम्पोर्ट कॉस्टिंग, डीलर खाता, कूरियर COD और दैनिक Z-रिपोर्ट एक ही जगह प्रबंधित करें।',
                      'رجسٹر اور ایکسل شیٹس کی جگہ چین، بھارت، پاکستان اور UAE امپورٹ کاسٹنگ، ڈیلر کھاتہ، کوریئر COD اور روزانہ Z-رپورٹ ایک ہی جگہ سے چلائیں۔'
                    )}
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
                        <span>{L('ফিচার লিস্ট কপি হয়েছে', 'Feature List Copied', 'सूची कॉपी हो गई', 'فہرست کاپی ہو گئی')}</span>
                      </>
                    ) : (
                      <>
                        <Copy className="w-4 h-4" />
                        <span>{L('ফিচার লিস্ট কপি করুন', 'Copy Feature List', 'फीचर सूची कॉपी करें', 'فیچر فہرست کاپی کریں')}</span>
                      </>
                    )}
                  </button>
                  <button
                    type="button"
                    onClick={() => window.print()}
                    className="min-h-[42px] inline-flex items-center gap-2 px-4 py-2 border border-slate-200 dark:border-slate-700 rounded-xl text-xs font-semibold hover:bg-slate-50 dark:hover:bg-slate-800 whitespace-nowrap shrink-0"
                  >
                    <Printer className="w-4 h-4" />
                    <span>{L('লিস্ট প্রিন্ট', 'Print List', 'सूची प्रिंट करें', 'فہرست پرنٹ کریں')}</span>
                  </button>
                </div>
              </div>

              {/* Concrete Plan & KPI Row (no pill clutter, clean hairline dividers) */}
              <div className="grid grid-cols-2 lg:grid-cols-4 gap-4 pt-5 border-t border-slate-200 dark:border-slate-800">
                <div>
                  <div className="text-xs text-slate-500 dark:text-slate-400">
                    {L('মাসিক ও বাৎসরিক প্যাকেজ', 'Monthly & Yearly Plans', 'मासिक व वार्षिक प्लान', 'ماہانہ اور سالانہ پلانز')}
                  </div>
                  <div className="text-xl sm:text-2xl font-bold font-mono tabular-nums text-slate-900 dark:text-white mt-0.5">
                    {formatBdt(199)}
                    <span className="text-xs font-normal text-slate-500 ms-1">
                      / {L('মাস থেকে', 'mo onwards', 'माह से', 'ماہ سے')}
                    </span>
                  </div>
                  <div className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">
                    Starter · Pro ({formatBdt(YEARLY_SUBSCRIPTION_FEE_BDT / 10)}) · Multi-Branch ({formatBdt(600)})
                  </div>
                </div>
                <div>
                  <div className="text-xs text-slate-500 dark:text-slate-400">
                    {L('শুরুতে ফ্রি ট্রায়াল', 'Free Store Trial', 'निःशुल्क स्टोर ट्रायल', 'مفت اسٹور ٹرائل')}
                  </div>
                  <div className="text-xl sm:text-2xl font-bold font-mono tabular-nums text-emerald-600 dark:text-emerald-400 mt-0.5">
                    {L('১৫ দিন ফ্রি', '15 Days Free', '15 दिन निःशुल्क', '15 دن مفت')}
                  </div>
                </div>
                <div>
                  <div className="text-xs text-slate-500 dark:text-slate-400">
                    {L('মোট মডিউল ও সক্ষমতা', 'Built-in ERP Modules', 'इनबिल्ट ERP मॉड्यूल', 'بلٹ ان ERP ماڈیولز')}
                  </div>
                  <div className="text-xl sm:text-2xl font-bold font-mono tabular-nums text-slate-900 dark:text-white mt-0.5">
                    {ALL_FEATURES.length} {L('টি পূর্ণাঙ্গ সিস্টেম', 'Core Systems', 'मुख्य सिस्टम', 'مرکزی سسٹمز')}
                  </div>
                </div>
                <div>
                  <div className="text-xs text-slate-500 dark:text-slate-400">
                    {L('ব্যবহারযোগ্য ডিভাইস', 'Supported Platforms', 'समर्थित प्लेटफ़ॉर्म', 'سپورٹ شدہ پلیٹ فارمز')}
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
                  {L(`সব ফিচার (${ALL_FEATURES.length})`, `All (${ALL_FEATURES.length})`, `सभी (${ALL_FEATURES.length})`, `تمام (${ALL_FEATURES.length})`)}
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
                    {L(cat.labelBn, cat.labelEn, cat.labelHi, cat.labelUr)}
                  </button>
                ))}
              </div>
              <div className="text-xs text-slate-500 font-mono tabular-nums">
                {L(
                  `দেখানো হচ্ছে ${visibleFeatures.length}টি মডিউল`,
                  `Showing ${visibleFeatures.length} modules`,
                  `${visibleFeatures.length} मॉड्यूल दिख रहे हैं`,
                  `${visibleFeatures.length} ماڈیولز دکھائے جا رہے ہیں`
                )}
              </div>
            </div>

            {/* Feature Modules Grid */}
            <section className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
              {visibleFeatures.map((feat) => {
                const cat = FEATURE_CATEGORIES.find((c) => c.id === feat.category);
                const pts = lang === 'bn' ? feat.pointsBn : lang === 'hi' ? feat.pointsHi : lang === 'ur' ? feat.pointsUr : feat.pointsEn;
                return (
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
                        {cat ? L(cat.labelBn, cat.labelEn, cat.labelHi, cat.labelUr) : ''}
                      </span>
                    </div>

                    <h2 className="text-base font-bold text-slate-900 dark:text-white leading-snug">
                      {L(feat.titleBn, feat.titleEn, feat.titleHi, feat.titleUr)}
                    </h2>

                    <p className="text-xs font-medium text-emerald-700 dark:text-emerald-400 leading-relaxed">
                      {L(feat.benefitBn, feat.benefitEn, feat.benefitHi, feat.benefitUr)}
                    </p>

                    <ul className="space-y-1.5 pt-2 border-t border-slate-100 dark:border-slate-800 text-xs text-slate-600 dark:text-slate-300">
                      {pts.map((pt, idx) => (
                        <li key={idx} className="flex items-start gap-2">
                          <Check className="w-3.5 h-3.5 text-blue-600 dark:text-blue-400 shrink-0 mt-0.5" />
                          <span>{pt}</span>
                        </li>
                      ))}
                    </ul>
                  </div>
                </article>
                );
              })}
            </section>

            {/* Purchase Value & Comparison Table */}
            <section className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl overflow-hidden">
              <div className="px-6 py-5 border-b border-slate-200 dark:border-slate-800 flex flex-wrap items-center justify-between gap-4">
                <div>
                  <h2 className="text-base sm:text-lg font-bold text-slate-900 dark:text-white">
                    {L(
                      'প্যাকেজ ক্রয় করলে যে সকল সুবিধা ও গ্যারান্টি পাবেন',
                      'What Is Included in Your Commercial Store License',
                      'आपके कमर्शियल स्टोर लाइसेंस में क्या शामिल है',
                      'آپ کے کمرشل اسٹور لائسنس میں کیا شامل ہے'
                    )}
                  </h2>
                  <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                    {L(
                      'কোনো লুকানো চার্জ বা প্রতি মেমোতে আলাদা ফি নেই — মাসিক বা বাৎসরিক (২ মাস ফ্রি) সুবিধাজনক প্ল্যান',
                      'Flexible Starter, Pro & Multi-Branch plans (monthly or yearly) with zero per-invoice charges',
                      'बिना छुपे शुल्क के स्टार्टर, प्रो व मल्टी-ब्रांच प्लान (मासिक या वार्षिक)',
                      'بغیر پوشیدہ چارجز کے اسٹارٹر، پرو اور ملٹی برانچ پلانز (ماہانہ یا سالانہ)'
                    )}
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
                      {L('Google দিয়ে ১৫ দিন ফ্রি ট্রায়াল নিন', 'Get 15-Day Free Trial Now', '15 दिन निःशुल्क ट्रायल शुरू करें', '15 دن مفت ٹرائل شروع کریں')}
                    </span>
                    <ArrowRight className="w-4 h-4" />
                  </button>
                )}
              </div>

              <div className="grid grid-cols-1 md:grid-cols-2 divide-y md:divide-y-0 md:divide-x divide-slate-200 dark:divide-slate-800">
                <div className="p-6 space-y-3 text-xs">
                  <div className="font-bold text-sm text-slate-900 dark:text-white flex items-center gap-2">
                    <ShoppingCart className="w-4 h-4 text-blue-600" />
                    <span>{L('ব্যবসায়িক ও পরিচালনাগত সুবিধা', 'Operational Advantages', 'व्यावसायिक लाभ', 'کاروباری فوائد')}</span>
                  </div>
                  <ul className="space-y-2 text-slate-600 dark:text-slate-300">
                    <li className="flex items-start gap-2">
                      <Check className="w-4 h-4 text-emerald-600 shrink-0 mt-0.5" />
                      <span>
                        {L(
                          'আনলিমিটেড প্রোডাক্ট (SKU), পাইকারি মেমো, খুচরা ইনভয়েস ও ডিলার খাতা।',
                          'Unlimited products (SKUs), wholesale memos, retail invoices & dealer accounts.',
                          'असीमित उत्पाद (SKU), थोक मेमो, खुदरा बिल और डीलर खाते।',
                          'لامحدود پروڈکٹس (SKU)، ہول سیل میمو، ریٹیل انوائس اور ڈیلر کھاتے۔'
                        )}
                      </span>
                    </li>
                    <li className="flex items-start gap-2">
                      <Check className="w-4 h-4 text-emerald-600 shrink-0 mt-0.5" />
                      <span>
                        {L(
                          'স্টাফ অ্যাকাউন্ট আলাদা লগইন — অ্যাডমিন চাইলে স্টাফদের কাছ থেকে ক্রয়মূল্য ও আসল প্রফিট গোপন রাখতে পারবেন।',
                          'Multi-staff login with strict role access — hide import/landed cost & profit margins from counter staff.',
                          'मल्टी-स्टाफ़ लॉगिन — काउंटर स्टाफ़ से इम्पोर्ट/लैंडेड लागत और लाभ मार्जिन गोपनीय रखें।',
                          'ملٹی اسٹاف لاگ ان — کاؤنٹر اسٹاف سے امپورٹ/لینڈڈ لاگت اور منافع خفیہ رکھیں۔'
                        )}
                      </span>
                    </li>
                    <li className="flex items-start gap-2">
                      <Check className="w-4 h-4 text-emerald-600 shrink-0 mt-0.5" />
                      <span>
                        {L(
                          'bKash, Nagad, UPI, JazzCash, Easypaisa অথবা সরাসরি লাইসেন্স কী দিয়ে মাসিক বা বাৎসরিক অ্যাক্টিভেশন।',
                          'Instant monthly or yearly activation via license key or verified bKash / Nagad / UPI / JazzCash / Easypaisa TrxID.',
                          'लाइसेंस की या सत्यापित bKash / Nagad / UPI / JazzCash / Easypaisa से तुरंत मासिक या वार्षिक सक्रियण।',
                          'لائسنس کی یا تصدیق شدہ bKash / Nagad / UPI / JazzCash / Easypaisa سے فوری ماہانہ یا سالانہ ایکٹیویشن۔'
                        )}
                      </span>
                    </li>
                  </ul>
                </div>

                <div className="p-6 space-y-3 text-xs">
                  <div className="font-bold text-sm text-slate-900 dark:text-white flex items-center gap-2">
                    <Smartphone className="w-4 h-4 text-blue-600" />
                    <span>{L('ডেটা নিরাপত্তা ও ডিভাইস সুবিধা', 'Cloud Backup & Multi-Device Freedom', 'क्लाउड बैकअप व मल्टी-डिवाइस', 'کلاؤڈ بیک اپ اور ملٹی ڈیوائس')}</span>
                  </div>
                  <ul className="space-y-2 text-slate-600 dark:text-slate-300">
                    <li className="flex items-start gap-2">
                      <Check className="w-4 h-4 text-emerald-600 shrink-0 mt-0.5" />
                      <span>
                        {L(
                          'মোবাইল ও কম্পিউটারে রিয়েল-টাইম ক্লাউড সিঙ্ক — পিসি নষ্ট হলেও আপনার হিসাব হারাবে না।',
                          'Real-time cloud sync — your store data stays safe even if a PC or phone breaks.',
                          'रीयल-टाइम क्लाउड सिंक — डिवाइस खराब होने पर भी डेटा सुरक्षित रहता है।',
                          'ریئل ٹائم کلاؤڈ سنک — ڈیوائس خراب ہونے پر بھی ڈیٹا محفوظ رہتا ہے۔'
                        )}
                      </span>
                    </li>
                    <li className="flex items-start gap-2">
                      <Check className="w-4 h-4 text-emerald-600 shrink-0 mt-0.5" />
                      <span>
                        {L(
                          'যেকোনো সময় ১ ক্লিকে সম্পূর্ণ দোকানের JSON ব্যাকআপ এবং Excel CSV রিপোর্ট ডাউনলোড।',
                          'Full store JSON backup and Excel-ready CSV downloads anytime with zero lock-in.',
                          'किसी भी समय पूरा JSON बैकअप और Excel CSV डाउनलोड — कोई लॉक-इन नहीं।',
                          'کسی بھی وقت مکمل JSON بیک اپ اور Excel CSV ڈاؤن لوڈ — کوئی لاک ان نہیں۔'
                        )}
                      </span>
                    </li>
                    <li className="flex items-start gap-2">
                      <Check className="w-4 h-4 text-emerald-600 shrink-0 mt-0.5" />
                      <span>
                        {L(
                          'অফলাইন-ফার্স্ট PWA মোবাইল অ্যাপ (অটো আপডেট), লগইন থেকে ডার্ক/লাইট মোড এবং GitHub Releases-এর অটো-ভার্সনড Windows Desktop EXE (v26.x)।',
                          'Offline-first installable PWA (auto-updates), full Light/Dark mode from Login Screen, and auto-versioned Windows Desktop EXE (v26.x) via GitHub Releases.',
                          'ऑफ़लाइन-फ़र्स्ट PWA मोबाइल ऐप (ऑटो अपडेट), लॉगिन से लाइट/डार्क मोड और ऑटो-वर्ज़न्ड Windows Desktop EXE (v26.x)।',
                          'آف لائن فرسٹ PWA موبائل ایپ (آٹو اپ ڈیٹس)، لاگ ان سے لائٹ/ڈارک موڈ اور آٹو ورژنڈ Windows Desktop EXE (v26.x)۔'
                        )}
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
                  <span>{L('সরাসরি হেল্প ডেস্ক ও সাপোর্ট', 'Direct Help Desk & Support', 'सीधा सहायता डेस्क', 'براہِ راست ہیلپ ڈیسک')}</span>
                </div>
                <div className="text-sm font-bold text-slate-900 dark:text-white">
                  {L(
                    `কল বা WhatsApp করুন: ${SUPPORT_PHONE_RAW} (${SUPPORT_PHONE_DISPLAY})`,
                    `Call or WhatsApp: ${SUPPORT_PHONE_RAW} (${SUPPORT_PHONE_DISPLAY})`,
                    `कॉल या WhatsApp: ${SUPPORT_PHONE_RAW} (${SUPPORT_PHONE_DISPLAY})`,
                    `کال یا WhatsApp: ${SUPPORT_PHONE_RAW} (${SUPPORT_PHONE_DISPLAY})`
                  )}
                </div>
              </div>
              <div className="flex flex-wrap items-center gap-2.5 text-xs">
                <a
                  href={SUPPORT_TEL_HREF}
                  className="min-h-[40px] inline-flex items-center gap-1.5 px-4 py-2 bg-slate-900 dark:bg-blue-600 text-white font-semibold rounded-xl"
                >
                  <PhoneCall className="w-3.5 h-3.5" />
                  <span>{L('সরাসরি কল', 'Call Support', 'कॉल करें', 'کال کریں')}</span>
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
                      HishabDesk Help Desk · RaheeliTbd
                    </div>
                    <h1 className="text-xl sm:text-2xl font-bold text-slate-900 dark:text-white">
                      {L(
                        'সাপোর্ট, পেমেন্ট ও ট্রায়াল এক্টিভেশন হেল্প ডেস্ক',
                        'Help Desk, Support Phone & Activation Guide',
                        'सहायता डेस्क, सपोर्ट फोन व सक्रियण गाइड',
                        'ہیلپ ڈیسک، سپورٹ فون اور ایکٹیویشن گائیڈ'
                      )}
                    </h1>
                  </div>
                </div>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                <div className="p-5 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 space-y-3">
                  <div className="flex items-center gap-2 text-xs font-semibold text-slate-600 dark:text-slate-300">
                    <PhoneCall className="w-4 h-4 text-blue-600" />
                    <span>{L('অফিসিয়াল সাপোর্ট ফোন ও পেমেন্ট নম্বর', 'Official Support Phone Number', 'आधिकारिक सहायता फोन नंबर', 'آفیشل سپورٹ فون نمبر')}</span>
                  </div>
                  <div className="text-2xl sm:text-3xl font-bold font-mono tabular-nums text-slate-900 dark:text-white" dir="ltr">
                    {SUPPORT_PHONE_RAW}
                  </div>
                  <p className="text-xs text-slate-500">
                    {L(
                      'সফটওয়্যার সেটআপ, স্টাফ ও ব্রাঞ্চ অ্যাক্সেস, কিংবা মাসিক/বাৎসরিক প্ল্যান পেমেন্ট সংক্রান্ত যেকোনো সহায়তার জন্য সরাসরি কল করুন।',
                      'Call directly for onboarding, branch & staff setup, or monthly/yearly plan activation support.',
                      'सेटअप, शाखा व स्टाफ़ अनुमोदन, या मासिक/वार्षिक प्लान सहायता के लिए सीधे कॉल करें।',
                      'سیٹ اپ، برانچ و اسٹاف منظوری، یا ماہانہ/سالانہ پلان مدد کے لیے براہِ راست کال کریں۔'
                    )}
                  </p>
                  <div className="flex flex-wrap gap-2 pt-1 text-xs">
                    <a
                      href={SUPPORT_TEL_HREF}
                      className="min-h-[40px] inline-flex items-center gap-1.5 px-4 py-2 bg-blue-600 hover:bg-blue-700 text-white font-semibold rounded-lg"
                    >
                      <PhoneCall className="w-3.5 h-3.5" />
                      <span>{L('এখনই কল করুন', 'Call Now', 'अभी कॉल करें', 'ابھی کال کریں')}</span>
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
                      <span>{copiedSupport ? L('কপি হয়েছে', 'Copied', 'कॉपी हो गया', 'کاپی ہو گیا') : L('নম্বর কপি', 'Copy Number', 'नंबर कॉपी करें', 'نمبر کاپی کریں')}</span>
                    </button>
                  </div>
                </div>

                <div className="p-5 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 space-y-3">
                  <div className="flex items-center gap-2 text-xs font-semibold text-emerald-700 dark:text-emerald-400">
                    <MessageCircle className="w-4 h-4" />
                    <span>{L('WhatsApp হেল্প ডেস্ক ও TrxID ভেরিফিকেশন', 'WhatsApp Help Desk & Verification', 'WhatsApp सहायता व TrxID सत्यापन', 'WhatsApp ہیلپ ڈیسک اور TrxID تصدیق')}</span>
                  </div>
                  <div className="text-2xl sm:text-3xl font-bold font-mono tabular-nums text-slate-900 dark:text-white" dir="ltr">
                    +88 {SUPPORT_PHONE_RAW}
                  </div>
                  <p className="text-xs text-slate-500">
                    {L(
                      'WhatsApp-এ আপনার দোকানের নাম, Shop ID অথবা পেমেন্ট স্ক্রিনশট/TrxID পাঠালে দ্রুত অ্যাক্টিভেশন করে দেওয়া হয়।',
                      'Send your shop name, Shop ID, or payment TrxID screenshot on WhatsApp for fast approval.',
                      'त्वरित सक्रियण के लिए WhatsApp पर दुकान का नाम, Shop ID या TrxID स्क्रीनशॉट भेजें।',
                      'تیز ایکٹیویشن کے لیے WhatsApp پر دکان کا نام، Shop ID یا ادائیگی کا TrxID بھیجیں۔'
                    )}
                  </p>
                  <div className="pt-1 text-xs">
                    <a
                      href={`${SUPPORT_WHATSAPP_HREF}?text=${encodeURIComponent('Hello, I need HishabDesk support / license activation assistance.')}`}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="min-h-[40px] inline-flex items-center gap-2 px-4 py-2 bg-emerald-600 hover:bg-emerald-700 text-white font-semibold rounded-lg"
                    >
                      <MessageCircle className="w-4 h-4" />
                      <span>{L('WhatsApp-এ মেসেজ দিন', 'Chat on WhatsApp', 'WhatsApp पर संदेश भेजें', 'WhatsApp پر میسج کریں')}</span>
                    </a>
                  </div>
                </div>
              </div>

              {/* 15-Day Trial & Yearly Activation Steps */}
              <div className="pt-4 border-t border-slate-200 dark:border-slate-800 space-y-4">
                <h2 className="text-sm sm:text-base font-bold text-slate-900 dark:text-white">
                  {L(
                    '১৫ দিনের ফ্রি ট্রায়াল শেষে কীভাবে পেমেন্ট করে প্ল্যান চালু করবেন?',
                    'How to Pay & Activate Your Plan After Your 15-Day Free Trial',
                    '15 दिन के ट्रायल के बाद भुगतान और प्लान सक्रियण कैसे प्राप्त करें?',
                    '15 دن کے مفت ٹرائل کے بعد ادائیگی اور پلان ایکٹیویشن کیسے حاصل کریں؟'
                  )}
                </h2>
                <div className="grid grid-cols-1 md:grid-cols-3 gap-4 text-xs">
                  <div className="p-4 rounded-xl border border-slate-200 dark:border-slate-800 space-y-1.5">
                    <div className="font-mono font-bold text-blue-600">01</div>
                    <div className="font-bold text-slate-900 dark:text-white">
                      {L('প্ল্যান বেছে পেমেন্ট করুন', 'Choose Plan & Send Fee', 'प्लान चुनें व शुल्क भेजें', 'پلان منتخب کریں اور فیس بھیجیں')}
                    </div>
                    <p className="text-slate-600 dark:text-slate-400 leading-relaxed">
                      {L(
                        `Starter (${formatBdt(199)}/মাস), Pro (${formatBdt(YEARLY_SUBSCRIPTION_FEE_BDT / 10)}/মাস) বা Multi-Branch (${formatBdt(600)}/মাস) — মাসিক বা বাৎসরিক (২ মাস ফ্রি) ফি ${SUPPORT_PHONE_RAW} নম্বরে bKash / Nagad / Rocket / UPI / JazzCash-এ পাঠান।`,
                        `Send the fee for Starter (${formatBdt(199)}/mo), Pro (${formatBdt(YEARLY_SUBSCRIPTION_FEE_BDT / 10)}/mo), or Multi-Branch (${formatBdt(600)}/mo) — monthly or yearly (save 2 months) — to ${SUPPORT_PHONE_RAW}.`,
                        `Starter (${formatBdt(199)}/माह), Pro (${formatBdt(YEARLY_SUBSCRIPTION_FEE_BDT / 10)}/माह) या Multi-Branch (${formatBdt(600)}/माह) का शुल्क ${SUPPORT_PHONE_RAW} पर भेजें।`,
                        `Starter (${formatBdt(199)}/ماہ)، Pro (${formatBdt(YEARLY_SUBSCRIPTION_FEE_BDT / 10)}/ماہ) یا Multi-Branch (${formatBdt(600)}/ماہ) کی فیس ${SUPPORT_PHONE_RAW} پر بھیجیں۔`
                      )}
                    </p>
                  </div>
                  <div className="p-4 rounded-xl border border-slate-200 dark:border-slate-800 space-y-1.5">
                    <div className="font-mono font-bold text-blue-600">02</div>
                    <div className="font-bold text-slate-900 dark:text-white">
                      {L('অ্যাপে প্ল্যান ও TrxID জমা দিন', 'Submit Plan & TrxID', 'ऐप में प्लान व TrxID जमा करें', 'ایپ میں پلان اور TrxID جمع کریں')}
                    </div>
                    <p className="text-slate-600 dark:text-slate-400 leading-relaxed">
                      {L(
                        'আপনার দোকানের এক্টিভেশন স্ক্রিনে অথবা Settings পেজে পছন্দের প্ল্যান, বিলিং সাইকেল, পেমেন্ট মাধ্যম ও TrxID জমা দিন।',
                        'Pick your plan, billing cycle (monthly/yearly), payment method, and TrxID inside the activation screen or Settings.',
                        'रिन्यूअल स्क्रीन या Settings में प्लान, अवधि, भुगतान माध्यम व TrxID दर्ज करें।',
                        'رینیول اسکرین یا Settings میں پلان، مدت، ادائیگی کا ذریعہ اور TrxID جمع کریں۔'
                      )}
                    </p>
                  </div>
                  <div className="p-4 rounded-xl border border-slate-200 dark:border-slate-800 space-y-1.5">
                    <div className="font-mono font-bold text-emerald-600">03</div>
                    <div className="font-bold text-slate-900 dark:text-white">
                      {L('অ্যাডমিন অনুমোদন ও অটো-কী', 'Admin Approval & Auto Key', 'एडमिन स्वीकृति व ऑटो की', 'ایڈمن منظوری اور آٹو کی')}
                    </div>
                    <p className="text-slate-600 dark:text-slate-400 leading-relaxed">
                      {L(
                        'অ্যাডমিন Approve করার সাথে সাথেই আপনার নির্বাচিত মাসিক (৩০ দিন) বা বাৎসরিক (৩৬৫ দিন) লাইসেন্স চালু হয়ে যাবে!',
                        'As soon as Super Admin approves, your selected monthly (30-day) or yearly (365-day) license unlocks automatically!',
                        'सुपर एडमिन स्वीकृति के साथ ही आपका चुना हुआ मासिक (30 दिन) या वार्षिक (365 दिन) प्लान अनलॉक हो जाता है।',
                        'سپر ایڈمن منظوری کے فوراً بعد آپ کا منتخب کردہ ماہانہ (30 دن) یا سالانہ (365 دن) لائسنس ان لاک ہو جاتا ہے۔'
                      )}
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
                {L('ব্যবহারের শর্তাবলী (Terms & Conditions)', 'Terms & Conditions', 'उपयोग की शर्तें (Terms & Conditions)', 'استعمال کی شرائط (Terms & Conditions)')}
              </h1>
              <p className="text-xs sm:text-sm text-slate-600 dark:text-slate-300">
                {L(
                  'HishabDesk (RaheeliTbd এবং Al Amin Hardware Academy কর্তৃক পরিচালিত) ক্লাউড ERP ও POS সফটওয়্যার ব্যবহারের নিয়মাবলী নিচে উল্লেখ করা হলো।',
                  'Please read these terms carefully before creating a store workspace or purchasing a monthly/yearly plan for HishabDesk.',
                  'HishabDesk स्टोर वर्कस्पेस बनाने या मासिक/वार्षिक प्लान खरीदने से पहले इन शर्तों को ध्यानपूर्वक पढ़ें।',
                  'HishabDesk اسٹور ورک اسپیس بنانے یا ماہانہ/سالانہ پلان خریدنے سے پہلے ان شرائط کو غور سے پڑھیں۔'
                )}
              </p>
            </div>

            <div className="space-y-5 text-xs sm:text-sm text-slate-700 dark:text-slate-300 leading-relaxed">
              <section className="space-y-1.5">
                <h2 className="text-sm sm:text-base font-bold text-slate-900 dark:text-white">
                  {L('১. সেবা ও সফটওয়্যার লাইসেন্স', '1. Service & Commercial License', '1. सेवा व कमर्शियल लाइसेंस', '1. سروس اور کمرشل لائسنس')}
                </h2>
                <p>
                  {L(
                    `HishabDesk একটি সাবস্ক্রিপশন-ভিত্তিক কমার্শিয়াল Cloud POS ও ব্যবসা ম্যানেজমেন্ট সফটওয়্যার। প্রতিটি নতুন দোকান ১৫ দিনের সম্পূর্ণ ফ্রি ট্রায়াল পায়। ট্রায়াল শেষে Starter (${formatBdt(199)}/মাস), Pro (${formatBdt(YEARLY_SUBSCRIPTION_FEE_BDT / 10)}/মাস), অথবা Multi-Branch Business (${formatBdt(600)}/মাস) — মাসিক বা বাৎসরিক প্ল্যান চালু করতে হবে।`,
                    `HishabDesk is a subscription-based cloud ERP & POS platform. Every new store receives a 15-day free trial. Continued access requires a monthly or yearly plan starting at ${formatBdt(199)}/month (Starter, Pro, or Multi-Branch Business).`,
                    `HishabDesk एक सब्सक्रिप्शन-आधारित क्लाउड ERP और POS प्लेटफ़ॉर्म है। हर नए स्टोर को 15 दिन का निःशुल्क ट्रायल मिलता है, जिसके बाद ${formatBdt(199)}/माह से शुरू होने वाले मासिक या वार्षिक प्लान उपलब्ध हैं।`,
                    `HishabDesk ایک سبسکرپشن پر مبنی کلاؤڈ ERP اور POS پلیٹ فارم ہے۔ ہر نئے اسٹور کو 15 دن کا مفت ٹرائل ملتا ہے، جس کے بعد ${formatBdt(199)}/ماہ سے شروع ہونے والے ماہانہ یا سالانہ پلانز دستیاب ہیں۔`
                  )}
                </p>
              </section>

              <section className="space-y-1.5">
                <h2 className="text-sm sm:text-base font-bold text-slate-900 dark:text-white">
                  {L('২. অ্যাকাউন্ট, ব্রাঞ্চ ও স্টাফ নিরাপত্তা দায়িত্ব', '2. Store Accounts, Branches, Staff & Security', '2. स्टोर खाते, शाखाएं, स्टाफ़ व सुरक्षा', '2. اسٹور اکاؤنٹس، برانچز، اسٹاف اور سیکیورٹی')}
                </h2>
                <p>
                  {L(
                    'দোকানের মালিক (Admin) তার দোকানের Shop ID, ব্রাঞ্চ অ্যাসাইনমেন্ট ও স্টাফ অনুমোদনের (Approve/Revoke) পূর্ণ নিয়ন্ত্রণ রাখেন। কোন ব্রাঞ্চ হেড বা স্টাফকে কতটুকু অ্যাক্সেস দেওয়া হবে এবং অনুমোদিত Google অ্যাকাউন্টের নিরাপত্তার দায়িত্ব দোকান মালিকের।',
                    'The store owner (Admin) retains full authority over their Shop ID, branch assignments, and staff approvals. You are responsible for managing branch/staff permissions and safeguarding the Google accounts authorized to access your workspace.',
                    'स्टोर मालिक (Admin) के पास Shop ID, शाखा असाइनमेंट और स्टाफ़ अनुमोदन का पूर्ण अधिकार होता है। शाखा/स्टाफ़ अनुमतियों और अधिकृत Google खातों की सुरक्षा की जिम्मेदारी मालिक की है।',
                    'اسٹور مالک (Admin) کو Shop ID، برانچ اسائنمنٹ اور اسٹاف منظوری کا مکمل اختیار حاصل ہے۔ برانچ/اسٹاف اجازتوں اور مجاز Google اکاؤنٹس کی حفاظت کی ذمہ داری مالک کی ہے۔'
                  )}
                </p>
              </section>

              <section className="space-y-1.5">
                <h2 className="text-sm sm:text-base font-bold text-slate-900 dark:text-white">
                  {L('৩. পেমেন্ট, রিনিউয়াল ও রিফান্ড নীতি', '3. Payments, Activation & Refund Policy', '3. भुगतान, सक्रियण व रिफंड नीति', '3. ادائیگی، ایکٹیویشن اور ریفنڈ پالیسی')}
                </h2>
                <p>
                  {L(
                    'বিকাশ, নগদ, রকেট, UPI, JazzCash, Easypaisa বা অনুমোদিত লাইসেন্স কী-এর মাধ্যমে মাসিক বা বাৎসরিক সাবস্ক্রিপশন চালু করা যায়। যেহেতু ব্যবহারের পূর্বে ১৫ দিনের ফ্রি ট্রায়ালের মাধ্যমে সকল ফিচার যাচাইয়ের সুযোগ রয়েছে, তাই প্ল্যান অ্যাক্টিভ হওয়ার পর সাবস্ক্রিপশন ফি অফেরতযোগ্য।',
                    'Monthly or yearly plans can be activated via official license keys or verified bKash, Nagad, Rocket, UPI, JazzCash, or Easypaisa payments. Because a full 15-day free trial is provided to evaluate every module prior to purchase, activated subscription fees are non-refundable.',
                    'मासिक या वार्षिक प्लान आधिकारिक लाइसेंस की या सत्यापित bKash, Nagad, UPI, JazzCash अथवा Easypaisa भुगतान से सक्रिय किए जा सकते हैं। 15-दिवसीय निःशुल्क ट्रायल के बाद सक्रिय प्लान शुल्क वापसी योग्य नहीं है।',
                    'ماہانہ یا سالانہ پلان آفیشل لائسنس کی یا تصدیق شدہ bKash، Nagad، UPI، JazzCash یا Easypaisa ادائیگی سے ایکٹیویٹ کیے جا سکتے ہیں۔ 15 دن کے مفت ٹرائل کے بعد فعال پلان فیس ناقابلِ واپسی ہے۔'
                  )}
                </p>
              </section>

              <section className="space-y-1.5">
                <h2 className="text-sm sm:text-base font-bold text-slate-900 dark:text-white">
                  {L('৪. ডেটা মালিকানা ও ব্যাকআপ', '4. Data Ownership & Backups', '4. डेटा स्वामित्व व बैकअप', '4. ڈیٹا ملکیت اور بیک اپ')}
                </h2>
                <p>
                  {L(
                    'সিস্টেমে এন্ট্রি করা আপনার দোকানের সকল পণ্য, ডিলার খাতা, বিক্রি ও ক্যাশবুকের মালিকানা সম্পূর্ণ আপনার। আপনি যেকোনো সময় Settings ও Backup Center থেকে সরাসরি আপনার নিজের Google Drive ("HishabDesk Backups" ফোল্ডার)-এ মাস্টার ব্যাকআপ মার্জ/সেভ করতে এবং JSON ও CSV আকারে ডাউনলোড করতে পারবেন।',
                    'You retain 100% ownership of all inventory, dealer, invoice, and financial data entered into your store workspace. At any time, you may save/merge master backups directly into your own Google Drive ("HishabDesk Backups" folder) or export complete JSON backups and CSV spreadsheets.',
                    'आपके स्टोर वर्कस्पेस में दर्ज सभी उत्पाद, डीलर, बिल व वित्तीय डेटा पर 100% स्वामित्व आपका है। आप कभी भी अपने Google Drive ("HishabDesk Backups" फ़ोल्डर) में बैकअप मर्ज/सेव कर सकते हैं या JSON/CSV एक्सपोर्ट कर सकते हैं।',
                    'آپ کے اسٹور ورک اسپیس میں درج تمام پروڈکٹس، ڈیلر، بل اور مالی ڈیٹا کی 100% ملکیت آپ کی ہے۔ آپ کسی بھی وقت اپنے Google Drive ("HishabDesk Backups" فولڈر) میں بیک اپ مرج/محفوظ یا JSON/CSV ایکسپورٹ کر سکتے ہیں۔'
                  )}
                </p>
              </section>

              <section className="space-y-1.5">
                <h2 className="text-sm sm:text-base font-bold text-slate-900 dark:text-white">
                  {L('৫. গ্রহণযোগ্য ব্যবহার ও মেধাস্বত্ব', '5. Acceptable Use & Intellectual Property', '5. स्वीकार्य उपयोग व बौद्धिक संपदा', '5. قابلِ قبول استعمال اور دانشورانہ ملکیت')}
                </h2>
                <p>
                  {L(
                    'HishabDesk সফটওয়্যারের সোর্স কোড, ডিজাইন এবং ব্র্যান্ডিং RaheeliTbd ও Al Amin Hardware Academy-এর মেধাস্বত্ব দ্বারা সংরক্ষিত। সফটওয়্যারের লাইসেন্স কী অনুমোদন ছাড়া পুনঃবিক্রয়, অবৈধভাবে ব্যবহার বা সিস্টেমের নিরাপত্তা ভাঙার চেষ্টা করা যাবে না।',
                    'All software source code, UI assets, and trademarks belong to RaheeliTbd and Al Amin Hardware Academy. Reselling unauthorized license keys, reverse-engineering, or attempting to bypass tenant security controls is strictly prohibited.',
                    'सभी स्रोत कोड, UI डिज़ाइन और ट्रेडमार्क RaheeliTbd व Al Amin Hardware Academy के हैं। अनधिकृत लाइसेंस की बेचना या सुरक्षा नियम तोड़ना सख्त वर्जित है।',
                    'تمام سورس کوڈ، UI ڈیزائن اور ٹریڈ مارکس RaheeliTbd اور Al Amin Hardware Academy کی ملکیت ہیں۔ غیر مجاز لائسنس کی فروخت کرنا یا سیکیورٹی توڑنا سخت منع ہے۔'
                  )}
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
                <span>Updated: December 2026</span>
              </div>
              <h1 className="text-2xl sm:text-3xl font-bold text-slate-900 dark:text-white">
                {L('গোপনীয়তা নীতি (Privacy Policy)', 'Privacy Policy', 'गोपनीयता नीति (Privacy Policy)', 'رازداری کی پالیسی (Privacy Policy)')}
              </h1>
              <p className="text-xs sm:text-sm text-slate-600 dark:text-slate-300">
                {L(
                  'আপনার দোকানের হিসাব, কাস্টমার তথ্য, ক্যামেরা/মেমো স্ক্যান এবং ব্যক্তিগত গোপনীয়তা কীভাবে সুরক্ষিত রাখা হয় তার বিস্তারিত এখানে দেওয়া হলো।',
                  'How HishabDesk collects, isolates, processes (including optional camera memo scanning), protects, and lets you control your personal and store business data.',
                  'आपका स्टोर डेटा, ग्राहक जानकारी, वैकल्पिक कैमरा मेमो स्कैनिंग और गोपनीयता कैसे सुरक्षित रखी जाती है।',
                  'آپ کا اسٹور ڈیٹا، کسٹمر معلومات، اختیاری کیمرہ میمو اسکیننگ اور رازداری کیسے محفوظ رکھی جاتی ہے۔'
                )}
              </p>
            </div>

            <div className="space-y-5 text-xs sm:text-sm text-slate-700 dark:text-slate-300 leading-relaxed">
              <section className="space-y-1.5">
                <h2 className="text-sm sm:text-base font-bold text-slate-900 dark:text-white">
                  {L('১. আমরা কী কী তথ্য সংগ্রহ ও সংরক্ষণ করি', '1. Information We Collect & Store', '1. हम कौन-सी जानकारी एकत्र करते हैं', '1. ہم کون سی معلومات جمع کرتے ہیں')}
                </h2>
                <p>
                  {L(
                    'নিরাপদ লগইনের জন্য Google Sign-In থেকে শুধুমাত্র আপনার নাম, ইমেইল ঠিকানা, প্রোফাইল ছবি (ঐচ্ছিক) এবং ইউজার আইডি (UID) গ্রহণ করা হয়। আপনার ব্যবসার প্রয়োজনে আপনি যে দোকানের নাম, দেশ/মুদ্রা/ভাষা, ইমপোর্ট অরিজিন, পণ্য ও ব্যাচ/সিরিয়াল, পারচেজ অর্ডার (PO/GRN), স্টক মুভমেন্ট ও অডিট লগ, ডিলার/কাস্টমার খাতা, সাপ্লায়ার বিল, ভ্যাট/মেমো, ক্যাশবুক এবং স্টাফ পেরোল তথ্য এন্ট্রি করেন, তা শুধুমাত্র আপনার নিজস্ব ওয়ার্কস্পেসে সংরক্ষিত থাকে।',
                    'For sign-in, we receive only your display name, email address, optional profile photo, and Google UID. All records you enter—store info, country/currency/language settings, multi-origin imports, products, batch/serial pools, purchase orders (PO/GRN), stock audits, dealer/customer ledgers, supplier bills, optional VAT/GST invoice fields, cashbook entries, staff payroll, and activity logs—are stored strictly within your own shop workspace.',
                    'साइन-इन के लिए हम केवल आपका नाम, ईमेल, प्रोफ़ाइल फ़ोटो (वैकल्पिक) और Google UID प्राप्त करते हैं। आपके द्वारा दर्ज सभी व्यवसाय डेटा (स्टोर, देश/मुद्रा/भाषा, मल्टी-ऑरिजिन इम्पोर्ट, उत्पाद, PO/GRN, डीलर खाता, सप्लायर बिल, VAT/GST, कैशबुक व पेरोल) केवल आपके अपने वर्कस्पेस में सुरक्षित रहता है।',
                    'سائن ان کے لیے ہم صرف آپ کا نام، ای میل، پروفائل تصویر (اختیاری) اور Google UID حاصل کرتے ہیں۔ آپ کا تمام کاروباری ڈیٹا (اسٹور، ملک/کرنسی/زبان، ملٹی اوریجن امپورٹ، پروڈکٹس، PO/GRN، ڈیلر کھاتہ، سپلائر بل، VAT/GST، کیش بک اور پے رول) صرف آپ کے اپنے ورک اسپیس میں محفوظ رہتا ہے۔'
                  )}
                </p>
              </section>

              <section className="space-y-1.5">
                <h2 className="text-sm sm:text-base font-bold text-slate-900 dark:text-white">
                  {L('২. ক্যামেরা ব্যবহার ও মেমোর ছবি স্ক্যানিং (OCR)', '2. Camera Access & Purchase Memo Photo Scanning', '2. कैमरा उपयोग व खरीद मेमो फ़ोटो स्कैनिंग', '2. کیمرہ رسائی اور خریداری میمو اسکیننگ')}
                </h2>
                <p>
                  {L(
                    'আপনি যখন স্বেচ্ছায় “মেমোর ছবি স্ক্যান” বা বারকোড স্ক্যানার ব্যবহার করেন, তখনই শুধুমাত্র ক্যামেরা চালু হয়। বারকোড স্ক্যান সরাসরি আপনার ডিভাইসেই সম্পন্ন হয়। ক্রয় মেমোর ছবি স্ক্যান করার সময় ছবিটি এনক্রিপ্টেড (HTTPS) সংযোগে নিরাপদ স্ক্যানিং সেবায় সাময়িকভাবে পাঠানো হয় শুধুমাত্র পণ্যের নাম, পরিমাণ ও দর পড়ার জন্য। ছবিটি স্থায়ীভাবে সংরক্ষণ করা হয় না। আপনি রিভিউ করে কনফার্ম করলেই কেবল টেক্সট ডাটা আপনার স্টকে যোগ হয়।',
                    'Your device camera is accessed only when you explicitly launch the Barcode Scanner or Purchase Memo Photo Scanner. Barcode scanning runs locally on your device. When you scan a purchase memo photo, the image is sent securely over HTTPS strictly to extract product rows, quantities, and prices. Memo images are processed transiently and are not permanently stored in HishabDesk’s database; only the extracted product rows you review and confirm are saved to your inventory.',
                    'कैमरा केवल तभी चालू होता है जब आप बारकोड या खरीद मेमो स्कैनर खोलते हैं। बारकोड स्कैन आपके डिवाइस पर ही होता है। मेमो फ़ोटो स्कैन करते समय छवि HTTPS से सुरक्षित स्कैनिंग सेवा को केवल उत्पाद विवरण पढ़ने हेतु अस्थायी रूप से भेजी जाती है और हमारे डेटाबेस में स्थायी रूप से सेव नहीं होती।',
                    'کیمرہ صرف اس وقت کھلتا ہے جب آپ خود بارکوڈ یا خریداری میمو اسکینر استعمال کرتے ہیں۔ بارکوڈ اسکین آپ کے ڈیوائس پر ہوتا ہے۔ میمو کی تصویر HTTPS کے ذریعے عارضی طور پر صرف پروڈکٹ تفصیلات پڑھنے کے لیے بھیجی جاتی ہے اور مستقل طور پر محفوظ نہیں کی جاتی۔'
                  )}
                </p>
              </section>

              <section className="space-y-1.5">
                <h2 className="text-sm sm:text-base font-bold text-slate-900 dark:text-white">
                  {L('৩. ডেটা আইসোলেশন, স্টাফ গোপনীয়তা ও ক্লাউড নিরাপত্তা', '3. Tenant Isolation, Staff Privacy & Cloud Security', '3. डेटा अलगाव, स्टाफ़ गोपनीयता व क्लाउड सुरक्षा', '3. ڈیٹا علیحدگی، اسٹاف رازداری اور کلاؤڈ سیکیورٹی')}
                </h2>
                <p>
                  {L(
                    'আপনার দোকানের প্রতিটি ডেটা আলাদা Shop ID ও রোল-ভিত্তিক এনক্রিপ্টেড ক্লাউড নিরাপত্তা দিয়ে সুরক্ষিত। এক দোকানের কাস্টমার লিস্ট, ক্রয়মূল্য বা বিক্রয় হিসাব অন্য কোনো দোকান বা অনুমোদনহীন ব্যক্তি দেখতে পারে না। স্টাফদের কাছ থেকে ক্রয়মূল্য, পেরোল, অডিট লগ ও প্রকৃত লাভ গোপন থাকে।',
                    'Every record in our encrypted cloud database is isolated by your Shop ID and enforced by role-based access rules. Other stores cannot view or edit your records. Store owners control staff approvals/revocations, and sensitive cost, profit, payroll, and audit data remain restricted to Admin accounts.',
                    'हमारे एन्क्रिप्टेड क्लाउड डेटाबेस में प्रत्येक रिकॉर्ड आपके Shop ID और रोल-आधारित सुरक्षा नियमों से सुरक्षित है। कोई अन्य स्टोर आपका डेटा नहीं देख सकता। लागत, मुनाफ़ा, पेरोल व ऑडिट लॉग केवल Admin के लिए उपलब्ध रहते हैं।',
                    'ہمارے محفوظ کلاؤڈ ڈیٹا بیس میں ہر ریکارڈ آپ کی Shop ID اور رول پر مبنی سیکیورٹی قوانین سے محفوظ ہے۔ کوئی دوسرا اسٹور آپ کا ڈیٹا نہیں دیکھ سکتا۔ لاگت، منافع، پے رول اور آڈٹ لاگ صرف Admin تک محدود رہتے ہیں۔'
                  )}
                </p>
              </section>

              <section className="space-y-1.5">
                <h2 className="text-sm sm:text-base font-bold text-slate-900 dark:text-white">
                  {L('৪. Google Drive ব্যাকআপ, তৃতীয় পক্ষের সেবা ও তথ্য বিক্রি না করার অঙ্গীকার', '4. Google Drive Backup, Third-Party Services & Zero Data Selling', '4. Google Drive बैकअप, तृतीय-पक्ष सेवाएं व डेटा न बेचने की प्रतिज्ञा', '4. Google Drive بیک اپ، تھرڈ پارٹی خدمات اور ڈیٹا فروخت نہ کرنے کا عہد')}
                </h2>
                <p>
                  {L(
                    'আমরা কখনোই আপনার দোকানের ব্যবসায়িক তথ্য, কাস্টমার/ডিলারের ফোন নম্বর বা আর্থিক হিসাব কোনো বিজ্ঞাপনদাতা বা তৃতীয় পক্ষের কাছে বিক্রি বা হস্তান্তর করি না। আপনি যখন স্বেচ্ছায় “Connect Google Drive” চাপেন, কেবল তখনই সীমিত ও নিরাপদ Google Drive পারমিশন (drive.file) চাওয়া হয়—এর মাধ্যমে অ্যাপ শুধু নিজের তৈরি “HishabDesk Backups” ফোল্ডারের ব্যাকআপ ফাইলেই সেভ ও মার্জ করে, আপনার ড্রাইভের অন্য কোনো ফাইল পড়তে পারে না। Drive অ্যাক্সেস টোকেন শুধু চলতি সেশনে মেমোরিতে থাকে (ব্রাউজার localStorage-এ কখনো সেভ করা হয় না)। এছাড়া মূল সেবাগুলো হলো: নিরাপদ ক্লাউড হোস্টিং ও লগইন, অস্থায়ী মেমো স্ক্যানিং (শুধু স্ক্যানের সময়), ও WhatsApp সরাসরি লিংক। সাবস্ক্রিপশন TrxID শুধু লাইসেন্স যাচাইয়ের জন্য ব্যবহৃত হয়।',
                    'We never sell, rent, or disclose your business records, customer phone numbers, or financial data to advertisers or data brokers. Only when you explicitly tap “Connect Google Drive”, HishabDesk requests the minimal non-sensitive drive.file scope so backups are saved and merged strictly inside your own Google Drive (“HishabDesk Backups” folder)—HishabDesk cannot read any other files in your Drive, and your Google Drive access token is held strictly in memory for the current session (never persisted in localStorage). Other essential services are limited to secure cloud authentication & database hosting, transient memo reading (only when you scan a purchase memo photo), and direct WhatsApp links opened when tapped. Manual payment TrxIDs are used solely to verify license activation.',
                    'हम आपका व्यावसायिक डेटा कभी नहीं बेचते या साझा करते। जब आप स्वयं “Connect Google Drive” चुनते हैं, केवल तभी सुरक्षित drive.file अनुमति मांगी जाती है जिससे बैकअप केवल आपके Google Drive (“HishabDesk Backups” फ़ोल्डर) में सेव/मर्ज होता है—अन्य किसी फ़ाइल तक पहुंच नहीं होती और एक्सेस टोकन केवल चालू सत्र की मेमोरी में रहता है (localStorage में कभी सेव नहीं होता)। आवश्यक सेवाएं सुरक्षित क्लाउड लॉगिन/डेटाबेस, अस्थायी मेमो रीडिंग (केवल स्कैन के समय), और सीधे WhatsApp लिंक तक सीमित हैं। भुगतान TrxID केवल लाइसेंस सत्यापन हेतु प्रयुक्त होते हैं।',
                    'ہم آپ کا کاروباری ڈیٹا کبھی فروخت یا شیئر نہیں کرتے۔ صرف اس وقت جب آپ خود “Connect Google Drive” دباتے ہیں، محدود اور محفوظ drive.file اجازت مانگی جاتی ہے تاکہ بیک اپ صرف آپ کے Google Drive (“HishabDesk Backups” فولڈر) میں محفوظ/مرج ہو—دیگر کسی فائل تک رسائی نہیں ہوتی اور ایکسیس ٹوکن صرف موجودہ سیشن کی میموری میں رہتا ہے (localStorage میں کبھی محفوظ نہیں ہوتا)۔ ضروری خدمات صرف محفوظ کلاؤڈ لاگ ان/ڈیٹا بیس، عارضی میمو ریڈنگ اور براہ راست WhatsApp لنکس تک محدود ہیں۔ ادائیگی TrxID صرف لائسنس کی تصدیق کے لیے استعمال ہوتے ہیں۔'
                  )}
                </p>
              </section>

              <section className="space-y-1.5">
                <h2 className="text-sm sm:text-base font-bold text-slate-900 dark:text-white">
                  {L('৫. ব্রাউজার লোকাল স্টোরেজ ও অফলাইন ক্যাশ', '5. Device Preferences & Offline Storage', '5. डिवाइस प्राथमिकताएं व ऑफ़लाइन स्टोरेज', '5. ڈیوائس ترجیحات اور آف لائن اسٹوریج')}
                </h2>
                <p>
                  {L(
                    'আপনার পছন্দের ভাষা (বাংলা / English / हिन्दी / اردو RTL), দেশ/মুদ্রা, থিম (লগইন স্ক্রিনসহ সম্পূর্ণ Dark / Light মোড), পণ্যের তালিকা ভিউ মোড (Auto / Sheet / List), গাইড বার সেটিংস, রেফারেল কোড, দৈনিক অটো-ব্যাকআপ রিমাইন্ডার অন/অফ ও সর্বশেষ Drive ব্যাকআপের সময় (কোনো টোকেন ছাড়াই), এবং নেট না থাকলেও অ্যাপ চালুর জন্য নিরাপদ অফলাইন ক্যাশ/স্ন্যাপশট ডিভাইসে সংরক্ষিত থাকে। এতে কোনো বিজ্ঞাপনী ট্র্যাকার নেই।',
                    'Device storage and offline cache are used strictly to remember your language preference (Bangla / English / Hindi / Urdu RTL), country/currency display, full Light/Dark theme (including Login Screen), Inventory view mode (Auto / Sheet / List), inline help-guide visibility, optional referral code, Daily Auto-Backup toggle & last backup date/time (no OAuth tokens), and offline-first session snapshot so the app opens even without internet and auto-syncs when reconnected—with zero third-party advertising trackers.',
                    'डिवाइस स्टोरेज और ऑफ़लाइन कैश का उपयोग केवल भाषा (বাংলা/English/हिन्दी/اردو RTL), देश/मुद्रा, थीम (लॉगिन सहित Light/Dark), इन्वेंट्री व्यू मोड (Auto/Sheet/List), गाइड सेटिंग, दैनिक ऑटो-बैकअप स्विच व अंतिम बैकअप समय (बिना किसी टोकन के), और बिना इंटरनेट ऐप चलाने हेतु ऑफ़लाइन स्नैपशॉट के लिए किया जाता है—कोई विज्ञापन ट्रैकर नहीं।',
                    'ڈیوائس اسٹوریج اور آف لائن کیش صرف آپ کی زبان (বাংলা/English/हिन्दी/اردو RTL)، ملک/کرنسی، تھیم (لاگ ان سمیت Light/Dark)، انوینٹری ویو موڈ (Auto/Sheet/List)، گائیڈ سیٹنگ، روزانہ آٹو بیک اپ سوئچ اور آخری بیک اپ کا وقت (بغیر کسی ٹوکن کے)، اور انٹرنیٹ کے بغیر ایپ کھولنے کے لیے آف لائن اسنیپ شاٹ محفوظ کرنے کے لیے استعمال ہوتا ہے—کوئی اشتہاری ٹریکر نہیں ہے۔'
                  )}
                </p>
              </section>

              <section className="space-y-1.5">
                <h2 className="text-sm sm:text-base font-bold text-slate-900 dark:text-white">
                  {L('৬. ডেটা এক্সপোর্ট, সংরক্ষণ ও মুছে ফেলার অধিকার', '6. Data Control, Export & Deletion Rights', '6. डेटा नियंत्रण, एक्सपोर्ट व हटाने का अधिकार', '6. ڈیٹا کنٹرول، ایکسپورٹ اور حذف کرنے کا حق')}
                </h2>
                <p>
                  {L(
                    `দোকানের মালিক যেকোনো সময় Backup Center থেকে সরাসরি নিজের Google Drive-এ মাস্টার ব্যাকআপ সেভ/মার্জ, লোকাল JSON ডাউনলোড এবং বিভিন্ন ট্যাব থেকে CSV রিপোর্ট এক্সপোর্ট করতে পারেন। Settings থেকেই নিজেই স্থায়ীভাবে অ্যাকাউন্ট ও ক্লাউড ডেটা মুছে ফেলতে পারবেন, অথবা প্রয়োজনে সাপোর্টে কল/WhatsApp করুন: ${SUPPORT_PHONE_RAW}।`,
                    `Store owners can save/merge master backups directly to their own Google Drive, download full JSON backups, export CSV spreadsheets, or permanently delete their own account and store data directly inside Settings. For any extra help, contact Support via call or WhatsApp at ${SUPPORT_PHONE_RAW}.`,
                    `स्टोर मालिक कभी भी Backup Center से अपने Google Drive में मास्टर बैकअप सेव/मर्ज, पूरा JSON डाउनलोड, CSV एक्सपोर्ट या Settings से अपना खाता व डेटा स्थायी रूप से हटा सकते हैं। सहायता के लिए ${SUPPORT_PHONE_RAW} पर कॉल या WhatsApp करें।`,
                    `اسٹور مالکان کسی بھی وقت Backup Center سے اپنے Google Drive میں ماسٹر بیک اپ محفوظ/مرج، مکمل JSON ڈاؤن لوڈ، CSV ایکسپورٹ یا Settings سے اپنا اکاؤنٹ اور ڈیٹا مستقل طور پر حذف کر سکتے ہیں۔ مدد کے لیے ${SUPPORT_PHONE_RAW} پر کال یا WhatsApp کریں۔`
                  )}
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
            <span>© {new Date().getFullYear()} Al Amin Hardware Academy · RaheeliTbd</span>
          </div>
          <div className="flex flex-wrap items-center gap-4">
            <button
              type="button"
              onClick={() => onChangeTab('features')}
              className="hover:text-slate-900 dark:hover:text-white hover:underline"
            >
              {L('সকল ফিচার', 'Features', 'विशेषताएं', 'خصوصیات')}
            </button>
            <button
              type="button"
              onClick={() => onChangeTab('help')}
              className="hover:text-slate-900 dark:hover:text-white hover:underline"
            >
              {L('হেল্প ডেস্ক', 'Help Desk', 'सहायता डेस्क', 'ہیلپ ڈیسک')}
            </button>
            <button
              type="button"
              onClick={() => onChangeTab('terms')}
              className="hover:text-slate-900 dark:hover:text-white hover:underline"
            >
              {L('শর্তাবলী', 'Terms & Conditions', 'नियम व शर्तें', 'شرائط و ضوابط')}
            </button>
            <button
              type="button"
              onClick={() => onChangeTab('privacy')}
              className="hover:text-slate-900 dark:hover:text-white hover:underline"
            >
              {L('প্রাইভেসি পলিসি', 'Privacy Policy', 'गोपनीयता नीति', 'رازداری کی پالیسی')}
            </button>
          </div>
        </div>
      </footer>
    </div>
  );
}
