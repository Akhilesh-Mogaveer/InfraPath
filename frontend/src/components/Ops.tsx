/** Small pieces shared by the operations pages: status pills, tables, the history timeline and form fields. */
import { useMutation, useQueryClient, type QueryKey } from "@tanstack/react-query";
import { motion, useReducedMotion } from "framer-motion";
import { useState } from "react";
import type { WorkflowEvent } from "../lib/api";
import { useAuthStore } from "../lib/authStore";
import { ago, dateTime } from "../lib/format";

export type Tone = "ok" | "wait" | "bad" | "plain" | "accent";
const TONE: Record<Tone, string> = {
  ok: "bg-[#E6F2EC] text-ok",
  wait: "bg-[#F6EEDC] text-[#6B4E12]",
  bad: "bg-[#F7E4E1] text-warn",
  plain: "bg-paper-2 text-ink-2",
  accent: "bg-accent-soft text-accent-2",
};

export const STATUS_TONE: Record<string, Tone> = {
  Submitted: "plain", "Under Review": "wait", Assigned: "accent", "In Progress": "accent", Resolved: "ok", Rejected: "plain",
  Detected: "plain",
  Reported: "bad", Verification: "wait", "Priority Assessment": "wait", "Team Assigned": "accent",
  "Response in Progress": "accent", "Verified Closure": "ok",
  Critical: "bad", High: "bad", Medium: "wait", Moderate: "wait", Low: "plain",
};

export function Pill({ children, tone }: { children: React.ReactNode; tone?: Tone }) {
  const t = tone ?? STATUS_TONE[String(children)] ?? "plain";
  return <span className={`inline-block whitespace-nowrap text-2xs font-semibold px-2 py-0.5 rounded-full ${TONE[t]}`}>{children}</span>;
}

export const TH = "font-medium text-xs text-muted py-2 px-3 first:pl-4 last:pr-4 bg-paper border-b border-rule text-left";
export const TD = "py-2.5 px-3 first:pl-4 last:pr-4 align-top";

/** Staff may act; a citizen or a signed-out visitor sees the record without the buttons. */
export function useCanAct() {
  const role = useAuthStore((s) => s.user?.role);
  return role === "engineer" || role === "commissioner";
}

/**
 * A server action with its own error line. On success it refreshes the given queries, so the page shows what
 * the server now holds rather than what the browser guessed.
 */
export function useAct<A, R>(fn: (a: A) => Promise<R>, refresh: QueryKey[], onDone?: (r: R) => void) {
  const qc = useQueryClient();
  const m = useMutation({
    mutationFn: fn,
    onSuccess: async (r) => {
      await Promise.all(refresh.map((k) => qc.invalidateQueries({ queryKey: k })));
      onDone?.(r);
    },
  });
  return { ...m, errorText: m.error ? (m.error as Error).message : null };
}

export function ActError({ text }: { text: string | null }) {
  if (!text) return null;
  return <p role="alert" className="text-[13px] text-warn mt-2">{text}</p>;
}

export function Btn({ children, onClick, kind = "primary", busy, disabled, type = "button", className = "", label }: {
  children: React.ReactNode; onClick?: () => void; kind?: "primary" | "quiet" | "line"; busy?: boolean; disabled?: boolean;
  type?: "button" | "submit"; className?: string; label?: string;
}) {
  const k = kind === "primary" ? "bg-accent text-white hover:bg-accent-2 disabled:bg-rule-2"
    : kind === "line" ? "border border-rule-2 bg-card hover:bg-paper text-ink"
      : "text-accent hover:bg-accent-soft";
  return (
    <button type={type} onClick={onClick} disabled={disabled || busy} aria-label={label} aria-busy={busy || undefined}
      className={`btn inline-flex items-center justify-center gap-2 h-9 px-3.5 rounded-md text-sm font-semibold disabled:cursor-not-allowed ${k} ${className}`}>
      {busy && <span aria-hidden className="calc-spin w-3.5 h-3.5 rounded-full border-2 border-current border-t-transparent" />}
      {children}
    </button>
  );
}

export function Field({ label, children, hint, htmlFor }: { label: string; children: React.ReactNode; hint?: React.ReactNode; htmlFor?: string }) {
  return (
    <div className="flex flex-col gap-1.5 min-w-0">
      <label htmlFor={htmlFor} className="text-[13px] font-medium text-ink-2">{label}</label>
      {children}
      {hint && <span className="text-xs text-muted">{hint}</span>}
    </div>
  );
}

