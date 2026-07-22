"use server";

import { hash } from "bcryptjs";
import { Prisma } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { TenantResolutionError } from "@/lib/get-current-tenant";
import { requireOwnerSessionForAction, UnauthenticatedError } from "@/lib/auth";
import { logAuditEvent } from "@/lib/audit";
import {
  addTeamMemberSchema,
  updateTeamMemberRoleSchema,
  resetTeamMemberPasswordSchema,
  type AddTeamMemberInput,
  type UpdateTeamMemberRoleInput,
  type ResetTeamMemberPasswordInput,
} from "@/lib/validations/team";

const BCRYPT_COST_FACTOR = 12;

export type TeamMemberRow = {
  id: string;
  firstName: string;
  lastName: string | null;
  email: string;
  phone: string | null;
  role: "OWNER" | "BILLING_MANAGER" | "CASHIER";
  isActive: boolean;
  lastLoginAt: string | null;
};

function serializeMember(member: {
  id: string;
  firstName: string;
  lastName: string | null;
  email: string;
  phone: string | null;
  role: string;
  isActive: boolean;
  lastLoginAt: Date | null;
}): TeamMemberRow {
  return {
    id: member.id,
    firstName: member.firstName,
    lastName: member.lastName,
    email: member.email,
    phone: member.phone,
    role: member.role as TeamMemberRow["role"],
    isActive: member.isActive,
    lastLoginAt: member.lastLoginAt ? member.lastLoginAt.toISOString() : null,
  };
}

class SelfTargetError extends Error {}

function fullName(firstName: string, lastName: string | null): string {
  return [firstName, lastName].filter(Boolean).join(" ");
}

export type FetchTeamResult = { success: true; members: TeamMemberRow[] } | { success: false; error: string };

export async function getTeamMembers(): Promise<FetchTeamResult> {
  try {
    const { tenant } = await requireOwnerSessionForAction();
    const members = await prisma.user.findMany({
      where: { tenantId: tenant.id },
      orderBy: { createdAt: "asc" },
    });
    return { success: true, members: members.map(serializeMember) };
  } catch (err) {
    if (err instanceof TenantResolutionError) {
      return { success: false, error: "Could not identify your shop. Please reload and try again." };
    }
    if (err instanceof UnauthenticatedError) {
      return { success: false, error: "Your session has expired, or you don't have access to this page." };
    }
    console.error("Failed to load team members:", err);
    return { success: false, error: "Something went wrong loading your team. Please try again." };
  }
}

export type AddTeamMemberResult = { success: true; member: TeamMemberRow } | { success: false; error: string };

export async function addTeamMember(input: AddTeamMemberInput): Promise<AddTeamMemberResult> {
  const parsed = addTeamMemberSchema.safeParse(input);
  if (!parsed.success) {
    return { success: false, error: parsed.error.issues[0]?.message ?? "Invalid team member data" };
  }
  const { firstName, lastName, email, phone, role, password } = parsed.data;

  try {
    const { tenant, user: actor } = await requireOwnerSessionForAction();
    const passwordHash = await hash(password, BCRYPT_COST_FACTOR);

    const member = await prisma.user.create({
      data: { tenantId: tenant.id, firstName, lastName, email, phone, role, passwordHash },
    });

    await logAuditEvent({
      tenantId: tenant.id,
      actorUserId: actor.id,
      action: "TEAM_MEMBER_ADDED",
      description: `Added ${fullName(firstName, lastName ?? null)} (${email}) as ${role}`,
      entityType: "User",
      entityId: member.id,
    });

    return { success: true, member: serializeMember(member) };
  } catch (err) {
    if (err instanceof TenantResolutionError) {
      return { success: false, error: "Could not identify your shop. Please reload and try again." };
    }
    if (err instanceof UnauthenticatedError) {
      return { success: false, error: "Your session has expired, or you don't have access to this page." };
    }
    if (err instanceof Prisma.PrismaClientKnownRequestError && err.code === "P2002") {
      return { success: false, error: `A team member with email "${email}" already exists.` };
    }
    console.error("Failed to add team member:", err);
    return { success: false, error: "Something went wrong adding this team member. Please try again." };
  }
}

export type UpdateTeamMemberResult = { success: true; member: TeamMemberRow } | { success: false; error: string };

