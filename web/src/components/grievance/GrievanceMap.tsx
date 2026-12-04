import * as maplibregl from "maplibre-gl";
import type { Map as MLMap } from "maplibre-gl";
import "maplibre-gl/dist/maplibre-gl.css";
import { useEffect, useRef } from "react";
import type { Grievance, PriorityTier } from "../../lib/grievanceTypes";
import { pickStyle } from "../CityMap";

const CENTER: [number, number] = [74.850, 12.881];

const TIER_COLOR: Record<PriorityTier, string> = {
  Critical: "#8C1D18",
  High: "#C2562A",
  Medium: "#DE9A4A",
  Low: "#6F6C63",
};

export function GrievanceMap({
  grievances,
  selectedId,
  onSelect,
  className = "",
}: {
  grievances: Grievance[];
  selectedId: string | null;
  onSelect: (id: string) => void;
  className?: string;
}) {
  const el = useRef<HTMLDivElement>(null);
  const map = useRef<MLMap | null>(null);
  const markers = useRef<maplibregl.Marker[]>([]);
  const onSelectRef = useRef(onSelect);
  onSelectRef.current = onSelect;

  useEffect(() => {
    let cancelled = false;
    pickStyle().then(({ style }) => {
      if (cancelled || !el.current) return;
      const m = new maplibregl.Map({
        container: el.current,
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
      map.current = m;
    });
    return () => {
      cancelled = true;
      markers.current.forEach((mk) => mk.remove());
      markers.current = [];
      map.current?.remove();
      map.current = null;
    };
  }, []);

  useEffect(() => {
    const m = map.current;
    if (!m) return;

    markers.current.forEach((mk) => mk.remove());
    markers.current = [];

    for (const g of grievances) {
      const isSel = g.id === selectedId;
      const color = g.status === "Resolved" ? "#2F6B4A" : TIER_COLOR[g.priority.tier];

      const btn = document.createElement("button");
      btn.type = "button";
      btn.setAttribute("aria-label", `${g.id}: ${g.title} (${g.priority.tier})`);
      btn.style.cssText = `
        display: flex; align-items: center; gap: 4px;
        padding: ${isSel ? "4px 8px" : "3px 6px"};
        border-radius: 9999px;
        background: ${isSel ? "#1A1A17" : "#FFFFFF"};
        color: ${isSel ? "#FAF8F4" : "#1A1A17"};
        border: 2px solid ${color};
        font-family: "IBM Plex Sans", sans-serif;
        font-size: 11px; font-weight: 600;
        cursor: pointer;
        box-shadow: 0 2px 6px rgba(26,26,23,0.18);
        transform: ${isSel ? "scale(1.08)" : "scale(1)"};
      `;
      btn.innerHTML = `<span style="width:8px;height:8px;border-radius:9999px;background:${color};display:inline-block;"></span><span>${g.id}</span>${
        g.affectedCitizens > 1
          ? `<span style="background:${color};color:#fff;border-radius:9999px;padding:0 5px;font-size:10px;">${g.affectedCitizens}</span>`
          : ""
      }`;
      btn.onclick = () => onSelectRef.current(g.id);

      const mk = new maplibregl.Marker({ element: btn, anchor: "center" }).setLngLat(g.lonlat).addTo(m);
      markers.current.push(mk);

      if (isSel) {
        m.easeTo({ center: g.lonlat, zoom: Math.max(m.getZoom(), 13.8), duration: 350 });
      }
    }
  }, [grievances, selectedId]);

  return (
    <div className={`relative bg-paper-2 ${className}`}>
      <div ref={el} className="w-full h-full" role="application" aria-label="Civic grievance cluster map" />
      <div className="absolute left-3 bottom-3 bg-card/95 border border-rule rounded-md px-3 py-2 text-2xs text-ink-2 flex flex-wrap items-center gap-3 pointer-events-none">
        <span className="flex items-center gap-1"><span className="size-2 rounded-full bg-[#8C1D18]" />Critical</span>
        <span className="flex items-center gap-1"><span className="size-2 rounded-full bg-[#C2562A]" />High</span>
        <span className="flex items-center gap-1"><span className="size-2 rounded-full bg-[#DE9A4A]" />Medium</span>
        <span className="flex items-center gap-1"><span className="size-2 rounded-full bg-[#2F6B4A]" />Resolved</span>
        <span className="text-muted">Badge = clustered citizens</span>
      </div>
    </div>
  );
}
