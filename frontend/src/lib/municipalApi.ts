import { ApiError } from "./api";

export type ValidationStatus =
  | "unverified"
  | "verified"
  | "failed"
  | "blocked"
  | "unavailable"
  | "auth_required";

export type SourceCategory = "official_connection" | "official_reference" | "external_dataset";

export interface MunicipalSource {
  source_id: string;
  city: string;
  municipality: string;
  source_name: string;
  source_page_url: string;
  data_download_url: string;
  collection_method: string;
  data_granularity: string;
  fields_or_notes: string;
  license_or_usage: string;
  csv_status: string;
  status: string;
  adapter_type: "csv" | "api" | "scrape" | "portal";
  record_kind: string;
  source_category: SourceCategory;
  source_category_label: string;
  official_or_external: "Official" | "External";
  classification: string;
  source_owner: string;
  access_type: string;
  access_limitations: string;
  is_reference_only?: boolean;
  supports_authorized_export?: boolean;
  validation_status: ValidationStatus;
  approved: boolean;
  scraping_permitted: boolean;
  override_reason: string;
  checked_at: string | null;
  http_status: number | null;
  content_type: string | null;
  license_verified: boolean;
  pii_excluded_columns: string[];
  detected_columns: string[];
  errors: string[];
  notes: string;
  record_count: number;
  last_successful_collection: string | null;
  latest_report_date: string | null;
}

export interface MunicipalSummary {
  city: string;
  empty: boolean;
  empty_reason: string | null;
  total_records: number;
  ward_aggregate_count: number;
  ward_count: number;
  category_count: number;
  geolocated_count: number;
  has_geo: boolean;
  total_sources: number;
  verified_sources: number;
  blocked_sources: number;
  unavailable_sources?: number;
  official_connections_count?: number;
  official_reference_count?: number;
  external_datasets_count?: number;
  last_ingested_at: string | null;
  checked_at: string;
}

export interface ProfilingYearPoint {
  year: string;
  count: number;
  share_pct: number;
}

export interface ProfilingMonthPoint {
  month: string;
  year: string;
  count: number;
  mom_delta: number | null;
}

export interface ProfilingWardRow {
  ward: string;
  count: number;
  share_pct?: number;
}

export interface ProfilingWardReviewRow {
  variant_a: string;
  count_a: number;
  variant_b: string;
  count_b: number;
  proposed_canonical: string;
  action: string;
  confidence: string;
  reason: string;
}

export interface ProfilingCategoryRow {
  category: string;
  count: number;
  share_pct: number;
}

export interface ProfilingSubcategoryRow {
  category: string;
  subcategory: string;
  count: number;
}

export interface ProfilingStatusRow {
  status: string;
  count: number;
  share_pct: number;
}

export interface ProfilingAvailableReport {
  id: string;
  label: string;
  formats: ("csv" | "json" | "md")[];
}

