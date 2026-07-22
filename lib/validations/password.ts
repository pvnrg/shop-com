import { z } from "zod";

// Shared by registration, adding a team member, resetting a team member's
// password, and changing your own — one rule, checked the same way
// everywhere a password is ever set.
export const passwordSchema = z
  .string()
  .min(8, "Password must be at least 8 characters")
  .max(72, "Password must be at most 72 characters")
  .regex(/[a-zA-Z]/, "Password must include at least one letter")
  .regex(/[0-9]/, "Password must include at least one number");
