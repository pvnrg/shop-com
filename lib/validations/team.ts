import { z } from "zod";
import { passwordSchema } from "@/lib/validations/password";

// SUPERADMIN is platform-level and never assignable from within a tenant's
// own team page — see the UserRole comment in prisma/schema.prisma.
export const assignableRoles = ["OWNER", "BILLING_MANAGER", "CASHIER"] as const;

export const addTeamMemberSchema = z.object({
  firstName: z.string().trim().min(1, "First name is required").max(100, "First name must be at most 100 characters"),
  lastName: z.preprocess(
    (v) => (typeof v === "string" && v.trim() === "" ? undefined : v),
    z.string().trim().max(100, "Last name must be at most 100 characters").optional()
  ),
  email: z.string().trim().toLowerCase().email("Enter a valid email address"),
  phone: z.preprocess(
    (v) => (typeof v === "string" && v.trim() === "" ? undefined : v),
    z
      .string()
      .trim()
      .regex(/^\+?[0-9]{7,15}$/, "Enter a valid phone number (7-15 digits)")
      .optional()
  ),
  role: z.enum(assignableRoles),
  // Same rules as the owner's own signup password (lib/validations/password.ts)
  // — this is a real login credential, just set by the owner instead of the
  // person themselves, since there's no email-invite flow yet.
  password: passwordSchema,
});

export type AddTeamMemberInput = z.infer<typeof addTeamMemberSchema>;

export const updateTeamMemberRoleSchema = z.object({
  userId: z.string().uuid(),
  role: z.enum(assignableRoles),
});

export type UpdateTeamMemberRoleInput = z.infer<typeof updateTeamMemberRoleSchema>;

export const resetTeamMemberPasswordSchema = z.object({
  userId: z.string().uuid(),
  newPassword: passwordSchema,
});

export type ResetTeamMemberPasswordInput = z.infer<typeof resetTeamMemberPasswordSchema>;
