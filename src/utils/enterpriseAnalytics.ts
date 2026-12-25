import type {
  AccountingPeriodLock,
  CommissionSlab,
  Dealer,
  LedgerTransaction,
  LocalPurchase,
  PdcCheque,
  PriceBookRule,
  Product,
  SaleMemo,
  Supplier,
} from '../types';
import { tsMillis } from '../services/erpService';
import { getLocalYearMonth } from './format';

// ------------------------------------------------------------------
// 1. Period Lock Helper
// ------------------------------------------------------------------
export function isMonthLocked(
  periodLocks: AccountingPeriodLock[],
  dateOrYearMonth: string | Date | number
): AccountingPeriodLock | null {
  let monthLabel = '';
  if (typeof dateOrYearMonth === 'string') {
    monthLabel = dateOrYearMonth.slice(0, 7);
  } else {
    monthLabel = getLocalYearMonth(dateOrYearMonth);
  }
  if (!/^\d{4}-\d{2}$/.test(monthLabel)) return null;
  return (
    periodLocks.find((l) => l.monthLabel === monthLabel && l.status === 'locked') || null
  );
}

// ------------------------------------------------------------------
// 2. Salted SHA-256 Admin Override PIN Hashing (never store plaintext)
// ------------------------------------------------------------------
export async function hashOverridePin(orgId: string, pin: string): Promise<string> {
  const clean = `${orgId}::hd_margin_guard::${pin.trim()}`;
  const data = new TextEncoder().encode(clean);
  if (typeof crypto !== 'undefined' && crypto.subtle) {
    const buf = await crypto.subtle.digest('SHA-256', data);
    return Array.from(new Uint8Array(buf))
      .map((b) => b.toString(16).padStart(2, '0'))
      .join('');
  }
  // Minimal deterministic fallback for non-secure dev contexts
  let h = 2166136261;
  for (let i = 0; i < data.length; i += 1) {
    h ^= data[i];
    h = Math.imul(h, 16777619);
  }
  return `fnv_${(h >>> 0).toString(16)}`;
}

// ------------------------------------------------------------------
// 3. AR / AP Aging & Dealer Credit Risk Scoring
// ------------------------------------------------------------------
export interface AgingPartyRow {
  id: string;
  name: string;
  shopName: string;
  phone: string;
  kind: 'dealer' | 'supplier';
  totalDue: number;
  creditLimit: number;
  bucket0to30: number;
  bucket31to60: number;
  bucket61to90: number;
  bucket90Plus: number;
  oldestDueDays: number;
  bouncedCheques: number;
  riskGrade: 'A' | 'B' | 'C' | 'D';
  riskScore: number; // 0..100 (higher = riskier)
}

export function computeArAging(
  dealers: Dealer[],
  sales: SaleMemo[],
  pdcCheques: PdcCheque[]
): AgingPartyRow[] {
  const nowMs = Date.now();
  const dayMs = 86400000;

  return dealers
    .filter((d) => (d.currentDue || 0) > 0)
    .map((d) => {
      const due = Math.max(0, d.currentDue || 0);
      // Allocate current due against most recent credit sales first (standard FIFO aging of open balance)
      const creditSales = sales
        .filter((s) => s.customerId === d.id && s.paymentStatus !== 'returned' && s.dueAmount > 0)
        .sort((a, b) => tsMillis(b.createdAt) - tsMillis(a.createdAt));

      let remaining = due;
      let b0 = 0;
      let b31 = 0;
      let b61 = 0;
      let b90 = 0;
      let oldestDays = 0;

      for (const s of creditSales) {
        if (remaining <= 0) break;
        const alloc = Math.min(remaining, Math.max(0, s.dueAmount));
        const ageDays = Math.max(0, Math.floor((nowMs - tsMillis(s.createdAt)) / dayMs));
        if (ageDays > oldestDays) oldestDays = ageDays;
        if (ageDays <= 30) b0 += alloc;
        else if (ageDays <= 60) b31 += alloc;
        else if (ageDays <= 90) b61 += alloc;
        else b90 += alloc;
        remaining -= alloc;
      }

      // Opening/unmatched balance ages using dealer createdAt (or 90+ fallback if old)
      if (remaining > 0) {
        const refAge = d.createdAt
          ? Math.max(0, Math.floor((nowMs - tsMillis(d.createdAt)) / dayMs))
          : 45;
        if (refAge > oldestDays) oldestDays = refAge;
        if (refAge <= 30) b0 += remaining;
        else if (refAge <= 60) b31 += remaining;
        else if (refAge <= 90) b61 += remaining;
        else b90 += remaining;
      }

      const bounced = pdcCheques.filter(
        (c) => c.partyType === 'dealer' && c.partyId === d.id && c.status === 'bounced'
      ).length;
      const limit = Math.max(0, d.creditLimit || 0);
      const utilRatio = limit > 0 ? due / limit : 0;

      let risk = 0;
      if (oldestDays > 90) risk += 45;
      else if (oldestDays > 60) risk += 30;
      else if (oldestDays > 30) risk += 15;
      if (b90 > 0) risk += Math.min(20, (b90 / due) * 20);
      if (utilRatio > 1) risk += 20;
      else if (utilRatio > 0.8) risk += 10;
      risk += Math.min(25, bounced * 15);
      const riskScore = Math.min(100, Math.round(risk));
      const riskGrade: AgingPartyRow['riskGrade'] =
        riskScore >= 65 ? 'D' : riskScore >= 40 ? 'C' : riskScore >= 20 ? 'B' : 'A';

      return {
        id: d.id,
        name: d.name,
        shopName: d.shopName,
        phone: d.phone,
        kind: 'dealer' as const,
        totalDue: due,
        creditLimit: limit,
        bucket0to30: b0,
        bucket31to60: b31,
        bucket61to90: b61,
        bucket90Plus: b90,
        oldestDueDays: oldestDays,
        bouncedCheques: bounced,
        riskGrade,
        riskScore,
      };
    })
    .sort((a, b) => b.riskScore - a.riskScore || b.totalDue - a.totalDue);
}

