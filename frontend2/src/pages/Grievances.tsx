import {
  AlertTriangle,
  ArrowUpDown,
  CheckCircle2,
  Layers,
  Play,
  Plus,
  RotateCcw,
  Search,
  Sparkles,
  Users,
} from "lucide-react";
import { useMemo, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import {
  ClusterBadge,
  EscalationBadge,
  EvidenceBadge,
  PriorityBadge,
  StatusBadge,
} from "../components/grievance/GrievanceBadges";
import { GrievanceMap } from "../components/grievance/GrievanceMap";
import { ago } from "../lib/format";
import { GRIEVANCE_CATEGORIES } from "../lib/grievanceAI";
import { DEMO_STEPS, useGrievanceStore } from "../lib/grievanceStore";
import type { Grievance, GrievanceCategory, GrievanceStatus, PriorityTier } from "../lib/grievanceTypes";

type TabMode = "all" | "clusters" | "escalations";
type SortBy = "priority" | "newest" | "affected";

const STATUS_OPTIONS: GrievanceStatus[] = [
  "Submitted",
  "Under Review",
  "Assigned",
  "In Progress",
  "Resolved",
  "Rejected",
];

const TIER_OPTIONS: PriorityTier[] = ["Critical", "High", "Medium", "Low"];

export function GrievancesPage() {
  const nav = useNavigate();
  const {
    grievances,
    demoStep,
    demoGrievanceId,
    advanceThreeCitizenDemo,
    resetDemoAndData,
  } = useGrievanceStore();

  const [tab, setTab] = useState<TabMode>("all");
  const [search, setSearch] = useState("");
  const [catFilter, setCatFilter] = useState<GrievanceCategory | "All">("All");
  const [statusFilter, setStatusFilter] = useState<GrievanceStatus | "All">("All");
  const [tierFilter, setTierFilter] = useState<PriorityTier | "All">("All");
  const [sortBy, setSortBy] = useState<SortBy>("priority");
  const [selectedId, setSelectedId] = useState<string | null>(grievances[0]?.id ?? null);
  const [trackId, setTrackId] = useState("");
  const [demoNotice, setDemoNotice] = useState<string | null>(null);
  const [nowMs] = useState(() => Date.now());

  const stats = useMemo(() => {
    const total = grievances.length;
    const totalReports = grievances.reduce((s, g) => s + g.reports.length, 0);
    const criticalHigh = grievances.filter(
      (g) => g.status !== "Resolved" && (g.priority.tier === "Critical" || g.priority.tier === "High"),
    ).length;
    const escalated = grievances.filter((g) => g.escalated && g.status !== "Resolved").length;
    const clustered = grievances.filter((g) => g.reports.length > 1).length;
    const resolved = grievances.filter((g) => g.status === "Resolved").length;
    return { total, totalReports, criticalHigh, escalated, clustered, resolved };
  }, [grievances]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return grievances
      .filter((g) => {
        if (tab === "clusters" && g.reports.length < 2) return false;
        if (tab === "escalations" && !g.escalated && g.priority.tier !== "Critical") return false;
        if (catFilter !== "All" && g.category !== catFilter) return false;
        if (statusFilter !== "All" && g.status !== statusFilter) return false;
        if (tierFilter !== "All" && g.priority.tier !== tierFilter) return false;
        if (q) {
          const hay = `${g.id} ${g.clusterId} ${g.title} ${g.locationName} ${g.zone} ${g.department}`.toLowerCase();
          if (!hay.includes(q)) return false;
        }
        return true;
      })
      .sort((a, b) => {
        if (sortBy === "priority") return b.priority.score - a.priority.score;
        if (sortBy === "affected") return b.affectedCitizens - a.affectedCitizens;
        return new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime();
      });
  }, [grievances, tab, catFilter, statusFilter, tierFilter, search, sortBy]);

  const selectedGrievance = useMemo(
    () => grievances.find((g) => g.id === selectedId) ?? filtered[0] ?? null,
    [grievances, selectedId, filtered],
  );

  const handleDemoStep = () => {
    const res = advanceThreeCitizenDemo();
    setDemoNotice(`Step ${res.step}/6: ${res.label}`);
    if (res.grievanceId) setSelectedId(res.grievanceId);
  };

  const handleTrackSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const id = trackId.trim().toUpperCase();
    if (!id) return;
    nav(`/grievances/${encodeURIComponent(id)}`);
  };

  return (
    <div className="h-full overflow-y-auto bg-paper">
      <div className="max-w-[1440px] mx-auto px-4 md:px-6 py-5 flex flex-col gap-5">
        {/* Top Header + Quick Actions */}
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div>
            <h1 className="text-xl font-semibold tracking-[-0.01em]">Civic Grievance Resolution</h1>
            <p className="text-sm text-ink-2 mt-0.5">
              AI-assisted triage, duplicate clustering, explainable prioritization, and SLA accountability.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2.5">
            <form onSubmit={handleTrackSubmit} className="flex items-center border border-rule-2 rounded-md bg-card overflow-hidden">
              <input
                type="text"
                value={trackId}
                onChange={(e) => setTrackId(e.target.value)}
                placeholder="Track ID (e.g. GRV-2041)"
                aria-label="Track complaint by ID"
                className="px-2.5 py-1.5 text-sm w-44 bg-transparent focus:outline-none"
              />
              <button
                type="submit"
                className="px-2.5 py-1.5 text-xs font-medium bg-paper-2 border-l border-rule-2 hover:bg-rule"
              >
                Track
              </button>
            </form>
            <Link
              to="/grievances/analytics"
              className="px-3 py-1.5 rounded-md border border-rule-2 bg-card text-sm font-medium hover:bg-paper-2"
            >
              Analytics
            </Link>
            <Link
              to="/grievances/submit"
              className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-md bg-accent text-paper text-sm font-medium hover:bg-accent-2"
            >
              <Plus size={15} />
              Submit complaint
            </Link>
          </div>
        </div>

        {/* Interactive 3-Citizen Pothole Demo Bar */}
        <section className="bg-card border border-accent/30 rounded-md p-3.5 flex flex-wrap items-center justify-between gap-3">
          <div className="min-w-0 flex-1">
            <div className="flex items-center gap-2">
              <Sparkles size={15} className="text-accent shrink-0" />
              <h2 className="text-sm font-semibold">3-Citizen Duplicate Pothole Demo Workflow</h2>
              <span className="text-xs text-muted num">Step {demoStep} / 6</span>
            </div>
            <p className="text-xs text-ink-2 mt-1">
              {demoStep < 6
                ? `Next: ${DEMO_STEPS[demoStep]}`
                : "All 6 demonstration stages complete — 3 reports clustered, prioritized, repaired, and resolved."}
              {demoNotice && <span className="ml-2 text-accent font-medium">({demoNotice})</span>}
            </p>
          </div>
          <div className="flex items-center gap-2">
            {demoGrievanceId && (
              <Link
                to={`/grievances/${demoGrievanceId}`}
                className="px-3 py-1.5 rounded-sm border border-accent text-accent text-xs font-medium hover:bg-accent-soft"
              >
                Inspect {demoGrievanceId}
              </Link>
            )}
            <button
              type="button"
              onClick={handleDemoStep}
              disabled={demoStep >= 6}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-sm bg-ink text-paper text-xs font-medium disabled:opacity-40"
            >
              <Play size={12} />
              {demoStep === 0 ? "Start demo (Citizen 1)" : demoStep >= 6 ? "Demo complete" : "Run next step"}
            </button>
            <button
              type="button"
              onClick={() => {
                resetDemoAndData();
                setDemoNotice("Reset to initial civic dataset.");
              }}
              title="Reset demo and restore seed grievances"
              className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-sm border border-rule-2 bg-paper-2 text-xs hover:bg-rule"
            >
              <RotateCcw size={12} />
              Reset
            </button>
          </div>
        </section>

        {/* KPI Summary Strip */}
        <section className="grid grid-cols-2 md:grid-cols-5 gap-3" aria-label="Grievance summary statistics">
          <KpiCard label="Active Clusters" value={stats.total} note={`${stats.totalReports} citizen reports`} />
          <KpiCard label="Critical / High" value={stats.criticalHigh} note="Immediate SLA focus" accent="warn" />
          <KpiCard label="Escalated / Overdue" value={stats.escalated} note="Past resolution deadline" accent="warn" />
          <KpiCard label="Duplicate Clusters" value={stats.clustered} note="Multi-citizen corroborated" accent="accent" />
          <KpiCard label="Resolved" value={stats.resolved} note="Verified with after-photos" accent="ok" />
        </section>

        {/* Map + Selected Preview Split */}
        <section className="grid grid-cols-1 lg:grid-cols-[1fr_380px] gap-4">
          <GrievanceMap
            grievances={filtered}
            selectedId={selectedGrievance?.id ?? null}
            onSelect={(id) => setSelectedId(id)}
            className="h-[340px] rounded-md border border-rule overflow-hidden"
          />

          <aside className="bg-card border border-rule rounded-md p-4 flex flex-col justify-between">
            {selectedGrievance ? (
              <div>
                <div className="flex items-center justify-between gap-2">
                  <span className="num text-xs font-semibold text-muted">
                    {selectedGrievance.id} · {selectedGrievance.clusterId}
                  </span>
                  <StatusBadge status={selectedGrievance.status} />
                </div>
                <h2 className="text-md font-semibold mt-1.5 leading-snug">{selectedGrievance.title}</h2>
                <p className="text-xs text-muted mt-1">
                  {selectedGrievance.locationName} ({selectedGrievance.zone}) · {selectedGrievance.category}
                </p>
                <div className="flex flex-wrap items-center gap-2 mt-3">
                  <PriorityBadge score={selectedGrievance.priority.score} tier={selectedGrievance.priority.tier} />
                  <ClusterBadge count={selectedGrievance.affectedCitizens} />
                  {selectedGrievance.escalated && selectedGrievance.status !== "Resolved" && (
                    <EscalationBadge reason={selectedGrievance.escalationReason} />
                  )}
                </div>
                <p className="text-xs text-ink-2 mt-3 leading-5">{selectedGrievance.priority.explanation}</p>
                <div className="mt-3 pt-3 border-t border-rule text-xs flex flex-col gap-1">
                  <div>
                    <span className="text-muted">Department:</span>{" "}
                    <span className="font-medium">{selectedGrievance.department}</span>
                  </div>
                  <div>
                    <span className="text-muted">Officer:</span>{" "}
                    <span className="font-medium">{selectedGrievance.assignedOfficer ?? "Unassigned"}</span>
                  </div>
                  <div>
                    <span className="text-muted">Evidence:</span>{" "}
                    <EvidenceBadge status={selectedGrievance.reports[0]?.evidence.status ?? "No Evidence"} />
                  </div>
                </div>
              </div>
            ) : (
              <p className="text-sm text-muted">Select a complaint on the map or table to inspect it.</p>
            )}

            {selectedGrievance && (
              <Link
                to={`/grievances/${selectedGrievance.id}`}
                className="mt-4 w-full text-center py-2 rounded-sm bg-ink text-paper text-sm font-medium hover:opacity-90"
              >
                Open full case, evidence &amp; actions
              </Link>
            )}
          </aside>
        </section>

        {/* Tabs + Filters + Table */}
        <section className="bg-card border border-rule rounded-md">
          <div className="px-4 pt-3 border-b border-rule flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-1" role="tablist">
              <TabButton active={tab === "all"} onClick={() => setTab("all")} label={`All Complaints (${grievances.length})`} />
              <TabButton
                active={tab === "clusters"}
                onClick={() => setTab("clusters")}
                icon={<Layers size={13} />}
                label={`Duplicate Clusters (${stats.clustered})`}
              />
              <TabButton
                active={tab === "escalations"}
                onClick={() => setTab("escalations")}
                icon={<AlertTriangle size={13} />}
                label={`Priority & Escalations (${stats.escalated})`}
              />
            </div>

            <div className="flex flex-wrap items-center gap-2 pb-2.5">
              <div className="relative">
                <Search size={13} className="absolute left-2.5 top-1/2 -translate-y-1/2 text-muted" />
                <input
                  type="search"
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                  placeholder="Search ID, title, zone..."
                  className="pl-7 pr-2.5 py-1 text-xs border border-rule-2 rounded-sm bg-paper w-48"
                />
              </div>

              <select
                value={catFilter}
                onChange={(e) => setCatFilter(e.target.value as GrievanceCategory | "All")}
                aria-label="Filter by category"
                className="px-2 py-1 text-xs border border-rule-2 rounded-sm bg-paper"
              >
                <option value="All">All categories</option>
                {GRIEVANCE_CATEGORIES.map((c) => (
                  <option key={c} value={c}>{c}</option>
                ))}
              </select>

              <select
                value={statusFilter}
                onChange={(e) => setStatusFilter(e.target.value as GrievanceStatus | "All")}
                aria-label="Filter by status"
                className="px-2 py-1 text-xs border border-rule-2 rounded-sm bg-paper"
              >
                <option value="All">All statuses</option>
                {STATUS_OPTIONS.map((s) => (
                  <option key={s} value={s}>{s}</option>
                ))}
              </select>

              <select
                value={tierFilter}
                onChange={(e) => setTierFilter(e.target.value as PriorityTier | "All")}
                aria-label="Filter by priority"
                className="px-2 py-1 text-xs border border-rule-2 rounded-sm bg-paper"
              >
                <option value="All">All priorities</option>
                {TIER_OPTIONS.map((t) => (
                  <option key={t} value={t}>{t}</option>
                ))}
              </select>

              <button
                type="button"
                onClick={() => setSortBy((s) => (s === "priority" ? "affected" : s === "affected" ? "newest" : "priority"))}
                className="inline-flex items-center gap-1 px-2.5 py-1 text-xs border border-rule-2 rounded-sm bg-paper-2 hover:bg-rule"
              >
                <ArrowUpDown size={12} />
                Sort: {sortBy === "priority" ? "Priority" : sortBy === "affected" ? "Affected citizens" : "Newest"}
              </button>
            </div>
          </div>

          <div className="overflow-x-auto">
            {filtered.length === 0 ? (
              <div className="p-8 text-center text-sm text-muted">
                No complaints match the current filters. Try clearing your search or category filter.
              </div>
            ) : (
              <table className="w-full text-left border-collapse text-sm">
                <thead>
                  <tr className="bg-paper-2 border-b border-rule text-xs text-muted">
                    <th className="py-2.5 px-3 font-medium">ID / Cluster</th>
                    <th className="py-2.5 px-3 font-medium">Complaint &amp; Location</th>
                    <th className="py-2.5 px-3 font-medium">Category &amp; Dept</th>
                    <th className="py-2.5 px-3 font-medium">Priority</th>
                    <th className="py-2.5 px-3 font-medium">Citizens</th>
                    <th className="py-2.5 px-3 font-medium">Status &amp; SLA</th>
                    <th className="py-2.5 px-3 font-medium text-right">Action</th>
                  </tr>
                </thead>
                <tbody>
                  {filtered.map((g) => (
                    <ComplaintRow
                      key={g.id}
                      g={g}
                      nowMs={nowMs}
                      selected={g.id === selectedGrievance?.id}
                      onSelect={() => setSelectedId(g.id)}
                    />
                  ))}
                </tbody>
              </table>
            )}
          </div>
        </section>
      </div>
    </div>
  );
}

