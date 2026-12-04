import { RISK_COLORS, RISK_LABELS } from "../lib/format";

/** Risk is never colour alone: swatch + 0-100 Priority index + band word. */
export function RiskBadge({ index, rc, size = "md" }: { index: number; rc: number; size?: "sm" | "md" | "lg" }) {
  const big = size === "lg";
  return (
    <span className={`inline-flex items-center gap-1.5 whitespace-nowrap ${big ? "text-md" : "text-sm"}`}
      aria-label={`Priority index ${Math.round(index)} of 100, ${RISK_LABELS[rc]}`}>
      <span
        aria-hidden
        className="inline-block rounded-[2px] border border-black/10"
        style={{ background: RISK_COLORS[rc], width: big ? 12 : 9, height: big ? 12 : 9 }}
      />
      {big ? (
        <span aria-hidden>
          <span className="num font-semibold text-2xl tracking-[-0.01em]">{Math.round(index)}</span>
          <span className="num text-muted"> / 100</span>
          <span className="text-ink-2"> · {RISK_LABELS[rc]}</span>
        </span>
      ) : (
        <span aria-hidden>
          <span className="num font-medium">{Math.round(index)}</span>{" "}
          <span className="text-muted">{RISK_LABELS[rc]}</span>
        </span>
      )}
    </span>
  );
}

export function RiskScale({ breaks }: { breaks: number[] }) {
  const edges = [0, ...breaks];
  return (
    <div className="flex items-end gap-0" aria-label="Risk bands on the 0 to 100 Priority index">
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
