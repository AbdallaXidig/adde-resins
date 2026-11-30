"use server";
import { headers } from "next/headers";
import { redirect } from "next/navigation";
import bcrypt from "bcryptjs";
import { prisma } from "@/lib/db";
import {
  audit, createResetLink, findResetToken, getCurrentUser, hashToken, isReusedPassword, login, logout,
  passwordProblem, RESET_MINUTES, setPassword,
} from "@/lib/auth";
import { mailConfigured, sendMail } from "@/lib/mail";
import { clientIp, rateLimit } from "@/lib/rate-limit";
import { randomBytes } from "node:crypto";

type State = { error: string; ok?: string };

export async function loginAction(_prev: State, form: FormData): Promise<State> {
  const ip = clientIp(await headers());
  if (!rateLimit(`login:${ip}`, 10, 15 * 60_000)) return { error: "Too many attempts. Please wait 15 minutes." };
  const email = String(form.get("email") ?? "").slice(0, 200);
  const password = String(form.get("password") ?? "").slice(0, 200);
  const result = await login(email, password);
  if (!result.ok) {
    return { error: result.error === "locked" ? "This account is temporarily locked after repeated failed attempts. Try again in 15 minutes." : "Email or password is incorrect." };
  }
  await audit(result.userId, "login", "User", result.userId, { ip });
  redirect("/admin");
}

export async function logoutAction() {
  await logout();
  redirect("/admin/login");
}

const SENT = "If that email belongs to a staff account, a reset link is on its way. Check your inbox, or ask your administrator for the link.";

/** Same answer whether or not the email exists, so this page can't be used to discover accounts. */
export async function forgotPasswordAction(_prev: State, form: FormData): Promise<State> {
  const ip = clientIp(await headers());
  const email = String(form.get("email") ?? "").trim().toLowerCase().slice(0, 200);
  if (!/^\S+@\S+\.\S+$/.test(email)) return { error: "Enter your email address." };
  if (!rateLimit(`forgot:${ip}`, 5, 15 * 60_000) || !rateLimit(`forgot:${email}`, 3, 60 * 60_000)) return { error: "", ok: SENT };

  const user = await prisma.user.findUnique({ where: { email } });
  if (!user || !user.active) {
    await bcrypt.compare("x", "$2b$12$CwTycUXWue0Thq9StjUM0uJ8Y0mXQXo7iIY0z7o0kRrJp7mUe4v6a"); // similar timing either way
    return { error: "", ok: SENT };
  }

  if (mailConfigured()) {
    const link = await createResetLink(user.id, "email", ip);
    const sent = await sendMail(user.email, "Reset your Adde General staff password", [
      `Hello ${user.name},`,
      "",
      "Someone asked to reset the password for your Adde General staff account.",
      `To choose a new password, open this link within ${RESET_MINUTES} minutes. It works only once:`,
      link,
      "",
      "If you didn't ask for this, ignore this email. Your password stays the same.",
    ].join("\n"));
    if (sent) {
      await audit(user.id, "reset-request", "User", user.id, { ip, delivery: "email" });
      return { error: "", ok: SENT };
    }
  }
  // No email service (or it failed): record the request so a super admin sees it on the Users page.
  await prisma.passwordReset.deleteMany({ where: { userId: user.id, usedAt: null } });
  await prisma.passwordReset.create({
    data: { userId: user.id, tokenHash: hashToken(randomBytes(32).toString("base64url")), expiresAt: new Date(Date.now() + 24 * 3600_000), delivery: "pending", ip },
  });
  await audit(user.id, "reset-request", "User", user.id, { ip, delivery: "admin" });
  return { error: "", ok: SENT };
}

export async function resetPasswordAction(_prev: State, form: FormData): Promise<State> {
  const ip = clientIp(await headers());
  if (!rateLimit(`reset:${ip}`, 10, 15 * 60_000)) return { error: "Too many attempts. Please wait 15 minutes." };
  const token = String(form.get("token") ?? "").slice(0, 100);
  const password = String(form.get("password") ?? "");
  const confirm = String(form.get("confirm") ?? "");
  const reset = await findResetToken(token);
  if (!reset) return { error: "This link has expired or was already used. Ask for a new one." };
  if (password !== confirm) return { error: "The two passwords don't match." };
  const problem = passwordProblem(password, reset.user.email);
  if (problem) return { error: problem };
  if (await isReusedPassword(reset.user, password)) return { error: "You used that password before. Choose a new one." };
  // Mark used first, so the same link can't be used twice even by two requests at once.
  const claimed = await prisma.passwordReset.updateMany({ where: { id: reset.id, usedAt: null }, data: { usedAt: new Date() } });
  if (claimed.count !== 1) return { error: "This link has expired or was already used. Ask for a new one." };
  await setPassword(reset.user, password);
  await audit(reset.user.id, "password-reset", "User", reset.user.id, { ip });
  redirect("/admin/login?reset=1");
}

export async function changePasswordAction(_prev: State, form: FormData): Promise<State> {
  const user = await getCurrentUser();
  if (!user) redirect("/admin/login");
  const ip = clientIp(await headers());
  if (!rateLimit(`change:${user.id}`, 5, 15 * 60_000)) return { error: "Too many attempts. Please wait 15 minutes." };
  const current = String(form.get("current") ?? "").slice(0, 200);
  const password = String(form.get("password") ?? "");
  const confirm = String(form.get("confirm") ?? "");
  if (!(await bcrypt.compare(current, user.passwordHash))) return { error: "Your current password is incorrect." };
  if (password !== confirm) return { error: "The two new passwords don't match." };
  const problem = passwordProblem(password, user.email);
  if (problem) return { error: problem };
  if (await isReusedPassword(user, password)) return { error: "You used that password before. Choose a new one." };
  await setPassword(user, password);
  await audit(user.id, "password-change", "User", user.id, { ip });
  redirect("/admin/login?changed=1");
}
