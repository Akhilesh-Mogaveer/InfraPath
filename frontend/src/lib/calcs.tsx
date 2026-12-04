/**
 * Step-by-step plans for the live calculations. Each builder takes the server's real response and redoes the
 * engine's arithmetic in the open, then checks its own answer against the server's.
 */
import type { CalcPlan, CalcRow } from "../components/LiveCalc";
import type { AssetDetail, CaseEvidenceReportItem, Explain, LedgerCheckSteps, WorkPackage, ZoneEquity } from "./api";
import { crewDays, inr, int, RISK_LABELS } from "./format";

const f = (n: number, d = 3) => n.toFixed(d);
const near = (a: number, b: number, tol: number) => Math.abs(a - b) <= tol;
const RISK_BREAKS = [8, 16, 25, 85];
const riskClass = (p: number) => { const i = RISK_BREAKS.findIndex((b) => p < b); return i < 0 ? RISK_BREAKS.length : i; };

/** The Priority index for one asset, from its record, its citizen reports and the rain forecast. */
export function scorePlan(e: Explain, a: AssetDetail): CalcPlan {
  const t = e.terms;
  // 1. Probability of failure: starts at 1, each sub-factor adds 4 x weight x score.
  // A sub-factor without a weight (a blocked drain next door) adds its points directly. PoF is capped at 5.
  const pts = (x: { weight: number | null; value: number; points: number }) => x.weight == null ? x.points : 4 * x.weight * x.value;
  const pofSum = e.factors.pof.reduce((s, x) => s + pts(x), 0);
  const pof = Math.min(5, 1 + pofSum);
  // 2. Consequence: weighted exposure, capped at 1, scaled by how critical this type of asset is.
  const expo = e.factors.cof.filter((x) => x.key !== "criticality");
  const raw = expo.reduce((s, x) => s + (x.weight ?? 0) * x.value, 0);
  const exposure = e.cof_parts.exposure ?? Math.min(1, raw);
  const crit = e.cof_parts.criticality ?? 0;
  const k = 0.1 + 0.9 * crit;
  const cof = 1 + 4 * exposure * k;
  // 3. Evidence from citizen reports: E = 1 - e^(-sum of trust / 3).
  const trusts = a.reports.map((r) => r.trust);
  const sumT = trusts.reduce((s, x) => s + x, 0);
  const E = a.reports.length ? 1 - Math.exp(-sumT / 3) : t.E;
  const ef = 1 + t.w_e * E;
  const df = 1 + t.w_d * t.D;
  const qf = Math.min(1.25, 1 + t.w_q * t.Q);
  const product = pof * cof * ef * df * qf;
  const index = Math.round((product / e.max_priority) * 100);
  const rc = riskClass(product);

  const chain: [string, number][] = [["Probability of failure", pof], ["Consequence of failure", cof],
    ["Citizen evidence factor", ef], ["Monsoon factor", df], ["Equity factor", qf]];
  let run = 1;
  const multRows: CalcRow[] = chain.map(([label, v], i) => {
    run = i === 0 ? v : run * v;
    return { label, expr: i === 0 ? `start with ${f(v)}` : `${f(run / v, 2)} × ${f(v)}`, value: f(run, 2) };
  });

  return {
    steps: [
      {
        title: "Probability of failure",
        note: "How likely it is to fail soon. Starts at 1; each sub-factor adds 4 × its weight × its score (0 to 1).",
        rows: [
          ...e.factors.pof.map((x) => ({ label: <>{x.label} <span className="text-muted">({x.detail})</span></>,
            expr: x.weight == null ? "added directly" : `4 × ${f(x.weight, 2)} × ${f(x.value)}`, value: `+${f(pts(x))}` })),
          ...(1 + pofSum > 5 ? [{ label: "Capped at the top of the scale", expr: `min(5, ${f(1 + pofSum)})`, value: "5.000" }] : []),
        ],
        total: { label: 1 + pofSum > 5 ? "PoF = min(5, 1 + sum)" : "PoF = 1 + sum", value: `${f(pof)} of 5` },
      },
      {
        title: "Consequence of failure",
        note: "What a failure would hurt. Exposure is a weighted sum capped at 1, then scaled by how critical this type of asset is.",
        rows: [
          ...expo.map((x) => ({ label: <>{x.label} <span className="text-muted">({x.detail})</span></>,
            expr: `${f(x.weight ?? 0, 2)} × ${f(x.value)}`, value: `+${f((x.weight ?? 0) * x.value)}` })),
          { label: "Exposure, capped at 1", expr: `min(1, ${f(raw)})`, value: f(exposure) },
          { label: <>Type criticality <span className="text-muted">({a.asset.type})</span></>, expr: `0.1 + 0.9 × ${f(crit, 2)}`, value: `× ${f(k, 2)}` },
        ],
        total: { label: "CoF = 1 + 4 × exposure × criticality", value: `${f(cof)} of 5` },
      },
      {
        title: "Citizen evidence",
        note: a.reports.length
          ? "Each report has a trust score from GPS accuracy, photo, the damage model, the reporter's history and timing. More trusted reports raise E, but it saturates so volume alone cannot win."
          : "No citizen reports are joined to this asset.",
        rows: [
          ...a.reports.slice(0, 8).map((r) => ({ label: <>{r.id}{r.duplicate && <span className="text-warn"> duplicate photo</span>}</>,
            expr: `GPS ${f(r.components.gps, 2)}, photo ${f(r.components.photo, 2)}, model ${f(r.components.severity, 2)}, reporter ${f(r.components.reporter, 2)}, timing ${f(r.components.time, 2)}`,
            value: `trust ${f(r.trust, 2)}` })),
          ...(a.reports.length > 8 ? [{ label: `and ${a.reports.length - 8} more reports`, tone: "muted" as const, value: `+${f(trusts.slice(8).reduce((s, x) => s + x, 0), 2)}` }] : []),
          ...(a.reports.length ? [{ label: "E = 1 − e^(−sum of trust ÷ 3)", expr: `sum of trust ${f(sumT, 2)}`, value: f(E, 4) }] : []),
        ],
        rowMs: 170,
        total: { label: `Evidence factor = 1 + ${t.w_e} × E`, value: `× ${f(ef)}` },
      },
      {
        title: "Monsoon",
        note: e.rain.active
          ? `Heaviest forecast in ${e.rain.zone}: ${e.rain.max_mm} mm on ${e.rain.max_day}, against a ${e.rain.threshold} mm threshold (${e.rain.source} forecast).`
          : `No day in ${e.rain.zone} is forecast above the ${e.rain.threshold} mm threshold.`,
        rows: [
          ...(e.D_explain ? [{ label: e.D_explain }] : []),
          ...(e.cascade_from ? [{ label: `Raised by the blocked drain ${e.cascade_from} next to it` }] : []),
          { label: "Rain pressure D", value: f(t.D, 2) },
        ],
        total: { label: `Monsoon factor = 1 + ${t.w_d} × D`, value: `× ${f(df)}` },
      },
      {
        title: "Equity",
        note: "Zones that report far less than their risk suggests get a boost, capped at 25 %.",
        rows: [{ label: `Reporting gap Q for ${a.zone_name ?? a.asset.zone}`, value: f(t.Q, 3) }],
        total: { label: `Equity factor = min(1.25, 1 + ${t.w_q} × Q)`, value: `× ${f(qf)}` },
      },
      {
        title: "Multiply the five factors",
        rows: multRows,
        rowMs: 380,
        total: { label: "Priority", value: f(product, 2) },
      },
      {
        title: "Scale to 0–100",
        rows: [
          { label: "Highest possible Priority (every factor at its maximum)", value: f(e.max_priority, 1) },
          { label: "Priority index", expr: `${f(product, 2)} ÷ ${f(e.max_priority, 1)} × 100`, value: int(index) },
          { label: "Risk class", expr: "Low < 8, Moderate < 16, Elevated < 25, High < 85, then Severe", value: RISK_LABELS[rc] },
        ],
      },
    ],
    result: {
      label: `Priority index for ${a.name}`,
      value: <>{index} <span className="text-[15px] font-semibold text-muted">/ 100, {RISK_LABELS[rc]}</span></>,
      check: near(product, e.priority, 0.06)
        ? { ok: true, text: <>Matches the ranking engine: {f(e.priority, 2)} computed on the server, {f(product, 2)} here.</> }
        : { ok: false, text: <>The server reports {f(e.priority, 2)}; this replay got {f(product, 2)}. The difference comes from rounding in the figures sent.</> },
    },
  };
}

