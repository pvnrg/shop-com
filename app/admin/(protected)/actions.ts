"use server";

import { redirect } from "next/navigation";
import { destroySession, getCurrentSession } from "@/lib/auth";

// Separate from app/[subdomain]/dashboard/actions.ts's logout() only
// because that one redirects to the tenant-relative "/login" — this needs
// to land on "/admin/login" instead. Session teardown itself is identical.
export async function logoutAdmin() {
  const session = await getCurrentSession();
  if (session?.user.role !== "SUPERADMIN") {
    redirect("/admin/login");
  }
  await destroySession();
  redirect("/admin/login");
}
