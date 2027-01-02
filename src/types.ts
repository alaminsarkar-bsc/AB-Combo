import type { Timestamp } from 'firebase/firestore';

export type UserRole = 'admin' | 'staff';
export type LangCode = 'bn' | 'en' | 'hi' | 'ur';
export type CountryCode = 'BD' | 'IN' | 'PK' | 'OTHER';
export type ImportOriginCode = 'CN' | 'IN' | 'BD' | 'PK' | 'AE' | 'TH' | 'LOCAL' | 'OTHER';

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

export type PartType = string;
export type QualityGrade = string;

export type DealerTier = 'District Wholesale' | 'Sub-Dealer' | 'Technician';

export type PaymentMethod =
  | 'Cash'
  | 'bKash'
  | 'Nagad'
  | 'Rocket'
  | 'UPI'
  | 'Paytm / PhonePe'
  | 'JazzCash'
  | 'Easypaisa'
  | 'Bank Transfer'
  | 'Card'
  | 'Due / Credit'
  | 'Mixed';

export type LedgerPaymentMethod =
  | 'Cash'
  | 'bKash'
  | 'Nagad'
  | 'Rocket'
  | 'UPI'
  | 'JazzCash'
  | 'Easypaisa'
  | 'Bank Transfer'
  | 'Courier Condition';

export type ShippingMode = 'Air Express' | 'Air Cargo' | 'Sea Freight' | 'Hand Carry';
export type ShipmentStatus = 'ordered' | 'in_transit' | 'customs' | 'received';

export type RmaIssueType = string;

export type RmaResolution = 'pending' | 'replaced' | 'credited' | 'china_return' | 'rejected';

export type PaidShopPlan = 'starter' | 'yearly_pro' | 'business_pro';
export type ShopPlan = 'owner_lifetime' | PaidShopPlan | 'trial';
export type BillingCycle = 'monthly' | 'yearly';
export type ShopStatus = 'pending' | 'active' | 'expired' | 'suspended';
export type LicenseStatus = 'unused' | 'used' | 'revoked';

export type PlatformPaymentAccountType = 'Personal' | 'Merchant' | 'Agent' | 'Bank' | 'UPI / ID';

export interface PlatformPaymentAccount {
  id: string;
  provider: string;
  accountType: PlatformPaymentAccountType;
  accountNumber: string;
  accountName?: string;
  note?: string;
  enabled: boolean;
}

export interface PlatformPaymentConfig {
  accounts: PlatformPaymentAccount[];
  instructions?: string;
  updatedBy: string;
  updatedAt?: Timestamp;
}

export interface ShopTenant {
  shopId: string;
  shopName: string;
  ownerUid: string;
  ownerName: string;
  ownerEmail: string;
  phone: string;
  district: string;
  address?: string;
  businessType?: BusinessType;
  countryCode?: CountryCode;
  currencyCode?: string;
  currencySymbol?: string;
  plan: ShopPlan;
  billingCycle?: BillingCycle;
  requestedPlan?: PaidShopPlan;
  requestedCycle?: BillingCycle;
  status: ShopStatus;
  licenseKey?: string;
  paymentMethod?: string;
  paymentTrxId?: string;
  annualFeeBdt: number;
  referralCode?: string;
  referredByCode?: string;
  commissionEarnedBdt?: number;
  commissionPaidBdt?: number;
  referralCount?: number;
  activatedAt?: Timestamp;
  expiresAt: Timestamp;
  createdAt?: Timestamp;
  updatedAt?: Timestamp;
}

export interface LicenseKey {
  keyCode: string;
  durationDays: number;
  plan: PaidShopPlan | 'trial';
  status: LicenseStatus;
  priceBdt: number;
  issuedNote?: string;
  redeemedByOrgId?: string;
  redeemedByUid?: string;
  createdBy: string;
  createdAt?: Timestamp;
  redeemedAt?: Timestamp;
}

