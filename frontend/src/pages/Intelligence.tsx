import { useQuery } from "@tanstack/react-query";
import { AlertTriangle } from "lucide-react";
import { useState } from "react";
import { TrustCalc } from "../components/Calcs";
import { PageHeader, SummaryStrip } from "../components/Layout";
import { HowButton } from "../components/LiveCalc";
import { ErrorNote, Skel } from "../components/States";
import {
  api,
  type CaseEvidenceReportItem,
  type CitizenReportItem,
  type ConsolidatedCaseItem,
  type EquityAdjustmentItem,
} from "../lib/api";
import { CATEGORY_LABEL, TYPE_LABEL, dateTime, int } from "../lib/format";

type Tone = "ok" | "wait" | "bad" | "plain";
const TONE: Record<Tone, string> = {
  ok: "bg-[#E6F2EC] text-ok",
  wait: "bg-[#F6EEDC] text-[#6B4E12]",
  bad: "bg-[#F7E4E1] text-warn",
  plain: "bg-paper-2 text-ink-2",
};
/** Status values arrive as CONSTANT_CASE; people read them as short sentence-case labels. */
const STATUS: Record<string, [string, Tone]> = {
  CONFIRMED: ["Confirmed", "ok"],
  NEEDS_VERIFICATION: ["Needs check", "wait"],
  UNMATCHED: ["Unmatched", "bad"],
  AI_VERIFIED: ["Verified by model", "ok"],
  LOW_CONFIDENCE_REVIEW: ["Low confidence", "wait"],
  MANUAL_VERIFICATION_REQUIRED: ["Manual check", "wait"],
  POTENTIAL_SILENT_WARD: ["Possibly silent", "bad"],
  MONITOR: ["Monitor", "wait"],
  INSUFFICIENT_DATA: ["Too little data", "plain"],
  NORMAL: ["In line", "plain"],
};
const sentence = (v: string) => v.charAt(0) + v.slice(1).toLowerCase().replace(/_/g, " ");

function Status({ value }: { value: string }) {
  const [label, tone] = STATUS[value] ?? [sentence(value), "plain" as Tone];
  return <span title={value} className={`inline-block whitespace-nowrap text-2xs font-semibold px-2 py-0.5 rounded-full ${TONE[tone]}`}>{label}</span>;
}

const TH = "font-medium text-xs text-muted py-2 px-3 first:pl-4 last:pr-4 bg-paper border-b border-rule";
const TD = "py-2.5 px-3 first:pl-4 last:pr-4";

