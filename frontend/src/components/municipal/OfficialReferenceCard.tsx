import { BookOpen, RefreshCw } from "lucide-react";
import { useState } from "react";
import type { MunicipalReferenceData } from "../../lib/municipalApi";
import { Skel } from "../States";

export interface OfficialReferenceCardProps {
  city: string;
  data?: MunicipalReferenceData;
  loading: boolean;
  refreshing: boolean;
  onRefresh: () => void;
}

export function OfficialReferenceCard({
  city,
  data,
  loading,
  refreshing,
  onRefresh,
}: OfficialReferenceCardProps) {
  const [expandedCats, setExpandedCats] = useState(false);

  if (loading) {
    return <Skel h={92} />;
  }

  const depts = data?.departments ?? [];
  const cats = data?.categories ?? [];
  const statuses = Object.values(data?.sources ?? {});
  const isBengaluru = city.trim().toLowerCase() === "bengaluru";
  const visibleCats = expandedCats ? cats : cats.slice(0, 8);

  return (
    <section
      aria-label="Official municipal reference metadata"
      className="border border-rule rounded-md bg-card p-3.5 flex flex-col gap-3"
    >
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <div className="flex items-center gap-2">
            <BookOpen size={15} className="text-accent shrink-0" />
            <h3 className="text-sm font-semibold">
              Official Reference Metadata — {city}
            </h3>
            <span className="px-1.5 py-0.5 text-2xs rounded-sm border border-rule-2 bg-paper-2 text-ink-2">
              Reference taxonomy only · Not complaint records
            </span>
          </div>
          <p className="text-xs text-ink-2 mt-1">
            {data?.notice ??
              "Official reference metadata APIs are kept separate from municipal grievance counts."}
          </p>
        </div>

        {isBengaluru && (
          <button
            type="button"
            disabled={refreshing}
            onClick={onRefresh}
            className="inline-flex items-center gap-1.5 px-2.5 py-1 text-xs border border-rule-2 rounded-sm bg-paper hover:bg-paper-2 disabled:opacity-50"
          >
            <RefreshCw size={12} className={refreshing ? "animate-spin" : ""} />
            {refreshing ? "Refreshing…" : "Refresh reference APIs"}
          </button>
        )}
      </div>

      {statuses.length > 0 && (
        <div className="grid grid-cols-2 gap-2.5">
          {statuses.map((st) => (
            <div
              key={st.source_id}
              className={`px-2.5 py-2 rounded-sm border text-xs ${
                st.status === "ok"
                  ? "border-[#B9D9C6] bg-[#E3EFE8]/50"
                  : "border-[#DFB4B1] bg-[#F8E7E6]/60"
              }`}
            >
              <div className="flex items-center justify-between gap-2">
                <span className="font-medium num">{st.source_id}</span>
                <span className={st.status === "ok" ? "text-[#1F5135]" : "text-warn"}>
                  {st.status === "ok" ? `Verified (${st.item_count} items)` : "Unavailable"}
                </span>
              </div>
              {st.error ? (
                <p className="text-2xs text-warn mt-0.5">{st.error}</p>
              ) : (
                <p className="text-2xs text-ink-2 mt-0.5">
                  Schema verified · Checked{" "}
                  {st.last_successful_collection
                    ? new Date(st.last_successful_collection).toLocaleString()
                    : "recently"}
                </p>
              )}
            </div>
          ))}
        </div>
      )}

      {isBengaluru ? (
        depts.length === 0 && cats.length === 0 ? (
          <p className="text-xs text-muted">
            No cached official reference metadata yet. Click &ldquo;Refresh reference APIs&rdquo; to query the two verified public endpoints (department list and BBMP grievance categories).
          </p>
        ) : (
          <div className="grid grid-cols-2 gap-3">
            <div className="border border-rule rounded-sm bg-paper p-2.5">
              <p className="text-2xs uppercase tracking-wider text-muted font-semibold">
                Civic Departments ({depts.length})
              </p>
              {depts.length === 0 ? (
                <p className="text-xs text-muted mt-1.5">Department reference list unavailable.</p>
              ) : (
                <div className="mt-2 flex flex-wrap gap-1.5">
                  {depts.map((d) => (
                    <span
                      key={d.dept_code}
                      className="px-2 py-0.5 text-xs border border-rule-2 rounded-sm bg-card num"
                      title={d.full_name}
                    >
                      {d.dept_code}
                    </span>
                  ))}
                </div>
              )}
            </div>

            <div className="border border-rule rounded-sm bg-paper p-2.5">
              <div className="flex items-baseline justify-between gap-2">
                <p className="text-2xs uppercase tracking-wider text-muted font-semibold">
                  BBMP Grievance Categories ({cats.length} unique · {data?.raw_category_entries ?? cats.length} entries)
                </p>
                {cats.length > 8 && (
                  <button
                    type="button"
                    onClick={() => setExpandedCats((v) => !v)}
                    className="text-2xs text-accent underline underline-offset-2"
                  >
                    {expandedCats ? "Show less" : `Show all ${cats.length}`}
                  </button>
                )}
              </div>
              {cats.length === 0 ? (
                <p className="text-xs text-muted mt-1.5">BBMP category taxonomy unavailable.</p>
              ) : (
                <ul className="mt-1.5 flex flex-wrap gap-1.5">
                  {visibleCats.map((c) => (
                    <li
                      key={c.cat_id}
                      className="px-2 py-0.5 text-xs border border-rule-2 rounded-sm bg-card"
                      title={c.labels.join(" / ")}
                    >
                      <span className="text-muted num mr-1">#{c.cat_id}</span>
                      {c.name}
                    </li>
                  ))}
                </ul>
              )}
            </div>
          </div>
        )
      ) : null}
    </section>
  );
}
