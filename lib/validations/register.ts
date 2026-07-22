import { z } from "zod";
import { RESERVED_SUBDOMAINS, SUBDOMAIN_PATTERN } from "@/lib/subdomain";
import { passwordSchema } from "@/lib/validations/password";

export const registerSchema = z.object({
  businessName: z
    .string()
    .trim()
    .min(2, "Business name must be at least 2 characters")
    .max(120, "Business name must be at most 120 characters"),

  subdomain: z
    .string()
    .trim()
    .toLowerCase()
    .min(3, "Subdomain must be at least 3 characters")
    .max(63, "Subdomain must be at most 63 characters")
    .regex(
      SUBDOMAIN_PATTERN,
      "Only lowercase letters, numbers, and hyphens are allowed (no leading/trailing hyphen)"
    )
    .refine((value) => !RESERVED_SUBDOMAINS.has(value), {
      message: "This subdomain is reserved — please choose another",
    }),

  email: z.string().trim().toLowerCase().email("Enter a valid email address"),

  password: passwordSchema,

  phone: z
    .string()
    .trim()
    .regex(/^\+?[0-9]{7,15}$/, "Enter a valid phone number (7-15 digits)"),

  // Drives Tenant.businessType — see that field's comment in schema.prisma.
  // Defaults to PRODUCT (today's only behavior) so this stays backward
  // compatible with any caller that doesn't send it.
  businessType: z.enum(["PRODUCT", "SERVICE"]).default("PRODUCT"),
});

export type RegisterInput = z.infer<typeof registerSchema>;
