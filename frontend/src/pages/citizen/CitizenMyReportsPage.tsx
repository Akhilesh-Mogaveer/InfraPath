/** Everything the citizen has reported, filterable, each with how far it has got. */
import { AnimatePresence, LayoutGroup, motion, useReducedMotion } from "framer-motion";
import { ArrowRight, ImageOff } from "lucide-react";
import { useState } from "react";
import { Link } from "react-router-dom";
import { MiniProgress, StatusPill } from "../../components/citizen/bits";
import { CitizenPortalShell, useMyReports } from "../../components/citizen/CitizenPortalShell";
import { ErrorNote, Skel } from "../../components/States";
import { agoL, caseTitle, tv, useT, type Key } from "../../lib/i18n";

const FILTERS: { id: "all" | "open" | "fixed"; label: Key }[] = [
  { id: "all", label: "mr.all" }, { id: "open", label: "mr.open" }, { id: "fixed", label: "mr.fixed" },
];

export function CitizenMyReportsPage() {
  const t = useT();
  const reduce = useReducedMotion();
  const q = useMyReports();
  const [show, setShow] = useState<"all" | "open" | "fixed">("all");
  const all = q.data?.items ?? [];
  const count = (f: typeof show) => all.filter((g) => f === "all" || (f === "fixed" ? g.status === "Resolved" : g.status !== "Resolved" && g.status !== "Rejected")).length;
  const items = all.filter((g) =>
    show === "all" ? true : show === "fixed" ? g.status === "Resolved" : g.status !== "Resolved" && g.status !== "Rejected");

  return (
    <CitizenPortalShell>
      <div className="flex flex-col gap-5">
        <div className="flex flex-wrap items-end justify-between gap-3">
          <div>
            <h1 className="text-[26px] leading-8 font-bold tracking-[-0.02em]">{t("mr.title")}</h1>
            <p className="text-sm text-muted mt-1">{t("mr.sub")}</p>
          </div>
          <LayoutGroup id="mr-filter">
            <div role="radiogroup" aria-label={t("mr.show")} className="flex gap-1 p-1 rounded-lg bg-paper-2">
              {FILTERS.map((f) => (
                <button key={f.id} type="button" role="radio" aria-checked={show === f.id} onClick={() => setShow(f.id)}
                  className={`relative h-8 px-3 rounded-md text-[13px] font-medium inline-flex items-center gap-1.5 ${show === f.id ? "text-ink" : "text-muted hover:text-ink"}`}>
                  {show === f.id && <motion.span layoutId="mr-plate" className="absolute inset-0 rounded-md bg-card shadow-[var(--shadow-raise)]" transition={{ type: "spring", stiffness: 500, damping: 40 }} />}
                  <span className="relative">{t(f.label)}</span>
                  {q.data && <span className="relative num text-2xs text-muted">{count(f.id)}</span>}
                </button>
              ))}
            </div>
          </LayoutGroup>
        </div>
        {q.error ? <ErrorNote error={q.error} onRetry={() => q.refetch()} /> : q.isLoading ? <Skel h={120} /> : !items.length ? (
          <p className="border border-dashed border-rule-2 rounded-lg p-6 text-sm text-muted">
            {t("mr.empty")} <Link to="/citizen/report" className="text-accent font-semibold hover:underline">{t("nav.report")}</Link>
          </p>
        ) : (
          <motion.ul layout={!reduce} className="flex flex-col gap-3">
            <AnimatePresence initial={false} mode="popLayout">
              {items.map((g, i) => (
                <motion.li key={g.id} layout={!reduce} initial={reduce ? false : { opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }}
                  exit={{ opacity: 0, scale: 0.98 }} transition={{ duration: 0.25, delay: reduce ? 0 : Math.min(i, 6) * 0.04 }}>
                  <Link to={`/citizen/reports/${g.id}`}
                    className="group flex gap-4 border border-rule rounded-lg bg-card p-3.5 sm:p-4 hover:border-rule-2 hover:shadow-[var(--shadow-raise)] transition-[box-shadow,border-color]">
                    {g.my_reports[0]?.photo_url
                      ? <img src={g.my_reports[0].photo_url} alt="" className="w-20 h-20 sm:w-24 sm:h-20 object-cover rounded-md border border-rule shrink-0" />
                      : <span aria-hidden className="w-20 h-20 sm:w-24 sm:h-20 rounded-md bg-paper-2 shrink-0 grid place-items-center text-muted"><ImageOff size={18} /></span>}
                    <span className="flex-1 min-w-0">
                      <span className="flex flex-wrap items-center gap-2"><StatusPill status={g.status} /><span className="text-xs text-muted num">{g.id}</span></span>
                      <span className="block text-[15px] font-semibold mt-1 leading-snug">{caseTitle(t, g)}</span>
                      <span className="block text-xs text-muted mt-0.5">{t("mr.meta", { dept: tv(t, "dept", g.department), n: g.report_count, ago: agoL(t, g.updated_at) })}</span>
                      <MiniProgress status={g.status} className="mt-2.5 max-w-[240px]" />
                    </span>
                    <ArrowRight size={16} aria-hidden className="self-center text-muted shrink-0 transition-transform group-hover:translate-x-0.5" />
                  </Link>
                </motion.li>
              ))}
            </AnimatePresence>
          </motion.ul>
        )}
      </div>
    </CitizenPortalShell>
  );
}