export async function updateTeamMemberRole(input: UpdateTeamMemberRoleInput): Promise<UpdateTeamMemberResult> {
  const parsed = updateTeamMemberRoleSchema.safeParse(input);
  if (!parsed.success) {
    return { success: false, error: parsed.error.issues[0]?.message ?? "Invalid role" };
  }
  const { userId, role } = parsed.data;

  try {
    const { tenant, user: actor } = await requireOwnerSessionForAction();
    if (userId === actor.id) throw new SelfTargetError();

    const result = await prisma.user.updateMany({ where: { id: userId, tenantId: tenant.id }, data: { role } });
    if (result.count === 0) {
      return { success: false, error: "Team member not found." };
    }
    const member = await prisma.user.findFirstOrThrow({ where: { id: userId, tenantId: tenant.id } });

    await logAuditEvent({
      tenantId: tenant.id,
      actorUserId: actor.id,
      action: "TEAM_MEMBER_ROLE_CHANGED",
      description: `Changed ${fullName(member.firstName, member.lastName)}'s role to ${role}`,
      entityType: "User",
      entityId: member.id,
    });

    return { success: true, member: serializeMember(member) };
  } catch (err) {
    if (err instanceof TenantResolutionError) {
      return { success: false, error: "Could not identify your shop. Please reload and try again." };
    }
    if (err instanceof UnauthenticatedError) {
      return { success: false, error: "Your session has expired, or you don't have access to this page." };
    }
    if (err instanceof SelfTargetError) {
      return { success: false, error: "You can't change your own role." };
    }
    console.error("Failed to update team member role:", err);
    return { success: false, error: "Something went wrong updating this team member. Please try again." };
  }
}

// No email invite flow exists (see AddTeamMemberModal.tsx), so there's
// also no self-service "forgot password" for a team member — this is the
// admin-side equivalent: the owner sets a new temp password and shares it
// out-of-band, same pattern as adding the member in the first place.
// Revokes the member's existing sessions so the old password can't keep
// authenticating a device that's already logged in somewhere.
export async function resetTeamMemberPassword(
  input: ResetTeamMemberPasswordInput
): Promise<UpdateTeamMemberResult> {
  const parsed = resetTeamMemberPasswordSchema.safeParse(input);
  if (!parsed.success) {
    return { success: false, error: parsed.error.issues[0]?.message ?? "Invalid password" };
  }
  const { userId, newPassword } = parsed.data;

  try {
    const { tenant, user: actor } = await requireOwnerSessionForAction();
    if (userId === actor.id) throw new SelfTargetError();

    const passwordHash = await hash(newPassword, BCRYPT_COST_FACTOR);
    const result = await prisma.user.updateMany({ where: { id: userId, tenantId: tenant.id }, data: { passwordHash } });
    if (result.count === 0) {
      return { success: false, error: "Team member not found." };
    }
    await prisma.session.deleteMany({ where: { userId } });

    const member = await prisma.user.findFirstOrThrow({ where: { id: userId, tenantId: tenant.id } });

    await logAuditEvent({
      tenantId: tenant.id,
      actorUserId: actor.id,
      action: "TEAM_MEMBER_PASSWORD_RESET",
      description: `${actor.firstName} reset ${fullName(member.firstName, member.lastName)}'s password`,
      entityType: "User",
      entityId: member.id,
    });

    return { success: true, member: serializeMember(member) };
  } catch (err) {
    if (err instanceof TenantResolutionError) {
      return { success: false, error: "Could not identify your shop. Please reload and try again." };
    }
    if (err instanceof UnauthenticatedError) {
      return { success: false, error: "Your session has expired, or you don't have access to this page." };
    }
    if (err instanceof SelfTargetError) {
      return { success: false, error: "Use \"Change my password\" in Settings to change your own." };
    }
    console.error("Failed to reset team member password:", err);
    return { success: false, error: "Something went wrong resetting this password. Please try again." };
  }
}

export async function setTeamMemberActive(userId: string, isActive: boolean): Promise<UpdateTeamMemberResult> {
  try {
    const { tenant, user: actor } = await requireOwnerSessionForAction();
    if (userId === actor.id) throw new SelfTargetError();

    const result = await prisma.user.updateMany({ where: { id: userId, tenantId: tenant.id }, data: { isActive } });
    if (result.count === 0) {
      return { success: false, error: "Team member not found." };
    }
    const member = await prisma.user.findFirstOrThrow({ where: { id: userId, tenantId: tenant.id } });

    await logAuditEvent({
      tenantId: tenant.id,
      actorUserId: actor.id,
      action: isActive ? "TEAM_MEMBER_REACTIVATED" : "TEAM_MEMBER_DEACTIVATED",
      description: `${isActive ? "Reactivated" : "Deactivated"} ${fullName(member.firstName, member.lastName)}`,
      entityType: "User",
      entityId: member.id,
    });

    return { success: true, member: serializeMember(member) };
  } catch (err) {
    if (err instanceof TenantResolutionError) {
      return { success: false, error: "Could not identify your shop. Please reload and try again." };
    }
    if (err instanceof UnauthenticatedError) {
      return { success: false, error: "Your session has expired, or you don't have access to this page." };
    }
    if (err instanceof SelfTargetError) {
      return { success: false, error: "You can't deactivate your own account." };
    }
    console.error("Failed to update team member status:", err);
    return { success: false, error: "Something went wrong updating this team member. Please try again." };
  }
}
