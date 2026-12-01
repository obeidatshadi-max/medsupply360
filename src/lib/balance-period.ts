/**
 * How the balance statement's dates are said on screen, in the app and the demo. A statement's billed / paid columns
 * cover its own period (Alpha's is usually 1 January to the statement date), which is not the period of a monthly
 * sales report, so the dates are always shown next to those columns.
 */
import type { CustomerBalancesReport } from "@/core/customer-balances";
import { dateRange, dayText } from "@/lib/format";

/** The dates the opening balance / billed / paid columns cover, as shown in the column headings. */
export function movementPeriod(b: Pick<CustomerBalancesReport, "asOf" | "periodFrom">): string {
  return b.periodFrom ? dateRange(b.periodFrom, b.asOf) : "the statement's period";
}

type Window = { from: string; to: string };

const isYearToDate = (b: Pick<CustomerBalancesReport, "asOf" | "periodFrom">) =>
  b.periodFrom !== null && b.periodFrom.endsWith("-01-01") && b.periodFrom.slice(0, 4) === b.asOf.slice(0, 4);

/**
 * What the statement's dates mean next to the sales on the same page. `sales` is the window the sales figures cover
 * (the loaded invoice dates), when sales are loaded.
 */
export function periodNote(b: Pick<CustomerBalancesReport, "asOf" | "periodFrom">, sales?: Window | null): string {
  const owed = `The balance is what is owed on ${dayText(b.asOf)}, whatever the period.`;
  if (!b.periodFrom) return `The billed and paid columns cover the period printed on the statement, which this file does not show. ${owed}`;
  const against = sales && !samePeriod(sales, b) ? `the sales on this page (${dateRange(sales.from, sales.to)})` : "a sales report for a shorter period";
  return `The statement covers ${dateRange(b.periodFrom, b.asOf)}${isYearToDate(b) ? " (the year to date)" : ""}: the billed and paid columns add up those dates, so they will not match ${against}. ${owed}`;
}

const samePeriod = (sales: Window, b: Pick<CustomerBalancesReport, "asOf" | "periodFrom">) => b.periodFrom === sales.from && b.asOf === sales.to;

/**
 * The two files side by side, for the top of Finance, when their periods differ: the sales file (one line per invoice,
 * its invoice dates) and the balance statement (its own period, and the one date its balance is on). Null when there
 * is nothing to compare, so the box only appears when the two could be misread together.
 */
export function filePeriods(sales: Window | null, b: Pick<CustomerBalancesReport, "asOf" | "periodFrom"> | null): { file: string; covers: string; use: string }[] | null {
  if (!sales || !b || samePeriod(sales, b)) return null;
  return [
    { file: "Sales file", covers: `Invoices dated ${dateRange(sales.from, sales.to)}`, use: "Sales and margin on this page add up these invoices only." },
    {
      file: "Customer balance statement",
      covers: b.periodFrom ? `${dateRange(b.periodFrom, b.asOf)}${isYearToDate(b) ? " (year to date)" : ""}` : `Up to ${dayText(b.asOf)}`,
      use: `Balances are what each customer owes on ${dayText(b.asOf)}. Its billed and paid columns cover the statement's own period, so do not compare them with the sales figures.`,
    },
  ];
}
