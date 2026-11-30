import { AuthShell } from "@/components/admin/AuthShell";
import { ForgotForm } from "@/components/admin/PasswordForms";

export const metadata = { title: "Forgot password", robots: { index: false } };

export default function ForgotPage() {
  return (
    <AuthShell title="Forgot password" back={{ href: "/admin/login", label: "Back to sign in" }}>
      <p className="mt-3 text-center text-sm text-muted">Enter your staff email. We&apos;ll send a link to choose a new password.</p>
      <ForgotForm />
    </AuthShell>
  );
}
