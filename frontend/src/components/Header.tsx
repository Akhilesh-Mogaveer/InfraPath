import { motion, useReducedMotion } from "framer-motion";
import { NavLink, useNavigate } from "react-router-dom";
import { type Role, roleLabel, useUI } from "../lib/store";
import { DemoModeButton } from "./DemoTour";
import { GuideLink, NavMenus } from "./NavMenu";
import { LogOut } from "lucide-react";
import { useAuthStore } from "../lib/authStore";

/** Staff sidebar: brand, grouped pages, the guide, and whose view this is. */
export function Header() {
  const { role, setRole } = useUI();
  const nav = useNavigate();
  const pick = (r: Role) => {
    setRole(r);
    if (r === "citizen") nav("/report");
    else if (r === "commissioner") nav("/today");
    else if (location.pathname.startsWith("/report") || location.pathname.startsWith("/track")) nav("/");
  };
  const reduce = useReducedMotion();
  return (
    <aside className="w-[224px] shrink-0 h-full flex flex-col">
      <NavLink to="/" className="h-14 shrink-0 flex items-center gap-2.5 px-5">
        <Mark />
        <span className="text-[16px] font-bold tracking-[-0.02em]">InfraPath</span>
        <span className="ml-auto text-2xs text-muted">Mangaluru</span>
      </NavLink>
      <div className="flex-1 min-h-0 overflow-y-auto px-2.5 py-3">
        {role !== "citizen" && <NavMenus />}
      </div>
      <div className="px-2.5 pb-3 pt-3 flex flex-col gap-3 border-t border-rule-2/60">
        <DemoModeButton className="btn flex items-center gap-2.5 h-9 px-2.5 rounded-md text-sm font-semibold bg-[#142B43] text-white hover:bg-[#1B9188] disabled:opacity-60" label="Demo mode" />
        <GuideLink />
        <SignedIn />
        <div>
          <div className="px-2.5 mb-1.5 text-2xs font-medium text-muted" id="role-label">Viewing as</div>
          <div role="radiogroup" aria-labelledby="role-label" className="flex flex-col gap-px p-0.5 rounded-md bg-black/[0.045] text-[13px]">
            {(["citizen", "engineer", "commissioner"] as Role[]).map((r) => (
              <button
                key={r}
                role="radio"
                aria-checked={role === r}
                onClick={() => pick(r)}
                className={`relative h-7 px-2.5 rounded-[6px] flex items-center gap-2 text-left transition-colors duration-100 ${role === r ? "text-ink font-semibold" : "text-ink-2 hover:text-ink"}`}
              >
                {role === r && (
                  <motion.span layoutId="role-plate" aria-hidden className="absolute inset-0 rounded-[6px] bg-card shadow-[var(--shadow-raise)]"
                    transition={reduce ? { duration: 0 } : { type: "spring", stiffness: 520, damping: 40 }} />
                )}
                <span aria-hidden className={`relative w-1.5 h-1.5 rounded-full ${role === r ? "bg-accent" : "bg-rule-2"}`} />
                <span className="relative">{roleLabel[r]}</span>
              </button>
            ))}
          </div>
        </div>
      </div>
    </aside>
  );
}

/** The brand mark is the risk scale itself: three bars, sand to red. */
export function Mark() {
  return (
    <svg width="18" height="18" viewBox="0 0 18 18" aria-hidden>
      <rect x="1" y="12" width="16" height="3" rx="1" fill="#C9552E" />
      <rect x="1" y="7.5" width="11" height="3" rx="1" fill="#E09A4F" />
      <rect x="1" y="3" width="6" height="3" rx="1" fill="#E8C77E" />
    </svg>
  );
}

/** Who is signed in, with a way out. */
function SignedIn() {
  const { user, logout } = useAuthStore();
  const nav = useNavigate();
  if (!user) return null;
  return (
    <div className="px-2.5 flex items-center gap-2.5">
      <span aria-hidden className="w-7 h-7 shrink-0 rounded-full bg-accent-soft text-accent grid place-items-center text-xs font-bold">
        {user.name.split(" ").map((w) => w[0]).slice(0, 2).join("")}
      </span>
      <span className="min-w-0 flex-1">
        <span className="block text-[13px] font-semibold truncate">{user.name}</span>
        <span className="block text-2xs text-muted truncate">{user.department ?? user.email}</span>
      </span>
      <button type="button" onClick={() => { logout(); nav("/welcome"); }} aria-label="Sign out" title="Sign out"
        className="btn p-1.5 rounded-md text-muted hover:text-ink hover:bg-black/[0.05]"><LogOut size={15} /></button>
    </div>
  );
}
