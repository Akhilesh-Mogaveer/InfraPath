/**
 * One real case, followed through every step InfraPath takes: reported, merged with other reports, scored,
 * ranked, assigned and repaired. Nothing here is illustrative: the case is the one the queue ranks first right
 * now, and every figure, name and time on each step is read from the server. Steps play on their own and can be
 * picked; a step the case has not reached yet says so.
 */
import { useQuery } from "@tanstack/react-query";
import { AnimatePresence, animate, motion, useReducedMotion } from "framer-motion";
import { Camera, CheckCircle2, CloudRain, GitMerge, Gauge, ListOrdered, Pause, Play, UserCheck, Wrench } from "lucide-react";
import { useEffect, useMemo, useRef, useState } from "react";
import { Link } from "react-router-dom";
import { api, ops, type GrievanceDetail, type QueueItem, type WorkflowEvent } from "../../lib/api";
import { FACTOR_LABEL, RISK_COLORS, RISK_LABELS, ago, dateTime, int } from "../../lib/format";
import { ContribBar } from "../ContribBar";
import { MiniMapPicker } from "../MiniMapPicker";

const EASE = [0.25, 1, 0.5, 1] as const;
const STEP_MS = 7000;

type StepId = "report" | "merge" | "score" | "rank" | "assign" | "repair";
const STEPS: { id: StepId; title: string; icon: typeof Camera }[] = [
  { id: "report", title: "A resident reports it", icon: Camera },
  { id: "merge", title: "Reports become one case", icon: GitMerge },
  { id: "score", title: "The risk is scored", icon: Gauge },
  { id: "rank", title: "It takes its place in the queue", icon: ListOrdered },
  { id: "assign", title: "An officer is named", icon: UserCheck },
  { id: "repair", title: "The repair is done and shown", icon: Wrench },
];

const find = (h: WorkflowEvent[], status: string) => h.find((e) => e.status === status);
const hours = (a: string, b: string) => (new Date(b).getTime() - new Date(a).getTime()) / 3_600_000;

