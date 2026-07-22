"use client";

import { useActionState, useEffect } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { loginSuperAdmin, type AdminLoginState } from "./actions";

const initialState: AdminLoginState = { status: "idle" };

export function LoginForm() {
  const [state, formAction, isPending] = useActionState(loginSuperAdmin, initialState);

  // Real top-level navigation, not router.push() — same stale-RSC-cache
  // issue as the tenant LoginForm's post-login redirect (see its comment).
  useEffect(() => {
    if (state.status === "success") {
      window.location.href = "/admin";
    }
  }, [state.status]);

  return (
    <form action={formAction} className="flex flex-col gap-4">
      <div className="flex flex-col gap-1.5">
        <Label htmlFor="email">Email</Label>
        <Input id="email" name="email" type="email" required autoComplete="email" autoFocus />
      </div>
      <div className="flex flex-col gap-1.5">
        <Label htmlFor="password">Password</Label>
        <Input id="password" name="password" type="password" required autoComplete="current-password" />
      </div>

      {state.formError && (
        <p role="alert" className="rounded-md bg-destructive/10 px-3 py-2 text-sm text-destructive">
          {state.formError}
        </p>
      )}

      <Button type="submit" disabled={isPending || state.status === "success"} className="mt-1">
        {isPending || state.status === "success" ? "Logging in…" : "Log in"}
      </Button>
    </form>
  );
}
