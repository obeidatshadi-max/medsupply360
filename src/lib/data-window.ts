import "server-only";
import { sql } from "drizzle-orm";
import { getDb } from "@/db/client";
import { dataWindow, type DataWindow } from "@/core/data-window";

/** The dates the loaded sales really cover this year (see core/data-window). `to` is the window end. */
export async function invoiceWindow(companyId: string, to: string): Promise<DataWindow> {
  const yearStart = `${to.slice(0, 4)}-01-01`;
  const r = await getDb().execute(sql`
    select min(invoice_date) filter (where invoice_date >= ${yearStart}::date and invoice_date <= ${to}::date)::text as first,
      bool_or(invoice_date < ${yearStart}::date) as earlier
    from invoices where company_id = ${companyId}
  `);
  const row = r.rows[0] as { first: string | null; earlier: boolean | null } | undefined;
  return dataWindow(to, row?.first ?? null, row?.earlier === true);
}

/** The dates the loaded receipts really cover this year. */
export async function receiptWindow(companyId: string, to: string): Promise<DataWindow> {
  const yearStart = `${to.slice(0, 4)}-01-01`;
  const r = await getDb().execute(sql`
    select min(receipt_date) filter (where receipt_date >= ${yearStart}::date and receipt_date <= ${to}::date)::text as first,
      bool_or(receipt_date < ${yearStart}::date) as earlier
    from receipts where company_id = ${companyId}
  `);
  const row = r.rows[0] as { first: string | null; earlier: boolean | null } | undefined;
  return dataWindow(to, row?.first ?? null, row?.earlier === true);
}