export interface MunicipalProfilingResponse {
  city: string;
  empty: boolean;
  empty_reason: string | null;
  source_id?: string | null;
  generated_at?: string | null;
  filter_note?: string | null;
  overview: {
    total_records: number;
    earliest_operational_date: string | null;
    latest_operational_date: string | null;
    earliest_raw_date: string | null;
    latest_raw_date: string | null;
    missing_dates: number;
    invalid_format_dates: number;
    out_of_range_dates: number;
    unique_ward_count: number;
    missing_ward_count: number;
    unique_category_count: number;
    unique_subcategory_pairs: number;
    unique_status_count: number;
    missing_status_count: number;
    duplicates: {
      unique_complaint_ids?: number;
      duplicate_complaint_ids?: number;
      missing_complaint_ids?: number;
      total_ward_category_date_buckets?: number;
      buckets_with_multiple_complaints?: number;
      rows_in_multi_id_buckets?: number;
      max_complaints_in_single_bucket?: number;
    };
    performance?: Record<string, number | null>;
  } | null;
  temporal: {
    include_anomaly_dates?: boolean;
    anomaly_dates_count?: number;
    filtered_month_total?: number;
    by_year: ProfilingYearPoint[];
    by_month: ProfilingMonthPoint[];
  };
  wards: {
    unique_ward_count: number;
    missing_ward_count?: number;
    collision_group_count?: number;
    top_wards: ProfilingWardRow[];
    zones: { zone: string; count: number }[];
    proposed_canonical_mapping_for_review: ProfilingWardReviewRow[];
  };
  categories: {
    unique_category_count: number;
    missing_category_count?: number;
    unique_subcategory_pairs?: number;
    categories: ProfilingCategoryRow[];
    top_subcategories: ProfilingSubcategoryRow[];
  };
  statuses: {
    unique_status_count?: number;
    missing_status_count?: number;
    status_distribution: ProfilingStatusRow[];
    full_status_distribution?: ProfilingStatusRow[];
    grouped_summary: Record<string, number>;
    grievance_modes: { mode: string; count: number }[];
    resolution_note?: string;
  };
  geographic: {
    coordinate_columns?: string[];
    geolocated_record_count?: number;
    geolocated_pct?: number;
    bengaluru_ward_boundary_files_in_repo?: string[];
    spatial_analysis_possible?: boolean;
    notes?: string;
  };
  privacy_audit: {
    excluded_pii_columns?: string[];
    retained_columns_checked?: string[];
    total_inline_pii_hits?: number;
  } | null;
  facets: {
    wards: string[];
    categories: string[];
    statuses: string[];
  };
  available_reports: ProfilingAvailableReport[];
}

export interface ReferenceDepartment {
  dept_code: string;
  full_name: string;
}

export interface ReferenceCategory {
  cat_id: number;
  name: string;
  labels: string[];
}

export interface ReferenceSourceStatus {
  source_id: string;
  url: string;
  status: "ok" | "error";
  schema_verified: boolean;
  http_status: number | null;
  item_count: number;
  last_successful_collection: string | null;
  last_checked_at: string | null;
  error: string | null;
}

export interface MunicipalReferenceData {
  city: string;
  reference_only: boolean;
  notice: string;
  departments: ReferenceDepartment[];
  categories: ReferenceCategory[];
  raw_category_entries: number;
  sources: Record<string, ReferenceSourceStatus>;
  updated_at: string | null;
}

export interface CountBucket {
  label: string;
  count: number;
}

export interface GeoPoint {
  record_uid: string;
  complaint_id: string | null;
  category: string;
  ward: string;
  status: string;
  lat: number;
  lon: number;
}

export interface WardAggregate {
  record_uid: string;
  city: string;
  municipality: string;
  source_id: string;
  ward: string;
  constituency: string | null;
  complaint_count: number;
  granularity: string;
}

export interface MunicipalAnalytics {
  city: string;
  empty: boolean;
  total_filtered: number;
  has_geo: boolean;
  geolocated_count: number;
  geolocated_points: GeoPoint[];
  by_category: CountBucket[];
  by_status: CountBucket[];
  by_ward: CountBucket[];
  by_source: CountBucket[];
  by_month: { month: string; count: number }[];
  ward_aggregates: WardAggregate[];
}

export interface MunicipalRecord {
  record_uid: string;
  city: string;
  municipality: string;
  source_id: string;
  complaint_id: string | null;
  category: string;
  subcategory: string | null;
  description?: string | null;
  location?: string | null;
  grievance_date: string | null;
  ward: string;
  status: string;
  latitude: number | null;
  longitude: number | null;
  pii_excluded: boolean;
  ambiguous_match?: boolean;
  source_ids?: string[];
}

export interface MunicipalRecordsResponse {
  city: string;
  empty: boolean;
  total: number;
  page: number;
  page_size: number;
  total_pages: number;
  has_geo: boolean;
  items: MunicipalRecord[];
  facets: {
    sources: string[];
    categories: string[];
    wards: string[];
    statuses: string[];
  };
}

export interface MunicipalFilters {
  city: string;
  source_id?: string;
  category?: string;
  ward?: string;
  status?: string;
  date_from?: string;
  date_to?: string;
  q?: string;
  page?: number;
  page_size?: number;
}

