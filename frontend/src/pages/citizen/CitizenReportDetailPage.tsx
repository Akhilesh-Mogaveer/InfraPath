/** One of the citizen's reports: the steps it has been through, who is on it, and the repair photo when done. */
import { Check } from "lucide-react";
import { Link, useParams } from "react-router-dom";
import { CitizenPortalShell, useMyReports } from "../../components/citizen/CitizenPortalShell";
import { MiniMapPicker } from "../../components/MiniMapPicker";
import { Pill, Timeline } from "../../components/Ops";
import { ErrorNote, Skel } from "../../components/States";
import { dateTime, int } from "../../lib/format";

const STEPS = ["Submitted", "Under Review", "Assigned", "In Progress", "Resolved"] as const;
const PLAIN: Record<string, string> = {
  Submitted: "Received", "Under Review": "Being checked", Assigned: "Officer named", "In Progress": "Repair under way", Resolved: "Fixed",
};

export function CitizenReportDetailPage() {
  const { id = "" } = useParams();
  const q = useMyReports();
  const g = q.data?.items.find((x) => x.id === id);
  const at = g ? STEPS.indexOf(g.status as (typeof STEPS)[number]) : -1;

  return (
    <CitizenPortalShell>
      <Link to="/citizen/reports" className="text-sm font-medium text-accent hover:underline">All my reports</Link>
      {q.error ? <div className="mt-4"><ErrorNote error={q.error} /></div> : q.isLoading ? <div className="mt-4"><Skel h={160} /></div> : !g ? (
        <p className="mt-4 text-sm text-muted">{id} is not one of your reports.</p>
      ) : (
        <div className="mt-4 flex flex-col gap-5">
          <div>
            <p className="flex items-center gap-2"><Pill>{g.status}</Pill><span className="text-xs text-muted num">{g.id}</span></p>
            <h1 className="text-[24px] leading-8 font-bold tracking-[-0.02em] mt-2">{g.title}</h1>
            <p className="text-sm text-muted mt-1">Handled by {g.department}. {int(g.report_count)} report{g.report_count === 1 ? "" : "s"} about this, including yours.</p>
          </div>

          {g.status === "Rejected" ? (
            <p className="text-sm p-3 rounded-md bg-paper-2">The department closed this without a repair. The reason is in the history below.</p>
          ) : (
            <ol aria-label="Progress" className="grid grid-cols-5 gap-1">
              {STEPS.map((s, i) => (
                <li key={s} aria-current={i === at ? "step" : undefined} className="flex flex-col gap-1.5">
                  <span className={`h-1.5 rounded-full ${i <= at ? "bg-accent" : "bg-rule"}`} />
                  <span className={`text-xs flex items-center gap-1 ${i <= at ? "text-ink font-medium" : "text-muted"}`}>
                    {i < at && <Check size={12} aria-hidden className="text-accent" />}{PLAIN[s]}
                  </span>
                </li>
              ))}
            </ol>
          )}

          <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
            <section className="border border-rule rounded-lg bg-card overflow-hidden">
              <MiniMapPicker lonlat={g.lonlat} interactive={false} className="h-48" />
              <dl className="p-4 grid grid-cols-2 gap-3 text-sm">
                <div><dt className="text-xs text-muted">Officer</dt><dd className="font-medium">{g.officer ?? "Not named yet"}</dd></div>
                <div><dt className="text-xs text-muted">Reported</dt><dd className="font-medium">{dateTime(g.my_reports[g.my_reports.length - 1].at)}</dd></div>
                <div><dt className="text-xs text-muted">Place in repair queue</dt><dd className="font-medium num">{g.rank ? `${int(g.rank)}` : "Not queued"}</dd></div>
                <div><dt className="text-xs text-muted">Priority</dt><dd className="font-medium">{g.priority}</dd></div>
              </dl>
            </section>
            <section className="border border-rule rounded-lg bg-card">
              <h2 className="px-4 py-3 border-b border-rule text-[15px] font-semibold">What has happened</h2>
              <Timeline items={[
                ...g.my_reports.map((r) => ({ status: null, action: `You reported this (${r.id})`, actor: "You", actor_role: "citizen", note: r.note, photo_url: r.photo_url, at: r.at })),
                ...g.timeline,
              ].sort((a, b) => a.at.localeCompare(b.at))} />
            </section>
          </div>
          {g.after_photo_url && (
            <section className="border border-rule rounded-lg bg-card p-4">
              <h2 className="text-[15px] font-semibold mb-3">After the repair</h2>
              <img src={g.after_photo_url} alt="Photo of the finished repair" className="w-full max-h-80 object-cover rounded-md" />
            </section>
          )}
        </div>
      )}
    </CitizenPortalShell>
  );
}
