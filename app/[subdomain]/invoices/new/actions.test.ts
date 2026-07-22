import { afterAll, beforeEach, describe, expect, it } from "vitest";
import { prisma } from "@/lib/prisma";
import { withTenantScope } from "@/lib/tenant-db";
import {
  createTestCustomer,
  createTestInventoryItem,
  createTestSession,
  createTestTenant,
  createTestUser,
  loginAs,
  resetDb,
} from "@/lib/__tests__/db-helpers";
import { createInvoice } from "./actions";

beforeEach(async () => {
  await resetDb();
});

afterAll(async () => {
  await prisma.$disconnect();
});

async function setUpTenant(overrides: { stateCode?: string | null } = {}) {
  const tenant = await createTestTenant(overrides.stateCode !== undefined ? { stateCode: overrides.stateCode } : {});
  const user = await createTestUser(tenant.id, { role: "OWNER" });
  const session = await createTestSession(user.id, tenant.id);
  loginAs(session.id, tenant.subdomain);
  return { tenant, user };
}

describe("createInvoice", () => {
  it("creates an invoice with correctly computed intra-state tax and decrements stock", async () => {
    const { tenant } = await setUpTenant();
    const item = await createTestInventoryItem(tenant.id, {
      sellingPrice: 100,
      gstRate: 18,
      currentStock: 10,
    });

    const result = await createInvoice({
      customerId: null,
      newCustomer: null,
      isInterState: false,
      lines: [{ inventoryItemId: item.id, quantity: 2, discountRate: 0 }],
      amountPaid: 236,
      paymentMethod: "CASH",
    });

    expect(result.success).toBe(true);
    if (!result.success) return;

    const invoice = await withTenantScope(tenant.id, (tx) =>
      tx.invoice.findUniqueOrThrow({ where: { id: result.invoiceId }, include: { items: true } })
    );
    expect(Number(invoice.taxableAmount)).toBe(200);
    expect(Number(invoice.cgstAmount)).toBe(18);
    expect(Number(invoice.sgstAmount)).toBe(18);
    expect(Number(invoice.igstAmount)).toBe(0);
    expect(Number(invoice.totalAmount)).toBe(236);
    expect(invoice.paymentStatus).toBe("PAID");
    expect(invoice.taxType).toBe("INTRA_STATE");

    const updatedItem = await withTenantScope(tenant.id, (tx) => tx.inventoryItem.findUniqueOrThrow({ where: { id: item.id } }));
    expect(Number(updatedItem.currentStock)).toBe(8);
  });

  it("routes tax entirely to IGST for an inter-state sale", async () => {
    const { tenant } = await setUpTenant();
    const item = await createTestInventoryItem(tenant.id, { sellingPrice: 100, gstRate: 18 });

    const result = await createInvoice({
      customerId: null,
      newCustomer: null,
      isInterState: true,
      lines: [{ inventoryItemId: item.id, quantity: 1, discountRate: 0 }],
      amountPaid: 0,
      paymentMethod: null,
    });

    expect(result.success).toBe(true);
    if (!result.success) return;
    const invoice = await withTenantScope(tenant.id, (tx) => tx.invoice.findUniqueOrThrow({ where: { id: result.invoiceId } }));
    expect(Number(invoice.igstAmount)).toBe(18);
    expect(Number(invoice.cgstAmount)).toBe(0);
    expect(invoice.paymentStatus).toBe("UNPAID");
  });

  it("derives inter-state from the customer's state code, ignoring a tampered client isInterState flag", async () => {
    const { tenant } = await setUpTenant({ stateCode: "27" }); // Maharashtra
    const customer = await createTestCustomer(tenant.id, { stateCode: "29" }); // Karnataka — different state
    const item = await createTestInventoryItem(tenant.id, { sellingPrice: 100, gstRate: 18 });

    // Client claims intra-state (false), but the real states differ — the
    // server must derive inter-state from the customer record regardless.
    const result = await createInvoice({
      customerId: customer.id,
      newCustomer: null,
      isInterState: false,
      lines: [{ inventoryItemId: item.id, quantity: 1, discountRate: 0 }],
      amountPaid: 0,
      paymentMethod: null,
    });

    expect(result.success).toBe(true);
    if (!result.success) return;
    const invoice = await withTenantScope(tenant.id, (tx) => tx.invoice.findUniqueOrThrow({ where: { id: result.invoiceId } }));
    expect(invoice.taxType).toBe("INTER_STATE");
    expect(Number(invoice.igstAmount)).toBe(18);
  });

  it("rejects a sale that would take stock negative, without decrementing anything", async () => {
    const { tenant } = await setUpTenant();
    const item = await createTestInventoryItem(tenant.id, { currentStock: 1 });

    const result = await createInvoice({
      customerId: null,
      newCustomer: null,
      isInterState: false,
      lines: [{ inventoryItemId: item.id, quantity: 5, discountRate: 0 }],
      amountPaid: 0,
      paymentMethod: null,
    });

    expect(result.success).toBe(false);
    if (result.success) return;
    expect(result.error).toContain("Not enough stock");

    const unchanged = await withTenantScope(tenant.id, (tx) => tx.inventoryItem.findUniqueOrThrow({ where: { id: item.id } }));
    expect(Number(unchanged.currentStock)).toBe(1);
  });

  it("rejects billing when the store has no state code configured", async () => {
    const { tenant } = await setUpTenant({ stateCode: null });
    const item = await createTestInventoryItem(tenant.id);

    const result = await createInvoice({
      customerId: null,
      newCustomer: null,
      isInterState: false,
      lines: [{ inventoryItemId: item.id, quantity: 1, discountRate: 0 }],
      amountPaid: 0,
      paymentMethod: null,
    });

    expect(result.success).toBe(false);
    if (result.success) return;
    expect(result.error).toContain("Store state is not configured");
  });

  it("rejects an amountPaid greater than the server's own computed grand total", async () => {
    const { tenant } = await setUpTenant();
    const item = await createTestInventoryItem(tenant.id, { sellingPrice: 100, gstRate: 18 });

    const result = await createInvoice({
      customerId: null,
      newCustomer: null,
      isInterState: false,
      lines: [{ inventoryItemId: item.id, quantity: 1, discountRate: 0 }],
      amountPaid: 999,
      paymentMethod: "CASH",
    });

    expect(result.success).toBe(false);
    if (result.success) return;
    expect(result.error).toContain("can't exceed the total");
  });

  it("finds an existing customer by phone rather than creating a duplicate", async () => {
    const { tenant } = await setUpTenant();
    const existing = await createTestCustomer(tenant.id, { name: "Existing Person", phone: "9900001111" });
    const item = await createTestInventoryItem(tenant.id);

    const result = await createInvoice({
      customerId: null,
      newCustomer: { name: "Existing Person", phone: "9900001111" },
      isInterState: false,
      lines: [{ inventoryItemId: item.id, quantity: 1, discountRate: 0 }],
      amountPaid: 0,
      paymentMethod: null,
    });

    expect(result.success).toBe(true);
    const customers = await withTenantScope(tenant.id, (tx) => tx.customer.findMany());
    expect(customers).toHaveLength(1);
    expect(customers[0].id).toBe(existing.id);
  });

  it("creates a brand-new customer for an unrecognized phone number and raises their balance for an unpaid line", async () => {
    const { tenant } = await setUpTenant();
    const item = await createTestInventoryItem(tenant.id, { sellingPrice: 100, gstRate: 18 });

    const result = await createInvoice({
      customerId: null,
      newCustomer: { name: "Brand New", phone: "9900002222" },
      isInterState: false,
      lines: [{ inventoryItemId: item.id, quantity: 1, discountRate: 0 }],
      amountPaid: 0,
      paymentMethod: null,
    });

    expect(result.success).toBe(true);
    const customers = await withTenantScope(tenant.id, (tx) => tx.customer.findMany());
    expect(customers).toHaveLength(1);
    expect(customers[0].name).toBe("Brand New");
    expect(Number(customers[0].outstandingBalance)).toBe(118); // 100 + 18% GST, fully unpaid
  });

  it("merges two lines for the same item into a single stock check/decrement", async () => {
    const { tenant } = await setUpTenant();
    const item = await createTestInventoryItem(tenant.id, { currentStock: 10 });

    const result = await createInvoice({
      customerId: null,
      newCustomer: null,
      isInterState: false,
      lines: [
        { inventoryItemId: item.id, quantity: 3, discountRate: 0 },
        { inventoryItemId: item.id, quantity: 4, discountRate: 0 },
      ],
      amountPaid: 0,
      paymentMethod: null,
    });

    expect(result.success).toBe(true);
    const updated = await withTenantScope(tenant.id, (tx) => tx.inventoryItem.findUniqueOrThrow({ where: { id: item.id } }));
    expect(Number(updated.currentStock)).toBe(3); // 10 - (3+4)
  });

  it("bills a non-stock-tracked (service) item at zero stock without touching currentStock", async () => {
    const { tenant } = await setUpTenant();
    const service = await createTestInventoryItem(tenant.id, {
      itemName: "Haircut",
      sellingPrice: 300,
      gstRate: 18,
      currentStock: 0,
      isStockTracked: false,
    });

    const result = await createInvoice({
      customerId: null,
      newCustomer: null,
      isInterState: false,
      lines: [{ inventoryItemId: service.id, quantity: 3, discountRate: 0 }],
      amountPaid: 0,
      paymentMethod: null,
    });

    expect(result.success).toBe(true);
    if (!result.success) return;
    const unchanged = await withTenantScope(tenant.id, (tx) => tx.inventoryItem.findUniqueOrThrow({ where: { id: service.id } }));
    expect(Number(unchanged.currentStock)).toBe(0);
  });

  it("enforces InsufficientStockError on a tracked line while a non-tracked line on the same invoice succeeds, and only the tracked line's stock moves", async () => {
    const { tenant } = await setUpTenant();
    const product = await createTestInventoryItem(tenant.id, { itemName: "Shampoo", currentStock: 1, isStockTracked: true });
    const service = await createTestInventoryItem(tenant.id, { itemName: "Haircut", currentStock: 0, isStockTracked: false });

    const result = await createInvoice({
      customerId: null,
      newCustomer: null,
      isInterState: false,
      lines: [
        { inventoryItemId: product.id, quantity: 5, discountRate: 0 },
        { inventoryItemId: service.id, quantity: 1, discountRate: 0 },
      ],
      amountPaid: 0,
      paymentMethod: null,
    });

    expect(result.success).toBe(false);
    if (result.success) return;
    expect(result.error).toContain("Not enough stock");

    const unchangedProduct = await withTenantScope(tenant.id, (tx) => tx.inventoryItem.findUniqueOrThrow({ where: { id: product.id } }));
    expect(Number(unchangedProduct.currentStock)).toBe(1);
  });

  it("bills a tracked and non-tracked item together, decrementing only the tracked line", async () => {
    const { tenant } = await setUpTenant();
    const product = await createTestInventoryItem(tenant.id, { itemName: "Shampoo", currentStock: 10, isStockTracked: true });
    const service = await createTestInventoryItem(tenant.id, { itemName: "Haircut", currentStock: 0, isStockTracked: false });

    const result = await createInvoice({
      customerId: null,
      newCustomer: null,
      isInterState: false,
      lines: [
        { inventoryItemId: product.id, quantity: 2, discountRate: 0 },
        { inventoryItemId: service.id, quantity: 1, discountRate: 0 },
      ],
      amountPaid: 0,
      paymentMethod: null,
    });

    expect(result.success).toBe(true);
    const updatedProduct = await withTenantScope(tenant.id, (tx) => tx.inventoryItem.findUniqueOrThrow({ where: { id: product.id } }));
    expect(Number(updatedProduct.currentStock)).toBe(8);
    const updatedService = await withTenantScope(tenant.id, (tx) => tx.inventoryItem.findUniqueOrThrow({ where: { id: service.id } }));
    expect(Number(updatedService.currentStock)).toBe(0);
  });

  it("returns a friendly error instead of throwing when there is no session at all", async () => {
    const tenant = await createTestTenant();
    const item = await createTestInventoryItem(tenant.id);
    // No loginAs() call — request is unauthenticated on this tenant's host.
    const { mockRequestHeaders } = await import("@/lib/__tests__/test-mocks");
    mockRequestHeaders.set("host", `${tenant.subdomain}.shop.com`);

    const result = await createInvoice({
      customerId: null,
      newCustomer: null,
      isInterState: false,
      lines: [{ inventoryItemId: item.id, quantity: 1, discountRate: 0 }],
      amountPaid: 0,
      paymentMethod: null,
    });

    expect(result.success).toBe(false);
    if (result.success) return;
    expect(result.error).toContain("session has expired");
  });
});