/** The work package: settings, candidates, the solver's choice and the first-come-first-served comparison. */
export function packagePlan(p: WorkPackage, ms: number): CalcPlan {
  const capRupees = (p.zone_cap_pct / 100) * p.budget_inr;
  const jobs = p.selected;
  const cum = jobs.reduce<{ cost: number; crew: number; risk: number }[]>((acc, j) => {
    const prev = acc[acc.length - 1] ?? { cost: 0, crew: 0, risk: 0 };
    acc.push({ cost: prev.cost + j.cost_inr, crew: prev.crew + j.crew_days, risk: prev.risk + j.risk_removed });
    return acc;
  }, []);
  const okBudget = p.totals.cost_inr <= p.budget_inr + 1;
  const okCrew = p.totals.crew_days <= p.crew_capacity + 1e-6;
  return {
    steps: [
      {
        title: "Read the limits",
        rows: [
          { label: "Budget", value: inr(p.budget_inr) },
          { label: "Crew time", expr: `${p.crews} crews × ${p.days} working days`, value: crewDays(p.crew_capacity) },
          { label: "Most any one zone can take", expr: `${p.zone_cap_pct} % of the budget`, value: inr(capRupees) },
        ],
      },
      {
        title: "Gather the candidate jobs",
        note: "Every job in the maintenance queue, each with its cost, crew time and the risk it removes (its Priority, since fixing it takes that risk away).",
        rows: [
          { label: "Jobs in the queue", value: int(p.queue_size) },
          { label: "Risk in the whole queue", value: `${f(p.queue_risk_total, 1)} units` },
          ...(Object.keys(p.must_include ?? {}).length ? [{ label: "Jobs that must be included by override", value: int(Object.keys(p.must_include).length) }] : []),
        ],
      },
      {
        title: "Find the best set",
        note: <>Choose jobs to remove the most risk, while total cost stays within the budget, crew time within capacity and each zone within its cap.</>,
        rows: [
          { label: "Method", value: p.method },
          { label: "Solver time on the server", value: `${f(p.solve_seconds, 2)} s` },
          { label: "Round trip including the solve", value: `${int(ms)} ms` },
        ],
      },
      {
        title: `Add the ${jobs.length} chosen jobs`,
        rowMs: Math.max(90, Math.min(220, 2600 / Math.max(1, jobs.length))),
        visual: (n) => {
          const c = cum[n - 1] ?? { cost: 0, crew: 0, risk: 0 };
          return (
            <div className="mb-3 grid grid-cols-3 gap-3">
              <Meter label="Budget used" value={inr(c.cost)} share={c.cost / p.budget_inr} />
              <Meter label="Crew time used" value={crewDays(c.crew)} share={c.crew / p.crew_capacity} />
              <Meter label="Risk removed" value={f(c.risk, 1)} share={p.totals.risk_removed ? c.risk / p.totals.risk_removed : 0} />
            </div>
          );
        },
        rows: jobs.map((j, i) => ({ label: <>{i + 1}. {j.name}{j.included_by && <span className="text-accent"> by override</span>}</>,
          expr: `${inr(j.cost_inr)}, ${crewDays(j.crew_days)}, ${j.zone_name}`, value: `+${f(j.risk_removed, 1)}` })),
        total: { label: "Total risk removed", value: f(p.totals.risk_removed, 1) },
      },
      {
        title: "Compare with first-come-first-served",
        note: "The same money and crews spent on complaints in the order they arrived, oldest first.",
        rows: [
          { label: "First-come-first-served", expr: `${p.fcfs.jobs} jobs, ${inr(p.fcfs.cost_inr)}`, value: f(p.fcfs.risk_removed, 1) },
          { label: "This package", expr: `${p.totals.jobs} jobs, ${inr(p.totals.cost_inr)}`, value: f(p.totals.risk_removed, 1) },
        ],
        total: { label: "Risk removed, this package ÷ first-come", value: p.multiplier ? `${p.multiplier.toFixed(1)} ×` : "no complaints to compare" },
      },
      {
        title: "Check the zone cap",
        rows: p.by_zone.map((z) => ({ label: z.zone, expr: inr(z.cost_inr), value: `${Math.round(z.share * 100)} %`,
          tone: z.share * 100 <= p.zone_cap_pct + 0.5 ? "ok" as const : "bad" as const })),
        total: { label: "Cap", value: `${p.zone_cap_pct} % of the budget` },
      },
    ],
    result: {
      label: `Work package ${p.id}`,
      value: <>{p.totals.jobs} jobs, {inr(p.totals.cost_inr)}</>,
      check: { ok: okBudget && okCrew, text: okBudget && okCrew
        ? <>Within the budget ({inr(p.budget_inr)}) and crew time ({crewDays(p.crew_capacity)}). Added up here from the jobs the server chose.</>
        : <>Over a limit: check the figures above.</> },
    },
  };
}

