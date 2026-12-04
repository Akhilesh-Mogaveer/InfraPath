import { useNavigate } from "react-router-dom";
import { Link } from "react-router-dom";
import { CitizenPortalShell, useMyReports } from "../../components/citizen/CitizenPortalShell";
import { Btn } from "../../components/Ops";
import { useAuthStore } from "../../lib/authStore";
import { ago } from "../../lib/format";

export function CitizenProfilePage() {
  const nav = useNavigate();
  const { user, logout } = useAuthStore();
  const q = useMyReports();
  if (!user) return null;
  return (
    <CitizenPortalShell>
      <div className="max-w-2xl flex flex-col gap-5">
        <h1 className="text-[26px] leading-8 font-bold tracking-[-0.02em]">Profile</h1>
        <section className="border border-rule rounded-lg bg-card p-5 flex items-center gap-4">
          <span aria-hidden className="w-12 h-12 rounded-full bg-accent-soft text-accent grid place-items-center font-bold">
            {user.name.split(" ").map((w) => w[0]).slice(0, 2).join("")}
          </span>
          <dl className="flex-1 grid grid-cols-1 sm:grid-cols-3 gap-3 text-sm">
            <div><dt className="text-xs text-muted">Name</dt><dd className="font-medium">{user.name}</dd></div>
            <div><dt className="text-xs text-muted">Email</dt><dd className="font-medium break-all">{user.email}</dd></div>
            <div><dt className="text-xs text-muted">Phone</dt><dd className="font-medium">{user.phone || "Not given"}</dd></div>
          </dl>
        </section>
        <section className="border border-rule rounded-lg bg-card">
          <h2 className="px-4 py-3 border-b border-rule text-[15px] font-semibold">Updates on your reports</h2>
          {!q.data?.notifications.length ? <p className="p-4 text-sm text-muted">No updates yet.</p> : (
            <ul className="divide-y divide-rule">
              {q.data.notifications.map((n, i) => (
                <li key={i}><Link to={`/citizen/reports/${n.case_id}`} className="block px-4 py-3 hover:bg-paper">
                  <span className="block text-sm">{n.text}</span><span className="block text-xs text-muted">{ago(n.at)}</span>
                </Link></li>
              ))}
            </ul>
          )}
        </section>
        <div><Btn kind="line" onClick={async () => { await logout(); nav("/welcome"); }}>Sign out</Btn></div>
      </div>
    </CitizenPortalShell>
  );
}
