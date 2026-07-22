"use server";

import { prisma } from "@/lib/prisma";
import { withTenantScope } from "@/lib/tenant-db";
import { TenantResolutionError } from "@/lib/get-current-tenant";
import { requireSessionForAction, requireManagerSessionForAction, UnauthenticatedError } from "@/lib/auth";
import { logAuditEvent } from "@/lib/audit";
import { formatCurrency } from "@/lib/invoice-calculations";
import { getTenantUrl } from "@/lib/tenant-url";
import { sendInvoiceLinkSms } from "@/lib/sms";
import {
  recordPaymentSchema,
  cancelInvoiceSchema,
  type RecordPaymentInput,
  type CancelInvoiceInput,
} from "@/lib/validations/invoice";

export type InvoiceDetail = {
  id: string;
  invoiceNumber: string;
  invoiceDate: string;
  status: string;
  paymentStatus: string;
  customerName: string | null;
  customerPhone: string | null;
  totalAmount: number;
  amountPaid: number;
  balanceDue: number;
  publicToken: string;
  items: { id: string; itemName: string; quantity: number; unitPrice: number; lineTotal: number }[];
  payments: { id: string; amount: number; paymentMethod: string; paidAt: string; referenceNo: string | null }[];
};

class NotFoundError extends Error {}
class InvalidStateError extends Error {
  constructor(message: string) {
    super(message);
  }
}

export type FetchInvoiceResult = { success: true; invoice: InvoiceDetail } | { success: false; error: string };

export async function getInvoiceDetail(id: string): Promise<FetchInvoiceResult> {
  try {
    const { tenant } = await requireSessionForAction();
    const invoice = await withTenantScope(tenant.id, (tx) =>
      tx.invoice.findFirst({
        where: { id, tenantId: tenant.id },
        include: {
          customer: { select: { name: true, phone: true } },
          items: { select: { id: true, itemName: true, quantity: true, unitPrice: true, lineTotal: true } },
          payments: { orderBy: { paidAt: "desc" } },
        },
      })
    );
    if (!invoice) {
      return { success: false, error: "Invoice not found." };
    }

    return {
      success: true,
      invoice: {
        id: invoice.id,
        invoiceNumber: invoice.invoiceNumber,
        invoiceDate: invoice.invoiceDate.toISOString(),
        status: invoice.status,
        paymentStatus: invoice.paymentStatus,
        customerName: invoice.customer?.name ?? null,
        customerPhone: invoice.customer?.phone ?? null,
        totalAmount: Number(invoice.totalAmount),
        amountPaid: Number(invoice.amountPaid),
        balanceDue: Number(invoice.balanceDue),
        publicToken: invoice.publicToken,
        items: invoice.items.map((item) => ({
          id: item.id,
          itemName: item.itemName,
          quantity: Number(item.quantity),
          unitPrice: Number(item.unitPrice),
          lineTotal: Number(item.lineTotal),
        })),
        payments: invoice.payments.map((p) => ({
          id: p.id,
          amount: Number(p.amount),
          paymentMethod: p.paymentMethod,
          paidAt: p.paidAt.toISOString(),
          referenceNo: p.referenceNo,
        })),
      },
    };
  } catch (err) {
    if (err instanceof TenantResolutionError) {
      return { success: false, error: "Could not identify your shop. Please reload and try again." };
    }
    if (err instanceof UnauthenticatedError) {
      return { success: false, error: "Your session has expired. Please log in again." };
    }
    console.error("Failed to load invoice:", err);
    return { success: false, error: "Something went wrong loading the invoice. Please try again." };
  }
}

export type RecordPaymentResult = { success: true; invoice: InvoiceDetail } | { success: false; error: string };

