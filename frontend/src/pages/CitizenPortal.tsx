/** The citizen's overview: what they have reported, what changed, and a quick way to report something new. */
import { Link } from "react-router-dom";
import { CitizenPortalShell, useMyReports } from "../components/citizen/CitizenPortalShell";
import { Pill } from "../components/Ops";
import { ErrorNote, Skel } from "../components/States";
import { useAuthStore } from "../lib/authStore";
import { ago, int } from "../lib/format";

export function CitizenPortalPage() {
  const user = useAuthStore((s) => s.user);
  const q = useMyReports();
  const d = q.data;

  return (
    <CitizenPortalShell>
      <div className="flex flex-col gap-6">
        <section className="flex flex-wrap items-end justify-between gap-4">
          <div>
            <h1 className="text-[26px] leading-8 font-bold tracking-[-0.02em]">Hello, {user?.name.split(" ")[0]}</h1>
            <p className="text-sm text-muted mt-1">Spotted a pothole, a blocked drain or a dark streetlight? Report it and follow it to the repair.</p>
          </div>
          <Link to="/citizen/report" className="btn inline-flex items-center h-10 px-4 rounded-md bg-accent text-white hover:bg-accent-2 text-sm font-semibold">Report a problem</Link>
        </section>

        {q.error ? <ErrorNote error={q.error} onRetry={() => q.refetch()} /> : (
          <section aria-label="Your reports" className="grid grid-cols-3 border-y border-rule bg-card rounded-lg">
            {[["Reported", d?.total], ["Being handled", d?.open], ["Fixed", d?.resolved]].map(([label, v]) => (
              <div key={label as string} className="px-4 sm:px-5 py-4 border-l border-rule first:border-l-0">
                <p className="text-xs text-muted">{label}</p>
                <p className="text-[24px] font-bold num">{v == null ? "…" : int(v as number)}</p>
              </div>
            ))}
          </section>
        )}

        <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
          <section className="border border-rule rounded-lg bg-card">
            <h2 className="px-4 py-3 border-b border-rule text-[15px] font-semibold">Latest updates</h2>
            {q.isLoading ? <div className="p-4"><Skel h={60} /></div> : !d?.notifications.length ? (
              <p className="p-4 text-sm text-muted">No updates yet. When the city reviews, assigns or fixes something you reported, it shows here.</p>
            ) : (
              <ul className="divide-y divide-rule">
                {d.notifications.slice(0, 6).map((n, i) => (
                  <li key={i}><Link to={`/citizen/reports/${n.case_id}`} className="block px-4 py-3 hover:bg-paper">
                    <span className="block text-sm">{n.text}</span>
                    <span className="block text-xs text-muted mt-0.5">{ago(n.at)}</span>
                  </Link></li>
                ))}
              </ul>
            )}
          </section>
          <section className="border border-rule rounded-lg bg-card">
            <h2 className="px-4 py-3 border-b border-rule text-[15px] font-semibold">Your reports</h2>
            {q.isLoading ? <div className="p-4"><Skel h={60} /></div> : !d?.items.length ? (
              <p className="p-4 text-sm text-muted">You have not reported anything yet. <Link to="/citizen/report" className="text-accent font-semibold hover:underline">Report a problem</Link></p>
            ) : (
              <ul className="divide-y divide-rule">
                {d.items.slice(0, 5).map((g) => (
                  <li key={g.id}><Link to={`/citizen/reports/${g.id}`} className="flex items-center gap-3 px-4 py-3 hover:bg-paper">
                    <span className="flex-1 min-w-0">
                      <span className="block text-sm font-medium truncate">{g.title}</span>
                      <span className="block text-xs text-muted">{g.id}, updated {ago(g.updated_at)}</span>
                    </span>
                    <Pill>{g.status}</Pill>
                  </Link></li>
                ))}
              </ul>
            )}
          </section>
        </div>
      </div>
    </CitizenPortalShell>
  );
}
