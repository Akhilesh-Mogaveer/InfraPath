import * as maplibregl from "maplibre-gl";
import type { GeoJSONSource, Map as MLMap } from "maplibre-gl";
import "maplibre-gl/dist/maplibre-gl.css";
import { MapPinOff } from "lucide-react";
import { useEffect, useRef } from "react";
import type { GeoPoint } from "../../lib/municipalApi";
import { pickStyle } from "../CityMap";

const CITY_CENTER: Record<string, [number, number]> = {
  Bengaluru: [77.5946, 12.9716],
  Mangaluru: [74.856, 12.87],
};

function toGeoJson(points: GeoPoint[]): GeoJSON.FeatureCollection {
  return {
    type: "FeatureCollection",
    features: points.map((p) => ({
      type: "Feature",
      properties: {
        record_uid: p.record_uid,
        category: p.category,
        ward: p.ward,
        status: p.status,
      },
      geometry: { type: "Point", coordinates: [p.lon, p.lat] },
    })),
  };
}

export function MunicipalMap({
  city,
  points,
  geographicNote,
}: {
  city: string;
  points: GeoPoint[];
  geographicNote?: string;
}) {
  const host = useRef<HTMLDivElement>(null);
  const mapRef = useRef<MLMap | null>(null);
  const pointsRef = useRef<GeoPoint[]>(points);
  const hasGeo = points.length > 0;

  useEffect(() => {
    pointsRef.current = points;
    const m = mapRef.current;
    if (m && m.isStyleLoaded()) {
      const src = m.getSource("municipal-points") as GeoJSONSource | undefined;
      if (src) src.setData(toGeoJson(points));
    }
  }, [points]);

  useEffect(() => {
    if (!hasGeo || !host.current) return;
    let cancelled = false;
    let instance: MLMap | null = null;
    const center = CITY_CENTER[city] ?? CITY_CENTER.Bengaluru;

    pickStyle().then(({ style }) => {
      if (cancelled || !host.current) return;
      const m = new maplibregl.Map({
        container: host.current,
        style,
        center,
        zoom: 11.2,
        attributionControl: false,
      });
      instance = m;
      mapRef.current = m;
      m.on("load", () => {
        if (cancelled) return;
        m.addSource("municipal-points", {
          type: "geojson",
          data: toGeoJson(pointsRef.current),
        });
        m.addLayer({
          id: "municipal-points-circle",
          type: "circle",
          source: "municipal-points",
          paint: {
            "circle-radius": 5,
            "circle-color": "#1F4E6B",
            "circle-stroke-width": 1.2,
            "circle-stroke-color": "#FAF8F4",
          },
        });
      });
    });

    return () => {
      cancelled = true;
      mapRef.current = null;
      if (instance) instance.remove();
    };
  }, [city, hasGeo]);

  if (points.length === 0) {
    return (
      <section aria-label="Conditional municipal map" className="border border-rule rounded-md bg-card px-4 py-3 flex items-center gap-3">
        <MapPinOff size={16} className="text-muted shrink-0" />
        <p className="text-xs text-ink-2">
          Map hidden: {geographicNote || `the current ${city} dataset contains ward-level/textual records without latitude and longitude coordinates.`}
        </p>
      </section>
    );
  }

  return (
    <section aria-label="Municipal grievance map" className="border border-rule rounded-md bg-card overflow-hidden shrink-0">
      <div className="px-3.5 py-2 border-b border-rule flex items-baseline justify-between">
        <h3 className="text-xs font-semibold uppercase tracking-wider text-muted">Geolocated municipal records</h3>
        <span className="text-2xs text-muted num">{points.length} plotted points</span>
      </div>
      <div ref={host} className="h-[260px] w-full" />
    </section>
  );
}
