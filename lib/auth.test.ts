import { afterAll, beforeEach, describe, expect, it } from "vitest";
import { prisma } from "@/lib/prisma";
import {
  requireManagerSession,
  requireManagerSessionForAction,
  requireOwnerSession,
  requireOwnerSessionForAction,
  requireSession,
  requireSessionForAction,
  requireSuperAdminSession,
  requireSuperAdminSessionForAction,
  UnauthenticatedError,
} from "@/lib/auth";
import { createTestSession, createTestTenant, createTestUser, loginAs, logout, resetDb } from "./__tests__/db-helpers";
import { mockRequestHeaders, NotFoundSignal } from "./__tests__/test-mocks";

// A resolvable tenant host with no session cookie — used for the "no
// session at all" test cases, which still need requireSession() to reach
// its session/tenant-resolution branch rather than failing earlier.
function setHostOnly(subdomain: string) {
  logout();
  mockRequestHeaders.set("host", `${subdomain}.shop.com`);
}

beforeEach(async () => {
  await resetDb();
});

afterAll(async () => {
  await prisma.$disconnect();
});

describe("requireSession", () => {
  it("redirects to /login with no session cookie at all", async () => {
    const tenant = await createTestTenant();
    setHostOnly(tenant.subdomain);
    await expect(requireSession()).rejects.toThrow("REDIRECT:/login");
  });

  it("returns session/user/tenant for a valid session on the matching subdomain", async () => {
    const tenant = await createTestTenant();
    const user = await createTestUser(tenant.id);
    const session = await createTestSession(user.id, tenant.id);
    loginAs(session.id, tenant.subdomain);

    const result = await requireSession();
    expect(result.tenant.id).toBe(tenant.id);
    expect(result.user.id).toBe(user.id);
  });

  it("redirects to /login when the session belongs to a different tenant than the current host", async () => {
    const tenantA = await createTestTenant({ subdomain: "tenant-a" });
    const tenantB = await createTestTenant({ subdomain: "tenant-b" });
    const user = await createTestUser(tenantA.id);
    const session = await createTestSession(user.id, tenantA.id);

    // Session is for tenant A, but the request host resolves to tenant B.
    loginAs(session.id, tenantB.subdomain);

    await expect(requireSession()).rejects.toThrow("REDIRECT:/login");
  });

  it("404s (via notFound()) when the host resolves to a deactivated tenant", async () => {
    const tenant = await createTestTenant({ isActive: false });
    const user = await createTestUser(tenant.id);
    const session = await createTestSession(user.id, tenant.id);
    loginAs(session.id, tenant.subdomain);

    await expect(requireSession()).rejects.toBeInstanceOf(NotFoundSignal);
  });

  it("redirects to /login for an expired session", async () => {
    const tenant = await createTestTenant();
    const user = await createTestUser(tenant.id);
    const session = await createTestSession(user.id, tenant.id, {
      expiresAt: new Date(Date.now() - 1000),
    });
    loginAs(session.id, tenant.subdomain);

    await expect(requireSession()).rejects.toThrow("REDIRECT:/login");
  });

  it("redirects to /login for a session belonging to a deactivated user", async () => {
    const tenant = await createTestTenant();
    const user = await createTestUser(tenant.id, { isActive: false });
    const session = await createTestSession(user.id, tenant.id);
    loginAs(session.id, tenant.subdomain);

    await expect(requireSession()).rejects.toThrow("REDIRECT:/login");
  });

  it("redirects to /login for a session idle past the 7-day timeout, even before its absolute expiry", async () => {
    const tenant = await createTestTenant();
    const user = await createTestUser(tenant.id);
    const session = await createTestSession(user.id, tenant.id, {
      lastActiveAt: new Date(Date.now() - 8 * 24 * 60 * 60 * 1000),
    });
    loginAs(session.id, tenant.subdomain);

    await expect(requireSession()).rejects.toThrow("REDIRECT:/login");
  });
});

describe("requireSessionForAction", () => {
  it("throws UnauthenticatedError (not a redirect) with no session", async () => {
    const tenant = await createTestTenant();
    setHostOnly(tenant.subdomain);
    await expect(requireSessionForAction()).rejects.toBeInstanceOf(UnauthenticatedError);
  });

  it("succeeds for a valid session", async () => {
    const tenant = await createTestTenant();
    const user = await createTestUser(tenant.id);
    const session = await createTestSession(user.id, tenant.id);
    loginAs(session.id, tenant.subdomain);

    const result = await requireSessionForAction();
    expect(result.user.id).toBe(user.id);
  });
});

