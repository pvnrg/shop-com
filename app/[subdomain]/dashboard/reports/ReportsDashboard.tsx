"use client";

import Link from "next/link";
import { useState, useTransition } from "react";
import { DownloadIcon } from "lucide-react";
import { toast } from "sonner";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardAction, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { formatCurrency } from "@/lib/invoice-calculations";
import { useCurrency } from "@/lib/currency-context";
import { downloadCsv } from "@/lib/csv";
import { getSalesReport, type SalesReport } from "./actions";

const PAYMENT_VARIANT: Record<string, "default" | "secondary" | "destructive"> = {
  PAID: "default",
  PARTIAL: "secondary",
  UNPAID: "destructive",
};

export function ReportsDashboard({ initialReport }: { initialReport: SalesReport }) {
  const currency = useCurrency();
  const [report, setReport] = useState(initialReport);
  const [from, setFrom] = useState(initialReport.from);
  const [to, setTo] = useState(initialReport.to);
  const [isLoading, startLoading] = useTransition();

  function handleRun() {
    startLoading(async () => {
      const result = await getSalesReport({ from, to });
      if (!result.success) {
        toast.error(result.error);
        return;
      }
      setReport(result.report);
    });
  }

  function handleExport() {
    downloadCsv(
      `sales_report_${report.from}_to_${report.to}.csv`,
      ["Invoice", "Date", "Customer", "Taxable", "CGST", "SGST", "IGST", "Total", "Received", "Payment status"],
      report.invoices.map((invoice) => [
        invoice.invoiceNumber,
        new Date(invoice.invoiceDate).toLocaleDateString("en-IN"),
        invoice.customerName ?? "Walk-in customer",
        invoice.taxableAmount,
        invoice.cgstAmount,
        invoice.sgstAmount,
        invoice.igstAmount,
        invoice.totalAmount,
        invoice.amountPaid,
        invoice.paymentStatus,
      ])
    );
  }

  return (
    <div className="flex flex-col gap-6">
      <Card>
        <CardContent className="flex flex-wrap items-end gap-3">
          <div className="flex flex-col gap-1.5">
            <Label htmlFor="report-from">From</Label>
            <Input id="report-from" type="date" value={from} onChange={(e) => setFrom(e.target.value)} className="w-40" />
          </div>
          <div className="flex flex-col gap-1.5">
            <Label htmlFor="report-to">To</Label>
            <Input id="report-to" type="date" value={to} onChange={(e) => setTo(e.target.value)} className="w-40" />
          </div>
          <Button type="button" onClick={handleRun} disabled={isLoading}>
            {isLoading ? "Loading…" : "Run report"}
          </Button>
        </CardContent>
      </Card>

      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <StatCard label="Invoices" value={String(report.invoiceCount)} />
        <StatCard label="Taxable value" value={formatCurrency(report.taxableTotal, currency)} />
        <StatCard label="Tax collected" value={formatCurrency(report.cgstTotal + report.sgstTotal + report.igstTotal, currency)} />
        <StatCard label="Grand total" value={formatCurrency(report.grandTotal, currency)} />
        <StatCard label="Amount received" value={formatCurrency(report.collectedTotal, currency)} />
        <StatCard label="Outstanding" value={formatCurrency(report.outstandingTotal, currency)} emphasize={report.outstandingTotal > 0} />
        <StatCard label="CGST + SGST" value={formatCurrency(report.cgstTotal + report.sgstTotal, currency)} />
        <StatCard label="IGST" value={formatCurrency(report.igstTotal, currency)} />
      </div>

      <Card>
        <CardHeader>
          <CardTitle>Invoices in range</CardTitle>
          <CardDescription>
            {report.from} to {report.to} · cancelled invoices excluded
          </CardDescription>
          <CardAction>
            <Button type="button" variant="outline" onClick={handleExport}>
              <DownloadIcon className="size-4" />
              Export CSV
            </Button>
          </CardAction>
        </CardHeader>
        <CardContent className="overflow-x-auto">
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Invoice</TableHead>
                <TableHead>Date</TableHead>
                <TableHead>Customer</TableHead>
                <TableHead className="text-right">Taxable</TableHead>
                <TableHead className="text-right">Tax</TableHead>
                <TableHead className="text-right">Total</TableHead>
                <TableHead>Payment</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {report.invoices.length === 0 ? (
                <TableRow>
                  <TableCell colSpan={7} className="h-24 text-center text-muted-foreground">
                    No invoices in this range.
                  </TableCell>
                </TableRow>
              ) : (
                report.invoices.map((invoice) => (
                  <TableRow key={invoice.id}>
                    <TableCell className="font-medium">
                      <Link href={`/invoices/${invoice.id}`} className="hover:underline">
                        {invoice.invoiceNumber}
                      </Link>
                    </TableCell>
                    <TableCell className="text-muted-foreground">
                      {new Date(invoice.invoiceDate).toLocaleDateString("en-IN")}
                    </TableCell>
                    <TableCell>{invoice.customerName ?? "Walk-in customer"}</TableCell>
                    <TableCell className="text-right">{formatCurrency(invoice.taxableAmount, currency)}</TableCell>
                    <TableCell className="text-right">
                      {formatCurrency(invoice.cgstAmount + invoice.sgstAmount + invoice.igstAmount, currency)}
                    </TableCell>
                    <TableCell className="text-right font-medium">{formatCurrency(invoice.totalAmount, currency)}</TableCell>
                    <TableCell>
                      <Badge variant={PAYMENT_VARIANT[invoice.paymentStatus] ?? "secondary"}>
                        {invoice.paymentStatus}
                      </Badge>
                    </TableCell>
                  </TableRow>
                ))
              )}
            </TableBody>
          </Table>
        </CardContent>
      </Card>
    </div>
  );
}

function StatCard({ label, value, emphasize }: { label: string; value: string; emphasize?: boolean }) {
  return (
    <Card>
      <CardContent>
        <p className="text-xs text-muted-foreground">{label}</p>
        <p className={`text-xl font-semibold ${emphasize ? "text-destructive" : ""}`}>{value}</p>
      </CardContent>
    </Card>
  );
}
