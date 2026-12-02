import type { Metadata } from "next";
import { CustomerLink } from "@/components/customer-link";
import { Glossary } from "@/components/glossary";
import { InfoTerm } from "@/components/info-term";
import type { Term } from "@/core/glossary";
import { PageHeading } from "@/components/page-heading";
import { LineFilter } from "@/components/line-filter";
import { salesForLine } from "@/core/line-filter";
import { currentLine } from "@/lib/line";
import { AssignActionLink } from "@/components/assign-action-link";
import { windowEnd } from "@/core/freshness";
import { PeriodTag } from "@/components/period-tag";
import { AGING_BUCKETS } from "@/core/receivables";
import { companyDataSummary } from "@/lib/company-data-summary";
import { requireUser } from "@/lib/auth/current-user";
import { businessToday } from "@/lib/business-date";
import { companyReceivables } from "@/lib/receivables";
import { companyCallList } from "@/lib/collections";
import { companyCustomerBalances } from "@/lib/customer-balances";
import { CustomerBalancesSection, FilePeriods } from "@/components/customer-balances";
import { CallListSection } from "@/components/call-list";
import { companyCash } from "@/lib/cash";
import { companySalesByLine } from "@/lib/sales-by-line";
import { UNSPLIT } from "@/core/sales-by-line";
import { addDays, dateRange, dayText, daysText, jod, monthText, pct, signedPct } from "@/lib/format";

export const metadata: Metadata = { title: "Finance & receivables" };

