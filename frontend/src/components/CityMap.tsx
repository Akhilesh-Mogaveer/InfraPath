import { maplibregl } from "../lib/maplibre";
import type { GeoJSONSource, Map as MLMap, StyleSpecification } from "maplibre-gl";
import "maplibre-gl/dist/maplibre-gl.css";
import { useQuery } from "@tanstack/react-query";
import { useEffect, useRef, useState } from "react";
import { api } from "../lib/api";
import { RISK_COLORS } from "../lib/format";
import { useUI } from "../lib/store";

const CENTER: [number, number] = [74.851, 12.8855];
const POSITRON = "https://tiles.openfreemap.org/styles/positron";
const REDUCED = typeof window !== "undefined" && window.matchMedia("(prefers-reduced-motion: reduce)").matches;

const RASTER: StyleSpecification = {
  version: 8,
  sources: {
    osm: { type: "raster", tiles: ["https://tile.openstreetmap.org/{z}/{x}/{y}.png"], tileSize: 256,
      attribution: "© OpenStreetMap contributors" },
  },
  layers: [
    { id: "bg", type: "background", paint: { "background-color": "#F6F7F9" } },
    { id: "osm", type: "raster", source: "osm", paint: { "raster-saturation": -0.9, "raster-opacity": 0.55, "raster-contrast": -0.1 } },
  ],
};
const BLANK: StyleSpecification = {
  version: 8, sources: {}, layers: [{ id: "bg", type: "background", paint: { "background-color": "#F6F7F9" } }],
};

let stylePromise: Promise<{ style: string | StyleSpecification; kind: "vector" | "raster" | "none" }> | null = null;
export function pickStyle() {
  if (stylePromise) return stylePromise;
  stylePromise = (async () => {
    const ctl = new AbortController();
    const t = setTimeout(() => ctl.abort(), 3500);
    try {
      const r = await fetch(POSITRON, { signal: ctl.signal });
      if (r.ok) return { style: POSITRON, kind: "vector" as const };
    } catch { /* fall through */ } finally { clearTimeout(t); }
    try {
      const r = await fetch("https://tile.openstreetmap.org/12/2948/1888.png", { method: "HEAD" });
      if (r.ok) return { style: RASTER, kind: "raster" as const };
    } catch { /* offline */ }
    return { style: BLANK, kind: "none" as const };
  })();
  return stylePromise;
}

function hatchImage(color: string, bg = "rgba(0,0,0,0)") {
  const s = 8;
  const c = document.createElement("canvas");
  c.width = s; c.height = s;
  const g = c.getContext("2d")!;
  g.fillStyle = bg; g.fillRect(0, 0, s, s);
  g.strokeStyle = color; g.lineWidth = 1.4;
  g.beginPath();
  g.moveTo(0, s); g.lineTo(s, 0);
  g.moveTo(-s / 2, s / 2); g.lineTo(s / 2, -s / 2);
  g.moveTo(s / 2, s * 1.5); g.lineTo(s * 1.5, s / 2);
  g.stroke();
  const d = g.getImageData(0, 0, s, s);
  return { width: s, height: s, data: new Uint8Array(d.data.buffer) };
}

const rcColor: any = ["match", ["coalesce", ["feature-state", "rc"], 0],
  0, RISK_COLORS[0], 1, RISK_COLORS[1], 2, RISK_COLORS[2], 3, RISK_COLORS[3], 4, RISK_COLORS[4], RISK_COLORS[0]];
const QUEUED: any = ["boolean", ["feature-state", "inq"], false];
const HL: any = ["boolean", ["feature-state", "hl"], false];
const ELEVATED: any = [">=", ["coalesce", ["feature-state", "rc"], 0], 2];
/** Below zoom 14 only Elevated and above are drawn, so the city view shows what matters. */
const DETAIL_ZOOM = 14;

export interface PackagePin { id: string; n: number; lonlat: [number, number]; rc: number }

