import * as maplibregl from "maplibre-gl";
import type { Map as MLMap } from "maplibre-gl";
import "maplibre-gl/dist/maplibre-gl.css";
import { useEffect, useRef } from "react";
import type { InfraAsset, RiskLevel } from "../../lib/infraTypes";
import { pickStyle } from "../CityMap";

const CENTER: [number, number] = [74.850, 12.885];

const RISK_HEX: Record<RiskLevel, string> = {
  Critical: "#8C1D18",
  High: "#C2562A",
  Medium: "#DE9A4A",
  Low: "#2F6B4A",
};

export function InfraMap({
  assets,
  selectedAssetId,
  clusterHotspots,
  onSelectAsset,
  className = "",
}: {
  assets: InfraAsset[];
  selectedAssetId: string | null;
  clusterHotspots: boolean;
  onSelectAsset: (id: string) => void;
  className?: string;
}) {
  const el = useRef<HTMLDivElement>(null);
  const map = useRef<MLMap | null>(null);
  const markers = useRef<maplibregl.Marker[]>([]);
  const onSelectRef = useRef(onSelectAsset);
  onSelectRef.current = onSelectAsset;

  useEffect(() => {
    let cancelled = false;
    pickStyle().then(({ style }) => {
      if (cancelled || !el.current) return;
      const m = new maplibregl.Map({
        container: el.current,
        style,
        center: CENTER,
        zoom: 12.8,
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

    if (clusterHotspots) {
      // Group assets into geographic hotspot clusters
      const groups = new Map<string, InfraAsset[]>();
      for (const a of assets) {
        const arr = groups.get(a.hotspotCluster) ?? [];
        arr.push(a);
        groups.set(a.hotspotCluster, arr);
      }

      for (const [clusterName, group] of groups.entries()) {
        const avgLon = group.reduce((s, a) => s + a.lonlat[0], 0) / group.length;
        const avgLat = group.reduce((s, a) => s + a.lonlat[1], 0) / group.length;
        const maxRisk = Math.max(...group.map((a) => a.risk.score));
        const totalPop = group.reduce((s, a) => s + a.populationAffected, 0);
        const color = maxRisk >= 78 ? "#8C1D18" : maxRisk >= 58 ? "#C2562A" : "#1F4E6B";

        const btn = document.createElement("button");
        btn.type = "button";
        btn.setAttribute("aria-label", `${clusterName}: ${group.length} assets`);
        btn.style.cssText = `
          display: flex; flex-direction: column; align-items: center;
          padding: 6px 10px; border-radius: 8px;
          background: rgba(255,255,255,0.96); color: #1A1A17;
          border: 2px solid ${color};
          font-family: "IBM Plex Sans", sans-serif;
          font-size: 11px; font-weight: 600; cursor: pointer;
          box-shadow: 0 3px 10px rgba(26,26,23,0.18);
        `;
        btn.innerHTML = `
          <span style="color:${color};font-size:10px;text-transform:uppercase;letter-spacing:0.03em;">Hotspot · ${group.length} issues</span>
          <span style="margin-top:1px;">${clusterName.replace(/^Hotspot [A-Z]: /, "")}</span>
          <span style="font-size:10px;color:#6F6C63;font-weight:500;">${(totalPop / 1000).toFixed(1)}k residents · max risk ${maxRisk}</span>
        `;
        btn.onclick = () => onSelectRef.current(group[0].id);

        const mk = new maplibregl.Marker({ element: btn, anchor: "center" })
          .setLngLat([avgLon, avgLat])
          .addTo(m);
        markers.current.push(mk);
      }
      return;
    }

    for (const a of assets) {
      const isSel = a.id === selectedAssetId;
      const color = RISK_HEX[a.risk.level];

      const btn = document.createElement("button");
      btn.type = "button";
      btn.setAttribute("aria-label", `${a.id}: ${a.name} (${a.risk.level})`);
      btn.style.cssText = `
        display: flex; align-items: center; gap: 5px;
        padding: ${isSel ? "4px 9px" : "3px 7px"};
        border-radius: 9999px;
        background: ${isSel ? "#1A1A17" : "#FFFFFF"};
        color: ${isSel ? "#FAF8F4" : "#1A1A17"};
        border: 2px solid ${color};
        font-family: "IBM Plex Sans", sans-serif;
        font-size: 11px; font-weight: 600; cursor: pointer;
        box-shadow: 0 2px 6px rgba(26,26,23,0.16);
      `;
      btn.innerHTML = `<span style="width:8px;height:8px;border-radius:9999px;background:${color};display:inline-block;"></span><span>${a.id}</span>${
        a.citizenReportCount > 0
          ? `<span style="background:#1F4E6B;color:#fff;border-radius:9999px;padding:0 5px;font-size:10px;">${a.citizenReportCount}</span>`
          : ""
      }`;
      btn.onclick = () => onSelectRef.current(a.id);

      const mk = new maplibregl.Marker({ element: btn, anchor: "center" }).setLngLat(a.lonlat).addTo(m);
      markers.current.push(mk);

      if (isSel) {
        m.easeTo({ center: a.lonlat, zoom: Math.max(m.getZoom(), 13.7), duration: 350 });
      }
    }
  }, [assets, selectedAssetId, clusterHotspots]);

  return (
    <div className={`relative bg-paper-2 ${className}`}>
      <div ref={el} className="w-full h-full" role="application" aria-label="Geospatial infrastructure intelligence map" />
      <div className="absolute left-3 bottom-3 bg-card/95 border border-rule rounded-md px-3 py-2 text-2xs text-ink-2 flex flex-wrap items-center gap-3 pointer-events-none">
        <span className="flex items-center gap-1"><span className="size-2 rounded-full bg-[#8C1D18]" />Critical</span>
        <span className="flex items-center gap-1"><span className="size-2 rounded-full bg-[#C2562A]" />High</span>
        <span className="flex items-center gap-1"><span className="size-2 rounded-full bg-[#DE9A4A]" />Medium</span>
        <span className="flex items-center gap-1"><span className="size-2 rounded-full bg-[#2F6B4A]" />Low</span>
        <span className="text-muted">Blue badge = linked citizen reports</span>
      </div>
    </div>
  );
}
