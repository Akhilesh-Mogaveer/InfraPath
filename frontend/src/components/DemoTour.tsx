/**
 * The Demo mode panel: says which step of the complaint's journey is on screen, who is doing it, and lets the
 * viewer pause, skip ahead or stop. Mounted once per layout; the run itself lives in lib/demoTour.ts.
 */
import { useQueryClient } from "@tanstack/react-query";
import { AnimatePresence, motion, useReducedMotion } from "framer-motion";
import { Building2, Check, Gavel, Globe, Loader2, Pause, Play, PlayCircle, SkipForward, Square, User, X } from "lucide-react";
import { useEffect } from "react";
import { useNavigate } from "react-router-dom";
import { TOUR, registerTourHost, useTour } from "../lib/demoTour";

const WHO = {
  citizen: { label: "Resident: Rohan Prabhu", icon: User },
  engineer: { label: "Engineer: R. Kulkarni", icon: Building2 },
  commissioner: { label: "Commissioner's office", icon: Gavel },
  public: { label: "Public page, no sign-in", icon: Globe },
} as const;

/** The button that starts Demo mode. */
export function DemoModeButton({ className = "", label = "Demo mode" }: { className?: string; label?: string }) {
  const start = useTour((s) => s.start);
  const running = useTour((s) => s.running);
  return (
    <button type="button" onClick={start} disabled={running} className={className}>
      <PlayCircle size={17} aria-hidden />{label}
    </button>
  );
}

export function DemoTour() {
  const nav = useNavigate();
  const qc = useQueryClient();
  const reduce = useReducedMotion();
  const t = useTour();
  useEffect(() => {
    registerTourHost({ nav: (to) => nav(to), refresh: () => qc.invalidateQueries() });
    return () => registerTourHost(null);
  }, [nav, qc]);

  const s = TOUR[t.step];
  const who = WHO[s.who];
  return (
    <AnimatePresence>
      {t.running && (
        <motion.aside key="tour" role="region" aria-label="Demo mode"
          initial={reduce ? false : { opacity: 0, y: 24 }} animate={{ opacity: 1, y: 0 }} exit={reduce ? { opacity: 0 } : { opacity: 0, y: 24 }}
          transition={{ duration: 0.3, ease: [0.22, 1, 0.36, 1] }}
          className="fixed z-[70] bottom-4 left-4 right-4 sm:left-auto sm:right-5 sm:bottom-5 sm:w-[400px] rounded-xl bg-[#142B43] text-white shadow-[0_18px_50px_rgba(10,25,40,0.45)] overflow-hidden">
          <div className="px-5 pt-4 pb-3 flex items-center gap-2">
            <span className="text-[13px] font-semibold text-[#5EEAD4]">Demo mode</span>
            <span className="text-[13px] text-slate-300">{t.done ? "Finished" : `Step ${t.step + 1} of ${TOUR.length}`}</span>
            <button type="button" onClick={t.stop} aria-label="Stop the demo" className="ml-auto p-1.5 -mr-1.5 rounded-md text-slate-300 hover:text-white hover:bg-white/10">
              <X size={16} />
            </button>
          </div>

          <ol aria-label="Steps" className="px-5 grid gap-1" style={{ gridTemplateColumns: `repeat(${TOUR.length}, minmax(0, 1fr))` }}>
            {TOUR.map((x, i) => (
              <li key={x.id} aria-current={i === t.step ? "step" : undefined} title={x.title} className="h-1 rounded-full bg-white/15 overflow-hidden">
                <span className="block h-full bg-[#5EEAD4] transition-[width] duration-100"
                  style={{ width: i < t.step || t.done ? "100%" : i === t.step ? `${Math.round(t.progress * 100)}%` : 0 }} />
              </li>
            ))}
          </ol>

          <div className="px-5 pt-4 pb-4" aria-live="polite">
            <AnimatePresence mode="wait" initial={false}>
              <motion.div key={t.done ? "done" : s.id} initial={reduce ? false : { opacity: 0, x: 8 }} animate={{ opacity: 1, x: 0 }}
                exit={reduce ? { opacity: 0 } : { opacity: 0, x: -8 }} transition={{ duration: 0.2 }}>
                {t.done ? (
                  <>
                    <h2 className="text-lg font-semibold leading-6 flex items-center gap-2"><Check size={18} className="text-[#5EEAD4]" aria-hidden />From report to verified repair</h2>
                    <p className="text-sm text-slate-200 mt-1.5 leading-relaxed">
                      Report {t.ctx.reportId} became case {t.ctx.caseId}, was handled by three different people and closed only after someone else checked the proof. It stays in the data like any other case.
                    </p>
                  </>
                ) : (
                  <>
                    <p className="inline-flex items-center gap-1.5 text-xs text-slate-300"><who.icon size={13} aria-hidden />{who.label}</p>
                    <h2 className="text-lg font-semibold leading-6 mt-1">{s.title}</h2>
                    <p className="text-sm text-slate-200 mt-1.5 leading-relaxed">{s.text(t.ctx)}</p>
                  </>
                )}
              </motion.div>
            </AnimatePresence>
            {t.error && (
              <p role="alert" className="mt-3 text-sm rounded-md bg-[#7A2E24]/60 px-3 py-2">{t.error}</p>
            )}
          </div>

          <div className="px-5 pb-4 flex items-center gap-2">
            {t.done ? (
              <>
                <button type="button" onClick={t.start} className="h-9 px-3.5 rounded-md bg-[#1B9188] hover:bg-[#178078] text-sm font-semibold inline-flex items-center gap-1.5"><Play size={15} aria-hidden />Play again</button>
                <button type="button" onClick={t.stop} className="h-9 px-3.5 rounded-md border border-white/25 hover:bg-white/10 text-sm font-semibold">Close</button>
              </>
            ) : t.error ? (
              <>
                <button type="button" onClick={t.retry} className="h-9 px-3.5 rounded-md bg-[#1B9188] hover:bg-[#178078] text-sm font-semibold">Try this step again</button>
                <button type="button" onClick={t.stop} className="h-9 px-3.5 rounded-md border border-white/25 hover:bg-white/10 text-sm font-semibold inline-flex items-center gap-1.5"><Square size={13} aria-hidden />Stop</button>
              </>
            ) : (
              <>
                {t.paused
                  ? <button type="button" onClick={t.resume} className="h-9 px-3.5 rounded-md bg-[#1B9188] hover:bg-[#178078] text-sm font-semibold inline-flex items-center gap-1.5"><Play size={15} aria-hidden />Resume</button>
                  : <button type="button" onClick={t.pause} className="h-9 px-3.5 rounded-md bg-white/10 hover:bg-white/15 text-sm font-semibold inline-flex items-center gap-1.5"><Pause size={15} aria-hidden />Pause</button>}
                <button type="button" onClick={t.skip} disabled={t.busy} className="h-9 px-3.5 rounded-md border border-white/25 hover:bg-white/10 disabled:opacity-50 text-sm font-semibold inline-flex items-center gap-1.5">
                  <SkipForward size={15} aria-hidden />Next step
                </button>
                {t.busy && <span className="ml-auto inline-flex items-center gap-1.5 text-xs text-slate-300"><Loader2 size={13} className="animate-spin" aria-hidden />Working</span>}
              </>
            )}
          </div>
        </motion.aside>
      )}
    </AnimatePresence>
  );
}
