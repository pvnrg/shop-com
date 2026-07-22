"use server";

import { prisma } from "@/lib/prisma";
import { withTenantScope } from "@/lib/tenant-db";
import { TenantResolutionError } from "@/lib/get-current-tenant";
import { requireSessionForAction, UnauthenticatedError } from "@/lib/auth";
import { logAuditEvent } from "@/lib/audit";
import { createInvoiceSchema, type CreateInvoiceInput } from "@/lib/validations/invoice";
import { computeLine, computeSummary, formatCurrency, getFinancialYear } from "@/lib/invoice-calculations";

export type CreateInvoiceResult =
  | { success: true; invoiceId: string; invoiceNumber: string }
  | { success: false; error: string };

class InsufficientStockError extends Error {
  constructor(public itemName: string) {
    super(`Insufficient stock for ${itemName}`);
  }
}

class CustomerNotFoundError extends Error {}

export async function createInvoice(input: CreateInvoiceInput): Promise<CreateInvoiceResult> {
  const parsed = createInvoiceSchema.safeParse(input);
  if (!parsed.success) {
    return { success: false, error: parsed.error.issues[0]?.message ?? "Invalid invoice data" };
  }
  const { customerId, newCustomer, isInterState: clientIsInterState, lines, amountPaid, paymentMethod } = parsed.data;

  let tenant, user;
  try {
    // Tenant resolved from the actual request Host header, not a
    // client-supplied id — see lib/get-current-tenant.ts. Also requires a
    // signed-in user whose session belongs to that same tenant, since
    // this action's endpoint is reachable directly, not just through the
    // billing page that normally calls it.
    ({ tenant, user } = await requireSessionForAction());
  } catch (err) {
    if (err instanceof TenantResolutionError) {
      return { success: false, error: "Could not identify your shop. Please reload and try again." };
    }
    if (err instanceof UnauthenticatedError) {
      return { success: false, error: "Your session has expired. Please log in again." };
    }
    throw err;
  }

  if (!tenant.stateCode) {
    return {
      success: false,
      error: "Store state is not configured yet — set it in shop settings before billing.",
    };
  }

  // Same SKU added on two separate rows (or a duplicated request) merges
  // into one line so the stock check below runs once per item, not once
  // per row racing itself.
  const mergedLines = new Map<string, { quantity: number; discountRate: number }>();
  for (const line of lines) {
    const existing = mergedLines.get(line.inventoryItemId);
    if (existing) {
      existing.quantity += line.quantity;
    } else {
      mergedLines.set(line.inventoryItemId, { quantity: line.quantity, discountRate: line.discountRate });
    }
  }
  const inventoryItemIds = [...mergedLines.keys()];

  let customer: Awaited<ReturnType<typeof prisma.customer.findFirst>>;
  let inventoryItems: Awaited<ReturnType<typeof prisma.inventoryItem.findMany>>;
  try {
    ({ customer, inventoryItems } = await withTenantScope(tenant.id, async (tx) => {
      const inventoryItemsPromise = tx.inventoryItem.findMany({
        where: { id: { in: inventoryItemIds }, tenantId: tenant.id },
      });

      // Resolved before the item lookup below can run in parallel, since a
      // brand-new customer has to exist before it can be linked to the
      // invoice — findFirst-then-create rather than a single unique upsert
      // because phone isn't a unique column (a shop can have two people who
      // share a phone, e.g. a family account), so "found" here means "the
      // best match on record," not "the only possible match."
      let resolvedCustomer: Awaited<ReturnType<typeof tx.customer.findFirst>> = null;
      if (customerId) {
        resolvedCustomer = await tx.customer.findFirst({ where: { id: customerId, tenantId: tenant.id } });
        if (!resolvedCustomer) throw new CustomerNotFoundError();
      } else if (newCustomer) {
        resolvedCustomer = await tx.customer.findFirst({ where: { tenantId: tenant.id, phone: newCustomer.phone } });
        if (!resolvedCustomer) {
          resolvedCustomer = await tx.customer.create({
            data: { tenantId: tenant.id, name: newCustomer.name, phone: newCustomer.phone },
          });
          await logAuditEvent(
            {
              tenantId: tenant.id,
              actorUserId: user.id,
              action: "CUSTOMER_CREATED",
              description: `${user.firstName} added customer "${resolvedCustomer.name}" while billing`,
              entityType: "Customer",
              entityId: resolvedCustomer.id,
            },
            tx
          );
        }
      }

      return { customer: resolvedCustomer, inventoryItems: await inventoryItemsPromise };
    }));
  } catch (err) {
    if (err instanceof CustomerNotFoundError) {
      return { success: false, error: "Selected customer was not found." };
    }
    throw err;
  }

  if (inventoryItems.length !== inventoryItemIds.length) {
    return { success: false, error: "One or more items are no longer available." };
  }

  // Authoritative intra/inter-state determination: when both the store's
  // and the customer's state codes are on file, that's the real source of
  // truth for CGST+SGST vs IGST — never the client's toggle, which could
  // be tampered with (or just stale). Only fall back to what the cashier
  // chose for walk-in sales or customers with no state on record, where
  // there's genuinely nothing else to derive it from.
  const isInterState = customer?.stateCode ? customer.stateCode !== tenant.stateCode : clientIsInterState;
  const placeOfSupplyState = customer?.stateCode ?? tenant.stateCode;

  const itemsById = new Map(inventoryItems.map((item) => [item.id, item]));

  const computedLines = inventoryItemIds.map((id) => {
    const item = itemsById.get(id)!;
    const line = mergedLines.get(id)!;
    const computed = computeLine(
      {
        quantity: line.quantity,
        unitPrice: Number(item.sellingPrice),
        discountRate: line.discountRate,
        gstRate: Number(item.gstRate),
      },
      isInterState
    );
    return { item, quantity: line.quantity, discountRate: line.discountRate, computed };
  });

  const summary = computeSummary(computedLines.map((l) => l.computed));

  // Checked against the server's own recomputed grand total, not whatever
  // the client sent alongside it — same reason prices/discounts are
  // recomputed above instead of trusted from the request body.
  if (amountPaid > summary.grandTotal) {
    return { success: false, error: `Amount received can't exceed the total (${formatCurrency(summary.grandTotal, tenant.currency)}).` };
  }
  if (amountPaid > 0 && !paymentMethod) {
    return { success: false, error: "Select a payment method." };
  }
  const paymentStatus = amountPaid <= 0 ? "UNPAID" : amountPaid >= summary.grandTotal ? "PAID" : "PARTIAL";
  const balanceDue = summary.grandTotal - amountPaid;

  try {
    const invoice = await prisma.$transaction(async (tx) => {
      await tx.$executeRaw`SELECT set_config('app.tenant_id', ${tenant.id}, true)`;

      // Atomic check-and-decrement per line: the WHERE clause only matches
      // a row that still has enough stock, so a conditional UPDATE (not a
      // separate read-then-write) is what makes this safe against two
      // concurrent checkouts racing for the last few units of the same SKU.
      for (const { item, quantity } of computedLines) {
        if (!item.isStockTracked) continue;
        const result = await tx.inventoryItem.updateMany({
          where: { id: item.id, tenantId: tenant.id, currentStock: { gte: quantity } },
          data: { currentStock: { decrement: quantity } },
        });
        if (result.count === 0) {
          throw new InsufficientStockError(item.itemName);
        }
      }

      const financialYear = getFinancialYear(new Date());
      const counter = await tx.invoiceCounter.upsert({
        where: { tenantId_financialYear: { tenantId: tenant.id, financialYear } },
        create: { tenantId: tenant.id, financialYear, lastNumber: 1 },
        update: { lastNumber: { increment: 1 } },
      });
      const invoiceNumber = `${counter.prefix}/${financialYear}/${String(counter.lastNumber).padStart(6, "0")}`;

      // Only the unpaid portion becomes debt on the customer's account —
      // a fully-paid invoice shouldn't move their balance at all.
      if (customer && balanceDue > 0) {
        await tx.customer.update({
          where: { id: customer.id },
          data: { outstandingBalance: { increment: balanceDue } },
        });
      }

      return tx.invoice.create({
        data: {
          tenantId: tenant.id,
          customerId: customer?.id ?? null,
          createdById: user.id,
          invoiceNumber,
          invoiceSeq: counter.lastNumber,
          placeOfSupplyState,
          taxType: isInterState ? "INTER_STATE" : "INTRA_STATE",
          subtotal: summary.grossTotal,
          discountAmount: summary.totalDiscount,
          taxableAmount: summary.totalTaxable,
          cgstAmount: summary.totalCgst,
          sgstAmount: summary.totalSgst,
          igstAmount: summary.totalIgst,
          roundOff: summary.roundOff,
          totalAmount: summary.grandTotal,
          amountPaid,
          balanceDue,
          paymentStatus,
          status: "ISSUED",
          items: {
            create: computedLines.map(({ item, quantity, discountRate, computed }) => ({
              tenantId: tenant.id,
              inventoryItemId: item.id,
              itemName: item.itemName,
              hsnSacCode: item.hsnSacCode,
              unit: item.unit,
              quantity,
              unitPrice: item.sellingPrice,
              discountRate,
              discountAmount: computed.discountAmount,
              taxableAmount: computed.taxableAmount,
              gstRate: item.gstRate,
              cgstRate: isInterState ? 0 : Number(item.gstRate) / 2,
              sgstRate: isInterState ? 0 : Number(item.gstRate) / 2,
              igstRate: isInterState ? Number(item.gstRate) : 0,
              cgstAmount: computed.cgstAmount,
              sgstAmount: computed.sgstAmount,
              igstAmount: computed.igstAmount,
              lineTotal: computed.lineTotal,
            })),
          },
          payments:
            amountPaid > 0
              ? { create: [{ tenantId: tenant.id, amount: amountPaid, paymentMethod: paymentMethod! }] }
              : undefined,
        },
        select: { id: true, invoiceNumber: true },
      });
    });

    await logAuditEvent({
      tenantId: tenant.id,
      actorUserId: user.id,
      action: "INVOICE_CREATED",
      description: `${user.firstName} created invoice ${invoice.invoiceNumber} — ${formatCurrency(summary.grandTotal, tenant.currency)}`,
      entityType: "Invoice",
      entityId: invoice.id,
    });

    return { success: true, invoiceId: invoice.id, invoiceNumber: invoice.invoiceNumber };
  } catch (err) {
    if (err instanceof InsufficientStockError) {
      return { success: false, error: `Not enough stock for "${err.itemName}".` };
    }
    console.error("Invoice creation failed:", err);
    return { success: false, error: "Something went wrong saving the invoice. Please try again." };
  }
}
