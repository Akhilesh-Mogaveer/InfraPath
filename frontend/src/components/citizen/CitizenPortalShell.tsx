/** The signed-in citizen's frame: brand, the five places they can go, and a way to sign out. */
import { useQuery } from "@tanstack/react-query";
import { LayoutGroup, motion } from "framer-motion";
import { LogOut } from "lucide-react";
import { NavLink, useLocation, useNavigate } from "react-router-dom";
import { ops } from "../../lib/api";
import { useAuthStore } from "../../lib/authStore";
import { Mark } from "../Header";

const NAV = [
  { to: "/citizen", label: "Overview", end: true },
  { to: "/citizen/report", label: "Report a problem", end: false },
  { to: "/citizen/reports", label: "My reports", end: false },
  { to: "/citizen/map", label: "Nearby", end: false },
  { to: "/citizen/profile", label: "Profile", end: false },
];

export function useMyReports() {
  return useQuery({ queryKey: ["my-reports"], queryFn: ops.myReports, refetchInterval: 30_000 });
}

export function CitizenPortalShell({ children }: { children: React.ReactNode }) {
  const nav = useNavigate();
  const loc = useLocation();
  const { user, logout } = useAuthStore();
  const mine = useMyReports();
  const updates = mine.data?.notifications.length ?? 0;
  const active = NAV.find((n) => (n.end ? loc.pathname === n.to : loc.pathname.startsWith(n.to)))?.to;

  return (
    <div className="min-h-screen bg-frame text-ink flex flex-col">
      <header className="sticky top-0 z-30 bg-card border-b border-rule">
        <div className="max-w-5xl mx-auto px-4 sm:px-6 h-14 flex items-center gap-3">
          <NavLink to="/citizen" className="flex items-center gap-2 font-bold tracking-[-0.01em]">
            <span className="w-7 h-7 rounded-md bg-paper-2 grid place-items-center"><Mark /></span>InfraPath
          </NavLink>
          <span className="text-[13px] text-muted hidden sm:inline">Citizen portal, Mangaluru</span>
          <span className="ml-auto flex items-center gap-3">
            <span className="text-[13px] font-medium hidden sm:inline">{user?.name}</span>
            <button type="button" onClick={async () => { await logout(); nav("/welcome"); }} aria-label="Sign out" title="Sign out"
              className="btn w-8 h-8 grid place-items-center rounded-md text-muted hover:text-ink hover:bg-paper">
              <LogOut size={16} />
            </button>
          </span>
        </div>
        <LayoutGroup id="cit-nav">
          <nav aria-label="Citizen portal" className="max-w-5xl mx-auto px-2 sm:px-4 flex gap-1 overflow-x-auto">
            {NAV.map((n) => (
              <NavLink key={n.to} to={n.to} end={n.end}
                className={`relative shrink-0 px-3 h-10 inline-flex items-center gap-1.5 text-sm font-medium ${active === n.to ? "text-ink" : "text-muted hover:text-ink"}`}>
                {n.label}
                {n.to === "/citizen/profile" && updates > 0 && <span className="num text-2xs font-semibold px-1.5 rounded-full bg-accent text-white">{updates}</span>}
                {active === n.to && <motion.span layoutId="cit-nav-line" className="absolute left-2 right-2 bottom-0 h-0.5 rounded-full bg-accent" />}
              </NavLink>
            ))}
          </nav>
        </LayoutGroup>
      </header>
      <main className="flex-1 w-full max-w-5xl mx-auto px-4 sm:px-6 py-6 sm:py-8">{children}</main>
      <footer className="max-w-5xl mx-auto w-full px-4 sm:px-6 pb-6 text-xs text-muted">
        Demo data: OpenStreetMap geography with synthetic condition records. Your name is never shown on the public tracker.
      </footer>
    </div>
  );
}
