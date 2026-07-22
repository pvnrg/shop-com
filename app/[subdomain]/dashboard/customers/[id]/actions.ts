"use server";

import { withTenantScope } from "@/lib/tenant-db";
import { TenantResolutionError } from "@/lib/get-current-tenant";
import { requireSessionForAction, UnauthenticatedError } from "@/lib/auth";

export type CustomerStatementInvoice = {
  id: string;
  invoiceNumber: string;
  invoiceDate: string;
  totalAmount: number;
  balanceDue: number;
  status: string;
  paymentStatus: string;
};

export type LedgerEntry = {
  id: string;
  date: string;
  type: "INVOICE" | "PAYMENT";
  description: string;
  amount: number;
};

export type CustomerStatement = {
  id: string;
  name: string;
  phone: string | null;
  email: string | null;
  gstin: string | null;
  outstandingBalance: number;
  invoices: CustomerStatementInvoice[];
  ledger: LedgerEntry[];
};

export type FetchCustomerStatementResult =
  | { success: true; statement: CustomerStatement }
  | { success: false; error: string };

// A running-balance ledger would need to account for cancelled invoices
// forgiving only their *unpaid* portion (see [id]/actions.ts cancelInvoice
// in invoices/), which this doesn't attempt — this is a chronological
// activity feed (what happened, when), not a double-entry balance sheet.
// The one number that IS authoritative is outstandingBalance itself,
// maintained directly by invoice creation/payment/cancellation.
export async function getCustomerStatement(id: string): Promise<FetchCustomerStatementResult> {
  try {
    const { tenant } = await requireSessionForAction();

    const customer = await withTenantScope(tenant.id, (tx) =>
      tx.customer.findFirst({
        where: { id, tenantId: tenant.id },
        include: {
          invoices: {
            orderBy: { invoiceDate: "desc" },
            include: { payments: true },
          },
        },
      })
    );
    if (!customer) {
      return { success: false, error: "Customer not found." };
    }

    const ledger: LedgerEntry[] = [];
    for (const invoice of customer.invoices) {
      ledger.push({
        id: `invoice-${invoice.id}`,
        date: invoice.invoiceDate.toISOString(),
        type: "INVOICE",
        description: `Invoice ${invoice.invoiceNumber}${invoice.status === "CANCELLED" ? " (cancelled)" : ""}`,
        amount: Number(invoice.totalAmount),
      });
      for (const payment of invoice.payments) {
        ledger.push({
          id: `payment-${payment.id}`,
          date: payment.paidAt.toISOString(),
          type: "PAYMENT",
          description: `Payment on ${invoice.invoiceNumber} via ${payment.paymentMethod}`,
          amount: Number(payment.amount),
        });
      }
    }
    ledger.sort((a, b) => (a.date < b.date ? 1 : -1));

    return {
      success: true,
      statement: {
        id: customer.id,
        name: customer.name,
        phone: customer.phone,
        email: customer.email,
        gstin: customer.gstin,
        outstandingBalance: Number(customer.outstandingBalance),
        invoices: customer.invoices.map((invoice) => ({
          id: invoice.id,
          invoiceNumber: invoice.invoiceNumber,
          invoiceDate: invoice.invoiceDate.toISOString(),
          totalAmount: Number(invoice.totalAmount),
          balanceDue: Number(invoice.balanceDue),
          status: invoice.status,
          paymentStatus: invoice.paymentStatus,
        })),
        ledger,
      },
    };
  } catch (err) {
    if (err instanceof TenantResolutionError) {
      return { success: false, error: "Could not identify your shop. Please reload and try again." };
    }
    if (err instanceof UnauthenticatedError) {
      return { success: false, error: "Your session has expired. Please log in again." };
    }
    console.error("Failed to load customer statement:", err);
    return { success: false, error: "Something went wrong loading this customer. Please try again." };
  }
}
