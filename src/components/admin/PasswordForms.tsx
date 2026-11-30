"use client";
import { useActionState } from "react";
import { changePasswordAction, forgotPasswordAction, resetPasswordAction } from "@/app/admin/actions/auth";

const Error = ({ text }: { text: string }) => (text ? <p role="alert" className="rounded-lg bg-[#f9e1e2] px-3 py-2 text-sm text-[#86141a]">{text}</p> : null);
const RULES = "At least 10 characters, with letters and numbers. You can't reuse an old password.";

export function ForgotForm() {
  const [state, action, pending] = useActionState(forgotPasswordAction, { error: "" });
  if (state.ok) return <p role="status" className="mt-6 rounded-lg bg-sand px-3 py-3 text-sm">{state.ok}</p>;
  return (
    <form action={action} className="mt-6 space-y-4">
      <div><label htmlFor="email" className="field-label">Your staff email</label><input id="email" name="email" type="email" required maxLength={200} autoComplete="username" className="field" /></div>
      <Error text={state.error} />
      <button type="submit" className="btn btn-primary w-full" disabled={pending}>{pending ? "Sending..." : "Send reset link"}</button>
    </form>
  );
}

export function ResetForm({ token }: { token: string }) {
  const [state, action, pending] = useActionState(resetPasswordAction, { error: "" });
  return (
    <form action={action} className="mt-6 space-y-4">
      <input type="hidden" name="token" value={token} />
      <div><label htmlFor="password" className="field-label">New password</label><input id="password" name="password" type="password" required minLength={10} maxLength={128} autoComplete="new-password" className="field" /></div>
      <div><label htmlFor="confirm" className="field-label">Type it again</label><input id="confirm" name="confirm" type="password" required minLength={10} maxLength={128} autoComplete="new-password" className="field" /></div>
      <p className="text-xs text-muted">{RULES}</p>
      <Error text={state.error} />
      <button type="submit" className="btn btn-primary w-full" disabled={pending}>{pending ? "Saving..." : "Save new password"}</button>
    </form>
  );
}

export function ChangePasswordForm() {
  const [state, action, pending] = useActionState(changePasswordAction, { error: "" });
  return (
    <form action={action} className="max-w-sm space-y-4">
      <div><label htmlFor="current" className="field-label">Current password</label><input id="current" name="current" type="password" required maxLength={200} autoComplete="current-password" className="field" /></div>
      <div><label htmlFor="password" className="field-label">New password</label><input id="password" name="password" type="password" required minLength={10} maxLength={128} autoComplete="new-password" className="field" /></div>
      <div><label htmlFor="confirm" className="field-label">Type the new password again</label><input id="confirm" name="confirm" type="password" required minLength={10} maxLength={128} autoComplete="new-password" className="field" /></div>
      <p className="text-xs text-muted">{RULES} Changing it signs you out, so sign in again with the new password.</p>
      <Error text={state.error} />
      <button type="submit" className="btn btn-primary" disabled={pending}>{pending ? "Saving..." : "Change password"}</button>
    </form>
  );
}
