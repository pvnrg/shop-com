"use client";

import { useTransition } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { LayoutDashboardIcon, LogOutIcon, ShieldIcon, StoreIcon } from "lucide-react";
import { Button } from "@/components/ui/button";
import { logoutAdmin } from "./actions";

const NAV_ITEMS = [
  { href: "/admin", label: "Activity", icon: LayoutDashboardIcon },
  { href: "/admin/tenants", label: "Shops", icon: StoreIcon },
];

export function AdminNav({ adminName }: { adminName: string }) {
  const pathname = usePathname();
  const [isLoggingOut, startLogout] = useTransition();

  return (
    <header className="flex h-14 items-center justify-between border-b bg-background px-6">
      <div className="flex items-center gap-6">
        <div className="flex items-center gap-2 font-semibold">
          <ShieldIcon className="size-4" />
          Platform Admin
        </div>
        <nav className="flex items-center gap-1">
          {NAV_ITEMS.map((item) => {
            const isActive = pathname === item.href;
            return (
              <Button
                key={item.href}
                type="button"
                variant={isActive ? "secondary" : "ghost"}
                size="sm"
                nativeButton={false}
                render={<Link href={item.href} />}
              >
                <item.icon className="size-4" />
                {item.label}
              </Button>
            );
          })}
        </nav>
      </div>
      <div className="flex items-center gap-3">
        <span className="text-sm text-muted-foreground">{adminName}</span>
        <Button
          type="button"
          variant="outline"
          size="sm"
          disabled={isLoggingOut}
          onClick={() => startLogout(() => logoutAdmin())}
        >
          <LogOutIcon className="size-4" />
          {isLoggingOut ? "Logging out…" : "Log out"}
        </Button>
      </div>
    </header>
  );
}
