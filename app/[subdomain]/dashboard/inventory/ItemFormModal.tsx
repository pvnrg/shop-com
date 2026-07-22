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
import { Switch } from "@/components/ui/switch";
import { cn } from "@/lib/utils";
import {
  createInventoryItemSchema,
  adjustStockSchema,
  stockAdjustmentTypes,
} from "@/lib/validations/inventory";
import type { SupplierRow } from "../suppliers/actions";
import { createInventoryItem, adjustStock, type InventoryItemRow } from "./actions";

const PRESET_REASONS = [
  "Damaged stock",
  "Physical audit correction",
  "Stock received",
  "Return to supplier",
  "Customer return",
  "Other",
];

const ADJUSTMENT_TYPE_LABELS: Record<(typeof stockAdjustmentTypes)[number], string> = {
  ADD: "Add",
  REMOVE: "Remove",
  SET: "Set",
};

type ItemFormModalProps =
  | {
      mode: "create";
      open: boolean;
      defaultStockTracked: boolean;
      onOpenChange: (open: boolean) => void;
      onSaved: (item: InventoryItemRow) => void;
    }
  | {
      mode: "adjust";
      open: boolean;
      onOpenChange: (open: boolean) => void;
      item: InventoryItemRow;
      suppliers: SupplierRow[];
      onSaved: (item: InventoryItemRow) => void;
    };

export function ItemFormModal(props: ItemFormModalProps) {
  const { open, onOpenChange } = props;

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-md">
        {props.mode === "create" ? (
          <CreateItemForm
            defaultStockTracked={props.defaultStockTracked}
            onOpenChange={onOpenChange}
            onSaved={props.onSaved}
          />
        ) : (
          <AdjustStockForm item={props.item} suppliers={props.suppliers} onOpenChange={onOpenChange} onSaved={props.onSaved} />
        )}
      </DialogContent>
    </Dialog>
  );
}

function CreateItemForm({
  defaultStockTracked,
  onOpenChange,
  onSaved,
}: {
  defaultStockTracked: boolean;
  onOpenChange: (open: boolean) => void;
  onSaved: (item: InventoryItemRow) => void;
}) {
  const [isSaving, startSaving] = useTransition();
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [isStockTracked, setIsStockTracked] = useState(defaultStockTracked);

  function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const formData = new FormData(event.currentTarget);
    const raw = Object.fromEntries(formData);

    const parsed = createInventoryItemSchema.safeParse(raw);
    if (!parsed.success) {
      const fieldErrors: Record<string, string> = {};
      for (const issue of parsed.error.issues) {
        const key = String(issue.path[0]);
        if (!fieldErrors[key]) fieldErrors[key] = issue.message;
      }
      setErrors(fieldErrors);
      return;
    }
    setErrors({});

    startSaving(async () => {
      const result = await createInventoryItem(parsed.data);
      if (!result.success) {
        toast.error(result.error);
        return;
      }
      toast.success(`${result.item.itemName} added to inventory`);
      onSaved(result.item);
      onOpenChange(false);
    });
  }

  return (
    <form onSubmit={handleSubmit}>
      <DialogHeader>
        <DialogTitle>Add inventory item</DialogTitle>
        <DialogDescription>Create a new SKU with its opening stock and pricing.</DialogDescription>
      </DialogHeader>

      <div className="grid grid-cols-2 gap-3 py-4">
        <Field label="Item name" name="itemName" error={errors.itemName} className="col-span-2" required />
        <Field label="SKU" name="sku" error={errors.sku} required />
        <Field label="HSN/SAC code" name="hsnSacCode" error={errors.hsnSacCode} required />
        <Field label="Unit" name="unit" defaultValue="PCS" error={errors.unit} />
        <Field label="GST %" name="gstRate" type="number" step="any" defaultValue="0" error={errors.gstRate} />
        <Field
          label="Purchase price"
          name="purchasePrice"
          type="number"
          step="any"
          error={errors.purchasePrice}
          required
        />
        <Field
          label="Selling price"
          name="sellingPrice"
          type="number"
          step="any"
          error={errors.sellingPrice}
          required
        />

        <div className="col-span-2 flex items-center gap-3 rounded-lg border bg-background px-3 py-2">
          <Switch id="isStockTracked" checked={isStockTracked} onCheckedChange={setIsStockTracked} />
          <input type="hidden" name="isStockTracked" value={isStockTracked ? "true" : "false"} />
          <Label htmlFor="isStockTracked" className="flex flex-col items-start gap-0.5">
            <span>Track stock for this item</span>
            <span className="text-xs font-normal text-muted-foreground">
              {isStockTracked
                ? "Stock, reorder level, and billing checks apply."
                : "For services — no stock count, always billable."}
            </span>
          </Label>
        </div>

        {isStockTracked && (
          <>
            <Field
              label="Opening stock"
              name="currentStock"
              type="number"
              step="any"
              defaultValue="0"
              error={errors.currentStock}
            />
            <Field
              label="Reorder level"
              name="reorderLevel"
              type="number"
              step="any"
              defaultValue="0"
              error={errors.reorderLevel}
            />
          </>
        )}
      </div>

      <DialogFooter>
        <Button type="button" variant="outline" onClick={() => onOpenChange(false)}>
          Cancel
        </Button>
        <Button type="submit" disabled={isSaving}>
          {isSaving ? "Saving…" : "Add item"}
        </Button>
      </DialogFooter>
    </form>
  );
}

