import { Database, Download, ShieldCheck } from "lucide-react";
import { int } from "../../lib/format";
import { type MunicipalProfilingResponse, type MunicipalSummary, municipalApi } from "../../lib/municipalApi";
import { Skel } from "../States";

export interface ExecutiveOverviewProps {
  city: string;
  profiling?: MunicipalProfilingResponse;
  summary?: MunicipalSummary;
  loading: boolean;
}

export function ExecutiveOverview({ city, profiling, summary, loading }: ExecutiveOverviewProps) {
  if (loading) {
    return (
      <div className="grid grid-cols-5 gap-3">
        <Skel h={76} />
        <Skel h={76} />
        <Skel h={76} />
        <Skel h={76} />
        <Skel h={76} />
      </div>
    );
  }

  if (!profiling || profiling.empty || !profiling.overview) {
    return (
      <section
        aria-label="Executive municipal overview"
        className="border border-dashed border-rule-2 rounded-md bg-card p-5"
      >
        <div className="flex items-center gap-2">
          <Database size={16} className="text-muted shrink-0" />
          <h3 className="text-sm font-semibold">Executive Profiling Overview — {city}</h3>
        </div>
        <p className="text-xs text-ink-2 mt-1">
          {profiling?.empty_reason ?? `No verified Phase 3 aggregate profiling dataset is available for ${city}.`}
        </p>
      </section>
    );
  }

  const ov = profiling.overview;
  const dups = ov.duplicates ?? {};
  const priv = profiling.privacy_audit;
  const geo = profiling.geographic;
  const reports = profiling.available_reports ?? [];

  return (
    <section aria-label="Executive municipal overview" className="flex flex-col gap-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h3 className="text-sm font-semibold">
            Executive Overview — Verified Full-Dataset Profile ({profiling.source_id ?? "BBMP_SAHAAYA_GRIEVANCES"})
          </h3>
          <p className="text-2xs text-ink-2">
            Read-only Phase 3 aggregates across {int(ov.total_records)} complaints ({ov.earliest_operational_date} to {ov.latest_operational_date}; {int(ov.out_of_range_dates)} out-of-range dates flagged). Controlled ingested sample preserved at {int(summary?.total_records ?? 0)} records.
          </p>
        </div>

        <span className="inline-flex items-center gap-1.5 px-2 py-1 text-2xs rounded-sm border border-[#B9D9C6] bg-[#E3EFE8] text-[#1F5135]">
          <ShieldCheck size={12} />
          Privacy verified · {priv?.total_inline_pii_hits ?? 0} inline PII hits · {priv?.excluded_pii_columns?.length ?? 0} staff cols excluded
        </span>
      </div>

      {profiling.filter_note && (
        <p className="text-2xs px-3 py-1.5 rounded-sm border border-rule bg-paper-2 text-ink-2">
          {profiling.filter_note}
        </p>
      )}

      <div className="grid grid-cols-5 gap-3">
        <div className="border border-rule rounded-md bg-card px-3.5 py-2.5">
          <p className="text-2xs uppercase tracking-wider text-muted">Total grievances</p>
          <p className="text-xl font-semibold num mt-0.5">{int(ov.total_records)}</p>
          <p className="text-2xs text-muted mt-0.5 num">
            {ov.earliest_operational_date} – {ov.latest_operational_date}
          </p>
        </div>

        <div className="border border-rule rounded-md bg-card px-3.5 py-2.5">
          <p className="text-2xs uppercase tracking-wider text-muted">Wards represented</p>
          <p className="text-xl font-semibold num mt-0.5">{int(ov.unique_ward_count)}</p>
          <p className="text-2xs text-muted mt-0.5 num">
            {int(profiling.wards.collision_group_count ?? 0)} naming collisions for review
          </p>
        </div>

        <div className="border border-rule rounded-md bg-card px-3.5 py-2.5">
          <p className="text-2xs uppercase tracking-wider text-muted">Categories / pairs</p>
          <p className="text-xl font-semibold num mt-0.5">
            {int(ov.unique_category_count)}{" "}
            <span className="text-xs font-normal text-muted">/ {int(ov.unique_subcategory_pairs)} sub</span>
          </p>
          <p className="text-2xs text-muted mt-0.5 num">
            {int(ov.unique_status_count)} reported statuses
          </p>
        </div>

        <div className="border border-rule rounded-md bg-card px-3.5 py-2.5">
          <p className="text-2xs uppercase tracking-wider text-muted">Unique complaint IDs</p>
          <p className="text-xl font-semibold num mt-0.5">{int(dups.unique_complaint_ids ?? ov.total_records)}</p>
          <p className="text-2xs text-muted mt-0.5 num">
            {int(dups.duplicate_complaint_ids ?? 0)} dupes · {int(dups.missing_complaint_ids ?? 0)} missing
          </p>
        </div>

        <div className="border border-rule rounded-md bg-card px-3.5 py-2.5">
          <p className="text-2xs uppercase tracking-wider text-muted">Coordinate coverage</p>
          <p className="text-xl font-semibold num mt-0.5">{geo?.geolocated_pct ?? 0}%</p>
          <p className="text-2xs text-muted mt-0.5">
            {int(geo?.geolocated_record_count ?? 0)} geolocated · No map coords
          </p>
        </div>
      </div>

      {reports.length > 0 && (
        <div
          aria-label="Downloadable aggregate reports"
          className="border border-rule rounded-md bg-paper-2 px-3.5 py-2.5 flex flex-wrap items-center gap-2"
        >
          <span className="text-2xs uppercase tracking-wider font-semibold text-muted mr-1">
            Aggregate Reports (ODbL · No PII):
          </span>
          {reports.map((rep) => (
            <div
              key={rep.id}
              className="inline-flex items-center gap-1 border border-rule-2 rounded-sm bg-card px-2 py-1 text-xs"
            >
              <span className="text-ink font-medium mr-1">{rep.label}</span>
              {rep.formats.map((fmt) => (
                <a
                  key={fmt}
                  href={municipalApi.profilingExportUrl(city, rep.id, fmt)}
                  download
                  className="inline-flex items-center gap-0.5 px-1.5 py-0.5 text-2xs rounded-sm bg-paper hover:bg-paper-2 border border-rule text-accent font-medium uppercase num"
                >
                  <Download size={10} />
                  {fmt}
                </a>
              ))}
            </div>
          ))}
        </div>
      )}
    </section>
  );
}
