import { MANUAL_GUIDE, MANUAL_GUIDE_INTRO } from "@/core/manual-guide";

/** "How to use this page": the three ways to enter data by hand, each as numbered steps. Open by default. */
export function ManualGuide() {
  return (
    <details open className="rounded-lg border border-line bg-surface p-5">
      <summary className="cursor-pointer text-sm font-semibold">How to use this page</summary>
      <p className="mt-2 text-sm">{MANUAL_GUIDE_INTRO}</p>
      <div className="mt-4 grid gap-4 lg:grid-cols-3">
        {MANUAL_GUIDE.map((part) => (
          <section key={part.title} className="rounded-md border border-line bg-white p-4">
            <h2 className="text-sm font-semibold">{part.title}</h2>
            <p className="mt-1 text-xs text-muted">{part.when}</p>
            <ol className="mt-3 list-decimal space-y-1.5 ps-5 text-sm">
              {part.steps.map((s) => (
                <li key={s}>{s}</li>
              ))}
            </ol>
          </section>
        ))}
      </div>
    </details>
  );
}
