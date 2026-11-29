/**
 * What to order and how much, per product. Pure: stock batches and daily demand in, suggestions out.
 *
 * The company sets two numbers (Settings on the Inventory page):
 *  - delivery days: how long a new order takes to arrive from the supplier;
 *  - target cover days: how many days of sales the stock should cover when the order arrives.
 *
 * For each product with recent demand:
 *  - physical stock = every owned unit on the shelf, expired or not;
 *  - usable stock = the units projected to SELL before their batch expires. Demand is served first-expiry-first-out:
 *    the batch that expires first is sold first, and the days of demand it uses are carried to the next batch, so two
 *    batches expiring on the same date can never both claim the same sales. Same rule as the stock-risk screen: a unit
 *    cannot be sold on its expiry date, so a batch expiring in N days can sell at most N days of demand, and a batch
 *    expiring today sells nothing. A batch with no expiry date never expires;
 *  - the shortage starts on the day the usable stock is gone;
 *  - "Order now" when that day comes before a new order could arrive; "Order soon" when it comes within the delivery
 *    time + 30 days (order this month to stay safe);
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
  /** Every owned unit on the shelf, including units that will expire (or have expired) before they can sell. */
  physicalStock: number;
  /** Units projected to sell before their batch expires. Equal to physical stock when expiry changes nothing. */
  usableStock: number;
  /** Physical minus usable: units that expire before they can be sold. */
  expiringUnsold: number;
  dailyDemand: number;
  /** Whole days the usable stock lasts. */
  coverDays: number;
  /** The first day with no usable stock. */
  shortageStarts: string;
  /** When an order placed today would arrive. */
  arrivesIfOrderedToday: string;
  /** Days with no stock before a new order could arrive; 0 for "Order soon". */
  gapDays: number;
  suggestedQty: number;
  /** Average recorded unit cost of the stock held; null when no batch has a cost. A recorded 0 stays 0. */
  unitCost: number | null;
  /** Suggested quantity x unit cost; null when the cost is unknown (a quote is needed). */
  estimatedCost: number | null;
  /** Why, in words a buyer can act on. */
  reason: string;
}

export interface OrderPlan {
  label: typeof ESTIMATED;
  asOf: string;
  policy: StockPolicy;
  suggestions: OrderSuggestion[];
  orderNow: number;
  orderSoon: number;
  /** Sum of the costs that are known, over the WHOLE list (not only the rows a screen shows). */
  pricedCost: number;
  pricedProducts: number;
  /** Suggested products whose cost is unknown: the total above leaves them out. */
  awaitingCost: number;
  /** Products with demand but nothing usable: they appear as "Order now" with cover 0. */
  outOfStock: number;
}

const qtyFmt = new Intl.NumberFormat("en-US", { maximumFractionDigits: 0 });
const moneyFmt = new Intl.NumberFormat("en-US", { maximumFractionDigits: 3 });
const jodText = (n: number) => `JOD ${moneyFmt.format(n)}`;
/** "4 Dec 2026": the date style both purchasing screens use. */
export const orderDay = (iso: string) => new Date(`${iso}T00:00:00Z`).toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric", timeZone: "UTC" });
const plural = (n: number, one: string, many = `${one}s`) => `${qtyFmt.format(n)} ${n === 1 ? one : many}`;

/**
 * The budget line above the order table, for the whole list:
 * all priced "about JOD 1,200" · some priced "JOD 280 priced so far · 1 product awaiting cost" ·
 * none priced "Order cost unknown · 2 products awaiting cost" · empty list "".
 */
