import type { Role } from "@prisma/client";

export const PERMISSIONS = [
  "dashboard", "products", "categories", "inventory", "pricing", "customers", "orders",
  "rfqs", "inquiries", "sales", "payments", "purchases", "accounting", "content", "reports", "research",
  "delete", "settings", "users", "backup",
] as const;
export type Permission = (typeof PERMISSIONS)[number];

/** Areas only a super admin can ever have: whoever holds them could give themselves everything else. */
export const SUPER_ADMIN_ONLY: readonly Permission[] = ["users", "backup"];
/** Areas every signed-in person has, so they are not shown as tick boxes. */
export const ALWAYS: readonly Permission[] = ["dashboard"];

/** What each area lets a person do, shown next to the tick boxes on the Users page. */
export const PERMISSION_LABELS: Record<Permission, string> = {
  dashboard: "Dashboard",
  products: "Products",
  categories: "Categories",
  inventory: "Stock levels",
  pricing: "Set prices",
  customers: "Customers",
  orders: "Website orders",
  rfqs: "Quotation requests",
  inquiries: "Inquiries",
  sales: "Quotations & invoices",
  payments: "Record payments",
  purchases: "Suppliers & purchases",
  accounting: "Expenses, accounts & money reports",
  content: "Website text",
  reports: "Website reports",
  research: "Product research",
  delete: "Delete records",
  settings: "Settings",
  users: "Users (super admin only)",
  backup: "Backup & restore (super admin only)",
};

/** The areas a new user of each role starts with. The super admin can then tick or untick areas per person. */
export const ROLE_DEFAULTS: Record<Role, readonly Permission[]> = {
  SUPER_ADMIN: PERMISSIONS,
  MANAGER: ["dashboard", "products", "categories", "inventory", "pricing", "customers", "orders", "rfqs", "inquiries", "sales", "payments", "purchases", "accounting", "content", "reports", "research", "delete"],
  SALES: ["dashboard", "customers", "orders", "rfqs", "inquiries", "sales"],
  CONTENT: ["dashboard", "products", "categories", "content"],
  ACCOUNTANT: ["dashboard", "customers", "sales", "payments", "purchases", "accounting", "reports"],
};

export type PermissionHolder = { role: Role; permissions: readonly string[] };

/** Whether this person may use an area. Super admins can do everything; nobody else can manage users or backups. */
export function can(user: PermissionHolder, permission: Permission): boolean {
  if (user.role === "SUPER_ADMIN" || permission === "dashboard") return true; // everyone has a home page
  if (SUPER_ADMIN_ONLY.includes(permission)) return false;
  return user.permissions.includes(permission);
}

/** Keeps only real, allowed areas for a role (used when saving the tick boxes). */
export function cleanPermissions(role: Role, list: readonly string[]): Permission[] {
  if (role === "SUPER_ADMIN") return [...PERMISSIONS];
  const wanted = new Set(list);
  return PERMISSIONS.filter((p) => wanted.has(p) && !SUPER_ADMIN_ONLY.includes(p));
}

export const ROLE_LABELS: Record<Role, string> = {
  SUPER_ADMIN: "Super admin",
  MANAGER: "Manager",
  SALES: "Sales",
  CONTENT: "Content editor",
  ACCOUNTANT: "Accountant",
};

/** Plain-language summary shown on the Users page. */
export const ROLE_SUMMARY: Record<Role, string> = {
  SUPER_ADMIN: "Everything, including users, settings, the activity log and backups.",
  MANAGER: "Starts with catalogue, pricing, stock, website requests, sales, payments, purchases, accounting, website text, reports and deleting.",
  SALES: "Starts with website requests, customers, and quotations and invoices. Cannot record payments.",
  CONTENT: "Starts with products, categories and website text. No prices or finance.",
  ACCOUNTANT: "Starts with customers, quotations and invoices, purchases, payments, expenses, accounts and reports.",
};
