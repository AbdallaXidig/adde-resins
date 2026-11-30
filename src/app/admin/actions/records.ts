"use server";
// Delete actions for records that had none. Each refuses when deleting would break invoices,
// stock or history, and says what to do instead.
import { prisma } from "@/lib/db";
import { audit, requirePermission } from "@/lib/auth";
import { done, fail, str } from "@/lib/admin-helpers";

const plural = (n: number, one: string) => `${n} ${one}${n === 1 ? "" : "s"}`;

export async function deleteCustomer(f: FormData) {
  const user = await requirePermission("customers", "delete");
  const id = str(f, "id", 40);
  const c = await prisma.customer.findUnique({ where: { id }, include: { _count: { select: { rfqs: true, orders: true, salesDocuments: true } } } });
  if (!c) fail(f, "Customer not found.", "/admin/customers");
  const { rfqs, orders, salesDocuments } = c._count;
  if (rfqs || orders || salesDocuments) {
    const has = [salesDocuments && plural(salesDocuments, "quotation/invoice"), orders && plural(orders, "order"), rfqs && plural(rfqs, "quotation request")].filter(Boolean).join(", ");
    fail(f, `${c.name} has ${has}, so the customer is kept for your records. Delete those first if they were mistakes.`);
  }
  await prisma.customer.delete({ where: { id } });
  await audit(user.id, "delete", "Customer", id, { name: c.name });
  done("/admin/customers", `Customer ${c.name} deleted`);
}

export async function deleteSupplier(f: FormData) {
  const user = await requirePermission("purchases", "delete");
  const id = str(f, "id", 40);
  const s = await prisma.supplier.findUnique({ where: { id }, include: { _count: { select: { purchases: true } } } });
  if (!s) fail(f, "Supplier not found.", "/admin/suppliers");
  if (s._count.purchases) fail(f, `${s.name} has ${plural(s._count.purchases, "purchase")}, so it is kept for your records. Untick "Active" to hide it instead.`);
  await prisma.supplier.delete({ where: { id } });
  await audit(user.id, "delete", "Supplier", id, { name: s.name });
  done("/admin/suppliers", `Supplier ${s.name} deleted`);
}

export async function deleteAccount(f: FormData) {
  const user = await requirePermission("accounting", "delete");
  const id = str(f, "id", 40);
  const a = await prisma.moneyAccount.findUnique({ where: { id }, include: { _count: { select: { payments: true, expenses: true } } } });
  if (!a) fail(f, "Account not found.", "/admin/accounting/accounts");
  const used = a._count.payments + a._count.expenses;
  if (used) fail(f, `${a.name} is used by ${plural(used, "payment or expense")}, so deleting it would change your balances. Untick "Active" to hide it instead.`);
  await prisma.moneyAccount.delete({ where: { id } });
  await audit(user.id, "delete", "MoneyAccount", id, { name: a.name });
  done("/admin/accounting/accounts", `Account ${a.name} deleted`);
}

export async function deleteResearch(f: FormData) {
  const user = await requirePermission("research", "delete");
  const id = str(f, "id", 40);
  const e = await prisma.researchEntry.delete({ where: { id } }).catch(() => null);
  if (!e) fail(f, "Research entry not found.", "/admin/research");
  await audit(user.id, "delete", "ResearchEntry", id, { title: e.title });
  done("/admin/research", "Research entry deleted");
}

export async function deleteRfq(f: FormData) {
  const user = await requirePermission("rfqs", "delete");
  const id = str(f, "id", 40);
  const r = await prisma.rfq.delete({ where: { id } }).catch(() => null);
  if (!r) fail(f, "Quotation request not found.", "/admin/rfqs");
  await audit(user.id, "delete", "Rfq", id, { reference: r.reference });
  done("/admin/rfqs", `${r.reference} deleted`);
}

export async function deleteOrder(f: FormData) {
  const user = await requirePermission("orders", "delete");
  const id = str(f, "id", 40);
  const o = await prisma.order.findUnique({ where: { id } });
  if (!o) fail(f, "Order not found.", "/admin/orders");
  if (o.stockCommitted) fail(f, "This order has taken stock. Set its status to Cancelled first, so the stock is returned, then delete it.");
  await prisma.order.delete({ where: { id } });
  await audit(user.id, "delete", "Order", id, { reference: o.reference });
  done("/admin/orders", `${o.reference} deleted`);
}

export async function deleteInquiry(f: FormData) {
  const user = await requirePermission("inquiries", "delete");
  const id = str(f, "id", 40);
  const q = await prisma.inquiry.delete({ where: { id } }).catch(() => null);
  if (!q) fail(f, "Inquiry not found.", "/admin/inquiries");
  await audit(user.id, "delete", "Inquiry", id, { reference: q.reference });
  done("/admin/inquiries", `${q.reference} deleted`);
}

export async function deleteUser(f: FormData) {
  const actor = await requirePermission("users");
  const id = str(f, "id", 40);
  const back = "/admin/users";
  if (id === actor.id) fail(null, "You cannot delete your own account.", back);
  const u = await prisma.user.findUnique({ where: { id } });
  if (!u) fail(null, "User not found.", back);
  if (u.role === "SUPER_ADMIN" && (await prisma.user.count({ where: { role: "SUPER_ADMIN", active: true, id: { not: id } } })) === 0) {
    fail(null, "At least one active super admin is required.", back);
  }
  // Keep the names on records this person worked on: anyone with history is deactivated, not deleted.
  const [worked, changed] = await Promise.all([
    prisma.auditLog.count({ where: { userId: id, action: { not: "login" } } }),
    prisma.statusEvent.count({ where: { userId: id } }),
  ]);
  if (worked + changed > 0) {
    await prisma.user.update({ where: { id }, data: { active: false, sessionVersion: { increment: 1 } } });
    await audit(actor.id, "deactivate", "User", id, { email: u.email });
    done(back, `${u.email} has worked on records, so the account was deactivated instead of deleted. They can no longer sign in.`);
  }
  await prisma.user.delete({ where: { id } });
  await audit(actor.id, "delete", "User", id, { email: u.email });
  done(back, `${u.email} deleted`);
}
