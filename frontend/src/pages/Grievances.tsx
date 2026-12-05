/**
 * Grievances: every case the engine holds, seen as a complaint a department must answer. Status, officer and
 * deadline come from the server's workflow record; priority comes from the asset's place in the ranking.
 */
import { keepPreviousData, useQuery } from "@tanstack/react-query";
import { LayoutGroup, motion } from "framer-motion";
import { Search } from "lucide-react";
import { useEffect, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { PageHeader, SummaryStrip } from "../components/Layout";
import { Due, INPUT, Pill, TD, TH } from "../components/Ops";
import { ErrorNote, Skel } from "../components/States";
import { GRIEVANCE_STATUSES, ops, type GrievanceStatus } from "../lib/api";
import { ago, int } from "../lib/format";

const PAGE = 40;

export function GrievancesPage() {
  const nav = useNavigate();
  const [status, setStatus] = useState<GrievanceStatus | "">("");
  const [category, setCategory] = useState("");
  const [text, setText] = useState("");
  const [qText, setQText] = useState("");
  const [page, setPage] = useState(0);
  useEffect(() => { const t = setTimeout(() => setQText(text), 250); return () => clearTimeout(t); }, [text]);
  useEffect(() => setPage(0), [status, category, qText]);

  const deps = useQuery({ queryKey: ["ops-departments"], queryFn: ops.departments, staleTime: Infinity });
  const q = useQuery({
    queryKey: ["ops-grievances", status, category, qText, page],
    queryFn: () => ops.grievances({ status, category, q: qText, limit: PAGE, offset: page * PAGE }),
    placeholderData: keepPreviousData,
  });
  const all = useQuery({ queryKey: ["ops-grievances", "", "", "", 0], queryFn: () => ops.grievances({ limit: PAGE }) });
  const counts = all.data?.counts;
  const open = counts ? counts.Submitted + counts["Under Review"] + counts.Assigned + counts["In Progress"] : 0;

  return (
    <div className="max-w-7xl mx-auto px-8 py-7 flex flex-col gap-6">
      <PageHeader title="Grievances"
        sub="Every open case as a complaint a department must answer. A department meets its SLA when a named officer is on the grievance in time.">
        <Link to="/grievances/analytics" className="btn inline-flex items-center h-9 px-3.5 rounded-md border border-rule-2 bg-card hover:bg-paper text-sm font-semibold">Analytics</Link>
        <Link to="/grievances/submit" className="btn inline-flex items-center h-9 px-3.5 rounded-md bg-accent text-white hover:bg-accent-2 text-sm font-semibold">Log a complaint</Link>
      </PageHeader>

      {all.error ? <ErrorNote error={all.error} onRetry={() => all.refetch()} /> : (
        <SummaryStrip label="Grievance totals" items={[
          { label: "Open", value: counts ? int(open) : "…", note: all.data ? `of ${int(all.data.total)} grievances` : undefined },
          { label: "Waiting for an officer", value: counts ? int(counts.Submitted + counts["Under Review"]) : "…" },
          { label: "Past the assignment SLA", value: all.data ? <span className={all.data.overdue ? "text-warn" : ""}>{int(all.data.overdue)}</span> : "…", note: "no officer named in time" },
          { label: "Work in progress", value: counts ? int(counts["In Progress"]) : "…" },
          { label: "Resolved", value: counts ? int(counts.Resolved) : "…" },
        ]} />
      )}

      <div className="flex flex-wrap items-center gap-3">
        <LayoutGroup id="g-status">
          <div role="radiogroup" aria-label="Status" className="flex flex-wrap gap-1 bg-paper-2 rounded-lg p-1">
            {(["", ...GRIEVANCE_STATUSES] as const).map((s) => {
              const on = status === s;
              return (
                <button key={s || "all"} type="button" role="radio" aria-checked={on} onClick={() => setStatus(s)}
                  className={`relative h-8 px-3 rounded-md text-[13px] font-medium ${on ? "text-ink" : "text-muted hover:text-ink"}`}>
                  {on && <motion.span layoutId="g-status-plate" className="absolute inset-0 rounded-md bg-card shadow-[var(--shadow-raise)]" transition={{ type: "spring", duration: 0.3, bounce: 0.15 }} />}
                  <span className="relative">{s || "All"}{counts && s ? <span className="text-muted num"> {int(counts[s])}</span> : null}</span>
                </button>
              );
            })}
          </div>
        </LayoutGroup>
        <select aria-label="Department" className={`${INPUT} w-auto`} value={category} onChange={(e) => setCategory(e.target.value)}>
          <option value="">All departments</option>
          {deps.data?.departments.map((d) => <option key={d.category} value={d.category}>{d.name}</option>)}
        </select>
        <label className="relative flex-1 min-w-[220px]">
          <span className="sr-only">Search grievances</span>
          <Search size={15} aria-hidden className="absolute left-3 top-1/2 -translate-y-1/2 text-muted" />
          <input className={`${INPUT} pl-9`} placeholder="Search by id, place or asset" value={text} onChange={(e) => setText(e.target.value)} />
        </label>
      </div>

      {q.error ? <ErrorNote error={q.error} onRetry={() => q.refetch()} /> : (
        <div className="border border-rule rounded-lg bg-card overflow-hidden">
          <div className="overflow-x-auto">
            <table className={`w-full text-sm transition-opacity ${q.isPlaceholderData ? "opacity-60" : ""}`}>
              <thead><tr>
                <th className={TH}>Grievance</th><th className={TH}>Department</th><th className={TH}>Priority</th>
                <th className={TH}>Status</th><th className={TH}>Officer</th><th className={TH}>Assign by</th>
              </tr></thead>
              <tbody>
                {q.isLoading && Array.from({ length: 10 }).map((_, i) => <tr key={i} className="border-b border-rule"><td className={TD} colSpan={6}><Skel h={14} /></td></tr>)}
                {q.data && !q.data.items.length && <tr><td colSpan={6} className={`${TD} text-muted`}>No grievances match. Clear the filters to see them all.</td></tr>}
                {q.data?.items.map((g) => (
                  <tr key={g.id} onClick={() => nav(`/grievances/${g.id}`)} className="border-b border-rule last:border-0 cursor-pointer hover:bg-paper">
                    <td className={TD}>
                      <Link to={`/grievances/${g.id}`} className="font-medium hover:underline" onClick={(e) => e.stopPropagation()}>{g.title}</Link>
                      <span className="block text-xs text-muted num mt-0.5">{g.id}, {g.zone_name}, {int(g.report_count)} report{g.report_count === 1 ? "" : "s"}, opened {ago(g.created_at)}</span>
                    </td>
                    <td className={`${TD} text-[13px] text-ink-2`}>{g.department}</td>
                    <td className={TD}><Pill>{g.priority}</Pill><span className="block text-xs text-muted num mt-1">index {g.index}{g.rank ? `, rank ${g.rank}` : ""}</span></td>
                    <td className={TD}><Pill>{g.status}</Pill></td>
                    <td className={`${TD} text-[13px] text-ink-2`}>{g.officer ?? <span className="text-muted">Nobody yet</span>}</td>
                    <td className={`${TD} text-[13px] num`}>{g.assigned_at ? <span className={g.assigned_late ? "text-warn" : "text-muted"}>{g.assigned_late ? "Assigned late" : "Assigned in time"}</span> : <Due at={g.deadline} done={g.status === "Resolved" || g.status === "Rejected"} />}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          {q.data && q.data.total > PAGE && (
            <div className="px-4 py-3 border-t border-rule flex items-center justify-between text-sm">
              <span className="text-muted num">{int(page * PAGE + 1)} to {int(Math.min(q.data.total, (page + 1) * PAGE))} of {int(q.data.total)}</span>
              <span className="flex gap-2">
                <button type="button" className="btn h-8 px-3 rounded-md border border-rule-2 font-medium disabled:opacity-40" disabled={page === 0} onClick={() => setPage((p) => p - 1)}>Previous</button>
                <button type="button" className="btn h-8 px-3 rounded-md border border-rule-2 font-medium disabled:opacity-40" disabled={(page + 1) * PAGE >= q.data.total} onClick={() => setPage((p) => p + 1)}>Next</button>
              </span>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
