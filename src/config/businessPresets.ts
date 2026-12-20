export type BusinessType =
  | 'mobile_parts'
  | 'electronics'
  | 'pharmacy'
  | 'grocery'
  | 'fashion'
  | 'hardware'
  | 'cosmetics'
  | 'computer'
  | 'auto_parts'
  | 'general';

export interface BusinessPreset {
  id: BusinessType;
  labelBn: string;
  labelEn: string;
  shortBn: string;
  shortEn: string;
  descriptionBn: string;
  descriptionEn: string;
  defaultSkuPrefix: string;
  defaultUnit: string;
  defaultWarrantyDays: number;
  taglineDefault: string;
  warrantyNoticeDefault: string;
  brands: string[];
  categories: string[];
  variants: string[];
  issueTypes: string[];
  expenseCategories: string[];
  // Dynamic section labels
  navInventoryBn: string;
  navInventoryEn: string;
  navDealersBn: string;
  navDealersEn: string;
  navShipmentsBn: string;
  navShipmentsEn: string;
  navRmaBn: string;
  navRmaEn: string;
  // Field labels
  brandLabelBn: string;
  brandLabelEn: string;
  modelLabelBn: string;
  modelLabelEn: string;
  categoryLabelBn: string;
  categoryLabelEn: string;
  variantLabelBn: string;
  variantLabelEn: string;
  dealerSingularBn: string;
  dealerSingularEn: string;
  wholesaleTitle: string;
  retailTitle: string;
  sampleCsvRows: {
    sku: string;
    barcode: string;
    brand: string;
    model: string;
    category: string;
    variant: string;
    rack: string;
    rmb: number;
    cost: number;
    wholesale: number;
    retail: number;
    stock: number;
    warranty: number;
  }[];
}

