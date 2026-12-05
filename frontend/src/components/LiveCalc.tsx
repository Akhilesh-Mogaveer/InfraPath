/**
 * A live replay of one engine calculation. It fetches the real figures from the server (timed), then works
 * through the calculation step by step, one line at a time, and ends by checking its own arithmetic against
 * the server's answer. Nothing here is a canned animation: every number shown comes from the response.
 */
import { AnimatePresence, motion, useReducedMotion } from "framer-motion";
import { Check, RotateCcw, Sparkles, X } from "lucide-react";
import { useCallback, useEffect, useRef, useState, type ReactNode } from "react";
import { createPortal } from "react-dom";

export type CalcRow = { label: ReactNode; expr?: ReactNode; value?: ReactNode; tone?: "ok" | "bad" | "muted" };
export type CalcStep = {
  title: string;
  note?: ReactNode;
  rows?: CalcRow[];
  total?: { label: ReactNode; value: ReactNode };
  /** Drawn above the rows; receives how many rows are showing, so totals can grow as rows arrive. */
  visual?: (shown: number) => ReactNode;
  /** Pause between rows, ms. */
  rowMs?: number;
};
export type CalcResult = { label: ReactNode; value: ReactNode; check?: { ok: boolean; text: ReactNode } };
export type CalcPlan = { steps: CalcStep[]; result: CalcResult };

type Phase = "fetch" | "run" | "done" | "error";

