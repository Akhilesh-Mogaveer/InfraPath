import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { ScoreCalc } from "../components/Calcs";
import { Lead, PageHeader } from "../components/Layout";
import { RiskBadge } from "../components/RiskBadge";
import { ErrorNote, Skel } from "../components/States";
import { api, type LedgerItem, type PackageBrief } from "../lib/api";
import { dateTime, inr, int } from "../lib/format";
import { roleLabel, useToast, useUI } from "../lib/store";

const REVIEWED_KEY = "infrapath.reviewedOverride";
const seqOf = (id: string) => Number(id.replace(/\D/g, "")) || 0;
const DEFAULT_PKG = { budget_lakh: 15, crews: 4, days: 7, zone_cap_pct: 40 };

/**
 * Commissioner home: what is waiting for a decision, the most urgent jobs in plain words, and two lines on
 * what is changing. Everything else stays one click away on the other screens.
 */
export function Home() {
  const summary = useQuery({ queryKey: ["summary"], queryFn: api.summary });
  const queue = useQuery({ queryKey: ["queue", 4], queryFn: () => api.queue(4) });
  const check = useQuery({ queryKey: ["overrides", "verify"], queryFn: api.verifyLedger });
  const nav = useNavigate();
  const today = new Intl.DateTimeFormat("en-IN", { timeZone: "Asia/Kolkata", weekday: "long", day: "numeric", month: "long" }).format(new Date());
  const top = queue.data?.items[0];
  const [how, setHow] = useState(false);
  const next = queue.data?.items.slice(1) ?? [];

  return (
    <div className="max-w-7xl mx-auto px-8 py-8 flex flex-col gap-6">
      <PageHeader title={`Today, ${today}`}
        sub={<>Policy v{summary.data?.weights_version ?? "…"}
          {check.data && <> · {check.data.valid ? `ledger intact, ${check.data.checked} ${check.data.checked === 1 ? "entry" : "entries"} checked` : "ledger check failed"}</>}</>} />

      {queue.isError ? <ErrorNote error={queue.error} /> : (
        <Lead loading={queue.isLoading} name={top?.name} reason={top?.reason} index={top?.index} rc={top?.risk_class}
          facts={top ? [{ label: "Queue rank", value: `1 of ${int(queue.data!.queue_size)}` }, { label: "Cost", value: inr(top.cost_inr) },
            { label: "Zone", value: top.zone_name },
            ...(top.override ? [{ label: "Override", value: `Moved up, ${top.override.id}` }] : [])] : []}
          onOpen={top ? () => nav(`/?asset=${top.asset_id}`) : undefined} onHow={top ? () => setHow(true) : undefined} />
      )}
      {top && <ScoreCalc id={top.asset_id} open={how} onClose={() => setHow(false)} />}

      <div className="grid grid-cols-12 gap-6 items-start">
        <section aria-labelledby="wait-h" className="col-span-7 flex flex-col gap-4">
          <h2 id="wait-h" className="text-[17px] font-semibold">Waiting for you</h2>
          <PackageCard />
          <OverridesCard />
        </section>

        <div className="col-span-5 flex flex-col gap-6">
          <section aria-labelledby="urgent-h" className="flex flex-col gap-4">
            <div className="flex items-baseline justify-between">
              <h2 id="urgent-h" className="text-[17px] font-semibold">Most urgent jobs</h2>
              <Link to="/" className="text-sm font-medium text-accent hover:underline underline-offset-2">Full queue</Link>
            </div>
            <ol className="bg-card border border-rule rounded-md">
              {queue.isLoading && Array.from({ length: 3 }).map((_, i) => <li key={i} className="p-4 border-b border-rule last:border-b-0"><Skel h={34} /></li>)}
              {next.map((q) => (
                <li key={q.asset_id} className="border-b border-rule last:border-b-0">
                  <Link to={`/?asset=${q.asset_id}`} className="grid grid-cols-[1.5rem_1fr_auto] gap-x-3 px-4 py-3 hover:bg-paper transition-colors duration-100">
                    <span className="num text-sm font-semibold text-muted leading-6 text-right">{q.rank}</span>
                    <span className="min-w-0">
                      <span className="block text-sm font-semibold leading-6 truncate">{q.name}</span>
                      <span className="block text-[13px] text-ink-2 truncate" title={q.reason}>{q.reason_short}</span>
                      {q.override && <span className="block text-xs text-muted mt-0.5">Moved by override {q.override.id}</span>}
                    </span>
                    <span className="text-right">
                      <RiskBadge index={q.index} rc={q.risk_class} />
                      <span className="block text-xs text-muted num mt-0.5">{inr(q.cost_inr)}</span>
                    </span>
                  </Link>
                </li>
              ))}
            </ol>
          </section>

          <section aria-labelledby="change-h" className="flex flex-col gap-4">
            <h2 id="change-h" className="text-[17px] font-semibold">What is changing</h2>
            <ul className="bg-card border border-rule rounded-md text-sm">
              {summary.isLoading && <li className="p-4"><Skel h={20} /></li>}
              {summary.data && (
                <li className="px-4 py-3 border-b border-rule flex items-baseline justify-between gap-4">
                  <span>
                    {summary.data.rain.active
                      ? <>Heavy rain forecast, <span className="num">{summary.data.rain.max_mm} mm</span> on {summary.data.rain.max_day}. <span className="num">{int(summary.data.escalated)}</span> drains and low-lying roads moved up.</>
                      : <>No heavy rain in the 3-day forecast.</>}
                  </span>
                  {summary.data.rain.active && <Link to="/?view=escalated" className="shrink-0 font-medium text-accent hover:underline underline-offset-2">See them</Link>}
                </li>
              )}
              {summary.data && (
                <li className="px-4 py-3 border-b border-rule flex items-baseline justify-between gap-4">
                  <span>
                    {summary.data.silent_wards.length
                      ? <>{summary.data.silent_wards.map((z) => z.name).join(" and ")} {summary.data.silent_wards.length === 1 ? "reports" : "report"} far less than {summary.data.silent_wards.length === 1 ? "its" : "their"} risk suggests. {summary.data.silent_wards.length === 1 ? "Its" : "Their"} jobs get an equity boost.</>
                      : <>Every zone reports roughly in line with its risk.</>}
                  </span>
                  <Link to="/equity" className="shrink-0 font-medium text-accent hover:underline underline-offset-2">Equity</Link>
                </li>
              )}
              {summary.data && (
                <li className="px-4 py-3 text-ink-2 num">
                  {int(summary.data.open_cases)} open citizen cases, {int(summary.data.high_risk_assets)} assets rated High or Severe.
                </li>
              )}
            </ul>
          </section>
        </div>
      </div>
    </div>
  );
}

