"use client";

import Link from "next/link";
import { useMemo, useState } from "react";
import {
  type Column,
  type ColumnDef,
  type SortingState,
  flexRender,
  getCoreRowModel,
  getSortedRowModel,
  useReactTable,
} from "@tanstack/react-table";
import { ArrowUpDownIcon } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { formatCurrency } from "@/lib/invoice-calculations";
import { useCurrency } from "@/lib/currency-context";
import type { CustomerRow } from "./actions";

type CustomersTableProps = {
  customers: CustomerRow[];
  deactivatingId: string | null;
  canRemove: boolean;
  onEditClick: (customer: CustomerRow) => void;
  onDeactivateClick: (customer: CustomerRow) => void;
};

export function CustomersTable({
  customers,
  deactivatingId,
  canRemove,
  onEditClick,
  onDeactivateClick,
}: CustomersTableProps) {
  const currency = useCurrency();
  const [sorting, setSorting] = useState<SortingState>([{ id: "name", desc: false }]);

  const columns = useMemo<ColumnDef<CustomerRow>[]>(
    () => [
      {
        accessorKey: "name",
        header: ({ column }) => <SortableHeader column={column} label="Customer" />,
        cell: ({ row }) => (
          <div>
            <Link href={`/dashboard/customers/${row.original.id}`} className="font-medium hover:underline">
              {row.original.name}
            </Link>
            {row.original.gstin && <div className="text-xs text-muted-foreground">GSTIN {row.original.gstin}</div>}
          </div>
        ),
      },
      {
        id: "contact",
        header: "Contact",
        cell: ({ row }) => (
          <div className="text-muted-foreground">
            <div>{row.original.phone ?? "—"}</div>
            <div className="text-xs">{row.original.email ?? ""}</div>
          </div>
        ),
      },
      {
        id: "location",
        header: "Location",
        cell: ({ row }) => (
          <div className="text-muted-foreground">
            {[row.original.city, row.original.state].filter(Boolean).join(", ") || "—"}
          </div>
        ),
      },
      {
        accessorKey: "outstandingBalance",
        header: ({ column }) => <SortableHeader column={column} label="Outstanding" align="right" />,
        cell: ({ row }) => {
          const balance = row.original.outstandingBalance;
          return (
            <div className={`text-right ${balance > 0 ? "font-medium text-destructive" : "text-muted-foreground"}`}>
              {formatCurrency(balance, currency)}
            </div>
          );
        },
      },
      {
        id: "actions",
        header: "",
        cell: ({ row }) => (
          <div className="flex justify-end gap-2">
            <Button type="button" variant="outline" size="sm" onClick={() => onEditClick(row.original)}>
              Edit
            </Button>
            {canRemove && (
              <Button
                type="button"
                variant="outline"
                size="sm"
                disabled={deactivatingId === row.original.id}
                onClick={() => onDeactivateClick(row.original)}
              >
                {deactivatingId === row.original.id ? "Removing…" : "Remove"}
              </Button>
            )}
          </div>
        ),
      },
    ],
    [deactivatingId, onEditClick, onDeactivateClick, currency, canRemove]
  );

  const table = useReactTable({
    data: customers,
    columns,
    state: { sorting },
    onSortingChange: setSorting,
    getCoreRowModel: getCoreRowModel(),
    getSortedRowModel: getSortedRowModel(),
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
              No customers found.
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

function SortableHeader({
  column,
  label,
  align = "left",
}: {
  column: Column<CustomerRow, unknown>;
  label: string;
  align?: "left" | "right";
}) {
  return (
    <Button
      type="button"
      variant="ghost"
      size="sm"
      className={`h-auto p-0 font-medium ${align === "right" ? "ml-auto flex" : ""}`}
      onClick={() => column.toggleSorting(column.getIsSorted() === "asc")}
    >
      {label}
      <ArrowUpDownIcon className="ml-1 size-3.5" />
    </Button>
  );
}
