import { afterAll, beforeEach, describe, expect, it } from "vitest";
import { prisma } from "@/lib/prisma";
import { withTenantScope } from "@/lib/tenant-db";
import {
  createTestCustomer,
  createTestInventoryItem,
  createTestInvoice,
  createTestSession,
  createTestTenant,
  createTestUser,
  loginAs,
  resetDb,
} from "@/lib/__tests__/db-helpers";
import { cancelInvoice, recordPayment } from "./actions";

beforeEach(async () => {
  await resetDb();
});

afterAll(async () => {
  await prisma.$disconnect();
});

async function setUpTenant(role: "OWNER" | "BILLING_MANAGER" | "CASHIER" = "OWNER") {
  const tenant = await createTestTenant();
  const user = await createTestUser(tenant.id, { role });
  const session = await createTestSession(user.id, tenant.id);
  loginAs(session.id, tenant.subdomain);
  return { tenant, user };
}

describe("recordPayment", () => {
  it("records a partial payment and updates balance/status without fully paying it off", async () => {
    const { tenant } = await setUpTenant();
    const item = await createTestInventoryItem(tenant.id, { sellingPrice: 100, gstRate: 18 });
    const customer = await createTestCustomer(tenant.id, { outstandingBalance: 118 });
    const invoice = await createTestInvoice(tenant.id, item, {
      customerId: customer.id,
      totalAmount: 118,
      amountPaid: 0,
      balanceDue: 118,
    });

    const result = await recordPayment({ invoiceId: invoice.id, amount: 50, paymentMethod: "CASH" });

    expect(result.success).toBe(true);
    if (!result.success) return;
    expect(result.invoice.amountPaid).toBe(50);
    expect(result.invoice.balanceDue).toBe(68);
    expect(result.invoice.paymentStatus).toBe("PARTIAL");

    const updatedCustomer = await withTenantScope(tenant.id, (tx) => tx.customer.findUniqueOrThrow({ where: { id: customer.id } }));
    expect(Number(updatedCustomer.outstandingBalance)).toBe(68);
  });

  it("marks the invoice PAID once a payment brings the balance to exactly zero", async () => {
    const { tenant } = await setUpTenant();
    const item = await createTestInventoryItem(tenant.id);
    const invoice = await createTestInvoice(tenant.id, item, { totalAmount: 118, amountPaid: 0, balanceDue: 118 });

    const result = await recordPayment({ invoiceId: invoice.id, amount: 118, paymentMethod: "UPI" });

    expect(result.success).toBe(true);
    if (!result.success) return;
    expect(result.invoice.paymentStatus).toBe("PAID");
    expect(result.invoice.balanceDue).toBe(0);
  });

  it("rejects a payment larger than the remaining balance due", async () => {
    const { tenant } = await setUpTenant();
    const item = await createTestInventoryItem(tenant.id);
    const invoice = await createTestInvoice(tenant.id, item, { totalAmount: 118, amountPaid: 0, balanceDue: 118 });

    const result = await recordPayment({ invoiceId: invoice.id, amount: 200, paymentMethod: "CASH" });

    expect(result.success).toBe(false);
    if (result.success) return;
    expect(result.error).toContain("more than the balance due");
  });

  it("rejects recording any payment against a cancelled invoice", async () => {
    const { tenant } = await setUpTenant();
    const item = await createTestInventoryItem(tenant.id);
    const invoice = await createTestInvoice(tenant.id, item, {
      totalAmount: 118,
      balanceDue: 118,
      status: "CANCELLED",
    });

    const result = await recordPayment({ invoiceId: invoice.id, amount: 50, paymentMethod: "CASH" });

    expect(result.success).toBe(false);
    if (result.success) return;
    expect(result.error).toContain("cancelled");
  });

  it("does not touch a walk-in invoice's (no customer) outstanding balance anywhere, since there's no customer to update", async () => {
    const { tenant } = await setUpTenant();
    const item = await createTestInventoryItem(tenant.id);
    const invoice = await createTestInvoice(tenant.id, item, {
      customerId: null,
      totalAmount: 118,
      balanceDue: 118,
    });

    const result = await recordPayment({ invoiceId: invoice.id, amount: 118, paymentMethod: "CASH" });
    expect(result.success).toBe(true);
  });
});