function AdjustStockForm({
  item,
  suppliers,
  onOpenChange,
  onSaved,
}: {
  item: InventoryItemRow;
  suppliers: SupplierRow[];
  onOpenChange: (open: boolean) => void;
  onSaved: (item: InventoryItemRow) => void;
}) {
  const [isSaving, startSaving] = useTransition();
  const [adjustmentType, setAdjustmentType] = useState<(typeof stockAdjustmentTypes)[number]>("ADD");
  const [quantity, setQuantity] = useState<number>(0);
  const [reasonPreset, setReasonPreset] = useState(PRESET_REASONS[0]);
  const [supplierId, setSupplierId] = useState("");
  const [errors, setErrors] = useState<Record<string, string>>({});

  const resultingStock =
    adjustmentType === "ADD"
      ? item.currentStock + quantity
      : adjustmentType === "REMOVE"
        ? item.currentStock - quantity
        : quantity;

  function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const formData = new FormData(event.currentTarget);
    const reason =
      reasonPreset === "Other" ? String(formData.get("customReason") ?? "").trim() : reasonPreset;

    const parsed = adjustStockSchema.safeParse({
      inventoryItemId: item.id,
      adjustmentType,
      quantity: formData.get("quantity"),
      reason,
      supplierId: adjustmentType === "ADD" ? supplierId : "",
      unitCost: adjustmentType === "ADD" ? formData.get("unitCost") : "",
    });
    if (!parsed.success) {
      const fieldErrors: Record<string, string> = {};
      for (const issue of parsed.error.issues) {
        const key = String(issue.path[0]);
        if (!fieldErrors[key]) fieldErrors[key] = issue.message;
      }
      setErrors(fieldErrors);
      return;
    }
    setErrors({});

    startSaving(async () => {
      const result = await adjustStock(parsed.data);
      if (!result.success) {
        toast.error(result.error);
        return;
      }
      toast.success(`Stock updated: ${result.item.currentStock} ${result.item.unit}`);
      onSaved(result.item);
      onOpenChange(false);
    });
  }

  return (
    <form onSubmit={handleSubmit}>
      <DialogHeader>
        <DialogTitle>Adjust stock — {item.itemName}</DialogTitle>
        <DialogDescription>
          Current stock: {item.currentStock} {item.unit}
        </DialogDescription>
      </DialogHeader>

      <div className="grid gap-3 py-4">
        <div className="grid grid-cols-2 gap-3">
          <div className="flex flex-col gap-1.5">
            <Label id="adjustmentType-label">Type</Label>
            <div
              role="radiogroup"
              aria-labelledby="adjustmentType-label"
              className="inline-flex h-8 rounded-lg border border-input bg-transparent p-0.5 dark:bg-input/30"
            >
              {stockAdjustmentTypes.map((type) => (
                <button
                  key={type}
                  type="button"
                  role="radio"
                  aria-checked={adjustmentType === type}
                  onClick={() => setAdjustmentType(type)}
                  className={cn(
                    "flex-1 rounded-[calc(var(--radius-lg)-3px)] px-2 text-sm font-medium transition-colors",
                    adjustmentType === type
                      ? "bg-primary text-primary-foreground"
                      : "text-muted-foreground hover:text-foreground"
                  )}
                >
                  {ADJUSTMENT_TYPE_LABELS[type]}
                </button>
              ))}
            </div>
          </div>
          <Field
            label={adjustmentType === "SET" ? "New stock count" : "Quantity"}
            name="quantity"
            type="number"
            step="any"
            min={0}
            value={quantity || ""}
            onChange={(e) => setQuantity(Number(e.target.value) || 0)}
            error={errors.quantity}
            required
          />
        </div>

        <p className="text-sm text-muted-foreground">
          Resulting stock:{" "}
          <span className={resultingStock < 0 ? "font-medium text-destructive" : "font-medium text-foreground"}>
            {resultingStock} {item.unit}
          </span>
        </p>

        <div className="flex flex-col gap-1.5">
          <Label htmlFor="reasonPreset">Reason</Label>
          {/* Base UI's Select popup doesn't render/open correctly nested
              inside a Dialog (upstream bug: mui/base-ui#2450, #3725 — the
              Select portal isn't coordinated with the Dialog's portal, so
              it stays hidden). A native <select> sidesteps the whole
              portal-nesting problem and is fully keyboard/click reliable. */}
          <select
            id="reasonPreset"
            value={reasonPreset}
            onChange={(e) => setReasonPreset(e.target.value)}
            className="h-8 w-full rounded-lg border border-input bg-transparent px-2.5 text-sm outline-none transition-colors focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50 dark:bg-input/30"
          >
            {PRESET_REASONS.map((reason) => (
              <option key={reason} value={reason}>
                {reason}
              </option>
            ))}
          </select>
        </div>

        {reasonPreset === "Other" && (
          <Field label="Describe the reason" name="customReason" error={errors.reason} required />
        )}

        {adjustmentType === "ADD" && (
          <div className="grid grid-cols-2 gap-3 rounded-lg border p-3">
            <div className="col-span-2 flex flex-col gap-1.5">
              <Label htmlFor="supplierId">Supplier (optional)</Label>
              {/* Native <select> — see the reasonPreset comment above. */}
              <select
                id="supplierId"
                value={supplierId}
                onChange={(e) => setSupplierId(e.target.value)}
                className="h-8 w-full rounded-lg border border-input bg-transparent px-2.5 text-sm outline-none transition-colors focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50 dark:bg-input/30"
              >
                <option value="">Not tracked</option>
                {suppliers.map((supplier) => (
                  <option key={supplier.id} value={supplier.id}>
                    {supplier.name}
                  </option>
                ))}
              </select>
            </div>
            {supplierId && (
              <Field
                label="Unit cost"
                name="unitCost"
                type="number"
                step="any"
                min={0}
                error={errors.unitCost}
                className="col-span-2"
              />
            )}
          </div>
        )}
      </div>

      <DialogFooter>
        <Button type="button" variant="outline" onClick={() => onOpenChange(false)}>
          Cancel
        </Button>
        <Button type="submit" disabled={isSaving}>
          {isSaving ? "Saving…" : "Save adjustment"}
        </Button>
      </DialogFooter>
    </form>
  );
}

function Field({
  label,
  name,
  error,
  className,
  ...inputProps
}: {
  label: string;
  name: string;
  error?: string;
  className?: string;
} & React.ComponentProps<typeof Input>) {
  return (
    <div className={`flex flex-col gap-1.5 ${className ?? ""}`}>
      <Label htmlFor={name}>{label}</Label>
      <Input id={name} name={name} aria-invalid={!!error} {...inputProps} />
      {error && <p className="text-xs text-destructive">{error}</p>}
    </div>
  );
}