export default async function FinancePage() {
  const user = await requireUser();
  if (user.guest) {
    return (
      <PageHeading
        eyebrow="Finance & profitability"
        title="Sales, margin and receivables"
        sub="Please sign in with a company account to see this page. It uses the data you imported. Guests see demonstration numbers on the Overview page only."
      />
    );
  }

  const today = businessToday();
  const d = await companyDataSummary(user.companyId);
  const line = await currentLine();
  const [r, allSales, cash, calls, balances] = await Promise.all([
    companyReceivables(user.companyId),
    companySalesByLine(user.companyId, windowEnd(today, d.latestInvoice)),
    companyCash(user.companyId, windowEnd(today, d.latestReceipt)),
    companyCallList(user.companyId),
    companyCustomerBalances(user.companyId),
  ]);
  const sales = salesForLine(allSales, line);
  // The loaded invoice dates, shown beside the balance statement's own period so the two are not read as one.
  const salesPeriod = d.invoices > 0 ? { from: allSales.from, to: allSales.to } : null;
  const periods = <FilePeriods sales={salesPeriod} b={balances} />;
  const salesSection = (
    <>
      <LineFilter current={line} note="Sales and margin follow the line you choose. Cash collected and unpaid invoices are not split by line." />
      <SalesByLine sales={sales} />
      <CashCollected cash={cash} />
    </>
  );
  if (!r) {
    return (
      <div>
        <PageHeading
          eyebrow={`${user.companyName} · Finance & profitability`}
          title="Sales, margin and receivables"
          sub={
            balances
              ? "You have not imported the unpaid-invoices file yet, so how late customers pay is not known. What each customer owes comes from the customer balance statement below. Import the unpaid-invoices file (E05) to see the ages."
              : "You have not imported the unpaid-invoices file yet. Import it (file E05) to see how much customers owe and how late they are."
          }
        />
        {periods}
        {salesSection}
        {balances ? <CustomerBalancesSection b={balances} alsoUnpaidInvoices={false} sales={salesPeriod} /> : null}
        {user.role === "owner" ? (
          <a href="/imports" className="rounded-[7px] bg-brand px-4 py-2 text-sm font-semibold text-brand-ink hover:bg-[#125747]">
            Import data
          </a>
        ) : null}
      </div>
    );
  }

  const largest = Math.max(1, ...AGING_BUCKETS.map((b) => r.buckets[b]), r.dueDateMissing.amount);
  const bars: { label: string; amount: number; tone: string }[] = [
    ...AGING_BUCKETS.map((b) => ({ label: b === "Not due" ? "Not yet due" : `${b} days late`, amount: r.buckets[b], tone: b === "Not due" ? "bg-brand" : "bg-gold-soft" })),
    { label: "Due date missing", amount: r.dueDateMissing.amount, tone: "bg-line" },
  ];

  return (
    <div>
      <PageHeading
        eyebrow={`${user.companyName} · Finance & profitability`}
        title="Sales, margin and receivables"
        sub={`Invoices that customers have not paid, on ${dayText(r.asOf)} (from the unpaid-invoices file, ${r.sourceRows} rows). We count the days after each invoice's due date. An invoice with no due date is shown separately. We do not guess its age.`}
      />
      <p className="mb-4">
        <AssignActionLink role={user.role} title="Recover overdue balances" evidence={`Review the unpaid invoices as of ${dayText(r.asOf)}: confirm acceptance documents and an agreed payment plan.`} responsible="Finance manager" label="Assign collection follow-up →" />
      </p>
      {periods}
      {salesSection}
      <h2 className="mb-3 mt-8 text-sm font-semibold">
        <InfoTerm term="Receivables">Receivables (money customers owe you)</InfoTerm>
      </h2>
      <div className="grid grid-cols-2 gap-[10px] md:gap-[14px] min-[1000px]:grid-cols-3">
        {([
          { label: "Total unpaid", value: jod(r.total), note: `On ${dayText(r.asOf)}` },
          { label: "Overdue", term: "Overdue", value: jod(r.overdue), note: "Not paid after the due date" },
          { label: "Due date missing", value: jod(r.dueDateMissing.amount), note: `${r.dueDateMissing.invoices} invoice${r.dueDateMissing.invoices === 1 ? "" : "s"}, age not known` },
        ] as { label: string; term?: Term; value: string; note: string }[]).map((s) => (
          <div key={s.label} data-figure className="rounded-[9px] border border-line bg-white p-[15px] md:p-[21px]">
            <p className="text-[11px] text-muted md:text-xs">{s.term ? <InfoTerm term={s.term}>{s.label}</InfoTerm> : s.label}</p>
            <p className="my-2 text-2xl tracking-[-0.9px] md:text-[29px]">{s.value}</p>
            <p className="text-[10px] text-muted md:text-[11px]">{s.note}</p>
          </div>
        ))}
      </div>

      <section aria-label="Aging buckets" className="mt-5 rounded-[9px] border border-line bg-white p-[15px] md:p-[21px]">
        <h2 className="text-sm font-semibold">
          <InfoTerm term="Aging">Unpaid invoices by age (days after the due date)</InfoTerm>
        </h2>
        <ul className="mt-3 space-y-2.5">
          {bars.map((b) => (
            <li key={b.label} className="grid grid-cols-[110px_1fr_auto] items-center gap-3 text-xs md:grid-cols-[140px_1fr_auto]">
              <span>{b.label}</span>
              <span className="h-3 rounded-full bg-[#eef2ef]">
                <span className={`block h-3 rounded-full ${b.tone}`} style={{ width: `${(b.amount / largest) * 100}%` }} />
              </span>
              <span className="tabular-nums">{jod(b.amount)}</span>
            </li>
          ))}
        </ul>
      </section>

      {calls ? <CallListSection list={calls} /> : null}
      {balances ? <CustomerBalancesSection b={balances} alsoUnpaidInvoices sales={salesPeriod} /> : null}

      <section aria-label="Customers with most overdue" className="mt-5">
        <h2 className="text-sm font-semibold">Customers with the most late payments</h2>
        {r.topOverdue.length === 0 ? (
          <p className="mt-2 text-sm text-muted">Nothing is overdue.</p>
        ) : (
          <div className="mt-2 overflow-x-auto rounded-lg border border-line bg-white">
            <table className="w-full text-left text-sm">
              <thead className="text-xs text-muted">
                <tr>
                  <th className="px-3 py-2 font-medium">Customer</th>
                  <th className="px-3 py-2 text-right font-medium">Overdue amount</th>
                  <th className="px-3 py-2 text-right font-medium">Invoices</th>
                  <th className="px-3 py-2 text-right font-medium">Oldest</th>
                </tr>
              </thead>
              <tbody>
                {r.topOverdue.map((c) => (
                  <tr key={c.customerCode} className="border-t border-line">
                    <td className="px-3 py-2">
                      <CustomerLink code={c.customerCode} name={c.customerName} /> <span className="text-xs text-muted">{c.customerCode}</span>
                    </td>
                    <td className="px-3 py-2 text-right tabular-nums">{jod(c.overdue)}</td>
                    <td className="px-3 py-2 text-right tabular-nums">{c.invoices}</td>
                    <td className="px-3 py-2 text-right tabular-nums">{daysText(c.oldestDaysOverdue)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>
      <Glossary page="finance" />
    </div>
  );
}

type Sales = Awaited<ReturnType<typeof companySalesByLine>>;

function SalesByLine({ sales }: { sales: Sales }) {
  const rows = [...sales.lines, sales.total];
  const anyGap = rows.some((x) => typeof x.costCoverage === "number" && x.costCoverage < 1);
  const unsplit = rows.some((x) => x.line === UNSPLIT);
  return (
    <section aria-label="Sales and margin by line" className="mb-2">
      <h2 className="text-sm font-semibold">Sales and margin by line, {sales.yearToDate ? "this year so far" : "dates loaded"}</h2>
      <PeriodTag from={sales.from} to={sales.to} against={{ from: sales.priorFrom, to: sales.priorTo }} />
      {sales.yearToDate ? null : <PartialNote what="sales" from={sales.from} />}
      <p className="mt-1 text-xs text-muted">Sales without tax, after taking off returned goods. From the sales file.</p>
      <div className="mt-2 overflow-x-auto rounded-lg border border-line bg-white">
        <table className="w-full text-left text-sm">
          <thead className="text-xs text-muted">
            <tr>
              <th className="px-3 py-2 font-medium">Line</th>
              <th className="px-3 py-2 text-right font-medium">Sales</th>
              <th className="px-3 py-2 text-right font-medium">vs last year</th>
              <th className="px-3 py-2 text-right font-medium">Gross profit</th>
              <th className="px-3 py-2 text-right font-medium">Margin (%)</th>
              <th className="px-3 py-2 text-right font-medium">Cost known (share of sales)</th>
            </tr>
          </thead>
          <tbody>
            {rows.map((x) => (
              <tr key={x.line} className={`border-t border-line ${x.line === "Total" ? "font-semibold" : ""}`}>
                <td className="px-3 py-2">{x.line}</td>
                <td className="px-3 py-2 text-right tabular-nums">{jod(x.sales)}</td>
                <td className="px-3 py-2 text-right tabular-nums">{signedPct(x.growth)}</td>
                <td className="px-3 py-2 text-right tabular-nums">{typeof x.grossProfit === "number" ? jod(x.grossProfit) : "—"}</td>
                <td className="px-3 py-2 text-right tabular-nums">{pct(x.margin, 1)}</td>
                <td className="px-3 py-2 text-right tabular-nums">{pct(x.costCoverage)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <p className="mt-1.5 text-xs text-muted">
        {anyGap
          ? "For some sales the product cost is missing. Gross profit and margin use only the sales that have a cost. We do not treat the missing cost as zero."
          : "A dash (—) means we cannot work out the number yet, for example because there were no sales last year."}
      </p>
      {unsplit ? (
        <p className="mt-1 text-xs text-muted">
          “{UNSPLIT}” is sales loaded from an invoice-totals file. The amount is counted in the total, but the file has no products, so it cannot be put under a line and has no cost. Load the line-by-line sales file to split it.
        </p>
      ) : null}
    </section>
  );
}

type Cash = Awaited<ReturnType<typeof companyCash>>;

function CashCollected({ cash }: { cash: Cash }) {
  if (!cash) {
    return (
      <section aria-label="Cash collected" className="mt-6">
        <h2 className="text-sm font-semibold">Cash collected, this year so far</h2>
        <p className="mt-1 text-xs text-muted">You have not imported the customer receipts file yet. Import it (file E04).</p>
      </section>
    );
  }
  const largest = Math.max(1, ...cash.months.map((m) => m.amount));
  return (
    <section aria-label="Cash collected" className="mt-6">
      <h2 className="text-sm font-semibold">Cash collected, {cash.yearToDate ? "year to date" : "dates loaded"}</h2>
      <PeriodTag from={cash.from} to={cash.to} against={{ from: cash.priorFrom, to: cash.priorTo }} />
      {cash.yearToDate ? null : <PartialNote what="receipts" from={cash.from} />}
      <p className="mt-1 text-xs text-muted">From the customer receipts file. Each payment line is counted one time.</p>
      <div className="mt-2 grid grid-cols-2 gap-[10px] md:gap-[14px] min-[1000px]:grid-cols-4">
        {([
          { label: `Collected ${dateRange(cash.from, cash.to)}`, value: jod(cash.ytd), note: typeof cash.growth === "number" ? `${signedPct(cash.growth)} vs ${jod(cash.priorYtd)} in ${dateRange(cash.priorFrom, cash.priorTo)}` : `No receipts loaded for ${dateRange(cash.priorFrom, cash.priorTo)} to compare with` },
          { label: "Last 30 days of data", value: jod(cash.last30), note: `${dateRange(addDays(cash.to, -29), cash.to)}` },
          { label: "Not linked to an invoice", term: "Unlinked cash", value: jod(cash.unlinkedYtd), note: "Money received but not matched to an invoice. It is already in the total above" },
        ] as { label: string; term?: Term; value: string; note: string }[]).map((x) => (
          <div key={x.label} data-figure className="rounded-[9px] border border-line bg-white p-[15px] md:p-[21px]">
            <p className="text-[11px] text-muted md:text-xs">{x.term ? <InfoTerm term={x.term}>{x.label}</InfoTerm> : x.label}</p>
            <p className="my-2 text-2xl tracking-[-0.9px] md:text-[29px]">{x.value}</p>
            <p className="text-[10px] text-muted md:text-[11px]">{x.note}</p>
          </div>
        ))}
      </div>
      <ul className="mt-3 space-y-2 rounded-[9px] border border-line bg-white p-[15px] md:p-[21px]">
        {cash.months.map((m) => (
          <li key={m.month} className="grid grid-cols-[70px_1fr_auto] items-center gap-3 text-xs">
            <span>{monthText(m.month)}</span>
            <span className="h-3 rounded-full bg-[#eef2ef]">
              <span className="block h-3 rounded-full bg-brand" style={{ width: `${(m.amount / largest) * 100}%` }} />
            </span>
            <span className="tabular-nums">{jod(m.amount)}</span>
          </li>
        ))}
      </ul>
    </section>
  );
}

/** Said when the loaded file starts after 1 January, so the figures are not the whole year. */
function PartialNote({ what, from }: { what: "sales" | "receipts"; from: string }) {
  return (
    <p role="note" className="mt-1.5 rounded-md bg-gold-soft px-3 py-2 text-xs">
      The {what} loaded start on {dayText(from)}, so these figures are not the whole year. Load the earlier months for a year-to-date view.
    </p>
  );
}
