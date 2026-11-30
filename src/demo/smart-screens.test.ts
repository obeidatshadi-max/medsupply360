import { describe, expect, it } from "vitest";
import { callListHtml, demoCallList, demoOrderPlan, orderPlanHtml } from "./smart-screens";

describe("demo smart panels", () => {
  it("shows every risk level on the demo's own overdue invoices", () => {
    const list = demoCallList();
    expect(new Set(list.lines.map((l) => l.risk))).toEqual(new Set(["High", "Watch", "Low"]));
    expect(callListHtml()).toContain("Who to call first");
  });

  it("suggests orders from the demo stock with the default settings", () => {
    const plan = demoOrderPlan();
    expect(plan.orderNow).toBeGreaterThan(0);
    expect(plan.policy).toEqual({ deliveryDays: 60, targetCoverDays: 90 });
    expect(orderPlanHtml()).toContain("What to order and how much");
  });
});

const plain = (html: string) => html.replace(/<[^>]+>/g, " ").replace(/&#39;/g, "'").replace(/&amp;/g, "&").replace(/\s+/g, " ");

describe("demo panels: the three trust fixes", () => {
  it("collections, missing-date only", () => {
    const t = plain(callListHtml([{ account: "Example Hospital", value: 5000, due: null, id: "INV-77" }]));
    expect(t).toContain("No confirmed overdue invoices · JOD 5,000 needs a due date.");
    expect(t).toContain("Invoice INV-77 · Example Hospital JOD 5,000");
    expect(t).toContain("JOD 5,000 unpaid, and Alpha has no due date for this invoice, so nobody can say whether it is late.");
    expect(t).not.toContain("Nothing is overdue");
  });

  it("collections, mixed and genuinely empty", () => {
    const mixed = plain(callListHtml([{ account: "Example Hospital", value: 5000, due: null }, { account: "Late Clinic", value: 800, due: "2026-07-01" }]));
    expect(mixed).toContain("Late Clinic");
    expect(mixed).toContain("Also 1 unpaid invoice (JOD 5,000) has no due date, so it is not ranked or counted as overdue.");
    expect(plain(callListHtml([]))).toContain("Nothing is overdue.");
  });

  it("purchasing, partly priced and expiring stock", () => {
    const lot = (id: string, qty: number, value: number, dailyDemand: number, expiry = "Not applicable") => ({ id, name: `Product ${id}`, line: "Consumables" as const, qty, value, months: qty / (dailyDemand * 30), expiry, risk: "", manufacturer: "" });
    // A: 10 in stock at JOD 2, 1 a day: order 140 = JOD 280. B: same, but no recorded cost.
    const t = plain(orderPlanHtml([lot("A", 10, 20, 1), lot("B", 10, Number.NaN, 1)]));
    expect(t).toContain("JOD 280 priced so far · 1 product awaiting cost");
    expect(t).toMatch(/Product B B .*Cost unknown: get a quote/);
    // Product E: 100 units but the batch expires 5 days after the demo date at 1 a day.
    const e = plain(orderPlanHtml([lot("E", 100, 200, 1, "2026-10-13")]));
    expect(e).toContain("100 units in stock, but 95 will expire before they can be sold, so only 5 count.");
    expect(e).toContain("5 of 100 on the shelf");
    expect(e).toContain("Even an order placed today arrives about 7 Dec 2026, 55 days after that.");
  });
});
