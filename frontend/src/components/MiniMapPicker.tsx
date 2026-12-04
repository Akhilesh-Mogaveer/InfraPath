import { maplibregl } from "../lib/maplibre";
import type { Map as MLMap } from "maplibre-gl";
import "maplibre-gl/dist/maplibre-gl.css";
import { useEffect, useRef } from "react";
import { pickStyle } from "./CityMap";

/** Small map with a draggable pin. Calls onMove(lon, lat) on drag end. */
export function MiniMapPicker({ lonlat, onMove, interactive = true, className = "" }:
  { lonlat: [number, number]; onMove?: (lon: number, lat: number) => void; interactive?: boolean; className?: string }) {
  const el = useRef<HTMLDivElement>(null);
  const map = useRef<MLMap | null>(null);
  const marker = useRef<maplibregl.Marker | null>(null);
  const cb = useRef(onMove);
  cb.current = onMove;

  useEffect(() => {
    let cancelled = false;
    pickStyle().then(({ style }) => {
      if (cancelled || !el.current) return;
      const m = new maplibregl.Map({ container: el.current, style, center: lonlat, zoom: 16.5, attributionControl: { compact: true },
        dragRotate: false, interactive });
      m.touchZoomRotate.disableRotation();
      const pin = document.createElement("div");
      pin.innerHTML = `<svg width="28" height="38" viewBox="0 0 28 38" aria-hidden="true"><path d="M14 37C14 37 26 22 26 13A12 12 0 0 0 2 13C2 22 14 37 14 37Z" fill="#111A24"/><circle cx="14" cy="13" r="4.5" fill="#F6F7F9"/></svg>`;
      pin.style.cursor = interactive ? "grab" : "default";
      marker.current = new maplibregl.Marker({ element: pin, draggable: interactive, anchor: "bottom" }).setLngLat(lonlat).addTo(m);
      marker.current.on("dragend", () => {
        const p = marker.current!.getLngLat();
        cb.current?.(p.lng, p.lat);
      });
      if (interactive) {
        m.on("click", (e) => {
          marker.current!.setLngLat(e.lngLat);
          cb.current?.(e.lngLat.lng, e.lngLat.lat);
        });
      }
      map.current = m;
    });
    return () => { cancelled = true; map.current?.remove(); map.current = null; };
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    if (!marker.current || !map.current) return;
    const cur = marker.current.getLngLat();
    if (Math.abs(cur.lng - lonlat[0]) > 1e-7 || Math.abs(cur.lat - lonlat[1]) > 1e-7) {
      marker.current.setLngLat(lonlat);
      map.current.easeTo({ center: lonlat, duration: 300 });
    }
  }, [lonlat]);

  return <div ref={el} className={className} role="application" aria-label="Map. Drag the pin or tap to set the location of the problem." />;
}
