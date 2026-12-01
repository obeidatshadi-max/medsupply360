/**
 * Alpha's customer balance statement ("كشف حساب اجمالي للعملاء") as printed to Excel. Pure.
 *
 * The printed layout cannot be read by its headings: the debit / credit labels appear three times under three group
 * labels (opening balance, movement in the period, end of period), the account heading does not sit over the account
 * numbers, and salesperson group lines, subtotals and a page footer sit between the customers. This rebuilds the sheet
 * as a plain table with one heading row, so the usual checks and the importer read it like any other file:
 *
 *   Snapshot Date, Customer Code, Customer Name, Opening Balance, Period Debit, Period Credit, Closing Debit,
 *   Closing Credit, Balance, Account Type, Period From
 *
 * Credit amounts in this report are printed negative. Balance = closing debit + closing credit, so a customer who
 * owes us has a positive balance and one we owe has a negative one. The report's own grand total is used as a check:
 * when the rebuilt rows do not add up to it, the columns were not lined up and nothing is offered for import.
 */
import type { Cell, SheetGrid } from "./workbook";

const TITLE = "كشف حساب اجمالي للعملاء";
const GROUPS = { opening: "رصيد البداية", period: "حركة الفترة", closing: "نهاية الفترة" } as const;
type Group = keyof typeof GROUPS;
const DEBIT = "مدين";
const CREDIT = "دائن";
const GRAND_TOTAL = "مجموع التقرير";
/**
 * Labels of lines that are not a customer: subtotals ("مجموع المندوب"), the grand total, the salesperson group line and
 * the page number. Whole words only: a customer may well be called "شركة المجموعة ...".
 */
const NOT_A_CUSTOMER = /^(مجموع(\s.*)?|رقم الصفحة|رقم \/ اسم المندوب)$/;
/** An account number: digits only, long enough not to be a page or group number. */
const ACCOUNT = /^\d{5,}$/;
/** How far down the title may sit. */
const TITLE_ROWS = 15;

export const BALANCE_HEADINGS = [
  "Snapshot Date",
  "Customer Code",
  "Customer Name",
  "Opening Balance",
  "Period Debit",
  "Period Credit",
  "Closing Debit",
  "Closing Credit",
  "Balance",
  "Account Type",
  // The first day the movement columns cover (the report's "from date"), often 1 January: the statement is a year to date.
  "Period From",
] as const;

export type AlphaBalances = { kind: "grid"; grid: SheetGrid; note: string | null } | { kind: "problem"; reason: string };

/**
 * In Alpha's chart of accounts customer accounts start with 1 (receivables, e.g. 1121...). A statement run over every
 * account also lists others, such as a supplier account starting with 2 (payables): that is money owed to a supplier,
 * not a customer's credit. Those lines are kept apart as supplier balances, and the upload says which. Only when most
 * lines start with 1, so a company that numbers its customers differently keeps every line as a customer.
 */
const CUSTOMER_ACCOUNT = /^1/;

const squash = (s: string) => s.replace(/\s+/g, " ").trim();
const textOf = (c: Cell): string => (c === null || c === undefined ? "" : c instanceof Date ? "" : squash(String(c)));
const pad = (n: number) => String(n).padStart(2, "0");

/** An amount cell in whole fils, or null when the cell is empty. Strings may carry thousands separators. */
function fils(c: Cell): number | null {
  if (c === null || c === undefined || c === "") return null;
  if (typeof c === "number") return Number.isFinite(c) ? Math.round(c * 1000) : null;
  const s = String(c).replace(/[,\s]/g, "");
  if (!/^-?\d+(\.\d+)?$/.test(s)) return null;
  return Math.round(Number(s) * 1000);
}

/** A date cell as YYYY-MM-DD: a real date, ISO text, or day-first text (31/10/2026). */
function isoDay(c: Cell): string | null {
  if (c instanceof Date) return Number.isNaN(c.getTime()) ? null : `${c.getUTCFullYear()}-${pad(c.getUTCMonth() + 1)}-${pad(c.getUTCDate())}`;
  const s = textOf(c);
  let m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(s);
  if (m) return `${m[1]}-${m[2]}-${m[3]}`;
  m = /^(\d{1,2})\/(\d{1,2})\/(\d{4})$/.exec(s);
  if (m) return `${m[3]}-${pad(Number(m[2]))}-${pad(Number(m[1]))}`;
  return null;
}

const amount = (f: number) => (f / 1000).toFixed(3);

/** True when the sheet is this report: its title sits in the first rows. */
export function isAlphaBalanceStatement(data: Cell[][]): boolean {
  return data.slice(0, TITLE_ROWS).some((row) => row.some((c) => textOf(c) === TITLE));
}

