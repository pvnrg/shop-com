"use client";

import Link from "next/link";
import { useEffect, useRef, useState, useTransition } from "react";
import { SearchIcon } from "lucide-react";
import { toast } from "sonner";
import { Badge } from "@/components/ui/badge";
import { Card, CardAction, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { InputGroup, InputGroupAddon, InputGroupInput } from "@/components/ui/input-group";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { formatCurrency } from "@/lib/invoice-calculations";
import { useCurrency } from "@/lib/currency-context";
import { searchInvoices, type InvoiceListRow } from "./actions";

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

const SEARCH_DEBOUNCE_MS = 300;

export function InvoicesDashboard({ initialInvoices }: { initialInvoices: InvoiceListRow[] }) {
  const currency = useCurrency();
  const [invoices, setInvoices] = useState(initialInvoices);
  const [search, setSearch] = useState("");
  const [isSearching, startSearching] = useTransition();
  const debounceRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    if (debounceRef.current) clearTimeout(debounceRef.current);

    debounceRef.current = setTimeout(() => {
      startSearching(async () => {
        const result = await searchInvoices(search);
        if (!result.success) {
          toast.error(result.error);
          return;
        }
        setInvoices(result.invoices);
      });
    }, SEARCH_DEBOUNCE_MS);

    return () => {
      if (debounceRef.current) clearTimeout(debounceRef.current);
    };
  }, [search]);

  return (
    <div className="flex flex-col gap-6 p-6">
      <div>
        <h1 className="text-2xl font-semibold tracking-tight">Invoices</h1>
        <p className="text-sm text-muted-foreground">Find a bill by invoice number or customer phone number.</p>
      </div>

      <Card>
        <CardHeader>
          <CardTitle>{search.trim() ? "Search results" : "Recent invoices"}</CardTitle>
          <CardDescription>{invoices.length} shown</CardDescription>
          <CardAction>
            <InputGroup className="w-72">
              <InputGroupAddon>
                <SearchIcon />
              </InputGroupAddon>
              <InputGroupInput
                placeholder="Search by invoice number or phone…"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
              />
            </InputGroup>
          </CardAction>
        </CardHeader>
        <CardContent className="overflow-x-auto">
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Invoice</TableHead>
                <TableHead>Date</TableHead>
                <TableHead>Customer</TableHead>
                <TableHead className="text-right">Amount</TableHead>
                <TableHead className="text-right">Balance due</TableHead>
                <TableHead>Payment</TableHead>
                <TableHead>Status</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {invoices.length === 0 ? (
                <TableRow>
                  <TableCell colSpan={7} className="h-24 text-center text-muted-foreground">
                    {isSearching ? "Searching…" : "No invoices found."}
                  </TableCell>
                </TableRow>
              ) : (
                invoices.map((invoice) => (
                  <TableRow key={invoice.id} className={isSearching ? "opacity-50" : undefined}>
                    <TableCell className="font-medium">
                      {/* Links to the detail page, not straight to print —
                          the print route fires window.print() on mount
                          and has no interactive UI of its own; a soft
                          client-side transition into IT specifically was
                          observed landing on stale content (see
                          InvoiceForm.tsx's post-save navigation for the
                          fuller explanation), but this page is a normal
                          one, so next/link's <Link> is fine here. */}
                      <Link href={`/invoices/${invoice.id}`} className="hover:underline">
                        {invoice.invoiceNumber}
                      </Link>
                    </TableCell>
                    <TableCell className="text-muted-foreground">
                      {new Date(invoice.invoiceDate).toLocaleDateString("en-IN")}
                    </TableCell>
                    <TableCell>
                      {invoice.customerName ? (
                        <div>
                          <div>{invoice.customerName}</div>
                          <div className="text-xs text-muted-foreground">{invoice.customerPhone}</div>
                        </div>
                      ) : (
                        <span className="text-muted-foreground">Walk-in customer</span>
                      )}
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
    </div>
  );
}
