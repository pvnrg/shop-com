-- CreateEnum
CREATE TYPE "BusinessType" AS ENUM ('PRODUCT', 'SERVICE');

-- AlterTable
ALTER TABLE "tenants" ADD COLUMN "business_type" "BusinessType" NOT NULL DEFAULT 'PRODUCT';

-- AlterTable
ALTER TABLE "inventory" ADD COLUMN "is_stock_tracked" BOOLEAN NOT NULL DEFAULT true;
