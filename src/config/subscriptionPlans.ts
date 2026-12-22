import type { BillingCycle, LangCode, PaidShopPlan, ShopPlan } from '../types';

export interface SubscriptionPlanDef {
  id: PaidShopPlan;
  monthlyBdt: number;
  yearlyBdt: number;
  maxStaff: number | null; // null = unlimited
  multiBranch: boolean;
  recommended?: boolean;
  name: Record<LangCode, string>;
  tagline: Record<LangCode, string>;
  badge?: Record<LangCode, string>;
  features: Record<LangCode, string[]>;
}

export const SUBSCRIPTION_PLANS: SubscriptionPlanDef[] = [
  {
    id: 'starter',
    monthlyBdt: 199,
    yearlyBdt: 1990,
    maxStaff: 1,
    multiBranch: false,
    name: {
      bn: 'স্টার্টার (Starter)',
      en: 'Starter',
      hi: 'स्टार्टर (Starter)',
      ur: 'اسٹارٹر (Starter)',
    },
    tagline: {
      bn: 'ছোট ও একক দোকানের জন্য',
      en: 'For small single-counter shops',
      hi: 'छोटी और एकल दुकान के लिए',
      ur: 'چھوٹی اور سنگل کاؤنٹر دکان کے لیے',
    },
    features: {
      bn: [
        '১ জন ইউজার (মালিক)',
        'POS মেমো ও থার্মাল/A4 প্রিন্ট',
        'স্টক, বাকি খাতা ও দৈনিক হিসাব',
        'ডিজিটাল QR মেমো ভেরিফিকেশন',
      ],
      en: [
        '1 user (Shop Owner)',
        'POS memos & Thermal/A4 print',
        'Stock, due khata & daily cash',
        'Digital QR memo verification',
      ],
      hi: [
        '1 उपयोगकर्ता (दुकान मालिक)',
        'POS मेमो व थर्मल/A4 प्रिंट',
        'स्टॉक, उधार खाता व दैनिक नकद',
        'डिजिटल QR मेमो सत्यापन',
      ],
      ur: [
        '1 صارف (دکان مالک)',
        'POS میمو اور تھرمل/A4 پرنٹ',
        'اسٹاک، ادھار کھاتہ اور یومیہ حساب',
        'ڈیجیٹل QR میمو تصدیق',
      ],
    },
  },
  {
    id: 'yearly_pro',
    monthlyBdt: 300,
    yearlyBdt: 3000,
    maxStaff: 10,
    multiBranch: false,
    recommended: true,
    name: {
      bn: 'প্রো / স্ট্যান্ডার্ড (Pro)',
      en: 'Pro / Standard',
      hi: 'प्रो / स्टैंडर्ड (Pro)',
      ur: 'پرو / اسٹینڈرڈ (Pro)',
    },
    tagline: {
      bn: 'মাঝারি ও পাইকারি দোকানের জন্য সেরা',
      en: 'Best for growing & wholesale shops',
      hi: 'बढ़ती व थोक दुकानों के लिए सर्वश्रेष्ठ',
      ur: 'بڑھتی اور ہول سیل دکانوں کے لیے بہترین',
    },
    badge: {
      bn: 'জনপ্রিয়',
      en: 'Popular',
      hi: 'लोकप्रिय',
      ur: 'مقبول',
    },
    features: {
      bn: [
        'সর্বোচ্চ ১০ জন স্টাফ ও পারমিশন',
        'হোলসেল, কুরিয়ার ও RMA ওয়ারেন্টি',
        'মেমোর ছবি স্ক্যান ও অটো স্টক ইন',
        'ক্লাউড ব্যাকআপ ও লাভ-ক্ষতি রিপোর্ট',
      ],
      en: [
        'Up to 10 staff & role permissions',
        'Wholesale, courier & RMA warranty',
        'Memo photo scan & auto stock-in',
        'Cloud backup & profit reports',
      ],
      hi: [
        '10 तक स्टाफ व भूमिका अनुमतियां',
        'थोक, कूरियर व RMA वारंटी',
        'मेमो फोटो स्कैन व ऑटो स्टॉक-इन',
        'क्लाउड बैकअप व लाभ रिपोर्ट',
      ],
      ur: [
        '10 تک اسٹاف اور اجازت نامے',
        'ہول سیل، کوریئر اور RMA وارنٹی',
        'میمو تصویر اسکین اور آٹو اسٹاک ان',
        'کلاؤڈ بیک اپ اور منافع رپورٹس',
      ],
    },
  },
  {
    id: 'business_pro',
    monthlyBdt: 600,
    yearlyBdt: 6000,
    maxStaff: null,
    multiBranch: true,
    name: {
      bn: 'বিজনেস / মাল্টি-ব্রাঞ্চ',
      en: 'Business / Multi-Branch',
      hi: 'बिज़नेस / मल्टी-ब्रांच',
      ur: 'بزنس / ملٹی برانچ',
    },
    tagline: {
      bn: 'একাধিক শোরুম ও গোডাউন ব্যবসার জন্য',
      en: 'For multi-branch & warehouse businesses',
      hi: 'कई शोरूम व गोदाम व्यवसाय के लिए',
      ur: 'متعدد شورومز اور گودام کاروبار کے لیے',
    },
    features: {
      bn: [
        'আনলিমিটেড স্টাফ ও অডিট লগ',
        'মাল্টি-ব্রাঞ্চ / গোডাউন স্টক ট্রান্সফার',
        'ইমপোর্ট কস্টিং ও ব্যাচ/সিরিয়াল ট্র্যাকিং',
        'প্রায়োরিটি WhatsApp ও ফোন সাপোর্ট',
      ],
      en: [
        'Unlimited staff & audit logs',
        'Multi-branch & godown transfers',
        'Import costing & batch/serial tracking',
        'Priority WhatsApp & phone support',
      ],
      hi: [
        'असीमित स्टाफ व ऑडिट लॉग',
        'मल्टी-ब्रांच व गोदाम ट्रांसफर',
        'इम्पोर्ट कॉस्टिंग व बैच/सीरियल ट्रैकिंग',
        'प्राथमिकता WhatsApp व फ़ोन सहायता',
      ],
      ur: [
        'لامحدود اسٹاف اور آڈٹ لاگ',
        'ملٹی برانچ اور گودام ٹرانسفر',
        'امپورٹ کاسٹنگ اور بیچ/سیریل ٹریکنگ',
        'ترجیحی WhatsApp اور فون سپورٹ',
      ],
    },
  },
];

