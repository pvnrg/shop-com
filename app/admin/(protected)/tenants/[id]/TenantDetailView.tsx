"use client";

import Link from "next/link";
import { useState, useTransition } from "react";
import { toast } from "sonner";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { startImpersonation, toggleTenantActive } from "./actions";
import { ResetPasswordModal } from "./ResetPasswordModal";

export type TenantDetail = {
  id: string;
  businessName: string;
  subdomain: string;
  gstin: string | null;
  phone: string | null;
  email: string | null;
  isActive: boolean;
  subscriptionPlan: string;
  subscriptionStatus: string;
  trialEndsAt: string | null;
  createdAt: string;
};

export type TeamMemberRow = {
  id: string;
  name: string;
  email: string;
  role: string;
  isActive: boolean;
  lastLoginAt: string | null;
};

export type TenantActivityRow = {
  id: string;
  action: string;
  description: string;
  createdAt: string;
  actorName: string | null;
};

const STATUS_VARIANT: Record<string, "default" | "secondary" | "destructive"> = {
  ACTIVE: "default",
  TRIALING: "secondary",
  PAST_DUE: "destructive",
  SUSPENDED: "destructive",
  CANCELLED: "destructive",
};

export function TenantDetailView({
  tenant: initialTenant,
  team,
  activity,
}: {
  tenant: TenantDetail;
  team: TeamMemberRow[];
  activity: TenantActivityRow[];
}) {
  const [tenant, setTenant] = useState(initialTenant);
  const [isToggling, startToggling] = useTransition();
  const [resetTarget, setResetTarget] = useState<TeamMemberRow | null>(null);
  const [impersonatingId, setImpersonatingId] = useState<string | null>(null);
  const [, startImpersonating] = useTransition();

  function handleImpersonate(member: TeamMemberRow) {
    if (!window.confirm(`Log in as ${member.name}? This creates a 1-hour session and is logged in this shop's audit trail.`)) {
      return;
    }
    setImpersonatingId(member.id);
    startImpersonating(async () => {
      const result = await startImpersonation(tenant.id, member.id);
      if (!result.success) {
        toast.error(result.error);
        setImpersonatingId(null);
        return;
      }
      // Cross-origin (this shop's own subdomain) — a client-router push
      // can't leave the admin origin, so this needs a real navigation.
      window.location.href = result.redirectUrl;
    });
  }

  function handleToggleActive() {
    const nextActive = !tenant.isActive;
    const confirmMessage = nextActive
      ? `Reactivate ${tenant.businessName}? Their team will be able to sign in again.`
      : `Deactivate ${tenant.businessName}? Every signed-in team member will be logged out immediately and locked out of their dashboard until you reactivate this shop.`;
    if (!window.confirm(confirmMessage)) return;

    startToggling(async () => {
      const result = await toggleTenantActive(tenant.id, nextActive);
      if (!result.success) {
        toast.error(result.error);
        return;
      }
      setTenant((prev) => ({ ...prev, isActive: result.isActive }));
      toast.success(nextActive ? "Shop reactivated" : "Shop deactivated");
    });
  }

  return (
    <div className="flex flex-col gap-6 p-6">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <div className="flex items-center gap-2">
            <h1 className="text-2xl font-semibold tracking-tight">{tenant.businessName}</h1>
            <Badge variant={tenant.isActive ? "default" : "destructive"}>
              {tenant.isActive ? "Active" : "Deactivated"}
            </Badge>
            <Badge variant={STATUS_VARIANT[tenant.subscriptionStatus] ?? "secondary"}>
              {tenant.subscriptionStatus}
            </Badge>
          </div>
          <p className="text-sm text-muted-foreground">
            {tenant.subdomain} · {tenant.subscriptionPlan} · joined {new Date(tenant.createdAt).toLocaleDateString("en-IN")}
          </p>
        </div>
        <Button type="button" variant={tenant.isActive ? "destructive" : "default"} disabled={isToggling} onClick={handleToggleActive}>
          {isToggling ? "Working…" : tenant.isActive ? "Deactivate shop" : "Reactivate shop"}
        </Button>
      </div>

      <Card>
        <CardHeader>
          <CardTitle>Business details</CardTitle>
        </CardHeader>
        <CardContent className="grid grid-cols-2 gap-4 text-sm sm:grid-cols-4">
          <Field label="GSTIN" value={tenant.gstin} />
          <Field label="Phone" value={tenant.phone} />
          <Field label="Email" value={tenant.email} />
          <Field label="Trial ends" value={tenant.trialEndsAt ? new Date(tenant.trialEndsAt).toLocaleDateString("en-IN") : null} />
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>Team</CardTitle>
          <CardDescription>{team.length} member{team.length === 1 ? "" : "s"}</CardDescription>
        </CardHeader>
        <CardContent className="overflow-x-auto">
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Name</TableHead>
                <TableHead>Role</TableHead>
                <TableHead>Status</TableHead>
                <TableHead>Last login</TableHead>
                <TableHead />
              </TableRow>
            </TableHeader>
            <TableBody>
              {team.length === 0 ? (
                <TableRow>
                  <TableCell colSpan={5} className="h-20 text-center text-muted-foreground">
                    No team members.
                  </TableCell>
                </TableRow>
              ) : (
                team.map((member) => (
                  <TableRow key={member.id}>
                    <TableCell className="font-medium">
                      {member.name}
                      <div className="text-xs font-normal text-muted-foreground">{member.email}</div>
                    </TableCell>
                    <TableCell className="text-muted-foreground">{member.role}</TableCell>
                    <TableCell>
                      <Badge variant={member.isActive ? "default" : "secondary"}>
                        {member.isActive ? "Active" : "Deactivated"}
                      </Badge>
                    </TableCell>
                    <TableCell className="text-muted-foreground">
                      {member.lastLoginAt ? new Date(member.lastLoginAt).toLocaleString("en-IN") : "Never"}
                    </TableCell>
                    <TableCell className="flex justify-end gap-2 text-right">
                      <Button
                        type="button"
                        variant="outline"
                        size="sm"
                        disabled={!tenant.isActive || !member.isActive || impersonatingId === member.id}
                        onClick={() => handleImpersonate(member)}
                      >
                        {impersonatingId === member.id ? "Logging in…" : "Log in as"}
                      </Button>
                      <Button type="button" variant="outline" size="sm" onClick={() => setResetTarget(member)}>
                        Reset password
                      </Button>
                    </TableCell>
                  </TableRow>
                ))
              )}
            </TableBody>
          </Table>
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>Recent activity</CardTitle>
          <CardDescription>The last {activity.length} events in this shop&apos;s audit log.</CardDescription>
        </CardHeader>
        <CardContent className="overflow-x-auto">
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>When</TableHead>
                <TableHead>Who</TableHead>
                <TableHead>Details</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {activity.length === 0 ? (
                <TableRow>
                  <TableCell colSpan={3} className="h-20 text-center text-muted-foreground">
                    No activity yet.
                  </TableCell>
                </TableRow>
              ) : (
                activity.map((entry) => (
                  <TableRow key={entry.id}>
                    <TableCell className="whitespace-nowrap text-muted-foreground">
                      {new Date(entry.createdAt).toLocaleString("en-IN")}
                    </TableCell>
                    <TableCell className="text-muted-foreground">{entry.actorName ?? "System"}</TableCell>
                    <TableCell>{entry.description}</TableCell>
                  </TableRow>
                ))
              )}
            </TableBody>
          </Table>
        </CardContent>
      </Card>

      <Link href="/admin/tenants" className="text-sm text-muted-foreground hover:underline">
        ← Back to all shops
      </Link>

      {resetTarget && (
        <ResetPasswordModal
          tenantId={tenant.id}
          member={resetTarget}
          open
          onOpenChange={(open) => !open && setResetTarget(null)}
          onReset={() => setResetTarget(null)}
        />
      )}
    </div>
  );
}

function Field({ label, value }: { label: string; value: string | null }) {
  return (
    <div>
      <p className="text-xs text-muted-foreground">{label}</p>
      <p className="font-medium">{value || "—"}</p>
    </div>
  );
}
