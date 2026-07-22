"use client";

import { useState, useTransition } from "react";
import { LinkIcon, MessageSquareIcon, PrinterIcon, ShareIcon } from "lucide-react";
import { toast } from "sonner";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { formatCurrency } from "@/lib/invoice-calculations";
import { useCurrency } from "@/lib/currency-context";
import { RecordPaymentModal } from "./RecordPaymentModal";
import { CancelInvoiceModal } from "./CancelInvoiceModal";
import { sendInvoiceLink, type InvoiceDetail as InvoiceDetailData } from "./actions";

const STATUS_VARIANT: Record<string, "default" | "secondary" | "destructive"> = {
  ISSUED: "default",
  DRAFT: "secondary",
  CANCELLED: "destructive",
};

const PAYMENT_VARIANT: Record<string, "default" | "secondary" | "destructive"> = {
  PAID: "default",
  PARTIAL: "secondary",
  UNPAID: "destructive",
};

const PAYMENT_METHOD_LABELS: Record<string, string> = {
  CASH: "Cash",
  CARD: "Card",
  UPI: "UPI",
  BANK_TRANSFER: "Bank Transfer",
  CHEQUE: "Cheque",
};

export function InvoiceDetail({
  initialInvoice,
  canCancel,
}: {
  initialInvoice: InvoiceDetailData;
  canCancel: boolean;
}) {
  const currency = useCurrency();
  const [invoice, setInvoice] = useState(initialInvoice);
  const [paymentModalOpen, setPaymentModalOpen] = useState(false);
  const [cancelModalOpen, setCancelModalOpen] = useState(false);
  const [isSendingLink, startSendingLink] = useTransition();

  function handleCopyLink() {
    const url = `${window.location.origin}/i/${invoice.publicToken}`;
    navigator.clipboard
      .writeText(url)
      .then(() => toast.success("Invoice link copied"))
      .catch(() => toast.error("Couldn't copy the link — copy it from the address bar instead."));
  }

  function handleSendSms() {
    if (!invoice.customerPhone) {
      toast.error("This invoice has no customer phone number on file.");
      return;
    }
    startSendingLink(async () => {
      const result = await sendInvoiceLink(invoice.id);
      if (!result.success) {
        toast.error(result.error);
        return;
      }
      toast.success("Invoice link sent via SMS");
    });
  }

  const isCancelled = invoice.status === "CANCELLED";

  return (
    <div className="flex flex-col gap-6 p-6">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <div className="flex items-center gap-2">
            <h1 className="text-2xl font-semibold tracking-tight">{invoice.invoiceNumber}</h1>
            <Badge variant={STATUS_VARIANT[invoice.status] ?? "secondary"}>{invoice.status}</Badge>
            <Badge variant={PAYMENT_VARIANT[invoice.paymentStatus] ?? "secondary"}>{invoice.paymentStatus}</Badge>
          </div>
          <p className="text-sm text-muted-foreground">
            {new Date(invoice.invoiceDate).toLocaleDateString("en-IN")} ·{" "}
            {invoice.customerName ?? "Walk-in customer"}
            {invoice.customerPhone ? ` · ${invoice.customerPhone}` : ""}
          </p>
        </div>
        <div className="flex gap-2">
          <Button type="button" variant="outline" nativeButton={false} render={<a href={`/invoices/${invoice.id}/print`} />}>
            <PrinterIcon className="size-4" />
            Print
          </Button>
          <DropdownMenu>
            <DropdownMenuTrigger render={<Button type="button" variant="outline" />}>
              <ShareIcon className="size-4" />
              Share
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end">
              <DropdownMenuItem onClick={handleCopyLink}>
                <LinkIcon className="size-4" />
                Copy link
              </DropdownMenuItem>
              <DropdownMenuItem disabled={isSendingLink || !invoice.customerPhone} onClick={handleSendSms}>
                <MessageSquareIcon className="size-4" />
                {isSendingLink ? "Sending…" : "Send SMS to customer"}
              </DropdownMenuItem>
            </DropdownMenuContent>
          </DropdownMenu>
          {!isCancelled && invoice.balanceDue > 0 && (
            <Button type="button" onClick={() => setPaymentModalOpen(true)}>
              Record payment
            </Button>
          )}
          {!isCancelled && canCancel && (
            <Button type="button" variant="destructive" onClick={() => setCancelModalOpen(true)}>
              Cancel invoice
            </Button>
          )}
        </div>
      </div>

      <div className="grid gap-4 sm:grid-cols-3">
        <SummaryCard label="Total" value={formatCurrency(invoice.totalAmount, currency)} />
        <SummaryCard label="Amount received" value={formatCurrency(invoice.amountPaid, currency)} />
        <SummaryCard label="Balance due" value={formatCurrency(invoice.balanceDue, currency)} emphasize={invoice.balanceDue > 0} />
      </div>

      <Card>
        <CardHeader>
          <CardTitle>Items</CardTitle>
        </CardHeader>
        <CardContent className="overflow-x-auto">
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Item</TableHead>
                <TableHead className="text-right">Qty</TableHead>
                <TableHead className="text-right">Price</TableHead>
                <TableHead className="text-right">Line total</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {invoice.items.map((item) => (
                <TableRow key={item.id}>
                  <TableCell className="font-medium">{item.itemName}</TableCell>
                  <TableCell className="text-right">{item.quantity}</TableCell>
                  <TableCell className="text-right">{formatCurrency(item.unitPrice, currency)}</TableCell>
                  <TableCell className="text-right">{formatCurrency(item.lineTotal, currency)}</TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>Payments</CardTitle>
          <CardDescription>Every payment recorded against this invoice, most recent first.</CardDescription>
        </CardHeader>
        <CardContent className="overflow-x-auto">
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Date</TableHead>
                <TableHead>Method</TableHead>
                <TableHead>Reference</TableHead>
                <TableHead className="text-right">Amount</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {invoice.payments.length === 0 ? (
                <TableRow>
                  <TableCell colSpan={4} className="h-20 text-center text-muted-foreground">
                    No payments recorded yet.
                  </TableCell>
                </TableRow>
              ) : (
                invoice.payments.map((payment) => (
                  <TableRow key={payment.id}>
                    <TableCell className="text-muted-foreground">
                      {new Date(payment.paidAt).toLocaleString("en-IN")}
                    </TableCell>
                    <TableCell>{PAYMENT_METHOD_LABELS[payment.paymentMethod] ?? payment.paymentMethod}</TableCell>
                    <TableCell className="text-muted-foreground">{payment.referenceNo ?? "—"}</TableCell>
                    <TableCell className="text-right">{formatCurrency(payment.amount, currency)}</TableCell>
                  </TableRow>
                ))
              )}
            </TableBody>
          </Table>
        </CardContent>
      </Card>

      {paymentModalOpen && (
        <RecordPaymentModal
          invoice={invoice}
          open
          onOpenChange={setPaymentModalOpen}
          onSaved={(updated) => setInvoice(updated)}
        />
      )}
      {cancelModalOpen && (
        <CancelInvoiceModal
          invoice={invoice}
          open
          onOpenChange={setCancelModalOpen}
          onCancelled={(updated) => setInvoice(updated)}
        />
      )}
    </div>
  );
}

function SummaryCard({ label, value, emphasize }: { label: string; value: string; emphasize?: boolean }) {
  return (
    <Card>
      <CardContent>
        <p className="text-xs text-muted-foreground">{label}</p>
        <p className={`text-xl font-semibold ${emphasize ? "text-destructive" : ""}`}>{value}</p>
      </CardContent>
    </Card>
  );
}
