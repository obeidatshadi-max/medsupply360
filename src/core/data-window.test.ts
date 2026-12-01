import { describe, expect, it } from "vitest";
import { dataWindow, periodWords } from "./data-window";

describe("dataWindow", () => {
  it("starts at the first loaded date when only one month is loaded (October sales report)", () => {
    const w = dataWindow("2026-10-31", "2026-10-01", false);
    expect(w).toEqual({ from: "2026-10-01", to: "2026-10-31", priorFrom: "2025-10-01", priorTo: "2025-10-31", yearToDate: false });
    expect(periodWords(w)).toBe("only these dates are loaded");
  });

  it("is the whole year so far when the files start on 1 January", () => {
    const w = dataWindow("2026-10-31", "2026-01-01", false);
    expect(w.from).toBe("2026-01-01");
    expect(w.yearToDate).toBe(true);
    expect(periodWords(w)).toBe("year to date");
  });

  it("is the whole year so far when the files reach back into last year, even if January has no sales", () => {
    const w = dataWindow("2026-10-31", "2026-02-03", true);
    expect(w).toMatchObject({ from: "2026-01-01", priorFrom: "2025-01-01", yearToDate: true });
  });

  it("keeps 1 January when nothing is loaded this year", () => {
    expect(dataWindow("2026-10-31", null, false)).toMatchObject({ from: "2026-01-01", yearToDate: true });
  });

  it("compares a leap day with 28 February", () => {
    expect(dataWindow("2028-03-10", "2028-02-29", false)).toMatchObject({ from: "2028-02-29", priorFrom: "2027-02-28", yearToDate: false });
  });
});
