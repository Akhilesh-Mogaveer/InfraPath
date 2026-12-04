import { useMutation } from "@tanstack/react-query";
import { FileDown, X } from "lucide-react";
import { useEffect, useMemo, useRef, useState } from "react";
import { CityMap } from "../components/CityMap";
import { ContribBar } from "../components/ContribBar";
import { OverrideForm, type OverrideTarget } from "../components/OverrideForm";
import { OverrideTag } from "../components/Queue";
import { RiskBadge } from "../components/RiskBadge";
import { ErrorNote, Skel } from "../components/States";
import { api, type PackageJob, type WorkPackage } from "../lib/api";
import { crewDays, inr, int } from "../lib/format";
import { useUI } from "../lib/store";

function Field({ id, label, unit, value, onChange, min, max, step }:
  { id: string; label: string; unit: string; value: number; onChange: (v: number) => void; min: number; max: number; step: number }) {
  return (
    <div>
      <label htmlFor={id} className="text-sm block mb-1">{label}</label>
      <div className="flex items-center border border-rule-2 rounded-sm bg-card focus-within:outline-2 focus-within:outline-accent">
        <input id={id} type="number" min={min} max={max} step={step} value={value}
          onChange={(e) => onChange(Number(e.target.value))}
          className="num flex-1 min-w-0 px-2.5 py-1.5 bg-transparent outline-none text-md" />
        <span className="px-2.5 text-sm text-muted">{unit}</span>
      </div>
    </div>
  );
}

function SilentTag() {
  return (
    <span className="inline-flex items-center gap-1 px-1.5 py-px rounded-sm border border-[#6B5F3F] text-2xs text-[#4E4630] align-middle">
      <span className="inline-block w-2.5 h-2 hatch" aria-hidden />Silent ward
    </span>
  );
}

/** Two thin bars: risk removed by this package against first-come-first-served, same budget. */
function FcfsBar({ p }: { p: WorkPackage }) {
  const max = Math.max(p.totals.risk_removed, p.fcfs.risk_removed) || 1;
  return (
    <span className="flex flex-col gap-0.5 mt-1" role="img"
      aria-label={`This package removes ${p.totals.risk_removed.toFixed(1)}, first-come-first-served ${p.fcfs.risk_removed.toFixed(1)}`}>
      <span className="flex items-center gap-1.5"><span className="h-1.5 bg-ink" style={{ width: `${(p.totals.risk_removed / max) * 70}%` }} /><span className="text-2xs">package</span></span>
      <span className="flex items-center gap-1.5"><span className="h-1.5 bg-rule-2" style={{ width: `${(p.fcfs.risk_removed / max) * 70}%` }} /><span className="text-2xs text-muted">FCFS</span></span>
    </span>
  );
}

function Compare({ p }: { p: WorkPackage }) {
  const max = Math.max(p.totals.risk_removed, p.fcfs.risk_removed);
  const rows = [
    { label: "This package", t: p.totals, color: "var(--color-ink)" },
    { label: "First-come-first-served", t: p.fcfs, color: "var(--color-rule-2)" },
  ];
  return (
    <div>
      <p className="text-3xl font-medium num tracking-[-0.02em]">{p.multiplier ? `${p.multiplier.toFixed(1)}×` : "n/a"}</p>
      <p className="text-sm text-ink-2 mt-1">
        more risk removed than funding complaints in the order they arrived, with the same budget and crews.
      </p>
      <div className="mt-4 flex flex-col gap-3">
        {rows.map((r) => (
          <div key={r.label}>
            <div className="flex justify-between text-xs"><span>{r.label}</span>
              <span className="num">{r.t.risk_removed.toFixed(1)} risk units, {r.t.jobs} jobs</span></div>
            <div className="h-2 mt-1 bg-paper-2"><div className="h-full" style={{ width: `${(r.t.risk_removed / max) * 100}%`, background: r.color }} /></div>
            <div className="text-2xs text-muted num mt-0.5">{inr(r.t.cost_inr)} spent, {r.t.crew_days} crew-days</div>
          </div>
        ))}
      </div>
    </div>
  );
}

