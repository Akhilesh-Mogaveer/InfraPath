import { LogOut } from "lucide-react";
import { NavLink, useNavigate } from "react-router-dom";
import { useAuthStore } from "../lib/authStore";
import { type Role, roleLabel, useUI } from "../lib/store";

const NAV = [
  { to: "/emergency", label: "Emergency Response" },
  { to: "/decision", label: "Decision hub" },
  { to: "/inspection", label: "AI Inspection" },
  { to: "/grievances", label: "Grievances" },
  { to: "/briefing", label: "Briefing" },
  { to: "/planner", label: "Work package" },
  { to: "/equity", label: "Equity" },
  { to: "/policy", label: "Policy & ledger" },
  { to: "/grievances/analytics", label: "Analytics" },
];

export function Header() {
  const { role, setRole } = useUI();
  const { user, logout } = useAuthStore();
  const nav = useNavigate();
  const pick = (r: Role) => {
    setRole(r);
    if (r === "citizen") nav("/citizen");
    else if (location.pathname.startsWith("/report") || location.pathname.startsWith("/track") || location.pathname.startsWith("/citizen")) nav("/decision");
  };
  return (
    <header className="h-12 shrink-0 flex items-center gap-4 px-4 border-b border-rule bg-paper overflow-x-auto">
      <NavLink to="/" className="flex items-center gap-2 font-semibold tracking-[-0.01em] text-md shrink-0">
        <Mark />
        InfraPath
      </NavLink>
      {role !== "citizen" && (
        <nav aria-label="Main" className="flex items-stretch h-full shrink-0">
          {NAV.map((n) => (
            <NavLink
              key={n.to}
              to={n.to}
              className={({ isActive }) =>
                `px-2.5 flex items-center text-xs border-b-2 -mb-px whitespace-nowrap ${
                  isActive ? "border-ink text-ink font-medium" : "border-transparent text-ink-2 hover:text-ink"
                }`
              }
            >
              {n.label}
            </NavLink>
          ))}
        </nav>
      )}
      <div className="ml-auto flex items-center gap-2.5 shrink-0">
        {user && (
          <span className="text-2xs text-muted hidden xl:inline">
            {user.name} ({user.role})
          </span>
        )}
        <div role="radiogroup" aria-label="View as" className="flex border border-rule-2 rounded-md overflow-hidden text-xs">
          {(["citizen", "engineer", "commissioner"] as Role[]).map((r) => (
            <button
              key={r}
              role="radio"
              aria-checked={role === r}
              onClick={() => pick(r)}
              className={`px-2 py-1 border-l first:border-l-0 border-rule-2 ${
                role === r ? "bg-ink text-paper" : "bg-card text-ink-2 hover:bg-paper-2"
              }`}
            >
              {roleLabel[r]}
            </button>
          ))}
        </div>
        {user && (
          <button
            type="button"
            onClick={() => {
              logout();
              nav("/");
            }}
            title="Sign out"
            className="inline-flex items-center gap-1 px-2 py-1 rounded-sm border border-rule-2 bg-card text-xs hover:bg-paper-2"
          >
            <LogOut size={12} />
            <span className="hidden md:inline">Sign out</span>
          </button>
        )}
      </div>
    </header>
  );
}

export function Mark() {
  return (
    <svg width="18" height="18" viewBox="0 0 18 18" aria-hidden>
      <rect x="1" y="12" width="16" height="3" fill="#8C1D18" />
      <rect x="1" y="7.5" width="11" height="3" fill="#DE9A4A" />
      <rect x="1" y="3" width="6" height="3" fill="#E9C98B" />
    </svg>
  );
}
