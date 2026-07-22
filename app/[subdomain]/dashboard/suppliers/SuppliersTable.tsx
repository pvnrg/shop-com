"use client";

import { useMemo, useState } from "react";
import { type Column, type ColumnDef, type SortingState, flexRender, getCoreRowModel, getSortedRowModel, useReactTable } from "@tanstack/react-table";
import { ArrowUpDownIcon } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import type { SupplierRow } from "./actions";

type SuppliersTableProps = {
  suppliers: SupplierRow[];
  deactivatingId: string | null;
  onEditClick: (supplier: SupplierRow) => void;
  onDeactivateClick: (supplier: SupplierRow) => void;
};

export function SuppliersTable({ suppliers, deactivatingId, onEditClick, onDeactivateClick }: SuppliersTableProps) {
  const [sorting, setSorting] = useState<SortingState>([{ id: "name", desc: false }]);

  const columns = useMemo<ColumnDef<SupplierRow>[]>(
    () => [
      {
        accessorKey: "name",
        header: ({ column }) => <SortableHeader column={column} label="Supplier" />,
        cell: ({ row }) => (
          <div>
            <div className="font-medium">{row.original.name}</div>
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
        id: "actions",
        header: "",
        cell: ({ row }) => (
          <div className="flex justify-end gap-2">
            <Button type="button" variant="outline" size="sm" onClick={() => onEditClick(row.original)}>
              Edit
            </Button>
            <Button
              type="button"
              variant="outline"
              size="sm"
              disabled={deactivatingId === row.original.id}
              onClick={() => onDeactivateClick(row.original)}
            >
              {deactivatingId === row.original.id ? "Removing…" : "Remove"}
            </Button>
          </div>
        ),
      },
    ],
    [deactivatingId, onEditClick, onDeactivateClick]
  );

  const table = useReactTable({
    data: suppliers,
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
              No suppliers found.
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
  column: Column<SupplierRow, unknown>;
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
