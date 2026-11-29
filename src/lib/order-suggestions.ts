import "server-only";
import { eq, inArray, and } from "drizzle-orm";
import { getDb } from "@/db/client";
import { products, stockPolicies } from "@/db/schema";
import { buildOrderPlan, DEFAULT_STOCK_POLICY, type OrderPlan, type StockPolicy } from "@/core/order-suggestions";
import type { Line } from "@/core/sales-by-line";
import type { companyStockRisk } from "@/lib/stock-risk";

/** The company's delivery time and target cover, or the defaults when the owner has not set them. */
export async function companyStockPolicy(companyId: string): Promise<StockPolicy & { custom: boolean }> {
  const [r] = await getDb().select().from(stockPolicies).where(eq(stockPolicies.companyId, companyId));
  return r ? { deliveryDays: r.deliveryDays, targetCoverDays: r.targetCoverDays, custom: true } : { ...DEFAULT_STOCK_POLICY, custom: false };
}

type StockRisk = NonNullable<Awaited<ReturnType<typeof companyStockRisk>>>;

/** What to order, from the stock snapshot and demand the stock-risk screen already loaded, so nothing is read twice. */
export async function companyOrderPlan(companyId: string, risk: StockRisk, line: Line | null = null): Promise<OrderPlan & { reliable: boolean; custom: boolean }> {
  const policy = await companyStockPolicy(companyId);
  const held = new Set(risk.batches.map((b) => b.productCode));
  const missing = [...risk.dailyIssues.keys()].filter((code) => !held.has(code));
  const names = new Map<string, { name: string; line: string }>();
  if (missing.length > 0) {
    const rows = await getDb()
      .select({ code: products.code, name: products.name, line: products.line })
      .from(products)
      .where(and(eq(products.companyId, companyId), inArray(products.code, missing)));
    for (const r of rows) names.set(r.code, { name: r.name, line: String(r.line) });
  }
  // A product filtered out by the business-line filter has no batch and no name here: leave it out rather than show it.
  const demand = line === null ? risk.dailyIssues : new Map([...risk.dailyIssues].filter(([code]) => held.has(code) || names.get(code)?.line === line));
  const plan = buildOrderPlan(risk.batches, demand, risk.asOf, policy, names);
  return { ...plan, reliable: risk.reliable, custom: policy.custom };
}