/** The rebuilt table, a reason it could not be rebuilt, or null when the sheet is not this report. */
export function readAlphaBalanceStatement({ sheet, data }: SheetGrid): AlphaBalances | null {
  if (!isAlphaBalanceStatement(data)) return null;
  const problem = (reason: string): AlphaBalances => ({ kind: "problem", reason: `This looks like Alpha's customer balance statement, but ${reason}` });

  // The debit / credit heading row, and the group heading row above it.
  const subIndex = data.findIndex((row) => row.filter((c) => textOf(c) === DEBIT).length >= 3 && row.filter((c) => textOf(c) === CREDIT).length >= 3);
  if (subIndex < 1) return problem("its debit and credit headings were not found.");
  let groupIndex = -1;
  for (let i = subIndex - 1; i >= 0 && i >= subIndex - 3; i--) {
    if (Object.values(GROUPS).every((g) => data[i]!.some((c) => textOf(c) === g))) {
      groupIndex = i;
      break;
    }
  }
  if (groupIndex < 0) return problem("its headings for opening balance, period and end of period were not found.");

  // Each debit / credit heading belongs to the nearest group heading; each group needs exactly one of each.
  const groupCol = new Map<Group, number>();
  data[groupIndex]!.forEach((c, j) => {
    for (const [g, label] of Object.entries(GROUPS) as [Group, string][]) if (textOf(c) === label) groupCol.set(g, j);
  });
  const cols: Record<Group, { debit?: number; credit?: number }> = { opening: {}, period: {}, closing: {} };
  let doubled = false;
  data[subIndex]!.forEach((c, j) => {
    const t = textOf(c);
    if (t !== DEBIT && t !== CREDIT) return;
    let best: Group = "opening";
    for (const g of groupCol.keys()) if (Math.abs(groupCol.get(g)! - j) < Math.abs(groupCol.get(best)! - j)) best = g;
    const side = t === DEBIT ? "debit" : "credit";
    if (cols[best][side] !== undefined) doubled = true;
    cols[best][side] = j;
  });
  const complete = (Object.keys(cols) as Group[]).every((g) => cols[g].debit !== undefined && cols[g].credit !== undefined);
  if (doubled || !complete) return problem("its debit and credit columns could not be matched to the opening, period and end-of-period headings.");
  const moneyCols = (Object.values(cols) as { debit: number; credit: number }[]).flatMap((c) => [c.debit, c.credit]);
  const lastMoney = Math.max(...moneyCols);

  // The period end: the later of the two dates on the "from date ... to" line of the title block. The print date
  // and print time sit on other lines and are never used.
  const periodRow = data.slice(0, groupIndex).find((row) => row.some((c) => textOf(c).includes("من تاريخ")));
  const periodDates = (periodRow ?? []).map(isoDay).filter((d): d is string => d !== null).sort();
  const asOf = periodDates[periodDates.length - 1] ?? null;
  const periodFrom = periodDates.length > 1 ? periodDates[0]! : "";
  if (asOf === null) return problem("the report's period (from date ... to) was not found above the headings.");

  const at = (row: Cell[], col: number) => fils(row[col]) ?? 0;
  const out: Cell[][] = [[...BALANCE_HEADINGS]];
  const sum = { closingDebit: 0, closingCredit: 0 };
  let reportTotal: { closingDebit: number; closingCredit: number } | null = null;
  for (const row of data.slice(subIndex + 1)) {
    const texts = row.map(textOf);
    if (texts.some((t) => t === GRAND_TOTAL)) {
      reportTotal = { closingDebit: at(row, cols.closing.debit!), closingCredit: at(row, cols.closing.credit!) };
      continue;
    }
    if (texts.some((t) => NOT_A_CUSTOMER.test(t))) continue;
    // A new page repeats the headings: those lines are not customers either.
    if (texts.some((t) => t === DEBIT || t === CREDIT || Object.values(GROUPS).includes(t as never) || t === TITLE)) continue;
    const right = texts.map((t, j) => ({ t, j })).filter(({ t, j }) => j > lastMoney && t !== "");
    const code = right.find(({ t }) => ACCOUNT.test(t))?.t ?? "";
    const name = right.find(({ t }) => /\p{L}/u.test(t))?.t ?? "";
    const hasAmount = moneyCols.some((col) => fils(row[col]) !== null);
    if (code === "" && name === "") {
      if (hasAmount) return problem("a line with amounts has no account number or name.");
      continue;
    }
    if (code === "") return problem(`the line for "${name}" has no account number.`);
    const v = {
      opening: at(row, cols.opening.debit!) + at(row, cols.opening.credit!),
      periodDebit: at(row, cols.period.debit!),
      periodCredit: at(row, cols.period.credit!),
      closingDebit: at(row, cols.closing.debit!),
      closingCredit: at(row, cols.closing.credit!),
    };
    sum.closingDebit += v.closingDebit;
    sum.closingCredit += v.closingCredit;
    out.push([asOf, code, name, amount(v.opening), amount(v.periodDebit), amount(v.periodCredit), amount(v.closingDebit), amount(v.closingCredit), amount(v.closingDebit + v.closingCredit)]);
  }
  if (out.length < 2) return problem("it has no customer lines.");
  // A fil or two of rounding is the report's own; more means a column was read from the wrong place.
  if (reportTotal && (Math.abs(reportTotal.closingDebit - sum.closingDebit) > 2 || Math.abs(reportTotal.closingCredit - sum.closingCredit) > 2)) {
    return problem(
      `its customer lines add up to ${amount(sum.closingDebit)} debit and ${amount(sum.closingCredit)} credit, while the report's own total is ${amount(reportTotal.closingDebit)} and ${amount(reportTotal.closingCredit)}. Export the report again from Alpha.`,
    );
  }
  const lines = out.slice(1);
  const others = lines.filter((r) => !CUSTOMER_ACCOUNT.test(String(r[1])));
  const split = others.length > 0 && (lines.length - others.length) * 2 >= lines.length;
  const typed = lines.map((r) => [...r, split && others.includes(r) ? "Supplier" : "Customer", periodFrom]);
  if (!split) return { kind: "grid", grid: { sheet, data: [out[0]!, ...typed] }, note: null };
  const listed = others.slice(0, 3).map((r) => `${String(r[1])} ${String(r[2])}`).join(", ");
  const note = `${others.length} account${others.length === 1 ? "" : "s"} not starting with 1 kept apart as supplier balance${others.length === 1 ? "" : "s"}, not customers (${listed}${others.length > 3 ? ", ..." : ""})`;
  return { kind: "grid", grid: { sheet, data: [out[0]!, ...typed] }, note };
}
