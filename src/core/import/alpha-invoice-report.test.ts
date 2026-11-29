/**
 * Alpha's "sales invoices" report exported to .xls: a long title and filter block, the headings far down the sheet, both
 * a document counter (رقم الوثيقة) and the invoice number (رقم الفاتورة), and summary lines at the end. Synthetic data
 * in the same shape as a real export.
 */
import { describe, expect, it } from "vitest";
import { validateImport } from "./validate";
import { readCsvText, readSheetGrid, type Cell } from "./workbook";

const TODAY = "2026-11-29";
const WIDTH = 30;

/** One sheet row with values at the given columns, like the merged-cell layout of the printed report. */
const at = (cells: Record<number, Cell>): Cell[] => Array.from({ length: WIDTH }, (_, i) => cells[i] ?? null);

const HEADINGS = at({ 0: "صافي الفاتورة", 5: "الضريبة ", 8: "القيمة قبل الضريبة ", 11: "رقم السيارة", 15: "اسم المستلم", 21: "رقم الوثيقة", 23: "نوع الوثيقة", 24: "اسم العميل", 28: "التاريخ", 29: "رقم الفاتورة" });

const invoice = (no: number, day: number, customer: string, total: number, tax: number) =>
  at({ 0: total, 5: tax, 8: total - tax, 15: `${customer}/امر توريد`, 21: 1, 23: "مبيعات", 24: customer, 28: new Date(Date.UTC(2026, 9, day)), 29: no });

function report(extraRows: Cell[][] = []): Cell[][] {
  const blank = at({});
  const rows: Cell[][] = [
    blank,
    at({ 13: "مستودع تجريبي", 28: new Date(Date.UTC(2026, 10, 29)), 29: "التاريخ" }),
    blank,
    at({ 28: "3:56 PM", 29: "الوقت" }),
    blank,
    at({ 13: "تقرير فواتير المبيعات ", 28: "user", 29: "المستخدم" }),
    blank,
    blank,
    at({ 15: 9999, 18: "إلى", 22: 0, 25: "من مندوب" }),
    blank,
    at({ 12: 999999999, 18: "إلى", 23: 0, 25: "من مستودع" }),
    at({ 18: "إلى", 25: "إسم المستودع" }),
    at({ 12: 99999999999, 18: "إلى", 22: 0, 25: "من عميل" }),
    blank,
    at({ 12: 99, 18: "إلى", 23: 0, 25: "من نوع وثيقة" }),
    blank,
    at({ 12: "31/10/2026", 18: "إلى", 23: "01/10/2026", 25: "من تاريخ" }),
    at({ 20: "Cash/Credit", 25: "نقدي / ذمم" }),
    at({ 22: "Sales/Return", 25: "مبيعات / مردودات" }),
    blank,
    blank,
    at({ 27: "فاتورة مبيعات" }),
    blank,
    HEADINGS,
    blank,
    blank,
    invoice(501, 4, "عميل أ", 1150, 158.621),
    blank,
    invoice(502, 4, "عميل ب", 1400, 193.103),
    blank,
    ...extraRows,
    invoice(503, 20, "عميل أ", 250, 34.483),
    at({ 0: 2800, 5: 386.207, 8: 2413.793, 11: "فاتورة مبيعات", 15: "مجموع " }),
    blank,
    blank,
    at({ 0: 2800, 5: 386.207, 9: 2413.793, 11: "صافي المبيعات بعد المردودات" }),
    blank,
    at({ 1: 1, 2: "من", 3: 1, 6: "صفحة" }),
  ];
  return rows;
}

describe("Alpha sales invoices report (.xls)", () => {
  it("finds the headings on row 24, below the filters, and reads it as invoice totals", () => {
    const read = readSheetGrid({ sheet: "Sheet1", data: report() });
    expect(read.headerRow).toBe(24);
    expect(read.kind).toBe("invoice_totals");
  });

  it("takes the invoice number from رقم الفاتورة, not the document counter, and the customer from اسم العميل", () => {
    const read = readSheetGrid({ sheet: "Sheet1", data: report() });
    const r = validateImport("invoice_totals", read.csv, { today: TODAY });
    expect(r.fatal).toBeNull();
    expect(r.rejected).toEqual([]);
    expect(r.accepted.map((a) => a.values.invoiceNo)).toEqual(["501", "502", "503"]);
    expect(r.accepted[0]!.values).toMatchObject({ invoiceDate: "2026-10-04", customerName: "عميل أ", netSales: "991.379", tax: "158.621", invoiceTotal: "1150.000" });
    expect(r.mappedColumns.find((m) => m.field === "invoiceNo")?.sourceColumn).toBe("رقم الفاتورة");
  });

  it("leaves the total, net-after-returns and page lines out with a note instead of rejecting them", () => {
    const read = readSheetGrid({ sheet: "Sheet1", data: report() });
    const r = validateImport("invoice_totals", read.csv, { today: TODAY });
    expect(r.rowsTotal).toBe(3);
    expect(r.warnings.filter((w) => w.reason.includes("summary line at the end"))).toHaveLength(3);
  });

  it("leaves a repeated heading row (a new page) out", () => {
    const read = readSheetGrid({ sheet: "Sheet1", data: report([HEADINGS]) });
    const r = validateImport("invoice_totals", read.csv, { today: TODAY });
    expect(r.rejected).toEqual([]);
    expect(r.accepted).toHaveLength(3);
    expect(r.warnings.some((w) => w.reason.includes("repeats the heading row"))).toBe(true);
  });

  it("still rejects a broken line in the middle of the report", () => {
    const read = readSheetGrid({ sheet: "Sheet1", data: report([at({ 0: 99, 15: "سطر ناقص" })]) });
    const r = validateImport("invoice_totals", read.csv, { today: TODAY });
    expect(r.rejected).toHaveLength(1);
    expect(r.accepted).toHaveLength(3);
  });
});

describe("رقم الوثيقة alone is still the invoice number", () => {
  it("reads it when the report has no رقم الفاتورة column", () => {
    const csv = ["رقم الوثيقة,التاريخ,اسم العميل,القيمة قبل الضريبة,الضريبة,صافي الفاتورة", "7001,05/10/2026,عميل أ,100,16,116"].join("\n");
    const r = validateImport("invoice_totals", csv, { today: TODAY });
    expect(r.fatal).toBeNull();
    expect(r.accepted[0]!.values.invoiceNo).toBe("7001");
  });
});

describe("the same report saved as CSV", () => {
  it("is set aside with a clear message: every line repeats the labels, so there is no heading row", () => {
    const labels = ["مستودع تجريبي", "29/11/2026", "الوقت", "التاريخ", "تقرير فواتير المبيعات", "المستخدم", "إلى", "من مندوب", "من مستودع", "إسم المستودع", "من عميل", "من تاريخ", "فاتورة مبيعات", "صافي الفاتورة", "الضريبة", "القيمة قبل الضريبة", "رقم الوثيقة", "نوع الوثيقة", "اسم العميل", "التاريخ", "رقم الفاتورة"];
    const line = (no: number, customer: string, total: string) => [...labels, `"${total}"`, "158.621", "991.379", customer, "1", "مبيعات", "4/10/2026", String(no), "مجموع", "صفحة"].join(",");
    const text = [line(501, "عميل أ", "1,150.00"), line(502, "عميل ب", "1,400.00")].join("\n");
    const read = readCsvText(text);
    expect(read.kind).toBeNull();
    expect(read.skipped).toMatch(/printed report/);
    expect(read.skipped).toMatch(/\.xls/);
  });
});
