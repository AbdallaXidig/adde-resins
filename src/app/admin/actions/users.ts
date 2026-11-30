"use server";
import type { Role } from "@prisma/client";
import { prisma } from "@/lib/db";
import { audit, createResetLink, hashPassword, isReusedPassword, passwordProblem, requirePermission, setPassword } from "@/lib/auth";
import { cleanPermissions } from "@/lib/permissions";
import { done, fail, str } from "@/lib/admin-helpers";
import { redirect } from "next/navigation";
import { cookies } from "next/headers";

const ROLES: Role[] = ["SUPER_ADMIN", "MANAGER", "SALES", "CONTENT", "ACCOUNTANT"];
const BACK = "/admin/users";
const EMAIL = /^[^\s@<>"']+@[^\s@<>"']+\.[^\s@<>"']+$/;

function checkPassword(p: string, email: string) {
  const problem = passwordProblem(p, email);
  if (problem) fail(null, `Password: ${problem}`, BACK);
}

const pickedPermissions = (f: FormData, role: Role) => cleanPermissions(role, f.getAll("perm").map(String));

export async function createUser(f: FormData) {
  const actor = await requirePermission("users");
  const email = str(f, "email", 200).toLowerCase();
  const name = str(f, "name", 120);
  const role = str(f, "role") as Role;
  const password = String(f.get("password") ?? "");
  if (!EMAIL.test(email) || !name || !ROLES.includes(role)) fail(null, "Enter a name, valid email and role.", BACK);
  checkPassword(password, email);
  if (await prisma.user.findUnique({ where: { email } })) fail(null, "A user with that email already exists.", BACK);
  const permissions = pickedPermissions(f, role);
  const user = await prisma.user.create({ data: { email, name, role, permissions, passwordHash: await hashPassword(password) } });
  await audit(actor.id, "create", "User", user.id, { email, role, permissions });
  done(BACK, `User ${email} created`);
}

async function superAdminsLeft(excludingId: string) {
  return prisma.user.count({ where: { role: "SUPER_ADMIN", active: true, id: { not: excludingId } } });
}

export async function updateUser(f: FormData) {
  const actor = await requirePermission("users");
  const id = str(f, "id", 40);
  const role = str(f, "role") as Role;
  const active = f.get("active") === "on";
  if (!ROLES.includes(role)) fail(null, "Invalid role.", BACK);
  const target = await prisma.user.findUnique({ where: { id } });
  if (!target) fail(null, "User not found.", BACK);
  if (id === actor.id && (!active || role !== target.role)) fail(null, "You cannot change your own role or deactivate yourself.", BACK);
  if (target.role === "SUPER_ADMIN" && (role !== "SUPER_ADMIN" || !active) && (await superAdminsLeft(id)) === 0) {
    fail(null, "At least one active super admin is required.", BACK);
  }
  const name = str(f, "name", 120) || target.name;
  const email = (str(f, "email", 200) || target.email).toLowerCase();
  if (!EMAIL.test(email)) fail(null, "Enter a valid email.", BACK);
  if (email !== target.email && (await prisma.user.findUnique({ where: { email } }))) fail(null, "Another user already has that email.", BACK);
  const permissions = f.get("_perms") ? pickedPermissions(f, role) : target.permissions;
  const password = String(f.get("password") ?? "");
  if (password) {
    checkPassword(password, email);
    if (await isReusedPassword(target, password)) fail(null, "That password was used before. Choose a new one.", BACK);
  }
  // Role, active and email changes sign the person out everywhere; area changes apply on their next click.
  const signOut = role !== target.role || active !== target.active || email !== target.email;
  await prisma.user.update({
    where: { id },
    data: { name, email, role, active, permissions, ...(signOut ? { sessionVersion: { increment: 1 }, sessionId: null } : {}) },
  });
  if (password) await setPassword(target, password);
  await audit(actor.id, "update", "User", id, { name, email, role, active, permissions, passwordReset: !!password });
  done(BACK, `${target.email} updated`);
}

/** Signs a person out of every device without changing anything else. */
export async function signOutUser(f: FormData) {
  const actor = await requirePermission("users");
  const id = str(f, "id", 40);
  const u = await prisma.user.update({ where: { id }, data: { sessionId: null, sessionVersion: { increment: 1 } } }).catch(() => null);
  if (!u) fail(null, "User not found.", BACK);
  await audit(actor.id, "sign-out", "User", id, { email: u.email });
  if (id === actor.id) redirect("/admin/login");
  done(BACK, `${u.email} was signed out`);
}

/**
 * For when no email service is set up: makes a one-time reset link the super admin can send
 * to the person on WhatsApp. The link is shown once and works for 30 minutes.
 */
export async function makeResetLink(f: FormData) {
  const actor = await requirePermission("users");
  const id = str(f, "id", 40);
  const u = await prisma.user.findUnique({ where: { id } });
  if (!u || !u.active) fail(null, "That user can't sign in, so no link was made.", BACK);
  const link = await createResetLink(u.id, "admin");
  await audit(actor.id, "reset-link", "User", id, { email: u.email });
  // Shown once on the Users page from a short-lived cookie, so the link never appears in an address or a log.
  (await cookies()).set("adde_reset_link", JSON.stringify({ link, email: u.email }), {
    httpOnly: true, sameSite: "strict", secure: process.env.NODE_ENV === "production", path: "/admin/users", maxAge: 120,
  });
  redirect(BACK);
}
