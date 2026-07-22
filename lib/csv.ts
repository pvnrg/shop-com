"use client";

// Minimal client-side CSV: no server round-trip, no library — a shop's
// export volumes (invoices, customers, inventory) are small enough that
// building the string in the browser and triggering a download via a
// Blob URL is simpler than a dedicated export route.

function escapeCsvCell(value: string | number | null | undefined): string {
  const str = value === null || value === undefined ? "" : String(value);
  // Quote whenever the cell could otherwise be misread — a bare comma,
  // quote, or newline would corrupt column alignment or terminate the row.
  if (/[",\n]/.test(str)) {
    return `"${str.replace(/"/g, '""')}"`;
  }
  return str;
}

export function downloadCsv(filename: string, headers: string[], rows: (string | number | null | undefined)[][]) {
  const lines = [headers, ...rows].map((row) => row.map(escapeCsvCell).join(","));
  // Leading BOM so Excel (the realistic destination for this) detects
  // UTF-8 instead of guessing a local codepage and mangling ₹/non-ASCII text.
  const blob = new Blob(["﻿" + lines.join("\r\n")], { type: "text/csv;charset=utf-8;" });
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = filename;
  link.click();
  URL.revokeObjectURL(url);
}

// Minimal RFC4180-ish reader to match the writer above: handles quoted
// cells containing commas/newlines and "" as an escaped quote. Not a full
// CSV grammar (no support for e.g. non-double-quote quote chars), but that
// covers both what downloadCsv() produces and what Excel/Sheets export.
export function parseCsv(text: string): string[][] {
  // Strip a UTF-8 BOM if present (see downloadCsv's leading ﻿) so it
  // doesn't end up glued onto the first header cell.
  const input = text.charCodeAt(0) === 0xfeff ? text.slice(1) : text;

  const rows: string[][] = [];
  let row: string[] = [];
  let cell = "";
  let inQuotes = false;

  for (let i = 0; i < input.length; i++) {
    const char = input[i];

    if (inQuotes) {
      if (char === '"') {
        if (input[i + 1] === '"') {
          cell += '"';
          i++;
        } else {
          inQuotes = false;
        }
      } else {
        cell += char;
      }
      continue;
    }

    if (char === '"') {
      inQuotes = true;
    } else if (char === ",") {
      row.push(cell);
      cell = "";
    } else if (char === "\r") {
      // Swallowed; \n (bare or following \r) ends the row below.
    } else if (char === "\n") {
      row.push(cell);
      rows.push(row);
      row = [];
      cell = "";
    } else {
      cell += char;
    }
  }
  // Final cell/row has no trailing newline to trigger the push above.
  if (cell.length > 0 || row.length > 0) {
    row.push(cell);
    rows.push(row);
  }

  return rows.filter((r) => !(r.length === 1 && r[0] === ""));
}

// Rows keyed by header, matched case-insensitively and independent of
// column order — friendlier for a shopkeeper hand-editing the template in
// Excel than requiring an exact column sequence.
export function csvRowsToRecords(rows: string[][]): Record<string, string>[] {
  if (rows.length === 0) return [];
  const headers = rows[0].map((h) => h.trim().toLowerCase());
  return rows.slice(1).map((row) => {
    const record: Record<string, string> = {};
    headers.forEach((header, i) => {
      record[header] = (row[i] ?? "").trim();
    });
    return record;
  });
}
