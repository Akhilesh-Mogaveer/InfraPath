/**
 * Decision center: the top of the ranked queue turned into field work. Each job keeps its rank and reason
 * from the scoring engine; what staff do with it (assign, start, finish) is recorded on the server.
 */
import { useQuery } from "@tanstack/react-query";
import { useState } from "react";
import { Link } from "react-router-dom";
import { ContribBar } from "../components/ContribBar";
import { Card, PageHeader, SummaryStrip } from "../components/Layout";
import { ActError, Btn, Field, INPUT, Pill, TD, TH, Timeline, useAct, useCanAct } from "../components/Ops";
import { ErrorNote, Skel } from "../components/States";
import { ops, type Task, type TaskStatus } from "../lib/api";
import { RISK_COLORS, crewDays, inr, int } from "../lib/format";

const NEXT: Record<TaskStatus, TaskStatus | null> = { Detected: "Assigned", Assigned: "In Progress", "In Progress": "Resolved", Resolved: null };
const VERB: Record<TaskStatus, string> = { Detected: "", Assigned: "Assign", "In Progress": "Start work", Resolved: "Mark done" };

export function DecisionCenterPage() {
  const [limit, setLimit] = useState(30);
  const q = useQuery({ queryKey: ["ops-tasks", limit], queryFn: () => ops.tasks(limit) });
  const [sel, setSel] = useState<string | null>(null);
  const items = q.data?.items ?? [];
  const task = items.find((t) => t.asset_id === sel) ?? items[0];
  const c = q.data?.counts;

  return (
    <div className="max-w-7xl mx-auto px-8 py-7 flex flex-col gap-6">
      <PageHeader title="Decision center"
        sub="The top of the ranked queue as field work: who has each job and how far it has got. Ranks and reasons come from the scoring engine." >
        <Link to="/planner" className="btn inline-flex items-center h-9 px-3.5 rounded-md border border-rule-2 bg-card hover:bg-paper text-sm font-semibold">Build a work package</Link>
      </PageHeader>

      {q.error ? <ErrorNote error={q.error} onRetry={() => q.refetch()} /> : (
        <SummaryStrip label="Job status" items={[
          { label: "Not started", value: c ? int(c.Detected) : "…", note: `of the top ${limit} jobs` },
          { label: "Assigned", value: c ? int(c.Assigned) : "…" },
          { label: "In progress", value: c ? int(c["In Progress"]) : "…" },
          { label: "Done", value: c ? int(c.Resolved) : "…" },
          { label: "Jobs in the queue", value: q.data ? int(q.data.queue_size) : "…", note: "ranked by Priority index" },
        ]} />
      )}

      <div className="grid grid-cols-12 gap-5 items-start">
        <Card className="col-span-12 lg:col-span-7" title="Ranked jobs" aside={q.data ? `${int(items.length)} shown` : undefined}>
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead><tr>
                <th className={TH}>Rank</th><th className={TH}>Job</th><th className={TH}>Status</th><th className={TH}>Officer</th>
              </tr></thead>
              <tbody>
                {q.isLoading && Array.from({ length: 8 }).map((_, i) => (
                  <tr key={i} className="border-b border-rule"><td className={TD} colSpan={4}><Skel h={14} /></td></tr>
                ))}
                {items.map((t) => {
                  const on = t.asset_id === task?.asset_id;
                  return (
                    <tr key={t.asset_id} onClick={() => setSel(t.asset_id)} aria-selected={on}
                      className={`border-b border-rule last:border-0 cursor-pointer ${on ? "bg-accent-soft" : "hover:bg-paper"}`}>
                      <td className={`${TD} num font-semibold`}>{t.rank}</td>
                      <td className={TD}>
                        <button type="button" className="text-left font-medium hover:underline focus-visible:underline" onClick={() => setSel(t.asset_id)}>{t.name}</button>
                        <span className="flex items-center gap-2 text-xs text-muted mt-0.5 num">
                          <span aria-hidden className="w-2 h-2 rounded-full" style={{ background: RISK_COLORS[t.risk_class] }} />
                          {t.risk_label}, index {t.index}{t.escalated ? ", rain escalated" : ""}
                        </span>
                      </td>
                      <td className={TD}><Pill>{t.status === "Detected" ? "Not started" : t.status}</Pill></td>
                      <td className={`${TD} text-[13px] text-ink-2`}>{t.officer ?? <span className="text-muted">Nobody yet</span>}</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
          {q.data && limit < 120 && (
            <div className="px-4 py-3 border-t border-rule">
              <Btn kind="quiet" onClick={() => setLimit((n) => n + 30)}>Show 30 more</Btn>
            </div>
          )}
        </Card>

        <div className="col-span-12 lg:col-span-5 flex flex-col gap-5 lg:sticky lg:top-6">
          {task ? <TaskPanel key={task.asset_id} t={task} /> : q.isLoading ? <Card><div className="p-4"><Skel h={120} /></div></Card> : null}
        </div>
      </div>
    </div>
  );
}

function TaskPanel({ t }: { t: Task }) {
  const can = useCanAct();
  const [officer, setOfficer] = useState(t.officers[0]);
  const [note, setNote] = useState("");
  const next = NEXT[t.status];
  const act = useAct(() => ops.taskStatus(t.asset_id, { status: next!, officer: next === "Assigned" ? officer : null, note }),
    [["ops-tasks"]], () => setNote(""));

  return (
    <>
      <Card title={<>Rank {t.rank}: {t.name}</>} aside={<Pill>{t.status === "Detected" ? "Not started" : t.status}</Pill>}>
        <div className="p-4 flex flex-col gap-4">
          <p className="text-sm text-ink-2">{t.reason}</p>
          <ContribBar c={t.contributions} />
          <dl className="grid grid-cols-3 gap-3 text-sm">
            <div><dt className="text-xs text-muted">Job</dt><dd className="font-medium">{t.job}</dd></div>
            <div><dt className="text-xs text-muted">Cost</dt><dd className="font-medium num">{inr(t.cost_inr)}</dd></div>
            <div><dt className="text-xs text-muted">Crew time</dt><dd className="font-medium num">{crewDays(t.crew_days)}</dd></div>
            <div><dt className="text-xs text-muted">Department</dt><dd className="font-medium">{t.department}</dd></div>
            <div><dt className="text-xs text-muted">Reports</dt><dd className="font-medium num">{int(t.report_count)}</dd></div>
            <div><dt className="text-xs text-muted">Zone</dt><dd className="font-medium">{t.zone_name}</dd></div>
          </dl>
          <div className="flex flex-wrap gap-2">
            <Link to={`/?asset=${t.asset_id}`} className="text-sm font-semibold text-accent hover:underline">Open on the briefing map</Link>
            {t.case_id && <Link to={`/grievances/${t.case_id}`} className="text-sm font-semibold text-accent hover:underline">Open grievance {t.case_id}</Link>}
          </div>
        </div>
        {can && next && (
          <form className="px-4 py-4 border-t border-rule bg-paper flex flex-col gap-3"
            onSubmit={(e) => { e.preventDefault(); act.mutate(undefined); }}>
            {next === "Assigned" && (
              <Field label="Officer" htmlFor="task-officer">
                <select id="task-officer" className={INPUT} value={officer} onChange={(e) => setOfficer(e.target.value)}>
                  {t.officers.map((o) => <option key={o}>{o}</option>)}
                </select>
              </Field>
            )}
            <Field label="Note (optional)" htmlFor="task-note">
              <input id="task-note" className={INPUT} value={note} onChange={(e) => setNote(e.target.value)} placeholder="Anything the crew should know" />
            </Field>
            <div><Btn type="submit" busy={act.isPending}>{VERB[next]}</Btn></div>
            <ActError text={act.errorText} />
          </form>
        )}
      </Card>
      <Card title="History">
        <Timeline items={t.history} />
      </Card>
    </>
  );
}
