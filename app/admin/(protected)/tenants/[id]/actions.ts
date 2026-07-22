"use server";

import { hash } from "bcryptjs";
import { prisma } from "@/lib/prisma";
import { createLoginExchangeToken, requireSuperAdminSessionForAction, UnauthenticatedError } from "@/lib/auth";
import { logAuditEvent } from "@/lib/audit";
import { getTenantUrl } from "@/lib/tenant-url";
import { resetTeamMemberPasswordSchema, type ResetTeamMemberPasswordInput } from "@/lib/validations/team";

const BCRYPT_COST_FACTOR = 12;

class NotFoundError extends Error {}

export type ToggleTenantActiveResult = { success: true; isActive: boolean } | { success: false; error: string };

// Deactivating flips Tenant.isActive — which lib/get-current-tenant.ts
// already treats as "this shop doesn't exist" for every request on its
// subdomain (login included), so this alone fully locks the shop out. On
// top of that, every existing session for the shop's team is deleted
// outright rather than left to expire naturally, so deactivation takes
// effect immediately instead of "next time their session is checked."
export async function toggleTenantActive(tenantId: string, nextActive: boolean): Promise<ToggleTenantActiveResult> {
  try {
    const { user } = await requireSuperAdminSessionForAction();

    const tenant = await prisma.tenant.update({
      where: { id: tenantId },
      data: { isActive: nextActive },
    });

    if (!nextActive) {
      await prisma.session.deleteMany({ where: { tenantId } });
    }

    await logAuditEvent({
      tenantId: tenant.id,
      actorUserId: user.id,
      action: nextActive ? "TENANT_ACTIVATED" : "TENANT_DEACTIVATED",
      description: `Platform admin ${user.firstName} ${nextActive ? "reactivated" : "deactivated"} this shop`,
      entityType: "Tenant",
      entityId: tenant.id,
    });

    return { success: true, isActive: tenant.isActive };
  } catch (err) {
    if (err instanceof UnauthenticatedError) {
      return { success: false, error: "Your session has expired. Please log in again." };
    }
    console.error("Failed to toggle tenant active state:", err);
    return { success: false, error: "Something went wrong. Please try again." };
  }
}

export type ResetUserPasswordResult = { success: true } | { success: false; error: string };

// Support tool: a shop owner locked out with no team member able to reset
// them (only OWNER can reset a teammate — see
// app/[subdomain]/dashboard/team/actions.ts resetTeamMemberPassword() —
// but nobody in-tenant can reset an OWNER) has to go through the platform
// admin. `tenantId` is required and checked against the target user's own
// tenantId rather than trusting the row lookup alone, so this can only
// ever touch a member of the specific shop this page is already showing —
// not an arbitrary user id typed into the request by hand.
export async function resetUserPassword(
  tenantId: string,
  input: ResetTeamMemberPasswordInput
): Promise<ResetUserPasswordResult> {
  const parsed = resetTeamMemberPasswordSchema.safeParse(input);
  if (!parsed.success) {
    return { success: false, error: parsed.error.issues[0]?.message ?? "Invalid password" };
  }
  const { userId, newPassword } = parsed.data;

  try {
    const { user: actor } = await requireSuperAdminSessionForAction();

    const target = await prisma.user.findFirst({ where: { id: userId, tenantId } });
    if (!target) throw new NotFoundError();

    const passwordHash = await hash(newPassword, BCRYPT_COST_FACTOR);
    await prisma.user.update({ where: { id: userId }, data: { passwordHash } });
    await prisma.session.deleteMany({ where: { userId } });

    await logAuditEvent({
      tenantId,
      actorUserId: actor.id,
      action: "SUPERADMIN_PASSWORD_RESET",
      description: `Platform admin ${actor.firstName} reset ${target.firstName} ${target.lastName ?? ""}`.trim() + "'s password",
      entityType: "User",
      entityId: target.id,
    });

    return { success: true };
  } catch (err) {
    if (err instanceof UnauthenticatedError) {
      return { success: false, error: "Your session has expired. Please log in again." };
    }
    if (err instanceof NotFoundError) {
      return { success: false, error: "That team member could not be found." };
    }
    console.error("Failed to reset user password:", err);
    return { success: false, error: "Something went wrong resetting this password. Please try again." };
  }
}

export type StartImpersonationResult = { success: true; redirectUrl: string } | { success: false; error: string };

// "Log in as" — issues a real session for `targetUserId` via the same
// cross-subdomain exchange-token handoff registration uses (see
// lib/auth.ts createLoginExchangeToken()/exchangeLoginToken() and
// app/api/session-exchange/route.ts), just tagged with
// impersonatedByUserId so it's visibly distinct everywhere: the
// resulting session expires in 1 hour instead of 30 days, the tenant's own
// dashboard shows a "you're being viewed by a platform admin" banner (see
// app/[subdomain]/layout.tsx), and both starting and ending it are logged
// into that shop's own audit trail, not just the platform's.
export async function startImpersonation(tenantId: string, targetUserId: string): Promise<StartImpersonationResult> {
  try {
    const { user: admin } = await requireSuperAdminSessionForAction();

    const tenant = await prisma.tenant.findUnique({ where: { id: tenantId } });
    if (!tenant) return { success: false, error: "Shop not found." };
    if (!tenant.isActive) return { success: false, error: "This shop is deactivated — reactivate it first." };

    const target = await prisma.user.findFirst({ where: { id: targetUserId, tenantId } });
    if (!target) return { success: false, error: "Team member not found." };
    if (!target.isActive) return { success: false, error: "This team member is deactivated." };

    const token = await createLoginExchangeToken(target.id, tenant.id, admin.id);

    await logAuditEvent({
      tenantId: tenant.id,
      actorUserId: admin.id,
      action: "SUPERADMIN_IMPERSONATION_STARTED",
      description: `Platform admin ${admin.firstName} logged in as ${target.firstName} ${target.lastName ?? ""}`.trim(),
      entityType: "User",
      entityId: target.id,
    });

    return { success: true, redirectUrl: getTenantUrl(tenant.subdomain, `/api/session-exchange?token=${token}`) };
  } catch (err) {
    if (err instanceof UnauthenticatedError) {
      return { success: false, error: "Your session has expired. Please log in again." };
    }
    console.error("Failed to start impersonation:", err);
    return { success: false, error: "Something went wrong. Please try again." };
  }
}
