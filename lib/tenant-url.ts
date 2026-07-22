// Builds an absolute URL to a tenant's subdomain. In production this is
// https://{subdomain}.{ROOT_DOMAIN}, matching what middleware.ts expects
// to see as the Host header. In local dev, ROOT_DOMAIN (e.g. "shop.com")
// isn't actually routed to this machine, so we point at {subdomain}.localhost
// instead — otherwise a post-signup redirect would silently leave localhost
// and land on someone else's real domain.
export function getTenantUrl(subdomain: string, path = "/"): string {
  const rootDomain = process.env.ROOT_DOMAIN || "shop.com";

  if (process.env.NODE_ENV !== "production") {
    const port = process.env.PORT || "3000";
    return `http://${subdomain}.localhost:${port}${path}`;
  }

  return `https://${subdomain}.${rootDomain}${path}`;
}

// Same idea in reverse: an absolute URL to the bare root domain (the
// platform admin area, /admin/**) — needed when a request already running
// on a TENANT subdomain (e.g. "Return to admin" while impersonating, see
// app/[subdomain]/dashboard/actions.ts stopImpersonation()) has to send
// the browser back to the root host. A relative "/admin" link would stay
// on the tenant's own subdomain instead.
export function getRootUrl(path = "/"): string {
  const rootDomain = process.env.ROOT_DOMAIN || "shop.com";

  if (process.env.NODE_ENV !== "production") {
    const port = process.env.PORT || "3000";
    return `http://localhost:${port}${path}`;
  }

  return `https://${rootDomain}${path}`;
}
