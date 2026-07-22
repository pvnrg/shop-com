import { requireSession } from "@/lib/auth";
import { InvoicesDashboard } from "./InvoicesDashboard";
import { searchInvoices } from "./actions";

// clothing.shop.com/invoices — lets the shopkeeper look up a bill by
// invoice number or the customer's phone number. Tenant is resolved
// server-side from the request Host header inside searchInvoices(), not
// from this route's [subdomain] param — same pattern as every other
// protected segment.
export default async function InvoicesPage() {
  await requireSession();
  const result = await searchInvoices("");

  return result.success ? (
    <InvoicesDashboard initialInvoices={result.invoices} />
  ) : (
    <p className="p-6 text-sm text-destructive">{result.error}</p>
  );
}
