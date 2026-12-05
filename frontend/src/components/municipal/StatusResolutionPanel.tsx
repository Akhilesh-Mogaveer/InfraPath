import { CheckSquare } from "lucide-react";
import { int } from "../../lib/format";
import type { ProfilingStatusRow } from "../../lib/municipalApi";

const BUCKET_STYLES: Record<string, string> = {
  Closed: "bg-[#1F5135]",
  Resolved: "bg-[#3B8260]",
  Registered: "bg-accent",
  "In Progress": "bg-[#C7831C]",
  ReOpen: "bg-[#B85042]",
  "Long Term Solution": "bg-[#7A6A53]",
  "Non Relevant": "bg-[#9B958C]",
  Rejected: "bg-[#6E675F]",
};

export interface StatusResolutionPanelProps {
  statuses: ProfilingStatusRow[];
  groupedSummary: Record<string, number>;
  modes: { mode: string; count: number }[];
  missingStatusCount: number;
  resolutionNote?: string;
  selectedStatus: string;
  onSelectStatus: (status: string) => void;
}

export function StatusResolutionPanel({
  statuses,
  groupedSummary,
  modes,
  missingStatusCount,
  resolutionNote,
  selectedStatus,
  onSelectStatus,
}: StatusResolutionPanelProps) {
  if (statuses.length === 0) {
    return (
      <section aria-label="Status and resolution analytics" className="border border-rule rounded-md bg-card p-4">
        <div className="flex items-center gap-2">
          <CheckSquare size={15} className="text-muted shrink-0" />
          <h3 className="text-sm font-semibold">Complaint Status &amp; Resolution Analytics</h3>
        </div>
        <p className="text-xs text-muted mt-2">No status rows match the current filter.</p>
      </section>
    );
  }

  const maxCount = Math.max(1, ...statuses.map((s) => s.count));

  return (
    <section aria-label="Status and resolution analytics" className="border border-rule rounded-md bg-card p-4 flex flex-col gap-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <div className="flex items-center gap-2">
            <CheckSquare size={15} className="text-accent shrink-0" />
            <h3 className="text-sm font-semibold">Complaint Status &amp; Resolution Analytics</h3>
          </div>
          <p className="text-2xs text-ink-2 mt-0.5 num">
            Closed: {int(groupedSummary.closed ?? 0)} · Open / Pending: {int(groupedSummary.open_or_pending ?? 0)} · Resolved: {int(groupedSummary.resolved ?? 0)} · Non-Relevant / Rejected: {int(groupedSummary.rejected_or_non_relevant ?? 0)} · Missing: {int(missingStatusCount)}
          </p>
        </div>
      </div>

      <div className="h-2.5 w-full rounded-full overflow-hidden flex bg-paper-2" aria-label="Status share composition bar">
        {statuses.map((s) => (
          <div
            key={s.status}
            title={`${s.status}: ${int(s.count)} (${s.share_pct}%)`}
            className={BUCKET_STYLES[s.status] ?? "bg-muted"}
            style={{ width: `${Math.max(0.5, s.share_pct)}%` }}
          />
        ))}
      </div>

      <div className="grid grid-cols-[minmax(0,1fr)_250px] gap-4 items-start">
        <div className="border border-rule rounded-sm bg-paper p-3">
          <p className="text-2xs uppercase tracking-wider font-semibold text-muted mb-2">
            Observed complaint statuses (click to filter)
          </p>
          <ul className="flex flex-col gap-1.5">
            {statuses.map((s) => {
              const clickable = s.status !== "[EMPTY]";
              const active = selectedStatus.toLowerCase() === s.status.toLowerCase();
              return (
                <li key={s.status} className="text-xs">
                  <button
                    type="button"
                    disabled={!clickable}
                    onClick={() => clickable && onSelectCategorySafe(selectedStatus, s.status, onSelectStatus)}
                    className={`w-full text-left rounded-xs px-1 py-0.5 transition-colors disabled:opacity-60 ${
                      active ? "bg-accent/10 text-accent font-medium" : "hover:bg-paper-2"
                    }`}
                  >
                    <div className="flex items-baseline justify-between gap-2">
                      <span className="inline-flex items-center gap-1.5">
                        <span className={`inline-block w-2 h-2 rounded-full ${BUCKET_STYLES[s.status] ?? "bg-muted"}`} />
                        {s.status}
                      </span>
                      <span className="num text-ink-2 shrink-0">
                        {int(s.count)} <span className="text-2xs text-muted">({s.share_pct}%)</span>
                      </span>
                    </div>
                    <div className="h-1.5 bg-paper-2 rounded-full mt-0.5 overflow-hidden">
                      <div
                        className={`h-full rounded-full ${BUCKET_STYLES[s.status] ?? "bg-muted"}`}
                        style={{ width: `${Math.max(2, Math.round((s.count / maxCount) * 100))}%` }}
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
            Intake channels
          </p>
          {modes.length === 0 ? (
            <p className="text-xs text-muted">No intake-channel counts loaded.</p>
          ) : (
            <ul className="flex flex-col gap-1 text-xs">
              {modes.slice(0, 10).map((m) => (
                <li key={m.mode} className="flex items-baseline justify-between gap-2 border-b border-rule/50 last:border-b-0 py-0.5">
                  <span className="truncate text-ink">{m.mode}</span>
                  <span className="num text-ink-2 shrink-0">{int(m.count)}</span>
                </li>
              ))}
            </ul>
          )}
        </div>
      </div>

      {resolutionNote && (
        <p className="text-2xs text-muted">{resolutionNote}</p>
      )}
    </section>
  );
}

function onSelectCategorySafe(current: string, clicked: string, onSelect: (v: string) => void) {
  onSelect(current.toLowerCase() === clicked.toLowerCase() ? "" : clicked);
}
