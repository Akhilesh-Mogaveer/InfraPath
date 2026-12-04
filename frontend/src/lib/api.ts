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
  "report_count" | "lonlat" | "reason_core" | "silent_ward" | "zone"> {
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
  try {
    res = await fetch(`/api${path}`, init);
  } catch {
    throw new ApiError(0, "The InfraPath server is not reachable. Check that the API is running on port 8000.");
  }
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
    req<{ zones: GeoJSON.FeatureCollection; borders: GeoJSON.FeatureCollection; pois: GeoJSON.FeatureCollection; flood: GeoJSON.FeatureCollection }>(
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
  verifyLedger: () => req<LedgerCheck>("/overrides/verify"),
  addOverride: (b: OverrideBody) => req<{ ok: boolean; rank: number; override: LedgerItem; message: string }>("/overrides", json("POST", b)),
  revertOverride: (id: string, b: { reason: string; approver: string; actor_role: string }) =>
    req<{ ok: boolean; override: LedgerItem; message: string }>(`/overrides/${id}/revert`, json("POST", b)),
  weather: () => req<Rain>("/weather"),
  rain: (on: boolean) => req<Summary>("/demo/rain", json("POST", { on })),
  reset: () => req<{ ok: boolean; seconds: number }>("/demo/reset", { method: "POST" }),
  scripted: () => req<SubmitResult>("/demo/scripted-report", { method: "POST" }),
  submitReport: (fd: FormData) => req<SubmitResult>("/reports", { method: "POST", body: fd }),
  track: (id: string) => req<Track>(`/track/${id}`),
};
