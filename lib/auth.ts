import "server-only";
import { cache } from "react";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import type { UserRole } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { getCurrentTenant, requireCurrentTenant } from "@/lib/get-current-tenant";

// The "back office" roles — everything except OWNER-only team/audit-log
// access, and above CASHIER's point-of-sale-only scope. Used for
// inventory/supplier management, reports, and invoice cancellation — see
// each call site's own comment for why that specific action is manager+.
const MANAGER_ROLES: UserRole[] = ["OWNER", "BILLING_MANAGER"];

export const SESSION_COOKIE = "session_id";
const SESSION_DURATION_MS = 30 * 24 * 60 * 60 * 1000; // 30 days
const EXCHANGE_TOKEN_DURATION_MS = 5 * 60 * 1000; // 5 minutes
// A session untouched for this long is treated as expired even if its
// 30-day absolute deadline hasn't arrived — a lost/stolen device that's
// simply never used again shouldn't stay valid for a month regardless.
const IDLE_TIMEOUT_MS = 7 * 24 * 60 * 60 * 1000; // 7 days
// lastActiveAt is bumped at most this often, not on every single request
// — the point is detecting real inactivity, not logging exact request
// timestamps, and a write-per-request would be pure DB load for no benefit.
const ACTIVITY_TOUCH_INTERVAL_MS = 60 * 60 * 1000; // 1 hour

/**
 * Creates a session row and sets the cookie that points at it. The cookie
 * value is the session's own id (a random UUID) — an opaque bearer token,
 * not a signed/self-verifying JWT, so revoking a session is just deleting
 * the row. No `domain` attribute is set, so the cookie defaults to being
 * host-only: a session created on clothing.shop.com is never sent on
 * requests to a different tenant's subdomain, which is exactly the
 * isolation this app needs and costs nothing extra to get.
 *
 * Only callable from a Server Action or Route Handler — Next.js forbids
 * writing cookies during a plain Server Component render.
 */
export async function createSession(userId: string, tenantId: string | null, userAgent?: string | null) {
  const expiresAt = new Date(Date.now() + SESSION_DURATION_MS);
  const session = await prisma.session.create({
    data: { userId, tenantId, expiresAt, userAgent: userAgent ?? null },
  });

  const cookieStore = await cookies();
  cookieStore.set(SESSION_COOKIE, session.id, {
    httpOnly: true,
    secure: process.env.NODE_ENV === "production",
    sameSite: "lax",
    path: "/",
    expires: expiresAt,
  });

  return session;
}

/** Deletes the session row and clears the cookie. Server Action only. */
export async function destroySession() {
  const cookieStore = await cookies();
  const sessionId = cookieStore.get(SESSION_COOKIE)?.value;
  if (sessionId) {
    await prisma.session.delete({ where: { id: sessionId } }).catch(() => {
      // Already gone (expired cleanup, double logout click) — fine either way.
    });
  }
  cookieStore.delete(SESSION_COOKIE);
}

/**
 * Reads the session cookie and resolves it to a session + user, or null.
 * Read-only (never writes), so safe to call from Server Components as
 * well as Server Actions. cache()-wrapped for the same reason
 * getCurrentTenant() is — multiple layouts/pages in one request each
 * check auth, and this keeps that to one DB round trip.
 */
export const getCurrentSession = cache(async () => {
  const cookieStore = await cookies();
  const sessionId = cookieStore.get(SESSION_COOKIE)?.value;
  if (!sessionId) return null;

  const session = await prisma.session.findUnique({
    where: { id: sessionId },
    include: { user: true },
  });

  if (!session || session.expiresAt < new Date() || !session.user.isActive) {
    return null;
  }

  const now = Date.now();
  if (now - session.lastActiveAt.getTime() > IDLE_TIMEOUT_MS) {
    // Doesn't delete the row — an idle-expired session still exists as a
    // record (visible in "active sessions" until its absolute expiry, or
    // until explicitly revoked), it's just no longer valid to authenticate
    // with. Matches how the absolute-expiry check above works too.
    return null;
  }

  if (now - session.lastActiveAt.getTime() > ACTIVITY_TOUCH_INTERVAL_MS) {
    await prisma.session.update({ where: { id: session.id }, data: { lastActiveAt: new Date() } });
  }

  return session;
});