export const FREE_TRIAL_DAYS = 15;

export function isPaidPlan(plan?: string | null): plan is PaidShopPlan {
  return plan === 'starter' || plan === 'yearly_pro' || plan === 'business_pro';
}

export function getPlanDef(plan?: ShopPlan | string | null): SubscriptionPlanDef {
  if (plan === 'starter') return SUBSCRIPTION_PLANS[0];
  if (plan === 'business_pro') return SUBSCRIPTION_PLANS[2];
  return SUBSCRIPTION_PLANS[1];
}

export function getPlanPrice(plan: PaidShopPlan | 'trial', cycle: BillingCycle = 'yearly'): number {
  if (plan === 'trial') return 0;
  const def = getPlanDef(plan);
  return cycle === 'monthly' ? def.monthlyBdt : def.yearlyBdt;
}

export function getCycleDays(cycle: BillingCycle): number {
  return cycle === 'monthly' ? 30 : 365;
}

export function getPlanShortLabel(plan: ShopPlan | string | null | undefined, lang: LangCode): string {
  if (plan === 'owner_lifetime') {
    return lang === 'bn' ? 'লাইফটাইম' : lang === 'hi' ? 'लाइफ़टाइम' : lang === 'ur' ? 'لائف ٹائم' : 'Lifetime';
  }
  if (plan === 'trial') {
    return lang === 'bn' ? '১৫ দিনের ট্রায়াল' : lang === 'hi' ? '15 दिन ट्रायल' : lang === 'ur' ? '15 دن ٹرائل' : '15d Trial';
  }
  if (plan === 'starter') return 'Starter';
  if (plan === 'business_pro') return 'Business';
  return 'Pro';
}

export function getCycleLabel(cycle: BillingCycle | string | null | undefined, lang: LangCode): string {
  if (cycle === 'monthly') {
    return lang === 'bn' ? 'মাসিক' : lang === 'hi' ? 'मासिक' : lang === 'ur' ? 'ماہانہ' : 'Monthly';
  }
  return lang === 'bn' ? 'বার্ষিক' : lang === 'hi' ? 'वार्षिक' : lang === 'ur' ? 'سالانہ' : 'Yearly';
}
