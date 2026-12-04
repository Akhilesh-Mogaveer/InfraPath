import { useState } from "react";
import { Link } from "react-router-dom";
import { CitizenPortalShell, useMyReports } from "../../components/citizen/CitizenPortalShell";
import { Pill } from "../../components/Ops";
import { ErrorNote, Skel } from "../../components/States";
import { ago, int } from "../../lib/format";

export function CitizenMyReportsPage() {
  const q = useMyReports();
  const [show, setShow] = useState<"all" | "open" | "fixed">("all");
  const items = (q.data?.items ?? []).filter((g) =>
    show === "all" ? true : show === "fixed" ? g.status === "Resolved" : g.status !== "Resolved" && g.status !== "Rejected");

  return (
    <CitizenPortalShell>
      <div className="flex flex-col gap-5">
        <div className="flex flex-wrap items-end justify-between gap-3">
          <div>
            <h1 className="text-[26px] leading-8 font-bold tracking-[-0.02em]">My reports</h1>
            <p className="text-sm text-muted mt-1">Everything you have reported, with where each one has got to.</p>
          </div>
          <div role="radiogroup" aria-label="Show" className="flex gap-1 p-1 rounded-lg bg-paper-2">
            {(["all", "open", "fixed"] as const).map((s) => (
              <button key={s} type="button" role="radio" aria-checked={show === s} onClick={() => setShow(s)}
                className={`h-8 px-3 rounded-md text-[13px] font-medium ${show === s ? "bg-card shadow-[var(--shadow-raise)]" : "text-muted hover:text-ink"}`}>
                {{ all: "All", open: "Being handled", fixed: "Fixed" }[s]}
              </button>
            ))}
          </div>
        </div>
        {q.error ? <ErrorNote error={q.error} onRetry={() => q.refetch()} /> : q.isLoading ? <Skel h={120} /> : !items.length ? (
          <p className="border border-dashed border-rule-2 rounded-lg p-6 text-sm text-muted">Nothing here. <Link to="/citizen/report" className="text-accent font-semibold hover:underline">Report a problem</Link></p>
        ) : (
          <ul className="flex flex-col gap-3">
            {items.map((g) => (
              <li key={g.id}>
                <Link to={`/citizen/reports/${g.id}`} className="flex gap-4 border border-rule rounded-lg bg-card p-4 hover:border-rule-2 hover:shadow-[var(--shadow-raise)] transition-shadow">
                  {g.my_reports[0]?.photo_url ? <img src={g.my_reports[0].photo_url} alt="" className="w-20 h-16 object-cover rounded-md border border-rule shrink-0" />
                    : <span aria-hidden className="w-20 h-16 rounded-md bg-paper-2 shrink-0" />}
                  <span className="flex-1 min-w-0">
                    <span className="flex flex-wrap items-center gap-2"><Pill>{g.status}</Pill><span className="text-xs text-muted num">{g.id}</span></span>
                    <span className="block text-sm font-semibold mt-1">{g.title}</span>
                    <span className="block text-xs text-muted mt-0.5">{g.department}, {int(g.report_count)} report{g.report_count === 1 ? "" : "s"} in all, updated {ago(g.updated_at)}</span>
                  </span>
                </Link>
              </li>
            ))}
          </ul>
        )}
      </div>
    </CitizenPortalShell>
  );
}