/** Modal wrapper for the override form, opened from a package row. */
function OverrideDialog({ t, packageId, onClose, onDone }:
  { t: OverrideTarget; packageId: string; onClose: () => void; onDone: () => void }) {
  const ref = useRef<HTMLDialogElement>(null);
  // No close() on cleanup: under StrictMode it would fire onClose and unmount the dialog straight away.
  useEffect(() => {
    const d = ref.current;
    if (d && !d.open) d.showModal();
  }, []);
  return (
    <dialog ref={ref} onClose={onClose} aria-labelledby="ovd-h"
      className="m-auto w-[440px] max-w-[92vw] rounded-md border border-rule-2 bg-paper p-0 backdrop:bg-ink/30">
      <div className="flex items-start justify-between px-5 pt-4 pb-2">
        <div>
          <h2 id="ovd-h" className="text-md font-semibold">Override rank</h2>
          <p className="text-xs text-muted">Writes a new ledger entry. Recompute the package afterwards to apply it.</p>
        </div>
        <button onClick={onClose} aria-label="Close" className="p-1 -mr-1 text-ink-2 hover:text-ink"><X size={16} /></button>
      </div>
      <div className="px-5 pb-5"><OverrideForm t={t} packageId={packageId} idPrefix="ovd" onDone={() => { onDone(); onClose(); }} /></div>
    </dialog>
  );
}

