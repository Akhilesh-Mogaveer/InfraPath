import { RISK_COLORS, RISK_LABELS } from "../lib/format";

/** Risk is never colour alone: swatch + 0-100 Priority index + band word. */
export function RiskBadge({ index, rc, size = "md", label }: { index: number; rc: number; size?: "sm" | "md" | "lg"; label?: string }) {
  const name = label ?? RISK_LABELS[rc];
  const big = size === "lg";
  return (
    <span className={`inline-flex items-center gap-1.5 whitespace-nowrap ${big ? "text-md" : "text-sm"}`}
      aria-label={`Priority index ${Math.round(index)} of 100, ${name}`}>
      <span
        aria-hidden
        className="inline-block rounded-[2px] border border-black/10"
        style={{ background: RISK_COLORS[rc], width: big ? 12 : 9, height: big ? 12 : 9 }}
      />
      {big ? (
        <span aria-hidden>
          <span className="num font-semibold text-2xl tracking-[-0.01em]">{Math.round(index)}</span>
          <span className="num text-muted"> / 100</span>
          <span className="text-ink-2"> · {name}</span>
        </span>
      ) : (
        <span aria-hidden>
          <span className="num font-medium">{Math.round(index)}</span>{" "}
          <span className="text-muted">{name}</span>
        </span>
      )}
    </span>
  );
}
