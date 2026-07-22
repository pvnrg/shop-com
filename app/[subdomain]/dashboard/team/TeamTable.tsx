"use client";

import { useMemo, useState } from "react";
import { type ColumnDef, flexRender, getCoreRowModel, useReactTable } from "@tanstack/react-table";
import { toast } from "sonner";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { assignableRoles } from "@/lib/validations/team";
import { updateTeamMemberRole, setTeamMemberActive, type TeamMemberRow } from "./actions";

const ROLE_LABELS: Record<(typeof assignableRoles)[number], string> = {
  OWNER: "Owner",
  BILLING_MANAGER: "Billing Manager",
  CASHIER: "Cashier",
};

type TeamTableProps = {
  members: TeamMemberRow[];
  currentUserId: string;
  onUpdated: (member: TeamMemberRow) => void;
  onResetPasswordClick: (member: TeamMemberRow) => void;
};

export function TeamTable({ members, currentUserId, onUpdated, onResetPasswordClick }: TeamTableProps) {
  const [pendingId, setPendingId] = useState<string | null>(null);

  async function handleRoleChange(member: TeamMemberRow, role: (typeof assignableRoles)[number]) {
    setPendingId(member.id);
    const result = await updateTeamMemberRole({ userId: member.id, role });
    setPendingId(null);

    if (!result.success) {
      toast.error(result.error);
      return;
    }
    onUpdated(result.member);
    toast.success(`${member.firstName}'s role is now ${ROLE_LABELS[role]}`);
  }

  async function handleToggleActive(member: TeamMemberRow) {
    const nextActive = !member.isActive;
    if (!nextActive && !window.confirm(`Deactivate ${member.firstName}? They'll lose access immediately.`)) return;

    setPendingId(member.id);
    const result = await setTeamMemberActive(member.id, nextActive);
    setPendingId(null);

    if (!result.success) {
      toast.error(result.error);
      return;
    }
    onUpdated(result.member);
    toast.success(nextActive ? `${member.firstName} reactivated` : `${member.firstName} deactivated`);
  }

  const columns = useMemo<ColumnDef<TeamMemberRow>[]>(
    () => [
      {
        id: "name",
        header: "Name",
        cell: ({ row }) => (
          <div>
            <div className="font-medium">
              {row.original.firstName} {row.original.lastName ?? ""}
              {row.original.id === currentUserId && (
                <span className="ml-2 text-xs font-normal text-muted-foreground">(you)</span>
              )}
            </div>
            <div className="text-xs text-muted-foreground">
              {row.original.email}
              {row.original.phone ? ` · ${row.original.phone}` : ""}
            </div>
          </div>
        ),
      },
      {
        id: "role",
        header: "Role",
        cell: ({ row }) => {
          const member = row.original;
          const isSelf = member.id === currentUserId;
          if (isSelf) {
            return <Badge variant="secondary">{ROLE_LABELS[member.role]}</Badge>;
          }
          return (
            // Plain native <select>, not the Base UI Select component — this
            // table can render inside a page whose broader layout nests
            // dialogs elsewhere, and native <select> sidesteps the
            // portal-nesting bug documented in ItemFormModal.tsx entirely.
            <select
              value={member.role}
              disabled={pendingId === member.id}
              onChange={(e) => handleRoleChange(member, e.target.value as (typeof assignableRoles)[number])}
              className="h-8 rounded-lg border border-input bg-transparent px-2.5 text-sm outline-none transition-colors focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50 disabled:opacity-50 dark:bg-input/30"
            >
              {assignableRoles.map((role) => (
                <option key={role} value={role}>
                  {ROLE_LABELS[role]}
                </option>
              ))}
            </select>
          );
        },
      },
      {
        id: "status",
        header: "Status",
        cell: ({ row }) => (
          <Badge variant={row.original.isActive ? "default" : "secondary"}>
            {row.original.isActive ? "Active" : "Inactive"}
          </Badge>
        ),
      },
      {
        id: "lastLogin",
        header: "Last login",
        cell: ({ row }) => (
          <span className="text-muted-foreground">
            {row.original.lastLoginAt ? new Date(row.original.lastLoginAt).toLocaleDateString("en-IN") : "Never"}
          </span>
        ),
      },
      {
        id: "actions",
        header: "",
        cell: ({ row }) => {
          const member = row.original;
          if (member.id === currentUserId) return null;
          return (
            <div className="flex justify-end gap-2">
              <Button type="button" variant="outline" size="sm" onClick={() => onResetPasswordClick(member)}>
                Reset password
              </Button>
              <Button
                type="button"
                variant="outline"
                size="sm"
                disabled={pendingId === member.id}
                onClick={() => handleToggleActive(member)}
              >
                {pendingId === member.id ? "Saving…" : member.isActive ? "Deactivate" : "Reactivate"}
              </Button>
            </div>
          );
        },
      },
    ],
    [currentUserId, pendingId, onResetPasswordClick]
  );

  const table = useReactTable({
    data: members,
    columns,
    getCoreRowModel: getCoreRowModel(),
    getRowId: (row) => row.id,
  });

  return (
    <Table>
      <TableHeader>
        {table.getHeaderGroups().map((headerGroup) => (
          <TableRow key={headerGroup.id}>
            {headerGroup.headers.map((header) => (
              <TableHead key={header.id}>
                {header.isPlaceholder ? null : flexRender(header.column.columnDef.header, header.getContext())}
              </TableHead>
            ))}
          </TableRow>
        ))}
      </TableHeader>
      <TableBody>
        {table.getRowModel().rows.length === 0 ? (
          <TableRow>
            <TableCell colSpan={columns.length} className="h-24 text-center text-muted-foreground">
              No team members found.
            </TableCell>
          </TableRow>
        ) : (
          table.getRowModel().rows.map((row) => (
            <TableRow key={row.id}>
              {row.getVisibleCells().map((cell) => (
                <TableCell key={cell.id}>{flexRender(cell.column.columnDef.cell, cell.getContext())}</TableCell>
              ))}
            </TableRow>
          ))
        )}
      </TableBody>
    </Table>
  );
}
