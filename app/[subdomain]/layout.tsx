import type { ReactNode } from "react";
import { requireCurrentTenant } from "@/lib/get-current-tenant";
import { CurrencyProvider } from "@/lib/currency-context";
import { getCurrentSession } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { ImpersonationBanner } from "./ImpersonationBanner";

// Tenant check for this whole subtree. Next.js's App Router fetches data
// for every matched layout AND the page in parallel rather than waiting
// on each parent first, so this does NOT make it safe for nested
// layouts/pages to assume a valid tenant and skip their own check —
// they still need to call requireCurrentTenant() (or getCurrentTenant())
// themselves. What this DOES guarantee is that the query itself only
// runs once per request: getCurrentTenant() is cache()-wrapped, so every
// one of those nested calls resolves the already-fetched result instead
// of hitting Postgres again.
export default async function TenantLayout({ children }: { children: ReactNode }) {
  const [tenant, session] = await Promise.all([requireCurrentTenant(), getCurrentSession()]);

  // Rendered at this outermost level (not dashboard/layout.tsx) so the
  // banner shows on /invoices/** too, not just /dashboard/** — see
  // app/admin/(protected)/tenants/[id]/actions.ts startImpersonation().
  const impersonatingAdmin = session?.impersonatedByUserId
    ? await prisma.user.findUnique({ where: { id: session.impersonatedByUserId }, select: { firstName: true } })
    : null;

  return (
    <CurrencyProvider currency={tenant.currency}>
      {impersonatingAdmin && session && (
        <ImpersonationBanner impersonatedName={session.user.firstName} adminName={impersonatingAdmin.firstName} />
      )}
      {children}
    </CurrencyProvider>
  );
}
