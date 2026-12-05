/**
 * Complaint status, for anyone who complained: type the number from the receipt (RP-… or C-…) and see how far
 * the complaint has got, who has it, how long the department took against its target, what has happened, and,
 * once someone other than the officer has checked the proof, photos of the finished work. No sign-in, and never
 * who complained.
 */
import { useQuery } from "@tanstack/react-query";
import { motion, useReducedMotion } from "framer-motion";
import { Check, Clock, Search, ShieldCheck } from "lucide-react";
import { useEffect, useState } from "react";
import { Link, useNavigate, useParams } from "react-router-dom";
import { CitizenShell } from "../components/CitizenShell";
import { MiniMapPicker } from "../components/MiniMapPicker";
import { ErrorNote, Skel } from "../components/States";
import { ApiError, ops, type ComplaintStatus } from "../lib/api";
import { agoL, caseTitle, dateL, trAction, tv, useT, type Key, type T } from "../lib/i18n";

const RECENT = "infrapath.status.recent";
const readRecent = (): string[] => { try { return JSON.parse(localStorage.getItem(RECENT) ?? "[]"); } catch { return []; } };
const VALID = /^(RP-\d+|C-\d+)$/i;

function nowLine(t: T, d: ComplaintStatus): string {
  if (d.closed_without_repair) return t("cs.now.rejected");
  const stage = d.stages[d.stage];
  if (stage === "assigned") return t("cs.now.assigned", { officer: d.officer ?? "" });
  if (stage === "fixed") return d.proof?.state === "verified" ? t("cs.now.fixed", { date: dateL(t, d.proof.at) }) : t("cs.now.fixedPlain");
  return t(`cs.now.${stage}` as Key);
}

function eventText(t: T, e: ComplaintStatus["timeline"][number], report: string | undefined): string {
  if (e.kind === "assigned" || e.kind === "status") return trAction(t, e.text);
  if (e.kind === "your_report") return t("cs.ev.your_report", { id: report ?? "" });
  return t(`cs.ev.${e.kind}` as Key);
}

/** Six stages from received to fixed, with the current one marked. */
function Stages({ d }: { d: ComplaintStatus }) {
  const t = useT();
  const reduce = useReducedMotion();
  const done = d.stages[d.stage] === "fixed";
  const n = d.stages.length;
  return (
    <div>
      <div aria-hidden className="grid gap-1.5" style={{ gridTemplateColumns: `repeat(${n}, minmax(0, 1fr))` }}>
        {d.stages.map((s, i) => (
          <span key={s} className="h-1.5 rounded-full bg-rule overflow-hidden">
            <motion.span className={`block h-full rounded-full ${done ? "bg-ok" : "bg-accent"}`} initial={reduce ? false : { width: 0 }}
              animate={{ width: i <= d.stage ? "100%" : 0 }} transition={{ duration: 0.35, delay: reduce ? 0 : 0.1 + i * 0.09, ease: [0.25, 1, 0.5, 1] }} />
          </span>
        ))}
      </div>
      <ol aria-label={t("cs.title")} className="mt-3 grid grid-cols-2 sm:grid-cols-3 gap-x-4 gap-y-2">
        {d.stages.map((s, i) => {
          const now = i === d.stage;
          return (
            <li key={s} aria-current={now ? "step" : undefined}
              className={`flex items-center gap-2 text-[13px] leading-5 ${now ? "text-ink font-semibold" : i < d.stage ? "text-ink-2" : "text-muted"}`}>
              <span className="num text-xs w-4 shrink-0 text-center">
                {i < d.stage || (now && done) ? <Check size={13} aria-hidden className={done ? "text-ok" : "text-accent"} />
                  : now ? (
                    <span aria-hidden className="relative inline-block w-2 h-2">
                      {!reduce && <span className="absolute inset-0 rounded-full bg-accent/40 animate-ping" />}
                      <span className="absolute inset-0 rounded-full bg-accent" />
                    </span>
                  ) : i + 1}
              </span>
              {t(`cs.stage.${s}` as Key)}
            </li>
          );
        })}
      </ol>
    </div>
  );
}

