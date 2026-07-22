-- CreateEnum
CREATE TYPE "StockAdjustmentType" AS ENUM ('ADD', 'REMOVE', 'SET');

-- CreateTable
CREATE TABLE "stock_adjustments" (
    "id" UUID NOT NULL,
    "tenant_id" UUID NOT NULL,
    "inventory_item_id" UUID NOT NULL,
    "adjustment_type" "StockAdjustmentType" NOT NULL,
    "previous_stock" DECIMAL(12,3) NOT NULL,
    "new_stock" DECIMAL(12,3) NOT NULL,
    "quantity_delta" DECIMAL(12,3) NOT NULL,
    "reason" TEXT NOT NULL,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "stock_adjustments_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "stock_adjustments_tenant_id_id_idx" ON "stock_adjustments"("tenant_id", "id");

-- CreateIndex
CREATE INDEX "stock_adjustments_tenant_id_inventory_item_id_idx" ON "stock_adjustments"("tenant_id", "inventory_item_id");

-- AddForeignKey
ALTER TABLE "stock_adjustments" ADD CONSTRAINT "stock_adjustments_tenant_id_fkey" FOREIGN KEY ("tenant_id") REFERENCES "tenants"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "stock_adjustments" ADD CONSTRAINT "stock_adjustments_inventory_item_id_fkey" FOREIGN KEY ("inventory_item_id") REFERENCES "inventory"("id") ON DELETE CASCADE ON UPDATE CASCADE;
