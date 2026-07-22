import { NextResponse, type NextRequest } from "next/server";
import { exchangeLoginToken, SESSION_COOKIE } from "@/lib/auth";
import { TenantResolutionError } from "@/lib/get-current-tenant";

// GET clothing.shop.com/api/session-exchange?token=... — the landing spot
// for the auto-login redirect after signup (see app/register/actions.ts).
// Deliberately outside app/[subdomain]/ — middleware's matcher excludes
// /api entirely, so this resolves as a literal route on whichever host
// hits it, with the tenant still resolved correctly via the Host header
// inside exchangeLoginToken().
export async function GET(request: NextRequest) {
  // Deliberately built from the raw Host header, not request.url /
  // request.nextUrl — Next's dev server normalizes those for *.localhost
  // hosts (collapses e.g. "freshshop.localhost:3000" down to just
  // "localhost:3000"), which silently sent every redirect from this route
  // to the bare root domain instead of the tenant's own subdomain. See
  // the project memory on this exact class of bug from middleware.ts.
  const host = request.headers.get("host") || "";
  const origin = `${request.nextUrl.protocol}//${host}`;

  const token = request.nextUrl.searchParams.get("token");
  const loginUrl = new URL("/login", origin);

  if (!token) {
    return NextResponse.redirect(loginUrl);
  }

  let result;
  try {
    result = await exchangeLoginToken(token);
  } catch (err) {
    if (err instanceof TenantResolutionError) {
      return NextResponse.redirect(loginUrl);
    }
    throw err;
  }

  if (!result) {
    return NextResponse.redirect(loginUrl);
  }

  const response = NextResponse.redirect(new URL("/dashboard", origin));
  response.cookies.set(SESSION_COOKIE, result.sessionId, {
    httpOnly: true,
    secure: process.env.NODE_ENV === "production",
    sameSite: "lax",
    path: "/",
    expires: result.expiresAt,
  });
  return response;
}
