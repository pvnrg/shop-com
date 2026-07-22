"use client";

import { useState, useTransition, type FormEvent } from "react";
import { toast } from "sonner";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { resetTeamMemberPasswordSchema } from "@/lib/validations/team";
import { resetUserPassword } from "./actions";
import type { TeamMemberRow } from "./TenantDetailView";

type ResetPasswordModalProps = {
  tenantId: string;
  member: TeamMemberRow;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onReset: () => void;
};

export function ResetPasswordModal({ tenantId, member, open, onOpenChange, onReset }: ResetPasswordModalProps) {
  const [isSaving, startSaving] = useTransition();
  const [error, setError] = useState<string | undefined>();

  function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const formData = new FormData(event.currentTarget);
    const parsed = resetTeamMemberPasswordSchema.safeParse({
      userId: member.id,
      newPassword: formData.get("newPassword"),
    });
    if (!parsed.success) {
      setError(parsed.error.issues[0]?.message ?? "Invalid password");
      return;
    }
    setError(undefined);

    startSaving(async () => {
      const result = await resetUserPassword(tenantId, parsed.data);
      if (!result.success) {
        toast.error(result.error);
        return;
      }
      toast.success(`${member.name}'s password was reset`);
      onReset();
      onOpenChange(false);
    });
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-sm">
        <form onSubmit={handleSubmit}>
          <DialogHeader>
            <DialogTitle>Reset {member.name}&apos;s password</DialogTitle>
            <DialogDescription>
              They&apos;ll be signed out everywhere and need this new password to log back in — share it with them
              directly, outside this app.
            </DialogDescription>
          </DialogHeader>

          <div className="py-4">
            <div className="flex flex-col gap-1.5">
              <Label htmlFor="newPassword">New password</Label>
              <Input id="newPassword" name="newPassword" type="text" autoComplete="off" aria-invalid={!!error} />
              {error && <p className="text-xs text-destructive">{error}</p>}
            </div>
          </div>

          <DialogFooter>
            <Button type="button" variant="outline" onClick={() => onOpenChange(false)}>
              Cancel
            </Button>
            <Button type="submit" disabled={isSaving}>
              {isSaving ? "Resetting…" : "Reset password"}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
