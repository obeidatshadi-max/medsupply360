import "server-only";
import { sql } from "drizzle-orm";
import { getDb } from "@/db/client";
import { buildInvoiceDetail, type InvoiceDetail } from "@/core/invoice-detail";

/** One invoice of ONE company, by its ERP number. Null when this company has no such invoice. */
export async function companyInvoice(companyId: string, invoiceNo: string): Promise<InvoiceDetail | null> {
  const db = getDb();
  const head = await db.execute(sql`
    select i.id, i.invoice_no, i.invoice_date::text as invoice_date, i.due_date::text as due_date, c.code as customer_code, c.name as customer_name
    from invoices i join customers c on c.company_id = i.company_id and c.id = i.customer_id
    where i.company_id = ${companyId} and i.invoice_no = ${invoiceNo}
  `);
  const h = head.rows[0] as Record<string, string | null> | undefined;
  if (!h) return null;
  const [lines, payments, latest] = await Promise.all([
    db.execute(sql`
      select l.line_no, p.code, p.name, l.quantity::text as quantity, l.net_sales::text as net_sales, l.doc_type::text as doc_type
      from sales_lines l left join products p on p.company_id = l.company_id and p.id = l.product_id
      where l.company_id = ${companyId} and l.invoice_id = ${h.id}
      order by l.line_no
    `),
    db.execute(sql`
      select receipt_no, receipt_date::text as receipt_date, allocated_amount::text as amount
      from receipts where company_id = ${companyId} and invoice_id = ${h.id}
      order by receipt_date, receipt_no
    `),
    db.execute(sql`select max(snapshot_date)::text as d from open_invoice_snapshots where company_id = ${companyId}`),
  ]);
  const latestSnapshot = (latest.rows[0] as { d: string | null } | undefined)?.d ?? null;
  const open = latestSnapshot
    ? ((await db.execute(sql`select remaining_amount::text as r from open_invoice_snapshots where company_id = ${companyId} and invoice_id = ${h.id} and snapshot_date = ${latestSnapshot}::date`)).rows[0] as { r: string } | undefined)
    : undefined;
  return buildInvoiceDetail({
    invoiceNo: String(h.invoice_no),
    customerCode: String(h.customer_code),
    customerName: String(h.customer_name),
    invoiceDate: String(h.invoice_date),
    dueDate: h.due_date,
    lines: (lines.rows as Record<string, string | null>[]).map((l) => ({ lineNo: String(l.line_no), productCode: l.code, productName: l.name, quantity: Number(l.quantity), netSales: Number(l.net_sales), docType: l.doc_type === "return" ? "return" : "invoice" })),
    payments: (payments.rows as Record<string, string>[]).map((p) => ({ receiptNo: p.receipt_no!, receiptDate: p.receipt_date!, amount: Number(p.amount) })),
    open: open && latestSnapshot ? { remaining: Number(open.r), asOf: latestSnapshot } : null,
    latestSnapshot,
  });
}
