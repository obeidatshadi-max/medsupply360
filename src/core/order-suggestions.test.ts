import { describe, expect, it } from "vitest";
import { buildOrderPlan, cleanPolicy, DEFAULT_STOCK_POLICY } from "./order-suggestions";
import type { StockBatch } from "./stock-risk";

const AS_OF = "2026-11-30";
const batch = (productCode: string, quantity: number, extra: Partial<StockBatch> = {}): StockBatch => ({ productCode, productName: `Product ${productCode}`, line: "Consumables", batch: "B1", quantity, unitCost: 2, expiryDate: null, ...extra });

describe("order suggestions", () => {
  it("says Order now when stock runs out before a new order could arrive, and how much brings it to target", () => {
    // 1 a day, 30 in stock: runs out in 30 days, delivery takes 60.
    const plan = buildOrderPlan([batch("P", 30)], new Map([["P", 1]]), AS_OF);
    expect(plan.suggestions).toHaveLength(1);
    expect(plan.suggestions[0]).toMatchObject({ urgency: "Order now", coverDays: 30, runsOutOn: "2026-12-30", gapDays: 30, suggestedQty: 120, estimatedCost: 240 });
    // 1 x (60 + 90) - 30 = 120
  });

  it("says Order soon inside the 30-day buffer, and nothing when cover is comfortable", () => {
    const plan = buildOrderPlan([batch("SOON", 70), batch("OK", 500)], new Map([["SOON", 1], ["OK", 1]]), AS_OF);
    expect(plan.suggestions.map((s) => [s.productCode, s.urgency, s.gapDays])).toEqual([["SOON", "Order soon", 0]]);
  });

  it("never suggests a product with no recent demand", () => {
    expect(buildOrderPlan([batch("P", 1)], new Map(), AS_OF).suggestions).toEqual([]);
  });

  it("does not count expired batches as usable stock", () => {
    const plan = buildOrderPlan([batch("P", 1000, { expiryDate: "2026-11-01" }), batch("P", 10, { batch: "B2" })], new Map([["P", 1]]), AS_OF);
    expect(plan.suggestions[0]).toMatchObject({ usableStock: 10, urgency: "Order now" });
  });

  it("includes a selling product with no stock at all, named from the product list", () => {
    const plan = buildOrderPlan([], new Map([["GONE", 2]]), AS_OF, DEFAULT_STOCK_POLICY, new Map([["GONE", { name: "Test strips", line: "Consumables" }]]));
    expect(plan.suggestions[0]).toMatchObject({ productName: "Test strips", usableStock: 0, coverDays: 0, suggestedQty: 300, estimatedCost: null });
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
