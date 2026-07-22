import { NextResponse } from "next/server";
import type { NextRequest } from "next/server";
import { RESERVED_SUBDOMAINS, SUBDOMAIN_PATTERN, parseSubdomainFromHost } from "@/lib/subdomain";

// Configure per environment, e.g. ROOT_DOMAIN=shop.com in production.
const ROOT_DOMAIN = process.env.ROOT_DOMAIN || "shop.com";

export function middleware(request: NextRequest) {
  const url = request.nextUrl;
  const hostname = request.headers.get("host") || "";
  const subdomain = parseSubdomainFromHost(hostname, ROOT_DOMAIN);

  // Root domain (shop.com), www, or bare localhost: normal routing.
  // Covers the marketing site, /login, /register, and everything else
  // that lives directly under app/.
  if (!subdomain) {
    return NextResponse.next();
  }

  // Syntactically invalid or reserved -> not a real tenant. Rewritten
  // in-place to the marketing homepage rather than a cross-host redirect:
  // a redirect here would have to change the Host the browser is on, and
  // Next.js's dev server collapses same-looking *.localhost redirect
  // targets to a relative Location, which loops forever against the
  // subdomain it's supposed to be leaving. A same-origin rewrite has no
  // Location header at all, so it's immune to that and behaves
  // identically in dev and production.
  if (RESERVED_SUBDOMAINS.has(subdomain) || !SUBDOMAIN_PATTERN.test(subdomain)) {
    const homeUrl = url.clone();
    homeUrl.pathname = "/";
    homeUrl.search = "";
    return NextResponse.rewrite(homeUrl);
  }

  // Whether the subdomain actually corresponds to a live tenant in the
  // database can't be cheaply checked here (middleware runs on the Edge
  // runtime, and Prisma needs Node.js) — that lookup happens in
  // app/[subdomain]/layout.tsx, which 404s for unknown or deactivated
  // tenants. This layer only handles cheap, edge-safe validation.

  // clothing.shop.com/dashboard -> internally /clothing/dashboard,
  // resolved by app/[subdomain]/dashboard/page.tsx. The address bar still
  // shows clothing.shop.com/dashboard to the visitor.
  const rewrittenUrl = url.clone();
  rewrittenUrl.pathname = `/${subdomain}${url.pathname}`;
  return NextResponse.rewrite(rewrittenUrl);
}

export const config = {
  matcher: [
    // Skip API routes, Next internals, and any request for a file with an
    // extension (favicon.ico, /logo.png, etc.) — nothing there needs
    // tenant-path rewriting.
    "/((?!api|_next/static|_next/image|favicon.ico|.*\\..*).*)",
  ],
};
