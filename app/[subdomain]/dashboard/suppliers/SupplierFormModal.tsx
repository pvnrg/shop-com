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
import { supplierSchema } from "@/lib/validations/supplier";
import { createSupplier, updateSupplier, type SupplierRow } from "./actions";

type SupplierFormModalProps =
  | {
      mode: "create";
      open: boolean;
      onOpenChange: (open: boolean) => void;
      onSaved: (supplier: SupplierRow) => void;
    }
  | {
      mode: "edit";
      supplier: SupplierRow;
      open: boolean;
      onOpenChange: (open: boolean) => void;
      onSaved: (supplier: SupplierRow) => void;
    };

export function SupplierFormModal(props: SupplierFormModalProps) {
  const { open, onOpenChange } = props;
  const [isSaving, startSaving] = useTransition();
  const [errors, setErrors] = useState<Record<string, string>>({});

  const supplier = props.mode === "edit" ? props.supplier : null;

  function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const formData = new FormData(event.currentTarget);
    const raw = Object.fromEntries(formData);

    const parsed = supplierSchema.safeParse(raw);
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
        props.mode === "create" ? await createSupplier(parsed.data) : await updateSupplier(props.supplier.id, parsed.data);
      if (!result.success) {
        toast.error(result.error);
        return;
      }
      toast.success(props.mode === "create" ? `${result.supplier.name} added` : `${result.supplier.name} updated`);
      props.onSaved(result.supplier);
      onOpenChange(false);
    });
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-lg">
        <form onSubmit={handleSubmit}>
          <DialogHeader>
            <DialogTitle>{props.mode === "create" ? "Add supplier" : "Edit supplier"}</DialogTitle>
            <DialogDescription>
              {props.mode === "create"
                ? "Only name is required — fill in the rest as you learn it."
                : "Update this supplier's details."}
            </DialogDescription>
          </DialogHeader>

          <div className="grid grid-cols-2 gap-3 py-4">
            <Field
              label="Name"
              name="name"
              defaultValue={supplier?.name}
              error={errors.name}
              className="col-span-2"
              required
            />
            <Field label="Phone" name="phone" defaultValue={supplier?.phone ?? undefined} error={errors.phone} />
            <Field label="Email" name="email" type="email" defaultValue={supplier?.email ?? undefined} error={errors.email} />
            <Field
              label="GSTIN"
              name="gstin"
              defaultValue={supplier?.gstin ?? undefined}
              error={errors.gstin}
              className="col-span-2"
            />
            <Field
              label="Address"
              name="address"
              defaultValue={supplier?.address ?? undefined}
              error={errors.address}
              className="col-span-2"
            />
            <Field label="City" name="city" defaultValue={supplier?.city ?? undefined} error={errors.city} />
            <Field label="State" name="state" defaultValue={supplier?.state ?? undefined} error={errors.state} />
            <Field label="Pincode" name="pincode" defaultValue={supplier?.pincode ?? undefined} error={errors.pincode} />
          </div>

          <DialogFooter>
            <Button type="button" variant="outline" onClick={() => onOpenChange(false)}>
              Cancel
            </Button>
            <Button type="submit" disabled={isSaving}>
              {isSaving ? "Saving…" : props.mode === "create" ? "Add supplier" : "Save changes"}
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
