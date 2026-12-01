/**
 * What customers owe on one date, from a balance statement (one line per customer, no invoices). Pure, so the app and
 * the demo show the same figures.
 *
 * Customers who owe us and customers we owe (credit balances) are kept apart: netting them would hide both. A balance
 * within half a fil of zero is a rounding remainder of the report and counts as neither.
 */
export type CustomerBalanceRow = {
  customerCode: string;
  customerName: string;
  /** Positive: the customer owes us. Negative: we owe the customer. JOD. */
  balance: number;
  openingBalance: number | null;
  periodDebit: number | null;
  periodCredit: number | null;
};

export type CustomerBalancesReport = {
  asOf: string;
  customers: number;
  owed: { total: number; customers: number };
  credit: { total: number; customers: number };
  /** Largest balances owed to us, largest first. */
  topOwed: CustomerBalanceRow[];
  /** Customers we owe, largest first. Every one is listed: there are few, and each needs a look. */
  credits: CustomerBalanceRow[];
  /** Customers whose opening balance + debits − credits does not give the closing balance. */
  notAddingUp: number;
};

const fils = (n: number) => Math.round(n * 1000);
const ZERO_FILS = 5;

export function buildCustomerBalances(rows: CustomerBalanceRow[], asOf: string, topN = 10): CustomerBalancesReport {
  const owing = rows.filter((r) => fils(r.balance) > ZERO_FILS).sort((a, b) => b.balance - a.balance);
  const credits = rows.filter((r) => fils(r.balance) < -ZERO_FILS).sort((a, b) => a.balance - b.balance);
  const total = (list: CustomerBalanceRow[]) => list.reduce((s, r) => s + fils(r.balance), 0) / 1000;
  const notAddingUp = rows.filter(
    (r) =>
      r.openingBalance !== null &&
      r.periodDebit !== null &&
      r.periodCredit !== null &&
      Math.abs(fils(r.openingBalance) + fils(r.periodDebit) - fils(r.periodCredit) - fils(r.balance)) > ZERO_FILS,
  ).length;
  return {
    asOf,
    customers: rows.length,
    owed: { total: total(owing), customers: owing.length },
    credit: { total: total(credits), customers: credits.length },
    topOwed: owing.slice(0, topN),
    credits,
    notAddingUp,
  };
}
