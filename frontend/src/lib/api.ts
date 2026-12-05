import { sessionToken, useAuthStore } from "./authStore";
export type Factor = "condition" | "consequence" | "evidence" | "monsoon" | "equity";
export type Contributions = Record<Factor, number>;
export type AssetType = "road" | "drain" | "streetlight" | "water" | "building";

/** The active ledger entry behind a moved job, as the queue carries it. */
export interface Override {
  /** ledger id, OVR-0001 */
  id: string;
  from_rank: number;
  to_rank: number;
  reason: string;
  approver: string;
  author: string;
  actor_role: string;
  policy_version: number;
  created_at: string;
}

export const APPROVERS = ["Commissioner", "Executive Engineer", "Ward Engineer"] as const;

export interface QueueItem {
  rank: number;
  base_rank: number;
  asset_id: string;
  name: string;
  type: AssetType;
  zone: string;
  zone_name: string;
  priority: number;
  /** 0-100 Priority index: priority ÷ theoretical maximum × 100 */
  index: number;
  risk_class: number;
  pof: number;
  cof: number;
  E: number;
  D: number;
  Q: number;
  /** F6: drain or low-lying road in a zone whose forecast crosses the threshold */
  escalated: boolean;
  /** rank with no rain term (D = 0) */
  dry_rank: number;
  /** F3 cascade: the blocked drain that raised this road's PoF */
  cascade_from: string | null;
  contributions: Contributions;
  reason: string;
  /** reason without the equity phrase (the Planner states it once above the table) */
  reason_core: string;
  /** one-line list version: facility type, no rain clause while the rain tag shows */
  reason_short: string;
  silent_ward: boolean;
  cost_inr: number;
  crew_days: number;
  risk_reduction: number;
  job: string;
  condition: number;
  report_count: number;
  case_id: string | null;
  first_report_age_h: number | null;
  provisional: boolean;
  override: Override | null;
  lonlat: [number, number];
}

export type RainSource = "live" | "cached" | "simulated" | "unavailable" | "partial";
export interface RainDay { date: string; day: string; mm: number; zone?: string }
export interface ZoneRain {
  name: string;
  source: RainSource;
  days: RainDay[];
  max_mm: number;
  max_day: string | null;
  active: boolean;
  fetched_at?: string | null;
}
export interface Rain {
  source: RainSource;
  threshold: number;
  days: RainDay[];
  max_mm: number;
  max_day: string | null;
  active: boolean;
  zones: Record<string, ZoneRain>;
  /** shown when the forecast is cached, partial or unavailable */
  note: string | null;
}

export interface Summary {
  open_cases: number;
  reports_60d: number;
  high_risk_assets: number;
  severe_assets: number;
  assets_total: number;
  queue_size: number;
  silent_wards: { id: string; name: string; Q: number }[];
  rain: Rain;
  escalated: number;
  drains_escalated: number;
  roads_escalated: number;
  weights_version: number;
  computed_ms: number;
  version: number;
}

export interface TrustComponents {
  gps: number;
  photo: number;
  severity: number;
  reporter: number;
  time: number;
}

export interface ReportView {
  id: string;
  case_id: string;
  category: string;
  created_at: string;
  gps_accuracy_m: number | null;
  photo: boolean;
  photo_url: string | null;
  phash: string | null;
  severity: number;
  severity_conf: number;
  model: string;
  trust: number;
  components: TrustComponents;
  duplicate: boolean;
  note: string;
  snap_distance_m: number | null;
  reporter_history?: string;
}

export interface CaseInfo {
  id: string;
  asset_id: string;
  category: string;
  status: string;
  open: boolean;
  n: number;
  n_strong: number;
  sum_trust: number;
  E: number;
  first_at: string;
  last_at: string;
}

export interface AssetDetail {
  asset: Record<string, any> & { id: string; type: AssetType; zone: string; condition: number; provisional: boolean };
  name: string;
  type_label: string;
  zone_name: string;
  geometry: GeoJSON.Geometry;
  age_years: number;
  rank: number | null;
  queue_size: number;
  in_queue: boolean;
  priority: number;
  index: number;
  risk_class: number;
  pof: number;
  cof: number;
  E: number;
  D: number;
  Q: number;
  escalated: boolean;
  cascade_from: string | null;
  dry_rank: number | null;
  contributions: Contributions;
  reason: string;
  cases: CaseInfo[];
  reports: ReportView[];
  override: Override | null;
  base_rank: number | null;
}

