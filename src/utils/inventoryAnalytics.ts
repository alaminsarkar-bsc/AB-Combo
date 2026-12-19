import type {
  ChinaShipment,
  DealerTier,
  LocalPurchase,
  Product,
  ProductBatch,
  ProductBundle,
  PurchaseReturn,
  SaleMemo,
  StockMovement,
  StockTransfer,
  StoreSettings,
} from '../types';

function toMs(ts?: { toMillis?: () => number } | null): number {
  return ts && typeof ts.toMillis === 'function' ? ts.toMillis() : 0;
}

export interface ProductVelocityRow {
  product: Product;
  qtySold: number;
  revenue: number;
  profit: number;
  avgDailySales: number;
  daysOfCover: number | null; // null if no sales in period
  lastSaleMs: number;
  daysSinceSale: number | null;
  capitalTiedBdt: number;
  classification: 'fast' | 'normal' | 'slow' | 'dead';
  abcClass: 'A' | 'B' | 'C';
  suggestedOrderQty: number;
}

export function computeInventoryAnalytics(
  products: Product[],
  sales: SaleMemo[],
  periodDays: 30 | 60 | 90
): ProductVelocityRow[] {
  const nowMs = Date.now();
  const cutoffMs = nowMs - periodDays * 86400000;

  const qtyMap = new Map<string, number>();
  const revMap = new Map<string, number>();
  const profitMap = new Map<string, number>();
  const lastSaleMap = new Map<string, number>();

  for (const s of sales) {
    if (s.paymentStatus === 'returned') continue;
    const ms = toMs(s.createdAt);
    for (const it of s.items || []) {
      if (!it.productId) continue;
      const prevLast = lastSaleMap.get(it.productId) || 0;
      if (ms > prevLast) lastSaleMap.set(it.productId, ms);

      if (ms >= cutoffMs) {
        const qty = Math.max(0, Number(it.qty) || 0);
        const rev = Math.max(0, Number(it.lineTotal) || qty * (Number(it.unitPrice) || 0));
        const cost = qty * Math.max(0, Number(it.landedCost) || 0);
        qtyMap.set(it.productId, (qtyMap.get(it.productId) || 0) + qty);
        revMap.set(it.productId, (revMap.get(it.productId) || 0) + rev);
        profitMap.set(it.productId, (profitMap.get(it.productId) || 0) + (rev - cost));
      }
    }
  }

  const rows: ProductVelocityRow[] = products.map((p) => {
    const qtySold = qtyMap.get(p.id) || 0;
    const revenue = revMap.get(p.id) || 0;
    const profit = profitMap.get(p.id) || 0;
    const lastSaleMs = lastSaleMap.get(p.id) || 0;
    const daysSinceSale = lastSaleMs > 0 ? Math.max(0, Math.floor((nowMs - lastSaleMs) / 86400000)) : null;
    const avgDailySales = qtySold / periodDays;
    const daysOfCover = avgDailySales > 0 ? Math.round((p.stockQty || 0) / avgDailySales) : null;
    const capitalTiedBdt = Math.max(0, (p.stockQty || 0) * (p.landedCostBdt || 0));

    let classification: ProductVelocityRow['classification'] = 'normal';
    if (qtySold === 0) {
      classification = 'dead';
    } else if (avgDailySales >= 0.5 || qtySold >= Math.max(10, Math.round(periodDays / 3))) {
      classification = 'fast';
    } else if (qtySold <= Math.max(2, Math.floor(periodDays / 30))) {
      classification = 'slow';
    }

    const thirtyDayDemand = Math.ceil(avgDailySales * 30);
    const targetStock = Math.max(p.reorderLevel * 2, thirtyDayDemand);
    const suggestedOrderQty = Math.max(0, targetStock - (p.stockQty || 0));

    return {
      product: p,
      qtySold,
      revenue,
      profit,
      avgDailySales,
      daysOfCover,
      lastSaleMs,
      daysSinceSale,
      capitalTiedBdt,
      classification,
      abcClass: 'C',
      suggestedOrderQty,
    };
  });

  // ABC Revenue Classification (A: top 70%, B: next 20%, C: remaining 10% / zero)
  const totalRevenue = rows.reduce((s, r) => s + r.revenue, 0);
  if (totalRevenue > 0) {
    const sorted = [...rows].sort((a, b) => b.revenue - a.revenue);
    let cum = 0;
    for (const r of sorted) {
      if (r.revenue <= 0) {
        r.abcClass = 'C';
        continue;
      }
      const share = cum / totalRevenue;
      if (share < 0.7) {
        r.abcClass = 'A';
      } else if (share < 0.9) {
        r.abcClass = 'B';
      } else {
        r.abcClass = 'C';
      }
      cum += r.revenue;
    }
  }

  return rows.sort((a, b) => b.revenue - a.revenue || b.capitalTiedBdt - a.capitalTiedBdt);
}

