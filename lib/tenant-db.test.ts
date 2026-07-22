import { afterAll, beforeEach, describe, expect, it } from "vitest";
import { prisma } from "@/lib/prisma";
import { withTenantScope } from "@/lib/tenant-db";
import { createTestTenant, resetDb } from "./__tests__/db-helpers";

// These tests exercise the actual Postgres Row-Level Security policies
// (see prisma/migrations/*_row_level_security*) against the real test
// database — not mocked. The whole point of RLS here is that the database
// itself refuses cross-tenant rows even if application code forgets a
// filter, so these assertions have to run against a real RLS-enforced
// Postgres to mean anything.

beforeEach(async () => {
  await resetDb();
});

afterAll(async () => {
  await prisma.$disconnect();
});

describe("RLS tenant isolation — customers", () => {
  it("withTenantScope only ever returns rows for the scoped tenant, with no explicit where filter", async () => {
    const tenantA = await createTestTenant({ subdomain: "tenant-a" });
    const tenantB = await createTestTenant({ subdomain: "tenant-b" });

    await withTenantScope(tenantA.id, (tx) => tx.customer.create({ data: { tenantId: tenantA.id, name: "A's customer" } }));
    await withTenantScope(tenantB.id, (tx) => tx.customer.create({ data: { tenantId: tenantB.id, name: "B's customer" } }));

    const seenByA = await withTenantScope(tenantA.id, (tx) => tx.customer.findMany());
    expect(seenByA).toHaveLength(1);
    expect(seenByA[0].name).toBe("A's customer");

    const seenByB = await withTenantScope(tenantB.id, (tx) => tx.customer.findMany());
    expect(seenByB).toHaveLength(1);
    expect(seenByB[0].name).toBe("B's customer");
  });

  it("a plain query with no tenant scope set returns zero rows, not an error (FORCE ROW LEVEL SECURITY)", async () => {
    const tenant = await createTestTenant();
    await withTenantScope(tenant.id, (tx) => tx.customer.create({ data: { tenantId: tenant.id, name: "Someone" } }));

    await expect(prisma.customer.findMany()).resolves.toEqual([]);
  });

  it("does not throw on a connection reused after prior tenant scopes (regression: empty-string GUC bug)", async () => {
    const tenantB = await createTestTenant({ subdomain: "reuse-b" });

    // Cycle several scoped transactions first, likely reusing a pooled
    // connection that previously had app.tenant_id set to a real UUID —
    // the fix under test is that current_setting() reading back '' on such
    // a connection doesn't crash the ::uuid cast (see the
    // fix_rls_empty_setting migration).
    for (let i = 0; i < 5; i++) {
      await withTenantScope(tenantB.id, (tx) => tx.customer.findMany());
    }

    await expect(prisma.customer.findMany()).resolves.toEqual([]);
  });

  it("an UPDATE outside any tenant scope affects zero rows rather than every tenant's data", async () => {
    const tenantA = await createTestTenant({ subdomain: "update-a" });
    await withTenantScope(tenantA.id, (tx) => tx.customer.create({ data: { tenantId: tenantA.id, name: "Original" } }));

    const result = await prisma.customer.updateMany({ data: { name: "Overwritten" } });
    expect(result.count).toBe(0);

    const stillOriginal = await withTenantScope(tenantA.id, (tx) => tx.customer.findMany());
    expect(stillOriginal[0].name).toBe("Original");
  });
});

describe("RLS tenant isolation — audit_logs", () => {
  it("isolates audit log entries the same way", async () => {
    const tenantA = await createTestTenant({ subdomain: "audit-a" });
    const tenantB = await createTestTenant({ subdomain: "audit-b" });

    await withTenantScope(tenantA.id, (tx) =>
      tx.auditLog.create({ data: { tenantId: tenantA.id, action: "LOGIN", description: "A logged in" } })
    );
    await withTenantScope(tenantB.id, (tx) =>
      tx.auditLog.create({ data: { tenantId: tenantB.id, action: "LOGIN", description: "B logged in" } })
    );

    const seenByA = await withTenantScope(tenantA.id, (tx) => tx.auditLog.findMany());
    expect(seenByA.map((l) => l.description)).toEqual(["A logged in"]);
  });
});

describe("RLS tenant isolation — invoices", () => {
  it("isolates invoices the same way", async () => {
    const tenantA = await createTestTenant({ subdomain: "invoice-a" });
    const tenantB = await createTestTenant({ subdomain: "invoice-b" });

    await withTenantScope(tenantA.id, (tx) =>
      tx.invoice.create({
        data: { tenantId: tenantA.id, invoiceNumber: "A-0001", invoiceSeq: 1, placeOfSupplyState: "Maharashtra" },
      })
    );
    await withTenantScope(tenantB.id, (tx) =>
      tx.invoice.create({
        data: { tenantId: tenantB.id, invoiceNumber: "B-0001", invoiceSeq: 1, placeOfSupplyState: "Gujarat" },
      })
    );

    const seenByA = await withTenantScope(tenantA.id, (tx) => tx.invoice.findMany());
    expect(seenByA.map((i) => i.invoiceNumber)).toEqual(["A-0001"]);

    const seenByB = await withTenantScope(tenantB.id, (tx) => tx.invoice.findMany());
    expect(seenByB.map((i) => i.invoiceNumber)).toEqual(["B-0001"]);
  });
});

describe("RLS exemptions — tenants/users/sessions are deliberately NOT RLS-protected", () => {
  it("a plain unscoped query against `tenants` sees every tenant (needed for superadmin cross-tenant pages)", async () => {
    await createTestTenant({ subdomain: "exempt-a" });
    await createTestTenant({ subdomain: "exempt-b" });

    const all = await prisma.tenant.findMany();
    expect(all.length).toBeGreaterThanOrEqual(2);
  });
});