export async function recordPayment(input: RecordPaymentInput): Promise<RecordPaymentResult> {
  const parsed = recordPaymentSchema.safeParse(input);
  if (!parsed.success) {
    return { success: false, error: parsed.error.issues[0]?.message ?? "Invalid payment data" };
  }
  const { invoiceId, amount, paymentMethod, referenceNo, notes } = parsed.data;

  try {
    const { tenant, user } = await requireSessionForAction();

    await prisma.$transaction(async (tx) => {
      await tx.$executeRaw`SELECT set_config('app.tenant_id', ${tenant.id}, true)`;

      const invoice = await tx.invoice.findFirst({ where: { id: invoiceId, tenantId: tenant.id } });
      if (!invoice) throw new NotFoundError();
      if (invoice.status === "CANCELLED") {
        throw new InvalidStateError("This invoice was cancelled — no payment can be recorded against it.");
      }
      const currentBalance = Number(invoice.balanceDue);
      if (amount > currentBalance) {
        throw new InvalidStateError(`That's more than the balance due (${formatCurrency(currentBalance, tenant.currency)}).`);
      }

      const newAmountPaid = Number(invoice.amountPaid) + amount;
      const newBalanceDue = currentBalance - amount;
      const paymentStatus = newBalanceDue <= 0 ? "PAID" : "PARTIAL";

      await tx.invoicePayment.create({
        data: { tenantId: tenant.id, invoiceId: invoice.id, amount, paymentMethod, referenceNo, notes },
      });
      await tx.invoice.update({
        where: { id: invoice.id },
        data: { amountPaid: newAmountPaid, balanceDue: newBalanceDue, paymentStatus },
      });
      if (invoice.customerId) {
        await tx.customer.update({
          where: { id: invoice.customerId },
          data: { outstandingBalance: { decrement: amount } },
        });
      }

      await logAuditEvent(
        {
          tenantId: tenant.id,
          actorUserId: user.id,
          action: "PAYMENT_RECORDED",
          description: `${user.firstName} recorded a ${formatCurrency(amount, tenant.currency)} ${paymentMethod} payment on invoice ${invoice.invoiceNumber}`,
          entityType: "Invoice",
          entityId: invoice.id,
        },
        tx
      );
    });

    const result = await getInvoiceDetail(invoiceId);
    if (!result.success) return result;
    return { success: true, invoice: result.invoice };
  } catch (err) {
    if (err instanceof TenantResolutionError) {
      return { success: false, error: "Could not identify your shop. Please reload and try again." };
    }
    if (err instanceof UnauthenticatedError) {
      return { success: false, error: "Your session has expired. Please log in again." };
    }
    if (err instanceof NotFoundError) {
      return { success: false, error: "Invoice not found." };
    }
    if (err instanceof InvalidStateError) {
      return { success: false, error: err.message };
    }
    console.error("Failed to record payment:", err);
    return { success: false, error: "Something went wrong recording the payment. Please try again." };
  }
}

export type CancelInvoiceResult = { success: true; invoice: InvoiceDetail } | { success: false; error: string };

