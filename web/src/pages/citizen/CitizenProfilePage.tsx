import { Bell, CheckCheck, RotateCcw, User } from "lucide-react";
import { Link } from "react-router-dom";
import { CitizenPortalShell } from "../../components/citizen/CitizenPortalShell";
import { useAuthStore } from "../../lib/authStore";
import { ago } from "../../lib/format";
import { useCitizenStore } from "../../lib/citizenStore";

export function CitizenProfilePage() {
  const user = useAuthStore((s) => s.user);
  const { notifications, reports, markNotificationRead, markAllNotificationsRead, resetDemoData } =
    useCitizenStore();

  const unread = notifications.filter((n) => !n.read).length;

  return (
    <CitizenPortalShell>
      <div className="flex flex-col gap-6">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h1 className="text-2xl font-semibold text-[#10243A]">Profile &amp; Notifications</h1>
            <p className="text-sm text-[#64748B] mt-0.5">
              Your citizen account details and status updates on submitted reports.
            </p>
          </div>
          <button
            type="button"
            onClick={resetDemoData}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-sm border border-slate-300 bg-white text-xs font-medium text-[#1E293B] hover:bg-slate-50"
          >
            <RotateCcw size={13} /> Reset Demo Session Data
          </button>
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-[360px_1fr] gap-6 items-start">
          {/* Citizen Profile & Account Info */}
          <section className="bg-white border border-slate-200 rounded-sm p-5">
            <div className="flex items-center gap-3 pb-4 border-b border-slate-200">
              <div className="size-11 rounded-sm bg-[#10243A] text-white flex items-center justify-center">
                <User size={20} />
              </div>
              <div>
                <h2 className="text-base font-semibold text-[#10243A]">{user?.name ?? "Citizen User"}</h2>
                <p className="text-xs text-[#64748B] capitalize">{user?.role ?? "citizen"} account</p>
              </div>
            </div>

            <dl className="mt-4 flex flex-col gap-3 text-xs">
              <div className="flex justify-between gap-2">
                <dt className="text-[#64748B]">Account ID</dt>
                <dd className="font-medium text-[#10243A] tabular-nums">{user?.id ?? "USR-CIT-01"}</dd>
              </div>
              <div className="flex justify-between gap-2">
                <dt className="text-[#64748B]">Email</dt>
                <dd className="font-medium text-[#10243A]">{user?.email ?? "citizen@infrapath.demo"}</dd>
              </div>
              <div className="flex justify-between gap-2">
                <dt className="text-[#64748B]">Phone</dt>
                <dd className="font-medium text-[#10243A]">{user?.phone || "Not provided"}</dd>
              </div>
              <div className="flex justify-between gap-2">
                <dt className="text-[#64748B]">Reports in Session</dt>
                <dd className="font-medium text-[#1769AA] tabular-nums">{reports.length}</dd>
              </div>
            </dl>
          </section>

          {/* Notifications & Status Updates */}
          <section className="bg-white border border-slate-200 rounded-sm overflow-hidden">
            <div className="px-5 py-3.5 border-b border-slate-200 flex items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <Bell size={15} className="text-[#1769AA]" />
                <h2 className="text-sm font-semibold text-[#10243A]">
                  Notifications &amp; Report Status Updates ({unread} unread)
                </h2>
              </div>
              {unread > 0 && (
                <button
                  type="button"
                  onClick={markAllNotificationsRead}
                  className="inline-flex items-center gap-1 text-xs font-medium text-[#1769AA] hover:underline"
                >
                  <CheckCheck size={14} /> Mark all read
                </button>
              )}
            </div>

            {notifications.length === 0 ? (
              <div className="p-8 text-center text-sm text-[#64748B]">No notifications yet.</div>
            ) : (
              <ul className="divide-y divide-slate-100">
                {notifications.map((n) => (
                  <li
                    key={n.id}
                    className={`p-4 flex flex-wrap items-start justify-between gap-3 ${
                      n.read ? "bg-white" : "bg-sky-50/40"
                    }`}
                  >
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center gap-2">
                        {!n.read && <span className="size-2 rounded-full bg-[#168C83]" />}
                        <span className="text-sm font-medium text-[#10243A]">{n.title}</span>
                        <span className="text-[11px] text-[#64748B]">{ago(n.timestamp)}</span>
                      </div>
                      <p className="text-xs text-[#64748B] mt-1">{n.message}</p>
                    </div>
                    <div className="flex items-center gap-3 text-xs shrink-0">
                      {!n.read && (
                        <button
                          type="button"
                          onClick={() => markNotificationRead(n.id)}
                          className="text-[#64748B] hover:text-[#10243A] underline"
                        >
                          Mark read
                        </button>
                      )}
                      <Link
                        to={`/citizen/reports/${n.reportId}`}
                        className="font-medium text-[#1769AA] hover:underline"
                      >
                        View {n.reportId} →
                      </Link>
                    </div>
                  </li>
                ))}
              </ul>
            )}
          </section>
        </div>
      </div>
    </CitizenPortalShell>
  );
}