export interface SubFactor {
  key: string;
  label: string;
  /** normalised 0-1 sub-score */
  value: number;
  weight: number | null;
  /** points added to PoF or CoF (each starts at 1) */
  points: number;
  detail: string;
}

export interface Explain {
  priority: number;
  index: number;
  risk_class: number;
  max_priority: number;
  index_formula: string;
  factors: { pof: SubFactor[]; cof: SubFactor[] };
  D_explain: string | null;
  rain: { zone: string; max_mm: number; max_day: string | null; active: boolean; source: RainSource; threshold: number };
  escalated: boolean;
  cascade_from: string | null;
  severity: number | null;
  formula: string;
  terms: Record<string, number>;
  pof_parts: Record<string, number>;
  cof_parts: Record<string, number>;
  sensitive: { kind: string | null; distance_m: number | null; name: string | null };
  contributions: Contributions;
  reason: string;
  weights_version: number;
}

export interface SimPoint {
  day: number;
  /** projected 0-100 Priority index */
  index: number;
  risk_class: number;
  condition: number;
}

export interface Simulation {
  asset_id: string;
  monsoon: boolean;
  series: SimPoint[];
  at: SimPoint;
  readouts: SimPoint[];
  assumption: { rate_per_day: number; multiplier: number; effective_rate: number; rain_applies: boolean };
  D: number;
  label: string;
}

export interface PackageJob extends Pick<QueueItem,
  "rank" | "asset_id" | "name" | "type" | "zone_name" | "priority" | "index" | "risk_class" | "reason" | "cost_inr" |
  "crew_days" | "risk_reduction" | "contributions" | "pof" | "cof" | "E" | "D" | "Q" | "override" | "job" |
  "report_count" | "lonlat" | "reason_core" | "reason_short" | "silent_ward" | "zone"> {
  risk_removed: number;
  computed_rank: number;
  /** OVR id when an override made this job must-include */
  included_by: string | null;
  escalated: boolean;
}

export interface Totals {
  jobs: number;
  cost_inr: number;
  crew_days: number;
  risk_removed: number;
}

export interface WorkPackage {
  id: string;
  budget_inr: number;
  crews: number;
  days: number;
  crew_capacity: number;
  method: string;
  solve_seconds: number;
  weights_version: number;
  weights: Weights;
  rain: Pick<Rain, "active" | "max_mm" | "max_day" | "source">;
  selected: PackageJob[];
  totals: Totals;
  fcfs: Totals & { asset_ids: string[] };
  multiplier: number | null;
  zone_cap_pct: number;
  by_zone: { zone: string; cost_inr: number; share: number }[];
  queue_risk_total: number;
  queue_size: number;
  generated_at: string;
  policy_version: number;
  must_include: Record<string, string>;
}

export interface Signoff {
  package_id: string;
  by: string;
  at: string;
  note: string;
  policy_version: number;
}

/** The latest package as the Commissioner home page shows it. */
export interface PackageBrief extends Pick<WorkPackage,
  "id" | "budget_inr" | "crews" | "days" | "crew_capacity" | "zone_cap_pct" | "method" | "solve_seconds" | "policy_version" |
  "totals" | "fcfs" | "multiplier" | "must_include" | "by_zone" | "generated_at"> {
  params: { budget_lakh: number; crews: number; days: number; actor_role?: string };
  signoff: Signoff | null;
}

export interface ZoneEquity {
  id: string;
  name: string;
  assets: number;
  reports: number;
  area_km2: number;
  mean_priority: number;
  reports_per_100_assets: number;
  risk_pct: number;
  complaint_pct: number;
  Q: number;
  silent: boolean;
}

export interface Weights {
  safety: number;
  flood: number;
  evidence: number;
  equity: number;
  cost_efficiency: number;
  /** F6: heavy-rain trigger, mm per day */
  rain_threshold_mm: number;
}

