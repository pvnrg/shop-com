"use client";

import Link from "next/link";
import { DownloadIcon } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { formatCurrency } from "@/lib/invoice-calculations";
import { useCurrency } from "@/lib/currency-context";
import { downloadCsv } from "@/lib/csv";
import type { CustomerStatement } from "./actions";

const STATUS_VARIANT: Record<string, "default" | "secondary" | "destructive"> = {
  ISSUED: "default",
  DRAFT: "secondary",
  CANCELLED: "destructive",
};

const PAYMENT_VARIANT: Record<string, "default" | "secondary" | "destructive"> = {
  PAID: "default",
  PARTIAL: "secondary",
  UNPAID: "destructive",
};

export function CustomerStatementView({ statement }: { statement: CustomerStatement }) {
  const currency = useCurrency();

  function handleExport() {
    downloadCsv(
      `${statement.name.replace(/\s+/g, "_")}_statement.csv`,
      ["Date", "Type", "Description", "Amount"],
      statement.ledger.map((entry) => [
        new Date(entry.date).toLocaleDateString("en-IN"),
        entry.type,
        entry.description,
        entry.amount,
      ])
    );
  }

  return (
    <div className="flex flex-col gap-6 p-6">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight">{statement.name}</h1>
          <p className="text-sm text-muted-foreground">
            {[statement.phone, statement.email, statement.gstin ? `GSTIN ${statement.gstin}` : null]
              .filter(Boolean)
              .join(" · ") || "No contact details on file"}
          </p>
        </div>
        <Button type="button" variant="outline" onClick={handleExport}>
          <DownloadIcon className="size-4" />
          Export CSV
        </Button>
      </div>

      <Card>
        <CardContent>
          <p className="text-xs text-muted-foreground">Outstanding balance</p>
          <p className={`text-2xl font-semibold ${statement.outstandingBalance > 0 ? "text-destructive" : ""}`}>
            {formatCurrency(statement.outstandingBalance, currency)}
          </p>
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>Invoices</CardTitle>
          <CardDescription>{statement.invoices.length} billed to this customer</CardDescription>
        </CardHeader>
        <CardContent className="overflow-x-auto">
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Invoice</TableHead>
                <TableHead>Date</TableHead>
                <TableHead className="text-right">Amount</TableHead>
                <TableHead className="text-right">Balance due</TableHead>
                <TableHead>Payment</TableHead>
                <TableHead>Status</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {statement.invoices.length === 0 ? (
                <TableRow>
                  <TableCell colSpan={6} className="h-24 text-center text-muted-foreground">
                    No invoices yet.
                  </TableCell>
                </TableRow>
              ) : (
                statement.invoices.map((invoice) => (
                  <TableRow key={invoice.id}>
                    <TableCell className="font-medium">
                      <Link href={`/invoices/${invoice.id}`} className="hover:underline">
                        {invoice.invoiceNumber}
                      </Link>
                    </TableCell>
                    <TableCell className="text-muted-foreground">
                      {new Date(invoice.invoiceDate).toLocaleDateString("en-IN")}
                    </TableCell>
                    <TableCell className="text-right">{formatCurrency(invoice.totalAmount, currency)}</TableCell>
                    <TableCell className="text-right">
                      <span className={invoice.balanceDue > 0 ? "font-medium text-destructive" : "text-muted-foreground"}>
                        {formatCurrency(invoice.balanceDue, currency)}
                      </span>
                    </TableCell>
                    <TableCell>
                      <Badge variant={PAYMENT_VARIANT[invoice.paymentStatus] ?? "secondary"}>
                        {invoice.paymentStatus}
                      </Badge>
                    </TableCell>
                    <TableCell>
                      <Badge variant={STATUS_VARIANT[invoice.status] ?? "secondary"}>{invoice.status}</Badge>
                    </TableCell>
                  </TableRow>
                ))
              )}
            </TableBody>
          </Table>
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>Activity</CardTitle>
          <CardDescription>Invoices and payments, most recent first.</CardDescription>
        </CardHeader>
        <CardContent className="overflow-x-auto">
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Date</TableHead>
                <TableHead>Description</TableHead>
                <TableHead className="text-right">Amount</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {statement.ledger.length === 0 ? (
                <TableRow>
                  <TableCell colSpan={3} className="h-24 text-center text-muted-foreground">
                    No activity yet.
                  </TableCell>
                </TableRow>
              ) : (
                statement.ledger.map((entry) => (
                  <TableRow key={entry.id}>
                    <TableCell className="whitespace-nowrap text-muted-foreground">
                      {new Date(entry.date).toLocaleString("en-IN")}
                    </TableCell>
                    <TableCell>{entry.description}</TableCell>
                    <TableCell
                      className={`text-right ${entry.type === "PAYMENT" ? "text-muted-foreground" : "font-medium"}`}
                    >
                      {entry.type === "PAYMENT" ? "− " : ""}
                      {formatCurrency(entry.amount, currency)}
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
