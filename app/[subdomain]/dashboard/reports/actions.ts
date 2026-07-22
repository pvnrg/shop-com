"use server";

import { withTenantScope } from "@/lib/tenant-db";
import { TenantResolutionError } from "@/lib/get-current-tenant";
import { requireManagerSessionForAction, UnauthenticatedError } from "@/lib/auth";
import { reportRangeSchema, type ReportRangeInput } from "@/lib/validations/report";

export type ReportInvoiceRow = {
  id: string;
  invoiceNumber: string;
  invoiceDate: string;
  customerName: string | null;
  taxableAmount: number;
  cgstAmount: number;
  sgstAmount: number;
  igstAmount: number;
  totalAmount: number;
  amountPaid: number;
  paymentStatus: string;
};

export type SalesReport = {
  from: string;
  to: string;
  invoiceCount: number;
  taxableTotal: number;
  cgstTotal: number;
  sgstTotal: number;
  igstTotal: number;
  discountTotal: number;
  grandTotal: number;
  collectedTotal: number;
  outstandingTotal: number;
  invoices: ReportInvoiceRow[];
};

export type FetchReportResult = { success: true; report: SalesReport } | { success: false; error: string };

// Cancelled invoices are excluded entirely — they were never a completed
// sale, so counting their tax/value here would overstate what was
// actually supplied. This is a reference summary for reconciliation, not
// a government e-filing format (GSTR-1 etc. have their own precise B2B/
// B2C/HSN-wise structure this doesn't attempt to replicate).
export async function getSalesReport(input: ReportRangeInput): Promise<FetchReportResult> {
  const parsed = reportRangeSchema.safeParse(input);
  if (!parsed.success) {
    return { success: false, error: parsed.error.issues[0]?.message ?? "Invalid date range" };
  }
  const { from, to } = parsed.data;

  try {
    const { tenant } = await requireManagerSessionForAction();

    const fromDate = new Date(`${from}T00:00:00`);
    const toDate = new Date(`${to}T23:59:59.999`);

    const invoices = await withTenantScope(tenant.id, (tx) =>
      tx.invoice.findMany({
        where: {
          tenantId: tenant.id,
          status: { not: "CANCELLED" },
          invoiceDate: { gte: fromDate, lte: toDate },
        },
        orderBy: { invoiceDate: "asc" },
        include: { customer: { select: { name: true } } },
      })
    );

    const summary = invoices.reduce(
      (acc, invoice) => {
        acc.taxableTotal += Number(invoice.taxableAmount);
        acc.cgstTotal += Number(invoice.cgstAmount);
        acc.sgstTotal += Number(invoice.sgstAmount);
        acc.igstTotal += Number(invoice.igstAmount);
        acc.discountTotal += Number(invoice.discountAmount);
        acc.grandTotal += Number(invoice.totalAmount);
        acc.collectedTotal += Number(invoice.amountPaid);
        acc.outstandingTotal += Number(invoice.balanceDue);
        return acc;
      },
      { taxableTotal: 0, cgstTotal: 0, sgstTotal: 0, igstTotal: 0, discountTotal: 0, grandTotal: 0, collectedTotal: 0, outstandingTotal: 0 }
    );

    return {
      success: true,
      report: {
        from,
        to,
        invoiceCount: invoices.length,
        ...summary,
        invoices: invoices.map((invoice) => ({
          id: invoice.id,
          invoiceNumber: invoice.invoiceNumber,
          invoiceDate: invoice.invoiceDate.toISOString(),
          customerName: invoice.customer?.name ?? null,
          taxableAmount: Number(invoice.taxableAmount),
          cgstAmount: Number(invoice.cgstAmount),
          sgstAmount: Number(invoice.sgstAmount),
          igstAmount: Number(invoice.igstAmount),
          totalAmount: Number(invoice.totalAmount),
          amountPaid: Number(invoice.amountPaid),
          paymentStatus: invoice.paymentStatus,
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
    console.error("Failed to load sales report:", err);
    return { success: false, error: "Something went wrong loading the report. Please try again." };
  }
}
