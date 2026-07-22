import { requireManagerSession } from "@/lib/auth";
import { SuppliersDashboard } from "./SuppliersDashboard";
import { getSuppliers } from "./actions";

// clothing.shop.com/dashboard/suppliers — a directory, not a purchase-
// order workflow: see ItemFormModal.tsx for how receiving stock tags a
// supplier + unit cost onto a normal stock adjustment. Manager+ only (see
// lib/auth.ts requireManagerSession()) — a CASHIER has no use for supplier
// management and getSuppliers() itself now enforces the same check.
export default async function SuppliersPage() {
  await requireManagerSession();
  const result = await getSuppliers();

  return result.success ? (
    <SuppliersDashboard initialSuppliers={result.suppliers} />
  ) : (
    <p className="p-6 text-sm text-destructive">{result.error}</p>
  );
}