export interface UserProfile {
  uid: string;
  email: string;
  displayName: string;
  role: UserRole;
  designation?: string;
  assignedBranchId?: string;
  assignedBranchName?: string;
  photoUrl?: string;
  bio?: string;
  phone?: string;
  location?: string;
  active: boolean;
  orgId: string;
  createdAt?: Timestamp;
  updatedAt?: Timestamp;
}

export interface StaffInvite {
  id: string;
  orgId: string;
  email: string;
  role: UserRole;
  designation?: string;
  assignedBranchId?: string;
  assignedBranchName?: string;
  invitedBy: string;
  createdAt?: Timestamp;
}

export interface StoreSettings {
  orgId: string;
  businessType?: BusinessType;
  shopName: string;
  shopNameBn?: string;
  tagline?: string;
  address: string;
  phone: string;
  tradeLicense?: string;
  defaultRmbRate: number;
  warrantyNotice?: string;
  nextMemoSeq: number;
  memoPrefix?: string;
  wholesaleMemoTitle?: string;
  retailMemoTitle?: string;
  memoFooterText?: string;
  paymentBkashNagad?: string;
  signLeftLabel?: string;
  signRightLabel?: string;
  vatEnabled?: boolean;
  vatPercent?: number;
  vatLabel?: string;
  subDealerDiscountPct?: number;
  technicianDiscountPct?: number;
  loyaltyEnabled?: boolean;
  loyaltySpendPerPoint?: number;
  loyaltyPointValueBdt?: number;
  installmentEnabled?: boolean;
  countryCode?: CountryCode;
  currencyCode?: string;
  currencySymbol?: string;
  phoneDialCode?: string;
  defaultImportCountry?: ImportOriginCode;
  defaultImportCurrency?: string;
  defaultImportRate?: number;
  minMarginPercent?: number;
  blockBelowCostSale?: boolean;
  requireAdminPinForLowMargin?: boolean;
  adminOverridePinHash?: string;
  updatedBy: string;
  updatedAt?: Timestamp;
}

export interface Product {
  id: string;
  orgId: string;
  sku: string;
  barcode: string;
  brand: string;
  modelName: string;
  partType: PartType;
  qualityGrade: QualityGrade;
  colorVariant?: string;
  rackLocation?: string;
  chinaPriceRmb: number;
  landedCostBdt: number;
  wholesalePrice: number;
  dealerMinPrice?: number;
  retailPrice: number;
  stockQty: number;
  damagedQty: number;
  reorderLevel: number;
  warrantyDays: number;
  batchNo?: string;
  expiryDate?: string;
  trackSerial?: boolean;
  supplierName?: string;
  branchStocks?: Record<string, number>;
  baseUnit?: string;
  purchaseUnit?: string;
  unitConversionFactor?: number;
  batches?: ProductBatch[];
  availableSerials?: string[];
  createdBy: string;
  createdAt?: Timestamp;
  updatedAt?: Timestamp;
}

export interface ProductBatch {
  id: string;
  batchNo: string;
  expiryDate?: string;
  qty: number;
  unitCostBdt?: number;
  receivedAt?: string;
}

export interface Dealer {
  id: string;
  orgId: string;
  name: string;
  shopName: string;
  phone: string;
  district: string;
  address?: string;
  preferredCourier?: string;
  tier: DealerTier;
  creditLimit: number;
  currentDue: number;
  totalPurchased: number;
  dueDate?: string;
  loyaltyPoints?: number;
  lastRemindedAt?: Timestamp;
  createdBy: string;
  createdAt?: Timestamp;
  updatedAt?: Timestamp;
}

export interface SaleMemoItem {
  productId: string;
  sku: string;
  barcode: string;
  modelName: string;
  brand: string;
  qualityGrade: QualityGrade;
  partType: PartType;
  qty: number;
  unitPrice: number;
  landedCost: number;
  lineTotal: number;
  warrantyDays: number;
  serialNo?: string;
  batchId?: string;
  batchNo?: string;
  unitLabel?: string;
  unitFactor?: number;
  bundleName?: string;
}

