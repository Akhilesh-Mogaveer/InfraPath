import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { BudgetOptimizerPanel } from "../components/municipal/BudgetOptimizerPanel";
import { CategoryAnalyticsPanel } from "../components/municipal/CategoryAnalyticsPanel";
import { ExecutiveOverview } from "../components/municipal/ExecutiveOverview";
import { MunicipalAnalytics } from "../components/municipal/MunicipalAnalytics";
import { MunicipalFiltersBar } from "../components/municipal/MunicipalFiltersBar";
import { MunicipalMap } from "../components/municipal/MunicipalMap";
import { OfficialReferenceCard } from "../components/municipal/OfficialReferenceCard";
import { RecordsTable } from "../components/municipal/RecordsTable";
import { RiskIntelligencePanel } from "../components/municipal/RiskIntelligencePanel";
import { SourceSidebar } from "../components/municipal/SourceSidebar";
import { StatusResolutionPanel } from "../components/municipal/StatusResolutionPanel";
import { TemporalTrendsPanel } from "../components/municipal/TemporalTrendsPanel";
import { WardAnalyticsPanel } from "../components/municipal/WardAnalyticsPanel";
import { ErrorNote } from "../components/States";
import {
  type MunicipalFilters,
  type MunicipalOptimizeParams,
  type RiskReviewDecision,
  type RiskTier,
  municipalApi,
} from "../lib/municipalApi";

const INITIAL_FILTERS = (city: string): MunicipalFilters => ({
  city,
  source_id: "",
  category: "",
  ward: "",
  status: "",
  date_from: "",
  date_to: "",
  q: "",
  page: 1,
  page_size: 25,
});