export interface ValidationResult {
  source_id: string;
  city: string;
  validation_status: ValidationStatus;
  approved: boolean;
  url: string;
  http_status: number | null;
  content_type: string | null;
  license_verified: boolean;
  detected_columns: string[];
  pii_excluded_columns: string[];
  sample_row_count: number;
  errors: string[];
  checked_at: string;
}

export interface ProfilingYearPoint {
  year: string;
  count: number;
  share_pct: number;
}

export interface ProfilingMonthPoint {
  month: string;
  year: string;
  count: number;
  mom_delta: number | null;
}

export interface ProfilingWardRow {
  ward: string;
  count: number;
  share_pct?: number;
}

export interface ProfilingWardReviewRow {
  variant_a: string;
  count_a: number;
  variant_b: string;
  count_b: number;
  proposed_canonical: string;
  action: string;
  confidence: string;
  reason: string;
}

export interface ProfilingCategoryRow {
  category: string;
  count: number;
  share_pct: number;
}

export interface ProfilingSubcategoryRow {
  category: string;
  subcategory: string;
  count: number;
}

export interface ProfilingStatusRow {
  status: string;
  count: number;
  share_pct: number;
}

export interface ProfilingAvailableReport {
  id: string;
  label: string;
  formats: ("csv" | "json" | "md")[];
}

export interface MunicipalProfilingResponse {
  city: string;
  empty: boolean;
  empty_reason: string | null;
  source_id?: string | null;
  generated_at?: string | null;
  filter_note?: string | null;
  overview: {
    total_records: number;
    earliest_operational_date: string | null;
    latest_operational_date: string | null;
    earliest_raw_date: string | null;
    latest_raw_date: string | null;
    missing_dates: number;
    invalid_format_dates: number;
    out_of_range_dates: number;
    unique_ward_count: number;
    missing_ward_count: number;
    unique_category_count: number;
    unique_subcategory_pairs: number;
    unique_status_count: number;
    missing_status_count: number;
    duplicates: {
      unique_complaint_ids?: number;
      duplicate_complaint_ids?: number;
      missing_complaint_ids?: number;
      total_ward_category_date_buckets?: number;
      buckets_with_multiple_complaints?: number;
      rows_in_multi_id_buckets?: number;
      max_complaints_in_single_bucket?: number;
    };
    performance?: Record<string, number | null>;
  } | null;
  temporal: {
    include_anomaly_dates?: boolean;
    anomaly_dates_count?: number;
    filtered_month_total?: number;
    by_year: ProfilingYearPoint[];
    by_month: ProfilingMonthPoint[];
  };
  wards: {
    unique_ward_count: number;
    missing_ward_count?: number;
    collision_group_count?: number;
    top_wards: ProfilingWardRow[];
    zones: { zone: string; count: number }[];
    proposed_canonical_mapping_for_review: ProfilingWardReviewRow[];
  };
  categories: {
    unique_category_count: number;
    missing_category_count?: number;
    unique_subcategory_pairs?: number;
    categories: ProfilingCategoryRow[];
    top_subcategories: ProfilingSubcategoryRow[];
  };
  statuses: {
    unique_status_count?: number;
    missing_status_count?: number;
    status_distribution: ProfilingStatusRow[];
    full_status_distribution?: ProfilingStatusRow[];
    grouped_summary: Record<string, number>;
    grievance_modes: { mode: string; count: number }[];
    resolution_note?: string;
  };
  geographic: {
    coordinate_columns?: string[];
    geolocated_record_count?: number;
    geolocated_pct?: number;
    bengaluru_ward_boundary_files_in_repo?: string[];
    spatial_analysis_possible?: boolean;
    notes?: string;
  };
  privacy_audit: {
    excluded_pii_columns?: string[];
    retained_columns_checked?: string[];
    total_inline_pii_hits?: number;
  } | null;
  facets: {
    wards: string[];
    categories: string[];
    statuses: string[];
  };
  available_reports: ProfilingAvailableReport[];
}

