import Link from "next/link";
import { PlusIcon, ReceiptTextIcon, WalletIcon, BoxesIcon, TriangleAlertIcon } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Badge } from "@/components/ui/badge";
import { withTenantScope } from "@/lib/tenant-db";
import { requireSession } from "@/lib/auth";
import { formatCurrency } from "@/lib/invoice-calculations";

// clothing.shop.com/dashboard -> rewritten by middleware.ts to /clothing/dashboard
// -> resolved here via the [subdomain] dynamic segment.
export default async function TenantDashboardPage() {
  const { tenant } = await requireSession();

  const [invoiceCount, revenueAgg, inventoryItems, recentInvoices] = await Promise.all([
    withTenantScope(tenant.id, (tx) => tx.invoice.count({ where: { tenantId: tenant.id } })),
    withTenantScope(tenant.id, (tx) =>
      tx.invoice.aggregate({ where: { tenantId: tenant.id }, _sum: { totalAmount: true } })
    ),
    withTenantScope(tenant.id, (tx) =>
      tx.inventoryItem.findMany({
        where: { tenantId: tenant.id, isActive: true, isStockTracked: true },
        select: { currentStock: true, reorderLevel: true, purchasePrice: true },
      })
    ),
    withTenantScope(tenant.id, (tx) =>
      tx.invoice.findMany({
        where: { tenantId: tenant.id },
        orderBy: { invoiceDate: "desc" },
        take: 5,
        include: { customer: { select: { name: true } } },
      })
    ),
  ]);

  const inventoryValue = inventoryItems.reduce(
    (sum, item) => sum + Number(item.currentStock) * Number(item.purchasePrice),
    0
  );
  const lowStockCount = inventoryItems.filter(
    (item) => Number(item.currentStock) <= Number(item.reorderLevel)
  ).length;
  const totalRevenue = Number(revenueAgg._sum.totalAmount ?? 0);

  return (
    <div className="flex flex-col gap-6 p-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight">{tenant.businessName}</h1>
          <p className="text-sm text-muted-foreground">Here&apos;s how your shop is doing.</p>
        </div>
        <div className="flex gap-2">
          <Button variant="outline" nativeButton={false} render={<Link href="/dashboard/inventory" />}>
            <BoxesIcon className="size-4" />
            Inventory
          </Button>
          <Button nativeButton={false} render={<Link href="/invoices/new" />}>
            <PlusIcon className="size-4" />
            New Invoice
          </Button>
        </div>
      </div>

      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <StatCard label="Total invoices" value={String(invoiceCount)} icon={ReceiptTextIcon} />
        <StatCard label="Total revenue" value={formatCurrency(totalRevenue, tenant.currency)} icon={WalletIcon} />
        <StatCard label="Inventory value" value={formatCurrency(inventoryValue, tenant.currency)} icon={BoxesIcon} />
        <StatCard
          label="Low stock items"
          value={String(lowStockCount)}
          icon={TriangleAlertIcon}
          emphasize={lowStockCount > 0}
        />
      </div>

      <Card>
        <CardHeader>
          <CardTitle>Recent invoices</CardTitle>
          <CardDescription>The last {recentInvoices.length || ""} invoices billed at your shop.</CardDescription>
        </CardHeader>
        <CardContent>
          {recentInvoices.length === 0 ? (
            <div className="flex flex-col items-center gap-3 py-10 text-center">
              <p className="text-sm text-muted-foreground">No invoices yet.</p>
              <Button size="sm" nativeButton={false} render={<Link href="/invoices/new" />}>
                <PlusIcon className="size-4" />
                Create your first invoice
              </Button>
            </div>
          ) : (
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Invoice</TableHead>
                  <TableHead>Customer</TableHead>
                  <TableHead>Status</TableHead>
                  <TableHead className="text-right">Amount</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {recentInvoices.map((invoice) => (
                  <TableRow key={invoice.id}>
                    <TableCell className="font-medium">{invoice.invoiceNumber}</TableCell>
                    <TableCell className="text-muted-foreground">
                      {invoice.customer?.name ?? "Walk-in customer"}
                    </TableCell>
                    <TableCell>
                      <Badge variant={invoice.paymentStatus === "PAID" ? "default" : "secondary"}>
                        {invoice.paymentStatus}
                      </Badge>
                    </TableCell>
                    <TableCell className="text-right">{formatCurrency(Number(invoice.totalAmount), tenant.currency)}</TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          )}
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
