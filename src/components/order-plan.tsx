import type { ReactNode } from "react";
import { orderCostText, orderDay, type OrderPlan } from "@/core/order-suggestions";
import { jod } from "@/lib/format";

const qty = new Intl.NumberFormat("en-US", { maximumFractionDigits: 0 });
const perMonth = new Intl.NumberFormat("en-US", { maximumFractionDigits: 1 });

/** "What to order": products that will run short before a new supplier order could arrive, with a suggested quantity. */
export function OrderPlanSection({ plan, reliable, custom, settings, limit = 20 }: { plan: OrderPlan; reliable: boolean; custom: boolean; settings?: ReactNode; limit?: number }) {
  const shown = plan.suggestions.slice(0, limit);
  const budget = orderCostText(plan);
  return (
    <section aria-label="What to order" className="mt-6 rounded-[9px] border border-line bg-white p-[15px] md:p-[21px]">
      <h2 className="text-sm font-semibold">What to order and how much (estimate)</h2>
      <p className="mt-1 text-xs text-muted">
        Based on the last 6 months of sales, a supplier delivery time of <b>{plan.policy.deliveryDays} days</b> and a target of <b>{plan.policy.targetCoverDays} days</b> of stock when the order arrives
        {custom ? " (your settings)" : " (starting settings: change them below)"}. <b>Order now</b>: stock runs out before a new order could arrive. <b>Order soon</b>: order within the next 30 days. Batches are sold first-expiry-first,
        and units that will expire before they can be sold are not counted as usable. Worked out inside the app; nothing is sent outside.
      </p>
      {!reliable ? <p className="mt-2 rounded-md bg-[#fdf3dc] px-3 py-2 text-xs text-[#7a5a1c]">Less than 90 days of sales history: treat the quantities as a rough guide.</p> : null}
      {plan.suggestions.length === 0 ? (
        <p className="mt-3 text-sm text-muted">No product needs ordering yet: every product that sells has enough usable stock to cover the delivery time and a month more.</p>
      ) : (
        <>
          <p className="mt-3 text-sm" data-testid="order-budget">
            <b>{plan.orderNow}</b> to order now · <b>{plan.orderSoon}</b> to order soon{plan.outOfStock > 0 ? ` · ${plan.outOfStock} already out of stock` : ""} · {budget}
          </p>
          <div className="mt-2 overflow-x-auto rounded-lg border border-line">
            <table className="w-full text-left text-sm">
              <thead className="text-xs text-muted">
                <tr>
                  <th className="px-3 py-2 font-medium">Product and why</th>
                  <th className="px-3 py-2 font-medium">When</th>
                  <th className="px-3 py-2 text-right font-medium">Usable stock</th>
                  <th className="px-3 py-2 text-right font-medium">Sells a month</th>
                  <th className="px-3 py-2 font-medium">Shortage starts</th>
                  <th className="px-3 py-2 text-right font-medium">Suggested order</th>
                </tr>
              </thead>
              <tbody>
                {shown.map((s) => (
                  <tr key={s.productCode} className="border-t border-line align-top">
                    <td className="min-w-[16rem] px-3 py-2">
                      {s.productName} <span className="text-xs text-muted">{s.productCode}</span>
                      <span className="block text-xs text-muted">{s.reason}</span>
                      {s.estimatedCost === null ? <span className="mt-1 block text-xs font-semibold text-[#7a5a1c]">Cost unknown: get a supplier quote for this product.</span> : null}
                    </td>
                    <td className="px-3 py-2">
                      <span className={`whitespace-nowrap rounded px-1.5 py-0.5 text-[11px] font-semibold ${s.urgency === "Order now" ? "bg-bad-soft text-bad" : "bg-[#fdf3dc] text-[#7a5a1c]"}`}>{s.urgency}</span>
                    </td>
                    <td className="px-3 py-2 text-right tabular-nums">
                      {qty.format(s.usableStock)}
                      {s.expiringUnsold > 0 ? <span className="block text-xs text-bad">of {qty.format(s.physicalStock)} on the shelf</span> : null}
                    </td>
                    <td className="px-3 py-2 text-right tabular-nums">{perMonth.format(s.dailyDemand * 30)}</td>
                    <td className="px-3 py-2 text-xs">
                      {s.coverDays === 0 ? "Already started" : orderDay(s.shortageStarts)}
                      {s.gapDays > 0 ? <span className="block text-bad">an order today arrives {orderDay(s.arrivesIfOrderedToday)}, {s.gapDays} days later</span> : null}
                    </td>
                    <td className="px-3 py-2 text-right tabular-nums">
                      {qty.format(s.suggestedQty)}
                      {s.estimatedCost !== null ? (
                        <span className="block text-xs text-muted">≈ {jod(s.estimatedCost)}</span>
                      ) : (
                        <span className="block text-xs font-semibold text-[#7a5a1c]">Cost unknown: get a quote</span>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          {plan.suggestions.length > shown.length ? <p className="mt-2 text-xs text-muted">Showing the first {shown.length} of {plan.suggestions.length} products. The totals above cover all of them.</p> : null}
        </>
      )}
      {settings}
    </section>
  );
}