export const BUSINESS_PRESETS: BusinessPreset[] = [
  {
    id: 'mobile_parts',
    labelBn: 'মোবাইল টাচ, ডিসপ্লে ও পার্টস',
    labelEn: 'Mobile Touch, Display & Parts',
    shortBn: 'মোবাইল পার্টস',
    shortEn: 'Mobile Parts',
    descriptionBn: 'ডিসপ্লে, টাচ, OLED, ফ্লেক্স, চায়না ইমপোর্ট ও RMA ওয়ারেন্টি ম্যানেজমেন্ট',
    descriptionEn: 'Displays, touch glass, OLED grades, China cargo lots & sticker RMA warranty',
    defaultSkuPrefix: 'DP',
    defaultUnit: 'pcs',
    defaultWarrantyDays: 7,
    taglineDefault: 'Mobile Touch, Display & Parts Store',
    warrantyNoticeDefault: '7-day checking warranty. Sticker must be intact and item must not be pasted.',
    brands: ['Samsung', 'Xiaomi', 'Redmi', 'Realme', 'Vivo', 'Oppo', 'iPhone', 'Tecno', 'Infinix', 'Itel', 'OnePlus', 'Motorola', 'Huawei', 'Universal'],
    categories: ['Full Display', 'Touch Glass', 'Touch Digitizer', 'Flex & Sub-Board', 'Frame / Housing', 'Battery', 'Charging Port', 'OCA & Tools'],
    variants: ['Service Pack', 'Soft OLED', 'Hard OLED', 'OG / Diamond', 'Incell', 'TFT / Crown', 'Touch Only', 'Original Pull'],
    issueTypes: ['Touch Not Working', 'No Display / Black', 'Line / Spot on LCD', 'Flickering', 'Transit Broken', 'Wrong Model'],
    expenseCategories: ['Shop Rent', 'Electricity Bill', 'Courier Cost', 'Staff Tea / Refreshment', 'China Cargo Clearing', 'Office Supplies', 'Repair / Maintenance', 'Other Expense'],
    navInventoryBn: 'স্টক ও ডিসপ্লে ক্যাটালগ',
    navInventoryEn: 'Inventory & SKUs',
    navDealersBn: 'ডিলার ও বাকি খাতা',
    navDealersEn: 'Dealers & Khata',
    navShipmentsBn: 'চায়না ইমপোর্ট ও কস্ট',
    navShipmentsEn: 'China Imports',
    navRmaBn: 'ওয়ারেন্টি ও RMA',
    navRmaEn: 'Warranty & RMA',
    brandLabelBn: 'ব্র্যান্ড',
    brandLabelEn: 'Brand',
    modelLabelBn: 'মডেল / প্রোডাক্ট নাম',
    modelLabelEn: 'Model Compatibility',
    categoryLabelBn: 'পার্টস টাইপ / ক্যাটাগরি',
    categoryLabelEn: 'Part Type / Category',
    variantLabelBn: 'কোয়ালিটি গ্রেড',
    variantLabelEn: 'Quality Grade',
    dealerSingularBn: 'ডিলার / কাস্টমার',
    dealerSingularEn: 'Dealer / Customer',
    wholesaleTitle: 'WHOLESALE MEMO / CHALLAN',
    retailTitle: 'RETAIL SALES MEMO',
    sampleCsvRows: [
      { sku: 'XIA-RN13-INC', barcode: '8941009900112', brand: 'Redmi', model: 'Redmi Note 13 4G', category: 'Full Display', variant: 'Incell', rack: 'B-09', rmb: 52, cost: 1040, wholesale: 1320, retail: 1750, stock: 60, warranty: 7 },
      { sku: 'SAM-A34-SP', barcode: '8941009900129', brand: 'Samsung', model: 'Galaxy A34 5G Super AMOLED', category: 'Full Display', variant: 'Service Pack', rack: 'A-05', rmb: 220, cost: 4150, wholesale: 4850, retail: 5600, stock: 20, warranty: 30 },
    ],
  },
  {
    id: 'electronics',
    labelBn: 'ইলেকট্রনিক্স, গ্যাজেট ও হোম অ্যাপ্লায়েন্স',
    labelEn: 'Electronics, Gadgets & Appliances',
    shortBn: 'ইলেকট্রনিক্স',
    shortEn: 'Electronics',
    descriptionBn: 'টিভি, ফ্যান, চার্জার, ইয়ারবাড, স্পিকার ও সিরিয়াল ওয়ারেন্টি ট্র্যাকিং',
    descriptionEn: 'Gadgets, chargers, fans, audio gear & warranty tracking',
    defaultSkuPrefix: 'EL',
    defaultUnit: 'pcs',
    defaultWarrantyDays: 180,
    taglineDefault: 'Electronics, Gadgets & Smart Accessories',
    warrantyNoticeDefault: 'Warranty valid with original box & invoice. No burn or physical damage.',
    brands: ['Samsung', 'LG', 'Walton', 'Vision', 'Xiaomi', 'Anker', 'Baseus', 'JBL', 'Oraimo', 'Joyroom', 'Sony', 'Philips', 'Generic'],
    categories: ['Smart Gadgets', 'Chargers & Cables', 'Audio & Earbuds', 'Home Appliances', 'Lighting & Fan', 'Power Bank', 'Smart Watch', 'Accessories'],
    variants: ['Original / Official', 'Warranty Unit', 'Global Version', 'Standard', 'Fast Charge', 'Pro / Plus'],
    issueTypes: ['Not Turning On', 'Charging Issue', 'Sound Defect', 'Battery Drain', 'Transit Broken', 'Wrong Model'],
    expenseCategories: ['Shop Rent', 'Electricity Bill', 'Delivery / Courier', 'Staff Tea / Refreshment', 'Marketing', 'Warranty Service', 'Other Expense'],
    navInventoryBn: 'প্রোডাক্ট ও স্টক',
    navInventoryEn: 'Products & Stock',
    navDealersBn: 'কাস্টমার ও বাকি খাতা',
    navDealersEn: 'Customers & Khata',
    navShipmentsBn: 'ইমপোর্ট ও বাল্ক লট',
    navShipmentsEn: 'Import Lots',
    navRmaBn: 'ওয়ারেন্টি ও সার্ভিস',
    navRmaEn: 'Warranty & Claims',
    brandLabelBn: 'ব্র্যান্ড / কোম্পানি',
    brandLabelEn: 'Brand',
    modelLabelBn: 'প্রোডাক্ট / মডেল নাম',
    modelLabelEn: 'Product / Model Name',
    categoryLabelBn: 'ক্যাটাগরি',
    categoryLabelEn: 'Category',
    variantLabelBn: 'ভ্যারিয়েন্ট / ভার্সন',
    variantLabelEn: 'Variant / Grade',
    dealerSingularBn: 'কাস্টমার / ডিলার',
    dealerSingularEn: 'Customer / Dealer',
    wholesaleTitle: 'WHOLESALE INVOICE / CHALLAN',
    retailTitle: 'SALES INVOICE / RECEIPT',
    sampleCsvRows: [
      { sku: 'EL-ANK-65W', barcode: '8942001100221', brand: 'Anker', model: 'GaN 65W Fast Charger', category: 'Chargers & Cables', variant: 'Original / Official', rack: 'E-02', rmb: 0, cost: 2150, wholesale: 2450, retail: 2950, stock: 25, warranty: 365 },
      { sku: 'EL-ORA-PB20', barcode: '8942001100238', brand: 'Oraimo', model: 'Power Bank 20000mAh', category: 'Power Bank', variant: 'Warranty Unit', rack: 'E-04', rmb: 0, cost: 1380, wholesale: 1620, retail: 1990, stock: 40, warranty: 180 },
    ],
  },
  {
    id: 'pharmacy',
    labelBn: 'ফার্মেসি ও মেডিসিন স্টোর',
    labelEn: 'Pharmacy & Medicine Store',
    shortBn: 'ফার্মেসি',
    shortEn: 'Pharmacy',
    descriptionBn: 'ওষুধ, সার্জিক্যাল, বেবি কেয়ার, পাইকারি/খুচরা বিক্রয় ও রিটার্ন হিসাব',
    descriptionEn: 'Medicines, OTC, surgical items, batch/expiry notes & returns',
    defaultSkuPrefix: 'MED',
    defaultUnit: 'box',
    defaultWarrantyDays: 0,
    taglineDefault: 'Trusted Pharmacy & Healthcare Store',
    warrantyNoticeDefault: 'Medicines sold cannot be returned after seal break or cold-chain items.',
    brands: ['Square', 'Beximco', 'Incepta', 'Renata', 'Acme', 'Opsonin', 'Eskayef', 'Healthcare', 'ACI', 'Aristopharma', 'Unilever', 'Other'],
    categories: ['Tablet / Capsule', 'Syrup / Liquid', 'Injection / IV', 'Ointment / Cream', 'Surgical / Device', 'Baby Care', 'Vitamin / Supplement', 'Personal Care'],
    variants: ['Strip (10 pcs)', 'Box / Pack', 'Bottle', 'Single Unit', 'OTC', 'Prescription'],
    issueTypes: ['Near Expiry', 'Damaged Pack', 'Wrong Item', 'Leakage / Broken', 'Supplier Recall', 'Return Request'],
    expenseCategories: ['Shop Rent', 'Electricity & Fridge Bill', 'Medicine Delivery', 'Staff Allowance', 'License / Renew', 'Cleaning', 'Other Expense'],
    navInventoryBn: 'মেডিসিন ও স্টক',
    navInventoryEn: 'Medicines & Stock',
    navDealersBn: 'কাস্টমার ও বাকি খাতা',
    navDealersEn: 'Patients & Khata',
    navShipmentsBn: 'বাল্ক / ডিপো অর্ডার',
    navShipmentsEn: 'Bulk Depot Orders',
    navRmaBn: 'এক্সপায়ারি ও রিটার্ন',
    navRmaEn: 'Expiry & Returns',
    brandLabelBn: 'কোম্পানি (Company)',
    brandLabelEn: 'Company / Pharma',
    modelLabelBn: 'ওষুধের নাম ও পাওয়ার (mg)',
    modelLabelEn: 'Medicine Name & Strength',
    categoryLabelBn: 'ধরণ (Dosage Form)',
    categoryLabelEn: 'Category / Form',
    variantLabelBn: 'প্যাক সাইজ / গ্রেড',
    variantLabelEn: 'Pack / Unit',
    dealerSingularBn: 'কাস্টমার / ফার্মেসি',
    dealerSingularEn: 'Customer / Pharmacy',
    wholesaleTitle: 'PHARMACY WHOLESALE BILL',
    retailTitle: 'PHARMACY CASH MEMO',
    sampleCsvRows: [
      { sku: 'MED-NAPA-500', barcode: '8943001100014', brand: 'Beximco', model: 'Napa Extra 500mg/65mg', category: 'Tablet / Capsule', variant: 'Strip (10 pcs)', rack: 'M-A1', rmb: 0, cost: 22, wholesale: 24, retail: 25, stock: 200, warranty: 0 },
      { sku: 'MED-SECLO-20', barcode: '8943001100021', brand: 'Square', model: 'Seclo 20mg Capsule', category: 'Tablet / Capsule', variant: 'Strip (10 pcs)', rack: 'M-B2', rmb: 0, cost: 52, wholesale: 56, retail: 60, stock: 150, warranty: 0 },
    ],
  },
  {
    id: 'grocery',
    labelBn: 'সুপারশপ, মুদি ও ডিপার্টমেন্টাল স্টোর',
    labelEn: 'Super Shop & Grocery Store',
    shortBn: 'মুদি ও সুপারশপ',
    shortEn: 'Grocery / Mart',
    descriptionBn: 'বারকোড স্ক্যান POS, নিত্যপণ্য, চাল-ডাল-তেল, বাকি খাতা ও দৈনিক হিসাব',
    descriptionEn: 'Fast barcode POS, FMCG goods, household staples & customer khata',
    defaultSkuPrefix: 'GR',
    defaultUnit: 'pcs',
    defaultWarrantyDays: 0,
    taglineDefault: 'Fresh Grocery & Departmental Super Shop',
    warrantyNoticeDefault: 'Please check goods before leaving the counter. Exchange within 24 hours with memo.',
    brands: ['Pran', 'ACI', 'Teer', 'Fresh', 'Rupchanda', 'Radhuni', 'Unilever', 'Nestle', 'Square', 'Bashundhara', 'Local / Loose', 'Other'],
    categories: ['Rice, Oil & Staples', 'Snacks & Biscuits', 'Beverages & Tea', 'Dairy & Frozen', 'Spices & Masala', 'Soap & Detergent', 'Baby & Hygiene', 'Household'],
    variants: ['250g / Small', '500g / Medium', '1kg / 1L', '2L / 5L', 'Pack / Carton', 'Single Pc', 'Loose'],
    issueTypes: ['Near Expiry', 'Damaged Pack', 'Wrong Item', 'Leakage', 'Quality Issue', 'Return Request'],
    expenseCategories: ['Shop Rent', 'Electricity Bill', 'Transport / Van', 'Polythene / Bags', 'Staff Tea / Food', 'Market Fee', 'Other Expense'],
    navInventoryBn: 'পণ্য ও স্টক তালিকা',
    navInventoryEn: 'Grocery Inventory',
    navDealersBn: 'কাস্টমার বাকি খাতা',
    navDealersEn: 'Customers & Khata',
    navShipmentsBn: 'বাল্ক / ডিপো চালান',
    navShipmentsEn: 'Bulk Shipments',
    navRmaBn: 'রিটার্ন ও এক্সচেঞ্জ',
    navRmaEn: 'Returns & Damage',
    brandLabelBn: 'ব্র্যান্ড',
    brandLabelEn: 'Brand',
    modelLabelBn: 'পণ্যের নাম',
    modelLabelEn: 'Product Name',
    categoryLabelBn: 'ক্যাটাগরি',
    categoryLabelEn: 'Category',
    variantLabelBn: 'ওজন / প্যাক সাইজ',
    variantLabelEn: 'Pack / Weight',
    dealerSingularBn: 'কাস্টমার / পাইকার',
    dealerSingularEn: 'Customer / Party',
    wholesaleTitle: 'WHOLESALE CHALLAN',
    retailTitle: 'CASH MEMO / RECEIPT',
    sampleCsvRows: [
      { sku: 'GR-RUP-5L', barcode: '8944001100511', brand: 'Rupchanda', model: 'Fortified Soyabean Oil', category: 'Rice, Oil & Staples', variant: '2L / 5L', rack: 'G-01', rmb: 0, cost: 815, wholesale: 840, retail: 870, stock: 50, warranty: 0 },
      { sku: 'GR-ACI-SALT', barcode: '8944001100528', brand: 'ACI', model: 'Pure Salt Vacuum Pack', category: 'Rice, Oil & Staples', variant: '1kg / 1L', rack: 'G-03', rmb: 0, cost: 36, wholesale: 39, retail: 42, stock: 120, warranty: 0 },
    ],
  },
  {
    id: 'fashion',
    labelBn: 'ফ্যাশন, গার্মেন্টস ও ফুটওয়্যার',
    labelEn: 'Fashion, Garments & Footwear',
    shortBn: 'ফ্যাশন ও পোশাক',
    shortEn: 'Fashion',
    descriptionBn: 'জামা, প্যান্ট, শাড়ি, জুতা, সাইজ-কালার ভ্যারিয়েন্ট ও এক্সচেঞ্জ হিসাব',
    descriptionEn: 'Clothing, shoes, size/color variants, barcode tags & easy exchanges',
    defaultSkuPrefix: 'FS',
    defaultUnit: 'pcs',
    defaultWarrantyDays: 7,
    taglineDefault: 'Trendy Fashion, Garments & Footwear',
    warrantyNoticeDefault: 'Exchange within 7 days with original price tag & invoice. No cash refund.',
    brands: ['Aarong', 'Yellow', 'Apex', 'Bata', 'Lotto', 'Easy', 'Richman', 'Le Reve', 'Export Quality', 'Local Brand', 'Other'],
    categories: ['Mens Wear', 'Womens Wear', 'Kids Wear', 'Saree / Three-Piece', 'Shoes & Sandals', 'Bags & Belts', 'Accessories', 'Winter Collection'],
    variants: ['S', 'M', 'L', 'XL', 'XXL', 'Free Size', '38 / 39 / 40', '41 / 42 / 43', 'Standard'],
    issueTypes: ['Size Exchange', 'Color Exchange', 'Stitching Defect', 'Wrong Item', 'Damaged Piece', 'Return Request'],
    expenseCategories: ['Showroom Rent', 'Electricity & AC', 'Packaging & Bags', 'Courier / COD Charge', 'Facebook / Ads', 'Staff Conveyance', 'Other Expense'],
    navInventoryBn: 'ড্রেস ও স্টক',
    navInventoryEn: 'Apparel & Stock',
    navDealersBn: 'কাস্টমার ও পাইকার',
    navDealersEn: 'Buyers & Khata',
    navShipmentsBn: 'ফ্যাক্টরি / ইমপোর্ট লট',
    navShipmentsEn: 'Bulk Lots',
    navRmaBn: 'এক্সচেঞ্জ ও রিটার্ন',
    navRmaEn: 'Exchanges & Returns',
    brandLabelBn: 'ব্র্যান্ড',
    brandLabelEn: 'Brand',
    modelLabelBn: 'পোশাক / ডিজাইনের নাম',
    modelLabelEn: 'Item / Design Name',
    categoryLabelBn: 'ক্যাটাগরি',
    categoryLabelEn: 'Category',
    variantLabelBn: 'সাইজ / ভ্যারিয়েন্ট',
    variantLabelEn: 'Size / Variant',
    dealerSingularBn: 'কাস্টমার / পাইকার',
    dealerSingularEn: 'Buyer / Customer',
    wholesaleTitle: 'WHOLESALE GARMENTS CHALLAN',
    retailTitle: 'FASHION SHOWROOM MEMO',
    sampleCsvRows: [
      { sku: 'FS-POLO-NV-L', barcode: '8945001100115', brand: 'Export Quality', model: 'Cotton Polo Shirt Navy', category: 'Mens Wear', variant: 'L', rack: 'R-01', rmb: 0, cost: 340, wholesale: 420, retail: 650, stock: 45, warranty: 7 },
      { sku: 'FS-SND-BLK-41', barcode: '8945001100122', brand: 'Apex', model: 'Leather Casual Loafer', category: 'Shoes & Sandals', variant: '41 / 42 / 43', rack: 'S-04', rmb: 0, cost: 1450, wholesale: 1680, retail: 2290, stock: 18, warranty: 30 },
    ],
  },
  {
    id: 'hardware',
    labelBn: 'হার্ডওয়্যার, ইলেকট্রিক্যাল ও কনস্ট্রাকশন',
    labelEn: 'Hardware, Electrical & Construction',
    shortBn: 'হার্ডওয়্যার',
    shortEn: 'Hardware',
    descriptionBn: 'টুলস, পেইন্ট, তার, পাইপ, স্যানিটারি ও কন্ট্রাক্টর বাকি খাতা',
    descriptionEn: 'Tools, paints, cables, sanitary, pipes & contractor khata',
    defaultSkuPrefix: 'HW',
    defaultUnit: 'pcs',
    defaultWarrantyDays: 30,
    taglineDefault: 'Hardware, Electrical & Building Materials',
    warrantyNoticeDefault: 'Verify quantity & items at delivery. Return unused items within 7 days with bill.',
    brands: ['RFL', 'BRB Cable', 'BBS Cable', 'Super Star', 'Walton', 'Berger', 'Asian Paints', 'Bosch', 'Makita', 'Total', 'Ingco', 'Other'],
    categories: ['Power Tools', 'Hand Tools', 'Cables & Wires', 'Switches & Lights', 'Pipes & Fittings', 'Sanitary', 'Paint & Chemical', 'Nuts, Bolts & Lock'],
    variants: ['Standard', 'Heavy Duty', 'Coil / 100m', '1L / 4L', 'Box / Dozen', 'Original', 'Commercial'],
    issueTypes: ['Defect / Not Working', 'Wrong Size', 'Transit Damaged', 'Leakage / Broken', 'Short Quantity', 'Return Request'],
    expenseCategories: ['Shop Rent', 'Godown Rent', 'Electricity Bill', 'Transport / Truck', 'Labor / Loading', 'Other Expense'],
    navInventoryBn: 'মাল ও স্টক তালিকা',
    navInventoryEn: 'Hardware Stock',
    navDealersBn: 'কন্ট্রাক্টর ও বাকি খাতা',
    navDealersEn: 'Parties & Khata',
    navShipmentsBn: 'বাল্ক / ইমপোর্ট লট',
    navShipmentsEn: 'Import Lots',
    navRmaBn: 'রিটার্ন ও ওয়ারেন্টি',
    navRmaEn: 'Returns & Claims',
    brandLabelBn: 'কোম্পানি / ব্র্যান্ড',
    brandLabelEn: 'Brand',
    modelLabelBn: 'পণ্যের নাম ও সাইজ',
    modelLabelEn: 'Item Name & Spec',
    categoryLabelBn: 'ক্যাটাগরি',
    categoryLabelEn: 'Category',
    variantLabelBn: 'সাইজ / গ্রেড',
    variantLabelEn: 'Grade / Pack',
    dealerSingularBn: 'কন্ট্রাক্টর / পার্টি',
    dealerSingularEn: 'Contractor / Party',
    wholesaleTitle: 'WHOLESALE CHALLAN',
    retailTitle: 'CASH MEMO',
    sampleCsvRows: [
      { sku: 'HW-BRB-1.5', barcode: '8946001100011', brand: 'BRB Cable', model: 'House Wire 1.5 RM Red', category: 'Cables & Wires', variant: 'Coil / 100m', rack: 'W-02', rmb: 0, cost: 2450, wholesale: 2680, retail: 2900, stock: 30, warranty: 365 },
      { sku: 'HW-ING-DRILL', barcode: '8946001100028', brand: 'Ingco', model: 'Impact Drill 680W', category: 'Power Tools', variant: 'Heavy Duty', rack: 'T-05', rmb: 0, cost: 2600, wholesale: 2950, retail: 3450, stock: 12, warranty: 180 },
    ],
  },
  {
    id: 'cosmetics',
    labelBn: 'কসমেটিকস, বিউটি ও স্কিনকেয়ার',
    labelEn: 'Cosmetics, Beauty & Skincare',
    shortBn: 'কসমেটিকস',
    shortEn: 'Cosmetics',
    descriptionBn: 'স্কিনকেয়ার, মেকআপ, পারফিউম, অথেনটিক ব্যাচ ও অনলাইন/শপ বিক্রয়',
    descriptionEn: 'Skincare, makeup, perfumes, authentic imports & retail/wholesale POS',
    defaultSkuPrefix: 'CS',
    defaultUnit: 'pcs',
    defaultWarrantyDays: 0,
    taglineDefault: 'Authentic Cosmetics, Skincare & Beauty',
    warrantyNoticeDefault: 'Opened cosmetics/skincare cannot be returned or exchanged.',
    brands: ['Loreal', 'Garnier', 'Nivea', 'Dove', 'Vaseline', 'The Ordinary', 'CeraVe', 'Cosrx', 'Maybelline', 'Fogg', 'Pond’s', 'Other'],
    categories: ['Skincare', 'Face Wash & Cream', 'Makeup', 'Hair Care', 'Perfume & Body Spray', 'Lip & Nail', 'Combo / Gift Box', 'Accessories'],
    variants: ['50ml / Small', '100ml / Regular', '200ml / Large', 'Authentic Imported', 'Local Original', 'Pack / Set'],
    issueTypes: ['Near Expiry', 'Leakage / Broken', 'Wrong Shade', 'Damaged Box', 'Return Request'],
    expenseCategories: ['Shop Rent', 'Electricity Bill', 'Courier / Packaging', 'Facebook / Marketing', 'Staff Salary', 'Other Expense'],
    navInventoryBn: 'প্রোডাক্ট ও স্টক',
    navInventoryEn: 'Beauty Stock',
    navDealersBn: 'কাস্টমার ও রিসেলার',
    navDealersEn: 'Resellers & Khata',
    navShipmentsBn: 'ইমপোর্ট শিপমেন্ট',
    navShipmentsEn: 'Import Lots',
    navRmaBn: 'রিটার্ন ও ড্যামেজ',
    navRmaEn: 'Returns & Damage',
    brandLabelBn: 'ব্র্যান্ড',
    brandLabelEn: 'Brand',
    modelLabelBn: 'প্রোডাক্ট ও শেড/সাইজ',
    modelLabelEn: 'Product & Shade',
    categoryLabelBn: 'ক্যাটাগরি',
    categoryLabelEn: 'Category',
    variantLabelBn: 'সাইজ / অরিজিন',
    variantLabelEn: 'Size / Origin',
    dealerSingularBn: 'কাস্টমার / রিসেলার',
    dealerSingularEn: 'Customer / Reseller',
    wholesaleTitle: 'WHOLESALE COSMETICS BILL',
    retailTitle: 'BEAUTY CASH MEMO',
    sampleCsvRows: [
      { sku: 'CS-CRV-FO100', barcode: '8947001100211', brand: 'CeraVe', model: 'Foaming Facial Cleanser', category: 'Face Wash & Cream', variant: 'Authentic Imported', rack: 'C-01', rmb: 0, cost: 1450, wholesale: 1680, retail: 2150, stock: 24, warranty: 0 },
      { sku: 'CS-FOG-BLK', barcode: '8947001100228', brand: 'Fogg', model: 'Body Spray Royal 120ml', category: 'Perfume & Body Spray', variant: '100ml / Regular', rack: 'C-06', rmb: 0, cost: 240, wholesale: 270, retail: 320, stock: 60, warranty: 0 },
    ],
  },
  {
    id: 'computer',
    labelBn: 'কম্পিউটার, আইটি ও সিসিটিভি স্টোর',
    labelEn: 'Computer, IT & CCTV Store',
    shortBn: 'কম্পিউটার ও আইটি',
    shortEn: 'Computer / IT',
    descriptionBn: 'ল্যাপটপ, SSD, RAM, প্রিন্টার, রাউটার, সিসিটিভি ও ওয়ারেন্টি সাপোর্ট',
    descriptionEn: 'Laptops, SSD/RAM, routers, CCTV cameras & warranty claims',
    defaultSkuPrefix: 'IT',
    defaultUnit: 'pcs',
    defaultWarrantyDays: 365,
    taglineDefault: 'Computer, Networking & CCTV Solutions',
    warrantyNoticeDefault: 'Warranty requires intact serial sticker & invoice. No burn/liquid/physical damage.',
    brands: ['HP', 'Dell', 'Lenovo', 'Asus', 'TP-Link', 'Hikvision', 'Dahua', 'Kingston', 'Adata', 'Logitech', 'A4Tech', 'Epson', 'Other'],
    categories: ['RAM / SSD / HDD', 'Keyboard & Mouse', 'Router & Networking', 'CCTV & NVR', 'Monitor & Display', 'Printer & Toner', 'Power Supply / UPS', 'Cables & Adapter'],
    variants: ['Official 1Y', 'Official 2Y', 'Official 3Y', 'OEM / Bulk', 'Standard', 'Pro'],
    issueTypes: ['Not Detected', 'Dead / No Power', 'Slow / Bad Sector', 'Flickering / Line', 'Transit Broken', 'Wrong Model'],
    expenseCategories: ['Shop Rent', 'Electricity Bill', 'Courier / Transport', 'Technician Fee', 'Service Expense', 'Other Expense'],
    navInventoryBn: 'আইটি স্টক ও ক্যাটালগ',
    navInventoryEn: 'IT Stock & SKUs',
    navDealersBn: 'কর্পোরেট ও ডিলার',
    navDealersEn: 'Dealers & Khata',
    navShipmentsBn: 'ইমপোর্ট শিপমেন্ট',
    navShipmentsEn: 'Import Lots',
    navRmaBn: 'ওয়ারেন্টি ও RMA',
    navRmaEn: 'Warranty & RMA',
    brandLabelBn: 'ব্র্যান্ড',
    brandLabelEn: 'Brand',
    modelLabelBn: 'মডেল / স্পেসিফিকেশন',
    modelLabelEn: 'Model / Spec',
    categoryLabelBn: 'ক্যাটাগরি',
    categoryLabelEn: 'Category',
    variantLabelBn: 'ওয়ারেন্টি / গ্রেড',
    variantLabelEn: 'Warranty / Tier',
    dealerSingularBn: 'ডিলার / ক্লায়েন্ট',
    dealerSingularEn: 'Dealer / Client',
    wholesaleTitle: 'WHOLESALE IT CHALLAN',
    retailTitle: 'TAX INVOICE / MEMO',
    sampleCsvRows: [
      { sku: 'IT-TPL-WR840', barcode: '8948001100119', brand: 'TP-Link', model: 'TL-WR840N 300Mbps Router', category: 'Router & Networking', variant: 'Official 1Y', rack: 'N-01', rmb: 0, cost: 1080, wholesale: 1220, retail: 1450, stock: 35, warranty: 365 },
      { sku: 'IT-HIK-2MP', barcode: '8948001100126', brand: 'Hikvision', model: 'ColorVu 2MP Dome Camera', category: 'CCTV & NVR', variant: 'Official 1Y', rack: 'V-03', rmb: 0, cost: 1750, wholesale: 1980, retail: 2350, stock: 22, warranty: 365 },
    ],
  },
  {
    id: 'auto_parts',
    labelBn: 'অটো / বাইক পার্টস ও লুব্রিক্যান্ট',
    labelEn: 'Auto / Bike Parts & Lubricant',
    shortBn: 'বাইক/অটো পার্টস',
    shortEn: 'Auto Parts',
    descriptionBn: 'মোটরসাইকেল ও গাড়ির পার্টস, মবিল, ব্যাটারি, টায়ার ও গ্যারেজ বাকি খাতা',
    descriptionEn: 'Motorcycle/car spares, engine oil, batteries & workshop khata',
    defaultSkuPrefix: 'AP',
    defaultUnit: 'pcs',
    defaultWarrantyDays: 30,
    taglineDefault: 'Genuine Bike & Auto Parts & Lubricants',
    warrantyNoticeDefault: 'Electrical parts have no warranty once installed. Keep invoice for exchange.',
    brands: ['Honda', 'Yamaha', 'Bajaj', 'TVS', 'Suzuki', 'Hero', 'Motul', 'Shell', 'Mobil', 'MRF', 'Hamko', 'Other'],
    categories: ['Engine Oil / Mobil', 'Brake & Clutch', 'Chain & Sprocket', 'Filter & Plug', 'Electrical & Light', 'Tyre & Tube', 'Battery', 'Body & Accessories'],
    variants: ['Genuine OEM', 'A-Grade', '10W-40 / 1L', '20W-50 / 1L', 'Set / Pair', 'Single Pc'],
    issueTypes: ['Wrong Model', 'Fitting Issue', 'Leakage', 'Damaged', 'Manufacturing Defect', 'Return Request'],
    expenseCategories: ['Shop Rent', 'Electricity Bill', 'Transport / Delivery', 'Mechanic Tea', 'Other Expense'],
    navInventoryBn: 'পার্টস ও স্টক',
    navInventoryEn: 'Parts & Stock',
    navDealersBn: 'গ্যারেজ ও ডিলার খাতা',
    navDealersEn: 'Garages & Khata',
    navShipmentsBn: 'ইমপোর্ট / বাল্ক লট',
    navShipmentsEn: 'Import Lots',
    navRmaBn: 'রিটার্ন ও ওয়ারেন্টি',
    navRmaEn: 'Returns & Claims',
    brandLabelBn: 'ব্র্যান্ড / মডেল গ্রুপ',
    brandLabelEn: 'Brand',
    modelLabelBn: 'পার্টস নাম ও বাইক মডেল',
    modelLabelEn: 'Part Name & Compatibility',
    categoryLabelBn: 'ক্যাটাগরি',
    categoryLabelEn: 'Category',
    variantLabelBn: 'কোয়ালিটি / গ্রেড',
    variantLabelEn: 'Grade / Size',
    dealerSingularBn: 'গ্যারেজ / মেকানিক',
    dealerSingularEn: 'Garage / Dealer',
    wholesaleTitle: 'WHOLESALE PARTS CHALLAN',
    retailTitle: 'AUTO PARTS CASH MEMO',
    sampleCsvRows: [
      { sku: 'AP-MOT-7100', barcode: '8949001100018', brand: 'Motul', model: '7100 4T 10W-40 1L Synthetic', category: 'Engine Oil / Mobil', variant: '10W-40 / 1L', rack: 'O-01', rmb: 0, cost: 1180, wholesale: 1290, retail: 1450, stock: 40, warranty: 0 },
      { sku: 'AP-YAM-BP', barcode: '8949001100025', brand: 'Yamaha', model: 'R15 V3 Front Brake Pad', category: 'Brake & Clutch', variant: 'Genuine OEM', rack: 'B-07', rmb: 0, cost: 650, wholesale: 780, retail: 950, stock: 25, warranty: 0 },
    ],
  },
  {
    id: 'general',
    labelBn: 'জেনারেল পাইকারি ও খুচরা ব্যবসা',
    labelEn: 'General Wholesale & Retail Business',
    shortBn: 'জেনারেল বিজনেস',
    shortEn: 'General Trade',
    descriptionBn: 'যে কোনো পাইকারি, খুচরা, শোরুম বা ট্রেডিং ব্যবসার সম্পূর্ণ হিসাব',
    descriptionEn: 'Flexible inventory, POS billing, due ledger & CSV tools for any trade',
    defaultSkuPrefix: 'GEN',
    defaultUnit: 'pcs',
    defaultWarrantyDays: 0,
    taglineDefault: 'Wholesale & Retail Business Store',
    warrantyNoticeDefault: 'Please verify items before leaving the counter. Keep memo for returns.',
    brands: ['General', 'Imported', 'Local', 'Standard', 'Premium', 'Other'],
    categories: ['General Goods', 'Fast Moving', 'Wholesale Pack', 'Retail Item', 'Accessories', 'Services', 'Other'],
    variants: ['Standard', 'Regular', 'Premium', 'Small', 'Medium', 'Large', 'Pack / Box'],
    issueTypes: ['Damaged Item', 'Wrong Item', 'Quality Issue', 'Short Quantity', 'Return Request'],
    expenseCategories: ['Shop Rent', 'Electricity Bill', 'Transport / Courier', 'Staff Expense', 'Marketing', 'Other Expense'],
    navInventoryBn: 'প্রোডাক্ট ও স্টক',
    navInventoryEn: 'Products & Stock',
    navDealersBn: 'কাস্টমার ও বাকি খাতা',
    navDealersEn: 'Customers & Khata',
    navShipmentsBn: 'ইমপোর্ট / বাল্ক শিপমেন্ট',
    navShipmentsEn: 'Bulk Imports',
    navRmaBn: 'রিটার্ন ও ওয়ারেন্টি',
    navRmaEn: 'Returns & Claims',
    brandLabelBn: 'ব্র্যান্ড / গ্রুপ',
    brandLabelEn: 'Brand / Group',
    modelLabelBn: 'প্রোডাক্টের নাম',
    modelLabelEn: 'Product Name',
    categoryLabelBn: 'ক্যাটাগরি',
    categoryLabelEn: 'Category',
    variantLabelBn: 'সাইজ / গ্রেড / ধরন',
    variantLabelEn: 'Variant / Grade',
    dealerSingularBn: 'কাস্টমার / পার্টি',
    dealerSingularEn: 'Customer / Party',
    wholesaleTitle: 'WHOLESALE MEMO / CHALLAN',
    retailTitle: 'CASH MEMO / INVOICE',
    sampleCsvRows: [
      { sku: 'GEN-001', barcode: '8940001100015', brand: 'General', model: 'Sample Wholesale Item', category: 'General Goods', variant: 'Standard', rack: 'A-01', rmb: 0, cost: 500, wholesale: 600, retail: 750, stock: 50, warranty: 0 },
      { sku: 'GEN-002', barcode: '8940001100022', brand: 'Premium', model: 'Sample Retail Item', category: 'Retail Item', variant: 'Pack / Box', rack: 'A-02', rmb: 0, cost: 1200, wholesale: 1400, retail: 1750, stock: 25, warranty: 30 },
    ],
  },
];

