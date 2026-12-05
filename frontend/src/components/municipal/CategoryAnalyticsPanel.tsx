import { Layers } from "lucide-react";
import { int } from "../../lib/format";
import type { ProfilingCategoryRow, ProfilingSubcategoryRow } from "../../lib/municipalApi";

export interface CategoryAnalyticsPanelProps {
  uniqueCategoryCount: number;
  uniqueSubcategoryPairs: number;
  categories: ProfilingCategoryRow[];
  subcategories: ProfilingSubcategoryRow[];
  selectedCategory: string;
  onSelectCategory: (cat: string) => void;
}

export function CategoryAnalyticsPanel({
  uniqueCategoryCount,
  uniqueSubcategoryPairs,
  categories,
  subcategories,
  selectedCategory,
  onSelectCategory,
}: CategoryAnalyticsPanelProps) {
  if (categories.length === 0) {
    return (
      <section aria-label="Category and subcategory analysis" className="border border-rule rounded-md bg-card p-4">
        <div className="flex items-center gap-2">
          <Layers size={15} className="text-muted shrink-0" />
          <h3 className="text-sm font-semibold">Category &amp; Subcategory Analysis</h3>
        </div>
        <p className="text-xs text-muted mt-2">
          No category records match the current filter.
        </p>
      </section>
    );
  }

  const shownCats = categories.slice(0, 12);
  const maxCat = Math.max(1, ...shownCats.map((c) => c.count));

  return (
    <section aria-label="Category and subcategory analysis" className="border border-rule rounded-md bg-card p-4 flex flex-col gap-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <div className="flex items-center gap-2">
            <Layers size={15} className="text-accent shrink-0" />
            <h3 className="text-sm font-semibold">Category &amp; Subcategory Analysis</h3>
          </div>
          <p className="text-2xs text-ink-2 mt-0.5 num">
            {int(uniqueCategoryCount)} categories · {int(uniqueSubcategoryPairs)} (category, subcategory) pairs (exact raw labels preserved)
          </p>
        </div>
      </div>

      <div className="grid grid-cols-2 gap-4 items-start">
        <div className="border border-rule rounded-sm bg-paper p-3">
          <p className="text-2xs uppercase tracking-wider font-semibold text-muted mb-2">
            {selectedCategory ? `Selected category: ${selectedCategory}` : "Top complaint categories (click to filter)"}
          </p>
          <ul className="flex flex-col gap-1.5">
            {shownCats.map((c) => {
              const active = selectedCategory.toLowerCase() === c.category.toLowerCase();
              return (
                <li key={c.category} className="text-xs">
                  <button
                    type="button"
                    onClick={() => onSelectCategory(active ? "" : c.category)}
                    className={`w-full text-left rounded-xs px-1 py-0.5 transition-colors ${
                      active ? "bg-accent/10 text-accent font-medium" : "hover:bg-paper-2"
                    }`}
                  >
                    <div className="flex items-baseline justify-between gap-2">
                      <span className="truncate">{c.category}</span>
                      <span className="num text-ink-2 shrink-0">
                        {int(c.count)} <span className="text-2xs text-muted">({c.share_pct}%)</span>
                      </span>
                    </div>
                    <div className="h-1.5 bg-paper-2 rounded-full mt-0.5 overflow-hidden">
                      <div
                        className={`h-full rounded-full ${active ? "bg-ink" : "bg-accent"}`}
                        style={{ width: `${Math.max(3, Math.round((c.count / maxCat) * 100))}%` }}
                      />
                    </div>
                  </button>
                </li>
              );
            })}
          </ul>
        </div>

        <div className="border border-rule rounded-sm bg-paper p-3">
          <p className="text-2xs uppercase tracking-wider font-semibold text-muted mb-2">
            Top subcategories ({subcategories.length} shown)
          </p>
          {subcategories.length === 0 ? (
            <p className="text-xs text-muted">
              No entries in the top-40 subcategory index match this category filter.
            </p>
          ) : (
            <div className="max-h-72 overflow-y-auto">
              <table className="w-full text-left border-collapse text-xs">
                <thead>
                  <tr className="border-b border-rule text-2xs uppercase tracking-wider text-muted">
                    <th className="py-1 pr-2">Subcategory</th>
                    <th className="py-1 px-2">Category</th>
                    <th className="py-1 pl-2 text-right">Count</th>
                  </tr>
                </thead>
                <tbody>
                  {subcategories.slice(0, 15).map((s) => (
                    <tr key={`${s.category}-${s.subcategory}`} className="border-b border-rule/50 last:border-b-0">
                      <td className="py-1 pr-2 font-medium text-ink">{s.subcategory}</td>
                      <td className="py-1 px-2 text-ink-2">{s.category}</td>
                      <td className="py-1 pl-2 text-right num">{int(s.count)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      </div>
    </section>
  );
}