export function CaseWalkthrough() {
  const reduce = useReducedMotion();
  const queue = useQuery({ queryKey: ["queue", 5, "walkthrough"], queryFn: () => api.queue(5), staleTime: 60_000 });
  const lead = queue.data?.items.find((i) => i.case_id);
  const g = useQuery({ queryKey: ["ops-grievance", lead?.case_id], queryFn: () => ops.grievance(lead!.case_id!), enabled: !!lead?.case_id });
  const [step, setStep] = useState(0);
  const [playing, setPlaying] = useState(!reduce);
  const [inView, setInView] = useState(false);
  const box = useRef<HTMLElement>(null);

  useEffect(() => {
    const el = box.current;
    if (!el) return;
    const io = new IntersectionObserver(([e]) => setInView(e.isIntersecting), { threshold: 0.35 });
    io.observe(el);
    return () => io.disconnect();
  }, []);
  const running = playing && inView && !!g.data;
  useEffect(() => {
    if (!running) return;
    const id = window.setTimeout(() => setStep((s) => (s + 1) % STEPS.length), STEP_MS);
    return () => window.clearTimeout(id);
  }, [running, step]);

  const pick = (i: number) => { setStep(i); setPlaying(false); };
  const d = g.data;
  const reached = useMemo(() => (d ? reachedSteps(d) : null), [d]);

  return (
    <section ref={box} id="how-it-works" aria-labelledby="walk-title" className="scroll-mt-[88px] max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-16 md:py-20">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div className="max-w-[60ch]">
          <div className="inline-flex items-center gap-3 mb-2">
            <span className="h-[2px] w-6 bg-[#142B43]" aria-hidden />
            <span className="text-xs font-semibold uppercase tracking-[0.16em] text-[#142B43]">How it works</span>
          </div>
          <h2 id="walk-title" className="text-[28px] sm:text-[34px] leading-tight font-bold tracking-[-0.02em] text-[#142B43]">Follow one real case from report to repair</h2>
          <p className="text-[15px] leading-6 text-ink-2 mt-2">
            {d ? <>This is case <span className="num font-semibold text-ink">{d.id}</span>, the job ranked first right now. Every name, figure and time below is read from the server as you watch.</>
              : "Loading the case ranked first right now…"}
          </p>
        </div>
        <button type="button" onClick={() => setPlaying((p) => !p)} aria-pressed={playing}
          className="btn h-9 px-3.5 inline-flex items-center gap-2 rounded-md border border-rule-2 bg-card hover:bg-paper text-sm font-semibold">
          {playing ? <><Pause size={15} aria-hidden />Pause</> : <><Play size={15} aria-hidden />Play the steps</>}
        </button>
      </div>

      <div className="mt-8 grid grid-cols-1 lg:grid-cols-[320px_minmax(0,1fr)] gap-6">
        <ol aria-label="Steps" className="flex lg:flex-col gap-2 overflow-x-auto lg:overflow-visible -mx-6 px-6 lg:mx-0 lg:px-0 pb-1">
          {STEPS.map((s, i) => {
            const on = i === step;
            const done = reached?.[s.id];
            const Icon = s.icon;
            return (
              <li key={s.id} className="shrink-0 lg:shrink">
                <button type="button" onClick={() => pick(i)} aria-current={on ? "step" : undefined}
                  className={`relative w-[220px] lg:w-full text-left rounded-lg border px-3.5 py-3 flex items-start gap-3 overflow-hidden transition-colors ${on ? "border-accent bg-card shadow-[var(--shadow-raise)]" : "border-rule bg-card/60 hover:bg-card"}`}>
                  <span className={`shrink-0 w-8 h-8 rounded-md grid place-items-center transition-colors ${on ? "bg-accent text-white" : done === false ? "bg-paper-2 text-muted" : "bg-accent-soft text-accent"}`}>
                    <Icon size={16} aria-hidden />
                  </span>
                  <span className="min-w-0">
                    <span className="block text-xs text-muted num">Step {i + 1}</span>
                    <span className={`block text-sm font-semibold leading-5 ${done === false && !on ? "text-muted" : ""}`}>{s.title}</span>
                    {done === false && <span className="block text-2xs text-muted mt-0.5">Not reached yet</span>}
                  </span>
                  {on && running && (
                    <motion.span key={`bar-${step}`} aria-hidden className="absolute left-0 bottom-0 h-0.5 bg-accent"
                      initial={{ width: 0 }} animate={{ width: "100%" }} transition={{ duration: STEP_MS / 1000, ease: "linear" }} />
                  )}
                </button>
              </li>
            );
          })}
        </ol>

        <div className="relative min-h-[440px] rounded-xl border border-rule bg-card shadow-[var(--shadow-sheet)] overflow-hidden" aria-live="polite">
          {!d || !lead ? (
            <div className="p-8 text-sm text-muted">{g.error || queue.error ? "The server could not be reached, so the case cannot be shown." : <span className="calc-dots">Reading the case</span>}</div>
          ) : (
            <AnimatePresence mode="wait" initial={false}>
              <motion.div key={step} initial={reduce ? { opacity: 0 } : { opacity: 0, y: 12 }} animate={{ opacity: 1, y: 0 }}
                exit={reduce ? { opacity: 0 } : { opacity: 0, y: -8 }} transition={{ duration: 0.28, ease: EASE }} className="h-full">
                <Panel id={STEPS[step].id} g={d} lead={lead} queue={queue.data!.items} size={queue.data!.queue_size} rain={queue.data!.rain_active} />
              </motion.div>
            </AnimatePresence>
          )}
        </div>
      </div>
    </section>
  );
}

function reachedSteps(g: GrievanceDetail): Record<StepId, boolean> {
  return {
    report: true, merge: g.report_count > 1, score: true, rank: g.rank != null,
    assign: !!g.officer, repair: g.status === "Resolved",
  };
}

