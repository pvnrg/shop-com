-- AlterEnum
ALTER TYPE "AuditAction" ADD VALUE 'INVOICE_LINK_SENT';

-- AlterTable
ALTER TABLE "invoices" ADD COLUMN "public_token" UUID NOT NULL DEFAULT gen_random_uuid();

-- CreateIndex
CREATE UNIQUE INDEX "invoices_public_token_key" ON "invoices"("public_token");
