"use client";

import { useMemo, useState } from "react";
import { PlusIcon, SearchIcon, BoxesIcon, WalletIcon, TriangleAlertIcon, DownloadIcon, UploadIcon } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, CardAction, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { InputGroup, InputGroupAddon, InputGroupInput } from "@/components/ui/input-group";
import { formatCurrency } from "@/lib/invoice-calculations";
import { useCurrency } from "@/lib/currency-context";
import { downloadCsv } from "@/lib/csv";
import { InventoryTable } from "./InventoryTable";
import { ItemFormModal } from "./ItemFormModal";
import { ImportCsvModal } from "./ImportCsvModal";
import type { InventoryItemRow } from "./actions";
import type { SupplierRow } from "../suppliers/actions";

type ModalState = { mode: "create" } | { mode: "adjust"; item: InventoryItemRow } | null;

export function InventoryDashboard({
  initialItems,
  suppliers,
  canManage,
  defaultStockTracked,
}: {
  initialItems: InventoryItemRow[];
  suppliers: SupplierRow[];
  canManage: boolean;
  defaultStockTracked: boolean;
}) {
  const currency = useCurrency();
  const [items, setItems] = useState(initialItems);
  const [search, setSearch] = useState("");
  const [modal, setModal] = useState<ModalState>(null);
  const [importOpen, setImportOpen] = useState(false);

  const filteredItems = useMemo(() => {
    const query = search.trim().toLowerCase();
    if (!query) return items;
    return items.filter(
      (item) =>
        item.itemName.toLowerCase().includes(query) ||
        item.sku.toLowerCase().includes(query) ||
        item.hsnSacCode.toLowerCase().includes(query)
    );
  }, [items, search]);

  const stats = useMemo(() => {
    // Stock/valuation stats only make sense for tracked items — a fresh
    // service item defaults to 0/0, which would otherwise be permanently
    // flagged as "low stock" and skew the inventory value.
    const trackedItems = items.filter((item) => item.isStockTracked);
    const totalValue = trackedItems.reduce((sum, item) => sum + item.currentStock * item.purchasePrice, 0);
    const lowStockCount = trackedItems.filter((item) => item.currentStock <= item.reorderLevel).length;
    return { totalItems: items.length, totalValue, lowStockCount };
  }, [items]);

  function upsertItem(item: InventoryItemRow) {
    setItems((prev) => {
      const exists = prev.some((existing) => existing.id === item.id);
      const next = exists ? prev.map((existing) => (existing.id === item.id ? item : existing)) : [...prev, item];
      return next.sort((a, b) => a.itemName.localeCompare(b.itemName));
    });
  }

  function handleExport() {
    downloadCsv(
      "inventory.csv",
      ["SKU", "Item", "Type", "HSN/SAC", "Unit", "GST %", "Purchase price", "Selling price", "Current stock", "Reorder level"],
      filteredItems.map((item) => [
        item.sku,
        item.itemName,
        item.isStockTracked ? "Product" : "Service",
        item.hsnSacCode,
        item.unit,
        item.gstRate,
        item.purchasePrice,
        item.sellingPrice,
        item.currentStock,
        item.reorderLevel,
      ])
    );
  }

  return (
    <div className="flex flex-col gap-6 p-6">
      <div>
        <h1 className="text-2xl font-semibold tracking-tight">Inventory</h1>
        <p className="text-sm text-muted-foreground">Track stock levels, valuation, and reorder thresholds.</p>
      </div>

      <div className="grid gap-4 sm:grid-cols-3">
        <StatCard label="Total items" value={String(stats.totalItems)} icon={BoxesIcon} />
        <StatCard label="Inventory value" value={formatCurrency(stats.totalValue, currency)} icon={WalletIcon} />
        <StatCard
          label="Low stock items"
          value={String(stats.lowStockCount)}
          icon={TriangleAlertIcon}
          emphasize={stats.lowStockCount > 0}
        />
      </div>

      <Card>
        <CardHeader>
          <CardTitle>All items</CardTitle>
          <CardDescription>{filteredItems.length} of {items.length} shown</CardDescription>
          <CardAction className="flex items-center gap-2">
            <InputGroup className="w-64">
              <InputGroupAddon>
                <SearchIcon />
              </InputGroupAddon>
              <InputGroupInput
                placeholder="Search by name, SKU, or HSN…"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
              />
            </InputGroup>
            <Button type="button" variant="outline" onClick={handleExport}>
              <DownloadIcon className="size-4" />
              Export CSV
            </Button>
            {canManage && (
              <Button type="button" variant="outline" onClick={() => setImportOpen(true)}>
                <UploadIcon className="size-4" />
                Import CSV
              </Button>
            )}
            {canManage && (
              <Button type="button" onClick={() => setModal({ mode: "create" })}>
                <PlusIcon className="size-4" />
                Add item
              </Button>
            )}
          </CardAction>
        </CardHeader>
        <CardContent className="overflow-x-auto">
          <InventoryTable
            items={filteredItems}
            canAdjust={canManage}
            onAdjustClick={(item) => setModal({ mode: "adjust", item })}
          />
        </CardContent>
      </Card>

      {modal?.mode === "create" && canManage && (
        <ItemFormModal
          mode="create"
          open
          defaultStockTracked={defaultStockTracked}
          onOpenChange={(open) => !open && setModal(null)}
          onSaved={upsertItem}
        />
      )}
      {modal?.mode === "adjust" && canManage && (
        <ItemFormModal
          mode="adjust"
          item={modal.item}
          suppliers={suppliers}
          open
          onOpenChange={(open) => !open && setModal(null)}
          onSaved={upsertItem}
        />
      )}
      {canManage && (
        <ImportCsvModal open={importOpen} onOpenChange={setImportOpen} onImported={upsertItem} />
      )}
    </div>
  );
}

function StatCard({
  label,
  value,
  icon: Icon,
  emphasize,
}: {
  label: string;
  value: string;
  icon: React.ComponentType<{ className?: string }>;
  emphasize?: boolean;
}) {
  return (
    <Card>
      <CardContent className="flex items-center gap-3">
        <div
          className={`flex size-10 items-center justify-center rounded-lg ${
            emphasize ? "bg-destructive/10 text-destructive" : "bg-primary/10 text-primary"
          }`}
        >
          <Icon className="size-5" />
        </div>
        <div>
          <p className="text-xs text-muted-foreground">{label}</p>
          <p className={`text-xl font-semibold ${emphasize ? "text-destructive" : ""}`}>{value}</p>
        </div>
      </CardContent>
    </Card>
  );
}