export interface PolicyVersion {
  version: number;
  label: string;
  weights: Weights;
  previous_weights: Weights | null;
  rain_threshold_mm: number | null;
  author: string;
  updated_by: string;
  note: string;
  created_at: string;
  diff: Partial<Record<keyof Weights, [number, number]>>;
  /** "Flood risk 1.00 → 1.30" */
  diff_text: string;
}

export interface Policy {
  version: number;
  weights: Weights;
  versions: PolicyVersion[];
}

/** One row of the append-only override ledger. */
export interface LedgerItem {
  id: string;
  override_id: string;
  kind: "override" | "revert";
  reverts: string | null;
  asset_id: string;
  asset_name: string;
  original_rank: number;
  new_rank: number;
  original_priority: number;
  original_index_100: number;
  policy_version: number;
  reason: string;
  approver: string;
  actor_role: string;
  package_id: string | null;
  created_at: string;
  prev_hash: string;
  entry_hash: string;
  hash_prefix: string;
  current_rank: number | null;
  active: boolean;
}

export interface LedgerCheck {
  valid: boolean;
  checked: number;
  head?: string;
  first_bad?: string;
  position?: number;
}

export interface OverrideBody {
  asset_id: string;
  to_rank: number;
  reason: string;
  approver: string;
  actor_role: string;
  package_id?: string | null;
}

export interface Meta {
  categories: { id: string; type: AssetType; radius: number; label: string }[];
  approvers: string[];
  risk_breaks: number[];
  risk_labels: string[];
  type_labels: Record<AssetType, string>;
  trust_weights: TrustComponents;
  silent_threshold: number;
  default_weights: Weights;
  zones: { id: string; name: string }[];
  backend: string;
  severity_model: string;
  stories: Record<string, any>;
  demo_mode: boolean;
  monsoon: { rain_sensitivity: Record<string, number>; default_threshold_mm: number; simulated_forecast_mm: number[] };
}

export interface PolicyPreview {
  changed: number;
  queue_size: number;
  top20_changed: number;
  entering_top20: string[];
  leaving_top20: string[];
  moves: { asset_id: string; name: string; from: number; to: number | null }[];
}

export interface SubmitResult {
  report_id: string;
  case_id: string;
  joined: boolean;
  asset_id: string;
  asset_name: string;
  asset_type: AssetType;
  provisional: boolean;
  snap: { distance_m: number | null; rule: string; radius_m: number };
  report_count: number;
  rank: number | null;
  queue_size: number;
  reason: string;
  trust: { components: TrustComponents; trust: number; duplicate: boolean };
  evidence: number;
  severity: { value: number; confidence: number; model: string };
  priority: number;
  index: number;
  risk_class: number;
  contributions: Contributions;
  zone_name: string;
}

export interface Track {
  case_id: string;
  category: string;
  category_label: string;
  status: string;
  asset_id: string;
  asset_name: string;
  zone_name: string;
  provisional: boolean;
  rank: number | null;
  queue_size: number;
  priority: number;
  index: number;
  risk_class: number;
  reason: string;
  contributions: Contributions;
  report_count: number;
  corroborating: number;
  evidence: number;
  sum_trust: number;
  first_at: string;
  last_at: string;
  reports: ReportView[];
  geometry: GeoJSON.Geometry;
}

export interface AiModelInfo {
  model_id: string;
  source_url: string;
  weights_license: string;
  supported_categories: string[];
  unsupported_categories: string[];
  published_metrics: Record<string, number>;
}

export interface AssetIntelligenceSummary {
  total_citizen_reports: number;
  independent_reports: number;
  duplicate_reports: number;
  matched_infrastructure_assets: number;
  provisional_assets: number;
  confirmed_match_reports: number;
  needs_verification_reports: number;
  unmatched_reports: number;
  manual_verification_reports: number;
  consolidated_cases: number;
  confirmed_match_cases: number;
  needs_verification_cases: number;
  average_evidence_trust: number;
  average_ai_severity: number;
  trust_formula: string;
  ai_model: string;
  ai_is_fallback: boolean;
  ai_model_info?: AiModelInfo | null;
  data_source?: string;
  is_synthetic_demo?: boolean;
}

