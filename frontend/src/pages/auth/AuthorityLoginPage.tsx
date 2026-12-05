import { LayoutGroup, motion } from "framer-motion";
import { useState } from "react";
import { Link, useLocation, useNavigate } from "react-router-dom";
import { AUTH_INPUT, AuthError, AuthField, AuthSplitShell, AuthTitle, DemoFill, PasswordInput, SubmitButton } from "../../components/auth/AuthSplitShell";
import { useAuthStore } from "../../lib/authStore";

type View = "engineer" | "commissioner";
const VIEWS: { id: View; label: string; note: string }[] = [
  { id: "engineer", label: "Engineer", note: "Opens on the briefing map" },
  { id: "commissioner", label: "Commissioner", note: "Opens on today's decisions" },
];

export function AuthorityLoginPage() {
  const nav = useNavigate();
  const loc = useLocation();
  const login = useAuthStore((s) => s.login);
  const [view, setView] = useState<View>("commissioner");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const from = (loc.state as { from?: string } | null)?.from;

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setBusy(true);
    const r = await login(email, password, "authority", view);
    setBusy(false);
    if (!r.ok) return setError(r.error);
    nav(from && !from.startsWith("/citizen") ? from : view === "engineer" ? "/" : "/today", { replace: true });
  };
  const fill = (v: View) => { setView(v); setEmail(`${v}@infrapath.demo`); setPassword("password123"); setError(null); };

  return (
    <AuthSplitShell>
      <AuthTitle title="Staff sign-in" sub="For municipal engineers and the commissioner's office." />
      <form onSubmit={submit} className="flex flex-col gap-4" noValidate>
        <AuthError text={error} />
        <fieldset>
          <legend className="text-[13px] font-medium text-ink-2 mb-1.5">Open the</legend>
          <LayoutGroup id="auth-view">
            <div role="radiogroup" aria-label="View" className="grid grid-cols-2 gap-1 p-1 rounded-lg bg-paper-2">
              {VIEWS.map((v) => {
                const on = view === v.id;
                return (
                  <button key={v.id} type="button" role="radio" aria-checked={on} onClick={() => setView(v.id)}
                    className={`relative text-left rounded-md px-3 py-2 ${on ? "" : "hover:bg-card/50"}`}>
                    {on && <motion.span layoutId="auth-view-plate" className="absolute inset-0 rounded-md bg-card shadow-[var(--shadow-raise)]" transition={{ type: "spring", duration: 0.3, bounce: 0.15 }} />}
                    <span className="relative block text-sm font-semibold">{v.label} view</span>
                    <span className="relative block text-xs text-muted">{v.note}</span>
                  </button>
                );
              })}
            </div>
          </LayoutGroup>
        </fieldset>
        <AuthField id="auth-email" label="Work email">
          <input id="auth-email" type="email" required autoComplete="username" value={email} onChange={(e) => setEmail(e.target.value)} className={AUTH_INPUT} />
        </AuthField>
        <AuthField id="auth-pass" label="Password">
          <PasswordInput id="auth-pass" value={password} onChange={setPassword} />
        </AuthField>
        <div className="flex justify-end -mt-1"><Link to="/forgot-password" className="text-[13px] font-medium text-accent hover:underline">Forgot your password?</Link></div>
        <SubmitButton busy={busy}>Sign in to authority portal</SubmitButton>
        <div className="flex flex-wrap items-center gap-2 pt-1">
          <span className="text-xs text-muted">Try a demo account:</span>
          <DemoFill onClick={() => fill("engineer")}>Demo engineer</DemoFill>
          <DemoFill onClick={() => fill("commissioner")}>Demo commissioner</DemoFill>
        </div>
      </form>
      <p className="mt-8 pt-5 border-t border-rule text-sm text-muted">Reporting a problem as a resident? <Link to="/login" className="font-semibold text-accent hover:underline">Citizen sign-in</Link></p>
    </AuthSplitShell>
  );
}
