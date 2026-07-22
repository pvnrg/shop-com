import { afterAll, beforeEach, describe, expect, it } from "vitest";
import { prisma } from "@/lib/prisma";
import { checkLoginLockout, clearLoginAttempts, recordFailedLogin } from "@/lib/login-attempts";
import { createTestTenant, resetDb } from "./__tests__/db-helpers";

const MAX_FAILED_ATTEMPTS = 5;

beforeEach(async () => {
  await resetDb();
});

afterAll(async () => {
  await prisma.$disconnect();
});

describe("login lockout — tenant-scoped", () => {
  it("is not locked before any failures", async () => {
    const tenant = await createTestTenant();
    const status = await checkLoginLockout(tenant.id, "owner@test.com");
    expect(status.locked).toBe(false);
  });

  it("is still not locked after fewer than the max failures", async () => {
    const tenant = await createTestTenant();
    for (let i = 0; i < MAX_FAILED_ATTEMPTS - 1; i++) {
      await recordFailedLogin(tenant.id, "owner@test.com");
    }
    const status = await checkLoginLockout(tenant.id, "owner@test.com");
    expect(status.locked).toBe(false);
  });

  it("locks out after reaching the max failed attempts, with a ~15 minute retry window", async () => {
    const tenant = await createTestTenant();
    for (let i = 0; i < MAX_FAILED_ATTEMPTS; i++) {
      await recordFailedLogin(tenant.id, "owner@test.com");
    }
    const status = await checkLoginLockout(tenant.id, "owner@test.com");
    expect(status.locked).toBe(true);
    if (status.locked) {
      expect(status.retryAfterMinutes).toBeGreaterThan(0);
      expect(status.retryAfterMinutes).toBeLessThanOrEqual(15);
    }
  });

  it("clearLoginAttempts lifts the lockout", async () => {
    const tenant = await createTestTenant();
    for (let i = 0; i < MAX_FAILED_ATTEMPTS; i++) {
      await recordFailedLogin(tenant.id, "owner@test.com");
    }
    await clearLoginAttempts(tenant.id, "owner@test.com");

    const status = await checkLoginLockout(tenant.id, "owner@test.com");
    expect(status.locked).toBe(false);
  });

  it("behaves identically for an email that has no account at all (anti-enumeration)", async () => {
    // The lockout mechanism is deliberately keyed by (tenantId, email), not
    // an existing User row — a nonexistent email locks out exactly the
    // same way a real one does, so the lockout itself can't be used to
    // fingerprint which emails are registered.
    const tenant = await createTestTenant();
    for (let i = 0; i < MAX_FAILED_ATTEMPTS; i++) {
      await recordFailedLogin(tenant.id, "nobody-has-this-email@test.com");
    }
    const status = await checkLoginLockout(tenant.id, "nobody-has-this-email@test.com");
    expect(status.locked).toBe(true);
  });

  it("keeps two tenants' lockouts for the same email address independent", async () => {
    const tenantA = await createTestTenant({ subdomain: "lockout-a" });
    const tenantB = await createTestTenant({ subdomain: "lockout-b" });

    for (let i = 0; i < MAX_FAILED_ATTEMPTS; i++) {
      await recordFailedLogin(tenantA.id, "shared@test.com");
    }

    expect((await checkLoginLockout(tenantA.id, "shared@test.com")).locked).toBe(true);
    expect((await checkLoginLockout(tenantB.id, "shared@test.com")).locked).toBe(false);
  });
});

describe("login lockout — superadmin (tenantId null)", () => {
  it("locks out after the max failed attempts with no tenant involved", async () => {
    for (let i = 0; i < MAX_FAILED_ATTEMPTS; i++) {
      await recordFailedLogin(null, "admin@platform.test");
    }
    const status = await checkLoginLockout(null, "admin@platform.test");
    expect(status.locked).toBe(true);
  });

  it("clearLoginAttempts lifts the superadmin lockout too", async () => {
    for (let i = 0; i < MAX_FAILED_ATTEMPTS; i++) {
      await recordFailedLogin(null, "admin@platform.test");
    }
    await clearLoginAttempts(null, "admin@platform.test");
    expect((await checkLoginLockout(null, "admin@platform.test")).locked).toBe(false);
  });

  it("does not interfere with a same-email lockout inside a real tenant", async () => {
    const tenant = await createTestTenant();
    for (let i = 0; i < MAX_FAILED_ATTEMPTS; i++) {
      await recordFailedLogin(null, "shared@test.com");
    }

    expect((await checkLoginLockout(null, "shared@test.com")).locked).toBe(true);
    expect((await checkLoginLockout(tenant.id, "shared@test.com")).locked).toBe(false);
  });
});