export function IntelligencePage() {
  const [selectedCase, setSelectedCase] = useState<string | null>(null);
  const [dupOnly, setDupOnly] = useState(false);
  const [allCases, setAllCases] = useState(false);
  const [trustFor, setTrustFor] = useState<CaseEvidenceReportItem | null>(null);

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
    <div className="max-w-7xl mx-auto px-8 py-7 flex flex-col gap-6">
      <PageHeader title="Asset intelligence"
        sub={<>How citizen reports are matched to assets, merged into cases and given a trust score.
          {s?.is_synthetic_demo && <> Running on demo data ({s.data_source}), not verified municipal inspection logs.</>}</>} />

      {summary.isLoading ? <Skel h={104} /> : s && (
        <SummaryStrip label="Report figures" items={[
          { label: "Citizen reports", value: int(s.total_citizen_reports), note: `${int(s.independent_reports)} independent, ${int(s.duplicate_reports)} duplicates` },
          { label: "Matched to an asset", value: int(s.matched_infrastructure_assets), note: `${int(s.confirmed_match_reports)} confirmed, ${int(s.needs_verification_reports)} to check, ${int(s.unmatched_reports)} unmatched` },
          { label: "Cases", value: int(s.consolidated_cases), note: `${int(s.confirmed_match_cases)} confirmed, ${int(s.provisional_assets)} provisional assets` },
          { label: "Average trust", value: s.average_evidence_trust.toFixed(2), note: <span title={s.trust_formula}>0 to 1, from location, photo, model and corroboration</span> },
          { label: "Waiting for a manual check", value: int(s.manual_verification_reports), note: `Average severity ${s.average_ai_severity.toFixed(2)} of 5` },
        ]} />
      )}

      {s && (
        <section aria-label="Image model status" className="px-4 py-3 rounded-lg bg-[#F6EEDC] text-[13px] flex flex-wrap items-center gap-x-6 gap-y-1">
          <div className="flex items-center gap-2 font-semibold text-[#6B4E12]">
            <AlertTriangle size={15} className="shrink-0" aria-hidden />
            <span>Photo model: <span className="num font-medium">{s.ai_model}</span></span>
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
              No trained model is loaded, so photos are only checked for blur, brightness and resolution, and every report goes to a manual check.
            </span>
          )}
        </section>
      )}

      <div className="grid grid-cols-12 gap-6 items-start">
        <section aria-labelledby="cases-h" className="col-span-7 border border-rule rounded-lg overflow-hidden">
          <div className="px-4 py-3 border-b border-rule flex items-baseline justify-between">
            <h2 id="cases-h" className="text-[15px] font-semibold">Cases</h2>
            <span className="text-[13px] text-muted num">{cases.data ? `${int(cases.data.total)} cases, select one to see its evidence` : ""}</span>
          </div>
          {cases.isError && <div className="p-4"><ErrorNote error={cases.error} onRetry={() => cases.refetch()} /></div>}
          {cases.isLoading && <div className="p-4"><Skel h={220} /></div>}
          {cases.data && cases.data.items.length === 0 && (
            <p className="text-sm text-ink-2">No consolidated maintenance cases recorded yet.</p>
          )}
          {cases.data && cases.data.items.length > 0 && (
            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead>
                  <tr className="text-left">
                    <th className={TH}>Case</th>
                    <th className={TH}>Asset</th>
                    <th className={TH}>Issue</th>
                    <th className={`${TH} text-right`}>Reports</th>
                    <th className={`${TH} text-right`}>Trust</th>
                    <th className={`${TH} text-right`}>Severity</th>
                    <th className={TH}>Match</th>
                  </tr>
                </thead>
                <tbody>
                  {(allCases ? cases.data.items : cases.data.items.slice(0, 8)).map((c: ConsolidatedCaseItem) => (
                    <tr
                      key={c.case_id}
                      onClick={() => setSelectedCase(c.case_id)}
                      className={`border-b border-rule last:border-b-0 cursor-pointer transition-colors duration-100 ${
                        activeCaseId === c.case_id ? "bg-accent-soft" : "hover:bg-paper"
                      }`}
                    >
                      <td className={`${TD} num`}>{c.case_id}</td>
                      <td className={`${TD} num`}>{c.asset_id ?? "—"}</td>
                      <td className={TD}>{CATEGORY_LABEL[c.issue_category] ?? c.issue_category}</td>
                      <td className={`${TD} num text-right`}>
                        {c.number_of_reports}
                        {c.duplicate_report_count > 0 && <span className="text-xs text-muted"> ({c.duplicate_report_count} dup)</span>}
                      </td>
                      <td className={`${TD} num text-right`}>{c.evidence_trust_score.toFixed(2)}</td>
                      <td className={`${TD} num text-right`}>{c.ai_severity.toFixed(2)}</td>
                      <td className={TD}><Status value={c.asset_matching_status} /></td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
          {cases.data && cases.data.items.length > 8 && (
            <button type="button" onClick={() => setAllCases((v) => !v)} aria-expanded={allCases}
              className="w-full px-4 py-2.5 border-t border-rule text-sm font-medium text-accent hover:bg-paper text-left">
              {allCases ? "Show fewer cases" : `Show all ${cases.data.items.length} loaded cases`}
            </button>
          )}
        </section>

        <section aria-labelledby="ev-h" className="col-span-5 sticky top-6 border border-rule rounded-lg overflow-hidden p-4">
          <div className="flex items-baseline justify-between mb-2">
            <h2 id="ev-h" className="text-[15px] font-semibold">Evidence for this case</h2>
            {evidence.data && <span className="text-xs text-muted num">{evidence.data.case_id}</span>}
          </div>
          {evidence.isLoading && <Skel h={220} />}
          {evidence.isError && <ErrorNote error={evidence.error} onRetry={() => evidence.refetch()} />}
          {evidence.data && (
            <div>
              <p className="text-xs text-muted num mb-3">
                {evidence.data.independent_report_count} independent and {evidence.data.duplicate_report_count} duplicate reports, {sentence(evidence.data.verification_status)}
              </p>
              <ul className="flex flex-col gap-2.5 max-h-[460px] overflow-y-auto pr-1">
                {evidence.data.reports.map((r) => (
                  <li key={r.report_id} className="rounded-md p-3 bg-paper">
                    <div className="flex items-center justify-between text-xs">
                      <span className="num font-semibold">{r.report_id}</span>
                      <span className="text-muted">{dateTime(r.submitted_at)}</span>
                      <span className="num">Trust <span className="font-semibold">{r.evidence_trust_score.toFixed(2)}</span></span>
                      <HowButton label="How" name={`How ${r.report_id}'s trust is worked out`} onClick={() => setTrustFor(r)} />
                    </div>
                    <div className="grid grid-cols-4 gap-2 mt-2 text-xs num">
                      <div><span className="text-muted">Location</span> {r.gps_reliability.toFixed(2)}</div>
                      <div><span className="text-muted">Photo</span> {r.image_quality.toFixed(2)}</div>
                      <div><span className="text-muted">Model</span> {r.ai_confidence.toFixed(2)}</div>
                      <div><span className="text-muted">Others</span> {r.independent_corroboration.toFixed(2)}</div>
                    </div>
                    {r.missing_evidence.length > 0 && (
                      <p className="text-2xs text-muted mt-1">Weak or missing: {r.missing_evidence.map(sentence).join(", ")}</p>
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

      <section aria-labelledby="rep-h" className="border border-rule rounded-lg overflow-hidden">
        <div className="px-4 py-3 border-b border-rule flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 id="rep-h" className="text-[15px] font-semibold">Recent citizen reports</h2>
            <p className="text-[13px] text-muted mt-0.5">Every original submission is kept, with how it was matched and checked.</p>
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
        {reports.isLoading && <div className="p-4"><Skel h={160} /></div>}
        {reports.isError && <ErrorNote error={reports.error} onRetry={() => reports.refetch()} />}
        {reports.data && reports.data.items.length === 0 && (
          <p className="text-sm text-ink-2">No matching reports found.</p>
        )}
        {reports.data && reports.data.items.length > 0 && (
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="text-left">
                  <th className={TH}>Report</th>
                  <th className={TH}>Asset</th>
                  <th className={TH}>Reported issue</th>
                  <th className={TH}>Photo model</th>
                  <th className={TH}>Verification</th>
                  <th className={TH}>Match</th>
                  <th className={`${TH} text-right`}>Trust</th>
                </tr>
              </thead>
              <tbody>
                {reports.data.items.map((r: CitizenReportItem) => (
                  <tr key={r.id} className="border-b border-rule last:border-b-0 align-top">
                    <td className={`${TD} num`}>
                      <div>{r.id}</div>
                      {r.is_duplicate && <span className="text-2xs font-semibold text-warn">Duplicate</span>}
                    </td>
                    <td className={TD}>
                      <span className="num">{r.asset_id ?? "Unmatched"}</span>
                      <span className="block text-xs text-muted">{TYPE_LABEL[r.infrastructure_type] ?? r.infrastructure_type}</span>
                    </td>
                    <td className={TD}>{CATEGORY_LABEL[r.issue_category] ?? r.issue_category}</td>
                    <td className={`${TD} text-xs`}>
                      <span className="num font-medium">{r.ai_predicted_category}</span>
                      <span className="block text-muted num">conf {r.ai_confidence.toFixed(2)} · sev {r.ai_severity.toFixed(2)}</span>
                    </td>
                    <td className={TD}><Status value={r.ai_verification_status} /></td>
                    <td className={TD}>
                      <Status value={r.matching_status} />
                      {r.match_distance_m != null && <span className="block text-2xs text-muted num">{r.match_distance_m.toFixed(1)} m</span>}
                    </td>
                    <td className={`${TD} num text-right font-medium`}>{r.evidence_trust_score.toFixed(3)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>

      <section aria-labelledby="ward-h" className="border border-rule rounded-lg overflow-hidden">
        <div className="px-4 py-3 border-b border-rule flex flex-wrap items-baseline justify-between gap-2">
          <div>
            <h2 id="ward-h" className="text-[15px] font-semibold">Wards that report less than their risk</h2>
            <p className="text-[13px] text-muted mt-0.5 max-w-[80ch]">{w?.disclaimer}</p>
          </div>
          {w && (
            <div className="text-xs num text-ink-2">
              {w.total_wards_analysed} wards, {w.potential_silent_wards_count} possibly silent, {w.monitor_wards_count} to monitor
            </div>
          )}
        </div>
        {wards.isLoading && <div className="p-4"><Skel h={180} /></div>}
        {wards.isError && <ErrorNote error={wards.error} onRetry={() => wards.refetch()} />}
        {w && (
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="text-left">
                  <th className={TH}>Ward</th>
                  <th className={`${TH} text-right`}>Assets</th>
                  <th className={`${TH} text-right`}>Avg risk</th>
                  <th className={`${TH} text-right`}>Complaints</th>
                  <th className={`${TH} text-right`}>Risk pct.</th>
                  <th className={`${TH} text-right`}>Report pct.</th>
                  <th className={`${TH} text-right`}>Gap</th>
                  <th className={TH}>Status</th>
                  <th className={`${TH} text-right`}>Boost</th>
                  <th className={TH}>Recommendation</th>
                </tr>
              </thead>
              <tbody>
                {w.wards.map((row) => {
                  const adj = adjByWard[row.ward_id];
                  return (
                    <tr key={row.ward_id} className="border-b border-rule last:border-b-0 align-top">
                      <td className={`${TD} font-medium`}>{row.ward_name}</td>
                      <td className={`${TD} num text-right`}>{int(row.total_assets)}</td>
                      <td className={`${TD} num text-right`}>{row.average_risk_score.toFixed(1)}</td>
                      <td className={`${TD} num text-right`}>{int(row.total_complaint_count)}</td>
                      <td className={`${TD} num text-right`}>{row.risk_percentile.toFixed(1)}</td>
                      <td className={`${TD} num text-right`}>{row.complaint_percentile.toFixed(1)}</td>
                      <td className={`${TD} num text-right font-semibold`}>{row.silent_ward_gap > 0 ? `+${row.silent_ward_gap.toFixed(1)}` : row.silent_ward_gap.toFixed(1)}</td>
                      <td className={TD}><Status value={row.classification} /></td>
                      <td className={`${TD} num text-right`}>
                        {adj ? (
                          <span>
                            ×{adj.equity_adjustment_factor.toFixed(2)}
                            <span className="block text-2xs text-muted">→ {adj.adjusted_risk_preview.toFixed(1)}</span>
                          </span>
                        ) : "—"}
                      </td>
                      <td className={`${TD} text-xs text-ink-2 max-w-md`}>{row.inspection_recommendation}</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </section>
      {trustFor && activeCaseId && <TrustCalc caseId={activeCaseId} report={trustFor} open onClose={() => setTrustFor(null)} />}
    </div>
  );
}
