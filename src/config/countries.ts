import type { CountryCode, ImportOriginCode, LangCode } from '../types';

export interface CountryPreset {
  code: CountryCode;
  flag: string;
  nameEn: string;
  nameBn: string;
  nameHi: string;
  nameUr: string;
  defaultLang: LangCode;
  currencyCode: string;
  currencySymbol: string;
  currencyWord: string;
  phoneDialCode: string;
  phonePlaceholder: string;
  taxLabel: string;
  defaultImportCountry: ImportOriginCode;
  numberLocale: string;
  regions: string[];
  couriers: string[];
  digitalPaymentLabel: string;
  paymentPlaceholder: string;
  popularMethods: string[];
}

export interface ImportOriginPreset {
  code: ImportOriginCode;
  flag: string;
  nameEn: string;
  nameBn: string;
  nameHi: string;
  nameUr: string;
  currencyCode: string;
  currencySymbol: string;
  sampleCities: string[];
}

export const COUNTRY_PRESETS: CountryPreset[] = [
  {
    code: 'BD',
    flag: 'BD',
    nameEn: 'Bangladesh',
    nameBn: 'বাংলাদেশ',
    nameHi: 'बांग्लादेश',
    nameUr: 'بنگلہ دیش',
    defaultLang: 'bn',
    currencyCode: 'BDT',
    currencySymbol: '৳',
    currencyWord: 'Taka',
    phoneDialCode: '880',
    phonePlaceholder: '017XXXXXXXX',
    taxLabel: 'VAT',
    defaultImportCountry: 'CN',
    numberLocale: 'en-IN',
    regions: [
      'Dhaka', 'Chattogram', 'Bogura', 'Sylhet', 'Rajshahi', 'Khulna', 'Cumilla',
      'Rangpur', 'Mymensingh', 'Barishal', 'Gazipur', 'Narayanganj', 'Tangail',
      'Jashore', 'Dinajpur', 'Noakhali', 'Feni', 'Brahmanbaria', 'Narsingdi',
      'Sirajganj', 'Pabna', 'Kushtia', 'Faridpur', "Cox's Bazar", 'Chandpur',
      'Jamalpur', 'Kishoreganj', 'Naogaon', 'Natore', 'Satkhira', 'Patuakhali',
      'Bhola', 'Habiganj', 'Moulvibazar', 'Sunamganj', 'Savar', 'Munshiganj',
      'Manikganj', 'Gopalganj', 'Madaripur', 'Shariatpur', 'Rajbari', 'Jhenaidah',
      'Magura', 'Narail', 'Chuadanga', 'Meherpur', 'Bagerhat', 'Pirojpur',
      'Jhalokathi', 'Barguna', 'Netrokona', 'Sherpur', 'Joypurhat', 'Chapainawabganj',
      'Kurigram', 'Gaibandha', 'Lalmonirhat', 'Nilphamari', 'Panchagarh', 'Thakurgaon',
      'Lakshmipur', 'Rangamati', 'Bandarban', 'Khagrachari',
    ],
    couriers: [
      'Sundarban Courier', 'SA Paribahan', 'Steadfast Courier', 'RedX Logistics',
      'Pathao Parcel', 'Janani Express', 'Korotoa Courier', 'A.R. Enterprise',
      'Direct Bus / Transport', 'Shop Pickup',
    ],
    digitalPaymentLabel: 'bKash / Nagad / Bank',
    paymentPlaceholder: 'bKash/Nagad: 017XXXXXXXX (Send Money)',
    popularMethods: ['Cash', 'bKash', 'Nagad', 'Rocket', 'Bank Transfer', 'Card', 'Due / Credit'],
  },
  {
    code: 'IN',
    flag: 'IN',
    nameEn: 'India',
    nameBn: 'ভারত (India)',
    nameHi: 'भारत (India)',
    nameUr: 'بھارت (India)',
    defaultLang: 'hi',
    currencyCode: 'INR',
    currencySymbol: '₹',
    currencyWord: 'Rupees',
    phoneDialCode: '91',
    phonePlaceholder: '98XXXXXXXX',
    taxLabel: 'GST',
    defaultImportCountry: 'CN',
    numberLocale: 'en-IN',
    regions: [
      'Delhi NCR', 'Mumbai', 'Kolkata', 'Bengaluru', 'Hyderabad', 'Chennai',
      'Ahmedabad', 'Pune', 'Jaipur', 'Lucknow', 'Patna', 'Indore', 'Bhopal',
      'Surat', 'Kanpur', 'Nagpur', 'Guwahati', 'Chandigarh', 'Kochi', 'Coimbatore',
      'Ranchi', 'Bhubaneswar', 'Noida', 'Gurugram', 'Siliguri', 'Agra', 'Varanasi',
      'Amritsar', 'Ludhiana', 'Vadodara', 'Rajkot', 'Madurai', 'Visakhapatnam',
    ],
    couriers: [
      'DTDC Courier', 'Delhivery', 'Blue Dart', 'Professional Couriers',
      'Trackon', 'XpressBees', 'India Post', 'VRL Logistics', 'TCI Freight',
      'Transport / Bus', 'Shop Pickup',
    ],
    digitalPaymentLabel: 'UPI / PhonePe / Bank',
    paymentPlaceholder: 'UPI ID: shopname@upi / 98XXXXXXXX',
    popularMethods: ['Cash', 'UPI', 'Paytm / PhonePe', 'Bank Transfer', 'Card', 'Due / Credit'],
  },
  {
    code: 'PK',
    flag: 'PK',
    nameEn: 'Pakistan',
    nameBn: 'পাকিস্তান (Pakistan)',
    nameHi: 'पाकिस्तान (Pakistan)',
    nameUr: 'پاکستان (Pakistan)',
    defaultLang: 'ur',
    currencyCode: 'PKR',
    currencySymbol: 'Rs ',
    currencyWord: 'Rupees',
    phoneDialCode: '92',
    phonePlaceholder: '0300XXXXXXX',
    taxLabel: 'GST',
    defaultImportCountry: 'CN',
    numberLocale: 'en-IN',
    regions: [
      'Karachi', 'Lahore', 'Islamabad', 'Rawalpindi', 'Faisalabad', 'Multan',
      'Peshawar', 'Quetta', 'Sialkot', 'Gujranwala', 'Hyderabad', 'Abbottabad',
      'Bahawalpur', 'Sargodha', 'Sukkur', 'Larkana', 'Mardan', 'Swat',
      'Mirpur', 'Muzaffarabad', 'Sahiwal', 'Okara', 'Jhelum', 'Gujrat',
    ],
    couriers: [
      'TCS Courier', 'Leopards Courier', 'M&P Express', 'PostEx',
      'Trax Logistics', 'Call Courier', 'Daewoo FastEx', 'Pakistan Post',
      'Bus / Cargo Adda', 'Shop Pickup',
    ],
    digitalPaymentLabel: 'JazzCash / Easypaisa / Bank',
    paymentPlaceholder: 'JazzCash / Easypaisa: 0300XXXXXXX',
    popularMethods: ['Cash', 'JazzCash', 'Easypaisa', 'Bank Transfer', 'Card', 'Due / Credit'],
  },
  {
    code: 'OTHER',
    flag: 'GL',
    nameEn: 'International / Other',
    nameBn: 'আন্তর্জাতিক / অন্যান্য',
    nameHi: 'अंतर्राष्ट्रीय / अन्य',
    nameUr: 'بین الاقوامی / دیگر',
    defaultLang: 'en',
    currencyCode: 'USD',
    currencySymbol: '$',
    currencyWord: 'Dollars',
    phoneDialCode: '',
    phonePlaceholder: '+1XXXXXXXXXX',
    taxLabel: 'Tax',
    defaultImportCountry: 'CN',
    numberLocale: 'en-US',
    regions: ['Capital / Central', 'North', 'South', 'East', 'West', 'Other'],
    couriers: [
      'DHL Express', 'FedEx', 'UPS', 'Aramex', 'Local Courier',
      'Cargo / Transport', 'Shop Pickup',
    ],
    digitalPaymentLabel: 'Bank / Digital Wallet',
    paymentPlaceholder: 'Bank IBAN / Wallet ID / PayPal',
    popularMethods: ['Cash', 'Bank Transfer', 'Card', 'Due / Credit'],
  },
];

