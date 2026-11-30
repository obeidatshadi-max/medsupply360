/**
 * The call list and the order suggestions against a real Postgres engine (PGlite): a customer's payment habit is
 * learned from receipts of invoices that are no longer open, and the order plan uses the company's own settings.
 */
import { readdirSync, readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { PGlite } from "@electric-sql/pglite";
import { drizzle } from "drizzle-orm/pglite";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import * as schema from "@/db/schema";
import { runImport, type Db } from "@/db/import-writer";
import { companyCallList } from "@/lib/collections";
import { companyInvoice } from "@/lib/invoice-detail";
import { companyOrderPlan, companyStockPolicy } from "@/lib/order-suggestions";
import { companyStockRisk } from "@/lib/stock-risk";

const h = vi.hoisted(() => ({ db: null as unknown }));
vi.mock("@/db/client", () => ({ getDb: () => h.db }));

let client: PGlite;
let a: string;
const TODAY = "2026-11-30";
const SNAP = "2026-11-30";
const q = async <T>(sql: string, args: unknown[] = []) => (await client.query<T>(sql, args)).rows;
const imp = (kind: Parameters<typeof runImport>[1]["kind"], text: string, snapshotDate?: string) =>
  runImport(h.db as Db, { companyId: a, userId: null, kind, fileName: `${kind}-${Math.random()}.csv`, text, today: TODAY, dryRun: false, snapshotDate });

beforeAll(async () => {
  client = new PGlite();
  h.db = drizzle(client, { schema });
  const dir = fileURLToPath(new URL("../../drizzle/", import.meta.url));
  for (const f of readdirSync(dir).filter((x) => x.endsWith(".sql")).sort()) {
    for (const stmt of readFileSync(dir + f, "utf8").split("--> statement-breakpoint")) if (stmt.trim()) await client.exec(stmt);
  }
  a = (await q<{ id: string }>("insert into companies (slug, name) values ('co', 'CO') returning id"))[0]!.id;
  await imp("products", "code,name,category\nP1,Test strips,Consumables\nP2,Gloves,Consumables");
  await imp("customers", "code,name\nC1,Prompt Hospital\nC2,New Clinic");
  // C1: five invoices paid 10 days after their due date, then one open invoice now 60 days late.
  const paid = [1, 2, 3, 4, 5].map((m) => `I${m},1,2026-0${m}-01,2026-0${m}-15,C1,P1,10,100`);
  await imp("sales", ["invoice no,line no,invoice date,due date,customer code,product code,qty,net sales", ...paid, "I9,1,2026-09-01,2026-10-01,C1,P1,60,700", "J1,1,2026-10-01,2026-10-20,C2,P2,180,300"].join("\n"));
  await imp(
    "receipts",
    ["receipt no,allocation row id,receipt date,customer code,invoice no,allocated amount", ...[1, 2, 3, 4, 5].map((m) => `R${m},1,2026-0${m}-25,C1,I${m},100`)].join("\n"),
  );
  await imp("open_invoices", "invoice no,customer code,invoice date,due date,remaining\nI9,C1,2026-09-01,2026-10-01,700\nJ1,C2,2026-10-01,2026-10-20,300", SNAP);
  // In the 180 days before the snapshot P1 sold 60 (1 every 3 days) and has 5 left; P2 sold 180 (1 a day) and has 200.
  await imp("stock_snapshot", "product code,warehouse,batch,qty,unit cost\nP1,Main,B1,5,2\nP2,Main,B2,200,1", SNAP);
}, 60_000);
afterAll(async () => client.close());

describe("collections call list", () => {
  it("learns the habit from paid invoices and ranks a customer far past it first", async () => {
    const list = await companyCallList(a);
    expect(list!.asOf).toBe(SNAP);
    expect(list!.lines.map((l) => [l.customerCode, l.risk])).toEqual([
      ["C1", "High"],
      ["C2", "Watch"],
    ]);
    expect(list!.lines[0]).toMatchObject({ overdue: 700, oldestDaysOverdue: 60, usualDaysLate: 10 });
    expect(list!.lines[1]!.usualDaysLate).toBeNull();
    expect(list!.withoutHistory).toBe(1);
  });
});

describe("unpaid invoices with no due date reach the panel, scoped to the company", () => {
  it("lists a missing-date invoice apart from the ranking, leaves out settled ones and other companies' invoices", async () => {
    const b = (await q<{ id: string }>("insert into companies (slug, name) values ('co2', 'CO2') returning id"))[0]!.id;
    const impB = (kind: Parameters<typeof runImport>[1]["kind"], text: string, snapshotDate?: string) =>
      runImport(h.db as Db, { companyId: b, userId: null, kind, fileName: `${kind}-${Math.random()}.csv`, text, today: TODAY, dryRun: false, snapshotDate });
    const lines = (...rows: string[]) => rows.join("\n");
    await impB("products", lines("code,name,category", "P1,Test strips,Consumables"));
    await impB("customers", lines("code,name", "D1,Other Co Hospital"));
    await impB("sales", lines("invoice no,line no,invoice date,customer code,product code,qty,net sales", "X1,1,2026-09-01,D1,P1,1,999"));
    await impB("open_invoices", lines("invoice no,customer code,invoice date,due date,remaining", "X1,D1,2026-09-01,,999"), SNAP);

    // Company A: one invoice with no due date (5,000) and one settled one with no due date (0).
    await imp("sales", lines("invoice no,line no,invoice date,customer code,product code,qty,net sales", "K1,1,2026-11-01,C2,P2,1,5000", "K2,1,2026-11-02,C2,P2,1,100"));
    await imp(
      "open_invoices",
      lines("invoice no,customer code,invoice date,due date,remaining", "I9,C1,2026-09-01,2026-10-01,700", "J1,C2,2026-10-01,2026-10-20,300", "K1,C2,2026-11-01,,5000", "K2,C2,2026-11-02,,0"),
      SNAP,
    );
    const list = (await companyCallList(a))!;
    expect(list.missingDueDate).toEqual({ invoices: [{ invoiceNo: "K1", customerCode: "C2", customerName: "New Clinic", remaining: 5000 }], amount: 5000 });
    expect(list.lines.map((l) => [l.customerCode, l.overdue])).toEqual([
      ["C1", 700],
      ["C2", 300],
    ]);
    const k1 = (await companyInvoice(a, "K1"))!;
    expect(k1).toMatchObject({ invoiceNo: "K1", customerCode: "C2", dueDate: null, dueState: "missing", unpaid: 5000, netSales: 5000 });
    expect((await companyInvoice(a, "K2"))!.dueState).toBe("settled");
    // Another company's invoice number is not found from this company, and vice versa.
    expect(await companyInvoice(a, "X1")).toBeNull();
    expect((await companyInvoice(b, "X1"))!.customerCode).toBe("D1");
    const other = (await companyCallList(b))!;
    expect(other.missingDueDate.invoices.map((i) => i.invoiceNo)).toEqual(["X1"]);
    expect(other.lines).toEqual([]);
  });
});

describe("order suggestions", () => {
  it("uses the defaults until the owner sets the company's own numbers", async () => {
    expect(await companyStockPolicy(a)).toEqual({ deliveryDays: 60, targetCoverDays: 90, custom: false });
    const risk = (await companyStockRisk(a))!;
    const plan = await companyOrderPlan(a, risk);
    expect(plan.suggestions.map((s) => [s.productCode, s.urgency])).toEqual([["P1", "Order now"]]);
    expect(plan.suggestions[0]!.suggestedQty).toBe(45); // 1/3 a day x 150 days - 5 in stock

    await q("insert into stock_policies (company_id, delivery_days, target_cover_days) values ($1, 200, 30)", [a]);
    const custom = await companyOrderPlan(a, risk);
    expect(custom.custom).toBe(true);
    expect(custom.suggestions.map((s) => s.productCode)).toEqual(["P1", "P2"]);
  });
});
