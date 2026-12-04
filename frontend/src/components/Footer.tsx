export function Footer() {
  return (
    <footer className="h-7 shrink-0 flex items-center gap-4 px-5 border-t border-rule text-2xs text-muted bg-card">
      <span>Demo data: synthetic condition records on OpenStreetMap geography. Zones are not official ward boundaries.</span>
      <span className="ml-auto hidden lg:inline">Press D for the demo panel</span>
    </footer>
  );
}
