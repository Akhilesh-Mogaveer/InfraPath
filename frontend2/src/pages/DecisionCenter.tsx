import {
  CheckCircle2,
  Flame,
  IndianRupee,
  Layers,
  MapPin,
  RotateCcw,
  ScanSearch,
  Wrench,
} from "lucide-react";
import { useMemo, useState } from "react";
import { Link } from "react-router-dom";
import { PriorityBadge } from "../components/grievance/GrievanceBadges";
import { InfraMap } from "../components/infra/InfraMap";
import { RiskPredictionCard } from "../components/infra/RiskPredictionCard";
import { inr } from "../lib/format";
import { optimizeMaintenanceBudget } from "../lib/infraAI";
import { useInfraStore } from "../lib/infraStore";
import type { InfraAssetType, MaintenanceTaskStatus, RiskLevel } from "../lib/infraTypes";

const TASK_STATUSES: MaintenanceTaskStatus[] = ["Detected", "Assigned", "In Progress", "Resolved"];

export function DecisionCenterPage() {
  const { assets, tasks, updateTaskCost, updateTaskLifecycle, resetInfraData } = useInfraStore();

  const [selectedAssetId, setSelectedAssetId] = useState<string>(assets[0]?.id ?? "");
  const [clusterHotspots, setClusterHotspots] = useState(false);
  const [budgetLakh, setBudgetLakh] = useState(14.5);
  const [typeFilter, setTypeFilter] = useState<InfraAssetType | "All">("All");
  const [riskFilter, setRiskFilter] = useState<RiskLevel | "All">("All");
  const [hotspotFilter, setHotspotFilter] = useState<string>("All");
  const [expandedTaskId, setExpandedTaskId] = useState<string | null>(tasks[0]?.id ?? null);

  const hotspots = useMemo(() => Array.from(new Set(assets.map((a) => a.hotspotCluster))), [assets]);

  const filteredAssets = useMemo(
    () =>
      assets.filter((a) => {
        if (typeFilter !== "All" && a.type !== typeFilter) return false;
        if (riskFilter !== "All" && a.risk.level !== riskFilter) return false;
        if (hotspotFilter !== "All" && a.hotspotCluster !== hotspotFilter) return false;
        return true;
      }),
    [assets, typeFilter, riskFilter, hotspotFilter],
  );

  const filteredTasks = useMemo(() => {
    const assetIds = new Set(filteredAssets.map((a) => a.id));
    return [...tasks]
      .filter((t) => assetIds.has(t.assetId))
      .sort((a, b) => b.priority.score - a.priority.score);
  }, [tasks, filteredAssets]);

  const budgetOpt = useMemo(
    () => optimizeMaintenanceBudget(tasks, Math.round(budgetLakh * 100_000)),
    [tasks, budgetLakh],
  );

  const selectedIds = useMemo(
    () => new Set(budgetOpt.selectedTasks.map((t) => t.id)),
    [budgetOpt.selectedTasks],
  );

  const selectedAsset = assets.find((a) => a.id === selectedAssetId) ?? filteredAssets[0] ?? assets[0];

  const kpis = useMemo(() => {
    const critHigh = assets.filter((a) => a.risk.level === "Critical" || a.risk.level === "High").length;
    const pendingTasks = tasks.filter((t) => t.status !== "Resolved").length;
    return {
      totalAssets: assets.length,
      critHigh,
      hotspotCount: hotspots.length,
      pendingTasks,
      utilizationPct: budgetOpt.utilizationPct,
    };
  }, [assets, tasks, hotspots.length, budgetOpt.utilizationPct]);

  const riskCounts = useMemo(() => {
    const counts: Record<RiskLevel, number> = { Critical: 0, High: 0, Medium: 0, Low: 0 };
    for (const a of assets) counts[a.risk.level]++;
    return counts;
  }, [assets]);

  return (
    <div className="h-full overflow-y-auto bg-paper">
      <div className="max-w-[1440px] mx-auto px-4 md:px-6 py-5 flex flex-col gap-5">
        {/* Header */}
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h1 className="text-xl font-semibold tracking-[-0.01em]">
              Infrastructure Risk &amp; Maintenance Decision Intelligence
            </h1>
            <p className="text-sm text-ink-2 mt-0.5">
              Geospatial hotspots, historical risk prediction, explainable priority ranking, and budget-aware scheduling.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <Link
              to="/inspection"
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-sm bg-accent text-paper text-sm font-medium hover:bg-accent-2"
            >
              <ScanSearch size={14} /> AI Photo Inspection
            </Link>
            <button
              type="button"
              onClick={resetInfraData}
              className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-sm border border-rule-2 bg-card text-xs hover:bg-paper-2"
            >
              <RotateCcw size={12} /> Reset data
            </button>
          </div>
        </div>

        {/* Module 6 KPI Strip */}
        <section className="grid grid-cols-2 md:grid-cols-5 gap-3">
          <Kpi title="Total Assets" value={String(kpis.totalAssets)} sub="Monitored corridors" />
          <Kpi title="Critical / High Risk" value={String(kpis.critHigh)} sub="Immediate attention" tone="warn" />
          <Kpi title="Geographic Hotspots" value={String(kpis.hotspotCount)} sub="Clustered risk zones" tone="accent" />
          <Kpi title="Pending Tasks" value={String(kpis.pendingTasks)} sub="Open maintenance queue" />
          <Kpi
            title="Budget Utilization"
            value={`${kpis.utilizationPct}%`}
            sub={`${inr(budgetOpt.totalSelectedCost)} of ${inr(budgetOpt.budgetInr)}`}
            tone="ok"
          />
        </section>

        {/* Filters Bar */}
        <section className="bg-card border border-rule rounded-md px-4 py-2.5 flex flex-wrap items-center gap-3">
          <span className="text-xs font-semibold text-ink-2">Filters:</span>
          <select
            value={typeFilter}
            onChange={(e) => setTypeFilter(e.target.value as InfraAssetType | "All")}
            aria-label="Filter by asset type"
            className="px-2.5 py-1 text-xs border border-rule-2 rounded-sm bg-paper"
          >
            <option value="All">All asset types</option>
            <option value="Road">Road</option>
            <option value="Drain">Drain</option>
            <option value="Streetlight">Streetlight</option>
            <option value="Bridge">Bridge</option>
          </select>
          <select
            value={riskFilter}
            onChange={(e) => setRiskFilter(e.target.value as RiskLevel | "All")}
            aria-label="Filter by risk level"
            className="px-2.5 py-1 text-xs border border-rule-2 rounded-sm bg-paper"
          >
            <option value="All">All risk levels</option>
            <option value="Critical">Critical</option>
            <option value="High">High</option>
            <option value="Medium">Medium</option>
            <option value="Low">Low</option>
          </select>
          <select
            value={hotspotFilter}
            onChange={(e) => setHotspotFilter(e.target.value)}
            aria-label="Filter by hotspot"
            className="px-2.5 py-1 text-xs border border-rule-2 rounded-sm bg-paper"
          >
            <option value="All">All hotspots</option>
            {hotspots.map((h) => (
              <option key={h} value={h}>{h}</option>
            ))}
          </select>

          <button
            type="button"
            onClick={() => setClusterHotspots((v) => !v)}
            className={`ml-auto inline-flex items-center gap-1.5 px-3 py-1 rounded-sm border text-xs font-medium ${
              clusterHotspots ? "bg-accent text-paper border-accent" : "bg-paper-2 text-ink border-rule-2"
            }`}
          >
            <Layers size={13} />
            {clusterHotspots ? "Showing Hotspot Clusters" : "Cluster Nearby Hotspots"}
          </button>
        </section>

        {/* Module 2 (Map) + Module 3 (Risk Prediction) */}
        <section className="grid grid-cols-1 lg:grid-cols-[1fr_410px] gap-4 items-start">
          <div className="flex flex-col gap-4">
            <InfraMap
              assets={filteredAssets}
              selectedAssetId={selectedAsset?.id ?? null}
              clusterHotspots={clusterHotspots}
              onSelectAsset={(id) => setSelectedAssetId(id)}
              className="h-[360px] rounded-md border border-rule overflow-hidden"
            />

            {/* Asset Risk Distribution & Insights Chart */}
            <div className="bg-card border border-rule rounded-md p-4">
              <div className="flex items-center justify-between mb-2.5">
                <h2 className="text-sm font-semibold">Network Risk Distribution &amp; Actionable Insights</h2>
                <span className="text-xs text-muted num">{assets.length} total assets</span>
              </div>
              <div className="grid grid-cols-4 gap-2">
                {(["Critical", "High", "Medium", "Low"] as RiskLevel[]).map((lvl) => {
                  const pct = assets.length > 0 ? Math.round((riskCounts[lvl] / assets.length) * 100) : 0;
                  const barColor =
                    lvl === "Critical" ? "#8C1D18" : lvl === "High" ? "#C2562A" : lvl === "Medium" ? "#DE9A4A" : "#2F6B4A";
                  return (
                    <div key={lvl} className="bg-paper p-2.5 rounded-sm border border-rule">
                      <div className="flex justify-between text-xs">
                        <span className="font-medium">{lvl}</span>
                        <span className="num font-semibold">{riskCounts[lvl]}</span>
                      </div>
                      <div className="h-1.5 bg-paper-2 rounded-[2px] mt-1.5 overflow-hidden">
                        <div className="h-full" style={{ width: `${pct}%`, background: barColor }} />
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          </div>

          {/* Right: Selected Asset Details + Risk Prediction */}
          <div className="flex flex-col gap-4">
            {selectedAsset && (
              <>
                <div className="bg-card border border-rule rounded-md p-4">
                  <div className="flex items-center justify-between text-xs text-muted">
                    <span className="num font-semibold text-ink">{selectedAsset.id} · {selectedAsset.type}</span>
                    <span className="inline-flex items-center gap-1"><Flame size={12} className="text-warn" /> {selectedAsset.hotspotCluster}</span>
                  </div>
                  <h2 className="text-md font-semibold mt-1">{selectedAsset.name}</h2>
                  <div className="text-xs text-muted mt-1 flex flex-wrap gap-x-3 gap-y-1 num">
                    <span className="inline-flex items-center gap-1">
                      <MapPin size={12} /> {selectedAsset.lonlat[1].toFixed(4)}° N, {selectedAsset.lonlat[0].toFixed(4)}° E
                    </span>
                    <span>Zone: {selectedAsset.zone}</span>
                    <span>Citizen reports: {selectedAsset.citizenReportCount}</span>
                  </div>
                  <p className="text-xs text-ink-2 mt-2">{selectedAsset.lastMaintenanceNote}</p>
                </div>
                <RiskPredictionCard asset={selectedAsset} />
              </>
            )}
          </div>
        </section>

        {/* Module 5: Budget-Aware Maintenance Optimization */}
        <section className="bg-card border border-rule rounded-md p-4">
          <div className="flex flex-wrap items-center justify-between gap-4 pb-3 border-b border-rule">
            <div>
              <h2 className="text-sm font-semibold flex items-center gap-1.5">
                <IndianRupee size={15} className="text-accent" /> Budget-Aware Maintenance Optimizer
              </h2>
              <p className="text-xs text-ink-2 mt-0.5">
                Maximizes total priority-weighted risk reduction within your available budget (value-per-rupee selection).
              </p>
            </div>
            <div className="flex items-center gap-3">
              <label htmlFor="budget-input" className="text-xs font-medium text-ink-2">
                Available Budget (₹ lakh):
              </label>
              <input
                id="budget-input"
                type="number"
                min={1}
                max={200}
                step={0.5}
                value={budgetLakh}
                onChange={(e) => setBudgetLakh(Math.max(1, Number(e.target.value)))}
                className="num w-24 px-2.5 py-1 text-sm border border-rule-2 rounded-sm bg-paper font-semibold"
              />
            </div>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-4 gap-3 mt-3 text-xs">
            <div className="bg-paper p-3 rounded-sm border border-rule">
              <div className="text-muted">Selected Tasks</div>
              <div className="num text-lg font-semibold mt-0.5">{budgetOpt.selectedTasks.length}</div>
            </div>
            <div className="bg-paper p-3 rounded-sm border border-rule">
              <div className="text-muted">Total Estimated Cost</div>
              <div className="num text-lg font-semibold mt-0.5 text-accent">{inr(budgetOpt.totalSelectedCost)}</div>
            </div>
            <div className="bg-paper p-3 rounded-sm border border-rule">
              <div className="text-muted">Remaining Budget</div>
              <div className="num text-lg font-semibold mt-0.5 text-ok">{inr(budgetOpt.remainingBudget)}</div>
            </div>
            <div className="bg-paper p-3 rounded-sm border border-rule">
              <div className="text-muted">Excluded Tasks</div>
              <div className="num text-lg font-semibold mt-0.5 text-warn">{budgetOpt.excludedTasks.length}</div>
            </div>
          </div>

          {budgetOpt.excludedTasks.length > 0 && (
            <div className="mt-3 bg-paper-2 border border-rule rounded-sm p-3">
              <div className="text-xs font-semibold text-ink mb-1.5">Excluded Tasks (Transparent Rationale)</div>
              <ul className="flex flex-col gap-1 text-xs text-ink-2">
                {budgetOpt.excludedTasks.map(({ task, reason }) => (
                  <li key={task.id} className="flex flex-wrap justify-between gap-2">
                    <span>
                      <strong className="num text-ink">{task.id}</strong> — {task.title}
                    </span>
                    <span className="text-muted">{reason}</span>
                  </li>
                ))}
              </ul>
            </div>
          )}
        </section>

        {/* Module 4 & 6: Explainable Maintenance Priority Queue & Recommended Repair Schedule */}
        <section className="bg-card border border-rule rounded-md overflow-hidden">
          <div className="px-4 py-3 border-b border-rule flex flex-wrap items-center justify-between gap-2">
            <div>
              <h2 className="text-sm font-semibold flex items-center gap-1.5">
                <Wrench size={15} className="text-accent" /> Recommended Repair Schedule &amp; Explainable Priority Queue
              </h2>
              <p className="text-xs text-muted mt-0.5">
                Ranked by damage severity, public safety, traffic, population affected, citizen evidence, and inspection age.
              </p>
            </div>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-sm">
              <thead>
                <tr className="bg-paper-2 border-b border-rule text-xs text-muted">
                  <th className="py-2.5 px-3 font-medium">Task / Asset</th>
                  <th className="py-2.5 px-3 font-medium">Priority</th>
                  <th className="py-2.5 px-3 font-medium">Budget Fit</th>
                  <th className="py-2.5 px-3 font-medium">Est. Cost (₹)</th>
                  <th className="py-2.5 px-3 font-medium">Window &amp; Dept</th>
                  <th className="py-2.5 px-3 font-medium">Lifecycle Status</th>
                </tr>
              </thead>
              <tbody>
                {filteredTasks.map((t) => {
                  const inBudget = selectedIds.has(t.id);
                  const isExp = expandedTaskId === t.id;
                  return (
                    <>
                      <tr
                        key={t.id}
                        onClick={() => {
                          setSelectedAssetId(t.assetId);
                          setExpandedTaskId(isExp ? null : t.id);
                        }}
                        className="border-b border-rule hover:bg-paper-2/60 cursor-pointer"
                      >
                        <td className="py-2.5 px-3 align-top max-w-[320px]">
                          <div className="flex items-center gap-2">
                            <span className="num text-xs font-semibold text-muted">{t.id}</span>
                            <span className="font-medium text-ink">{t.title}</span>
                          </div>
                          <div className="text-xs text-muted mt-0.5">{t.assetName} · {t.zone}</div>
                        </td>
                        <td className="py-2.5 px-3 align-top">
                          <PriorityBadge score={t.priority.score} tier={t.priority.category} />
                        </td>
                        <td className="py-2.5 px-3 align-top">
                          {t.status === "Resolved" ? (
                            <span className="inline-flex items-center gap-1 text-xs text-ok font-medium">
                              <CheckCircle2 size={12} /> Completed
                            </span>
                          ) : inBudget ? (
                            <span className="px-2 py-0.5 rounded-sm bg-[#E6F2EB] text-ok border border-ok/30 text-xs font-medium">
                              Funded
                            </span>
                          ) : (
                            <span className="px-2 py-0.5 rounded-sm bg-paper-2 text-muted border border-rule text-xs">
                              Deferred
                            </span>
                          )}
                        </td>
                        <td className="py-2.5 px-3 align-top" onClick={(e) => e.stopPropagation()}>
                          <input
                            type="number"
                            min={10000}
                            step={10000}
                            value={t.estimatedCostInr}
                            onChange={(e) => updateTaskCost(t.id, Number(e.target.value))}
                            aria-label={`Estimated cost for ${t.id}`}
                            className="num w-28 px-2 py-1 text-xs border border-rule-2 rounded-sm bg-paper"
                          />
                        </td>
                        <td className="py-2.5 px-3 align-top text-xs">
                          <div className="font-medium">{t.scheduledWindow}</div>
                          <div className="text-2xs text-muted">{t.department}</div>
                        </td>
                        <td className="py-2.5 px-3 align-top" onClick={(e) => e.stopPropagation()}>
                          <select
                            value={t.status}
                            onChange={(e) =>
                              updateTaskLifecycle(
                                t.id,
                                e.target.value as MaintenanceTaskStatus,
                                t.assignedOfficer ?? "Field Engineer",
                              )
                            }
                            aria-label={`Status for ${t.id}`}
                            className="px-2 py-1 text-xs border border-rule-2 rounded-sm bg-paper font-medium"
                          >
                            {TASK_STATUSES.map((s) => (
                              <option key={s} value={s}>{s}</option>
                            ))}
                          </select>
                        </td>
                      </tr>
                      {isExp && (
                        <tr key={`${t.id}-exp`} className="bg-paper border-b border-rule">
                          <td colSpan={6} className="px-4 py-3 text-xs">
                            <div className="font-medium text-ink">Explainable Priority Breakdown:</div>
                            <p className="text-ink-2 mt-0.5">{t.priority.explanation}</p>
                            <div className="mt-1.5 text-muted">
                              Recommended action: <span className="text-ink">{t.recommendedAction}</span> ({t.estimatedDays} crew-days)
                            </div>
                          </td>
                        </tr>
                      )}
                    </>
                  );
                })}
              </tbody>
            </table>
          </div>
        </section>
      </div>
    </div>
  );
}

function Kpi({
  title,
  value,
  sub,
  tone,
}: {
  title: string;
  value: string;
  sub: string;
  tone?: "warn" | "accent" | "ok";
}) {
  const cls =
    tone === "warn" ? "text-warn" : tone === "accent" ? "text-accent" : tone === "ok" ? "text-ok" : "text-ink";
  return (
    <div className="bg-card border border-rule rounded-md px-3.5 py-3">
      <div className="text-xs text-muted">{title}</div>
      <div className={`num text-2xl font-semibold mt-0.5 ${cls}`}>{value}</div>
      <div className="text-2xs text-ink-2 mt-0.5">{sub}</div>
    </div>
  );
}
