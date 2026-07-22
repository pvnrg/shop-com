import Link from "next/link";
import { StoreIcon, TriangleAlertIcon, UsersIcon } from "lucide-react";
import { prisma } from "@/lib/prisma";
import { withTenantScope } from "@/lib/tenant-db";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";

// Cap on how many tenants get looped for the activity feed below. audit_logs
// is RLS-protected, so there's no single "all tenants" query possible
// without either a bypass-RLS DB role (a bigger security surface — see the
// conversation this was scoped from) or this loop-per-tenant approach. Fine
// at dozens-to-low-hundreds of tenants; if the platform outgrows that, this
// is the first place to revisit (e.g. a summary table updated on write,
// rather than fanning out a read per tenant on every admin page load).
const MAX_TENANTS_FOR_FEED = 50;
const ENTRIES_PER_TENANT = 5;
const FEED_LIMIT = 30;

export default async function AdminHomePage() {
  const [totalTenants, activeTenants, trialingTenants, recentTenants] = await Promise.all([
    prisma.tenant.count(),
    prisma.tenant.count({ where: { isActive: true } }),
    prisma.tenant.count({ where: { subscriptionStatus: "TRIALING" } }),
    prisma.tenant.findMany({
      orderBy: { updatedAt: "desc" },
      take: MAX_TENANTS_FOR_FEED,
      select: { id: true, businessName: true, subdomain: true },
    }),
  ]);

  const perTenantActivity = await Promise.all(
    recentTenants.map((tenant) =>
      withTenantScope(tenant.id, (tx) =>
        tx.auditLog.findMany({
          where: { tenantId: tenant.id },
          orderBy: { createdAt: "desc" },
          take: ENTRIES_PER_TENANT,
          include: { actorUser: { select: { firstName: true, lastName: true } } },
        })
      ).then((logs) => logs.map((log) => ({ ...log, tenantName: tenant.businessName, tenantSubdomain: tenant.subdomain })))
    )
  );

  const feed = perTenantActivity
    .flat()
    .sort((a, b) => b.createdAt.getTime() - a.createdAt.getTime())
    .slice(0, FEED_LIMIT);

  return (
    <div className="flex flex-col gap-6 p-6">
      <div>
        <h1 className="text-2xl font-semibold tracking-tight">Platform activity</h1>
        <p className="text-sm text-muted-foreground">What&apos;s happening across every shop.</p>
      </div>

      <div className="grid gap-4 sm:grid-cols-3">
        <StatCard label="Total shops" value={String(totalTenants)} icon={StoreIcon} />
        <StatCard label="Active shops" value={String(activeTenants)} icon={UsersIcon} />
        <StatCard
          label="On trial"
          value={String(trialingTenants)}
          icon={TriangleAlertIcon}
          emphasize={trialingTenants > 0}
        />
      </div>

      <Card>
        <CardHeader>
          <CardTitle>Recent activity</CardTitle>
          <CardDescription>
            Latest {feed.length} events across the {recentTenants.length} most recently active shops.
          </CardDescription>
        </CardHeader>
        <CardContent className="overflow-x-auto">
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>When</TableHead>
                <TableHead>Shop</TableHead>
                <TableHead>Who</TableHead>
                <TableHead>Details</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {feed.length === 0 ? (
                <TableRow>
                  <TableCell colSpan={4} className="h-24 text-center text-muted-foreground">
                    No activity yet.
                  </TableCell>
                </TableRow>
              ) : (
                feed.map((entry) => (
                  <TableRow key={entry.id}>
                    <TableCell className="whitespace-nowrap text-muted-foreground">
                      {entry.createdAt.toLocaleString("en-IN")}
                    </TableCell>
                    <TableCell className="font-medium">
                      <Link href={`/admin/tenants/${entry.tenantId}`} className="hover:underline">
                        {entry.tenantName}
                      </Link>
                    </TableCell>
                    <TableCell className="text-muted-foreground">
                      {entry.actorUser ? `${entry.actorUser.firstName} ${entry.actorUser.lastName ?? ""}`.trim() : "System"}
                    </TableCell>
                    <TableCell>
                      <div className="flex items-center gap-2">
                        <Badge variant="secondary">{entry.action}</Badge>
                        <span className="text-sm">{entry.description}</span>
                      </div>
                    </TableCell>
                  </TableRow>
                ))
              )}
            </TableBody>
          </Table>
        </CardContent>
      </Card>
    </div>
  );
}

function StatCard({
  label,
  value,
  icon: Icon,
  emphasize,
}: {
  label: string;
  value: string;
  icon: React.ComponentType<{ className?: string }>;
  emphasize?: boolean;
}) {
  return (
    <Card>
      <CardContent className="flex items-center gap-3">
        <div
          className={`flex size-10 items-center justify-center rounded-lg ${
            emphasize ? "bg-destructive/10 text-destructive" : "bg-primary/10 text-primary"
          }`}
        >
          <Icon className="size-5" />
        </div>
        <div>
          <p className="text-xs text-muted-foreground">{label}</p>
          <p className={`text-xl font-semibold ${emphasize ? "text-destructive" : ""}`}>{value}</p>
        </div>
      </CardContent>
    </Card>
  );
}
