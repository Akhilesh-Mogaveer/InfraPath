import { useQuery } from "@tanstack/react-query";
import { AlertTriangle } from "lucide-react";
import { useState, type ReactNode } from "react";
import { ErrorNote, Skel } from "../components/States";
import {
  api,
  type CitizenReportItem,
  type ConsolidatedCaseItem,
  type EquityAdjustmentItem,
  type WardEquityAnalysisItem,
} from "../lib/api";
import { CATEGORY_LABEL, TYPE_LABEL, dateTime, int } from "../lib/format";

function Kpi({ label, value, sub, loading }: { label: string; value: ReactNode; sub?: ReactNode; loading?: boolean }) {
  return (
    <div className="px-4 py-3 border-l border-rule first:border-l-0 bg-paper min-w-0">
      <div className="text-xs text-muted">{label}</div>
      {loading ? <Skel w={64} h={24} className="mt-1" /> : <div className="num text-2xl font-medium mt-0.5">{value}</div>}
      {sub && <div className="text-xs text-ink-2 mt-0.5 truncate">{sub}</div>}
    </div>
  );
}

function MatchBadge({ status }: { status: string }) {
  const cls =
    status === "CONFIRMED"
      ? "border-ok text-ok"
      : status === "NEEDS_VERIFICATION"
        ? "border-[#6B5F3F] text-[#4E4630]"
        : "border-warn text-warn";
  return <span className={`text-2xs px-1.5 py-px rounded-sm border font-medium ${cls}`}>{status}</span>;
}

function AiBadge({ status }: { status: string }) {
  const cls =
    status === "AI_VERIFIED"
      ? "border-ok text-ok"
      : status === "LOW_CONFIDENCE_REVIEW"
        ? "border-[#6B5F3F] text-[#4E4630]"
        : "border-warn text-warn";
  return <span className={`text-2xs px-1.5 py-px rounded-sm border font-medium ${cls}`}>{status}</span>;
}

function WardBadge({ cls }: { cls: WardEquityAnalysisItem["classification"] }) {
  const style =
    cls === "POTENTIAL_SILENT_WARD"
      ? "hatch border-[#6B5F3F] text-ink font-semibold"
      : cls === "MONITOR"
        ? "border-accent text-accent"
        : cls === "INSUFFICIENT_DATA"
          ? "border-rule-2 text-muted"
          : "border-rule-2 text-ink-2";
  return <span className={`text-2xs px-1.5 py-px rounded-sm border ${style}`}>{cls}</span>;
}