export interface CitizenReportItem {
  id: string;
  case_id: string | null;
  asset_id: string | null;
  ward_id: string | null;
  reporter_ref: string;
  infrastructure_type: string;
  issue_category: string;
  latitude: number;
  longitude: number;
  gps_accuracy_m: number | null;
  photo_url: string | null;
  phash: string | null;
  description: string;
  ai_predicted_category: string;
  ai_confidence: number;
  ai_severity: number;
  ai_model_name: string;
  ai_verification_status: string;
  matching_status: string;
  match_distance_m: number | null;
  match_confidence: number;
  is_duplicate: boolean;
  duplicate_of_id: string | null;
  duplicate_reason: string | null;
  evidence_trust_score: number;
  submitted_at: string;
}

export interface EquityAdjustmentItem {
  ward_id: string;
  ward_name: string;
  risk_percentile: number;
  complaint_percentile: number;
  silent_ward_gap: number;
  classification: "POTENTIAL_SILENT_WARD" | "MONITOR" | "NORMAL" | "INSUFFICIENT_DATA";
  inspection_recommendation: string;
  equity_adjustment_factor: number;
  original_average_risk_score: number;
  adjusted_risk_preview: number;
  explanation: string;
}

export interface ConsolidatedCaseItem {
  case_id: string;
  asset_id: string | null;
  ward_id: string | null;
  issue_category: string;
  linked_report_ids: string[];
  number_of_reports: number;
  independent_report_count: number;
  duplicate_report_count: number;
  evidence_trust_score: number;
  ai_severity: number;
  asset_matching_status: string;
  created_timestamp: string;
  updated_timestamp: string;
  verification_status: string;
  maintenance_status: string;
}

export interface CaseEvidenceReportItem {
  report_id: string;
  reporter_ref: string;
  submitted_at: string;
  gps_reliability: number;
  image_quality: number;
  ai_confidence: number;
  independent_corroboration: number;
  evidence_trust_score: number;
  is_duplicate: boolean;
  duplicate_similarity: number;
  duplicate_reason: string | null;
  missing_evidence: string[];
  explanation: string;
  breakdown?: Record<string, { note?: string }>;
}

export interface LedgerCheckSteps {
  items: { override_id: string; kind: string; asset_id: string; expected_prev: string; prev_hash: string; stored_hash: string; recomputed_hash: string; link_ok: boolean; hash_ok: boolean }[];
  fields: string[];
}

export interface CaseEvidenceDetail {
  case_id: string;
  asset_id: string | null;
  ward_id: string | null;
  issue_category: string;
  number_of_reports: number;
  independent_report_count: number;
  duplicate_report_count: number;
  evidence_trust_score: number;
  ai_severity: number;
  asset_matching_status: string;
  verification_status: string;
  maintenance_status: string;
  formula: string;
  reports: CaseEvidenceReportItem[];
}

export interface WardEquityAnalysisItem {
  ward_id: string;
  ward_name: string;
  total_assets: number;
  average_risk_score: number;
  high_risk_asset_count: number;
  total_complaint_count: number;
  complaints_per_asset: number;
  complaints_per_100_assets: number;
  normalized_complaint_rate: number;
  risk_percentile: number;
  complaint_percentile: number;
  silent_ward_gap: number;
  classification: "POTENTIAL_SILENT_WARD" | "MONITOR" | "NORMAL" | "INSUFFICIENT_DATA";
  inspection_recommendation: string;
  explanation: string;
  has_sufficient_data: boolean;
}

export interface WardEquityAnalysisResponse {
  total_wards_analysed: number;
  potential_silent_wards_count: number;
  monitor_wards_count: number;
  insufficient_data_count: number;
  formula: string;
  disclaimer: string;
  wards: WardEquityAnalysisItem[];
}

export interface QueuePage {
  items: QueueItem[];
  total: number;
  queue_size: number;
  version: number;
  weights_version: number;
  rain_active: boolean;
  type_counts: Record<AssetType, number>;
  escalated_total: number;
}

export class ApiError extends Error {
  status: number;
  constructor(status: number, message: string) {
    super(message);
    this.status = status;
  }
}

