/** The frame for the public citizen pages (quick report, case tracker), with the language picker. */
import { Link } from "react-router-dom";
import { useT } from "../lib/i18n";
import { useUI } from "../lib/store";
import { LangSwitch } from "./citizen/LangSwitch";
import { Mark } from "./Header";

export function CitizenShell({ children, wide = false }: { children: React.ReactNode; wide?: boolean }) {
  const t = useT();
  const w = wide ? "max-w-xl lg:max-w-5xl" : "max-w-xl";
  const setRole = useUI((s) => s.setRole);
  return (
    <div className="min-h-full bg-paper text-[16px] leading-6">
      <header className="sticky top-0 z-20 bg-paper/95 backdrop-blur border-b border-rule">
        <div className={`${w} mx-auto h-14 px-4 flex items-center gap-2`}>
          <Link to="/report" className="flex items-center gap-2 font-semibold"><Mark />InfraPath</Link>
          <span className="text-sm text-muted hidden sm:inline">{t("city")}</span>
          <span className="ml-auto flex items-center gap-3">
            <Link to="/status" className="text-sm font-medium hover:text-accent hidden sm:inline">{t("cs.title")}</Link>
            <LangSwitch />
            <Link to="/" onClick={() => setRole("commissioner")} className="text-sm text-accent underline underline-offset-2">{t("staffView")}</Link>
          </span>
        </div>
      </header>
      <main className={`${w} mx-auto px-4 pb-16`}>{children}</main>
      <footer className={`${w} mx-auto px-4 pb-6 text-xs text-muted`}>{t("footer")}</footer>
    </div>
  );
}
