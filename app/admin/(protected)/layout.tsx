import type { ReactNode } from "react";
import { requireSuperAdminSession } from "@/lib/auth";
import { AdminNav } from "./AdminNav";

// Everything under this route group requires a SUPERADMIN session (see
// lib/auth.ts requireSuperAdminSession()) — redirects to /admin/login
// otherwise. /admin/login itself lives OUTSIDE (protected) specifically so
// it isn't wrapped by this same layout, which would otherwise redirect a
// signed-out visitor to the very page they're already on.
export default async function AdminProtectedLayout({ children }: { children: ReactNode }) {
  const { user } = await requireSuperAdminSession();

  return (
    <div className="flex min-h-screen flex-col bg-muted/20">
      <AdminNav adminName={user.firstName} />
      <main className="flex-1">{children}</main>
    </div>
  );
}
