import "server-only";
import type { AuditAction, Prisma } from "@prisma/client";
import { withTenantScope } from "@/lib/tenant-db";

type LogAuditEventParams = {
  tenantId: string;
  actorUserId: string | null;
  action: AuditAction;
  description: string;
  entityType?: string;
  entityId?: string;
};

// Best-effort by design: a write to the audit trail failing must never take
// down the primary action it's attached to (a sale still has to complete
// even if, say, the audit_logs table is briefly unreachable). Errors are
// logged server-side and swallowed rather than surfaced to the caller.
//
// Most callers don't pass `tx` — this opens its own withTenantScope()
// transaction, since tenantId is already a required param. But a handful
// of call sites (invoice creation, payment recording, cancellation, stock
// adjustment) call this from INSIDE their own prisma.$transaction(), which
// already has app.tenant_id set at its start (see those files) — passing
// that same `tx` through here instead of opening a second, independent
// transaction is required, not just an optimization: nesting an unrelated
// prisma.$transaction() inside an already-open one would run on a
// different connection, breaking that outer transaction's atomicity (the
// audit entry could commit even if the surrounding operation then rolls
// back) and risking a lock-wait deadlock against it.
export async function logAuditEvent(params: LogAuditEventParams, tx?: Prisma.TransactionClient): Promise<void> {
  try {
    if (tx) {
      await tx.auditLog.create({ data: params });
    } else {
      await withTenantScope(params.tenantId, (scopedTx) => scopedTx.auditLog.create({ data: params }));
    }
  } catch (err) {
    console.error("Failed to write audit log:", err);
  }
}
