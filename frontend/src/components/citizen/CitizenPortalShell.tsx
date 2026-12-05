/**
 * The signed-in citizen's frame: brand, language, the five places they can go, and a way to sign out.
 * Tabs sit under the header on wider screens and become a thumb-reach bar at the bottom on phones.
 */
import { useQuery } from "@tanstack/react-query";
import { AnimatePresence, LayoutGroup, motion, useReducedMotion } from "framer-motion";
import { CirclePlus, FileText, House, LogOut, MapPin, User } from "lucide-react";
import { NavLink, useLocation, useNavigate } from "react-router-dom";
import { ops } from "../../lib/api";
import { useAuthStore } from "../../lib/authStore";
import { useT, type Key } from "../../lib/i18n";
import { Mark } from "../Header";
import { LangSwitch } from "./LangSwitch";

const NAV: { to: string; label: Key; short: Key; icon: typeof House; end: boolean }[] = [
  { to: "/citizen", label: "nav.overview", short: "tab.home", icon: House, end: true },
  { to: "/citizen/report", label: "nav.report", short: "tab.report", icon: CirclePlus, end: false },
  { to: "/citizen/reports", label: "nav.reports", short: "tab.reports", icon: FileText, end: false },
  { to: "/citizen/map", label: "nav.nearby", short: "tab.nearby", icon: MapPin, end: false },
  { to: "/citizen/profile", label: "nav.profile", short: "tab.profile", icon: User, end: false },
];

export function useMyReports() {
  return useQuery({ queryKey: ["my-reports"], queryFn: ops.myReports, refetchInterval: 30_000 });
}

export function CitizenPortalShell({ children }: { children: React.ReactNode }) {
  const t = useT();
  const nav = useNavigate();
  const loc = useLocation();
  const reduce = useReducedMotion();
  const { user, logout } = useAuthStore();
  const mine = useMyReports();
  const updates = mine.data?.notifications.length ?? 0;
  const active = NAV.find((n) => (n.end ? loc.pathname === n.to : loc.pathname.startsWith(n.to)))?.to;
  const badge = (n: (typeof NAV)[number]) =>
    n.to === "/citizen/profile" && updates > 0 ? <span className="num text-2xs font-semibold px-1.5 rounded-full bg-accent text-white">{updates}</span> : null;

  return (
    <div className="min-h-screen bg-frame text-ink flex flex-col">
      <header className="sticky top-0 z-30 bg-card/95 backdrop-blur border-b border-rule">
        <div className="max-w-5xl mx-auto px-4 sm:px-6 h-14 flex items-center gap-3">
          <NavLink to="/citizen" className="flex items-center gap-2 font-bold tracking-[-0.01em]">
            <span className="w-7 h-7 rounded-md bg-paper-2 grid place-items-center"><Mark /></span>InfraPath
          </NavLink>
          <span className="text-[13px] text-muted hidden md:inline">{t("brand.tag")}</span>
          <span className="ml-auto flex items-center gap-2">
            <span className="text-[13px] font-medium hidden sm:inline mr-1">{user?.name}</span>
            <LangSwitch />
            <button type="button" onClick={async () => { await logout(); nav("/welcome"); }} aria-label={t("signOut")} title={t("signOut")}
              className="btn w-8 h-8 grid place-items-center rounded-md text-muted hover:text-ink hover:bg-paper">
              <LogOut size={16} />
            </button>
          </span>
        </div>
        <LayoutGroup id="cit-nav">
          <nav aria-label={t("nav.label")} className="hidden sm:flex max-w-5xl mx-auto px-4 gap-1">
            {NAV.map((n) => (
              <NavLink key={n.to} to={n.to} end={n.end}
                className={`relative shrink-0 px-3 h-10 inline-flex items-center gap-1.5 text-sm font-medium transition-colors ${active === n.to ? "text-ink" : "text-muted hover:text-ink"}`}>
                {t(n.label)}{badge(n)}
                {active === n.to && <motion.span layoutId="cit-nav-line" className="absolute left-2 right-2 bottom-0 h-0.5 rounded-full bg-accent" transition={{ type: "spring", stiffness: 500, damping: 40 }} />}
              </NavLink>
            ))}
          </nav>
        </LayoutGroup>
      </header>

      <main className="flex-1 w-full max-w-5xl mx-auto px-4 sm:px-6 pt-6 sm:pt-8 pb-24 sm:pb-8">
        <AnimatePresence mode="wait" initial={false}>
          <motion.div key={loc.pathname}
            initial={reduce ? { opacity: 0 } : { opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0 }}
            transition={{ duration: 0.2, ease: [0.25, 1, 0.5, 1] }}>
            {children}
          </motion.div>
        </AnimatePresence>
      </main>
      <footer className="hidden sm:block max-w-5xl mx-auto w-full px-6 pb-6 text-xs text-muted">{t("footer")}</footer>

      <LayoutGroup id="cit-tabbar">
        <nav aria-label={t("nav.label")} className="sm:hidden fixed bottom-0 inset-x-0 z-30 bg-card/95 backdrop-blur border-t border-rule pb-[env(safe-area-inset-bottom)]">
          <div className="grid grid-cols-5">
            {NAV.map((n) => {
              const on = active === n.to;
              const Icon = n.icon;
              return (
                <NavLink key={n.to} to={n.to} end={n.end} aria-label={t(n.label)}
                  className={`relative h-16 flex flex-col items-center justify-center gap-1 text-[11px] font-medium ${on ? "text-accent" : "text-muted"}`}>
                  {on && <motion.span layoutId="cit-tab-plate" className="absolute top-1.5 w-12 h-8 rounded-full bg-accent-soft" transition={{ type: "spring", stiffness: 500, damping: 40 }} />}
                  <span className="relative h-8 grid place-items-center">
                    <Icon size={n.to === "/citizen/report" ? 22 : 19} strokeWidth={on ? 2.2 : 1.8} aria-hidden />
                    {n.to === "/citizen/profile" && updates > 0 && <span className="absolute -top-0.5 -right-2 w-2 h-2 rounded-full bg-warn" />}
                  </span>
                  <span className="relative leading-none truncate max-w-full px-1">{t(n.short)}</span>
                </NavLink>
              );
            })}
          </div>
        </nav>
      </LayoutGroup>
    </div>
  );
}