export function computeApAging(
  suppliers: Supplier[],
  purchases: LocalPurchase[],
  pdcCheques: PdcCheque[]
): AgingPartyRow[] {
  const nowMs = Date.now();
  const dayMs = 86400000;

  return suppliers
    .filter((sup) => (sup.currentDue || 0) > 0)
    .map((sup) => {
      const due = Math.max(0, sup.currentDue || 0);
      const supPurchases = purchases
        .filter((p) => p.supplierId === sup.id && p.dueAmount > 0)
        .sort((a, b) => tsMillis(b.createdAt) - tsMillis(a.createdAt));

      let remaining = due;
      let b0 = 0;
      let b31 = 0;
      let b61 = 0;
      let b90 = 0;
      let oldestDays = 0;

      for (const p of supPurchases) {
        if (remaining <= 0) break;
        const alloc = Math.min(remaining, Math.max(0, p.dueAmount));
        const ageDays = Math.max(0, Math.floor((nowMs - tsMillis(p.createdAt)) / dayMs));
        if (ageDays > oldestDays) oldestDays = ageDays;
        if (ageDays <= 30) b0 += alloc;
        else if (ageDays <= 60) b31 += alloc;
        else if (ageDays <= 90) b61 += alloc;
        else b90 += alloc;
        remaining -= alloc;
      }

      if (remaining > 0) {
        const refAge = sup.createdAt
          ? Math.max(0, Math.floor((nowMs - tsMillis(sup.createdAt)) / dayMs))
          : 45;
        if (refAge > oldestDays) oldestDays = refAge;
        if (refAge <= 30) b0 += remaining;
        else if (refAge <= 60) b31 += remaining;
        else if (refAge <= 90) b61 += remaining;
        else b90 += remaining;
      }

      const bounced = pdcCheques.filter(
        (c) => c.partyType === 'supplier' && c.partyId === sup.id && c.status === 'bounced'
      ).length;
      const riskScore = Math.min(
        100,
        Math.round(
          (oldestDays > 90 ? 50 : oldestDays > 60 ? 35 : oldestDays > 30 ? 15 : 0) +
            Math.min(30, bounced * 15)
        )
      );
      const riskGrade: AgingPartyRow['riskGrade'] =
        riskScore >= 65 ? 'D' : riskScore >= 40 ? 'C' : riskScore >= 20 ? 'B' : 'A';

      return {
        id: sup.id,
        name: sup.name,
        shopName: sup.shopName,
        phone: sup.phone,
        kind: 'supplier' as const,
        totalDue: due,
        creditLimit: 0,
        bucket0to30: b0,
        bucket31to60: b31,
        bucket61to90: b61,
        bucket90Plus: b90,
        oldestDueDays: oldestDays,
        bouncedCheques: bounced,
        riskGrade,
        riskScore,
      };
    })
    .sort((a, b) => b.oldestDueDays - a.oldestDueDays || b.totalDue - a.totalDue);
}

// ------------------------------------------------------------------
// 4. FIFO vs Weighted-Average Inventory Valuation Engine
// ------------------------------------------------------------------
export interface ValuationProductRow {
  productId: string;
  sku: string;
  name: string;
  stockQty: number;
  bookUnitCost: number;
  bookValue: number;
  fifoValue: number;
  avgCostValue: number;
  retailValue: number;
  varianceFifoVsBook: number;
  lastSoldDaysAgo: number | null;
  isDeadStock: boolean;
}