// Voids the invoice: restores every line's stock, forgives whatever
// balance was still outstanding on the customer's account, and marks the
// invoice CANCELLED. amountPaid is left as a historical record — this app
// has no refund flow, so money already collected isn't automatically
// reversed; the shopkeeper handles that outside the system if it applies.
// Manager+ only (see lib/auth.ts requireManagerSessionForAction()) — a
// CASHIER can take a sale but shouldn't be able to unilaterally void one.
export async function cancelInvoice(input: CancelInvoiceInput): Promise<CancelInvoiceResult> {
  const parsed = cancelInvoiceSchema.safeParse(input);
  if (!parsed.success) {
    return { success: false, error: parsed.error.issues[0]?.message ?? "A reason is required" };
  }
  const { invoiceId, reason } = parsed.data;

  try {
    const { tenant, user } = await requireManagerSessionForAction();

    await prisma.$transaction(async (tx) => {
      await tx.$executeRaw`SELECT set_config('app.tenant_id', ${tenant.id}, true)`;

      const invoice = await tx.invoice.findFirst({
        where: { id: invoiceId, tenantId: tenant.id },
        include: { items: true },
      });
      if (!invoice) throw new NotFoundError();
      if (invoice.status === "CANCELLED") {
        throw new InvalidStateError("This invoice is already cancelled.");
      }

      for (const item of invoice.items) {
        if (!item.inventoryItemId) continue;
        await tx.inventoryItem.updateMany({
          where: { id: item.inventoryItemId, tenantId: tenant.id },
          data: { currentStock: { increment: item.quantity } },
        });
      }

      const outstanding = Number(invoice.balanceDue);
      if (invoice.customerId && outstanding > 0) {
        await tx.customer.update({
          where: { id: invoice.customerId },
          data: { outstandingBalance: { decrement: outstanding } },
        });
      }

      await tx.invoice.update({
        where: { id: invoice.id },
        data: { status: "CANCELLED", balanceDue: 0, notes: invoice.notes ? `${invoice.notes}\nCancelled: ${reason}` : `Cancelled: ${reason}` },
      });

      await logAuditEvent(
        {
          tenantId: tenant.id,
          actorUserId: user.id,
          action: "INVOICE_CANCELLED",
          description: `${user.firstName} cancelled invoice ${invoice.invoiceNumber} (${reason})`,
          entityType: "Invoice",
          entityId: invoice.id,
        },
        tx
      );
    });

    const result = await getInvoiceDetail(invoiceId);
    if (!result.success) return result;
    return { success: true, invoice: result.invoice };
  } catch (err) {
    if (err instanceof TenantResolutionError) {
      return { success: false, error: "Could not identify your shop. Please reload and try again." };
    }
    if (err instanceof UnauthenticatedError) {
      return { success: false, error: "Your session has expired. Please log in again." };
    }
    if (err instanceof NotFoundError) {
      return { success: false, error: "Invoice not found." };
    }
    if (err instanceof InvalidStateError) {
      return { success: false, error: err.message };
    }
    console.error("Failed to cancel invoice:", err);
    return { success: false, error: "Something went wrong cancelling the invoice. Please try again." };
  }
}

export type SendInvoiceLinkResult = { success: true } | { success: false; error: string };

// Texts the customer on file the public /i/[publicToken] link (see
// app/[subdomain]/i/[token]/page.tsx) via lib/sms.ts. Any signed-in role
// can do this — same tier as recording a payment, not a manager-gated
// action, since it's just re-sharing something already visible to whoever
// is looking at this invoice.
export async function sendInvoiceLink(invoiceId: string): Promise<SendInvoiceLinkResult> {
  try {
    const { tenant, user } = await requireSessionForAction();

    const invoice = await withTenantScope(tenant.id, (tx) =>
      tx.invoice.findFirst({
        where: { id: invoiceId, tenantId: tenant.id },
        include: { customer: { select: { name: true, phone: true } } },
      })
    );
    if (!invoice) return { success: false, error: "Invoice not found." };
    if (!invoice.customer?.phone) {
      return { success: false, error: "This invoice has no customer phone number on file." };
    }

    const link = getTenantUrl(tenant.subdomain, `/i/${invoice.publicToken}`);
    const result = await sendInvoiceLinkSms({
      phone: invoice.customer.phone,
      invoiceNumber: invoice.invoiceNumber,
      amount: formatCurrency(Number(invoice.totalAmount), tenant.currency),
      link,
    });
    if (!result.success) return { success: false, error: result.error };

    await logAuditEvent({
      tenantId: tenant.id,
      actorUserId: user.id,
      action: "INVOICE_LINK_SENT",
      description: `${user.firstName} sent the invoice link for ${invoice.invoiceNumber} to ${invoice.customer.name} via SMS`,
      entityType: "Invoice",
      entityId: invoice.id,
    });

    return { success: true };
  } catch (err) {
    if (err instanceof TenantResolutionError) {
      return { success: false, error: "Could not identify your shop. Please reload and try again." };
    }
    if (err instanceof UnauthenticatedError) {
      return { success: false, error: "Your session has expired. Please log in again." };
    }
    console.error("Failed to send invoice link:", err);
    return { success: false, error: "Something went wrong sending the invoice link. Please try again." };
  }
}