async function req<T>(path: string, init?: RequestInit): Promise<T> {
  let res: Response;
  const token = sessionToken();
  const headers = new Headers(init?.headers);
  if (token) headers.set("Authorization", `Bearer ${token}`);
  try {
    res = await fetch(`/api${path}`, { ...init, headers });
  } catch {
    throw new ApiError(0, "The InfraPath server is not reachable. Check that the API is running on port 8011.");
  }
  if (res.status === 401 && token) useAuthStore.getState().expire();
  if (!res.ok) {
    let msg = `${res.status} ${res.statusText}`;
    try {
      const j = await res.json();
      if (typeof j.detail === "string") msg = j.detail;
      else if (Array.isArray(j.detail)) msg = j.detail.map((d: any) => d.msg).join("; ");
    } catch {
      /* not JSON */
    }
    throw new ApiError(res.status, msg);
  }
  return res.json() as Promise<T>;
}

const json = (method: string, body: unknown): RequestInit => ({
  method,
  headers: { "Content-Type": "application/json" },
  body: JSON.stringify(body),
});

export const api = {
  meta: () => req<Meta>("/meta"),
  summary: () => req<Summary>("/summary"),
  queue: (limit = 20, zone?: string, opts: { type?: AssetType | null; escalated?: boolean } = {}) =>
    req<QueuePage>(
      `/queue?limit=${limit}${zone ? `&zone=${encodeURIComponent(zone)}` : ""}${opts.type ? `&type=${opts.type}` : ""}${opts.escalated ? "&escalated=true" : ""}`,
    ),
  mapAssets: () => req<GeoJSON.FeatureCollection>("/map/assets"),
  mapScores: () => req<{ version: number; scores: Record<string, [number, number]>; in_queue: string[] }>("/map/scores"),
  mapLayers: () =>
    req<{ zones: GeoJSON.FeatureCollection; flood: GeoJSON.FeatureCollection }>(
      "/map/layers",
    ),
  asset: (id: string) => req<AssetDetail>(`/assets/${id}`),
  explain: (id: string) => req<Explain>(`/assets/${id}/explain`),
  simulate: (id: string) => req<Simulation>(`/assets/${id}/simulate`),
  optimize: (b: { budget_lakh: number; crews: number; days: number; zone_cap_pct: number; actor_role?: string }) =>
    req<WorkPackage>("/optimize", json("POST", b)),
  packages: () => req<{ items: { id: string; params: { budget_lakh: number; crews: number; days: number }; created_at: string }[] }>("/packages"),
  equity: () => req<{ threshold: number; zones: ZoneEquity[]; method: string }>("/equity"),
  policy: () => req<Policy>("/policy"),
  savePolicy: (w: Weights & { author: string; note: string }) => req<Policy>("/policy", json("PUT", w)),
  previewPolicy: (w: Weights) => req<PolicyPreview>("/policy/preview", json("POST", w)),
  overrides: (f: { asset?: string; approver?: string } = {}) =>
    req<{ items: LedgerItem[]; approvers: string[] }>(`/overrides?${new URLSearchParams(Object.entries(f).filter(([, v]) => v) as [string, string][])}`),
  latestPackage: () => req<{ package: PackageBrief | null }>("/packages/latest"),
  signoff: (id: string, b: { actor_role: string; note?: string }) =>
    req<{ ok: boolean; signoff: Signoff; message: string }>(`/packages/${id}/signoff`, json("POST", b)),
  verifyLedger: () => req<LedgerCheck>("/overrides/verify"),
  verifyLedgerSteps: () => req<LedgerCheckSteps>("/overrides/verify/steps"),
  addOverride: (b: OverrideBody) => req<{ ok: boolean; rank: number; override: LedgerItem; message: string }>("/overrides", json("POST", b)),
  revertOverride: (id: string, b: { reason: string; approver: string; actor_role: string }) =>
    req<{ ok: boolean; override: LedgerItem; message: string }>(`/overrides/${id}/revert`, json("POST", b)),
  weather: () => req<Rain>("/weather"),
  rain: (on: boolean) => req<Summary>("/demo/rain", json("POST", { on })),
  reset: () => req<{ ok: boolean; seconds: number }>("/demo/reset", { method: "POST" }),
  scripted: () => req<SubmitResult>("/demo/scripted-report", { method: "POST" }),
  submitReport: (fd: FormData) => req<SubmitResult>("/reports", { method: "POST", body: fd }),
  track: (id: string) => req<Track>(`/track/${id}`),
  intelligenceSummary: () => req<AssetIntelligenceSummary>("/evidence/summary"),
  reportsList: (limit = 25, offset = 0, duplicateOnly = false) =>
    req<{ total: number; limit: number; offset: number; items: CitizenReportItem[] }>(
      `/reports?limit=${limit}&offset=${offset}${duplicateOnly ? "&duplicate_only=true" : ""}`,
    ),
  casesList: (limit = 50, offset = 0) =>
    req<{ total: number; limit: number; offset: number; items: ConsolidatedCaseItem[] }>(
      `/cases?limit=${limit}&offset=${offset}`,
    ),
  caseEvidence: (caseId: string) => req<CaseEvidenceDetail>(`/cases/${caseId}/evidence`),
  wardEquityAnalysis: () => req<WardEquityAnalysisResponse>("/wards/equity-analysis"),
  equityAdjustment: () =>
    req<{ source: string; original_scores_preserved: boolean; adjustments: EquityAdjustmentItem[] }>(
      "/wards/equity-adjustment",
      json("POST", { records: [] }),
    ),
};

