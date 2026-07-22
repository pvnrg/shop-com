import { requireOwnerSession } from "@/lib/auth";
import { withTenantScope } from "@/lib/tenant-db";
import { AuditLogDashboard } from "./AuditLogDashboard";
import type { AuditLogRow } from "./types";

// clothing.shop.com/dashboard/audit-log — OWNER-only (see lib/auth.ts
// requireOwnerSession()). Most recent 300 entries only: this is a review
// trail for "what changed recently," not a compliance export, so an
// unbounded/paginated query isn't worth the complexity yet — see
// CustomersDashboard/InventoryDashboard for the same "fetch once, filter
// client-side" shape used elsewhere in this app.
const MAX_ENTRIES = 300;

export default async function AuditLogPage() {
  const { tenant } = await requireOwnerSession();

  const logs = await withTenantScope(tenant.id, (tx) =>
    tx.auditLog.findMany({
      where: { tenantId: tenant.id },
      orderBy: { createdAt: "desc" },
      take: MAX_ENTRIES,
      include: { actorUser: { select: { firstName: true, lastName: true, email: true } } },
    })
  );

  const rows: AuditLogRow[] = logs.map((log) => ({
    id: log.id,
    action: log.action,
    description: log.description,
    entityType: log.entityType,
    createdAt: log.createdAt.toISOString(),
    actorName: log.actorUser ? `${log.actorUser.firstName} ${log.actorUser.lastName ?? ""}`.trim() : null,
    actorEmail: log.actorUser?.email ?? null,
  }));

  return (
    <div className="flex flex-col gap-6 p-6">
      <div>
        <h1 className="text-2xl font-semibold tracking-tight">Audit log</h1>
        <p className="text-sm text-muted-foreground">
          Recent activity across your shop — logins, team changes, and business activity.
        </p>
      </div>

      <AuditLogDashboard entries={rows} />
    </div>
  );
}