export const IMPORT_ORIGINS: ImportOriginPreset[] = [
  {
    code: 'CN',
    flag: 'CN',
    nameEn: 'China',
    nameBn: 'চায়না (China)',
    nameHi: 'चीन (China)',
    nameUr: 'چین (China)',
    currencyCode: 'CNY',
    currencySymbol: '¥',
    sampleCities: ['Shenzhen', 'Guangzhou', 'Yiwu', 'Dongguan', 'Hong Kong'],
  },
  {
    code: 'IN',
    flag: 'IN',
    nameEn: 'India',
    nameBn: 'ভারত (India)',
    nameHi: 'भारत (India)',
    nameUr: 'بھارت (India)',
    currencyCode: 'INR',
    currencySymbol: '₹',
    sampleCities: ['Delhi (Gaffar/Nehru Place)', 'Mumbai', 'Kolkata', 'Chennai', 'Ahmedabad'],
  },
  {
    code: 'BD',
    flag: 'BD',
    nameEn: 'Bangladesh',
    nameBn: 'বাংলাদেশ',
    nameHi: 'बांग्लादेश',
    nameUr: 'بنگلہ دیش',
    currencyCode: 'BDT',
    currencySymbol: '৳',
    sampleCities: ['Dhaka (Gulistan/Motaleb)', 'Chattogram', 'Bogura', 'Sylhet'],
  },
  {
    code: 'PK',
    flag: 'PK',
    nameEn: 'Pakistan',
    nameBn: 'পাকিস্তান',
    nameHi: 'पाकिस्तान',
    nameUr: 'پاکستان',
    currencyCode: 'PKR',
    currencySymbol: 'Rs ',
    sampleCities: ['Karachi (Saddar)', 'Lahore (Hall Road)', 'Islamabad', 'Faisalabad'],
  },
  {
    code: 'AE',
    flag: 'AE',
    nameEn: 'Dubai / UAE',
    nameBn: 'দুবাই / UAE',
    nameHi: 'दुबई / UAE',
    nameUr: 'دبئی / UAE',
    currencyCode: 'AED',
    currencySymbol: 'AED ',
    sampleCities: ['Dubai (Deira/Naif)', 'Sharjah', 'Abu Dhabi'],
  },
  {
    code: 'TH',
    flag: 'TH',
    nameEn: 'Thailand',
    nameBn: 'থাইল্যান্ড',
    nameHi: 'थाईलैंड',
    nameUr: 'تھائی لینڈ',
    currencyCode: 'THB',
    currencySymbol: '฿',
    sampleCities: ['Bangkok (Pratunam/MBK)', 'Hat Yai'],
  },
  {
    code: 'LOCAL',
    flag: 'LC',
    nameEn: 'Local / Domestic Wholesale',
    nameBn: 'লোকাল / দেশীয় পাইকারি',
    nameHi: 'स्थानीय / घरेलू थोक',
    nameUr: 'مقامی / ملکی ہول سیل',
    currencyCode: 'LOCAL',
    currencySymbol: '',
    sampleCities: ['Local Hub', 'Main Wholesale Market'],
  },
  {
    code: 'OTHER',
    flag: 'GL',
    nameEn: 'Other / Global',
    nameBn: 'অন্যান্য দেশ',
    nameHi: 'अन्य देश',
    nameUr: 'دیگر ممالک',
    currencyCode: 'USD',
    currencySymbol: '$',
    sampleCities: ['Singapore', 'Malaysia', 'Vietnam', 'Turkey', 'USA'],
  },
];