// ---------------------------------------------------------------- operations (grievances, tasks, inspections, emergencies)
export type GrievanceStatus = "Submitted" | "Under Review" | "Assigned" | "In Progress" | "Resolved" | "Rejected";
export const GRIEVANCE_STATUSES: GrievanceStatus[] = ["Submitted", "Under Review", "Assigned", "In Progress", "Resolved", "Rejected"];
export type GrievanceCategory = "Roads" | "Drainage" | "Water Supply" | "Streetlights" | "Public Safety";

export interface WorkflowEvent {
  seq?: number;
  status: string | null;
  action: string;
  actor: string;
  actor_role: string;
  department?: string | null;
  officer?: string | null;
  team?: string | null;
  note: string;
  photo_url?: string | null;
  data?: { seeded?: boolean; [k: string]: unknown } | null;
  at: string;
}

export interface Grievance {
  id: string;
  title: string;
  category: GrievanceCategory;
  server_category: string;
  department: string;
  department_id: string;
  sla_hours: number;
  status: GrievanceStatus;
  priority: "Low" | "Medium" | "High" | "Critical";
  risk_label: string;
  index: number;
  rank: number | null;
  asset_id: string;
  asset_name: string;
  zone: string;
  zone_name: string;
  lonlat: [number, number];
  report_count: number;
  corroborating: number;
  evidence: number;
  officer: string | null;
  created_at: string;
  updated_at: string;
  /** time by which a named officer should be on it */
  deadline: string;
  overdue: boolean;
  assigned_at: string | null;
  assigned_late: boolean;
  resolved_at: string | null;
  photo_url: string | null;
  after_photo_url: string | null;
  /** state of the latest proof of work: waiting to be verified, verified, or sent back */
  proof_state: ProofState | null;
  proof_id: string | null;
  escalated: boolean;
}

export interface Inspection {
  id: string;
  asset_id: string | null;
  case_id: string | null;
  file_name: string;
  phash: string | null;
  severity: number;
  confidence: number;
  model: string;
  quality: { width: number; height: number; sharpness: number; brightness: number; usable: boolean; issues: string[]; category: string };
  actor: string;
  photo_url: string | null;
  created_at: string;
}

export interface GrievanceDetail extends Grievance {
  officers: string[];
  reason: string | null;
  contributions: Contributions;
  pof: number;
  cof: number;
  history: WorkflowEvent[];
  reports: { id: string; at: string; note: string; severity: number; trust: number | null; photo_url: string | null }[];
  inspections: Inspection[];
  next_statuses: GrievanceStatus[];
  proofs: Proof[];
}

