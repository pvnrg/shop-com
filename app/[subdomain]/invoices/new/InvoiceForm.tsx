"use client";

import { useMemo, useRef, useState, useTransition } from "react";
import { toast } from "sonner";
import { PlusIcon, Trash2Icon } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { SearchCombobox, type ComboboxOption, type SearchComboboxHandle } from "@/components/search-combobox";
import { cn } from "@/lib/utils";
import { computeLine, computeSummary, formatCurrency } from "@/lib/invoice-calculations";
import { useCurrency } from "@/lib/currency-context";
import { paymentMethods, type CreateInvoiceInput } from "@/lib/validations/invoice";
import { createInvoice } from "./actions";

const PAYMENT_MODES = ["PAID", "PARTIAL", "UNPAID"] as const;
type PaymentMode = (typeof PAYMENT_MODES)[number];

const PAYMENT_MODE_LABELS: Record<PaymentMode, string> = {
  PAID: "Paid in full",
  PARTIAL: "Partial payment",
  UNPAID: "Unpaid (credit)",
};

const PAYMENT_METHOD_LABELS: Record<(typeof paymentMethods)[number], string> = {
  CASH: "Cash",
  CARD: "Card",
  UPI: "UPI",
  BANK_TRANSFER: "Bank Transfer",
  CHEQUE: "Cheque",
};

export type InventoryItemOption = {
  id: string;
  sku: string;
  itemName: string;
  hsnSacCode: string;
  unit: string;
  sellingPrice: number;
  gstRate: number;
  currentStock: number;
  isStockTracked: boolean;
};

export type CustomerOption = {
  id: string;
  name: string;
  phone: string | null;
  stateCode: string | null;
};

type InvoiceLineRow = {
  id: string;
  inventoryItemId: string | null;
  itemName: string;
  sku: string;
  hsnSacCode: string;
  unit: string;
  quantity: number;
  unitPrice: number;
  discountRate: number;
  gstRate: number;
  availableStock: number | null;
};

function createEmptyRow(): InvoiceLineRow {
  return {
    id: crypto.randomUUID(),
    inventoryItemId: null,
    itemName: "",
    sku: "",
    hsnSacCode: "",
    unit: "",
    quantity: 1,
    unitPrice: 0,
    discountRate: 0,
    gstRate: 0,
    availableStock: null,
  };
}

type InvoiceFormProps = {
  inventoryItems: InventoryItemOption[];
  customers: CustomerOption[];
  storeStateCode: string | null;
};

