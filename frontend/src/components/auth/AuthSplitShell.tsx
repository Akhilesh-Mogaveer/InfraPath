/**
 * The frame around the sign-in pages: the form on a plain sheet, and beside it what InfraPath is working on
 * right now, read live from the ranked queue. Plus the form parts every sign-in page shares.
 */
import { useQuery } from "@tanstack/react-query";
import { motion, useReducedMotion } from "framer-motion";
import { AlertCircle, ArrowLeft, Eye, EyeOff } from "lucide-react";
import { useState } from "react";
import { Link } from "react-router-dom";
import { api } from "../../lib/api";
import { RISK_COLORS, int } from "../../lib/format";
import { Mark } from "../Header";

export function AuthSplitShell({ children }: { children: React.ReactNode }) {
  return (
    <div className="min-h-screen grid grid-cols-1 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.05fr)] bg-frame text-ink">
      <div className="flex flex-col px-6 py-6 sm:px-12 lg:px-16 bg-card">
        <div className="flex items-center justify-between">
          <Link to="/welcome" className="inline-flex items-center gap-2.5 font-bold tracking-[-0.01em]">
            <span className="w-8 h-8 rounded-md bg-paper-2 grid place-items-center"><Mark /></span> InfraPath
          </Link>
          <Link to="/welcome" className="inline-flex items-center gap-1.5 text-[13px] font-medium text-muted hover:text-ink">
            <ArrowLeft size={14} aria-hidden /> Home
          </Link>
        </div>
        <div className="w-full max-w-[400px] mx-auto my-auto py-10">{children}</div>
        <p className="text-xs text-muted">Demo sign-in. Accounts and sessions are held by the InfraPath server; passwords are stored only as salted hashes.</p>
      </div>
      <LivePanel />
    </div>
  );
}

/** What the city is working on now: the first jobs in the ranked queue, straight from the server. */
function LivePanel() {
  const reduce = useReducedMotion();
  const q = useQuery({ queryKey: ["queue", 1, "auth"], queryFn: () => api.queue(4), staleTime: 60_000 });
  return (
    <aside aria-label="Live from the queue" className="relative hidden lg:flex flex-col justify-end p-12 overflow-hidden bg-ink text-white">
      <img src="/images/auth-bridge.jpg" alt="" aria-hidden className="absolute inset-0 w-full h-full object-cover opacity-30 grayscale" />
      <div aria-hidden className="absolute inset-0 bg-gradient-to-t from-ink via-ink/85 to-ink/40" />
      <div className="relative max-w-[460px]">
        <p className="text-[28px] leading-[34px] font-bold tracking-[-0.02em]">Which job first, and why.</p>
        <p className="text-sm text-white/70 mt-2">InfraPath ranks every road, drain, streetlight and pipe in the Mangaluru demo zones. These are first right now.</p>
        <ol className="mt-6 flex flex-col gap-2">
          {(q.data?.items ?? Array.from({ length: 4 }, () => null)).map((it, i) => (
            <motion.li key={it?.asset_id ?? i} initial={reduce ? false : { opacity: 0, y: 6 }} animate={{ opacity: 1, y: 0 }}
              transition={{ duration: 0.3, delay: reduce ? 0 : 0.15 + i * 0.07 }}
              className="flex items-center gap-3 rounded-md bg-white/[0.06] px-3 py-2.5 backdrop-blur-sm">
              <span className="num text-xs text-white/60 w-4">{i + 1}</span>
              <span aria-hidden className="w-2.5 h-2.5 rounded-full shrink-0" style={{ background: it ? RISK_COLORS[it.risk_class] : "#3A4754" }} />
              <span className="flex-1 min-w-0 text-sm truncate">{it ? it.name : <span className="inline-block w-40 h-3 rounded bg-white/10" />}</span>
              {it && <span className="num text-sm font-semibold">{it.index}</span>}
            </motion.li>
          ))}
        </ol>
        {q.data && <p className="text-xs text-white/60 mt-3 num">{int(q.data.queue_size)} jobs ranked{q.data.rain_active ? ", heavy rain in the forecast" : ""}.</p>}
      </div>
    </aside>
  );
}

export function AuthTitle({ title, sub }: { title: string; sub: string }) {
  return (
    <div className="mb-6">
      <h1 className="text-[26px] leading-8 font-bold tracking-[-0.02em]">{title}</h1>
      <p className="text-sm text-muted mt-1">{sub}</p>
    </div>
  );
}

export function AuthError({ text }: { text: string | null }) {
  if (!text) return null;
  return (
    <div role="alert" className="flex items-start gap-2 p-3 rounded-md bg-[#F7E4E1] text-[13px] text-warn">
      <AlertCircle size={15} aria-hidden className="shrink-0 mt-0.5" /> <span>{text}</span>
    </div>
  );
}

export const AUTH_INPUT = "w-full h-10 px-3 text-sm rounded-md border border-rule-2 bg-card focus:outline-none focus:border-accent focus:ring-2 focus:ring-accent/20";

export function AuthField({ id, label, children }: { id: string; label: string; children: React.ReactNode }) {
  return (
    <div className="flex flex-col gap-1.5">
      <label htmlFor={id} className="text-[13px] font-medium text-ink-2">{label}</label>
      {children}
    </div>
  );
}

export function PasswordInput({ id, value, onChange, autoComplete = "current-password" }:
  { id: string; value: string; onChange: (v: string) => void; autoComplete?: string }) {
  const [show, setShow] = useState(false);
  return (
    <div className="relative">
      <input id={id} type={show ? "text" : "password"} required autoComplete={autoComplete} value={value}
        onChange={(e) => onChange(e.target.value)} className={`${AUTH_INPUT} pr-10`} />
      <button type="button" onClick={() => setShow((v) => !v)} aria-label={show ? "Hide password" : "Show password"}
        className="absolute right-1.5 top-1/2 -translate-y-1/2 w-7 h-7 grid place-items-center rounded text-muted hover:text-ink">
        {show ? <EyeOff size={16} /> : <Eye size={16} />}
      </button>
    </div>
  );
}

export function SubmitButton({ busy, children }: { busy: boolean; children: React.ReactNode }) {
  return (
    <button type="submit" disabled={busy} aria-busy={busy || undefined}
      className="btn h-10 w-full rounded-md bg-accent text-white text-sm font-semibold hover:bg-accent-2 disabled:opacity-70 inline-flex items-center justify-center gap-2">
      {busy && <span aria-hidden className="calc-spin w-3.5 h-3.5 rounded-full border-2 border-white border-t-transparent" />}
      {children}
    </button>
  );
}

/** Fills the form with a demo account; the server still checks the password. */
export function DemoFill({ children, onClick }: { children: React.ReactNode; onClick: () => void }) {
  return (
    <button type="button" onClick={onClick} className="btn h-9 px-3 rounded-md border border-rule-2 bg-card hover:bg-paper text-[13px] font-medium">{children}</button>
  );
}
