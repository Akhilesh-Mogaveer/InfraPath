import type { PriorityAssessment } from "../../lib/grievanceTypes";
import { MockAIBadge, PriorityBadge } from "./GrievanceBadges";

const FACTOR_ROWS: {
  key: keyof PriorityAssessment["factors"];
  label: string;
  max: number;
  color: string;
}[] = [
  { key: "severity", label: "Complaint severity", max: 25, color: "#8C1D18" },
  { key: "affectedPeople", label: "Affected citizens & reports", max: 25, color: "#1F4E6B" },
  { key: "locationImportance", label: "Location importance", max: 20, color: "#C2562A" },
  { key: "complaintAge", label: "Complaint age / SLA pressure", max: 15, color: "#DE9A4A" },
  { key: "evidenceConfidence", label: "Evidence confidence", max: 15, color: "#2F6B4A" },
];

export function PriorityExplainCard({ priority }: { priority: PriorityAssessment }) {
  return (
    <section className="bg-card border border-rule rounded-md p-4">
      <div className="flex flex-wrap items-center justify-between gap-2 pb-3 border-b border-rule">
        <div className="flex items-center gap-2">
          <h3 className="text-sm font-semibold">Explainable Priority Score</h3>
          <MockAIBadge label="Rule + AI Scoring" />
        </div>
        <PriorityBadge score={priority.score} tier={priority.tier} />
      </div>

      <p className="text-sm text-ink-2 mt-3 leading-5">{priority.explanation}</p>

      <div className="mt-4 flex flex-col gap-2.5">
        {FACTOR_ROWS.map((row) => {
          const val = priority.factors[row.key];
          const pct = Math.round((val / row.max) * 100);
          return (
            <div key={row.key}>
              <div className="flex justify-between text-xs mb-1">
                <span className="text-ink-2">{row.label}</span>
                <span className="num font-medium">
                  {val} <span className="text-muted">/ {row.max}</span>
                </span>
              </div>
              <div className="h-2 bg-paper-2 rounded-[2px] overflow-hidden">
                <div
                  className="h-full transition-all duration-300"
                  style={{ width: `${pct}%`, background: row.color }}
                />
              </div>
            </div>
          );
        })}
      </div>
    </section>
  );
}
