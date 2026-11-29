import { describe, expect, it } from "vitest";
import { buildOrderPlan, cleanPolicy, DEFAULT_STOCK_POLICY, orderCostText, projectUsable } from "./order-suggestions";
import type { StockBatch } from "./stock-risk";

const AS_OF = "2026-11-30";
const batch = (productCode: string, quantity: number, extra: Partial<StockBatch> = {}): StockBatch => ({ productCode, productName: `Product ${productCode}`, line: "Consumables", batch: "B1", quantity, unitCost: 2, expiryDate: null, ...extra });

describe("order suggestions", () => {
  it("says Order now when stock runs out before a new order could arrive, and how much brings it to target", () => {
    // 1 a day, 30 in stock: runs out in 30 days, delivery takes 60.
    const plan = buildOrderPlan([batch("P", 30)], new Map([["P", 1]]), AS_OF);
    expect(plan.suggestions).toHaveLength(1);
    expect(plan.suggestions[0]).toMatchObject({ urgency: "Order now", coverDays: 30, shortageStarts: "2026-12-30", gapDays: 30, suggestedQty: 120, estimatedCost: 240 });
    // 1 x (60 + 90) - 30 = 120
  });

  it("says Order soon inside the 30-day buffer, and nothing when cover is comfortable", () => {
    const plan = buildOrderPlan([batch("SOON", 70), batch("OK", 500)], new Map([["SOON", 1], ["OK", 1]]), AS_OF);
    expect(plan.suggestions.map((s) => [s.productCode, s.urgency, s.gapDays])).toEqual([["SOON", "Order soon", 0]]);
    expect(plan.suggestions[0]!.reason).toBe("Stock runs out on 8 Feb 2027. Order within 10 days so the new stock arrives in time.");
  });

  it("never suggests a product with no recent demand", () => {
    expect(buildOrderPlan([batch("P", 1)], new Map(), AS_OF).suggestions).toEqual([]);
    expect(buildOrderPlan([batch("P", 1, { expiryDate: "2026-12-04" })], new Map([["P", 0]]), AS_OF).suggestions).toEqual([]);
  });

  it("does not count expired batches as usable stock, but still counts them as physical stock", () => {
    const plan = buildOrderPlan([batch("P", 1000, { expiryDate: "2026-11-01" }), batch("P", 10, { batch: "B2" })], new Map([["P", 1]]), AS_OF);
    expect(plan.suggestions[0]).toMatchObject({ physicalStock: 1010, usableStock: 10, expiringUnsold: 1000, urgency: "Order now" });
  });

  it("includes a selling product with no stock at all, named from the product list", () => {
    const plan = buildOrderPlan([], new Map([["GONE", 2]]), AS_OF, DEFAULT_STOCK_POLICY, new Map([["GONE", { name: "Test strips", line: "Consumables" }]]));
    expect(plan.suggestions[0]).toMatchObject({ productName: "Test strips", physicalStock: 0, usableStock: 0, coverDays: 0, suggestedQty: 300, estimatedCost: null });
    expect(plan.suggestions[0]!.reason).toBe("Nothing in stock. The shortage has started. An order placed today arrives about 29 Jan 2027.");
    expect(plan.outOfStock).toBe(1);
  });

  it("follows the company's own delivery and target cover", () => {
    const plan = buildOrderPlan([batch("P", 30)], new Map([["P", 1]]), AS_OF, { deliveryDays: 20, targetCoverDays: 30 });
    expect(plan.suggestions[0]).toMatchObject({ urgency: "Order soon", suggestedQty: 20 });
  });

  it("puts Order now first, shortest cover first", () => {
    const plan = buildOrderPlan([batch("A", 50), batch("B", 10), batch("C", 80)], new Map([["A", 1], ["B", 1], ["C", 1]]), AS_OF);
    expect(plan.suggestions.map((s) => s.productCode)).toEqual(["B", "A", "C"]);
    expect([plan.orderNow, plan.orderSoon]).toEqual([2, 1]);
  });

  it("rejects settings outside sensible bounds", () => {
    expect(cleanPolicy({ deliveryDays: "45", targetCoverDays: "60" })).toEqual({ ok: true, value: { deliveryDays: 45, targetCoverDays: 60 } });
    expect(cleanPolicy({ deliveryDays: "0", targetCoverDays: "60" }).ok).toBe(false);
    expect(cleanPolicy({ deliveryDays: "45", targetCoverDays: "6000" }).ok).toBe(false);
    expect(cleanPolicy({ deliveryDays: "4.5", targetCoverDays: "60" }).ok).toBe(false);
  });
});