export function Planner() {
  const [budget, setBudget] = useState(15);
  const [crews, setCrews] = useState(4);
  const [days, setDays] = useState(7);
  const [zoneCap, setZoneCap] = useState(40);
  const { setHighlight, select, fly, role } = useUI();
  const run = useMutation({ mutationFn: () => api.optimize({ budget_lakh: budget, crews, days, zone_cap_pct: zoneCap, actor_role: role }) });
  const [ovFor, setOvFor] = useState<PackageJob | null>(null);
  const [stale, setStale] = useState(false);
  useEffect(() => { if (run.isSuccess) setStale(false); }, [run.data, run.isSuccess]);
  const canOverride = role !== "citizen";
  const p = run.data;
  const pins = useMemo(() => p?.selected.map((j, i) => ({ id: j.asset_id, n: i + 1, lonlat: j.lonlat, rc: j.risk_class })), [p]);
  const silentZones = useMemo(() => [...new Set(p?.selected.filter((j) => j.silent_ward).map((j) => j.zone_name) ?? [])], [p]);

  useEffect(() => { run.mutate(); }, []); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { setHighlight(p ? p.selected.map((j) => j.asset_id) : []); }, [p, setHighlight]);
  useEffect(() => () => { setHighlight([]); select(null); }, [setHighlight, select]);

  const valid = budget > 0 && crews >= 1 && days >= 1 && zoneCap >= 5 && zoneCap <= 100;
  return (
    <div className="h-full grid grid-cols-[300px_minmax(0,1fr)_32%] min-h-0">
      <aside className="border-r border-rule p-5 flex flex-col gap-5 overflow-y-auto">
        <div>
          <h1 className="text-lg font-semibold">Work package</h1>
          <p className="text-sm text-ink-2 mt-1">Pick the set of jobs that removes the most risk within the money and crew time available.</p>
        </div>
        <form className="flex flex-col gap-3" onSubmit={(e) => { e.preventDefault(); if (valid) run.mutate(); }}>
          <Field id="budget" label="Budget" unit="₹ lakh" value={budget} onChange={setBudget} min={0.5} max={5000} step={0.5} />
          <div className="grid grid-cols-2 gap-3">
            <Field id="crews" label="Crews" unit="crews" value={crews} onChange={setCrews} min={1} max={100} step={1} />
            <Field id="days" label="Working days" unit="days" value={days} onChange={setDays} min={1} max={90} step={1} />
          </div>
          <p className="text-xs text-muted num">Crew capacity: {crews * days} crew-days</p>
          <Field id="zonecap" label="Most any one zone can take" unit="% of budget" value={zoneCap} onChange={setZoneCap} min={5} max={100} step={5} />
          <button disabled={!valid || run.isPending} className="mt-1 px-3 py-2 rounded-sm bg-ink text-paper text-sm font-medium disabled:opacity-40">
            {run.isPending ? "Computing…" : "Compute package"}
          </button>
        </form>
        <div className="border-t border-rule pt-5">
          {p && (
            <p className="text-xs text-ink-2 mb-3 num" data-testid="solver">
              Solved by {p.method.startsWith("exact") ? "exact optimisation (CBC)" : "greedy fallback"} in {p.solve_seconds.toFixed(2)} s
            </p>
          )}
          {p ? <Compare p={p} /> : run.isPending ? <div className="flex flex-col gap-2"><Skel h={36} w={90} /><Skel h={40} /><Skel h={60} /></div> : null}
        </div>
        {p && (
          <div className="mt-auto flex flex-col gap-2">
            <a href={`/api/export/justification.pdf?packageId=${p.id}`} target="_blank" rel="noreferrer"
              className="inline-flex items-center justify-center gap-2 px-3 py-2 rounded-sm border border-ink text-sm font-medium hover:bg-paper-2">
              <FileDown size={15} aria-hidden /> Export justification PDF
            </a>
            <p className="text-2xs text-muted num">{p.id}, policy v{p.policy_version ?? p.weights_version}</p>
          </div>
        )}
      </aside>

      <section className="min-h-0 flex flex-col" aria-label="Selected jobs">
        {run.isError && <div className="p-5"><ErrorNote error={run.error} onRetry={() => run.mutate()} /></div>}
        {stale && (
          <div role="status" className="px-4 py-2 border-b border-rule bg-accent-soft text-sm flex items-center justify-between gap-3">
            <span>An override was recorded after this package was computed.</span>
            <button onClick={() => run.mutate()} className="text-sm font-medium underline underline-offset-2">Recompute package</button>
          </div>
        )}
        {p && (
          <div className="grid grid-cols-4 border-b border-rule shrink-0">
            {[
              ["Jobs selected", int(p.totals.jobs), `of ${int(p.queue_size)} in queue`],
              ["Committed", inr(p.totals.cost_inr), `of ${inr(p.budget_inr)} budget`],
              ["Crew-days", `${p.totals.crew_days}`, `of ${p.crew_capacity} available`],
              ["Risk removed", p.totals.risk_removed.toFixed(1), <FcfsBar key="b" p={p} />],
            ].map(([l, v, s]) => (
              <div key={String(l)} className="px-4 py-2.5 border-l border-rule first:border-l-0">
                <div className="text-xs text-muted">{l}</div>
                <div className="num text-xl font-medium">{v}</div>
                <div className="text-xs text-ink-2 num">{s}</div>
              </div>
            ))}
          </div>
        )}
        <div className="flex-1 overflow-y-auto">
          {run.isPending && !p && <div className="p-5 flex flex-col gap-3">{Array.from({ length: 8 }).map((_, i) => <Skel key={i} h={36} />)}</div>}
          {p && p.selected.length === 0 && (
            <p className="p-6 text-sm text-ink-2">No job fits within {inr(p.budget_inr)} and {p.crew_capacity} crew-days. Raise the budget or add crews.</p>
          )}
          {p && p.selected.length > 0 && (
            <div className="px-4 py-2.5 border-b border-rule text-xs text-ink-2 flex flex-wrap gap-x-6 gap-y-1">
              {silentZones.length > 0 && (
                <p>
                  <SilentTag /> {silentZones.join(" and ")} {silentZones.length === 1 ? "reports" : "report"} far less than {silentZones.length === 1 ? "its" : "their"} risk
                  suggests, so {silentZones.length === 1 ? "its" : "their"} jobs carry an equity boost of up to 25 %.
                </p>
              )}
              {p.by_zone[0] && (
                <p className="num">
                  Largest zone share: {p.by_zone[0].zone} {(p.by_zone[0].share * 100).toFixed(0)} % of the budget
                  (cap {p.zone_cap_pct.toFixed(0)} %).
                </p>
              )}
            </div>
          )}
          {p && p.selected.length > 0 && (
            <table className="w-full text-sm border-collapse">
              <thead className="sticky top-0 bg-paper-2 z-10">
                <tr className="text-left text-xs text-muted">
                  <th className="font-medium px-3 py-2 w-10 text-right" title="Order in this package">#</th>
                  <th className="font-medium px-2 py-2 w-16 text-right">Queue rank</th>
                  <th className="font-medium px-3 py-2">Asset and reason</th>
                  <th className="font-medium px-3 py-2 w-28">Risk</th>
                  <th className="font-medium px-3 py-2 w-24 text-right">Cost</th>
                  <th className="font-medium px-3 py-2 w-20 text-right">Crew-days</th>
                  {canOverride && <th className="px-2 py-2 w-20"><span className="sr-only">Actions</span></th>}
                </tr>
              </thead>
              <tbody>
                {p.selected.map((j, i) => (
                  <tr key={j.asset_id} tabIndex={0} onClick={() => { select(j.asset_id); fly(j.lonlat); }}
                    onKeyDown={(e) => { if (e.key === "Enter") { select(j.asset_id); fly(j.lonlat); } }}
                    className="border-b border-rule align-top hover:bg-paper-2 cursor-pointer">
                    <td className="px-3 py-2.5 num text-right font-medium">{i + 1}</td>
                    <td className="px-2 py-2.5 num text-right text-ink-2">{j.rank}</td>
                    <td className="px-3 py-2.5">
                      <div className="font-medium">{j.name}</div>
                      <div className="text-ink-2 text-xs mt-0.5">{j.reason_core}</div>
                      <ContribBar c={j.contributions} showPct={false} height={4} className="mt-1.5 max-w-80" />
                      {(j.override || j.silent_ward || j.included_by) && (
                        <div className="mt-1.5 flex flex-wrap items-center gap-1.5">
                          {j.silent_ward && <SilentTag />}
                          {j.override && <OverrideTag o={j.override} />}
                          {j.included_by && <span className="text-2xs text-ink-2">Included by override <span className="num">{j.included_by}</span></span>}
                        </div>
                      )}
                    </td>
                    <td className="px-3 py-2.5"><RiskBadge index={j.index} rc={j.risk_class} /></td>
                    <td className="px-3 py-2.5 num text-right">{inr(j.cost_inr)}</td>
                    <td className="px-3 py-2.5 num text-right">{j.crew_days}</td>
                    {canOverride && (
                      <td className="px-2 py-2 text-right">
                        <button onClick={(e) => { e.stopPropagation(); setOvFor(j); }} onKeyDown={(e) => e.stopPropagation()}
                          aria-label={`Override rank of ${j.asset_id}`}
                          className="text-xs px-2 py-1 border border-rule-2 rounded-sm hover:bg-paper-2 whitespace-nowrap">Override</button>
                      </td>
                    )}
                  </tr>
                ))}
              </tbody>
              <tfoot>
                <tr className="font-medium border-t-2 border-ink">
                  <td /><td />
                  <td className="px-3 py-2.5">Total, {p.totals.jobs} jobs</td>
                  <td className="px-3 py-2.5 num text-xs text-ink-2">{p.totals.risk_removed.toFixed(1)} removed</td>
                  <td className="px-3 py-2.5 num text-right">{inr(p.totals.cost_inr)}</td>
                  <td className="px-3 py-2.5 num text-right">{p.totals.crew_days}</td>
                  {canOverride && <td />}
                </tr>
              </tfoot>
            </table>
          )}
        </div>
      </section>

      {ovFor && p && (
        <OverrideDialog packageId={p.id} onClose={() => setOvFor(null)} onDone={() => setStale(true)}
          t={{ assetId: ovFor.asset_id, name: ovFor.name, rank: ovFor.rank, queueSize: p.queue_size, index: ovFor.index, riskClass: ovFor.risk_class }} />
      )}
      <div className="relative border-l border-rule">
        <CityMap mode="planner" className="absolute inset-0" onAssetClick={(id) => select(id)} pins={pins} />
        {p && (
          <div className="absolute top-3 left-3 bg-card/95 border border-rule rounded-md px-3 py-2 text-xs">
            <span className="inline-grid place-items-center w-4 h-4 rounded-full border-[1.5px] border-ink bg-risk-3 text-paper text-[9px] font-semibold align-middle mr-1.5">1</span>
            Selected jobs ({p.totals.jobs}), numbered in package order
            <div className="text-muted mt-0.5 num">{inr(p.totals.cost_inr)}, {crewDays(p.totals.crew_days)} in total</div>
          </div>
        )}
      </div>
    </div>
  );
}
