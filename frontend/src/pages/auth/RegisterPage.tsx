import { useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { AUTH_INPUT, AuthError, AuthField, AuthSplitShell, AuthTitle, PasswordInput, SubmitButton, useAuthT } from "../../components/auth/AuthSplitShell";
import { trError } from "../../lib/i18n";
import { useAuthStore } from "../../lib/authStore";

export function RegisterPage() {
  return <AuthSplitShell citizen><RegisterForm /></AuthSplitShell>;
}

function RegisterForm() {
  const t = useAuthT();
  const nav = useNavigate();
  const register = useAuthStore((s) => s.registerCitizen);
  const [f, setF] = useState({ name: "", email: "", phone: "", password: "", confirm: "" });
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const set = (k: keyof typeof f) => (e: React.ChangeEvent<HTMLInputElement>) => setF((x) => ({ ...x, [k]: e.target.value }));

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    if (f.password !== f.confirm) return setError(t("rg.mismatch"));
    setBusy(true);
    const r = await register(f.name, f.email, f.phone, f.password);
    setBusy(false);
    if (!r.ok) return setError(r.error);
    nav("/citizen", { replace: true });
  };

  return (
    <>
      <AuthTitle title={t("rg.title")} sub={t("rg.sub")} />
      <form onSubmit={submit} className="flex flex-col gap-4" noValidate>
        <AuthError text={error && trError(t, error)} />
        <AuthField id="r-name" label={t("rg.name")}><input id="r-name" required autoComplete="name" value={f.name} onChange={set("name")} className={AUTH_INPUT} /></AuthField>
        <AuthField id="r-email" label={t("au.email")}><input id="r-email" type="email" required autoComplete="email" value={f.email} onChange={set("email")} className={AUTH_INPUT} /></AuthField>
        <AuthField id="r-phone" label={t("rg.phone")}><input id="r-phone" type="tel" autoComplete="tel" value={f.phone} onChange={set("phone")} className={AUTH_INPUT} /></AuthField>
        <AuthField id="r-pass" label={t("rg.pass")}>
          <PasswordInput id="r-pass" value={f.password} onChange={(v) => setF((x) => ({ ...x, password: v }))} autoComplete="new-password" />
        </AuthField>
        <AuthField id="r-confirm" label={t("rg.pass2")}>
          <PasswordInput id="r-confirm" value={f.confirm} onChange={(v) => setF((x) => ({ ...x, confirm: v }))} autoComplete="new-password" />
        </AuthField>
        <SubmitButton busy={busy}>{t("rg.submit")}</SubmitButton>
      </form>
      <p className="mt-8 pt-5 border-t border-rule text-sm text-muted">{t("rg.haveQ")} <Link to="/login" className="font-semibold text-accent hover:underline">{t("au.signin")}</Link></p>
    </>
  );
}
