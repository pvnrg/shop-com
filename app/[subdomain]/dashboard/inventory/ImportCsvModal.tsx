"use client";

import { useRef, useState, useTransition } from "react";
import { toast } from "sonner";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { downloadCsv, parseCsv, csvRowsToRecords } from "@/lib/csv";
import { bulkImportInventoryItems, type BulkImportRow, type InventoryItemRow } from "./actions";

const TEMPLATE_HEADERS = [
  "SKU",
  "Item",
  "Type",
  "HSN/SAC",
  "Unit",
  "GST %",
  "Purchase price",
  "Selling price",
  "Current stock",
  "Reorder level",
];

type ImportCsvModalProps = {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onImported: (item: InventoryItemRow) => void;
};

export function ImportCsvModal({ open, onOpenChange, onImported }: ImportCsvModalProps) {
  const [isImporting, startImporting] = useTransition();
  const [fileName, setFileName] = useState<string | null>(null);
  const [rowCount, setRowCount] = useState<number>(0);
  const [records, setRecords] = useState<Record<string, string>[]>([]);
  const [results, setResults] = useState<BulkImportRow[] | null>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);

  function handleDownloadTemplate() {
    downloadCsv(
      "inventory_import_template.csv",
      TEMPLATE_HEADERS,
      [["EXAMPLE-001", "Example Item", "Product", "1234", "PCS", 5, 100, 150, 10, 2]]
    );
  }

  async function handleFileChange(event: React.ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0];
    if (!file) return;

    const text = await file.text();
    const parsedRecords = csvRowsToRecords(parseCsv(text));
    setFileName(file.name);
    setRecords(parsedRecords);
    setRowCount(parsedRecords.length);
    setResults(null);
  }

  function handleImport() {
    if (records.length === 0) {
      toast.error("Choose a CSV file first.");
      return;
    }
    startImporting(async () => {
      const result = await bulkImportInventoryItems(records);
      if (!result.success) {
        toast.error(result.error);
        return;
      }
      setResults(result.results);
      for (const row of result.results) {
        if (row.success && row.item) onImported(row.item);
      }
      const failed = result.results.length - result.created;
      if (result.created > 0) {
        toast.success(`Imported ${result.created} item${result.created === 1 ? "" : "s"}${failed > 0 ? `, ${failed} failed` : ""}`);
      } else {
        toast.error("No rows were imported — see the errors below.");
      }
    });
  }

  function handleClose(next: boolean) {
    if (!next) {
      setFileName(null);
      setRecords([]);
      setRowCount(0);
      setResults(null);
      if (fileInputRef.current) fileInputRef.current.value = "";
    }
    onOpenChange(next);
  }

  return (
    <Dialog open={open} onOpenChange={handleClose}>
      <DialogContent className="sm:max-w-lg">
        <DialogHeader>
          <DialogTitle>Import inventory from CSV</DialogTitle>
          <DialogDescription>
            Columns match the &quot;Export CSV&quot; sheet — export your current inventory to see the format, or
            download a blank template below.
          </DialogDescription>
        </DialogHeader>

        <div className="flex flex-col gap-3 py-2">
          <Button type="button" variant="outline" size="sm" className="self-start" onClick={handleDownloadTemplate}>
            Download template
          </Button>

          <input
            ref={fileInputRef}
            type="file"
            accept=".csv,text/csv"
            onChange={handleFileChange}
            className="text-sm file:mr-3 file:rounded-lg file:border file:border-input file:bg-transparent file:px-3 file:py-1.5 file:text-sm file:font-medium"
          />

          {fileName && !results && (
            <p className="text-sm text-muted-foreground">
              {fileName} — {rowCount} row{rowCount === 1 ? "" : "s"} detected
            </p>
          )}

          {results && (
            <div className="max-h-64 overflow-y-auto rounded-lg border">
              <table className="w-full text-xs">
                <tbody>
                  {results.map((row) => (
                    <tr key={row.row} className="border-b last:border-0">
                      <td className="whitespace-nowrap px-2 py-1 text-muted-foreground">Row {row.row}</td>
                      <td className="px-2 py-1 font-medium">{row.sku}</td>
                      <td className={`px-2 py-1 ${row.success ? "text-primary" : "text-destructive"}`}>
                        {row.success ? "Imported" : row.error}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>

        <DialogFooter>
          <Button type="button" variant="outline" onClick={() => handleClose(false)}>
            {results ? "Close" : "Cancel"}
          </Button>
          {!results && (
            <Button type="button" onClick={handleImport} disabled={isImporting || records.length === 0}>
              {isImporting ? "Importing…" : `Import ${rowCount || ""} row${rowCount === 1 ? "" : "s"}`}
            </Button>
          )}
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
