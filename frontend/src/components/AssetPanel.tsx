import { useQuery } from "@tanstack/react-query";
import { motion, useReducedMotion } from "framer-motion";
import { ChevronRight, ImageOff, X } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { api, type ReportView, type SubFactor } from "../lib/api";
import { CATEGORY_LABEL, TRUST_LABEL, ago, crewDays, dateTime, inr, int } from "../lib/format";
import { useUI } from "../lib/store";
import { ScoreCalc } from "./Calcs";
import { ContribBar, ContribLegend } from "./ContribBar";
import { HowButton } from "./LiveCalc";
import { DelaySimulator } from "./DelaySimulator";
import { OverrideForm } from "./OverrideForm";
import { OverrideTag, RainTag } from "./Queue";
import { RiskBadge } from "./RiskBadge";
import { ErrorNote, Skel } from "./States";


function Section({ title, children, aside, sid }: { title: string; children: React.ReactNode; aside?: React.ReactNode; sid?: string }) {
  return (
    <section data-section={sid} className="px-5 py-4 border-t border-rule">
      <div className="flex items-baseline justify-between mb-2.5">
        <h3 className="text-sm font-semibold">{title}</h3>
        {aside}
      </div>
      {children}
    </section>
  );
}

/** A section that starts closed: detail for whoever wants it, out of the way for everyone else. */
function Fold({ title, children, open, onToggle, aside, sid }:
  { title: string; children: React.ReactNode; sid?: string; open?: boolean; onToggle?: (o: boolean) => void; aside?: React.ReactNode }) {
  return (
    <details data-section={sid} open={open} onToggle={(e) => onToggle?.((e.currentTarget as HTMLDetailsElement).open)}
      className="group/fold border-t border-rule">
      <summary className="px-5 py-3.5 flex items-baseline gap-2 cursor-pointer list-none hover:bg-paper-2 [&::-webkit-details-marker]:hidden">
        <ChevronRight size={14} aria-hidden className="self-center text-muted transition-transform group-open/fold:rotate-90" />
        <h3 className="text-sm font-semibold">{title}</h3>
        {aside && <span className="ml-auto text-xs text-muted">{aside}</span>}
      </summary>
      <div className="px-5 pb-4">{children}</div>
    </details>
  );
}

function Term({ k, v, note }: { k: React.ReactNode; v: string; note?: React.ReactNode }) {
  return (
    <div className="grid grid-cols-[1fr_auto] gap-x-3 py-1.5 border-b border-rule last:border-b-0">
      <span className="text-sm">{k}{note && <span className="block text-xs text-muted">{note}</span>}</span>
      <span className="num text-sm font-medium text-right">{v}</span>
    </div>
  );
}

/** PoF or CoF broken into the points each sub-factor adds (both scales start at 1). */
function SubFactors({ title, total, items }: { title: React.ReactNode; total: number; items: SubFactor[] }) {
  const max = Math.max(...items.map((f) => f.points), 0.01);
  return (
    <div className="py-2 border-b border-rule">
      <div className="flex items-baseline justify-between">
        <span className="text-sm">{title}</span>
        <span className="num text-sm font-medium">{total.toFixed(2)} / 5</span>
      </div>
      <ul className="mt-1.5 flex flex-col gap-1">
        {items.map((f) => (
          <li key={f.key} className="grid grid-cols-[minmax(0,1fr)_64px_44px] gap-x-2 items-center text-xs">
            <span className={`truncate ${f.key === "cascade" ? "font-medium text-ink" : "text-ink-2"}`} title={`${f.label}: ${f.detail}`}>
              {f.label} <span className="text-muted">· {f.detail}</span>
            </span>
            <span className="h-1.5 bg-paper-2 rounded-[1px] overflow-hidden" aria-hidden>
              <span className={`block h-full ${f.key === "cascade" ? "bg-accent" : "bg-ink-2"}`} style={{ width: `${(f.points / max) * 100}%` }} />
            </span>
            <span className="num text-right text-ink">+{f.points.toFixed(2)}</span>
          </li>
        ))}
      </ul>
    </div>
  );
}

