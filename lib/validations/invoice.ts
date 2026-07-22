import { z } from "zod";

// Deliberately minimal: the client only ever sends *what the cashier
// chose* (which item, how many, what discount) — never price or tax
// amounts. The server re-fetches unitPrice/gstRate from the inventory
// table itself and recomputes every total, so a tampered request body
// can't under-charge a customer or corrupt the ledger.
export const invoiceLineSchema = z.object({
  inventoryItemId: z.string().uuid(),
  quantity: z.coerce.number().positive("Quantity must be greater than 0"),
  discountRate: z.coerce.number().min(0, "Discount can't be negative").max(100, "Discount can't exceed 100%"),
});

// Free-text on InvoicePayment.paymentMethod in the schema (see
// prisma/schema.prisma) — this is the fixed set the UI offers, not a DB
// constraint, so adding a new method later is a code-only change.
export const paymentMethods = ["CASH", "CARD", "UPI", "BANK_TRANSFER", "CHEQUE"] as const;

// Billing a first-time walk-in customer shouldn't require a trip to the
// Customers page first — the cashier can type a name + WhatsApp number
// right here, and the server finds-or-creates the matching Customer row
// (see invoices/new/actions.ts). Mutually exclusive with customerId; the
// client only ever populates one or the other based on which mode the
// customer field is in.
export const newCustomerSchema = z.object({
  name: z.string().trim().min(2, "Name must be at least 2 characters").max(120, "Name must be at most 120 characters"),
  phone: z.string().trim().regex(/^\+?[0-9]{7,15}$/, "Enter a valid phone number (7-15 digits)"),
});

export const createInvoiceSchema = z.object({
  customerId: z.string().uuid().nullable(),
  newCustomer: newCustomerSchema.nullable(),
  isInterState: z.boolean(),
  lines: z.array(invoiceLineSchema).min(1, "Add at least one item"),
  // The client only sends what was collected at checkout — the server
  // still validates amountPaid against its own authoritative grand total
  // (never the client's), since prices/discounts are recomputed there too.
  amountPaid: z.coerce.number().min(0, "Amount paid can't be negative"),
  paymentMethod: z.enum(paymentMethods).nullable(),
});

export type InvoiceLineInput = z.infer<typeof invoiceLineSchema>;
export type CreateInvoiceInput = z.infer<typeof createInvoiceSchema>;

export const recordPaymentSchema = z.object({
  invoiceId: z.string().uuid(),
  amount: z.coerce.number().positive("Amount must be greater than 0"),
  paymentMethod: z.enum(paymentMethods),
  referenceNo: z.preprocess(
    (v) => (typeof v === "string" && v.trim() === "" ? undefined : v),
    z.string().trim().max(100).optional()
  ),
  notes: z.preprocess(
    (v) => (typeof v === "string" && v.trim() === "" ? undefined : v),
    z.string().trim().max(300).optional()
  ),
});

export type RecordPaymentInput = z.infer<typeof recordPaymentSchema>;

export const cancelInvoiceSchema = z.object({
  invoiceId: z.string().uuid(),
  reason: z.string().trim().min(1, "A reason is required").max(300, "Reason must be at most 300 characters"),
});

export type CancelInvoiceInput = z.infer<typeof cancelInvoiceSchema>;
