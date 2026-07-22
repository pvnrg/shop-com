import { z } from "zod";

const GSTIN_PATTERN = /^[0-9]{2}[A-Z]{5}[0-9]{4}[A-Z][1-9A-Z]Z[0-9A-Z]$/;
const PAN_PATTERN = /^[A-Z]{5}[0-9]{4}[A-Z]$/;
const PHONE_PATTERN = /^\+?[0-9]{7,15}$/;
const PINCODE_PATTERN = /^[0-9]{6}$/;
const STATE_CODE_PATTERN = /^[0-9]{2}$/;

export const supportedCurrencies = ["INR", "USD", "EUR", "GBP", "AED"] as const;

// Logos are stored as a data: URI directly on Tenant.logoUrl rather than in
// external object storage — no S3/blob infra exists in this app, and a
// small PNG/JPEG/SVG easily fits in a Postgres text column. Capped well
// under Postgres's row-size limits; the real constraint is keeping invoice
// print pages/emails from embedding something bloated.
const MAX_LOGO_DATA_URL_LENGTH = 300_000;
const LOGO_DATA_URL_PATTERN = /^data:image\/(png|jpeg|jpg|svg\+xml|webp);base64,/;

// Every field below except businessName is optional, so a blank form
// input needs to become `undefined` rather than fail its pattern/length
// check — see lib/validations/customer.ts for the same helpers.
function optionalText(max: number) {
  return z.preprocess(
    (v) => (typeof v === "string" && v.trim() === "" ? undefined : v),
    z.string().trim().max(max, `Must be at most ${max} characters`).optional()
  );
}

function optionalPattern(pattern: RegExp, message: string) {
  return z.preprocess(
    (v) => (typeof v === "string" && v.trim() === "" ? undefined : v),
    z.string().trim().regex(pattern, message).optional()
  );
}

export const businessProfileSchema = z.object({
  businessName: z
    .string()
    .trim()
    .min(2, "Business name must be at least 2 characters")
    .max(120, "Business name must be at most 120 characters"),
  legalName: optionalText(120),
  gstin: z.preprocess(
    (v) => (typeof v === "string" && v.trim() === "" ? undefined : v),
    z.string().trim().toUpperCase().regex(GSTIN_PATTERN, "Enter a valid 15-character GSTIN").optional()
  ),
  panNumber: z.preprocess(
    (v) => (typeof v === "string" && v.trim() === "" ? undefined : v),
    z.string().trim().toUpperCase().regex(PAN_PATTERN, "Enter a valid 10-character PAN").optional()
  ),
  addressLine1: optionalText(200),
  addressLine2: optionalText(200),
  city: optionalText(100),
  // Drives CGST/SGST vs IGST on every invoice this shop issues — see the
  // comment on Tenant.stateCode in prisma/schema.prisma.
  state: optionalText(100),
  stateCode: optionalPattern(STATE_CODE_PATTERN, "State code must be 2 digits"),
  pincode: optionalPattern(PINCODE_PATTERN, "Enter a valid 6-digit pincode"),
  phone: optionalPattern(PHONE_PATTERN, "Enter a valid phone number (7-15 digits)"),
  email: z.preprocess(
    (v) => (typeof v === "string" && v.trim() === "" ? undefined : v),
    z.string().trim().toLowerCase().email("Enter a valid email address").optional()
  ),
  currency: z.enum(supportedCurrencies).default("INR"),
  // Only changes the default for items created from now on (see
  // Tenant.businessType's comment in schema.prisma) — never touches
  // existing InventoryItem rows.
  businessType: z.enum(["PRODUCT", "SERVICE"]),
  // Submitted via a hidden input that's always present (see
  // BusinessProfileForm.tsx), so an empty string is a deliberate "remove
  // the logo" rather than "field wasn't touched" — that's why it maps to
  // `null` (clears the column) instead of `undefined` (Prisma would leave
  // the existing value alone).
  logoUrl: z.preprocess(
    (v) => (typeof v === "string" && v.trim() === "" ? null : v),
    z
      .string()
      .trim()
      .max(MAX_LOGO_DATA_URL_LENGTH, "Logo image is too large — please use a smaller file")
      .regex(LOGO_DATA_URL_PATTERN, "Logo must be a PNG, JPEG, WebP, or SVG image")
      .nullable()
      .optional()
  ),
});

export type BusinessProfileInput = z.infer<typeof businessProfileSchema>;
