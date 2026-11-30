/**
 * One invoice in plain words: what was sold, what was paid, what is still open and whether it is late. Pure, so the
 * app's invoice page and the demo show the same facts the same way.
 *
 * "Late" only comes from a due date the ERP supplied. With no due date the invoice is never called late or on time:
 * it says the due date is missing and what to do about it.
 */
import { daysBetween, roundJod } from "./calc";

export interface InvoiceLineIn {
  lineNo: string;
  productCode: string | null;
  productName: string | null;
  quantity: number;
  netSales: number;
  docType: "invoice" | "return";
}

export interface InvoicePaymentIn {
  receiptNo: string;
  receiptDate: string;
  amount: number;
}

export interface InvoiceIn {
  invoiceNo: string;
  customerCode: string;
  customerName: string;
  invoiceDate: string;
  dueDate: string | null;
  lines: InvoiceLineIn[];
  payments: InvoicePaymentIn[];
  /** Remaining amount in the newest unpaid-invoices file, with that file's date; null when the invoice is not in it. */
  open: { remaining: number; asOf: string } | null;
  /** Date of the newest unpaid-invoices file at all, to tell "paid" from "no file yet". */
  latestSnapshot: string | null;
}

export type DueState = "missing" | "late" | "due" | "settled";

export interface InvoiceDetail {
  invoiceNo: string;
  customerCode: string;
  customerName: string;
  invoiceDate: string;
  dueDate: string | null;
  /** Net sales of the lines (before tax, returns taken off). */
  netSales: number;
  paid: number;
  /** Open amount from the newest unpaid-invoices file; 0 when settled; null when no such file was imported. */
  unpaid: number | null;
  dueState: DueState;
  daysLate: number;
  /** One sentence finance can act on. */
  status: string;
  lines: InvoiceLineIn[];
  payments: InvoicePaymentIn[];
}

const moneyFmt = new Intl.NumberFormat("en-US", { maximumFractionDigits: 3 });
const jodText = (n: number) => `JOD ${moneyFmt.format(n)}`;
const day = (iso: string) => new Date(`${iso}T00:00:00Z`).toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric", timeZone: "UTC" });

export function buildInvoiceDetail(i: InvoiceIn): InvoiceDetail {
  const netSales = roundJod(i.lines.reduce((t, l) => t + l.netSales, 0));
  const paid = roundJod(i.payments.reduce((t, p) => t + p.amount, 0));
  const unpaid = i.open ? roundJod(i.open.remaining) : i.latestSnapshot ? 0 : null;
  const asOf = i.open?.asOf ?? i.latestSnapshot;
  let dueState: DueState;
  let daysLate = 0;
  let status: string;
  if (unpaid === 0) {
    dueState = "settled";
    status = `Not in the unpaid-invoices file of ${day(asOf!)}, so it is treated as paid.`;
  } else if (i.dueDate === null) {
    dueState = "missing";
    status = `${unpaid === null ? "Unpaid amount not known yet" : `${jodText(unpaid)} unpaid`}, and Alpha has no due date for this invoice, so nobody can say whether it is late. Add the due date in Alpha and upload the unpaid-invoices file again.`;
  } else {
    const ref = asOf ?? i.dueDate;
    daysLate = Math.max(0, daysBetween(i.dueDate, ref));
    dueState = daysLate > 0 ? "late" : "due";
    const open = unpaid === null ? "Unpaid amount not known yet" : `${jodText(unpaid)} unpaid`;
    status = daysLate > 0 ? `${open}, ${daysLate} day${daysLate === 1 ? "" : "s"} past the due date of ${day(i.dueDate)}.` : `${open}, due on ${day(i.dueDate)}.`;
  }
  return { invoiceNo: i.invoiceNo, customerCode: i.customerCode, customerName: i.customerName, invoiceDate: i.invoiceDate, dueDate: i.dueDate, netSales, paid, unpaid, dueState, daysLate, status, lines: i.lines, payments: i.payments };
}

/** Where the app shows one invoice. */
export const invoiceHref = (invoiceNo: string) => `/finance/invoices/${encodeURIComponent(invoiceNo)}`;
