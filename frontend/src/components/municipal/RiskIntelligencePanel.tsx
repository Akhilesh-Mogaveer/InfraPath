import { AlertTriangle, ChevronDown, ChevronUp, ClipboardCheck, ShieldAlert } from "lucide-react";
import { useState } from "react";
import { int } from "../../lib/format";
import type {
  MunicipalRiskResponse,
  RiskRecommendation,
  RiskReviewDecision,
  RiskTier,
} from "../../lib/municipalApi";
import { Skel } from "../States";

const TIER_CLS: Record<RiskTier, string> = {
  Critical: "bg-[#F8E7E6] text-warn border-[#DFB4B1]",
  High: "bg-[#FBF3E0] text-[#805500] border-[#E5CE9A]",
  Moderate: "bg-[#E7EFF8] text-[#1F4B7A] border-[#BFD2EA]",
  Low: "bg-paper-2 text-ink-2 border-rule-2",
};

const DECISION_LABELS: Record<RiskReviewDecision, string> = {
  pending_municipal_verification: "Requires municipal verification",
  approved: "Verified & approved",
  deferred: "Deferred by official",
  rejected: "Rejected by official",
};

export interface RiskIntelligencePanelProps {
  city: string;
  data?: MunicipalRiskResponse;
  loading: boolean;
  reviewingId: string | null;
  reviewError: string | null;
  reviewNote: string | null;
  onSubmitReview: (
    recommendationId: string,
    payload: {
      decision: RiskReviewDecision;
      reason: string;
      reviewer_role: string;
      adjusted_tier?: RiskTier | null;
    },
  ) => void;
}