function Panel({ id, g, lead, queue, size, rain }: { id: StepId; g: GrievanceDetail; lead: QueueItem; queue: QueueItem[]; size: number; rain: boolean }) {
  const first = g.reports.reduce((a, b) => (a.at < b.at ? a : b));
  switch (id) {
    case "report": return (
      <div className="grid grid-cols-1 md:grid-cols-2 h-full">
        <MiniMapPicker lonlat={g.lonlat} interactive={false} className="h-56 md:h-full min-h-[240px]" />
        <div className="p-6 flex flex-col gap-4">
          <Lead>A resident near {g.zone_name} pins the spot on their phone and says what is wrong. No name or phone number is needed.</Lead>
          <Card>
            <Row k="Report" v={<span className="num">{first.id}</span>} />
            <Row k="Problem" v={g.title.split(" at ")[0]} />
            <Row k="Received" v={<time dateTime={first.at}>{dateTime(first.at)}</time>} />
            <Row k="Severity read from it" v={<span className="num">{first.severity.toFixed(1)} of 5</span>} />
            <Row k="How much it counts" v={<span className="num">{first.trust != null ? first.trust.toFixed(2) : "–"} of 1</span>} />
          </Card>
          <Note>How much a report counts depends on its GPS accuracy, photo, severity, the reporter's record and timing.</Note>
        </div>
      </div>
    );
    case "merge": return <Merge g={g} />;
    case "score": return <Score g={g} lead={lead} />;
    case "rank": return (
      <div className="p-6 flex flex-col gap-4">
        <Lead>Every road, drain, streetlight and pipe is ranked by its score. This case's asset is <span className="num font-semibold">{int(g.rank ?? 0)}</span> of <span className="num">{int(size)}</span>.</Lead>
        <ol className="flex flex-col gap-1.5">
          {queue.map((q, i) => {
            const me = q.asset_id === g.asset_id;
            return (
              <motion.li key={q.asset_id} initial={{ opacity: 0, x: -8 }} animate={{ opacity: 1, x: 0 }} transition={{ delay: 0.08 * i, duration: 0.3, ease: EASE }}
                className={`flex items-center gap-3 rounded-md px-3 py-2.5 border ${me ? "border-accent bg-accent-soft" : "border-rule"}`}>
                <span className="num w-6 text-sm font-semibold text-ink-2">{q.rank}</span>
                <span aria-hidden className="w-2.5 h-2.5 rounded-full shrink-0" style={{ background: RISK_COLORS[q.risk_class] }} />
                <span className="flex-1 min-w-0 text-sm truncate">{q.name}</span>
                {q.escalated && <span className="hidden sm:inline-flex items-center gap-1 text-2xs font-semibold text-accent-2"><CloudRain size={12} aria-hidden />rain</span>}
                <span className="num text-sm font-semibold">{q.index}</span>
              </motion.li>
            );
          })}
        </ol>
        {rain && <Note>Heavy rain is in the forecast, so drains and low-lying roads that would flood have moved up. Without rain this asset would be {lead.dry_rank === lead.rank ? "in the same place" : <>at <span className="num">{lead.dry_rank}</span></>}.</Note>}
        {lead.base_rank !== lead.rank && <Note>An engineer moved it from {lead.base_rank} to {lead.rank}, and the reason is kept in the tamper-evident override ledger.</Note>}
      </div>
    );
    case "assign": return <Assign g={g} />;
    case "repair": return <Repair g={g} />;
  }
}

function Merge({ g }: { g: GrievanceDetail }) {
  const reduce = useReducedMotion();
  const n = Math.min(g.reports.length, 14);
  const dots = useMemo(() => Array.from({ length: n }, (_, i) => {
    const a = (i / n) * Math.PI * 2 + 0.4;
    return { x: 150 + Math.cos(a) * 120, y: 110 + Math.sin(a) * 85 };
  }), [n]);
  const joined = g.history.filter((h) => h.action.startsWith("Another report joined"));
  return (
    <div className="grid grid-cols-1 md:grid-cols-2 h-full">
      <div className="bg-paper grid place-items-center p-4">
        <svg viewBox="0 0 300 220" className="w-full max-w-[340px]" role="img" aria-label={`${g.report_count} reports merged into case ${g.id}`}>
          {dots.map((p, i) => (
            <motion.line key={`l${i}`} x1={p.x} y1={p.y} x2={150} y2={110} stroke="var(--color-rule-2)" strokeWidth={1}
              initial={reduce ? false : { pathLength: 0 }} animate={{ pathLength: 1 }} transition={{ delay: 0.5 + i * 0.06, duration: 0.4 }} />
          ))}
          {dots.map((p, i) => (
            <motion.circle key={`d${i}`} r={7} fill="var(--color-ink-2)"
              initial={reduce ? { cx: p.x, cy: p.y } : { cx: 150, cy: 110, opacity: 0 }} animate={{ cx: p.x, cy: p.y, opacity: 1 }}
              transition={{ delay: i * 0.06, duration: 0.5, ease: EASE }} />
          ))}
          <motion.circle cx={150} cy={110} r={30} fill="var(--color-accent)" initial={reduce ? false : { scale: 0 }} animate={{ scale: 1 }}
            transition={{ delay: 0.9, type: "spring", stiffness: 260, damping: 18 }} style={{ transformOrigin: "150px 110px" }} />
          <text x={150} y={114} textAnchor="middle" fontSize={12} fontWeight={700} fill="#fff">{g.id}</text>
        </svg>
      </div>
      <div className="p-6 flex flex-col gap-4">
        <Lead>Reports about the same thing are matched to the asset on the map and merged, so the city sees how many people it affects instead of a pile of duplicates.</Lead>
        <Card>
          <Row k="Matched to" v={g.asset_name} />
          <Row k="Reports on this case" v={<Count to={g.report_count} />} />
          <Row k="High-trust reports" v={<Count to={g.corroborating} />} />
          <Row k="Evidence strength" v={<span className="num">{g.evidence.toFixed(2)} of 1</span>} />
          {joined.length > 0 && <Row k="Latest joined" v={ago(joined[joined.length - 1].at)} />}
        </Card>
      </div>
    </div>
  );
}

