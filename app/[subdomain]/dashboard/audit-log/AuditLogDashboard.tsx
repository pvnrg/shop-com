"use client";

import { useMemo, useState } from "react";
import { SearchIcon } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Card, CardAction, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { InputGroup, InputGroupAddon, InputGroupInput } from "@/components/ui/input-group";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { AUDIT_ACTION_LABELS, type AuditLogRow } from "./types";

const ACTION_FILTER_OPTIONS = [{ value: "ALL", label: "All actions" }, ...Object.entries(AUDIT_ACTION_LABELS).map(
  ([value, label]) => ({ value, label })
)];

export function AuditLogDashboard({ entries }: { entries: AuditLogRow[] }) {
  const [search, setSearch] = useState("");
  const [actionFilter, setActionFilter] = useState("ALL");

  const filteredEntries = useMemo(() => {
    const query = search.trim().toLowerCase();
    return entries.filter((entry) => {
      if (actionFilter !== "ALL" && entry.action !== actionFilter) return false;
      if (!query) return true;
      return (
        entry.description.toLowerCase().includes(query) ||
        (entry.actorName ?? "").toLowerCase().includes(query) ||
        (entry.actorEmail ?? "").toLowerCase().includes(query)
      );
    });
  }, [entries, search, actionFilter]);

  return (
    <Card>
      <CardHeader>
        <CardTitle>Activity</CardTitle>
        <CardDescription>
          {filteredEntries.length} of {entries.length} shown
        </CardDescription>
        <CardAction className="flex items-center gap-2">
          {/* Native <select>, consistent with the reason/role pickers
              elsewhere in this app (see ItemFormModal.tsx) rather than the
              Base UI Select component. */}
          <select
            value={actionFilter}
            onChange={(e) => setActionFilter(e.target.value)}
            className="h-8 rounded-lg border border-input bg-transparent px-2.5 text-sm outline-none transition-colors focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50 dark:bg-input/30"
          >
            {ACTION_FILTER_OPTIONS.map((option) => (
              <option key={option.value} value={option.value}>
                {option.label}
              </option>
            ))}
          </select>
          <InputGroup className="w-64">
            <InputGroupAddon>
              <SearchIcon />
            </InputGroupAddon>
            <InputGroupInput
              placeholder="Search by description or person…"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
            />
          </InputGroup>
        </CardAction>
      </CardHeader>
      <CardContent className="overflow-x-auto">
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead>When</TableHead>
              <TableHead>Who</TableHead>
              <TableHead>Action</TableHead>
              <TableHead>Details</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {filteredEntries.length === 0 ? (
              <TableRow>
                <TableCell colSpan={4} className="h-24 text-center text-muted-foreground">
                  No activity found.
                </TableCell>
              </TableRow>
            ) : (
              filteredEntries.map((entry) => (
                <TableRow key={entry.id}>
                  <TableCell className="whitespace-nowrap text-muted-foreground">
                    {new Date(entry.createdAt).toLocaleString("en-IN")}
                  </TableCell>
                  <TableCell className="whitespace-nowrap">
                    {entry.actorName ? (
                      <div>
                        <div className="font-medium">{entry.actorName}</div>
                        <div className="text-xs text-muted-foreground">{entry.actorEmail}</div>
                      </div>
                    ) : (
                      <span className="text-muted-foreground">System</span>
                    )}
                  </TableCell>
                  <TableCell>
                    <Badge variant="secondary">{AUDIT_ACTION_LABELS[entry.action]}</Badge>
                  </TableCell>
                  <TableCell className="text-muted-foreground">{entry.description}</TableCell>
                </TableRow>
              ))
            )}
          </TableBody>
        </Table>
      </CardContent>
    </Card>
  );
}
