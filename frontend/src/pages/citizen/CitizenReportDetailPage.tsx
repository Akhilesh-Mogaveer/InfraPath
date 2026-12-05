/** One of the citizen's reports: the steps it has been through, who is on it, and the repair photo when done. */
import { motion, useReducedMotion } from "framer-motion";
import { ArrowLeft } from "lucide-react";
import { Link, useParams } from "react-router-dom";
import { CitizenTimeline, Progress, StatusPill } from "../../components/citizen/bits";
import { CitizenPortalShell, useMyReports } from "../../components/citizen/CitizenPortalShell";
import { MiniMapPicker } from "../../components/MiniMapPicker";
import { ErrorNote, Skel } from "../../components/States";
import { caseTitle, dateL, tv, useT } from "../../lib/i18n";

export function CitizenReportDetailPage() {
  const t = useT();
  const reduce = useReducedMotion();
  const { id = "" } = useParams();
  const q = useMyReports();
  const g = q.data?.items.find((x) => x.id === id);

  return (
    <CitizenPortalShell>
      <Link to="/citizen/reports" className="inline-flex items-center gap-1.5 text-sm font-medium text-accent hover:underline">
        <ArrowLeft size={15} aria-hidden />{t("d.back")}
      </Link>
      {q.error ? <div className="mt-4"><ErrorNote error={q.error} /></div> : q.isLoading ? <div className="mt-4"><Skel h={160} /></div> : !g ? (
        <p className="mt-4 text-sm text-muted">{t("d.notYours", { id })}</p>
      ) : (
        <div className="mt-4 flex flex-col gap-5">
          <div>
            <p className="flex items-center gap-2"><StatusPill status={g.status} /><span className="text-xs text-muted num">{g.id}</span></p>
            <h1 className="text-[24px] leading-8 font-bold tracking-[-0.02em] mt-2">{caseTitle(t, g)}</h1>
            <p className="text-sm text-muted mt-1">{t("d.handled", { dept: tv(t, "dept", g.department), n: g.report_count })}</p>
          </div>

          <section className="rounded-lg border border-rule bg-card p-4 sm:p-5">
            {g.status === "Rejected" ? <p className="text-sm">{t("d.rejected")}</p> : <Progress status={g.status} />}
            {g.proof_state === "pending" && <p className="mt-3 text-sm rounded-md bg-accent-soft px-3 py-2">{t("cs.now.verifying")}</p>}
            <Link to={`/status/${g.id}`} className="mt-3 inline-block text-sm font-medium text-accent hover:underline">{t("cs.link")}</Link>
          </section>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
            <section className="border border-rule rounded-lg bg-card overflow-hidden">
              <MiniMapPicker lonlat={g.lonlat} interactive={false} className="h-48" />
              <dl className="p-4 grid grid-cols-2 gap-x-3 gap-y-4 text-sm">
                <div><dt className="text-xs text-muted">{t("d.officer")}</dt><dd className="font-medium mt-0.5">{g.officer ?? <span className="text-muted">{t("d.notNamed")}</span>}</dd></div>
                <div><dt className="text-xs text-muted">{t("d.reported")}</dt><dd className="font-medium mt-0.5">{dateL(t, g.my_reports[g.my_reports.length - 1].at, true)}</dd></div>
                <div><dt className="text-xs text-muted">{t("d.queue")}</dt><dd className="font-medium num mt-0.5">{g.rank ? new Intl.NumberFormat(t.locale).format(g.rank) : t("d.notQueued")}</dd></div>
                <div><dt className="text-xs text-muted">{t("d.priority")}</dt><dd className="font-medium mt-0.5">{tv(t, "pri", g.priority)}</dd></div>
              </dl>
            </section>
            <section className="border border-rule rounded-lg bg-card">
              <h2 className="px-4 py-3 border-b border-rule text-[15px] font-semibold">{t("d.happened")}</h2>
              <CitizenTimeline items={[
                ...g.my_reports.map((r) => ({ status: null, action: t("ev.youReported", { id: r.id }), actor: t("ev.you"), actor_role: "citizen", note: r.note, photo_url: r.photo_url, at: r.at, mine: true })),
                ...g.timeline,
              ].sort((a, b) => a.at.localeCompare(b.at))} />
            </section>
          </div>
          {g.after_photo_url && (
            <motion.section initial={reduce ? false : { opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.35, delay: reduce ? 0 : 0.3 }}
              className="border border-rule rounded-lg bg-card p-4">
              <h2 className="text-[15px] font-semibold mb-3">{t("d.after")}</h2>
              <img src={g.after_photo_url} alt={t("d.afterAlt")} className="w-full max-h-80 object-cover rounded-md" />
            </motion.section>
          )}
        </div>
      )}
    </CitizenPortalShell>
  );
}
