/**
 * What each ERP export must contain (workbook sheet "ERP requirements", E01-E07 plus installed units).
 *
 * THE HEADER NAMES BELOW ARE ASSUMPTIONS. The workbook states required business fields, not Alpha's real column
 * names. When the Alpha sample arrives, adjust the `aliases` here; nothing else in the importer depends on them.
 * Day-first dates (D/M/YYYY) and the document / transaction wording are likewise to be confirmed against the sample.
 */
import { AUTHORITIES, closeReasonProblem, missingFor, type AuthorityCode, type TenderFields, type TenderStatus } from "../tender-flow";
import { itemKeyOf } from "../tender-prices";
import { EMAIL_MAX, NAME_MAX, NEW_ACCOUNTS_MAX, SUPPLIERS_MAX, SUPPLIER_NAME_MAX, VISITS_MAX } from "../sales-force";
import { bool, code, date, days, money, nonNegativeMoney, oneOf, positiveDecimal, quantity, semicolonList, text, wholeNumber, type Parser, type Value } from "./parsers";

export type ImportKind =
  | "products"
  | "customers"
  | "sales"
  | "invoice_totals"
  | "receipts"
  | "open_invoices"
  | "customer_balances"
  | "stock_snapshot"
  | "stock_transactions"
  | "installed_units"
  | "tenders"
  | "sales_people"
  | "tender_results";

export type Values = Record<string, Value>;

export interface FieldSpec {
  key: string;
  /** Accepted header spellings. Matching ignores case, spaces and punctuation; the key itself always matches. */
  aliases: string[];
  required: boolean;
  parse: Parser;
  /** Used when the cell, or the whole column, is empty. Without one, an empty optional field is NULL (unknown). */
  fallback?: Value;
  /**
   * Aliases that only count when no other alias of the field is in the file. Some reports carry both a document
   * number and an invoice number: the invoice number is then the field, and the document column is left alone.
   */
  weakAliases?: string[];
}

export interface RowRef {
  row: number;
  values: Values;
}

export interface FileSpec {
  kind: ImportKind;
  title: string;
  fields: FieldSpec[];
  /** Identity of a row inside the file. A second row with the same key is rejected, not merged silently. */
  key: (v: Values) => string;
  /** Point-in-time file: all rows share one snapshot date, from a column or from the upload form. */
  snapshot?: boolean;
  /** Date fields that cannot be after the import day. A future order means a bad file or a day/month mix-up. */
  notFuture?: string[];
  /**
   * Fields a grouped report prints once per document and leaves blank on its other lines (invoice no., date, customer).
   * When every one of them is blank on a line that has other values, and the file starts with a filled line, they are
   * copied from the line above. Never an amount or a quantity.
   */
  fillDown?: string[];
  /**
   * A required field the app can number itself when the file has no column for it: lines 1, 2, 3... within each value of
   * `within`, in file order (printed reports often have no line numbers). A file that has the column is read as it is.
   */
  autoNumber?: { field: string; within: string };
  /** Headings that mean the file is a different, fuller type: when one is present this type is never picked automatically. */
  notWith?: string[];
  /** Fills a value that can be worked out from the others. Runs before `check`. */
  derive?: (v: Values) => void;
  /** Rule inside one row. Returns the reason to reject it. */
  check?: (v: Values) => string | null;
  /** Rule across rows. Returns a reason per rejected row number. */
  checkGroups?: (rows: RowRef[]) => Map<number, string>;
}

/** A field the file must have a column for: required, unless the app can number it itself (`autoNumber`). */
export const mustHaveColumn = (spec: FileSpec, field: FieldSpec) => field.required && spec.autoNumber?.field !== field.key;

const f = (key: string, aliases: string[], required: boolean, parse: Parser, fallback?: Value): FieldSpec => ({
  key,
  aliases,
  required,
  parse,
  fallback,
});

const fils = (v: Value) => Math.round(Number(v) * 1000);
const k = (...parts: Value[]) => parts.map(String).join("\u0000");

const customerCode = f("customerCode", ["customer code", "customer id", "customer no", "customer", "cust code", "رقم العميل"], true, code(80));
const productCode = (required: boolean) =>
  f("productCode", ["product code", "item code", "item", "product", "sku", "item no", "رقم الصنف"], required, code(80));
const accountOwner = f("accountOwner", ["account owner", "sales rep", "salesperson", "owner", "مسؤول الحساب"], false, text(200));
const snapshotDate = f("snapshotDate", ["snapshot date", "as of", "as of date", "report date", "تاريخ الكشف"], false, date);

