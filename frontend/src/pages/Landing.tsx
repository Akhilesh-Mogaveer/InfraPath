/**
 * The public front door. It shows the product working rather than describing it: the live city map, the job
 * ranked first right now and why, and real totals from the server. Then one route in for each kind of visitor.
 */
import { useQuery } from "@tanstack/react-query";
import { motion, useReducedMotion } from "framer-motion";
import { Link } from "react-router-dom";
import { CityMap } from "../components/CityMap";
import { ContribBar } from "../components/ContribBar";
import { Mark } from "../components/Header";
import { api } from "../lib/api";
import { useAuthStore } from "../lib/authStore";
import { RISK_COLORS, RISK_LABELS, int } from "../lib/format";

const AUDIENCES = [
  {
    who: "Residents",
    title: "Report it once, see it through",
    body: "Pin a pothole, blocked drain or dark streetlight. Reports about the same thing are merged into one case, and you see each step the city takes, down to the photo of the repair.",
    to: "/login", cta: "Citizen sign-in",
  },
  {
    who: "Engineers",
    title: "A ranked queue with its reasons",
    body: "Every asset is scored on condition, consequence, citizen evidence, the rain forecast and fairness between wards. Open any score and watch it worked out from the real figures.",
    to: "/authority-login", cta: "Staff sign-in",
  },
  {
    who: "The commissioner",
    title: "Decisions you can defend",
    body: "Choose the best set of jobs for the budget and crews, record any override with its reason in a tamper-evident ledger, and hand the council a justification PDF.",
    to: "/authority-login", cta: "Staff sign-in",
  },
];