export type ProofState = "pending" | "verified" | "returned";
export interface ProofCheck { id: "quality" | "fresh" | "time" | "place"; result: "pass" | "warn" | "fail"; text: string }
export interface ProofFile {
  name: string; kind: "photo" | "document"; url: string; size: number;
  checks?: ProofCheck[]; taken_at?: string | null; lonlat?: [number, number] | null;
}
export interface Proof {
  id: string; case_id: string; state: ProofState; note: string; submitted_by: string; submitted_at: string;
  files: ProofFile[]; decided_by: string | null; decided_at: string | null; decision_note: string;
  summary?: { pass: number; warn: number; fail: number };
  submitted_by_id?: string;
  title?: string; asset_id?: string; asset_name?: string; zone_name?: string; department?: string;
  officer?: string | null; status?: GrievanceStatus; lonlat?: [number, number];
}
export interface ProofDetail extends Proof {
  before: { id: string; url: string; at: string }[];
  assigned_at: string | null;
  history: Proof[];
}

export type ComplaintStage = "received" | "checking" | "assigned" | "working" | "verifying" | "fixed";
export interface ComplaintStatus {
  ref: string; case_id: string; report: { id: string; at: string } | null;
  category: string; title: string; asset_id: string; asset_name: string; zone_name: string; lonlat: [number, number];
  department: string; sla_hours: number; status: GrievanceStatus; stage: number; stages: ComplaintStage[];
  closed_without_repair: boolean; officer: string | null; assigned_at: string | null; hours_to_assign: number | null;
  assigned_in_time: boolean | null; overdue: boolean; deadline: string; report_count: number;
  created_at: string; updated_at: string; resolved_at: string | null;
  timeline: { kind: string; text: string; status: string | null; at: string; note?: string; officer?: string | null; seeded?: boolean }[];
  proof: { state: "verified" | "pending"; at: string; photos: string[] } | null;
}

export interface GrievanceList { total: number; counts: Record<GrievanceStatus, number>; overdue: number; items: Grievance[] }

export interface GrievanceAnalytics {
  total: number;
  by_category: { category: GrievanceCategory; department: string; total: number; open: number; resolved: number; overdue: number }[];
  by_status: Record<GrievanceStatus, number>;
  open: number;
  overdue: number;
  resolved: number;
  assigned: number;
  assigned_within_sla: number;
  sla_rate: number | null;
  median_assign_hours: number | null;
  median_resolution_hours: number | null;
  daily: { date: string; reports: number }[];
  zones: { zone: string; name: string; open: number; overdue: number }[];
}

export interface Department { category: GrievanceCategory; id: string; name: string; sla_hours: number; officers: string[] }

export type TaskStatus = "Detected" | "Assigned" | "In Progress" | "Resolved";
export interface Task {
  asset_id: string;
  name: string;
  type: AssetType;
  type_label: string;
  zone_name: string;
  rank: number;
  index: number;
  risk_class: number;
  risk_label: string;
  pof: number;
  cof: number;
  E: number;
  D: number;
  Q: number;
  escalated: boolean;
  reason: string;
  job: string;
  contributions: Contributions;
  cost_inr: number;
  crew_days: number;
  report_count: number;
  case_id: string | null;
  lonlat: [number, number];
  department: string;
  officers: string[];
  status: TaskStatus;
  officer: string | null;
  history: WorkflowEvent[];
}

export type Lifecycle = "Reported" | "Verification" | "Priority Assessment" | "Team Assigned" | "Response in Progress" | "Resolved" | "Verified Closure";
export interface Team { id: string; name: string; skills: string[]; base: string; lonlat: [number, number]; crew: number; busy_with: string | null }
export interface Emergency {
  id: string;
  source: "forecast" | "registered";
  title: string;
  type: string;
  asset_id: string | null;
  location: string;
  zone_name: string;
  lonlat: [number, number];
  affected_people: number;
  description: string;
  score: number;
  breakdown: { factor: string; value: number; weight: number; points: number }[];
  created_at: string;
  rain_mm?: number;
  reported_by?: string;
  status: Lifecycle;
  team: string | null;
  severity: "Critical" | "High" | "Moderate";
  respond_by: string;
  escalation: number;
  history: WorkflowEvent[];
  next_status: Lifecycle | null;
  recommended: { team_id: string; name: string; km: number; skill_match: boolean } | null;
}
export interface EmergencyBoard {
  items: Emergency[];
  teams: Team[];
  notifications: { id: string; level: "warn" | "info"; text: string }[];
  lifecycle: Lifecycle[];
  types: string[];
  response_hours: Record<string, number>;
  rain: { active: boolean; max_mm: number; max_day: string; source: string };
}
export interface IncidentBody {
  title: string; type: string; location: string; lon: number; lat: number; description: string;
  affected_people: number; safety: number; importance: number; access: number;
}