function PackageCard() {
  const role = useUI((s) => s.role);
  const toast = useToast((s) => s.show);
  const qc = useQueryClient();
  const nav = useNavigate();
  const pkg = useQuery({ queryKey: ["package", "latest"], queryFn: api.latestPackage });
  const prepare = useMutation({
    mutationFn: () => api.optimize({ ...DEFAULT_PKG, actor_role: role }),
    onSuccess: () => qc.invalidateQueries({ queryKey: ["package"] }),
  });
  const sign = useMutation({
    mutationFn: (id: string) => api.signoff(id, { actor_role: role }),
    onSuccess: (r) => { toast(r.message); qc.invalidateQueries({ queryKey: ["package"] }); },
  });
  const p: PackageBrief | null | undefined = pkg.data?.package;

  return (
    <div className="border border-rule rounded-md bg-card">
      {pkg.isLoading ? <div className="p-5"><Skel h={90} /></div> : pkg.isError ? <div className="p-5"><ErrorNote error={pkg.error} /></div> : !p ? (
        <div className="p-5">
          <p className="font-semibold">No work package prepared yet</p>
          <p className="text-sm text-ink-2 mt-1">Prepare one with ₹15 lakh, 4 crews and 7 working days, or set your own figures on the Work package screen.</p>
          {prepare.isError && <p role="alert" className="text-sm text-warn mt-2">{(prepare.error as Error).message}</p>}
          <div className="flex items-center gap-4 mt-4">
            <button onClick={() => prepare.mutate()} disabled={prepare.isPending}
              className="px-3 py-2 rounded-md bg-accent text-white hover:bg-accent-2 text-sm font-medium disabled:opacity-40">
              {prepare.isPending ? "Preparing…" : "Prepare package"}
            </button>
            <Link to="/planner" className="text-sm font-medium text-accent hover:underline underline-offset-2">Set figures</Link>
          </div>
        </div>
      ) : (
        <div className="p-5">
          <div className="flex items-baseline justify-between gap-4">
            <p className="font-semibold">Work package <span className="num">{p.id}</span></p>
            <span className={`text-xs px-2 py-0.5 rounded-full border font-medium ${p.signoff ? "border-rule-2 text-ink-2" : "border-transparent text-accent bg-accent-soft"}`}>
              {p.signoff ? "Signed off" : "Needs your sign-off"}
            </span>
          </div>
          <p className="text-[28px] leading-9 font-bold num tracking-[-0.02em] mt-3">{int(p.totals.jobs)} jobs, {inr(p.totals.cost_inr)}</p>
          <p className="text-sm text-ink-2 mt-1">
            {p.multiplier ? <>Removes <span className="num font-medium text-ink">{p.multiplier.toFixed(1)}×</span> the risk of fixing complaints in arrival order, </> : null}
            with {p.crews} crews over {p.days} days.
            {Object.keys(p.must_include ?? {}).length > 0 && <> Includes <span className="num">{Object.keys(p.must_include).length}</span> job{Object.keys(p.must_include).length === 1 ? "" : "s"} placed by override.</>}
          </p>
          <p className="text-xs text-muted num mt-2">
            Prepared {dateTime(p.generated_at)} by {roleLabel[(p.params.actor_role as keyof typeof roleLabel) ?? "commissioner"] ?? "Commissioner"}, policy v{p.policy_version}
          </p>
          {p.signoff && <p className="text-sm mt-3">Signed off by the {p.signoff.by} on <span className="num">{dateTime(p.signoff.at)}</span>.</p>}
          {sign.isError && <p role="alert" className="text-sm text-warn mt-2">{(sign.error as Error).message}</p>}
          <div className="flex flex-wrap items-center gap-x-4 gap-y-2 mt-4">
            {!p.signoff && (role === "commissioner" ? (
              <button onClick={() => sign.mutate(p.id)} disabled={sign.isPending}
                className="px-3 py-2 rounded-md bg-accent text-white hover:bg-accent-2 text-sm font-medium disabled:opacity-40">
                {sign.isPending ? "Signing off…" : "Sign off for council"}
              </button>
            ) : <span className="text-sm text-ink-2">Waiting for the commissioner's sign-off.</span>)}
            <a href={`/api/export/justification.pdf?packageId=${p.id}`} target="_blank" rel="noreferrer"
              className="px-3 py-2 rounded-md border border-rule-2 bg-card text-sm font-medium hover:bg-paper">Council PDF</a>
            <a href={`/api/export/justification.pdf?packageId=${p.id}&variant=summary`} target="_blank" rel="noreferrer"
              className="text-sm font-medium text-accent hover:underline underline-offset-2">2-page summary</a>
            <button onClick={() => nav("/planner")} className="text-sm font-medium text-accent hover:underline underline-offset-2">Review jobs</button>
          </div>
        </div>
      )}
    </div>
  );
}

function OverridesCard() {
  const ledger = useQuery({ queryKey: ["overrides"], queryFn: () => api.overrides() });
  const [reviewed, setReviewed] = useState(() => Number(localStorage.getItem(REVIEWED_KEY) ?? 0));
  const items = ledger.data?.items ?? [];
  const head = items.length ? seqOf(items[0].override_id) : 0;
  // A demo reset restarts the ledger at OVR-0001, so a stored mark beyond the head means "nothing reviewed yet".
  const mark = reviewed > head ? 0 : reviewed;
  const fresh = items.filter((o) => seqOf(o.override_id) > mark);
  const markReviewed = () => { localStorage.setItem(REVIEWED_KEY, String(head)); setReviewed(head); };

  return (
    <div className="border border-rule rounded-md bg-card">
      <div className="px-5 pt-4 flex items-baseline justify-between gap-4">
        <p className="font-semibold">Rank overrides to review {fresh.length > 0 && <span className="num text-ink-2">({fresh.length})</span>}</p>
        <Link to="/policy?tab=ledger" className="text-sm font-medium text-accent hover:underline underline-offset-2">Full ledger</Link>
      </div>
      {ledger.isLoading ? <div className="p-5"><Skel h={60} /></div> : fresh.length === 0 ? (
        <p className="px-5 pt-2 pb-5 text-sm text-ink-2">No new overrides since your last review.</p>
      ) : (
        <>
          <ul className="mt-2 px-5">
            {fresh.slice(0, 4).map((o) => <OverrideLine key={o.override_id} o={o} />)}
          </ul>
          {fresh.length > 4 && <p className="px-5 text-xs text-muted mt-1">and {fresh.length - 4} more in the ledger</p>}
          <div className="px-5 py-4">
            <button onClick={markReviewed} className="px-3 py-1.5 rounded-md border border-rule-2 bg-card text-sm font-medium hover:bg-paper">Mark as reviewed</button>
          </div>
        </>
      )}
    </div>
  );
}

function OverrideLine({ o }: { o: LedgerItem }) {
  return (
    <li className="py-2.5 border-t border-rule first:border-t-0 text-sm">
      <div className="flex items-baseline justify-between gap-3">
        <span className="font-medium truncate">{o.asset_name}</span>
        <span className="num shrink-0">{o.kind === "revert" ? "reversal" : `rank ${o.original_rank} → ${o.new_rank}`}</span>
      </div>
      <p className="text-ink-2">“{o.reason}”</p>
      <p className="text-xs text-muted num">{o.override_id} · approved by {o.approver} · {dateTime(o.created_at)}</p>
    </li>
  );
}