// Impersonation sessions deliberately expire far sooner than a normal
// 30-day login — a superadmin browsing as a shop's owner is meant to be a
// brief, supervised check, not a standing credential quietly sitting in
// their browser. See exchangeLoginToken()'s branch on impersonatedByUserId.
const IMPERSONATION_SESSION_DURATION_MS = 60 * 60 * 1000; // 1 hour

/**
 * Creates a short-lived, single-use token for establishing a session on a
 * DIFFERENT host than the one creating it. Registration happens on the
 * root domain (shop.com/register), but the resulting session has to exist
 * on the brand-new tenant's own subdomain, and a cookie set on one host is
 * never sent to another — there's no way to "hand off" a normal session
 * across that redirect. This token rides in the redirect URL's query
 * string instead; exchangeLoginToken() (called from a route handler that
 * *is* running on the target subdomain) consumes it and issues a real
 * session there.
 *
 * Reuses the Session table itself as the token store rather than adding a
 * separate one — a short expiry is what keeps it safe to put in a URL.
 *
 * `impersonatedByUserId`, when passed, is a superadmin logging in AS
 * `userId` rather than `userId` logging in themselves (see
 * app/admin/(protected)/tenants/[id]/actions.ts startImpersonation()) —
 * carried through to the real session exchangeLoginToken() issues, so the
 * whole app can tell an impersonated session apart from a normal one.
 */
export async function createLoginExchangeToken(userId: string, tenantId: string, impersonatedByUserId?: string) {
  const expiresAt = new Date(Date.now() + EXCHANGE_TOKEN_DURATION_MS);
  const token = await prisma.session.create({
    data: { userId, tenantId, expiresAt, impersonatedByUserId: impersonatedByUserId ?? null },
  });
  return token.id;
}

/**
 * Consumes an exchange token: deletes it (so it can never be replayed,
 * even within its 5-minute window) and returns the data needed for a
 * fresh full-length session, WITHOUT setting the cookie itself — the
 * caller (a Route Handler) should set it directly on the NextResponse
 * it's already constructing, rather than relying on next/headers'
 * cookies() to correctly attach to a manually-built redirect response.
 * Returns null if the token is missing, expired, or scoped to a
 * different tenant than the current request is actually on.
 */
export async function exchangeLoginToken(
  token: string
): Promise<{ sessionId: string; expiresAt: Date } | null> {
  const tenant = await getCurrentTenant();

  const record = await prisma.session.findUnique({ where: { id: token } });
  if (!record || record.tenantId !== tenant.id || record.expiresAt < new Date()) {
    return null;
  }

  await prisma.session.delete({ where: { id: token } }).catch(() => {});

  const expiresAt = new Date(
    Date.now() + (record.impersonatedByUserId ? IMPERSONATION_SESSION_DURATION_MS : SESSION_DURATION_MS)
  );
  const session = await prisma.session.create({
    data: { userId: record.userId, tenantId: tenant.id, expiresAt, impersonatedByUserId: record.impersonatedByUserId },
  });

  return { sessionId: session.id, expiresAt };
}

export class UnauthenticatedError extends Error {}

/**
 * For layouts/pages: requires a valid session scoped to the tenant this
 * request's Host header actually resolves to, redirecting to /login
 * otherwise. Next.js fetches every layout and page in a route in
 * parallel (see lib/get-current-tenant.ts's comment on the same issue for
 * tenant existence) — a parent layout calling this does NOT stop a child
 * page from also rendering without its own check, so every protected
 * segment needs to call this itself. The underlying queries are both
 * cache()-wrapped, so that redundancy is free.
 *
 * Uses requireCurrentTenant() (not getCurrentTenant()) deliberately: a
 * session cookie can outlive the tenant it points at (deactivated,
 * deleted, or just a stale cookie from a different subdomain sharing this
 * browser). getCurrentTenant() throws TenantResolutionError in that case,
 * and an uncaught throw here trips Next's generic error boundary — a raw
 * 500 — instead of the graceful not-found every other segment gets.
 */
export async function requireSession() {
  const [session, tenant] = await Promise.all([getCurrentSession(), requireCurrentTenant()]);

  if (!session || session.tenantId !== tenant.id) {
    redirect("/login");
  }

  return { session, user: session.user, tenant };
}

/**
 * Same check, for Server Actions. A mutating action's endpoint isn't
 * protected just because the page that normally calls it happens to be
 * gated by requireSession() — someone could invoke the action directly.
 * Throws instead of redirecting, since these actions already return a
 * {success, error} result to their caller rather than doing a hard
 * navigation mid-form.
 */
