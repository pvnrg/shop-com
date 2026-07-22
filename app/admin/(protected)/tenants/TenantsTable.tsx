"use client";

import Link from "next/link";
import { useMemo, useState } from "react";
import { PlusIcon, SearchIcon } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardAction, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { InputGroup, InputGroupAddon, InputGroupInput } from "@/components/ui/input-group";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { CreateBusinessModal } from "./CreateBusinessModal";

export type TenantRow = {
  id: string;
  businessName: string;
  subdomain: string;
  isActive: boolean;
  subscriptionPlan: string;
  subscriptionStatus: string;
  createdAt: string;
  ownerName: string | null;
  ownerEmail: string | null;
};

const STATUS_VARIANT: Record<string, "default" | "secondary" | "destructive"> = {
  ACTIVE: "default",
  TRIALING: "secondary",
  PAST_DUE: "destructive",
  SUSPENDED: "destructive",
  CANCELLED: "destructive",
};

export function TenantsTable({ tenants }: { tenants: TenantRow[] }) {
  const [search, setSearch] = useState("");
  const [createOpen, setCreateOpen] = useState(false);

  const filtered = useMemo(() => {
    const query = search.trim().toLowerCase();
    if (!query) return tenants;
    return tenants.filter(
      (t) =>
        t.businessName.toLowerCase().includes(query) ||
        t.subdomain.toLowerCase().includes(query) ||
        (t.ownerEmail ?? "").toLowerCase().includes(query)
    );
  }, [tenants, search]);

  return (
    <Card>
      <CardHeader>
        <CardTitle>All shops</CardTitle>
        <CardDescription>
          {filtered.length} of {tenants.length} shown
        </CardDescription>
        <CardAction className="flex items-center gap-2">
          <InputGroup className="w-72">
            <InputGroupAddon>
              <SearchIcon />
            </InputGroupAddon>
            <InputGroupInput
              placeholder="Search by name, subdomain, or owner email…"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
            />
          </InputGroup>
          <Button type="button" onClick={() => setCreateOpen(true)}>
            <PlusIcon className="size-4" />
            Add business
          </Button>
        </CardAction>
      </CardHeader>
      <CardContent className="overflow-x-auto">
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead>Shop</TableHead>
              <TableHead>Owner</TableHead>
              <TableHead>Status</TableHead>
              <TableHead>Plan</TableHead>
              <TableHead>Created</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {filtered.length === 0 ? (
              <TableRow>
                <TableCell colSpan={5} className="h-24 text-center text-muted-foreground">
                  No shops found.
                </TableCell>
              </TableRow>
            ) : (
              filtered.map((tenant) => (
                <TableRow key={tenant.id}>
                  <TableCell className="font-medium">
                    <Link href={`/admin/tenants/${tenant.id}`} className="hover:underline">
                      {tenant.businessName}
                    </Link>
                    <div className="text-xs text-muted-foreground">{tenant.subdomain}</div>
                  </TableCell>
                  <TableCell className="text-muted-foreground">
                    {tenant.ownerName ? (
                      <div>
                        <div>{tenant.ownerName}</div>
                        <div className="text-xs">{tenant.ownerEmail}</div>
                      </div>
                    ) : (
                      "—"
                    )}
                  </TableCell>
                  <TableCell>
                    <div className="flex flex-wrap gap-1">
                      <Badge variant={tenant.isActive ? "default" : "destructive"}>
                        {tenant.isActive ? "Active" : "Deactivated"}
                      </Badge>
                      <Badge variant={STATUS_VARIANT[tenant.subscriptionStatus] ?? "secondary"}>
                        {tenant.subscriptionStatus}
                      </Badge>
                    </div>
                  </TableCell>
                  <TableCell className="text-muted-foreground">{tenant.subscriptionPlan}</TableCell>
                  <TableCell className="text-muted-foreground">
                    {new Date(tenant.createdAt).toLocaleDateString("en-IN")}
                  </TableCell>
                </TableRow>
              ))
            )}
          </TableBody>
        </Table>
      </CardContent>
      <CreateBusinessModal open={createOpen} onOpenChange={setCreateOpen} />
    </Card>
  );
}
