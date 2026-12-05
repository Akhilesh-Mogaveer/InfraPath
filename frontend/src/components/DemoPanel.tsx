import { useTour } from "../lib/demoTour";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { X } from "lucide-react";
import { useEffect, useState } from "react";
import { useNavigate } from "react-router-dom";
import { api } from "../lib/api";
import { useUI } from "../lib/store";

/** Discreet presenter controls. Toggle with D. Hidden by default. */
export function DemoPanel() {
  const { demoOpen, toggleDemo, fly, select } = useUI();
  const qc = useQueryClient();
  const nav = useNavigate();
  const [note, setNote] = useState<string | null>(null);
  const summary = useQuery({ queryKey: ["summary"], queryFn: api.summary });
  const simulated = summary.data?.rain.source === "simulated";

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const t = e.target as HTMLElement;
      const typing = t.closest("textarea, select, [contenteditable]") ||
        (t instanceof HTMLInputElement && !["checkbox", "radio", "range", "button", "submit"].includes(t.type));
      if (typing || e.metaKey || e.ctrlKey || e.altKey) return;
      if (e.key === "d" || e.key === "D") toggleDemo();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [toggleDemo]);

  const done = (msg: string) => { setNote(msg); qc.invalidateQueries(); };
  const reset = useMutation({ mutationFn: api.reset, onSuccess: (r) => { select(null); done(`Demo data restored in ${r.seconds.toFixed(2)} s.`); } });
  // Optimistic toggle state lives in React state so the checkbox flips in the same render as the click.
  const [rainOn, setRainOn] = useState<boolean | null>(null);
  const rain = useMutation({ mutationFn: (on: boolean) => api.rain(on), onSettled: () => setRainOn(null),
    // The response is the new summary: write it to the cache first so the toggle never shows a stale state.
    onSuccess: (s) => { qc.setQueryData(["summary"], s); done(s.rain.active ? `Heavy rain on: ${s.rain.max_mm} mm ${s.rain.max_day}.` : "Simulated rain off. Using the live forecast."); } });
  const scripted = useMutation({ mutationFn: api.scripted,
    onSuccess: (r) => done(`${r.report_id} joined case ${r.case_id} on ${r.asset_id}: ${r.report_count} reports, rank ${r.rank} of ${r.queue_size}.`) });

  if (!demoOpen) return null;
  const busy = reset.isPending || rain.isPending || scripted.isPending;
  const btn = "w-full text-left px-3 py-2 text-sm border-b border-rule hover:bg-paper-2 disabled:opacity-50";
  return (
    <div role="dialog" aria-label="Demo panel" className="fixed left-4 bottom-10 z-50 w-72 bg-card border border-ink rounded-md">
      <div className="flex items-center justify-between px-3 py-2 border-b border-ink">
        <span className="text-sm font-semibold">Demo panel</span>
        <button onClick={toggleDemo} aria-label="Close demo panel" className="p-1 -mr-1 hover:bg-paper-2 rounded-sm"><X size={14} /></button>
      </div>
      <button className={btn} onClick={() => { toggleDemo(); useTour.getState().start(); }}>Play one case end to end (Demo mode)</button>
      <button className={btn} disabled={busy} onClick={() => reset.mutate()}>Reset demo data</button>
      <label className={`${btn} flex items-center justify-between cursor-pointer`}>
        Simulate heavy rain
        <input type="checkbox" checked={rainOn ?? simulated} disabled={busy && !rain.isPending} onChange={(e) => { setRainOn(e.target.checked); rain.mutate(e.target.checked); }} className="accent-[var(--color-accent)] size-4" />
      </label>
      <button className={btn} disabled={busy} onClick={() => scripted.mutate()}>Submit scripted report at Pumpwell</button>
      <button className={btn} disabled={busy}
        onClick={() => { nav("/"); select(null); setTimeout(() => fly([74.8335, 12.8775], 15.2), 50); setNote("Showing Kudroli, flagged as a silent ward."); }}>
        Jump to silent ward
      </button>
      <p className="px-3 py-2 text-xs text-ink-2 min-h-10" role="status">{busy ? "Working…" : note ?? "Press D to hide."}</p>
    </div>
  );
}
