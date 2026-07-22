"use client";

import { useRouter } from "next/navigation";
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
import { InputGroup, InputGroupAddon, InputGroupInput, InputGroupText } from "@/components/ui/input-group";
import { BusinessTypeField } from "@/components/business-type-field";
import { registerSchema, type RegisterInput } from "@/lib/validations/register";
import { createBusiness } from "./actions";

const ROOT_DOMAIN_DISPLAY = process.env.NEXT_PUBLIC_ROOT_DOMAIN || "shop.com";

type CreateBusinessModalProps = {
  open: boolean;
  onOpenChange: (open: boolean) => void;
};

export function CreateBusinessModal({ open, onOpenChange }: CreateBusinessModalProps) {
  const router = useRouter();
  const [isSaving, startSaving] = useTransition();
  const [errors, setErrors] = useState<Partial<Record<keyof RegisterInput, string>>>({});
  const [formError, setFormError] = useState<string | undefined>();
  const [subdomainPreview, setSubdomainPreview] = useState("");

  function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const formData = new FormData(event.currentTarget);
    const parsed = registerSchema.safeParse(Object.fromEntries(formData));
    if (!parsed.success) {
      const fieldErrors: Partial<Record<keyof RegisterInput, string>> = {};
      for (const issue of parsed.error.issues) {
        const key = issue.path[0] as keyof RegisterInput;
        if (!fieldErrors[key]) fieldErrors[key] = issue.message;
      }
      setErrors(fieldErrors);
      setFormError(undefined);
      return;
    }
    setErrors({});
    setFormError(undefined);

    startSaving(async () => {
      const result = await createBusiness(parsed.data);
      if (!result.success) {
        setFormError(result.error);
        if (result.fieldErrors) {
          const fieldErrors: Partial<Record<keyof RegisterInput, string>> = {};
          for (const [key, messages] of Object.entries(result.fieldErrors)) {
            if (messages?.[0]) fieldErrors[key as keyof RegisterInput] = messages[0];
          }
          setErrors(fieldErrors);
        }
        toast.error(result.error);
        return;
      }
      toast.success(`${parsed.data.businessName} created`);
      onOpenChange(false);
      router.push(`/admin/tenants/${result.tenantId}`);
    });
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-lg">
        <form onSubmit={handleSubmit}>
          <DialogHeader>
            <DialogTitle>Create a new shop</DialogTitle>
            <DialogDescription>
              Sets up the shop and its owner account directly — there's no email invite, so share this password with
              them yourself. You&apos;ll land on the shop&apos;s detail page after creating it, where you can log in
              as the owner to verify everything works.
            </DialogDescription>
          </DialogHeader>

          <div className="flex flex-col gap-3 py-4">
            <Field label="Business name" name="businessName" error={errors.businessName}>
              <Input id="businessName" name="businessName" type="text" required autoComplete="organization" />
            </Field>

            <Field label="What does this business do?" name="businessType" error={errors.businessType}>
              <BusinessTypeField />
            </Field>

            <Field label="Subdomain" name="subdomain" error={errors.subdomain}>
              <InputGroup>
                <InputGroupInput
                  id="subdomain"
                  name="subdomain"
                  required
                  autoComplete="off"
                  spellCheck={false}
                  value={subdomainPreview}
                  onChange={(e) => setSubdomainPreview(e.target.value.toLowerCase())}
                  placeholder="clothing"
                />
                <InputGroupAddon align="inline-end">
                  <InputGroupText>.{ROOT_DOMAIN_DISPLAY}</InputGroupText>
                </InputGroupAddon>
              </InputGroup>
              <p className="text-xs text-muted-foreground">
                Will be at{" "}
                <span className="font-medium text-foreground">
                  {(subdomainPreview || "the-shop").toLowerCase()}.{ROOT_DOMAIN_DISPLAY}
                </span>
              </p>
            </Field>

            <Field label="Owner email" name="email" error={errors.email}>
              <Input id="email" name="email" type="email" required autoComplete="email" />
            </Field>

            <Field label="Owner phone" name="phone" error={errors.phone}>
              <Input id="phone" name="phone" type="tel" required autoComplete="tel" />
            </Field>

            <Field label="Temporary password" name="password" error={errors.password}>
              <Input id="password" name="password" type="text" required autoComplete="off" />
            </Field>
          </div>

          {formError && (
            <p role="alert" className="mb-3 rounded-md bg-destructive/10 px-3 py-2 text-sm text-destructive">
              {formError}
            </p>
          )}

          <DialogFooter>
            <Button type="button" variant="outline" onClick={() => onOpenChange(false)}>
              Cancel
            </Button>
            <Button type="submit" disabled={isSaving}>
              {isSaving ? "Creating…" : "Create shop"}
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
  children,
}: {
  label: string;
  name: string;
  error?: string;
  children: React.ReactNode;
}) {
  return (
    <div className="flex flex-col gap-1.5">
      <Label htmlFor={name}>{label}</Label>
      {children}
      {error && <p className="text-xs text-destructive">{error}</p>}
    </div>
  );
}
