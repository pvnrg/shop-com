"use server";

import { Prisma } from "@prisma/client";
import { withTenantScope } from "@/lib/tenant-db";
import { TenantResolutionError } from "@/lib/get-current-tenant";
import { requireSessionForAction, requireManagerSessionForAction, UnauthenticatedError } from "@/lib/auth";
import { logAuditEvent } from "@/lib/audit";
import { customerSchema, type CustomerInput } from "@/lib/validations/customer";

export type CustomerRow = {
  id: string;
  name: string;
  phone: string | null;
  email: string | null;
  gstin: string | null;
  billingAddress: string | null;
  shippingAddress: string | null;
  city: string | null;
  state: string | null;
  stateCode: string | null;
  pincode: string | null;
  outstandingBalance: number;
};

function serializeCustomer(customer: {
  id: string;
  name: string;
  phone: string | null;
  email: string | null;
  gstin: string | null;
  billingAddress: string | null;
  shippingAddress: string | null;
  city: string | null;
  state: string | null;
  stateCode: string | null;
  pincode: string | null;
  outstandingBalance: Prisma.Decimal;
}): CustomerRow {
  return {
    id: customer.id,
    name: customer.name,
    phone: customer.phone,
    email: customer.email,
    gstin: customer.gstin,
    billingAddress: customer.billingAddress,
    shippingAddress: customer.shippingAddress,
    city: customer.city,
    state: customer.state,
    stateCode: customer.stateCode,
    pincode: customer.pincode,
    outstandingBalance: Number(customer.outstandingBalance),
  };
}

// The active tenant_id is resolved from the actual request Host header
// (see lib/get-current-tenant.ts), never from a client-supplied id, and
// requireSessionForAction() additionally requires a signed-in user whose
// session belongs to that same tenant — same guarantee every other
// dashboard action in this app relies on (see inventory/actions.ts).

export type FetchCustomersResult =
  | { success: true; customers: CustomerRow[] }
  | { success: false; error: string };

export async function getCustomers(): Promise<FetchCustomersResult> {
  try {
    const { tenant } = await requireSessionForAction();
    const customers = await withTenantScope(tenant.id, (tx) =>
      tx.customer.findMany({
        where: { tenantId: tenant.id, isActive: true },
        orderBy: { name: "asc" },
      })
    );
    return { success: true, customers: customers.map(serializeCustomer) };
  } catch (err) {
    if (err instanceof TenantResolutionError) {
      return { success: false, error: "Could not identify your shop. Please reload and try again." };
    }
    if (err instanceof UnauthenticatedError) {
      return { success: false, error: "Your session has expired. Please log in again." };
    }
    console.error("Failed to load customers:", err);
    return { success: false, error: "Something went wrong loading customers. Please try again." };
  }
}

export type SaveCustomerResult =
  | { success: true; customer: CustomerRow }
  | { success: false; error: string };

export async function createCustomer(input: CustomerInput): Promise<SaveCustomerResult> {
  const parsed = customerSchema.safeParse(input);
  if (!parsed.success) {
    return { success: false, error: parsed.error.issues[0]?.message ?? "Invalid customer data" };
  }

  try {
    const { tenant, user } = await requireSessionForAction();
    const customer = await withTenantScope(tenant.id, (tx) =>
      tx.customer.create({
        data: { tenantId: tenant.id, ...parsed.data },
      })
    );

    await logAuditEvent({
      tenantId: tenant.id,
      actorUserId: user.id,
      action: "CUSTOMER_CREATED",
      description: `${user.firstName} added customer "${customer.name}"`,
      entityType: "Customer",
      entityId: customer.id,
    });

    return { success: true, customer: serializeCustomer(customer) };
  } catch (err) {
    if (err instanceof TenantResolutionError) {
      return { success: false, error: "Could not identify your shop. Please reload and try again." };
    }
    if (err instanceof UnauthenticatedError) {
      return { success: false, error: "Your session has expired. Please log in again." };
    }
    console.error("Failed to create customer:", err);
    return { success: false, error: "Something went wrong creating the customer. Please try again." };
  }
}

class NotFoundError extends Error {}

export async function updateCustomer(id: string, input: CustomerInput): Promise<SaveCustomerResult> {
  const parsed = customerSchema.safeParse(input);
  if (!parsed.success) {
    return { success: false, error: parsed.error.issues[0]?.message ?? "Invalid customer data" };
  }

  try {
    const { tenant, user } = await requireSessionForAction();

    const customer = await withTenantScope(tenant.id, async (tx) => {
      const result = await tx.customer.updateMany({
        where: { id, tenantId: tenant.id },
        data: parsed.data,
      });
      if (result.count === 0) throw new NotFoundError();
      return tx.customer.findFirstOrThrow({ where: { id, tenantId: tenant.id } });
    });

    await logAuditEvent({
      tenantId: tenant.id,
      actorUserId: user.id,
      action: "CUSTOMER_UPDATED",
      description: `${user.firstName} updated customer "${customer.name}"`,
      entityType: "Customer",
      entityId: customer.id,
    });

    return { success: true, customer: serializeCustomer(customer) };
  } catch (err) {
    if (err instanceof TenantResolutionError) {
      return { success: false, error: "Could not identify your shop. Please reload and try again." };
    }
    if (err instanceof UnauthenticatedError) {
      return { success: false, error: "Your session has expired. Please log in again." };
    }
    if (err instanceof NotFoundError) {
      return { success: false, error: "Customer not found." };
    }
    console.error("Failed to update customer:", err);
    return { success: false, error: "Something went wrong updating the customer. Please try again." };
  }
}

export type DeactivateCustomerResult = { success: true } | { success: false; error: string };

// Manager+ only (see lib/auth.ts requireManagerSessionForAction()) —
// removing a customer is a back-office decision, unlike add/update which a
// CASHIER routinely does at the billing counter.
export async function deactivateCustomer(id: string): Promise<DeactivateCustomerResult> {
  try {
    const { tenant, user } = await requireManagerSessionForAction();
    const customer = await withTenantScope(tenant.id, async (tx) => {
      const existing = await tx.customer.findFirst({ where: { id, tenantId: tenant.id }, select: { name: true } });
      if (!existing) throw new NotFoundError();
      await tx.customer.updateMany({
        where: { id, tenantId: tenant.id },
        data: { isActive: false, deletedAt: new Date() },
      });
      return existing;
    });

    await logAuditEvent({
      tenantId: tenant.id,
      actorUserId: user.id,
      action: "CUSTOMER_DEACTIVATED",
      description: `${user.firstName} removed customer "${customer.name}"`,
      entityType: "Customer",
      entityId: id,
    });

    return { success: true };
  } catch (err) {
    if (err instanceof TenantResolutionError) {
      return { success: false, error: "Could not identify your shop. Please reload and try again." };
    }
    if (err instanceof UnauthenticatedError) {
      return { success: false, error: "Your session has expired. Please log in again." };
    }
    if (err instanceof NotFoundError) {
      return { success: false, error: "Customer not found." };
    }
    console.error("Failed to deactivate customer:", err);
    return { success: false, error: "Something went wrong removing the customer. Please try again." };
  }
}
