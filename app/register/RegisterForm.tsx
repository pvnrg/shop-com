"use client";

import { useActionState, useEffect, useState, type FormEvent } from "react";
import { CheckCircle2Icon } from "lucide-react";
import { registerSchema, type RegisterInput } from "@/lib/validations/register";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { InputGroup, InputGroupAddon, InputGroupInput, InputGroupText } from "@/components/ui/input-group";
import { BusinessTypeField } from "@/components/business-type-field";
import { registerTenant, type RegisterState } from "./actions";

const initialState: RegisterState = { status: "idle" };

const ROOT_DOMAIN_DISPLAY = process.env.NEXT_PUBLIC_ROOT_DOMAIN || "shop.com";

type ClientErrors = Partial<Record<keyof RegisterInput, string>>;

export function RegisterForm() {
  const [state, formAction, isPending] = useActionState(registerTenant, initialState);
  const [clientErrors, setClientErrors] = useState<ClientErrors>({});
  const [subdomainPreview, setSubdomainPreview] = useState("");

  // On success the new tenant lives on a different subdomain host — a
  // Next.js router.push() can't cross origins, so the browser does a real
  // top-level navigation once the server action reports where to go.
  useEffect(() => {
    if (state.status === "success" && state.redirectUrl) {
      window.location.href = state.redirectUrl;
    }
  }, [state.status, state.redirectUrl]);

  function handleSubmit(event: FormEvent<HTMLFormElement>) {
    const formData = new FormData(event.currentTarget);
    const result = registerSchema.safeParse(Object.fromEntries(formData));

    if (!result.success) {
      // Block the server action from firing and surface errors immediately
      // — the server re-validates independently regardless.
      event.preventDefault();
      const errors: ClientErrors = {};
      for (const issue of result.error.issues) {
        const key = issue.path[0] as keyof RegisterInput;
        if (!errors[key]) errors[key] = issue.message;
      }
      setClientErrors(errors);
      return;
    }

    setClientErrors({});
  }

  const fieldError = (name: keyof RegisterInput): string | undefined =>
    clientErrors[name] ?? state.fieldErrors?.[name]?.[0];

  if (state.status === "success") {
    return (
      <div role="status" className="flex flex-col items-center gap-3 py-6 text-center">
        <CheckCircle2Icon className="size-10 text-primary" />
        <p className="font-medium">Account created</p>
        <p className="text-sm text-muted-foreground">Redirecting you to your new shop…</p>
      </div>
    );
  }

  return (
    <form action={formAction} onSubmit={handleSubmit} noValidate className="flex flex-col gap-4">
      <Field label="Business name" name="businessName" error={fieldError("businessName")}>
        <Input id="businessName" name="businessName" type="text" required autoComplete="organization" />
      </Field>

      <Field label="What does your business do?" name="businessType" error={fieldError("businessType")}>
        <BusinessTypeField />
      </Field>

      <Field label="Subdomain" name="subdomain" error={fieldError("subdomain")}>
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
          Your shop will be at{" "}
          <span className="font-medium text-foreground">
            {(subdomainPreview || "your-shop").toLowerCase()}.{ROOT_DOMAIN_DISPLAY}
          </span>
        </p>
      </Field>

      <Field label="Owner email" name="email" error={fieldError("email")}>
        <Input id="email" name="email" type="email" required autoComplete="email" />
      </Field>

      <Field label="Password" name="password" error={fieldError("password")}>
        <Input id="password" name="password" type="password" required autoComplete="new-password" />
      </Field>

      <Field label="Phone number" name="phone" error={fieldError("phone")}>
        <Input id="phone" name="phone" type="tel" required autoComplete="tel" />
      </Field>

      {state.formError && (
        <p role="alert" className="rounded-md bg-destructive/10 px-3 py-2 text-sm text-destructive">
          {state.formError}
        </p>
      )}

      <Button type="submit" disabled={isPending} className="mt-1">
        {isPending ? "Creating your shop…" : "Create your shop"}
      </Button>
    </form>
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
      {error && (
        <p role="alert" className="text-xs text-destructive">
          {error}
        </p>
      )}
    </div>
  );
}
