// Single source of truth for what counts as a valid, non-reserved tenant
// subdomain. Used by middleware.ts (routing) and the registration form's
// Zod schema (signup validation) so the two never drift apart.

// Subdomains that are never tenants (platform/marketing routes, infra).
export const RESERVED_SUBDOMAINS = new Set([
  "www",
  "api",
  "app",
  "admin",
  "static",
  "mail",
]);

// Valid DNS label: lowercase alphanumeric, hyphens, 1-63 chars, no leading/
// trailing hyphen.
export const SUBDOMAIN_PATTERN = /^[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?$/;

export function isReservedSubdomain(subdomain: string): boolean {
  return RESERVED_SUBDOMAINS.has(subdomain);
}

/**
 * Parses the tenant subdomain out of a raw `Host` header value, or null if
 * the request targets the bare root domain (no tenant context). Pure
 * string logic only — safe to call from both the Edge runtime
 * (middleware.ts) and the Node runtime (lib/get-current-tenant.ts), which
 * both need to agree on exactly what counts as "this host belongs to
 * tenant X" without duplicating the parsing rules.
 */
export function parseSubdomainFromHost(hostHeader: string, rootDomain: string): string | null {
  const host = hostHeader.split(":")[0].toLowerCase();

  if (host === "localhost" || host === "127.0.0.1") return null;
  if (host.endsWith(".localhost")) {
    return host.slice(0, -".localhost".length) || null;
  }

  if (host === rootDomain || host === `www.${rootDomain}`) return null;
  if (!host.endsWith(`.${rootDomain}`)) return null; // unrelated/foreign host

  const sub = host.slice(0, -(`.${rootDomain}`.length));
  return sub.split(".")[0] || null;
}
