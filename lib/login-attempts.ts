import "server-only";
import { prisma } from "@/lib/prisma";
import { withTenantScope } from "@/lib/tenant-db";

const MAX_FAILED_ATTEMPTS = 5;
const LOCKOUT_DURATION_MS = 15 * 60 * 1000; // 15 minutes

// Keyed by (tenantId, email) rather than a User row — see the
// LoginAttempt model comment in prisma/schema.prisma for why: lockout
// behavior has to be identical for real and nonexistent emails, or the
// timing/messaging itself becomes an account-enumeration oracle.
//
// tenantId is null exclusively for the platform-wide superadmin login
// (/admin/login — see app/admin/login/actions.ts) — those rows skip
// withTenantScope() entirely (no app.tenant_id to set) and rely instead on
// the dedicated `superadmin_rows` RLS policy that admits tenant_id IS NULL
// rows unconditionally. Prisma's compound-unique input requires a non-null
// tenantId, so the null path does its own find-then-write instead of
// upsert-by-key — see prisma/schema.prisma's LoginAttempt comment for why
// that also means app-layer dedup here, not a DB constraint.

export type LockoutStatus = { locked: false } | { locked: true; retryAfterMinutes: number };

export async function checkLoginLockout(tenantId: string | null, email: string): Promise<LockoutStatus> {
  const attempt = tenantId
    ? await withTenantScope(tenantId, (tx) => tx.loginAttempt.findUnique({ where: { tenantId_email: { tenantId, email } } }))
    : await prisma.loginAttempt.findFirst({ where: { tenantId: null, email } });

  if (!attempt?.lockedUntil || attempt.lockedUntil <= new Date()) {
    return { locked: false };
  }
  const retryAfterMinutes = Math.ceil((attempt.lockedUntil.getTime() - Date.now()) / 60_000);
  return { locked: true, retryAfterMinutes };
}

export async function recordFailedLogin(tenantId: string | null, email: string): Promise<void> {
  if (tenantId) {
    await withTenantScope(tenantId, async (tx) => {
      const existing = await tx.loginAttempt.findUnique({ where: { tenantId_email: { tenantId, email } } });
      const failedCount = (existing?.failedCount ?? 0) + 1;
      const lockedUntil = failedCount >= MAX_FAILED_ATTEMPTS ? new Date(Date.now() + LOCKOUT_DURATION_MS) : null;

      await tx.loginAttempt.upsert({
        where: { tenantId_email: { tenantId, email } },
        create: { tenantId, email, failedCount, lockedUntil },
        update: { failedCount, lockedUntil },
      });
    });
    return;
  }

  const existing = await prisma.loginAttempt.findFirst({ where: { tenantId: null, email } });
  const failedCount = (existing?.failedCount ?? 0) + 1;
  const lockedUntil = failedCount >= MAX_FAILED_ATTEMPTS ? new Date(Date.now() + LOCKOUT_DURATION_MS) : null;

  if (existing) {
    await prisma.loginAttempt.update({ where: { id: existing.id }, data: { failedCount, lockedUntil } });
  } else {
    await prisma.loginAttempt.create({ data: { tenantId: null, email, failedCount, lockedUntil } });
  }
}

export async function clearLoginAttempts(tenantId: string | null, email: string): Promise<void> {
  if (tenantId) {
    await withTenantScope(tenantId, (tx) => tx.loginAttempt.deleteMany({ where: { tenantId, email } }));
    return;
  }
  await prisma.loginAttempt.deleteMany({ where: { tenantId: null, email } });
}