export interface SaleMemo {
  id: string;
  orgId: string;
  memoNo: string;
  saleType: 'wholesale' | 'retail';
  branchId?: string;
  branchName?: string;
  customerId?: string;
  customerName: string;
  customerShop?: string;
  customerPhone?: string;
  district?: string;
  courierName?: string;
  courierSlipNo?: string;
  cartonCount?: number;
  courierConditionAmount?: number;
  codStatus?: CodStatus;
  codGrossReceived?: number;
  codDeliveryCharge?: number;
  codFeeCharge?: number;
  codReturnCharge?: number;
  codOtherCharge?: number;
  codNetReceived?: number;
  codSettlementId?: string;
  codSettledAt?: string;
  codNotes?: string;
  items: SaleMemoItem[];
  subtotal: number;
  discount: number;
  vatPercent?: number;
  vatAmount?: number;
  loyaltyPointsEarned?: number;
  loyaltyPointsRedeemed?: number;
  loyaltyDiscountAmount?: number;
  courierCharge: number;
  previousDue: number;
  grandTotal: number;
  paidAmount: number;
  dueAmount: number;
  totalLandedCost: number;
  paymentMethod: PaymentMethod;
  paymentStatus: 'paid' | 'partial' | 'due' | 'returned';
  installmentPlan?: SaleInstallmentPlan;
  notes?: string;
  createdBy: string;
  createdByName?: string;
  createdAt?: Timestamp;
  updatedAt?: Timestamp;
}

export type InstallmentFrequency = 'weekly' | 'biweekly' | 'monthly';
export type InstallmentCalcMode = 'zero' | 'flat' | 'reducing' | 'fixed_fee';

export interface InstallmentRow {
  no: number;
  dueDate: string; // YYYY-MM-DD
  amount: number;
  paidAmount: number;
  lateFeePaid?: number;
  paidDate?: string; // YYYY-MM-DD
  paymentMethod?: LedgerPaymentMethod;
  note?: string;
}

export interface SaleInstallmentPlan {
  frequency: InstallmentFrequency;
  calcMode?: InstallmentCalcMode;
  count: number;
  startDate: string; // YYYY-MM-DD
  serviceChargePct: number;
  serviceChargeAmount: number;
  fixedFeeAmount?: number;
  graceDays?: number;
  lateFeeAmount?: number;
  principalDue: number;
  totalPayableDue: number;
  agreementRef?: string;
  customerNid?: string;
  customerAddress?: string;
  guarantorName?: string;
  guarantorPhone?: string;
  guarantorRelation?: string;
  guarantorNid?: string;
  rows: InstallmentRow[];
}

export interface ShipmentItem {
  productId: string;
  sku: string;
  modelName: string;
  qualityGrade: QualityGrade;
  qtyOrdered: number;
  qtyReceived: number;
  qtyDamaged: number;
  unitRmb: number;
  allocatedCostBdt: number;
}

export interface ChinaShipment {
  id: string;
  orgId: string;
  shipmentNo: string;
  supplierName: string;
  supplierCity?: string;
  shippingMode: ShippingMode;
  cargoAgent?: string;
  originCountry?: ImportOriginCode;
  importCurrency?: string;
  rmbRate: number;
  weightKg: number;
  freightCostBdt: number;
  customsOtherBdt: number;
  totalGoodsRmb: number;
  totalLandedBdt: number;
  status: ShipmentStatus;
  items: ShipmentItem[];
  notes?: string;
  createdBy: string;
  createdAt?: Timestamp;
  updatedAt?: Timestamp;
}

export interface RmaClaim {
  id: string;
  orgId: string;
  claimNo: string;
  memoNo?: string;
  dealerId?: string;
  customerName: string;
  productId: string;
  productName: string;
  sku?: string;
  qty: number;
  issueType: RmaIssueType;
  sealIntact: boolean;
  notPasted: boolean;
  resolution: RmaResolution;
  notes?: string;
  createdBy: string;
  createdAt?: Timestamp;
  updatedAt?: Timestamp;
}

