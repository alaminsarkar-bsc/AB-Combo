import type { NavTab } from '../pages/DashboardPage';
import type { LangCode } from '../types';
import type { ManualButtonRow, TabManualEntry, WorkflowOutcomeRow } from './userManual';

interface TranslatedButton {
  button: string;
  howTo: string;
  benefit: string;
}

interface TranslatedTabManual {
  title: string;
  oneLine: string;
  purpose: string;
  howToAdd: string;
  howToDelete: string;
  benefit: string;
  buttons: Record<string, TranslatedButton>;
}

interface TranslatedWorkflow {
  action: string;
  immediate: string;
  futureBenefit: string;
}

export const WORKFLOW_TRANSLATIONS: Record<'hi' | 'ur', Record<string, TranslatedWorkflow>> = {
  hi: {
    'Adding a Dealer / Customer': {
      action: 'डीलर / ग्राहक जोड़ने पर',
      immediate: 'नाम, मोबाइल, ज़िला और क्रेडिट लिमिट के साथ उनका व्यक्तिगत उधार खाता बनता है।',
      futureBenefit: 'हर बिल ऑटो जुड़ता है, ओवरड्यू पर डैशबोर्ड अलर्ट मिलता है और 1-क्लिक WhatsApp रिमाइंडर जाता है।',
    },
    'Adding a Product or Scanning Barcode': {
      action: 'उत्पाद जोड़ने या बारकोड स्कैन पर',
      immediate: 'मौजूदा बारकोड पर क्विक स्टॉक-इन खुलता है; नया बारकोड होने पर नाम व कीमत के साथ फॉर्म खुलता है।',
      futureBenefit: 'तेज़ POS बिलिंग, कम स्टॉक अलर्ट और सटीक प्रति-यूनिट मुनाफ़ा हिसाब।',
    },
    'Scanning Purchase Memo Photo (Camera)': {
      action: 'खरीद मेमो की फ़ोटो स्कैन करने पर',
      immediate: 'कैमरे से ली गई रसीद से उत्पाद, मात्रा और खरीद दर स्वतः पढ़कर समीक्षा के लिए सूची में आ जाते हैं।',
      futureBenefit: 'बिना टाइपिंग के पूरा स्टॉक और खरीद बिल सेकंडों में सीरियल बाय सीरियल अपडेट होता है।',
    },
    'Importing / Exporting CSV': {
      action: 'CSV फ़ाइल इम्पोर्ट / एक्सपोर्ट पर',
      immediate: 'Excel/Google Sheet से सैकड़ों उत्पाद, डीलर, सप्लायर व बिल एक साथ अपलोड या डाउनलोड होते हैं।',
      futureBenefit: 'घंटों का काम मिनटों में पूरा और पुराने रजिस्टर का डेटा आसानी से ट्रांसफर।',
    },
    'Recording Supplier & Purchase Bill': {
      action: 'सप्लायर और खरीद बिल दर्ज करने पर',
      immediate: 'स्टॉक बढ़ता है, औसत लागत अपडेट होती है और सप्लायर देनदारी जुड़ती है।',
      futureBenefit: 'सटीक खरीद इतिहास और खराब माल रिटर्न पर आसान खाता समायोजन।',
    },
    'Receiving a Cargo / Import Lot': {
      action: 'मल्टी-ऑरिजिन इम्पोर्ट लॉट रिसीव करने पर',
      immediate: 'चीन, भारत, पाकिस्तान, UAE या लोकल मुद्रा की दर, भाड़ा व कस्टम प्रति पीस स्वतः विभाजित होते हैं।',
      futureBenefit: 'हर आइटम की असली लैंडेड लागत पता रहती है और डैमेज स्टॉक अलग रहता है।',
    },
    'Creating a Sales Memo (POS)': {
      action: 'बिक्री मेमो (POS) बनाने पर',
      immediate: 'स्टॉक घटता है, डीलर बकाया अपडेट होता है और चयनित वॉलेट में राशि जुड़ती है।',
      futureBenefit: 'A4/80mm रसीद, कूरियर COD ट्रैकिंग, WhatsApp बिल और दैनिक सही लाभ।',
    },
    'Logging a Warranty / RMA Claim': {
      action: 'वारंटी / RMA क्लेम दर्ज करने पर',
      immediate: 'सील व स्थिति जांच के साथ टिकट नंबर बनता है।',
      futureBenefit: 'फर्जी क्लेम रुकते हैं और खराब बैच या ब्रांड तुरंत पहचान में आते हैं।',
    },
    'Doing Daily Cash Closing (Z-Report)': {
      action: 'दैनिक कैश क्लोजिंग (Z-रिपोर्ट) करने पर',
      immediate: 'ओपनिंग कैश + बिक्री − खर्च की तुलना ड्रॉअर की गिनी हुई नकदी से होती है।',
      futureBenefit: 'कैश का अंतर तुरंत पकड़ में आता है और मासिक शुद्ध लाभ सटीक रहता है।',
    },
  },
  ur: {
    'Adding a Dealer / Customer': {
      action: 'ڈیلر / کسٹمر شامل کرنے پر',
      immediate: 'نام، موبائل، ضلع اور کریڈٹ لمٹ کے ساتھ ان کا ذاتی ادھار کھاتہ بن جاتا ہے۔',
      futureBenefit: 'ہر بل خودکار جڑتا ہے، واجب الادا تاریخ پر الرٹ اور 1-کلک WhatsApp ریمائنڈر ملتا ہے۔',
    },
    'Adding a Product or Scanning Barcode': {
      action: 'پروڈکٹ شامل کرنے یا بارکوڈ اسکین پر',
      immediate: 'موجودہ بارکوڈ پر فوری اسٹاک ان کھلتا ہے؛ نئے بارکوڈ پر نام اور قیمت کا فارم کھلتا ہے۔',
      futureBenefit: 'تیز POS بلنگ، کم اسٹاک الرٹس اور درست فی یونٹ منافع حساب۔',
    },
    'Scanning Purchase Memo Photo (Camera)': {
      action: 'خریداری میمو کی تصویر اسکین کرنے پر',
      immediate: 'کیمرے سے لی گئی رسید سے پروڈکٹس، تعداد اور ریٹ خودکار پڑھ کر جائزے کی فہرست میں آ جاتے ہیں۔',
      futureBenefit: 'بغیر ٹائپنگ کے پورا اسٹاک اور خریداری بل چند سیکنڈ میں ترتیب سے شامل ہو جاتے ہیں۔',
    },
    'Importing / Exporting CSV': {
      action: 'CSV فائل امپورٹ / ایکسپورٹ پر',
      immediate: 'Excel یا Google Sheet سے سینکڑوں ریکارڈز ایک ساتھ اپ لوڈ یا ڈاؤن لوڈ ہوتے ہیں۔',
      futureBenefit: 'گھنٹوں کا کام منٹوں میں مکمل اور پرانے رجسٹر کا ڈیٹا آسانی سے منتقل۔',
    },
    'Recording Supplier & Purchase Bill': {
      action: 'سپلائر اور خریداری بل درج کرنے پر',
      immediate: 'اسٹاک بڑھتا ہے، اوسط لاگت اپ ڈیٹ ہوتی ہے اور سپلائر ادائیگی شامل ہوتی ہے۔',
      futureBenefit: 'درست خریداری تاریخ اور خراب مال واپسی پر صاف حساب ایڈجسٹمنٹ۔',
    },
    'Receiving a Cargo / Import Lot': {
      action: 'ملٹی اوریجن امپورٹ لاٹ ریسیو کرنے پر',
      immediate: 'چین، بھارت، پاکستان، UAE یا لوکل کرنسی ریٹ، کرایہ اور کسٹمز خودکار فی پیس تقسیم ہوتے ہیں۔',
      futureBenefit: 'ہر پروڈکٹ کی اصل لینڈڈ لاگت معلوم رہتی ہے اور ڈیمج اسٹاک الگ رہتا ہے۔',
    },
    'Creating a Sales Memo (POS)': {
      action: 'سیلز میمو (POS) بنانے پر',
      immediate: 'اسٹاک کم ہوتا ہے، ڈیلر کھاتہ اپ ڈیٹ ہوتا ہے اور منتخب والٹ میں رقم جمع ہوتی ہے۔',
      futureBenefit: 'A4/80mm رسیدیں، کوریئر COD ٹریکنگ، WhatsApp بل اور روزانہ درست منافع۔',
    },
    'Logging a Warranty / RMA Claim': {
      action: 'وارنٹی / RMA کلیم درج کرنے پر',
      immediate: 'سیل اور حالت کی تصدیق کے ساتھ ٹکٹ نمبر بن جاتا ہے۔',
      futureBenefit: 'جعلی کلیمز رکتے ہیں اور خراب بیچ یا برانڈ کی فوری شناخت ہوتی ہے۔',
    },
    'Doing Daily Cash Closing (Z-Report)': {
      action: 'روزانہ کیش کلوزنگ (Z-رپورٹ) پر',
      immediate: 'اوپننگ کیش + فروخت − اخراجات کا موازنہ دراز کی اصل گنتی سے ہوتا ہے۔',
      futureBenefit: 'کیش کا فرق فوراً پکڑا جاتا ہے اور ماہانہ خالص منافع قابلِ اعتماد رہتا ہے۔',
    },
  },
};

