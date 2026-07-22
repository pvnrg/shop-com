-- Fixes a real bug found while verifying the RLS migration: once a
-- pooled connection has had app.tenant_id set at least once (even scoped
-- LOCAL to a transaction that has since ended), current_setting(...,
-- true) on that same connection can return '' (empty string) rather than
-- NULL for a later query where it was never re-set — a Postgres quirk for
-- custom placeholder GUCs, not something specific to this app. Casting
-- ''::uuid directly THROWS (invalid input syntax), which broke the
-- intended fail-closed behavior: instead of "no rows," a query on a reused
-- connection could hard-error. NULLIF(...,'') converts the empty string to
-- NULL first, so the cast always succeeds and an unset/reset tenant
-- context still correctly fails closed (tenant_id = NULL is never true)
-- instead of throwing.

DROP POLICY tenant_isolation ON "inventory";
CREATE POLICY tenant_isolation ON "inventory"
  USING (tenant_id = NULLIF(current_setting('app.tenant_id', true), '')::uuid);

DROP POLICY tenant_isolation ON "stock_adjustments";
CREATE POLICY tenant_isolation ON "stock_adjustments"
  USING (tenant_id = NULLIF(current_setting('app.tenant_id', true), '')::uuid);

DROP POLICY tenant_isolation ON "suppliers";
CREATE POLICY tenant_isolation ON "suppliers"
  USING (tenant_id = NULLIF(current_setting('app.tenant_id', true), '')::uuid);

DROP POLICY tenant_isolation ON "customers";
CREATE POLICY tenant_isolation ON "customers"
  USING (tenant_id = NULLIF(current_setting('app.tenant_id', true), '')::uuid);

DROP POLICY tenant_isolation ON "invoice_counters";
CREATE POLICY tenant_isolation ON "invoice_counters"
  USING (tenant_id = NULLIF(current_setting('app.tenant_id', true), '')::uuid);

DROP POLICY tenant_isolation ON "invoices";
CREATE POLICY tenant_isolation ON "invoices"
  USING (tenant_id = NULLIF(current_setting('app.tenant_id', true), '')::uuid);

DROP POLICY tenant_isolation ON "invoice_items";
CREATE POLICY tenant_isolation ON "invoice_items"
  USING (tenant_id = NULLIF(current_setting('app.tenant_id', true), '')::uuid);

DROP POLICY tenant_isolation ON "invoice_payments";
CREATE POLICY tenant_isolation ON "invoice_payments"
  USING (tenant_id = NULLIF(current_setting('app.tenant_id', true), '')::uuid);

DROP POLICY tenant_isolation ON "audit_logs";
CREATE POLICY tenant_isolation ON "audit_logs"
  USING (tenant_id = NULLIF(current_setting('app.tenant_id', true), '')::uuid);

DROP POLICY tenant_isolation ON "login_attempts";
CREATE POLICY tenant_isolation ON "login_attempts"
  USING (tenant_id = NULLIF(current_setting('app.tenant_id', true), '')::uuid);