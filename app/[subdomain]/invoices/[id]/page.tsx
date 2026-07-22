import { notFound } from "next/navigation";
import { requireSession } from "@/lib/auth";
import { InvoiceDetail } from "./InvoiceDetail";
import { getInvoiceDetail } from "./actions";

// clothing.shop.com/invoices/[id] — the invoice's "home" page: view its
// items and payment history, record a new payment, cancel it, or jump to
// /invoices/[id]/print for the printable copy. Deliberately separate from
// the print route, which fires window.print() on mount and shouldn't also
// carry interactive buttons.
const MANAGER_ROLES = ["OWNER", "BILLING_MANAGER"];

export default async function InvoiceDetailPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const { user } = await requireSession();

  const result = await getInvoiceDetail(id);
  if (!result.success) {
    if (result.error === "Invoice not found.") notFound();
    return <p className="p-6 text-sm text-destructive">{result.error}</p>;
  }

  return <InvoiceDetail initialInvoice={result.invoice} canCancel={MANAGER_ROLES.includes(user.role)} />;
}
