import { Info } from "lucide-react";

/** A small info icon whose note shows on hover or keyboard focus. The note stays in the page for screen readers. */
export function InfoTip({ label, children, align = "left" }: { label: string; children: React.ReactNode; align?: "left" | "right" }) {
  return (
    <span className="group relative inline-flex shrink-0">
      <button type="button" aria-label={label} className="p-0.5 rounded-sm text-muted hover:text-ink">
        <Info size={14} aria-hidden />
      </button>
      <span role="tooltip"
        className={`hidden group-hover:block group-focus-within:block absolute z-40 top-6 ${align === "right" ? "right-0" : "left-0"} w-72 bg-ink text-paper text-xs font-normal p-2.5 rounded-md`}>
        {children}
      </span>
    </span>
  );
}
