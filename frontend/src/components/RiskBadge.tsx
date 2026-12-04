import { RISK_COLORS, RISK_LABELS } from "../lib/format";

/** Risk is never colour alone: swatch + number + word. */
export function RiskBadge({ priority, rc, size = "md" }: { priority: number; rc: number; size?: "sm" | "md" | "lg" }) {
  const big = size === "lg";
  return (
    <span className={`inline-flex items-center gap-1.5 whitespace-nowrap ${big ? "text-md" : "text-sm"}`}>
      <span
        aria-hidden
        className="inline-block rounded-[2px] border border-black/10"
        style={{ background: RISK_COLORS[rc], width: big ? 12 : 9, height: big ? 12 : 9 }}
      />
      <span className={`num ${big ? "font-semibold text-lg" : "font-medium"}`}>{priority.toFixed(1)}</span>
      <span className="text-muted">{RISK_LABELS[rc]}</span>
    </span>
  );
}

export function RiskScale({ breaks }: { breaks: number[] }) {
  const edges = [0, ...breaks];
  return (
    <div className="flex items-end gap-0" aria-label="Risk scale by priority score">
      {RISK_COLORS.map((c, i) => (
        <div key={c} className="flex flex-col gap-0.5" style={{ width: 52 }}>
          <span className="h-2" style={{ background: c }} />
          <span className="text-2xs text-muted num">
            {RISK_LABELS[i]} {i < breaks.length ? `<${edges[i + 1]}` : `≥${breaks[breaks.length - 1]}`}
          </span>
        </div>
      ))}
    </div>
  );
}
