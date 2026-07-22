import { requireOwnerSession } from "@/lib/auth";
import { TeamDashboard } from "./TeamDashboard";
import { getTeamMembers } from "./actions";

// clothing.shop.com/dashboard/team — OWNER-only (see lib/auth.ts
// requireOwnerSession()). Tenant and role are resolved server-side from
// the request Host header and session, not from this route's [subdomain]
// param — same pattern as every other protected segment.
export default async function TeamPage() {
  const { user } = await requireOwnerSession();
  const result = await getTeamMembers();

  return result.success ? (
    <TeamDashboard initialMembers={result.members} currentUserId={user.id} />
  ) : (
    <p className="p-6 text-sm text-destructive">{result.error}</p>
  );
}