const productLine = oneOf(
  "product category",
  {
    Equipment: ["equipments", "capital equipment", "أجهزة"],
    Devices: ["device", "medical devices", "medical device"],
    Consumables: ["consumable", "مستهلكات"],
  },
  "reject",
);

const segment = oneOf(
  "customer segment",
  {
    Tender: ["public", "public sector", "government", "gov", "tenders", "عطاء", "حكومي"],
    Private: ["private sector", "خاص"],
  },
  "null",
);

const docType = oneOf(
  "document type",
  { invoice: ["sale", "sales", "sales invoice", "فاتورة"], return: ["credit", "credit note", "sales return", "returns", "مرتجع"] },
  "reject",
);

/** Invoice-totals reports name the document in the ERP's own words; a word that is not known is left to the sign of the amount. */
const totalsDocType = oneOf(
  "document type",
  {
    invoice: ["sale", "sales", "sales invoice", "cash", "credit", "cash sales", "credit sales", "فاتورة", "مبيعات", "فاتورة مبيعات", "نقدي", "ذمم", "آجل"],
    return: ["returns", "sales return", "credit note", "مرتجع", "مرتجعات", "مردودات", "مردودات مبيعات", "مرتجع مبيعات"],
  },
  "null",
);

const stockTxType = oneOf(
  "transaction type",
  {
    customer_issue: ["issue", "sales issue", "delivery", "sale", "صرف"],
    customer_return: ["return", "sales return", "customer returns", "مرتجع"],
    transfer: ["transfers", "warehouse transfer", "تحويل"],
    purchase_receipt: ["purchase", "receipt", "goods receipt", "grn", "purchase receipts", "استلام"],
    adjustment: ["adjustments", "stock adjustment", "count adjustment", "تسوية"],
  },
  "reject",
);

const serviceStatus = oneOf(
  "service status",
  { Active: ["active", "in contract", "ساري"], Expiring: ["expiring", "renewal due"], "No contract": ["none", "no agreement", "expired", "بدون عقد"] },
  "null",
);

/** How the authorities are written in award notices and in the accountant's files. The code and full name always match. */
const AUTHORITY_WORDS: Record<AuthorityCode, string[]> = {
  MOH: ["ministry of health", "moh jordan", "وزارة الصحة"],
  KHCC: ["king hussein cancer center", "king hussein cancer centre", "مركز الحسين للسرطان"],
  DRMS: ["royal medical services", "rms", "jordan armed forces medical services", "الخدمات الطبية الملكية"],
  JUH: ["jordan university hospital", "ju hospital", "مستشفى الجامعة الأردنية"],
  KAUH: ["king abdullah university hospital", "kauh hospital", "king abdullah i university hospital", "مستشفى الملك عبدالله المؤسس"],
};
const tenderAuthority = oneOf(
  "authority",
  Object.fromEntries(AUTHORITIES.map((a) => [a.code, [a.name, ...AUTHORITY_WORDS[a.code]]])) as Record<AuthorityCode, string[]>,
  "reject",
);

const bidResult = oneOf(
  "result",
  {
    won: ["awarded", "winner", "winning", "successful", "accepted", "فائز", "ترسية"],
    lost: ["not awarded", "unsuccessful", "loser", "خاسر"],
    disqualified: ["rejected", "technically rejected", "failed", "excluded", "non compliant", "مستبعد"],
    withdrawn: ["withdrew", "withdraw", "سحب"],
    unknown: ["n a", "not stated", "not known", "غير معروف"],
  },
  "reject",
);

/** Prices are compared only within one currency: no exchange rate is stored, so none is guessed. */
const bidCurrency = oneOf("currency", { JOD: ["jd", "dinar", "jordanian dinar", "دينار"], USD: ["us dollar", "dollar"], EUR: ["euro"] }, "reject");

/** Own stock is valued; consignment / third-party stock is kept but excluded from values. */
const ownership: Parser = (raw) => {
  const s = raw.trim().toLowerCase();
  if (["own", "owned", "yes", "y", "true", "1", "نعم"].includes(s)) return { ok: true, value: true };
  if (["consignment", "third party", "third-party", "not owned", "no", "n", "false", "0", "لا"].includes(s)) return { ok: true, value: false };
  const asBool = bool(raw);
  return asBool.ok ? asBool : { ok: false, reason: `expected owned / consignment, got "${raw}"` };
};

