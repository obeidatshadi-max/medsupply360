/**
 * What to order and how much, per product. Pure: stock batches and daily demand in, suggestions out.
 *
 * The company sets two numbers (Settings on the Inventory page):
 *  - delivery days: how long a new order takes to arrive from the supplier;
 *  - target cover days: how many days of sales the stock should cover when the order arrives.
 *
 * For each product with recent demand:
 *  - usable stock = owned quantity in batches that have not expired;
 *  - cover = usable stock / average daily demand;
 *  - "Order now" when cover is shorter than the delivery time (it runs out before a new order could arrive);
 *    "Order soon" when cover is shorter than delivery time + 30 days (order this month to stay safe);
 *  - suggested quantity = demand x (delivery + target cover) - usable stock, rounded up to a whole unit, so stock is
 *    back at the target cover when the order lands.
 *
 * ESTIMATED: it assumes the next months sell like the last six. A product with no recent demand is never suggested.
 */
import { daysBetween, roundJod } from "./calc";
import { ESTIMATED } from "./predictions";
import type { StockBatch } from "./stock-risk";
import { addDays } from "./tender-money";

export interface StockPolicy {
  deliveryDays: number;
  targetCoverDays: number;
}

export const DEFAULT_STOCK_POLICY: StockPolicy = { deliveryDays: 60, targetCoverDays: 90 };
/** Bounds for the settings form: a typo like 6000 days must not reach the suggestions. */
export const POLICY_LIMITS = { deliveryDays: { min: 1, max: 365 }, targetCoverDays: { min: 7, max: 730 } } as const;
/** Extra days before "Order soon" turns into "no need": about one monthly buying round. */
export const SOON_BUFFER_DAYS = 30;

export type OrderUrgency = "Order now" | "Order soon";

export interface OrderSuggestion {
  productCode: string;
  productName: string;
  line: string;
  urgency: OrderUrgency;
  usableStock: number;
  dailyDemand: number;
  coverDays: number;
  /** The day usable stock runs out at the current pace. */
  runsOutOn: string;
  /** Days with no stock before a new order could arrive; 0 for "Order soon". */
  gapDays: number;
  suggestedQty: number;
  /** Suggested quantity x average unit cost of the stock held; null when no batch has a cost. */
  estimatedCost: number | null;
}

export interface OrderPlan {
  label: typeof ESTIMATED;
  asOf: string;
  policy: StockPolicy;
  suggestions: OrderSuggestion[];
  orderNow: number;
  orderSoon: number;
  /** Sum of the estimated costs that are known. */
  estimatedCost: number;
  /** Products with demand but nothing in stock: they appear as "Order now" with cover 0. */
  outOfStock: number;
}

export function cleanPolicy(input: { deliveryDays: string; targetCoverDays: string }): { ok: true; value: StockPolicy } | { ok: false; error: string } {
  const read = (raw: string, key: keyof StockPolicy, label: string) => {
    const n = Number(raw.trim());
    const { min, max } = POLICY_LIMITS[key];
    return Number.isInteger(n) && n >= min && n <= max ? n : `${label} must be a whole number of days from ${min} to ${max}.`;
  };
  const deliveryDays = read(input.deliveryDays, "deliveryDays", "Delivery time");
  const targetCoverDays = read(input.targetCoverDays, "targetCoverDays", "Target cover");
  if (typeof deliveryDays === "string") return { ok: false, error: deliveryDays };
  if (typeof targetCoverDays === "string") return { ok: false, error: targetCoverDays };
  return { ok: true, value: { deliveryDays, targetCoverDays } };
}

export function buildOrderPlan(
  batches: readonly StockBatch[],
  dailyDemand: ReadonlyMap<string, number>,
  asOf: string,
  policy: StockPolicy = DEFAULT_STOCK_POLICY,
  /** Names of products that sell but have no batch in the snapshot. */
  names: ReadonlyMap<string, { name: string; line: string }> = new Map(),
): OrderPlan {
  const products = new Map<string, { name: string; line: string; usable: number; costQty: number; costValue: number }>();
  for (const b of batches) {
    const p = products.get(b.productCode) ?? { name: b.productName, line: b.line, usable: 0, costQty: 0, costValue: 0 };
    const expired = b.expiryDate !== null && daysBetween(asOf, b.expiryDate) < 0;
    if (b.quantity > 0 && !expired) p.usable += b.quantity;
    if (b.quantity > 0 && b.unitCost !== null) {
      p.costQty += b.quantity;
      p.costValue += b.quantity * b.unitCost;
    }
    products.set(b.productCode, p);
  }
  // A product that sells but has no batch at all is out of stock: it must still be suggested.
  for (const code of dailyDemand.keys()) if (!products.has(code)) products.set(code, { name: names.get(code)?.name ?? code, line: names.get(code)?.line ?? "", usable: 0, costQty: 0, costValue: 0 });

  const suggestions: OrderSuggestion[] = [];
  for (const [code, p] of products) {
    const d = dailyDemand.get(code) ?? 0;
    if (!(d > 0)) continue;
    const cover = p.usable / d;
    const urgency: OrderUrgency | null = cover < policy.deliveryDays ? "Order now" : cover < policy.deliveryDays + SOON_BUFFER_DAYS ? "Order soon" : null;
    if (urgency === null) continue;
    const qty = Math.max(0, Math.ceil(d * (policy.deliveryDays + policy.targetCoverDays) - p.usable - 1e-9));
    if (qty === 0) continue;
    const unitCost = p.costQty > 0 ? p.costValue / p.costQty : null;
    suggestions.push({
      productCode: code,
      productName: p.name,
      line: p.line,
      urgency,
      usableStock: p.usable,
      dailyDemand: d,
      coverDays: Math.floor(cover),
      runsOutOn: addDays(asOf, Math.floor(cover)),
      gapDays: urgency === "Order now" ? Math.max(0, policy.deliveryDays - Math.floor(cover)) : 0,
      suggestedQty: qty,
      estimatedCost: unitCost === null ? null : roundJod(qty * unitCost),
    });
  }
  suggestions.sort((a, b) => (a.urgency === b.urgency ? 0 : a.urgency === "Order now" ? -1 : 1) || a.coverDays - b.coverDays || a.productCode.localeCompare(b.productCode));
  return {
    label: ESTIMATED,
    asOf,
    policy,
    suggestions,
    orderNow: suggestions.filter((s) => s.urgency === "Order now").length,
    orderSoon: suggestions.filter((s) => s.urgency === "Order soon").length,
    estimatedCost: roundJod(suggestions.reduce((t, s) => t + (s.estimatedCost ?? 0), 0)),
    outOfStock: suggestions.filter((s) => s.usableStock === 0).length,
  };
}