export type LedgerEntryType =
  | 'dealer_payment'
  | 'expense'
  | 'cash_adjustment'
  | 'supplier_payment'
  | 'salary_payout'
  | 'partner_withdrawal'
  | 'profit_distribution';

export interface LedgerTransaction {
  id: string;
  orgId: string;
  entryType: LedgerEntryType;
  dealerId?: string;
  dealerName?: string;
  partyId?: string;
  partyName?: string;
  category: string;
  amount: number;
  paymentMethod: LedgerPaymentMethod;
  referenceNo?: string;
  notes?: string;
  createdBy: string;
  createdByName?: string;
  createdAt?: Timestamp;
  updatedAt?: Timestamp;
}

export interface Supplier {
  id: string;
  orgId: string;
  name: string;
  shopName: string;
  phone: string;
  address?: string;
  notes?: string;
  currentDue: number;
  totalPurchased: number;
  paymentDueDate?: string; // YYYY-MM-DD
  createdBy: string;
  createdAt?: Timestamp;
  updatedAt?: Timestamp;
}

export interface LocalPurchaseItem {
  productId: string;
  sku: string;
  modelName: string;
  brand: string;
  qualityGrade: QualityGrade;
  qty: number;
  unitCostBdt: number;
  lineTotal: number;
}

export interface LocalPurchase {
  id: string;
  orgId: string;
  invoiceNo: string;
  supplierId: string;
  supplierName: string;
  items: LocalPurchaseItem[];
  subtotal: number;
  discount: number;
  grandTotal: number;
  paidAmount: number;
  dueAmount: number;
  paymentMethod: LedgerPaymentMethod;
  notes?: string;
  createdBy: string;
  createdByName?: string;
  createdAt?: Timestamp;
  updatedAt?: Timestamp;
}

export type PayrollPayoutType = 'Salary' | 'Advance' | 'Bonus' | 'Commission';

export interface StaffPayroll {
  id: string;
  orgId: string;
  staffUid?: string;
  staffName: string;
  payoutType: PayrollPayoutType;
  monthLabel: string;
  amount: number;
  paymentMethod: LedgerPaymentMethod;
  notes?: string;
  createdBy: string;
  createdByName?: string;
  createdAt?: Timestamp;
  updatedAt?: Timestamp;
}

export interface AuditLog {
  id: string;
  orgId: string;
  actorUid: string;
  actorName: string;
  action: string;
  targetName: string;
  details: string;
  createdAt?: Timestamp;
}

export interface HeldPosBill {
  id: string;
  label: string;
  saleType: 'wholesale' | 'retail';
  selectedDealerId: string;
  retailCustomerName: string;
  retailCustomerPhone: string;
  courierName: string;
  discount: number;
  courierCharge: number;
  notes: string;
  cart: SaleMemoItem[];
  savedAt: string;
}

export type CashShiftLabel = 'Full Day' | 'Morning' | 'Evening';

export interface CashClosing {
  id: string;
  orgId: string;
  closingDate: string;
  shiftLabel: CashShiftLabel;
  openingCash: number;
  cashInflows: number;
  cashOutflows: number;
  expectedCash: number;
  countedCash: number;
  discrepancy: number;
  digitalTotal: number;
  notes?: string;
  closedBy: string;
  closedByName?: string;
  createdAt?: Timestamp;
  updatedAt?: Timestamp;
}

export type BranchType = 'Showroom' | 'Godown' | 'Service Center';

export interface Branch {
  id: string;
  orgId: string;
  name: string;
  branchType: BranchType;
  address?: string;
  phone?: string;
  isDefault: boolean;
  createdBy: string;
  createdAt?: Timestamp;
  updatedAt?: Timestamp;
}

export interface StockTransferItem {
  productId: string;
  sku: string;
  modelName: string;
  brand: string;
  qualityGrade: QualityGrade;
  qty: number;
}

export interface StockTransfer {
  id: string;
  orgId: string;
  transferNo: string;
  fromBranchId: string;
  fromBranchName: string;
  toBranchId: string;
  toBranchName: string;
  items: StockTransferItem[];
  totalQty: number;
  notes?: string;
  createdBy: string;
  createdByName?: string;
  createdAt?: Timestamp;
  updatedAt?: Timestamp;
}

