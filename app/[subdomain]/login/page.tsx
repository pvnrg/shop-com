import { StoreIcon } from "lucide-react";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { requireCurrentTenant } from "@/lib/get-current-tenant";
import { LoginForm } from "./LoginForm";

// clothing.shop.com/login — tenant-scoped sign-in. Separate check from
// app/[subdomain]/layout.tsx's own tenant gate: Next.js fetches every
// layout and page in a route in parallel, so a parent's check doesn't
// stop this page from independently rendering (and needing to handle an
// unknown tenant itself) — see lib/get-current-tenant.ts.
export default async function TenantLoginPage() {
  const tenant = await requireCurrentTenant();

  return (
    <main className="flex min-h-screen items-center justify-center bg-muted/30 p-6">
      <Card className="w-full max-w-sm">
        <CardHeader className="items-center text-center">
          <div className="flex size-7 items-center justify-center rounded-md bg-primary text-primary-foreground">
            <StoreIcon className="size-4" />
          </div>
          <CardTitle className="mt-2">{tenant.businessName}</CardTitle>
          <CardDescription>Log in to your dashboard</CardDescription>
        </CardHeader>
        <CardContent>
          <LoginForm />
        </CardContent>
      </Card>
    </main>
  );
}
