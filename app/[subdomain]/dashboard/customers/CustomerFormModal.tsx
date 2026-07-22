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
import { customerSchema } from "@/lib/validations/customer";
import { createCustomer, updateCustomer, type CustomerRow } from "./actions";

type CustomerFormModalProps =
  | {
      mode: "create";
      open: boolean;
      onOpenChange: (open: boolean) => void;
      onSaved: (customer: CustomerRow) => void;
    }
  | {
      mode: "edit";
      customer: CustomerRow;
      open: boolean;
      onOpenChange: (open: boolean) => void;
      onSaved: (customer: CustomerRow) => void;
    };

export function CustomerFormModal(props: CustomerFormModalProps) {
  const { open, onOpenChange } = props;
  const [isSaving, startSaving] = useTransition();
  const [errors, setErrors] = useState<Record<string, string>>({});

  const customer = props.mode === "edit" ? props.customer : null;

  function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const formData = new FormData(event.currentTarget);
    const raw = Object.fromEntries(formData);

    const parsed = customerSchema.safeParse(raw);
    if (!parsed.success) {
      const fieldErrors: Record<string, string> = {};
      for (const issue of parsed.error.issues) {
        const key = String(issue.path[0]);
        if (!fieldErrors[key]) fieldErrors[key] = issue.message;
      }
      setErrors(fieldErrors);
      return;
    }
    setErrors({});

    startSaving(async () => {
      const result =
        props.mode === "create" ? await createCustomer(parsed.data) : await updateCustomer(props.customer.id, parsed.data);
      if (!result.success) {
        toast.error(result.error);
        return;
      }
      toast.success(props.mode === "create" ? `${result.customer.name} added` : `${result.customer.name} updated`);
      props.onSaved(result.customer);
      onOpenChange(false);
    });
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-lg">
        <form onSubmit={handleSubmit}>
          <DialogHeader>
            <DialogTitle>{props.mode === "create" ? "Add customer" : "Edit customer"}</DialogTitle>
            <DialogDescription>
              {props.mode === "create"
                ? "Only name is required — fill in the rest as you learn it."
                : "Update this customer's details."}
            </DialogDescription>
          </DialogHeader>

          <div className="grid grid-cols-2 gap-3 py-4">
            <Field
              label="Name"
              name="name"
              defaultValue={customer?.name}
              error={errors.name}
              className="col-span-2"
              required
            />
            <Field label="Phone" name="phone" defaultValue={customer?.phone ?? undefined} error={errors.phone} />
            <Field label="Email" name="email" type="email" defaultValue={customer?.email ?? undefined} error={errors.email} />
            <Field
              label="GSTIN"
              name="gstin"
              defaultValue={customer?.gstin ?? undefined}
              error={errors.gstin}
              className="col-span-2"
            />
            <Field
              label="Billing address"
              name="billingAddress"
              defaultValue={customer?.billingAddress ?? undefined}
              error={errors.billingAddress}
              className="col-span-2"
            />
            <Field
              label="Shipping address"
              name="shippingAddress"
              defaultValue={customer?.shippingAddress ?? undefined}
              error={errors.shippingAddress}
              className="col-span-2"
            />
            <Field label="City" name="city" defaultValue={customer?.city ?? undefined} error={errors.city} />
            <Field label="State" name="state" defaultValue={customer?.state ?? undefined} error={errors.state} />
            <Field
              label="State code"
              name="stateCode"
              defaultValue={customer?.stateCode ?? undefined}
              error={errors.stateCode}
              placeholder="e.g. 27"
            />
            <Field label="Pincode" name="pincode" defaultValue={customer?.pincode ?? undefined} error={errors.pincode} />
          </div>

          <DialogFooter>
            <Button type="button" variant="outline" onClick={() => onOpenChange(false)}>
              Cancel
            </Button>
            <Button type="submit" disabled={isSaving}>
              {isSaving ? "Saving…" : props.mode === "create" ? "Add customer" : "Save changes"}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}

function Field({
  label,
  name,
  error,
  className,
  ...inputProps
}: {
  label: string;
  name: string;
  error?: string;
  className?: string;
} & React.ComponentProps<typeof Input>) {
  return (
    <div className={`flex flex-col gap-1.5 ${className ?? ""}`}>
      <Label htmlFor={name}>{label}</Label>
      <Input id={name} name={name} aria-invalid={!!error} {...inputProps} />
      {error && <p className="text-xs text-destructive">{error}</p>}
    </div>
  );
}
