import { useState } from "react";
import { Link, useLocation, useNavigate } from "react-router-dom";
import { AUTH_INPUT, AuthError, AuthField, AuthSplitShell, AuthTitle, DemoFill, PasswordInput, SubmitButton } from "../../components/auth/AuthSplitShell";
import { useAuthStore } from "../../lib/authStore";

export function LoginPage() {
  const nav = useNavigate();
  const loc = useLocation();
  const login = useAuthStore((s) => s.login);
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const from = (loc.state as { from?: string } | null)?.from;

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setBusy(true);
    const r = await login(email, password, "citizen");
    setBusy(false);
    if (!r.ok) return setError(r.error);
    nav(from?.startsWith("/citizen") ? from : "/citizen", { replace: true });
  };

  return (
    <AuthSplitShell>
      <AuthTitle title="Citizen sign-in" sub="Report a problem on your street and follow what the city does about it." />
      <form onSubmit={submit} className="flex flex-col gap-4" noValidate>
        <AuthError text={error} />
        <AuthField id="c-email" label="Email">
          <input id="c-email" type="email" required autoComplete="username" value={email} onChange={(e) => setEmail(e.target.value)} className={AUTH_INPUT} />
        </AuthField>
        <AuthField id="c-pass" label="Password">
          <PasswordInput id="c-pass" value={password} onChange={setPassword} />
        </AuthField>
        <div className="flex justify-end -mt-1"><Link to="/forgot-password" className="text-[13px] font-medium text-accent hover:underline">Forgot your password?</Link></div>
        <SubmitButton busy={busy}>Sign in</SubmitButton>
        <div className="flex flex-wrap items-center gap-2 pt-1">
          <span className="text-xs text-muted">No account to hand?</span>
          <DemoFill onClick={() => { setEmail("citizen@infrapath.demo"); setPassword("password123"); setError(null); }}>Use the demo citizen account</DemoFill>
        </div>
      </form>
      <div className="mt-8 pt-5 border-t border-rule flex flex-col gap-2 text-sm text-muted">
        <p>New here? <Link to="/register" className="font-semibold text-accent hover:underline">Create an account</Link></p>
        <p>Reporting without an account? <Link to="/report" className="font-semibold text-accent hover:underline">Send a quick report</Link></p>
        <p>Municipal staff? <Link to="/authority-login" className="font-semibold text-accent hover:underline">Staff sign-in</Link></p>
      </div>
    </AuthSplitShell>
  );
}
