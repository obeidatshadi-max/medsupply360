import { CustomerLink } from "@/components/customer-link";
import { callListEmptyText, missingDueText, type CallList, type CallRisk } from "@/core/collections";
import { invoiceHref } from "@/core/invoice-detail";
import { daysText, jod } from "@/lib/format";

const TONE: Record<CallRisk, string> = {
  High: "bg-bad-soft text-bad",
  Watch: "bg-[#fdf3dc] text-[#7a5a1c]",
  Low: "bg-[#e6f2ee] text-brand",
};

const dayLabel = (iso: string) => new Date(`${iso}T00:00:00Z`).toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric", timeZone: "UTC" });

/** "Who to call first": overdue customers ranked by risk, each with the reason in words. Computed inside the app. */
export function CallListSection({ list, limit = 15 }: { list: CallList; limit?: number }) {
  const shown = list.lines.slice(0, limit);
  const empty = callListEmptyText(list);
  const alsoMissing = missingDueText(list);
  return (
    <section aria-label="Who to call first" className="mt-5 rounded-[9px] border border-line bg-white p-[15px] md:p-[21px]">
      <h2 className="text-sm font-semibold">Who to call first about overdue money (estimate)</h2>
      <p className="mt-1 text-xs text-muted">
        Ranked by risk, then by amount. Each customer is compared with how late they usually pay, learned from their paid invoices in the last 12 months. High: well past their normal delay, or more than 180 days late. Watch: later than normal for
        them. Low: within their normal delay. Worked out inside the app; nothing is sent outside.
      </p>
      {empty !== null ? (
        <p className="mt-3 text-sm text-muted" data-testid="call-list-empty">
          {empty}
        </p>
      ) : (
        <>
          <ul className="mt-3 flex flex-wrap gap-2 text-xs">
            {(["High", "Watch", "Low"] as const).map((r) => (
              <li key={r} className={`rounded-full px-3 py-1 font-semibold ${TONE[r]}`}>
                {r}: {jod(list.totals[r])}
              </li>
            ))}
          </ul>
          <ol className="mt-3 divide-y divide-line rounded-lg border border-line">
            {shown.map((l, i) => (
              <li key={l.customerCode} className="grid gap-1 px-3 py-2.5 text-sm md:grid-cols-[2rem_1fr_auto] md:items-center md:gap-3">
                <span className="text-xs text-muted tabular-nums">{i + 1}</span>
                <span>
                  <span className={`me-2 rounded px-1.5 py-0.5 text-[11px] font-semibold ${TONE[l.risk]}`}>{l.risk}</span>
                  <CustomerLink code={l.customerCode} name={l.customerName} /> <span className="text-xs text-muted">{l.customerCode}</span>
                  <span className="block text-xs text-muted">
                    {l.reason}
                    {l.expectedPayDate ? `. Usually pays around ${dayLabel(l.expectedPayDate)}` : ""}.
                  </span>
                </span>
                <span className="text-right tabular-nums">
                  {jod(l.overdue)}
                  <span className="block text-xs text-muted">
                    {l.invoices} invoice{l.invoices === 1 ? "" : "s"} · oldest {daysText(l.oldestDaysOverdue)}
                  </span>
                </span>
              </li>
            ))}
          </ol>
          {list.lines.length > shown.length ? <p className="mt-2 text-xs text-muted">Showing the first {shown.length} of {list.lines.length} customers.</p> : null}
          {list.withoutHistory > 0 ? (
            <p className="mt-2 text-xs text-muted">
              {list.withoutHistory} customer{list.withoutHistory === 1 ? " has" : "s have"} fewer than 5 paid invoices with a due date, so {list.withoutHistory === 1 ? "its" : "their"} risk comes from age alone. Import the customer receipts file to
              learn their habits.
            </p>
          ) : null}
        </>
      )}
      {alsoMissing ? (
        <p className="mt-3 text-sm" data-testid="call-list-missing">
          {alsoMissing}
        </p>
      ) : null}
      <MissingDueList list={list} />
    </section>
  );
}

/** The unpaid invoices with no due date, each with a link to its customer so finance can find it and add the date. */
function MissingDueList({ list }: { list: CallList }) {
  const m = list.missingDueDate.invoices;
  if (m.length === 0) return null;
  return (
    <details className="mt-2 rounded-lg border border-line bg-surface p-3 text-sm" open={list.lines.length === 0}>
      <summary className="cursor-pointer font-medium">
        Invoices with no due date ({m.length} · {jod(list.missingDueDate.amount)})
      </summary>
      <p className="mt-1 text-xs text-muted">Open an invoice to see its lines and payments. Ask finance to add the due date in Alpha and upload the unpaid-invoices file again. Until then these are counted in the unpaid total but cannot be called overdue.</p>
      <ul className="mt-2 divide-y divide-line">
        {m.map((i) => (
          <li key={i.invoiceNo} className="flex flex-wrap items-baseline justify-between gap-2 py-1.5">
            <span>
              Invoice{" "}
              <a href={invoiceHref(i.invoiceNo)} className="font-semibold text-brand underline underline-offset-2">
                {i.invoiceNo}
              </a>{" "}
              · <CustomerLink code={i.customerCode} name={i.customerName} /> <span className="text-xs text-muted">{i.customerCode}</span>
            </span>
            <span className="tabular-nums">{jod(i.remaining)}</span>
          </li>
        ))}
      </ul>
    </details>
  );
}
