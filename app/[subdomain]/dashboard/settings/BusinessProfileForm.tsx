"use client";

import { useRef, useState, useTransition, type ChangeEvent, type FormEvent } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { businessProfileSchema, supportedCurrencies } from "@/lib/validations/settings";
import { updateBusinessProfile, type BusinessProfile } from "./actions";

const CURRENCY_LABELS: Record<(typeof supportedCurrencies)[number], string> = {
  INR: "₹ Indian Rupee (INR)",
  USD: "$ US Dollar (USD)",
  EUR: "€ Euro (EUR)",
  GBP: "£ British Pound (GBP)",
  AED: "AED UAE Dirham",
};

const BUSINESS_TYPE_LABELS: Record<"PRODUCT" | "SERVICE", string> = {
  PRODUCT: "Sells products",
  SERVICE: "Provides services",
};

// Files are stored as a data: URI on Tenant.logoUrl (see
// lib/validations/settings.ts) — capped well below that column's max data
// URL length so the base64-inflated size (~33% larger than the raw file)
// still fits comfortably.
const MAX_LOGO_FILE_BYTES = 200 * 1024;
const ACCEPTED_LOGO_TYPES = ["image/png", "image/jpeg", "image/webp", "image/svg+xml"];

export function BusinessProfileForm({ profile, canEdit }: { profile: BusinessProfile; canEdit: boolean }) {
  const [isSaving, startSaving] = useTransition();
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [logoDataUrl, setLogoDataUrl] = useState<string | null>(profile.logoUrl);
  const fileInputRef = useRef<HTMLInputElement>(null);

  function handleLogoChange(event: ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0];
    if (!file) return;

    if (!ACCEPTED_LOGO_TYPES.includes(file.type)) {
      toast.error("Logo must be a PNG, JPEG, WebP, or SVG image.");
      event.target.value = "";
      return;
    }
    if (file.size > MAX_LOGO_FILE_BYTES) {
      toast.error(`Logo must be under ${Math.round(MAX_LOGO_FILE_BYTES / 1024)}KB.`);
      event.target.value = "";
      return;
    }

    const reader = new FileReader();
    reader.onload = () => setLogoDataUrl(reader.result as string);
    reader.readAsDataURL(file);
  }

  function handleRemoveLogo() {
    setLogoDataUrl(null);
    if (fileInputRef.current) fileInputRef.current.value = "";
  }

  function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const formData = new FormData(event.currentTarget);
    const raw = Object.fromEntries(formData);

    const parsed = businessProfileSchema.safeParse(raw);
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

    // Not syncing the saved result back into local state: these inputs are
    // uncontrolled (defaultValue only), so the DOM already reflects what
    // was just typed — Base UI warns/misbehaves if defaultValue changes
    // on an already-mounted field, which re-deriving state from the
    // response would trigger for no visible benefit.
    startSaving(async () => {
      const result = await updateBusinessProfile(parsed.data);
      if (!result.success) {
        toast.error(result.error);
        return;
      }
      toast.success("Business profile saved");
    });
  }

  if (!canEdit) {
    return (
      <div className="flex flex-col gap-4">
        <p className="text-xs text-muted-foreground">
          Only the shop owner can edit the business profile — changing GSTIN, address, or currency affects every
          invoice this shop issues.
        </p>
        <div className="grid grid-cols-2 gap-3 text-sm">
          {logoDataUrl && (
            // eslint-disable-next-line @next/next/no-img-element
            <img src={logoDataUrl} alt="Business logo" className="col-span-2 h-16 w-auto rounded object-contain" />
          )}
          <ReadOnlyField label="Business name" value={profile.businessName} className="col-span-2" />
          <ReadOnlyField label="Legal name" value={profile.legalName} className="col-span-2" />
          <ReadOnlyField label="GSTIN" value={profile.gstin} />
          <ReadOnlyField label="PAN" value={profile.panNumber} />
          <ReadOnlyField label="Address" value={[profile.addressLine1, profile.addressLine2].filter(Boolean).join(", ")} className="col-span-2" />
          <ReadOnlyField label="City" value={profile.city} />
          <ReadOnlyField label="State" value={profile.state} />
          <ReadOnlyField label="Pincode" value={profile.pincode} />
          <ReadOnlyField label="Phone" value={profile.phone} />
          <ReadOnlyField label="Email" value={profile.email} />
          <ReadOnlyField label="Currency" value={CURRENCY_LABELS[profile.currency as (typeof supportedCurrencies)[number]] ?? profile.currency} />
          <ReadOnlyField label="Business type" value={BUSINESS_TYPE_LABELS[profile.businessType as "PRODUCT" | "SERVICE"] ?? profile.businessType} />
        </div>
      </div>
    );
  }

  return (
    <form onSubmit={handleSubmit} className="flex flex-col gap-4">
      <div className="flex flex-col gap-1.5">
        <Label>Logo</Label>
        <div className="flex items-center gap-3">
          {logoDataUrl ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img src={logoDataUrl} alt="Business logo" className="h-14 w-14 rounded border object-contain" />
          ) : (
            <div className="flex h-14 w-14 items-center justify-center rounded border border-dashed text-xs text-muted-foreground">
              None
            </div>
          )}
          <Button type="button" variant="outline" size="sm" onClick={() => fileInputRef.current?.click()}>
            {logoDataUrl ? "Change logo" : "Upload logo"}
          </Button>
          {logoDataUrl && (
            <Button type="button" variant="ghost" size="sm" onClick={handleRemoveLogo}>
              Remove
            </Button>
          )}
          <input
            ref={fileInputRef}
            type="file"
            accept={ACCEPTED_LOGO_TYPES.join(",")}
            onChange={handleLogoChange}
            className="hidden"
          />
        </div>
        <input type="hidden" name="logoUrl" value={logoDataUrl ?? ""} />
        {errors.logoUrl && <p className="text-xs text-destructive">{errors.logoUrl}</p>}
      </div>

      <div className="grid grid-cols-2 gap-3">
        <Field
          label="Business name"
          name="businessName"
          defaultValue={profile.businessName}
          error={errors.businessName}
          className="col-span-2"
          required
        />
        <Field
          label="Legal name"
          name="legalName"
          defaultValue={profile.legalName ?? undefined}
          error={errors.legalName}
          className="col-span-2"
        />
        <Field label="GSTIN" name="gstin" defaultValue={profile.gstin ?? undefined} error={errors.gstin} />
        <Field label="PAN" name="panNumber" defaultValue={profile.panNumber ?? undefined} error={errors.panNumber} />
        <Field
          label="Address line 1"
          name="addressLine1"
          defaultValue={profile.addressLine1 ?? undefined}
          error={errors.addressLine1}
          className="col-span-2"
        />
        <Field
          label="Address line 2"
          name="addressLine2"
          defaultValue={profile.addressLine2 ?? undefined}
          error={errors.addressLine2}
          className="col-span-2"
        />
        <Field label="City" name="city" defaultValue={profile.city ?? undefined} error={errors.city} />
        <Field label="State" name="state" defaultValue={profile.state ?? undefined} error={errors.state} />
        <Field
          label="State code"
          name="stateCode"
          defaultValue={profile.stateCode ?? undefined}
          error={errors.stateCode}
          placeholder="e.g. 27"
        />
        <Field label="Pincode" name="pincode" defaultValue={profile.pincode ?? undefined} error={errors.pincode} />
        <Field label="Phone" name="phone" defaultValue={profile.phone ?? undefined} error={errors.phone} />
        <Field label="Email" name="email" type="email" defaultValue={profile.email ?? undefined} error={errors.email} />

        <div className="flex flex-col gap-1.5">
          <Label htmlFor="currency">Currency</Label>
          {/* Native <select>, not the Base UI Select component — see
              ItemFormModal.tsx for why. */}
          <select
            id="currency"
            name="currency"
            defaultValue={profile.currency}
            className="h-8 w-full rounded-lg border border-input bg-transparent px-2.5 text-sm outline-none transition-colors focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50 dark:bg-input/30"
          >
            {supportedCurrencies.map((code) => (
              <option key={code} value={code}>
                {CURRENCY_LABELS[code]}
              </option>
            ))}
          </select>
          {errors.currency && <p className="text-xs text-destructive">{errors.currency}</p>}
        </div>

        <div className="flex flex-col gap-1.5 col-span-2">
          <Label htmlFor="businessType">Business type</Label>
          {/* Native <select>, not the Base UI Select component — see
              ItemFormModal.tsx for why. */}
          <select
            id="businessType"
            name="businessType"
            defaultValue={profile.businessType}
            className="h-8 w-full rounded-lg border border-input bg-transparent px-2.5 text-sm outline-none transition-colors focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50 dark:bg-input/30"
          >
            <option value="PRODUCT">{BUSINESS_TYPE_LABELS.PRODUCT}</option>
            <option value="SERVICE">{BUSINESS_TYPE_LABELS.SERVICE}</option>
          </select>
          <p className="text-xs text-muted-foreground">
            Only changes the default for new inventory items — existing items keep their current stock-tracking
            setting.
          </p>
          {errors.businessType && <p className="text-xs text-destructive">{errors.businessType}</p>}
        </div>
      </div>

      <div>
        <Button type="submit" disabled={isSaving}>
          {isSaving ? "Saving…" : "Save changes"}
        </Button>
      </div>
    </form>
  );
}

function ReadOnlyField({ label, value, className }: { label: string; value: string | null | undefined; className?: string }) {
  return (
    <div className={`flex flex-col gap-0.5 ${className ?? ""}`}>
      <span className="text-xs text-muted-foreground">{label}</span>
      <span>{value || "—"}</span>
    </div>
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