describe("requireOwnerSession / requireOwnerSessionForAction", () => {
  it("allows an OWNER through", async () => {
    const tenant = await createTestTenant();
    const owner = await createTestUser(tenant.id, { role: "OWNER" });
    const session = await createTestSession(owner.id, tenant.id);
    loginAs(session.id, tenant.subdomain);

    const result = await requireOwnerSession();
    expect(result.user.role).toBe("OWNER");
  });

  it("redirects a CASHIER to /dashboard", async () => {
    const tenant = await createTestTenant();
    const cashier = await createTestUser(tenant.id, { role: "CASHIER" });
    const session = await createTestSession(cashier.id, tenant.id);
    loginAs(session.id, tenant.subdomain);

    await expect(requireOwnerSession()).rejects.toThrow("REDIRECT:/dashboard");
  });

  it("throws UnauthenticatedError (action variant) for a BILLING_MANAGER", async () => {
    const tenant = await createTestTenant();
    const manager = await createTestUser(tenant.id, { role: "BILLING_MANAGER" });
    const session = await createTestSession(manager.id, tenant.id);
    loginAs(session.id, tenant.subdomain);

    await expect(requireOwnerSessionForAction()).rejects.toBeInstanceOf(UnauthenticatedError);
  });
});

describe("requireManagerSession / requireManagerSessionForAction", () => {
  it("allows OWNER and BILLING_MANAGER through", async () => {
    const tenant = await createTestTenant();
    for (const role of ["OWNER", "BILLING_MANAGER"] as const) {
      const user = await createTestUser(tenant.id, { role });
      const session = await createTestSession(user.id, tenant.id);
      loginAs(session.id, tenant.subdomain);
      const result = await requireManagerSession();
      expect(result.user.role).toBe(role);
    }
  });

  it("redirects a CASHIER to /dashboard", async () => {
    const tenant = await createTestTenant();
    const cashier = await createTestUser(tenant.id, { role: "CASHIER" });
    const session = await createTestSession(cashier.id, tenant.id);
    loginAs(session.id, tenant.subdomain);

    await expect(requireManagerSession()).rejects.toThrow("REDIRECT:/dashboard");
  });

  it("throws UnauthenticatedError (action variant) for a CASHIER", async () => {
    const tenant = await createTestTenant();
    const cashier = await createTestUser(tenant.id, { role: "CASHIER" });
    const session = await createTestSession(cashier.id, tenant.id);
    loginAs(session.id, tenant.subdomain);

    await expect(requireManagerSessionForAction()).rejects.toBeInstanceOf(UnauthenticatedError);
  });
});

describe("requireSuperAdminSession / requireSuperAdminSessionForAction", () => {
  it("redirects to /admin/login with no session", async () => {
    logout();
    await expect(requireSuperAdminSession()).rejects.toThrow("REDIRECT:/admin/login");
  });

  it("allows a SUPERADMIN through with no tenant/host needed", async () => {
    const admin = await createTestUser(null, { role: "SUPERADMIN" });
    const session = await createTestSession(admin.id, null);
    loginAs(session.id, null);

    const result = await requireSuperAdminSession();
    expect(result.user.role).toBe("SUPERADMIN");
  });

  it("redirects a regular tenant OWNER session to /admin/login", async () => {
    const tenant = await createTestTenant();
    const owner = await createTestUser(tenant.id, { role: "OWNER" });
    const session = await createTestSession(owner.id, tenant.id);
    loginAs(session.id, tenant.subdomain);

    await expect(requireSuperAdminSession()).rejects.toThrow("REDIRECT:/admin/login");
  });

  it("throws UnauthenticatedError (action variant) for a non-superadmin", async () => {
    const tenant = await createTestTenant();
    const owner = await createTestUser(tenant.id, { role: "OWNER" });
    const session = await createTestSession(owner.id, tenant.id);
    loginAs(session.id, tenant.subdomain);

    await expect(requireSuperAdminSessionForAction()).rejects.toBeInstanceOf(UnauthenticatedError);
  });
});