export interface CitizenCase extends Grievance {
  my_reports: { id: string; at: string; note: string; photo_url: string | null }[];
  timeline: WorkflowEvent[];
}
export interface CitizenReports {
  user: { id: string; name: string };
  total: number;
  open: number;
  resolved: number;
  items: CitizenCase[];
  notifications: { case_id: string; text: string; at: string }[];
}

const qs = (o: Record<string, string | number | undefined | null>) =>
  Object.entries(o).filter(([, v]) => v !== undefined && v !== null && v !== "").map(([k, v]) => `${k}=${encodeURIComponent(String(v))}`).join("&");

export const ops = {
  departments: () => req<{ departments: Department[]; statuses: GrievanceStatus[] }>("/ops/departments"),
  grievances: (f: { status?: string; category?: string; q?: string; limit?: number; offset?: number } = {}) =>
    req<GrievanceList>(`/ops/grievances?${qs({ limit: 60, ...f })}`),
  grievance: (id: string) => req<GrievanceDetail>(`/ops/grievances/${id}`),
  analytics: () => req<GrievanceAnalytics>("/ops/grievances/analytics"),
  setStatus: (id: string, status: GrievanceStatus, note = "") => req<GrievanceDetail>(`/ops/grievances/${id}/status`, json("POST", { status, note })),
  assign: (id: string, officer: string, note = "") => req<GrievanceDetail>(`/ops/grievances/${id}/assign`, json("POST", { officer, note })),
  submitProof: (id: string, fd: FormData) => req<GrievanceDetail>(`/ops/grievances/${id}/proof`, { method: "POST", body: fd }),
  proofs: (state: ProofState | "all" = "pending") => req<{ counts: Record<ProofState, number>; items: Proof[] }>(`/ops/proofs?state=${state}`),
  proof: (id: string) => req<ProofDetail>(`/ops/proofs/${id}`),
  decideProof: (id: string, decision: "approve" | "reject", note = "") => req<ProofDetail>(`/ops/proofs/${id}/decision`, json("POST", { decision, note })),
  complaintStatus: (ref: string) => req<ComplaintStatus>(`/ops/status/${encodeURIComponent(ref.trim())}`),
  report: (fd: FormData) => req<SubmitResult & { grievance: Grievance }>("/ops/reports", { method: "POST", body: fd }),
  tasks: (limit = 30) => req<{ total: number; queue_size: number; counts: Record<TaskStatus, number>; items: Task[]; statuses: TaskStatus[] }>(`/ops/tasks?limit=${limit}`),
  taskStatus: (aid: string, b: { status: TaskStatus; officer?: string | null; note?: string }) =>
    req<{ ok: boolean; status: TaskStatus }>(`/ops/tasks/${aid}/status`, json("POST", b)),
  inspections: () => req<{ total: number; items: Inspection[] }>("/ops/inspections"),
  inspect: (fd: FormData) => req<Inspection>("/ops/inspections", { method: "POST", body: fd }),
  emergencies: () => req<EmergencyBoard>("/ops/emergencies"),
  registerEmergency: (b: IncidentBody) => req<Emergency>("/ops/emergencies", json("POST", b)),
  dispatch: (id: string, team_id: string) => req<Emergency>(`/ops/emergencies/${id}/assign`, json("POST", { team_id })),
  advance: (id: string, status: Lifecycle, note = "") => req<Emergency>(`/ops/emergencies/${id}/advance`, json("POST", { status, note })),
  myReports: () => req<CitizenReports>("/ops/citizen/reports"),
};