export interface IngestResult {
  source_id: string;
  city: string;
  record_kind: string;
  adapter_type: string;
  fetched_at: string;
  raw_rows: number;
  normalized_rows: number;
  duplicates_skipped: number;
  total_stored: number;
  pii_excluded_columns: string[];
}

function buildQuery(filters: MunicipalFilters): string {
  const params = new URLSearchParams();
  params.set("city", filters.city);
  if (filters.source_id) params.set("source_id", filters.source_id);
  if (filters.category) params.set("category", filters.category);
  if (filters.ward) params.set("ward", filters.ward);
  if (filters.status) params.set("status", filters.status);
  if (filters.date_from) params.set("date_from", filters.date_from);
  if (filters.date_to) params.set("date_to", filters.date_to);
  if (filters.q) params.set("q", filters.q);
  if (filters.page) params.set("page", String(filters.page));
  if (filters.page_size) params.set("page_size", String(filters.page_size));
  return params.toString();
}

async function mreq<T>(path: string, init?: RequestInit): Promise<T> {
  let res: Response;
  try {
    res = await fetch(`/api/municipal${path}`, init);
  } catch {
    throw new ApiError(0, "The InfraPath server is not reachable. Check that the API is running on port 8000.");
  }
  if (!res.ok) {
    let msg = `${res.status} ${res.statusText}`;
    try {
      const body = await res.json();
      if (typeof body.detail === "string") msg = body.detail;
    } catch {
      /* non-json error */
    }
    throw new ApiError(res.status, msg);
  }
  return res.json() as Promise<T>;
}

export const municipalApi = {
  sources: (city?: string) =>
    mreq<{
      items: MunicipalSource[];
      total: number;
      groups?: Record<SourceCategory, number>;
    }>(`/sources${city ? `?city=${encodeURIComponent(city)}` : ""}`),
  validateSource: (sourceId: string) =>
    mreq<ValidationResult>(`/sources/${encodeURIComponent(sourceId)}/validate`, { method: "POST" }),
  ingestSource: (sourceId: string) =>
    mreq<IngestResult>(`/sources/${encodeURIComponent(sourceId)}/ingest`, { method: "POST" }),
  referenceData: (city: string) =>
    mreq<MunicipalReferenceData>(`/reference-data?city=${encodeURIComponent(city)}`),
  refreshReferenceData: (city: string) =>
    mreq<MunicipalReferenceData>(`/reference-data/refresh?city=${encodeURIComponent(city)}`, { method: "POST" }),
  summary: (city: string) =>
    mreq<MunicipalSummary>(`/summary?city=${encodeURIComponent(city)}`),
  analytics: (filters: MunicipalFilters) =>
    mreq<MunicipalAnalytics>(`/analytics?${buildQuery(filters)}`),
  records: (filters: MunicipalFilters) =>
    mreq<MunicipalRecordsResponse>(`/records?${buildQuery(filters)}`),
  exportCsvUrl: (filters: MunicipalFilters) => `/api/municipal/export.csv?${buildQuery(filters)}`,
  profiling: (filters: MunicipalFilters & { include_anomaly_dates?: boolean }) => {
    const p = new URLSearchParams();
    p.set("city", filters.city);
    if (filters.date_from) p.set("date_from", filters.date_from);
    if (filters.date_to) p.set("date_to", filters.date_to);
    if (filters.ward) p.set("ward", filters.ward);
    if (filters.category) p.set("category", filters.category);
    if (filters.status) p.set("status", filters.status);
    if (filters.include_anomaly_dates) p.set("include_anomaly_dates", "true");
    return mreq<MunicipalProfilingResponse>(`/profiling?${p.toString()}`);
  },
  profilingExportUrl: (city: string, artifact: string, format: "csv" | "json" | "md") =>
    `/api/municipal/profiling/export?city=${encodeURIComponent(city)}&artifact=${encodeURIComponent(artifact)}&format=${encodeURIComponent(format)}`,
  risk: (city: string, ward?: string, category?: string) => {
    const p = new URLSearchParams();
    p.set("city", city);
    if (ward) p.set("ward", ward);
    if (category) p.set("category", category);
    return mreq<MunicipalRiskResponse>(`/risk?${p.toString()}`);
  },
  reviewRiskRecommendation: (
    recommendationId: string,
    city: string,
    body: {
      decision: RiskReviewDecision;
      reason: string;
      reviewer_role: string;
      adjusted_tier?: RiskTier | null;
    },
  ) =>
    mreq<{ ok: boolean; recommendation_id: string; review: RiskReviewRecord }>(
      `/risk/recommendations/${encodeURIComponent(recommendationId)}/review?city=${encodeURIComponent(city)}`,
      {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(body),
      },
    ),
  optimizeWorkPackage: (params: MunicipalOptimizeParams) =>
    mreq<MunicipalOptimizeResponse>("/optimizer/run", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(params),
    }),
  saveRepairEstimate: (
    problemId: string,
    city: string,
    body: {
      estimated_cost_inr: number;
      estimated_crew_days: number;
      estimator_role: string;
      notes?: string;
    },
  ) =>
    mreq<{ ok: boolean; problem_id: string }>(`/optimizer/estimates/${encodeURIComponent(problemId)}?city=${encodeURIComponent(city)}`, {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
    }),
  optimizerReportUrl: (params: MunicipalOptimizeParams) => {
    const p = new URLSearchParams();
    p.set("city", params.city);
    p.set("budget_inr", String(params.budget_inr));
    p.set("crews", String(params.crews));
    p.set("working_days", String(params.working_days));
    if (params.ward_budget_cap_pct) p.set("ward_budget_cap_pct", String(params.ward_budget_cap_pct));
    if (params.max_repairs_per_ward) p.set("max_repairs_per_ward", String(params.max_repairs_per_ward));
    if (params.include_non_infrastructure) p.set("include_non_infrastructure", "true");
    if (params.require_verified_costs) p.set("require_verified_costs", "true");
    return `/api/municipal/optimizer/report.csv?${p.toString()}`;
  },
};

