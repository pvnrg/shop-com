"use server";

import { hash } from "bcryptjs";
import { Prisma } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { requireSuperAdminSessionForAction, UnauthenticatedError } from "@/lib/auth";
import { logAuditEvent } from "@/lib/audit";
import { registerSchema, type RegisterInput } from "@/lib/validations/register";

const TRIAL_LENGTH_DAYS = 14;
const BCRYPT_COST_FACTOR = 12;

export type CreateBusinessResult =
  | { success: true; tenantId: string }
  | { success: false; error: string; fieldErrors?: Partial<Record<keyof RegisterInput, string[]>> };

// The platform-admin equivalent of app/register/actions.ts's
// registerTenant() — same fields, same validation, same Tenant+OWNER
// creation shape. The two deliberate differences: the password is a
// visible temp value the superadmin chooses (same convention as adding a
// team member — see AddTeamMemberModal.tsx), not something the new
// owner picked themselves, and there's no auto-login redirect here — the
// superadmin lands on this shop's own detail page instead, where
// startImpersonation() (see [id]/actions.ts) is the deliberate, separate
// next step if they want to verify by logging in as the owner.
export async function createBusiness(input: RegisterInput): Promise<CreateBusinessResult> {
  const parsed = registerSchema.safeParse(input);
  if (!parsed.success) {
    return { success: false, error: "Please fix the highlighted fields.", fieldErrors: parsed.error.flatten().fieldErrors };
  }
  const { businessName, subdomain, email, password, phone, businessType } = parsed.data;

  try {
    const { user: admin } = await requireSuperAdminSessionForAction();

    const existingTenant = await prisma.tenant.findUnique({ where: { subdomain }, select: { id: true } });
    if (existingTenant) {
      return { success: false, error: "This subdomain is already taken.", fieldErrors: { subdomain: ["This subdomain is already taken"] } };
    }

    const passwordHash = await hash(password, BCRYPT_COST_FACTOR);
    const trialEndsAt = new Date(Date.now() + TRIAL_LENGTH_DAYS * 24 * 60 * 60 * 1000);
    const emailLocalPart = email.split("@")[0];
    const firstName = emailLocalPart.charAt(0).toUpperCase() + emailLocalPart.slice(1);

    const { tenantId } = await prisma.$transaction(async (tx) => {
      const tenant = await tx.tenant.create({
        data: { businessName, subdomain, email, phone, trialEndsAt, businessType },
      });
      await tx.user.create({
        data: { tenantId: tenant.id, email, passwordHash, firstName, phone, role: "OWNER" },
      });
      return { tenantId: tenant.id };
    });

    await logAuditEvent({
      tenantId,
      actorUserId: admin.id,
      action: "TENANT_CREATED_BY_ADMIN",
      description: `Platform admin ${admin.firstName} created this shop and its owner account`,
      entityType: "Tenant",
      entityId: tenantId,
    });

    return { success: true, tenantId };
  } catch (err) {
    if (err instanceof UnauthenticatedError) {
      return { success: false, error: "Your session has expired. Please log in again." };
    }
    if (err instanceof Prisma.PrismaClientKnownRequestError && err.code === "P2002") {
      return { success: false, error: "This subdomain is already taken.", fieldErrors: { subdomain: ["This subdomain is already taken"] } };
    }
    console.error("Admin-initiated tenant creation failed:", err);
    return { success: false, error: "Something went wrong creating the shop. Please try again." };
  }
}