export function computeInventoryValuation(
  products: Product[],
  purchases: LocalPurchase[],
  sales: SaleMemo[]
): {
  rows: ValuationProductRow[];
  totalBookValue: number;
  totalFifoValue: number;
  totalAvgValue: number;
  totalRetailValue: number;
  deadStockValue: number;
} {
  const nowMs = Date.now();
  const dayMs = 86400000;

  // Map latest sale timestamp per product
  const lastSaleMap = new Map<string, number>();
  for (const s of sales) {
    if (s.paymentStatus === 'returned') continue;
    const ms = tsMillis(s.createdAt);
    for (const it of s.items) {
      if (!it.productId) continue;
      if (ms > (lastSaleMap.get(it.productId) || 0)) {
        lastSaleMap.set(it.productId, ms);
      }
    }
  }

  // Group purchase layers newest-first for ending-inventory FIFO valuation
  const layersByProduct = new Map<string, Array<{ qty: number; unitCost: number; ts: number }>>();
  for (const p of purchases) {
    const ms = tsMillis(p.createdAt);
    for (const it of p.items) {
      if (!it.productId || it.qty <= 0 || it.unitCostBdt <= 0) continue;
      const arr = layersByProduct.get(it.productId) || [];
      arr.push({ qty: it.qty, unitCost: it.unitCostBdt, ts: ms });
      layersByProduct.set(it.productId, arr);
    }
  }

  let totalBookValue = 0;
  let totalFifoValue = 0;
  let totalAvgValue = 0;
  let totalRetailValue = 0;
  let deadStockValue = 0;

  const rows: ValuationProductRow[] = products
    .filter((p) => (p.stockQty || 0) > 0)
    .map((p) => {
      const qty = Math.max(0, p.stockQty || 0);
      const bookUnit = Math.max(0, p.landedCostBdt || 0);
      const bookVal = qty * bookUnit;

      // Ending FIFO uses newest layers (batches first if present, else purchase invoices)
      const batchLayers = (p.batches || [])
        .filter((b) => (b.qty || 0) > 0 && (b.unitCostBdt || 0) > 0)
        .map((b) => ({ qty: b.qty, unitCost: b.unitCostBdt || bookUnit, ts: b.expiryDate ? Date.parse(b.expiryDate) || 0 : 0 }));
      const rawLayers = batchLayers.length > 0 ? batchLayers : [...(layersByProduct.get(p.id) || [])].sort((a, b) => b.ts - a.ts);

      let rem = qty;
      let fifoVal = 0;
      for (const layer of rawLayers) {
        if (rem <= 0) break;
        const take = Math.min(rem, layer.qty);
        fifoVal += take * layer.unitCost;
        rem -= take;
      }
      if (rem > 0) fifoVal += rem * bookUnit;

      // Weighted average across recorded purchase layers
      let layerQtySum = 0;
      let layerCostSum = 0;
      for (const layer of rawLayers) {
        layerQtySum += layer.qty;
        layerCostSum += layer.qty * layer.unitCost;
      }
      const wavgUnit = layerQtySum > 0 ? layerCostSum / layerQtySum : bookUnit;
      const avgVal = qty * wavgUnit;
      const retailVal = qty * Math.max(p.retailPrice || 0, p.wholesalePrice || 0);

      const lastMs = lastSaleMap.get(p.id);
      const lastSoldDaysAgo = lastMs ? Math.max(0, Math.floor((nowMs - lastMs) / dayMs)) : null;
      const isDeadStock = lastSoldDaysAgo === null ? true : lastSoldDaysAgo >= 60;

      totalBookValue += bookVal;
      totalFifoValue += fifoVal;
      totalAvgValue += avgVal;
      totalRetailValue += retailVal;
      if (isDeadStock) deadStockValue += bookVal;

      return {
        productId: p.id,
        sku: p.sku,
        name: `${p.brand} ${p.modelName}`.trim(),
        stockQty: qty,
        bookUnitCost: bookUnit,
        bookValue: bookVal,
        fifoValue: fifoVal,
        avgCostValue: avgVal,
        retailValue: retailVal,
        varianceFifoVsBook: fifoVal - bookVal,
        lastSoldDaysAgo,
        isDeadStock,
      };
    })
    .sort((a, b) => b.bookValue - a.bookValue);

  return {
    rows,
    totalBookValue,
    totalFifoValue,
    totalAvgValue,
    totalRetailValue,
    deadStockValue,
  };
}

// ------------------------------------------------------------------
// 5. Tiered (Slab) Commission Calculator
// ------------------------------------------------------------------
export interface StaffCommissionRow {
  uid: string;
  name: string;
  salesTotal: number;
  collectionTotal: number;
  salesSlabName: string;
  salesCommission: number;
  collectionSlabName: string;
  collectionCommission: number;
  totalPayout: number;
}

