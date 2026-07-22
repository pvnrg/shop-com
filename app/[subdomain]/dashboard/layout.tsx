import type { ReactNode } from "react";
import { SidebarInset, SidebarProvider, SidebarTrigger } from "@/components/ui/sidebar";
import { Separator } from "@/components/ui/separator";
import { requireSession } from "@/lib/auth";
import { AppSidebar } from "./AppSidebar";

export default async function DashboardLayout({ children }: { children: ReactNode }) {
  // Next fetches every layout/page in the route in parallel, so this
  // needs its own auth/tenant check even though app/[subdomain]/layout.tsx
  // already checks tenant existence — see the comments in
  // lib/get-current-tenant.ts and lib/auth.ts. The underlying queries only
  // run once per request either way (both cache()-wrapped).
  const { tenant, user } = await requireSession();

  return (
    <SidebarProvider>
      <AppSidebar
        businessName={tenant.businessName}
        user={{ name: user.firstName, email: user.email, role: user.role }}
      />
      <SidebarInset>
        <header className="flex h-14 shrink-0 items-center gap-2 border-b px-4">
          <SidebarTrigger />
          <Separator orientation="vertical" className="h-5" />
          <span className="text-sm text-muted-foreground">{tenant.businessName}</span>
        </header>
        <main className="flex-1 overflow-auto">{children}</main>
      </SidebarInset>
    </SidebarProvider>
  );
}
