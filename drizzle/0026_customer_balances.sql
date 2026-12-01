ALTER TYPE "public"."import_kind" ADD VALUE 'customer_balances';--> statement-breakpoint
CREATE TABLE "customer_balance_snapshots" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"company_id" uuid NOT NULL,
	"snapshot_date" date NOT NULL,
	"customer_id" uuid NOT NULL,
	"balance" numeric(14, 3) NOT NULL,
	"opening_balance" numeric(14, 3),
	"period_debit" numeric(14, 3),
	"period_credit" numeric(14, 3),
	"import_batch_id" uuid
);
--> statement-breakpoint
ALTER TABLE "customer_balance_snapshots" ADD CONSTRAINT "customer_balance_snapshots_company_id_companies_id_fk" FOREIGN KEY ("company_id") REFERENCES "public"."companies"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "customer_balance_snapshots" ADD CONSTRAINT "customer_balance_snapshots_company_id_customer_id_customers_company_id_id_fk" FOREIGN KEY ("company_id","customer_id") REFERENCES "public"."customers"("company_id","id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "customer_balance_snapshots" ADD CONSTRAINT "customer_balance_snapshots_company_id_import_batch_id_import_batches_company_id_id_fk" FOREIGN KEY ("company_id","import_batch_id") REFERENCES "public"."import_batches"("company_id","id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "customer_balance_snapshots_uniq" ON "customer_balance_snapshots" USING btree ("company_id","snapshot_date","customer_id");