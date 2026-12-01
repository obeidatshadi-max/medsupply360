-- One-off data fix (Netlify only, no Drizzle file): remove one customer record created by mistake.
-- The first upload of Business Psychology Center's customer balance statement (2026-12-01, before #124) saved
-- supplier account 21210000002 as a customer. After #124 it is kept as a supplier balance instead, so the customer
-- record is left over with nothing attached to it.
-- Deletes only that one record, and only while nothing points at it (every table with a foreign key to customers is
-- checked), so it never fails a deploy and is a no-op on databases where the record does not exist.
DELETE FROM customers c
USING companies co
WHERE co.id = c.company_id
  AND co.slug = 'business-psychology-center-mw9o'
  AND c.code = '21210000002'
  AND NOT EXISTS (SELECT 1 FROM customer_balance_snapshots s WHERE s.customer_id = c.id)
  AND NOT EXISTS (SELECT 1 FROM invoices i WHERE i.customer_id = c.id)
  AND NOT EXISTS (SELECT 1 FROM receipts r WHERE r.customer_id = c.id)
  AND NOT EXISTS (SELECT 1 FROM installed_units u WHERE u.customer_id = c.id);
