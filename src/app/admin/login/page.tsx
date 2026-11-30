import { redirect } from "next/navigation";
import { getCurrentUser } from "@/lib/auth";
import { AuthShell } from "@/components/admin/AuthShell";
import { LoginForm } from "@/components/admin/LoginForm";

export const metadata = { title: "Sign in" };

const NOTICES: Record<string, string> = {
  ended: "You were signed out. Your account was signed in on another device, or your access changed.",
  reset: "Your new password is saved. Sign in with it now.",
  changed: "Your password was changed and every device was signed out. Sign in with the new password.",
};

export default async function LoginPage({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }) {
  if (await getCurrentUser()) redirect("/admin");
  const sp = await searchParams;
  const notice = Object.keys(NOTICES).find((k) => sp[k] === "1");
  return (
    <AuthShell title="Staff sign in">
      {notice && <p role="status" className="mt-4 rounded-lg bg-sand px-3 py-2 text-sm">{NOTICES[notice]}</p>}
      <LoginForm />
      <p className="mt-4 text-center text-sm"><a href="/admin/forgot" className="text-brown underline">Forgot password?</a></p>
    </AuthShell>
  );
}
