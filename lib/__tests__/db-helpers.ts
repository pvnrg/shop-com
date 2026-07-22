import { hash } from "bcryptjs";
import type { UserRole } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { withTenantScope } from "@/lib/tenant-db";
import { mockCookieStore, mockRequestHeaders, resetMockRequestState } from "./test-mocks";

// Truncates every app table and cascades to anything referencing it —
// full reset between tests rather than per-test transactions, since the
// code under test (withTenantScope, createSession, ...) opens its OWN
// prisma.$transaction() internally; a test-level outer transaction can't
// wrap those without a separate connection, so rollback-per-test isn't
// available here the way it would be for a single-connection ORM call.
export async function resetDb() {
  await prisma.$executeRawUnsafe(`
    TRUNCATE TABLE
      tenants, users, sessions, login_attempts, audit_logs,
      customers, suppliers, inventory, stock_adjustments,
      invoices, invoice_items, invoice_payments, invoice_counters
    RESTART IDENTITY CASCADE
  `);
  resetMockRequestState();
}

let counter = 0;
function unique(prefix: string): string {
  counter += 1;
  return `${prefix}-${Date.now()}-${counter}`;
}

export async function createTestTenant(overrides: Partial<Parameters<typeof prisma.tenant.create>[0]["data"]> = {}) {
  return prisma.tenant.create({
    data: {
      businessName: "Test Shop",
      subdomain: unique("test-shop"),
      stateCode: "27",
      currency: "INR",
      isActive: true,
      ...overrides,
    },
  });
}

export async function createTestUser(
  tenantId: string | null,
  overrides: { email?: string; password?: string; firstName?: string; role?: UserRole; isActive?: boolean } = {}
) {
  // Cost factor 4 (vs. the app's real 12) — these are throwaway test
  // passwords, not production credentials, and a low cost keeps a suite
  // with dozens of user fixtures fast. bcrypt.compare() works across any
  // two cost factors, so this doesn't weaken anything being tested.
  const passwordHash = await hash(overrides.password ?? "TestPass123", 4);
  return prisma.user.create({
    data: {
      tenantId,
      email: overrides.email ?? unique("user") + "@test.com",
      passwordHash,
      firstName: overrides.firstName ?? "Test",
      role: overrides.role ?? "OWNER",
      isActive: overrides.isActive ?? true,
    },
  });
}

export async function createTestSession(
  userId: string,
  tenantId: string | null,
  overrides: { expiresAt?: Date; lastActiveAt?: Date } = {}
) {
  return prisma.session.create({
    data: {
      userId,
      tenantId,
      expiresAt: overrides.expiresAt ?? new Date(Date.now() + 30 * 24 * 60 * 60 * 1000),
      lastActiveAt: overrides.lastActiveAt ?? new Date(),
    },
  });
}

export async function createTestInventoryItem(
  tenantId: string,
  overrides: {
    sku?: string;
    itemName?: string;
    hsnSacCode?: string;
    unit?: string;
    gstRate?: number;
    purchasePrice?: number;
    sellingPrice?: number;
    currentStock?: number;
    reorderLevel?: number;
    isStockTracked?: boolean;
  } = {}
) {
  return withTenantScope(tenantId, (tx) =>
    tx.inventoryItem.create({
      data: {
        tenantId,
        sku: overrides.sku ?? unique("SKU"),
        itemName: overrides.itemName ?? "Test Item",
        hsnSacCode: overrides.hsnSacCode ?? "1234",
        unit: overrides.unit ?? "PCS",
        gstRate: overrides.gstRate ?? 18,
        purchasePrice: overrides.purchasePrice ?? 50,
        sellingPrice: overrides.sellingPrice ?? 100,
        currentStock: overrides.currentStock ?? 10,
        reorderLevel: overrides.reorderLevel ?? 0,
        isStockTracked: overrides.isStockTracked ?? true,
      },
    })
  );
}

export async function createTestCustomer(
  tenantId: string,
  overrides: { name?: string; phone?: string; stateCode?: string; outstandingBalance?: number } = {}
) {
  return withTenantScope(tenantId, (tx) =>
    tx.customer.create({
      data: {
        tenantId,
        name: overrides.name ?? "Test Customer",
        phone: overrides.phone ?? null,
        stateCode: overrides.stateCode ?? null,
        outstandingBalance: overrides.outstandingBalance ?? 0,
      },
    })
  );
}

// Creates an invoice directly (bypassing createInvoice's own business
// logic) with one line item for a given inventory item, for tests that are
// exercising a DIFFERENT action (recordPayment, cancelInvoice) against a
// known starting state rather than invoice creation itself.
export async function createTestInvoice(
  tenantId: string,
  inventoryItem: { id: string; itemName: string; hsnSacCode: string; unit: string; sellingPrice: unknown; gstRate: unknown },
  overrides: {
    customerId?: string | null;
    quantity?: number;
    totalAmount?: number;
    amountPaid?: number;
    balanceDue?: number;
    paymentStatus?: "UNPAID" | "PARTIAL" | "PAID";
    status?: "DRAFT" | "ISSUED" | "CANCELLED";
  } = {}
) {
  const quantity = overrides.quantity ?? 1;
  const totalAmount = overrides.totalAmount ?? 118;
  const amountPaid = overrides.amountPaid ?? 0;
  const balanceDue = overrides.balanceDue ?? totalAmount - amountPaid;

  return withTenantScope(tenantId, (tx) =>
    tx.invoice.create({
      data: {
        tenantId,
        customerId: overrides.customerId ?? null,
        invoiceNumber: unique("INV"),
        invoiceSeq: 1,
        placeOfSupplyState: "Maharashtra",
        subtotal: totalAmount,
        taxableAmount: totalAmount,
        totalAmount,
        amountPaid,
        balanceDue,
        paymentStatus: overrides.paymentStatus ?? (amountPaid <= 0 ? "UNPAID" : balanceDue <= 0 ? "PAID" : "PARTIAL"),
        status: overrides.status ?? "ISSUED",
        items: {
          create: [
            {
              tenantId,
              inventoryItemId: inventoryItem.id,
              itemName: inventoryItem.itemName,
              hsnSacCode: inventoryItem.hsnSacCode,
              unit: inventoryItem.unit,
              quantity,
              unitPrice: inventoryItem.sellingPrice as never,
              gstRate: inventoryItem.gstRate as never,
              lineTotal: totalAmount,
            },
          ],
        },
      },
      include: { items: true },
    })
  );
}

// Points the mocked next/headers at a given tenant subdomain + session, so
// requireSession()/requireSessionForAction() etc. resolve exactly as they
// would for a real request on that host with that session cookie. Pass
// tenantSubdomain: null for the platform-wide /admin area (no Host-based
// tenant to resolve there — see requireSuperAdminSession()'s comment).
export function loginAs(sessionId: string, tenantSubdomain: string | null) {
  mockCookieStore.sessionId = sessionId;
  if (tenantSubdomain) {
    mockRequestHeaders.set("host", `${tenantSubdomain}.shop.com`);
  }
}

export function logout() {
  resetMockRequestState();
}
