import "server-only";
import { cache } from "react";
import { headers } from "next/headers";
import { notFound } from "next/navigation";
import { prisma } from "@/lib/prisma";
import { parseSubdomainFromHost, RESERVED_SUBDOMAINS } from "@/lib/subdomain";

const ROOT_DOMAIN = process.env.ROOT_DOMAIN || "shop.com";

export class TenantResolutionError extends Error {}

/**
 * Resolves the current tenant from the request's actual Host header —
 * never from a client-supplied tenantId/subdomain argument. A Server
 * Action that trusted a client-passed tenantId would let any signed-in
 * user on any tenant write data into a tenant they don't belong to just
 * by editing the request payload; reading it off the request the browser
 * is actually connected to closes that off entirely.
 *
 * Server Actions don't receive route params, so this is the only way for
 * one (e.g. createInvoice) to find out which tenant it's operating on.
 *
 * Wrapped in React's per-request cache() — app/[subdomain]/layout.tsx,
 * dashboard/layout.tsx, and individual pages all call this on every
 * render. Without caching that's a separate Postgres round-trip for the
 * identical lookup at every level of the same request; with it, only the
 * first call actually hits the database.
 */
export const getCurrentTenant = cache(async function getCurrentTenant() {
  const headerList = await headers();
  const host = headerList.get("host") || "";
  const subdomain = parseSubdomainFromHost(host, ROOT_DOMAIN);

  if (!subdomain || RESERVED_SUBDOMAINS.has(subdomain)) {
    throw new TenantResolutionError("This request is not scoped to a tenant subdomain");
  }

  const tenant = await prisma.tenant.findUnique({
    where: { subdomain },
    select: {
      id: true,
      subdomain: true,
      businessName: true,
      stateCode: true,
      isActive: true,
      gstin: true,
      addressLine1: true,
      city: true,
      state: true,
      currency: true,
      logoUrl: true,
      businessType: true,
    },
  });

  if (!tenant || !tenant.isActive) {
    throw new TenantResolutionError(`No active tenant found for subdomain "${subdomain}"`);
  }

  return tenant;
});

/**
 * Same lookup, but for layouts/pages rather than Server Actions: renders
 * app/[subdomain]/not-found.tsx instead of throwing.
 *
 * Next.js's App Router fetches data for every matched layout AND the page
 * in a route in parallel, not by waiting for each parent to resolve
 * before starting its children — so a single tenant check in the
 * outermost layout does NOT stop a nested layout or page from also
 * running and throwing its own uncaught TenantResolutionError. Every
 * segment that needs the tenant has to handle the failure itself; this
 * wrapper is what makes that a one-liner instead of a repeated
 * try/catch. The underlying query still only runs once per request
 * either way, since getCurrentTenant() is cache()-wrapped above.
 */
export async function requireCurrentTenant() {
  try {
    return await getCurrentTenant();
  } catch (err) {
    if (err instanceof TenantResolutionError) {
      notFound();
    }
    throw err;
  }
}