/**
 * Pick the earliest-expiring (FEFO) or earliest-received (FIFO) non-empty batch for a product.
 */
export function pickFefoBatch(product?: Product | null): ProductBatch | undefined {
  const list = (product?.batches || []).filter((b) => (Number(b.qty) || 0) > 0);
  if (list.length === 0) return undefined;
  return [...list].sort((a, b) => {
    const aExp = a.expiryDate?.trim() || '9999-12-31';
    const bExp = b.expiryDate?.trim() || '9999-12-31';
    if (aExp !== bExp) return aExp.localeCompare(bExp);
    const aRec = a.receivedAt?.trim() || '';
    const bRec = b.receivedAt?.trim() || '';
    return aRec.localeCompare(bRec);
  })[0];
}

/**
 * Compute dealer-tier adjusted wholesale price cleanly.
 * Negative discount pct in settings acts as markup (+%); positive reduces price.
 */
export function getTierUnitPrice(
  product: Product,
  saleType: 'wholesale' | 'retail',
  dealerTier: DealerTier | undefined,
  settings: Partial<StoreSettings>
): number {
  if (saleType === 'retail') return Number(product.retailPrice) || 0;
  const base = Number(product.wholesalePrice) || 0;
  if (!dealerTier || dealerTier === 'District Wholesale') return base;
  const pct =
    dealerTier === 'Sub-Dealer'
      ? Number(settings.subDealerDiscountPct) || 0
      : Number(settings.technicianDiscountPct) || 0;
  if (pct === 0) return base;
  const adjusted = Math.round(base * (1 - pct / 100));
  return Math.max(0, adjusted);
}

/**
 * Max number of bundle kits currently buildable from component stock.
 */
export function computeBundleMaxQty(
  bundle: ProductBundle,
  productMap: Map<string, Product>
): number {
  if (!bundle.components.length) return 0;
  let maxQty = Infinity;
  for (const c of bundle.components) {
    const prod = productMap.get(c.productId);
    const req = Math.max(1, Math.round(Number(c.qty) || 1));
    const avail = Math.max(0, prod?.stockQty || 0);
    maxQty = Math.min(maxQty, Math.floor(avail / req));
  }
  return maxQty === Infinity ? 0 : Math.max(0, maxQty);
}

export function computeBundleCost(
  bundle: ProductBundle,
  productMap: Map<string, Product>
): number {
  return bundle.components.reduce((sum, c) => {
    const prod = productMap.get(c.productId);
    return sum + Math.max(0, prod?.landedCostBdt || 0) * Math.max(1, Math.round(Number(c.qty) || 1));
  }, 0);
}

export interface StockCardEntry {
  id: string;
  tsMs: number;
  type: string;
  qtyDelta: number;
  balanceAfter?: number;
  referenceNo: string;
  note: string;
  actorName: string;
  source: 'recorded' | 'history';
}

/**
 * Build a complete SKU Stock Movement Card combining live recorded stock_movements
 * and reconstructing historical entries for older records without duplicate refs.
 */
