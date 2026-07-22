"use client";

import { useState, useTransition, type FormEvent } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { changePasswordSchema } from "@/lib/validations/login";
import { describeUserAgent } from "@/lib/user-agent";
import { changePassword, revokeSession, revokeOtherSessions, type SessionRow } from "./security-actions";

export function SecurityCard({ initialSessions }: { initialSessions: SessionRow[] }) {
  return (
    <>
      <ChangePasswordCard />
      <SessionsCard initialSessions={initialSessions} />
    </>
  );
}

function ChangePasswordCard() {
  const [isSaving, startSaving] = useTransition();
  const [errors, setErrors] = useState<Record<string, string>>({});

  function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    // Captured now, not read later — a SyntheticEvent's currentTarget is
    // only valid during this synchronous dispatch; it's null by the time
    // the awaited server action below resolves.
    const form = event.currentTarget;
    const formData = new FormData(form);
    const parsed = changePasswordSchema.safeParse(Object.fromEntries(formData));
    if (!parsed.success) {
      const fieldErrors: Record<string, string> = {};
      for (const issue of parsed.error.issues) {
        const key = String(issue.path[0]);
        if (!fieldErrors[key]) fieldErrors[key] = issue.message;
      }
      setErrors(fieldErrors);
      return;
    }
    setErrors({});

    startSaving(async () => {
      const result = await changePassword(parsed.data);
      if (!result.success) {
        toast.error(result.error);
        return;
      }
      toast.success("Password changed. Your other sessions have been signed out.");
      form.reset();
    });
  }

  return (
    <Card>
      <CardHeader>
        <CardTitle>Change password</CardTitle>
        <CardDescription>Changing your password signs out every other device you're logged in on.</CardDescription>
      </CardHeader>
      <CardContent>
        <form onSubmit={handleSubmit} className="flex flex-col gap-3">
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
            <div className="flex flex-col gap-1.5">
              <Label htmlFor="currentPassword">Current password</Label>
              <Input
                id="currentPassword"
                name="currentPassword"
                type="password"
                autoComplete="current-password"
                aria-invalid={!!errors.currentPassword}
              />
              {errors.currentPassword && <p className="text-xs text-destructive">{errors.currentPassword}</p>}
            </div>
            <div className="flex flex-col gap-1.5">
              <Label htmlFor="newPassword">New password</Label>
              <Input
                id="newPassword"
                name="newPassword"
                type="password"
                autoComplete="new-password"
                aria-invalid={!!errors.newPassword}
              />
              {errors.newPassword && <p className="text-xs text-destructive">{errors.newPassword}</p>}
            </div>
            <div className="flex flex-col gap-1.5">
              <Label htmlFor="confirmPassword">Confirm new password</Label>
              <Input
                id="confirmPassword"
                name="confirmPassword"
                type="password"
                autoComplete="new-password"
                aria-invalid={!!errors.confirmPassword}
              />
              {errors.confirmPassword && <p className="text-xs text-destructive">{errors.confirmPassword}</p>}
            </div>
          </div>
          <div>
            <Button type="submit" disabled={isSaving}>
              {isSaving ? "Saving…" : "Change password"}
            </Button>
          </div>
        </form>
      </CardContent>
    </Card>
  );
}

function SessionsCard({ initialSessions }: { initialSessions: SessionRow[] }) {
  const [sessions, setSessions] = useState(initialSessions);
  const [pendingId, setPendingId] = useState<string | null>(null);
  const [isRevokingOthers, startRevokingOthers] = useTransition();

  async function handleRevoke(session: SessionRow) {
    setPendingId(session.id);
    const result = await revokeSession(session.id);
    setPendingId(null);

    if (!result.success) {
      toast.error(result.error);
      return;
    }
    if (result.signedOutCurrent) {
      toast.success("Signed out");
      window.location.href = "/login";
      return;
    }
    setSessions((prev) => prev.filter((s) => s.id !== session.id));
    toast.success("Session signed out");
  }

  function handleRevokeOthers() {
    startRevokingOthers(async () => {
      const result = await revokeOtherSessions();
      if (!result.success) {
        toast.error(result.error);
        return;
      }
      setSessions((prev) => prev.filter((s) => s.isCurrent));
      toast.success(result.count > 0 ? `Signed out ${result.count} other session${result.count === 1 ? "" : "s"}` : "No other sessions to sign out");
    });
  }

  const hasOtherSessions = sessions.some((s) => !s.isCurrent);

  return (
    <Card>
      <CardHeader>
        <CardTitle>Active sessions</CardTitle>
        <CardDescription>Where you're currently signed in. Sign out anything you don't recognize.</CardDescription>
      </CardHeader>
      <CardContent className="flex flex-col gap-3">
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead>Device</TableHead>
              <TableHead>Signed in</TableHead>
              <TableHead>Last active</TableHead>
              <TableHead />
            </TableRow>
          </TableHeader>
          <TableBody>
            {sessions.map((session) => (
              <TableRow key={session.id}>
                <TableCell>
                  {describeUserAgent(session.userAgent)}
                  {session.isCurrent && <span className="ml-2 text-xs text-muted-foreground">(this device)</span>}
                </TableCell>
                <TableCell className="text-muted-foreground">
                  {new Date(session.createdAt).toLocaleDateString("en-IN")}
                </TableCell>
                <TableCell className="text-muted-foreground">
                  {new Date(session.lastActiveAt).toLocaleString("en-IN")}
                </TableCell>
                <TableCell className="text-right">
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    disabled={pendingId === session.id}
                    onClick={() => handleRevoke(session)}
                  >
                    {pendingId === session.id ? "Signing out…" : "Sign out"}
                  </Button>
                </TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
        {hasOtherSessions && (
          <div>
            <Button type="button" variant="outline" onClick={handleRevokeOthers} disabled={isRevokingOthers}>
              {isRevokingOthers ? "Signing out…" : "Sign out all other sessions"}
            </Button>
          </div>
        )}
      </CardContent>
    </Card>
  );
}
