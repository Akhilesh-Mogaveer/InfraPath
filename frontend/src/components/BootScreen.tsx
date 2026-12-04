/**
 * The loading screen shown once per browser session. It does the app's real start-up work in the open:
 * reach the server, load the asset register, read the forecast and rank the queue, timing each step,
 * and it leaves those answers in the query cache so the first page opens without waiting again.
 */
import { useQueryClient } from "@tanstack/react-query";
import { AnimatePresence, motion, useReducedMotion } from "framer-motion";
import { Check, X } from "lucide-react";
import { useCallback, useEffect, useState, type ReactNode } from "react";
import { api } from "../lib/api";
import { int } from "../lib/format";
import { Mark } from "./Header";

const BOOTED_KEY = "infrapath.booted";
type Row = { label: string; state: "wait" | "busy" | "done" | "bad"; ms?: number; fact?: ReactNode };

const START: Row[] = [
  { label: "Connect to the InfraPath server", state: "wait" },
  { label: "Load the asset register", state: "wait" },
  { label: "Read the 3-day rain forecast", state: "wait" },
  { label: "Rank the maintenance queue", state: "wait" },
];

export function BootScreen({ children }: { children: ReactNode }) {
  const [done, setDone] = useState(() => sessionStorage.getItem(BOOTED_KEY) === "1");
  return (
    <>
      {done ? children : null}
      <AnimatePresence>{!done && <Boot key="boot" onDone={() => { sessionStorage.setItem(BOOTED_KEY, "1"); setDone(true); }} />}</AnimatePresence>
    </>
  );
}

