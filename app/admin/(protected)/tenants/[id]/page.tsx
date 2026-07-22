import { notFound } from "next/navigation";
import { prisma } from "@/lib/prisma";
import { withTenantScope } from "@/lib/tenant-db";
import { TenantDetailView, type TeamMemberRow, type TenantActivityRow } from "./TenantDetailView";

const RECENT_ACTIVITY_LIMIT = 20;

// shop.com/admin/tenants/[id] — a single tenant's profile, team, and its
// own audit log, viewed by a superadmin rather than that tenant's owner.
// The team query hits `users` directly (no RLS on that table — see
// prisma/schema.prisma's header), but the audit log query still goes
// through withTenantScope() for this specific tenant: audit_logs IS
// RLS-protected, so this is the same safe per-tenant pattern the rest of
// the app uses, just invoked from an admin context instead of a tenant's
// own request.
export default async function AdminTenantDetailPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;

  const tenant = await prisma.tenant.findUnique({ where: { id } });
  if (!tenant) notFound();

  const [team, activity] = await Promise.all([
    prisma.user.findMany({
      where: { tenantId: id },
      orderBy: { createdAt: "asc" },
      select: { id: true, firstName: true, lastName: true, email: true, role: true, isActive: true, lastLoginAt: true },
    }),
    withTenantScope(id, (tx) =>
      tx.auditLog.findMany({
        where: { tenantId: id },
        orderBy: { createdAt: "desc" },
        take: RECENT_ACTIVITY_LIMIT,
        include: { actorUser: { select: { firstName: true, lastName: true, email: true } } },
      })
    ),
  ]);

  const teamRows: TeamMemberRow[] = team.map((u) => ({
    id: u.id,
    name: `${u.firstName} ${u.lastName ?? ""}`.trim(),
    email: u.email,
    role: u.role,
    isActive: u.isActive,
    lastLoginAt: u.lastLoginAt?.toISOString() ?? null,
  }));

  const activityRows: TenantActivityRow[] = activity.map((log) => ({
    id: log.id,
    action: log.action,
    description: log.description,
    createdAt: log.createdAt.toISOString(),
    actorName: log.actorUser ? `${log.actorUser.firstName} ${log.actorUser.lastName ?? ""}`.trim() : null,
  }));

  return (
    <TenantDetailView
      tenant={{
        id: tenant.id,
        businessName: tenant.businessName,
        subdomain: tenant.subdomain,
        gstin: tenant.gstin,
        phone: tenant.phone,
        email: tenant.email,
        isActive: tenant.isActive,
        subscriptionPlan: tenant.subscriptionPlan,
        subscriptionStatus: tenant.subscriptionStatus,
        trialEndsAt: tenant.trialEndsAt?.toISOString() ?? null,
        createdAt: tenant.createdAt.toISOString(),
      }}
      team={teamRows}
      activity={activityRows}
    />
  );
}
