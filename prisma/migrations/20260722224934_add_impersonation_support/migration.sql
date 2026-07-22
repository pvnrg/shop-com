-- AlterEnum
ALTER TYPE "AuditAction" ADD VALUE 'TENANT_CREATED_BY_ADMIN';
ALTER TYPE "AuditAction" ADD VALUE 'SUPERADMIN_IMPERSONATION_STARTED';
ALTER TYPE "AuditAction" ADD VALUE 'SUPERADMIN_IMPERSONATION_ENDED';

-- AlterTable
ALTER TABLE "sessions" ADD COLUMN "impersonated_by_user_id" UUID;

-- AddForeignKey
ALTER TABLE "sessions" ADD CONSTRAINT "sessions_impersonated_by_user_id_fkey"
  FOREIGN KEY ("impersonated_by_user_id") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;
