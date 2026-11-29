/**
 * The demo's "Who to call first" (Finance) and "What to order" (Inventory) panels. They run the SAME calculation code
 * as the live app on the demo's made-up invoices and stock, so the two screens behave the same way.
 */
import { buildCallList, type CallRisk } from "@/core/collections";
import { buildOrderPlan, DEFAULT_STOCK_POLICY } from "@/core/order-suggestions";
import { paymentBehaviour, type NotEnoughData, type PaymentBehaviour } from "@/core/predictions";
import type { StockBatch } from "@/core/stock-risk";
import { DEMO_AS_OF, invoices as DEMO_INVOICES, stock as DEMO_STOCK, type DemoInvoice, type StockLot } from "./dataset";

const esc = (s: unknown) => String(s).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]!);
const jod = (n: number) => `JOD ${n.toLocaleString("en-US", { maximumFractionDigits: 0 })}`;
const day = (iso: string) => new Date(`${iso}T00:00:00Z`).toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric", timeZone: "UTC" });
const addDays = (iso: string, d: number) => new Date(Date.parse(`${iso}T00:00:00Z`) + d * 86_400_000).toISOString().slice(0, 10);

/**
 * Made-up payment habits (days late on past paid invoices), given to the demo's overdue invoices in order. The page
 * passes its own invoices, so another customer's profile shows its own names, never Sadaf's. Past the list: no history.
 */
const HABITS: number[][] = [
  [60, 75, 90, 85, 95, 80],
  [5, 10, 0, 8, 12],
  [70, 80, 75, 90, 85],
  [35, 40, 45, 42, 50],
];

type DemoOpen = Pick<DemoInvoice, "account" | "value" | "due">;

export function demoCallList(invoices: readonly DemoOpen[] = DEMO_INVOICES) {
  const rows = invoices.map((i, n) => ({ invoiceNo: `DEMO-${n + 1}`, customerCode: `${n}:${i.account}`, customerName: i.account, remaining: i.value, dueDate: i.due }));
  const behaviour = new Map<string, PaymentBehaviour | NotEnoughData>(
    rows.flatMap((r, n) => {
      const late = HABITS[n];
      return late ? [[r.customerCode, paymentBehaviour(late.map((d, i) => ({ dueDate: addDays("2026-01-15", i * 30), paidDate: addDays("2026-01-15", i * 30 + d) })))] as const] : [];
    }),
  );
  return buildCallList(rows, behaviour, DEMO_AS_OF);
}

const TONE: Record<CallRisk, string> = { High: "background:#f8eae5;color:#a44d42", Watch: "background:#fdf3dc;color:#7a5a1c", Low: "background:#e6f2ee;color:#17614f" };
const badge = (label: string, style: string) => `<span style="display:inline-block;border-radius:5px;padding:2px 7px;font-size:11px;font-weight:600;${style}">${esc(label)}</span>`;

export function callListHtml(invoices: readonly DemoOpen[] = DEMO_INVOICES): string {
  const list = demoCallList(invoices);
  const rows = list.lines
    .map(
      (l, i) =>
        `<tr><td>${i + 1}</td><td>${badge(l.risk, TONE[l.risk])}</td><td><b>${esc(l.customerName)}</b><div class="mini" style="white-space:normal">${esc(l.reason)}${l.expectedPayDate ? `. Usually pays around ${esc(day(l.expectedPayDate))}` : ""}.</div></td><td style="text-align:right">${jod(l.overdue)}<div class="mini">${l.invoices} invoice${l.invoices === 1 ? "" : "s"} · oldest ${l.oldestDaysOverdue} d</div></td></tr>`,
    )
    .join("");
  const totals = (["High", "Watch", "Low"] as const).map((r) => badge(`${r}: ${jod(list.totals[r])}`, TONE[r])).join(" ");
  return (
    `<section class="panel" style="margin-top:20px"><div class="panelhead"><div><h2>Who to call first about overdue money (estimate)</h2>` +
    `<p class="sub">Ranked by risk, then by amount. Each customer is compared with how late they usually pay, learned from their paid invoices in the last 12 months. High: well past their normal delay, or more than 180 days late. Watch: later than normal for them. Low: within their normal delay. Worked out inside the app; nothing is sent outside.</p></div></div>` +
    `<p style="margin:0 0 10px">${totals}</p>` +
    `<div class="tablewrap"><table><thead><tr><th>#</th><th>Risk</th><th>Customer and why</th><th style="text-align:right">Overdue</th></tr></thead><tbody>${rows}</tbody></table></div>` +
    (list.withoutHistory > 0 ? `<p class="mini">${list.withoutHistory} customer${list.withoutHistory === 1 ? " has" : "s have"} too few paid invoices, so the risk comes from age alone.</p>` : "") +
    `</section>`
  );
}