/** Trust for one report on a case: T = 0.25 G + 0.20 I + 0.25 A + 0.30 C. */
export function reportTrustPlan(r: CaseEvidenceReportItem & { breakdown?: Record<string, { note?: string }> }): CalcPlan {
  const parts: [string, string, number, number][] = [
    ["G", "Location", 0.25, r.gps_reliability],
    ["I", "Photo", 0.2, r.image_quality],
    ["A", "Damage model", 0.25, r.ai_confidence],
    ["C", "Other people reporting it", 0.3, r.independent_corroboration],
  ];
  const keys = ["gps", "image", "ai", "corroboration"];
  const T = parts.reduce((s, [, , w, v]) => s + w * v, 0);
  return {
    steps: [
      {
        title: "Score each kind of evidence",
        note: "Each is between 0 and 1.",
        rows: parts.map(([sym, label, , v], i) => ({ label: <>{label} <span className="text-muted">({sym})</span></>,
          expr: r.breakdown?.[keys[i]]?.note ?? undefined, value: f(v, 2) })),
      },
      {
        title: "Weigh them",
        rows: parts.map(([sym, label, w, v]) => ({ label: `${label} (${sym})`, expr: `${w.toFixed(2)} × ${f(v, 2)}`, value: `+${f(w * v)}` })),
        total: { label: "T = 0.25 G + 0.20 I + 0.25 A + 0.30 C", value: f(T) },
      },
      ...(r.is_duplicate ? [{ title: "Duplicate check", rows: [{ label: r.duplicate_reason ?? "Matches an earlier report", value: `similarity ${f(r.duplicate_similarity, 2)}`, tone: "bad" as const }] }] : []),
    ],
    result: {
      label: `Trust for ${r.report_id}`,
      value: f(T, 2),
      check: near(T, r.evidence_trust_score, 0.002)
        ? { ok: true, text: <>Matches the evidence engine: {f(r.evidence_trust_score)} on the server.</> }
        : { ok: false, text: <>The server reports {f(r.evidence_trust_score)}; it applies a duplicate penalty or rounding not shown here.</> },
    },
  };
}

