import { CustomerLink } from "@/components/customer-link";
import type { CustomerBalanceRow, CustomerBalancesReport } from "@/core/customer-balances";
import { filePeriods, movementPeriod, periodNote } from "@/lib/balance-period";
import { dayText, jod } from "@/lib/format";

/** What each customer owes on the balance statement's date. Shown beside, never added to, the unpaid invoices. */
export function CustomerBalancesSection({ b, alsoUnpaidInvoices, sales = null }: { b: CustomerBalancesReport; alsoUnpaidInvoices: boolean; sales?: { from: string; to: string } | null }) {
  const cards = [
    { label: "Customers owe us", value: jod(b.owed.total), note: `${b.owed.customers} customer${b.owed.customers === 1 ? "" : "s"} with a debit balance` },
    { label: "We owe customers", value: jod(Math.abs(b.credit.total)), note: `${b.credit.customers} credit balance${b.credit.customers === 1 ? "" : "s"}` },
    { label: "Customers on the statement", value: String(b.customers), note: `On ${dayText(b.asOf)}` },
    ...(b.suppliers.accounts > 0
      ? [{ label: "We owe suppliers", value: jod(b.suppliers.total), note: `${b.suppliers.accounts} supplier account${b.suppliers.accounts === 1 ? "" : "s"} on the same statement` }]
      : []),
  ];
  return (
    <section aria-label="Customer balances" className="mt-8">
      <h2 className="text-sm font-semibold">Customer balances on {dayText(b.asOf)}</h2>
      <p className="mt-1 text-xs text-muted">
        From the customer balance statement (one line per customer). It has no invoices, so it shows how much is owed, not how late.
        {alsoUnpaidInvoices ? " It is a separate source from the unpaid invoices: the two are never added together." : " Import the unpaid-invoices file to see how late payments are."}
      </p>
      <p role="note" className="mt-1.5 text-xs text-muted">{periodNote(b, sales)}</p>
      <div className={`mt-3 grid grid-cols-2 gap-[10px] md:gap-[14px] ${cards.length > 3 ? "min-[1000px]:grid-cols-4" : "min-[1000px]:grid-cols-3"}`}>
        {cards.map((s) => (
          <div key={s.label} data-figure className="rounded-[9px] border border-line bg-white p-[15px] md:p-[21px]">
            <p className="text-[11px] text-muted md:text-xs">{s.label}</p>
            <p className="my-2 text-2xl tracking-[-0.9px] md:text-[29px]">{s.value}</p>
            <p className="text-[10px] text-muted md:text-[11px]">{s.note}</p>
          </div>
        ))}
      </div>
      {b.notAddingUp > 0 ? (
        <p role="note" className="mt-3 rounded-md bg-gold-soft px-3 py-2 text-xs">
          For {b.notAddingUp} customer{b.notAddingUp === 1 ? "" : "s"}, the opening balance plus debits minus credits does not give the closing balance. Check {b.notAddingUp === 1 ? "it" : "them"} in Alpha.
        </p>
      ) : null}
      <h3 className="mt-5 text-sm font-semibold">Largest balances owed to us</h3>
      {b.topOwed.length === 0 ? <p className="mt-2 text-sm text-muted">No customer owes anything on this date.</p> : <BalanceTable rows={b.topOwed} period={movementPeriod(b)} />}
      {b.credits.length > 0 ? (
        <>
          <h3 className="mt-5 text-sm font-semibold">Credit balances (we owe these customers)</h3>
          <p className="mt-1 text-xs text-muted">Often an advance payment, a return not yet refunded, or an account that is not really a customer. Check each one.</p>
          <BalanceTable rows={b.credits} period={movementPeriod(b)} />
        </>
      ) : null}
      {b.suppliers.list.length > 0 ? (
        <>
          <h3 className="mt-5 text-sm font-semibold">Supplier accounts (not customers)</h3>
          <p className="mt-1 text-xs text-muted">Accounts on the statement that are not customer accounts (in Alpha they do not start with 1). A negative balance is money we owe the supplier. Kept apart from everything customers owe.</p>
          <BalanceTable rows={b.suppliers.list} label="Supplier" period={movementPeriod(b)} />
        </>
      ) : null}
    </section>
  );
}

function BalanceTable({ rows, label = "Customer", period }: { rows: CustomerBalanceRow[]; label?: "Customer" | "Supplier"; period: string }) {
  const amount = (n: number | null) => (n === null ? "—" : jod(n));
  return (
    <div className="mt-2 overflow-x-auto rounded-lg border border-line bg-white">
      <table className="w-full text-left text-sm">
        <thead className="text-xs text-muted">
          <tr>
            <th className="px-3 py-2 font-medium">{label}</th>
            <th className="px-3 py-2 text-right font-medium">Balance</th>
            <th className="px-3 py-2 text-right font-medium">Opening balance</th>
            <th className="px-3 py-2 text-right font-medium">Billed, {period}</th>
            <th className="px-3 py-2 text-right font-medium">Paid or credited, {period}</th>
          </tr>
        </thead>
        <tbody>
          {rows.map((c) => (
            <tr key={c.customerCode} className="border-t border-line">
              <td className="px-3 py-2">
                {label === "Customer" ? <CustomerLink code={c.customerCode} name={c.customerName} /> : c.customerName} <span className="text-xs text-muted">{c.customerCode}</span>
              </td>
              <td className="px-3 py-2 text-right tabular-nums">{jod(c.balance)}</td>
              <td className="px-3 py-2 text-right tabular-nums">{amount(c.openingBalance)}</td>
              <td className="px-3 py-2 text-right tabular-nums">{amount(c.periodDebit)}</td>
              <td className="px-3 py-2 text-right tabular-nums">{amount(c.periodCredit)}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

/** Top of Finance: the sales file and the balance statement side by side, when their periods differ. */
export function FilePeriods({ sales, b }: { sales: { from: string; to: string } | null; b: CustomerBalancesReport | null }) {
  const rows = filePeriods(sales, b);
  if (!rows) return null;
  return (
    <section aria-label="Periods of the loaded files" className="mb-5 rounded-lg border border-gold bg-gold-soft p-3 md:p-4">
      <h2 className="text-sm font-semibold">Two files, two periods</h2>
      <p className="mt-0.5 text-xs">The figures on this page come from files that cover different dates. Read each figure with its own dates.</p>
      <dl className="mt-2 grid gap-2 md:grid-cols-2">
        {rows.map((r) => (
          <div key={r.file} className="rounded-md bg-white p-2.5">
            <dt className="text-xs font-semibold">{r.file}</dt>
            <dd className="text-sm">{r.covers}</dd>
            <dd className="mt-0.5 text-xs text-muted">{r.use}</dd>
          </div>
        ))}
      </dl>
    </section>
  );
}
