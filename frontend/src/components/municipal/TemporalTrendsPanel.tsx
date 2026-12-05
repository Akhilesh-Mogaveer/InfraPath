import { Calendar } from "lucide-react";
import { useState } from "react";
import { int } from "../../lib/format";
import type { ProfilingMonthPoint, ProfilingYearPoint } from "../../lib/municipalApi";

export interface TemporalTrendsPanelProps {
  years: ProfilingYearPoint[];
  months: ProfilingMonthPoint[];
  anomalyCount: number;
  includeAnomalies: boolean;
  onToggleAnomalies: (include: boolean) => void;
  dateFrom?: string;
  dateTo?: string;
}

export function TemporalTrendsPanel({
  years,
  months,
  anomalyCount,
  includeAnomalies,
  onToggleAnomalies,
  dateFrom,
  dateTo,
}: TemporalTrendsPanelProps) {
  const [hoveredIdx, setHoveredIdx] = useState<number | null>(null);

  if (years.length === 0 && months.length === 0) {
    return (
      <section aria-label="Temporal complaint trends" className="border border-rule rounded-md bg-card p-4">
        <div className="flex items-center gap-2">
          <Calendar size={15} className="text-muted shrink-0" />
          <h3 className="text-sm font-semibold">Monthly &amp; Yearly Complaint Trends</h3>
        </div>
        <p className="text-xs text-muted mt-2">
          No temporal buckets match the active date filter ({dateFrom || "start"} to {dateTo || "end"}).
        </p>
      </section>
    );
  }

  const maxYear = Math.max(1, ...years.map((y) => y.count));
  const maxMonth = Math.max(1, ...months.map((m) => m.count));
  const totalShown = months.reduce((acc, m) => acc + m.count, 0);
  const peakMonth = months.reduce<ProfilingMonthPoint | null>(
    (best, cur) => (!best || cur.count > best.count ? cur : best),
    null,
  );
  const activeMonth =
    hoveredIdx !== null && months[hoveredIdx]
      ? months[hoveredIdx]
      : months[months.length - 1] ?? null;

  return (
    <section aria-label="Temporal complaint trends" className="border border-rule rounded-md bg-card p-4 flex flex-col gap-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <div className="flex items-center gap-2">
            <Calendar size={15} className="text-accent shrink-0" />
            <h3 className="text-sm font-semibold">Monthly &amp; Yearly Complaint Trends</h3>
          </div>
          <p className="text-2xs text-ink-2 mt-0.5 num">
            Showing {months.length} months ({int(totalShown)} complaints)
            {peakMonth ? ` · Peak: ${peakMonth.month} (${int(peakMonth.count)})` : ""}
          </p>
        </div>

        {anomalyCount > 0 && (
          <label className="inline-flex items-center gap-1.5 text-2xs text-ink-2 cursor-pointer select-none">
            <input
              type="checkbox"
              checked={includeAnomalies}
              onChange={(e) => onToggleAnomalies(e.target.checked)}
              className="rounded-sm"
            />
            Include {int(anomalyCount)} out-of-range dates (1900 / 2048)
          </label>
        )}
      </div>

      <div className="grid grid-cols-[260px_minmax(0,1fr)] gap-4 items-start">
        <div className="border border-rule rounded-sm bg-paper p-3">
          <p className="text-2xs uppercase tracking-wider font-semibold text-muted mb-2">
            Yearly distribution
          </p>
          <ul className="flex flex-col gap-1.5">
            {years.map((y) => (
              <li key={y.year} className="text-xs">
                <div className="flex items-baseline justify-between gap-2">
                  <span className="font-medium num">{y.year}</span>
                  <span className="num text-ink-2">
                    {int(y.count)} <span className="text-2xs text-muted">({y.share_pct}%)</span>
                  </span>
                </div>
                <div className="h-1.5 bg-paper-2 rounded-full mt-0.5 overflow-hidden">
                  <div
                    className="h-full bg-accent rounded-full"
                    style={{ width: `${Math.max(3, Math.round((y.count / maxYear) * 100))}%` }}
                  />
                </div>
              </li>
            ))}
          </ul>
        </div>

        <div className="border border-rule rounded-sm bg-paper p-3 flex flex-col gap-2">
          <div className="flex items-baseline justify-between gap-2 text-xs">
            <span className="text-2xs uppercase tracking-wider font-semibold text-muted">
              Monthly trend bar series
            </span>
            {activeMonth && (
              <span className="num text-ink">
                <strong>{activeMonth.month}</strong>: {int(activeMonth.count)}
                {activeMonth.mom_delta !== null && (
                  <span className={activeMonth.mom_delta >= 0 ? "text-[#1F5135] ml-1.5" : "text-warn ml-1.5"}>
                    ({activeMonth.mom_delta >= 0 ? "+" : ""}{int(activeMonth.mom_delta)} MoM)
                  </span>
                )}
              </span>
            )}
          </div>

          <div className="h-36 flex items-end gap-[2px] pt-2 border-b border-rule" role="img" aria-label="Monthly complaint counts chart">
            {months.map((m, idx) => {
              const pct = Math.max(4, Math.round((m.count / maxMonth) * 100));
              const isSelected = hoveredIdx === idx;
              return (
                <button
                  key={m.month}
                  type="button"
                  onMouseEnter={() => setHoveredIdx(idx)}
                  onFocus={() => setHoveredIdx(idx)}
                  title={`${m.month}: ${int(m.count)}`}
                  aria-label={`${m.month}: ${m.count} complaints`}
                  className={`flex-1 min-w-[2px] rounded-t-xs transition-colors ${
                    isSelected ? "bg-ink" : "bg-accent/80 hover:bg-accent"
                  }`}
                  style={{ height: `${pct}%` }}
                />
              );
            })}
          </div>
          <div className="flex justify-between text-2xs text-muted num">
            <span>{months[0]?.month ?? ""}</span>
            <span>{months[Math.floor(months.length / 2)]?.month ?? ""}</span>
            <span>{months[months.length - 1]?.month ?? ""}</span>
          </div>
        </div>
      </div>
    </section>
  );
}