export interface PurchaseReturn {
  id: string;
  orgId: string;
  returnNo: string;
  supplierId: string;
  supplierName: string;
  purchaseInvoiceNo?: string;
  items: LocalPurchaseItem[];
  totalAmount: number;
  refundMode: 'reduce_due' | 'cash_refund';
  paymentMethod: LedgerPaymentMethod;
  notes?: string;
  createdBy: string;
  createdByName?: string;
  createdAt?: Timestamp;
  updatedAt?: Timestamp;
}

// ------------------------------------------------------------------
// Advanced Inventory Management Types
// ------------------------------------------------------------------
export type StockAdjustmentReason =
  | 'stocktake'
  | 'damaged'
  | 'expired'
  | 'theft_loss'
  | 'found'
  | 'manual';

export interface StockAdjustment {
  id: string;
  orgId: string;
  adjustmentNo: string;
  productId: string;
  sku: string;
  modelName: string;
  brand: string;
  systemQty: number;
  countedQty: number;
  varianceQty: number;
  unitCostBdt: number;
  varianceValueBdt: number;
  reason: StockAdjustmentReason;
  notes?: string;
  createdBy: string;
  createdByName?: string;
  createdAt?: Timestamp;
}

export type StockMovementType =
  | 'opening'
  | 'purchase'
  | 'sale'
  | 'sale_return'
  | 'purchase_return'
  | 'transfer_in'
  | 'transfer_out'
  | 'stocktake'
  | 'damage_writeoff'
  | 'shipment_in'
  | 'grn_in'
  | 'bundle_sale';

export interface StockMovement {
  id: string;
  orgId: string;
  productId: string;
  sku: string;
  modelName: string;
  movementType: StockMovementType;
  qtyDelta: number;
  balanceAfter: number;
  referenceNo?: string;
  note?: string;
  actorName?: string;
  createdBy: string;
  createdAt?: Timestamp;
}

export type PurchaseOrderStatus = 'draft' | 'ordered' | 'partial' | 'received' | 'cancelled';

export interface PurchaseOrderItem {
  productId: string;
  sku: string;
  modelName: string;
  brand: string;
  qualityGrade: QualityGrade;
  orderedQty: number;
  receivedQty: number;
  unitCostBdt: number;
}

export interface PurchaseOrder {
  id: string;
  orgId: string;
  poNo: string;
  supplierId: string;
  supplierName: string;
  status: PurchaseOrderStatus;
  items: PurchaseOrderItem[];
  expectedDate?: string;
  totalEstimatedBdt: number;
  notes?: string;
  createdBy: string;
  createdByName?: string;
  createdAt?: Timestamp;
  updatedAt?: Timestamp;
}

export interface BundleComponent {
  productId: string;
  sku: string;
  modelName: string;
  brand: string;
  qty: number;
}

export interface ProductBundle {
  id: string;
  orgId: string;
  name: string;
  sku: string;
  bundlePrice: number;
  retailPrice: number;
  components: BundleComponent[];
  active: boolean;
  notes?: string;
  createdBy: string;
  createdAt?: Timestamp;
  updatedAt?: Timestamp;
}

export type QuotationStatus = 'draft' | 'sent' | 'accepted' | 'converted' | 'cancelled';

export interface Quotation {
  id: string;
  orgId: string;
  quoteNo: string;
  saleType: 'wholesale' | 'retail';
  branchId?: string;
  branchName?: string;
  customerId?: string;
  customerName: string;
  customerShop?: string;
  customerPhone?: string;
  district?: string;
  items: SaleMemoItem[];
  subtotal: number;
  discount: number;
  vatPercent?: number;
  vatAmount?: number;
  courierCharge: number;
  grandTotal: number;
  validUntil?: string;
  status: QuotationStatus;
  convertedMemoNo?: string;
  notes?: string;
  createdBy: string;
  createdByName?: string;
  createdAt?: Timestamp;
  updatedAt?: Timestamp;
}

