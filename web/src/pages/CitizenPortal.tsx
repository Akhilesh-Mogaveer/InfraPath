import { CheckCircle2, Clock, LogOut, Plus, Search } from "lucide-react";
import { useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { Mark } from "../components/Header";
import { PriorityBadge, StatusBadge } from "../components/grievance/GrievanceBadges";
import { useAuthStore } from "../lib/authStore";
import { ago } from "../lib/format";
import { useGrievanceStore } from "../lib/grievanceStore";

export function CitizenPortalPage() {
  const nav = useNavigate();
  const { user, logout } = useAuthStore();
  const grievances = useGrievanceStore((s) => s.grievances);
  const [trackId, setTrackId] = useState("");

  const handleTrack = (e: React.FormEvent) => {
    e.preventDefault();
    const id = trackId.trim().toUpperCase();
    if (id) nav(`/grievances/${encodeURIComponent(id)}`);
  };

  return (
    <div className="min-h-full bg-paper flex flex-col">
      <header className="h-14 bg-card border-b border-rule px-4 sm:px-6 flex items-center justify-between gap-4">
        <Link to="/" className="flex items-center gap-2 font-semibold text-md">
          <Mark />
          <span>InfraPath Citizen Portal</span>
        </Link>

        <div className="flex items-center gap-3 text-xs">
          <span className="text-ink-2 hidden sm:inline">
            Signed in as <strong className="text-ink">{user?.name}</strong>
          </span>
          <button
            type="button"
            onClick={() => {
              logout();
              nav("/");
            }}
            className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-sm border border-rule-2 bg-paper-2 hover:bg-rule font-medium"
          >
            <LogOut size={13} /> Sign out
          </button>
        </div>
      </header>

      <main className="max-w-5xl w-full mx-auto px-4 sm:px-6 py-6 flex flex-col gap-6">
        <div className="bg-card border border-rule rounded-md p-5 flex flex-wrap items-center justify-between gap-4">
          <div>
            <h1 className="text-xl font-semibold">Welcome, {user?.name ?? "Citizen"}</h1>
            <p className="text-sm text-ink-2 mt-0.5">
              Report civic infrastructure issues, attach photographic evidence, and track resolution progress.
            </p>
          </div>
          <div className="flex flex-wrap gap-2.5">
            <Link
              to="/grievances/submit"
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-sm bg-accent text-paper text-sm font-medium hover:bg-accent-2"
            >
              <Plus size={15} /> Submit New Complaint
            </Link>
            <Link
              to="/report"
              className="px-3.5 py-2 rounded-sm border border-rule-2 bg-paper-2 text-sm font-medium hover:bg-rule"
            >
              Quick Asset Report
            </Link>
          </div>
        </div>

        {/* Track by ID */}
        <form onSubmit={handleTrack} className="bg-card border border-rule rounded-md p-4 flex flex-wrap items-center gap-3">
          <Search size={16} className="text-muted" />
          <input
            type="text"
            value={trackId}
            onChange={(e) => setTrackId(e.target.value)}
            placeholder="Enter Complaint Tracking ID (e.g. GRV-2041 or GRV-2044)"
            aria-label="Track complaint by ID"
            className="flex-1 min-w-[220px] px-3 py-1.5 text-sm border border-rule-2 rounded-sm bg-paper"
          />
          <button
            type="submit"
            className="px-4 py-1.5 rounded-sm bg-ink text-paper text-sm font-medium hover:opacity-90"
          >
            Track Status
          </button>
        </form>

        {/* Active & Resolved Civic Complaints */}
        <section className="bg-card border border-rule rounded-md overflow-hidden">
          <div className="px-4 py-3 border-b border-rule flex items-center justify-between">
            <h2 className="text-sm font-semibold">Recent Civic Complaints &amp; Resolution Status</h2>
            <span className="text-xs text-muted num">{grievances.length} tracked clusters</span>
          </div>
          <ul className="divide-y divide-rule">
            {grievances.map((g) => (
              <li key={g.id} className="p-4 flex flex-wrap items-center justify-between gap-4 hover:bg-paper-2/50">
                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="num text-xs font-semibold text-accent">{g.id}</span>
                    <StatusBadge status={g.status} />
                    <PriorityBadge score={g.priority.score} tier={g.priority.tier} />
                  </div>
                  <div className="font-medium text-sm mt-1">{g.title}</div>
                  <div className="text-xs text-muted mt-0.5 flex flex-wrap items-center gap-x-3">
                    <span>{g.locationName}, {g.zone}</span>
                    <span>{g.department}</span>
                    <span className="inline-flex items-center gap-1">
                      <Clock size={11} /> Updated {ago(g.updatedAt)}
                    </span>
                    {g.status === "Resolved" && g.afterPhotoUrl && (
                      <span className="inline-flex items-center gap-1 text-ok font-medium">
                        <CheckCircle2 size={11} /> Verified after-photo available
                      </span>
                    )}
                  </div>
                </div>
                <Link
                  to={`/grievances/${g.id}`}
                  className="px-3 py-1.5 rounded-sm border border-rule-2 bg-paper text-xs font-medium hover:bg-paper-2"
                >
                  View Timeline →
                </Link>
              </li>
            ))}
          </ul>
        </section>
      </main>
    </div>
  );
}
