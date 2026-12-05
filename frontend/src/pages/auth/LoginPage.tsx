import { useState } from "react";
import { Link, useLocation, useNavigate } from "react-router-dom";
import { AUTH_INPUT, AuthError, AuthField, AuthSplitShell, AuthTitle, DemoFill, PasswordInput, SubmitButton, useAuthT } from "../../components/auth/AuthSplitShell";
import { trError } from "../../lib/i18n";
import { useAuthStore } from "../../lib/authStore";

export function LoginPage() {
  return <AuthSplitShell citizen><LoginForm /></AuthSplitShell>;
}

function LoginForm() {
  const t = useAuthT();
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
    <>
      <AuthTitle title={t("au.title")} sub={t("au.sub")} />
      <form onSubmit={submit} className="flex flex-col gap-4" noValidate>
        <AuthError text={error && trError(t, error)} />
        <AuthField id="c-email" label={t("au.email")}>
          <input id="c-email" type="email" required autoComplete="username" value={email} onChange={(e) => setEmail(e.target.value)} className={AUTH_INPUT} />
        </AuthField>
        <AuthField id="c-pass" label={t("au.password")}>
          <PasswordInput id="c-pass" value={password} onChange={setPassword} />
        </AuthField>
        <div className="flex justify-end -mt-1"><Link to="/forgot-password" className="text-[13px] font-medium text-accent hover:underline">{t("au.forgot")}</Link></div>
        <SubmitButton busy={busy}>{t("au.signin")}</SubmitButton>
        <div className="flex flex-wrap items-center gap-2 pt-1">
          <span className="text-xs text-muted">{t("au.demoQ")}</span>
          <DemoFill onClick={() => { setEmail("citizen@infrapath.demo"); setPassword("password123"); setError(null); }}>{t("au.demo")}</DemoFill>
        </div>
      </form>
      <div className="mt-8 pt-5 border-t border-rule flex flex-col gap-2 text-sm text-muted">
        <p>{t("au.newQ")} <Link to="/register" className="font-semibold text-accent hover:underline">{t("au.create")}</Link></p>
        <p>{t("au.quickQ")} <Link to="/report" className="font-semibold text-accent hover:underline">{t("au.quick")}</Link></p>
        <p>{t("au.statusQ")} <Link to="/status" className="font-semibold text-accent hover:underline">{t("cs.link")}</Link></p>
        <p>{t("au.staffQ")} <Link to="/authority-login" className="font-semibold text-accent hover:underline">{t("au.staff")}</Link></p>
      </div>
    </>
  );
}
