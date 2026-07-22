import { afterAll, beforeEach, describe, expect, it } from "vitest";
import type { UserRole } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { withTenantScope } from "@/lib/tenant-db";
import { createTestInventoryItem, createTestSession, createTestTenant, createTestUser, loginAs, resetDb } from "./db-helpers";
import { adjustStock } from "@/app/[subdomain]/dashboard/inventory/actions";
import { deactivateCustomer, createCustomer } from "@/app/[subdomain]/dashboard/customers/actions";
import { updateBusinessProfile } from "@/app/[subdomain]/dashboard/settings/actions";
import { createSupplier } from "@/app/[subdomain]/dashboard/suppliers/actions";

// These are a representative sample of the role gates spread across the
// app (see lib/auth.ts's requireOwnerSessionForAction/
// requireManagerSessionForAction) — lib/auth.test.ts already exhaustively
// covers the guard functions themselves in isolation; what this file
// verifies is that each of these ACTUAL Server Actions is wired to the
// right one, so a future edit that accidentally loosens a call site (e.g.
// swaps requireManagerSessionForAction for requireSessionForAction) gets
// caught here rather than shipping silently.

beforeEach(async () => {
  await resetDb();
});

afterAll(async () => {
  await prisma.$disconnect();
});

async function loginWithRole(role: UserRole) {
  const tenant = await createTestTenant();
  const user = await createTestUser(tenant.id, { role });
  const session = await createTestSession(user.id, tenant.id);
  loginAs(session.id, tenant.subdomain);
  return { tenant, user };
}

describe("adjustStock — manager+ only", () => {
  it("rejects a CASHIER", async () => {
    const { tenant } = await loginWithRole("CASHIER");
    const item = await createTestInventoryItem(tenant.id, { currentStock: 10 });

    const result = await adjustStock({ inventoryItemId: item.id, adjustmentType: "ADD", quantity: 5, reason: "Restock" });
    expect(result.success).toBe(false);
  });

  it("allows a BILLING_MANAGER", async () => {
    const { tenant } = await loginWithRole("BILLING_MANAGER");
    const item = await createTestInventoryItem(tenant.id, { currentStock: 10 });

    const result = await adjustStock({ inventoryItemId: item.id, adjustmentType: "ADD", quantity: 5, reason: "Restock" });
    expect(result.success).toBe(true);
    if (result.success) expect(result.item.currentStock).toBe(15);
  });
});

describe("deactivateCustomer — manager+ only", () => {
  it("rejects a CASHIER", async () => {
    const { tenant } = await loginWithRole("CASHIER");
    const created = await createCustomer({ name: "Some Customer" } as never);
    expect(created.success).toBe(true); // create is allowed for any role
    if (!created.success) return;

    const result = await deactivateCustomer(created.customer.id);
    expect(result.success).toBe(false);
  });

  it("allows an OWNER", async () => {
    await loginWithRole("OWNER");
    const created = await createCustomer({ name: "Some Customer" } as never);
    expect(created.success).toBe(true);
    if (!created.success) return;

    const result = await deactivateCustomer(created.customer.id);
    expect(result.success).toBe(true);
  });
});

describe("updateBusinessProfile — OWNER only", () => {
  it("rejects a BILLING_MANAGER", async () => {
    await loginWithRole("BILLING_MANAGER");
    const result = await updateBusinessProfile({ businessName: "Renamed Shop", currency: "INR", businessType: "PRODUCT" } as never);
    expect(result.success).toBe(false);
  });

  it("allows an OWNER", async () => {
    const { tenant } = await loginWithRole("OWNER");
    const result = await updateBusinessProfile({ businessName: "Renamed Shop", currency: "INR", businessType: "PRODUCT" } as never);
    expect(result.success).toBe(true);

    const updated = await prisma.tenant.findUniqueOrThrow({ where: { id: tenant.id } });
    expect(updated.businessName).toBe("Renamed Shop");
  });
});

describe("createSupplier — manager+ only", () => {
  it("rejects a CASHIER", async () => {
    await loginWithRole("CASHIER");
    const result = await createSupplier({ name: "Some Supplier" } as never);
    expect(result.success).toBe(false);
  });

  it("allows an OWNER", async () => {
    const { tenant } = await loginWithRole("OWNER");
    const result = await createSupplier({ name: "Some Supplier" } as never);
    expect(result.success).toBe(true);

    const suppliers = await withTenantScope(tenant.id, (tx) => tx.supplier.findMany());
    expect(suppliers).toHaveLength(1);
  });
});
