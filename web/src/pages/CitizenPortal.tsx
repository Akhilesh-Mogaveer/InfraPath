import { ArrowRight, CheckCircle2, Clock, FileText, MapPin, PlusCircle, Search } from "lucide-react";
import { useMemo } from "react";
import { Link } from "react-router-dom";
import { CitizenPortalShell } from "../components/citizen/CitizenPortalShell";
import { CitizenSeverityBadge, CitizenStatusBadge } from "../components/citizen/CitizenStatusBadge";
import { useAuthStore } from "../lib/authStore";
import { ago } from "../lib/format";
import { useCitizenStore } from "../lib/citizenStore";

export function CitizenPortalPage() {
  const user = useAuthStore((s) => s.user);
  const { reports, notifications } = useCitizenStore();

  const stats = useMemo(() => {
    const total = reports.length;
    const pending = reports.filter((r) => r.status === "Submitted" || r.status === "Assigned" || r.status === "In Progress").length;
    const underInspection = reports.filter((r) => r.status === "Under Inspection").length;
    const resolved = reports.filter((r) => r.status === "Resolved").length;
    return { total, pending, underInspection, resolved };
  }, [reports]);

  return (
    <CitizenPortalShell>
      <div className="flex flex-col gap-6">
        {/* Welcome Section */}
        <section className="bg-white border border-slate-200 rounded-sm p-6 flex flex-wrap items-center justify-between gap-4">
          <div>
            <p className="text-xs font-semibold uppercase tracking-wider text-[#168C83]">
              Citizen Overview
            </p>
            <h1 className="text-2xl font-semibold text-[#10243A] mt-1">
              Welcome, {user?.name ?? "Citizen"}
            </h1>
            <p className="text-sm text-[#64748B] mt-1 max-w-2xl">
              Report road, drainage, or street infrastructure damage in your neighborhood and follow every inspection and repair milestone.
            </p>
          </div>
          <div className="flex flex-wrap gap-3">
            <Link
              to="/citizen/report"
              className="inline-flex items-center gap-2 px-5 py-2.5 rounded-sm bg-[#1769AA] text-white text-sm font-medium hover:bg-[#10243A] transition-colors"
            >
              <PlusCircle size={16} /> Report Infrastructure Damage
            </Link>
            <Link
              to="/citizen/map"
              className="inline-flex items-center gap-2 px-4 py-2.5 rounded-sm border border-slate-300 bg-white text-sm font-medium text-[#10243A] hover:bg-[#F5F7FA] transition-colors"
            >
              <MapPin size={16} className="text-[#168C83]" /> Nearby Issues Map
            </Link>
          </div>
        </section>

        {/* 4 KPI Cards */}
        <section className="grid grid-cols-2 lg:grid-cols-4 gap-4" aria-label="Report statistics">
          <StatCard label="Total Reports Submitted" value={stats.total} icon={FileText} tone="navy" />
          <StatCard label="Pending Complaints" value={stats.pending} icon={Clock} tone="blue" />
          <StatCard label="Issues Under Inspection" value={stats.underInspection} icon={Search} tone="amber" />
          <StatCard label="Resolved Complaints" value={stats.resolved} icon={CheckCircle2} tone="teal" />
        </section>

        {/* Recent Activity + Nearby Infrastructure Issues */}
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
          {/* Recent Activity */}
          <section className="bg-white border border-slate-200 rounded-sm overflow-hidden flex flex-col">
            <div className="px-5 py-3.5 border-b border-slate-200 flex items-center justify-between">
              <h2 className="text-sm font-semibold text-[#10243A]">Recent Activity</h2>
              <Link to="/citizen/profile" className="text-xs font-medium text-[#1769AA] hover:underline">
                View all alerts →
              </Link>
            </div>
            <ul className="divide-y divide-slate-100 flex-1">
              {notifications.slice(0, 4).map((n) => (
                <li key={n.id} className="p-4 flex items-start justify-between gap-3 hover:bg-[#F5F7FA]/60">
                  <div>
                    <div className="flex items-center gap-2">
                      {!n.read && <span className="size-2 rounded-full bg-[#168C83]" aria-label="Unread" />}
                      <Link to={`/citizen/reports/${n.reportId}`} className="text-sm font-medium text-[#10243A] hover:text-[#1769AA]">
                        {n.title}
                      </Link>
                    </div>
                    <p className="text-xs text-[#64748B] mt-1">{n.message}</p>
                  </div>
                  <span className="text-[11px] text-[#64748B] whitespace-nowrap">{ago(n.timestamp)}</span>
                </li>
              ))}
            </ul>
          </section>

          {/* Nearby Infrastructure Issues */}
          <section className="bg-white border border-slate-200 rounded-sm overflow-hidden flex flex-col">
            <div className="px-5 py-3.5 border-b border-slate-200 flex items-center justify-between">
              <h2 className="text-sm font-semibold text-[#10243A]">Nearby Infrastructure Issues</h2>
              <Link to="/citizen/reports" className="text-xs font-medium text-[#1769AA] hover:underline">
                My Reports →
              </Link>
            </div>
            <ul className="divide-y divide-slate-100 flex-1">
              {reports.slice(0, 4).map((r) => (
                <li key={r.id} className="p-4 flex items-center justify-between gap-3 hover:bg-[#F5F7FA]/60">
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="text-xs font-semibold text-[#1769AA] tabular-nums">{r.id}</span>
                      <CitizenStatusBadge status={r.status} />
                      <CitizenSeverityBadge severity={r.severity} />
                    </div>
                    <p className="text-sm font-medium text-[#1E293B] truncate mt-1">{r.damageType} — {r.locationName}</p>
                    <p className="text-xs text-[#64748B] mt-0.5">{ago(r.submittedAt)}</p>
                  </div>
                  <Link
                    to={`/citizen/reports/${r.id}`}
                    className="inline-flex items-center gap-1 text-xs font-medium text-[#1769AA] hover:underline shrink-0"
                  >
                    Details <ArrowRight size={13} />
                  </Link>
                </li>
              ))}
            </ul>
          </section>
        </div>
      </div>
    </CitizenPortalShell>
  );
}

function StatCard({
  label,
  value,
  icon: Icon,
  tone,
}: {
  label: string;
  value: number;
  icon: typeof FileText;
  tone: "navy" | "blue" | "amber" | "teal";
}) {
  const accent =
    tone === "teal"
      ? "text-[#168C83]"
      : tone === "blue"
        ? "text-[#1769AA]"
        : tone === "amber"
          ? "text-amber-700"
          : "text-[#10243A]";
  return (
    <div className="bg-white border border-slate-200 rounded-sm p-4">
      <div className="flex items-center justify-between text-xs text-[#64748B]">
        <span>{label}</span>
        <Icon size={15} className={accent} />
      </div>
      <div className={`text-2xl font-semibold mt-1.5 tabular-nums ${accent}`}>{value}</div>
    </div>
  );
}