function Score({ g, lead }: { g: GrievanceDetail; lead: QueueItem }) {
  const facs = (Object.keys(g.contributions) as (keyof typeof g.contributions)[]).sort((a, b) => g.contributions[b] - g.contributions[a]);
  return (
    <div className="p-6 flex flex-col gap-5">
      <Lead>The asset is scored on how likely it is to fail and what happens if it does, then weighed with citizen evidence, the rain forecast and fairness between wards.</Lead>
      <div className="flex flex-wrap items-end gap-x-8 gap-y-3">
        <div>
          <p className="text-xs text-muted">Priority index</p>
          <p className="text-[44px] leading-none font-bold"><Count to={lead.index} /><span className="text-base text-muted font-normal"> of 100</span></p>
        </div>
        <div className="flex gap-6 text-sm">
          <div><p className="text-xs text-muted">Likelihood of failure</p><p className="num font-semibold text-lg">{g.pof.toFixed(1)}<span className="text-muted text-sm font-normal"> of 5</span></p></div>
          <div><p className="text-xs text-muted">Consequence</p><p className="num font-semibold text-lg">{g.cof.toFixed(1)}<span className="text-muted text-sm font-normal"> of 5</span></p></div>
          <div><p className="text-xs text-muted">Risk</p><p className="font-semibold text-lg flex items-center gap-1.5"><span aria-hidden className="w-2.5 h-2.5 rounded-full" style={{ background: RISK_COLORS[lead.risk_class] }} />{RISK_LABELS[lead.risk_class]}</p></div>
        </div>
      </div>
      <motion.div initial={{ clipPath: "inset(0 100% 0 0)" }} animate={{ clipPath: "inset(0 0% 0 0)" }} transition={{ duration: 0.9, delay: 0.2, ease: EASE }}>
        <ContribBar c={g.contributions} height={12} />
      </motion.div>
      <ul className="grid grid-cols-2 sm:grid-cols-5 gap-2">
        {facs.map((f, i) => (
          <motion.li key={f} initial={{ opacity: 0, y: 6 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: 0.5 + i * 0.07 }}
            className="rounded-md border border-rule px-2.5 py-2">
            <p className="text-xs text-muted">{FACTOR_LABEL[f]}</p>
            <p className="num font-semibold">{Math.round(g.contributions[f] * 100)}%</p>
          </motion.li>
        ))}
      </ul>
      {g.reason && <Note>Why, in the engine's words: “{g.reason}”</Note>}
    </div>
  );
}

function Assign({ g }: { g: GrievanceDetail }) {
  const review = find(g.history, "Under Review");
  const assigned = find(g.history, "Assigned");
  const took = g.assigned_at ? hours(g.created_at, g.assigned_at) : null;
  const pct = took != null ? Math.min(took / g.sla_hours, 1.2) : null;
  return (
    <div className="p-6 flex flex-col gap-5">
      <Lead>The case goes to the department responsible, which has a set time to put a named officer on it.</Lead>
      <Card>
        <Row k="Department" v={g.department} />
        {review && <Row k="Checked by" v={<>{review.actor}, {dateTime(review.at)}</>} />}
        <Row k="Officer" v={g.officer ?? <span className="text-muted">Not named yet</span>} />
        {assigned && <Row k="Named" v={dateTime(assigned.at)} />}
      </Card>
      <div>
        <div className="flex justify-between text-xs text-muted">
          <span>Time to name an officer</span><span className="num">target {g.sla_hours} h</span>
        </div>
        <div className="relative h-3 rounded-full bg-paper-2 mt-1.5 overflow-hidden">
          {pct != null && (
            <motion.div className={`h-full rounded-full ${g.assigned_late ? "bg-warn" : "bg-ok"}`} initial={{ width: 0 }}
              animate={{ width: `${Math.min(pct, 1) * 100}%` }} transition={{ duration: 0.8, delay: 0.2, ease: EASE }} />
          )}
        </div>
        <p className="text-sm mt-2">
          {took == null ? "Still waiting for an officer." : <><span className="num font-semibold">{took.toFixed(1)} h</span>, {g.assigned_late ? "later than the target." : "inside the target."}</>}
        </p>
      </div>
    </div>
  );
}

function Repair({ g }: { g: GrievanceDetail }) {
  const started = find(g.history, "In Progress");
  const resolved = find(g.history, "Resolved");
  const rows: { label: string; at?: string; done: boolean }[] = [
    { label: "Work started on site", at: started?.at, done: !!started },
    { label: "After-repair photo attached", at: resolved?.at, done: !!g.after_photo_url },
    { label: "Case closed, and its evidence leaves the ranking", at: resolved?.at, done: g.status === "Resolved" },
    { label: "Everyone who reported it sees the photo", at: resolved?.at, done: g.status === "Resolved" },
  ];
  return (
    <div className="grid grid-cols-1 md:grid-cols-2 h-full">
      <div className="p-6 flex flex-col gap-4">
        <Lead>A case can only be closed with a photo of the finished repair. The residents who reported it are told, and see that photo.</Lead>
        <ol className="flex flex-col gap-3">
          {rows.map((r, i) => (
            <motion.li key={r.label} initial={{ opacity: 0, x: -6 }} animate={{ opacity: 1, x: 0 }} transition={{ delay: 0.1 + i * 0.1 }} className="flex items-start gap-3">
              {r.done ? <CheckCircle2 size={18} className="text-ok shrink-0 mt-0.5" aria-hidden />
                : <span aria-hidden className="w-[18px] h-[18px] mt-0.5 rounded-full border-2 border-dashed border-rule-2 shrink-0" />}
              <span className="text-sm">
                <span className={r.done ? "font-medium" : "text-muted"}>{r.label}</span>
                <span className="block text-xs text-muted">{r.done && r.at ? dateTime(r.at) : r.done ? "" : "Not yet"}</span>
              </span>
            </motion.li>
          ))}
        </ol>
        <Link to={`/track/${g.id}`} className="mt-auto text-sm font-semibold text-accent hover:underline w-fit">Open the public tracker for {g.id}</Link>
      </div>
      <div className="bg-paper grid place-items-center p-6">
        {g.after_photo_url ? <img src={g.after_photo_url} alt="Photo of the finished repair" className="w-full max-h-72 object-cover rounded-md border border-rule" />
          : (
            <div className="text-center">
              <span className="mx-auto w-14 h-14 rounded-full bg-card border border-rule grid place-items-center text-muted"><Camera size={22} aria-hidden /></span>
              <p className="text-sm font-medium mt-3">{g.status === "In Progress" ? "Repair under way" : "Waiting for the repair"}</p>
              <p className="text-xs text-muted mt-1 max-w-[28ch]">The after-repair photo appears here once {g.officer?.split(" (")[0] ?? "the officer"} has its proof of work verified.</p>
            </div>
          )}
      </div>
    </div>
  );
}

function Count({ to }: { to: number }) {
  const ref = useRef<HTMLSpanElement>(null);
  const reduce = useReducedMotion();
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    if (reduce) { el.textContent = int(to); return; }
    const c = animate(0, to, { duration: 0.8, ease: EASE, onUpdate: (v) => { el.textContent = int(Math.round(v)); } });
    return () => c.stop();
  }, [to, reduce]);
  return <span ref={ref} className="num">0</span>;
}

const Lead = ({ children }: { children: React.ReactNode }) => <p className="text-[15px] leading-6 text-ink">{children}</p>;
const Note = ({ children }: { children: React.ReactNode }) => <p className="text-[13px] leading-5 text-ink-2 border-l-2 border-accent pl-3">{children}</p>;
const Card = ({ children }: { children: React.ReactNode }) => <dl className="rounded-lg border border-rule divide-y divide-rule">{children}</dl>;
const Row = ({ k, v }: { k: string; v: React.ReactNode }) => (
  <div className="flex items-baseline justify-between gap-4 px-3.5 py-2.5 text-sm">
    <dt className="text-muted shrink-0">{k}</dt><dd className="font-medium text-right">{v}</dd>
  </div>
);
