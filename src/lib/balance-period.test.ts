import { describe, expect, it } from "vitest";
import { filePeriods, periodNote } from "./balance-period";

const statement = { asOf: "2026-10-31", periodFrom: "2026-01-01" };
const october = { from: "2026-10-04", to: "2026-10-26" };

describe("the sales file and the balance statement side by side", () => {
  it("names each file's own dates when they differ (one month of sales, a year-to-date statement)", () => {
    const rows = filePeriods(october, statement)!;
    expect(rows.map((r) => r.file)).toEqual(["Sales file", "Customer balance statement"]);
    expect(rows[0]!.covers).toBe("Invoices dated 4 Oct – 26 Oct 2026");
    expect(rows[1]!.covers).toBe("1 Jan – 31 Oct 2026 (year to date)");
    expect(rows[1]!.use).toContain("owes on 31 Oct 2026");
  });

  it("shows nothing when there is only one file, or both cover the same dates", () => {
    expect(filePeriods(null, statement)).toBeNull();
    expect(filePeriods(october, null)).toBeNull();
    expect(filePeriods({ from: "2026-01-01", to: "2026-10-31" }, statement)).toBeNull();
  });

  it("the statement note names the sales dates it will not match", () => {
    expect(periodNote(statement, october)).toContain("will not match the sales on this page (4 Oct – 26 Oct 2026)");
    expect(periodNote(statement)).toContain("will not match a sales report for a shorter period");
  });
});

describe("month labels", () => {
  it("reads a YYYY-MM month as a short month and year", async () => {
    const { monthText } = await import("./format");
    expect(monthText("2026-01")).toBe("Jan 2026");
    expect(monthText("not a month")).toBe("not a month");
  });
});
