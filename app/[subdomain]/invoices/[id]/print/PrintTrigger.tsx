"use client";

import { useEffect } from "react";

// Fires the browser print dialog as soon as the invoice is on screen —
// this is the "Print" half of "Save & Print": the server action already
// wrote the invoice, navigating here is what triggers the actual print.
export function PrintTrigger() {
  useEffect(() => {
    window.print();
  }, []);

  return null;
}