export const INPUT = "h-9 w-full px-3 rounded-md border border-rule-2 bg-card text-sm focus:outline-none focus:border-accent focus:ring-2 focus:ring-accent/20";
export const AREA = "w-full px-3 py-2 rounded-md border border-rule-2 bg-card text-sm focus:outline-none focus:border-accent focus:ring-2 focus:ring-accent/20";

/** What happened to a record, newest last, each entry with who did it. Seeded demo history is labelled as such. */
export function Timeline({ items }: { items: WorkflowEvent[] }) {
  const reduce = useReducedMotion();
  if (!items.length) return <p className="text-sm text-muted px-4 py-3">Nothing has happened to this yet.</p>;
  return (
    <ol className="px-4 py-3 flex flex-col">
      {items.map((h, i) => (
        <motion.li key={`${h.at}-${i}`} initial={reduce ? false : { opacity: 0, x: -4 }} animate={{ opacity: 1, x: 0 }}
          transition={{ duration: 0.2, delay: reduce ? 0 : Math.min(i, 8) * 0.03 }}
          className="relative pl-5 pb-4 last:pb-0">
          <span aria-hidden className={`absolute left-0 top-1.5 w-2 h-2 rounded-full ${h.status ? "bg-accent" : "bg-rule-2"}`} />
          {i < items.length - 1 && <span aria-hidden className="absolute left-[3.5px] top-4 bottom-0 w-px bg-rule" />}
          <div className="flex flex-wrap items-baseline gap-x-2 gap-y-1">
            <span className="text-sm font-medium">{h.action}</span>
            {h.status && <Pill>{h.status}</Pill>}
          </div>
          <p className="text-xs text-muted num mt-0.5">
            {h.actor}{h.data?.seeded ? " (demo history)" : ""}, <time dateTime={h.at} title={dateTime(h.at)}>{ago(h.at)}</time>
          </p>
          {h.note && <p className="text-[13px] text-ink-2 mt-1">{h.note}</p>}
          {h.photo_url && <img src={h.photo_url} alt={`Photo attached: ${h.action}`} className="mt-2 w-40 h-28 object-cover rounded-md border border-rule" />}
        </motion.li>
      ))}
    </ol>
  );
}

/** Pick a photo, see it, and hand the file back. */
export function PhotoInput({ id, file, onFile, label = "Photo" }: { id: string; file: File | null; onFile: (f: File | null) => void; label?: string }) {
  const [url, setUrl] = useState<string | null>(null);
  return (
    <div className="flex items-center gap-3">
      <label htmlFor={id} className="btn inline-flex items-center h-9 px-3.5 rounded-md border border-rule-2 bg-card hover:bg-paper text-sm font-semibold cursor-pointer focus-within:ring-2 focus-within:ring-accent/30">
        {file ? "Change photo" : `Choose ${label.toLowerCase()}`}
        <input id={id} type="file" accept="image/*" className="sr-only"
          onChange={(e) => {
            const f = e.target.files?.[0] ?? null;
            if (url) URL.revokeObjectURL(url);
            setUrl(f ? URL.createObjectURL(f) : null);
            onFile(f);
          }} />
      </label>
      {url ? <img src={url} alt="Chosen photo" className="w-14 h-14 object-cover rounded-md border border-rule" />
        : <span className="text-xs text-muted">JPEG or PNG, up to 8 MB</span>}
      {file && <span className="text-xs text-muted truncate max-w-[18ch]">{file.name}</span>}
    </div>
  );
}

/** Time left before a deadline, or how late it is. */
export function Due({ at, done }: { at: string; done?: boolean }) {
  const ms = new Date(at).getTime() - Date.now();
  const h = Math.abs(ms) / 36e5;
  const txt = h < 1 ? `${Math.round(h * 60)} min` : h < 48 ? `${Math.round(h)} h` : `${Math.round(h / 24)} days`;
  if (done) return <span className="text-muted">{dateTime(at)}</span>;
  return <span className={ms < 0 ? "text-warn font-medium" : "text-ink-2"} title={dateTime(at)}>{ms < 0 ? `${txt} late` : `in ${txt}`}</span>;
}
