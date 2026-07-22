import { notFound } from "next/navigation";
import { withTenantScope } from "@/lib/tenant-db";
import { requireCurrentTenant } from "@/lib/get-current-tenant";
import { formatCurrency } from "@/lib/invoice-calculations";

// clothing.shop.com/i/[token] — the ONE page in this app that is
// deliberately public: a customer opens this link (shared via SMS/
// WhatsApp, see lib/sms.ts) without ever signing in. Looked up by
// Invoice.publicToken, not the invoice's own id — see that field's comment
// in schema.prisma for why. Uses requireCurrentTenant() (tenant existence
// only) rather than requireSession(), and still routes the query through
// withTenantScope() so Postgres RLS is enforced exactly like every
// authenticated page — the only thing skipped here is the login check.
export default async function PublicInvoicePage({
  params,
}: {
  params: Promise<{ token: string }>;
}) {
  const { token } = await params;
  const tenant = await requireCurrentTenant();

  const invoice = await withTenantScope(tenant.id, (tx) =>
    tx.invoice.findFirst({
      where: { publicToken: token, tenantId: tenant.id },
      include: { items: true, customer: true, payments: true },
    })
  );
  if (!invoice) notFound();

  const isCancelled = invoice.status === "CANCELLED";
  const paymentMethodsUsed = [...new Set(invoice.payments.map((p) => p.paymentMethod))];

  return (
    <div className="mx-auto flex min-h-screen max-w-xl flex-col gap-6 p-4 text-sm sm:p-8">
      <header className="flex items-start justify-between gap-3">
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
        </div>
      </header>

      {isCancelled && (
        <p className="rounded-lg border border-destructive/30 bg-destructive/10 px-3 py-2 text-xs font-medium text-destructive">
          This invoice was cancelled — it is no longer a valid bill.
        </p>
      )}

      {invoice.customer && (
        <section>
          <h2 className="text-xs font-medium uppercase text-muted-foreground">Bill to</h2>
          <p>{invoice.customer.name}</p>
        </section>
      )}

      <div className="overflow-x-auto rounded-lg border">
        <table className="w-full min-w-[420px] border-collapse text-left">
          <thead>
            <tr className="border-b bg-muted/30">
              <th className="p-2">Item</th>
              <th className="p-2 text-right">Qty</th>
              <th className="p-2 text-right">Price</th>
              <th className="p-2 text-right">Total</th>
            </tr>
          </thead>
          <tbody>
            {invoice.items.map((item) => (
              <tr key={item.id} className="border-b last:border-0">
                <td className="p-2">{item.itemName}</td>
                <td className="p-2 text-right">{item.quantity.toString()}</td>
                <td className="p-2 text-right">{formatCurrency(Number(item.unitPrice), tenant.currency)}</td>
                <td className="p-2 text-right">{formatCurrency(Number(item.lineTotal), tenant.currency)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      <dl className="ml-auto w-full max-w-64 space-y-1 sm:w-64">
        <SummaryLine label="Taxable Value" value={formatCurrency(Number(invoice.taxableAmount), tenant.currency)} />
        <SummaryLine label="Tax" value={formatCurrency(Number(invoice.cgstAmount) + Number(invoice.sgstAmount) + Number(invoice.igstAmount), tenant.currency)} />
        <SummaryLine label="Grand Total" value={formatCurrency(Number(invoice.totalAmount), tenant.currency)} emphasize />
        <SummaryLine label="Amount Received" value={formatCurrency(Number(invoice.amountPaid), tenant.currency)} />
        <SummaryLine
          label="Balance Due"
          value={formatCurrency(Number(invoice.balanceDue), tenant.currency)}
          emphasize={Number(invoice.balanceDue) > 0}
        />
      </dl>

      {paymentMethodsUsed.length > 0 && (
        <p className="text-right text-xs text-muted-foreground">
          Paid via {paymentMethodsUsed.map((m) => PAYMENT_METHOD_LABELS[m] ?? m).join(", ")}
        </p>
      )}

      <p className="mt-auto pt-6 text-center text-xs text-muted-foreground">
        Issued by {tenant.businessName}
      </p>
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
