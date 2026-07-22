"use server";

import { compare } from "bcryptjs";
import { headers } from "next/headers";
import { prisma } from "@/lib/prisma";
import { getCurrentTenant, TenantResolutionError } from "@/lib/get-current-tenant";
import { createSession } from "@/lib/auth";
import { logAuditEvent } from "@/lib/audit";
import { checkLoginLockout, clearLoginAttempts, recordFailedLogin } from "@/lib/login-attempts";
import { loginSchema } from "@/lib/validations/login";

export type LoginState = {
  status: "idle" | "error" | "success";
  formError?: string;
};

export async function login(_prevState: LoginState, formData: FormData): Promise<LoginState> {
  const parsed = loginSchema.safeParse({
    email: formData.get("email"),
    password: formData.get("password"),
  });
  if (!parsed.success) {
    return { status: "error", formError: parsed.error.issues[0]?.message ?? "Invalid input" };
  }
  const { email, password } = parsed.data;

  let tenant;
  try {
    tenant = await getCurrentTenant();
  } catch (err) {
    if (err instanceof TenantResolutionError) {
      return { status: "error", formError: "Could not identify your shop. Please reload and try again." };
    }
    throw err;
  }

  // Checked before anything else, and keyed by (tenant, email) rather than
  // a resolved User row — see the LoginAttempt model comment in
  // schema.prisma. This has to behave identically for real and fake
  // emails, or the lockout itself becomes a way to tell them apart.
  const lockout = await checkLoginLockout(tenant.id, email);
  if (lockout.locked) {
    return {
      status: "error",
      formError: `Too many failed attempts. Try again in ${lockout.retryAfterMinutes} minute${lockout.retryAfterMinutes === 1 ? "" : "s"}.`,
    };
  }

  const user = await prisma.user.findFirst({
    where: { tenantId: tenant.id, email },
  });

  // Same message whether the email doesn't exist or the password is wrong
  // — don't give an attacker a way to enumerate registered emails.
  const invalidCredentials = { status: "error" as const, formError: "Invalid email or password." };

  if (!user || !user.isActive) {
    await recordFailedLogin(tenant.id, email);
    return invalidCredentials;
  }

  const passwordMatches = await compare(password, user.passwordHash);
  if (!passwordMatches) {
    await recordFailedLogin(tenant.id, email);
    return invalidCredentials;
  }

  await clearLoginAttempts(tenant.id, email);

  await prisma.user.update({
    where: { id: user.id },
    data: { lastLoginAt: new Date() },
  });

  const userAgent = (await headers()).get("user-agent");
  await createSession(user.id, tenant.id, userAgent);

  await logAuditEvent({
    tenantId: tenant.id,
    actorUserId: user.id,
    action: "LOGIN",
    description: `${user.firstName} logged in`,
    entityType: "User",
    entityId: user.id,
  });

  // Deliberately not calling redirect("/dashboard") here: Next's client
  // router treats that as a soft, RSC-cache-backed navigation, which was
  // observed serving a stale not-found render for /dashboard immediately
  // after login even though the session was valid (a hard reload of the
  // same URL always rendered correctly). Returning success and letting
  // LoginForm do a real top-level navigation — the same workaround
  // RegisterForm already uses for its cross-origin redirect — sidesteps
  // that cache entirely.
  return { status: "success" };
}
