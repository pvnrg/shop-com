"use client";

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
import { ArrowUpDownIcon, TriangleAlertIcon } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { formatCurrency } from "@/lib/invoice-calculations";
import { useCurrency } from "@/lib/currency-context";
import type { InventoryItemRow } from "./actions";

type InventoryTableProps = {
  items: InventoryItemRow[];
  canAdjust: boolean;
  onAdjustClick: (item: InventoryItemRow) => void;
};

export function InventoryTable({ items, canAdjust, onAdjustClick }: InventoryTableProps) {
  const currency = useCurrency();
  const [sorting, setSorting] = useState<SortingState>([{ id: "itemName", desc: false }]);

  const columns = useMemo<ColumnDef<InventoryItemRow>[]>(
    () => [
      {
        accessorKey: "itemName",
        header: ({ column }) => <SortableHeader column={column} label="Item" />,
        cell: ({ row }) => (
          <div>
            <div className="font-medium">{row.original.itemName}</div>
            <div className="text-xs text-muted-foreground">
              SKU {row.original.sku} · HSN {row.original.hsnSacCode}
            </div>
          </div>
        ),
      },
      {
        accessorKey: "currentStock",
        header: ({ column }) => <SortableHeader column={column} label="Stock" align="right" />,
        cell: ({ row }) => {
          if (!row.original.isStockTracked) {
            return <div className="text-right text-muted-foreground">Service</div>;
          }
          const isLow = row.original.currentStock <= row.original.reorderLevel;
          return (
            <div className="flex flex-col items-end gap-1">
              <span className={isLow ? "font-medium text-destructive" : ""}>
                {row.original.currentStock} {row.original.unit}
              </span>
              {isLow && (
                <Badge variant="destructive" className="gap-1">
                  <TriangleAlertIcon className="size-3" aria-hidden />
                  Low stock
                </Badge>
              )}
            </div>
          );
        },
      },
      {
        accessorKey: "reorderLevel",
        header: () => <div className="text-right">Threshold</div>,
        cell: ({ row }) =>
          row.original.isStockTracked ? (
            <div className="text-right text-muted-foreground">
              {row.original.reorderLevel} {row.original.unit}
            </div>
          ) : (
            <div className="text-right text-muted-foreground">—</div>
          ),
      },
      {
        accessorKey: "purchasePrice",
        header: () => <div className="text-right">Purchase Price</div>,
        cell: ({ row }) => <div className="text-right">{formatCurrency(row.original.purchasePrice, currency)}</div>,
      },
      {
        accessorKey: "sellingPrice",
        header: () => <div className="text-right">Selling Price</div>,
        cell: ({ row }) => <div className="text-right">{formatCurrency(row.original.sellingPrice, currency)}</div>,
      },
      {
        id: "valuation",
        accessorFn: (row) => (row.isStockTracked ? row.currentStock * row.purchasePrice : 0),
        header: ({ column }) => <SortableHeader column={column} label="Valuation" align="right" />,
        cell: ({ row }) =>
          row.original.isStockTracked ? (
            <div className="text-right font-medium">
              {formatCurrency(row.original.currentStock * row.original.purchasePrice, currency)}
            </div>
          ) : (
            <div className="text-right text-muted-foreground">—</div>
          ),
      },
      ...(canAdjust
        ? [
            {
              id: "actions",
              header: "",
              cell: ({ row }: { row: { original: InventoryItemRow } }) =>
                row.original.isStockTracked ? (
                  <Button type="button" variant="outline" size="sm" onClick={() => onAdjustClick(row.original)}>
                    Adjust stock
                  </Button>
                ) : (
                  <span className="text-xs text-muted-foreground">Not tracked</span>
                ),
            } satisfies ColumnDef<InventoryItemRow>,
          ]
        : []),
    ],
    [onAdjustClick, currency, canAdjust]
  );

  const table = useReactTable({
    data: items,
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
              No items found.
            </TableCell>
          </TableRow>
        ) : (
          table.getRowModel().rows.map((row) => {
            const isLow = row.original.isStockTracked && row.original.currentStock <= row.original.reorderLevel;
            return (
              <TableRow key={row.id} className={isLow ? "bg-destructive/5" : undefined}>
                {row.getVisibleCells().map((cell) => (
                  <TableCell key={cell.id}>{flexRender(cell.column.columnDef.cell, cell.getContext())}</TableCell>
                ))}
              </TableRow>
            );
          })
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
  column: Column<InventoryItemRow, unknown>;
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
