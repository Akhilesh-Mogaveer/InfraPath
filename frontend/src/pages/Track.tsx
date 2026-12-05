/** The public case tracker: where a case stands, why, and the evidence behind it. Never who reported it. */
import { useQuery } from "@tanstack/react-query";
import { Link, useParams } from "react-router-dom";
import { CitizenShell } from "../components/CitizenShell";
import { ContribBar, ContribLegend } from "../components/ContribBar";
import { MiniMapPicker } from "../components/MiniMapPicker";
import { RiskBadge } from "../components/RiskBadge";
import { ErrorNote, Skel } from "../components/States";
import { api } from "../lib/api";
import { agoL, dateL, factorLabels, reasonSummary, tv, useT, type Key } from "../lib/i18n";

function centre(g: GeoJSON.Geometry): [number, number] {
  if (g.type === "Point") return g.coordinates as [number, number];
  if (g.type === "LineString") return g.coordinates[Math.floor(g.coordinates.length / 2)] as [number, number];
  if (g.type === "Polygon") return g.coordinates[0][0] as [number, number];
  return [74.851, 12.8855];
}

const STATUS_KEY: Record<string, Key> = { Scheduled: "tr.Scheduled", Closed: "tr.Closed" };

export function TrackPage() {
  const t = useT();
  const { caseId = "" } = useParams();
  const q = useQuery({ queryKey: ["track", caseId], queryFn: () => api.track(caseId), refetchInterval: 30_000 });
  const d = q.data;
  const nf = new Intl.NumberFormat(t.locale);
  const status = d && (t.lang === "en" ? d.status : t(STATUS_KEY[d.status] ?? "tr.Open"));
  const cat = d && (t.lang === "en" ? d.category_label.toLowerCase() : tv(t, "cat", d.category));
  return (
    <CitizenShell>
      {q.isError && <div className="mt-6"><ErrorNote error={q.error} onRetry={() => q.refetch()} /></div>}
      {q.isLoading && <div className="mt-6 flex flex-col gap-3"><Skel h={20} w={120} /><Skel h={32} /><Skel h={80} /><Skel h={200} /></div>}
      {d && (
        <div className="mt-6">
          <p className="text-sm text-muted">{t("tr.case", { id: d.case_id, cat: cat! })}</p>
          <h1 className="text-2xl font-semibold tracking-[-0.01em] mt-1 leading-8">{d.asset_name}</h1>
          <p className="mt-2 inline-flex items-center gap-2 text-sm">
            <span className="inline-block size-2 rounded-full bg-ok" aria-hidden />{status}
          </p>
          <dl className="grid grid-cols-3 border-y border-rule mt-5">
            <div className="py-3"><dt className="text-sm text-muted">{t("res.rank")}</dt>
              <dd className="num text-2xl font-medium">{d.rank ?? "—"}<span className="text-sm text-muted font-normal">{d.rank ? t("res.of", { n: nf.format(d.queue_size) }) : ""}</span></dd></div>
            <div className="py-3 border-l border-rule pl-4"><dt className="text-sm text-muted">{t("tr.reports")}</dt><dd className="num text-2xl font-medium">{d.report_count}</dd></div>
            <div className="py-3 border-l border-rule pl-4"><dt className="text-sm text-muted">{t("res.priority")}</dt>
              <dd className="mt-1"><RiskBadge index={d.index} rc={d.risk_class} label={t(`risk.${d.risk_class}` as Key)} /></dd></div>
          </dl>
          <h2 className="font-semibold mt-5">{t("res.why")}</h2>
          <p className="mt-1">{reasonSummary(t, d.reason, d.contributions)}</p>
          <ContribBar c={d.contributions} height={8} className="mt-3" />
          <ContribLegend c={d.contributions} className="mt-2" labels={factorLabels(t)} />
          <MiniMapPicker lonlat={centre(d.geometry)} interactive={false} className="w-full h-48 rounded-md border border-rule overflow-hidden mt-5" />
          <h2 className="font-semibold mt-6">{t("tr.evidence")}</h2>
          <p className="text-sm text-ink-2 mt-1">
            {t("tr.highTrust", { a: d.corroborating, b: d.report_count })} {t("tr.firstLatest", { first: dateL(t, d.first_at), ago: agoL(t, d.last_at) })}
          </p>
          <ul className="mt-2">
            {d.reports.slice(0, 10).map((r) => (
              <li key={r.id} className="flex justify-between py-2 border-b border-rule text-sm">
                <span className="num">{r.id}</span>
                <span className="text-muted">{agoL(t, r.created_at)}</span>
                <span className="num">{t("tr.trust", { v: r.trust.toFixed(2) })}</span>
              </li>
            ))}
          </ul>
          <Link to="/report" className="block w-full text-center py-3 rounded-md border border-ink font-medium mt-6">{t("res.again")}</Link>
        </div>
      )}
    </CitizenShell>
  );
}