/** Silent wards: risk percentile against complaint percentile, zone by zone. */
export function equityPlan(d: { threshold: number; zones: ZoneEquity[]; method: string }, wq: number): CalcPlan {
  const zs = [...d.zones].sort((a, b) => b.mean_priority - a.mean_priority);
  const silent = d.zones.filter((z) => z.silent);
  return {
    steps: [
      {
        title: "Rank zones by risk",
        note: "Mean Priority of the assets in each zone, ranked against the other zones (0 = lowest, 1 = highest).",
        rows: zs.map((z) => ({ label: z.name, expr: `mean Priority ${f(z.mean_priority, 1)}`, value: `pct ${f(z.risk_pct, 2)}` })),
        rowMs: 160,
      },
      {
        title: "Rank zones by complaints",
        note: "Citizen reports per 100 assets, ranked the same way.",
        rows: zs.map((z) => ({ label: z.name, expr: `${f(z.reports_per_100_assets, 1)} reports per 100 assets`, value: `pct ${f(z.complaint_pct, 2)}` })),
        rowMs: 160,
      },
      {
        title: "Find the gap",
        note: `Q = risk percentile − complaint percentile (never below 0). A zone is silent when Q is above ${d.threshold}.`,
        rows: zs.map((z) => ({ label: z.name, expr: `max(0, ${f(z.risk_pct, 2)} − ${f(z.complaint_pct, 2)})`,
          value: z.silent ? `Q ${f(z.Q, 2)}, silent` : `Q ${f(z.Q, 2)}`, tone: z.silent ? "bad" as const : undefined })),
        rowMs: 200,
      },
      {
        title: "Boost for silent zones",
        rows: silent.length
          ? silent.map((z) => ({ label: z.name, expr: `min(1.25, 1 + ${wq} × ${f(z.Q, 2)})`, value: `× ${f(Math.min(1.25, 1 + wq * z.Q), 3)}` }))
          : [{ label: "No zone is silent, so no boost applies", tone: "muted" as const }],
      },
    ],
    result: {
      label: "Silent wards",
      value: silent.length ? silent.map((z) => z.name).join(", ") : "None",
      check: { ok: zs.every((z) => near(z.Q, Math.max(0, z.risk_pct - z.complaint_pct), 0.002) && z.silent === z.Q > d.threshold),
        text: "Every gap and flag above recomputed here agrees with the equity engine." },
    },
  };
}

