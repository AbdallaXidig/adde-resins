import { requireUser } from "@/lib/auth";
import { PERMISSION_LABELS, PERMISSIONS, ROLE_LABELS, can } from "@/lib/permissions";
import { ChangePasswordForm } from "@/components/admin/PasswordForms";
import { PageHeader, Panel, fmtDate } from "@/components/admin/ui";

export const metadata = { title: "My account" };

export default async function AccountPage() {
  const me = await requireUser();
  return (
    <>
      <PageHeader title="My account" text={`${me.name} · ${me.email} · ${ROLE_LABELS[me.role]}`} />
      <div className="grid gap-6 xl:grid-cols-2">
        <Panel title="Change password"><ChangePasswordForm /></Panel>
        <Panel title="What you can use">
          <ul className="grid gap-1 text-sm sm:grid-cols-2">{PERMISSIONS.filter((p) => can(me, p)).map((p) => <li key={p}>✓ {PERMISSION_LABELS[p]}</li>)}</ul>
          <p className="mt-4 text-xs text-muted">Last sign-in {fmtDate(me.lastLoginAt)}. You can be signed in on one device at a time: signing in somewhere else signs you out here.</p>
        </Panel>
      </div>
    </>
  );
}
