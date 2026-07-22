"use server";

import { compare } from "bcryptjs";
import { headers } from "next/headers";
import { prisma } from "@/lib/prisma";
import { createSession } from "@/lib/auth";
import { checkLoginLockout, clearLoginAttempts, recordFailedLogin } from "@/lib/login-attempts";
import { loginSchema } from "@/lib/validations/login";

export type AdminLoginState = {
  status: "idle" | "error" | "success";
  formError?: string;
};

// Platform-wide sign-in — deliberately separate from
// app/[subdomain]/login/actions.ts's tenant-scoped login: a SUPERADMIN has
// no tenant (tenantId === null), so there's no subdomain to resolve here
// and every lookup below is global rather than tenant-scoped. See
// lib/login-attempts.ts for how rate-limiting works without a tenantId.
export async function loginSuperAdmin(_prevState: AdminLoginState, formData: FormData): Promise<AdminLoginState> {
  const parsed = loginSchema.safeParse({
    email: formData.get("email"),
    password: formData.get("password"),
  });
  if (!parsed.success) {
    return { status: "error", formError: parsed.error.issues[0]?.message ?? "Invalid input" };
  }
  const { email, password } = parsed.data;

  const lockout = await checkLoginLockout(null, email);
  if (lockout.locked) {
    return {
      status: "error",
      formError: `Too many failed attempts. Try again in ${lockout.retryAfterMinutes} minute${lockout.retryAfterMinutes === 1 ? "" : "s"}.`,
    };
  }

  const user = await prisma.user.findFirst({
    where: { tenantId: null, role: "SUPERADMIN", email },
  });

  // Same message whether the email doesn't exist or the password is wrong
  // — don't give an attacker a way to enumerate admin emails.
  const invalidCredentials = { status: "error" as const, formError: "Invalid email or password." };

  if (!user || !user.isActive) {
    await recordFailedLogin(null, email);
    return invalidCredentials;
  }

  const passwordMatches = await compare(password, user.passwordHash);
  if (!passwordMatches) {
    await recordFailedLogin(null, email);
    return invalidCredentials;
  }

  await clearLoginAttempts(null, email);

  await prisma.user.update({
    where: { id: user.id },
    data: { lastLoginAt: new Date() },
  });

  const userAgent = (await headers()).get("user-agent");
  await createSession(user.id, null, userAgent);

  // No cross-tenant audit trail exists for a superadmin's own login (see
  // app/admin/(protected)/page.tsx's activity feed, which is scoped to
  // per-tenant events) — out of scope for this pass.

  return { status: "success" };
}
