"use server";

import { Prisma } from "@prisma/client";
import { withTenantScope } from "@/lib/tenant-db";
import { TenantResolutionError } from "@/lib/get-current-tenant";
import { requireSessionForAction, UnauthenticatedError } from "@/lib/auth";

export type InvoiceListRow = {
  id: string;
  invoiceNumber: string;
  invoiceDate: string;
  customerName: string | null;
  customerPhone: string | null;
  totalAmount: number;
  balanceDue: number;
  paymentStatus: string;
  status: string;
};

// A bounded recent set, not the whole ledger — this is a lookup tool for
// "find that one bill," not a paginated export. Once a query narrows
// things down (by number or phone) the same limit applies to the matches
// instead, which is plenty for a single shop's day-to-day volume.
const MAX_RESULTS = 50;

function serializeInvoice(invoice: {
  id: string;
  invoiceNumber: string;
  invoiceDate: Date;
  totalAmount: Prisma.Decimal;
  balanceDue: Prisma.Decimal;
  paymentStatus: string;
  status: string;
  customer: { name: string; phone: string | null } | null;
}): InvoiceListRow {
  return {
    id: invoice.id,
    invoiceNumber: invoice.invoiceNumber,
    invoiceDate: invoice.invoiceDate.toISOString(),
    customerName: invoice.customer?.name ?? null,
    customerPhone: invoice.customer?.phone ?? null,
    totalAmount: Number(invoice.totalAmount),
    balanceDue: Number(invoice.balanceDue),
    paymentStatus: invoice.paymentStatus,
    status: invoice.status,
  };
}

export type SearchInvoicesResult =
  | { success: true; invoices: InvoiceListRow[] }
  | { success: false; error: string };

// Same tenant-scoping guarantee as every other dashboard action — see
// inventory/actions.ts for the fuller version of this comment.
export async function searchInvoices(query: string): Promise<SearchInvoicesResult> {
  const trimmed = query.trim().slice(0, 100);

  try {
    const { tenant } = await requireSessionForAction();

    const invoices = await withTenantScope(tenant.id, (tx) =>
      tx.invoice.findMany({
        where: {
          tenantId: tenant.id,
          deletedAt: null,
          ...(trimmed
            ? {
                OR: [
                  { invoiceNumber: { contains: trimmed, mode: "insensitive" } },
                  { customer: { phone: { contains: trimmed } } },
                ],
              }
            : {}),
        },
        orderBy: { invoiceDate: "desc" },
        take: MAX_RESULTS,
        include: { customer: { select: { name: true, phone: true } } },
      })
    );

    return { success: true, invoices: invoices.map(serializeInvoice) };
  } catch (err) {
    if (err instanceof TenantResolutionError) {
      return { success: false, error: "Could not identify your shop. Please reload and try again." };
    }
    if (err instanceof UnauthenticatedError) {
      return { success: false, error: "Your session has expired. Please log in again." };
    }
    console.error("Failed to search invoices:", err);
    return { success: false, error: "Something went wrong searching invoices. Please try again." };
  }
}
