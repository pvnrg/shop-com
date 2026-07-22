import { notFound } from "next/navigation";
import { requireSession } from "@/lib/auth";
import { CustomerStatementView } from "./CustomerStatementView";
import { getCustomerStatement } from "./actions";

// clothing.shop.com/dashboard/customers/[id] — a customer's statement:
// profile, current outstanding balance, every invoice billed to them, and
// a chronological activity feed of invoices + payments.
export default async function CustomerStatementPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  await requireSession();

  const result = await getCustomerStatement(id);
  if (!result.success) {
    if (result.error === "Customer not found.") notFound();
    return <p className="p-6 text-sm text-destructive">{result.error}</p>;
  }

  return <CustomerStatementView statement={result.statement} />;
}
