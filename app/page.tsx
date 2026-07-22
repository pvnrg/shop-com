import Link from "next/link";
import { ReceiptTextIcon, BoxesIcon, StoreIcon, ArrowRightIcon } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";

const FEATURES = [
  {
    icon: ReceiptTextIcon,
    title: "GST-ready billing",
    description:
      "Fast, keyboard-driven invoicing with automatic CGST/SGST/IGST splits based on customer and store state.",
  },
  {
    icon: BoxesIcon,
    title: "Inventory that stays honest",
    description:
      "Real-time stock levels, low-stock alerts, and a full audit trail every time stock is adjusted — with a reason attached.",
  },
  {
    icon: StoreIcon,
    title: "Your own shop, your own subdomain",
    description: "Every business gets an isolated workspace at its own subdomain — clothing.shop.com, yours.shop.com.",
  },
];

// shop.com/ — marketing landing page. Reached whenever the middleware sees
// no subdomain (root domain, www, or an invalid/reserved subdomain redirect).
export default function MarketingHomePage() {
  return (
    <div className="flex min-h-screen flex-col">
      <header className="border-b">
        <div className="mx-auto flex h-16 max-w-6xl items-center justify-between px-6">
          <div className="flex items-center gap-2 font-semibold">
            <div className="flex size-7 items-center justify-center rounded-md bg-primary text-primary-foreground">
              <StoreIcon className="size-4" />
            </div>
            Shop.com
          </div>
          <nav className="flex items-center gap-2">
            <Button variant="ghost" nativeButton={false} render={<Link href="/login" />}>
              Log in
            </Button>
            <Button nativeButton={false} render={<Link href="/register" />}>
              Create your shop
            </Button>
          </nav>
        </div>
      </header>

      <main className="flex-1">
        <section className="mx-auto max-w-6xl px-6 py-24 text-center">
          <h1 className="mx-auto max-w-3xl text-4xl font-semibold tracking-tight sm:text-5xl">
            Run your shop&apos;s billing, stock, and GST — all in one place.
          </h1>
          <p className="mx-auto mt-4 max-w-xl text-lg text-muted-foreground">
            A multi-tenant retail ERP for Indian shops: point-of-sale billing, inventory management, and
            compliant GST invoicing, up and running in minutes.
          </p>
          <div className="mt-8 flex items-center justify-center gap-3">
            <Button size="lg" nativeButton={false} render={<Link href="/register" />}>
              Create your shop
              <ArrowRightIcon className="size-4" />
            </Button>
            <Button size="lg" variant="outline" nativeButton={false} render={<Link href="/login" />}>
              Log in
            </Button>
          </div>
        </section>

        <section className="mx-auto max-w-6xl px-6 pb-24">
          <div className="grid gap-4 sm:grid-cols-3">
            {FEATURES.map((feature) => (
              <Card key={feature.title}>
                <CardHeader>
                  <div className="flex size-9 items-center justify-center rounded-lg bg-primary/10 text-primary">
                    <feature.icon className="size-4.5" />
                  </div>
                  <CardTitle className="mt-2">{feature.title}</CardTitle>
                  <CardDescription>{feature.description}</CardDescription>
                </CardHeader>
              </Card>
            ))}
          </div>
        </section>
      </main>

      <footer className="border-t py-6">
        <div className="mx-auto max-w-6xl px-6 text-sm text-muted-foreground">
          © {new Date().getFullYear()} Shop.com
        </div>
      </footer>
    </div>
  );
}
