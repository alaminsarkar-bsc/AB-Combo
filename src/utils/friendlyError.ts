import type { LangCode } from '../types';

const TECHNICAL_TERM_REGEX =
  /firebase|firestore|firebaseapp|firebaseio|googleapis|identitytoolkit|gstatic|gemini|genai|tesseract|oauth|auth\/[a-z-]+|permission-denied|failed-precondition|resource-exhausted|deadline-exceeded|unauthenticated|already-exists|invalid-argument|not-found|unavailable|operationType|authInfo|providerInfo|errInfo|console\.cloud|console\.firebase|GEMINI_API_KEY|Settings\s*>\s*Secrets|firestore\.rules|stack\s*trace|TypeError:|ReferenceError:|SyntaxError:|RangeError:|AbortError:|NetworkError:|Cannot read propert|undefined is not|HTTP\s*[45]\d\d|status\s*code\s*[45]\d\d|requires an index|Missing or insufficient permissions|\[object Object\]|^\s*\{[\s\S]*\}\s*$/i;

function pickLang(lang: LangCode, bn: string, en: string, hi: string, ur: string): string {
  switch (lang) {
    case 'bn':
      return bn;
    case 'hi':
      return hi;
    case 'ur':
      return ur;
    default:
      return en;
  }
}

function unwrapRawMessage(err: unknown): { text: string; code: string } {
  if (!err) return { text: '', code: '' };

  let code = '';
  let text = '';

  if (typeof err === 'string') {
    text = err;
  } else if (typeof err === 'object') {
    const rec = err as { code?: unknown; message?: unknown };
    if (typeof rec.code === 'string') code = rec.code;
    if (typeof rec.message === 'string') text = rec.message;
    else if (err instanceof Error) text = err.message;
  }

  const trimmed = text.trim();
  if (trimmed.startsWith('{') && trimmed.endsWith('}')) {
    try {
      const parsed = JSON.parse(trimmed) as { error?: unknown; message?: unknown; code?: unknown };
      if (typeof parsed.code === 'string' && !code) code = parsed.code;
      if (typeof parsed.error === 'string') text = parsed.error;
      else if (typeof parsed.message === 'string') text = parsed.message;
    } catch {
      // Keep original text for pattern matching only
    }
  }

  return { text, code };
}

/**
 * Converts any runtime/cloud/network error into a clean, user-safe message
 * without ever exposing Firebase, Firestore, Gemini, OAuth, API keys, JSON payloads,
 * or internal stack/collection names in the UI.
 */