export function buildHybridStockCard(params: {
  product: Product;
  movements: StockMovement[];
  sales: SaleMemo[];
  purchases: LocalPurchase[];
  purchaseReturns: PurchaseReturn[];
  shipments: ChinaShipment[];
  stockTransfers: StockTransfer[];
}): StockCardEntry[] {
  const { product, movements, sales, purchases, purchaseReturns, shipments, stockTransfers } = params;
  const entries: StockCardEntry[] = [];
  const recordedRefs = new Set<string>();

  for (const m of movements) {
    if (m.productId !== product.id) continue;
    const ref = (m.referenceNo || '').trim();
    if (ref) recordedRefs.add(`${m.movementType}:${ref}`);
    entries.push({
      id: m.id,
      tsMs: toMs(m.createdAt),
      type: m.movementType,
      qtyDelta: m.qtyDelta,
      balanceAfter: m.balanceAfter,
      referenceNo: ref || '-',
      note: m.note || '',
      actorName: m.actorName || '',
      source: 'recorded',
    });
  }

  // Reconstruct older historical movements where no explicit stock_movement doc exists
  for (const s of sales) {
    const matched = (s.items || []).filter((it) => it.productId === product.id);
    if (!matched.length) continue;
    const qty = matched.reduce((sum, it) => sum + Math.max(0, Math.round(it.qty || 0)), 0);
    if (qty <= 0) continue;
    if (!recordedRefs.has(`sale:${s.memoNo}`) && !recordedRefs.has(`bundle_sale:${s.memoNo}`)) {
      entries.push({
        id: `hist_sale_${s.id}`,
        tsMs: toMs(s.createdAt),
        type: 'sale',
        qtyDelta: -qty,
        referenceNo: s.memoNo,
        note: `${s.customerShop || s.customerName} (${s.saleType})`,
        actorName: s.createdByName || '',
        source: 'history',
      });
    }
    if (s.paymentStatus === 'returned' && !recordedRefs.has(`sale_return:${s.memoNo}`)) {
      entries.push({
        id: `hist_sret_${s.id}`,
        tsMs: toMs(s.updatedAt) || toMs(s.createdAt) + 1000,
        type: 'sale_return',
        qtyDelta: qty,
        referenceNo: s.memoNo,
        note: `Returned memo (${s.customerShop || s.customerName})`,
        actorName: '',
        source: 'history',
      });
    }
  }

  for (const p of purchases) {
    const matched = (p.items || []).filter((it) => it.productId === product.id);
    if (!matched.length) continue;
    if (recordedRefs.has(`purchase:${p.invoiceNo}`)) continue;
    const qty = matched.reduce((sum, it) => sum + Math.max(0, Math.round(it.qty || 0)), 0);
    if (qty > 0) {
      entries.push({
        id: `hist_pur_${p.id}`,
        tsMs: toMs(p.createdAt),
        type: 'purchase',
        qtyDelta: qty,
        referenceNo: p.invoiceNo,
        note: `Local purchase · ${p.supplierName}`,
        actorName: p.createdByName || '',
        source: 'history',
      });
    }
  }

  for (const pr of purchaseReturns) {
    const matched = (pr.items || []).filter((it) => it.productId === product.id);
    if (!matched.length) continue;
    if (recordedRefs.has(`purchase_return:${pr.returnNo}`)) continue;
    const qty = matched.reduce((sum, it) => sum + Math.max(0, Math.round(it.qty || 0)), 0);
    if (qty > 0) {
      entries.push({
        id: `hist_pret_${pr.id}`,
        tsMs: toMs(pr.createdAt),
        type: 'purchase_return',
        qtyDelta: -qty,
        referenceNo: pr.returnNo,
        note: `Return to ${pr.supplierName}`,
        actorName: pr.createdByName || '',
        source: 'history',
      });
    }
  }

  for (const sh of shipments) {
    if (sh.status !== 'received') continue;
    const matched = (sh.items || []).filter((it) => it.productId === product.id);
    if (!matched.length) continue;
    if (recordedRefs.has(`shipment_in:${sh.shipmentNo}`)) continue;
    const qty = matched.reduce((sum, it) => sum + Math.max(0, Math.round(it.qtyReceived || 0)), 0);
    if (qty > 0) {
      entries.push({
        id: `hist_shp_${sh.id}`,
        tsMs: toMs(sh.updatedAt) || toMs(sh.createdAt),
        type: 'shipment_in',
        qtyDelta: qty,
        referenceNo: sh.shipmentNo,
        note: `Import received · ${sh.supplierName}`,
        actorName: '',
        source: 'history',
      });
    }
  }

  for (const tr of stockTransfers) {
    const matched = (tr.items || []).filter((it) => it.productId === product.id);
    if (!matched.length) continue;
    if (recordedRefs.has(`transfer_out:${tr.transferNo}`)) continue;
    const qty = matched.reduce((sum, it) => sum + Math.max(0, Math.round(it.qty || 0)), 0);
    if (qty > 0) {
      entries.push({
        id: `hist_trf_${tr.id}`,
        tsMs: toMs(tr.createdAt),
        type: 'transfer_out',
        qtyDelta: 0,
        referenceNo: tr.transferNo,
        note: `${qty} pcs · ${tr.fromBranchName} → ${tr.toBranchName}`,
        actorName: tr.createdByName || '',
        source: 'history',
      });
    }
  }

  return entries.sort((a, b) => b.tsMs - a.tsMs);
}
