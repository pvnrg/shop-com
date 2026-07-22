"use server";

import { TenantResolutionError } from "@/lib/get-current-tenant";
import { requireOwnerSessionForAction, UnauthenticatedError } from "@/lib/auth";
import { logAuditEvent } from "@/lib/audit";
import { prisma } from "@/lib/prisma";
import { businessProfileSchema, type BusinessProfileInput } from "@/lib/validations/settings";

export type BusinessProfile = {
  businessName: string;
  legalName: string | null;
  gstin: string | null;
  panNumber: string | null;
  addressLine1: string | null;
  addressLine2: string | null;
  city: string | null;
  state: string | null;
  stateCode: string | null;
  pincode: string | null;
  phone: string | null;
  email: string | null;
  currency: string;
  businessType: string;
  logoUrl: string | null;
};

export type UpdateBusinessProfileResult =
  | { success: true; profile: BusinessProfile }
  | { success: false; error: string };

// Editing the business profile is OWNER-only — GSTIN, address, and
// currency drive every invoice this shop issues, so a BILLING_MANAGER or
// CASHIER shouldn't be able to change them just because they're signed in.
// See lib/auth.ts requireOwnerSessionForAction() for the same pattern used
// by team management.
export async function updateBusinessProfile(input: BusinessProfileInput): Promise<UpdateBusinessProfileResult> {
  const parsed = businessProfileSchema.safeParse(input);
  if (!parsed.success) {
    return { success: false, error: parsed.error.issues[0]?.message ?? "Invalid business profile data" };
  }

  try {
    const { tenant, user } = await requireOwnerSessionForAction();
    const updated = await prisma.tenant.update({
      where: { id: tenant.id },
      data: parsed.data,
    });

    await logAuditEvent({
      tenantId: tenant.id,
      actorUserId: user.id,
      action: "BUSINESS_PROFILE_UPDATED",
      description: `${user.firstName} updated the business profile`,
      entityType: "Tenant",
      entityId: tenant.id,
    });

    return {
      success: true,
      profile: {
        businessName: updated.businessName,
        legalName: updated.legalName,
        gstin: updated.gstin,
        panNumber: updated.panNumber,
        addressLine1: updated.addressLine1,
        addressLine2: updated.addressLine2,
        city: updated.city,
        state: updated.state,
        stateCode: updated.stateCode,
        pincode: updated.pincode,
        phone: updated.phone,
        email: updated.email,
        currency: updated.currency,
        businessType: updated.businessType,
        logoUrl: updated.logoUrl,
      },
    };
  } catch (err) {
    if (err instanceof TenantResolutionError) {
      return { success: false, error: "Could not identify your shop. Please reload and try again." };
    }
    if (err instanceof UnauthenticatedError) {
      return { success: false, error: "Your session has expired. Please log in again." };
    }
    console.error("Failed to update business profile:", err);
    return { success: false, error: "Something went wrong saving your changes. Please try again." };
  }
}
