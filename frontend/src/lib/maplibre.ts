/**
 * MapLibre 6 finds its worker relative to its own module URL, which a production bundle does not keep, so the
 * map never drew outside dev mode. Bundle the worker (with its shared chunk) through Vite and register its URL.
 */
import * as maplibregl from "maplibre-gl";
import workerUrl from "maplibre-gl/dist/maplibre-gl-worker.mjs?worker&url";

maplibregl.setWorkerUrl(workerUrl);

export { maplibregl };
