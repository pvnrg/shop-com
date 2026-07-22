"use client";

import { useState, useTransition, type FormEvent } from "react";
import { toast } from "sonner";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { formatCurrency } from "@/lib/invoice-calculations";
import { useCurrency } from "@/lib/currency-context";
import { paymentMethods, recordPaymentSchema } from "@/lib/validations/invoice";
import { recordPayment, type InvoiceDetail } from "./actions";

const PAYMENT_METHOD_LABELS: Record<(typeof paymentMethods)[number], string> = {
  CASH: "Cash",
  CARD: "Card",
  UPI: "UPI",
  BANK_TRANSFER: "Bank Transfer",
  CHEQUE: "Cheque",
};

type RecordPaymentModalProps = {
  invoice: InvoiceDetail;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onSaved: (invoice: InvoiceDetail) => void;
};

export function RecordPaymentModal({ invoice, open, onOpenChange, onSaved }: RecordPaymentModalProps) {
  const currency = useCurrency();
  const [isSaving, startSaving] = useTransition();
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [paymentMethod, setPaymentMethod] = useState<(typeof paymentMethods)[number]>("CASH");

  function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const formData = new FormData(event.currentTarget);
    const raw = { ...Object.fromEntries(formData), invoiceId: invoice.id, paymentMethod };

    const parsed = recordPaymentSchema.safeParse(raw);
    if (!parsed.success) {
      const fieldErrors: Record<string, string> = {};
      for (const issue of parsed.error.issues) {
        const key = String(issue.path[0]);
        if (!fieldErrors[key]) fieldErrors[key] = issue.message;
      }
      setErrors(fieldErrors);
      return;
    }
    if (parsed.data.amount > invoice.balanceDue) {
      setErrors({ amount: `Can't exceed the balance due (${formatCurrency(invoice.balanceDue, currency)}).` });
      return;
    }
    setErrors({});

    startSaving(async () => {
      const result = await recordPayment(parsed.data);
      if (!result.success) {
        toast.error(result.error);
        return;
      }
      toast.success(`Payment of ${formatCurrency(parsed.data.amount, currency)} recorded`);
      onSaved(result.invoice);
      onOpenChange(false);
    });
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-sm">
        <form onSubmit={handleSubmit}>
          <DialogHeader>
            <DialogTitle>Record payment</DialogTitle>
            <DialogDescription>Balance due: {formatCurrency(invoice.balanceDue, currency)}</DialogDescription>
          </DialogHeader>

          <div className="grid gap-3 py-4">
            <div className="flex flex-col gap-1.5">
              <Label htmlFor="amount">Amount</Label>
              <Input
                id="amount"
                name="amount"
                type="number"
                step="any"
                min={0}
                max={invoice.balanceDue}
                defaultValue={invoice.balanceDue}
                aria-invalid={!!errors.amount}
              />
              {errors.amount && <p className="text-xs text-destructive">{errors.amount}</p>}
            </div>

            <div className="flex flex-col gap-1.5">
              <Label htmlFor="record-payment-method">Method</Label>
              {/* Native <select>, not the Base UI Select component — see
                  ItemFormModal.tsx for why. */}
              <select
                id="record-payment-method"
                value={paymentMethod}
                onChange={(e) => setPaymentMethod(e.target.value as (typeof paymentMethods)[number])}
                className="h-8 w-full rounded-lg border border-input bg-transparent px-2.5 text-sm outline-none transition-colors focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50 dark:bg-input/30"
              >
                {paymentMethods.map((method) => (
                  <option key={method} value={method}>
                    {PAYMENT_METHOD_LABELS[method]}
                  </option>
                ))}
              </select>
            </div>

            <div className="flex flex-col gap-1.5">
              <Label htmlFor="referenceNo">Reference no. (optional)</Label>
              <Input id="referenceNo" name="referenceNo" placeholder="Transaction / cheque no." />
            </div>
          </div>

          <DialogFooter>
            <Button type="button" variant="outline" onClick={() => onOpenChange(false)}>
              Cancel
            </Button>
            <Button type="submit" disabled={isSaving}>
              {isSaving ? "Saving…" : "Record payment"}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
