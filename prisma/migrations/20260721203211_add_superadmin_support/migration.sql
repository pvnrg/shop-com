-- AlterEnum
ALTER TYPE "AuditAction" ADD VALUE 'TENANT_ACTIVATED';
ALTER TYPE "AuditAction" ADD VALUE 'TENANT_DEACTIVATED';

-- AlterTable: superadmin login attempts have no tenant to belong to.
ALTER TABLE "login_attempts" ALTER COLUMN "tenant_id" DROP NOT NULL;

-- A second, permissive RLS policy alongside the existing tenant_isolation
-- one. Postgres ORs multiple permissive policies together, so a row is
-- visible/writable if EITHER passes: the normal tenant match, or (new)
-- tenant_id IS NULL. This lets superadmin login-attempt tracking work
-- without ever setting app.tenant_id, while tenant-owned rows (tenant_id
-- NOT NULL) still only match the existing tenant_isolation policy exactly
-- as before.
CREATE POLICY superadmin_rows ON "login_attempts"
  USING (tenant_id IS NULL)
  WITH CHECK (tenant_id IS NULL);
