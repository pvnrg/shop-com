"use client";

import { PackageIcon, WrenchIcon } from "lucide-react";
import { cn } from "@/lib/utils";

const OPTIONS = [
  {
    value: "PRODUCT",
    label: "Sells products",
    description: "Track stock for items you buy and resell",
    icon: PackageIcon,
  },
  {
    value: "SERVICE",
    label: "Provides services",
    description: "Salon, laundry, repairs — no stock to track",
    icon: WrenchIcon,
  },
] as const;

type BusinessTypeFieldProps = {
  name?: string;
  defaultValue?: "PRODUCT" | "SERVICE";
};

// Plain native radio inputs, not the Base UI Select — Select doesn't nest
// correctly inside a Dialog (see CreateBusinessModal.tsx's usage), and a
// two-option choice reads better as cards anyway. Either business type can
// still add both tracked and non-tracked items later (see
// InventoryItem.isStockTracked) — this only sets the default.
export function BusinessTypeField({ name = "businessType", defaultValue = "PRODUCT" }: BusinessTypeFieldProps) {
  return (
    <div role="radiogroup" aria-label="Business type" className="grid grid-cols-2 gap-3">
      {OPTIONS.map(({ value, label, description, icon: Icon }) => (
        <label
          key={value}
          className={cn(
            "flex cursor-pointer flex-col gap-1.5 rounded-lg border border-input p-3 text-sm transition-colors",
            "has-[:checked]:border-primary has-[:checked]:bg-primary/5",
            "has-[:focus-visible]:ring-2 has-[:focus-visible]:ring-ring has-[:focus-visible]:ring-offset-2"
          )}
        >
          <input
            type="radio"
            name={name}
            value={value}
            defaultChecked={defaultValue === value}
            className="sr-only"
          />
          <Icon className="size-5 text-muted-foreground" />
          <span className="font-medium">{label}</span>
          <span className="text-xs text-muted-foreground">{description}</span>
        </label>
      ))}
    </div>
  );
}
