import * as maplibregl from "maplibre-gl";
import type { Map as MLMap } from "maplibre-gl";
import "maplibre-gl/dist/maplibre-gl.css";
import { MapPin } from "lucide-react";
import { useEffect, useMemo, useRef, useState } from "react";
import { Link } from "react-router-dom";
import { pickStyle } from "../../components/CityMap";
import { CitizenPortalShell } from "../../components/citizen/CitizenPortalShell";
import { CitizenSeverityBadge, CitizenStatusBadge } from "../../components/citizen/CitizenStatusBadge";
import { ago } from "../../lib/format";
import {
  type CitizenDamageType,
  type CitizenReportSeverity,
  useCitizenStore,
} from "../../lib/citizenStore";

const CENTER: [number, number] = [74.850, 12.882];

const SEV_COLOR: Record<CitizenReportSeverity, string> = {
  High: "#DC2626",
  Medium: "#D97706",
  Low: "#1769AA",
};

const DAMAGE_FILTERS: (CitizenDamageType | "All")[] = [
  "All",
  "Pothole",
  "Road Crack",
  "Damaged Road",
  "Waterlogging",
  "Other",
];

export function CitizenNearbyMapPage() {
  const reports = useCitizenStore((s) => s.reports);
  const [typeFilter, setTypeFilter] = useState<CitizenDamageType | "All">("All");
  const [sevFilter, setSevFilter] = useState<CitizenReportSeverity | "All">("All");
  const [selectedId, setSelectedId] = useState<string | null>(reports[0]?.id ?? null);

  const filtered = useMemo(
    () =>
      reports.filter((r) => {
        if (typeFilter !== "All" && r.damageType !== typeFilter) return false;
        if (sevFilter !== "All" && r.severity !== sevFilter) return false;
        return true;
      }),
    [reports, typeFilter, sevFilter],
  );

  const selected = filtered.find((r) => r.id === selectedId) ?? filtered[0] ?? null;

  const mapEl = useRef<HTMLDivElement>(null);
  const mapRef = useRef<MLMap | null>(null);
  const markersRef = useRef<maplibregl.Marker[]>([]);

  useEffect(() => {
    let cancelled = false;
    pickStyle().then(({ style }) => {
      if (cancelled || !mapEl.current) return;
      const m = new maplibregl.Map({
        container: mapEl.current,
        style,
        center: CENTER,
        zoom: 12.9,
        minZoom: 11,
        maxZoom: 18,
        attributionControl: { compact: true },
        dragRotate: false,
      });
      m.touchZoomRotate.disableRotation();
      m.addControl(new maplibregl.NavigationControl({ showCompass: false }), "bottom-right");
      mapRef.current = m;
    });
    return () => {
      cancelled = true;
      markersRef.current.forEach((mk) => mk.remove());
      markersRef.current = [];
      mapRef.current?.remove();
      mapRef.current = null;
    };
  }, []);

  useEffect(() => {
    const m = mapRef.current;
    if (!m) return;
    markersRef.current.forEach((mk) => mk.remove());
    markersRef.current = [];

    for (const r of filtered) {
      const isSel = r.id === selected?.id;
      const color = r.status === "Resolved" ? "#168C83" : SEV_COLOR[r.severity];
      const btn = document.createElement("button");
      btn.type = "button";
      btn.setAttribute("aria-label", `${r.id}: ${r.damageType} at ${r.locationName}`);
      btn.style.cssText = `
        display: flex; align-items: center; gap: 5px;
        padding: ${isSel ? "4px 9px" : "3px 7px"};
        border-radius: 9999px;
        background: ${isSel ? "#10243A" : "#FFFFFF"};
        color: ${isSel ? "#FFFFFF" : "#10243A"};
        border: 2px solid ${color};
        font-family: "Inter", sans-serif;
        font-size: 11px; font-weight: 600; cursor: pointer;
        box-shadow: 0 2px 6px rgba(16,36,58,0.18);
      `;
      btn.innerHTML = `<span style="width:8px;height:8px;border-radius:9999px;background:${color};display:inline-block;"></span><span>${r.id}</span>`;
      btn.onclick = () => setSelectedId(r.id);

      const mk = new maplibregl.Marker({ element: btn, anchor: "center" }).setLngLat(r.lonlat).addTo(m);
      markersRef.current.push(mk);
    }
  }, [filtered, selected?.id]);

  return (
    <CitizenPortalShell>
      <div className="flex flex-col gap-5">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h1 className="text-2xl font-semibold text-[#10243A]">Nearby Issues Map</h1>
            <p className="text-sm text-[#64748B] mt-0.5">
              Inspect reported road, drainage, and civic infrastructure issues across your area.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2.5">
            <select
              value={typeFilter}
              onChange={(e) => setTypeFilter(e.target.value as CitizenDamageType | "All")}
              aria-label="Filter by damage type"
              className="px-3 py-2 text-xs border border-slate-300 rounded-sm bg-white"
            >
              {DAMAGE_FILTERS.map((c) => (
                <option key={c} value={c}>{c === "All" ? "All damage types" : c}</option>
              ))}
            </select>

            <select
              value={sevFilter}
              onChange={(e) => setSevFilter(e.target.value as CitizenReportSeverity | "All")}
              aria-label="Filter by severity"
              className="px-3 py-2 text-xs border border-slate-300 rounded-sm bg-white"
            >
              <option value="All">All severities</option>
              <option value="High">High Severity</option>
              <option value="Medium">Medium Severity</option>
              <option value="Low">Low Severity</option>
            </select>
          </div>
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-[1fr_360px] gap-5 items-start">
          <div className="relative h-[440px] bg-slate-100 border border-slate-200 rounded-sm overflow-hidden">
            <div ref={mapEl} className="w-full h-full" role="application" aria-label="Nearby citizen infrastructure issues map" />
            <div className="absolute left-3 bottom-3 bg-white/95 border border-slate-200 rounded-sm px-3 py-2 text-[11px] text-[#64748B] flex flex-wrap gap-3 pointer-events-none">
              <span className="flex items-center gap-1"><span className="size-2 rounded-full bg-[#DC2626]" />High</span>
              <span className="flex items-center gap-1"><span className="size-2 rounded-full bg-[#D97706]" />Medium</span>
              <span className="flex items-center gap-1"><span className="size-2 rounded-full bg-[#1769AA]" />Low</span>
              <span className="flex items-center gap-1"><span className="size-2 rounded-full bg-[#168C83]" />Resolved</span>
            </div>
          </div>

          <aside className="bg-white border border-slate-200 rounded-sm p-5">
            {selected ? (
              <div className="flex flex-col gap-3">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs font-semibold text-[#1769AA] tabular-nums">{selected.id}</span>
                  <CitizenStatusBadge status={selected.status} />
                </div>
                <h2 className="text-base font-semibold text-[#10243A]">
                  {selected.damageType} — {selected.locationName}
                </h2>
                <div><CitizenSeverityBadge severity={selected.severity} /></div>
                <p className="text-xs text-[#1E293B] leading-relaxed">{selected.description}</p>
                {selected.photoUrl && (
                  <img
                    src={selected.photoUrl}
                    alt={`Issue ${selected.id}`}
                    className="w-full h-36 object-cover rounded-sm border border-slate-200"
                  />
                )}
                <div className="text-[11px] text-[#64748B] flex items-center gap-1 tabular-nums pt-2 border-t border-slate-100">
                  <MapPin size={12} />
                  <span>{selected.lonlat[1].toFixed(5)}° N, {selected.lonlat[0].toFixed(5)}° E · {ago(selected.submittedAt)}</span>
                </div>
                <Link
                  to={`/citizen/reports/${selected.id}`}
                  className="mt-1 w-full text-center py-2 rounded-sm bg-[#10243A] text-white text-xs font-medium hover:bg-[#1769AA]"
                >
                  Open Full Complaint Details
                </Link>
              </div>
            ) : (
              <p className="text-sm text-[#64748B]">No issues match the current map filters.</p>
            )}
          </aside>
        </div>
      </div>
    </CitizenPortalShell>
  );
}
