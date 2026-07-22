import Link from "next/link";
import { ArrowRightIcon } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, CardAction, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { requireSession, listUserSessions } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { BusinessProfileForm } from "./BusinessProfileForm";
import { SecurityCard } from "./SecurityCard";
import type { BusinessProfile } from "./actions";
import type { SessionRow } from "./security-actions";

// clothing.shop.com/dashboard/settings — tenant is resolved via
// requireSession() same as every other protected segment (see
// lib/auth.ts). getCurrentTenant() only selects the handful of fields
// invoices need, so the full business-profile record is fetched directly
// here rather than threading a wider select through that shared,
// cache()-wrapped helper. Team management and the audit log moved to
// their own OWNER-only pages (see requireOwnerSession()) — this page just
// links out to them for the owner.
export default async function SettingsPage() {
  const { tenant, user, session } = await requireSession();

  const [fullTenant, rawSessions] = await Promise.all([
    prisma.tenant.findUniqueOrThrow({
      where: { id: tenant.id },
      select: {
        businessName: true,
        legalName: true,
        gstin: true,
        panNumber: true,
        addressLine1: true,
        addressLine2: true,
        city: true,
        state: true,
        stateCode: true,
        pincode: true,
        phone: true,
        email: true,
        currency: true,
        businessType: true,
        logoUrl: true,
      },
    }),
    listUserSessions(user.id),
  ]);

  const profile: BusinessProfile = fullTenant;
  const sessions: SessionRow[] = rawSessions.map((s) => ({
    id: s.id,
    userAgent: s.userAgent,
    createdAt: s.createdAt.toISOString(),
    lastActiveAt: s.lastActiveAt.toISOString(),
    isCurrent: s.id === session.id,
  }));

  return (
    <div className="flex flex-col gap-6 p-6">
      <div>
        <h1 className="text-2xl font-semibold tracking-tight">Settings</h1>
        <p className="text-sm text-muted-foreground">Your business profile and the people on your account.</p>
      </div>

      <Card>
        <CardHeader>
          <CardTitle>Business profile</CardTitle>
          <CardDescription>Shown on every invoice you issue — keep your GSTIN and address current.</CardDescription>
        </CardHeader>
        <CardContent>
          <BusinessProfileForm profile={profile} canEdit={user.role === "OWNER"} />
        </CardContent>
      </Card>

      <SecurityCard initialSessions={sessions} />

      {user.role === "OWNER" && (
        <Card>
          <CardHeader>
            <CardTitle>Team &amp; activity</CardTitle>
            <CardDescription>Manage who has access, and review recent activity on your account.</CardDescription>
            <CardAction className="flex gap-2">
              <Button type="button" variant="outline" nativeButton={false} render={<Link href="/dashboard/team" />}>
                Manage team
                <ArrowRightIcon className="size-4" />
              </Button>
              <Button
                type="button"
                variant="outline"
                nativeButton={false}
                render={<Link href="/dashboard/audit-log" />}
              >
                View audit log
                <ArrowRightIcon className="size-4" />
              </Button>
            </CardAction>
          </CardHeader>
        </Card>
      )}
    </div>
  );
}
