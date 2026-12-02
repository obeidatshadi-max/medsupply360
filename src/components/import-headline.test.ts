import { describe, expect, it } from "vitest";
import { importHeadline } from "./import-result";

const base = { dryRun: false, status: "accepted" as const, rowsTotal: 957, rowsAccepted: 957, rowsRejected: 0, rowsAlreadyLoaded: 0, rejections: [] };

describe("upload result headline", () => {
  it("a new file: all rows loaded", () => {
    expect(importHeadline(base)).toBe("Loaded all 957 rows.");
  });
  it("the same data again says nothing new was added", () => {
    expect(importHeadline({ ...base, rowsAlreadyLoaded: 957 })).toBe("Loaded all 957 rows. All of them were already loaded before, so nothing new was added (changed amounts were updated).");
  });
  it("a file with new months says how many are new", () => {
    expect(importHeadline({ ...base, rowsAlreadyLoaded: 900 })).toBe("Loaded all 957 rows. 57 new, 900 already loaded before (updated, not added twice).");
  });
  it("invoice totals already loaded line by line are not called a problem", () => {
    const rejections = Array.from({ length: 8 }, (_, i) => ({ row: i + 2, reason: `invoice SI-${i} is already loaded line by line from the sales file: left unchanged` }));
    expect(importHeadline({ ...base, status: "rejected", rowsTotal: 8, rowsAccepted: 0, rowsRejected: 8, rejections })).toBe(
      "Nothing new: all 8 rows are invoices already loaded line by line from the sales file, so they were left unchanged.",
    );
    expect(importHeadline({ ...base, status: "rejected", rowsTotal: 2, rowsAccepted: 0, rowsRejected: 2, rejections: [rejections[0]!, { row: 9, reason: "unknown customer" }] })).toBe("Nothing was loaded. All 2 rows have a problem.");
  });
  it("a real problem still asks for a fix", () => {
    expect(importHeadline({ ...base, status: "partial", rowsTotal: 10, rowsAccepted: 9, rowsRejected: 1, rejections: [{ row: 3, reason: "unknown customer" }] })).toBe("Loaded 9 of 10 rows. 1 row was not loaded. Fix it in the file and upload the file again.");
  });
});
