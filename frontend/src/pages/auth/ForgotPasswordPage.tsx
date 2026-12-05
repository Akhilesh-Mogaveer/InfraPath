import { useState } from "react";
import { Link } from "react-router-dom";
import { AUTH_INPUT, AuthError, AuthField, AuthSplitShell, AuthTitle, SubmitButton } from "../../components/auth/AuthSplitShell";
import { useAuthStore } from "../../lib/authStore";

export function ForgotPasswordPage() {
  const reset = useAuthStore((s) => s.requestPasswordReset);
  const [email, setEmail] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [done, setDone] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setBusy(true);
    const r = await reset(email);
    setBusy(false);
    if (r.ok) setDone(r.message); else setError(r.error);
  };

  return (
    <AuthSplitShell>
      <AuthTitle title="Reset your password" sub="Enter the email address on your account." />
      {done ? (
        <div role="status" className="p-4 rounded-md bg-accent-soft text-sm text-accent-2">{done}</div>
      ) : (
        <form onSubmit={submit} className="flex flex-col gap-4" noValidate>
          <AuthError text={error} />
          <AuthField id="f-email" label="Email"><input id="f-email" type="email" required value={email} onChange={(e) => setEmail(e.target.value)} className={AUTH_INPUT} /></AuthField>
          <SubmitButton busy={busy}>Check account</SubmitButton>
        </form>
      )}
      <p className="mt-8 pt-5 border-t border-rule text-sm text-muted">Remembered it? <Link to="/login" className="font-semibold text-accent hover:underline">Citizen sign-in</Link> or <Link to="/authority-login" className="font-semibold text-accent hover:underline">staff sign-in</Link></p>
    </AuthSplitShell>
  );
}
