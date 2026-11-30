import "server-only";
import { cache } from "react";
import { createHash, randomBytes } from "node:crypto";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { SignJWT, jwtVerify } from "jose";
import bcrypt from "bcryptjs";
import type { User } from "@prisma/client";
import { prisma } from "./db";
import { can, type Permission } from "./permissions";
import { SESSION_COOKIE } from "./session-constants";

const SESSION_HOURS = 12;
const MAX_FAILED = 5;
const LOCK_MINUTES = 15;
const PASSWORD_HISTORY = 5;
export const RESET_MINUTES = 30;

function secret() {
  const s = process.env.AUTH_SECRET;
  if (!s || s.length < 32) throw new Error("AUTH_SECRET must be set to at least 32 characters.");
  return new TextEncoder().encode(s);
}

export async function hashPassword(password: string) {
  return bcrypt.hash(password, 12);
}

export { passwordProblem } from "./password-rules";

/** True when the password matches the current one or one of the last few. */
export async function isReusedPassword(user: Pick<User, "passwordHash" | "previousHashes">, password: string) {
  for (const h of [user.passwordHash, ...user.previousHashes]) if (await bcrypt.compare(password, h)) return true;
  return false;
}

/**
 * Sets a new password: the old one stops working, it can't be chosen again,
 * and every device signed in to the account is signed out.
 */
export async function setPassword(user: Pick<User, "id" | "passwordHash" | "previousHashes">, password: string) {
  await prisma.user.update({
    where: { id: user.id },
    data: {
      passwordHash: await hashPassword(password),
      previousHashes: [user.passwordHash, ...user.previousHashes].slice(0, PASSWORD_HISTORY),
      passwordChangedAt: new Date(),
      failedLogins: 0,
      lockedUntil: null,
      sessionId: null,
      sessionVersion: { increment: 1 },
    },
  });
  await prisma.passwordReset.deleteMany({ where: { userId: user.id } });
}

export type LoginResult = { ok: true; userId: string } | { ok: false; error: "invalid" | "locked" };

// One error for unknown email and wrong password, and a hash comparison in both cases,
// so the response does not reveal which accounts exist.
const DUMMY_HASH = "$2b$12$CwTycUXWue0Thq9StjUM0uJ8Y0mXQXo7iIY0z7o0kRrJp7mUe4v6a";

const cookieOptions = () => ({
  httpOnly: true,
  sameSite: "strict" as const,
  secure: process.env.NODE_ENV === "production" && !process.env.NEXT_PUBLIC_SITE_URL?.startsWith("http://"),
  path: "/",
});

export async function login(email: string, password: string): Promise<LoginResult> {
  const user = await prisma.user.findUnique({ where: { email: email.toLowerCase().trim() } });
  const valid = await bcrypt.compare(password, user?.passwordHash ?? DUMMY_HASH);
  if (!user || !user.active) return { ok: false, error: "invalid" };
  if (user.lockedUntil && user.lockedUntil > new Date()) return { ok: false, error: "locked" };

  if (!valid) {
    const failed = user.failedLogins + 1;
    const locking = failed >= MAX_FAILED;
    await prisma.user.update({
      where: { id: user.id },
      data: {
        failedLogins: locking ? 0 : failed,
        lockedUntil: locking ? new Date(Date.now() + LOCK_MINUTES * 60_000) : null,
      },
    });
    return { ok: false, error: locking ? "locked" : "invalid" };
  }

  // A fresh session id replaces the old one, so any other device or browser using this account is signed out.
  const sid = randomBytes(24).toString("base64url");
  await prisma.user.update({
    where: { id: user.id },
    data: { failedLogins: 0, lockedUntil: null, lastLoginAt: new Date(), sessionId: sid },
  });

  const token = await new SignJWT({ v: user.sessionVersion, sid })
    .setProtectedHeader({ alg: "HS256" })
    .setSubject(user.id)
    .setIssuedAt()
    .setExpirationTime(`${SESSION_HOURS}h`)
    .sign(secret());

  (await cookies()).set(SESSION_COOKIE, token, { ...cookieOptions(), maxAge: SESSION_HOURS * 3600 });
  return { ok: true, userId: user.id };
}

/** Signs out here and ends the session on the server, so a copied cookie stops working too. */
export async function logout() {
  const user = await getCurrentUser();
  if (user) await prisma.user.update({ where: { id: user.id }, data: { sessionId: null } });
  (await cookies()).delete({ name: SESSION_COOKIE, path: "/" });
}

export const getCurrentUser = cache(async (): Promise<User | null> => {
  const token = (await cookies()).get(SESSION_COOKIE)?.value;
  if (!token) return null;
  try {
    const { payload } = await jwtVerify(token, secret(), { algorithms: ["HS256"] });
    if (!payload.sub || typeof payload.sid !== "string") return null;
    const user = await prisma.user.findUnique({ where: { id: payload.sub } });
    // Deactivating a user, changing their password or role, or a sign-in on another device ends this session.
    if (!user || !user.active || user.sessionVersion !== payload.v || !user.sessionId || user.sessionId !== payload.sid) return null;
    return user;
  } catch {
    return null;
  }
});

/** Use at the top of every admin page and server action. Pass several areas to require all of them. */
export async function requirePermission(...permissions: Permission[]): Promise<User> {
  const user = await getCurrentUser();
  if (!user) {
    const hadSession = (await cookies()).has(SESSION_COOKIE);
    redirect(hadSession ? "/admin/login?ended=1" : "/admin/login");
  }
  if (!permissions.every((p) => can(user, p))) redirect("/admin?denied=1");
  return user;
}

/** Any signed-in staff member, whatever their areas. */
export async function requireUser(): Promise<User> {
  return requirePermission();
}

export async function audit(userId: string | null, action: string, entity: string, entityId?: string, meta?: object) {
  await prisma.auditLog.create({ data: { userId, action, entity, entityId, meta: meta ?? undefined } });
}

// ---------- Forgot password ----------

export const hashToken = (token: string) => createHash("sha256").update(token).digest("hex");

/** Creates a one-time reset link valid for 30 minutes. Older unused links for this user stop working. */
export async function createResetLink(userId: string, delivery: "email" | "pending" | "admin", ip?: string) {
  const token = randomBytes(32).toString("base64url");
  await prisma.passwordReset.deleteMany({ where: { userId, usedAt: null } });
  await prisma.passwordReset.create({
    data: { userId, tokenHash: hashToken(token), expiresAt: new Date(Date.now() + RESET_MINUTES * 60_000), delivery, ip },
  });
  return `${siteUrl()}/admin/reset?token=${token}`;
}

/** The user a reset token belongs to, if it is still valid. */
export async function findResetToken(token: string) {
  if (!/^[A-Za-z0-9_-]{43}$/.test(token)) return null;
  const reset = await prisma.passwordReset.findUnique({ where: { tokenHash: hashToken(token) }, include: { user: true } });
  if (!reset || reset.usedAt || reset.expiresAt < new Date() || !reset.user.active) return null;
  return reset;
}

/** The site's own address, from settings rather than the request, so a forged Host header can't redirect reset links. */
export function siteUrl() {
  return (process.env.NEXT_PUBLIC_SITE_URL || "http://localhost:3100").replace(/\/+$/, "");
}
