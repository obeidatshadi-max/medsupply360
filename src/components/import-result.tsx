import type { ImportActionState } from "@/server/actions/imports";

export function ImportResult({ fileName, outcome }: { fileName: string; outcome: NonNullable<ImportActionState["outcome"]> }) {
  if (outcome.state !== "done") {
    return (
      <p role="alert" className="rounded-md bg-bad-soft px-3 py-2 text-sm text-bad">
        {fileName}: {outcome.message}
      </p>
    );
  }
  const headline = importHeadline(outcome);

  return (
    <section aria-label="Import result" className="space-y-4 rounded-lg border border-line bg-surface p-5">
      <div>
        <p className="text-xs text-muted">{fileName}</p>
        <p className="mt-1 text-sm font-semibold">{headline}</p>
        {outcome.message ? <p role="alert" className="mt-2 text-sm text-bad">{outcome.message}</p> : null}
      </div>

      {outcome.summary.length > 0 ? (
        <div>
          <h3 className="text-sm font-semibold">Check these against Alpha</h3>
          <dl className="mt-2 grid grid-cols-[1fr_auto] gap-x-6 gap-y-1 text-sm">
            {outcome.summary.map((l) => (
              <div key={l.label} className="contents">
                <dt className="text-muted">{l.label}</dt>
                <dd className="text-right tabular-nums">{l.value}</dd>
              </div>
            ))}
          </dl>
        </div>
      ) : null}

      {outcome.mappedColumns.length > 0 ? <details className="text-sm">
        <summary className="cursor-pointer font-semibold">Check which Alpha columns were matched</summary>
        <dl className="mt-2 grid grid-cols-2 gap-2">{outcome.mappedColumns.map((m) => <div key={m.field}>
          <dt className="text-muted">{m.field}</dt><dd>{m.sourceColumn}</dd>
        </div>)}</dl>
      </details> : null}
      {outcome.ignoredColumns.length > 0 ? <p className="text-xs text-muted">Columns not used: {outcome.ignoredColumns.join(", ")}</p> : null}

      {outcome.rejections.length > 0 ? (
        <IssueList title={`Rows not loaded (${outcome.rowsRejected})`} tone="bad" issues={outcome.rejections} hidden={outcome.rejectionsHidden} />
      ) : null}
      {outcome.warnings.length > 0 ? (
        <IssueList title={`Loaded, but please check (${outcome.warnings.length + outcome.warningsHidden})`} tone="gold" issues={outcome.warnings} hidden={outcome.warningsHidden} />
      ) : null}
    </section>
  );
}

function IssueList({ title, tone, issues, hidden }: { title: string; tone: "bad" | "gold"; issues: { row: number; reason: string }[]; hidden: number }) {
  return (
    <div>
      <h3 className={`text-sm font-semibold ${tone === "bad" ? "text-bad" : "text-gold"}`}>{title}</h3>
      <ul className="mt-2 max-h-72 space-y-1 overflow-auto text-sm">
        {issues.map((i, n) => (
          <li key={`${i.row}-${n}`}>
            <span className="font-medium tabular-nums">Row {i.row}:</span> {i.reason}
          </li>
        ))}
      </ul>
      {hidden > 0 ? <p className="mt-1 text-xs text-muted">and {hidden} more. Fix these first, then check the file again.</p> : null}
    </div>
  );
}

type HeadlineOutcome = Pick<NonNullable<ImportActionState["outcome"]>, "dryRun" | "status" | "rowsTotal" | "rowsAccepted" | "rowsRejected" | "rowsAlreadyLoaded" | "rejections">;

const rowsWord = (n: number) => `${n} ${n === 1 ? "row" : "rows"}`;
/** An invoice total for an invoice already loaded line by line is not a problem: it is kept out on purpose. */
const KEPT_LINE_BY_LINE = /already loaded line by line .*left unchanged$/;

/** The one-line result of an upload: what is new, what was already there, what needs fixing. */
export function importHeadline(o: HeadlineOutcome): string {
  const again = o.rowsAlreadyLoaded ?? 0;
  const fresh = o.rowsAccepted - again;
  const split = again === 0 ? "" : fresh === 0 ? ` All of them were already loaded before, so nothing new was added (changed amounts were updated).` : ` ${fresh} new, ${again} already loaded before (updated, not added twice).`;
  if (o.dryRun) return `Preview only. Nothing is saved yet. ${o.rowsAccepted} of ${rowsWord(o.rowsTotal)} are ready to load.${split.replace("was added", "would be added").replace("were updated", "would be updated")}`;
  const kept = o.rejections.filter((r) => KEPT_LINE_BY_LINE.test(r.reason)).length;
  if (o.status === "rejected" && kept > 0 && kept === o.rowsRejected) {
    return `Nothing new: all ${rowsWord(o.rowsTotal)} are invoices already loaded line by line from the sales file, so they were left unchanged.`;
  }
  if (o.status === "rejected") return `Nothing was loaded. All ${o.rowsTotal} rows have a problem.`;
  if (o.status === "partial") {
    const problems = o.rowsRejected - kept;
    const keptText = kept > 0 ? ` ${rowsWord(kept)} left unchanged because ${kept === 1 ? "that invoice is" : "those invoices are"} already loaded line by line.` : "";
    const fix = problems > 0 ? ` ${problems} ${problems === 1 ? "row was" : "rows were"} not loaded. Fix ${problems === 1 ? "it" : "them"} in the file and upload the file again.` : "";
    return `Loaded ${o.rowsAccepted} of ${rowsWord(o.rowsTotal)}.${split}${keptText}${fix}`;
  }
  return `Loaded all ${rowsWord(o.rowsTotal)}.${split}`;
}
