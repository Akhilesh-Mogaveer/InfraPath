import { useState } from "react";
import { Link } from "react-router-dom";
import { AUTH_INPUT, AuthError, AuthField, AuthSplitShell, AuthTitle, SubmitButton, useAuthT } from "../../components/auth/AuthSplitShell";
import { trError } from "../../lib/i18n";
import { useAuthStore } from "../../lib/authStore";

export function ForgotPasswordPage() {
  return <AuthSplitShell citizen><ForgotForm /></AuthSplitShell>;
}

function ForgotForm() {
  const t = useAuthT();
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
    <>
      <AuthTitle title={t("fp.title")} sub={t("fp.sub")} />
      {done ? (
        <div role="status" className="p-4 rounded-md bg-accent-soft text-sm text-accent-2">{t.lang === "en" ? done : t("fp.demo")}</div>
      ) : (
        <form onSubmit={submit} className="flex flex-col gap-4" noValidate>
          <AuthError text={error && trError(t, error)} />
          <AuthField id="f-email" label={t("au.email")}><input id="f-email" type="email" required value={email} onChange={(e) => setEmail(e.target.value)} className={AUTH_INPUT} /></AuthField>
          <SubmitButton busy={busy}>{t("fp.submit")}</SubmitButton>
        </form>
      )}
      <p className="mt-8 pt-5 border-t border-rule text-sm text-muted">{t("fp.rememberQ")} <Link to="/login" className="font-semibold text-accent hover:underline">{t("au.title")}</Link>, <Link to="/authority-login" className="font-semibold text-accent hover:underline">{t("au.staff")}</Link></p>
    </>
  );
}
