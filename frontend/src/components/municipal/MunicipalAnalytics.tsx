import { BarChart3 } from "lucide-react";
import { int } from "../../lib/format";
import type { CountBucket, MunicipalAnalytics as AnalyticsData, MunicipalSummary } from "../../lib/municipalApi";
import { Skel } from "../States";

function BarList({ title, items }: { title: string; items: CountBucket[] }) {
  const max = Math.max(1, ...items.map((i) => i.count));
  return (
    <div className="border border-rule rounded-md bg-card p-3.5">
      <h3 className="text-xs font-semibold uppercase tracking-wider text-muted">{title}</h3>
      {items.length === 0 ? (
        <p className="text-xs text-muted mt-3">No records in current filter.</p>
      ) : (
        <ul className="mt-2.5 flex flex-col gap-2">
          {items.slice(0, 6).map((item) => (
            <li key={item.label} className="text-xs">
              <div className="flex items-baseline justify-between gap-2">
                <span className="truncate text-ink">{item.label}</span>
                <span className="num text-ink-2 shrink-0">{int(item.count)}</span>
              </div>
              <div className="h-1.5 bg-paper-2 rounded-full mt-1 overflow-hidden">
                <div
                  className="h-full bg-accent rounded-full"
                  style={{ width: `${Math.max(4, Math.round((item.count / max) * 100))}%` }}
                />
              </div>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

export interface MunicipalAnalyticsProps {
  summary?: MunicipalSummary;
  analytics?: AnalyticsData;
  loading: boolean;
}

export function MunicipalAnalytics({ summary, analytics, loading }: MunicipalAnalyticsProps) {
  if (loading) {
    return (
      <div className="grid grid-cols-4 gap-3">
        <Skel h={68} />
        <Skel h={68} />
        <Skel h={68} />
        <Skel h={68} />
      </div>
    );
  }

  return (
    <section aria-label="Municipal analytics" className="flex flex-col gap-4">
      <div className="grid grid-cols-4 gap-3">
        <div className="border border-rule rounded-md bg-card px-3.5 py-2.5">
          <p className="text-2xs uppercase tracking-wider text-muted">Normalized complaints</p>
          <p className="text-xl font-semibold num mt-0.5">{int(summary?.total_records ?? 0)}</p>
        </div>
        <div className="border border-rule rounded-md bg-card px-3.5 py-2.5">
          <p className="text-2xs uppercase tracking-wider text-muted">Verified sources</p>
          <p className="text-xl font-semibold num mt-0.5">
            {summary?.verified_sources ?? 0} <span className="text-xs font-normal text-muted">/ {summary?.total_sources ?? 0}</span>
          </p>
        </div>
        <div className="border border-rule rounded-md bg-card px-3.5 py-2.5">
          <p className="text-2xs uppercase tracking-wider text-muted">Wards covered</p>
          <p className="text-xl font-semibold num mt-0.5">{int(summary?.ward_count ?? 0)}</p>
        </div>
        <div className="border border-rule rounded-md bg-card px-3.5 py-2.5">
          <p className="text-2xs uppercase tracking-wider text-muted">Geolocated records</p>
          <p className="text-xl font-semibold num mt-0.5">{int(summary?.geolocated_count ?? 0)}</p>
        </div>
      </div>

      {(!analytics || analytics.empty) ? (
        <div className="border border-dashed border-rule-2 rounded-md bg-card p-6 text-center">
          <BarChart3 size={20} className="mx-auto text-muted" />
          <h2 className="text-sm font-semibold mt-2">No ingested municipal records yet</h2>
          <p className="text-xs text-ink-2 mt-1 max-w-lg mx-auto">
            {summary?.empty_reason ??
              "Validate and ingest an approved municipal source from the sidebar to inspect analytics, ward distributions, and grievance records."}
          </p>
        </div>
      ) : (
        <>
          <div className="grid grid-cols-3 gap-3">
            <BarList title="Top grievance categories" items={analytics.by_category} />
            <BarList title="Complaint status" items={analytics.by_status} />
            <BarList title="Top wards" items={analytics.by_ward} />
          </div>

          {analytics.ward_aggregates.length > 0 && (
            <div className="border border-rule rounded-md bg-card p-3.5">
              <div className="flex items-baseline justify-between">
                <h3 className="text-xs font-semibold uppercase tracking-wider text-muted">
                  Ward-level aggregates (kept separate from complaint records)
                </h3>
                <span className="text-2xs text-muted num">{analytics.ward_aggregates.length} wards shown</span>
              </div>
              <div className="mt-2 grid grid-cols-3 gap-2">
                {analytics.ward_aggregates.slice(0, 9).map((w) => (
                  <div key={w.record_uid} className="flex items-baseline justify-between px-2.5 py-1.5 rounded-sm bg-paper text-xs">
                    <span className="truncate">{w.ward}</span>
                    <span className="num font-medium shrink-0">{int(w.complaint_count)}</span>
                  </div>
                ))}
              </div>
            </div>
          )}
        </>
      )}
    </section>
  );
}