export const TAB_MANUAL_TRANSLATIONS: Record<'hi' | 'ur', Record<NavTab, TranslatedTabManual>> = {
  hi: {
    dashboard: {
      title: 'डैशबोर्ड (होम)',
      oneLine: 'आज की बिक्री, लाभ, बकाया, कम स्टॉक व ज़रूरी अलर्ट का संक्षिप्त दृश्य।',
      purpose: 'दैनिक बिक्री, शुद्ध लाभ, डीलर बकाया, ओवरड्यू अलर्ट, कम स्टॉक और लंबित RMA एक ही स्क्रीन पर दिखते हैं।',
      howToAdd: 'यह POS, स्टॉक, डीलर, खरीद व कैशबुक से स्वतः अपडेट होता है। नया बिल बनाने हेतु "New Memo" दबाएं।',
      howToDelete: 'डेमो डेटा हटाने के लिए Settings > Administrator Tools > Delete Demo Data चुनें।',
      benefit: 'सुबह दुकान खोलते ही तुरंत पता चलता है कि किससे वसूली करनी है और कौन-सा स्टॉक कम है।',
      buttons: {
        'New Memo': { button: 'नया मेमो', howTo: 'क्लिक करते ही POS बिलिंग स्क्रीन खुलती है।', benefit: '1-क्लिक में कहीं से भी बिल शुरू करें।' },
        'WhatsApp Reminder': { button: 'WhatsApp रिमाइंडर', howTo: 'ओवरड्यू डीलर के सामने क्लिक कर संदेश भेजें।', benefit: 'बकाया वसूली तेज़ होती है और समय दर्ज रहता है।' },
        'Refresh Data': { button: 'डेटा रिफ्रेश', howTo: 'अन्य डिवाइस पर एंट्री के बाद सिंक करें।', benefit: 'सभी डिवाइस पर सही और ताज़ा हिसाब रहता है।' },
      },
    },
    pos: {
      title: 'POS व सेल्स मेमो',
      oneLine: 'थोक व खुदरा बिलिंग, बारकोड स्कैन, A4/80mm प्रिंट और कूरियर COD।',
      purpose: 'दैनिक खुदरा रसीद व थोक चालान बनाने, CN/COD ट्रैक करने व भुगतान दर्ज करने का केंद्र।',
      howToAdd: 'Wholesale/Retail चुनें → ग्राहक/डीलर चुनें → बारकोड स्कैन या खोजकर आइटम जोड़ें → भुगतान डालकर सेव करें।',
      howToDelete: 'गलत बिल को सीधे हटाने के बजाय History से "Reverse / Return" करें — स्टॉक व बकाया स्वतः लौट आएंगे।',
      benefit: 'बिलिंग की गलतियां खत्म, स्टॉक और खाता ऑटो अपडेट, तथा तुरंत WhatsApp बिल शेयर।',
      buttons: {
        'Barcode / Camera Scan': { button: 'बारकोड / कैमरा स्कैन', howTo: 'USB स्कैनर या फोन कैमरे से स्कैन करें।', benefit: 'भीड़ के समय तेज़ और गलती-रहित बिलिंग।' },
        'Export / Import CSV': { button: 'CSV इम्पोर्ट / एक्सपोर्ट', howTo: 'History टैब से पुराने बिल Excel में डाउनलोड या अपलोड करें।', benefit: 'आसान ऑडिट और पुराने रिकॉर्ड का माइग्रेशन।' },
        'Print & WhatsApp': { button: 'प्रिंट व WhatsApp', howTo: 'A4 बिल, 80mm थर्मल स्लिप या WhatsApp लिंक खोलें।', benefit: 'ब्रांडेड बिल से ग्राहकों का भरोसा बढ़ता है।' },
        'QR Digital Memo & IMEI/SN': { button: 'QR डिजिटल मेमो व IMEI/SN', howTo: 'कार्ट में IMEI/सीरियल लिखें; प्रिंटेड स्लिप पर QR कोड जुड़ जाएगा।', benefit: 'ग्राहक QR स्कैन करके असली बिल व वारंटी जांच सकते हैं।' },
        'Reverse / Return Memo': { button: 'रिवर्स / रिटर्न मेमो', howTo: 'History में मेमो के सामने Reverse दबाएं।', benefit: 'स्टॉक व डीलर बकाया बिना किसी गड़बड़ी के वापस हो जाते हैं।' },
      },
    },
    inventory: {
      title: 'स्टॉक व उत्पाद कैटलॉग',
      oneLine: 'बारकोड, कैमरा मेमो स्कैन, ब्रांच ट्रांसफर, बैच/IMEI और CSV प्रबंधन।',
      purpose: 'सभी उत्पादों, बारकोड, खरीद/थोक/खुदरा दाम, रैक लोकेशन और लो-स्टॉक अलर्ट की मुख्य सूची।',
      howToAdd: 'Add Product दबाएं, Scan to Add करें, कैमरा से खरीद मेमो स्कैन करें या बल्क CSV अपलोड करें।',
      howToDelete: 'किसी भी उत्पाद पंक्ति के Edit (पेंसिल) या Delete (ट्रैश) बटन से संशोधन/हटाना संभव है।',
      benefit: 'हर उत्पाद की सही संख्या, मुनाफ़ा और समय पर रीऑर्डर जानकारी।',
      buttons: {
        'Scan to Add': { button: 'बारकोड से जोड़ें', howTo: 'USB स्कैनर या कैमरे से बारकोड स्कैन करें।', benefit: 'नया उत्पाद तुरंत खुलेगा या पुराने में +स्टॉक बढ़ेगा।' },
        'Scan Memo Photo (Camera)': { button: 'मेमो फ़ोटो स्कैन (कैमरा)', howTo: 'खरीद रसीद की फ़ोटो खींचकर समीक्षा करें और सेव करें।', benefit: 'टाइपिंग के बिना सभी उत्पाद सीरियल बाय सीरियल स्टॉक में जुड़ते हैं।' },
        'Add Product': { button: 'नया उत्पाद', howTo: 'ब्रांड, नाम, श्रेणी, कीमत व स्टॉक भरकर सेव करें।', benefit: 'POS और रिपोर्ट में तुरंत बिक्री हेतु उपलब्ध।' },
        'Import / Export CSV': { button: 'CSV इम्पोर्ट / एक्सपोर्ट', howTo: 'Sample CSV डाउनलोड कर भरें और अपलोड करें।', benefit: 'सैकड़ों SKU मिनटों में जोड़ें व बैकअप रखें।' },
        'Edit / Delete Row': { button: 'एडिट / डिलीट', howTo: 'दाईं ओर पेंसिल या ट्रैश आइकन क्लिक करें।', benefit: 'कीमतें व कैटलॉग हमेशा साफ और अपडेटेड रहता है।' },
        'Batch / Expiry & Serial Tracking': { button: 'बैच / एक्सपायरी व IMEI', howTo: 'उत्पाद फॉर्म में Batch No, Expiry Date व Serial चुनें।', benefit: 'एक्सपायरी नुकसान रुकता है और वारंटी ट्रैकिंग पक्की रहती है।' },
      },
    },
    purchases: {
      title: 'खरीद व सप्लायर',
      oneLine: 'सप्लायर डायरेक्टरी, खरीद बिल, देनदारी भुगतान व परचेज़ रिटर्न।',
      purpose: 'स्थानीय सप्लायरों से खरीद बिल, स्टॉक/औसत लागत अपडेट और खराब माल रिटर्न का हिसाब।',
      howToAdd: 'पहले सप्लायर जोड़ें → नया खरीद बिल बनाकर आइटम व भुगतान दर्ज करें → स्टॉक स्वतः बढ़ेगा।',
      howToDelete: 'खराब/गलत माल वापसी हेतु Purchase Return का उपयोग करें।',
      benefit: 'सप्लायर खातों में कोई विवाद नहीं और औसत लागत हमेशा सटीक।',
      buttons: {
        'Add Supplier': { button: 'सप्लायर जोड़ें', howTo: 'नाम, फोन, पता व ओपनिंग बकाया भरकर सेव करें।', benefit: 'सभी बिल व भुगतान एक ही जगह रहते हैं।' },
        'New Purchase Bill': { button: 'नया खरीद बिल', howTo: 'सप्लायर, आइटम, मात्रा व खरीद मूल्य डालें।', benefit: 'स्टॉक, लागत और कैशबुक एक साथ अपडेट होते हैं।' },
        'Import / Export CSV': { button: 'CSV इम्पोर्ट / एक्सपोर्ट', howTo: 'सप्लायर व खरीद इतिहास टैब में उपयोग करें।', benefit: 'Excel बैकअप और तेज़ ऑनबोर्डिंग।' },
      },
    },
    shipments: {
      title: 'मल्टी-ऑरिजिन इम्पोर्ट व शिपमेंट',
      oneLine: 'चीन, भारत, पाकिस्तान, UAE व लोकल कार्गो लॉट, FX दर और लैंडेड कॉस्ट।',
      purpose: 'किसी भी देश/मुद्रा में मंगाए गए बड़े लॉट का भाड़ा, कस्टम व वजन स्वतः विभाजित कर असली लागत निकालें।',
      howToAdd: 'नए शिपमेंट में ऑरिजिन देश, FX मुद्रा (RMB/INR/PKR/USD/AED), भाड़ा व उत्पाद भरें → पहुंचने पर Receive into Stock दबाएं।',
      howToDelete: 'ऐतिहासिक लागत सुरक्षा के लिए रिसीव हो चुके शिपमेंट सुरक्षित रहते हैं।',
      benefit: 'कम कीमत पर बेचकर होने वाला नुकसान रुकता है और डैमेज स्टॉक अलग ट्रैक होता है।',
      buttons: {
        'New Shipment': { button: 'नया शिपमेंट', howTo: 'ऑरिजिन देश, मुद्रा दर, वजन, भाड़ा व SKU भरें।', benefit: 'Ordered → Transit → Received स्थिति ट्रैक होती है।' },
        'Receive into Stock': { button: 'स्टॉक में रिसीव करें', howTo: 'सही और डैमेज संख्या की पुष्टि करें।', benefit: 'स्टॉक और सटीक लैंडेड लागत तुरंत अपडेट होते हैं।' },
        'Import / Export CSV': { button: 'CSV इम्पोर्ट / एक्सपोर्ट', howTo: 'शिपमेंट सूची Excel में डाउनलोड या अपलोड करें।', benefit: 'साझेदारों के साथ साफ लागत रिपोर्ट शेयर करें।' },
      },
    },
    dealers: {
      title: 'डीलर / ग्राहक व बकाया खाता',
      oneLine: 'पार्टी लेजर, क्रेडिट लिमिट, भुगतान वसूली और WhatsApp रिमाइंडर।',
      purpose: 'सभी थोक डीलरों व नियमित ग्राहकों का बकाया, अंतिम तारीख और पूरा लेनदेन इतिहास।',
      howToAdd: 'Add Dealer दबाएं → नाम, फोन, ज़िला, ओपनिंग बकाया व लिमिट भरें या CSV से अपलोड करें।',
      howToDelete: 'खाते की सुरक्षा हेतु असली डीलर हटाने के बजाय एडिट करें; डेमो डीलर Settings से हटते हैं।',
      benefit: 'ओवरड्यू अलर्ट व WhatsApp रिमाइंडर से वसूली तेज़ होती है।',
      buttons: {
        'Add Dealer / Customer': { button: 'नया डीलर / ग्राहक', howTo: 'नाम, मोबाइल, क्षेत्र व क्रेडिट लिमिट भरें।', benefit: 'POS में 1-क्लिक के लिए स्थायी खाता तैयार।' },
        'Import / Export CSV': { button: 'CSV इम्पोर्ट / एक्सपोर्ट', howTo: 'मौजूदा ग्राहक सूची CSV से अपलोड या डाउनलोड करें।', benefit: 'सेकंडों में पूरी डीलर लिस्ट सेटअप करें।' },
        'Receive Payment / Ledger': { button: 'भुगतान लें / लेजर', howTo: 'UPI/Cash/बैंक भुगतान दर्ज कर स्टेटमेंट प्रिंट करें।', benefit: 'बकाया घटता है और कैशबुक स्वतः अपडेट होती है।' },
        'WhatsApp Due Alert': { button: 'WhatsApp बकाया अलर्ट', howTo: 'बकाया डीलर के सामने WhatsApp बटन दबाएं।', benefit: 'विनम्र पूर्व-लिखित संदेश से तेज़ वसूली।' },
      },
    },
    rma: {
      title: 'वारंटी, रिटर्न व RMA',
      oneLine: 'खराब/रिटर्न उत्पाद के क्लेम, सील जांच व रिप्लेसमेंट ट्रैकिंग।',
      purpose: 'ग्राहक/डीलर से आए वारंटी क्लेम, खराबी के कारण और समाधान स्थिति का पूरा रिकॉर्ड।',
      howToAdd: 'New Claim में ग्राहक, उत्पाद, समस्या व सील जांच नोट दर्ज करें।',
      howToDelete: 'क्लेम को Replaced, Credited या Rejected मार्क करके बंद करें।',
      benefit: 'कोई रिप्लेसमेंट गुम नहीं होता और खराब ब्रांड तुरंत पता चलते हैं।',
      buttons: {
        'New RMA Claim': { button: 'नया RMA क्लेम', howTo: 'उत्पाद, दोष और सील स्थिति दर्ज करें।', benefit: 'हर रिटर्न के लिए यूनिक क्लेम ID।' },
        'Update Status': { button: 'स्थिति बदलें', howTo: 'Pending से Approved/Replaced/Rejected चुनें।', benefit: 'ग्राहकों को तेज़ और पारदर्शी सेवा।' },
        'Import / Export CSV': { button: 'CSV इम्पोर्ट / एक्सपोर्ट', howTo: 'RMA सूची Excel में एक्सपोर्ट/इम्पोर्ट करें।', benefit: 'सप्लायर को खराब माल की सूची आसानी से भेजें।' },
      },
    },
    reports: {
      title: 'कैशबुक व रिपोर्ट',
      oneLine: 'दैनिक खर्च, वॉलेट (Cash/UPI/JazzCash/bKash), Z-रिपोर्ट और शुद्ध लाभ।',
      purpose: 'खर्च, आय, डिजिटल वॉलेट बैलेंस, स्टाफ़ पेरोल, ऑडिट लॉग व दैनिक कैश क्लोजिंग।',
      howToAdd: 'Cashbook में श्रेणी, वॉलेट व राशि चुनकर खर्च/आय जोड़ें या CSV से अपलोड करें।',
      howToDelete: 'ऑडिट सुरक्षा के लिए लेजर प्रविष्टियां स्थायी रहती हैं; सुधार हेतु विपरीत एंट्री करें।',
      benefit: 'हर रात कैश व वॉलेट का सटीक मिलान और असली शुद्ध लाभ।',
      buttons: {
        'Add Expense / Entry': { button: 'खर्च / एंट्री जोड़ें', howTo: 'श्रेणी, राशि व वॉलेट चुनकर सेव करें।', benefit: 'सही शुद्ध लाभ से सभी खर्च स्वतः घटते हैं।' },
        'Import / Export CSV': { button: 'CSV इम्पोर्ट / एक्सपोर्ट', howTo: 'लेजर स्टेटमेंट डाउनलोड या अपलोड करें।', benefit: 'अकाउंटेंट के लिए तुरंत तैयार Excel फ़ाइलें।' },
        'Daily Cash Closing': { button: 'दैनिक कैश क्लोजिंग', howTo: 'दुकान बंद करते समय गिनी हुई नकदी दर्ज करें।', benefit: 'कैश की कमी या अधिकता तुरंत दिखती है।' },
      },
    },
    settings: {
      title: 'सेटिंग्स व उपयोगकर्ता',
      oneLine: 'देश/मुद्रा/4 भाषाएं, व्यवसाय प्रकार, स्टाफ़ अनुमोदन, लाइसेंस व बैकअप।',
      purpose: 'स्टोर ब्रांडिंग, मुद्रा/देश प्रीसेट, भाषा/RTL, स्टाफ़ अनुमतियां, लाइसेंस नवीनीकरण व Google Drive बैकअप।',
      howToAdd: 'अपना देश, भाषा, व्यवसाय प्रकार चुनकर Save दबाएं; स्टाफ़ Gmail को Pre-Approve करें।',
      howToDelete: 'Administrator Tools से Delete Demo Data या Clear All Store Data (DELETE टाइप करके) करें।',
      benefit: 'पूरा ऐप आपके देश, भाषा और व्यवसाय के अनुसार सुरक्षित रूप से ढल जाता है।',
      buttons: {
        'Business Type Selector': { button: 'व्यवसाय प्रकार चुनें', howTo: '10 उद्योग प्रीसेट में से अपनी दुकान चुनें।', benefit: 'श्रेणियां व CSV टेम्पलेट स्वतः सेट हो जाते हैं।' },
        'Backup (Drive / JSON)': { button: 'Google Drive / JSON बैकअप', howTo: 'स्थानीय JSON डाउनलोड करें या Drive में सेव करें।', benefit: 'डिवाइस खराब होने पर भी डेटा 100% सुरक्षित।' },
        'Delete Demo / Reset': { button: 'डेमो हटाएं / रीसेट', howTo: 'Administrator Tools से पुष्टि करके चलाएं।', benefit: 'साफ़ डेटाबेस के साथ असली काम शुरू करें।' },
        'Referral & Partner Program (20%)': { button: 'रेफरल कमीशन (20%)', howTo: 'अपना रेफरल लिंक कॉपी या WhatsApp पर शेयर करें।', benefit: 'हर रेफर किए गए वार्षिक लाइसेंस पर 20% कमीशन।' },
      },
    },
    super_admin: {
      title: 'सुपर एडमिन (SaaS)',
      oneLine: 'सब्सक्राइबर स्वीकृति, उद्योग फ़िल्टर व ऑटो लाइसेंस की।',
      purpose: 'भुगतान TrxID जांचने, ऑटो लाइसेंस की जारी करने व स्टोर प्रबंधन का एडमिन कंसोल।',
      howToAdd: 'नई की जनरेट करें या "Approve & Auto Key (1 Yr)" क्लिक करें।',
      howToDelete: 'अप्रयुक्त की रद्द (Revoke) करें या स्टोर Suspend करें।',
      benefit: 'एक क्लिक में भुगतान सत्यापन और WhatsApp लाइसेंस डिलीवरी।',
      buttons: {
        'Approve & Auto Key': { button: 'Approve & Auto Key', howTo: 'TrxID जांचकर क्लिक करें।', benefit: '365 दिन अनलॉक और तैयार WhatsApp संदेश।' },
        'Business Type Filter': { button: 'उद्योग फ़िल्टर', howTo: 'व्यवसाय प्रकार से स्टोर अलग करें।', benefit: 'किस क्षेत्र में वृद्धि हो रही है साफ़ दिखता है।' },
        'Referral Commission Payout': { button: 'रेफरल पेआउट', howTo: 'लंबित कमीशन देखकर Mark Paid दबाएं।', benefit: 'सभी पार्टनर भुगतान का पारदर्शी रिकॉर्ड।' },
      },
    },
  },
  ur: {
    dashboard: {
      title: 'ڈیش بورڈ (ہوم)',
      oneLine: 'آج کی فروخت، منافع، بقایا، کم اسٹاک اور ضروری الرٹس کا فوری خلاصہ۔',
      purpose: 'روزانہ کی فروخت، خالص منافع، ڈیلر بقایاجات، اوور ڈیو الرٹس، کم اسٹاک اور RMA ایک ہی جگہ دیکھیں۔',
      howToAdd: 'یہ POS، اسٹاک، ڈیلرز، خریداری اور کیش بک سے خودکار اپ ڈیٹ ہوتا ہے۔ نیا بل بنانے کے لیے "New Memo" دبائیں۔',
      howToDelete: 'ڈیمو ڈیٹا ہٹانے کے لیے Settings > Administrator Tools > Delete Demo Data کھولیں۔',
      benefit: 'صبح دکان کھولتے ہی معلوم ہو جاتا ہے کہ کس سے وصولی کرنی ہے اور کون سا مال ختم ہو رہا ہے۔',
      buttons: {
        'New Memo': { button: 'نیا میمو', howTo: 'کلک کرتے ہی POS بلنگ اسکرین کھل جاتی ہے۔', benefit: 'کسی بھی ٹیب سے 1-کلک میں بل شروع کریں۔' },
        'WhatsApp Reminder': { button: 'WhatsApp ریمائنڈر', howTo: 'اوور ڈیو ڈیلر کے ساتھ بٹن دبا کر میسج بھیجیں۔', benefit: 'وصولی تیز ہوتی ہے اور وقت محفوظ رہتا ہے۔' },
        'Refresh Data': { button: 'ڈیٹا ریفریش', howTo: 'دوسرے ڈیوائس پر انٹری کے بعد سنک کریں۔', benefit: 'تمام ڈیوائسز پر تازہ اور درست حساب۔' },
      },
    },
    pos: {
      title: 'POS اور سیلز میمو',
      oneLine: 'ہول سیل و ریٹیل بلنگ، بارکوڈ اسکین، A4/80mm پرنٹ اور کوریئر COD۔',
      purpose: 'روزانہ ریٹیل رسید اور ہول سیل چالان بنانے، CN/COD ٹریک کرنے اور ادائیگی درج کرنے کا ٹیب۔',
      howToAdd: 'Wholesale/Retail منتخب کریں → کسٹمر/ڈیلر چنیں → بارکوڈ اسکین کریں یا تلاش کریں → رقم درج کر کے محفوظ کریں۔',
      howToDelete: 'غلط بل حذف کرنے کے بجائے History سے "Reverse / Return" کریں — اسٹاک اور بقایا خودکار بحال ہوں گے۔',
      benefit: 'بلنگ کی غلطیاں صفر، اسٹاک اور کھاتہ آٹو اپ ڈیٹ، اور فوری WhatsApp بل شیئر۔',
      buttons: {
        'Barcode / Camera Scan': { button: 'بارکوڈ / کیمرہ اسکین', howTo: 'USB اسکینر یا موبائل کیمرے سے اسکین کریں۔', benefit: 'رش کے وقت تیز اور بغیر غلطی بلنگ۔' },
        'Export / Import CSV': { button: 'CSV امپورٹ / ایکسپورٹ', howTo: 'History ٹیب سے بل Excel میں ڈاؤن لوڈ یا اپ لوڈ کریں۔', benefit: 'آسان آڈٹ اور پرانے ریکارڈ کی منتقلی۔' },
        'Print & WhatsApp': { button: 'پرنٹ اور WhatsApp', howTo: 'A4 انوائس، 80mm تھرمل سلپ یا WhatsApp لنک کھولیں۔', benefit: 'پیشہ ورانہ بل سے کسٹمر کا اعتماد بڑھتا ہے۔' },
        'QR Digital Memo & IMEI/SN': { button: 'QR ڈیجیٹل میمو اور IMEI/SN', howTo: 'کارٹ میں IMEI/سیریل لکھیں؛ پرنٹ شدہ سلپ پر QR کوڈ بنے گا۔', benefit: 'کسٹمر QR اسکین کر کے اصل بل اور وارنٹی تصدیق کر سکتے ہیں۔' },
        'Reverse / Return Memo': { button: 'ریورس / ریٹرن میمو', howTo: 'History میں میمو کے سامنے Reverse دبائیں۔', benefit: 'اسٹاک اور ڈیلر بقایا بغیر کسی گڑبڑ کے بحال ہوتے ہیں۔' },
      },
    },
    inventory: {
      title: 'اسٹاک اور پروڈکٹ کیٹلاگ',
      oneLine: 'بارکوڈ، کیمرہ میمو اسکین، برانچ ٹرانسفر، بیچ/IMEI اور CSV مینجمنٹ۔',
      purpose: 'تمام پروڈکٹس، بارکوڈ، خرید/ہول سیل/ریٹیل قیمتیں، ریک لوکیشن اور کم اسٹاک الرٹس کا مرکز۔',
      howToAdd: 'Add Product دبائیں، Scan to Add کریں، کیمرے سے خریداری میمو اسکین کریں یا CSV اپ لوڈ کریں۔',
      howToDelete: 'کسی بھی پروڈکٹ لائن پر Edit (پنسل) یا Delete (ٹریش) سے ترمیم یا حذف کریں۔',
      benefit: 'ہر پروڈکٹ کی درست تعداد، منافع اور بروقت ری آرڈر معلومات۔',
      buttons: {
        'Scan to Add': { button: 'بارکوڈ سے شامل کریں', howTo: 'USB اسکینر یا کیمرے سے بارکوڈ اسکین کریں۔', benefit: 'نیا پروڈکٹ فوراً کھلتا ہے یا پرانے کا اسٹاک بڑھتا ہے۔' },
        'Scan Memo Photo (Camera)': { button: 'میمو فوٹو اسکین (کیمرہ)', howTo: 'خریداری رسید کی تصویر لے کر جائزہ لیں اور محفوظ کریں۔', benefit: 'ٹائپنگ کے بغیر تمام آئٹمز ترتیب سے اسٹاک میں شامل ہوتے ہیں۔' },
        'Add Product': { button: 'نیا پروڈکٹ', howTo: 'برانڈ، نام، کیٹیگری، قیمتیں اور اسٹاک درج کر کے محفوظ کریں۔', benefit: 'POS اور رپورٹس میں فوراً دستیاب۔' },
        'Import / Export CSV': { button: 'CSV امپورٹ / ایکسپورٹ', howTo: 'Sample CSV ڈاؤن لوڈ کر کے بھریں اور اپ لوڈ کریں۔', benefit: 'سینکڑوں SKU چند منٹوں میں اپ لوڈ کریں۔' },
        'Edit / Delete Row': { button: 'ترمیم / حذف', howTo: 'دائیں جانب پنسل یا ٹریش آئیکون پر کلک کریں۔', benefit: 'کیٹلاگ اور قیمتیں ہمیشہ درست رہتی ہیں۔' },
        'Batch / Expiry & Serial Tracking': { button: 'بیچ / ایکسپائری اور IMEI', howTo: 'پروڈکٹ فارم میں Batch No، Expiry Date اور Serial چنیں۔', benefit: 'ایکسپائری نقصان رکتا ہے اور وارنٹی ریکارڈ محفوظ رہتا ہے۔' },
      },
    },
    purchases: {
      title: 'خریداری اور سپلائرز',
      oneLine: 'سپلائر ڈائریکٹری، خریداری بل، واجبات ادائیگی اور پرچیز ریٹرن۔',
      purpose: 'مقامی سپلائرز سے خریداری، اسٹاک/اوسط لاگت اپ ڈیٹ اور خراب مال واپسی کا حساب۔',
      howToAdd: 'پہلے سپلائر شامل کریں → نیا خریداری بل بنائیں → اسٹاک اور ادائیگی خودکار اپ ڈیٹ ہوں گی۔',
      howToDelete: 'خراب یا غلط مال واپس کرنے کے لیے Purchase Return استعمال کریں۔',
      benefit: 'سپلائر کھاتوں میں شفافیت اور اوسط لاگت ہمیشہ درست۔',
      buttons: {
        'Add Supplier': { button: 'سپلائر شامل کریں', howTo: 'نام، فون، پتہ اور اوپننگ بقایا درج کریں۔', benefit: 'تمام بل اور ادائیگیاں ایک جگہ محفوظ رہتی ہیں۔' },
        'New Purchase Bill': { button: 'نیا خریداری بل', howTo: 'سپلائر، آئٹمز، تعداد اور قیمت ڈالیں۔', benefit: 'اسٹاک، لاگت اور کیش بک بیک وقت اپ ڈیٹ ہوتے ہیں۔' },
        'Import / Export CSV': { button: 'CSV امپورٹ / ایکسپورٹ', howTo: 'سپلائرز اور پرچیز ہسٹری دونوں ٹیبز میں دستیاب۔', benefit: 'Excel بیک اپ اور تیز سیٹ اپ۔' },
      },
    },
    shipments: {
      title: 'ملٹی اوریجن امپورٹ اور شپمنٹس',
      oneLine: 'چین، بھارت، پاکستان، UAE اور لوکل کارگو لاٹ، کرنسی ریٹ اور لینڈڈ کاسٹ۔',
      purpose: 'کسی بھی ملک اور کرنسی میں منگوائے گئے مال کا کرایہ، کسٹمز اور وزن فی پیس تقسیم کر کے اصل لاگت نکالیں۔',
      howToAdd: 'نئے شپمنٹ میں ملک، کرنسی ریٹ (RMB/INR/PKR/USD/AED)، کرایہ اور پروڈکٹس بھریں → پہنچنے پر Receive into Stock دبائیں۔',
      howToDelete: 'پچھلی لاگت کی حفاظت کے لیے ریسیو شدہ شپمنٹس محفوظ رہتے ہیں۔',
      benefit: 'کم قیمت پر نقصان دہ فروخت رکتی ہے اور ڈیمج اسٹاک الگ ٹریک ہوتا ہے۔',
      buttons: {
        'New Shipment': { button: 'نیا شپمنٹ', howTo: 'ملک، ریٹ، وزن، کرایہ اور SKU درج کریں۔', benefit: 'Ordered → Transit → Received اسٹیٹس ٹریک رہتا ہے۔' },
        'Receive into Stock': { button: 'اسٹاک میں ریسیو کریں', howTo: 'درست اور ڈیمج تعداد کی تصدیق کریں۔', benefit: 'اسٹاک اور اصل لینڈڈ لاگت فوراً اپ ڈیٹ ہوتے ہیں۔' },
        'Import / Export CSV': { button: 'CSV امپورٹ / ایکسپورٹ', howTo: 'شپمنٹ فہرست Excel میں ایکسپورٹ یا امپورٹ کریں۔', benefit: 'شراکت داروں کے ساتھ صاف لاگت رپورٹ شیئر کریں۔' },
      },
    },
    dealers: {
      title: 'ڈیلر / کسٹمر اور بقایا کھاتہ',
      oneLine: 'پارٹی لیجر، کریڈٹ لمٹ، وصولی اور WhatsApp ریمائنڈر۔',
      purpose: 'تمام ہول سیل ڈیلرز اور مستقل کسٹمرز کا بقایا، آخری تاریخ اور مکمل تاریخ۔',
      howToAdd: 'Add Dealer دبائیں → نام، فون، علاقہ، اوپننگ بقایا اور لمٹ درج کریں یا CSV اپ لوڈ کریں۔',
      howToDelete: 'حساب کی حفاظت کے لیے اصلی ڈیلر کو حذف کے بجائے ایڈٹ کریں؛ ڈیمو ڈیلرز Settings سے ہٹیں گے۔',
      benefit: 'اوور ڈیو الرٹس اور WhatsApp یاد دہانی سے وصولی تیز ہوتی ہے۔',
      buttons: {
        'Add Dealer / Customer': { button: 'نیا ڈیلر / کسٹمر', howTo: 'نام، موبائل، علاقہ اور کریڈٹ لمٹ درج کریں۔', benefit: 'POS میں 1-کلک کے لیے مستقل کھاتہ تیار۔' },
        'Import / Export CSV': { button: 'CSV امپورٹ / ایکسپورٹ', howTo: 'کسٹمر فہرست CSV سے اپ لوڈ یا ڈاؤن لوڈ کریں۔', benefit: 'چند سیکنڈ میں پورا ڈیلر کھاتہ سیٹ اپ کریں۔' },
        'Receive Payment / Ledger': { button: 'ادائیگی وصول / لیجر', howTo: 'JazzCash/Easypaisa/Cash/بینک ادائیگی درج کریں۔', benefit: 'بقایا کم ہوتا ہے اور کیش بک اپ ڈیٹ ہوتی ہے۔' },
        'WhatsApp Due Alert': { button: 'WhatsApp بقایا الرٹ', howTo: 'بقایا ڈیلر کے سامنے WhatsApp آئیکون دبائیں۔', benefit: 'تیار شدہ شائستہ میسج سے تیز وصولی۔' },
      },
    },
    rma: {
      title: 'وارنٹی، ریٹرن اور RMA',
      oneLine: 'خراب/واپس پروڈکٹ کلیمز، سیل تصدیق اور ری پلیسمنٹ ٹریکنگ۔',
      purpose: 'کسٹمر/ڈیلر سے موصول وارنٹی کلیمز، خرابی اور حل کی حالت کا مکمل ریکارڈ۔',
      howToAdd: 'New Claim میں کسٹمر، پروڈکٹ، مسئلہ اور سیل تصدیق درج کریں۔',
      howToDelete: 'کلیم کو Replaced، Credited یا Rejected کر کے مکمل کریں۔',
      benefit: 'کوئی ری پلیسمنٹ گم نہیں ہوتی اور خراب برانڈ فوراً واضح ہوتے ہیں۔',
      buttons: {
        'New RMA Claim': { button: 'نیا RMA کلیم', howTo: 'پروڈکٹ، خرابی اور سیل حالت درج کریں۔', benefit: 'ہر واپسی کے لیے منفرد کلیم ID۔' },
        'Update Status': { button: 'اسٹیٹس بدلیں', howTo: 'Pending سے Approved/Replaced/Rejected منتخب کریں۔', benefit: 'کسٹمرز کو تیز اور شفاف سروس۔' },
        'Import / Export CSV': { button: 'CSV امپورٹ / ایکسپورٹ', howTo: 'RMA ریکارڈ Excel میں ایکسپورٹ/امپورٹ کریں۔', benefit: 'سپلائر کو خراب مال کی فہرست آسانی سے بھیجیں۔' },
      },
    },
    reports: {
      title: 'کیش بک اور رپورٹس',
      oneLine: 'روزانہ اخراجات، والٹس (Cash/JazzCash/Easypaisa/UPI/bKash)، Z-رپورٹ اور منافع۔',
      purpose: 'اخراجات، آمدن، ڈیجیٹل والٹ بیلنس، اسٹاف پے رول، آڈٹ لاگ اور روزانہ کیش کلوزنگ۔',
      howToAdd: 'Cashbook میں کیٹیگری، والٹ اور رقم منتخب کر کے شامل کریں یا CSV سے اپ لوڈ کریں۔',
      howToDelete: 'آڈٹ کی حفاظت کے لیے لیجر اندراجات محفوظ رہتے ہیں؛ درستگی کے لیے مخالف انٹری درج کریں۔',
      benefit: 'روزانہ کیش اور والٹ کا مکمل ملان اور حقیقی خالص منافع۔',
      buttons: {
        'Add Expense / Entry': { button: 'خرچ / انٹری شامل کریں', howTo: 'کیٹیگری، رقم اور والٹ منتخب کر کے محفوظ کریں۔', benefit: 'خالص منافع سے تمام اخراجات خودکار منہا ہوتے ہیں۔' },
        'Import / Export CSV': { button: 'CSV امپورٹ / ایکسپورٹ', howTo: 'اکاؤنٹ اسٹیٹمنٹ ڈاؤن لوڈ یا اپ لوڈ کریں۔', benefit: 'اکاؤنٹنٹ کے لیے فوری Excel فائلیں۔' },
        'Daily Cash Closing': { button: 'روزانہ کیش کلوزنگ', howTo: 'دکان بند کرتے وقت گنی ہوئی رقم درج کریں۔', benefit: 'کیش کی کمی یا زیادتی فوراً ظاہر ہوتی ہے۔' },
      },
    },
    settings: {
      title: 'سیٹنگز اور صارفین',
      oneLine: 'ملک/کرنسی/4 زبانیں (RTL)، کاروباری قسم، اسٹاف منظوری، لائسنس اور بیک اپ۔',
      purpose: 'اسٹور برانڈنگ، ملک/کرنسی پری سیٹس، زبان/RTL، اسٹاف اجازتیں، لائسنس اور Google Drive بیک اپ۔',
      howToAdd: 'ملک، زبان اور کاروباری قسم منتخب کر کے Save دبائیں؛ اسٹاف Gmail کو Pre-Approve کریں۔',
      howToDelete: 'Administrator Tools سے Delete Demo Data یا Clear All Store Data (DELETE لکھ کر) استعمال کریں۔',
      benefit: 'پوری ایپ آپ کے ملک، زبان اور کاروبار کے مطابق محفوظ طریقے سے چلتی ہے۔',
      buttons: {
        'Business Type Selector': { button: 'کاروباری قسم چنیں', howTo: '10 انڈسٹری پری سیٹس میں سے اپنی دکان چنیں۔', benefit: 'کیٹیگریز اور CSV ٹیمپلیٹ خودکار سیٹ ہوتے ہیں۔' },
        'Backup (Drive / JSON)': { button: 'Google Drive / JSON بیک اپ', howTo: 'لوکل JSON ڈاؤن لوڈ کریں یا Drive میں محفوظ کریں۔', benefit: 'ڈیوائس خراب ہونے پر بھی ڈیٹا 100% محفوظ۔' },
        'Delete Demo / Reset': { button: 'ڈیمو حذف / ری سیٹ', howTo: 'Administrator Tools سے تصدیق کر کے چلائیں۔', benefit: 'صاف ڈیٹا بیس کے ساتھ اصل کاروبار شروع کریں۔' },
        'Referral & Partner Program (20%)': { button: 'ریفرل کمیشن (20%)', howTo: 'اپنا ریفرل لنک کاپی یا WhatsApp پر شیئر کریں۔', benefit: 'ہر ریفر شدہ سالانہ لائسنس پر 20% کمیشن حاصل کریں۔' },
      },
    },
    super_admin: {
      title: 'سپر ایڈمن (SaaS)',
      oneLine: 'سبسکرائبر منظوری، انڈسٹری فلٹر اور آٹو لائسنس کی۔',
      purpose: 'ادائیگی TrxID تصدیق، آٹو لائسنس کی اجراء اور اسٹور مینجمنٹ کنسول۔',
      howToAdd: 'نئی کی بنائیں یا "Approve & Auto Key (1 Yr)" دبائیں۔',
      howToDelete: 'غیر استعمال شدہ کی منسوخ (Revoke) کریں یا اسٹور معطل کریں۔',
      benefit: 'ایک کلک میں تصدیق اور WhatsApp لائسنس ترسیل۔',
      buttons: {
        'Approve & Auto Key': { button: 'Approve & Auto Key', howTo: 'TrxID تصدیق کر کے کلک کریں۔', benefit: '365 دن ان لاک اور تیار WhatsApp میسج۔' },
        'Business Type Filter': { button: 'کاروباری قسم فلٹر', howTo: 'انڈسٹری کے لحاظ سے اسٹورز الگ کریں۔', benefit: 'ہر شعبے کی ترقی صاف نظر آتی ہے۔' },
        'Referral Commission Payout': { button: 'ریفرل ادائیگی', howTo: 'باقی کمیشن دیکھ کر Mark Paid دبائیں۔', benefit: 'تمام پارٹنر ادائیگیوں کا شفاف حساب۔' },
      },
    },
  },
};

