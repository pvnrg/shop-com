"use client";

import { createContext, useContext, type ReactNode } from "react";

// Client Components can't call requireSession()/getCurrentTenant() directly
// (server-only), so the tenant's currency code is threaded down once here
// from the nearest Server Component that already has it, instead of every
// leaf table/row component needing its own prop.
const CurrencyContext = createContext<string>("INR");

export function CurrencyProvider({ currency, children }: { currency: string; children: ReactNode }) {
  return <CurrencyContext.Provider value={currency}>{children}</CurrencyContext.Provider>;
}

export function useCurrency(): string {
  return useContext(CurrencyContext);
}