function RecommendationRow({
  rec,
  busy,
  onSubmitReview,
}: {
  rec: RiskRecommendation;
  busy: boolean;
  onSubmitReview: RiskIntelligencePanelProps["onSubmitReview"];
}) {
  const [expanded, setExpanded] = useState(rec.rank === 1);
  const [decision, setDecision] = useState<RiskReviewDecision>(rec.verification_status);
  const [adjustedTier, setAdjustedTier] = useState<string>(rec.official_review?.adjusted_tier ?? "");
  const [reviewerRole, setReviewerRole] = useState<string>(rec.official_review?.reviewer_role ?? "BBMP Ward Engineer");
  const [reason, setReason] = useState<string>(rec.official_review?.reason ?? "");

  const c = rec.contributions_pct;

  return (
    <div className="border border-rule rounded-md bg-paper p-3 flex flex-col gap-2">
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center gap-2">
            <span className="text-xs font-semibold num text-muted">#{rec.rank}</span>
            <span className="text-sm font-semibold text-ink">
              {rec.ward} — {rec.category}
            </span>
            <span className={`px-1.5 py-0.5 text-2xs rounded-sm border font-medium ${TIER_CLS[rec.effective_risk_tier]}`}>
              {rec.effective_risk_tier} · {rec.risk_score}
            </span>
            <span className="px-1.5 py-0.5 text-2xs rounded-sm border border-rule-2 bg-card text-ink-2">
              {DECISION_LABELS[rec.verification_status]}
            </span>
            {!rec.is_infrastructure_category && (
              <span className="px-1.5 py-0.5 text-2xs rounded-sm border border-rule bg-paper-2 text-muted">
                Non-infrastructure
              </span>
            )}
          </div>
          <p className="text-xs text-ink-2 mt-1">{rec.why_prioritized}</p>
        </div>

        <button
          type="button"
          onClick={() => setExpanded((v) => !v)}
          className="inline-flex items-center gap-1 px-2 py-1 text-xs border border-rule-2 rounded-sm bg-card hover:bg-paper-2 shrink-0"
        >
          {expanded ? <ChevronUp size={13} /> : <ChevronDown size={13} />}
          {expanded ? "Hide audit" : "Inspect & review"}
        </button>
      </div>

      <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-2xs text-ink-2 num">
        <span>PoF: <strong>{rec.pof}</strong>/5 · CoF: <strong>{rec.cof}</strong>/5</span>
        <span>Confidence: <strong>{rec.confidence_level}</strong> ({Math.round(rec.confidence_score * 100)}%)</span>
        <span>Distinct complaints: <strong>{int(rec.measured_inputs.distinct_complaints)}</strong></span>
        <span>Sources: <strong>{rec.source_provenance.source_ids.join(", ")}</strong></span>
      </div>

      {expanded && (
        <div className="border-t border-rule pt-2.5 mt-1 flex flex-col gap-3 text-xs">
          <div className="grid grid-cols-2 gap-3">
            <div className="border border-rule rounded-sm bg-card p-2.5">
              <p className="text-2xs uppercase tracking-wider font-semibold text-muted mb-1">
                Measured Inputs (Observed Only)
              </p>
              <ul className="flex flex-col gap-0.5 text-2xs text-ink-2 num">
                <li>Distinct complaints: <strong className="text-ink">{int(rec.measured_inputs.distinct_complaints)}</strong></li>
                <li>Open / reopened in cluster: <strong className="text-ink">{int(rec.measured_inputs.open_or_reopened)}</strong> ({int(rec.measured_inputs.reopened)} reopened)</li>
                <li>Active dates: <strong className="text-ink">{int(rec.measured_inputs.active_dates)}</strong> · Severity keyword hits: <strong className="text-ink">{int(rec.measured_inputs.severity_keyword_hits)}</strong></li>
                {rec.measured_inputs.historical_archive_ward_total !== null && (
                  <li>Phase 3 ward archive total: <strong className="text-ink">{int(rec.measured_inputs.historical_archive_ward_total)}</strong></li>
                )}
                <li>Sample IDs: <span className="font-mono">{rec.source_provenance.sample_complaint_ids.slice(0, 4).join(", ")}</span></li>
              </ul>
            </div>

            <div className="border border-rule rounded-sm bg-card p-2.5">
              <p className="text-2xs uppercase tracking-wider font-semibold text-muted mb-1">
                Assumptions Used (Transparent Defaults)
              </p>
              <ul className="flex flex-col gap-1 text-2xs text-ink-2">
                {rec.assumptions_used.map((a) => (
                  <li key={a.factor}>
                    <strong className="text-ink">{a.factor}</strong> ({a.value}): {a.rationale}
                  </li>
                ))}
              </ul>
            </div>
          </div>

          <div className="border border-rule rounded-sm bg-card p-2.5">
            <div className="flex items-baseline justify-between gap-2 mb-1">
              <span className="text-2xs uppercase tracking-wider font-semibold text-muted">
                Factor Score Contributions (Sum = 100%)
              </span>
              <span className="text-2xs text-ink-2 num">
                Recurrence {c.recurrence}% · Severity {c.severity_evidence}% · Criticality {c.infrastructure_criticality}% · Exposure {c.environmental_exposure}%
              </span>
            </div>
            <div className="h-2 w-full rounded-full overflow-hidden flex bg-paper-2">
              <div title={`Recurrence ${c.recurrence}%`} className="bg-accent" style={{ width: `${c.recurrence}%` }} />
              <div title={`Severity ${c.severity_evidence}%`} className="bg-[#B85042]" style={{ width: `${c.severity_evidence}%` }} />
              <div title={`Criticality ${c.infrastructure_criticality}%`} className="bg-[#1F5135]" style={{ width: `${c.infrastructure_criticality}%` }} />
              <div title={`Exposure ${c.environmental_exposure}%`} className="bg-[#C7831C]" style={{ width: `${c.environmental_exposure}%` }} />
            </div>
          </div>

          <div className="border border-rule rounded-sm bg-card p-2.5">
            <p className="text-2xs uppercase tracking-wider font-semibold text-muted mb-1">
              Recommended Municipal Action &amp; Missing Evidence Limitations
            </p>
            <p className="text-xs text-ink font-medium">{rec.recommended_action}</p>
            <ul className="mt-1 list-disc list-inside text-2xs text-muted">
              {rec.missing_evidence.map((gap) => (
                <li key={gap}>{gap}</li>
              ))}
            </ul>
          </div>

          <form
            onSubmit={(e) => {
              e.preventDefault();
              onSubmitReview(rec.recommendation_id, {
                decision,
                reason,
                reviewer_role: reviewerRole,
                adjusted_tier: (adjustedTier || null) as RiskTier | null,
              });
            }}
            className="border border-rule-2 rounded-sm bg-card p-2.5 flex flex-wrap items-end gap-2"
          >
            <div>
              <label className="text-2xs uppercase tracking-wider text-muted block mb-0.5">
                Official review decision
              </label>
              <select
                aria-label={`Review decision for ${rec.recommendation_id}`}
                value={decision}
                onChange={(e) => setDecision(e.target.value as RiskReviewDecision)}
                className="px-2 py-1 text-xs border border-rule-2 rounded-sm bg-paper"
              >
                <option value="pending_municipal_verification">Requires municipal verification</option>
                <option value="approved">Verified &amp; approved</option>
                <option value="deferred">Deferred</option>
                <option value="rejected">Rejected</option>
              </select>
            </div>

            <div>
              <label className="text-2xs uppercase tracking-wider text-muted block mb-0.5">
                Override tier (optional)
              </label>
              <select
                aria-label={`Override tier for ${rec.recommendation_id}`}
                value={adjustedTier}
                onChange={(e) => setAdjustedTier(e.target.value)}
                className="px-2 py-1 text-xs border border-rule-2 rounded-sm bg-paper"
              >
                <option value="">Keep model tier ({rec.risk_tier})</option>
                <option value="Critical">Critical</option>
                <option value="High">High</option>
                <option value="Moderate">Moderate</option>
                <option value="Low">Low</option>
              </select>
            </div>

            <div>
              <label className="text-2xs uppercase tracking-wider text-muted block mb-0.5">
                Reviewer role
              </label>
              <input
                type="text"
                aria-label={`Reviewer role for ${rec.recommendation_id}`}
                value={reviewerRole}
                onChange={(e) => setReviewerRole(e.target.value)}
                className="px-2 py-1 text-xs border border-rule-2 rounded-sm bg-paper w-40"
              />
            </div>

            <div className="flex-1 min-w-[200px]">
              <label className="text-2xs uppercase tracking-wider text-muted block mb-0.5">
                Justification / verification note (min 5 chars)
              </label>
              <input
                type="text"
                aria-label={`Review reason for ${rec.recommendation_id}`}
                value={reason}
                onChange={(e) => setReason(e.target.value)}
                placeholder="Field check outcome or engineering reason…"
                className="w-full px-2 py-1 text-xs border border-rule-2 rounded-sm bg-paper"
              />
            </div>

            <button
              type="submit"
              disabled={busy || reason.trim().length < 5}
              className="px-2.5 py-1 text-xs rounded-sm bg-ink text-paper hover:bg-ink-2 disabled:opacity-40"
            >
              {busy ? "Saving…" : "Save review"}
            </button>
          </form>
        </div>
      )}
    </div>
  );
}

