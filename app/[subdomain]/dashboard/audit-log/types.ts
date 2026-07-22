import type { AuditAction } from "@prisma/client";

export type AuditLogRow = {
  id: string;
  action: AuditAction;
  description: string;
  entityType: string | null;
  createdAt: string;
  actorName: string | null;
  actorEmail: string | null;
};

export const AUDIT_ACTION_LABELS: Record<AuditAction, string> = {
  LOGIN: "Login",
  LOGOUT: "Logout",
  TEAM_MEMBER_ADDED: "Team member added",
  TEAM_MEMBER_ROLE_CHANGED: "Role changed",
  TEAM_MEMBER_DEACTIVATED: "Team member deactivated",
  TEAM_MEMBER_REACTIVATED: "Team member reactivated",
  BUSINESS_PROFILE_UPDATED: "Business profile updated",
  CUSTOMER_CREATED: "Customer added",
  CUSTOMER_UPDATED: "Customer updated",
  CUSTOMER_DEACTIVATED: "Customer removed",
  INVENTORY_ITEM_CREATED: "Inventory item added",
  STOCK_ADJUSTED: "Stock adjusted",
  STOCK_RECEIVED: "Stock received",
  INVOICE_CREATED: "Invoice created",
  INVOICE_CANCELLED: "Invoice cancelled",
  PAYMENT_RECORDED: "Payment recorded",
  SUPPLIER_CREATED: "Supplier added",
  SUPPLIER_UPDATED: "Supplier updated",
  SUPPLIER_DEACTIVATED: "Supplier removed",
  PASSWORD_CHANGED: "Password changed",
  TEAM_MEMBER_PASSWORD_RESET: "Team member password reset",
  SESSION_REVOKED: "Session signed out",
  INVOICE_LINK_SENT: "Invoice link sent",
  TENANT_ACTIVATED: "Shop reactivated",
  TENANT_DEACTIVATED: "Shop deactivated",
  SUPERADMIN_PASSWORD_RESET: "Password reset by platform admin",
  TENANT_CREATED_BY_ADMIN: "Shop created by platform admin",
  SUPERADMIN_IMPERSONATION_STARTED: "Platform admin logged in as a team member",
  SUPERADMIN_IMPERSONATION_ENDED: "Platform admin ended impersonation",
};
