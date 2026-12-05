import { Calculator, Download, Wrench } from "lucide-react";
import { useState } from "react";
import { inr, int } from "../../lib/format";
import {
  type AllocationSummary,
  type MunicipalOptimizeParams,
  type MunicipalOptimizeResponse,
  type RepairCostStatus,
  municipalApi,
} from "../../lib/municipalApi";
import { Skel } from "../States";

const COST_BADGE: Record<RepairCostStatus, { label: string; cls: string }> = {
  verified_municipal_estimate: {
    label: "Verified municipal cost",
    cls: "bg-[#E3EFE8] text-[#1F5135] border-[#B9D9C6]",
  },
  illustrative_planning_estimate: {
    label: "Illustrative · Needs estimate",
    cls: "bg-[#FBF3E0] text-[#805500] border-[#E5CE9A]",
  },
  requires_municipal_estimate: {
    label: "Requires municipal estimate",
    cls: "bg-[#F8E7E6] text-warn border-[#DFB4B1]",
  },
};

export interface BudgetOptimizerPanelProps {
  city: string;
  params: MunicipalOptimizeParams;
  data?: MunicipalOptimizeResponse;
  loading: boolean;
  savingEstimate: boolean;
  estimateNote: string | null;
  estimateError: string | null;
  onParamsChange: (patch: Partial<MunicipalOptimizeParams>) => void;
  onOptimize: () => void;
  onSaveEstimate: (
    problemId: string,
    payload: { estimated_cost_inr: number; estimated_crew_days: number; estimator_role: string },
  ) => void;
}

