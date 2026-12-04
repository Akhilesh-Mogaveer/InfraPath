import type {
  BudgetOptimizationResult,
  DamageClass,
  DetectionBox,
  HistoricalObservation,
  InspectionResult,
  MaintenancePriority,
  MaintenancePriorityBreakdown,
  MaintenanceTask,
  RiskAssessment,
  RiskLevel,
} from "./infraTypes";

/**
 * Modular Vision Model Adapter interface.
 * Designed so a real YOLO object-detection + OpenCV segmentation service can be plugged in
 * without changing UI components.
 */
export interface VisionModelAdapter {
  readonly mode: "Mock / Demonstration" | "Live YOLO + OpenCV";
  analyzePhoto: (input: {
    assetId: string;
    fileName: string;
    fileSizeBytes: number;
    photoUrl: string;
  }) => Promise<InspectionResult>;
}

const DAMAGE_POOL: { label: DamageClass; minSev: number; maxSev: number }[] = [
  { label: "Pothole", minSev: 3, maxSev: 5 },
  { label: "Alligator Cracking", minSev: 3, maxSev: 4 },
  { label: "Longitudinal Crack", minSev: 2, maxSev: 4 },
  { label: "Surface Raveling", minSev: 2, maxSev: 3 },
  { label: "Edge Break", minSev: 3, maxSev: 4 },
];

/**
 * Demonstration / Mock Vision Inspector (NOT a real YOLO prediction).
 * Generates deterministic bounding-box detections from filename/size heuristics for UI testing.
 */
export const mockVisionAdapter: VisionModelAdapter = {
  mode: "Mock / Demonstration",
  async analyzePhoto({ assetId, fileName, fileSizeBytes, photoUrl }) {
    const lower = fileName.toLowerCase();
    const detections: DetectionBox[] = [];

    if (lower.includes("pothole") || lower.includes("crater") || lower.includes("sample")) {
      detections.push({
        id: "det-1",
        label: "Pothole",
        confidence: 0.91,
        severityScore: 4,
        bbox: { x: 24, y: 38, w: 38, h: 28 },
      });
      detections.push({
        id: "det-2",
        label: "Alligator Cracking",
        confidence: 0.83,
        severityScore: 3,
        bbox: { x: 58, y: 52, w: 26, h: 22 },
      });
    } else if (lower.includes("crack")) {
      detections.push({
        id: "det-1",
        label: "Longitudinal Crack",
        confidence: 0.88,
        severityScore: 3,
        bbox: { x: 18, y: 30, w: 54, h: 18 },
      });
      detections.push({
        id: "det-2",
        label: "Surface Raveling",
        confidence: 0.79,
        severityScore: 2,
        bbox: { x: 40, y: 60, w: 32, h: 20 },
      });
    } else {
      const seed = (fileName.length + fileSizeBytes) % DAMAGE_POOL.length;
      const primary = DAMAGE_POOL[seed];
      const secondary = DAMAGE_POOL[(seed + 2) % DAMAGE_POOL.length];
      detections.push({
        id: "det-1",
        label: primary.label,
        confidence: 0.86,
        severityScore: primary.maxSev,
        bbox: { x: 22, y: 34, w: 36, h: 26 },
      });
      detections.push({
        id: "det-2",
        label: secondary.label,
        confidence: 0.77,
        severityScore: secondary.minSev,
        bbox: { x: 56, y: 55, w: 25, h: 20 },
      });
    }

    const overallSeverity = Math.max(...detections.map((d) => d.severityScore));
    const overallConfidence = Number(
      (detections.reduce((s, d) => s + d.confidence, 0) / detections.length).toFixed(2),
    );

    return {
      id: `INSP-${Math.floor(1000 + Math.random() * 9000)}`,
      assetId,
      inspectedAt: new Date().toISOString(),
      fileName,
      photoUrl,
      detections,
      overallSeverity,
      overallConfidence,
      summary: `Simulated inspection detected ${detections.length} surface defect${detections.length > 1 ? "s" : ""} (${detections.map((d) => d.label).join(", ")}).`,
      modelMode: "Mock / Demonstration",
      adapterTarget: "YOLO-v8 + OpenCV (Future Endpoint)",
    };
  },
};

