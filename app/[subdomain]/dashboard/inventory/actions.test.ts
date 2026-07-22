import { afterAll, beforeEach, describe, expect, it } from "vitest";
import { prisma } from "@/lib/prisma";
import { withTenantScope } from "@/lib/tenant-db";
import {
  createTestInventoryItem,
  createTestSession,
  createTestTenant,
  createTestUser,
  loginAs,
  resetDb,
} from "@/lib/__tests__/db-helpers";
import { createInventoryItem, adjustStock, bulkImportInventoryItems } from "./actions";

beforeEach(async () => {
  await resetDb();
});

afterAll(async () => {
  await prisma.$disconnect();
});

async function setUpTenant(businessType: "PRODUCT" | "SERVICE" = "PRODUCT") {
  const tenant = await createTestTenant({ businessType });
  const user = await createTestUser(tenant.id, { role: "OWNER" });
  const session = await createTestSession(user.id, tenant.id);
  loginAs(session.id, tenant.subdomain);
  return { tenant, user };
}

function baseItemInput(overrides: Partial<Parameters<typeof createInventoryItem>[0]> = {}) {
  return {
    sku: `SKU-${Math.random().toString(36).slice(2)}`,
    itemName: "Test Item",
    hsnSacCode: "1234",
    unit: "PCS",
    gstRate: 18,
    purchasePrice: 50,
    sellingPrice: 100,
    currentStock: 10,
    reorderLevel: 0,
    ...overrides,
  } as Parameters<typeof createInventoryItem>[0];
}

describe("createInventoryItem", () => {
  it("defaults isStockTracked to true for a PRODUCT tenant when omitted", async () => {
    await setUpTenant("PRODUCT");
    const result = await createInventoryItem(baseItemInput());
    expect(result.success).toBe(true);
    if (!result.success) return;
    expect(result.item.isStockTracked).toBe(true);
  });

  it("defaults isStockTracked to false for a SERVICE tenant when omitted", async () => {
    await setUpTenant("SERVICE");
    const result = await createInventoryItem(baseItemInput());
    expect(result.success).toBe(true);
    if (!result.success) return;
    expect(result.item.isStockTracked).toBe(false);
  });

  it("honors an explicit isStockTracked override, proving the hybrid case for a SERVICE tenant", async () => {
    await setUpTenant("SERVICE");
    const result = await createInventoryItem(baseItemInput({ isStockTracked: true }));
    expect(result.success).toBe(true);
    if (!result.success) return;
    expect(result.item.isStockTracked).toBe(true);
  });

  it("honors an explicit isStockTracked override, proving the hybrid case for a PRODUCT tenant", async () => {
    await setUpTenant("PRODUCT");
    const result = await createInventoryItem(baseItemInput({ isStockTracked: false }));
    expect(result.success).toBe(true);
    if (!result.success) return;
    expect(result.item.isStockTracked).toBe(false);
  });
});

describe("adjustStock", () => {
  it("rejects adjusting a non-stock-tracked item, creating no StockAdjustment row", async () => {
    const { tenant } = await setUpTenant("SERVICE");
    const service = await createTestInventoryItem(tenant.id, { currentStock: 0, isStockTracked: false });

    const result = await adjustStock({
      inventoryItemId: service.id,
      adjustmentType: "ADD",
      quantity: 5,
      reason: "Stock received",
      supplierId: null,
      unitCost: null,
    });

    expect(result.success).toBe(false);
    if (result.success) return;
    expect(result.error).toContain("doesn't track stock");

    const adjustments = await withTenantScope(tenant.id, (tx) =>
      tx.stockAdjustment.findMany({ where: { inventoryItemId: service.id } })
    );
    expect(adjustments).toHaveLength(0);

    const unchanged = await withTenantScope(tenant.id, (tx) => tx.inventoryItem.findUniqueOrThrow({ where: { id: service.id } }));
    expect(Number(unchanged.currentStock)).toBe(0);
  });

  it("still allows adjusting a stock-tracked item", async () => {
    const { tenant } = await setUpTenant("PRODUCT");
    const product = await createTestInventoryItem(tenant.id, { currentStock: 5, isStockTracked: true });

    const result = await adjustStock({
      inventoryItemId: product.id,
      adjustmentType: "ADD",
      quantity: 5,
      reason: "Stock received",
      supplierId: null,
      unitCost: null,
    });

    expect(result.success).toBe(true);
    if (!result.success) return;
    expect(result.item.currentStock).toBe(10);
  });
});

describe("bulkImportInventoryItems", () => {
  it("maps the Type column to isStockTracked, with an explicit value winning over the tenant default", async () => {
    await setUpTenant("PRODUCT");

    const result = await bulkImportInventoryItems([
      { sku: "ROW-1", item: "Haircut", type: "Service", "hsn/sac": "9987", unit: "PCS", "gst %": "18", "purchase price": "0", "selling price": "300" },
      { sku: "ROW-2", item: "Shampoo", type: "Product", "hsn/sac": "3305", unit: "PCS", "gst %": "18", "purchase price": "50", "selling price": "100" },
    ]);

    expect(result.success).toBe(true);
    if (!result.success) return;
    expect(result.created).toBe(2);
    const row1 = result.results.find((r) => r.sku === "ROW-1");
    const row2 = result.results.find((r) => r.sku === "ROW-2");
    expect(row1?.item?.isStockTracked).toBe(false);
    expect(row2?.item?.isStockTracked).toBe(true);
  });

  it("falls back to the tenant's businessType default when the Type column is blank", async () => {
    await setUpTenant("SERVICE");

    const result = await bulkImportInventoryItems([
      { sku: "ROW-3", item: "Massage", type: "", "hsn/sac": "9987", unit: "PCS", "gst %": "18", "purchase price": "0", "selling price": "500" },
    ]);

    expect(result.success).toBe(true);
    if (!result.success) return;
    expect(result.created).toBe(1);
    expect(result.results[0].item?.isStockTracked).toBe(false);
  });
});