export function orderCostText(plan: Pick<OrderPlan, "suggestions" | "pricedCost" | "pricedProducts" | "awaitingCost">): string {
  if (plan.suggestions.length === 0) return "";
  const waiting = plural(plan.awaitingCost, "product");
  if (plan.awaitingCost === 0) return `about ${jodText(plan.pricedCost)} at your current stock cost`;
  if (plan.pricedProducts === 0) return `Order cost unknown · ${waiting} awaiting cost`;
  return `${jodText(plan.pricedCost)} priced so far · ${waiting} awaiting cost`;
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

/**
 * Units each batch is projected to sell, first-expiry-first-out. `t` is the number of days of demand already served
 * by earlier batches; a batch expiring in E days can only serve days t..E-1, so it sells min(quantity, (E - t) x demand).
 * Returns the usable units and the days they last.
 */
export function projectUsable(batches: readonly { quantity: number; expiryDate: string | null }[], dailyDemand: number, asOf: string): { usable: number; days: number } {
  const sorted = batches
    .filter((b) => b.quantity > 0)
    .map((b) => ({ quantity: b.quantity, daysLeft: b.expiryDate === null ? Infinity : daysBetween(asOf, b.expiryDate) }))
    .sort((a, b) => a.daysLeft - b.daysLeft);
  let usable = 0;
  let t = 0;
  for (const b of sorted) {
    const window = Math.max(0, b.daysLeft - t);
    const sells = Math.min(b.quantity, window * dailyDemand);
    usable += sells;
    t += sells / dailyDemand;
  }
  return { usable, days: t };
}

export function buildOrderPlan(
  batches: readonly StockBatch[],
  dailyDemand: ReadonlyMap<string, number>,
  asOf: string,
  policy: StockPolicy = DEFAULT_STOCK_POLICY,
  /** Names of products that sell but have no batch in the snapshot. */
  names: ReadonlyMap<string, { name: string; line: string }> = new Map(),
): OrderPlan {
  const products = new Map<string, { name: string; line: string; batches: StockBatch[]; costQty: number; costValue: number }>();
  for (const b of batches) {
    const p = products.get(b.productCode) ?? { name: b.productName, line: b.line, batches: [], costQty: 0, costValue: 0 };
    p.batches.push(b);
    if (b.quantity > 0 && b.unitCost !== null) {
      p.costQty += b.quantity;
      p.costValue += b.quantity * b.unitCost;
    }
    products.set(b.productCode, p);
  }
  // A product that sells but has no batch at all is out of stock: it must still be suggested.
  for (const code of dailyDemand.keys()) if (!products.has(code)) products.set(code, { name: names.get(code)?.name ?? code, line: names.get(code)?.line ?? "", batches: [], costQty: 0, costValue: 0 });

  const suggestions: OrderSuggestion[] = [];
  for (const [code, p] of products) {
    const d = dailyDemand.get(code) ?? 0;
    if (!(d > 0)) continue;
    const physical = p.batches.reduce((t, b) => t + Math.max(0, b.quantity), 0);
    const { usable: rawUsable, days } = projectUsable(p.batches, d, asOf);
    const usable = Math.floor(rawUsable + 1e-9);
    const cover = Math.floor(days + 1e-9);
    const urgency: OrderUrgency | null = cover < policy.deliveryDays ? "Order now" : cover < policy.deliveryDays + SOON_BUFFER_DAYS ? "Order soon" : null;
    if (urgency === null) continue;
    const qty = Math.max(0, Math.ceil(d * (policy.deliveryDays + policy.targetCoverDays) - rawUsable - 1e-9));
    if (qty === 0) continue;
    const unitCost = p.costQty > 0 ? p.costValue / p.costQty : null;
    const shortageStarts = addDays(asOf, cover);
    const arrives = addDays(asOf, policy.deliveryDays);
    const gapDays = urgency === "Order now" ? Math.max(0, policy.deliveryDays - cover) : 0;
    const lost = Math.max(0, physical - usable);
    const parts: string[] = [];
    if (physical === 0) parts.push("Nothing in stock.");
    else if (lost > 0) parts.push(`${plural(physical, "unit")} in stock, but ${qtyFmt.format(lost)} will expire before they can be sold, so only ${qtyFmt.format(usable)} count.`);
    if (urgency === "Order now") {
      parts.push(
        cover === 0
          ? `The shortage has started. An order placed today arrives about ${orderDay(arrives)}.`
          : `The shortage starts on ${orderDay(shortageStarts)}. Even an order placed today arrives about ${orderDay(arrives)}, ${plural(gapDays, "day")} after that.`,
      );
    } else {
      parts.push(`Stock runs out on ${orderDay(shortageStarts)}. Order within ${plural(Math.max(0, cover - policy.deliveryDays), "day")} so the new stock arrives in time.`);
    }
    suggestions.push({
      productCode: code,
      productName: p.name,
      line: p.line,
      urgency,
      physicalStock: physical,
      usableStock: usable,
      expiringUnsold: lost,
      dailyDemand: d,
      coverDays: cover,
      shortageStarts,
      arrivesIfOrderedToday: arrives,
      gapDays,
      suggestedQty: qty,
      unitCost: unitCost === null ? null : roundJod(unitCost),
      estimatedCost: unitCost === null ? null : roundJod(qty * unitCost),
      reason: parts.join(" "),
    });
  }
  suggestions.sort((a, b) => (a.urgency === b.urgency ? 0 : a.urgency === "Order now" ? -1 : 1) || a.coverDays - b.coverDays || a.productCode.localeCompare(b.productCode));
  const priced = suggestions.filter((s) => s.estimatedCost !== null);
  return {
    label: ESTIMATED,
    asOf,
    policy,
    suggestions,
    orderNow: suggestions.filter((s) => s.urgency === "Order now").length,
    orderSoon: suggestions.filter((s) => s.urgency === "Order soon").length,
    pricedCost: roundJod(priced.reduce((t, s) => t + s.estimatedCost!, 0)),
    pricedProducts: priced.length,
    awaitingCost: suggestions.length - priced.length,
    outOfStock: suggestions.filter((s) => s.usableStock === 0).length,
  };
}