function ReportRow({ r }: { r: ReportView }) {
  return (
    <li className="py-2.5 border-b border-rule last:border-b-0 grid grid-cols-[56px_1fr] gap-3">
      {r.photo_url ? (
        <img src={r.photo_url} alt={`Citizen photo for report ${r.id}`} className="size-14 object-cover rounded-sm border border-rule" />
      ) : (
        <span className="size-14 rounded-sm border border-rule bg-paper-2 grid place-items-center text-center text-2xs text-muted leading-3 px-1">
          {r.photo ? <>photo<br />on file</> : <><ImageOff size={14} className="mx-auto mb-0.5" />none</>}
        </span>
      )}
      <div className="min-w-0">
        <div className="flex items-baseline gap-2 text-xs">
          <span className="num font-medium text-sm">{r.id}</span>
          <span className="text-muted">{ago(r.created_at)}</span>
          <span className="ml-auto num">trust <span className="font-semibold">{r.trust.toFixed(2)}</span></span>
        </div>
        <div className="grid grid-cols-5 gap-1.5 mt-1.5">
          {Object.entries(r.components).map(([k, v]) => (
            <div key={k} title={`${TRUST_LABEL[k]}: ${v.toFixed(2)}`}>
              <div className="h-1 bg-paper-2 rounded-[1px] overflow-hidden">
                <div className="h-full bg-accent" style={{ width: `${v * 100}%` }} />
              </div>
              <div className="text-2xs text-muted mt-0.5 flex justify-between"><span>{TRUST_LABEL[k]}</span><span className="num">{v.toFixed(1)}</span></div>
            </div>
          ))}
        </div>
        <div className="text-xs text-ink-2 mt-1">
          {[
            r.gps_accuracy_m != null && `±${Math.round(r.gps_accuracy_m)} m GPS`,
            r.duplicate && "duplicate photo",
            r.reporter_history,
            `severity ${r.severity.toFixed(1)}/5`,
          ].filter(Boolean).join(", ")}
        </div>
        {r.note && <p className="text-xs mt-1 italic text-ink-2">“{r.note}”</p>}
      </div>
    </li>
  );
}

