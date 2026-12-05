import { ChevronLeft, ChevronRight } from "lucide-react";
import { int } from "../../lib/format";
import type { MunicipalRecordsResponse } from "../../lib/municipalApi";
import { Skel } from "../States";

export interface RecordsTableProps {
  data?: MunicipalRecordsResponse;
  loading: boolean;
  onPageChange: (page: number) => void;
  onPageSizeChange: (pageSize: number) => void;
}

export function RecordsTable({ data, loading, onPageChange, onPageSizeChange }: RecordsTableProps) {
  return (
    <section aria-label="Paginated municipal records" className="border border-rule rounded-md bg-card overflow-hidden">
      <div className="px-3.5 py-2.5 border-b border-rule flex items-center justify-between gap-3">
        <div>
          <h3 className="text-sm font-semibold">Complaint records</h3>
          <p className="text-2xs text-muted">
            PII columns (staff names, staff remarks, contact numbers) are excluded before storage.
          </p>
        </div>
        <div className="flex items-center gap-3 text-xs">
          <label htmlFor="mun-page-size" className="text-muted">Rows</label>
          <select
            id="mun-page-size"
            value={data?.page_size ?? 25}
            onChange={(e) => onPageSizeChange(Number(e.target.value))}
            className="px-2 py-1 border border-rule-2 rounded-sm bg-paper num"
          >
            <option value={15}>15</option>
            <option value={25}>25</option>
            <option value={50}>50</option>
          </select>
        </div>
      </div>

      {loading ? (
        <div className="p-4 flex flex-col gap-2">
          <Skel h={24} />
          <Skel h={24} />
          <Skel h={24} />
        </div>
      ) : !data || data.empty ? (
        <div className="p-6 text-center text-xs text-muted">
          No complaint-level records match the current filters.
        </div>
      ) : (
        <>
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-xs">
              <thead>
                <tr className="bg-paper-2 border-b border-rule text-2xs uppercase tracking-wider text-muted">
                  <th className="py-2 px-3 font-medium">Complaint ID</th>
                  <th className="py-2 px-3 font-medium">Date</th>
                  <th className="py-2 px-3 font-medium">Category</th>
                  <th className="py-2 px-3 font-medium">Subcategory</th>
                  <th className="py-2 px-3 font-medium">Ward</th>
                  <th className="py-2 px-3 font-medium">Status</th>
                  <th className="py-2 px-3 font-medium">Source</th>
                </tr>
              </thead>
              <tbody>
                {data.items.map((r) => (
                  <tr key={r.record_uid} className="border-b border-rule last:border-b-0 hover:bg-paper">
                    <td className="py-2 px-3 font-mono text-2xs num">{r.complaint_id ?? r.record_uid}</td>
                    <td className="py-2 px-3 num whitespace-nowrap">{r.grievance_date ?? "—"}</td>
                    <td className="py-2 px-3">{r.category}</td>
                    <td className="py-2 px-3 text-ink-2">{r.subcategory ?? "—"}</td>
                    <td className="py-2 px-3">{r.ward}</td>
                    <td className="py-2 px-3">
                      {r.status}
                      {r.ambiguous_match && (
                        <span className="ml-1.5 px-1 py-0.5 text-2xs rounded-sm bg-[#FBF2DC] text-[#7A5400] border border-[#E6CC8C]">
                          Ambiguous
                        </span>
                      )}
                    </td>
                    <td className="py-2 px-3 font-mono text-2xs text-muted">{(r.source_ids ?? [r.source_id]).join(", ")}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          <div className="px-3.5 py-2 border-t border-rule bg-paper flex items-center justify-between text-xs">
            <span className="text-muted num">
              Page {data.page} of {data.total_pages} · {int(data.total)} total records
            </span>
            <div className="flex items-center gap-1.5">
              <button
                type="button"
                disabled={data.page <= 1}
                onClick={() => onPageChange(data.page - 1)}
                className="inline-flex items-center gap-1 px-2 py-1 border border-rule-2 rounded-sm bg-card disabled:opacity-40"
              >
                <ChevronLeft size={13} />
                Prev
              </button>
              <button
                type="button"
                disabled={data.page >= data.total_pages}
                onClick={() => onPageChange(data.page + 1)}
                className="inline-flex items-center gap-1 px-2 py-1 border border-rule-2 rounded-sm bg-card disabled:opacity-40"
              >
                Next
                <ChevronRight size={13} />
              </button>
            </div>
          </div>
        </>
      )}
    </section>
  );
}