// Approximate baseline rates for quick setup (users should always enter their actual market FX rate)
const FX_TO_USD: Record<string, number> = {
  USD: 1,
  CNY: 7.25,
  RMB: 7.25,
  BDT: 120,
  INR: 85,
  PKR: 278,
  AED: 3.67,
  THB: 34.5,
};

export function getCountryPreset(code?: CountryCode | string): CountryPreset {
  return COUNTRY_PRESETS.find((c) => c.code === code) || COUNTRY_PRESETS[0];
}

export function getImportOrigin(code?: ImportOriginCode | string): ImportOriginPreset {
  return IMPORT_ORIGINS.find((o) => o.code === code) || IMPORT_ORIGINS[0];
}

export function getDefaultExchangeRate(originCurrency: string, storeCurrency: string): number {
  const from = originCurrency.toUpperCase();
  const to = storeCurrency.toUpperCase();
  if (from === 'LOCAL' || from === to) return 1;
  const fromPerUsd = FX_TO_USD[from];
  const toPerUsd = FX_TO_USD[to];
  if (!fromPerUsd || !toPerUsd) return 1;
  return Number((toPerUsd / fromPerUsd).toFixed(2));
}

export function getOriginLabel(origin: ImportOriginPreset, lang: LangCode): string {
  if (lang === 'bn') return origin.nameBn;
  if (lang === 'hi') return origin.nameHi;
  if (lang === 'ur') return origin.nameUr;
  return origin.nameEn;
}

export function getCountryLabel(country: CountryPreset, lang: LangCode): string {
  if (lang === 'bn') return country.nameBn;
  if (lang === 'hi') return country.nameHi;
  if (lang === 'ur') return country.nameUr;
  return country.nameEn;
}