export type AttendanceStatus = 'present' | 'late' | 'half_day' | 'absent' | 'leave';

export interface StaffAttendance {
  id: string;
  orgId: string;
  staffUid: string;
  staffName: string;
  date: string; // YYYY-MM-DD
  status: AttendanceStatus;
  checkInTime?: string; // HH:MM
  checkOutTime?: string; // HH:MM
  note?: string;
  createdBy: string;
  createdAt?: Timestamp;
  updatedAt?: Timestamp;
}

export interface StaffTarget {
  id: string;
  orgId: string;
  staffUid: string;
  staffName: string;
  month: string; // YYYY-MM
  dailyTargetBdt: number;
  monthlyTargetBdt: number;
  commissionPct: number;
  notes?: string;
  updatedBy: string;
  createdAt?: Timestamp;
  updatedAt?: Timestamp;
}

export interface ExpenseBudget {
  id: string;
  orgId: string;
  month: string; // YYYY-MM
  totalBudgetBdt: number;
  categoryLimits: Record<string, number>;
  notes?: string;
  updatedBy: string;
  createdAt?: Timestamp;
  updatedAt?: Timestamp;
}

export type SaleReturnSettlement = 'reduce_due' | 'cash_refund' | 'store_credit';

export interface SaleReturnItem {
  productId: string;
  sku: string;
  modelName: string;
  brand: string;
  qualityGrade: QualityGrade;
  qty: number;
  unitPrice: number;
  lineTotal: number;
}

export interface SaleReturn {
  id: string;
  orgId: string;
  creditNoteNo: string;
  saleId: string;
  memoNo: string;
  branchId?: string;
  branchName?: string;
  customerId?: string;
  customerName: string;
  customerPhone?: string;
  items: SaleReturnItem[];
  totalAmount: number;
  settlement: SaleReturnSettlement;
  refundMethod?: LedgerPaymentMethod;
  reason?: string;
  notes?: string;
  createdBy: string;
  createdByName?: string;
  createdAt?: Timestamp;
  updatedAt?: Timestamp;
}

export type RecurringFrequency = 'monthly' | 'weekly' | 'yearly';

export interface RecurringExpense {
  id: string;
  orgId: string;
  title: string;
  category: string;
  amount: number;
  paymentMethod: LedgerPaymentMethod;
  frequency: RecurringFrequency;
  nextDueDate: string; // YYYY-MM-DD
  lastPaidDate?: string; // YYYY-MM-DD
  active: boolean;
  notes?: string;
  createdBy: string;
  createdAt?: Timestamp;
  updatedAt?: Timestamp;
}

export const BRANDS = [
  'Samsung',
  'Apple',
  'Xiaomi',
  'Redmi',
  'Vivo',
  'Oppo',
  'Realme',
  'Tecno',
  'Infinix',
  'Itel',
  'OnePlus',
  'Motorola',
  'Symphony',
  'Walton',
] as const;

export const PART_TYPES: PartType[] = [
  'Full Display',
  'Touch Glass',
  'Touch Digitizer',
  'Flex & Sub-Board',
  'Frame / Housing',
  'OCA & Tools',
];

export const QUALITY_GRADES: QualityGrade[] = [
  'Service Pack',
  'Soft OLED',
  'Hard OLED',
  'OG / Diamond',
  'Incell',
  'TFT / Crown',
  'Touch Only',
];

export const COURIERS = [
  'Sundarban Courier',
  'SA Paribahan',
  'Steadfast Courier',
  'RedX Logistics',
  'Pathao Parcel',
  'Janani Express',
  'Korotoa Courier',
  'A.R. Enterprise',
  'Direct Bus / Transport',
  'Shop Pickup',
] as const;