function scoreToRiskLevel(score: number): RiskLevel {
  if (score >= 78) return "Critical";
  if (score >= 58) return "High";
  if (score >= 35) return "Medium";
  return "Low";
}

/**
 * Infrastructure Risk Prediction Engine (Module 3).
 * Only outputs future deterioration projections when >= 3 historical observations exist.
 */
export function assessInfrastructureRisk(input: {
  conditionScore: number; // 0..100
  trafficDaily: number;
  pastFailures: number;
  citizenReportCount: number;
  historicalObservations: HistoricalObservation[];
}): RiskAssessment {
  const conditionRisk = Math.round(((100 - input.conditionScore) / 100) * 50); // 0..50
  const trafficRisk = Math.min(25, Math.round((input.trafficDaily / 25_000) * 25)); // 0..25
  const historyRisk = Math.min(15, input.pastFailures * 5); // 0..15
  const evidenceRisk = Math.min(10, input.citizenReportCount * 3); // 0..10

  const score = Math.min(100, conditionRisk + trafficRisk + historyRisk + evidenceRisk);
  const level = scoreToRiskLevel(score);

  const contributingFactors = [
    { label: "Current structural condition", impact: `${input.conditionScore}/100 (+${conditionRisk} risk pts)` },
    { label: "Daily traffic / usage load", impact: `${input.trafficDaily.toLocaleString("en-IN")}/day (+${trafficRisk} risk pts)` },
    { label: "Historical failure record", impact: `${input.pastFailures} past failure${input.pastFailures === 1 ? "" : "s"} (+${historyRisk} risk pts)` },
    { label: "Corroborated citizen reports", impact: `${input.citizenReportCount} report${input.citizenReportCount === 1 ? "" : "s"} (+${evidenceRisk} risk pts)` },
  ];

  const hasSufficientHistory = input.historicalObservations.length >= 3;
  if (!hasSufficientHistory) {
    return {
      level,
      score,
      contributingFactors,
      hasSufficientHistory: false,
      historyNote: `Only ${input.historicalObservations.length} historical observation${input.historicalObservations.length === 1 ? "" : "s"} on file (minimum 3 required for deterioration forecasting). Displaying current risk assessment only.`,
    };
  }

  // Compute linear degradation rate from historical observations
  const sorted = [...input.historicalObservations].sort(
    (a, b) => new Date(a.date).getTime() - new Date(b.date).getTime(),
  );
  const first = sorted[0];
  const last = sorted[sorted.length - 1];
  const daysSpan = Math.max(30, (new Date(last.date).getTime() - new Date(first.date).getTime()) / 86_400_000);
  const dropPerDay = Math.max(0.04, (first.conditionScore - last.conditionScore) / daysSpan);

  const proj30 = Math.max(5, Math.round(input.conditionScore - dropPerDay * 30));
  const proj60 = Math.max(5, Math.round(input.conditionScore - dropPerDay * 60));
  const proj90 = Math.max(5, Math.round(input.conditionScore - dropPerDay * 90));
  const proj90Score = Math.min(100, Math.round(((100 - proj90) / 100) * 50) + trafficRisk + historyRisk + evidenceRisk);

  return {
    level,
    score,
    contributingFactors,
    hasSufficientHistory: true,
    projected30dCondition: proj30,
    projected60dCondition: proj60,
    projected90dCondition: proj90,
    projectedRiskLevel: scoreToRiskLevel(proj90Score),
    historyNote: `Forecast derived from ${sorted.length} historical observations (avg degradation ${(dropPerDay * 30).toFixed(1)} pts / 30 days).`,
  };
}

/**
 * Explainable Maintenance Priority Engine (Module 4).
 * Uses: damage severity, public safety risk, traffic/usage, population affected,
 * citizen evidence, and time since last inspection.
 */
