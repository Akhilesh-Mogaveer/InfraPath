import { useMutation } from "@tanstack/react-query";
import { PackageCalc } from "../components/Calcs";
import { HowButton } from "../components/LiveCalc";
import { FileDown, X } from "lucide-react";
import { useEffect, useMemo, useRef, useState } from "react";
import { CityMap } from "../components/CityMap";
import { OverrideForm, type OverrideTarget } from "../components/OverrideForm";
import { OverrideTag } from "../components/Queue";
import { RiskBadge } from "../components/RiskBadge";
import { InfoTip } from "../components/InfoTip";
import { PageHeader, ShareBar, SummaryStrip } from "../components/Layout";
import { ErrorNote, Skel } from "../components/States";
import { api, type PackageJob, type WorkPackage } from "../lib/api";
import { inr, int } from "../lib/format";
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

function SilentSwatch({ zone }: { zone: string }) {
  return (
    <span className="inline-flex items-center gap-1 text-2xs text-ink-2 font-normal align-middle" title={`${zone} is a silent ward`}>
      <span className="inline-block w-2.5 h-2 hatch border border-[#6B5F3F]" aria-hidden />
      <span className="sr-only">Silent ward: </span>{zone}
    </span>
  );
}

function SilentTag() {
  return (
    <span className="inline-flex items-center gap-1 px-1.5 py-px rounded-sm border border-[#6B5F3F] text-2xs text-[#4E4630] align-middle">
      <span className="inline-block w-2.5 h-2 hatch" aria-hidden />Silent ward
    </span>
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
  const [allJobs, setAllJobs] = useState(false);
  const [how, setHow] = useState(false);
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
    <div className="w-full max-w-7xl mx-auto px-8 py-8 flex flex-col gap-8">
      <PageHeader title="Work package"
        sub={p ? <>{p.id} · policy v{p.policy_version ?? p.weights_version} · picks the jobs that remove the most risk within the money and crew time available</>
          : "Picks the jobs that remove the most risk within the money and crew time available"}>
        {p && (
          <a href={`/api/export/justification.pdf?packageId=${p.id}`} target="_blank" rel="noreferrer"
            className="inline-flex items-center gap-2 px-4 py-2 rounded-md bg-accent text-white text-sm font-medium hover:bg-accent-2">
            <FileDown size={15} aria-hidden /> Export justification PDF
          </a>
        )}
      </PageHeader>
      {run.isError && <ErrorNote error={run.error} onRetry={() => run.mutate()} />}
      {stale && (
        <div role="status" className="px-4 py-2.5 border border-accent/40 rounded-md bg-accent-soft text-sm flex items-center justify-between gap-3">
          <span>An override was recorded after this package was computed.</span>
          <button onClick={() => run.mutate()} className="text-sm font-medium text-accent underline underline-offset-2">Recompute package</button>
        </div>
      )}
      {p ? <PackageFigures p={p} /> : <Skel h={124} />}
      <PackageCalc open={how} onClose={() => setHow(false)} run={() => run.mutateAsync()} />

      <div className="grid grid-cols-12 gap-6 items-start">
        <section className="col-span-8 border border-rule rounded-md bg-card overflow-hidden" aria-label="Selected jobs">
          <div className="px-4 py-3 border-b border-rule flex items-baseline justify-between gap-3">
            <h2 className="text-[15px] leading-[22px] font-medium">Selected jobs</h2>
            <span className="text-[13px] text-muted">In package order; select a row to find it on the map</span>
          </div>
          {run.isPending && !p && <div className="p-5 flex flex-col gap-3">{Array.from({ length: 8 }).map((_, i) => <Skel key={i} h={36} />)}</div>}
          {p && p.selected.length === 0 && (
            <p className="p-6 text-sm text-ink-2">No job fits within {inr(p.budget_inr)} and {p.crew_capacity} crew-days. Raise the budget or add crews.</p>
          )}
          {p && silentZones.length > 0 && (
            <p className="px-4 py-2.5 border-b border-rule text-xs text-ink-2">
              <SilentTag /> {silentZones.join(" and ")} {silentZones.length === 1 ? "reports" : "report"} far less than {silentZones.length === 1 ? "its" : "their"} risk
              suggests, so {silentZones.length === 1 ? "its" : "their"} jobs carry an equity boost of up to 25 %.
            </p>
          )}
          {p && p.selected.length > 0 && (
            <table className="w-full table-fixed text-sm border-collapse">
              <thead className="bg-paper">
                <tr className="text-left text-xs text-muted border-b border-rule">
                  <th className="font-medium px-3 py-2 w-10 text-right" title="Order in this package">#</th>
                  <th className="font-medium px-2 py-2 w-16 text-right">Queue rank</th>
                  <th className="font-medium px-3 py-2">Asset and reason</th>
                  <th className="font-medium px-3 py-2 w-28">Risk</th>
                  <th className="font-medium px-3 py-2 w-24 text-right">Cost</th>
                  <th className="font-medium px-3 py-2 w-24 text-right">Crew-days</th>
                  {canOverride && <th className="px-2 py-2 w-20"><span className="sr-only">Actions</span></th>}
                </tr>
              </thead>
              <tbody>
                {(allJobs ? p.selected : p.selected.slice(0, 4)).map((j, i) => (
                  <tr key={j.asset_id} tabIndex={0} onClick={() => { select(j.asset_id); fly(j.lonlat); }}
                    onKeyDown={(e) => { if (e.key === "Enter") { select(j.asset_id); fly(j.lonlat); } }}
                    className="group/row border-b border-rule align-top hover:bg-paper-2 focus-within:bg-paper-2 cursor-pointer transition-colors duration-100">
                    <td className="px-3 py-2.5 num text-right font-medium">{i + 1}</td>
                    <td className="px-2 py-2.5 num text-right text-muted">{j.rank}</td>
                    <td className="px-3 py-2.5">
                      <div className="font-medium flex items-baseline gap-2 min-w-0"><span className="truncate">{j.name}</span>{j.silent_ward && <SilentSwatch zone={j.zone_name} />}</div>
                      <div className="text-ink-2 text-[13px] mt-0.5 truncate" title={j.reason_core}>{j.reason_short}</div>
                      {(j.override || j.included_by) && (
                        <div className="mt-1.5 flex flex-wrap items-center gap-1.5">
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
                          className="text-xs px-2 py-1 border border-rule-2 rounded-md bg-card hover:bg-paper-2 whitespace-nowrap opacity-0 group-hover/row:opacity-100 group-focus/row:opacity-100 group-focus-within/row:opacity-100 focus:opacity-100">Override</button>
                      </td>
                    )}
                  </tr>
                ))}
              </tbody>
              <tfoot>
                <tr className="font-medium bg-paper">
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
          {p && p.selected.length > 4 && (
            <button type="button" onClick={() => setAllJobs((v) => !v)} aria-expanded={allJobs}
              className="w-full px-4 py-2.5 border-t border-rule text-sm font-medium text-accent hover:bg-paper-2 text-left">
              {allJobs ? "Show fewer jobs" : `Show all ${p.selected.length} jobs`}
            </button>
          )}
        </section>

        <aside className="col-span-4 sticky top-6 flex flex-col gap-4">
          <div className="border border-rule rounded-md bg-card p-5">
            <h2 className="text-[15px] leading-[22px] font-medium mb-3">Package settings</h2>
            <form className="flex flex-col gap-3" onSubmit={(e) => { e.preventDefault(); if (valid) run.mutate(); }}>
              <Field id="budget" label="Budget" unit="₹ lakh" value={budget} onChange={setBudget} min={0.5} max={5000} step={0.5} />
              <div className="grid grid-cols-2 gap-3">
                <Field id="crews" label="Crews" unit="crews" value={crews} onChange={setCrews} min={1} max={100} step={1} />
                <Field id="days" label="Working days" unit="days" value={days} onChange={setDays} min={1} max={90} step={1} />
              </div>
              <p className="text-xs text-muted num">Crew capacity: {crews * days} crew-days</p>
              <Field id="zonecap" label="Most any one zone can take" unit="% of budget" value={zoneCap} onChange={setZoneCap} min={5} max={100} step={5} />
              <button disabled={!valid || run.isPending} className="mt-1 px-3 py-2 rounded-md bg-accent text-white hover:bg-accent-2 text-sm font-medium disabled:opacity-40">
                {run.isPending ? "Computing…" : "Compute package"}
              </button>
              <HowButton label="Compute and show how it chooses" className="self-start" onClick={() => valid && setHow(true)} />
            </form>
          </div>
          <div className="relative h-[340px] border border-rule rounded-md overflow-hidden">
            <CityMap mode="planner" className="absolute inset-0" onAssetClick={(id) => select(id)} pins={pins} />
            {p && (
              <div className="absolute top-2 left-2 bg-card/95 border border-rule rounded-md px-2.5 py-1.5 text-xs">
                <span className="inline-grid place-items-center w-4 h-4 rounded-full border-[1.5px] border-ink bg-risk-3 text-paper text-[9px] font-semibold align-middle mr-1.5">1</span>
                Selected jobs ({p.totals.jobs}), numbered in package order
              </div>
            )}
          </div>
        </aside>
      </div>

      {ovFor && p && (
        <OverrideDialog packageId={p.id} onClose={() => setOvFor(null)} onDone={() => setStale(true)}
          t={{ assetId: ovFor.asset_id, name: ovFor.name, rank: ovFor.rank, queueSize: p.queue_size, index: ovFor.index, riskClass: ovFor.risk_class }} />
      )}
    </div>
  );
}

/** Money and crews used, risk removed against first-come-first-served, and how many jobs made it. */
function PackageFigures({ p }: { p: WorkPackage }) {
  const max = Math.max(p.totals.risk_removed, p.fcfs.risk_removed) || 1;
  return (
    <SummaryStrip label="Package figures" items={[
      {
        label: "Budget committed",
        value: inr(p.totals.cost_inr),
        aside: `of ${inr(p.budget_inr)}`,
        bar: <ShareBar share={p.totals.cost_inr / p.budget_inr} />,
        note: `${p.totals.crew_days} of ${p.crew_capacity} crew-days`,
      },
      {
        label: "Risk removed",
        value: (
          <span className="inline-flex items-center gap-1.5">
            <span data-testid="multiplier">{p.multiplier ? `${p.multiplier.toFixed(1)}×` : "n/a"}</span>
            <InfoTip label="How this package was solved">
              <span className="num" data-testid="solver">
                Solved by {p.method.startsWith("exact") ? "exact optimisation (CBC)" : "greedy fallback"} in {p.solve_seconds.toFixed(2)} s
              </span>
            </InfoTip>
          </span>
        ),
        aside: `${p.totals.risk_removed.toFixed(1)} vs ${p.fcfs.risk_removed.toFixed(1)} risk units`,
        bar: (
          <div className="flex flex-col gap-1" aria-label="Risk removed: this package against first-come-first-served">
            <div className="h-1.5 bg-paper-2 rounded-full overflow-hidden"><div className="h-full bg-ink" style={{ width: `${(p.totals.risk_removed / max) * 100}%` }} /></div>
            <div className="h-1.5 bg-paper-2 rounded-full overflow-hidden"><div className="h-full bg-rule-2" style={{ width: `${(p.fcfs.risk_removed / max) * 100}%` }} /></div>
          </div>
        ),
        note: "more risk removed than funding complaints in the order they arrived, with the same budget and crews",
      },
      {
        label: "Jobs selected",
        value: int(p.totals.jobs),
        aside: `of ${int(p.queue_size)} in queue`,
        note: p.by_zone[0]
          ? `Largest zone share: ${p.by_zone[0].zone} ${(p.by_zone[0].share * 100).toFixed(0)} % of the budget (cap ${p.zone_cap_pct.toFixed(0)} %).`
          : undefined,
      },
    ]} />
  );
}
