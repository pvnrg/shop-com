import { describe, expect, it } from "vitest";
import { csvRowsToRecords, parseCsv } from "./csv";

describe("parseCsv", () => {
  it("parses a simple comma-separated grid", () => {
    const rows = parseCsv("a,b,c\n1,2,3");
    expect(rows).toEqual([
      ["a", "b", "c"],
      ["1", "2", "3"],
    ]);
  });

  it("strips a leading UTF-8 BOM (as downloadCsv writes)", () => {
    const rows = parseCsv("﻿SKU,Item\nABC,Widget");
    expect(rows[0]).toEqual(["SKU", "Item"]);
  });

  it("handles quoted cells containing a comma", () => {
    const rows = parseCsv('Name,Address\n"Acme Inc","123 Main St, Suite 4"');
    expect(rows[1]).toEqual(["Acme Inc", "123 Main St, Suite 4"]);
  });

  it("handles a quoted cell containing an embedded newline", () => {
    const rows = parseCsv('Name,Note\n"Acme","Line one\nLine two"');
    expect(rows[1]).toEqual(["Acme", "Line one\nLine two"]);
  });

  it("unescapes a doubled quote as a literal quote", () => {
    const rows = parseCsv('Name\n"She said ""hi"""');
    expect(rows[1]).toEqual(['She said "hi"']);
  });

  it("handles both \\r\\n and bare \\n line endings", () => {
    const rows = parseCsv("a,b\r\n1,2\r\n3,4");
    expect(rows).toEqual([
      ["a", "b"],
      ["1", "2"],
      ["3", "4"],
    ]);
  });

  it("round-trips with what downloadCsv's escaping produces", () => {
    // Mirrors escapeCsvCell's own quoting rule (comma/quote/newline -> quoted, "" escape).
    const csvText = 'SKU,Item,Note\nA-1,"Item, with comma","Has ""quotes"" too"';
    const rows = parseCsv(csvText);
    expect(rows).toEqual([
      ["SKU", "Item", "Note"],
      ["A-1", "Item, with comma", 'Has "quotes" too'],
    ]);
  });

  it("drops trailing blank lines rather than emitting an empty row", () => {
    const rows = parseCsv("a,b\n1,2\n\n");
    expect(rows).toEqual([
      ["a", "b"],
      ["1", "2"],
    ]);
  });

  it("returns an empty array for empty input", () => {
    expect(parseCsv("")).toEqual([]);
  });
});

describe("csvRowsToRecords", () => {
  it("keys each row by its lowercased header", () => {
    const records = csvRowsToRecords([
      ["SKU", "Item Name"],
      ["A-1", "Widget"],
    ]);
    expect(records).toEqual([{ sku: "A-1", "item name": "Widget" }]);
  });

  it("trims whitespace from both headers and values", () => {
    const records = csvRowsToRecords([
      [" SKU ", " Item "],
      [" A-1 ", " Widget "],
    ]);
    expect(records).toEqual([{ sku: "A-1", item: "Widget" }]);
  });

  it("fills a missing trailing cell with an empty string rather than undefined", () => {
    const records = csvRowsToRecords([
      ["sku", "item", "stock"],
      ["A-1", "Widget"],
    ]);
    expect(records[0]).toEqual({ sku: "A-1", item: "Widget", stock: "" });
  });

  it("returns an empty array when there's only a header row", () => {
    expect(csvRowsToRecords([["sku", "item"]])).toEqual([]);
  });

  it("returns an empty array for no rows at all", () => {
    expect(csvRowsToRecords([])).toEqual([]);
  });
});
