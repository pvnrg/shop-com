import { ShieldIcon } from "lucide-react";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { LoginForm } from "./LoginForm";

// shop.com/admin/login — platform-wide sign-in, not scoped to any tenant
// subdomain. Sits outside app/admin/(protected)/ (see that layout's
// comment) specifically so it isn't itself gated by the superadmin check
// it exists to satisfy.
export default function AdminLoginPage() {
  return (
    <main className="flex min-h-screen items-center justify-center bg-muted/30 p-6">
      <Card className="w-full max-w-sm">
        <CardHeader className="items-center text-center">
          <div className="flex size-7 items-center justify-center rounded-md bg-primary text-primary-foreground">
            <ShieldIcon className="size-4" />
          </div>
          <CardTitle className="mt-2">Platform Admin</CardTitle>
          <CardDescription>Sign in to manage shops</CardDescription>
        </CardHeader>
        <CardContent>
          <LoginForm />
        </CardContent>
      </Card>
    </main>
  );
}
