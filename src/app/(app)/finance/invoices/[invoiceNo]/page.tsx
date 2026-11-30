import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { CustomerLink } from "@/components/customer-link";
import { PageHeading } from "@/components/page-heading";
import type { DueState } from "@/core/invoice-detail";
import { requireUser } from "@/lib/auth/current-user";
import { dayText, jod } from "@/lib/format";
import { companyInvoice } from "@/lib/invoice-detail";

export const metadata: Metadata = { title: "Invoice" };

const TONE: Record<DueState, string> = {
  missing: "border-[#e8d6a8] bg-[#fdf3dc] text-[#7a5a1c]",
  late: "border-bad bg-bad-soft text-bad",
  due: "border-line bg-white text-ink",
  settled: "border-line bg-[#e6f2ee] text-brand",
};
const qty = (n: number) => n.toLocaleString("en-US", { maximumFractionDigits: 3 });

/** One invoice: lines, payments, what is still open, and whether it is late (only from a due date Alpha supplied). */
export default async function InvoicePage({ params }: { params: Promise<{ invoiceNo: string }> }) {
  const user = await requireUser();
  if (user.guest) return <PageHeading eyebrow="Finance & profitability" title="Invoice" sub="Please sign in with a company account to see this page." />;
  const invoiceNo = decodeURIComponent((await params).invoiceNo);
  const inv = await companyInvoice(user.companyId, invoiceNo);
  if (!inv) notFound();

  const tiles = [
    { label: "Invoice date", value: dayText(inv.invoiceDate), note: "From the sales file" },
    { label: "Due date", value: inv.dueDate ? dayText(inv.dueDate) : "Missing", note: inv.dueDate ? "From Alpha" : "Alpha has no due date for this invoice" },
    { label: "Unpaid now", value: inv.unpaid === null ? "Not known" : jod(inv.unpaid), note: inv.unpaid === null ? "Import the unpaid-invoices file" : "From the newest unpaid-invoices file" },
    { label: "Paid so far", value: jod(inv.paid), note: inv.payments.length === 0 ? "No receipt linked to this invoice" : `${inv.payments.length} receipt line${inv.payments.length === 1 ? "" : "s"}` },
  ];

  return (
    <div className="space-y-6">
      <PageHeading eyebrow={`${user.companyName} · Finance & profitability · Invoice`} title={`Invoice ${inv.invoiceNo}`} sub="Everything the imported Alpha files say about this invoice." />
      <p className="text-sm">
        Customer: <CustomerLink code={inv.customerCode} name={inv.customerName} /> <span className="text-xs text-muted">{inv.customerCode}</span>
        {" · "}
        <a href="/finance" className="text-brand underline underline-offset-2">
          Back to Finance
        </a>
      </p>
      <p role="status" data-testid="invoice-status" className={`rounded-lg border px-4 py-3 text-sm ${TONE[inv.dueState]}`}>
        {inv.status}
      </p>
      <div className="grid grid-cols-2 gap-[10px] md:gap-[14px] min-[1000px]:grid-cols-4">
        {tiles.map((t) => (
          <div key={t.label} data-figure className="rounded-[9px] border border-line bg-white p-[15px] md:p-[21px]">
            <p className="text-[11px] text-muted md:text-xs">{t.label}</p>
            <p className="my-2 text-xl tracking-[-0.6px] md:text-2xl">{t.value}</p>
            <p className="text-[10px] text-muted md:text-[11px]">{t.note}</p>
          </div>
        ))}
      </div>

      <section aria-label="Lines">
        <h2 className="text-sm font-semibold">What was sold (net, before tax)</h2>
        {inv.lines.length === 0 ? (
          <p className="mt-2 text-sm text-muted">No lines from the sales file.</p>
        ) : (
          <div className="mt-2 overflow-x-auto rounded-lg border border-line bg-white">
            <table className="w-full text-left text-sm">
              <thead className="text-xs text-muted">
                <tr>
                  <th className="px-3 py-2 font-medium">Line</th>
                  <th className="px-3 py-2 font-medium">Product</th>
                  <th className="px-3 py-2 text-right font-medium">Quantity</th>
                  <th className="px-3 py-2 text-right font-medium">Net sales</th>
                </tr>
              </thead>
              <tbody>
                {inv.lines.map((l) => (
                  <tr key={l.lineNo} className="border-t border-line">
                    <td className="px-3 py-2">{l.lineNo}</td>
                    <td className="px-3 py-2">
                      {l.productName ?? "Whole invoice (not split by product)"} {l.productCode ? <span className="text-xs text-muted">{l.productCode}</span> : null}
                      {l.docType === "return" ? <span className="ms-2 text-xs text-bad">return</span> : null}
                    </td>
                    <td className="px-3 py-2 text-right tabular-nums">{l.productCode ? qty(l.quantity) : "—"}</td>
                    <td className="px-3 py-2 text-right tabular-nums">{jod(l.netSales)}</td>
                  </tr>
                ))}
                <tr className="border-t border-line font-semibold">
                  <td className="px-3 py-2" colSpan={3}>
                    Total
                  </td>
                  <td className="px-3 py-2 text-right tabular-nums">{jod(inv.netSales)}</td>
                </tr>
              </tbody>
            </table>
          </div>
        )}
      </section>

      <section aria-label="Payments">
        <h2 className="text-sm font-semibold">Payments received against it</h2>
        {inv.payments.length === 0 ? (
          <p className="mt-2 text-sm text-muted">No receipt in the customer receipts file is linked to this invoice.</p>
        ) : (
          <ul className="mt-2 divide-y divide-line rounded-lg border border-line bg-white text-sm">
            {inv.payments.map((p, i) => (
              <li key={`${p.receiptNo}-${i}`} className="flex justify-between gap-3 px-3 py-2">
                <span>
                  Receipt <b>{p.receiptNo}</b> · {dayText(p.receiptDate)}
                </span>
                <span className="tabular-nums">{jod(p.amount)}</span>
              </li>
            ))}
          </ul>
        )}
      </section>
    </div>
  );
}
