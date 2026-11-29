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
