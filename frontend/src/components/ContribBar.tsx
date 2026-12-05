import type { Contributions } from "../lib/api";
import { FACTORS, FACTOR_COLOR, FACTOR_LABEL } from "../lib/format";

/** Five-part stacked bar: each factor's share of log(priority). Equity is hatched like silent wards. */
export function ContribBar({ c, showPct = true, height = 6, className = "" }:
  { c: Contributions; showPct?: boolean; height?: number; className?: string }) {
  const label = FACTORS.map((f) => `${FACTOR_LABEL[f]} ${Math.round(c[f] * 100)}%`).join(", ");
  return (
    <div className={className} role="img" aria-label={`Score contributions: ${label}`}>
      {showPct && (
        <div className="flex text-2xs text-muted num mb-0.5 h-3.5" aria-hidden>
          {FACTORS.map((f) => (
            <span key={f} style={{ width: `${c[f] * 100}%` }} className="overflow-hidden whitespace-nowrap">
              {c[f] >= 0.1 ? `${Math.round(c[f] * 100)}` : ""}
            </span>
          ))}
        </div>
      )}
      <div className="flex w-full overflow-hidden rounded-[2px] bg-paper-2" style={{ height }} aria-hidden>
        {FACTORS.map((f) =>
          c[f] > 0.001 ? (
            <span
              key={f}
              title={`${FACTOR_LABEL[f]}: ${(c[f] * 100).toFixed(1)}%`}
              className={f === "equity" ? "hatch" : ""}
              style={{
                width: `${c[f] * 100}%`,
                background: f === "equity" ? undefined : FACTOR_COLOR[f],
                boxShadow: "inset -1px 0 0 var(--color-paper)",
              }}
            />
          ) : null,
        )}
      </div>
    </div>
  );
}

export function ContribLegend({ c, className = "", labels }: { c?: Contributions; className?: string; labels?: Partial<Record<string, string>> }) {
  return (
    <ul className={`flex flex-wrap gap-x-4 gap-y-1 text-xs text-ink-2 ${className}`}>
      {FACTORS.map((f) => (
        <li key={f} className="flex items-center gap-1.5">
          <span
            className={`inline-block size-2.5 rounded-[1px] ${f === "equity" ? "hatch border border-f-equity" : ""}`}
            style={{ background: f === "equity" ? undefined : FACTOR_COLOR[f] }}
          />
          {labels?.[f] ?? FACTOR_LABEL[f]}
          {c && <span className="num text-ink">{(c[f] * 100).toFixed(0)}%</span>}
        </li>
      ))}
    </ul>
  );
}