export function formatUserError(
  err: unknown,
  lang: LangCode,
  fallback?: string
): string {
  const { text, code } = unwrapRawMessage(err);
  const combined = `${code} ${text}`.toLowerCase();

  // Benign user cancellation — never emit console.error
  if (
    combined.includes('popup-closed-by-user') ||
    combined.includes('cancelled-popup-request')
  ) {
    return pickLang(
      lang,
      'সাইন-ইন বা যাচাই পপআপ বন্ধ করা হয়েছে। কোনো পরিবর্তন করা হয়নি।',
      'The verification window was closed before completing. No changes were made.',
      'सत्यापन विंडो पूरी होने से पहले बंद कर दी गई। कोई बदलाव नहीं किया गया।',
      'تصدیق ونڈو مکمل ہونے سے پہلے بند کر دی گئی۔ کوئی تبدیلی نہیں کی گئی۔'
    );
  }

  // Keep technical detail solely in browser console for diagnostics
  if (err && TECHNICAL_TERM_REGEX.test(`${code} ${text}`)) {
    console.error('[HishabDesk]', err);
  }

  if (
    combined.includes('disallowed_useragent') ||
    combined.includes('operation-not-supported-in-this-environment') ||
    combined.includes('web-storage-unsupported')
  ) {
    return pickLang(
      lang,
      'নিরাপত্তার কারণে এই অ্যাপ ভিউর ভেতরে সরাসরি Google লগইন অনুমোদিত নয়। অনুগ্রহ করে নিচের "Chrome ব্রাউজারে খুলুন" বাটন দিয়ে লগইন করুন।',
      'For security, Google sign-in cannot complete inside this embedded app view. Please tap "Open in Chrome" below to sign in.',
      'सुरक्षा कारणों से इस ऐप व्यू में सीधा Google लॉगिन अनुमत नहीं है। कृपया नीचे "Chrome में खोलें" बटन से लॉगिन करें।',
      'حفاظتی وجوہات کی بنا پر اس ایپ ویو کے اندر براہ راست Google لاگ ان ممکن نہیں۔ براہ کرم نیچے "Chrome میں کھولیں" بٹن استعمال کریں۔'
    );
  }

  if (combined.includes('popup-blocked')) {
    return pickLang(
      lang,
      'ব্রাউজার পপআপ ব্লক করেছে। পপআপ অনুমতি দিয়ে আবার চেষ্টা করুন।',
      'Your browser blocked the popup window. Please allow popups and try again.',
      'ब्राउज़र ने पॉपअप विंडो ब्लॉक कर दी है। पॉपअप अनुमति देकर पुनः प्रयास करें।',
      'براؤزر نے پاپ اپ ونڈو بلاک کر دی ہے۔ پاپ اپ اجازت دے کر دوبارہ کوشش کریں۔'
    );
  }

  if (combined.includes('user-mismatch')) {
    return pickLang(
      lang,
      'অনুগ্রহ করে আপনার বর্তমান লগইন করা অ্যাকাউন্টটিই নির্বাচন করুন।',
      'Please select the same account you are currently signed in with.',
      'कृपया उसी खाते को चुनें जिससे आप अभी लॉगिन हैं।',
      'براہ کرم وہی اکاؤنٹ منتخب کریں جس سے آپ ابھی لاگ ان ہیں۔'
    );
  }

  if (
    combined.includes('network-request-failed') ||
    combined.includes('failed to fetch') ||
    combined.includes('client is offline') ||
    combined.includes('offline') ||
    combined.includes('unavailable') ||
    combined.includes('networkerror') ||
    combined.includes('econnrefused')
  ) {
    return pickLang(
      lang,
      'ইন্টারনেট সংযোগে সমস্যা হচ্ছে। নেটওয়ার্ক চেক করে আবার চেষ্টা করুন।',
      'Connection problem detected. Please check your internet and try again.',
      'इंटरनेट कनेक्शन में समस्या है। नेटवर्क जांचकर पुनः प्रयास करें।',
      'انٹرنیٹ کنکشن میں مسئلہ ہے۔ نیٹ ورک چیک کر کے دوبارہ کوشش کریں۔'
    );
  }

  if (combined.includes('unauthorized-domain')) {
    const host =
      typeof window !== 'undefined' && window.location?.hostname
        ? window.location.hostname
        : 'localhost';
    return pickLang(
      lang,
      `এই ডোমেইনটি (${host}) লগইনের জন্য এখনো অনুমোদিত নয়। অনুগ্রহ করে Authentication → Settings → Authorized domains-এ "${host}" যোগ করুন।`,
      `This domain (${host}) is not authorized for sign-in yet. Please add "${host}" under Authentication → Settings → Authorized domains.`,
      `यह डोमेन (${host}) लॉगिन के लिए अभी अधिकृत नहीं है। कृपया Authentication → Settings → Authorized domains में "${host}" जोड़ें।`,
      `یہ ڈومین (${host}) لاگ ان کے لیے ابھی مجاز نہیں ہے۔ براہ کرم Authentication → Settings → Authorized domains میں "${host}" شامل کریں۔`
    );
  }

  if (
    combined.includes('permission-denied') ||
    combined.includes('missing or insufficient permissions') ||
    combined.includes('unauthorized') ||
    combined.includes('forbidden')
  ) {
    return pickLang(
      lang,
      'এই কাজটি করার অনুমতি পাওয়া যায়নি। দয়া করে লগইন বা অ্যাকাউন্টের স্ট্যাটাস চেক করে আবার চেষ্টা করুন।',
      'You do not have permission for this action right now. Please sign in again or contact your shop admin.',
      'इस कार्य के लिए अनुमति नहीं मिली। कृपया फिर से लॉगिन करें या एडमिन से संपर्क करें।',
      'اس عمل کی اجازت نہیں ملی۔ براہ کرم دوبارہ لاگ ان کریں یا ایڈمن سے رابطہ کریں۔'
    );
  }

  if (
    combined.includes('requires-recent-login') ||
    combined.includes('unauthenticated') ||
    combined.includes('session expired') ||
    combined.includes('token-expired') ||
    combined.includes('user-token-expired')
  ) {
    return pickLang(
      lang,
      'নিরাপত্তার জন্য আপনার সেশন মেয়াদোত্তীর্ণ হয়েছে। অনুগ্রহ করে আবার সাইন-ইন করুন।',
      'Your session has expired for security. Please sign in again.',
      'सुरक्षा के लिए आपका सत्र समाप्त हो गया है। कृपया पुनः साइन-इन करें।',
      'حفاظت کے لیے آپ کا سیشن ختم ہو گیا ہے۔ براہ کرم دوبارہ سائن ان کریں۔'
    );
  }

  if (
    combined.includes('quota-exceeded') ||
    combined.includes('resource-exhausted') ||
    combined.includes('too-many-requests') ||
    combined.includes('rate limit')
  ) {
    return pickLang(
      lang,
      'সার্ভার এখন সাময়িকভাবে ব্যস্ত আছে। কিছুক্ষণ পর আবার চেষ্টা করুন।',
      'The service is temporarily busy. Please wait a moment and try again.',
      'सेवा अभी अस्थायी रूप से व्यस्त है। थोड़ी देर बाद पुनः प्रयास करें।',
      'سروس اس وقت عارضی طور پر مصروف ہے۔ تھوڑی دیر بعد دوبارہ کوشش کریں۔'
    );
  }

  if (combined.includes('access_denied') || combined.includes('verification')) {
    return pickLang(
      lang,
      'এই মুহূর্তে ক্লাউড ড্রাইভ সংযোগের অনুমতি মেলেনি। অনুগ্রহ করে নিচের ব্যাকআপ ডাউনলোড অপশনটি ব্যবহার করুন।',
      'Cloud drive access could not be approved for this account right now. Please use the Backup Download option below.',
      'इस खाते के लिए क्लाउड ड्राइव अनुमति अभी उपलब्ध नहीं है। कृपया नीचे बैकअप डाउनलोड विकल्प उपयोग करें।',
      'اس اکاؤنٹ کے لیے کلاؤڈ ڈرائیو کی اجازت فی الحال دستیاب نہیں ہے۔ براہ کرم نیچے بیک اپ ڈاؤن لوڈ آپشن استعمال کریں۔'
    );
  }

  if (combined.includes('email-already-in-use') || combined.includes('already-exists')) {
    return pickLang(
      lang,
      'এই তথ্যটি আগে থেকেই সংরক্ষিত আছে।',
      'This record or account already exists.',
      'यह रिकॉर्ड या खाता पहले से मौजूद है।',
      'یہ ریکارڈ یا اکاؤنٹ پہلے سے موجود ہے۔'
    );
  }

  if (
    combined.includes('not-found') ||
    combined.includes('user-not-found')
  ) {
    return pickLang(
      lang,
      'প্রয়োজনীয় তথ্য খুঁজে পাওয়া যায়নি। পেজটি রিফ্রেশ করে আবার চেষ্টা করুন।',
      'The requested record could not be found. Please refresh and try again.',
      'अनुरोधित जानकारी नहीं मिली। कृपया रीफ्रेश करके पुनः प्रयास करें।',
      'مطلوبہ معلومات نہیں ملی۔ براہ کرم ریفریش کر کے دوبارہ کوشش کریں۔'
    );
  }

  if (
    combined.includes('timeout') ||
    combined.includes('deadline-exceeded')
  ) {
    return pickLang(
      lang,
      'অনুরোধটি সম্পন্ন হতে বেশি সময় লাগছে। দয়া করে আবার চেষ্টা করুন।',
      'The request timed out. Please try again.',
      'अनुरोध में बहुत समय लगा। कृपया पुनः प्रयास करें।',
      'درخواست میں زیادہ وقت لگا۔ براہ کرم دوبارہ کوشش کریں۔'
    );
  }

  if (
    combined.includes('notallowederror') ||
    combined.includes('permission denied') && combined.includes('camera')
  ) {
    return pickLang(
      lang,
      'ক্যামেরা ব্যবহারের অনুমতি পাওয়া যায়নি। ব্রাউজার সেটিংস থেকে ক্যামেরা Allow করুন।',
      'Camera permission was denied. Please allow camera access in your browser settings.',
      'कैमरा अनुमति नहीं मिली। ब्राउज़र सेटिंग्स में कैमरा चालू करें।',
      'کیمرے کی اجازت نہیں ملی۔ براؤزر سیٹنگز میں کیمرہ آن کریں۔'
    );
  }

  // Allow clean, short, human-readable app validation messages (no tech leaks)
  const clean = text.replace(/\s+/g, ' ').trim();
  if (
    clean.length > 0 &&
    clean.length <= 180 &&
    !TECHNICAL_TERM_REGEX.test(clean) &&
    !TECHNICAL_TERM_REGEX.test(code) &&
    !clean.includes('http://') &&
    !clean.includes('https://')
  ) {
    return clean;
  }

  if (fallback) return fallback;

  return pickLang(
    lang,
    'দুঃখিত, কাজটি এই মুহূর্তে সম্পন্ন করা যায়নি। দয়া করে কিছুক্ষণ পর আবার চেষ্টা করুন।',
    'Sorry, something went wrong. Please try again in a moment.',
    'क्षमा करें, अभी कुछ समस्या आई। कृपया थोड़ी देर बाद पुनः प्रयास करें।',
    'معذرت، اس وقت یہ عمل مکمل نہیں ہو سکا۔ براہ کرم تھوڑی دیر بعد دوبارہ کوشش کریں۔'
  );
}