export type RiskTier = "Critical" | "High" | "Moderate" | "Low";
export type RiskReviewDecision =
  | "pending_municipal_verification"
  | "approved"
  | "deferred"
  | "rejected";

export interface RiskReviewRecord {
  recommendation_id: string;
  decision: RiskReviewDecision;
  adjusted_tier: RiskTier | null;
  reason: string;
  reviewer_role: string;
  reviewed_at: string;
  history?: Omit<RiskReviewRecord, "recommendation_id" | "history">[];
}

export interface RiskRecommendation {
  rank: number;
  recommendation_id: string;
  cluster_id: string;
  ward: string;
  category: string;
  top_subcategory: string | null;
  is_infrastructure_category: boolean;
  pof: number;
  cof: number;
  risk_score: number;
  risk_tier: RiskTier;
  effective_risk_tier: RiskTier;
  verification_status: RiskReviewDecision;
  requires_municipal_verification: boolean;
  components: {
    recurrence: number;
    severity_evidence: number;
    infrastructure_criticality: number;
    environmental_exposure: number;
  };
  contributions_pct: {
    recurrence: number;
    severity_evidence: number;
    infrastructure_criticality: number;
    environmental_exposure: number;
  };
  measured_inputs: {
    distinct_complaints: number;
    is_recurring_cluster: boolean;
    active_dates: number;
    active_months: number;
    open_or_reopened: number;
    reopened: number;
    severity_keyword_hits: number;
    ambiguous_match_count: number;
    historical_archive_ward_total: number | null;
    historical_archive_category_total: number | null;
  };
  assumptions_used: {
    factor: string;
    value: number;
    is_infrastructure_category?: boolean;
    measured_signal?: boolean;
    rationale: string;
  }[];
  missing_evidence: string[];
  confidence_score: number;
  confidence_level: string;
  why_prioritized: string;
  recommended_action: string;
  source_provenance: {
    source_ids: string[];
    sample_complaint_ids: (string | null)[];
    earliest_date: string | null;
    latest_date: string | null;
  };
  official_review: RiskReviewRecord | null;
}