export function InvoiceForm({ inventoryItems, customers, storeStateCode }: InvoiceFormProps) {
  const currency = useCurrency();
  const [rows, setRows] = useState<InvoiceLineRow[]>([createEmptyRow()]);
  // A single typed name+phone drives both lookup and creation: matching
  // existing customers surface as suggestions while typing (customerId
  // gets set only when one is explicitly picked); if nothing is picked,
  // whatever's left in these two fields becomes a brand-new customer,
  // created server-side (see actions.ts) rather than requiring a separate
  // "new customer" mode the cashier has to opt into.
  const [customerId, setCustomerId] = useState<string | null>(null);
  const [customerName, setCustomerName] = useState("");
  const [customerPhone, setCustomerPhone] = useState("");
  const [suggestionsOpen, setSuggestionsOpen] = useState(false);
  const [isInterState, setIsInterState] = useState(false);
  const [interStateTouched, setInterStateTouched] = useState(false);
  // Defaults to "paid in full" — the common case at a retail counter is
  // the customer paying at checkout; partial/credit sales are the
  // exception the shopkeeper has to opt into.
  const [paymentMode, setPaymentMode] = useState<PaymentMode>("PAID");
  const [partialAmount, setPartialAmount] = useState<number>(0);
  const [paymentMethod, setPaymentMethod] = useState<(typeof paymentMethods)[number]>("CASH");
  const [isSaving, startSaving] = useTransition();

  const comboboxRefs = useRef<Record<string, SearchComboboxHandle | null>>({});
  const qtyRefs = useRef<Record<string, HTMLInputElement | null>>({});
  const priceRefs = useRef<Record<string, HTMLInputElement | null>>({});
  const discountRefs = useRef<Record<string, HTMLInputElement | null>>({});

  const itemOptions: ComboboxOption[] = useMemo(
    () =>
      inventoryItems.map((item) => ({
        value: item.id,
        label: item.itemName,
        description: item.isStockTracked
          ? `SKU ${item.sku} · HSN ${item.hsnSacCode} · ${item.currentStock} ${item.unit} in stock`
          : `SKU ${item.sku} · HSN ${item.hsnSacCode} · Service`,
        keywords: [item.sku, item.hsnSacCode],
      })),
    [inventoryItems]
  );

  // Filters as the cashier types the name — matches against name or phone
  // so a returning customer can be found either way. Capped to keep the
  // dropdown scannable; the shopkeeper narrows further by typing more.
  const customerSuggestions = useMemo(() => {
    const query = customerName.trim().toLowerCase();
    if (!query) return [];
    return customers
      .filter((c) => c.name.toLowerCase().includes(query) || (c.phone ?? "").includes(query))
      .slice(0, 6);
  }, [customers, customerName]);

  const selectedCustomer = customers.find((c) => c.id === customerId) ?? null;

  const computedRows = useMemo(
    () => rows.map((row) => ({ row, computed: computeLine(row, isInterState) })),
    [rows, isInterState]
  );

  const summary = useMemo(
    () => computeSummary(computedRows.map((r) => r.computed)),
    [computedRows]
  );

  // "Paid in full" deliberately tracks the live grand total rather than
  // freezing a value at the moment it was selected — if the cashier edits
  // a line after marking it paid, the amount received should follow, not
  // silently fall out of sync with what's actually owed.
  const amountPaid =
    paymentMode === "UNPAID" ? 0 : paymentMode === "PAID" ? summary.grandTotal : Math.min(partialAmount, summary.grandTotal);
  const balanceDue = Math.max(summary.grandTotal - amountPaid, 0);

  function updateRow(id: string, patch: Partial<InvoiceLineRow>) {
    setRows((prev) => prev.map((row) => (row.id === id ? { ...row, ...patch } : row)));
  }

  function removeRow(id: string) {
    setRows((prev) => (prev.length === 1 ? prev : prev.filter((row) => row.id !== id)));
  }

  function focusRowCombobox(rowId: string) {
    setTimeout(() => comboboxRefs.current[rowId]?.openAndFocus(), 0);
  }

  function focusAndSelect(input: HTMLInputElement | null | undefined) {
    setTimeout(() => {
      input?.focus();
      input?.select();
    }, 0);
  }

  function addRow(focusNewRow = true) {
    const newRow = createEmptyRow();
    setRows((prev) => [...prev, newRow]);
    if (focusNewRow) focusRowCombobox(newRow.id);
    return newRow.id;
  }

  function handleItemSelect(rowId: string, inventoryItemId: string) {
    const item = inventoryItems.find((i) => i.id === inventoryItemId);
    if (!item) return;
    updateRow(rowId, {
      inventoryItemId: item.id,
      itemName: item.itemName,
      sku: item.sku,
      hsnSacCode: item.hsnSacCode,
      unit: item.unit,
      unitPrice: item.sellingPrice,
      gstRate: item.gstRate,
      availableStock: item.isStockTracked ? item.currentStock : null,
      quantity: 1,
    });
  }

  function handleSelectSuggestion(customer: CustomerOption) {
    setCustomerId(customer.id);
    setCustomerName(customer.name);
    setCustomerPhone(customer.phone ?? "");
    setSuggestionsOpen(false);
    if (interStateTouched) return;
    if (customer.stateCode && storeStateCode) {
      setIsInterState(customer.stateCode !== storeStateCode);
    }
  }

  // Typing after a suggestion was picked means the cashier is overriding
  // it — clearing customerId is what makes handleSaveAndPrint treat the
  // (now-edited) fields as a name+phone to find-or-create rather than a
  // stale reference to whichever customer was clicked earlier.
  function handleCustomerNameChange(value: string) {
    setCustomerName(value);
    setCustomerId(null);
    setSuggestionsOpen(true);
  }

  function handleCustomerPhoneChange(value: string) {
    setCustomerPhone(value);
    setCustomerId(null);
  }

  function handleInterStateToggle(checked: boolean) {
    setIsInterState(checked);
    setInterStateTouched(true);
  }

  // POS-style rapid entry: Enter walks Qty -> Price -> Discount, then
  // either the next row's item search or (on the last row) creates a
  // fresh row and focuses it — so a cashier never has to touch the mouse.
  function handleQtyKeyDown(event: React.KeyboardEvent<HTMLInputElement>, rowId: string) {
    if (event.key !== "Enter") return;
    event.preventDefault();
    focusAndSelect(priceRefs.current[rowId]);
  }

  function handlePriceKeyDown(event: React.KeyboardEvent<HTMLInputElement>, rowId: string) {
    if (event.key !== "Enter") return;
    event.preventDefault();
    focusAndSelect(discountRefs.current[rowId]);
  }

  function handleDiscountKeyDown(event: React.KeyboardEvent<HTMLInputElement>, rowId: string) {
    if (event.key !== "Enter") return;
    event.preventDefault();
    const index = rows.findIndex((row) => row.id === rowId);
    const isLastRow = index === rows.length - 1;
    if (isLastRow) {
      addRow();
    } else {
      focusRowCombobox(rows[index + 1].id);
    }
  }

  async function handleSaveAndPrint() {
    const validLines = rows.filter((row) => row.inventoryItemId && row.quantity > 0);
    if (validLines.length === 0) {
      toast.error("Add at least one item before saving.");
      return;
    }

    const overStocked = validLines.find(
      (row) => row.availableStock !== null && row.quantity > row.availableStock
    );
    if (overStocked) {
      toast.error(`Only ${overStocked.availableStock} ${overStocked.unit} of "${overStocked.itemName}" in stock.`);
      return;
    }

    // No suggestion was picked (customerId is null) but the cashier typed
    // something anyway — that's a new customer to find-or-create, unless
    // both fields are still blank (a genuine walk-in sale with no name on
    // file at all).
    let newCustomer: { name: string; phone: string } | null = null;
    if (!customerId) {
      const name = customerName.trim();
      const phone = customerPhone.trim();
      if (name || phone) {
        if (!name) {
          toast.error("Enter the customer's name.");
          return;
        }
        if (!/^\+?[0-9]{7,15}$/.test(phone)) {
          toast.error("Enter a valid WhatsApp/phone number (7-15 digits).");
          return;
        }
        newCustomer = { name, phone };
      }
    }

    const payload: CreateInvoiceInput = {
      customerId,
      newCustomer,
      isInterState,
      lines: validLines.map((row) => ({
        inventoryItemId: row.inventoryItemId as string,
        quantity: row.quantity,
        discountRate: row.discountRate,
      })),
      amountPaid,
      paymentMethod: paymentMode === "UNPAID" ? null : paymentMethod,
    };

    startSaving(async () => {
      const result = await createInvoice(payload);
      if (!result.success) {
        toast.error(result.error);
        return;
      }
      toast.success(`Invoice ${result.invoiceNumber} saved`);
      // A soft, router.push()-based transition here was observed landing
      // on stale content — the print page's PrintTrigger never actually
      // rendered, so window.print() never fired and the visible DOM stayed
      // on the invoice form. A hard reload of the exact same URL always
      // worked. Same class of bug as the post-login redirect (see
      // app/[subdomain]/login/LoginForm.tsx) and the same fix: a real
      // top-level navigation instead of the framework's client-side one.
      window.location.href = `/invoices/${result.invoiceId}/print`;
    });
  }

  return (
    <div className="flex h-full flex-col">
      <div className="flex flex-wrap items-end gap-6 border-b bg-muted/30 p-4">
        <div className="flex flex-col gap-1.5">
          <Label htmlFor="customer-name">Customer</Label>
          <div className="flex gap-2">
            <div className="relative">
              <Input
                id="customer-name"
                placeholder="Walk-in customer"
                autoComplete="off"
                value={customerName}
                onChange={(e) => handleCustomerNameChange(e.target.value)}
                onFocus={() => setSuggestionsOpen(true)}
                onBlur={() => setSuggestionsOpen(false)}
                className="w-36 bg-background"
              />
              {suggestionsOpen && customerSuggestions.length > 0 && (
                <div className="absolute top-full z-10 mt-1 w-64 overflow-hidden rounded-lg border bg-popover py-1 shadow-md">
                  {customerSuggestions.map((customer) => (
                    <button
                      key={customer.id}
                      type="button"
                      // onMouseDown (not onClick) fires before the input's
                      // onBlur, and preventDefault stops that blur from
                      // ever firing — without it, the input loses focus
                      // and this dropdown unmounts before the click event
                      // reaches the button.
                      onMouseDown={(e) => {
                        e.preventDefault();
                        handleSelectSuggestion(customer);
                      }}
                      className="flex w-full flex-col items-start px-3 py-1.5 text-left text-sm hover:bg-accent"
                    >
                      <span>{customer.name}</span>
                      {customer.phone && <span className="text-xs text-muted-foreground">{customer.phone}</span>}
                    </button>
                  ))}
                </div>
              )}
            </div>
            <Input
              placeholder="WhatsApp number"
              value={customerPhone}
              onChange={(e) => handleCustomerPhoneChange(e.target.value)}
              className="w-32 bg-background"
            />
          </div>
        </div>

        <div className="flex items-center gap-3 rounded-lg border bg-background px-3 py-2">
          <Switch id="inter-state" checked={isInterState} onCheckedChange={handleInterStateToggle} />
          <Label htmlFor="inter-state" className="flex flex-col items-start gap-0.5">
            <span>{isInterState ? "Inter-state sale (IGST)" : "Intra-state sale (CGST + SGST)"}</span>
            <span className="text-xs font-normal text-muted-foreground">
              Store: {storeStateCode ?? "—"}
              {selectedCustomer?.stateCode && ` · Customer: ${selectedCustomer.stateCode}`}
            </span>
          </Label>
        </div>
      </div>

      <div className="flex-1 overflow-auto">
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead className="w-[300px]">Item</TableHead>
              <TableHead>HSN</TableHead>
              <TableHead className="w-24 text-right">Qty</TableHead>
              <TableHead className="w-28 text-right">Price</TableHead>
              <TableHead className="w-24 text-right">Disc %</TableHead>
              <TableHead className="w-16 text-right">GST %</TableHead>
              <TableHead className="w-28 text-right">Taxable</TableHead>
              <TableHead className="w-28 text-right">Tax</TableHead>
              <TableHead className="w-32 text-right">Line Total</TableHead>
              <TableHead className="w-10" />
            </TableRow>
          </TableHeader>
          <TableBody>
            {computedRows.map(({ row, computed }) => {
              const isOverStock = row.availableStock !== null && row.quantity > row.availableStock;
              return (
                <TableRow key={row.id}>
                  <TableCell>
                    <SearchCombobox
                      ref={(handle) => {
                        comboboxRefs.current[row.id] = handle;
                      }}
                      options={itemOptions}
                      value={row.inventoryItemId}
                      onValueChange={(value) => handleItemSelect(row.id, value)}
                      onSelectComplete={() => focusAndSelect(qtyRefs.current[row.id])}
                      placeholder="Search item…"
                      searchPlaceholder="Search by name, SKU, HSN…"
                      emptyText="No items found."
                    />
                    {isOverStock && (
                      <p className="mt-1 text-xs text-destructive">
                        Only {row.availableStock} {row.unit} in stock
                      </p>
                    )}
                  </TableCell>
                  <TableCell className="text-muted-foreground">{row.hsnSacCode || "—"}</TableCell>
                  <TableCell>
                    <Input
                      ref={(el) => {
                        qtyRefs.current[row.id] = el;
                      }}
                      type="number"
                      min={0}
                      step="any"
                      value={row.quantity}
                      onChange={(e) => updateRow(row.id, { quantity: Number(e.target.value) })}
                      onKeyDown={(e) => handleQtyKeyDown(e, row.id)}
                      disabled={!row.inventoryItemId}
                      aria-invalid={isOverStock}
                      className="text-right"
                    />
                  </TableCell>
                  <TableCell>
                    <Input
                      ref={(el) => {
                        priceRefs.current[row.id] = el;
                      }}
                      type="number"
                      min={0}
                      step="any"
                      value={row.unitPrice}
                      onChange={(e) => updateRow(row.id, { unitPrice: Number(e.target.value) })}
                      onKeyDown={(e) => handlePriceKeyDown(e, row.id)}
                      disabled={!row.inventoryItemId}
                      className="text-right"
                    />
                  </TableCell>
                  <TableCell>
                    <Input
                      ref={(el) => {
                        discountRefs.current[row.id] = el;
                      }}
                      type="number"
                      min={0}
                      max={100}
                      step="any"
                      value={row.discountRate}
                      onChange={(e) => updateRow(row.id, { discountRate: Number(e.target.value) })}
                      onKeyDown={(e) => handleDiscountKeyDown(e, row.id)}
                      disabled={!row.inventoryItemId}
                      className="text-right"
                    />
                  </TableCell>
                  <TableCell className="text-right text-muted-foreground">
                    {row.inventoryItemId ? `${row.gstRate}%` : "—"}
                  </TableCell>
                  <TableCell className="text-right">{formatCurrency(computed.taxableAmount, currency)}</TableCell>
                  <TableCell className="text-right">{formatCurrency(computed.taxAmount, currency)}</TableCell>
                  <TableCell className="text-right font-medium">{formatCurrency(computed.lineTotal, currency)}</TableCell>
                  <TableCell>
                    <Button
                      type="button"
                      variant="ghost"
                      size="icon-sm"
                      onClick={() => removeRow(row.id)}
                      disabled={rows.length === 1}
                      aria-label="Remove row"
                    >
                      <Trash2Icon className="size-4" />
                    </Button>
                  </TableCell>
                </TableRow>
              );
            })}
          </TableBody>
        </Table>

        <div className="p-2">
          <Button type="button" variant="outline" size="sm" onClick={() => addRow()}>
            <PlusIcon className="size-4" />
            Add row
          </Button>
        </div>
      </div>

      <div className="sticky bottom-0 flex flex-col gap-3 border-t bg-background p-4 shadow-[0_-4px_12px_rgba(0,0,0,0.04)]">
        <div className="flex flex-wrap items-end gap-3">
          <div className="flex flex-col gap-1.5">
            <Label id="payment-mode-label">Payment</Label>
            <div
              role="radiogroup"
              aria-labelledby="payment-mode-label"
              className="inline-flex h-8 rounded-lg border border-input bg-transparent p-0.5 dark:bg-input/30"
            >
              {PAYMENT_MODES.map((mode) => (
                <button
                  key={mode}
                  type="button"
                  role="radio"
                  aria-checked={paymentMode === mode}
                  onClick={() => setPaymentMode(mode)}
                  className={cn(
                    "whitespace-nowrap rounded-[calc(var(--radius-lg)-3px)] px-3 text-sm font-medium transition-colors",
                    paymentMode === mode
                      ? "bg-primary text-primary-foreground"
                      : "text-muted-foreground hover:text-foreground"
                  )}
                >
                  {PAYMENT_MODE_LABELS[mode]}
                </button>
              ))}
            </div>
          </div>

          {paymentMode === "PARTIAL" && (
            <div className="flex flex-col gap-1.5">
              <Label htmlFor="partial-amount">Amount received</Label>
              <Input
                id="partial-amount"
                type="number"
                min={0}
                max={summary.grandTotal}
                step="any"
                value={partialAmount}
                onChange={(e) => setPartialAmount(Number(e.target.value))}
                className="w-32"
              />
            </div>
          )}

          {paymentMode !== "UNPAID" && (
            <div className="flex flex-col gap-1.5">
              <Label htmlFor="payment-method">Method</Label>
              {/* Native <select>, not the Base UI Select component — see
                  ItemFormModal.tsx for why. */}
              <select
                id="payment-method"
                value={paymentMethod}
                onChange={(e) => setPaymentMethod(e.target.value as (typeof paymentMethods)[number])}
                className="h-8 rounded-lg border border-input bg-transparent px-2.5 text-sm outline-none transition-colors focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50 dark:bg-input/30"
              >
                {paymentMethods.map((method) => (
                  <option key={method} value={method}>
                    {PAYMENT_METHOD_LABELS[method]}
                  </option>
                ))}
              </select>
            </div>
          )}

          {balanceDue > 0 && (
            <p className="pb-1 text-sm text-muted-foreground">
              Balance due:{" "}
              <span className="font-medium text-destructive">{formatCurrency(balanceDue, currency)}</span>
            </p>
          )}
        </div>

        <div className="flex flex-wrap items-center justify-between gap-4">
          <dl className="grid grid-cols-3 gap-x-6 gap-y-2 text-sm sm:grid-cols-6">
            <SummaryStat label="Gross Total" value={formatCurrency(summary.grossTotal, currency)} />
            <SummaryStat label="Taxable Value" value={formatCurrency(summary.totalTaxable, currency)} />
            <SummaryStat label="Total CGST" value={formatCurrency(summary.totalCgst, currency)} />
            <SummaryStat label="Total SGST" value={formatCurrency(summary.totalSgst, currency)} />
            <SummaryStat label="Total IGST" value={formatCurrency(summary.totalIgst, currency)} />
            <SummaryStat label="Total Discount" value={formatCurrency(summary.totalDiscount, currency)} />
          </dl>

          <div className="flex items-center gap-4">
            <div className="rounded-lg border bg-primary/5 px-4 py-2 text-right">
              <p className="text-xs text-muted-foreground">
                Grand Total · Round-off {summary.roundOff >= 0 ? "+" : ""}
                {formatCurrency(summary.roundOff, currency)}
              </p>
              <p className="text-xl font-semibold text-primary">{formatCurrency(summary.grandTotal, currency)}</p>
            </div>
            <Button type="button" size="lg" onClick={handleSaveAndPrint} disabled={isSaving}>
              {isSaving ? "Saving…" : "Save & Print"}
            </Button>
          </div>
        </div>
      </div>
    </div>
  );
}

function SummaryStat({ label, value }: { label: string; value: string }) {
  return (
    <div>
      <dt className="text-xs text-muted-foreground">{label}</dt>
      <dd className="font-medium">{value}</dd>
    </div>
  );
}