describe("cancelInvoice", () => {
  it("restores stock for every line item and zeroes the balance due", async () => {
    const { tenant } = await setUpTenant("OWNER");
    const item = await createTestInventoryItem(tenant.id, { currentStock: 5 });
    const invoice = await createTestInvoice(tenant.id, item, { quantity: 3, totalAmount: 118, balanceDue: 118 });

    const result = await cancelInvoice({ invoiceId: invoice.id, reason: "Customer changed their mind" });

    expect(result.success).toBe(true);
    if (!result.success) return;
    expect(result.invoice.balanceDue).toBe(0);

    const restoredItem = await withTenantScope(tenant.id, (tx) => tx.inventoryItem.findUniqueOrThrow({ where: { id: item.id } }));
    expect(Number(restoredItem.currentStock)).toBe(8); // 5 + 3 restored
  });

  it("forgives the customer's outstanding balance for the unpaid portion", async () => {
    const { tenant } = await setUpTenant("OWNER");
    const item = await createTestInventoryItem(tenant.id);
    const customer = await createTestCustomer(tenant.id, { outstandingBalance: 118 });
    const invoice = await createTestInvoice(tenant.id, item, {
      customerId: customer.id,
      totalAmount: 118,
      balanceDue: 118,
    });

    const result = await cancelInvoice({ invoiceId: invoice.id, reason: "Duplicate order" });
    expect(result.success).toBe(true);

    const updatedCustomer = await withTenantScope(tenant.id, (tx) => tx.customer.findUniqueOrThrow({ where: { id: customer.id } }));
    expect(Number(updatedCustomer.outstandingBalance)).toBe(0);
  });

  it("does not touch amountPaid — money already collected is left as a historical record", async () => {
    const { tenant } = await setUpTenant("OWNER");
    const item = await createTestInventoryItem(tenant.id);
    const invoice = await createTestInvoice(tenant.id, item, {
      totalAmount: 118,
      amountPaid: 118,
      balanceDue: 0,
      paymentStatus: "PAID",
    });

    const result = await cancelInvoice({ invoiceId: invoice.id, reason: "Store credit issued instead" });
    expect(result.success).toBe(true);
    if (!result.success) return;
    expect(result.invoice.amountPaid).toBe(118);
  });

  it("rejects cancelling an invoice that is already cancelled", async () => {
    const { tenant } = await setUpTenant("OWNER");
    const item = await createTestInventoryItem(tenant.id);
    const invoice = await createTestInvoice(tenant.id, item, { status: "CANCELLED" });

    const result = await cancelInvoice({ invoiceId: invoice.id, reason: "Again?" });
    expect(result.success).toBe(false);
    if (result.success) return;
    expect(result.error).toContain("already cancelled");
  });

  it("rejects a CASHIER — cancellation is manager+ only", async () => {
    const { tenant } = await setUpTenant("CASHIER");
    const item = await createTestInventoryItem(tenant.id);
    const invoice = await createTestInvoice(tenant.id, item, { totalAmount: 118, balanceDue: 118 });

    const result = await cancelInvoice({ invoiceId: invoice.id, reason: "Trying anyway" });
    expect(result.success).toBe(false);
  });

  it("allows a BILLING_MANAGER (not just OWNER) to cancel", async () => {
    const { tenant } = await setUpTenant("BILLING_MANAGER");
    const item = await createTestInventoryItem(tenant.id);
    const invoice = await createTestInvoice(tenant.id, item, { totalAmount: 118, balanceDue: 118 });

    const result = await cancelInvoice({ invoiceId: invoice.id, reason: "Manager override" });
    expect(result.success).toBe(true);
  });
});
