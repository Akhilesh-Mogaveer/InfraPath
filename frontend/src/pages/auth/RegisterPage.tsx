import { useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { AUTH_INPUT, AuthError, AuthField, AuthSplitShell, AuthTitle, PasswordInput, SubmitButton } from "../../components/auth/AuthSplitShell";
import { useAuthStore } from "../../lib/authStore";

export function RegisterPage() {
  const nav = useNavigate();
  const register = useAuthStore((s) => s.registerCitizen);
  const [f, setF] = useState({ name: "", email: "", phone: "", password: "", confirm: "" });
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const set = (k: keyof typeof f) => (e: React.ChangeEvent<HTMLInputElement>) => setF((x) => ({ ...x, [k]: e.target.value }));

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    if (f.password !== f.confirm) return setError("The two passwords do not match.");
    setBusy(true);
    const r = await register(f.name, f.email, f.phone, f.password);
    setBusy(false);
    if (!r.ok) return setError(r.error);
    nav("/citizen", { replace: true });
  };

  return (
    <AuthSplitShell>
      <AuthTitle title="Create a citizen account" sub="Your reports stay linked to you, so you can see each one through to the repair." />
      <form onSubmit={submit} className="flex flex-col gap-4" noValidate>
        <AuthError text={error} />
        <AuthField id="r-name" label="Full name"><input id="r-name" required autoComplete="name" value={f.name} onChange={set("name")} className={AUTH_INPUT} /></AuthField>
        <AuthField id="r-email" label="Email"><input id="r-email" type="email" required autoComplete="email" value={f.email} onChange={set("email")} className={AUTH_INPUT} /></AuthField>
        <AuthField id="r-phone" label="Phone (optional)"><input id="r-phone" type="tel" autoComplete="tel" value={f.phone} onChange={set("phone")} className={AUTH_INPUT} /></AuthField>
        <AuthField id="r-pass" label="Password, at least 8 characters">
          <PasswordInput id="r-pass" value={f.password} onChange={(v) => setF((x) => ({ ...x, password: v }))} autoComplete="new-password" />
        </AuthField>
        <AuthField id="r-confirm" label="Password again">
          <PasswordInput id="r-confirm" value={f.confirm} onChange={(v) => setF((x) => ({ ...x, confirm: v }))} autoComplete="new-password" />
        </AuthField>
        <SubmitButton busy={busy}>Create account</SubmitButton>
      </form>
      <p className="mt-8 pt-5 border-t border-rule text-sm text-muted">Already registered? <Link to="/login" className="font-semibold text-accent hover:underline">Sign in</Link></p>
    </AuthSplitShell>
  );
}
