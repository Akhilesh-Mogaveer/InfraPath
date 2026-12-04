import { Link } from "react-router-dom";
import { Mark } from "./Header";
import { useUI } from "../lib/store";

export function CitizenShell({ children, wide = false }: { children: React.ReactNode; wide?: boolean }) {
  const w = wide ? "max-w-xl lg:max-w-5xl" : "max-w-xl";
  const setRole = useUI((s) => s.setRole);
  return (
    <div className="min-h-full bg-paper text-[16px] leading-6">
      <header className="sticky top-0 z-20 bg-paper/95 backdrop-blur-0 border-b border-rule">
        <div className={`${w} mx-auto h-12 px-4 flex items-center gap-2`}>
          <Link to="/report" className="flex items-center gap-2 font-semibold"><Mark />InfraPath</Link>
          <span className="text-sm text-muted">Mangaluru</span>
          <Link to="/" onClick={() => setRole("commissioner")} className="ml-auto text-sm text-accent underline underline-offset-2">Staff view</Link>
        </div>
      </header>
      <main className={`${w} mx-auto px-4 pb-16`}>{children}</main>
      <footer className={`${w} mx-auto px-4 pb-6 text-xs text-muted`}>
        Demo data: OSM geography + synthetic condition records. Your identity is never shown on the public tracker.
      </footer>
    </div>
  );
}
