import { PlusCircle, Search } from "lucide-react";
import { useMemo, useState } from "react";
import { Link } from "react-router-dom";
import { CitizenPortalShell } from "../../components/citizen/CitizenPortalShell";
import { CitizenSeverityBadge, CitizenStatusBadge } from "../../components/citizen/CitizenStatusBadge";
import { date } from "../../lib/format";
import {
  CITIZEN_TIMELINE_STEPS,
  type CitizenDamageType,
  type CitizenReportStatus,
  useCitizenStore,
} from "../../lib/citizenStore";

const DAMAGE_FILTERS: (CitizenDamageType | "All")[] = [
  "All",
  "Pothole",
  "Road Crack",
  "Damaged Road",
  "Waterlogging",
  "Other",
];

export function CitizenMyReportsPage() {
  const reports = useCitizenStore((s) => s.reports);
  const [search, setSearch] = useState("");
  const [catFilter, setCatFilter] = useState<CitizenDamageType | "All">("All");
  const [statusFilter, setStatusFilter] = useState<CitizenReportStatus | "All">("All");

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return reports.filter((r) => {
      if (catFilter !== "All" && r.damageType !== catFilter) return false;
      if (statusFilter !== "All" && r.status !== statusFilter) return false;
      if (q) {
        const hay = `${r.id} ${r.damageType} ${r.locationName} ${r.description}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [reports, search, catFilter, statusFilter]);

  return (
    <CitizenPortalShell>
      <div className="flex flex-col gap-5">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h1 className="text-2xl font-semibold text-[#10243A]">My Reports</h1>
            <p className="text-sm text-[#64748B] mt-0.5">
              Track all submitted infrastructure complaints and inspection statuses.
            </p>
          </div>
          <Link
            to="/citizen/report"
            className="inline-flex items-center gap-1.5 px-4 py-2 rounded-sm bg-[#1769AA] text-white text-sm font-medium hover:bg-[#10243A]"
          >
            <PlusCircle size={15} /> Report Damage
          </Link>
        </div>

        {/* Search & Filters */}
        <section className="bg-white border border-slate-200 rounded-sm p-4 flex flex-wrap items-center gap-3">
          <div className="relative flex-1 min-w-[220px]">
            <Search size={14} className="absolute left-3 top-1/2 -translate-y-1/2 text-[#64748B]" />
            <input
              type="search"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search by Report ID, location, or description..."
              aria-label="Search reports"
              className="w-full pl-8 pr-3 py-2 text-xs border border-slate-300 rounded-sm bg-[#F5F7FA] focus:bg-white focus:outline-none focus:border-[#1769AA]"
            />
          </div>

          <select
            value={catFilter}
            onChange={(e) => setCatFilter(e.target.value as CitizenDamageType | "All")}
            aria-label="Filter by damage category"
            className="px-3 py-2 text-xs border border-slate-300 rounded-sm bg-white"
          >
            {DAMAGE_FILTERS.map((c) => (
              <option key={c} value={c}>{c === "All" ? "All damage types" : c}</option>
            ))}
          </select>

          <select
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value as CitizenReportStatus | "All")}
            aria-label="Filter by status"
            className="px-3 py-2 text-xs border border-slate-300 rounded-sm bg-white"
          >
            <option value="All">All statuses</option>
            {CITIZEN_TIMELINE_STEPS.map((st) => (
              <option key={st} value={st}>{st}</option>
            ))}
          </select>
        </section>

        {/* Reports Table */}
        <section className="bg-white border border-slate-200 rounded-sm overflow-hidden">
          {filtered.length === 0 ? (
            <div className="p-10 text-center text-sm text-[#64748B]">
              No reports match your search or filter criteria.
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse text-sm">
                <thead>
                  <tr className="bg-[#F5F7FA] border-b border-slate-200 text-xs text-[#64748B]">
                    <th className="py-3 px-4 font-medium">Report ID</th>
                    <th className="py-3 px-4 font-medium">Damage Category</th>
                    <th className="py-3 px-4 font-medium">Location</th>
                    <th className="py-3 px-4 font-medium">Submission Date</th>
                    <th className="py-3 px-4 font-medium">Current Status</th>
                    <th className="py-3 px-4 font-medium text-right">Details</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {filtered.map((r) => (
                    <tr key={r.id} className="hover:bg-[#F5F7FA]/60">
                      <td className="py-3 px-4 font-semibold text-[#1769AA] tabular-nums whitespace-nowrap">
                        {r.id}
                      </td>
                      <td className="py-3 px-4">
                        <div className="font-medium text-[#10243A]">{r.damageType}</div>
                        <div className="mt-1"><CitizenSeverityBadge severity={r.severity} /></div>
                      </td>
                      <td className="py-3 px-4 text-xs text-[#1E293B] max-w-[260px]">
                        <div className="font-medium">{r.locationName}</div>
                        <div className="text-[#64748B] truncate mt-0.5">{r.description}</div>
                      </td>
                      <td className="py-3 px-4 text-xs text-[#64748B] whitespace-nowrap">
                        {date(r.submittedAt)}
                      </td>
                      <td className="py-3 px-4 whitespace-nowrap">
                        <CitizenStatusBadge status={r.status} />
                      </td>
                      <td className="py-3 px-4 text-right whitespace-nowrap">
                        <Link
                          to={`/citizen/reports/${r.id}`}
                          className="text-xs font-medium text-[#1769AA] hover:underline"
                        >
                          View Details →
                        </Link>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </section>
      </div>
    </CitizenPortalShell>
  );
}
