import { describe, expect, it } from "vitest";
import { buildCallList, callListEmptyText, missingDueText, type OverdueInvoiceRow } from "./collections";
import { paymentBehaviour, type NotEnoughData, type PaymentBehaviour } from "./predictions";

const AS_OF = "2026-11-30";
const row = (customerCode: string, remaining: number, dueDate: string | null, invoiceNo = `${customerCode}-${dueDate}`): OverdueInvoiceRow => ({ invoiceNo, customerCode, customerName: `Name ${customerCode}`, remaining, dueDate });

/** Five paid invoices, each paid `late` days after its due date. */
function habit(...late: number[]): PaymentBehaviour {
  const b = paymentBehaviour(late.map((d, i) => ({ dueDate: `2026-0${i + 1}-01`, paidDate: new Date(Date.parse(`2026-0${i + 1}-01T00:00:00Z`) + d * 86_400_000).toISOString().slice(0, 10) })));
  if (b === "Not enough data") throw new Error("need five");
  return b;
}

describe("collections call list", () => {
  it("leaves out invoices not yet due, paid, or with no due date", () => {
    const list = buildCallList([row("A", 100, "2026-12-15"), row("A", 0, "2026-09-01"), row("A", 50, null)], new Map(), AS_OF);
    expect(list.lines).toEqual([]);
  });

  it("groups invoices per customer and keeps the oldest", () => {
    const list = buildCallList([row("A", 100, "2026-11-20"), row("A", 300, "2026-10-01")], new Map(), AS_OF);
    expect(list.lines).toHaveLength(1);
    expect(list.lines[0]).toMatchObject({ customerCode: "A", overdue: 400, invoices: 2, oldestDaysOverdue: 60 });
  });

  it("without history, judges by age alone and says so", () => {
    const list = buildCallList([row("A", 10, "2026-11-20"), row("B", 10, "2026-10-01"), row("C", 10, "2026-07-01")], new Map(), AS_OF);
    expect(Object.fromEntries(list.lines.map((l) => [l.customerCode, l.risk]))).toEqual({ A: "Low", B: "Watch", C: "High" });
    expect(list.lines[0]!.reason).toMatch(/not enough paid invoices/);
    expect(list.withoutHistory).toBe(3);
  });

  it("compares the oldest invoice with the customer's own habit", () => {
    const behaviour = new Map<string, PaymentBehaviour | NotEnoughData>([
      ["SLOW", habit(40, 45, 50, 55, 60)], // usually ~50 days late
      ["FAST", habit(0, 0, 2, 3, 5)], // usually on time
    ]);
    // Both 40 days late: normal for SLOW, far beyond normal for FAST.
    const list = buildCallList([row("SLOW", 1000, "2026-10-21"), row("FAST", 1000, "2026-10-21")], behaviour, AS_OF);
    const slow = list.lines.find((l) => l.customerCode === "SLOW")!;
    const fast = list.lines.find((l) => l.customerCode === "FAST")!;
    expect(slow).toMatchObject({ risk: "Low", usualDaysLate: 50, expectedPayDate: "2026-12-10" });
    expect(slow.reason).toMatch(/within this customer's normal delay/);
    expect(fast).toMatchObject({ risk: "High", usualDaysLate: 2, expectedPayDate: null });
    expect(fast.reason).toMatch(/well past their normal/);
    expect(list.lines[0]!.customerCode).toBe("FAST");
  });

  it("marks a delay just beyond the habit as Watch", () => {
    const behaviour = new Map([["A", habit(10, 10, 12, 15, 20)]]);
    const list = buildCallList([row("A", 500, "2026-10-31")], behaviour, AS_OF); // 30 days late, habit p80 ~ 17
    expect(list.lines[0]!.risk).toBe("Watch");
  });

  it("calls anything over 180 days High whatever the habit", () => {
    const behaviour = new Map([["A", habit(200, 210, 220, 230, 240)]]);
    const list = buildCallList([row("A", 500, "2026-05-01")], behaviour, AS_OF);
    expect(list.lines[0]!.risk).toBe("High");
  });

  it("ranks by risk, then by amount, and totals each level", () => {
    const list = buildCallList([row("A", 100, "2026-07-01"), row("B", 900, "2026-07-01"), row("C", 5000, "2026-11-25")], new Map(), AS_OF);
    expect(list.lines.map((l) => l.customerCode)).toEqual(["B", "A", "C"]);
    expect(list.totals).toEqual({ High: 1000, Watch: 0, Low: 5000 });
  });
});

describe("unpaid invoices with no due date", () => {
  it("only a missing-date invoice: no ranking, and the panel says it needs a due date", () => {
    const list = buildCallList([row("A", 5000, null, "INV-77")], new Map(), AS_OF);
    expect(list.lines).toEqual([]);
    expect(list.totals).toEqual({ High: 0, Watch: 0, Low: 0 });
    expect(list.missingDueDate).toEqual({ invoices: [{ invoiceNo: "INV-77", customerCode: "A", customerName: "Name A", remaining: 5000 }], amount: 5000 });
    expect(callListEmptyText(list)).toBe("No confirmed overdue invoices · JOD 5,000 needs a due date.");
    expect(missingDueText(list)).toBeNull();
  });

  it("mixed: the ranked list stays, missing-date money is kept apart from overdue and risk totals", () => {
    const list = buildCallList([row("A", 5000, null, "INV-77"), row("B", 800, "2026-07-01"), row("A", 300, null, "INV-78")], new Map(), AS_OF);
    expect(list.lines.map((l) => [l.customerCode, l.overdue])).toEqual([["B", 800]]);
    expect(list.totals.High).toBe(800);
    expect(list.missingDueDate.amount).toBe(5300);
    expect(list.missingDueDate.invoices.map((i) => i.invoiceNo)).toEqual(["INV-77", "INV-78"]);
    expect(callListEmptyText(list)).toBeNull();
    expect(missingDueText(list)).toBe("Also 2 unpaid invoices (JOD 5,300) have no due date, so they are not ranked or counted as overdue.");
  });

  it("settled invoices are left out, with or without a due date", () => {
    const list = buildCallList([row("A", 0, null), row("B", 0, "2026-07-01"), row("C", -50, null)], new Map(), AS_OF);
    expect(list.missingDueDate).toEqual({ invoices: [], amount: 0 });
    expect(callListEmptyText(list)).toBe("Nothing is overdue.");
  });

  it("genuinely empty: nothing is overdue", () => {
    const list = buildCallList([row("A", 900, "2026-12-30")], new Map(), AS_OF);
    expect(callListEmptyText(list)).toBe("Nothing is overdue.");
    expect(missingDueText(list)).toBeNull();
  });
});