function midpoint(g: GeoJSON.Geometry): [number, number] | null {
  if (g.type === "Point") return g.coordinates as [number, number];
  if (g.type === "LineString") return g.coordinates[Math.floor(g.coordinates.length / 2)] as [number, number];
  if (g.type === "Polygon") {
    const r = g.coordinates[0];
    return r.reduce((a, [x, y]) => [a[0] + x / r.length, a[1] + y / r.length], [0, 0]) as [number, number];
  }
  return null;
}

export interface CityMapProps {
  mode?: "briefing" | "planner" | "equity";
  onAssetClick?: (id: string) => void;
  className?: string;
  showSilentLabels?: boolean;
  /** Planner: the selected jobs, numbered in package order. */
  pins?: PackagePin[];
}

export function CityMap({ mode = "briefing", onAssetClick, className = "", showSilentLabels = true, pins }: CityMapProps) {
  const el = useRef<HTMLDivElement>(null);
  const map = useRef<MLMap | null>(null);
  const [ready, setReady] = useState(false);
  const [basemap, setBasemap] = useState<"vector" | "raster" | "none" | null>(null);
  const markers = useRef<maplibregl.Marker[]>([]);
  const pinMarkers = useRef<maplibregl.Marker[]>([]);
  const selLabel = useRef<maplibregl.Marker | null>(null);
  const { selected, simClass, highlight, flyTo } = useUI();
  // A fly-to requested on another page must not replay when this map mounts.
  const staleFly = useRef(flyTo);
  const clickRef = useRef(onAssetClick);
  clickRef.current = onAssetClick;

  const assets = useQuery({ queryKey: ["map-assets"], queryFn: api.mapAssets, staleTime: Infinity });
  const scores = useQuery({ queryKey: ["map-scores"], queryFn: api.mapScores });
  const layers = useQuery({ queryKey: ["map-layers"], queryFn: api.mapLayers });

  // ---- create map once
  useEffect(() => {
    let cancelled = false;
    pickStyle().then(({ style, kind }) => {
      if (cancelled || !el.current) return;
      setBasemap(kind);
      const m = new maplibregl.Map({
        container: el.current, style, center: CENTER, zoom: 13.6, minZoom: 11, maxZoom: 19,
        attributionControl: { compact: true }, fadeDuration: 0, dragRotate: false, pitchWithRotate: false,
      });
      m.touchZoomRotate.disableRotation();
      m.addControl(new maplibregl.NavigationControl({ showCompass: false }), "bottom-right");
      m.on("load", () => {
        m.addImage("hatch", hatchImage("rgba(140,124,86,0.85)"));
        // mute the basemap further so our layers carry the colour
        if (kind === "vector") {
          for (const l of m.getStyle().layers ?? []) {
            if (l.type === "symbol" && /poi|housenum/.test(l.id)) m.setLayoutProperty(l.id, "visibility", "none");
          }
        }
        setReady(true);
      });
      m.on("error", (e) => { if (import.meta.env.DEV) console.warn("map:", e.error?.message ?? e); });
      if (import.meta.env.DEV) (window as any).__map = m;
      map.current = m;
      // the map lives in resizable page columns, not only the window
      const ro = new ResizeObserver(() => m.resize());
      ro.observe(el.current);
      m.once("remove", () => ro.disconnect());
    });
    return () => {
      cancelled = true;
      markers.current.forEach((mk) => mk.remove());
      pinMarkers.current.forEach((mk) => mk.remove());
      selLabel.current?.remove();
      map.current?.remove();
      map.current = null;
    };
  }, []);

  // ---- static layers
  useEffect(() => {
    const m = map.current;
    if (!ready || !m || !assets.data || !layers.data || m.getSource("assets")) return;
    hideDuplicatePlaceLabels(m, layers.data.zones.features.map((f) => String((f.properties as any).name)));
    m.addSource("zones", { type: "geojson", data: layers.data.zones });
    m.addSource("flood", { type: "geojson", data: layers.data.flood });
    m.addSource("assets", { type: "geojson", data: assets.data, promoteId: "id" });
    m.addSource("sel", { type: "geojson", data: { type: "FeatureCollection", features: [] } });

    m.addLayer({ id: "flood-fill", type: "fill", source: "flood", paint: { "fill-color": "#7FA6BE", "fill-opacity": 0.14, "fill-antialias": false } });
    m.addLayer({ id: "zones-hatch", type: "fill", source: "zones", filter: ["==", ["get", "silent"], true],
      paint: { "fill-pattern": "hatch", "fill-opacity": mode === "equity" ? 0.9 : 0.55 } });
    m.addLayer({ id: "zones-silent-line", type: "line", source: "zones", filter: ["==", ["get", "silent"], true],
      paint: { "line-color": "#6B5F3F", "line-width": 2 } });

    const near = mode === "planner" ? ["case", HL, 1, QUEUED, 0.35, 0.15] : ["case", QUEUED, 1, 0.28];
    const far = mode === "planner" ? ["case", HL, 1, ["all", QUEUED, ELEVATED], 0.35, 0] : ["case", ["all", QUEUED, ELEVATED], 1, 0];
    const fade = ["step", ["zoom"], far, DETAIL_ZOOM, near];
    m.addLayer({ id: "a-building", type: "fill", source: "assets", filter: ["==", ["get", "type"], "building"],
      paint: { "fill-color": ["case", QUEUED, rcColor, "#CFCABE"], "fill-opacity": fade as any,
        "fill-outline-color": "#8A867B" } });
    m.addLayer({ id: "a-line-casing", type: "line", source: "assets",
      filter: ["all", ["==", ["geometry-type"], "LineString"]],
      layout: { "line-cap": "round" },
      paint: { "line-color": "#111A24", "line-opacity": ["case", HL, 0.9, 0],
        "line-width": ["interpolate", ["linear"], ["zoom"], 12, 4, 14, 6.5, 16, 11, 18, 18] } });
    m.addLayer({ id: "a-line", type: "line", source: "assets", filter: ["==", ["geometry-type"], "LineString"],
      layout: { "line-cap": "round" },
      paint: {
        "line-color": ["case", QUEUED, rcColor, "#C2BDB0"],
        "line-opacity": fade as any,
        "line-width": ["interpolate", ["exponential", 1.5], ["zoom"],
          12, ["case", QUEUED, ["match", ["get", "type"], "road", 2.4, "drain", 2.2, 1.6], 0.6],
          14, ["case", QUEUED, ["match", ["get", "type"], "road", 3.6, "drain", 3.2, 2.4], 1],
          16, ["case", QUEUED, ["match", ["get", "type"], "road", 7, "drain", 6, 4], 2],
          18, ["case", QUEUED, ["match", ["get", "type"], "road", 13, "drain", 11, 7], 3.5]],
      } });
    m.addLayer({ id: "a-point", type: "circle", source: "assets", filter: ["==", ["geometry-type"], "Point"],
      paint: {
        "circle-color": ["case", QUEUED, rcColor, "#BDB8AB"],
        "circle-opacity": fade as any,
        "circle-radius": ["interpolate", ["linear"], ["zoom"], 12, ["case", QUEUED, 2.4, 0.6], 14, ["case", QUEUED, 3.5, 1], 16, ["case", QUEUED, 6, 2], 18, ["case", QUEUED, 9, 3]],
        "circle-stroke-width": ["case", HL, 2, ["get", "provisional"], 1.2, 0],
        "circle-stroke-color": ["case", ["get", "provisional"], "#125D78", "#111A24"],
      } });
    // selection: crisp ink outline + one soft pulse
    m.addLayer({ id: "sel-halo", type: "line", source: "sel", paint: { "line-color": "#125D78", "line-opacity": 0, "line-width": 4, "line-blur": 3 } });
    m.addLayer({ id: "sel-halo-pt", type: "circle", source: "sel", filter: ["==", ["geometry-type"], "Point"],
      paint: { "circle-color": "#125D78", "circle-opacity": 0, "circle-radius": 6 } });
    m.addLayer({ id: "sel-casing", type: "line", source: "sel", layout: { "line-cap": "round", "line-join": "round" },
      paint: { "line-color": "#111A24", "line-width": ["interpolate", ["linear"], ["zoom"], 12, 8, 16, 14, 18, 20] } });
    m.addLayer({ id: "sel-inner", type: "line", source: "sel", layout: { "line-cap": "round", "line-join": "round" },
      paint: { "line-color": ["get", "color"], "line-width": ["interpolate", ["linear"], ["zoom"], 12, 4, 16, 8, 18, 12] } });
    m.addLayer({ id: "sel-pt", type: "circle", source: "sel", filter: ["==", ["geometry-type"], "Point"],
      paint: { "circle-color": ["get", "color"], "circle-radius": 7, "circle-stroke-color": "#111A24", "circle-stroke-width": 2.5 } });

    for (const id of ["a-line", "a-point", "a-building"]) {
      m.on("mouseenter", id, () => (m.getCanvas().style.cursor = "pointer"));
      m.on("mouseleave", id, () => (m.getCanvas().style.cursor = ""));
      m.on("click", id, (e) => {
        const f = e.features?.[0];
        if (f?.properties?.id) clickRef.current?.(String(f.properties.id));
      });
    }

    // frame the eight demo zones
    let minX = 180, minY = 90, maxX = -180, maxY = -90;
    for (const f of layers.data.zones.features) {
      for (const [x, y] of (f.geometry as GeoJSON.Polygon).coordinates[0]) {
        minX = Math.min(minX, x); minY = Math.min(minY, y); maxX = Math.max(maxX, x); maxY = Math.max(maxY, y);
      }
    }
    m.fitBounds([[minX, minY], [maxX, maxY]], { padding: 16, duration: 0 });

    // zone labels as HTML markers (work without basemap glyphs)
    for (const f of layers.data.zones.features) {
      const p = f.properties as any;
      const ring = (f.geometry as GeoJSON.Polygon).coordinates[0];
      const c = ring.reduce((a, [x, y]) => [a[0] + x / ring.length, a[1] + y / ring.length], [0, 0]) as [number, number];
      const div = document.createElement("div");
      div.className = "zone-label";
      div.style.cssText = `font:500 11px/14px 'Public Sans Variable',sans-serif;color:${p.silent ? "#4E4630" : "#55534C"};` +
        `background:rgba(250,248,244,.86);padding:1px 5px;border:1px solid ${p.silent ? "#6B5F3F" : "transparent"};border-radius:3px;pointer-events:none;white-space:nowrap`;
      div.textContent = p.silent && showSilentLabels ? `${p.name} · silent ward` : p.name;
      markers.current.push(new maplibregl.Marker({ element: div }).setLngLat(c).addTo(m));
    }
  }, [ready, assets.data, layers.data, mode, showSilentLabels]);

  // ---- refresh silent-ward polygons when equity changes
  useEffect(() => {
    const m = map.current;
    const src = m?.getSource("zones") as GeoJSONSource | undefined;
    if (src && layers.data) src.setData(layers.data.zones);
  }, [layers.data]);

  // ---- scores -> feature state
  useEffect(() => {
    const m = map.current;
    if (!m || !scores.data || !m.getSource("assets")) return;
    const inq = new Set(scores.data.in_queue);
    for (const [id, [, rc]] of Object.entries(scores.data.scores)) {
      m.setFeatureState({ source: "assets", id }, { rc, inq: inq.has(id) });
    }
  }, [scores.data, ready, assets.data, layers.data]);

  // ---- delay simulator recolours one asset live
  const lastSim = useRef<string | null>(null);
  useEffect(() => {
    const m = map.current;
    if (!m || !m.getSource("assets") || !scores.data) return;
    if (lastSim.current && lastSim.current !== simClass?.id) {
      const s = scores.data.scores[lastSim.current];
      if (s) m.setFeatureState({ source: "assets", id: lastSim.current }, { rc: s[1] });
    }
    if (simClass) m.setFeatureState({ source: "assets", id: simClass.id }, { rc: simClass.rc });
    lastSim.current = simClass?.id ?? null;
    updateSel();
  }, [simClass]); // eslint-disable-line react-hooks/exhaustive-deps

  // ---- planner highlight
  const lastHl = useRef<string[]>([]);
  useEffect(() => {
    const m = map.current;
    if (!m || !m.getSource("assets")) return;
    for (const id of lastHl.current) m.setFeatureState({ source: "assets", id }, { hl: false });
    for (const id of highlight) m.setFeatureState({ source: "assets", id }, { hl: true });
    lastHl.current = highlight;
  }, [highlight, ready, assets.data, layers.data]);

  // ---- selection outline + one pulse
  function updateSel(pulse = false) {
    const m = map.current;
    const src = m?.getSource("sel") as GeoJSONSource | undefined;
    if (!m || !src || !assets.data) return;
    const f = selected ? assets.data.features.find((x) => (x.properties as any).id === selected) : undefined;
    const rc = simClass && simClass.id === selected ? simClass.rc : (scores.data?.scores[selected ?? ""]?.[1] ?? 0);
    src.setData({ type: "FeatureCollection", features: f ? [{ ...f, properties: { ...f.properties, color: RISK_COLORS[rc] } }] : [] });
    selLabel.current?.remove();
    selLabel.current = null;
    const at = f && midpoint(f.geometry);
    if (f && at && mode === "briefing") {
      // the label follows the delay simulator, so the number and the colour always agree
      const p = simClass && simClass.id === selected ? simClass.index : scores.data?.scores[selected ?? ""]?.[0];
      const div = document.createElement("div");
      div.style.cssText = "font:600 12px/16px 'Public Sans Variable',sans-serif;font-variant-numeric:tabular-nums;color:#F6F7F9;" +
        "background:#111A24;padding:2px 7px;border-radius:4px;white-space:nowrap;pointer-events:none;transform:translateY(-14px)";
      div.textContent = p != null ? `${selected} · ${Math.round(p)}` : String(selected);
      selLabel.current = new maplibregl.Marker({ element: div, anchor: "bottom" }).setLngLat(at).addTo(m);
    }
    if (f && pulse && !REDUCED) {
      const t0 = performance.now();
      const step = (t: number) => {
        const k = Math.min(1, (t - t0) / 1100);
        if (!map.current?.getLayer("sel-halo")) return;
        map.current.setPaintProperty("sel-halo", "line-width", 6 + 22 * k);
        map.current.setPaintProperty("sel-halo", "line-opacity", 0.45 * (1 - k));
        map.current.setPaintProperty("sel-halo-pt", "circle-radius", 7 + 20 * k);
        map.current.setPaintProperty("sel-halo-pt", "circle-opacity", 0.35 * (1 - k));
        if (k < 1) requestAnimationFrame(step);
      };
      requestAnimationFrame(step);
    }
  }
  useEffect(() => updateSel(true), [selected, ready, assets.data, layers.data]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => updateSel(false), [scores.data]); // eslint-disable-line react-hooks/exhaustive-deps

  // ---- planner: numbered package pins
  useEffect(() => {
    const m = map.current;
    pinMarkers.current.forEach((mk) => mk.remove());
    pinMarkers.current = [];
    if (!ready || !m || !pins) return;
    for (const p of [...pins].sort((a, b) => b.n - a.n)) {
      const div = document.createElement("div");
      const dark = p.rc >= 3;
      div.setAttribute("aria-hidden", "true");
      div.style.cssText = `width:20px;height:20px;border-radius:50%;background:${RISK_COLORS[p.rc]};border:1.5px solid #111A24;` +
        `display:grid;place-items:center;font:600 10.5px/1 'Public Sans Variable',sans-serif;font-variant-numeric:tabular-nums;` +
        `color:${dark ? "#F6F7F9" : "#111A24"};cursor:pointer`;
      div.textContent = String(p.n);
      div.title = `${p.n}. ${p.id}`;
      div.addEventListener("click", (e) => { e.stopPropagation(); clickRef.current?.(p.id); });
      pinMarkers.current.push(new maplibregl.Marker({ element: div }).setLngLat(p.lonlat).addTo(m));
    }
    // spread pins that would sit on top of each other at the current zoom
    const spread = () => {
      const pts = pinMarkers.current.map((mk) => m.project(mk.getLngLat()));
      const groups: number[][] = [];
      pts.forEach((pt, i) => {
        const g = groups.find((gr) => pt.dist(pts[gr[0]]) < 22);
        if (g) g.push(i); else groups.push([i]);
      });
      for (const g of groups) {
        g.forEach((i, k) => {
          if (g.length === 1) { pinMarkers.current[i].setOffset([0, 0]); return; }
          const a = (2 * Math.PI * k) / g.length - Math.PI / 2, r = 12 + 2 * g.length;
          pinMarkers.current[i].setOffset([Math.round(r * Math.cos(a)), Math.round(r * Math.sin(a))]);
        });
      }
    };
    m.on("zoomend", spread);
    m.once("idle", spread);
    if (pins.length) {
      const xs = pins.map((p) => p.lonlat[0]), ys = pins.map((p) => p.lonlat[1]);
      m.fitBounds([[Math.min(...xs), Math.min(...ys)], [Math.max(...xs), Math.max(...ys)]],
        { padding: { top: 90, bottom: 50, left: 50, right: 50 }, maxZoom: 15.5, duration: REDUCED ? 0 : 600 });
    }
    return () => { m.off("zoomend", spread); };
  }, [pins, ready, layers.data]); // after the zone framing, so the package framing wins

  // ---- fly-to
  useEffect(() => {
    if (!flyTo || !map.current || !ready || flyTo === staleFly.current) return;
    map.current.flyTo({ center: flyTo.lonlat, zoom: flyTo.zoom ?? 16.2, duration: REDUCED ? 0 : 900, essential: true,
      });
  }, [flyTo, mode, ready]);

  const loading = !ready || assets.isLoading || layers.isLoading;
  return (
    <div className={className || "relative h-full"}>
      <div ref={el} style={{ position: "absolute", inset: 0 }} aria-label="Map of demo zones with assets coloured by risk" role="region" />
      {loading && (
        <div className="absolute inset-0 grid place-items-center bg-paper-2/60 pointer-events-none">
          <span className="text-xs text-muted">Loading map layers</span>
        </div>
      )}
      {(assets.isError || layers.isError) && (
        <div className="absolute top-3 left-3 bg-card border border-rule rounded-md px-3 py-2 text-xs text-warn">
          Map layers could not load. The queue still works.
        </div>
      )}
      {basemap === "none" && (
        <div className="absolute bottom-3 left-3 bg-card/95 border border-rule rounded-md px-2.5 py-1.5 text-2xs text-ink-2">
          Offline: basemap unavailable, InfraPath layers shown on plain paper
        </div>
      )}
    </div>
  );
}

/** Hide basemap place labels whose name repeats one of our zone labels; other neighbourhood
 *  names stay for orientation. Falls back to leaving the layer alone if its filter is legacy syntax. */
function hideDuplicatePlaceLabels(m: MLMap, names: string[]) {
  const lower = names.map((n) => n.toLowerCase());
  for (const l of m.getStyle().layers ?? []) {
    if (l.type !== "symbol" || !/place/.test(l.id) || /country|state|city|continent/.test(l.id)) continue;
    const name: any = ["downcase", ["to-string", ["coalesce", ["get", "name:en"], ["get", "name:latin"], ["get", "name"]]]];
    const notDup: any = ["!", ["in", name, ["literal", lower]]];
    const cur = m.getFilter(l.id) as any;
    try {
      m.setFilter(l.id, cur ? ["all", cur, notDup] : notDup);
    } catch { /* legacy filter: leave as is */ }
  }
}
