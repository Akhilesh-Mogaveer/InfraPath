import { NavLink, useNavigate } from "react-router-dom";
import { type Role, roleLabel, useUI } from "../lib/store";

const NAV = [
  { to: "/", label: "Briefing", end: true },
  { to: "/planner", label: "Work package" },
  { to: "/equity", label: "Equity" },
  { to: "/intelligence", label: "Asset intelligence" },
  { to: "/policy", label: "Policy & ledger" },
];

export function Header() {
  const { role, setRole } = useUI();
  const nav = useNavigate();
  const pick = (r: Role) => {
    setRole(r);
    if (r === "citizen") nav("/report");
    else if (location.pathname.startsWith("/report") || location.pathname.startsWith("/track")) nav("/");
  };
  return (
    <header className="h-12 shrink-0 flex items-center gap-6 px-4 border-b border-rule bg-paper">
      <NavLink to="/" className="flex items-center gap-2 font-semibold tracking-[-0.01em] text-md">
        <Mark />
        InfraPath
      </NavLink>
      <span className="text-xs text-muted hidden xl:inline">Mangaluru maintenance queue</span>
      {role !== "citizen" && (
        <nav aria-label="Main" className="flex items-stretch h-full">
          {NAV.map((n) => (
            <NavLink
              key={n.to}
              to={n.to}
              end={n.end}
              className={({ isActive }) =>
                `px-3 flex items-center text-sm border-b-2 -mb-px ${
                  isActive ? "border-ink text-ink font-medium" : "border-transparent text-ink-2 hover:text-ink"
                }`
              }
            >
              {n.label}
            </NavLink>
          ))}
        </nav>
      )}
      <div className="ml-auto flex items-center gap-3">
        <span className="text-xs text-muted hidden md:inline" id="role-label">View as</span>
        <div role="radiogroup" aria-labelledby="role-label" className="flex border border-rule-2 rounded-md overflow-hidden text-xs">
          {(["citizen", "engineer", "commissioner"] as Role[]).map((r) => (
            <button
              key={r}
              role="radio"
              aria-checked={role === r}
              onClick={() => pick(r)}
              className={`px-2.5 py-1 border-l first:border-l-0 border-rule-2 ${
                role === r ? "bg-ink text-paper" : "bg-card text-ink-2 hover:bg-paper-2"
              }`}
            >
              {roleLabel[r]}
            </button>
          ))}
        </div>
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