export function calculateMaintenancePriority(input: {
  damageSeverity: number; // 1..5
  publicSafetyRisk: number; // 1..5
  trafficDaily: number;
  populationAffected: number;
  citizenEvidenceScore: number; // 0..1
  citizenReportCount: number;
  lastInspectionDays: number;
}): MaintenancePriority {
  const damageSeverity = Math.round((Math.min(5, Math.max(1, input.damageSeverity)) / 5) * 25);
  const publicSafetyRisk = Math.round((Math.min(5, Math.max(1, input.publicSafetyRisk)) / 5) * 20);
  const trafficUsage = Math.min(15, Math.round((input.trafficDaily / 22_000) * 15));
  const populationAffected = Math.min(15, Math.round((input.populationAffected / 18_000) * 15));
  const citizenEvidence = Math.min(
    15,
    Math.round(input.citizenEvidenceScore * 10 + Math.min(5, input.citizenReportCount * 1.5)),
  );
  const timeSinceInspection = Math.min(10, Math.round((input.lastInspectionDays / 180) * 10));

  const breakdown: MaintenancePriorityBreakdown = {
    damageSeverity,
    publicSafetyRisk,
    trafficUsage,
    populationAffected,
    citizenEvidence,
    timeSinceInspection,
  };

  const score = Math.min(
    100,
    damageSeverity + publicSafetyRisk + trafficUsage + populationAffected + citizenEvidence + timeSinceInspection,
  );
  const category = scoreToRiskLevel(score);

  const explanation = `Priority ${score}/100 (${category}): damage ${input.damageSeverity}/5 (+${damageSeverity}), safety risk ${input.publicSafetyRisk}/5 (+${publicSafetyRisk}), traffic ${input.trafficDaily.toLocaleString("en-IN")}/day (+${trafficUsage}), ${input.populationAffected.toLocaleString("en-IN")} residents (+${populationAffected}), ${input.citizenReportCount} citizen report(s) (+${citizenEvidence}), ${input.lastInspectionDays}d since inspection (+${timeSinceInspection}).`;

  return { score, category, breakdown, explanation };
}

/**
 * Budget-Aware Maintenance Optimization (Module 5).
 * Transparent value-per-rupee optimizer over open (non-resolved) tasks.
 */
export function optimizeMaintenanceBudget(
  tasks: MaintenanceTask[],
  budgetInr: number,
): BudgetOptimizationResult {
  const openTasks = tasks.filter((t) => t.status !== "Resolved");
  const sorted = [...openTasks].sort((a, b) => {
    const ratioA = a.priority.score / Math.max(1, a.estimatedCostInr / 100_000);
    const ratioB = b.priority.score / Math.max(1, b.estimatedCostInr / 100_000);
    return ratioB - ratioA;
  });

  const selectedTasks: MaintenanceTask[] = [];
  const excludedTasks: { task: MaintenanceTask; reason: string }[] = [];
  let spent = 0;

  for (const task of sorted) {
    if (spent + task.estimatedCostInr <= budgetInr) {
      selectedTasks.push(task);
      spent += task.estimatedCostInr;
    } else {
      const remaining = Math.max(0, budgetInr - spent);
      const ratio = (task.priority.score / Math.max(1, task.estimatedCostInr / 100_000)).toFixed(1);
      excludedTasks.push({
        task,
        reason: `Estimated cost ₹${(task.estimatedCostInr / 100_000).toFixed(1)}L exceeds remaining budget ₹${(remaining / 100_000).toFixed(1)}L (efficiency ${ratio} pts/₹L).`,
      });
    }
  }

  selectedTasks.sort((a, b) => b.priority.score - a.priority.score);

  return {
    budgetInr,
    selectedTasks,
    excludedTasks,
    totalSelectedCost: spent,
    remainingBudget: Math.max(0, budgetInr - spent),
    utilizationPct: budgetInr > 0 ? Math.round((spent / budgetInr) * 100) : 0,
    totalPriorityValue: selectedTasks.reduce((s, t) => s + t.priority.score, 0),
  };
}
