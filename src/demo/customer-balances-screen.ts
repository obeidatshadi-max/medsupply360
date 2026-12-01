/**
 * The demo's "Customer balances" panel on Finance. It runs the SAME calculation code as the live app
 * (`buildCustomerBalances`) on made-up balances worked out from the page's own demo invoices, so another customer's
 * profile shows its own names. One made-up credit balance (an advance payment) shows how the app lists credits apart.
 */
import { buildCustomerBalances, type CustomerBalanceRow } from "@/core/customer-balances";
import { filePeriods, movementPeriod, periodNote } from "@/lib/balance-period";
import { dayText } from "@/lib/format";
import { DEMO_AS_OF, invoices as DEMO_INVOICES, type DemoInvoice } from "./dataset";

const esc = (s: unknown) => String(s).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]!);
/** Same money style as the live app: fils only when present. */
const money = (n: number) => `JOD ${n.toLocaleString("en-US", { maximumFractionDigits: 3 })}`;

export const DEMO_CREDIT_ACCOUNT = "Demo account with an advance payment";
export const DEMO_SUPPLIER_ACCOUNT = "Demo supplier account";

/** Made-up statement lines: each demo account owes what its invoices show; opening and period amounts are invented. */
export function demoCustomerBalances(invoices: readonly Pick<DemoInvoice, "account" | "value">[] = DEMO_INVOICES) {
  const owed = new Map<string, number>();
  for (const i of invoices) owed.set(i.account, (owed.get(i.account) ?? 0) + i.value);
  const rows: CustomerBalanceRow[] = [...owed].map(([name, balance], n) => {
    const opening = Math.round(balance * 0.6);
    const periodDebit = Math.round(balance * 1.5);
    return { customerCode: `DEMO-C${String(n + 1).padStart(3, "0")}`, customerName: name, balance, openingBalance: opening, periodDebit, periodCredit: opening + periodDebit - balance };
  });
  rows.push({ customerCode: "DEMO-C900", customerName: DEMO_CREDIT_ACCOUNT, balance: -4250, openingBalance: 0, periodDebit: 1750, periodCredit: 6000 });
  const suppliers: CustomerBalanceRow[] = [{ customerCode: "DEMO-S01", customerName: DEMO_SUPPLIER_ACCOUNT, balance: -18500, openingBalance: -12000, periodDebit: 30000, periodCredit: 36500 }];
  // Like Alpha's statement: a year to date, from 1 January to the statement date.
  return buildCustomerBalances(rows, DEMO_AS_OF, 10, suppliers, `${DEMO_AS_OF.slice(0, 4)}-01-01`);
}

function tableHtml(rows: CustomerBalanceRow[], period: string, first = "Customer"): string {
  const heads = [first, "Balance", "Opening balance", `Billed, ${period}`, `Paid or credited, ${period}`];
  const cell = (label: string, body: string, right = true) => `<td data-label="${esc(label)}"${right ? ' style="text-align:right"' : ""}><div>${body}</div></td>`;
  const amount = (n: number | null) => (n === null ? "—" : money(n));
  const body = rows
    .map(
      (c) =>
        `<tr>${cell(heads[0]!, `<b>${esc(c.customerName)}</b> <span class="mini">${esc(c.customerCode)}</span>`, false)}${cell(heads[1]!, money(c.balance))}${cell(heads[2]!, amount(c.openingBalance))}${cell(heads[3]!, amount(c.periodDebit))}${cell(heads[4]!, amount(c.periodCredit))}</tr>`,
    )
    .join("");
  return `<div class="tablewrap"><table><thead><tr>${heads.map((h, i) => `<th${i > 0 ? ' style="text-align:right"' : ""}>${h}</th>`).join("")}</tr></thead><tbody>${body}</tbody></table></div>`;
}

/** The demo's sales cover its DEMO_PERIOD (Jan-Sep 2026): shown beside the statement's own period, as in the app. */
export const DEMO_SALES_WINDOW = { from: "2026-01-01", to: "2026-09-30" };

export function customerBalancesHtml(invoices: readonly Pick<DemoInvoice, "account" | "value">[] = DEMO_INVOICES): string {
  const b = demoCustomerBalances(invoices);
  const card = (label: string, value: string, note: string) => `<div class="stat"><div class="label">${esc(label)}</div><div class="value">${esc(value)}</div><div class="note">${esc(note)}</div></div>`;
  const periods = filePeriods(DEMO_SALES_WINDOW, b);
  const box = periods
    ? `<div class="note" style="margin:0 0 12px;padding:10px 12px;border:1px solid #b18b42;border-radius:8px;white-space:normal" data-testid="file-periods"><b>Two files, two periods</b><br>The figures on this page come from files that cover different dates. Read each figure with its own dates.${periods.map((r) => `<div style="margin-top:6px"><b>${esc(r.file)}:</b> ${esc(r.covers)}. <span class="mini" style="white-space:normal">${esc(r.use)}</span></div>`).join("")}</div>`
    : "";
  return (
    `<section class="panel" style="margin-top:20px" data-testid="customer-balances">${box}<div class="panelhead"><div><h2>Customer balances on ${esc(dayText(b.asOf))}</h2>` +
    `<p class="sub">From the customer balance statement (one line per customer). It has no invoices, so it shows how much is owed, not how late. It is a separate source from the unpaid invoices: the two are never added together.</p><p class="sub">${esc(periodNote(b, DEMO_SALES_WINDOW))}</p></div></div>` +
    `<div class="stats">${card("Customers owe us", money(b.owed.total), `${b.owed.customers} customer${b.owed.customers === 1 ? "" : "s"} with a debit balance`)}${card("We owe customers", money(Math.abs(b.credit.total)), `${b.credit.customers} credit balance${b.credit.customers === 1 ? "" : "s"}`)}${card("Customers on the statement", String(b.customers), `On ${dayText(b.asOf)}`)}${b.suppliers.accounts > 0 ? card("We owe suppliers", money(b.suppliers.total), `${b.suppliers.accounts} supplier account${b.suppliers.accounts === 1 ? "" : "s"} on the same statement`) : ""}</div>` +
    `<h3 style="font-size:14px;margin:16px 0 6px">Largest balances owed to us</h3>${tableHtml(b.topOwed, movementPeriod(b))}` +
    (b.credits.length > 0
      ? `<h3 style="font-size:14px;margin:16px 0 6px">Credit balances (we owe these customers)</h3><p class="mini" style="white-space:normal">Often an advance payment, a return not yet refunded, or an account that is not really a customer. Check each one.</p>${tableHtml(b.credits, movementPeriod(b))}`
      : "") +
    (b.suppliers.list.length > 0
      ? `<h3 style="font-size:14px;margin:16px 0 6px">Supplier accounts (not customers)</h3><p class="mini" style="white-space:normal">Accounts on the statement that are not customer accounts (in Alpha they do not start with 1). A negative balance is money we owe the supplier. Kept apart from everything customers owe.</p>${tableHtml(b.suppliers.list, movementPeriod(b), "Supplier")}`
      : "") +
    `</section>`
  );
}
