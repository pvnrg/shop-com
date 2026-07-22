import { notFound } from "next/navigation";
import { withTenantScope } from "@/lib/tenant-db";
import { requireSession } from "@/lib/auth";
import { formatCurrency } from "@/lib/invoice-calculations";
import { PrintTrigger } from "./PrintTrigger";

export default async function InvoicePrintPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  const { tenant } = await requireSession();

  const invoice = await withTenantScope(tenant.id, (tx) =>
    tx.invoice.findFirst({
      where: { id, tenantId: tenant.id },
      include: { items: true, customer: true, payments: true },
    })
  );
  if (!invoice) notFound();

  const paymentMethodsUsed = [...new Set(invoice.payments.map((p) => p.paymentMethod))];

  return (
    <div className="mx-auto max-w-2xl p-8 text-sm print:p-0">
      <PrintTrigger />

      <header className="mb-6 flex items-start justify-between">
        <div className="flex items-start gap-3">
          {tenant.logoUrl && (
            // eslint-disable-next-line @next/next/no-img-element
            <img src={tenant.logoUrl} alt="" className="h-12 w-12 shrink-0 object-contain" />
          )}
          <div>
            <h1 className="text-lg font-semibold">{tenant.businessName}</h1>
            {tenant.gstin && <p className="text-muted-foreground">GSTIN: {tenant.gstin}</p>}
            {tenant.addressLine1 && (
              <p className="text-muted-foreground">
                {tenant.addressLine1}
                {tenant.city ? `, ${tenant.city}` : ""}
                {tenant.state ? `, ${tenant.state}` : ""}
              </p>
            )}
          </div>
        </div>
        <div className="text-right">
          <p className="font-medium">Invoice {invoice.invoiceNumber}</p>
          <p className="text-muted-foreground">{invoice.invoiceDate.toLocaleDateString("en-IN")}</p>
          <p className="text-muted-foreground">{invoice.taxType === "INTER_STATE" ? "IGST" : "CGST + SGST"}</p>
        </div>
      </header>

      {invoice.customer && (
        <section className="mb-6">
          <h2 className="text-xs font-medium uppercase text-muted-foreground">Bill to</h2>
          <p>{invoice.customer.name}</p>
          {invoice.customer.phone && <p className="text-muted-foreground">{invoice.customer.phone}</p>}
        </section>
      )}

      <table className="w-full border-collapse text-left">
        <thead>
          <tr className="border-b">
            <th className="py-1">Item</th>
            <th className="py-1">HSN</th>
            <th className="py-1 text-right">Qty</th>
            <th className="py-1 text-right">Price</th>
            <th className="py-1 text-right">Tax</th>
            <th className="py-1 text-right">Total</th>
          </tr>
        </thead>
        <tbody>
          {invoice.items.map((item) => (
            <tr key={item.id} className="border-b">
              <td className="py-1">{item.itemName}</td>
              <td className="py-1">{item.hsnSacCode}</td>
              <td className="py-1 text-right">{item.quantity.toString()}</td>
              <td className="py-1 text-right">{formatCurrency(Number(item.unitPrice), tenant.currency)}</td>
              <td className="py-1 text-right">
                {formatCurrency(
                  Number(item.cgstAmount) + Number(item.sgstAmount) + Number(item.igstAmount),
                  tenant.currency
                )}
              </td>
              <td className="py-1 text-right">{formatCurrency(Number(item.lineTotal), tenant.currency)}</td>
            </tr>
          ))}
        </tbody>
      </table>

      <dl className="ml-auto mt-4 w-64 space-y-1">
        <SummaryLine label="Taxable Value" value={formatCurrency(Number(invoice.taxableAmount), tenant.currency)} />
        <SummaryLine label="Discount" value={formatCurrency(Number(invoice.discountAmount), tenant.currency)} />
        <SummaryLine label="CGST" value={formatCurrency(Number(invoice.cgstAmount), tenant.currency)} />
        <SummaryLine label="SGST" value={formatCurrency(Number(invoice.sgstAmount), tenant.currency)} />
        <SummaryLine label="IGST" value={formatCurrency(Number(invoice.igstAmount), tenant.currency)} />
        <SummaryLine label="Round Off" value={formatCurrency(Number(invoice.roundOff), tenant.currency)} />
        <SummaryLine label="Grand Total" value={formatCurrency(Number(invoice.totalAmount), tenant.currency)} emphasize />
        <SummaryLine label="Amount Received" value={formatCurrency(Number(invoice.amountPaid), tenant.currency)} />
        <SummaryLine
          label="Balance Due"
          value={formatCurrency(Number(invoice.balanceDue), tenant.currency)}
          emphasize={Number(invoice.balanceDue) > 0}
        />
      </dl>

      {paymentMethodsUsed.length > 0 && (
        <p className="mt-2 text-right text-xs text-muted-foreground">
          Paid via {paymentMethodsUsed.map((m) => PAYMENT_METHOD_LABELS[m] ?? m).join(", ")}
        </p>
      )}
    </div>
  );
}

const PAYMENT_METHOD_LABELS: Record<string, string> = {
  CASH: "Cash",
  CARD: "Card",
  UPI: "UPI",
  BANK_TRANSFER: "Bank Transfer",
  CHEQUE: "Cheque",
};

function SummaryLine({ label, value, emphasize }: { label: string; value: string; emphasize?: boolean }) {
  return (
    <div className={`flex justify-between ${emphasize ? "border-t pt-1 text-base font-semibold" : ""}`}>
      <dt className="text-muted-foreground">{label}</dt>
      <dd>{value}</dd>
    </div>
  );
}
