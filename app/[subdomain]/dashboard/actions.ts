"use server";

import { redirect } from "next/navigation";
import { destroySession, getCurrentSession } from "@/lib/auth";
import { logAuditEvent } from "@/lib/audit";

export async function logout() {
  // Read the session before destroying it — destroySession() deletes the
  // row and clears the cookie, so this is the last point actor/tenant
  // info is available to attribute the log entry to.
  const session = await getCurrentSession();

  await destroySession();

  if (session?.tenantId) {
    await logAuditEvent({
      tenantId: session.tenantId,
      actorUserId: session.userId,
      action: "LOGOUT",
      description: `${session.user.firstName} logged out`,
      entityType: "User",
      entityId: session.userId,
    });
  }

  redirect("/login");
}