export interface MunicipalRiskResponse {
  city: string;
  empty: boolean;
  empty_reason: string | null;
  generated_at: string;
  methodology: {
    formula: string;
    pof_weights?: Record<string, number>;
    cof_weights?: Record<string, number>;
    predictive_claim: boolean;
    disclaimer: string;
  };
  recurrence_summary: {
    raw_input_records: number;
    deduplicated_records: number;
    duplicate_submissions_collapsed: number;
    ambiguous_records: number;
    total_clusters?: number;
    recurring_cluster_count: number;
    top_recurring_clusters?: {
      cluster_id: string;
      ward: string;
      category: string;
      distinct_complaints: number;
      active_dates: number;
      source_ids: string[];
    }[];
  };
  hotspot_summary: {
    spatial_mode: string;
    geolocated_records: number;
    total_records?: number;
    authoritative_boundaries: string[];
    coordinates_fabricated: boolean;
    limitation_note?: string | null;
    hotspots: {
      hotspot_id: string;
      spatial_mode: string;
      ward: string;
      dominant_category: string;
      distinct_complaints: number;
      category_count: number;
      latitude: number | null;
      longitude: number | null;
      geolocated: boolean;
      source_ids: string[];
    }[];
  };
  recommendations: RiskRecommendation[];
  total_recommendations?: number;
  facets: {
    wards: string[];
    categories: string[];
  };
}

export interface MunicipalOptimizeParams {
  city: string;
  budget_inr: number;
  crews: number;
  working_days: number;
  ward_budget_cap_pct?: number | null;
  max_repairs_per_ward?: number | null;
  include_non_infrastructure?: boolean;
  require_verified_costs?: boolean;
}

export type RepairCostStatus =
  | "verified_municipal_estimate"
  | "illustrative_planning_estimate"
  | "requires_municipal_estimate";

export interface WorkPackageItem {
  problem_id: string;
  ward: string;
  category: string;
  top_subcategory: string | null;
  is_infrastructure_category: boolean;
  current_risk_score: number;
  risk_tier: RiskTier;
  expected_risk_reduction: number;
  estimated_cost_inr: number | null;
  estimated_crew_days: number | null;
  cost_status: RepairCostStatus;
  cost_note: string;
  exclusion_reason?: string;
  evidence_confidence: {
    score: number;
    level: string;
  };
  source_provenance: {
    source_ids: string[];
    sample_complaint_ids: (string | null)[];
  };
  requires_municipal_approval: boolean;
  why_prioritized: string;
}

export interface AllocationSummary {
  selected_repairs: number;
  total_estimated_expenditure: number;
  remaining_budget: number;
  expected_risk_reduction: number;
  crew_days_used: number;
  crew_capacity: number;
  crew_utilization_pct: number;
  selected_ids: string[];
}

export interface MunicipalOptimizeResponse {
  city: string;
  empty: boolean;
  empty_reason: string | null;
  generated_at?: string;
  requires_municipal_approval: boolean;
  approval_notice?: string;
  cost_disclaimer?: string;
  solver?: {
    library: string;
    method: string;
    status: string;
    solve_seconds: number;
  };
  constraints: {
    budget_inr: number;
    crews: number;
    working_days: number;
    crew_capacity: number;
    ward_budget_cap_pct?: number | null;
    max_repairs_per_ward?: number | null;
    require_verified_costs?: boolean;
  };
  candidate_stats?: {
    total_eligible_candidates: number;
    verified_estimate_candidates: number;
    illustrative_estimate_candidates: number;
    missing_estimate_candidates: number;
  };
  infeasibility_notes?: string[];
  comparison: {
    optimized: AllocationSummary;
    highest_risk_first: AllocationSummary;
    first_come_first_served: AllocationSummary;
  } | null;
  selected: WorkPackageItem[];
  unselected_high_risk: WorkPackageItem[];
  missing_estimate_items: WorkPackageItem[];
}