export const BANGLADESH_DISTRICTS = [
  'Dhaka', 'Chattogram', 'Bogura', 'Sylhet', 'Rajshahi', 'Khulna', 'Cumilla',
  'Rangpur', 'Mymensingh', 'Barishal', 'Gazipur', 'Narayanganj', 'Tangail',
  'Jashore', 'Dinajpur', 'Noakhali', 'Feni', 'Brahmanbaria', 'Narsingdi',
  'Sirajganj', 'Pabna', 'Kushtia', 'Faridpur', 'Cox\'s Bazar', 'Chandpur',
  'Jamalpur', 'Kishoreganj', 'Naogaon', 'Natore', 'Satkhira', 'Patuakhali',
  'Bhola', 'Habiganj', 'Moulvibazar', 'Sunamganj', 'Savar', 'Munshiganj',
  'Manikganj', 'Gopalganj', 'Madaripur', 'Shariatpur', 'Rajbari', 'Jhenaidah',
  'Magura', 'Narail', 'Chuadanga', 'Meherpur', 'Bagerhat', 'Pirojpur',
  'Jhalokathi', 'Barguna', 'Netrokona', 'Sherpur', 'Joypurhat', 'Chapainawabganj',
  'Kurigram', 'Gaibandha', 'Lalmonirhat', 'Nilphamari', 'Panchagarh', 'Thakurgaon',
  'Lakshmipur', 'Rangamati', 'Bandarban', 'Khagrachari',
] as const;

export const EXPENSE_CATEGORIES = [
  'Shop Rent',
  'Staff Salary',
  'Electricity & Internet',
  'Packaging & Bubble Wrap',
  'Courier & Local Transport',
  'Customer Hospitality',
  'China Freight Advance',
  'Other Expense',
] as const;

export type PartnerTransactionType =
  | 'investment'
  | 'drawing'
  | 'profit_payout'
  | 'profit_reinvest';

export interface Partner {
  id: string;
  orgId: string;
  name: string;
  phone?: string;
  nidOrRef?: string;
  roleTitle?: string;
  sharePercent: number;
  openingCapital: number;
  totalInvested: number;
  totalWithdrawn: number;
  totalProfitPaid: number;
  totalProfitReinvested: number;
  joinedDate?: string;
  active: boolean;
  notes?: string;
  createdBy: string;
  createdAt?: Timestamp;
  updatedAt?: Timestamp;
}

export interface PartnerTransaction {
  id: string;
  orgId: string;
  partnerId: string;
  partnerName: string;
  txType: PartnerTransactionType;
  amount: number;
  paymentMethod: LedgerPaymentMethod;
  monthLabel?: string;
  referenceNo?: string;
  distributionBatchId?: string;
  syncCashbook: boolean;
  ledgerEntryId?: string;
  notes?: string;
  createdBy: string;
  createdByName?: string;
  createdAt?: Timestamp;
  updatedAt?: Timestamp;
}

export type CodStatus =
  | 'pending'
  | 'in_transit'
  | 'delivered'
  | 'received'
  | 'partial_received'
  | 'returned'
  | 'cancelled';

export interface CourierDealerAdjustment {
  dealerId: string;
  dealerName: string;
  amount: number;
}

export interface CourierSettlement {
  id: string;
  orgId: string;
  batchNo: string;
  courierName: string;
  settlementDate: string;
  referenceNo?: string;
  saleIds: string[];
  parcelCount: number;
  grossCodAmount: number;
  deliveryChargeDeducted: number;
  codChargeDeducted: number;
  returnChargeDeducted: number;
  otherDeduction: number;
  netReceivedAmount: number;
  dealerDueReduced: number;
  dealerAdjustments?: CourierDealerAdjustment[];
  paymentMethod: LedgerPaymentMethod;
  syncCashbook: boolean;
  ledgerEntryIds?: string[];
  notes?: string;
  createdBy: string;
  createdByName?: string;
  createdAt?: Timestamp;
  updatedAt?: Timestamp;
}

// ------------------------------------------------------------------
// Enterprise ERP Governance, Finance & Pricing Types
// ------------------------------------------------------------------

export type PeriodLockStatus = 'locked' | 'reopened';

