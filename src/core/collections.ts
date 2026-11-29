/**
 * Collections call list: which customers to call first about overdue money. Pure: rows in, list out.
 *
 * One line per customer, because a person calls a customer, not an invoice. Each line has a risk level and the reason
 * for it in words, so the owner can see why a customer is near the top:
 *
 *  - With payment history (enough paid invoices, see `paymentBehaviour`): the oldest overdue invoice is compared with
 *    how late this customer usually pays. Within their usual delay = Low, with the date they would usually pay. Later
 *    than 80% of their past payments = Watch. More than 30 days past that = High.
 *  - Without payment history: the age of the oldest overdue invoice decides it (over 90 days High, over 30 Watch).
 *  - Anything more than 180 days overdue is High whatever the history says.
 *
 * Highest risk first; within a level, the larger overdue amount first. ESTIMATED: a habit is not a promise to pay.
 */
import { daysBetween, roundJod } from "./calc";
import { addDays } from "./tender-money";
import { ESTIMATED, type NotEnoughData, type PaymentBehaviour } from "./predictions";

export type CallRisk = "High" | "Watch" | "Low";

export interface OverdueInvoiceRow {
  invoiceNo: string;
  customerCode: string;
  customerName: string;
  remaining: number;
  /** NULL = the ERP gave no due date: the invoice is never called overdue by a guess. */
  dueDate: string | null;
}

export interface CallLine {
  customerCode: string;
  customerName: string;
  risk: CallRisk;
  /** Overdue money only: invoices past their due date. */
  overdue: number;
  invoices: number;
  oldestDaysOverdue: number;
  /** Typical days late from the customer's paid invoices, or null without enough history. */
  usualDaysLate: number | null;
  /** When the oldest overdue invoice would be paid on the customer's usual habit; null when already past or unknown. */
  expectedPayDate: string | null;
  /** Why the line has its risk, in plain words. */
  reason: string;
}

export interface CallList {
  label: typeof ESTIMATED;
  asOf: string;
  lines: CallLine[];
  totals: Record<CallRisk, number>;
  /** Customers ranked without payment history: their risk comes from age alone. */
  withoutHistory: number;
}

export const HIGH_AFTER_DAYS = 180;
/** Days past the customer's cautious (80%) habit before the line turns High. */
export const PAST_HABIT_HIGH = 30;

const ORDER: Record<CallRisk, number> = { High: 0, Watch: 1, Low: 2 };
const dayWord = (n: number) => `${n} day${n === 1 ? "" : "s"}`;

function judge(oldest: number, oldestDue: string, b: PaymentBehaviour | NotEnoughData | undefined): Pick<CallLine, "risk" | "usualDaysLate" | "expectedPayDate" | "reason"> {
  const late = `${dayWord(oldest)} late`;
  if (!b || b === "Not enough data") {
    const risk: CallRisk = oldest > 90 ? "High" : oldest > 30 ? "Watch" : "Low";
    return { risk, usualDaysLate: null, expectedPayDate: null, reason: `${late}; not enough paid invoices yet to know this customer's habit` };
  }
  const usual = Math.round(b.medianDaysLate);
  const cautious = Math.round(b.p80DaysLate);
  const habit = usual <= 0 ? "usually pays on time" : `usually pays ${dayWord(usual)} late`;
  if (oldest > HIGH_AFTER_DAYS) return { risk: "High", usualDaysLate: usual, expectedPayDate: null, reason: `${late}, more than ${HIGH_AFTER_DAYS} days; ${habit}` };
  if (oldest > cautious + PAST_HABIT_HIGH) return { risk: "High", usualDaysLate: usual, expectedPayDate: null, reason: `${late}; ${habit}, so this is well past their normal` };
  if (oldest > cautious) return { risk: "Watch", usualDaysLate: usual, expectedPayDate: null, reason: `${late}; ${habit}, so this is later than normal for them` };
  const expected = oldest < usual ? addDays(oldestDue, usual) : null;
  return { risk: "Low", usualDaysLate: usual, expectedPayDate: expected, reason: `${late}; within this customer's normal delay (${habit})` };
}

export function buildCallList(rows: readonly OverdueInvoiceRow[], behaviour: ReadonlyMap<string, PaymentBehaviour | NotEnoughData>, asOf: string): CallList {
  const byCustomer = new Map<string, { name: string; overdue: number; invoices: number; oldest: number; oldestDue: string }>();
  for (const r of rows) {
    if (r.remaining <= 0 || r.dueDate === null) continue;
    const days = daysBetween(r.dueDate, asOf);
    if (days <= 0) continue;
    const c = byCustomer.get(r.customerCode) ?? { name: r.customerName, overdue: 0, invoices: 0, oldest: 0, oldestDue: r.dueDate };
    c.overdue += r.remaining;
    c.invoices += 1;
    if (days > c.oldest) {
      c.oldest = days;
      c.oldestDue = r.dueDate;
    }
    byCustomer.set(r.customerCode, c);
  }
  const lines: CallLine[] = [...byCustomer].map(([code, c]) => ({
    customerCode: code,
    customerName: c.name,
    overdue: roundJod(c.overdue),
    invoices: c.invoices,
    oldestDaysOverdue: c.oldest,
    ...judge(c.oldest, c.oldestDue, behaviour.get(code)),
  }));
  lines.sort((a, b) => ORDER[a.risk] - ORDER[b.risk] || b.overdue - a.overdue || a.customerCode.localeCompare(b.customerCode));
  const totals: Record<CallRisk, number> = { High: 0, Watch: 0, Low: 0 };
  for (const l of lines) totals[l.risk] = roundJod(totals[l.risk] + l.overdue);
  return { label: ESTIMATED, asOf, lines, totals, withoutHistory: lines.filter((l) => l.usualDaysLate === null).length };
}
