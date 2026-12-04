import { useQuery } from "@tanstack/react-query";
import { Link, useParams } from "react-router-dom";
import { CitizenShell } from "../components/CitizenShell";
import { ContribBar, ContribLegend } from "../components/ContribBar";
import { MiniMapPicker } from "../components/MiniMapPicker";
import { RiskBadge } from "../components/RiskBadge";
import { ErrorNote, Skel } from "../components/States";
import { api } from "../lib/api";
import { ago, date, int } from "../lib/format";

function centre(g: GeoJSON.Geometry): [number, number] {
  if (g.type === "Point") return g.coordinates as [number, number];
  if (g.type === "LineString") return g.coordinates[Math.floor(g.coordinates.length / 2)] as [number, number];
  if (g.type === "Polygon") return g.coordinates[0][0] as [number, number];
  return [74.851, 12.8855];
}

export function TrackPage() {
  const { caseId = "" } = useParams();
  const t = useQuery({ queryKey: ["track", caseId], queryFn: () => api.track(caseId), refetchInterval: 30_000 });
  return (
    <CitizenShell>
      {t.isError && <div className="mt-6"><ErrorNote error={t.error} onRetry={() => t.refetch()} /></div>}
      {t.isLoading && <div className="mt-6 flex flex-col gap-3"><Skel h={20} w={120} /><Skel h={32} /><Skel h={80} /><Skel h={200} /></div>}
      {t.data && (
        <div className="mt-6">
          <p className="text-sm text-muted">Case {t.data.case_id}, {t.data.category_label.toLowerCase()}</p>
          <h1 className="text-2xl font-semibold tracking-[-0.01em] mt-1 leading-8">{t.data.asset_name}</h1>
          <p className="mt-2 inline-flex items-center gap-2 text-sm">
            <span className="inline-block size-2 rounded-full bg-ok" aria-hidden />{t.data.status}
          </p>
          <dl className="grid grid-cols-3 border-y border-rule mt-5">
            <div className="py-3"><dt className="text-sm text-muted">Queue rank</dt>
              <dd className="num text-2xl font-medium">{t.data.rank ?? "—"}<span className="text-sm text-muted font-normal">{t.data.rank ? ` of ${int(t.data.queue_size)}` : ""}</span></dd></div>
            <div className="py-3 border-l border-rule pl-4"><dt className="text-sm text-muted">Reports</dt><dd className="num text-2xl font-medium">{t.data.report_count}</dd></div>
            <div className="py-3 border-l border-rule pl-4"><dt className="text-sm text-muted">Priority</dt><dd className="mt-1"><RiskBadge priority={t.data.priority} rc={t.data.risk_class} /></dd></div>
          </dl>
          <h2 className="font-semibold mt-5">Why it is ranked here</h2>
          <p className="mt-1">{t.data.reason}</p>
          <ContribBar c={t.data.contributions} height={8} className="mt-3" />
          <ContribLegend c={t.data.contributions} className="mt-2" />
          <MiniMapPicker lonlat={centre(t.data.geometry)} interactive={false} className="w-full h-48 rounded-md border border-rule overflow-hidden mt-5" />
          <h2 className="font-semibold mt-6">Evidence on this case</h2>
          <p className="text-sm text-ink-2 mt-1">
            <span className="num">{t.data.corroborating}</span> of <span className="num">{t.data.report_count}</span> reports are high-trust.
            First reported {date(t.data.first_at)}, latest {ago(t.data.last_at)}.
          </p>
          <ul className="mt-2">
            {t.data.reports.slice(0, 10).map((r) => (
              <li key={r.id} className="flex justify-between py-2 border-b border-rule text-sm">
                <span className="num">{r.id}</span>
                <span className="text-muted">{ago(r.created_at)}</span>
                <span className="num">trust {r.trust.toFixed(2)}</span>
              </li>
            ))}
          </ul>
          <Link to="/report" className="block w-full text-center py-3 rounded-md border border-ink font-medium mt-6">Report another problem</Link>
        </div>
      )}
    </CitizenShell>
  );
}
