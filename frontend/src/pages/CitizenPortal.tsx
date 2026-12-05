/** The citizen's overview: a quick way to report something new, what they have reported, and what changed. */
import { motion, useReducedMotion } from "framer-motion";
import { ArrowRight, CirclePlus } from "lucide-react";
import { Link } from "react-router-dom";
import { CountUp, MiniProgress, StatusPill } from "../components/citizen/bits";
import { CitizenPortalShell, useMyReports } from "../components/citizen/CitizenPortalShell";
import { ErrorNote, Skel } from "../components/States";
import { useAuthStore } from "../lib/authStore";
import { agoL, caseTitle, trUpdate, useT } from "../lib/i18n";

const EASE = [0.25, 1, 0.5, 1] as const;

export function CitizenPortalPage() {
  const t = useT();
  const reduce = useReducedMotion();
  const user = useAuthStore((s) => s.user);
  const q = useMyReports();
  const d = q.data;
  const rise = (i: number) => ({
    initial: reduce ? false : { opacity: 0, y: 8 }, animate: { opacity: 1, y: 0 },
    transition: { duration: 0.35, delay: reduce ? 0 : i * 0.06, ease: EASE },
  });

  return (
    <CitizenPortalShell>
      <div className="flex flex-col gap-6">
        <motion.div {...rise(0)}>
          <h1 className="text-[26px] sm:text-[30px] leading-tight font-bold tracking-[-0.02em]">{t("ov.hello", { name: user?.name.split(" ")[0] ?? "" })}</h1>
          <p className="text-[15px] text-ink-2 mt-1.5 max-w-[60ch]">{t("ov.sub")}</p>
        </motion.div>

        <motion.section {...rise(1)} className="relative overflow-hidden rounded-xl bg-accent text-white p-5 sm:p-6">
          <svg aria-hidden viewBox="0 0 300 160" className="absolute -right-6 -bottom-6 w-72 opacity-[0.14]" fill="none" stroke="currentColor" strokeWidth="2">
            <path d="M10 140 C 70 120, 90 60, 160 70 S 260 30, 300 10" />
            <path d="M10 155 C 80 135, 110 80, 170 88 S 260 55, 300 35" />
            <circle cx="160" cy="70" r="9" /><circle cx="160" cy="70" r="20" />
          </svg>
          <div className="relative flex flex-wrap items-center gap-4 justify-between">
            <div className="max-w-[52ch]">
              <h2 className="text-[19px] font-bold">{t("ov.ctaTitle")}</h2>
              <p className="text-sm text-white/85 mt-1 leading-6">{t("ov.ctaSub")}</p>
            </div>
            <Link to="/citizen/report" className="btn inline-flex items-center gap-2 h-11 px-5 rounded-md bg-white text-accent-2 hover:bg-accent-soft text-[15px] font-semibold">
              <CirclePlus size={18} aria-hidden />{t("nav.report")}
            </Link>
          </div>
        </motion.section>

        {q.error ? <ErrorNote error={q.error} onRetry={() => q.refetch()} /> : (
          <motion.section {...rise(2)} aria-label={t("ov.yours")} className="grid grid-cols-3 rounded-lg border border-rule bg-card">
            {([["ov.reported", d?.total, "bg-ink-2"], ["ov.handled", d?.open, "bg-accent"], ["ov.fixed", d?.resolved, "bg-ok"]] as const).map(([label, v, dot]) => (
              <div key={label} className="px-4 sm:px-5 py-4 border-l border-rule first:border-l-0">
                <p className="text-xs text-muted flex items-center gap-1.5"><span aria-hidden className={`w-1.5 h-1.5 rounded-full ${dot}`} />{t(label)}</p>
                <p className="text-[26px] leading-9 font-bold">{v == null ? <span className="text-muted">…</span> : <CountUp value={v} />}</p>
              </div>
            ))}
          </motion.section>
        )}

        <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
          <motion.section {...rise(3)} className="border border-rule rounded-lg bg-card">
            <div className="px-4 py-3 border-b border-rule flex items-center justify-between">
              <h2 className="text-[15px] font-semibold">{t("ov.yours")}</h2>
              {!!d?.items.length && <Link to="/citizen/reports" className="text-[13px] font-semibold text-accent hover:underline">{t("ov.seeAll")}</Link>}
            </div>
            {q.isLoading ? <div className="p-4"><Skel h={60} /></div> : !d?.items.length ? (
              <div className="p-5 text-sm text-muted">{t("ov.yoursEmpty")}</div>
            ) : (
              <ul className="divide-y divide-rule">
                {d.items.slice(0, 5).map((g) => (
                  <li key={g.id}><Link to={`/citizen/reports/${g.id}`} className="group flex items-center gap-3 px-4 py-3 hover:bg-paper transition-colors">
                    <span className="flex-1 min-w-0">
                      <span className="flex items-center gap-2"><StatusPill status={g.status} /><span className="text-xs text-muted num">{g.id}</span></span>
                      <span className="block text-sm font-medium truncate mt-1">{caseTitle(t, g)}</span>
                      <MiniProgress status={g.status} className="mt-2 max-w-[180px]" />
                    </span>
                    <ArrowRight size={16} aria-hidden className="text-muted shrink-0 transition-transform group-hover:translate-x-0.5" />
                  </Link></li>
                ))}
              </ul>
            )}
          </motion.section>

          <motion.section {...rise(4)} className="border border-rule rounded-lg bg-card">
            <h2 className="px-4 py-3 border-b border-rule text-[15px] font-semibold">{t("ov.updates")}</h2>
            {q.isLoading ? <div className="p-4"><Skel h={60} /></div> : !d?.notifications.length ? (
              <p className="p-5 text-sm text-muted">{t("ov.updatesEmpty")}</p>
            ) : (
              <ul className="divide-y divide-rule">
                {d.notifications.slice(0, 6).map((n, i) => (
                  <li key={i}><Link to={`/citizen/reports/${n.case_id}`} className="flex gap-3 px-4 py-3 hover:bg-paper transition-colors">
                    <span aria-hidden className="mt-1.5 w-2 h-2 rounded-full bg-accent shrink-0" />
                    <span className="min-w-0">
                      <span className="block text-sm">{trUpdate(t, n.text)}</span>
                      <span className="block text-xs text-muted mt-0.5">{agoL(t, n.at)}</span>
                    </span>
                  </Link></li>
                ))}
              </ul>
            )}
          </motion.section>
        </div>
      </div>
    </CitizenPortalShell>
  );
}
