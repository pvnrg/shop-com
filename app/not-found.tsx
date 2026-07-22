import { headers } from "next/headers";
import { StoreIcon } from "lucide-react";
import { Button } from "@/components/ui/button";

// App-wide 404 — also the one Next.js actually renders for a notFound()
// call anywhere in the tree, including app/[subdomain]/layout.tsx (unknown
// tenant subdomain). Next.js doesn't reliably use a nested not-found.tsx
// unless a root one exists, and in practice still falls back to this root
// file for most cases even when a nested one is present — so this has to
// handle both "shop.com/some-bad-path" and "unknownshop.shop.com/anything"
// gracefully, hence reading the Host header to link back to the right root
// domain rather than assuming a fixed one.
export default async function NotFound() {
  const requestHeaders = await headers();
  const host = requestHeaders.get("host") || process.env.ROOT_DOMAIN || "shop.com";
  const bareHost = host.split(":")[0];
  const isLocalhost = bareHost === "localhost" || bareHost.endsWith(".localhost");

  const rootHost = isLocalhost
    ? host.replace(/^.*?(localhost(?::\d+)?)$/, "$1")
    : process.env.ROOT_DOMAIN || "shop.com";
  const protocol = isLocalhost ? "http" : "https";

  return (
    <main className="flex min-h-screen flex-col items-center justify-center gap-4 p-6 text-center">
      <div className="flex size-10 items-center justify-center rounded-lg bg-primary text-primary-foreground">
        <StoreIcon className="size-5" />
      </div>
      <div>
        <h1 className="text-xl font-semibold">Page not found</h1>
        <p className="mt-1 text-sm text-muted-foreground">
          Check the address, or this shop may not exist.
        </p>
      </div>
      <Button nativeButton={false} render={<a href={`${protocol}://${rootHost}`} />}>
        Go to {rootHost}
      </Button>
    </main>
  );
}
