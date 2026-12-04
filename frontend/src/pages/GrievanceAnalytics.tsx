/** Grievance analytics: how fast each department puts an officer on a complaint, and where work is piling up. */
import { useQuery } from "@tanstack/react-query";
import { motion, useReducedMotion } from "framer-motion";
import { Link } from "react-router-dom";
import { Card, PageHeader, ShareBar, SummaryStrip } from "../components/Layout";
import { Pill, TD, TH } from "../components/Ops";
import { ErrorNote, Skel } from "../components/States";
import { GRIEVANCE_STATUSES, ops } from "../lib/api";
import { int, pct } from "../lib/format";

const hrs = (h: number | null) => (h == null ? "None yet" : h < 48 ? `${h.toFixed(1)} h` : `${(h / 24).toFixed(1)} days`);

export function GrievanceAnalyticsPage() {
  const reduce = useReducedMotion();
  const q = useQuery({ queryKey: ["ops-analytics"], queryFn: ops.analytics });
  const a = q.data;
  const maxDay = Math.max(1, ...(a?.daily.map((d) => d.reports) ?? [1]));
  const maxOpen = Math.max(1, ...(a?.by_category.map((c) => c.open) ?? [1]));

  return (
    <div className="max-w-7xl mx-auto px-8 py-7 flex flex-col gap-6">
      <PageHeader title="Grievance analytics" sub="Worked out on the server from every case and its handling record.">
        <Link to="/grievances" className="btn inline-flex items-center h-9 px-3.5 rounded-md border border-rule-2 bg-card hover:bg-paper text-sm font-semibold">All grievances</Link>
      </PageHeader>
      {q.error ? <ErrorNote error={q.error} onRetry={() => q.refetch()} /> : (
        <SummaryStrip label="Department performance" items={[
          { label: "Open grievances", value: a ? int(a.open) : "…", note: a ? `of ${int(a.total)}` : undefined },
          { label: "Officer named within SLA", value: a?.sla_rate != null ? pct(a.sla_rate) : a ? "None yet" : "…", note: a ? `${int(a.assigned_within_sla)} of ${int(a.assigned)} assigned` : undefined },
          { label: "Median time to assign", value: a ? hrs(a.median_assign_hours) : "…" },
          { label: "Past the SLA, no officer", value: a ? <span className={a.overdue ? "text-warn" : ""}>{int(a.overdue)}</span> : "…" },
          { label: "Resolved", value: a ? int(a.resolved) : "…", note: a?.median_resolution_hours != null ? `median ${hrs(a.median_resolution_hours)}` : undefined },
        ]} />
      )}

      <div className="grid grid-cols-12 gap-5 items-start">
        <Card className="col-span-12 lg:col-span-7" title="By department">
          <table className="w-full text-sm">
            <thead><tr><th className={TH}>Department</th><th className={TH}>Open</th><th className={`${TH} w-[28%]`}>Share of open work</th><th className={TH}>Late</th><th className={TH}>Resolved</th></tr></thead>
            <tbody>
              {!a && <tr><td className={TD} colSpan={5}><Skel h={14} /></td></tr>}
              {a?.by_category.map((c) => (
                <tr key={c.category} className="border-b border-rule last:border-0">
                  <td className={TD}><span className="font-medium">{c.department}</span><span className="block text-xs text-muted">{c.category}</span></td>
                  <td className={`${TD} num font-semibold`}>{int(c.open)}</td>
                  <td className={`${TD} align-middle`}><ShareBar share={c.open / maxOpen} /></td>
                  <td className={`${TD} num`}>{c.overdue ? <span className="text-warn font-medium">{int(c.overdue)}</span> : <span className="text-muted">0</span>}</td>
                  <td className={`${TD} num`}>{int(c.resolved)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </Card>

        <Card className="col-span-12 lg:col-span-5" title="By status">
          <ul className="p-4 flex flex-col gap-2.5">
            {GRIEVANCE_STATUSES.map((s) => (
              <li key={s} className="grid grid-cols-[120px_1fr_48px] items-center gap-3 text-sm">
                <Pill>{s}</Pill>
                <ShareBar share={a ? a.by_status[s] / Math.max(1, a.total) : 0} tone="muted" />
                <span className="num text-right font-medium">{a ? int(a.by_status[s]) : "…"}</span>
              </li>
            ))}
          </ul>
        </Card>

        <Card className="col-span-12 lg:col-span-7" title="Reports received, last 14 days">
          <div className="px-4 pt-5 pb-3">
            <div className="h-40 flex items-end gap-1.5" role="img"
              aria-label={a ? `Reports per day: ${a.daily.map((d) => `${d.date} ${d.reports}`).join(", ")}` : "Loading"}>
              {(a?.daily ?? Array.from({ length: 14 }, (_, i) => ({ date: String(i), reports: 0 }))).map((d, i) => (
                <div key={d.date} className="flex-1 h-full flex flex-col justify-end items-center gap-1">
                  {a && <span className="text-2xs text-muted num">{d.reports || ""}</span>}
                  <motion.div className="w-full rounded-t-sm bg-accent/80"
                    initial={reduce ? false : { height: 0 }} animate={{ height: `${(d.reports / maxDay) * 100}%` }}
                    transition={{ duration: 0.45, delay: reduce ? 0 : i * 0.025, ease: [0.25, 1, 0.5, 1] }} />
                </div>
              ))}
            </div>
            {a && (
              <div className="flex justify-between text-2xs text-muted num mt-1.5">
                <span>{new Date(a.daily[0].date).toLocaleDateString("en-IN", { day: "numeric", month: "short" })}</span>
                <span>Today</span>
              </div>
            )}
          </div>
        </Card>

        <Card className="col-span-12 lg:col-span-5" title="Zones with the most open work">
          <table className="w-full text-sm">
            <thead><tr><th className={TH}>Zone</th><th className={TH}>Open</th><th className={TH}>Late</th></tr></thead>
            <tbody>
              {a?.zones.map((z) => (
                <tr key={z.zone} className="border-b border-rule last:border-0">
                  <td className={`${TD} font-medium`}>{z.name}</td>
                  <td className={`${TD} num`}>{int(z.open)}</td>
                  <td className={`${TD} num`}>{z.overdue ? <span className="text-warn">{int(z.overdue)}</span> : <span className="text-muted">0</span>}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </Card>
      </div>
    </div>
  );
}