export function AssetPanel({ id, onClose }: { id: string; onClose: () => void }) {
  const [howOpen, setHowOpen] = useState(false);
  const detail = useQuery({ queryKey: ["asset", id], queryFn: () => api.asset(id) });
  const explain = useQuery({ queryKey: ["explain", id], queryFn: () => api.explain(id) });
  const meta = useQuery({ queryKey: ["meta"], queryFn: api.meta, staleTime: Infinity });
  const role = useUI((s) => s.role);
  const reduce = useReducedMotion();
  const closeRef = useRef<HTMLButtonElement>(null);
  const [ovOpen, setOvOpen] = useState(false);
  const ovRef = useRef<HTMLDivElement>(null);
  const openOverride = () => { setOvOpen(true); requestAnimationFrame(() => ovRef.current?.scrollIntoView({ block: "start", behavior: "smooth" })); };

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape" && !(e.target instanceof HTMLInputElement || e.target instanceof HTMLTextAreaElement)) onClose();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);
  useEffect(() => { closeRef.current?.focus({ preventScroll: true }); }, [id]);

  const d = detail.data;
  const x = explain.data;

  // Guide links add ?section=delay (or why, how, evidence, record, override): open that part and bring it into view.
  const panelRef = useRef<HTMLElement>(null);
  const jumped = useRef<string | null>(null);
  useEffect(() => {
    const sid = new URLSearchParams(window.location.search).get("section");
    if (!sid || !d || !x || jumped.current === id) return;
    jumped.current = id;
    if (sid === "override") setOvOpen(true);
    requestAnimationFrame(() => {
      const el = panelRef.current?.querySelector<HTMLElement>(`[data-section="${CSS.escape(sid)}"]`);
      if (!el) return;
      if (el instanceof HTMLDetailsElement) el.open = true;
      el.scrollIntoView({ block: "start", behavior: reduce ? "auto" : "smooth" });
      el.classList.add("section-flash");
      window.setTimeout(() => el.classList.remove("section-flash"), 1800);
    });
  }, [id, d, x, reduce]);
  const a = d?.asset;
  return (
    <motion.aside
      key="panel"
      ref={panelRef}
      role="dialog"
      aria-label={d ? `${d.name}: why this, why now` : "Asset detail"}
      initial={reduce ? false : { y: 8, opacity: 0 }}
      animate={{ x: 0, opacity: 1 }}
      exit={{ opacity: 0, transition: { duration: 0.1 } }}
      transition={{ duration: 0.2, ease: [0.25, 1, 0.5, 1] }}
      className="flex-1 min-h-0 bg-card border border-rule rounded-md flex flex-col overflow-hidden"
    >
      <header className="px-5 pt-4 pb-3 flex items-start gap-3">
        <div className="min-w-0 flex-1">
          <div className="text-xs text-muted">{d ? `${d.type_label} in ${d.zone_name}` : <Skel w={120} h={12} />}</div>
          <h2 className="text-xl font-semibold tracking-[-0.01em] mt-0.5">{d ? d.name : <Skel w={260} h={22} />}</h2>
        </div>
        <button ref={closeRef} onClick={onClose} aria-label="Close panel (Esc)" className="p-1.5 -mr-1.5 rounded-sm hover:bg-paper-2">
          <X size={18} />
        </button>
      </header>
      <div className="flex-1 overflow-y-auto">
        {detail.isError && <div className="p-5"><ErrorNote error={detail.error} onRetry={() => detail.refetch()} /></div>}
        {d && a && (
          <>
            <div className="px-5 pb-4">
              <div className="flex flex-wrap items-center gap-x-5 gap-y-2">
                <RiskBadge index={d.index} rc={d.risk_class} size="lg" />
                {d.rank ? (
                  <span className="text-sm">Rank <span className="num font-semibold">{d.rank}</span> of <span className="num">{int(d.queue_size)}</span></span>
                ) : (
                  <span className="text-sm text-muted">Not in the maintenance queue</span>
                )}
                {d.override && <OverrideTag o={d.override} />}
                {d.escalated && d.rank && <RainTag q={{ rank: d.rank, dry_rank: d.dry_rank ?? d.rank }} />}
                {a.provisional && <span className="text-2xs px-1.5 py-px rounded-sm border border-dashed border-ink-2">Provisional asset, created from a citizen report</span>}
              </div>
              <p className="text-md mt-3 leading-6">{d.reason}</p>
              <div className="mt-4 flex flex-wrap items-center gap-x-6 gap-y-2 text-sm">
                <span><span className="text-muted">Job </span>{a.job}</span>
                <span className="num"><span className="text-muted">Estimate </span>{inr(a.cost_inr)}, {crewDays(a.crew_days)}</span>
                {role !== "citizen" && d.rank && (
                  <button type="button" onClick={openOverride}
                    className="ml-auto px-3 py-1.5 rounded-sm border border-ink text-sm font-medium hover:bg-paper-2">Override rank</button>
                )}
              </div>
            </div>

            <Section sid="why" title="Why this, why now" aside={<HowButton onClick={() => setHowOpen(true)} />}>
              <ScoreCalc id={id} open={howOpen} onClose={() => setHowOpen(false)} />
              <ContribBar c={d.contributions} height={10} />
              <ContribLegend c={d.contributions} className="mt-2" />
              {x ? (
                <details data-section="how" className="mt-3 group/how">
                  <summary className="text-sm text-accent cursor-pointer list-none [&::-webkit-details-marker]:hidden">
                    <span className="group-open/how:hidden">How this score is worked out</span>
                    <span className="hidden group-open/how:inline">Hide the working</span>
                  </summary>
                  <p className="text-xs text-muted mt-2 num">
                    Priority {x.priority.toFixed(1)} of a possible {x.max_priority.toFixed(0)} = PoF {x.terms.PoF.toFixed(2)} × CoF {x.terms.CoF.toFixed(2)} × {x.terms.evidence_factor.toFixed(2)} × {x.terms.monsoon_factor.toFixed(2)} × {x.terms.equity_factor.toFixed(2)}
                  </p>
                  <div className="mt-3">
                  <SubFactors title="Likelihood of failure (PoF)" total={x.terms.PoF} items={x.factors.pof} />
                  <SubFactors title="Consequence of failure (CoF)" total={x.terms.CoF} items={x.factors.cof} />
                  <Term k={<>Evidence E <span className="text-muted">× w<sub>e</sub> {x.terms.w_e}</span></>} v={`${x.terms.E.toFixed(2)} → ×${x.terms.evidence_factor.toFixed(2)}`} />
                  <Term k={<>Monsoon delay risk D <span className="text-muted">× w<sub>d</sub> {x.terms.w_d}</span></>} v={`${x.terms.D.toFixed(2)} → ×${x.terms.monsoon_factor.toFixed(2)}`}
                    note={x.D_explain ? <>{x.rain.zone}: {x.D_explain}</> : undefined} />
                  <Term k={<>Equity boost Q <span className="text-muted">× w<sub>q</sub> {x.terms.w_q}</span></>} v={`${x.terms.Q.toFixed(2)} → ×${x.terms.equity_factor.toFixed(2)}`} />
                  <p className="text-xs text-muted mt-2 num">
                    {x.terms.PoF.toFixed(2)} × {x.terms.CoF.toFixed(2)} × {x.terms.evidence_factor.toFixed(2)} × {x.terms.monsoon_factor.toFixed(2)} × {x.terms.equity_factor.toFixed(2)} = {x.priority.toFixed(1)};{" "}
                    {x.priority.toFixed(1)} ÷ {x.max_priority.toFixed(0)} × 100 = index {x.index}
                  </p>
                  </div>
                </details>
              ) : <Skel h={60} className="mt-3" />}
            </Section>

            <Section sid="delay" title="Cost of delay">
              {meta.data && <DelaySimulator assetId={id} breaks={meta.data.risk_breaks} />}
            </Section>

            <Fold sid="evidence" title="Citizen evidence"
              aside={<span className="num">{d.reports.length ? `${d.reports.length} report${d.reports.length === 1 ? "" : "s"}` : "none"}</span>}>
              {d.cases.length === 0 ? (
                <p className="text-sm text-ink-2">No citizen reports. Ranked on condition and consequence alone.</p>
              ) : (
                <>
                  {d.cases.map((c) => (
                    <p key={c.id} className="text-sm mb-2">
                      <span className="num font-medium">{c.n}</span> {CATEGORY_LABEL[c.category].toLowerCase()} report{c.n === 1 ? "" : "s"},{" "}
                      <span className="num">{c.n_strong}</span> high-trust. Combined trust <span className="num">{c.sum_trust.toFixed(1)}</span>{" "}
                      gives evidence E = 1 − e<sup>−{c.sum_trust.toFixed(1)}/3</sup> = <span className="num font-medium">{c.E.toFixed(2)}</span>.
                    </p>
                  ))}
                  <ul className="mt-1">{d.reports.slice(0, 12).map((r) => <ReportRow key={r.id} r={r} />)}</ul>
                  {d.reports.length > 12 && <p className="text-xs text-muted mt-2">and {d.reports.length - 12} more reports</p>}
                </>
              )}
            </Fold>

            <Fold sid="record" title="Asset record">
              <dl className="grid grid-cols-2 gap-x-6 gap-y-2 text-sm">
                {[
                  ["Job", a.job],
                  ["Estimate", `${inr(a.cost_inr)}, ${crewDays(a.crew_days)}`],
                  ["Installed", `${a.install_year} (${d.age_years} years)`],
                  ["Last inspected", `${int(a.last_inspection_days)} days ago`],
                  ["Condition index", `${a.condition} of 100`],
                  ["Past failures", String(a.past_failures)],
                  ["Nearest hospital", a.near_hospital_m != null ? `${a.near_hospital_m} m` : "—"],
                  ["Nearest school", a.near_school_m != null ? `${a.near_school_m} m` : "—"],
                  ["Street", a.street || "Unnamed"],
                  ["Source", a.provisional ? "Citizen report" : a.source === "generated" ? "Generated along road" : "OpenStreetMap"],
                ].map(([k, v]) => (
                  <div key={k}><dt className="text-xs text-muted">{k}</dt><dd className="num">{v}</dd></div>
                ))}
              </dl>
            </Fold>

            {role !== "citizen" && d.rank && (
              <div ref={ovRef}>
                <Fold sid="override" title="Override rank" open={ovOpen} onToggle={setOvOpen}>
                  <OverrideForm t={{ assetId: id, name: d.name, rank: d.rank, queueSize: d.queue_size, index: d.index, riskClass: d.risk_class }} />
                </Fold>
              </div>
            )}
            <div className="h-6" />
          </>
        )}
        {detail.isLoading && (
          <div className="px-5 flex flex-col gap-3"><Skel h={28} w={200} /><Skel h={40} /><Skel h={10} /><Skel h={160} /><Skel h={160} /></div>
        )}
      </div>
      {d && <footer className="px-5 py-2 border-t border-rule text-2xs text-muted">Last report {d.reports[0] ? dateTime(d.reports[0].created_at) : "none"}</footer>}
    </motion.aside>
  );
}
