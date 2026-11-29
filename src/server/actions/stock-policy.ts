"use server";

import { refresh } from "next/cache";
import { sql } from "drizzle-orm";
import { getDb } from "@/db/client";
import { stockPolicies } from "@/db/schema";
import { cleanPolicy } from "@/core/order-suggestions";
import { readSubmitter } from "@/core/submitter";
import { writeAudit } from "@/lib/audit";
import { getCurrentUser } from "@/lib/auth/current-user";

export type StockPolicyState = { error?: string; saved?: boolean };

/** The owner sets the supplier delivery time and the target cover used by the order suggestions. */
export async function saveStockPolicyAction(_prev: StockPolicyState, fd: FormData): Promise<StockPolicyState> {
  const user = await getCurrentUser();
  if (!user || user.guest || user.role !== "owner") return { error: "Only the owner can change the order settings." };
  const who = readSubmitter(fd);
  if (!who.ok) return { error: who.error };
  const c = cleanPolicy({ deliveryDays: String(fd.get("deliveryDays") ?? ""), targetCoverDays: String(fd.get("targetCoverDays") ?? "") });
  if (!c.ok) return { error: c.error };
  const values = { ...c.value, updatedBy: who.name, updatedAt: sql`now()` };
  await getDb().insert(stockPolicies).values({ companyId: user.companyId, ...values }).onConflictDoUpdate({ target: stockPolicies.companyId, set: values });
  await writeAudit({ companyId: user.companyId, userId: user.id, submittedBy: who.name, action: "stock_policy.saved", entityType: "stock_policy", entityId: user.companyId, details: { ...c.value } });
  refresh();
  return { saved: true };
}
