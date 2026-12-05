import { Download, RotateCcw, Search } from "lucide-react";
import type { MunicipalFilters, MunicipalRecordsResponse, MunicipalSource } from "../../lib/municipalApi";

export interface MunicipalFiltersBarProps {
  filters: MunicipalFilters;
  facets?: MunicipalRecordsResponse["facets"];
  profilingFacets?: {
    wards: string[];
    categories: string[];
    statuses: string[];
  };
  sources: MunicipalSource[];
  exportUrl: string;
  hasRecords: boolean;
  onChange: (patch: Partial<MunicipalFilters>) => void;
  onReset: () => void;
}

function mergeFacetOptions(a?: string[], b?: string[]): string[] {
  return Array.from(new Set([...(a ?? []), ...(b ?? [])])).filter(Boolean);
}

export function MunicipalFiltersBar({
  filters,
  facets,
  profilingFacets,
  sources,
  exportUrl,
  hasRecords,
  onChange,
  onReset,
}: MunicipalFiltersBarProps) {
  const sourceOptions = facets?.sources.length
    ? facets.sources
    : sources
        .filter((s) => !s.is_reference_only && (s.source_category ?? "external_dataset") === "external_dataset")
        .map((s) => s.source_id);
  const categoryOptions = mergeFacetOptions(facets?.categories, profilingFacets?.categories);
  const wardOptions = mergeFacetOptions(facets?.wards, profilingFacets?.wards).sort();
  const statusOptions = mergeFacetOptions(facets?.statuses, profilingFacets?.statuses);

  return (
    <section aria-label="Municipal dataset filters" className="border-b border-rule bg-paper-2 px-5 py-3 flex flex-wrap items-end gap-3">
      <div className="min-w-[190px] flex-1">
        <label htmlFor="mun-q" className="text-2xs uppercase tracking-wider text-muted block mb-1">
          Search
        </label>
        <div className="relative">
          <Search size={14} className="absolute left-2.5 top-2 text-muted" />
          <input
            id="mun-q"
            type="search"
            value={filters.q ?? ""}
            onChange={(e) => onChange({ q: e.target.value, page: 1 })}
            placeholder="Ward, category, complaint ID…"
            className="w-full pl-8 pr-2.5 py-1 text-sm border border-rule-2 rounded-sm bg-card"
          />
        </div>
      </div>

      <div>
        <label htmlFor="mun-source" className="text-2xs uppercase tracking-wider text-muted block mb-1">
          Source
        </label>
        <select
          id="mun-source"
          value={filters.source_id ?? ""}
          onChange={(e) => onChange({ source_id: e.target.value, page: 1 })}
          className="px-2.5 py-1 text-sm border border-rule-2 rounded-sm bg-card max-w-[190px]"
        >
          <option value="">All sources</option>
          {sourceOptions.map((sid) => (
            <option key={sid} value={sid}>{sid}</option>
          ))}
        </select>
      </div>

      <div>
        <label htmlFor="mun-cat" className="text-2xs uppercase tracking-wider text-muted block mb-1">
          Category
        </label>
        <select
          id="mun-cat"
          value={filters.category ?? ""}
          onChange={(e) => onChange({ category: e.target.value, page: 1 })}
          className="px-2.5 py-1 text-sm border border-rule-2 rounded-sm bg-card max-w-[160px]"
        >
          <option value="">All categories</option>
          {categoryOptions.map((c) => (
            <option key={c} value={c}>{c}</option>
          ))}
        </select>
      </div>

      <div>
        <label htmlFor="mun-ward" className="text-2xs uppercase tracking-wider text-muted block mb-1">
          Ward
        </label>
        <select
          id="mun-ward"
          value={filters.ward ?? ""}
          onChange={(e) => onChange({ ward: e.target.value, page: 1 })}
          className="px-2.5 py-1 text-sm border border-rule-2 rounded-sm bg-card max-w-[160px]"
        >
          <option value="">All wards</option>
          {wardOptions.map((w) => (
            <option key={w} value={w}>{w}</option>
          ))}
        </select>
      </div>

      <div>
        <label htmlFor="mun-status" className="text-2xs uppercase tracking-wider text-muted block mb-1">
          Status
        </label>
        <select
          id="mun-status"
          value={filters.status ?? ""}
          onChange={(e) => onChange({ status: e.target.value, page: 1 })}
          className="px-2.5 py-1 text-sm border border-rule-2 rounded-sm bg-card max-w-[140px]"
        >
          <option value="">All statuses</option>
          {statusOptions.map((st) => (
            <option key={st} value={st}>{st}</option>
          ))}
        </select>
      </div>

      <div>
        <label htmlFor="mun-from" className="text-2xs uppercase tracking-wider text-muted block mb-1">
          From
        </label>
        <input
          id="mun-from"
          type="date"
          value={filters.date_from ?? ""}
          onChange={(e) => onChange({ date_from: e.target.value, page: 1 })}
          className="px-2 py-1 text-sm border border-rule-2 rounded-sm bg-card num"
        />
      </div>

      <div>
        <label htmlFor="mun-to" className="text-2xs uppercase tracking-wider text-muted block mb-1">
          To
        </label>
        <input
          id="mun-to"
          type="date"
          value={filters.date_to ?? ""}
          onChange={(e) => onChange({ date_to: e.target.value, page: 1 })}
          className="px-2 py-1 text-sm border border-rule-2 rounded-sm bg-card num"
        />
      </div>

      <div className="flex items-center gap-2 ml-auto">
        <button
          type="button"
          onClick={onReset}
          className="inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs border border-rule-2 rounded-sm bg-card hover:bg-paper"
        >
          <RotateCcw size={12} />
          Reset
        </button>
        <a
          href={exportUrl}
          download={`municipal-records-${filters.city.toLowerCase()}.csv`}
          aria-disabled={!hasRecords}
          tabIndex={hasRecords ? undefined : -1}
          onClick={(e) => {
            if (!hasRecords) e.preventDefault();
          }}
          className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs rounded-sm font-medium ${
            hasRecords
              ? "bg-accent text-paper hover:bg-accent-2"
              : "bg-rule text-muted pointer-events-none"
          }`}
        >
          <Download size={12} />
          Export CSV
        </a>
      </div>
    </section>
  );
}
