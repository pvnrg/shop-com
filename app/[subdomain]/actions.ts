"use server";

import { destroySession, getCurrentSession } from "@/lib/auth";
import { logAuditEvent } from "@/lib/audit";
import { getRootUrl } from "@/lib/tenant-url";

// Ends an impersonation session (see app/admin/(protected)/tenants/[id]/
// actions.ts startImpersonation()) — the "Return to admin" button in
// ImpersonationBanner.tsx. Lives at the [subdomain] root, not under
// dashboard/, since the banner itself renders in app/[subdomain]/layout.tsx
// and needs to work from anywhere in the tenant subtree, not just
// /dashboard/**.
export async function stopImpersonation(): Promise<{ redirectUrl: string }> {
  const session = await getCurrentSession();

  if (session?.impersonatedByUserId && session.tenantId) {
    await logAuditEvent({
      tenantId: session.tenantId,
      actorUserId: session.impersonatedByUserId,
      action: "SUPERADMIN_IMPERSONATION_ENDED",
      description: `Platform admin ended their impersonation of ${session.user.firstName} ${session.user.lastName ?? ""}`.trim(),
      entityType: "User",
      entityId: session.userId,
    });
  }

  await destroySession();

  // The superadmin's own /admin session cookie lives on the root domain
  // and was never touched by any of this (host-only cookies — see
  // Session's schema comment) — no need to restore anything, just send
  // the browser back there.
  return { redirectUrl: getRootUrl("/admin") };
}
