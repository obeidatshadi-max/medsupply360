/**
 * Customer balances against a real Postgres engine (PGlite) with the project migrations: Alpha's printed balance
 * statement read as the upload screen reads it, customers matched by code or by name, an unknown customer added,
 * a second statement for the same date replacing the first, and the Finance reader keeping debit and credit
 * balances apart.
 */
import { readdirSync, readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { PGlite } from "@electric-sql/pglite";
import { drizzle } from "drizzle-orm/pglite";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import * as schema from "@/db/schema";
import { runImport, type Db, type ImportOutcome, type RunImportInput } from "@/db/import-writer";
import type { ImportKind } from "@/core/import/specs";
import { readSheetGrid } from "@/core/import/workbook";
import { companyCustomerBalances } from "@/lib/customer-balances";
import { alphaBalanceGrid, SAMPLE_LINES, SUPPLIER_LINE } from "../fixtures/alpha-balance-statement";

const h = vi.hoisted(() => ({ db: null as unknown }));
vi.mock("@/db/client", () => ({ getDb: () => h.db }));
vi.mock("server-only", () => ({}));

let client: PGlite;
let db: ReturnType<typeof drizzle<typeof schema>>;
let a: string;
let b: string;

const TODAY = "2026-12-01";
const q = async <T = Record<string, unknown>>(sql: string, params: unknown[] = []) => (await client.query<T>(sql, params)).rows;
const imp = (company: string, kind: ImportKind, text: string, extra: Partial<RunImportInput> = {}): Promise<ImportOutcome> =>
  runImport(db as unknown as Db, { companyId: company, userId: null, kind, fileName: `${kind}.csv`, text, today: TODAY, dryRun: false, ...extra });
const count = async (table: string, company: string) => Number((await q<{ n: string }>(`select count(*) n from ${table} where company_id = $1`, [company]))[0]!.n);
const summary = (out: ImportOutcome, label: string) => out.summary.find((l) => l.label === label)?.value;
const statement = (...args: Parameters<typeof alphaBalanceGrid>) => readSheetGrid(alphaBalanceGrid(...args)).csv;

beforeAll(async () => {
  client = new PGlite();
  db = drizzle(client, { schema });
  h.db = db;
  const dir = fileURLToPath(new URL("../../drizzle/", import.meta.url));
  for (const f of readdirSync(dir).filter((x) => x.endsWith(".sql")).sort()) {
    for (const stmt of readFileSync(dir + f, "utf8").split("--> statement-breakpoint")) if (stmt.trim()) await client.exec(stmt);
  }
  a = (await q<{ id: string }>(`insert into companies (slug, name) values ('a', 'A') returning id`))[0]!.id;
  b = (await q<{ id: string }>(`insert into companies (slug, name) values ('b', 'B') returning id`))[0]!.id;
  // The first customer is in the list under its Alpha code; the second came from an invoice-totals file, by name only.
  await imp(a, "customers", "code,name\n11200000001,مستشفى تجريبي");
  await imp(a, "invoice_totals", "رقم الوثيقة,التاريخ,اسم العميل,القيمة قبل الضريبة\n9001,05/10/2026,مركز المثال الطبي,100");
}, 60_000);
afterAll(async () => client.close());

describe("customer balances import", () => {
  it("a check saves nothing and totals what is owed, what we owe customers and supplier accounts apart", async () => {
    const out = await imp(a, "customer_balances", statement([...SAMPLE_LINES, SUPPLIER_LINE]), { dryRun: true });
    expect(out).toMatchObject({ state: "done", wrote: false, rowsAccepted: 4, rowsRejected: 0, snapshotDate: "2026-10-31" });
    expect(summary(out, "Owed to us (debit balances)")).toBe("1 customers, 1,500.000 JOD");
    expect(summary(out, "We owe them (credit balances)")).toBe("1 customers, -600.000 JOD");
    expect(summary(out, "Opening + debits − credits ≠ balance")).toBe("none");
    expect(summary(out, "Supplier accounts (kept apart)")).toBe("1 accounts, -6,000.000 JOD");
    expect(await count("customer_balance_snapshots", a)).toBe(0);
  });

  it("saves every line: by code, by name, and adds the customer the list does not have", async () => {
    const customersBefore = await count("customers", a);
    const out = await imp(a, "customer_balances", statement([...SAMPLE_LINES, SUPPLIER_LINE]));
    expect(out).toMatchObject({ state: "done", wrote: true, status: "accepted", rowsAccepted: 4 });
    // The supplier is saved as a supplier balance, never as a customer.
    expect(await q(`select count(*)::int n from customers where company_id = $1 and code like '2%'`, [a])).toEqual([{ n: 0 }]);
    expect(await q(`select account_code, account_name, balance::text from supplier_balance_snapshots where company_id = $1`, [a])).toEqual([{ account_code: "21200000009", account_name: "مورد تجريبي", balance: "-6000.000" }]);
    expect(out.warnings.map((w) => w.reason)).toEqual(["1 customer was matched by name, because the code in this file is not the code in the customer list"]);
    // Only the customer neither code nor name found is new; the one known by name is not created twice.
    expect(await count("customers", a)).toBe(customersBefore + 1);
    expect(await q(`select name from customers where company_id = $1 and code = '11200000003'`, [a])).toEqual([{ name: "شركة المجموعة التجريبية" }]);
    expect(await count("customer_balance_snapshots", a)).toBe(3);
    expect(await count("customer_balance_snapshots", b)).toBe(0);
  });

  it("the Finance reader keeps customers who owe us and credit balances apart, and ignores a rounding remainder", async () => {
    const r = await companyCustomerBalances(a);
    expect(r).toMatchObject({ asOf: "2026-10-31", customers: 3, owed: { total: 1500, customers: 1 }, credit: { total: -600, customers: 1 }, notAddingUp: 0, periodFrom: "2026-01-01" });
    expect(r!.topOwed.map((c) => c.customerName)).toEqual(["مستشفى تجريبي"]);
    expect(r!.credits.map((c) => c.customerCode)).toEqual(["11200000003"]);
    expect(r!.suppliers).toMatchObject({ total: 6000, accounts: 1 });
    expect(await companyCustomerBalances(b)).toBeNull();
  });

  it("a new statement for the same date replaces that date's balances; the same file again is refused", async () => {
    const lines = [{ ...SAMPLE_LINES[0]!, perCr: 5000, endDr: 1000 }, ...SAMPLE_LINES.slice(1)];
    const out = await imp(a, "customer_balances", statement(lines));
    expect(out).toMatchObject({ state: "done", wrote: true, rowsAccepted: 3 });
    expect(await count("customer_balance_snapshots", a)).toBe(3);
    // The new statement has no supplier line: that date's supplier balance is replaced too.
    expect(await count("supplier_balance_snapshots", a)).toBe(0);
    expect((await companyCustomerBalances(a))!.owed.total).toBe(1000);
    expect((await imp(a, "customer_balances", statement(lines))).state).toBe("already_imported");
  });

  it("a later date is kept beside the earlier one, and the reader shows the newest", async () => {
    await imp(a, "customer_balances", statement(SAMPLE_LINES, { to: "2026-11-30" }));
    expect(await q(`select distinct snapshot_date::text d from customer_balance_snapshots where company_id = $1 order by 1`, [a])).toEqual([{ d: "2026-10-31" }, { d: "2026-11-30" }]);
    expect((await companyCustomerBalances(a))!.asOf).toBe("2026-11-30");
  });

  it("two lines that are the same customer block the statement instead of failing on save", async () => {
    const twice = [...SAMPLE_LINES, { code: "11299999999", name: "مستشفى تجريبي", endDr: 5, perDr: 5 }];
    const out = await imp(a, "customer_balances", statement(twice, { to: "2026-09-30" }));
    expect(out).toMatchObject({ wrote: false, rowsAccepted: 0 });
    expect(out.rejections.some((r) => r.reason.includes("appears on two lines"))).toBe(true);
  });
});
