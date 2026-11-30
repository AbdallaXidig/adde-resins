import { cookies } from "next/headers";
import { prisma } from "@/lib/db";
import { requirePermission } from "@/lib/auth";
import { mailConfigured } from "@/lib/mail";
import { PERMISSIONS, PERMISSION_LABELS, ROLE_DEFAULTS, ROLE_LABELS, ROLE_SUMMARY } from "@/lib/permissions";
import { createUser, makeResetLink, signOutUser, updateUser } from "../../actions/users";
import { deleteUser } from "../../actions/records";
import { DeleteForm } from "@/components/admin/DeleteForm";
import { RolePermissions } from "@/components/admin/RolePermissions";
import { Flash, type FlashParams } from "@/components/admin/Flash";
import { PageHeader, Panel, fmtDate } from "@/components/admin/ui";
import type { Role } from "@prisma/client";

export const metadata = { title: "Users & roles" };
const ROLES = Object.keys(ROLE_LABELS) as Role[];

function readLink(raw: string | undefined): { link: string; email: string } | null {
  try {
    const v = raw ? JSON.parse(raw) : null;
    return typeof v?.link === "string" && v.link.includes("/admin/reset?token=") && typeof v.email === "string" ? v : null;
  } catch {
    return null;
  }
}

export default async function Users({ searchParams }: { searchParams: FlashParams }) {
  const me = await requirePermission("users");
  const sp = await searchParams;
  const [users, requests] = await Promise.all([
    prisma.user.findMany({ orderBy: { createdAt: "asc" } }),
    prisma.passwordReset.findMany({ where: { delivery: "pending", usedAt: null, expiresAt: { gt: new Date(Date.now() - 24 * 3600_000) } }, include: { user: { select: { id: true, name: true, email: true } } }, orderBy: { createdAt: "desc" } }),
  ]);
  const fresh = readLink((await cookies()).get("adde_reset_link")?.value);
  const emailOn = mailConfigured();
  return (
    <>
      <Flash saved={sp.saved} error={sp.error} />
      <PageHeader title="Users & roles" text="Each person can be signed in on one device at a time. Choose a role, then tick or untick the areas that person may use." />

      {fresh && (
        <div className="card mb-4 border-2 border-gold p-4 text-sm">
          <p className="font-semibold">Password reset link for {fresh.email}</p>
          <p className="mt-1 text-muted">Send it to them privately (for example on WhatsApp). It works once, for 30 minutes. It is shown only for the next 2 minutes.</p>
          <input readOnly value={fresh.link} className="field mt-2 font-mono text-xs" aria-label="Reset link" />
        </div>
      )}

      {requests.length > 0 && (
        <Panel title="Password reset requests">
          <p className="mb-3 text-sm text-muted">These people used &ldquo;Forgot password&rdquo;. {emailOn ? "" : "Email isn't set up, so make a link and send it to them yourself."}</p>
          <ul className="space-y-2">
            {requests.map((r) => (
              <li key={r.id} className="flex flex-wrap items-center justify-between gap-2 text-sm">
                <span><strong>{r.user.name}</strong> ({r.user.email}), {fmtDate(r.createdAt)}</span>
                <form action={makeResetLink}><input type="hidden" name="id" value={r.user.id} /><button type="submit" className="btn btn-outline text-sm">Make reset link</button></form>
              </li>
            ))}
          </ul>
        </Panel>
      )}

      <div className="mt-4 space-y-3">
        {users.map((u) => (
          <div key={u.id} className="card p-4">
            <form action={updateUser} className="space-y-3">
              <input type="hidden" name="id" value={u.id} />
              <div className="grid items-end gap-3 md:grid-cols-[1fr_1.3fr_1.2fr_auto_auto]">
                <label className="text-sm"><span className="field-label">Name{u.id === me.id && <span className="chip ms-2">you</span>}</span><input name="name" required maxLength={120} defaultValue={u.name} className="field" /></label>
                <label className="text-sm"><span className="field-label">Email (sign-in)</span><input name="email" type="email" required maxLength={200} defaultValue={u.email} className="field" /></label>
                <label className="text-sm"><span className="field-label">New password</span><input name="password" type="password" minLength={10} maxLength={128} autoComplete="new-password" placeholder="Leave empty to keep" className="field" /></label>
                <label className="flex min-h-11 items-center gap-2 text-sm"><input type="checkbox" name="active" defaultChecked={u.active} disabled={u.id === me.id} /> Active{u.id === me.id && <input type="hidden" name="active" value="on" />}</label>
                <button type="submit" className="btn btn-primary">Save</button>
              </div>
              <RolePermissions role={u.role} permissions={u.permissions} disabled={u.id === me.id} />
            </form>
            <div className="mt-3 flex flex-wrap items-center justify-between gap-3 text-xs text-muted">
              <span>Last sign-in {fmtDate(u.lastLoginAt)}{u.sessionId ? " · signed in now" : ""}{u.passwordChangedAt ? ` · password changed ${fmtDate(u.passwordChangedAt)}` : ""}</span>
              <span className="flex flex-wrap items-center gap-3">
                {u.active && <form action={makeResetLink}><input type="hidden" name="id" value={u.id} /><button type="submit" className="underline">Make reset link</button></form>}
                {u.sessionId && <form action={signOutUser}><input type="hidden" name="id" value={u.id} /><button type="submit" className="underline">Sign out everywhere</button></form>}
                {u.id !== me.id && <DeleteForm action={deleteUser} id={u.id} back="/admin/users" what={`user ${u.email}`} label="Delete user" />}
              </span>
            </div>
          </div>
        ))}
      </div>

      <div className="mt-8 grid gap-6 xl:grid-cols-2">
        <Panel title="Add user">
          <form action={createUser} className="space-y-3">
            <div className="grid gap-3 sm:grid-cols-2">
              <input name="name" required maxLength={120} placeholder="Full name" aria-label="Full name" className="field" />
              <input name="email" type="email" required maxLength={200} placeholder="Email" aria-label="Email" className="field" />
              <input name="password" type="password" required minLength={10} maxLength={128} autoComplete="new-password" placeholder="Temporary password (10+, letters and numbers)" aria-label="Temporary password" className="field sm:col-span-2" />
            </div>
            <RolePermissions role="SALES" permissions={ROLE_DEFAULTS.SALES} />
            <button type="submit" className="btn btn-primary w-full">Create user</button>
          </form>
        </Panel>
        <Panel title="What each role starts with">
          <div className="overflow-x-auto"><table className="admin-table text-xs">
            <thead><tr><th>Area</th>{ROLES.map((r) => <th key={r}>{ROLE_LABELS[r]}</th>)}</tr></thead>
            <tbody>{PERMISSIONS.map((p) => <tr key={p}><td>{PERMISSION_LABELS[p]}</td>{ROLES.map((r) => <td key={r}>{ROLE_DEFAULTS[r].includes(p) ? "✓" : ""}</td>)}</tr>)}</tbody>
          </table></div>
          <ul className="mt-4 space-y-1.5 text-sm">{ROLES.map((r) => <li key={r}><strong>{ROLE_LABELS[r]}:</strong> <span className="text-muted">{ROLE_SUMMARY[r]}</span></li>)}</ul>
          <p className="mt-3 text-xs text-muted">Users and Backup &amp; restore are for super admins only, because whoever has them could give themselves every other area.</p>
        </Panel>
      </div>
    </>
  );
}
