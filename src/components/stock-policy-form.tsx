"use client";

import { useActionState } from "react";
import { SubmitterField } from "@/components/submitter-field";
import { POLICY_LIMITS, type StockPolicy } from "@/core/order-suggestions";
import { saveStockPolicyAction, type StockPolicyState } from "@/server/actions/stock-policy";

const field = "mt-1 block w-full rounded-md border border-line bg-white px-3 py-2 text-sm";

/** Owner-only: the two numbers the order suggestions are built on. */
export function StockPolicyForm({ policy }: { policy: StockPolicy }) {
  const [state, action, pending] = useActionState<StockPolicyState, FormData>(saveStockPolicyAction, {});
  return (
    <details className="mt-3 rounded-lg border border-line bg-surface p-4 text-sm">
      <summary className="cursor-pointer font-medium">Change the order settings</summary>
      <form action={action} className="mt-3 space-y-3">
        <div className="grid gap-3 md:grid-cols-2">
          <label className="font-medium">
            Supplier delivery time (days)
            <input name="deliveryDays" type="number" min={POLICY_LIMITS.deliveryDays.min} max={POLICY_LIMITS.deliveryDays.max} step={1} required defaultValue={policy.deliveryDays} className={field} />
            <span className="mt-1 block text-xs font-normal text-muted">From placing an order with the supplier until the goods are in your warehouse.</span>
          </label>
          <label className="font-medium">
            Target cover (days of sales)
            <input name="targetCoverDays" type="number" min={POLICY_LIMITS.targetCoverDays.min} max={POLICY_LIMITS.targetCoverDays.max} step={1} required defaultValue={policy.targetCoverDays} className={field} />
            <span className="mt-1 block text-xs font-normal text-muted">How many days of sales the stock should last when a new order arrives.</span>
          </label>
        </div>
        <SubmitterField />
        {state.error ? (
          <p role="alert" className="text-sm text-bad">
            {state.error}
          </p>
        ) : null}
        {state.saved ? (
          <p role="status" className="text-sm text-brand">
            Saved. The suggestions now use these numbers.
          </p>
        ) : null}
        <button type="submit" disabled={pending} className="rounded-[7px] bg-brand px-4 py-2 text-sm font-semibold text-brand-ink hover:bg-[#125747] disabled:opacity-60">
          {pending ? "Saving…" : "Save the settings"}
        </button>
      </form>
    </details>
  );
}
