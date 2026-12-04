import { ArrowLeft, CheckCircle2, Layers, ShieldAlert, TrendingUp } from "lucide-react";
import { useMemo } from "react";
import { Link } from "react-router-dom";
import { dateTime } from "../lib/format";
import { DEPARTMENTS, GRIEVANCE_CATEGORIES } from "../lib/grievanceAI";
import { useGrievanceStore } from "../lib/grievanceStore";

export function GrievanceAnalyticsPage() {
  const { grievances } = useGrievanceStore();

  const metrics = useMemo(() => {
    const totalComplaints = grievances.length;
    const totalReports = grievances.reduce((s, g) => s + g.reports.length, 0);
    const duplicatesMerged = totalReports - totalComplaints;
    const resolved = grievances.filter((g) => g.status === "Resolved").length;
    const overdue = grievances.filter(
      (g) => g.status !== "Resolved" && new Date(g.deadlineAt).getTime() < Date.now(),
    ).length;
    const slaRate = totalComplaints > 0 ? Math.round(((totalComplaints - overdue) / totalComplaints) * 100) : 100;

    const byDept = GRIEVANCE_CATEGORIES.map((cat) => {
      const deptName = DEPARTMENTS[cat].name;
      const items = grievances.filter((g) => g.department === deptName);
      const deptResolved = items.filter((g) => g.status === "Resolved").length;
      const deptOverdue = items.filter(
        (g) => g.status !== "Resolved" && new Date(g.deadlineAt).getTime() < Date.now(),
      ).length;
      const deptSla = items.length > 0 ? Math.round(((items.length - deptOverdue) / items.length) * 100) : 100;
      return {
        category: cat,
        department: deptName,
        slaHours: DEPARTMENTS[cat].slaHours,
        total: items.length,
        resolved: deptResolved,
        overdue: deptOverdue,
        slaPct: deptSla,
      };
    });

    const recentEvents = grievances
      .flatMap((g) => g.history.map((h) => ({ ...h, grievanceId: g.id, title: g.title })))
      .sort((a, b) => new Date(b.timestamp).getTime() - new Date(a.timestamp).getTime())
      .slice(0, 12);

    return { totalComplaints, totalReports, duplicatesMerged, resolved, overdue, slaRate, byDept, recentEvents };
  }, [grievances]);

  return (
    <div className="h-full overflow-y-auto bg-paper">
      <div className="max-w-[1320px] mx-auto px-4 md:px-6 py-5 flex flex-col gap-5">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <Link to="/grievances" className="inline-flex items-center gap-1.5 text-xs text-accent font-medium hover:underline mb-1">
              <ArrowLeft size={13} /> Back to grievance dashboard
            </Link>
            <h1 className="text-xl font-semibold tracking-[-0.01em]">Accountability &amp; Resolution Analytics</h1>
            <p className="text-sm text-ink-2 mt-0.5">
              Department SLA performance, duplicate clustering efficiency, and public audit log.
            </p>
          </div>
          <Link
            to="/grievances/submit"
            className="px-3.5 py-1.5 rounded-sm bg-accent text-paper text-sm font-medium hover:bg-accent-2"
          >
            + New complaint
          </Link>
        </div>

        {/* Summary Cards */}
        <section className="grid grid-cols-2 lg:grid-cols-4 gap-3">
          <div className="bg-card border border-rule rounded-md p-4">
            <div className="flex items-center justify-between text-xs text-muted">
              <span>SLA Compliance Rate</span>
              <TrendingUp size={14} className="text-accent" />
            </div>
            <div className="num text-2xl font-semibold mt-1 text-accent">{metrics.slaRate}%</div>
            <div className="text-2xs text-ink-2 mt-0.5">{metrics.overdue} overdue complaint{metrics.overdue === 1 ? "" : "s"}</div>
          </div>

          <div className="bg-card border border-rule rounded-md p-4">
            <div className="flex items-center justify-between text-xs text-muted">
              <span>Duplicate Consolidation</span>
              <Layers size={14} className="text-accent" />
            </div>
            <div className="num text-2xl font-semibold mt-1">{metrics.duplicatesMerged}</div>
            <div className="text-2xs text-ink-2 mt-0.5">
              {metrics.totalReports} reports grouped into {metrics.totalComplaints} clusters
            </div>
          </div>

          <div className="bg-card border border-rule rounded-md p-4">
            <div className="flex items-center justify-between text-xs text-muted">
              <span>Verified Resolutions</span>
              <CheckCircle2 size={14} className="text-ok" />
            </div>
            <div className="num text-2xl font-semibold mt-1 text-ok">{metrics.resolved}</div>
            <div className="text-2xs text-ink-2 mt-0.5">With before/after photo trail</div>
          </div>

          <div className="bg-card border border-rule rounded-md p-4">
            <div className="flex items-center justify-between text-xs text-muted">
              <span>Active Escalations</span>
              <ShieldAlert size={14} className="text-warn" />
            </div>
            <div className="num text-2xl font-semibold mt-1 text-warn">{metrics.overdue}</div>
            <div className="text-2xs text-ink-2 mt-0.5">Flagged for commissioner review</div>
          </div>
        </section>

        {/* Department SLA Table */}
        <section className="bg-card border border-rule rounded-md overflow-hidden">
          <div className="px-4 py-3 border-b border-rule">
            <h2 className="text-sm font-semibold">Department Accountability &amp; SLA Matrix</h2>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-sm">
              <thead>
                <tr className="bg-paper-2 border-b border-rule text-xs text-muted">
                  <th className="py-2.5 px-4 font-medium">Department</th>
                  <th className="py-2.5 px-4 font-medium">Category</th>
                  <th className="py-2.5 px-4 font-medium">Target SLA</th>
                  <th className="py-2.5 px-4 font-medium">Active / Total</th>
                  <th className="py-2.5 px-4 font-medium">Resolved</th>
                  <th className="py-2.5 px-4 font-medium">Overdue</th>
                  <th className="py-2.5 px-4 font-medium">SLA Compliance</th>
                </tr>
              </thead>
              <tbody>
                {metrics.byDept.map((d) => (
                  <tr key={d.department} className="border-b border-rule last:border-b-0">
                    <td className="py-2.5 px-4 font-medium">{d.department}</td>
                    <td className="py-2.5 px-4 text-xs text-ink-2">{d.category}</td>
                    <td className="py-2.5 px-4 num text-xs">{d.slaHours}h</td>
                    <td className="py-2.5 px-4 num text-xs">{d.total}</td>
                    <td className="py-2.5 px-4 num text-xs text-ok font-medium">{d.resolved}</td>
                    <td className="py-2.5 px-4 num text-xs text-warn font-medium">{d.overdue}</td>
                    <td className="py-2.5 px-4 w-48">
                      <div className="flex items-center gap-2">
                        <div className="flex-1 h-2 bg-paper-2 rounded-[2px] overflow-hidden">
                          <div
                            className="h-full"
                            style={{
                              width: `${d.slaPct}%`,
                              background: d.slaPct >= 80 ? "#2F6B4A" : d.slaPct >= 50 ? "#DE9A4A" : "#8C1D18",
                            }}
                          />
                        </div>
                        <span className="num text-xs font-medium w-9 text-right">{d.slaPct}%</span>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>

        {/* Public Accountability Audit Log */}
        <section className="bg-card border border-rule rounded-md p-4">
          <h2 className="text-sm font-semibold pb-3 border-b border-rule">Recent Accountability Audit Log</h2>
          <ul className="divide-y divide-rule mt-1">
            {metrics.recentEvents.map((ev) => (
              <li key={`${ev.grievanceId}-${ev.id}`} className="py-2.5 flex flex-wrap items-baseline justify-between gap-2 text-xs">
                <div>
                  <Link to={`/grievances/${ev.grievanceId}`} className="num font-semibold text-accent hover:underline">
                    {ev.grievanceId}
                  </Link>{" "}
                  <span className="text-muted">· {ev.actor}:</span>{" "}
                  <span className="text-ink">{ev.action}</span>
                </div>
                <span className="num text-2xs text-muted">{dateTime(ev.timestamp)}</span>
              </li>
            ))}
          </ul>
        </section>
      </div>
    </div>
  );
}