describe("stock that expires before it can sell (first-expiry-first-out)", () => {
  const ASOF = "2026-11-29";

  it("the reviewed case: 100 units expiring 4 Dec at 1 a day is Order now, shortage on 4 Dec, order today lands after it", () => {
    const plan = buildOrderPlan([batch("P", 100, { expiryDate: "2026-12-04" })], new Map([["P", 1]]), ASOF);
    expect(plan.suggestions).toHaveLength(1);
    const s = plan.suggestions[0]!;
    // 29 Nov to 3 Dec = 5 selling days; a unit cannot be sold on 4 Dec, its expiry date.
    expect(s).toMatchObject({
      urgency: "Order now",
      physicalStock: 100,
      usableStock: 5,
      expiringUnsold: 95,
      coverDays: 5,
      shortageStarts: "2026-12-04",
      arrivesIfOrderedToday: "2027-01-28",
      gapDays: 55,
      suggestedQty: 145, // 1 x (60 + 90) - 5
    });
    expect(s.reason).toBe(
      "100 units in stock, but 95 will expire before they can be sold, so only 5 count. The shortage starts on 4 Dec 2026. Even an order placed today arrives about 28 Jan 2027, 55 days after that.",
    );
  });

  it("boundary: a batch expiring today sells nothing; one expiring tomorrow sells one day", () => {
    expect(projectUsable([{ quantity: 50, expiryDate: "2026-11-29" }], 1, ASOF)).toEqual({ usable: 0, days: 0 });
    expect(projectUsable([{ quantity: 50, expiryDate: "2026-11-30" }], 1, ASOF)).toEqual({ usable: 1, days: 1 });
    const plan = buildOrderPlan([batch("P", 50, { expiryDate: "2026-11-29" })], new Map([["P", 1]]), ASOF);
    expect(plan.suggestions[0]).toMatchObject({ physicalStock: 50, usableStock: 0, coverDays: 0, shortageStarts: "2026-11-29", urgency: "Order now" });
  });

  it("two batches expiring the same day cannot both claim the same sales", () => {
    // 10 days left, 1 a day: only 10 of the 2 x 8 units can sell, not 16.
    const r = projectUsable(
      [
        { quantity: 8, expiryDate: "2026-12-09" },
        { quantity: 8, expiryDate: "2026-12-09" },
      ],
      1,
      ASOF,
    );
    expect(r).toEqual({ usable: 10, days: 10 });
  });

  it("carries demand forward: a later batch starts selling where the earlier one stopped", () => {
    // A: 5 units, expires in 10 days (all 5 sell, days 0-4). B: 20 units, expires in 12 days: sells days 5-11 = 7 units.
    // C: 30 units, never expires: sells from day 12 on.
    const r = projectUsable(
      [
        { quantity: 20, expiryDate: "2026-12-11" },
        { quantity: 30, expiryDate: null },
        { quantity: 5, expiryDate: "2026-12-09" },
      ],
      1,
      ASOF,
    );
    expect(r).toEqual({ usable: 42, days: 42 });
  });

  it("keeps the old recommendation when stock sells well before it expires", () => {
    const withExpiry = buildOrderPlan([batch("P", 30, { expiryDate: "2028-01-01" })], new Map([["P", 1]]), ASOF);
    const without = buildOrderPlan([batch("P", 30)], new Map([["P", 1]]), ASOF);
    expect(withExpiry.suggestions[0]).toMatchObject({ urgency: "Order now", physicalStock: 30, usableStock: 30, expiringUnsold: 0, coverDays: 30, suggestedQty: 120 });
    expect(withExpiry.suggestions).toEqual(without.suggestions);
    expect(withExpiry.suggestions[0]!.reason).not.toMatch(/expire/);
  });

  it("turns a product that looked safe into a suggestion when most of its stock expires first", () => {
    const safeLooking = [batch("P", 500, { expiryDate: "2027-01-10" })]; // 42 days left at 2 a day: 84 of 500 can sell
    const plan = buildOrderPlan(safeLooking, new Map([["P", 2]]), ASOF);
    expect(plan.suggestions[0]).toMatchObject({ physicalStock: 500, usableStock: 84, coverDays: 42, urgency: "Order now" });
  });
});