const tenderLine = oneOf(
  "tender product line",
  {
    equipment: ["equipments", "devices", "device", "أجهزة"],
    consumables: ["consumable", "reagents", "مستهلكات"],
    mixed: ["equipment and consumables", "equipment & consumables", "both", "مختلط"],
  },
  "reject",
);

const tenderStatus = oneOf(
  "tender status",
  {
    pipeline: ["opportunity", "identified", "expected"],
    open: ["announced", "tender announced"],
    preparing: ["bid preparation", "in preparation", "preparation"],
    submitted: ["bid submitted"],
    technical_review: ["technical evaluation", "technical"],
    financial_review: ["financial evaluation", "financial"],
    won: ["awarded", "award won"],
    lost: ["not awarded"],
    cancelled: ["canceled", "dropped"],
    contracted: ["contract", "contract signed", "po", "purchase order"],
    delivered: ["supplied"],
    collected: ["paid", "payment collected"],
  },
  "reject",
);

/** A coded close reason. The code itself (price, technical...) is always accepted; these are the words people also write. */
const closeReasonCode = oneOf(
  "close reason code",
  {
    price: ["higher price", "price too high", "too expensive", "السعر"],
    technical: ["technical specification", "specification", "not compliant", "technically rejected"],
    documents: ["documents", "registration", "late documents", "missing documents"],
    guarantee: ["bid bond", "guarantee problem"],
    authority_cancelled: ["authority cancelled", "withdrawn by authority", "cancelled by authority", "tender cancelled"],
    no_budget: ["no budget", "budget"],
    not_bidding: ["not bidding", "we did not bid", "dropped"],
    other: ["others"],
  },
  "reject",
);

/** A lost or cancelled tender in a file that gives only a free-text reason is coded "other" with that text as the note. */
const codeFor = (v: Record<string, Value | undefined>) => asText(v.closeReasonCode) ?? (asText(v.closeReason) ? "other" : null);

const asNumber = (v: Value | undefined) => (v == null ? null : Number(v));
const asText = (v: Value | undefined) => (v == null ? null : String(v));

