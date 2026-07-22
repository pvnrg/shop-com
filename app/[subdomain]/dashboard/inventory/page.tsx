import { requireSession } from "@/lib/auth";
import { InventoryDashboard } from "./InventoryDashboard";
import { getInventoryItems } from "./actions";
import { getSuppliers } from "../suppliers/actions";

// clothing.shop.com/dashboard/inventory — tenant is resolved server-side
// from the request Host header inside getInventoryItems() (via
// lib/get-current-tenant.ts), not from this route's [subdomain] param, so
// the same scoping guarantee holds whether this data is read here on
// first load or re-fetched from the client after a mutation. Needs its
// own requireSession() too, same reason as every other protected segment
// — see lib/auth.ts.
const MANAGER_ROLES = ["OWNER", "BILLING_MANAGER"];

export default async function InventoryPage() {
  const { user, tenant } = await requireSession();
  const canManage = MANAGER_ROLES.includes(user.role);

  // Suppliers only matter for the "Adjust stock" modal's supplier picker,
  // which is itself manager+ only (see adjustStock() in actions.ts) — skip
  // the fetch entirely for a CASHIER rather than making a call that
  // getSuppliers() would just reject.
  const [result, suppliersResult] = await Promise.all([
    getInventoryItems(),
    canManage ? getSuppliers() : Promise.resolve({ success: true as const, suppliers: [] }),
  ]);

  return result.success ? (
    <InventoryDashboard
      initialItems={result.items}
      suppliers={suppliersResult.success ? suppliersResult.suppliers : []}
      canManage={canManage}
      defaultStockTracked={tenant.businessType === "PRODUCT"}
    />
  ) : (
    <p className="p-6 text-sm text-destructive">{result.error}</p>
  );
}
