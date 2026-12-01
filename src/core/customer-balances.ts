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
  /**
   * First day the opening balance / debit / credit columns cover (the statement's "from date"), or null when the file
   * did not say. Alpha's statement is usually a year to date (1 January to `asOf`), so its movement does not match a
   * single month's sales report.
   */
  periodFrom: string | null;
  customers: number;
  owed: { total: number; customers: number };
  credit: { total: number; customers: number };
  /** Largest balances owed to us, largest first. */
  topOwed: CustomerBalanceRow[];
  /** Customers we owe, largest first. Every one is listed: there are few, and each needs a look. */
  credits: CustomerBalanceRow[];
  /** Customers whose opening balance + debits − credits does not give the closing balance. */
  notAddingUp: number;
  /**
   * Supplier accounts of the same statement (Alpha accounts starting with 2), never mixed with customers. `total` is
   * what we owe them, as a positive amount; a supplier with a debit balance (they owe us, e.g. an advance) is listed too.
   */
  suppliers: { total: number; accounts: number; list: CustomerBalanceRow[] };
};

const fils = (n: number) => Math.round(n * 1000);
const ZERO_FILS = 5;

/** Supplier rows use the same shape: `customerCode` / `customerName` hold the supplier's account number and name. */
export function buildCustomerBalances(
  rows: CustomerBalanceRow[],
  asOf: string,
  topN = 10,
  supplierRows: CustomerBalanceRow[] = [],
  periodFrom: string | null = null,
): CustomerBalancesReport {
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
    periodFrom,
    customers: rows.length,
    owed: { total: total(owing), customers: owing.length },
    credit: { total: total(credits), customers: credits.length },
    topOwed: owing.slice(0, topN),
    credits,
    notAddingUp,
    suppliers: {
      total: -total(supplierRows.filter((r) => fils(r.balance) < -ZERO_FILS)),
      accounts: supplierRows.filter((r) => Math.abs(fils(r.balance)) > ZERO_FILS).length,
      list: supplierRows.filter((r) => Math.abs(fils(r.balance)) > ZERO_FILS).sort((a, b) => a.balance - b.balance),
    },
  };
}
