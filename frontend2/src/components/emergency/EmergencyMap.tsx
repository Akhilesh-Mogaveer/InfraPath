import * as maplibregl from "maplibre-gl";
import type { GeoJSONSource, Map as MLMap } from "maplibre-gl";
import "maplibre-gl/dist/maplibre-gl.css";
import { useEffect, useRef, useState } from "react";
import type { EmergencyIncident, EmergencySeverity, ResponseTeam } from "../../lib/emergencyTypes";
import { pickStyle } from "../CityMap";

const CENTER: [number, number] = [74.852, 12.872];

const SEV_COLOR: Record<EmergencySeverity, string> = {
  Critical: "#B91C1C",
  High: "#D97706",
  Medium: "#1769AA",
  Low: "#475569",
};

function circlePolygon(lonlat: [number, number], radiusM: number): GeoJSON.Polygon {
  const pts: [number, number][] = [];
  const steps = 24;
  const dLat = radiusM / 111_320;
  const dLon = radiusM / (111_320 * Math.cos((lonlat[1] * Math.PI) / 180));
  for (let i = 0; i <= steps; i++) {
    const a = (i / steps) * Math.PI * 2;
    pts.push([lonlat[0] + Math.cos(a) * dLon, lonlat[1] + Math.sin(a) * dLat]);
  }
  return { type: "Polygon", coordinates: [pts] };
}

