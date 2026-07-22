// Pure math, no I/O. Used on the client for the live billing-table preview
// AND on the server inside the invoice server action to recompute the
// authoritative totals — the server never trusts client-submitted amounts,
// only quantity/discount input, so this same code has to run in both
// places and agree exactly.

export type InvoiceLineInput = {
  quantity: number;
  unitPrice: number;
  discountRate: number; // percent, 0-100
  gstRate: number; // percent
};

export type InvoiceLineComputed = {
  baseAmount: number;
  discountAmount: number;
  taxableAmount: number;
  taxAmount: number;
  cgstAmount: number;
  sgstAmount: number;
  igstAmount: number;
  lineTotal: number;
};

export function computeLine(line: InvoiceLineInput, isInterState: boolean): InvoiceLineComputed {
  const baseAmount = line.quantity * line.unitPrice;
  const discountAmount = baseAmount * (line.discountRate / 100);
  const taxableAmount = baseAmount - discountAmount;
  const taxAmount = taxableAmount * (line.gstRate / 100);
  const cgstAmount = isInterState ? 0 : taxAmount / 2;
  const sgstAmount = isInterState ? 0 : taxAmount / 2;
  const igstAmount = isInterState ? taxAmount : 0;
  const lineTotal = taxableAmount + taxAmount;

  return { baseAmount, discountAmount, taxableAmount, taxAmount, cgstAmount, sgstAmount, igstAmount, lineTotal };
}

export type InvoiceSummary = {
  grossTotal: number;
  totalDiscount: number;
  totalTaxable: number;
  totalCgst: number;
  totalSgst: number;
  totalIgst: number;
  subtotalBeforeRounding: number;
  roundOff: number;
  grandTotal: number;
};

export function computeSummary(lines: InvoiceLineComputed[]): InvoiceSummary {
  const grossTotal = sum(lines.map((l) => l.baseAmount));
  const totalDiscount = sum(lines.map((l) => l.discountAmount));
  const totalTaxable = sum(lines.map((l) => l.taxableAmount));
  const totalCgst = sum(lines.map((l) => l.cgstAmount));
  const totalSgst = sum(lines.map((l) => l.sgstAmount));
  const totalIgst = sum(lines.map((l) => l.igstAmount));
  const subtotalBeforeRounding = totalTaxable + totalCgst + totalSgst + totalIgst;
  const grandTotal = Math.round(subtotalBeforeRounding);
  const roundOff = round2(grandTotal - subtotalBeforeRounding);

  return {
    grossTotal: round2(grossTotal),
    totalDiscount: round2(totalDiscount),
    totalTaxable: round2(totalTaxable),
    totalCgst: round2(totalCgst),
    totalSgst: round2(totalSgst),
    totalIgst: round2(totalIgst),
    subtotalBeforeRounding: round2(subtotalBeforeRounding),
    roundOff,
    grandTotal,
  };
}

function sum(values: number[]): number {
  return values.reduce((total, value) => total + value, 0);
}

function round2(value: number): number {
  return Math.round(value * 100) / 100;
}

// Locale drives digit grouping (e.g. India's 1,00,000 vs the rest of the
// world's 100,000) as well as the currency's own formatting conventions —
// paired per-currency rather than always using en-IN so non-INR tenants get
// grouping that actually matches their currency.
const CURRENCY_LOCALES: Record<string, string> = {
  INR: "en-IN",
  USD: "en-US",
  EUR: "en-IE",
  GBP: "en-GB",
  AED: "ar-AE",
};

export function formatCurrency(amount: number, currency: string = "INR"): string {
  const locale = CURRENCY_LOCALES[currency] ?? "en-US";
  return new Intl.NumberFormat(locale, {
    style: "currency",
    currency,
    minimumFractionDigits: 2,
  }).format(amount);
}

// Indian financial year runs April 1 - March 31, e.g. Jan 2026 -> "2025-26".
export function getFinancialYear(date: Date): string {
  const year = date.getFullYear();
  const isBeforeApril = date.getMonth() < 3; // 0-indexed: 3 = April
  const startYear = isBeforeApril ? year - 1 : year;
  const endYearShort = String((startYear + 1) % 100).padStart(2, "0");
  return `${startYear}-${endYearShort}`;
}
