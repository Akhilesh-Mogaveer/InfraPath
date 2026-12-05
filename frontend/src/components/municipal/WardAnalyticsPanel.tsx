import { ChevronDown, ChevronUp, Map } from "lucide-react";
import { useState } from "react";
import { int } from "../../lib/format";
import type { ProfilingWardReviewRow, ProfilingWardRow } from "../../lib/municipalApi";

export interface WardAnalyticsPanelProps {
  uniqueWardCount: number;
  collisionGroupCount: number;
  wards: ProfilingWardRow[];
  zones: { zone: string; count: number }[];
  canonicalReview: ProfilingWardReviewRow[];
  selectedWard: string;
  onSelectWard: (ward: string) => void;
}

export function WardAnalyticsPanel({
  uniqueWardCount,
  collisionGroupCount,
  wards,
  zones,
  canonicalReview,
  selectedWard,
  onSelectWard,
}: WardAnalyticsPanelProps) {
  const [showReview, setShowReview] = useState(false);

  if (wards.length === 0) {
    return (
      <section aria-label="Ward complaint analytics" className="border border-rule rounded-md bg-card p-4">
        <div className="flex items-center gap-2">
          <Map size={15} className="text-muted shrink-0" />
          <h3 className="text-sm font-semibold">Ward-wise Complaint Analytics</h3>
        </div>
        <p className="text-xs text-muted mt-2">
          No ward statistics match the current selection.
        </p>
      </section>
    );
  }

  const shownWards = wards.slice(0, 12);
  const maxWard = Math.max(1, ...shownWards.map((w) => w.count));

  return (
    <section aria-label="Ward complaint analytics" className="border border-rule rounded-md bg-card p-4 flex flex-col gap-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <div className="flex items-center gap-2">
            <Map size={15} className="text-accent shrink-0" />
            <h3 className="text-sm font-semibold">Ward-wise Complaint Analytics</h3>
          </div>
          <p className="text-2xs text-ink-2 mt-0.5 num">
            {int(uniqueWardCount)} unique raw Ward Name labels · {int(collisionGroupCount)} punctuation/casing variants flagged
          </p>
        </div>

        {canonicalReview.length > 0 && (
          <button
            type="button"
            onClick={() => setShowReview((v) => !v)}
            className="inline-flex items-center gap-1 px-2 py-1 text-xs border border-rule-2 rounded-sm bg-paper hover:bg-paper-2"
          >
            {showReview ? <ChevronUp size={13} /> : <ChevronDown size={13} />}
            Canonical Ward Review ({canonicalReview.length})
          </button>
        )}
      </div>

      <div className="grid grid-cols-[minmax(0,1fr)_250px] gap-4 items-start">
        <div className="border border-rule rounded-sm bg-paper p-3">
          <p className="text-2xs uppercase tracking-wider font-semibold text-muted mb-2">
            {selectedWard ? `Selected ward: ${selectedWard}` : "Top wards by complaint volume (click to filter)"}
          </p>
          <ul className="flex flex-col gap-1.5">
            {shownWards.map((w) => {
              const active = selectedWard.toLowerCase() === w.ward.toLowerCase();
              return (
                <li key={w.ward} className="text-xs">
                  <button
                    type="button"
                    onClick={() => onSelectWard(active ? "" : w.ward)}
                    className={`w-full text-left rounded-xs px-1 py-0.5 transition-colors ${
                      active ? "bg-accent/10 text-accent font-medium" : "hover:bg-paper-2"
                    }`}
                  >
                    <div className="flex items-baseline justify-between gap-2">
                      <span className="truncate">{w.ward}</span>
                      <span className="num text-ink-2 shrink-0">
                        {int(w.count)}
                        {w.share_pct !== undefined && <span className="text-2xs text-muted ml-1">({w.share_pct}%)</span>}
                      </span>
                    </div>
                    <div className="h-1.5 bg-paper-2 rounded-full mt-0.5 overflow-hidden">
                      <div
                        className={`h-full rounded-full ${active ? "bg-ink" : "bg-accent"}`}
                        style={{ width: `${Math.max(3, Math.round((w.count / maxWard) * 100))}%` }}
                      />
                    </div>
                  </button>
                </li>
              );
            })}
          </ul>
        </div>

        <div className="border border-rule rounded-sm bg-paper p-3">
          <p className="text-2xs uppercase tracking-wider font-semibold text-muted mb-2">
            BBMP Zones ({zones.length})
          </p>
          <ul className="flex flex-col gap-1 text-xs max-h-64 overflow-y-auto">
            {zones.slice(0, 12).map((z) => (
              <li key={z.zone} className="flex items-baseline justify-between gap-2 border-b border-rule/50 last:border-b-0 py-0.5">
                <span className="truncate text-ink">{z.zone}</span>
                <span className="num text-ink-2 shrink-0">{int(z.count)}</span>
              </li>
            ))}
          </ul>
        </div>
      </div>

      {showReview && canonicalReview.length > 0 && (
        <div className="border border-rule rounded-sm bg-paper overflow-x-auto">
          <table className="w-full text-left border-collapse text-xs">
            <thead>
              <tr className="bg-paper-2 border-b border-rule text-2xs uppercase tracking-wider text-muted">
                <th className="py-1.5 px-2.5">Variant A</th>
                <th className="py-1.5 px-2.5">Variant B</th>
                <th className="py-1.5 px-2.5">Action</th>
                <th className="py-1.5 px-2.5">Proposed Canonical</th>
                <th className="py-1.5 px-2.5">Reason</th>
              </tr>
            </thead>
            <tbody>
              {canonicalReview.map((row) => (
                <tr key={`${row.variant_a}-${row.variant_b}`} className="border-b border-rule/60 last:border-b-0">
                  <td className="py-1.5 px-2.5 num">{row.variant_a} ({int(row.count_a)})</td>
                  <td className="py-1.5 px-2.5 num">{row.variant_b} ({int(row.count_b)})</td>
                  <td className="py-1.5 px-2.5">
                    <span
                      className={`px-1.5 py-0.5 text-2xs rounded-sm border ${
                        row.action === "keep_separate"
                          ? "bg-[#F8E7E6] text-warn border-[#DFB4B1]"
                          : "bg-paper-2 text-ink-2 border-rule-2"
                      }`}
                    >
                      {row.action === "keep_separate" ? "DO NOT MERGE" : "Review merge"}
                    </span>
                  </td>
                  <td className="py-1.5 px-2.5 font-medium">{row.proposed_canonical}</td>
                  <td className="py-1.5 px-2.5 text-ink-2">{row.reason}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </section>
  );
}
