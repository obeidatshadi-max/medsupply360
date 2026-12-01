/**
 * A made-up sheet laid out like Alpha's printed customer balance statement ("كشف حساب اجمالي للعملاء"), as the .xls
 * reader returns it: title block with the print date and the period, two heading rows whose debit / credit labels do
 * not sit over the account heading, a salesperson group line, credit amounts printed negative, a salesperson subtotal,
 * the report total and a page footer. Names and figures are invented.
 */
import type { Cell, SheetGrid } from "@/core/import/workbook";

export type StatementLine = { code: string; name: string; openDr?: number; openCr?: number; perDr?: number; perCr?: number; endDr?: number; endCr?: number };

const WIDTH = 37;
const COL = { endCr: 1, endDr: 6, perCr: 10, perDr: 15, openCr: 19, openDr: 25, name: 29, code: 35 } as const;

const row = (cells: Record<number, Cell>): Cell[] => Array.from({ length: WIDTH }, (_, j) => cells[j] ?? null);
const utc = (iso: string) => new Date(`${iso}T00:00:00Z`);

export function alphaBalanceGrid(lines: StatementLine[], opts: { from?: string; to?: string; total?: { endDr: number; endCr: number } } = {}): SheetGrid {
  const from = opts.from ?? "2026-01-01";
  const to = opts.to ?? "2026-10-31";
  const amounts = (l: StatementLine): Record<number, Cell> => {
    const out: Record<number, Cell> = {};
    for (const k of ["endCr", "endDr", "perCr", "perDr", "openCr", "openDr"] as const) if (l[k] !== undefined) out[COL[k]] = l[k]!;
    return out;
  };
  const sum = (k: "endDr" | "endCr") => lines.reduce((s, l) => s + (l[k] ?? 0), 0);
  const total = opts.total ?? { endDr: sum("endDr"), endCr: sum("endCr") };
  return {
    sheet: "Sheet1",
    data: [
      row({ 11: "مستودع تجريبي", 33: utc("2026-12-01"), 36: "وقت الطباعة :" }),
      row({ 33: utc("1899-12-31"), 36: "تاريخ الطباعة :" }),
      row({ 12: "كشف حساب اجمالي للعملاء", 32: "user1", 35: "رمز المستخدم :" }),
      row({ 11: "99999999", 16: ": الى", 20: "0", 25: "من دائرة :" }),
      row({ 14: utc(to), 17: ": الى", 22: utc(from), 26: ": من تاريخ" }),
      row({ 22: "لا", 25: ": اظهار الاصفار" }),
      row({ 4: "نهاية الفترة", 12: "حركة الفترة", 22: "رصيد البداية" }),
      row({ 1: "دائن", 6: "مدين", 10: "دائن", 15: "مدين", 19: "دائن", 25: "مدين", 30: "الحساب" }),
      row({ 21: "عام", 33: 1, 34: "رقم / اسم المندوب" }),
      ...lines.map((l) => row({ ...amounts(l), [COL.name]: l.name, [COL.code]: l.code })),
      row({ 1: total.endCr, 6: total.endDr, 34: "مجموع المندوب" }),
      row({ 1: total.endCr, 6: total.endDr, 34: "مجموع التقرير" }),
      row({ 2: 1, 4: "من", 5: 1, 6: "رقم الصفحة" }),
    ],
  };
}

/**
 * Three made-up customers: one owes us, one is settled with a rounding remainder, one we owe (a credit, e.g. an advance
 * payment). The third is named with "المجموعة", which contains the subtotal word "مجموع" and must still be read as a
 * customer.
 */
export const SAMPLE_LINES: StatementLine[] = [
  { code: "11200000001", name: "مستشفى تجريبي", openDr: 1000, perDr: 5000, perCr: 4500, endDr: 1500 },
  { code: "11200000002", name: "مركز المثال الطبي", openDr: 200, perDr: 300, perCr: 500.001, endCr: -0.001 },
  { code: "11200000003", name: "شركة المجموعة التجريبية", openCr: -900, perDr: 400, perCr: 100, endCr: -600 },
];

/** A supplier account (2...) that a statement run over every account also prints: not a customer. */
export const SUPPLIER_LINE: StatementLine = { code: "21200000009", name: "مورد تجريبي", openCr: -5000, perDr: 1000, perCr: 2000, endCr: -6000 };
