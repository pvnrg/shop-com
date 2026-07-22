import { requireSession } from "@/lib/auth";
import { CustomersDashboard } from "./CustomersDashboard";
import { getCustomers } from "./actions";

// clothing.shop.com/dashboard/customers — tenant is resolved server-side
// from the request Host header inside getCustomers() (see
// lib/get-current-tenant.ts), not from this route's [subdomain] param.
// Needs its own requireSession() too, same reason as every other
// protected segment — see lib/auth.ts.
const MANAGER_ROLES = ["OWNER", "BILLING_MANAGER"];

export default async function CustomersPage() {
  const { user } = await requireSession();
  const result = await getCustomers();

  return result.success ? (
    <CustomersDashboard initialCustomers={result.customers} canRemove={MANAGER_ROLES.includes(user.role)} />
  ) : (
    <p className="p-6 text-sm text-destructive">{result.error}</p>
  );
}