export interface AccountingPeriodLock {
  id: string;
  orgId: string;
  monthLabel: string; // YYYY-MM
  status: PeriodLockStatus;
  snapshotRevenue: number;
  snapshotExpense: number;
  snapshotNetProfit: number;
  snapshotClosingCash: number;
  reopenReason?: string;
  notes?: string;
  createdBy: string;
  createdByName?: string;
  createdAt?: Timestamp;
  updatedAt?: Timestamp;
}

export type PdcDirection = 'receivable' | 'payable';
export type PdcPartyType = 'dealer' | 'supplier' | 'other';
export type PdcStatus = 'pending' | 'deposited' | 'cleared' | 'bounced' | 'cancelled';

export interface PdcCheque {
  id: string;
  orgId: string;
  direction: PdcDirection;
  partyType: PdcPartyType;
  partyId?: string;
  partyName: string;
  chequeNo: string;
  bankName: string;
  branchName?: string;
  accountNo?: string;
  amount: number;
  issueDate: string; // YYYY-MM-DD
  maturityDate: string; // YYYY-MM-DD
  status: PdcStatus;
  depositMethod: LedgerPaymentMethod;
  syncCashbook: boolean;
  ledgerEntryId?: string;
  clearedDate?: string; // YYYY-MM-DD or ''
  bounceReason?: string;
  notes?: string;
  createdBy: string;
  createdByName?: string;
  createdAt?: Timestamp;
  updatedAt?: Timestamp;
}

export interface ContraEntry {
  id: string;
  orgId: string;
  entryNo: string;
  date: string; // YYYY-MM-DD
  dealerId: string;
  dealerName: string;
  supplierId: string;
  supplierName: string;
  amount: number;
  notes?: string;
  createdBy: string;
  createdByName?: string;
  createdAt?: Timestamp;
  updatedAt?: Timestamp;
}

export type FxContractType = 'LC' | 'TT' | 'Wire' | 'Cash FX' | 'Hundi / Agent';
export type FxContractStatus = 'open' | 'settled' | 'cancelled';

export interface FxContract {
  id: string;
  orgId: string;
  contractNo: string;
  contractType: FxContractType;
  supplierId?: string;
  supplierName: string;
  currencyCode: string; // CNY, USD, INR, AED, EUR, PKR, SAR
  foreignAmount: number;
  bookingRate: number;
  settlementRate: number;
  bookedLocalAmount: number;
  settledLocalAmount: number;
  fxGainLoss: number;
  lcMarginAmount: number;
  bankCharges: number;
  customsDuty: number;
  cnfPortCharges: number;
  totalLandedLocal: number;
  status: FxContractStatus;
  contractDate: string; // YYYY-MM-DD
  settlementDate?: string; // YYYY-MM-DD or ''
  referenceNo?: string;
  shipmentId?: string;
  shipmentNo?: string;
  notes?: string;
  createdBy: string;
  createdByName?: string;
  createdAt?: Timestamp;
  updatedAt?: Timestamp;
}

export type CommissionMetric = 'sales' | 'collection';

export interface CommissionSlab {
  id: string;
  orgId: string;
  name: string;
  metric: CommissionMetric;
  minAmount: number;
  maxAmount: number; // 0 = no upper cap
  ratePercent: number;
  bonusAmount: number;
  active: boolean;
  createdBy: string;
  createdAt?: Timestamp;
  updatedAt?: Timestamp;
}

export type PriceRuleType = 'volume_qty' | 'dealer_tier' | 'product_special';
export type PriceDiscountMode = 'percent' | 'fixed_off' | 'fixed_price';
export type PriceRuleTargetTier = 'All' | DealerTier | 'Retail' | 'VIP';

export interface PriceBookRule {
  id: string;
  orgId: string;
  name: string;
  ruleType: PriceRuleType;
  dealerTier: PriceRuleTargetTier;
  productId?: string;
  productName?: string;
  minQty: number;
  discountMode: PriceDiscountMode;
  value: number;
  active: boolean;
  notes?: string;
  createdBy: string;
  createdAt?: Timestamp;
  updatedAt?: Timestamp;
}


