import { prisma } from "@/lib/prisma";
import { TenantsTable } from "./TenantsTable";

// shop.com/admin/tenants — every tenant on the platform, regardless of
// active/inactive status. tenants is one of the tables deliberately
// excluded from RLS (see prisma/schema.prisma's header) precisely so a
// cross-tenant query like this can run as a plain, unscoped Prisma call.
export default async function AdminTenantsPage() {
  const tenants = await prisma.tenant.findMany({
    orderBy: { createdAt: "desc" },
    include: {
      users: {
        where: { role: "OWNER" },
        take: 1,
        select: { firstName: true, lastName: true, email: true },
      },
    },
  });

  const rows = tenants.map((tenant) => ({
    id: tenant.id,
    businessName: tenant.businessName,
    subdomain: tenant.subdomain,
    isActive: tenant.isActive,
    subscriptionPlan: tenant.subscriptionPlan,
    subscriptionStatus: tenant.subscriptionStatus,
    createdAt: tenant.createdAt.toISOString(),
    ownerName: tenant.users[0] ? `${tenant.users[0].firstName} ${tenant.users[0].lastName ?? ""}`.trim() : null,
    ownerEmail: tenant.users[0]?.email ?? null,
  }));

  return (
    <div className="flex flex-col gap-6 p-6">
      <div>
        <h1 className="text-2xl font-semibold tracking-tight">Shops</h1>
        <p className="text-sm text-muted-foreground">Every business registered on the platform.</p>
      </div>
      <TenantsTable tenants={rows} />
    </div>
  );
}
