import {
  Bell,
  FileText,
  Info,
  LayoutDashboard,
  LogOut,
  MapPin,
  Menu,
  PlusCircle,
  User,
  X,
} from "lucide-react";
import { useState } from "react";
import { Link, NavLink, useNavigate } from "react-router-dom";
import { useAuthStore } from "../../lib/authStore";
import { useCitizenStore } from "../../lib/citizenStore";

const CITIZEN_NAV = [
  { to: "/citizen", label: "Dashboard", icon: LayoutDashboard, end: true },
  { to: "/citizen/report", label: "Report Damage", icon: PlusCircle, end: false },
  { to: "/citizen/reports", label: "My Reports", icon: FileText, end: false },
  { to: "/citizen/map", label: "Nearby Issues", icon: MapPin, end: false },
  { to: "/citizen/profile", label: "Profile & Alerts", icon: User, end: false },
];

export function CitizenPortalShell({ children }: { children: React.ReactNode }) {
  const nav = useNavigate();
  const { user, logout } = useAuthStore();
  const unreadCount = useCitizenStore((s) => s.notifications.filter((n) => !n.read).length);
  const [mobileOpen, setMobileOpen] = useState(false);

  return (
    <div
      className="min-h-screen bg-[#F5F7FA] text-[#1E293B] flex flex-col"
      style={{ fontFamily: "'Inter', system-ui, sans-serif" }}
    >
      {/* Top Navbar */}
      <header className="sticky top-0 z-30 bg-white border-b border-slate-200">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 h-16 flex items-center justify-between gap-4">
          <Link to="/citizen" className="flex items-center gap-2.5 shrink-0">
            <span className="inline-flex items-center w-[170px] h-[48px] overflow-hidden">
              <img
                src="/images/infrapath-logo.jpg"
                alt="INFRAPath"
                className="w-full h-full object-contain scale-[1.6] origin-center"
              />
            </span>
            <span className="text-[11px] font-medium px-2 py-0.5 rounded-sm bg-[#F5F7FA] border border-slate-200 text-[#1769AA]">
              Citizen Portal
            </span>
          </Link>

          <nav aria-label="Citizen Portal Navigation" className="hidden lg:flex items-center gap-1 h-full">
            {CITIZEN_NAV.map((item) => {
              const Icon = item.icon;
              return (
                <NavLink
                  key={item.to}
                  to={item.to}
                  end={item.end}
                  className={({ isActive }) =>
                    `inline-flex items-center gap-1.5 px-3 h-full text-sm font-medium border-b-2 -mb-px transition-colors ${
                      isActive
                        ? "border-[#1769AA] text-[#10243A]"
                        : "border-transparent text-[#64748B] hover:text-[#10243A]"
                    }`
                  }
                >
                  <Icon size={15} />
                  <span>{item.label}</span>
                  {item.to === "/citizen/profile" && unreadCount > 0 && (
                    <span className="ml-0.5 px-1.5 py-px rounded-full bg-[#168C83] text-white text-[10px] font-semibold tabular-nums">
                      {unreadCount}
                    </span>
                  )}
                </NavLink>
              );
            })}
          </nav>

          <div className="hidden lg:flex items-center gap-3">
            <Link
              to="/citizen/profile"
              aria-label="Notifications"
              className="relative p-2 rounded-sm text-[#64748B] hover:text-[#10243A] hover:bg-slate-100"
            >
              <Bell size={17} />
              {unreadCount > 0 && (
                <span className="absolute top-1.5 right-1.5 size-2 rounded-full bg-[#168C83]" />
              )}
            </Link>
            <div className="text-xs text-[#64748B]">
              <strong className="text-[#10243A] font-medium">{user?.name ?? "Citizen"}</strong>
            </div>
            <button
              type="button"
              onClick={() => {
                logout();
                nav("/");
              }}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-sm border border-slate-300 bg-white text-xs font-medium text-[#1E293B] hover:bg-slate-50"
            >
              <LogOut size={13} /> Sign out
            </button>
          </div>

          <button
            type="button"
            onClick={() => setMobileOpen((v) => !v)}
            aria-label={mobileOpen ? "Close menu" : "Open menu"}
            className="lg:hidden p-2 rounded-sm text-[#10243A] hover:bg-slate-100"
          >
            {mobileOpen ? <X size={20} /> : <Menu size={20} />}
          </button>
        </div>

        {/* Mobile Drawer */}
        {mobileOpen && (
          <div className="lg:hidden bg-white border-t border-slate-200 px-4 py-3 flex flex-col gap-1">
            {CITIZEN_NAV.map((item) => {
              const Icon = item.icon;
              return (
                <NavLink
                  key={item.to}
                  to={item.to}
                  end={item.end}
                  onClick={() => setMobileOpen(false)}
                  className={({ isActive }) =>
                    `flex items-center justify-between px-3 py-2 rounded-sm text-sm font-medium ${
                      isActive ? "bg-[#F5F7FA] text-[#1769AA]" : "text-[#1E293B]"
                    }`
                  }
                >
                  <span className="inline-flex items-center gap-2">
                    <Icon size={15} />
                    {item.label}
                  </span>
                  {item.to === "/citizen/profile" && unreadCount > 0 && (
                    <span className="px-1.5 py-px rounded-full bg-[#168C83] text-white text-[10px] font-semibold">
                      {unreadCount}
                    </span>
                  )}
                </NavLink>
              );
            })}
            <button
              type="button"
              onClick={() => {
                logout();
                nav("/");
              }}
              className="mt-2 flex items-center gap-2 px-3 py-2 rounded-sm border border-slate-200 text-xs font-medium text-[#1E293B]"
            >
              <LogOut size={14} /> Sign out ({user?.name ?? "Citizen"})
            </button>
          </div>
        )}
      </header>

      {/* Honest Demo Persistence Notice */}
      <div className="bg-[#10243A] text-slate-200 text-xs px-4 py-2">
        <div className="max-w-7xl mx-auto flex items-center gap-2">
          <Info size={14} className="text-[#5EEAD4] shrink-0" />
          <span>
            <strong>Demonstration Mode:</strong> Sample civic data is loaded. New reports are stored in your browser session (`localStorage`) because no live backend API is connected.
          </span>
        </div>
      </div>

      <main className="flex-1 max-w-7xl w-full mx-auto px-4 sm:px-6 py-6">{children}</main>
    </div>
  );
}
