import "server-only";
import { sql } from "drizzle-orm";
import { getDb } from "@/db/client";
import { buildCustomerBalances, type CustomerBalanceRow, type CustomerBalancesReport } from "@/core/customer-balances";

/** Customer balances from the company's newest balance statement, or null when none has been imported. */
export async function companyCustomerBalances(companyId: string, topN = 10): Promise<CustomerBalancesReport | null> {
  const db = getDb();
  const latest = await db.execute(sql`select max(snapshot_date)::text as d from customer_balance_snapshots where company_id = ${companyId}`);
  const asOf = (latest.rows[0] as { d: string | null } | undefined)?.d;
  if (!asOf) return null;
  const r = await db.execute(sql`
    select c.code as customer_code, c.name as customer_name, s.balance::text as balance,
      s.opening_balance::text as opening_balance, s.period_debit::text as period_debit, s.period_credit::text as period_credit
    from customer_balance_snapshots s
    join customers c on c.company_id = s.company_id and c.id = s.customer_id
    where s.company_id = ${companyId} and s.snapshot_date = ${asOf}
  `);
  // The supplier accounts of the same statement date.
  const s = await db.execute(sql`
    select account_code as customer_code, account_name as customer_name, balance::text as balance,
      opening_balance::text as opening_balance, period_debit::text as period_debit, period_credit::text as period_credit
    from supplier_balance_snapshots
    where company_id = ${companyId} and snapshot_date = ${asOf}
  `);
  // One statement per date, so one start date; the earliest if two uploads for the same date ever disagreed.
  const p = await db.execute(sql`
    select least(
      (select min(period_from) from customer_balance_snapshots where company_id = ${companyId} and snapshot_date = ${asOf}),
      (select min(period_from) from supplier_balance_snapshots where company_id = ${companyId} and snapshot_date = ${asOf})
    )::text as d
  `);
  const periodFrom = (p.rows[0] as { d: string | null } | undefined)?.d ?? null;
  const num = (v: string | null) => (v === null ? null : Number(v));
  const toRow = (x: Record<string, string | null>): CustomerBalanceRow => ({
    customerCode: String(x.customer_code),
    customerName: String(x.customer_name),
    balance: Number(x.balance),
    openingBalance: num(x.opening_balance),
    periodDebit: num(x.period_debit),
    periodCredit: num(x.period_credit),
  });
  return buildCustomerBalances((r.rows as Record<string, string | null>[]).map(toRow), asOf, topN, (s.rows as Record<string, string | null>[]).map(toRow), periodFrom);
}