export function LiveCalc<T>({ open, onClose, title, sub, fetchLabel, load, build }: {
  open: boolean;
  onClose: () => void;
  title: string;
  sub?: ReactNode;
  /** What the first step is doing, e.g. "Fetching D-14 from the scoring engine". */
  fetchLabel: string;
  load: () => Promise<T>;
  build: (data: T, ms: number) => CalcPlan;
}) {
  const reduce = useReducedMotion();
  const [run, setRun] = useState(0);
  const [phase, setPhase] = useState<Phase>("fetch");
  const [plan, setPlan] = useState<CalcPlan | null>(null);
  const [ms, setMs] = useState(0);
  const [err, setErr] = useState<string | null>(null);
  const [s, setS] = useState(0);
  const [r, setR] = useState(0);
  const bodyRef = useRef<HTMLDivElement>(null);
  const closeRef = useRef<HTMLButtonElement>(null);
  const loadRef = useRef(load);
  loadRef.current = load;
  const buildRef = useRef(build);
  buildRef.current = build;

  // Fetch the real figures, timing the round trip as it happens.
  useEffect(() => {
    if (!open) return;
    let live = true;
    setPhase("fetch"); setPlan(null); setErr(null); setS(0); setR(0); setMs(0);
    const t0 = performance.now();
    const tick = window.setInterval(() => live && setMs(Math.round(performance.now() - t0)), 40);
    loadRef.current()
      .then(async (d) => {
        const took = Math.round(performance.now() - t0);
        // Let the fetch step be seen even when the server is very fast.
        if (!reduce && took < 500) await new Promise((res) => setTimeout(res, 500 - took));
        if (!live) return;
        setMs(took);
        setPlan(buildRef.current(d, took));
        setPhase(reduce ? "done" : "run");
      })
      .catch((e: Error) => { if (live) { setErr(e.message); setPhase("error"); } })
      .finally(() => window.clearInterval(tick));
    return () => { live = false; window.clearInterval(tick); };
  }, [open, run, reduce]);

  // Walk the plan: one row at a time, then a short pause before the next step.
  useEffect(() => {
    if (phase !== "run" || !plan) return;
    const st = plan.steps[s];
    const n = st.rows?.length ?? 0;
    const id = r < n
      ? window.setTimeout(() => setR(r + 1), r === 0 ? 420 : st.rowMs ?? 230)
      : window.setTimeout(() => {
          if (s + 1 < plan.steps.length) { setS(s + 1); setR(0); } else setPhase("done");
        }, 520);
    return () => window.clearTimeout(id);
  }, [phase, plan, s, r]);

  // Keep the newest line in view.
  useEffect(() => {
    const el = bodyRef.current;
    if (el && phase === "run") el.scrollTo({ top: el.scrollHeight, behavior: reduce ? "auto" : "smooth" });
  }, [s, r, phase, reduce]);

  useEffect(() => {
    if (!open) return;
    closeRef.current?.focus();
    const onKey = (e: KeyboardEvent) => { if (e.key === "Escape") onClose(); };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open, onClose]);

  const skip = useCallback(() => setPhase("done"), []);
  const total = plan?.steps.length ?? 0;
  const rowsNow = plan?.steps[s]?.rows?.length || 1;
  const pct = phase === "fetch" ? 6 : phase === "done" ? 100 : phase === "error" ? 6 : ((s + 1 + Math.min(1, r / rowsNow)) / (total + 1)) * 100;

  return createPortal(
    <AnimatePresence>
      {open && (
        <div className="fixed inset-0 z-50">
          <motion.div className="absolute inset-0 bg-ink/25" onClick={onClose}
            initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} transition={{ duration: 0.18 }} />
          <motion.aside role="dialog" aria-modal="true" aria-label={title}
            className="absolute right-0 inset-y-0 w-[560px] max-w-full bg-card shadow-[var(--shadow-sheet)] flex flex-col"
            initial={reduce ? { opacity: 0 } : { x: 40, opacity: 0 }} animate={{ x: 0, opacity: 1 }}
            exit={reduce ? { opacity: 0 } : { x: 40, opacity: 0 }} transition={{ duration: 0.24, ease: [0.25, 1, 0.5, 1] }}>
            <header className="px-6 pt-5 pb-4 border-b border-rule">
              <div className="flex items-start gap-3">
                <span className="mt-0.5 w-8 h-8 shrink-0 rounded-md bg-accent-soft text-accent grid place-items-center"><Sparkles size={16} aria-hidden /></span>
                <div className="min-w-0 flex-1">
                  <h2 className="text-[17px] leading-6 font-bold tracking-[-0.01em]">{title}</h2>
                  {sub && <p className="text-[13px] text-muted mt-0.5">{sub}</p>}
                </div>
                <button ref={closeRef} type="button" onClick={onClose} aria-label="Close" className="btn p-1.5 -mr-1.5 rounded-md text-ink-2 hover:bg-paper"><X size={16} /></button>
              </div>
              <div className="mt-4 flex items-center gap-3">
                <div className="flex-1 h-1 rounded-full bg-paper-2 overflow-hidden" aria-hidden>
                  <motion.div className="h-full bg-accent" animate={{ width: `${pct}%` }}
                    transition={{ duration: 0.3 }} />
                </div>
                <span className="text-xs text-muted num w-24 text-right" aria-live="polite">
                  {phase === "fetch" ? "Fetching" : phase === "run" ? <>Calculating<Dots /></> : phase === "done" ? "Finished" : "Stopped"}
                </span>
              </div>
            </header>

            <div ref={bodyRef} className="flex-1 min-h-0 overflow-y-auto px-6 py-5">
              <ol className="flex flex-col gap-5">
                <StepShell n={1} title={fetchLabel} state={phase === "fetch" ? "busy" : phase === "error" ? "bad" : "done"}>
                  <p className="text-[13px] text-ink-2 num">
                    {phase === "fetch" ? <>Waiting for the server<Dots /> <span className="text-muted">{ms} ms</span></>
                      : phase === "error" ? <span className="text-warn">{err}</span>
                      : <>Real figures received in <span className="font-semibold text-ink">{ms} ms</span>.</>}
                  </p>
                </StepShell>
                {plan?.steps.map((st, i) => {
                  if (phase === "run" && i > s) return null;
                  const showAll = phase === "done" || i < s;
                  const shown = showAll ? st.rows?.length ?? 0 : r;
                  const finished = showAll || shown === (st.rows?.length ?? 0);
                  return (
                    <StepShell key={`${run}-${i}`} n={i + 2} title={st.title} state={showAll ? "done" : finished ? "done" : "busy"}>
                      {st.note && <p className="text-[13px] text-ink-2 mb-2">{st.note}</p>}
                      {st.visual && <div className="sticky -top-5 z-10 bg-card pt-3 pb-1 -mt-1">{st.visual(shown)}</div>}
                      {st.rows && st.rows.length > 0 && (
                        <ul className="flex flex-col">
                          {st.rows.slice(0, shown).map((row, k) => (
                            <motion.li key={k} initial={showAll || reduce ? false : { opacity: 0, y: 4 }} animate={{ opacity: 1, y: 0 }}
                              transition={{ duration: 0.18 }}
                              className="grid grid-cols-[minmax(0,1fr)_auto] gap-x-4 py-1.5 border-b border-rule/70 last:border-b-0 text-[13px]">
                              <span className="min-w-0">
                                <span className={row.tone === "muted" ? "text-muted" : "text-ink"}>{row.label}</span>
                                {row.expr && <span className="block text-xs text-muted num mt-0.5">{row.expr}</span>}
                              </span>
                              {row.value != null && (
                                <span className={`num font-semibold text-right self-start ${row.tone === "ok" ? "text-ok" : row.tone === "bad" ? "text-warn" : ""}`}>{row.value}</span>
                              )}
                            </motion.li>
                          ))}
                        </ul>
                      )}
                      {st.total && finished && (
                        <motion.div initial={showAll || reduce ? false : { opacity: 0 }} animate={{ opacity: 1 }}
                          className="mt-2 px-3 py-2 rounded-md bg-paper flex items-baseline justify-between gap-4 text-sm">
                          <span className="font-medium">{st.total.label}</span>
                          <span className="num font-bold">{st.total.value}</span>
                        </motion.div>
                      )}
                    </StepShell>
                  );
                })}
              </ol>

              {phase === "done" && plan && (
                <motion.section initial={reduce ? false : { opacity: 0, y: 6 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.25 }}
                  aria-label="Result" className="mt-6 rounded-lg border border-rule p-4">
                  <p className="text-[13px] text-muted">{plan.result.label}</p>
                  <p className="text-[24px] leading-8 font-bold tracking-[-0.02em] num mt-0.5">{plan.result.value}</p>
                  {plan.result.check && (
                    <p className={`mt-2 text-[13px] flex items-start gap-2 ${plan.result.check.ok ? "text-ok" : "text-warn"}`}>
                      {plan.result.check.ok ? <Check size={15} className="mt-0.5 shrink-0" aria-hidden /> : <X size={15} className="mt-0.5 shrink-0" aria-hidden />}
                      <span>{plan.result.check.text}</span>
                    </p>
                  )}
                </motion.section>
              )}
            </div>

            <footer className="px-6 py-3 border-t border-rule flex items-center gap-2">
              <button type="button" onClick={() => setRun((n) => n + 1)} disabled={phase === "fetch" || phase === "run"}
                className="btn inline-flex items-center gap-1.5 px-3 h-8 rounded-md border border-rule-2 text-sm font-medium hover:bg-paper disabled:opacity-40">
                <RotateCcw size={14} aria-hidden /> Run again
              </button>
              {phase === "run" && (
                <button type="button" onClick={skip} className="btn px-3 h-8 rounded-md text-sm font-medium text-accent hover:bg-accent-soft">Skip to result</button>
              )}
              <span className="ml-auto text-xs text-muted">Each run fetches fresh figures from the server</span>
            </footer>
          </motion.aside>
        </div>
      )}
    </AnimatePresence>,
    document.body,
  );
}

