"use server";

import { hash } from "bcryptjs";
import { Prisma } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { registerSchema, type RegisterInput } from "@/lib/validations/register";
import { getTenantUrl } from "@/lib/tenant-url";
import { createLoginExchangeToken } from "@/lib/auth";

const TRIAL_LENGTH_DAYS = 14;
const BCRYPT_COST_FACTOR = 12;

export type RegisterState = {
  status: "idle" | "error" | "success";
  fieldErrors?: Partial<Record<keyof RegisterInput, string[]>>;
  formError?: string;
  redirectUrl?: string;
};

export async function registerTenant(
  _prevState: RegisterState,
  formData: FormData
): Promise<RegisterState> {
  const parsed = registerSchema.safeParse({
    businessName: formData.get("businessName"),
    subdomain: formData.get("subdomain"),
    email: formData.get("email"),
    password: formData.get("password"),
    phone: formData.get("phone"),
    businessType: formData.get("businessType"),
  });

  // Server-side validation is the source of truth — the client's Zod check
  // is only a UX shortcut, never trusted on its own.
  if (!parsed.success) {
    return { status: "error", fieldErrors: parsed.error.flatten().fieldErrors };
  }

  const { businessName, subdomain, email, password, phone, businessType } = parsed.data;

  // Fast-path uniqueness check for a friendly error without touching the
  // transaction. This can't be the only guard — two signups for the same
  // subdomain could both pass it at once — so the transaction below still
  // has to handle the unique-constraint violation as the real source of
  // truth.
  const existingTenant = await prisma.tenant.findUnique({
    where: { subdomain },
    select: { id: true },
  });
  if (existingTenant) {
    return {
      status: "error",
      fieldErrors: { subdomain: ["This subdomain is already taken"] },
    };
  }

  const passwordHash = await hash(password, BCRYPT_COST_FACTOR);
  const trialEndsAt = new Date(Date.now() + TRIAL_LENGTH_DAYS * 24 * 60 * 60 * 1000);

  // No owner-name field was collected, so seed a placeholder display name
  // from the email's local part — the owner can rename themselves later.
  const emailLocalPart = email.split("@")[0];
  const firstName = emailLocalPart.charAt(0).toUpperCase() + emailLocalPart.slice(1);

  let tenantId: string;
  let ownerId: string;

  try {
    const result = await prisma.$transaction(async (tx) => {
      const tenant = await tx.tenant.create({
        data: {
          businessName,
          subdomain,
          email,
          phone,
          trialEndsAt,
          businessType,
        },
      });

      const owner = await tx.user.create({
        data: {
          tenantId: tenant.id,
          email,
          passwordHash,
          firstName,
          phone,
          role: "OWNER",
        },
      });

      return { tenantId: tenant.id, ownerId: owner.id };
    });
    tenantId = result.tenantId;
    ownerId = result.ownerId;
  } catch (err) {
    // Race condition: another signup took this subdomain between our
    // findUnique check and this transaction committing.
    if (err instanceof Prisma.PrismaClientKnownRequestError && err.code === "P2002") {
      return {
        status: "error",
        fieldErrors: { subdomain: ["This subdomain is already taken"] },
      };
    }

    console.error("Tenant registration failed:", err);
    return {
      status: "error",
      formError: "Something went wrong creating your account. Please try again.",
    };
  }

  // Registration happened on the root domain, but the session has to live
  // on the new tenant's own subdomain — a cookie set here wouldn't be
  // sent there. This token rides the redirect and gets exchanged for a
  // real session by app/api/session-exchange/route.ts, which runs on the
  // correct host. If token creation itself fails for some reason, the
  // account still exists — fall back to sending them to a plain login
  // rather than losing the signup.
  let redirectUrl = getTenantUrl(subdomain, "/login");
  try {
    const token = await createLoginExchangeToken(ownerId, tenantId);
    redirectUrl = getTenantUrl(subdomain, `/api/session-exchange?token=${token}`);
  } catch (err) {
    console.error("Failed to create auto-login token after registration:", err);
  }

  return {
    status: "success",
    redirectUrl,
  };
}
