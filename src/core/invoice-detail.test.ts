import { describe, expect, it } from "vitest";
import { buildInvoiceDetail, invoiceHref, type InvoiceIn } from "./invoice-detail";

const base: InvoiceIn = {
  invoiceNo: "INV-77",
  customerCode: "C9",
  customerName: "Hospital C9",
  invoiceDate: "2026-10-01",
  dueDate: null,
  lines: [{ lineNo: "TOTAL", productCode: null, productName: null, quantity: 0, netSales: 4385.965, docType: "invoice" }],
  payments: [],
  open: { remaining: 5000, asOf: "2026-11-29" },
  latestSnapshot: "2026-11-29",
};

describe("invoice detail", () => {
  it("no due date: never late or on time, says what to do", () => {
    const d = buildInvoiceDetail(base);
    expect(d).toMatchObject({ dueState: "missing", unpaid: 5000, daysLate: 0, netSales: 4385.965 });
    expect(d.status).toBe("JOD 5,000 unpaid, and Alpha has no due date for this invoice, so nobody can say whether it is late. Add the due date in Alpha and upload the unpaid-invoices file again.");
  });

  it("late from the due date to the unpaid-invoices file date", () => {
    const d = buildInvoiceDetail({ ...base, dueDate: "2026-10-30" });
    expect(d).toMatchObject({ dueState: "late", daysLate: 30 });
    expect(d.status).toBe("JOD 5,000 unpaid, 30 days past the due date of 30 Oct 2026.");
  });

  it("not yet due", () => {
    expect(buildInvoiceDetail({ ...base, dueDate: "2026-12-15" }).status).toBe("JOD 5,000 unpaid, due on 15 Dec 2026.");
  });

  it("settled: absent from the newest unpaid file, or open at 0", () => {
    const gone = buildInvoiceDetail({ ...base, open: null, payments: [{ receiptNo: "R1", receiptDate: "2026-11-10", amount: 5000 }] });
    expect(gone).toMatchObject({ dueState: "settled", unpaid: 0, paid: 5000 });
    expect(gone.status).toBe("Not in the unpaid-invoices file of 29 Nov 2026, so it is treated as paid.");
    expect(buildInvoiceDetail({ ...base, open: { remaining: 0, asOf: "2026-11-29" } }).dueState).toBe("settled");
  });

  it("no unpaid-invoices file yet: unpaid not known, never assumed paid", () => {
    const d = buildInvoiceDetail({ ...base, open: null, latestSnapshot: null });
    expect(d.unpaid).toBeNull();
    expect(d.dueState).toBe("missing");
    expect(d.status).toMatch(/^Unpaid amount not known yet/);
  });

  it("sums lines with returns and links by invoice number", () => {
    const d = buildInvoiceDetail({ ...base, lines: [{ lineNo: "1", productCode: "P", productName: "Strips", quantity: 10, netSales: 100, docType: "invoice" }, { lineNo: "2", productCode: "P", productName: "Strips", quantity: -2, netSales: -20, docType: "return" }] });
    expect(d.netSales).toBe(80);
    expect(invoiceHref("INV/77 A")).toBe("/finance/invoices/INV%2F77%20A");
  });
});