function StepShell({ n, title, state, children }: { n: number; title: ReactNode; state: "busy" | "done" | "bad"; children: ReactNode }) {
  return (
    <li className="grid grid-cols-[28px_minmax(0,1fr)] gap-x-3">
      <span aria-hidden className={`mt-0.5 w-6 h-6 rounded-full grid place-items-center text-xs font-semibold num ${
        state === "done" ? "bg-accent text-white" : state === "bad" ? "bg-warn text-white" : "border-2 border-accent text-accent"}`}>
        {state === "done" ? <Check size={13} strokeWidth={2.5} /> : state === "busy" ? <span className="calc-spin w-2.5 h-2.5 rounded-full border-2 border-accent border-t-transparent" /> : n}
      </span>
      <div className="min-w-0">
        <h3 className="text-sm font-semibold leading-6">{title}</h3>
        <div className="mt-1">{children}</div>
      </div>
    </li>
  );
}

function Dots() {
  return <span className="calc-dots" aria-hidden><span>.</span><span>.</span><span>.</span></span>;
}

/** The small control that opens a live calculation. */
export function HowButton({ onClick, label = "How it's calculated", className = "", name }: { onClick: () => void; label?: string; className?: string; name?: string }) {
  return (
    <button type="button" aria-label={name} onClick={(e) => { e.stopPropagation(); onClick(); }}
      className={`btn inline-flex items-center gap-1.5 h-7 px-2.5 rounded-full bg-accent-soft text-accent text-xs font-semibold hover:bg-[#D3E7EE] ${className}`}>
      <Sparkles size={13} aria-hidden /> {label}
    </button>
  );
}