function Result({ d }: { d: ComplaintStatus }) {
  const t = useT();
  const reduce = useReducedMotion();
  const nf = new Intl.NumberFormat(t.locale, { maximumFractionDigits: 1 });
  const rejected = d.closed_without_repair;
  const reason = rejected ? [...d.timeline].reverse().find((e) => e.status === "Rejected")?.note : undefined;
  const returned = !rejected && d.stage === 3 ? [...d.timeline].reverse().find((e) => e.kind.startsWith("proof_")) : undefined;
  const fixed = d.stages[d.stage] === "fixed";

  return (
    <motion.article key={d.case_id} initial={reduce ? false : { opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.28, ease: [0.25, 1, 0.5, 1] }}
      className="mt-6 rounded-xl border border-rule bg-card overflow-hidden" aria-labelledby="cs-title" data-testid="complaint-status">
      <div className="px-4 sm:px-5 pt-4 pb-5">
        <p className="text-sm text-muted num">
          {d.report && <span className="mr-3">{t("cs.yourReport", { id: d.report.id })}</span>}
          <span>{t("cs.case", { id: d.case_id })}</span>
        </p>
        <h2 id="cs-title" className="text-xl font-semibold tracking-[-0.01em] leading-7 mt-1">{caseTitle(t, d)}</h2>
        <p className="text-sm text-ink-2">{d.zone_name}</p>

        <p role="status" className={`mt-4 flex items-start gap-2.5 rounded-lg px-3.5 py-3 text-[15px] font-medium ${rejected ? "bg-paper-2 text-ink" : fixed ? "bg-[#E6F2EC] text-ok" : "bg-accent-soft text-ink"}`}>
          {fixed ? <ShieldCheck size={18} className="mt-0.5 shrink-0" aria-hidden /> : <Clock size={18} className="mt-0.5 shrink-0 text-accent" aria-hidden />}
          <span>{nowLine(t, d)}{reason && <span className="block text-sm font-normal text-ink-2 mt-1">{t("cs.reason", { note: reason })}</span>}</span>
        </p>
        {!rejected && <div className="mt-5"><Stages d={d} /></div>}
        {returned?.kind === "proof_returned" && returned.note && (
          <p className="mt-3 text-sm text-ink-2">{t("cs.ev.proof_returned")}: “{returned.note}”</p>
        )}
      </div>

      <dl className="grid grid-cols-2 border-t border-rule">
        <div className="px-4 sm:px-5 py-3 border-r border-b border-rule"><dt className="text-xs text-muted">{t("cs.dept")}</dt>
          <dd className="text-sm font-medium mt-0.5">{tv(t, "dept", d.department)}</dd></div>
        <div className="px-4 sm:px-5 py-3 border-b border-rule"><dt className="text-xs text-muted">{t("cs.officer")}</dt>
          <dd className="text-sm font-medium mt-0.5">{d.officer ?? <span className="text-muted font-normal">{t("cs.notYet")}</span>}</dd></div>
        <div className="px-4 sm:px-5 py-3 border-r border-rule"><dt className="text-xs text-muted">{t("cs.assignTime")}</dt>
          <dd className="text-sm mt-0.5">
            {d.hours_to_assign == null
              ? <span className="text-ink-2">{t("cs.waiting", { h: d.sla_hours })}</span>
              : <><span className="num font-medium">{t("cs.hours", { h: nf.format(d.hours_to_assign) })}</span>{" "}
                <span className={d.assigned_in_time ? "text-ok" : "text-warn"}>{d.assigned_in_time ? t("cs.inTime") : t("cs.late")}</span>
                <span className="block text-xs text-muted">{t("cs.target", { h: d.sla_hours })}</span></>}
          </dd></div>
        <div className="px-4 sm:px-5 py-3"><dt className="text-xs text-muted">{t("cs.reports")}</dt>
          <dd className="num text-sm font-medium mt-0.5">{new Intl.NumberFormat(t.locale).format(d.report_count)}</dd></div>
      </dl>

      {d.proof && (
        <section data-tour="photos" className="border-t border-rule px-4 sm:px-5 py-4" aria-labelledby="cs-proof">
          <h3 id="cs-proof" className="font-semibold">{t("cs.proof")}</h3>
          {d.proof.state === "verified" ? (
            <>
              <p className="text-sm text-ink-2 mt-0.5 flex items-center gap-1.5"><ShieldCheck size={14} className="text-ok" aria-hidden />{t("cs.proofNote")}</p>
              <ul className="mt-3 grid grid-cols-2 sm:grid-cols-3 gap-2">
                {d.proof.photos.map((u, i) => (
                  <motion.li key={u} initial={reduce ? false : { opacity: 0, scale: 0.96 }} animate={{ opacity: 1, scale: 1 }} transition={{ duration: 0.25, delay: reduce ? 0 : 0.15 + i * 0.06 }}>
                    <a href={u} target="_blank" rel="noreferrer" className="block rounded-lg overflow-hidden border border-rule focus-visible:outline-2 focus-visible:outline-accent">
                      <img src={u} alt={t("cs.photoAlt", { n: i + 1 })} className="w-full aspect-[4/3] object-cover hover:scale-[1.03] transition-transform duration-300" />
                    </a>
                  </motion.li>
                ))}
              </ul>
            </>
          ) : <p className="text-sm text-ink-2 mt-0.5">{t("cs.proofPending")}</p>}
        </section>
      )}

      <section className="border-t border-rule px-4 sm:px-5 py-4" aria-labelledby="cs-history">
        <h3 id="cs-history" className="font-semibold">{t("cs.history")}</h3>
        <ol className="mt-3 flex flex-col">
          {d.timeline.map((e, i) => (
            <motion.li key={`${e.at}-${i}`} initial={reduce ? false : { opacity: 0, x: -4 }} animate={{ opacity: 1, x: 0 }}
              transition={{ duration: 0.22, delay: reduce ? 0 : 0.1 + Math.min(i, 8) * 0.04 }} className="relative pl-6 pb-4 last:pb-0">
              <span aria-hidden className={`absolute left-0 top-1 w-3 h-3 rounded-full border-2 border-card ring-1 ${
                e.kind === "proof_verified" ? "bg-ok ring-ok/30" : e.kind === "proof_returned" ? "bg-warn ring-warn/30" : e.kind === "your_report" ? "bg-ink-2 ring-ink-2/30" : "bg-accent ring-accent/30"}`} />
              {i < d.timeline.length - 1 && <span aria-hidden className="absolute left-[5.5px] top-4 bottom-0 w-px bg-rule" />}
              <p className="text-sm font-medium">{eventText(t, e, d.report?.id)}</p>
              <p className="text-xs text-muted mt-0.5">
                <time dateTime={e.at} title={dateL(t, e.at, true)}>{dateL(t, e.at, true)}</time>{e.seeded ? ` (${t("ev.demo")})` : ""}
              </p>
              {e.kind === "status" && e.note && <p className="text-[13px] text-ink-2 mt-1">{e.note}</p>}
            </motion.li>
          ))}
        </ol>
        <p className="text-xs text-muted mt-3">{t("cs.updated", { ago: agoL(t, d.updated_at) })}</p>
      </section>

      <MiniMapPicker lonlat={d.lonlat} interactive={false} className="relative w-full h-44 border-t border-rule overflow-hidden" />
    </motion.article>
  );
}