export function BudgetOptimizerPanel({
  city,
  params,
  data,
  loading,
  savingEstimate,
  estimateNote,
  estimateError,
  onParamsChange,
  onOptimize,
  onSaveEstimate,
}: BudgetOptimizerPanelProps) {
  const [editingId, setEditingId] = useState<string | null>(null);
  const [costInput, setCostInput] = useState<number>(80000);
  const [crewInput, setCrewInput] = useState<number>(2);
  const [roleInput, setRoleInput] = useState<string>("BBMP Executive Engineer");

  const crewCapacity = params.crews * params.working_days;
  const exportUrl = municipalApi.optimizerReportUrl(params);

  const strategies: { key: string; label: string; summary: AllocationSummary; barCls: string }[] = data?.comparison
    ? [
        {
          key: "optimized",
          label: "Optimized (0/1 ILP)",
          summary: data.comparison.optimized,
          barCls: "bg-accent",
        },
        {
          key: "hrf",
          label: "Highest-Risk-First",
          summary: data.comparison.highest_risk_first,
          barCls: "bg-[#805500]",
        },
        {
          key: "fcfs",
          label: "First-Come-First-Served",
          summary: data.comparison.first_come_first_served,
          barCls: "bg-rule-2",
        },
      ]
    : [];
  const maxRiskRed = Math.max(1, ...strategies.map((s) => s.summary.expected_risk_reduction));

  return (
    <section aria-label="Municipal maintenance budget optimizer" className="border border-rule rounded-md bg-card p-4 flex flex-col gap-3">
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div>
          <div className="flex items-center gap-2">
            <Calculator size={16} className="text-accent shrink-0" />
            <h3 className="text-sm font-semibold">
              Phase 6: Budget &amp; Maintenance Work-Package Optimizer — {city}
            </h3>
          </div>
          <p className="text-2xs text-ink-2 mt-0.5">
            {data?.solver ? `${data.solver.library} · ${data.solver.method} (${data.solver.solve_seconds}s)` : "Exact 0/1 ILP work-package selection maximizing expected risk reduction within budget & crew constraints."}
          </p>
        </div>

        {data && !data.empty && (
          <a
            href={exportUrl}
            download={`municipal-work-package-${city.toLowerCase()}.csv`}
            className="inline-flex items-center gap-1.5 px-2.5 py-1 text-xs rounded-sm border border-rule-2 bg-paper hover:bg-paper-2 text-accent font-medium"
          >
            <Download size={12} />
            Download work-package CSV
          </a>
        )}
      </div>

      <form
        onSubmit={(e) => {
          e.preventDefault();
          onOptimize();
        }}
        className="border border-rule rounded-sm bg-paper-2 p-3 flex flex-wrap items-end gap-3"
      >
        <div>
          <label htmlFor="opt-budget" className="text-2xs uppercase tracking-wider text-muted block mb-1">
            Total budget (₹ INR)
          </label>
          <input
            id="opt-budget"
            type="number"
            min={0}
            step={25000}
            value={params.budget_inr}
            onChange={(e) => onParamsChange({ budget_inr: Math.max(0, Number(e.target.value)) })}
            className="px-2.5 py-1 text-sm border border-rule-2 rounded-sm bg-card num w-36"
          />
        </div>

        <div>
          <label htmlFor="opt-crews" className="text-2xs uppercase tracking-wider text-muted block mb-1">
            Crews
          </label>
          <input
            id="opt-crews"
            type="number"
            min={0}
            max={200}
            value={params.crews}
            onChange={(e) => onParamsChange({ crews: Math.max(0, Number(e.target.value)) })}
            className="px-2.5 py-1 text-sm border border-rule-2 rounded-sm bg-card num w-20"
          />
        </div>

        <div>
          <label htmlFor="opt-days" className="text-2xs uppercase tracking-wider text-muted block mb-1">
            Working days
          </label>
          <input
            id="opt-days"
            type="number"
            min={0}
            max={180}
            value={params.working_days}
            onChange={(e) => onParamsChange({ working_days: Math.max(0, Number(e.target.value)) })}
            className="px-2.5 py-1 text-sm border border-rule-2 rounded-sm bg-card num w-20"
          />
        </div>

        <span className="text-xs text-muted num pb-1.5">
          Crew capacity: <strong>{crewCapacity}</strong> crew-days
        </span>

        <div>
          <label htmlFor="opt-ward-cap" className="text-2xs uppercase tracking-wider text-muted block mb-1">
            Max per ward (%)
          </label>
          <input
            id="opt-ward-cap"
            type="number"
            min={10}
            max={100}
            placeholder="Optional"
            value={params.ward_budget_cap_pct ?? ""}
            onChange={(e) =>
              onParamsChange({
                ward_budget_cap_pct: e.target.value ? Number(e.target.value) : null,
              })
            }
            className="px-2 py-1 text-sm border border-rule-2 rounded-sm bg-card num w-24"
          />
        </div>

        <label className="inline-flex items-center gap-1.5 text-xs text-ink-2 pb-1.5 cursor-pointer select-none">
          <input
            type="checkbox"
            checked={Boolean(params.require_verified_costs)}
            onChange={(e) => onParamsChange({ require_verified_costs: e.target.checked })}
          />
          Verified costs only
        </label>

        <button
          type="submit"
          disabled={loading}
          className="ml-auto px-3 py-1.5 text-xs font-medium rounded-sm bg-ink text-paper hover:bg-ink-2 disabled:opacity-45"
        >
          {loading ? "Optimizing…" : "Optimize work package"}
        </button>
      </form>

      {loading && !data ? (
        <Skel h={120} />
      ) : !data || data.empty ? (
        <p className="text-xs text-ink-2 border border-dashed border-rule-2 rounded-sm p-4">
          {data?.empty_reason ?? `No municipal repair candidates exist for ${city}. Optimizer remains disabled without fabricating candidates.`}
        </p>
      ) : (
        <>
          <div className="border border-[#E5CE9A] bg-[#FBF3E0]/70 rounded-sm px-3 py-2 text-2xs text-[#6B4700] flex flex-col gap-0.5">
            <p className="font-medium">{data.approval_notice}</p>
            <p>{data.cost_disclaimer}</p>
          </div>

          {data.infeasibility_notes && data.infeasibility_notes.length > 0 && (
            <div role="status" className="border border-[#DFB4B1] bg-[#F8E7E6] rounded-sm px-3 py-2 text-xs text-warn">
              {data.infeasibility_notes.join(" · ")}
            </div>
          )}

          {estimateNote && (
            <p role="status" className="text-xs px-3 py-1.5 rounded-sm border border-[#B9D9C6] bg-[#E3EFE8] text-[#1F5135]">
              {estimateNote}
            </p>
          )}
          {estimateError && (
            <p role="alert" className="text-xs px-3 py-1.5 rounded-sm border border-[#DFB4B1] bg-[#F8E7E6] text-warn">
              {estimateError}
            </p>
          )}

          {data.comparison && (
            <div aria-label="Allocation strategy comparison" className="grid grid-cols-3 gap-3">
              {strategies.map((st) => (
                <div key={st.key} className="border border-rule rounded-sm bg-paper p-3">
                  <div className="flex items-baseline justify-between gap-2">
                    <span className="text-xs font-semibold text-ink">{st.label}</span>
                    <span className="text-xs font-semibold num text-ink">
                      -{st.summary.expected_risk_reduction.toFixed(1)} risk
                    </span>
                  </div>
                  <div className="h-2 bg-paper-2 rounded-full mt-1.5 overflow-hidden">
                    <div
                      className={`h-full rounded-full ${st.barCls}`}
                      style={{ width: `${Math.max(4, Math.round((st.summary.expected_risk_reduction / maxRiskRed) * 100))}%` }}
                    />
                  </div>
                  <dl className="mt-2 grid grid-cols-2 gap-1 text-2xs text-ink-2 num">
                    <div>Repairs: <strong className="text-ink">{int(st.summary.selected_repairs)}</strong></div>
                    <div>Crew util: <strong className="text-ink">{st.summary.crew_utilization_pct}%</strong></div>
                    <div>Spent: <strong className="text-ink">{inr(st.summary.total_estimated_expenditure)}</strong></div>
                    <div>Remaining: <strong className="text-ink">{inr(st.summary.remaining_budget)}</strong></div>
                  </dl>
                </div>
              ))}
            </div>
          )}

          <div className="border border-rule rounded-sm bg-paper overflow-x-auto">
            <div className="px-3 py-2 border-b border-rule flex items-center justify-between text-xs">
              <span className="font-semibold flex items-center gap-1.5">
                <Wrench size={13} className="text-accent" />
                Recommended Work Package ({data.selected.length} selected · Pending Municipal Approval)
              </span>
              {data.candidate_stats && (
                <span className="text-2xs text-muted num">
                  Verified: {data.candidate_stats.verified_estimate_candidates} · Illustrative: {data.candidate_stats.illustrative_estimate_candidates} · Missing: {data.candidate_stats.missing_estimate_candidates}
                </span>
              )}
            </div>

            {data.selected.length === 0 ? (
              <p className="p-4 text-xs text-muted">
                No repair items selected under current budget/crew/cost verification constraints.
              </p>
            ) : (
              <table className="w-full text-left border-collapse text-xs">
                <thead>
                  <tr className="bg-paper-2 border-b border-rule text-2xs uppercase tracking-wider text-muted">
                    <th className="py-1.5 px-2.5">Ward &amp; Category</th>
                    <th className="py-1.5 px-2.5">Risk -&gt; Reduction</th>
                    <th className="py-1.5 px-2.5">Est. Cost &amp; Crew</th>
                    <th className="py-1.5 px-2.5">Estimate Status</th>
                    <th className="py-1.5 px-2.5">Provenance &amp; Confidence</th>
                    <th className="py-1.5 px-2.5 text-right">Verified Input</th>
                  </tr>
                </thead>
                <tbody>
                  {data.selected.map((item) => {
                    const badge = COST_BADGE[item.cost_status];
                    const isEditing = editingId === item.problem_id;
                    return (
                      <tr key={item.problem_id} className="border-b border-rule/60 last:border-b-0 align-top">
                        <td className="py-2 px-2.5">
                          <div className="font-medium text-ink">{item.ward} — {item.category}</div>
                          <div className="text-2xs text-muted font-mono">{item.problem_id}</div>
                        </td>
                        <td className="py-2 px-2.5 num whitespace-nowrap">
                          {item.current_risk_score} <span className="text-[#1F5135] font-medium">(-{item.expected_risk_reduction})</span>
                        </td>
                        <td className="py-2 px-2.5 num whitespace-nowrap">
                          {item.estimated_cost_inr !== null ? inr(item.estimated_cost_inr) : "Missing"} · {item.estimated_crew_days ?? "—"} cd
                        </td>
                        <td className="py-2 px-2.5">
                          <span className={`px-1.5 py-0.5 text-2xs rounded-sm border ${badge.cls}`}>
                            {badge.label}
                          </span>
                        </td>
                        <td className="py-2 px-2.5 text-2xs text-ink-2">
                          <div>{item.evidence_confidence.level} ({Math.round(item.evidence_confidence.score * 100)}%)</div>
                          <div className="font-mono text-muted">{item.source_provenance.source_ids.join(", ")}</div>
                        </td>
                        <td className="py-2 px-2.5 text-right">
                          {isEditing ? (
                            <div className="flex flex-col gap-1 items-end">
                              <div className="flex gap-1">
                                <input
                                  type="number"
                                  aria-label={`Cost for ${item.problem_id}`}
                                  min={1000}
                                  step={1000}
                                  value={costInput}
                                  onChange={(e) => setCostInput(Number(e.target.value))}
                                  className="px-1.5 py-0.5 border border-rule-2 rounded-sm bg-card num w-24 text-2xs"
                                />
                                <input
                                  type="number"
                                  aria-label={`Crew days for ${item.problem_id}`}
                                  min={0.5}
                                  step={0.5}
                                  value={crewInput}
                                  onChange={(e) => setCrewInput(Number(e.target.value))}
                                  className="px-1.5 py-0.5 border border-rule-2 rounded-sm bg-card num w-16 text-2xs"
                                />
                              </div>
                              <div className="flex gap-1">
                                <input
                                  type="text"
                                  aria-label={`Estimator role for ${item.problem_id}`}
                                  value={roleInput}
                                  onChange={(e) => setRoleInput(e.target.value)}
                                  className="px-1.5 py-0.5 border border-rule-2 rounded-sm bg-card w-32 text-2xs"
                                />
                                <button
                                  type="button"
                                  disabled={savingEstimate}
                                  onClick={() => {
                                    onSaveEstimate(item.problem_id, {
                                      estimated_cost_inr: costInput,
                                      estimated_crew_days: crewInput,
                                      estimator_role: roleInput,
                                    });
                                    setEditingId(null);
                                  }}
                                  className="px-2 py-0.5 bg-ink text-paper rounded-sm text-2xs"
                                >
                                  Save
                                </button>
                                <button
                                  type="button"
                                  onClick={() => setEditingId(null)}
                                  className="px-1.5 py-0.5 border border-rule-2 rounded-sm text-2xs"
                                >
                                  Cancel
                                </button>
                              </div>
                            </div>
                          ) : (
                            <button
                              type="button"
                              onClick={() => {
                                setCostInput(item.estimated_cost_inr ?? 75000);
                                setCrewInput(item.estimated_crew_days ?? 2);
                                setEditingId(item.problem_id);
                              }}
                              className="px-2 py-0.5 text-2xs border border-rule-2 rounded-sm bg-card hover:bg-paper-2"
                            >
                              Set verified cost
                            </button>
                          )}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            )}
          </div>

          {data.unselected_high_risk.length > 0 && (
            <div className="border border-rule rounded-sm bg-paper p-3">
              <p className="text-2xs uppercase tracking-wider font-semibold text-muted mb-2">
                Unselected High-Risk Problems &amp; Exclusion Reasons (Top {Math.min(10, data.unselected_high_risk.length)})
              </p>
              <ul className="flex flex-col gap-1 text-xs">
                {data.unselected_high_risk.slice(0, 10).map((u) => (
                  <li key={u.problem_id} className="flex flex-wrap items-baseline justify-between gap-2 border-b border-rule/50 last:border-b-0 py-1">
                    <span>
                      <strong>{u.ward} — {u.category}</strong>{" "}
                      <span className="num text-muted">(risk {u.current_risk_score})</span>
                    </span>
                    <span className="text-2xs text-ink-2">{u.exclusion_reason}</span>
                  </li>
                ))}
              </ul>
            </div>
          )}
        </>
      )}
    </section>
  );
}
