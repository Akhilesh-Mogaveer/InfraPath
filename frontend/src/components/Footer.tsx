import { useLocation } from "react-router-dom";

export function Footer() {
  const briefing = useLocation().pathname === "/";
  return (
    <footer className="h-7 shrink-0 flex items-center gap-4 px-4 border-t border-rule text-2xs text-muted bg-paper">
      <span>Demo data: OSM geography + synthetic condition records</span>
      <span className="hidden md:inline">Zones are demo zones, not official ward boundaries</span>
      {briefing && <span className="ml-auto hidden lg:inline italic text-ink-2">Not who shouts loudest — what matters most, and provably so.</span>}
      <span className={`${briefing ? "" : "ml-auto "}hidden lg:inline`}>Press D for the demo panel</span>
    </footer>
  );
}