export async function requireSessionForAction() {
  const [session, tenant] = await Promise.all([getCurrentSession(), getCurrentTenant()]);

  if (!session || session.tenantId !== tenant.id) {
    throw new UnauthenticatedError("You must be signed in to do this.");
  }

  return { session, user: session.user, tenant };
}

/**
 * Team management and the audit log are OWNER-only — a BILLING_MANAGER or
 * CASHIER shouldn't be able to add/remove teammates or read the activity
 * trail just because they're signed in. Redirects to the dashboard rather
 * than notFound(): the page genuinely exists, the user just can't see it,
 * which a plain redirect communicates without a confusing "not found" for
 * something that (from an OWNER's perspective) very much is there.
 */
export async function requireOwnerSession() {
  const result = await requireSession();
  if (result.user.role !== "OWNER") {
    redirect("/dashboard");
  }
  return result;
}

/** Same OWNER-only check, for Server Actions — see requireOwnerSession(). */
export async function requireOwnerSessionForAction() {
  const result = await requireSessionForAction();
  if (result.user.role !== "OWNER") {
    throw new UnauthenticatedError("Only the shop owner can do this.");
  }
  return result;
}

/**
 * OWNER or BILLING_MANAGER — the "back office" tier, above CASHIER's
 * point-of-sale-only scope. Gates catalog/supplier management, reports,
 * and invoice cancellation: a cashier can sell and take payment, but
 * shouldn't be able to void a sale, reconfigure stock, or export the
 * shop's tax/sales data. Same redirect-to-dashboard pattern as
 * requireOwnerSession() — the page exists, this role just can't see it.
 */
export async function requireManagerSession() {
  const result = await requireSession();
  if (!MANAGER_ROLES.includes(result.user.role)) {
    redirect("/dashboard");
  }
  return result;
}

/** Same OWNER/BILLING_MANAGER check, for Server Actions — see requireManagerSession(). */
export async function requireManagerSessionForAction() {
  const result = await requireSessionForAction();
  if (!MANAGER_ROLES.includes(result.user.role)) {
    throw new UnauthenticatedError("Only an owner or billing manager can do this.");
  }
  return result;
}

/**
 * For the platform-wide /admin/** area (app/admin/(protected)/**) — a
 * SUPERADMIN isn't scoped to any tenant (see User.tenantId's comment), so
 * this deliberately does NOT go through requireSession()/getCurrentTenant()
 * at all: there's no subdomain to resolve here, and a superadmin's own
 * session has tenantId === null, which would fail every tenant-scoped
 * check anyway. Just checks who's signed in and what role they hold.
 */
export async function requireSuperAdminSession() {
  const session = await getCurrentSession();
  if (!session || session.user.role !== "SUPERADMIN") {
    redirect("/admin/login");
  }
  return { session, user: session.user };
}

/** Same SUPERADMIN-only check, for Server Actions — see requireSuperAdminSession(). */
export async function requireSuperAdminSessionForAction() {
  const session = await getCurrentSession();
  if (!session || session.user.role !== "SUPERADMIN") {
    throw new UnauthenticatedError("You must be signed in as a platform admin to do this.");
  }
  return { session, user: session.user };
}

/**
 * Every non-expired session belonging to a user — the "sign out other
 * devices" list. Scoped by userId only (not tenantId): a user only ever
 * belongs to one tenant in this app (see the User model's tenantId
 * comment), so their sessions are inherently already tenant-scoped by
 * virtue of who they are.
 */
export async function listUserSessions(userId: string) {
  return prisma.session.findMany({
    where: { userId, expiresAt: { gt: new Date() } },
    orderBy: { lastActiveAt: "desc" },
    select: { id: true, userAgent: true, createdAt: true, lastActiveAt: true },
  });
}

/**
 * Revokes one session — the caller must own it. Takes userId explicitly
 * rather than trusting a bare sessionId, so a signed-in user can only ever
 * revoke their OWN sessions, never guess/enumerate someone else's by id.
 */
export async function revokeUserSession(userId: string, sessionId: string): Promise<boolean> {
  const result = await prisma.session.deleteMany({ where: { id: sessionId, userId } });
  return result.count > 0;
}

/** "Sign out everywhere else" — every session for this user except one. */
export async function revokeOtherUserSessions(userId: string, exceptSessionId: string): Promise<number> {
  const result = await prisma.session.deleteMany({ where: { userId, id: { not: exceptSessionId } } });
  return result.count;
}
