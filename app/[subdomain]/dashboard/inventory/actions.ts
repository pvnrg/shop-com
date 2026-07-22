"use server";

import { Prisma } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { withTenantScope } from "@/lib/tenant-db";
import { TenantResolutionError } from "@/lib/get-current-tenant";
import { requireSessionForAction, requireManagerSessionForAction, UnauthenticatedError } from "@/lib/auth";
import { logAuditEvent } from "@/lib/audit";
import {
  adjustStockSchema,
  createInventoryItemSchema,
  type AdjustStockInput,
  type CreateInventoryItemInput,
} from "@/lib/validations/inventory";

export type InventoryItemRow = {
  id: string;
  sku: string;
  itemName: string;
  hsnSacCode: string;
  unit: string;
  gstRate: number;
  purchasePrice: number;
  sellingPrice: number;
  currentStock: number;
  reorderLevel: number;
  isStockTracked: boolean;
};

function serializeItem(item: {
  id: string;
  sku: string;
  itemName: string;
  hsnSacCode: string;
  unit: string;
  gstRate: Prisma.Decimal;
  purchasePrice: Prisma.Decimal;
  sellingPrice: Prisma.Decimal;
  currentStock: Prisma.Decimal;
  reorderLevel: Prisma.Decimal;
  isStockTracked: boolean;
}): InventoryItemRow {
  return {
    id: item.id,
    sku: item.sku,
    itemName: item.itemName,
    hsnSacCode: item.hsnSacCode,
    unit: item.unit,
    gstRate: Number(item.gstRate),
    purchasePrice: Number(item.purchasePrice),
    sellingPrice: Number(item.sellingPrice),
    currentStock: Number(item.currentStock),
    reorderLevel: Number(item.reorderLevel),
    isStockTracked: item.isStockTracked,
  };
}

// The active tenant_id is resolved from the actual request Host header
// (see lib/get-current-tenant.ts), never from a client-supplied id — that
// keeps every query below strictly scoped to the tenant the subdomain
// maps to. requireSessionForAction() additionally requires a signed-in
// user whose session belongs to that same tenant — the tenant check alone
// isn't enough, since a Server Action's endpoint is reachable directly,
// not just through a page that happens to be auth-gated.

export type FetchInventoryResult =
  | { success: true; items: InventoryItemRow[] }
  | { success: false; error: string };

export async function getInventoryItems(): Promise<FetchInventoryResult> {
  try {
    const { tenant } = await requireSessionForAction();
    const items = await withTenantScope(tenant.id, (tx) =>
      tx.inventoryItem.findMany({
        where: { tenantId: tenant.id, isActive: true },
        orderBy: { itemName: "asc" },
      })
    );
    return { success: true, items: items.map(serializeItem) };
  } catch (err) {
    if (err instanceof TenantResolutionError) {
      return { success: false, error: "Could not identify your shop. Please reload and try again." };
    }
    if (err instanceof UnauthenticatedError) {
      return { success: false, error: "Your session has expired. Please log in again." };
    }
    console.error("Failed to load inventory:", err);
    return { success: false, error: "Something went wrong loading inventory. Please try again." };
  }
}

export type CreateInventoryItemResult =
  | { success: true; item: InventoryItemRow }
  | { success: false; error: string };

export async function createInventoryItem(
  input: CreateInventoryItemInput
): Promise<CreateInventoryItemResult> {
  const parsed = createInventoryItemSchema.safeParse(input);
  if (!parsed.success) {
    return { success: false, error: parsed.error.issues[0]?.message ?? "Invalid item data" };
  }

  try {
    const { tenant, user } = await requireManagerSessionForAction();
    const isStockTracked = parsed.data.isStockTracked ?? tenant.businessType === "PRODUCT";
    const item = await withTenantScope(tenant.id, (tx) =>
      tx.inventoryItem.create({
        data: { tenantId: tenant.id, ...parsed.data, isStockTracked },
      })
    );

    await logAuditEvent({
      tenantId: tenant.id,
      actorUserId: user.id,
      action: "INVENTORY_ITEM_CREATED",
      description: `${user.firstName} added inventory item "${item.itemName}" (SKU ${item.sku})`,
      entityType: "InventoryItem",
      entityId: item.id,
    });

    return { success: true, item: serializeItem(item) };
  } catch (err) {
    if (err instanceof TenantResolutionError) {
      return { success: false, error: "Could not identify your shop. Please reload and try again." };
    }
    if (err instanceof UnauthenticatedError) {
      return { success: false, error: "Your session has expired. Please log in again." };
    }
    if (err instanceof Prisma.PrismaClientKnownRequestError && err.code === "P2002") {
      return { success: false, error: `SKU "${parsed.data.sku}" already exists.` };
    }
    console.error("Failed to create inventory item:", err);
    return { success: false, error: "Something went wrong creating the item. Please try again." };
  }
}