function evalSlab(amount: number, slabs: CommissionSlab[]): { name: string; payout: number } {
  const active = slabs
    .filter((s) => s.active)
    .sort((a, b) => b.minAmount - a.minAmount);
  for (const s of active) {
    const withinMin = amount >= s.minAmount;
    const withinMax = s.maxAmount <= 0 || amount <= s.maxAmount;
    if (withinMin && withinMax) {
      return {
        name: s.name,
        payout: Math.round((amount * (s.ratePercent / 100) + s.bonusAmount) * 100) / 100,
      };
    }
  }
  return { name: '—', payout: 0 };
}

export function computeStaffCommissions(params: {
  monthLabel: string;
  sales: SaleMemo[];
  ledgerEntries: LedgerTransaction[];
  slabs: CommissionSlab[];
}): StaffCommissionRow[] {
  const { monthLabel, sales, ledgerEntries, slabs } = params;
  const salesSlabs = slabs.filter((s) => s.metric === 'sales');
  const colSlabs = slabs.filter((s) => s.metric === 'collection');

  const map = new Map<string, { name: string; salesTotal: number; collectionTotal: number }>();

  for (const s of sales) {
    if (s.paymentStatus === 'returned' || !s.createdAt?.toDate) continue;
    if (getLocalYearMonth(s.createdAt.toDate()) !== monthLabel) continue;
    const key = s.createdBy || 'unknown';
    const cur = map.get(key) || {
      name: s.createdByName || 'Staff',
      salesTotal: 0,
      collectionTotal: 0,
    };
    const netSale = Math.max(0, s.subtotal - s.discount - (s.loyaltyDiscountAmount || 0));
    cur.salesTotal += netSale;
    cur.collectionTotal += Math.max(0, s.paidAmount || 0);
    map.set(key, cur);
  }

  for (const l of ledgerEntries) {
    if (l.entryType !== 'dealer_payment' || !l.createdAt?.toDate) continue;
    if (getLocalYearMonth(l.createdAt.toDate()) !== monthLabel) continue;
    const key = l.createdBy || 'unknown';
    const cur = map.get(key) || {
      name: l.createdByName || 'Staff',
      salesTotal: 0,
      collectionTotal: 0,
    };
    cur.collectionTotal += Math.max(0, l.amount || 0);
    map.set(key, cur);
  }

  return Array.from(map.entries())
    .map(([uid, info]) => {
      const sRes = evalSlab(info.salesTotal, salesSlabs);
      const cRes = evalSlab(info.collectionTotal, colSlabs);
      return {
        uid,
        name: info.name,
        salesTotal: info.salesTotal,
        collectionTotal: info.collectionTotal,
        salesSlabName: sRes.name,
        salesCommission: sRes.payout,
        collectionSlabName: cRes.name,
        collectionCommission: cRes.payout,
        totalPayout: Math.round((sRes.payout + cRes.payout) * 100) / 100,
      };
    })
    .sort((a, b) => b.totalPayout - a.totalPayout || b.salesTotal - a.salesTotal);
}

// ------------------------------------------------------------------
// 6. POS Price Book Rule Matcher
// ------------------------------------------------------------------
export function matchBestPriceRule(params: {
  rules: PriceBookRule[];
  productId: string;
  baseUnitPrice: number;
  qty: number;
  customerTier: string; // 'Retail' | DealerTier | 'VIP'
}): { finalUnitPrice: number; appliedRule: PriceBookRule | null } {
  const { rules, productId, baseUnitPrice, qty, customerTier } = params;
  if (!rules || rules.length === 0 || baseUnitPrice <= 0 || qty <= 0) {
    return { finalUnitPrice: baseUnitPrice, appliedRule: null };
  }

  let bestPrice = baseUnitPrice;
  let bestRule: PriceBookRule | null = null;

  for (const r of rules) {
    if (!r.active) continue;
    if (qty < r.minQty) continue;
    if (r.dealerTier !== 'All' && r.dealerTier !== customerTier) continue;
    if (r.productId && r.productId !== productId) continue;

    let candidate = baseUnitPrice;
    if (r.discountMode === 'percent') {
      candidate = Math.max(0, baseUnitPrice * (1 - Math.min(100, r.value) / 100));
    } else if (r.discountMode === 'fixed_off') {
      candidate = Math.max(0, baseUnitPrice - r.value);
    } else if (r.discountMode === 'fixed_price') {
      candidate = Math.max(0, r.value);
    }
    candidate = Math.round(candidate * 100) / 100;

    if (candidate < bestPrice) {
      bestPrice = candidate;
      bestRule = r;
    }
  }

  return { finalUnitPrice: bestPrice, appliedRule: bestRule };
}
