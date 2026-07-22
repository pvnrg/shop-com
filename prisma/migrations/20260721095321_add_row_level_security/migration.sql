-- Row-Level Security: database-level enforcement of tenant isolation,
-- backstopping the application-layer `tenant_id` filters used throughout
-- the codebase (see the header comment in prisma/schema.prisma). A missing
-- filter in a future query becomes a Postgres-rejected/empty result
-- instead of a cross-tenant data leak.
--
-- Scope: every tenant-scoped OPERATIONAL table gets a policy. `tenants`,
-- `users`, and `sessions` are deliberately excluded:
--   - `tenants` has no tenant_id column — it IS the tenant.
--   - `users` and `sessions` are resolved during auth bootstrap (session
--     cookie -> session row -> user -> tenant), before this request's
--     tenant context is necessarily known yet. They're already protected
--     by explicit application-layer checks instead (see lib/auth.ts
--     requireSession()'s tenantId cross-check, and the Session model's
--     comment on why that check exists).
--
-- Enforcement mechanism: the app sets a Postgres session variable,
-- `app.tenant_id`, via `set_config('app.tenant_id', $1, true)` (the
-- `true` = local to the current transaction) at the start of every
-- transaction that touches one of these tables — see lib/tenant-db.ts's
-- withTenantScope(). Each policy checks that variable against the row's
-- tenant_id. If the variable was never set (a code path that forgot to
-- use withTenantScope), current_setting(..., true) returns NULL, the
-- comparison is never true, and the query returns zero rows rather than
-- someone else's — RLS fails closed.
--
-- FORCE (not just ENABLE) ROW LEVEL SECURITY matters here specifically
-- because the app connects as the same role that owns these tables
-- (having created them via these migrations), and table owners bypass
-- RLS by default unless FORCE is also set.

ALTER TABLE "inventory" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "inventory" FORCE ROW LEVEL SECURITY;
CREATE POLICY tenant_isolation ON "inventory"
  USING (tenant_id = current_setting('app.tenant_id', true)::uuid);

ALTER TABLE "stock_adjustments" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "stock_adjustments" FORCE ROW LEVEL SECURITY;
CREATE POLICY tenant_isolation ON "stock_adjustments"
  USING (tenant_id = current_setting('app.tenant_id', true)::uuid);

ALTER TABLE "suppliers" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "suppliers" FORCE ROW LEVEL SECURITY;
CREATE POLICY tenant_isolation ON "suppliers"
  USING (tenant_id = current_setting('app.tenant_id', true)::uuid);

ALTER TABLE "customers" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "customers" FORCE ROW LEVEL SECURITY;
CREATE POLICY tenant_isolation ON "customers"
  USING (tenant_id = current_setting('app.tenant_id', true)::uuid);

ALTER TABLE "invoice_counters" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "invoice_counters" FORCE ROW LEVEL SECURITY;
CREATE POLICY tenant_isolation ON "invoice_counters"
  USING (tenant_id = current_setting('app.tenant_id', true)::uuid);

ALTER TABLE "invoices" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "invoices" FORCE ROW LEVEL SECURITY;
CREATE POLICY tenant_isolation ON "invoices"
  USING (tenant_id = current_setting('app.tenant_id', true)::uuid);

ALTER TABLE "invoice_items" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "invoice_items" FORCE ROW LEVEL SECURITY;
CREATE POLICY tenant_isolation ON "invoice_items"
  USING (tenant_id = current_setting('app.tenant_id', true)::uuid);

ALTER TABLE "invoice_payments" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "invoice_payments" FORCE ROW LEVEL SECURITY;
CREATE POLICY tenant_isolation ON "invoice_payments"
  USING (tenant_id = current_setting('app.tenant_id', true)::uuid);

ALTER TABLE "audit_logs" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "audit_logs" FORCE ROW LEVEL SECURITY;
CREATE POLICY tenant_isolation ON "audit_logs"
  USING (tenant_id = current_setting('app.tenant_id', true)::uuid);

ALTER TABLE "login_attempts" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "login_attempts" FORCE ROW LEVEL SECURITY;
CREATE POLICY tenant_isolation ON "login_attempts"
  USING (tenant_id = current_setting('app.tenant_id', true)::uuid);