class NotFoundError extends Error {}
class NegativeStockError extends Error {}
class ConcurrentModificationError extends Error {}
class NotStockTrackedError extends Error {}

export type AdjustStockResult =
  | { success: true; item: InventoryItemRow }
  | { success: false; error: string };

export async function adjustStock(input: AdjustStockInput): Promise<AdjustStockResult> {
  const parsed = adjustStockSchema.safeParse(input);
  if (!parsed.success) {
    return { success: false, error: parsed.error.issues[0]?.message ?? "Invalid adjustment" };
  }
  const { inventoryItemId, adjustmentType, quantity, reason, supplierId, unitCost } = parsed.data;

  try {
    const { tenant, user } = await requireManagerSessionForAction();

    const updated = await prisma.$transaction(async (tx) => {
      await tx.$executeRaw`SELECT set_config('app.tenant_id', ${tenant.id}, true)`;

      const item = await tx.inventoryItem.findFirst({
        where: { id: inventoryItemId, tenantId: tenant.id },
      });
      if (!item) throw new NotFoundError();
      if (!item.isStockTracked) throw new NotStockTrackedError();

      const previousStock = Number(item.currentStock);
      const newStock =
        adjustmentType === "ADD"
          ? previousStock + quantity
          : adjustmentType === "REMOVE"
            ? previousStock - quantity
            : quantity; // SET

      if (newStock < 0) throw new NegativeStockError();

      // Optimistic-concurrency guard: only apply this write if
      // current_stock still matches what we just read. If another
      // adjustment (or a sale) landed in between, this affects 0 rows and
      // we surface a clear "try again" error instead of silently
      // clobbering someone else's change.
      const result = await tx.inventoryItem.updateMany({
        where: { id: item.id, tenantId: tenant.id, currentStock: item.currentStock },
        data: { currentStock: newStock },
      });
      if (result.count === 0) throw new ConcurrentModificationError();

      await tx.stockAdjustment.create({
        data: {
          tenantId: tenant.id,
          inventoryItemId: item.id,
          adjustmentType,
          previousStock,
          newStock,
          quantityDelta: newStock - previousStock,
          reason,
          supplierId: supplierId ?? null,
          unitCost: unitCost ?? null,
        },
      });

      return {
        id: item.id,
        sku: item.sku,
        itemName: item.itemName,
        hsnSacCode: item.hsnSacCode,
        unit: item.unit,
        gstRate: Number(item.gstRate),
        purchasePrice: Number(item.purchasePrice),
        sellingPrice: Number(item.sellingPrice),
        currentStock: newStock,
        reorderLevel: Number(item.reorderLevel),
        isStockTracked: item.isStockTracked,
      } satisfies InventoryItemRow;
    });

    let supplierName: string | null = null;
    if (supplierId) {
      const supplier = await withTenantScope(tenant.id, (tx) =>
        tx.supplier.findFirst({ where: { id: supplierId, tenantId: tenant.id }, select: { name: true } })
      );
      supplierName = supplier?.name ?? null;
    }

    await logAuditEvent({
      tenantId: tenant.id,
      actorUserId: user.id,
      action: supplierId ? "STOCK_RECEIVED" : "STOCK_ADJUSTED",
      description: supplierId
        ? `${user.firstName} received ${quantity} ${updated.unit} of "${updated.itemName}" from ${supplierName ?? "a supplier"} — now ${updated.currentStock} ${updated.unit}`
        : `${user.firstName} ${adjustmentType === "SET" ? "set" : adjustmentType === "ADD" ? "added" : "removed"} ${quantity} ${updated.unit} of "${updated.itemName}" (${reason}) — now ${updated.currentStock} ${updated.unit}`,
      entityType: "InventoryItem",
      entityId: updated.id,
    });

    return { success: true, item: updated };
  } catch (err) {
    if (err instanceof TenantResolutionError) {
      return { success: false, error: "Could not identify your shop. Please reload and try again." };
    }
    if (err instanceof UnauthenticatedError) {
      return { success: false, error: "Your session has expired. Please log in again." };
    }
    if (err instanceof NotFoundError) {
      return { success: false, error: "Item not found." };
    }
    if (err instanceof NotStockTrackedError) {
      return { success: false, error: "This item doesn't track stock, so there's nothing to adjust." };
    }
    if (err instanceof NegativeStockError) {
      return { success: false, error: "That adjustment would take stock below zero." };
    }
    if (err instanceof ConcurrentModificationError) {
      return { success: false, error: "Stock changed elsewhere just now — please retry." };
    }
    console.error("Failed to adjust stock:", err);
    return { success: false, error: "Something went wrong adjusting stock. Please try again." };
  }
}