function KpiCard({
  label,
  value,
  note,
  accent,
}: {
  label: string;
  value: number;
  note: string;
  accent?: "warn" | "accent" | "ok";
}) {
  const valCls =
    accent === "warn" ? "text-warn" : accent === "accent" ? "text-accent" : accent === "ok" ? "text-ok" : "text-ink";
  return (
    <div className="bg-card border border-rule rounded-md px-3.5 py-3">
      <div className="text-xs text-muted">{label}</div>
      <div className={`num text-2xl font-semibold mt-0.5 ${valCls}`}>{value}</div>
      <div className="text-2xs text-ink-2 mt-0.5">{note}</div>
    </div>
  );
}

function TabButton({
  active,
  onClick,
  label,
  icon,
}: {
  active: boolean;
  onClick: () => void;
  label: string;
  icon?: React.ReactNode;
}) {
  return (
    <button
      type="button"
      role="tab"
      aria-selected={active}
      onClick={onClick}
      className={`inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium border-b-2 -mb-px ${
        active ? "border-accent text-accent" : "border-transparent text-ink-2 hover:text-ink"
      }`}
    >
      {icon}
      {label}
    </button>
  );
}

function ComplaintRow({
  g,
  nowMs,
  selected,
  onSelect,
}: {
  g: Grievance;
  nowMs: number;
  selected: boolean;
  onSelect: () => void;
}) {
  const overdue = g.status !== "Resolved" && new Date(g.deadlineAt).getTime() < nowMs;
  return (
    <tr
      onClick={onSelect}
      className={`border-b border-rule cursor-pointer transition-colors ${
        selected ? "bg-accent-soft/60" : "hover:bg-paper-2/60"
      }`}
    >
      <td className="py-2.5 px-3 align-top whitespace-nowrap">
        <div className="num font-semibold text-xs">{g.id}</div>
        <div className="num text-2xs text-muted">{g.clusterId}</div>
      </td>
      <td className="py-2.5 px-3 align-top max-w-[320px]">
        <div className="font-medium text-ink leading-snug">{g.title}</div>
        <div className="text-xs text-muted mt-0.5">
          {g.locationName}, {g.zone} · {ago(g.createdAt)}
        </div>
      </td>
      <td className="py-2.5 px-3 align-top">
        <div className="text-xs font-medium">{g.category}</div>
        <div className="text-2xs text-muted mt-0.5">{g.department}</div>
      </td>
      <td className="py-2.5 px-3 align-top">
        <PriorityBadge score={g.priority.score} tier={g.priority.tier} />
      </td>
      <td className="py-2.5 px-3 align-top">
        <div className="inline-flex items-center gap-1 text-xs num font-medium">
          <Users size={12} className="text-muted" />
          {g.affectedCitizens}
        </div>
      </td>
      <td className="py-2.5 px-3 align-top">
        <div className="flex flex-col items-start gap-1">
          <StatusBadge status={g.status} />
          {overdue && <EscalationBadge reason={g.escalationReason} />}
          {g.status === "Resolved" && g.afterPhotoUrl && (
            <span className="inline-flex items-center gap-1 text-2xs text-ok">
              <CheckCircle2 size={11} /> After-photo verified
            </span>
          )}
        </div>
      </td>
      <td className="py-2.5 px-3 align-top text-right whitespace-nowrap">
        <Link
          to={`/grievances/${g.id}`}
          onClick={(e) => e.stopPropagation()}
          className="text-xs font-medium text-accent hover:underline"
        >
          Manage →
        </Link>
      </td>
    </tr>
  );
}
