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
import { addTeamMemberSchema, assignableRoles } from "@/lib/validations/team";
import { addTeamMember, type TeamMemberRow } from "./actions";

const ROLE_LABELS: Record<(typeof assignableRoles)[number], string> = {
  OWNER: "Owner",
  BILLING_MANAGER: "Billing Manager",
  CASHIER: "Cashier",
};

type AddTeamMemberModalProps = {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onSaved: (member: TeamMemberRow) => void;
};

export function AddTeamMemberModal({ open, onOpenChange, onSaved }: AddTeamMemberModalProps) {
  const [isSaving, startSaving] = useTransition();
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [role, setRole] = useState<(typeof assignableRoles)[number]>("CASHIER");

  function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const formData = new FormData(event.currentTarget);
    const raw = { ...Object.fromEntries(formData), role };

    const parsed = addTeamMemberSchema.safeParse(raw);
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
      const result = await addTeamMember(parsed.data);
      if (!result.success) {
        toast.error(result.error);
        return;
      }
      toast.success(`${result.member.firstName} added as ${ROLE_LABELS[result.member.role]}`);
      onSaved(result.member);
      onOpenChange(false);
      setRole("CASHIER");
    });
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-lg">
        <form onSubmit={handleSubmit}>
          <DialogHeader>
            <DialogTitle>Add team member</DialogTitle>
            <DialogDescription>
              There's no email invite yet — share this password with them directly so they can log in and change it.
            </DialogDescription>
          </DialogHeader>

          <div className="grid grid-cols-2 gap-3 py-4">
            <Field label="First name" name="firstName" error={errors.firstName} required />
            <Field label="Last name" name="lastName" error={errors.lastName} />
            <Field
              label="Email"
              name="email"
              type="email"
              autoComplete="email"
              error={errors.email}
              className="col-span-2"
              required
            />
            <Field label="Phone" name="phone" error={errors.phone} />
            <div className="flex flex-col gap-1.5">
              <Label htmlFor="role">Role</Label>
              {/* Native <select>, not the Base UI Select component — that
                  primitive's popup doesn't render correctly nested inside a
                  Dialog (see ItemFormModal.tsx for the same workaround). */}
              <select
                id="role"
                value={role}
                onChange={(e) => setRole(e.target.value as (typeof assignableRoles)[number])}
                className="h-8 w-full rounded-lg border border-input bg-transparent px-2.5 text-sm outline-none transition-colors focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50 dark:bg-input/30"
              >
                {assignableRoles.map((r) => (
                  <option key={r} value={r}>
                    {ROLE_LABELS[r]}
                  </option>
                ))}
              </select>
            </div>
            <Field
              label="Temporary password"
              name="password"
              type="text"
              autoComplete="off"
              error={errors.password}
              className="col-span-2"
              required
            />
          </div>

          <DialogFooter>
            <Button type="button" variant="outline" onClick={() => onOpenChange(false)}>
              Cancel
            </Button>
            <Button type="submit" disabled={isSaving}>
              {isSaving ? "Adding…" : "Add member"}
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