function Boot({ onDone }: { onDone: () => void }) {
  const qc = useQueryClient();
  const reduce = useReducedMotion();
  const [rows, setRows] = useState<Row[]>(START);
  const [failed, setFailed] = useState(false);
  const [attempt, setAttempt] = useState(0);

  const set = (i: number, r: Partial<Row>) => setRows((rs) => rs.map((x, k) => (k === i ? { ...x, ...r } : x)));

  const run = useCallback(async (live: () => boolean) => {
    const pace = (ms: number) => (reduce ? Promise.resolve() : new Promise((r) => setTimeout(r, ms)));
    const step = async <T,>(i: number, work: () => Promise<T>, fact: (v: T) => ReactNode) => {
      set(i, { state: "busy" });
      const t0 = performance.now();
      const v = await work();
      if (!live()) throw new Error("cancelled");
      set(i, { state: "done", ms: Math.round(performance.now() - t0), fact: fact(v) });
      await pace(180);
      return v;
    };
    try {
      setFailed(false);
      setRows(START);
      await step(0, () => fetch("/api/health").then((r) => { if (!r.ok) throw new Error(`server answered ${r.status}`); return r; }), () => "online");
      await step(1, () => qc.fetchQuery({ queryKey: ["map-scores"], queryFn: api.mapScores }),
        (d) => `${int(Object.keys(d.scores).length)} assets`);
      const s = await step(2, () => qc.fetchQuery({ queryKey: ["summary"], queryFn: api.summary }),
        (d) => d.rain.active ? `${d.rain.max_mm} mm on ${d.rain.max_day}, ${d.rain.source}` : "no heavy rain");
      await step(3, () => qc.fetchQuery({ queryKey: ["queue", 1], queryFn: () => api.queue(1) }),
        (d) => `${int(d.queue_size)} jobs, scored in ${int(s.computed_ms)} ms`);
      await pace(420);
      if (live()) onDone();
    } catch (e) {
      if (!live() || (e as Error).message === "cancelled") return;
      setRows((rs) => rs.map((x) => (x.state === "busy" ? { ...x, state: "bad", fact: (e as Error).message } : x)));
      setFailed(true);
    }
  }, [qc, reduce, onDone]);

  useEffect(() => {
    let live = true;
    run(() => live);
    return () => { live = false; };
  }, [run, attempt]);

  const doneCount = rows.filter((r) => r.state === "done").length;
  return (
    <motion.div role="status" aria-live="polite" aria-label="Starting InfraPath"
      className="fixed inset-0 z-[100] bg-frame grid place-items-center px-6"
      initial={{ opacity: 1 }} exit={{ opacity: 0 }} transition={{ duration: reduce ? 0 : 0.3 }}>
      <div className="w-full max-w-[420px]">
        <div className="flex items-center gap-3">
          <BootMark />
          <div>
            <p className="text-[22px] leading-7 font-bold tracking-[-0.02em]">InfraPath</p>
            <p className="text-[13px] text-muted">Mangaluru maintenance priorities</p>
          </div>
        </div>
        <div className="mt-7 h-1 rounded-full bg-black/[0.06] overflow-hidden" aria-hidden>
          <motion.div className="h-full bg-accent" animate={{ width: `${(doneCount / rows.length) * 100}%` }} transition={{ duration: 0.35, ease: [0.25, 1, 0.5, 1] }} />
        </div>
        <ol className="mt-5 flex flex-col gap-3">
          {rows.map((r) => (
            <li key={r.label} className={`flex items-start gap-3 text-sm transition-opacity duration-200 ${r.state === "wait" ? "opacity-40" : ""}`}>
              <span aria-hidden className={`mt-0.5 w-5 h-5 shrink-0 rounded-full grid place-items-center ${
                r.state === "done" ? "bg-accent text-white" : r.state === "bad" ? "bg-warn text-white" : r.state === "busy" ? "border-2 border-accent" : "border-2 border-rule-2"}`}>
                {r.state === "done" ? <Check size={12} strokeWidth={3} /> : r.state === "bad" ? <X size={12} strokeWidth={3} />
                  : r.state === "busy" ? <span className="calc-spin w-2 h-2 rounded-full border-2 border-accent border-t-transparent" /> : null}
              </span>
              <span className="flex-1 min-w-0">
                <span className="font-medium">{r.label}</span>
                {r.fact && <span className={`block text-[13px] num ${r.state === "bad" ? "text-warn" : "text-muted"}`}>{r.fact}</span>}
              </span>
              {r.ms != null && <span className="text-xs text-muted num">{int(r.ms)} ms</span>}
            </li>
          ))}
        </ol>
        {failed && (
          <div className="mt-6 flex items-center gap-3">
            <p className="text-[13px] text-ink-2 flex-1">The server did not answer. Check that the API is running on port 8011.</p>
            <button type="button" onClick={() => setAttempt((n) => n + 1)} className="btn px-3 h-8 rounded-md bg-accent text-white text-sm font-semibold hover:bg-accent-2">Try again</button>
            <button type="button" onClick={onDone} className="btn px-3 h-8 rounded-md text-sm font-medium text-accent hover:bg-accent-soft">Continue</button>
          </div>
        )}
      </div>
    </motion.div>
  );
}

/** The brand mark, its three bars growing in turn while the app starts. */
function BootMark() {
  const reduce = useReducedMotion();
  return (
    <span className="w-11 h-11 rounded-lg bg-card shadow-[var(--shadow-raise)] grid place-items-center">
      {reduce ? <Mark /> : (
        <svg width="22" height="22" viewBox="0 0 18 18" aria-hidden>
          {[{ y: 12, w: 16, c: "#C9552E" }, { y: 7.5, w: 11, c: "#E09A4F" }, { y: 3, w: 6, c: "#E8C77E" }].map((b, i) => (
            <motion.rect key={i} x="1" y={b.y} height="3" rx="1" fill={b.c}
              initial={{ width: 0 }} animate={{ width: [0, b.w, b.w] }}
              transition={{ duration: 1.4, times: [0, 0.4, 1], delay: i * 0.15, repeat: Infinity, ease: "easeOut" }} />
          ))}
        </svg>
      )}
    </span>
  );
}
