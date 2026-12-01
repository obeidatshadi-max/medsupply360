import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { buildCustomerBalances } from "@/core/customer-balances";
import { customerBalancesHtml, DEMO_CREDIT_ACCOUNT, DEMO_SUPPLIER_ACCOUNT, demoCustomerBalances } from "@/demo/customer-balances-screen";
import { invoices } from "@/demo/dataset";

describe("customer balances: demo mirrors the app", () => {
  it("each demo account owes what its unpaid invoices show; the advance payment is a credit, kept apart", () => {
    const b = demoCustomerBalances();
    expect(b.owed.total).toBe(invoices.reduce((s, i) => s + i.value, 0));
    expect(b.credit).toEqual({ total: -4250, customers: 1 });
    expect(b.credits.map((c) => c.customerName)).toEqual([DEMO_CREDIT_ACCOUNT]);
    expect(b.notAddingUp).toBe(0);
    // The supplier account is shown apart and never counted with customers.
    expect(b.suppliers).toMatchObject({ total: 18500, accounts: 1 });
    expect(b.suppliers.list.map((s) => s.customerName)).toEqual([DEMO_SUPPLIER_ACCOUNT]);
    expect(customerBalancesHtml()).toContain("Supplier accounts (not customers)");
    // As in the app: the sales file and the statement are shown side by side with their own dates.
    expect(customerBalancesHtml()).toContain("Two files, two periods");
    expect(customerBalancesHtml()).toContain("Invoices dated 1 Jan – 30 Sep");
  });

  it("the panel uses the page's own accounts, so another profile never shows these names", () => {
    const html = customerBalancesHtml([{ account: "Other Profile Clinic", value: 900 }]);
    expect(html).toContain("Other Profile Clinic");
    expect(html).not.toContain(invoices[0]!.account);
    expect(html).toContain("JOD 900");
  });

  it("the demo page shows the panel on Finance and offers the file type on the ERP channel", () => {
    const page = readFileSync("demo/index.html", "utf8");
    expect(page).toContain("window.SadafAccounts.customerBalancesHtml(invoices.filter(matches))");
    expect(page).toContain("customer_balances:{label:'Customer balances (balance statement)'");
  });

  it("a rounding remainder is neither owed nor a credit", () => {
    const b = buildCustomerBalances([{ customerCode: "C", customerName: "C", balance: -0.001, openingBalance: null, periodDebit: null, periodCredit: null }], "2026-10-31");
    expect(b).toMatchObject({ owed: { customers: 0 }, credit: { customers: 0 } });
  });
});