describe("order budget when some costs are unknown", () => {
  const AS = "2026-11-29";
  // A sells 1 a day with 10 in stock: 1 x 150 - 10 = 140 to order. B sells 1 a day with nothing in stock: 150.
  const demand = new Map([["A", 1], ["B", 1]]);

  it("partly priced: JOD 280 priced so far, B is the product awaiting a quote", () => {
    const plan = buildOrderPlan([batch("A", 10, { unitCost: 2 })], demand, AS, DEFAULT_STOCK_POLICY, new Map([["B", { name: "Product B", line: "Consumables" }]]));
    expect(plan.suggestions.map((s) => [s.productCode, s.suggestedQty, s.estimatedCost])).toEqual([
      ["B", 150, null],
      ["A", 140, 280],
    ]);
    expect({ priced: plan.pricedCost, n: plan.pricedProducts, waiting: plan.awaitingCost }).toEqual({ priced: 280, n: 1, waiting: 1 });
    expect(orderCostText(plan)).toBe("JOD 280 priced so far · 1 product awaiting cost");
  });

  it("fully priced: the estimated total", () => {
    // B has no units in stock, so its recorded cost cannot be averaged: it stays unknown, never zero.
    const empty = buildOrderPlan([batch("A", 10, { unitCost: 2 }), batch("B", 0, { unitCost: 3 })], demand, AS);
    expect(empty.awaitingCost).toBe(1);
    const both = buildOrderPlan([batch("A", 10, { unitCost: 2 }), batch("B", 5, { unitCost: 3 })], demand, AS);
    expect(both.awaitingCost).toBe(0);
    expect(both.pricedCost).toBe(280 + 145 * 3);
    expect(orderCostText(both)).toBe("about JOD 715 at your current stock cost");
  });

  it("entirely unpriced: order cost unknown and how many products need a cost", () => {
    const plan = buildOrderPlan([batch("A", 10, { unitCost: null })], demand, AS);
    expect(orderCostText(plan)).toBe("Order cost unknown · 2 products awaiting cost");
  });

  it("a recorded cost of zero is a price, not a missing one", () => {
    const plan = buildOrderPlan([batch("A", 10, { unitCost: 0 }), batch("B", 5, { unitCost: 0 })], demand, AS);
    expect(plan.suggestions.map((s) => s.estimatedCost)).toEqual([0, 0]);
    expect(orderCostText(plan)).toBe("about JOD 0 at your current stock cost");
  });

  it("an empty plan has no budget line", () => {
    const plan = buildOrderPlan([batch("A", 10_000)], new Map([["A", 1]]), AS);
    expect(plan.suggestions).toEqual([]);
    expect(orderCostText(plan)).toBe("");
  });

  it("the budget covers the whole list, not only the rows a screen shows", () => {
    const many = new Map(Array.from({ length: 30 }, (_, i) => [`P${i}`, 1] as const));
    const plan = buildOrderPlan(Array.from({ length: 30 }, (_, i) => batch(`P${i}`, 10, { unitCost: 1 })), many, AS);
    expect(plan.suggestions).toHaveLength(30);
    expect(plan.pricedCost).toBe(30 * 140);
  });
});
