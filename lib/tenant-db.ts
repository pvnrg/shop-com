import "server-only";
import type { Prisma } from "@prisma/client";
import { prisma } from "@/lib/prisma";

/**
 * Runs `fn` inside a transaction with the Postgres session variable
 * `app.tenant_id` set for its duration, so the Row-Level Security
 * policies on tenant-scoped tables (see the RLS migration under
 * prisma/migrations/, and the header comment in prisma/schema.prisma)
 * actually apply. This is the enforcement layer BEHIND the app's own
 * `tenantId` filters, not a replacement for them — every query still
 * passes tenantId explicitly too, exactly as before.
 *
 * `tenants`, `users`, and `sessions` are not RLS-protected (see the
 * migration's header comment on why) — this helper is only needed around
 * queries against the other, tenant-scoped tables. Every call site that
 * has a `tx` in scope already went through this; use `tx.model...`
 * there instead of the plain `prisma.model...`.
 */
export async function withTenantScope<T>(
  tenantId: string,
  fn: (tx: Prisma.TransactionClient) => Promise<T>
): Promise<T> {
  return prisma.$transaction(async (tx) => {
    await tx.$executeRaw`SELECT set_config('app.tenant_id', ${tenantId}, true)`;
    return fn(tx);
  });
}
