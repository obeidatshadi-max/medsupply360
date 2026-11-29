CREATE TABLE "stock_policies" (
	"company_id" uuid PRIMARY KEY NOT NULL,
	"delivery_days" integer NOT NULL,
	"target_cover_days" integer NOT NULL,
	"updated_by" varchar(80),
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "stock_policies" ADD CONSTRAINT "stock_policies_company_id_companies_id_fk" FOREIGN KEY ("company_id") REFERENCES "public"."companies"("id") ON DELETE no action ON UPDATE no action;