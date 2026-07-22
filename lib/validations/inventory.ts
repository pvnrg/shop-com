import { z } from "zod";

export const createInventoryItemSchema = z.object({
  sku: z.string().trim().min(1, "SKU is required").max(64),
  itemName: z.string().trim().min(1, "Item name is required").max(200),
  hsnSacCode: z.string().trim().min(1, "HSN/SAC code is required").max(20),
  unit: z.string().trim().min(1).max(20).default("PCS"),
  gstRate: z.coerce.number().min(0, "GST rate can't be negative").max(100, "GST rate can't exceed 100%"),
  purchasePrice: z.coerce.number().min(0, "Purchase price can't be negative"),
  sellingPrice: z.coerce.number().min(0, "Selling price can't be negative"),
  currentStock: z.coerce.number().min(0, "Initial stock can't be negative").default(0),
  reorderLevel: z.coerce.number().min(0, "Reorder level can't be negative").default(0),
  // Explicit tri-state, not z.coerce.boolean(): the create-item form's
  // Switch submits the literal string "true"/"false" via a hidden input
  // (see ItemFormModal.tsx — a native checkbox can't do this, since an
  // unchecked one is simply absent from FormData), while a bulk-import row
  // or any other caller may omit the field entirely to mean "use the
  // tenant's businessType default" — see createInventoryItem in
  // dashboard/inventory/actions.ts for that fallback.
  isStockTracked: z.preprocess(
    (v) => (v === "" || v === undefined || v === null ? undefined : v === "true" || v === true),
    z.boolean().optional()
  ),
});

export type CreateInventoryItemInput = z.infer<typeof createInventoryItemSchema>;

export const stockAdjustmentTypes = ["ADD", "REMOVE", "SET"] as const;

export const adjustStockSchema = z.object({
  inventoryItemId: z.string().uuid(),
  adjustmentType: z.enum(stockAdjustmentTypes),
  quantity: z.coerce.number().positive("Quantity must be greater than 0"),
  reason: z.string().trim().min(1, "A reason is required").max(200),
  // Only meaningful for an ADD — tags the movement as stock received from
  // a supplier at a given cost, rather than an ad-hoc correction. Both
  // null for every other adjustment.
  supplierId: z.preprocess((v) => (v === "" ? undefined : v), z.string().uuid().optional().nullable()),
  unitCost: z.preprocess(
    (v) => (v === "" || v === undefined || v === null ? undefined : v),
    z.coerce.number().min(0, "Unit cost can't be negative").optional().nullable()
  ),
});

export type AdjustStockInput = z.infer<typeof adjustStockSchema>;
