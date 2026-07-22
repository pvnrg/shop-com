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
import { Label } from "@/components/ui/label";
import { Input } from "@/components/ui/input";
import { cancelInvoiceSchema } from "@/lib/validations/invoice";
import { cancelInvoice, type InvoiceDetail } from "./actions";

type CancelInvoiceModalProps = {
  invoice: InvoiceDetail;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onCancelled: (invoice: InvoiceDetail) => void;
};

export function CancelInvoiceModal({ invoice, open, onOpenChange, onCancelled }: CancelInvoiceModalProps) {
  const [isSaving, startSaving] = useTransition();
  const [error, setError] = useState<string | undefined>();

  function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const formData = new FormData(event.currentTarget);
    const parsed = cancelInvoiceSchema.safeParse({ invoiceId: invoice.id, reason: formData.get("reason") });
    if (!parsed.success) {
      setError(parsed.error.issues[0]?.message ?? "A reason is required");
      return;
    }
    setError(undefined);

    startSaving(async () => {
      const result = await cancelInvoice(parsed.data);
      if (!result.success) {
        toast.error(result.error);
        return;
      }
      toast.success(`Invoice ${result.invoice.invoiceNumber} cancelled`);
      onCancelled(result.invoice);
      onOpenChange(false);
    });
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-sm">
        <form onSubmit={handleSubmit}>
          <DialogHeader>
            <DialogTitle>Cancel invoice {invoice.invoiceNumber}?</DialogTitle>
            <DialogDescription>
              This restores stock for every item on the bill and clears any remaining balance owed by the
              customer. It can't be undone.
            </DialogDescription>
          </DialogHeader>

          <div className="py-4">
            <div className="flex flex-col gap-1.5">
              <Label htmlFor="reason">Reason</Label>
              <Input id="reason" name="reason" placeholder="e.g. Billed by mistake" aria-invalid={!!error} />
              {error && <p className="text-xs text-destructive">{error}</p>}
            </div>
          </div>

          <DialogFooter>
            <Button type="button" variant="outline" onClick={() => onOpenChange(false)}>
              Keep invoice
            </Button>
            <Button type="submit" variant="destructive" disabled={isSaving}>
              {isSaving ? "Cancelling…" : "Cancel invoice"}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
