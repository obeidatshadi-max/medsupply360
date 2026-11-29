import "server-only";
import { sql } from "drizzle-orm";
import { getDb } from "@/db/client";
import { buildCallList, type CallList, type OverdueInvoiceRow } from "@/core/collections";
import { paymentBehaviour, type NotEnoughData, type PaidInvoice, type PaymentBehaviour } from "@/core/predictions";

/** Paid invoices from this many days before the snapshot set a customer's payment habit. */
export const HABIT_WINDOW_DAYS = 365;

/**
 * The call list from the newest unpaid-invoice snapshot, or null when none has been imported.
 *
 * A customer's habit comes from invoices that are paid: they received money in the customer receipts file and are not
 * open in the snapshot. The paid day is the last receipt for that invoice; only invoices with a due date count.
 */
export async function companyCallList(companyId: string): Promise<CallList | null> {
  const db = getDb();
  const latest = await db.execute(sql`select max(snapshot_date)::text as d from open_invoice_snapshots where company_id = ${companyId}`);
  const asOf = (latest.rows[0] as { d: string | null } | undefined)?.d;
  if (!asOf) return null;

  const open = await db.execute(sql`
    select i.invoice_no, c.code as customer_code, c.name as customer_name, s.remaining_amount::text as remaining, i.due_date::text as due_date
    from open_invoice_snapshots s
    join invoices i on i.company_id = s.company_id and i.id = s.invoice_id
    join customers c on c.company_id = i.company_id and c.id = i.customer_id
    where s.company_id = ${companyId} and s.snapshot_date = ${asOf}::date
  `);
  const rows: OverdueInvoiceRow[] = (open.rows as Record<string, string | null>[]).map((x) => ({
    invoiceNo: String(x.invoice_no),
    customerCode: String(x.customer_code),
    customerName: String(x.customer_name),
    remaining: Number(x.remaining),
    dueDate: x.due_date,
  }));

  const paid = await db.execute(sql`
    select c.code as customer_code, i.due_date::text as due_date, max(r.receipt_date)::text as paid_date
    from receipts r
    join invoices i on i.company_id = r.company_id and i.id = r.invoice_id
    join customers c on c.company_id = i.company_id and c.id = i.customer_id
    where r.company_id = ${companyId} and i.due_date is not null
      and r.receipt_date <= ${asOf}::date and r.receipt_date > (${asOf}::date - ${HABIT_WINDOW_DAYS}::int)
      and not exists (
        select 1 from open_invoice_snapshots s
        where s.company_id = r.company_id and s.invoice_id = i.id and s.snapshot_date = ${asOf}::date and s.remaining_amount > 0
      )
    group by c.code, i.id, i.due_date
  `);
  const byCustomer = new Map<string, PaidInvoice[]>();
  for (const x of paid.rows as Record<string, string>[]) {
    const list = byCustomer.get(x.customer_code!) ?? [];
    list.push({ dueDate: x.due_date!, paidDate: x.paid_date! });
    byCustomer.set(x.customer_code!, list);
  }
  const behaviour = new Map<string, PaymentBehaviour | NotEnoughData>([...byCustomer].map(([code, list]) => [code, paymentBehaviour(list)]));
  return buildCallList(rows, behaviour, asOf);
}