export const SPECS: Record<ImportKind, FileSpec> = {
  products: {
    kind: "products",
    title: "Product and supplier list (E01)",
    key: (v) => k(v.code),
    fields: [
      f("code", ["product code", "item code", "code", "sku", "item no", "product id", "رقم الصنف"], true, code(80)),
      f("name", ["product name", "item name", "name", "description", "اسم الصنف"], true, text(300)),
      f("line", ["category", "product line", "line", "product category", "type", "الفئة"], true, productLine),
      f("therapeuticArea", ["therapeutic area", "clinical area", "therapy area", "specialty", "speciality", "المجال العلاجي"], false, text(100)),
      f("manufacturer", ["manufacturer", "maker", "brand"], false, text(200)),
      f("supplierCode", ["supplier code", "supplier id", "vendor code"], false, code(80)),
      f("supplierName", ["supplier name", "supplier", "vendor", "vendor name"], false, text(200)),
      f("unit", ["unit", "counting unit", "uom", "unit of measure"], false, text(30)),
      f("packConversion", ["pack conversion", "pack size", "units per pack", "conversion"], false, positiveDecimal),
      f("tracksExpiry", ["expiry tracked", "tracks expiry", "expiry tracking", "has expiry"], false, bool, false),
      f("active", ["active", "is active", "status"], false, bool, true),
    ],
  },

  customers: {
    kind: "customers",
    title: "Customer list (E02)",
    key: (v) => k(v.code),
    fields: [
      f("code", ["customer code", "customer id", "code", "customer no", "رقم العميل"], true, code(80)),
      f("name", ["customer name", "name", "اسم العميل"], true, text(300)),
      f("city", ["city", "town", "المدينة"], false, text(100)),
      f("customerType", ["customer type", "type", "category", "customer category"], false, text(100)),
      f("segment", ["segment", "customer segment", "sector"], false, segment),
      f("paymentTermsDays", ["payment terms", "payment terms days", "terms", "credit days"], false, days),
      f("creditLimit", ["credit limit", "limit"], false, nonNegativeMoney),
      accountOwner,
      f("active", ["active", "is active", "status"], false, bool, true),
    ],
  },

  sales: {
    kind: "sales",
    title: "Sales and returns (E03)",
    key: (v) => k(v.invoiceNo, v.lineNo),
    notFuture: ["invoiceDate"],
    fillDown: ["invoiceNo", "invoiceDate", "dueDate", "docType", "customerCode", "accountOwner"],
    autoNumber: { field: "lineNo", within: "invoiceNo" },
    fields: [
      f("invoiceNo", ["invoice no", "invoice number", "invoice id", "invoice", "inv no", "document no", "doc no", "رقم الفاتورة"], true, code(80)),
      f("lineNo", ["line no", "line id", "line number", "line", "row id", "رقم السطر", "السطر"], true, code(40)),
      f("invoiceDate", ["invoice date", "date", "doc date", "document date", "تاريخ الفاتورة"], true, date),
      // Optional, but it is what lets a customer's payment lateness be measured for invoices that are paid before
      // the first unpaid-invoice snapshot (E05 carries the due date only while an invoice is unpaid).
      f("dueDate", ["due date", "contractual due date", "due", "maturity date", "تاريخ الاستحقاق"], false, date),
      f("docType", ["doc type", "document type", "type", "transaction type"], false, docType),
      customerCode,
      productCode(true),
      f("quantity", ["quantity", "qty", "signed quantity", "signed qty", "الكمية"], true, quantity),
      f("netSales", ["net sales", "net amount", "net sales jod", "net value", "sales", "amount", "المبيعات", "صافي المبيعات", "صافي القيمة", "القيمة الصافية"], true, money),
      f("productCost", ["product cost", "cost", "cost jod", "total cost", "التكلفة"], false, money),
      f("projectRef", ["project", "project ref", "project no", "order ref", "order no", "project order"], false, code(80)),
      accountOwner,
    ],
    // No document type column: a negative quantity is a return, anything else an invoice line.
    derive: (v) => {
      if (v.docType == null) v.docType = Number(v.quantity) < 0 ? "return" : "invoice";
    },
    check: (v) => {
      if (v.dueDate != null && String(v.dueDate) < String(v.invoiceDate)) return "due date is before the invoice date";
      if (v.docType === "return" && Number(v.quantity) > 0) return "a return must have a negative quantity";
      if (v.docType === "return" && Number(v.netSales) > 0) return "a return must have negative net sales";
      return null;
    },
  },

  // One line per invoice, with no products on it: the "sales invoices" report most ERPs print. It gives sales by
  // customer and by month. Product, stock and reorder screens need the line-by-line sales file (E03) instead.
  invoice_totals: {
    kind: "invoice_totals",
    title: "Invoice totals (sales with no product lines)",
    key: (v) => k(v.invoiceNo),
    notFuture: ["invoiceDate"],
    // A file with lines, products or quantities is the line-by-line sales file, even when one of its headings is misspelt.
    notWith: ["line no", "line id", "line number", "line", "row id", "product code", "item code", "item", "product", "sku", "item no", "quantity", "qty", "رقم السطر", "السطر", "رقم الصنف", "الكمية"],
    fields: [
      {
        ...f("invoiceNo", ["invoice no", "invoice number", "invoice id", "invoice", "inv no", "document no", "doc no", "document number", "رقم الفاتورة", "رقم الوثيقة", "رقم المستند"], true, code(80)),
        // Alpha's "sales invoices" report can print both: then رقم الوثيقة is a document counter and رقم الفاتورة the number.
        weakAliases: ["document no", "doc no", "document number", "رقم الوثيقة", "رقم المستند"],
      },
      f("invoiceDate", ["invoice date", "date", "doc date", "document date", "تاريخ الفاتورة", "التاريخ", "تاريخ الوثيقة"], true, date),
      f("customerCode", ["customer code", "customer id", "customer no", "cust code", "رقم العميل", "كود العميل"], false, code(80)),
      f("customerName", ["customer name", "customer", "client name", "client", "اسم العميل", "العميل", "اسم الزبون"], false, text(300)),
      f("netSales", ["net before tax", "amount before tax", "value before tax", "net amount", "net sales", "net value", "taxable amount", "القيمة قبل الضريبة", "المبلغ قبل الضريبة", "الصافي قبل الضريبة"], true, money),
      f("tax", ["tax", "vat", "sales tax", "tax amount", "الضريبة", "ضريبة المبيعات", "قيمة الضريبة"], false, money),
      f("invoiceTotal", ["invoice total", "total", "total with tax", "gross amount", "net invoice", "صافي الفاتورة", "إجمالي الفاتورة", "الإجمالي", "المجموع"], false, money),
      f("docType", ["doc type", "document type", "type", "transaction type", "نوع الوثيقة", "نوع المستند", "نوع الفاتورة"], false, totalsDocType),
      f("dueDate", ["due date", "contractual due date", "due", "maturity date", "تاريخ الاستحقاق"], false, date),
      accountOwner,
    ],
    derive: (v) => {
      if (v.docType == null) v.docType = Number(v.netSales) < 0 ? "return" : "invoice";
      // A return is a reduction of sales however the report prints it: many print the amount without a minus sign.
      if (v.docType === "return") {
        for (const key of ["netSales", "tax", "invoiceTotal"]) if (v[key] != null && Number(v[key]) > 0) v[key] = `-${String(v[key])}`;
      }
    },
    check: (v) => {
      if (v.customerCode == null && v.customerName == null) return "the row has no customer code and no customer name";
      if (v.dueDate != null && String(v.dueDate) < String(v.invoiceDate)) return "due date is before the invoice date";
      return null;
    },
  },

  receipts: {
    kind: "receipts",
    title: "Customer receipts (E04)",
    key: (v) => k(v.receiptNo, v.allocationRowId),
    notFuture: ["receiptDate"],
    fillDown: ["receiptNo", "receiptDate", "customerCode"],
    fields: [
      f("receiptNo", ["receipt no", "receipt id", "receipt number", "receipt", "voucher no", "رقم السند"], true, code(80)),
      f("allocationRowId", ["allocation row id", "allocation id", "allocation row", "allocation no", "alloc id", "row id", "رقم التخصيص", "رقم الحركة"], true, code(80)),
      f("receiptDate", ["receipt date", "date", "voucher date", "تاريخ السند"], true, date),
      customerCode,
      f("invoiceNo", ["invoice no", "invoice id", "invoice number", "invoice", "allocated invoice"], false, code(80)),
      f("allocatedAmount", ["allocated amount", "allocated", "allocated jod", "amount", "amount jod", "المبلغ", "المبلغ المخصص"], true, money),
      f("receiptTotal", ["receipt total", "total received", "receipt amount", "total", "إجمالي السند", "مبلغ السند"], false, money),
    ],
    // Allocation rows must add up to the receipt total, otherwise cash is counted twice or lost.
    checkGroups: (rows) => {
      const byReceipt = new Map<string, RowRef[]>();
      for (const r of rows) byReceipt.set(String(r.values.receiptNo), [...(byReceipt.get(String(r.values.receiptNo)) ?? []), r]);
      const out = new Map<number, string>();
      for (const [receiptNo, list] of byReceipt) {
        const totals = new Set(list.map((r) => r.values.receiptTotal).filter((t) => t != null).map(fils));
        if (totals.size === 0) continue;
        const allocated = list.reduce((s, r) => s + fils(r.values.allocatedAmount), 0);
        const [total] = totals;
        let reason: string | null = null;
        if (totals.size > 1) reason = `receipt ${receiptNo}: rows state different receipt totals`;
        else if (total !== allocated)
          reason = `receipt ${receiptNo}: allocations in this file add to ${(allocated / 1000).toFixed(3)} but the receipt total is ${(total / 1000).toFixed(3)}`;
        if (reason) for (const r of list) out.set(r.row, reason);
      }
      return out;
    },
  },

  open_invoices: {
    kind: "open_invoices",
    title: "Unpaid invoices (E05)",
    snapshot: true,
    key: (v) => k(v.invoiceNo),
    notFuture: ["invoiceDate", "snapshotDate"],
    fields: [
      snapshotDate,
      f("invoiceNo", ["invoice no", "invoice id", "invoice number", "invoice", "رقم الفاتورة"], true, code(80)),
      customerCode,
      f("invoiceDate", ["invoice date", "date", "تاريخ الفاتورة"], true, date),
      f("dueDate", ["due date", "contractual due date", "due", "maturity date", "تاريخ الاستحقاق"], false, date),
      f("remainingAmount", ["remaining amount", "remaining", "outstanding", "outstanding amount", "balance", "remaining jod", "المتبقي", "الرصيد", "الرصيد المتبقي"], true, money),
      accountOwner,
    ],
    check: (v) => (v.dueDate != null && String(v.dueDate) < String(v.invoiceDate) ? "due date is before the invoice date" : null),
  },

  customer_balances: {
    kind: "customer_balances",
    title: "Customer balances (balance statement)",
    // What each customer owes on one date, one line per customer: Alpha's "كشف حساب اجمالي للعملاء". It has no
    // invoices, so it shows how much is owed, not how late.
    snapshot: true,
    key: (v) => k(v.accountType, v.customerCode ?? `name:${String(v.customerName ?? "").toLowerCase()}`),
    notFuture: ["snapshotDate"],
    // A file with invoice numbers is the unpaid invoices list, which says more.
    notWith: ["invoice no", "invoice number", "invoice id", "invoice", "رقم الفاتورة"],
    fields: [
      snapshotDate,
      f("customerCode", ["customer code", "customer id", "customer no", "cust code", "account no", "account number", "رقم العميل", "رقم الحساب", "الحساب"], false, code(80)),
      f("customerName", ["customer name", "customer", "client name", "client", "account name", "اسم العميل", "العميل", "اسم الحساب"], false, text(300)),
      f("openingBalance", ["opening balance", "balance brought forward", "رصيد البداية", "الرصيد الافتتاحي"], false, money),
      f("periodDebit", ["period debit", "debit movement", "حركة مدينة"], false, money),
      f("periodCredit", ["period credit", "credit movement", "حركة دائنة"], false, money),
      f("closingDebit", ["closing debit", "debit balance", "رصيد مدين"], false, money),
      f("closingCredit", ["closing credit", "credit balance", "رصيد دائن"], false, money),
      f("balance", ["balance", "closing balance", "ending balance", "balance due", "amount due", "الرصيد", "رصيد نهاية الفترة", "الرصيد النهائي"], true, money),
      // A statement over every account also lists suppliers (Alpha accounts starting with 2): kept apart, never a customer.
      // The first day the debit / credit movement covers: Alpha prints it as "من تاريخ" (often 1 January, a year to date).
      f("periodFrom", ["period from", "from date", "period start", "من تاريخ"], false, date),
      f("accountType", ["account type", "نوع الحساب"], false, oneOf("account type", { customer: ["customers", "client", "عميل"], supplier: ["suppliers", "vendor", "payable", "مورد"] }, "reject"), "customer"),
    ],
    check: (v) =>
      v.customerCode == null && v.customerName == null
        ? "the row has no customer code and no customer name"
        : v.periodFrom != null && v.snapshotDate != null && String(v.periodFrom) > String(v.snapshotDate)
          ? "the period start is after the statement date"
          : null,
  },

  stock_snapshot: {
    kind: "stock_snapshot",
    title: "Stock by batch (E06)",
    snapshot: true,
    key: (v) => k(v.productCode, v.warehouse, v.batch),
    notFuture: ["snapshotDate"],
    fields: [
      snapshotDate,
      productCode(true),
      f("warehouse", ["warehouse", "store", "location", "المستودع"], true, code(80)),
      f("batch", ["batch", "batch no", "lot", "lot no", "رقم الدفعة"], false, code(80), ""),
      f("quantity", ["quantity", "qty", "on hand", "quantity on hand", "الكمية"], true, quantity),
      f("unitCost", ["unit cost", "cost", "cost per unit", "تكلفة الوحدة"], false, nonNegativeMoney),
      f("expiryDate", ["expiry date", "expiry", "exp date", "expiration date", "تاريخ الانتهاء"], false, date),
      f("owned", ["owned", "ownership", "owned by sadaf", "owner"], false, ownership, true),
    ],
  },

  stock_transactions: {
    kind: "stock_transactions",
    title: "Stock transactions (E07)",
    key: (v) => k(v.transactionId),
    notFuture: ["txDate"],
    fields: [
      f("transactionId", ["transaction id", "transaction no", "tx id", "movement id", "txn id", "trans id"], true, code(80)),
      f("txDate", ["transaction date", "tx date", "date", "movement date", "التاريخ"], true, date),
      productCode(true),
      f("batch", ["batch", "batch no", "lot", "lot no"], false, code(80), ""),
      f("warehouse", ["warehouse", "store", "location"], true, code(80)),
      f("txType", ["transaction type", "tx type", "movement type", "type"], true, stockTxType),
      f("quantity", ["quantity", "qty", "signed quantity", "signed qty"], true, quantity),
    ],
  },

  installed_units: {
    kind: "installed_units",
    title: "Installed equipment (E11 or manual)",
    key: (v) => k(v.code),
    fields: [
      f("code", ["unit code", "unit id", "serial", "serial no", "asset code", "equipment code", "code"], true, code(80)),
      customerCode,
      productCode(false),
      f("name", ["unit name", "equipment", "equipment name", "name", "description"], true, text(300)),
      f("installedOn", ["installed on", "install date", "installation date", "installed"], false, date),
      f("warrantyEnd", ["warranty end", "warranty expiry", "warranty end date", "warranty"], false, date),
      f("service", ["service", "service status", "agreement status", "contract status"], false, serviceStatus),
      f("expectedMonthlyConsumables", ["expected monthly consumables", "monthly consumables", "expected consumables"], false, nonNegativeMoney),
      f("contractStart", ["contract start", "contract start date", "service contract start", "contract begins"], false, date),
      f("contractEnd", ["contract end", "contract end date", "service contract end", "contract expiry", "contract expires"], false, date),
      f("contactName", ["contact", "contact name", "contact person", "customer contact"], false, text(200)),
      f("contactPhone", ["contact phone", "contact mobile", "contact telephone", "phone", "mobile"], false, text(60)),
      f("contactEmail", ["contact email", "contact e-mail", "email", "e-mail"], false, text(255)),
    ],
    check: (v) =>
      v.installedOn != null && v.warrantyEnd != null && String(v.warrantyEnd) < String(v.installedOn)
        ? "warranty ends before the installation date"
        : v.contractStart != null && v.contractEnd != null && String(v.contractEnd) < String(v.contractStart)
          ? "the service contract ends before it starts"
          : null,
  },
  tenders: {
    kind: "tenders",
    title: "Tender list (tender department)",
    key: (v) => k(v.authority, v.tenderNo ?? `title:${String(v.title).toLowerCase()}`),
    fields: [
      f("authority", ["authority", "institution", "hospital", "buyer", "جهة العطاء"], true, tenderAuthority),
      f("tenderNo", ["tender no", "tender number", "tender ref", "tender reference", "rfp no", "رقم العطاء"], false, code(80)),
      f("title", ["title", "tender title", "tender name", "description", "tender description", "اسم العطاء"], true, text(300)),
      f("productLine", ["product line", "tender line", "type of supply", "equipment or consumables"], true, tenderLine),
      f("status", ["status", "stage", "tender status", "tender stage", "الحالة"], false, tenderStatus),
      f("estimatedValue", ["estimated value", "estimate", "tender value", "القيمة التقديرية"], false, nonNegativeMoney),
      f("deadline", ["deadline", "submission deadline", "closing date", "due date", "آخر موعد"], false, date),
      f("bidValue", ["bid value", "our bid", "offer value", "bid amount"], false, nonNegativeMoney),
      f("awardAmount", ["award amount", "awarded amount", "award value"], false, nonNegativeMoney),
      f("closeReasonCode", ["close reason code", "reason code", "reason category", "loss category"], false, closeReasonCode),
      f("closeReason", ["close reason", "reason lost", "reason cancelled", "loss reason", "reason", "reason note"], false, text(1000)),
      f("winnerName", ["winner", "winning company", "winning bidder", "awarded to"], false, text(200)),
      f("winningPrice", ["winning price", "winning bid", "winner price", "award price"], false, nonNegativeMoney),
      f("expectedAwardDate", ["expected award date", "award expected", "expected award", "decision expected"], false, date),
      f("submittedOn", ["submitted on", "date submitted", "submission date", "bid submitted on"], false, date),
      f("bidOpeningDate", ["bid opening date", "opening date", "bids opened on", "tender opening date"], false, date),
      f("paymentTermsDays", ["payment terms", "payment terms days", "payment days", "credit days"], false, wholeNumber(365)),
      f("contractNo", ["contract no", "contract number", "po no", "po number", "contract or po number"], false, code(80)),
      f("contractValue", ["contract value", "po value"], false, nonNegativeMoney),
      f("deliveredOn", ["delivered on", "delivery date", "date delivered"], false, date),
      f("notes", ["notes", "note", "remarks", "ملاحظات"], false, text(2000)),
    ],
    // A tender loaded at a stage must carry what that stage needs, the same rule as moving it there in the Tenders section.
    check: (v) => {
      const fields: TenderFields = {
        tenderNo: asText(v.tenderNo),
        estimatedValue: asNumber(v.estimatedValue),
        deadline: asText(v.deadline),
        bidValue: asNumber(v.bidValue),
        awardAmount: asNumber(v.awardAmount),
        closeReason: asText(v.closeReason),
        closeReasonCode: codeFor(v),
        winnerName: asText(v.winnerName),
        winningPrice: asNumber(v.winningPrice),
        expectedAwardDate: asText(v.expectedAwardDate),
        submittedOn: asText(v.submittedOn),
        bidOpeningDate: asText(v.bidOpeningDate),
        paymentTermsDays: asNumber(v.paymentTermsDays),
        contractNo: asText(v.contractNo),
        contractValue: asNumber(v.contractValue),
        deliveredOn: asText(v.deliveredOn),
      };
      const status = (asText(v.status) ?? "pipeline") as TenderStatus;
      const missing = missingFor(status, fields);
      if (missing.length > 0) return `a tender at this stage also needs: ${missing.join(", ")}`;
      return closeReasonProblem(status, fields.closeReasonCode);
    },
  },

  sales_people: {
    kind: "sales_people",
    title: "Sales force and targets (manual)",
    key: (v) => k(String(v.name).toLowerCase()),
    fields: [
      f("name", ["name", "sales person", "salesperson", "sales rep", "full name", "employee", "الاسم"], true, text(NAME_MAX)),
      f("email", ["email", "e-mail", "mail", "البريد"], false, text(EMAIL_MAX)),
      f("suppliers", ["suppliers", "supplier companies", "supplier", "represents", "الموردون"], false, semicolonList(SUPPLIERS_MAX, SUPPLIER_NAME_MAX)),
      f("monthlySalesTarget", ["monthly sales target", "sales target", "monthly target", "target", "الهدف الشهري"], false, nonNegativeMoney),
      f("newAccountsTarget", ["new accounts target", "new accounts", "new accounts per month"], false, wholeNumber(NEW_ACCOUNTS_MAX)),
      f("visitsPerWeek", ["visits per week", "weekly visits", "visits"], false, wholeNumber(VISITS_MAX)),
      f("active", ["active", "is active", "نشط"], false, bool),
    ],
    check: (v) => (v.email != null && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(String(v.email)) ? "not a valid email address" : null),
  },
  tender_results: {
    kind: "tender_results",
    title: "Tender results (award notices and our bids)",
    // One row per bidder per item. The same tender, item and bidder twice is a mistake; a re-import updates by this key.
    key: (v) => k(v.authority, v.tenderNo, String(v.lineRef).toLowerCase(), String(v.bidder).toLowerCase()),
    notFuture: ["awardDate"],
    fields: [
      f("authority", ["authority", "institution", "entity", "buyer", "hospital", "الجهة"], true, tenderAuthority),
      f("tenderNo", ["tender no", "tender number", "tender ref", "rfq no", "rfp no", "tender", "رقم العطاء"], true, code(80)),
      f("tenderTitle", ["tender title", "title", "tender name", "subject", "اسم العطاء"], false, text(300)),
      f("awardDate", ["award date", "date", "decision date", "closing date", "tender date", "تاريخ الإحالة"], true, date),
      f("itemCode", ["item code", "product code", "our code", "sku", "رقم الصنف"], false, code(80)),
      f("itemName", ["item", "item name", "item description", "description", "product name", "product description", "اسم الصنف"], true, text(300)),
      f("therapeuticArea", ["therapeutic area", "area", "clinical area", "specialty", "class", "المجال العلاجي"], false, text(100)),
      f("quantity", ["quantity", "qty", "required quantity", "tender quantity", "الكمية"], false, positiveDecimal),
      f("unit", ["unit", "uom", "unit of measure"], false, text(30)),
      f("bidder", ["bidder", "supplier", "company", "vendor", "bidder name", "المورد"], true, text(200)),
      f("ourBid", ["our bid", "ours", "is ours", "our offer", "sadaf", "عرضنا"], false, bool, false),
      f("unitPrice", ["unit price", "price", "bid price", "offered price", "price per unit", "سعر الوحدة"], false, positiveDecimal),
      f("lineTotal", ["line total", "total price", "total", "total bid", "إجمالي السعر"], false, positiveDecimal),
      f("currency", ["currency", "cur", "العملة"], false, bidCurrency, "JOD"),
      f("result", ["result", "outcome", "award result", "status", "النتيجة"], false, bidResult, "unknown"),
      f("technicalPass", ["technical pass", "technically accepted", "technical result", "technical"], false, bool),
      f("awardedQuantity", ["awarded quantity", "awarded qty", "quantity awarded"], false, positiveDecimal),
      f("brand", ["brand", "make", "origin", "manufacturer", "country of origin"], false, text(200)),
    ],
    derive: (v) => {
      v.lineRef = v.itemCode != null ? String(v.itemCode) : itemKeyOf(null, String(v.itemName)).slice(2);
      // Many notices print only the line total; the unit price is worked out, never guessed when the quantity is missing.
      if (v.unitPrice == null && v.lineTotal != null && v.quantity != null) v.unitPrice = (Number(v.lineTotal) / Number(v.quantity)).toFixed(3);
    },
    check: (v) => (v.result === "won" && v.technicalPass === false ? "a bid that failed the technical review cannot be the winner" : null),
  },
};