// Column names match the "Export CSV" headers exactly (lowercased) — see
// InventoryDashboard.tsx's handleExport() — so an exported inventory sheet
// doubles as a ready-made import template, with unrecognized/reordered
// columns simply ignored via lib/csv.ts's header-keyed row parsing.
export type BulkImportRow = {
  row: number;
  sku: string;
  success: boolean;
  error?: string;
  item?: InventoryItemRow;
};
export type BulkImportInventoryResult =
  | { success: true; created: number; results: BulkImportRow[] }
  | { success: false; error: string };

const MAX_IMPORT_ROWS = 500;

// "Product"/"Service" (case-insensitive) map to true/false; anything blank
// or unrecognized is left undefined so createInventoryItemSchema's own
// fallback to the tenant's businessType default applies, same as a
// single manually-created item that never touched the toggle.
function mapTypeColumn(raw: string | undefined): boolean | undefined {
  const value = raw?.trim().toLowerCase();
  if (value === "service") return false;
  if (value === "product") return true;
  return undefined;
}

// Manager+ only (see lib/auth.ts requireManagerSessionForAction()) — same
// tier as createInventoryItem(), since this is just that action run many
// times over. Rows are inserted one at a time rather than in a single bulk
// operation so one bad or duplicate-SKU row doesn't roll back every valid
// row around it; the shopkeeper gets a per-row pass/fail report back
// instead of an all-or-nothing failure.
export async function bulkImportInventoryItems(rows: Record<string, string>[]): Promise<BulkImportInventoryResult> {
  if (rows.length === 0) {
    return { success: false, error: "No rows found in that file." };
  }
  if (rows.length > MAX_IMPORT_ROWS) {
    return { success: false, error: `Import is limited to ${MAX_IMPORT_ROWS} rows at a time.` };
  }

  try {
    const { tenant, user } = await requireManagerSessionForAction();

    const results: BulkImportRow[] = [];
    let created = 0;

    for (let i = 0; i < rows.length; i++) {
      const raw = rows[i];
      const rowNumber = i + 2; // +1 for 1-indexing, +1 for the header row
      const sku = raw.sku ?? "";

      const parsed = createInventoryItemSchema.safeParse({
        sku,
        itemName: raw.item,
        hsnSacCode: raw["hsn/sac"],
        unit: raw.unit || undefined,
        gstRate: raw["gst %"],
        purchasePrice: raw["purchase price"],
        sellingPrice: raw["selling price"],
        currentStock: raw["current stock"] || undefined,
        reorderLevel: raw["reorder level"] || undefined,
        isStockTracked: mapTypeColumn(raw.type),
      });

      if (!parsed.success) {
        results.push({
          row: rowNumber,
          sku: sku || "—",
          success: false,
          error: parsed.error.issues[0]?.message ?? "Invalid row",
        });
        continue;
      }

      try {
        const isStockTracked = parsed.data.isStockTracked ?? tenant.businessType === "PRODUCT";
        const item = await withTenantScope(tenant.id, (tx) =>
          tx.inventoryItem.create({ data: { tenantId: tenant.id, ...parsed.data, isStockTracked } })
        );
        created++;
        results.push({ row: rowNumber, sku: item.sku, success: true, item: serializeItem(item) });
      } catch (err) {
        if (err instanceof Prisma.PrismaClientKnownRequestError && err.code === "P2002") {
          results.push({ row: rowNumber, sku: parsed.data.sku, success: false, error: `SKU "${parsed.data.sku}" already exists` });
        } else {
          results.push({ row: rowNumber, sku: parsed.data.sku, success: false, error: "Failed to save this row" });
        }
      }
    }

    if (created > 0) {
      await logAuditEvent({
        tenantId: tenant.id,
        actorUserId: user.id,
        action: "INVENTORY_ITEM_CREATED",
        description: `${user.firstName} bulk-imported ${created} inventory item${created === 1 ? "" : "s"}`,
        entityType: "InventoryItem",
        entityId: tenant.id,
      });
    }

    return { success: true, created, results };
  } catch (err) {
    if (err instanceof TenantResolutionError) {
      return { success: false, error: "Could not identify your shop. Please reload and try again." };
    }
    if (err instanceof UnauthenticatedError) {
      return { success: false, error: "Your session has expired. Please log in again." };
    }
    console.error("Failed to bulk-import inventory:", err);
    return { success: false, error: "Something went wrong importing the file. Please try again." };
  }
}
