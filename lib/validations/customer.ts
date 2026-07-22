import { z } from "zod";

const GSTIN_PATTERN = /^[0-9]{2}[A-Z]{5}[0-9]{4}[A-Z][1-9A-Z]Z[0-9A-Z]$/;
const PHONE_PATTERN = /^\+?[0-9]{7,15}$/;
const PINCODE_PATTERN = /^[0-9]{6}$/;
const STATE_CODE_PATTERN = /^[0-9]{2}$/;

// Every field below is optional in the schema (a customer can be just a
// name), so blank form inputs need to become `undefined` rather than fail
// their pattern/length checks — this preprocesses "" to undefined before
// the inner schema (and its regex) ever sees it.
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

export const customerSchema = z.object({
  name: z.string().trim().min(2, "Name must be at least 2 characters").max(120, "Name must be at most 120 characters"),
  phone: optionalPattern(PHONE_PATTERN, "Enter a valid phone number (7-15 digits)"),
  email: z.preprocess(
    (v) => (typeof v === "string" && v.trim() === "" ? undefined : v),
    z.string().trim().toLowerCase().email("Enter a valid email address").optional()
  ),
  gstin: z.preprocess(
    (v) => (typeof v === "string" && v.trim() === "" ? undefined : v),
    z.string().trim().toUpperCase().regex(GSTIN_PATTERN, "Enter a valid 15-character GSTIN").optional()
  ),
  billingAddress: optionalText(300),
  shippingAddress: optionalText(300),
  city: optionalText(100),
  state: optionalText(100),
  stateCode: optionalPattern(STATE_CODE_PATTERN, "State code must be 2 digits"),
  pincode: optionalPattern(PINCODE_PATTERN, "Enter a valid 6-digit pincode"),
});

export type CustomerInput = z.infer<typeof customerSchema>;