export function LandingPage() {
  const reduce = useReducedMotion();
  const user = useAuthStore((s) => s.user);
  const home = user ? (user.role === "citizen" ? "/citizen" : "/today") : null;
  const s = useQuery({ queryKey: ["summary"], queryFn: api.summary });
  const top = useQuery({ queryKey: ["queue", 1], queryFn: () => api.queue(1) });
  const lead = top.data?.items[0];

  return (
    <div className="min-h-screen bg-frame text-ink">
      <header className="max-w-7xl mx-auto px-6 h-16 flex items-center gap-4">
        <Link to="/welcome" className="flex items-center gap-2.5 font-bold tracking-[-0.01em]">
          <span className="w-8 h-8 rounded-md bg-card shadow-[var(--shadow-raise)] grid place-items-center"><Mark /></span>InfraPath
        </Link>
        <span className="text-[13px] text-muted hidden sm:inline">Mangaluru maintenance priorities</span>
        <nav className="ml-auto flex items-center gap-2">
          {home ? (
            <Link to={home} className="btn inline-flex items-center h-9 px-3.5 rounded-md bg-accent text-white hover:bg-accent-2 text-sm font-semibold">Go to your portal</Link>
          ) : (
            <>
              <Link to="/report" className="hidden sm:inline-flex items-center h-9 px-3 rounded-md text-sm font-medium text-ink-2 hover:bg-card">Quick report</Link>
              <Link to="/login" className="inline-flex items-center h-9 px-3 rounded-md text-sm font-medium text-ink-2 hover:bg-card">Citizen sign-in</Link>
              <Link to="/authority-login" className="btn inline-flex items-center h-9 px-3.5 rounded-md bg-accent text-white hover:bg-accent-2 text-sm font-semibold">Staff sign-in</Link>
            </>
          )}
        </nav>
      </header>

      <main>
        <section className="max-w-7xl mx-auto px-6 pt-8 pb-14 grid grid-cols-12 gap-8 items-center">
          <div className="col-span-12 lg:col-span-5">
            <h1 className="text-[44px] sm:text-[52px] leading-[1.05] font-bold tracking-[-0.035em]">
              Fix what matters first, and show why.
            </h1>
            <p className="text-[17px] leading-7 text-ink-2 mt-5 max-w-[46ch]">
              InfraPath ranks the city's roads, drains, streetlights and pipes by risk, merges citizen reports into evidence,
              and plans the repairs a budget can cover. Every number can be opened and checked.
            </p>
            <div className="flex flex-wrap gap-2 mt-7">
              <Link to={home ?? "/authority-login"} className="btn inline-flex items-center h-11 px-5 rounded-md bg-accent text-white hover:bg-accent-2 text-[15px] font-semibold">
                {home ? "Go to your portal" : "Open the staff portal"}
              </Link>
              <Link to="/report" className="btn inline-flex items-center h-11 px-5 rounded-md border border-rule-2 bg-card hover:bg-paper text-[15px] font-semibold">Report a problem</Link>
            </div>
            <dl className="mt-9 grid grid-cols-3 border-t border-rule-2 pt-4">
              {[
                ["Assets ranked", s.data && int(s.data.assets_total)],
                ["Open cases", s.data && int(s.data.open_cases)],
                ["Reports, 60 days", s.data && int(s.data.reports_60d)],
              ].map(([k, v]) => (
                <div key={k as string}><dt className="text-xs text-muted">{k}</dt><dd className="text-[22px] font-bold num">{v ?? "…"}</dd></div>
              ))}
            </dl>
          </div>

          <div className="col-span-12 lg:col-span-7 relative">
            <div className="rounded-xl overflow-hidden border border-rule bg-card shadow-[var(--shadow-sheet)]">
              <CityMap mode="briefing" className="relative h-[460px]" showSilentLabels={false} />
            </div>
            {lead && (
              <motion.div initial={reduce ? false : { opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.4, delay: reduce ? 0 : 0.5, ease: [0.25, 1, 0.5, 1] }}
                className="absolute left-4 right-4 sm:left-auto sm:right-4 bottom-4 sm:w-[360px] rounded-lg bg-card/95 backdrop-blur border border-rule shadow-[var(--shadow-raise)] p-4"
                role="region" aria-label="Ranked first right now">
                <p className="text-xs text-muted">Ranked first right now, of {int(top.data!.queue_size)}</p>
                <p className="text-[15px] font-semibold mt-1 leading-snug">{lead.name}</p>
                <p className="text-[13px] text-ink-2 mt-1 line-clamp-2">{lead.reason_short}</p>
                <div className="mt-3 flex items-center gap-3">
                  <span className="flex items-center gap-1.5 text-xs font-medium">
                    <span aria-hidden className="w-2.5 h-2.5 rounded-full" style={{ background: RISK_COLORS[lead.risk_class] }} />{RISK_LABELS[lead.risk_class]}
                  </span>
                  <span className="text-xs text-muted num">Priority index {lead.index}</span>
                </div>
                <ContribBar c={lead.contributions} showPct={false} className="mt-2" />
              </motion.div>
            )}
          </div>
        </section>

        <section aria-label="Who it is for" className="bg-card border-y border-rule">
          <div className="max-w-7xl mx-auto px-6 py-14 grid grid-cols-1 md:grid-cols-3 gap-10">
            {AUDIENCES.map((a) => (
              <article key={a.who} className="flex flex-col">
                <p className="text-[13px] font-semibold text-accent">{a.who}</p>
                <h2 className="text-[22px] leading-7 font-bold tracking-[-0.015em] mt-1.5">{a.title}</h2>
                <p className="text-[15px] leading-6 text-ink-2 mt-3 flex-1">{a.body}</p>
                <Link to={home ?? a.to} className="mt-5 text-sm font-semibold text-accent hover:underline w-fit">{home ? "Go to your portal" : a.cta}</Link>
              </article>
            ))}
          </div>
        </section>

        <section className="max-w-7xl mx-auto px-6 py-14 grid grid-cols-12 gap-8 items-start">
          <h2 className="col-span-12 lg:col-span-4 text-[28px] leading-[34px] font-bold tracking-[-0.02em]">When the forecast turns, the queue turns with it.</h2>
          <p className="col-span-12 lg:col-span-5 text-[15px] leading-6 text-ink-2">
            InfraPath reads the three-day rain forecast for each zone. When heavy rain is due, drains and low-lying roads that would flood are
            moved up the queue, and the worst become emergencies with a respond-by time and the nearest free crew.
            {s.data && <> Right now: {s.data.rain.active ? `${s.data.rain.max_mm} mm forecast for ${s.data.rain.max_day} (${s.data.rain.source}).` : `no heavy rain in the forecast (${s.data.rain.source}).`}</>}
          </p>
          <div className="col-span-12 lg:col-span-3 flex lg:justify-end">
            <Link to={home ?? "/authority-login"} className="btn inline-flex items-center h-10 px-4 rounded-md border border-rule-2 bg-card hover:bg-paper text-sm font-semibold">See today's priorities</Link>
          </div>
        </section>
      </main>

      <footer className="border-t border-rule-2">
        <div className="max-w-7xl mx-auto px-6 py-6 flex flex-wrap gap-x-6 gap-y-2 text-xs text-muted">
          <span>InfraPath, a demonstration for Mangaluru.</span>
          <span>Geography from OpenStreetMap; asset condition records are synthetic.</span>
          <Link to="/report" className="hover:text-ink">Quick report</Link>
          <Link to="/login" className="hover:text-ink">Citizen sign-in</Link>
          <Link to="/authority-login" className="hover:text-ink">Staff sign-in</Link>
        </div>
      </footer>
    </div>
  );
}
