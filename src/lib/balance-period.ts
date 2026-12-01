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

/** What the statement's dates mean next to a sales report for a shorter period. */
export function periodNote(b: Pick<CustomerBalancesReport, "asOf" | "periodFrom">): string {
  if (!b.periodFrom) return "The billed and paid columns cover the period printed on the statement, which this file does not show. The balance is what is owed on the statement date.";
  const ytd = b.periodFrom.endsWith("-01-01") && b.periodFrom.slice(0, 4) === b.asOf.slice(0, 4);
  return `The statement covers ${dateRange(b.periodFrom, b.asOf)}${ytd ? " (the year to date)" : ""}: the billed and paid columns add up those dates, so they will not match a sales report for one month. The balance is what is owed on ${dayText(b.asOf)}, whatever the period.`;
}
