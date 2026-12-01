import { describe, expect, it } from "vitest";
import { alphaBalanceGrid, SAMPLE_LINES, SUPPLIER_LINE } from "../../../tests/fixtures/alpha-balance-statement";
import { readAlphaBalanceStatement } from "./alpha-balances";
import { validateImport } from "./validate";
import { readSheetGrid } from "./workbook";

describe("Alpha customer balance statement", () => {
  it("rebuilds the printed sheet as one heading row and one line per customer", () => {
    const out = readAlphaBalanceStatement(alphaBalanceGrid(SAMPLE_LINES));
    expect(out?.kind).toBe("grid");
    const data = out!.kind === "grid" ? out!.grid.data : [];
    expect(data[0]).toEqual(["Snapshot Date", "Customer Code", "Customer Name", "Opening Balance", "Period Debit", "Period Credit", "Closing Debit", "Closing Credit", "Balance", "Account Type", "Period From"]);
    // The period end, not the print date or the 1899 placeholder; credits stay negative; the group, subtotal, total and footer lines are gone.
    expect(data.slice(1)).toEqual([
      ["2026-10-31", "11200000001", "مستشفى تجريبي", "1000.000", "5000.000", "4500.000", "1500.000", "0.000", "1500.000", "Customer", "2026-01-01"],
      ["2026-10-31", "11200000002", "مركز المثال الطبي", "200.000", "300.000", "500.001", "0.000", "-0.001", "-0.001", "Customer", "2026-01-01"],
      ["2026-10-31", "11200000003", "شركة المجموعة التجريبية", "-900.000", "400.000", "100.000", "0.000", "-600.000", "-600.000", "Customer", "2026-01-01"],
    ]);
  });

  it("is recognised as customer balances and passes the checks in full", () => {
    const read = readSheetGrid(alphaBalanceGrid(SAMPLE_LINES));
    expect(read).toMatchObject({ kind: "customer_balances", rows: 3, skipped: null });
    const v = validateImport("customer_balances", read.csv, { today: "2026-12-01" });
    expect(v.fatal).toBeNull();
    expect(v.rejected).toEqual([]);
    expect(v.snapshotDate).toBe("2026-10-31");
    expect(v.accepted.map((a) => a.values.balance)).toEqual(["1500.000", "-0.001", "-600.000"]);
    // The statement is a year to date: its start date is kept, so the screen can say which dates the movement covers.
    expect(v.accepted.map((a) => a.values.periodFrom)).toEqual(["2026-01-01", "2026-01-01", "2026-01-01"]);
  });

  it("keeps an account that is not a customer account (not starting with 1) apart as a supplier, and says so", () => {
    const out = readAlphaBalanceStatement(alphaBalanceGrid([...SAMPLE_LINES, SUPPLIER_LINE]));
    expect(out?.kind).toBe("grid");
    if (out?.kind !== "grid") return;
    expect(out.grid.data.slice(1).map((r) => `${String(r[1])}:${String(r[9])}`)).toEqual(["11200000001:Customer", "11200000002:Customer", "11200000003:Customer", "21200000009:Supplier"]);
    expect(out.note).toBe("1 account not starting with 1 kept apart as supplier balance, not customers (21200000009 مورد تجريبي)");
    const read = readSheetGrid(alphaBalanceGrid([...SAMPLE_LINES, SUPPLIER_LINE]));
    expect(read).toMatchObject({ kind: "customer_balances", rows: 4, note: out.note });
    const v = validateImport("customer_balances", read.csv, { today: "2026-12-01" });
    expect(v.rejected).toEqual([]);
    expect(v.accepted.map((a) => a.values.accountType)).toEqual(["customer", "customer", "customer", "supplier"]);
    expect(readAlphaBalanceStatement(alphaBalanceGrid(SAMPLE_LINES))).toMatchObject({ note: null });
  });

  it("keeps every line when most accounts do not start with 1 (another numbering)", () => {
    const lines = [{ ...SAMPLE_LINES[0]!, code: "31200000001" }, { ...SAMPLE_LINES[1]!, code: "31200000002" }, SAMPLE_LINES[2]!];
    const out = readAlphaBalanceStatement(alphaBalanceGrid(lines));
    expect(out).toMatchObject({ kind: "grid", note: null });
    if (out?.kind === "grid") expect(out.grid.data.slice(1).map((r) => r[9])).toEqual(["Customer", "Customer", "Customer"]);
  });

  it("offers nothing when the lines do not add up to the report's own total", () => {
    const read = readSheetGrid(alphaBalanceGrid(SAMPLE_LINES, { total: { endDr: 9999, endCr: -600.001 } }));
    expect(read.kind).toBeNull();
    expect(read.skipped).toMatch(/report's own total/);
  });

  it("leaves other sheets alone", () => {
    expect(readAlphaBalanceStatement({ sheet: "S", data: [["code", "name"], ["C1", "A"]] })).toBeNull();
  });

  it("a plain table with a balance column is customer balances; one with invoice numbers is not", () => {
    expect(readSheetGrid({ sheet: "S", data: [["As of", "Customer code", "Customer name", "Balance"], ["2026-10-31", "C1", "A", "10"]] }).kind).toBe("customer_balances");
    expect(readSheetGrid({ sheet: "S", data: [["Customer code", "Customer name"], ["C1", "A"]] }).kind).toBe("customers");
    expect(readSheetGrid({ sheet: "S", data: [["As of", "Invoice no", "Customer code", "Invoice date", "Balance"], ["2026-10-31", "I1", "C1", "2026-10-01", "10"]] }).kind).toBe("open_invoices");
  });
});
