import { motion, useReducedMotion } from "framer-motion";
import { useQuery } from "@tanstack/react-query";
import { BadgeCheck, BookOpen, CalendarCheck, ClipboardList, Database, Gauge, Map, MessageSquareWarning, Microscope, ScanSearch, Scale, ScrollText, Siren } from "lucide-react";
import { NavLink } from "react-router-dom";
import { ops } from "../lib/api";

type Item = { to: string; label: string; icon: React.ComponentType<{ size?: number; strokeWidth?: number }>; end?: boolean; badge?: () => number | undefined };

/** How many proofs of work are waiting to be verified, for the nav badge. */
function useWaitingProofs() {
  return useQuery({ queryKey: ["ops-proofs", "pending"], queryFn: () => ops.proofs("pending"), refetchInterval: 60_000 }).data?.counts.pending;
}

/** Pages grouped by what you are doing, not by how the system is built. */
const GROUPS: { title: string; items: Item[] }[] = [
  { title: "Decide", items: [
    { to: "/today", label: "Today", icon: CalendarCheck },
    { to: "/", label: "Briefing", icon: Map, end: true },
    { to: "/decision", label: "Decision center", icon: Gauge },
  ] },
  { title: "Respond", items: [
    { to: "/grievances", label: "Grievances", icon: MessageSquareWarning },
    { to: "/emergency", label: "Emergency response", icon: Siren },
    { to: "/verification", label: "Work verification", icon: BadgeCheck, badge: useWaitingProofs },
    { to: "/inspection", label: "Inspection lab", icon: Microscope },
  ] },
  { title: "Plan", items: [
    { to: "/planner", label: "Work package", icon: ClipboardList },
  ] },
  { title: "Fairness", items: [
    { to: "/equity", label: "Equity", icon: Scale },
    { to: "/intelligence", label: "Asset intelligence", icon: ScanSearch },
  ] },
  { title: "Records", items: [
    { to: "/policy", label: "Policy & ledger", icon: ScrollText },
    { to: "/municipal", label: "Municipal data", icon: Database },
  ] },
];

/** One link; the white plate behind the active page slides from link to link. */
function Item({ n }: { n: Item }) {
  const reduce = useReducedMotion();
  return (
    <NavLink to={n.to} end={n.end}
      className={({ isActive }) => `relative flex items-center gap-2.5 h-8 px-2.5 rounded-md text-sm transition-colors duration-100 ${
        isActive ? "text-ink font-semibold" : "text-ink-2 hover:text-ink hover:bg-black/[0.035]"}`}>
      {({ isActive }) => (
        <>
          {isActive && (
            <motion.span layoutId="nav-plate" aria-hidden className="absolute inset-0 rounded-md bg-card shadow-[var(--shadow-raise)]"
              transition={reduce ? { duration: 0 } : { type: "spring", stiffness: 520, damping: 40 }} />
          )}
          <span className={`relative ${isActive ? "text-accent" : "text-muted"}`}><n.icon size={16} strokeWidth={1.75} /></span>
          <span className="relative">{n.label}</span>
          {n.badge && <Badge get={n.badge} />}
        </>
      )}
    </NavLink>
  );
}

function Badge({ get }: { get: () => number | undefined }) {
  const n = get();
  return n ? <span className="relative ml-auto num text-2xs font-semibold min-w-5 h-5 px-1.5 rounded-full bg-accent text-white grid place-items-center" aria-label={`${n} waiting`}>{n}</span> : null;
}

/** Main navigation for staff: grouped links, with the guide kept apart at the bottom. */
export function NavMenus() {
  return (
    <nav aria-label="Main" className="flex flex-col gap-5">
      {GROUPS.map((g) => (
        <div key={g.title}>
          <div className="px-2.5 mb-1 text-2xs font-medium text-muted">{g.title}</div>
          <div className="flex flex-col gap-px">
            {g.items.map((n) => <Item key={n.to} n={n} />)}
          </div>
        </div>
      ))}
    </nav>
  );
}

export function GuideLink() {
  return <Item n={{ to: "/guide", label: "Guide", icon: BookOpen }} />;
}
