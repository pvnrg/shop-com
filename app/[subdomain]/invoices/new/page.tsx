import Link from "next/link";
import { ArrowLeftIcon } from "lucide-react";
import { withTenantScope } from "@/lib/tenant-db";
import { requireSession } from "@/lib/auth";
import { Button } from "@/components/ui/button";
import { InvoiceForm, type CustomerOption, type InventoryItemOption } from "./InvoiceForm";

export default async function NewInvoicePage() {
  // requireSession() resolves the tenant the same way every other
  // protected page does (from the request Host header, cache()-wrapped)
  // and redirects to /login if there's no valid session — replaces what
  // used to be a separate, auth-blind prisma.tenant.findUnique() by route
  // param here.
  const { tenant } = await requireSession();

  const [inventoryItemsRaw, customersRaw] = await Promise.all([
    withTenantScope(tenant.id, (tx) =>
      tx.inventoryItem.findMany({
        where: { tenantId: tenant.id, isActive: true },
        orderBy: { itemName: "asc" },
        select: {
          id: true,
          sku: true,
          itemName: true,
          hsnSacCode: true,
          unit: true,
          sellingPrice: true,
          gstRate: true,
          currentStock: true,
          isStockTracked: true,
        },
      })
    ),
    withTenantScope(tenant.id, (tx) =>
      tx.customer.findMany({
        where: { tenantId: tenant.id, isActive: true },
        orderBy: { name: "asc" },
        select: { id: true, name: true, phone: true, stateCode: true },
      })
    ),
  ]);

  // Prisma's Decimal instances can't cross the Server -> Client Component
  // boundary (not plain-JSON-serializable) — convert to numbers here.
  const inventoryItems: InventoryItemOption[] = inventoryItemsRaw.map((item) => ({
    id: item.id,
    sku: item.sku,
    itemName: item.itemName,
    hsnSacCode: item.hsnSacCode,
    unit: item.unit,
    sellingPrice: Number(item.sellingPrice),
    gstRate: Number(item.gstRate),
    currentStock: Number(item.currentStock),
    isStockTracked: item.isStockTracked,
  }));

  const customers: CustomerOption[] = customersRaw;

  return (
    <div className="flex h-screen flex-col bg-muted/20">
      <header className="flex items-center gap-3 border-b bg-background px-4 py-3">
        <Button
          variant="ghost"
          size="icon-sm"
          nativeButton={false}
          render={<Link href="/dashboard" aria-label="Back to dashboard" />}
        >
          <ArrowLeftIcon className="size-4" />
        </Button>
        <div>
          <h1 className="text-base font-semibold leading-tight">New Invoice</h1>
          <p className="text-xs text-muted-foreground">{tenant.businessName}</p>
        </div>
      </header>
      <div className="min-h-0 flex-1 p-4">
        <div className="h-full overflow-hidden rounded-xl bg-background ring-1 ring-foreground/10">
          <InvoiceForm inventoryItems={inventoryItems} customers={customers} storeStateCode={tenant.stateCode} />
        </div>
      </div>
    </div>
  );
}
