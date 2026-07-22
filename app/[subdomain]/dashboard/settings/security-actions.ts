"use server";

import { compare, hash } from "bcryptjs";
import { cookies } from "next/headers";
import { prisma } from "@/lib/prisma";
import { TenantResolutionError } from "@/lib/get-current-tenant";
import {
  requireSessionForAction,
  UnauthenticatedError,
  SESSION_COOKIE,
  listUserSessions,
  revokeUserSession,
  revokeOtherUserSessions,
} from "@/lib/auth";
import { logAuditEvent } from "@/lib/audit";
import { changePasswordSchema, type ChangePasswordInput } from "@/lib/validations/login";

const BCRYPT_COST_FACTOR = 12;

export type SessionRow = {
  id: string;
  userAgent: string | null;
  createdAt: string;
  lastActiveAt: string;
  isCurrent: boolean;
};

export type FetchSessionsResult = { success: true; sessions: SessionRow[] } | { success: false; error: string };

export async function getSessions(): Promise<FetchSessionsResult> {
  try {
    const { session, user } = await requireSessionForAction();
    const sessions = await listUserSessions(user.id);
    return {
      success: true,
      sessions: sessions.map((s) => ({
        id: s.id,
        userAgent: s.userAgent,
        createdAt: s.createdAt.toISOString(),
        lastActiveAt: s.lastActiveAt.toISOString(),
        isCurrent: s.id === session.id,
      })),
    };
  } catch (err) {
    if (err instanceof TenantResolutionError) {
      return { success: false, error: "Could not identify your shop. Please reload and try again." };
    }
    if (err instanceof UnauthenticatedError) {
      return { success: false, error: "Your session has expired. Please log in again." };
    }
    console.error("Failed to load sessions:", err);
    return { success: false, error: "Something went wrong loading your sessions. Please try again." };
  }
}

export type ChangePasswordResult = { success: true } | { success: false; error: string };

// Revokes every OTHER session on success — a password change is exactly
// the moment you want any device you didn't mean to still be logged in
// (lost phone, shared computer) to actually get signed out, not linger
// until its 30-day cookie expires on its own.
export async function changePassword(input: ChangePasswordInput): Promise<ChangePasswordResult> {
  const parsed = changePasswordSchema.safeParse(input);
  if (!parsed.success) {
    return { success: false, error: parsed.error.issues[0]?.message ?? "Invalid password" };
  }
  const { currentPassword, newPassword } = parsed.data;

  try {
    const { session, user, tenant } = await requireSessionForAction();

    const passwordMatches = await compare(currentPassword, user.passwordHash);
    if (!passwordMatches) {
      return { success: false, error: "Current password is incorrect." };
    }

    const passwordHash = await hash(newPassword, BCRYPT_COST_FACTOR);
    await prisma.user.update({ where: { id: user.id }, data: { passwordHash } });
    await revokeOtherUserSessions(user.id, session.id);

    await logAuditEvent({
      tenantId: tenant.id,
      actorUserId: user.id,
      action: "PASSWORD_CHANGED",
      description: `${user.firstName} changed their password`,
      entityType: "User",
      entityId: user.id,
    });

    return { success: true };
  } catch (err) {
    if (err instanceof TenantResolutionError) {
      return { success: false, error: "Could not identify your shop. Please reload and try again." };
    }
    if (err instanceof UnauthenticatedError) {
      return { success: false, error: "Your session has expired. Please log in again." };
    }
    console.error("Failed to change password:", err);
    return { success: false, error: "Something went wrong changing your password. Please try again." };
  }
}

export type RevokeSessionResult = { success: true; signedOutCurrent: boolean } | { success: false; error: string };

export async function revokeSession(sessionId: string): Promise<RevokeSessionResult> {
  try {
    const { session, user, tenant } = await requireSessionForAction();

    const revoked = await revokeUserSession(user.id, sessionId);
    if (!revoked) {
      return { success: false, error: "Session not found." };
    }

    await logAuditEvent({
      tenantId: tenant.id,
      actorUserId: user.id,
      action: "SESSION_REVOKED",
      description: `${user.firstName} signed out a session`,
      entityType: "Session",
      entityId: sessionId,
    });

    const signedOutCurrent = sessionId === session.id;
    if (signedOutCurrent) {
      const cookieStore = await cookies();
      cookieStore.delete(SESSION_COOKIE);
    }

    return { success: true, signedOutCurrent };
  } catch (err) {
    if (err instanceof TenantResolutionError) {
      return { success: false, error: "Could not identify your shop. Please reload and try again." };
    }
    if (err instanceof UnauthenticatedError) {
      return { success: false, error: "Your session has expired. Please log in again." };
    }
    console.error("Failed to revoke session:", err);
    return { success: false, error: "Something went wrong signing out that session. Please try again." };
  }
}

export type RevokeOtherSessionsResult = { success: true; count: number } | { success: false; error: string };

export async function revokeOtherSessions(): Promise<RevokeOtherSessionsResult> {
  try {
    const { session, user, tenant } = await requireSessionForAction();
    const count = await revokeOtherUserSessions(user.id, session.id);

    await logAuditEvent({
      tenantId: tenant.id,
      actorUserId: user.id,
      action: "SESSION_REVOKED",
      description: `${user.firstName} signed out all other sessions (${count})`,
      entityType: "User",
      entityId: user.id,
    });

    return { success: true, count };
  } catch (err) {
    if (err instanceof TenantResolutionError) {
      return { success: false, error: "Could not identify your shop. Please reload and try again." };
    }
    if (err instanceof UnauthenticatedError) {
      return { success: false, error: "Your session has expired. Please log in again." };
    }
    console.error("Failed to revoke other sessions:", err);
    return { success: false, error: "Something went wrong signing out other sessions. Please try again." };
  }
}
