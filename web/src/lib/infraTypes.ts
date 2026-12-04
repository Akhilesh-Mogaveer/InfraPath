export type InfraAssetType = "Road" | "Drain" | "Streetlight" | "Bridge";

export type RiskLevel = "Critical" | "High" | "Medium" | "Low";

export type MaintenanceTaskStatus = "Detected" | "Assigned" | "In Progress" | "Resolved";

export type DamageClass =
  | "Pothole"
  | "Longitudinal Crack"
  | "Alligator Cracking"
  | "Surface Raveling"
  | "Edge Break";

export interface DetectionBox {
  id: string;
  label: DamageClass;
  confidence: number; // 0..1
  severityScore: number; // 1..5
  /** Normalized 0..100 percentages for overlay rendering */
  bbox: { x: number; y: number; w: number; h: number };
}

export interface InspectionResult {
  id: string;
  assetId: string;
  inspectedAt: string;
  fileName: string;
  photoUrl: string;
  detections: DetectionBox[];
  overallSeverity: number; // 1..5
  overallConfidence: number; // 0..1
  summary: string;
  modelMode: "Mock / Demonstration";
  adapterTarget: "YOLO-v8 + OpenCV (Future Endpoint)";
}

export interface HistoricalObservation {
  date: string;
  conditionScore: number; // 0..100
  note: string;
}

export interface RiskAssessment {
  level: RiskLevel;
  score: number; // 0..100
  contributingFactors: { label: string; impact: string }[];
  hasSufficientHistory: boolean;
  projected30dCondition?: number;
  projected60dCondition?: number;
  projected90dCondition?: number;
  projectedRiskLevel?: RiskLevel;
  historyNote: string;
}

export interface MaintenancePriorityBreakdown {
  damageSeverity: number; // 0..25
  publicSafetyRisk: number; // 0..20
  trafficUsage: number; // 0..15
  populationAffected: number; // 0..15
  citizenEvidence: number; // 0..15
  timeSinceInspection: number; // 0..10
}

export interface MaintenancePriority {
  score: number; // 0..100
  category: RiskLevel;
  breakdown: MaintenancePriorityBreakdown;
  explanation: string;
}

export interface InfraAsset {
  id: string;
  name: string;
  type: InfraAssetType;
  zone: string;
  hotspotCluster: string;
  lonlat: [number, number];
  conditionScore: number; // 0..100 (100 = best)
  trafficDaily: number;
  populationAffected: number;
  lastInspectionDays: number;
  pastFailures: number;
  lastMaintenanceNote: string;
  historicalObservations: HistoricalObservation[];
  linkedGrievanceIds: string[];
  citizenReportCount: number;
  citizenEvidenceScore: number; // 0..1
  inspections: InspectionResult[];
  risk: RiskAssessment;
}

export interface MaintenanceTask {
  id: string;
  assetId: string;
  assetName: string;
  assetType: InfraAssetType;
  zone: string;
  hotspotCluster: string;
  title: string;
  recommendedAction: string;
  department: string;
  assignedOfficer: string | null;
  status: MaintenanceTaskStatus;
  estimatedCostInr: number;
  estimatedDays: number;
  damageSeverity: number; // 1..5
  publicSafetyRisk: number; // 1..5
  priority: MaintenancePriority;
  createdAt: string;
  updatedAt: string;
  scheduledWindow: string;
}

export interface BudgetOptimizationResult {
  budgetInr: number;
  selectedTasks: MaintenanceTask[];
  excludedTasks: { task: MaintenanceTask; reason: string }[];
  totalSelectedCost: number;
  remainingBudget: number;
  utilizationPct: number;
  totalPriorityValue: number;
}
