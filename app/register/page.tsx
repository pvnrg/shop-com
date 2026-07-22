import Link from "next/link";
import { StoreIcon } from "lucide-react";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { RegisterForm } from "./RegisterForm";

// shop.com/register — new tenant signup (creates a Tenant + Owner user,
// then the business picks its subdomain).
export default function RegisterPage() {
  return (
    <main className="flex min-h-screen items-center justify-center bg-muted/30 p-6">
      <Card className="w-full max-w-md">
        <CardHeader className="items-center text-center">
          <Link href="/" className="flex items-center gap-2 font-semibold">
            <div className="flex size-7 items-center justify-center rounded-md bg-primary text-primary-foreground">
              <StoreIcon className="size-4" />
            </div>
            Shop.com
          </Link>
          <CardTitle className="mt-2">Create your shop</CardTitle>
          <CardDescription>You&apos;ll get your own subdomain and a 14-day free trial</CardDescription>
        </CardHeader>
        <CardContent>
          <RegisterForm />
        </CardContent>
      </Card>
    </main>
  );
}