export function pickTabManual(entry: TabManualEntry, lang: LangCode) {
  if (lang === 'bn') {
    return {
      title: entry.titleBn,
      oneLine: entry.oneLineBn,
      purpose: entry.purposeBn,
      howToAdd: entry.howToAddBn,
      howToDelete: entry.howToDeleteBn,
      benefit: entry.benefitBn,
    };
  }
  if (lang === 'hi' || lang === 'ur') {
    const tr = TAB_MANUAL_TRANSLATIONS[lang][entry.id];
    if (tr) {
      return {
        title: tr.title,
        oneLine: tr.oneLine,
        purpose: tr.purpose,
        howToAdd: tr.howToAdd,
        howToDelete: tr.howToDelete,
        benefit: tr.benefit,
      };
    }
  }
  return {
    title: entry.titleEn,
    oneLine: entry.oneLineEn,
    purpose: entry.purposeEn,
    howToAdd: entry.howToAddEn,
    howToDelete: entry.howToDeleteEn,
    benefit: entry.benefitEn,
  };
}

export function pickManualButton(tabId: NavTab, row: ManualButtonRow, lang: LangCode): TranslatedButton {
  if (lang === 'bn') {
    return { button: row.buttonBn, howTo: row.howToBn, benefit: row.benefitBn };
  }
  if (lang === 'hi' || lang === 'ur') {
    const tr = TAB_MANUAL_TRANSLATIONS[lang][tabId]?.buttons[row.buttonEn];
    if (tr) return tr;
  }
  return { button: row.buttonEn, howTo: row.howToEn, benefit: row.benefitEn };
}

export function pickWorkflowRow(row: WorkflowOutcomeRow, lang: LangCode): TranslatedWorkflow {
  if (lang === 'bn') {
    return { action: row.actionBn, immediate: row.immediateBn, futureBenefit: row.futureBenefitBn };
  }
  if (lang === 'hi' || lang === 'ur') {
    const tr = WORKFLOW_TRANSLATIONS[lang][row.actionEn];
    if (tr) return tr;
  }
  return { action: row.actionEn, immediate: row.immediateEn, futureBenefit: row.futureBenefitEn };
}
