"use client";

import { useMemo, useState } from "react";
import { PlusIcon, SearchIcon, UsersIcon, UserCheckIcon } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, CardAction, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { InputGroup, InputGroupAddon, InputGroupInput } from "@/components/ui/input-group";
import { TeamTable } from "./TeamTable";
import { AddTeamMemberModal } from "./AddTeamMemberModal";
import { ResetPasswordModal } from "./ResetPasswordModal";
import type { TeamMemberRow } from "./actions";

export function TeamDashboard({
  initialMembers,
  currentUserId,
}: {
  initialMembers: TeamMemberRow[];
  currentUserId: string;
}) {
  const [members, setMembers] = useState(initialMembers);
  const [search, setSearch] = useState("");
  const [addModalOpen, setAddModalOpen] = useState(false);
  const [resetPasswordTarget, setResetPasswordTarget] = useState<TeamMemberRow | null>(null);

  const filteredMembers = useMemo(() => {
    const query = search.trim().toLowerCase();
    if (!query) return members;
    return members.filter(
      (member) =>
        member.firstName.toLowerCase().includes(query) ||
        (member.lastName ?? "").toLowerCase().includes(query) ||
        member.email.toLowerCase().includes(query)
    );
  }, [members, search]);

  const stats = useMemo(
    () => ({ total: members.length, active: members.filter((m) => m.isActive).length }),
    [members]
  );

  function upsertMember(member: TeamMemberRow) {
    setMembers((prev) => {
      const exists = prev.some((existing) => existing.id === member.id);
      const next = exists ? prev.map((existing) => (existing.id === member.id ? member : existing)) : [...prev, member];
      return next.sort((a, b) => a.firstName.localeCompare(b.firstName));
    });
  }

  return (
    <div className="flex flex-col gap-6 p-6">
      <div>
        <h1 className="text-2xl font-semibold tracking-tight">Team</h1>
        <p className="text-sm text-muted-foreground">Manage who has access to this shop's dashboard.</p>
      </div>

      <div className="grid gap-4 sm:grid-cols-2">
        <StatCard label="Team members" value={String(stats.total)} icon={UsersIcon} />
        <StatCard label="Active" value={String(stats.active)} icon={UserCheckIcon} />
      </div>

      <Card>
        <CardHeader>
          <CardTitle>All team members</CardTitle>
          <CardDescription>
            {filteredMembers.length} of {members.length} shown
          </CardDescription>
          <CardAction className="flex items-center gap-2">
            <InputGroup className="w-64">
              <InputGroupAddon>
                <SearchIcon />
              </InputGroupAddon>
              <InputGroupInput
                placeholder="Search by name or email…"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
              />
            </InputGroup>
            <Button type="button" onClick={() => setAddModalOpen(true)}>
              <PlusIcon className="size-4" />
              Add member
            </Button>
          </CardAction>
        </CardHeader>
        <CardContent className="overflow-x-auto">
          <TeamTable
            members={filteredMembers}
            currentUserId={currentUserId}
            onUpdated={upsertMember}
            onResetPasswordClick={setResetPasswordTarget}
          />
        </CardContent>
      </Card>

      <AddTeamMemberModal open={addModalOpen} onOpenChange={setAddModalOpen} onSaved={upsertMember} />
      {resetPasswordTarget && (
        <ResetPasswordModal
          member={resetPasswordTarget}
          open
          onOpenChange={(open) => !open && setResetPasswordTarget(null)}
          onReset={upsertMember}
        />
      )}
    </div>
  );
}

function StatCard({
  label,
  value,
  icon: Icon,
}: {
  label: string;
  value: string;
  icon: React.ComponentType<{ className?: string }>;
}) {
  return (
    <Card>
      <CardContent className="flex items-center gap-3">
        <div className="flex size-10 items-center justify-center rounded-lg bg-primary/10 text-primary">
          <Icon className="size-5" />
        </div>
        <div>
          <p className="text-xs text-muted-foreground">{label}</p>
          <p className="text-xl font-semibold">{value}</p>
        </div>
      </CardContent>
    </Card>
  );
}
