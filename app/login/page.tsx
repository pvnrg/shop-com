import Link from "next/link";
import { StoreIcon } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";

// shop.com/login — shared login entry point (not tenant-scoped). No
// auth/session backend exists yet in this app (see lib/get-current-tenant.ts
// notes) — this is a styled preview of the form, submit is intentionally
// disabled rather than silently doing nothing.
export default function LoginPage() {
  return (
    <main className="flex min-h-screen items-center justify-center bg-muted/30 p-6">
      <Card className="w-full max-w-sm">
        <CardHeader className="items-center text-center">
          <Link href="/" className="flex items-center gap-2 font-semibold">
            <div className="flex size-7 items-center justify-center rounded-md bg-primary text-primary-foreground">
              <StoreIcon className="size-4" />
            </div>
            Shop.com
          </Link>
          <CardTitle className="mt-2">Log in</CardTitle>
          <CardDescription>Access your shop&apos;s dashboard</CardDescription>
        </CardHeader>
        <CardContent>
          <form className="flex flex-col gap-4">
            <div className="flex flex-col gap-1.5">
              <Label htmlFor="email">Email</Label>
              <Input id="email" name="email" type="email" autoComplete="email" placeholder="owner@yourshop.com" />
            </div>
            <div className="flex flex-col gap-1.5">
              <Label htmlFor="password">Password</Label>
              <Input id="password" name="password" type="password" autoComplete="current-password" />
            </div>
            <Button type="submit" className="mt-1" disabled>
              Log in
            </Button>
            <p className="text-center text-xs text-muted-foreground">
              Sign-in isn&apos;t connected yet — this is a preview of the form.
            </p>
          </form>
          <p className="mt-4 text-center text-sm text-muted-foreground">
            Don&apos;t have a shop yet?{" "}
            <Link href="/register" className="font-medium text-primary underline-offset-4 hover:underline">
              Create one
            </Link>
          </p>
        </CardContent>
      </Card>
    </main>
  );
}
