"use client";

import { useTransition } from "react";
import { ShieldAlertIcon } from "lucide-react";
import { Button } from "@/components/ui/button";
import { stopImpersonation } from "./actions";

export function ImpersonationBanner({ impersonatedName, adminName }: { impersonatedName: string; adminName: string }) {
  const [isEnding, startEnding] = useTransition();

  function handleReturn() {
    startEnding(async () => {
      const { redirectUrl } = await stopImpersonation();
      // Cross-origin (back to the root admin domain) — see other
      // cross-subdomain redirects in this app for why this can't be a
      // client-router push.
      window.location.href = redirectUrl;
    });
  }

  return (
    <div className="flex items-center justify-center gap-3 bg-amber-500 px-4 py-2 text-sm font-medium text-amber-950">
      <ShieldAlertIcon className="size-4 shrink-0" />
      <span>
        Viewing as {impersonatedName} — signed in by platform admin {adminName}. This session ends automatically in
        under an hour.
      </span>
      <Button type="button" size="sm" variant="outline" className="border-amber-950/30 bg-amber-500 hover:bg-amber-600" disabled={isEnding} onClick={handleReturn}>
        {isEnding ? "Returning…" : "Return to admin"}
      </Button>
    </div>
  );
}