export function EmergencyMap({
  incidents,
  teams,
  selectedId,
  onSelectIncident,
  className = "",
}: {
  incidents: EmergencyIncident[];
  teams: ResponseTeam[];
  selectedId: string | null;
  onSelectIncident: (id: string) => void;
  className?: string;
}) {
  const el = useRef<HTMLDivElement>(null);
  const mapRef = useRef<MLMap | null>(null);
  const [ready, setReady] = useState(false);
  const markersRef = useRef<maplibregl.Marker[]>([]);
  const onSelectRef = useRef(onSelectIncident);

  useEffect(() => {
    onSelectRef.current = onSelectIncident;
  }, [onSelectIncident]);

  useEffect(() => {
    let cancelled = false;
    pickStyle().then(({ style }) => {
      if (cancelled || !el.current) return;
      const m = new maplibregl.Map({
        container: el.current,
        style,
        center: CENTER,
        zoom: 12.5,
        minZoom: 11,
        maxZoom: 18,
        attributionControl: { compact: true },
        dragRotate: false,
      });
      m.touchZoomRotate.disableRotation();
      m.addControl(new maplibregl.NavigationControl({ showCompass: false }), "bottom-right");
      m.on("load", () => {
        m.addSource("hazards", { type: "geojson", data: { type: "FeatureCollection", features: [] } });
        m.addSource("blocked-roads", { type: "geojson", data: { type: "FeatureCollection", features: [] } });

        m.addLayer({
          id: "hazard-fill",
          type: "fill",
          source: "hazards",
          paint: { "fill-color": "#B91C1C", "fill-opacity": 0.14 },
        });
        m.addLayer({
          id: "hazard-line",
          type: "line",
          source: "hazards",
          paint: { "line-color": "#B91C1C", "line-width": 1.2, "line-dasharray": [3, 2] },
        });
        m.addLayer({
          id: "blocked-road-line",
          type: "line",
          source: "blocked-roads",
          paint: { "line-color": "#B91C1C", "line-width": 4.5, "line-opacity": 0.85 },
        });
        setReady(true);
      });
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
    if (!m || !ready) return;

    const openIncidents = incidents.filter(
      (i) => i.status !== "Resolved" && i.status !== "Verified Closure",
    );

    const hazardSrc = m.getSource("hazards") as GeoJSONSource | undefined;
    hazardSrc?.setData({
      type: "FeatureCollection",
      features: openIncidents.map((inc) => ({
        type: "Feature",
        properties: { id: inc.id },
        geometry: circlePolygon(inc.lonlat, inc.hazardRadiusM),
      })),
    });

    const roadSrc = m.getSource("blocked-roads") as GeoJSONSource | undefined;
    roadSrc?.setData({
      type: "FeatureCollection",
      features: openIncidents
        .filter((inc) => inc.affectedRoadSegment && inc.affectedRoadSegment.length >= 2)
        .map((inc) => ({
          type: "Feature",
          properties: { id: inc.id },
          geometry: { type: "LineString", coordinates: inc.affectedRoadSegment! },
        })),
    });

    markersRef.current.forEach((mk) => mk.remove());
    markersRef.current = [];

    // Incident markers
    for (const inc of incidents) {
      const isSel = inc.id === selectedId;
      const isClosed = inc.status === "Resolved" || inc.status === "Verified Closure";
      const color = isClosed ? "#168C83" : SEV_COLOR[inc.severity];

      const btn = document.createElement("button");
      btn.type = "button";
      btn.setAttribute("aria-label", `${inc.id}: ${inc.title} (${inc.severity})`);
      btn.style.cssText = `
        display: flex; align-items: center; gap: 5px;
        padding: ${isSel ? "4px 9px" : "3px 7px"};
        border-radius: 3px;
        background: ${isSel ? "#142B43" : "#FFFFFF"};
        color: ${isSel ? "#FFFFFF" : "#142B43"};
        border: 2px solid ${color};
        font-family: "Inter", sans-serif;
        font-size: 11px; font-weight: 700; cursor: pointer;
        box-shadow: 0 2px 6px rgba(20,43,67,0.22);
      `;
      btn.innerHTML = `<span style="width:8px;height:8px;border-radius:9999px;background:${color};display:inline-block;"></span><span>${inc.id}</span>`;
      btn.onclick = () => onSelectRef.current(inc.id);

      const mk = new maplibregl.Marker({ element: btn, anchor: "center" }).setLngLat(inc.lonlat).addTo(m);
      markersRef.current.push(mk);

      if (isSel) {
        m.easeTo({ center: inc.lonlat, zoom: Math.max(m.getZoom(), 13.4), duration: 350 });
      }
    }

    // Deployed response team markers
    for (const tm of teams) {
      const tag = document.createElement("div");
      tag.title = `${tm.name} (${tm.availability})`;
      tag.style.cssText = `
        padding: 2px 6px;
        border-radius: 2px;
        background: ${tm.availability === "Deployed" ? "#142B43" : "#334155"};
        color: #FFFFFF;
        border: 1px solid #5EEAD4;
        font-family: "Inter", sans-serif;
        font-size: 10px; font-weight: 600;
        pointer-events: none;
      `;
      tag.textContent = tm.id;
      const mk = new maplibregl.Marker({ element: tag, anchor: "bottom" }).setLngLat(tm.lonlat).addTo(m);
      markersRef.current.push(mk);
    }
  }, [incidents, teams, selectedId, ready]);

  return (
    <div className={`relative bg-[#EDF1F5] ${className}`}>
      <div ref={el} className="w-full h-full" role="application" aria-label="Emergency operations GIS map" />
      <div className="absolute left-3 bottom-3 bg-white/95 border border-slate-300 rounded-sm px-3 py-2 text-[11px] text-slate-700 flex flex-wrap items-center gap-3 pointer-events-none">
        <span className="flex items-center gap-1"><span className="size-2 rounded-full bg-[#B91C1C]" />Critical / Hazard</span>
        <span className="flex items-center gap-1"><span className="size-2 rounded-full bg-[#D97706]" />High</span>
        <span className="flex items-center gap-1"><span className="size-2 rounded-full bg-[#1769AA]" />Medium</span>
        <span className="flex items-center gap-1"><span className="size-2 rounded-full bg-[#168C83]" />Closed</span>
        <span className="flex items-center gap-1"><span className="px-1 bg-[#142B43] text-white text-[9px] font-bold">TM</span>Response Team</span>
      </div>
    </div>
  );
}
