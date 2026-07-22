import { describe, expect, it } from "vitest";
import { computeLine, computeSummary, formatCurrency, getFinancialYear } from "./invoice-calculations";

describe("computeLine", () => {
  it("splits tax into CGST+SGST for an intra-state sale", () => {
    const result = computeLine({ quantity: 2, unitPrice: 100, discountRate: 0, gstRate: 18 }, false);
    expect(result.baseAmount).toBe(200);
    expect(result.taxableAmount).toBe(200);
    expect(result.taxAmount).toBe(36);
    expect(result.cgstAmount).toBe(18);
    expect(result.sgstAmount).toBe(18);
    expect(result.igstAmount).toBe(0);
    expect(result.lineTotal).toBe(236);
  });

  it("puts the full tax into IGST for an inter-state sale", () => {
    const result = computeLine({ quantity: 2, unitPrice: 100, discountRate: 0, gstRate: 18 }, true);
    expect(result.cgstAmount).toBe(0);
    expect(result.sgstAmount).toBe(0);
    expect(result.igstAmount).toBe(36);
    expect(result.lineTotal).toBe(236);
  });

  it("applies a line discount before computing tax", () => {
    // 10 units @ 50 = 500 base, 10% discount -> 450 taxable, 5% GST -> 22.5 tax
    const result = computeLine({ quantity: 10, unitPrice: 50, discountRate: 10, gstRate: 5 }, false);
    expect(result.baseAmount).toBe(500);
    expect(result.discountAmount).toBe(50);
    expect(result.taxableAmount).toBe(450);
    expect(result.taxAmount).toBe(22.5);
    expect(result.lineTotal).toBe(472.5);
  });

  it("returns all zeros for a zero-quantity line", () => {
    const result = computeLine({ quantity: 0, unitPrice: 100, discountRate: 0, gstRate: 18 }, false);
    expect(result.baseAmount).toBe(0);
    expect(result.taxableAmount).toBe(0);
    expect(result.lineTotal).toBe(0);
  });

  it("handles a 0% GST item (e.g. an exempt good) with no tax at all", () => {
    const result = computeLine({ quantity: 1, unitPrice: 100, discountRate: 0, gstRate: 0 }, false);
    expect(result.taxAmount).toBe(0);
    expect(result.cgstAmount).toBe(0);
    expect(result.lineTotal).toBe(100);
  });
});

describe("computeSummary", () => {
  it("sums multiple lines and rounds the grand total to the nearest rupee", () => {
    const lines = [
      computeLine({ quantity: 1, unitPrice: 99.5, discountRate: 0, gstRate: 18 }, false),
      computeLine({ quantity: 3, unitPrice: 33.33, discountRate: 0, gstRate: 12 }, false),
    ];
    const summary = computeSummary(lines);

    // subtotalBeforeRounding should equal the exact sum of every line total
    const exactTotal = lines.reduce((sum, l) => sum + l.lineTotal, 0);
    expect(summary.subtotalBeforeRounding).toBeCloseTo(exactTotal, 2);

    // grandTotal is always a whole number (rounded), roundOff makes up the difference
    expect(Number.isInteger(summary.grandTotal)).toBe(true);
    expect(summary.grandTotal + -summary.roundOff).toBeCloseTo(summary.subtotalBeforeRounding, 2);
  });

  it("produces all-zero totals for an empty line list", () => {
    const summary = computeSummary([]);
    expect(summary.grossTotal).toBe(0);
    expect(summary.grandTotal).toBe(0);
    expect(summary.roundOff).toBe(0);
  });

  it("keeps CGST/SGST separate from IGST across a mixed intra/inter-state cart", () => {
    // Not realistic (an invoice is one tax type), but exercises that
    // computeSummary itself just sums whatever computeLine gave it.
    const lines = [
      computeLine({ quantity: 1, unitPrice: 100, discountRate: 0, gstRate: 18 }, false),
      computeLine({ quantity: 1, unitPrice: 100, discountRate: 0, gstRate: 18 }, true),
    ];
    const summary = computeSummary(lines);
    expect(summary.totalCgst).toBe(9);
    expect(summary.totalSgst).toBe(9);
    expect(summary.totalIgst).toBe(18);
  });
});

describe("formatCurrency", () => {
  it("defaults to INR with the ₹ symbol", () => {
    expect(formatCurrency(1234.5)).toContain("₹");
    expect(formatCurrency(1234.5)).toContain("1,234.50");
  });

  it("formats USD with the $ symbol", () => {
    const formatted = formatCurrency(1234.5, "USD");
    expect(formatted).toContain("$");
    expect(formatted).toContain("1,234.50");
  });

  it("always shows 2 decimal places, even for a whole number", () => {
    expect(formatCurrency(100, "INR")).toContain("100.00");
  });

  it("falls back to a sane default locale for an unrecognized currency code", () => {
    expect(() => formatCurrency(100, "XYZ")).not.toThrow();
  });
});

describe("getFinancialYear", () => {
  it("attributes January (before April) to the previous year's FY", () => {
    expect(getFinancialYear(new Date(2026, 0, 15))).toBe("2025-26");
  });

  it("attributes April onward to the current year's FY", () => {
    expect(getFinancialYear(new Date(2026, 3, 1))).toBe("2026-27");
  });

  it("attributes March (last month of the FY) to the previous year's FY", () => {
    expect(getFinancialYear(new Date(2027, 2, 31))).toBe("2026-27");
  });

  it("pads the end year for a century rollover", () => {
    expect(getFinancialYear(new Date(2099, 3, 1))).toBe("2099-00");
  });
});