export function RiskIntelligencePanel({
  city,
  data,
  loading,
  reviewingId,
  reviewError,
  reviewNote,
  onSubmitReview,
}: RiskIntelligencePanelProps) {
  if (loading) {
    return <Skel h={140} />;
  }

  if (!data || data.empty) {
    return (
      <section aria-label="Infrastructure risk intelligence" className="border border-dashed border-rule-2 rounded-md bg-card p-5">
        <div className="flex items-center gap-2">
          <ShieldAlert size={16} className="text-muted shrink-0" />
          <h3 className="text-sm font-semibold">Infrastructure Risk Intelligence — {city}</h3>
        </div>
        <p className="text-xs text-ink-2 mt-1">
          {data?.empty_reason ?? `No verified municipal records are loaded for ${city}.`}
        </p>
      </section>
    );
  }

  const rs = data.recurrence_summary;
  const hs = data.hotspot_summary;

  return (
    <section aria-label="Infrastructure risk intelligence" className="border border-rule rounded-md bg-card p-4 flex flex-col gap-3">
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div>
          <div className="flex items-center gap-2">
            <ClipboardCheck size={16} className="text-accent shrink-0" />
            <h3 className="text-sm font-semibold">
              Phase 5: Explainable Infrastructure Risk Intelligence — {city}
            </h3>
          </div>
          <p className="text-2xs text-ink-2 mt-0.5">
            {data.methodology.formula} · {data.methodology.disclaimer}
          </p>
        </div>
        <span className="inline-flex items-center gap-1 px-2 py-0.5 text-2xs rounded-sm border border-[#E5CE9A] bg-[#FBF3E0] text-[#805500]">
          <AlertTriangle size={11} />
          Verification required before dispatch
        </span>
      </div>

      <div className="grid grid-cols-4 gap-3 text-xs">
        <div className="border border-rule rounded-sm bg-paper px-3 py-2">
          <p className="text-2xs uppercase tracking-wider text-muted">Deduped vs duplicates</p>
          <p className="text-base font-semibold num mt-0.5">
            {int(rs.deduplicated_records)} <span className="text-2xs font-normal text-muted">({int(rs.duplicate_submissions_collapsed)} dupes removed)</span>
          </p>
        </div>
        <div className="border border-rule rounded-sm bg-paper px-3 py-2">
          <p className="text-2xs uppercase tracking-wider text-muted">Recurring problem clusters</p>
          <p className="text-base font-semibold num mt-0.5">
            {int(rs.recurring_cluster_count)} <span className="text-2xs font-normal text-muted">/ {int(rs.total_clusters ?? 0)} clusters</span>
          </p>
        </div>
        <div className="border border-rule rounded-sm bg-paper px-3 py-2">
          <p className="text-2xs uppercase tracking-wider text-muted">Hotspot spatial mode</p>
          <p className="text-xs font-semibold mt-1">
            {hs.spatial_mode === "coordinate_cluster" ? "Verified coordinate clusters" : "Ward-level fallback (no GPS)"}
          </p>
        </div>
        <div className="border border-rule rounded-sm bg-paper px-3 py-2">
          <p className="text-2xs uppercase tracking-wider text-muted">Ranked recommendations</p>
          <p className="text-base font-semibold num mt-0.5">
            {int(data.total_recommendations ?? data.recommendations.length)}
          </p>
        </div>
      </div>

      {hs.limitation_note && (
        <p className="text-2xs px-3 py-1.5 rounded-sm border border-rule bg-paper-2 text-ink-2">
          {hs.limitation_note}
        </p>
      )}

      {reviewNote && (
        <p role="status" className="text-xs px-3 py-1.5 rounded-sm border border-[#B9D9C6] bg-[#E3EFE8] text-[#1F5135]">
          {reviewNote}
        </p>
      )}
      {reviewError && (
        <p role="alert" className="text-xs px-3 py-1.5 rounded-sm border border-[#DFB4B1] bg-[#F8E7E6] text-warn">
          {reviewError}
        </p>
      )}

      <div className="flex flex-col gap-2.5">
        {data.recommendations.slice(0, 12).map((rec) => (
          <RecommendationRow
            key={rec.recommendation_id}
            rec={rec}
            busy={reviewingId === rec.recommendation_id}
            onSubmitReview={onSubmitReview}
          />
        ))}
      </div>
    </section>
  );
}