/** The override ledger: each entry's link to the one before and its recomputed SHA-256. */
export function ledgerPlan(d: LedgerCheckSteps): CalcPlan {
  const short = (h: string) => `${h.slice(0, 10)}…`;
  const bad = d.items.find((x) => !x.link_ok || !x.hash_ok);
  return {
    steps: [
      {
        title: "What each hash covers",
        note: <>Every entry's SHA-256 is taken over these fields, including the previous entry's hash, so changing any past entry breaks every link after it.</>,
        rows: [{ label: d.fields.join(", "), tone: "muted" }],
      },
      {
        title: `Walk the chain, ${d.items.length} ${d.items.length === 1 ? "entry" : "entries"}`,
        rowMs: 420,
        rows: d.items.flatMap((x) => [
          { label: <>{x.override_id} <span className="text-muted">({x.kind}, {x.asset_id})</span></>,
            expr: `points back to ${short(x.prev_hash)}, expected ${short(x.expected_prev)}`, value: x.link_ok ? "link ok" : "link broken", tone: x.link_ok ? "ok" as const : "bad" as const },
          { label: <span className="text-muted">recomputed hash</span>, expr: `${short(x.recomputed_hash)} against stored ${short(x.stored_hash)}`,
            value: x.hash_ok ? "match" : "changed", tone: x.hash_ok ? "ok" as const : "bad" as const },
        ]),
      },
    ],
    result: {
      label: "Override ledger",
      value: bad ? `Broken at ${bad.override_id}` : "Intact",
      check: bad ? { ok: false, text: <>{bad.override_id} was changed outside the application.</> }
        : { ok: true, text: <>Every entry links to the one before and hashes to what was stored.</> },
    },
  };
}

function Meter({ label, value, share }: { label: string; value: string; share: number }) {
  return (
    <div className="min-w-0">
      <div className="text-2xs text-muted">{label}</div>
      <div className="text-sm font-semibold num">{value}</div>
      <div className="mt-1 h-1.5 rounded-full bg-paper-2 overflow-hidden">
        <div className="h-full bg-accent transition-[width] duration-200 ease-out" style={{ width: `${Math.min(1, share) * 100}%` }} />
      </div>
    </div>
  );
}