/** The demo's stock lots as batches, with demand taken from their months of cover. Equipment has no expiry. */
export function demoOrderPlan(stock: readonly StockLot[] = DEMO_STOCK) {
  const batches: StockBatch[] = stock.map((s) => ({
    productCode: s.id,
    productName: s.name,
    line: s.line,
    batch: "",
    quantity: s.qty,
    unitCost: s.qty > 0 ? s.value / s.qty : null,
    expiryDate: /^\d{4}-\d{2}-\d{2}$/.test(s.expiry) ? s.expiry : null,
  }));
  const demand = new Map(stock.filter((s) => s.months > 0).map((s) => [s.id, s.qty / (s.months * 30)]));
  return buildOrderPlan(batches, demand, DEMO_AS_OF, DEFAULT_STOCK_POLICY);
}

export function orderPlanHtml(stock: readonly StockLot[] = DEMO_STOCK): string {
  const plan = demoOrderPlan(stock);
  const p = plan.policy;
  const rows = plan.suggestions
    .map(
      (s) =>
        `<tr><td><b>${esc(s.productName)}</b><div class="mini">${esc(s.productCode)}</div></td><td>${badge(s.urgency, s.urgency === "Order now" ? TONE.High : TONE.Watch)}</td><td style="text-align:right">${s.usableStock.toLocaleString("en-US")}</td><td style="text-align:right">${(s.dailyDemand * 30).toLocaleString("en-US", { maximumFractionDigits: 1 })}</td><td>${s.usableStock === 0 ? "Out of stock" : esc(day(s.runsOutOn))}${s.gapDays > 0 ? `<div class="mini" style="color:#a44d42">about ${s.gapDays} days with no stock before a new order lands</div>` : ""}</td><td style="text-align:right">${s.suggestedQty.toLocaleString("en-US")}${s.estimatedCost !== null ? `<div class="mini">≈ ${jod(s.estimatedCost)}</div>` : ""}</td></tr>`,
    )
    .join("");
  return (
    `<section class="panel" style="margin-top:20px"><div class="panelhead"><div><h2>What to order and how much (estimate)</h2>` +
    `<p class="sub">Based on recent sales, a supplier delivery time of <b>${p.deliveryDays} days</b> and a target of <b>${p.targetCoverDays} days</b> of stock when the order arrives. The owner can change both numbers. <b>Order now</b>: stock runs out before a new order could arrive. <b>Order soon</b>: order within the next 30 days. Worked out inside the app; nothing is sent outside.</p></div></div>` +
    (plan.suggestions.length === 0
      ? `<p class="mini">No product needs ordering yet.</p>`
      : `<p style="margin:0 0 10px"><b>${plan.orderNow}</b> to order now · <b>${plan.orderSoon}</b> to order soon${plan.estimatedCost > 0 ? ` · about ${jod(plan.estimatedCost)} at current stock cost` : ""}</p>` +
        `<div class="tablewrap"><table><thead><tr><th>Product</th><th>When</th><th style="text-align:right">In stock</th><th style="text-align:right">Sells a month</th><th>Runs out</th><th style="text-align:right">Suggested order</th></tr></thead><tbody>${rows}</tbody></table></div>`) +
    `</section>`
  );
}