export function MunicipalData() {
  const qc = useQueryClient();
  const [filters, setFilters] = useState<MunicipalFilters>(() => INITIAL_FILTERS("Bengaluru"));
  const [includeAnomalies, setIncludeAnomalies] = useState(false);
  const [busySourceId, setBusySourceId] = useState<string | null>(null);
  const [actionNote, setActionNote] = useState<string | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);
  const [reviewingId, setReviewingId] = useState<string | null>(null);
  const [reviewNote, setReviewNote] = useState<string | null>(null);
  const [reviewError, setReviewError] = useState<string | null>(null);
  const [estimateNote, setEstimateNote] = useState<string | null>(null);
  const [estimateError, setEstimateError] = useState<string | null>(null);
  const [optParams, setOptParams] = useState<MunicipalOptimizeParams>({
    city: "Bengaluru",
    budget_inr: 500000,
    crews: 4,
    working_days: 7,
    ward_budget_cap_pct: null,
    require_verified_costs: false,
  });
  const [submittedOptParams, setSubmittedOptParams] = useState<MunicipalOptimizeParams>({
    city: "Bengaluru",
    budget_inr: 500000,
    crews: 4,
    working_days: 7,
    ward_budget_cap_pct: null,
    require_verified_costs: false,
  });

  const sources = useQuery({
    queryKey: ["municipal", "sources", filters.city],
    queryFn: () => municipalApi.sources(filters.city),
  });
  const summary = useQuery({
    queryKey: ["municipal", "summary", filters.city],
    queryFn: () => municipalApi.summary(filters.city),
  });
  const analytics = useQuery({
    queryKey: ["municipal", "analytics", filters],
    queryFn: () => municipalApi.analytics(filters),
  });
  const records = useQuery({
    queryKey: ["municipal", "records", filters],
    queryFn: () => municipalApi.records(filters),
  });
  const referenceData = useQuery({
    queryKey: ["municipal", "reference-data", filters.city],
    queryFn: () => municipalApi.referenceData(filters.city),
  });
  const profiling = useQuery({
    queryKey: ["municipal", "profiling", filters.city, filters.date_from, filters.date_to, filters.ward, filters.category, filters.status, includeAnomalies],
    queryFn: () => municipalApi.profiling({ ...filters, include_anomaly_dates: includeAnomalies }),
  });
  const risk = useQuery({
    queryKey: ["municipal", "risk", filters.city, filters.ward, filters.category],
    queryFn: () => municipalApi.risk(filters.city, filters.ward || undefined, filters.category || undefined),
  });
  const optimizer = useQuery({
    queryKey: ["municipal", "optimizer", submittedOptParams],
    queryFn: () => municipalApi.optimizeWorkPackage(submittedOptParams),
  });

  const saveEstimateMutation = useMutation({
    mutationFn: (vars: {
      problemId: string;
      estimated_cost_inr: number;
      estimated_crew_days: number;
      estimator_role: string;
    }) => {
      setEstimateNote(null);
      setEstimateError(null);
      return municipalApi.saveRepairEstimate(vars.problemId, filters.city, {
        estimated_cost_inr: vars.estimated_cost_inr,
        estimated_crew_days: vars.estimated_crew_days,
        estimator_role: vars.estimator_role,
      });
    },
    onSuccess: (res) => {
      setEstimateNote(`Saved verified municipal estimate for ${res.problem_id}.`);
      qc.invalidateQueries({ queryKey: ["municipal", "optimizer"] });
    },
    onError: (err: Error) => setEstimateError(err.message),
  });

  const reviewRiskMutation = useMutation({
    mutationFn: (vars: {
      recommendationId: string;
      decision: RiskReviewDecision;
      reason: string;
      reviewer_role: string;
      adjusted_tier?: RiskTier | null;
    }) => {
      setReviewingId(vars.recommendationId);
      setReviewNote(null);
      setReviewError(null);
      return municipalApi.reviewRiskRecommendation(vars.recommendationId, filters.city, {
        decision: vars.decision,
        reason: vars.reason,
        reviewer_role: vars.reviewer_role,
        adjusted_tier: vars.adjusted_tier,
      });
    },
    onSuccess: (res) => {
      setReviewNote(`Saved official review (${res.review.decision}) for ${res.recommendation_id}. Model scores preserved.`);
      qc.invalidateQueries({ queryKey: ["municipal", "risk"] });
    },
    onError: (err: Error) => setReviewError(err.message),
    onSettled: () => setReviewingId(null),
  });

  const refreshReferenceMutation = useMutation({
    mutationFn: (city: string) => {
      setActionNote(null);
      setActionError(null);
      return municipalApi.refreshReferenceData(city);
    },
    onSuccess: (res) => {
      const deptCount = res.departments?.length ?? 0;
      const catCount = res.categories?.length ?? 0;
      const failed = Object.values(res.sources ?? {}).filter((s) => s.status !== "ok");
      if (failed.length > 0 && deptCount === 0 && catCount === 0) {
        setActionError(`Official reference APIs failed: ${failed.map((f) => `${f.source_id}: ${f.error}`).join("; ")}`);
      } else {
        setActionNote(
          `Refreshed official reference metadata (${deptCount} departments, ${catCount} BBMP categories; not complaint records).`
        );
      }
      qc.invalidateQueries({ queryKey: ["municipal"] });
    },
    onError: (err: Error) => setActionError(err.message),
  });

  const validateMutation = useMutation({
    mutationFn: (sourceId: string) => {
      setBusySourceId(sourceId);
      setActionNote(null);
      setActionError(null);
      return municipalApi.validateSource(sourceId);
    },
    onSuccess: (res) => {
      setActionNote(
        res.approved
          ? `${res.source_id} verified (${res.sample_row_count} sample rows checked; ${res.pii_excluded_columns.length} PII columns excluded).`
          : `${res.source_id} validation ${res.validation_status}: ${res.errors.join("; ")}`
      );
      qc.invalidateQueries({ queryKey: ["municipal"] });
    },
    onError: (err: Error) => setActionError(err.message),
    onSettled: () => setBusySourceId(null),
  });

  const ingestMutation = useMutation({
    mutationFn: (sourceId: string) => {
      setBusySourceId(sourceId);
      setActionNote(null);
      setActionError(null);
      return municipalApi.ingestSource(sourceId);
    },
    onSuccess: (res) => {
      setActionNote(
        `Ingested ${res.normalized_rows} normalized records from ${res.source_id} (${res.duplicates_skipped} duplicates skipped).`
      );
      qc.invalidateQueries({ queryKey: ["municipal"] });
    },
    onError: (err: Error) => setActionError(err.message),
    onSettled: () => setBusySourceId(null),
  });

  const updateFilters = (patch: Partial<MunicipalFilters>) => {
    setFilters((prev) => ({ ...prev, ...patch }));
  };

  const handleCityChange = (city: string) => {
    setActionNote(null);
    setActionError(null);
    setReviewNote(null);
    setReviewError(null);
    setEstimateNote(null);
    setEstimateError(null);
    setIncludeAnomalies(false);
    setFilters(INITIAL_FILTERS(city));
    setOptParams((prev) => ({ ...prev, city }));
    setSubmittedOptParams((prev) => ({ ...prev, city }));
  };

  const exportUrl = municipalApi.exportCsvUrl(filters);
  const queryError =
    summary.error ||
    analytics.error ||
    records.error ||
    sources.error ||
    referenceData.error ||
    profiling.error ||
    risk.error ||
    optimizer.error;

  return (
    <div className="h-full grid grid-cols-[380px_minmax(0,1fr)] min-h-0">
      <SourceSidebar
        city={filters.city}
        onCityChange={handleCityChange}
        sources={sources.data?.items ?? []}
        loading={sources.isLoading}
        selectedSourceId={filters.source_id ?? ""}
        onSelectSource={(source_id) => updateFilters({ source_id, page: 1 })}
        onValidate={(sid) => validateMutation.mutate(sid)}
        onIngest={(sid) => ingestMutation.mutate(sid)}
        onRefreshReference={() => refreshReferenceMutation.mutate(filters.city)}
        refreshingReference={refreshReferenceMutation.isPending}
        busySourceId={busySourceId}
        actionNote={actionNote}
        actionError={actionError}
      />

      <div className="flex flex-col min-h-0 overflow-hidden">
        <div className="px-5 py-3 border-b border-rule bg-paper flex items-baseline justify-between gap-4">
          <div>
            <h2 className="text-lg font-semibold">Municipal Data Intelligence — {filters.city}</h2>
            <p className="text-xs text-ink-2">
              Official municipal connection status, verified public reference taxonomies, and historical external grievance datasets.
            </p>
          </div>
          {summary.data?.last_ingested_at && (
            <span className="text-2xs text-muted num shrink-0">
              Last ingested: {new Date(summary.data.last_ingested_at).toLocaleString()}
            </span>
          )}
        </div>

        <MunicipalFiltersBar
          filters={filters}
          facets={records.data?.facets}
          profilingFacets={profiling.data?.facets}
          sources={sources.data?.items ?? []}
          exportUrl={exportUrl}
          hasRecords={(records.data?.total ?? 0) > 0}
          onChange={updateFilters}
          onReset={() => {
            setIncludeAnomalies(false);
            setFilters(INITIAL_FILTERS(filters.city));
          }}
        />

        <div className="flex-1 overflow-y-auto p-5">
          <div className="flex flex-col gap-4">
            {queryError && (
              <ErrorNote
                error={queryError}
                onRetry={() => qc.invalidateQueries({ queryKey: ["municipal"] })}
              />
            )}

            <ExecutiveOverview
              city={filters.city}
              profiling={profiling.data}
              summary={summary.data}
              loading={profiling.isLoading}
            />

            {profiling.data && !profiling.data.empty && (
              <>
                <TemporalTrendsPanel
                  years={profiling.data.temporal.by_year}
                  months={profiling.data.temporal.by_month}
                  anomalyCount={profiling.data.temporal.anomaly_dates_count ?? 0}
                  includeAnomalies={includeAnomalies}
                  onToggleAnomalies={setIncludeAnomalies}
                  dateFrom={filters.date_from}
                  dateTo={filters.date_to}
                />

                <WardAnalyticsPanel
                  uniqueWardCount={profiling.data.wards.unique_ward_count}
                  collisionGroupCount={profiling.data.wards.collision_group_count ?? 0}
                  wards={profiling.data.wards.top_wards}
                  zones={profiling.data.wards.zones}
                  canonicalReview={profiling.data.wards.proposed_canonical_mapping_for_review}
                  selectedWard={filters.ward ?? ""}
                  onSelectWard={(ward) => updateFilters({ ward, page: 1 })}
                />

                <CategoryAnalyticsPanel
                  uniqueCategoryCount={profiling.data.categories.unique_category_count}
                  uniqueSubcategoryPairs={profiling.data.categories.unique_subcategory_pairs ?? 0}
                  categories={profiling.data.categories.categories}
                  subcategories={profiling.data.categories.top_subcategories}
                  selectedCategory={filters.category ?? ""}
                  onSelectCategory={(category) => updateFilters({ category, page: 1 })}
                />

                <StatusResolutionPanel
                  statuses={profiling.data.statuses.status_distribution}
                  groupedSummary={profiling.data.statuses.grouped_summary}
                  modes={profiling.data.statuses.grievance_modes}
                  missingStatusCount={profiling.data.statuses.missing_status_count ?? 0}
                  resolutionNote={profiling.data.statuses.resolution_note}
                  selectedStatus={filters.status ?? ""}
                  onSelectStatus={(status) => updateFilters({ status, page: 1 })}
                />
              </>
            )}

            <RiskIntelligencePanel
              city={filters.city}
              data={risk.data}
              loading={risk.isLoading}
              reviewingId={reviewingId}
              reviewError={reviewError}
              reviewNote={reviewNote}
              onSubmitReview={(recommendationId, payload) =>
                reviewRiskMutation.mutate({ recommendationId, ...payload })
              }
            />

            <BudgetOptimizerPanel
              city={filters.city}
              params={optParams}
              data={optimizer.data}
              loading={optimizer.isLoading || optimizer.isFetching}
              savingEstimate={saveEstimateMutation.isPending}
              estimateNote={estimateNote}
              estimateError={estimateError}
              onParamsChange={(patch) => setOptParams((prev) => ({ ...prev, ...patch }))}
              onOptimize={() => setSubmittedOptParams({ ...optParams, city: filters.city })}
              onSaveEstimate={(problemId, payload) =>
                saveEstimateMutation.mutate({ problemId, ...payload })
              }
            />

            <MunicipalAnalytics
              summary={summary.data}
              analytics={analytics.data}
              loading={summary.isLoading || analytics.isLoading}
            />

            <OfficialReferenceCard
              city={filters.city}
              data={referenceData.data}
              loading={referenceData.isLoading}
              refreshing={refreshReferenceMutation.isPending}
              onRefresh={() => refreshReferenceMutation.mutate(filters.city)}
            />

            <MunicipalMap
              city={filters.city}
              points={analytics.data?.geolocated_points ?? []}
              geographicNote={profiling.data?.geographic?.notes}
            />

            <RecordsTable
              data={records.data}
              loading={records.isLoading}
              onPageChange={(page) => updateFilters({ page })}
              onPageSizeChange={(page_size) => updateFilters({ page_size, page: 1 })}
            />
          </div>
        </div>
      </div>
    </div>
  );
}