export function ComplaintStatusPage() {
  const t = useT();
  const nav = useNavigate();
  const { ref = "" } = useParams();
  const [value, setValue] = useState(ref);
  const [bad, setBad] = useState(false);
  const [recent, setRecent] = useState<string[]>(readRecent);
  useEffect(() => setValue(ref), [ref]);

  const q = useQuery({
    queryKey: ["complaint-status", ref.toUpperCase()], queryFn: () => ops.complaintStatus(ref), enabled: VALID.test(ref),
    refetchInterval: 60_000, retry: (n, e) => !(e instanceof ApiError && e.status >= 400 && e.status < 500) && n < 2,
  });
  useEffect(() => {
    if (!q.data) return;
    const next = [q.data.ref, ...readRecent().filter((r) => r !== q.data.ref)].slice(0, 4);
    localStorage.setItem(RECENT, JSON.stringify(next));
    setRecent(next);
  }, [q.data]);

  const go = (r: string) => {
    const v = r.trim().toUpperCase();
    if (!VALID.test(v)) { setBad(true); return; }
    setBad(false);
    nav(`/status/${v}`);
  };
  const notFound = q.error instanceof ApiError && q.error.status === 404;
  const badRoute = !!ref && !VALID.test(ref);

  return (
    <CitizenShell>
      <div className="mt-8">
        <h1 className="text-2xl font-semibold tracking-[-0.01em] leading-8">{t("cs.title")}</h1>
        <p className="text-ink-2 mt-1.5 max-w-[56ch]">{t("cs.lead")}</p>
        <form className="mt-5" onSubmit={(e) => { e.preventDefault(); go(value); }} noValidate>
          <label htmlFor="cs-ref" className="block text-[13px] font-medium text-ink-2 mb-1.5">{t("cs.label")}</label>
          <div className="flex gap-2">
            <input id="cs-ref" value={value} onChange={(e) => { setValue(e.target.value); setBad(false); }} placeholder={t("cs.ph")}
              autoComplete="off" spellCheck={false} inputMode="text" aria-invalid={bad || badRoute} aria-describedby={bad || badRoute ? "cs-bad" : undefined}
              className="num flex-1 min-w-0 h-12 px-3.5 rounded-md border border-rule-2 bg-card text-base uppercase placeholder:normal-case placeholder:text-muted focus:outline-none focus:border-accent focus:ring-2 focus:ring-accent/25" />
            <button type="submit" className="h-12 px-4 rounded-md bg-ink text-white font-medium inline-flex items-center gap-2 hover:bg-ink/90 active:scale-[0.98] transition">
              <Search size={16} aria-hidden /><span>{q.isFetching && !q.data ? t("cs.checking") : t("cs.check")}</span>
            </button>
          </div>
          {(bad || badRoute) && <p id="cs-bad" className="text-sm text-warn mt-2">{t("cs.badFormat")}</p>}
        </form>
        {recent.length > 0 && (
          <div className="mt-3 flex flex-wrap items-center gap-2 text-sm">
            <span className="text-muted">{t("cs.recent")}</span>
            {recent.map((r) => (
              <Link key={r} to={`/status/${r}`} className={`num px-2.5 py-1 rounded-full border text-[13px] transition-colors ${r === ref.toUpperCase() ? "border-ink bg-ink text-white" : "border-rule-2 hover:border-ink"}`}>{r}</Link>
            ))}
          </div>
        )}
      </div>

      {q.isLoading && (
        <div className="mt-6 rounded-xl border border-rule bg-card p-5 flex flex-col gap-3">
          <Skel h={14} w={160} /><Skel h={26} w="70%" /><Skel h={48} /><Skel h={10} /><Skel h={90} />
        </div>
      )}
      {notFound && <p role="alert" className="mt-6 rounded-lg border border-rule bg-card px-4 py-3 text-sm">{t("cs.notFound", { ref: ref.toUpperCase() })}</p>}
      {q.isError && !notFound && <div className="mt-6"><ErrorNote error={q.error} onRetry={() => q.refetch()} /></div>}
      {q.data && <Result d={q.data} />}
      {(q.data || notFound) && <p className="text-xs text-muted mt-4">{t("cs.privacy")}</p>}
    </CitizenShell>
  );
}
