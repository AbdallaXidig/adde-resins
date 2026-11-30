import { findResetToken } from "@/lib/auth";
import { AuthShell } from "@/components/admin/AuthShell";
import { ResetForm } from "@/components/admin/PasswordForms";

// The token is in the address, so never send it on to another site.
export const metadata = { title: "Choose a new password", robots: { index: false }, referrer: "no-referrer" };

export default async function ResetPage({ searchParams }: { searchParams: Promise<{ token?: string }> }) {
  const { token = "" } = await searchParams;
  const reset = typeof token === "string" ? await findResetToken(token) : null;
  return (
    <AuthShell title="Choose a new password" back={{ href: "/admin/login", label: "Back to sign in" }}>
      {reset ? (
        <>
          <p className="mt-3 text-center text-sm text-muted">For {reset.user.email}</p>
          <ResetForm token={token} />
        </>
      ) : (
        <p className="mt-6 text-center text-sm">This link has expired or was already used. <a href="/admin/forgot" className="text-brown underline">Ask for a new one</a>.</p>
      )}
    </AuthShell>
  );
}
