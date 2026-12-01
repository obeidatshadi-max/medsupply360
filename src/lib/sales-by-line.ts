import "server-only";
import { sql } from "drizzle-orm";
import { getDb } from "@/db/client";
import { buildSalesByLine, type LineSums } from "@/core/sales-by-line";
import { invoiceWindow } from "@/lib/data-window";

/**
 * Sales and margin by product line this year so far, against the same dates last year. `today` is the window end.
 * The window starts at the first loaded invoice when the files start after 1 January (see core/data-window).
 */
export async function companySalesByLine(companyId: string, today: string) {
  const w = await invoiceWindow(companyId, today);
  const { from: yearStart, priorFrom: priorStart, priorTo: priorEnd } = w;
  const r = await getDb().execute(sql`
    select p.line::text as line,
      case when i.invoice_date >= ${yearStart}::date then 'current' else 'prior' end as period,
      sum(s.net_sales)::text as sales,
      coalesce(sum(s.net_sales) filter (where s.product_cost is not null), 0)::text as costed_sales,
      coalesce(sum(s.product_cost), 0)::text as cost,
      count(*) filter (where s.product_cost is null)::int as without_cost
    from sales_lines s
    join invoices i on i.company_id = s.company_id and i.id = s.invoice_id
    left join products p on p.company_id = s.company_id and p.id = s.product_id
    where s.company_id = ${companyId}
      and ((i.invoice_date >= ${yearStart}::date and i.invoice_date <= ${today}::date)
        or (i.invoice_date >= ${priorStart}::date and i.invoice_date <= ${priorEnd}::date))
    group by 1, 2
  `);
  const sums: LineSums[] = (r.rows as Record<string, string | number>[]).map((x) => ({
    // No product on the line: the invoice came from an invoice-totals file.
    line: (x.line ?? null) as LineSums["line"],
    period: x.period as LineSums["period"],
    sales: Number(x.sales),
    costedSales: Number(x.costed_sales),
    cost: Number(x.cost),
    linesWithoutCost: Number(x.without_cost),
  }));
  return { ...buildSalesByLine(sums), ...w };
}
