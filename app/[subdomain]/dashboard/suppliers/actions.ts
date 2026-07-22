"use server";

import { withTenantScope } from "@/lib/tenant-db";
import { TenantResolutionError } from "@/lib/get-current-tenant";
import { requireManagerSessionForAction, UnauthenticatedError } from "@/lib/auth";
import { logAuditEvent } from "@/lib/audit";
import { supplierSchema, type SupplierInput } from "@/lib/validations/supplier";

export type SupplierRow = {
  id: string;
  name: string;
  phone: string | null;
  email: string | null;
  gstin: string | null;
  address: string | null;
  city: string | null;
  state: string | null;
  pincode: string | null;
};

function serializeSupplier(supplier: {
  id: string;
  name: string;
  phone: string | null;
  email: string | null;
  gstin: string | null;
  address: string | null;
  city: string | null;
  state: string | null;
  pincode: string | null;
}): SupplierRow {
  return supplier;
}

// Same tenant-scoping guarantee as every other dashboard action — see
// inventory/actions.ts for the fuller version of this comment.

export type FetchSuppliersResult = { success: true; suppliers: SupplierRow[] } | { success: false; error: string };

export async function getSuppliers(): Promise<FetchSuppliersResult> {
  try {
    const { tenant } = await requireManagerSessionForAction();
    const suppliers = await withTenantScope(tenant.id, (tx) =>
      tx.supplier.findMany({
        where: { tenantId: tenant.id, isActive: true },
        orderBy: { name: "asc" },
      })
    );
    return { success: true, suppliers: suppliers.map(serializeSupplier) };
  } catch (err) {
    if (err instanceof TenantResolutionError) {
      return { success: false, error: "Could not identify your shop. Please reload and try again." };
    }
    if (err instanceof UnauthenticatedError) {
      return { success: false, error: "Your session has expired. Please log in again." };
    }
    console.error("Failed to load suppliers:", err);
    return { success: false, error: "Something went wrong loading suppliers. Please try again." };
  }
}

export type SaveSupplierResult = { success: true; supplier: SupplierRow } | { success: false; error: string };

export async function createSupplier(input: SupplierInput): Promise<SaveSupplierResult> {
  const parsed = supplierSchema.safeParse(input);
  if (!parsed.success) {
    return { success: false, error: parsed.error.issues[0]?.message ?? "Invalid supplier data" };
  }

  try {
    const { tenant, user } = await requireManagerSessionForAction();
    const supplier = await withTenantScope(tenant.id, (tx) =>
      tx.supplier.create({
        data: { tenantId: tenant.id, ...parsed.data },
      })
    );

    await logAuditEvent({
      tenantId: tenant.id,
      actorUserId: user.id,
      action: "SUPPLIER_CREATED",
      description: `${user.firstName} added supplier "${supplier.name}"`,
      entityType: "Supplier",
      entityId: supplier.id,
    });

    return { success: true, supplier: serializeSupplier(supplier) };
  } catch (err) {
    if (err instanceof TenantResolutionError) {
      return { success: false, error: "Could not identify your shop. Please reload and try again." };
    }
    if (err instanceof UnauthenticatedError) {
      return { success: false, error: "Your session has expired. Please log in again." };
    }
    console.error("Failed to create supplier:", err);
    return { success: false, error: "Something went wrong creating the supplier. Please try again." };
  }
}

class NotFoundError extends Error {}

export async function updateSupplier(id: string, input: SupplierInput): Promise<SaveSupplierResult> {
  const parsed = supplierSchema.safeParse(input);
  if (!parsed.success) {
    return { success: false, error: parsed.error.issues[0]?.message ?? "Invalid supplier data" };
  }

  try {
    const { tenant, user } = await requireManagerSessionForAction();

    const supplier = await withTenantScope(tenant.id, async (tx) => {
      const result = await tx.supplier.updateMany({
        where: { id, tenantId: tenant.id },
        data: parsed.data,
      });
      if (result.count === 0) throw new NotFoundError();
      return tx.supplier.findFirstOrThrow({ where: { id, tenantId: tenant.id } });
    });

    await logAuditEvent({
      tenantId: tenant.id,
      actorUserId: user.id,
      action: "SUPPLIER_UPDATED",
      description: `${user.firstName} updated supplier "${supplier.name}"`,
      entityType: "Supplier",
      entityId: supplier.id,
    });

    return { success: true, supplier: serializeSupplier(supplier) };
  } catch (err) {
    if (err instanceof TenantResolutionError) {
      return { success: false, error: "Could not identify your shop. Please reload and try again." };
    }
    if (err instanceof UnauthenticatedError) {
      return { success: false, error: "Your session has expired. Please log in again." };
    }
    if (err instanceof NotFoundError) {
      return { success: false, error: "Supplier not found." };
    }
    console.error("Failed to update supplier:", err);
    return { success: false, error: "Something went wrong updating the supplier. Please try again." };
  }
}

export type DeactivateSupplierResult = { success: true } | { success: false; error: string };

export async function deactivateSupplier(id: string): Promise<DeactivateSupplierResult> {
  try {
    const { tenant, user } = await requireManagerSessionForAction();
    const supplier = await withTenantScope(tenant.id, async (tx) => {
      const existing = await tx.supplier.findFirst({ where: { id, tenantId: tenant.id }, select: { name: true } });
      if (!existing) throw new NotFoundError();
      await tx.supplier.updateMany({
        where: { id, tenantId: tenant.id },
        data: { isActive: false, deletedAt: new Date() },
      });
      return existing;
    });

    await logAuditEvent({
      tenantId: tenant.id,
      actorUserId: user.id,
      action: "SUPPLIER_DEACTIVATED",
      description: `${user.firstName} removed supplier "${supplier.name}"`,
      entityType: "Supplier",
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
      return { success: false, error: "Supplier not found." };
    }
    console.error("Failed to deactivate supplier:", err);
    return { success: false, error: "Something went wrong removing the supplier. Please try again." };
  }
}