export function getBusinessPreset(businessType?: string): BusinessPreset {
  return BUSINESS_PRESETS.find((p) => p.id === businessType) || BUSINESS_PRESETS[0];
}

const PRESET_HI_UR: Record<
  BusinessType,
  {
    labelHi: string;
    labelUr: string;
    shortHi: string;
    shortUr: string;
    descHi: string;
    descUr: string;
  }
> = {
  mobile_parts: {
    labelHi: 'मोबाइल टच, डिस्प्ले और पार्ट्स',
    labelUr: 'موبائل ٹچ، ڈسپلے اور پارٹس',
    shortHi: 'मोबाइल पार्ट्स',
    shortUr: 'موبائل پارٹس',
    descHi: 'डिस्प्ले, टच ग्लास, OLED, फ्लेक्स, इम्पोर्ट कारगो और RMA वारंटी',
    descUr: 'ڈسپلے، ٹچ گلاس، OLED، فلیکس، امپورٹ کارگو اور RMA وارنٹی',
  },
  electronics: {
    labelHi: 'इलेक्ट्रॉनिक्स, गैजेट और अप्लायंसेज',
    labelUr: 'الیکٹرانکس، گیجٹس اور اپلائنسز',
    shortHi: 'इलेक्ट्रॉनिक्स',
    shortUr: 'الیکٹرانکس',
    descHi: 'टीवी, चार्जर, ईयरबड, स्पीकर और सीरियल वारंटी ट्रैकिंग',
    descUr: 'ٹی وی، چارجر، ایئربڈز، اسپیکر اور سیریل وارنٹی ٹریکنگ',
  },
  pharmacy: {
    labelHi: 'फ़ार्मेसी और मेडिकल स्टोर',
    labelUr: 'فارمیسی اور میڈیکل اسٹور',
    shortHi: 'फ़ार्मेसी',
    shortUr: 'فارمیسی',
    descHi: 'दवाइयां, बैच, एक्सपायरी अलर्ट, जेनेरिक और सप्लायर खाता',
    descUr: 'ادویات، بیچ، ایکسپائری الرٹ، جینرک اور سپلائر کھاتہ',
  },
  grocery: {
    labelHi: 'किराना, सुपरशॉप और डिपार्टमेंटल स्टोर',
    labelUr: 'کریانہ، سپر شاپ اور ڈیپارٹمنٹل اسٹور',
    shortHi: 'किराना',
    shortUr: 'کریانہ',
    descHi: 'चावल, तेल, FMCG, बारकोड POS और तेज़ खुदरा बिलिंग',
    descUr: 'چاول، تیل، FMCG، بارکوڈ POS اور تیز ریٹیل بلنگ',
  },
  fashion: {
    labelHi: 'फ़ैशन, कपड़े और बुटीक',
    labelUr: 'فیشن، کپڑے اور بوتیک',
    shortHi: 'फ़ैशन',
    shortUr: 'فیشن',
    descHi: 'साइज़, रंग, कलेक्शन, थोक लॉट और शोरूम POS',
    descUr: 'سائز، رنگ، کلیکشن، ہول سیل لاٹ اور شوروم POS',
  },
  hardware: {
    labelHi: 'हार्डवेयर, पेंट और इलेक्ट्रिक',
    labelUr: 'ہارڈویئر، پینٹ اور الیکٹرک',
    shortHi: 'हार्डवेयर',
    shortUr: 'ہارڈویئر',
    descHi: 'टूल्स, तार, पेंट, प्लंबिंग और ठेकेदार बकाया खाता',
    descUr: 'ٹولز، تار، پینٹ، پلمبنگ اور کنٹریکٹر ادھار کھاتہ',
  },
  cosmetics: {
    labelHi: 'कॉस्मेटिक्स और ब्यूटी प्रोडक्ट्स',
    labelUr: 'کاسمیٹکس اور بیوٹی پراڈکٹس',
    shortHi: 'कॉस्मेटिक्स',
    shortUr: 'کاسمیٹکس',
    descHi: 'स्किनकेयर, परफ्यूम, बैच एक्सपायरी और बारकोड सेलिंग',
    descUr: 'اسکن کیئر، پرفیوم، بیچ ایکسپائری اور بارکوڈ سیلنگ',
  },
  computer: {
    labelHi: 'कंप्यूटर, लैपटॉप और CCTV',
    labelUr: 'کمپیوٹر، لیپ ٹاپ اور CCTV',
    shortHi: 'कंप्यूटर और IT',
    shortUr: 'کمپیوٹر اور IT',
    descHi: 'लैपटॉप, RAM/SSD, राउटर, सीरियल वारंटी और RMA ट्रैकिंग',
    descUr: 'لیپ ٹاپ، RAM/SSD، راؤٹر، سیریل وارنٹی اور RMA ٹریکنگ',
  },
  auto_parts: {
    labelHi: 'ऑटो और बाइक स्पेयर पार्ट्स',
    labelUr: 'آٹو اور بائیک اسپیئر پارٹس',
    shortHi: 'ऑटो पार्ट्स',
    shortUr: 'آٹو پارٹس',
    descHi: 'इंजन ऑयल, ब्रेक पैड, OEM ग्रेड और गैराज खाता',
    descUr: 'انجن آئل، بریک پیڈ، OEM گریڈ اور گیراج کھاتہ',
  },
  general: {
    labelHi: 'जनरल थोक और रिटेल व्यवसाय',
    labelUr: 'جنرل ہول سیل اور ریٹیل کاروبار',
    shortHi: 'जनरल ट्रेड',
    shortUr: 'جنرل ٹریڈ',
    descHi: 'किसी भी थोक, रिटेल या ट्रेडिंग बिज़नेस के लिए संपूर्ण ERP',
    descUr: 'کسی بھی ہول سیل، ریٹیل یا ٹریڈنگ کاروبار کے لیے مکمل ERP',
  },
};

export function getPresetLabel(preset: BusinessPreset, lang: string): string {
  if (lang === 'bn') return preset.labelBn;
  if (lang === 'hi') return PRESET_HI_UR[preset.id]?.labelHi || preset.labelEn;
  if (lang === 'ur') return PRESET_HI_UR[preset.id]?.labelUr || preset.labelEn;
  return preset.labelEn;
}

export function getPresetShort(preset: BusinessPreset, lang: string): string {
  if (lang === 'bn') return preset.shortBn;
  if (lang === 'hi') return PRESET_HI_UR[preset.id]?.shortHi || preset.shortEn;
  if (lang === 'ur') return PRESET_HI_UR[preset.id]?.shortUr || preset.shortEn;
  return preset.shortEn;
}

export function getPresetDescription(preset: BusinessPreset, lang: string): string {
  if (lang === 'bn') return preset.descriptionBn;
  if (lang === 'hi') return PRESET_HI_UR[preset.id]?.descHi || preset.descriptionEn;
  if (lang === 'ur') return PRESET_HI_UR[preset.id]?.descUr || preset.descriptionEn;
  return preset.descriptionEn;
}