export function IntelligencePage() {
  const [selectedCase, setSelectedCase] = useState<string | null>(null);
  const [dupOnly, setDupOnly] = useState(false);

  const summary = useQuery({ queryKey: ["m1-summary"], queryFn: api.intelligenceSummary });
  const cases = useQuery({ queryKey: ["m1-cases"], queryFn: () => api.casesList(25, 0) });
  const reports = useQuery({
    queryKey: ["m1-reports", dupOnly],
    queryFn: () => api.reportsList(20, 0, dupOnly),
  });
  const wards = useQuery({ queryKey: ["m1-wards"], queryFn: api.wardEquityAnalysis });
  const f3Adj = useQuery({ queryKey: ["m1-f3-adj"], queryFn: api.equityAdjustment });

  const activeCaseId = selectedCase ?? cases.data?.items[0]?.case_id ?? null;
  const evidence = useQuery({
    queryKey: ["m1-case-evidence", activeCaseId],
    queryFn: () => api.caseEvidence(activeCaseId!),
    enabled: !!activeCaseId,
  });

  const s = summary.data;
  const w = wards.data;
  const adjByWard: Record<string, EquityAdjustmentItem> = {};
  for (const item of f3Adj.data?.adjustments ?? []) {
    adjByWard[item.ward_id] = item;
  }

  return (
    <div className="h-full overflow-y-auto bg-paper">
      {s?.is_synthetic_demo && (
        <div role="status" className="px-5 py-2 bg-card border-b border-rule text-xs text-ink-2 flex items-center justify-between gap-4">
          <span>
            <strong className="font-semibold text-ink">Demo data notice:</strong> Running on <span className="num">{s.data_source}</span> (OSM geography + synthetic condition &amp; complaint records; not verified municipal inspection logs).
          </span>
          <span className="num text-muted shrink-0">Model: {s.ai_model}</span>
        </div>
      )}

      <section aria-label="Asset intelligence KPIs" className="grid grid-cols-5 border-b border-rule">
        <Kpi
          loading={summary.isLoading}
          label="Citizen reports"
          value={s && int(s.total_citizen_reports)}
          sub={s && `${int(s.independent_reports)} independent · ${int(s.duplicate_reports)} duplicates`}
        />
        <Kpi
          loading={summary.isLoading}
          label="Asset matching"
          value={s && int(s.matched_infrastructure_assets)}
          sub={s && `${int(s.confirmed_match_reports)} confirmed · ${int(s.needs_verification_reports)} verify · ${int(s.unmatched_reports)} unmatched`}
        />
        <Kpi
          loading={summary.isLoading}
          label="Consolidated cases"
          value={s && int(s.consolidated_cases)}
          sub={s && `${int(s.confirmed_match_cases)} confirmed · ${int(s.provisional_assets)} provisional assets`}
        />
        <Kpi
          loading={summary.isLoading}
          label="Average evidence trust"
          value={s && s.average_evidence_trust.toFixed(2)}
          sub={s?.trust_formula}
        />
        <Kpi
          loading={summary.isLoading}
          label="Manual verification queue"
          value={s && int(s.manual_verification_reports)}
          sub={s && `avg severity ${s.average_ai_severity.toFixed(2)} · ${s.ai_is_fallback ? "OpenCV fallback" : "YOLOv8s-ONNX + fallback"}`}
        />
      </section>

      {s && (
        <section aria-label="AI classification status" className="px-5 py-3 border-b border-rule bg-card flex flex-wrap items-center gap-x-6 gap-y-2 text-xs">
          <div className="flex items-center gap-2 font-medium text-ink">
            <AlertTriangle size={14} className="text-[#6B5F3F] shrink-0" aria-hidden />
            <span>Image classifier:</span>
            <span className="num">{s.ai_model}</span>
          </div>
          {s.ai_model_info ? (
            <>
              <span className="text-ink-2">
                Supports road distress ({s.ai_model_info.supported_categories.join(", ")}).
                Non-road submissions ({s.ai_model_info.unsupported_categories.join(", ")}) and uncertain detections require manual verification.
              </span>
              <span className="text-muted num ml-auto">
                mAP@0.5 {s.ai_model_info.published_metrics.mAP50} · Pothole mAP50 {s.ai_model_info.published_metrics.pothole_mAP50}
              </span>
            </>
          ) : (
            <span className="text-ink-2">
              OpenCV quality fallback active: assesses blur/brightness/resolution only and marks all reports MANUAL_VERIFICATION_REQUIRED.
            </span>
          )}
        </section>
      )}

      <div className="grid grid-cols-1 xl:grid-cols-[1.2fr_1fr] border-b border-rule min-h-[420px]">
        <section className="p-5 border-b xl:border-b-0 xl:border-r border-rule">
          <div className="flex items-baseline justify-between mb-3">
            <h1 className="text-lg font-semibold">Consolidated maintenance cases</h1>
            <span className="text-xs text-muted num">{cases.data ? `${int(cases.data.total)} cases` : ""}</span>
          </div>
          {cases.isError && <ErrorNote error={cases.error} onRetry={() => cases.refetch()} />}
          {cases.isLoading && <Skel h={220} />}
          {cases.data && cases.data.items.length === 0 && (
            <p className="text-sm text-ink-2">No consolidated maintenance cases recorded yet.</p>
          )}
          {cases.data && cases.data.items.length > 0 && (
            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead>
                  <tr className="text-xs text-muted text-left border-b border-ink">
                    <th className="font-medium py-1.5">Case</th>
                    <th className="font-medium py-1.5">Asset</th>
                    <th className="font-medium py-1.5">Issue</th>
                    <th className="font-medium py-1.5 text-right">Reports</th>
                    <th className="font-medium py-1.5 text-right">Trust</th>
                    <th className="font-medium py-1.5 text-right">Severity</th>
                    <th className="font-medium py-1.5">Match</th>
                  </tr>
                </thead>
                <tbody>
                  {cases.data.items.map((c: ConsolidatedCaseItem) => (
                    <tr
                      key={c.case_id}
                      onClick={() => setSelectedCase(c.case_id)}
                      className={`border-b border-rule cursor-pointer hover:bg-paper-2 ${
                        activeCaseId === c.case_id ? "bg-card font-medium" : ""
                      }`}
                    >
                      <td className="py-2 num">{c.case_id}</td>
                      <td className="py-2 num">{c.asset_id ?? "—"}</td>
                      <td className="py-2">{CATEGORY_LABEL[c.issue_category] ?? c.issue_category}</td>
                      <td className="py-2 num text-right">
                        {c.number_of_reports}
                        {c.duplicate_report_count > 0 && <span className="text-xs text-muted"> ({c.duplicate_report_count} dup)</span>}
                      </td>
                      <td className="py-2 num text-right">{c.evidence_trust_score.toFixed(2)}</td>
                      <td className="py-2 num text-right">{c.ai_severity.toFixed(2)}</td>
                      <td className="py-2"><MatchBadge status={c.asset_matching_status} /></td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </section>

        <section className="p-5 bg-card">
          <div className="flex items-baseline justify-between mb-2">
            <h2 className="text-lg font-semibold">Case evidence breakdown</h2>
            {evidence.data && <span className="text-xs text-muted num">{evidence.data.case_id}</span>}
          </div>
          {evidence.isLoading && <Skel h={220} />}
          {evidence.isError && <ErrorNote error={evidence.error} onRetry={() => evidence.refetch()} />}
          {evidence.data && (
            <div>
              <p className="text-xs text-muted num mb-3">
                {evidence.data.formula} · {evidence.data.independent_report_count} independent, {evidence.data.duplicate_report_count} duplicate · {evidence.data.verification_status}
              </p>
              <ul className="flex flex-col gap-2.5 max-h-[340px] overflow-y-auto pr-1">
                {evidence.data.reports.map((r) => (
                  <li key={r.report_id} className="border border-rule rounded-sm p-3 bg-paper">
                    <div className="flex items-center justify-between text-xs">
                      <span className="num font-semibold">{r.report_id}</span>
                      <span className="text-muted">{dateTime(r.submitted_at)}</span>
                      <span className="num">T = <span className="font-semibold">{r.evidence_trust_score.toFixed(3)}</span></span>
                    </div>
                    <div className="grid grid-cols-4 gap-2 mt-2 text-xs num">
                      <div>G (GPS): {r.gps_reliability.toFixed(2)}</div>
                      <div>I (Image): {r.image_quality.toFixed(2)}</div>
                      <div>A (AI): {r.ai_confidence.toFixed(2)}</div>
                      <div>C (Corrob): {r.independent_corroboration.toFixed(2)}</div>
                    </div>
                    {r.missing_evidence.length > 0 && (
                      <p className="text-2xs text-muted mt-1">Limited/missing: {r.missing_evidence.join(", ")}</p>
                    )}
                    {r.is_duplicate && (
                      <p className="text-xs text-warn mt-1.5">Duplicate detected (sim={r.duplicate_similarity.toFixed(2)}): {r.duplicate_reason}</p>
                    )}
                    <p className="text-xs text-ink-2 mt-1">{r.explanation}</p>
                  </li>
                ))}
              </ul>
            </div>
          )}
        </section>
      </div>

      <section className="p-5 border-b border-rule">
        <div className="flex flex-wrap items-center justify-between gap-3 mb-3">
          <div>
            <h2 className="text-lg font-semibold">Recent citizen reports &amp; AI verification</h2>
            <p className="text-xs text-ink-2 mt-0.5">All original submissions are preserved, with matching status, duplicate flags, and honest verification states.</p>
          </div>
          <label className="flex items-center gap-2 text-xs cursor-pointer select-none">
            <input
              type="checkbox"
              checked={dupOnly}
              onChange={(e) => setDupOnly(e.target.checked)}
              className="accent-[var(--color-accent)]"
            />
            Duplicates only
          </label>
        </div>
        {reports.isLoading && <Skel h={160} />}
        {reports.isError && <ErrorNote error={reports.error} onRetry={() => reports.refetch()} />}
        {reports.data && reports.data.items.length === 0 && (
          <p className="text-sm text-ink-2">No matching reports found.</p>
        )}
        {reports.data && reports.data.items.length > 0 && (
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="text-xs text-muted text-left border-b border-ink">
                  <th className="font-medium py-1.5">Report</th>
                  <th className="font-medium py-1.5">Asset / Type</th>
                  <th className="font-medium py-1.5">Reported Issue</th>
                  <th className="font-medium py-1.5">AI Output</th>
                  <th className="font-medium py-1.5">Verification</th>
                  <th className="font-medium py-1.5">Match</th>
                  <th className="font-medium py-1.5 text-right">Trust</th>
                </tr>
              </thead>
              <tbody>
                {reports.data.items.map((r: CitizenReportItem) => (
                  <tr key={r.id} className="border-b border-rule align-top">
                    <td className="py-2 num">
                      <div>{r.id}</div>
                      {r.is_duplicate && <span className="text-2xs text-warn">DUPLICATE</span>}
                    </td>
                    <td className="py-2">
                      <span className="num">{r.asset_id ?? "Unmatched"}</span>
                      <span className="block text-xs text-muted">{TYPE_LABEL[r.infrastructure_type] ?? r.infrastructure_type}</span>
                    </td>
                    <td className="py-2">{CATEGORY_LABEL[r.issue_category] ?? r.issue_category}</td>
                    <td className="py-2 text-xs">
                      <span className="num font-medium">{r.ai_predicted_category}</span>
                      <span className="block text-muted num">conf {r.ai_confidence.toFixed(2)} · sev {r.ai_severity.toFixed(2)}</span>
                    </td>
                    <td className="py-2"><AiBadge status={r.ai_verification_status} /></td>
                    <td className="py-2">
                      <MatchBadge status={r.matching_status} />
                      {r.match_distance_m != null && <span className="block text-2xs text-muted num">{r.match_distance_m.toFixed(1)} m</span>}
                    </td>
                    <td className="py-2 num text-right font-medium">{r.evidence_trust_score.toFixed(3)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>

      <section className="p-5">
        <div className="flex flex-wrap items-baseline justify-between gap-2 mb-3">
          <div>
            <h2 className="text-lg font-semibold">Silent ward detector &amp; F3 equity adjustment (Module B)</h2>
            <p className="text-xs text-ink-2 mt-0.5">{w?.disclaimer}</p>
          </div>
          {w && (
            <div className="text-xs num text-ink-2">
              {w.total_wards_analysed} wards analysed · {w.potential_silent_wards_count} potential silent · {w.monitor_wards_count} monitor · F3 scores preserved: {f3Adj.data?.original_scores_preserved ? "yes" : "…"}
            </div>
          )}
        </div>
        {wards.isLoading && <Skel h={180} />}
        {wards.isError && <ErrorNote error={wards.error} onRetry={() => wards.refetch()} />}
        {w && (
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="text-xs text-muted text-left border-b border-ink">
                  <th className="font-medium py-1.5">Ward</th>
                  <th className="font-medium py-1.5 text-right">Assets</th>
                  <th className="font-medium py-1.5 text-right">F3 Risk</th>
                  <th className="font-medium py-1.5 text-right">Complaints</th>
                  <th className="font-medium py-1.5 text-right">Risk pct.</th>
                  <th className="font-medium py-1.5 text-right">Comp. pct.</th>
                  <th className="font-medium py-1.5 text-right">Silent Gap</th>
                  <th className="font-medium py-1.5">Classification</th>
                  <th className="font-medium py-1.5 text-right">F3 Adj.</th>
                  <th className="font-medium py-1.5">Inspection recommendation</th>
                </tr>
              </thead>
              <tbody>
                {w.wards.map((row) => {
                  const adj = adjByWard[row.ward_id];
                  return (
                    <tr key={row.ward_id} className="border-b border-rule align-top">
                      <td className="py-2 font-medium">{row.ward_name}</td>
                      <td className="py-2 num text-right">{int(row.total_assets)}</td>
                      <td className="py-2 num text-right">{row.average_risk_score.toFixed(1)}</td>
                      <td className="py-2 num text-right">{int(row.total_complaint_count)}</td>
                      <td className="py-2 num text-right">{row.risk_percentile.toFixed(1)}</td>
                      <td className="py-2 num text-right">{row.complaint_percentile.toFixed(1)}</td>
                      <td className="py-2 num text-right font-semibold">{row.silent_ward_gap > 0 ? `+${row.silent_ward_gap.toFixed(1)}` : row.silent_ward_gap.toFixed(1)}</td>
                      <td className="py-2"><WardBadge cls={row.classification} /></td>
                      <td className="py-2 num text-right">
                        {adj ? (
                          <span>
                            ×{adj.equity_adjustment_factor.toFixed(2)}
                            <span className="block text-2xs text-muted">→ {adj.adjusted_risk_preview.toFixed(1)}</span>
                          </span>
                        ) : "—"}
                      </td>
                      <td className="py-2 text-xs text-ink-2 max-w-md">{row.inspection_recommendation}</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </div>
  );
}
