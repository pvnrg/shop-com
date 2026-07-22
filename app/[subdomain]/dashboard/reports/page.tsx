import { requireManagerSession } from "@/lib/auth";
import { ReportsDashboard } from "./ReportsDashboard";
import { getSalesReport } from "./actions";

function toDateInputValue(date: Date): string {
  return date.toISOString().slice(0, 10);
}

// clothing.shop.com/dashboard/reports — a date-range sales & tax summary
// for reconciling with an accountant, with CSV export. Defaults to the
// current calendar month. Manager+ only (see lib/auth.ts
// requireManagerSession()) — a CASHIER has no reason to see shop-wide tax
// and sales totals, and getSalesReport() itself now enforces the same check.
export default async function ReportsPage() {
  await requireManagerSession();

  const now = new Date();
  const from = toDateInputValue(new Date(now.getFullYear(), now.getMonth(), 1));
  const to = toDateInputValue(now);

  const result = await getSalesReport({ from, to });

  return (
    <div className="flex flex-col gap-6 p-6">
      <div>
        <h1 className="text-2xl font-semibold tracking-tight">Reports</h1>
        <p className="text-sm text-muted-foreground">
          Sales and tax summary for a date range — a reference for reconciliation, not a GST e-filing document.
        </p>
      </div>

      {result.success ? (
        <ReportsDashboard initialReport={result.report} />
      ) : (
        <p className="text-sm text-destructive">{result.error}</p>
      )}
    </div>
  );
}
