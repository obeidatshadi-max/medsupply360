import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { buildCallList } from "@/core/collections";
import { buildOrderPlan, DEFAULT_STOCK_POLICY } from "@/core/order-suggestions";
import { CallListSection } from "./call-list";
import { OrderPlanSection } from "./order-plan";

const text = (html: string) => html.replace(/<[^>]+>/g, " ").replace(/&#x27;/g, "'").replace(/&amp;/g, "&").replace(/\s+/g, " ");
const row = (customerCode: string, remaining: number, dueDate: string | null, invoiceNo: string) => ({ invoiceNo, customerCode, customerName: `Hospital ${customerCode}`, remaining, dueDate });

describe("Who to call first panel (rendered)", () => {
  it("missing-date only: says so and links the invoice to its customer", () => {
    const html = renderToStaticMarkup(createElement(CallListSection, { list: buildCallList([row("C9", 5000, null, "INV-77")], new Map(), "2026-11-30") }));
    expect(text(html)).toContain("No confirmed overdue invoices · JOD 5,000 needs a due date.");
    expect(text(html)).not.toContain("Nothing is overdue");
    expect(text(html)).toContain("Invoice INV-77 · Hospital C9 C9 JOD 5,000");
    expect(html).toContain('href="/accounts/all?q=C9"');
    expect(html).toContain('href="/finance/invoices/INV-77"');
  });

  it("mixed: ranked list plus the missing-date count and balance", () => {
    const html = renderToStaticMarkup(createElement(CallListSection, { list: buildCallList([row("C9", 5000, null, "INV-77"), row("B1", 800, "2026-07-01", "INV-1")], new Map(), "2026-11-30") }));
    expect(text(html)).toContain("High: JOD 800");
    expect(text(html)).toContain("Also 1 unpaid invoice (JOD 5,000) has no due date, so it is not ranked or counted as overdue.");
    expect(text(html)).toContain("Invoices with no due date (1 · JOD 5,000)");
  });

  it("genuinely empty: nothing is overdue, no missing-date block", () => {
    const html = renderToStaticMarkup(createElement(CallListSection, { list: buildCallList([], new Map(), "2026-11-30") }));
    expect(text(html)).toContain("Nothing is overdue.");
    expect(html).not.toContain("no due date");
  });
});

describe("What to order panel (rendered)", () => {
  const batch = (code: string, quantity: number, unitCost: number | null, expiryDate: string | null = null) => ({ productCode: code, productName: `Product ${code}`, line: "Consumables", batch: "B1", quantity, unitCost, expiryDate });

  it("partly priced: JOD 280 priced so far and product B marked as needing a quote", () => {
    const plan = buildOrderPlan([batch("A", 10, 2)], new Map([["A", 1], ["B", 1]]), "2026-11-29", DEFAULT_STOCK_POLICY, new Map([["B", { name: "Product B", line: "Consumables" }]]));
    const t = text(renderToStaticMarkup(createElement(OrderPlanSection, { plan, reliable: true, custom: false })));
    expect(t).toContain("JOD 280 priced so far · 1 product awaiting cost");
    expect(t).toMatch(/Product B B .*Cost unknown: get a quote/);
    expect(t).not.toContain("about JOD 280");
  });

  it("expiring stock: physical vs usable stock, shortage date and late arrival in buyer words", () => {
    const plan = buildOrderPlan([batch("P", 100, 2, "2026-12-04")], new Map([["P", 1]]), "2026-11-29");
    const t = text(renderToStaticMarkup(createElement(OrderPlanSection, { plan, reliable: true, custom: false })));
    expect(t).toContain("Order now");
    expect(t).toContain("5 of 100 on the shelf");
    expect(t).toContain("100 units in stock, but 95 will expire before they can be sold, so only 5 count.");
    expect(t).toContain("The shortage starts on 4 Dec 2026. Even an order placed today arrives about 28 Jan 2027, 55 days after that.");
    expect(t).toContain("an order today arrives 28 Jan 2027, 55 days later");
  });
});
