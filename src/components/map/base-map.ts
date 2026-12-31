import {
  type LayerSpecification,
  Map as MapLibreMap,
  type MapOptions,
  NavigationControl,
  setWorkerUrl,
  type StyleSpecification,
} from "maplibre-gl";
import type { FeatureCollection, MultiPolygon, Polygon, Position } from "geojson";
import "maplibre-gl/dist/maplibre-gl.css";
import { INDIA_BOUNDS } from "@/lib/geo";
import type { MapLook } from "@/lib/map-views";
import { themeColor } from "@/lib/theme";

// Copied into public/ by scripts/copy-map-worker.mjs.
setWorkerUrl("/maplibre/maplibre-gl-worker.mjs");

export const INDIA_VIEW: [[number, number], [number, number]] = [
  [INDIA_BOUNDS.west, INDIA_BOUNDS.south],
  [INDIA_BOUNDS.east, INDIA_BOUNDS.north],
];

type StatesGeoJson = FeatureCollection<Polygon | MultiPolygon, { name: string }>;

function ringArea(ring: Position[]) {
  let area = 0;
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    area += ring[j][0] * ring[i][1] - ring[i][0] * ring[j][1];
  }
  return area / 2;
}

function centroid(ring: Position[]): Position {
  let x = 0;
  let y = 0;
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const cross = ring[j][0] * ring[i][1] - ring[i][0] * ring[j][1];
    x += (ring[j][0] + ring[i][0]) * cross;
    y += (ring[j][1] + ring[i][1]) * cross;
  }
  const factor = 6 * ringArea(ring);
  return [x / factor, y / factor];
}

const largestRing = (geometry: Polygon | MultiPolygon) =>
  (geometry.type === "Polygon" ? [geometry.coordinates] : geometry.coordinates)
    .map((polygon) => polygon[0])
    .reduce((best, ring) => (Math.abs(ringArea(ring)) > Math.abs(ringArea(best)) ? ring : best));

let statesPromise: Promise<StatesGeoJson> | undefined;

export function loadStates() {
  statesPromise ??= fetch("/geo/india-states.json")
    .then((response) => {
      if (!response.ok) throw new Error(`State boundaries failed to load: ${response.status}`);
      return response.json() as Promise<StatesGeoJson>;
    })
    .catch((error) => {
      statesPromise = undefined;
      throw error;
    });
  return statesPromise;
}

export async function stateBounds(
  name: string,
): Promise<[[number, number], [number, number]] | null> {
  const feature = (await loadStates()).features.find((f) => f.properties.name === name);
  if (!feature) return null;
  const points =
    feature.geometry.type === "Polygon"
      ? feature.geometry.coordinates.flat()
      : feature.geometry.coordinates.flat(2);
  const lngs = points.map((point) => point[0]);
  const lats = points.map((point) => point[1]);
  return [
    [Math.min(...lngs), Math.min(...lats)],
    [Math.max(...lngs), Math.max(...lats)],
  ];
}

const label = ["coalesce", ["get", "name:en"], ["get", "name:latin"], ["get", "name"]] as const;

/**
 * A quiet base map. It leaves out OpenStreetMap's boundary and country-label
 * layers on purpose: the national and state borders come from DataMeet's
 * dataset instead, which follows India's official boundaries.
 */
async function buildStyle(): Promise<StyleSpecification> {
  const states = await loadStates();
  const roads = (
    id: string,
    classes: string[],
    minzoom: number,
    width: number,
  ): LayerSpecification => ({
    id,
    type: "line",
    source: "osm",
    "source-layer": "transportation",
    minzoom,
    filter: ["match", ["get", "class"], classes, true, false],
    layout: { "line-cap": "round", "line-join": "round" },
    paint: {
      "line-color": themeColor("map-road"),
      "line-width": ["interpolate", ["exponential", 1.5], ["zoom"], minzoom, 0.5, 16, width],
    },
  });

  return {
    version: 8,
    glyphs: "https://tiles.openfreemap.org/fonts/{fontstack}/{range}.pbf",
    sources: {
      osm: { type: "vector", url: "https://tiles.openfreemap.org/planet" },
      states: {
        type: "geojson",
        data: states,
        attribution:
          'Boundaries: <a href="https://github.com/datameet/maps">DataMeet</a> (CC BY 4.0)',
      },
      "state-labels": {
        type: "geojson",
        data: {
          type: "FeatureCollection",
          features: states.features.map((feature) => ({
            type: "Feature",
            properties: feature.properties,
            geometry: { type: "Point", coordinates: centroid(largestRing(feature.geometry)) },
          })),
        },
      },
    },
    layers: [
      {
        id: "background",
        type: "background",
        paint: { "background-color": themeColor("map-outside") },
      },
      {
        id: "india",
        type: "fill",
        source: "states",
        paint: { "fill-color": themeColor("map-land") },
      },
      {
        id: "wood",
        type: "fill",
        source: "osm",
        "source-layer": "landcover",
        filter: ["==", ["get", "class"], "wood"],
        paint: { "fill-color": themeColor("map-wood"), "fill-opacity": 0.8 },
      },
      {
        id: "protected",
        type: "fill",
        source: "osm",
        "source-layer": "park",
        paint: { "fill-color": themeColor("map-protected"), "fill-opacity": 0.7 },
      },
      {
        // Only on the satellite view, where a fill would hide the photo.
        id: "protected-lines",
        type: "line",
        source: "osm",
        "source-layer": "park",
        layout: { visibility: "none" },
        paint: { "line-color": "#a6f09a", "line-width": 1.1, "line-opacity": 0.7 },
      },
      {
        id: "water",
        type: "fill",
        source: "osm",
        "source-layer": "water",
        paint: { "fill-color": themeColor("map-water") },
      },
      {
        id: "rivers",
        type: "line",
        source: "osm",
        "source-layer": "waterway",
        paint: { "line-color": themeColor("map-water"), "line-width": 1 },
      },
      roads("roads-minor", ["minor", "service", "track", "tertiary"], 12, 8),
      roads("roads-main", ["primary", "secondary"], 9, 11),
      roads("roads-major", ["motorway", "trunk"], 6, 14),
      {
        id: "state-lines",
        type: "line",
        source: "states",
        // The outlines are simplified, so they fade before that becomes visible.
        maxzoom: 11,
        paint: {
          "line-color": themeColor("map-border"),
          "line-width": ["interpolate", ["linear"], ["zoom"], 3, 0.6, 8, 1.4],
          "line-opacity": ["interpolate", ["linear"], ["zoom"], 8, 0.8, 11, 0],
        },
      },
      {
        id: "protected-labels",
        type: "symbol",
        source: "osm",
        "source-layer": "park",
        minzoom: 8,
        filter: ["==", ["geometry-type"], "Point"],
        layout: {
          "text-field": label as never,
          "text-font": ["Noto Sans Italic"],
          "text-size": 11.5,
          "text-max-width": 8,
        },
        paint: {
          "text-color": themeColor("map-protected-label"),
          "text-halo-color": themeColor("map-halo"),
          "text-halo-width": 1.2,
        },
      },
      {
        id: "places",
        type: "symbol",
        source: "osm",
        "source-layer": "place",
        minzoom: 5.5,
        filter: ["match", ["get", "class"], ["city", "town", "village"], true, false],
        layout: {
          "text-field": label as never,
          "text-font": ["Noto Sans Regular"],
          "text-size": ["match", ["get", "class"], "city", 13, "town", 12, 11],
          "text-max-width": 8,
          "symbol-sort-key": ["get", "rank"],
        },
        paint: {
          "text-color": themeColor("map-place-label"),
          "text-halo-color": themeColor("map-halo"),
          "text-halo-width": 1.3,
        },
      },
      {
        id: "state-names",
        type: "symbol",
        source: "state-labels",
        minzoom: 4,
        maxzoom: 7.5,
        layout: {
          "text-field": ["get", "name"],
          "text-font": ["Noto Sans Regular"],
          "text-size": ["interpolate", ["linear"], ["zoom"], 4, 11, 7, 14],
          "text-max-width": 7,
        },
        paint: {
          "text-color": themeColor("map-state-label"),
          "text-halo-color": themeColor("map-halo"),
          "text-halo-width": 1.5,
        },
      },
    ],
  };
}

/**
 * Sentinel-2 cloudless by EOX: a cloud-free picture of the Earth made from a year of
 * Sentinel-2 photos, sharp to about 10 metres. EOX's tile service is free for
 * non-commercial sites. A commercial one needs a licence from EOX, or another provider.
 */
const SATELLITE_TILES =
  "https://tiles.maps.eox.at/wmts/1.0.0/s2cloudless-2024_3857/default/g/{z}/{y}/{x}.jpg";
const SATELLITE_CREDIT =
  '<a href="https://s2maps.eu">Sentinel-2 cloudless - https://s2maps.eu</a> by <a href="https://eox.at">EOX IT Services GmbH</a> (Contains modified Copernicus Sentinel data 2024)';

/** Heights from Mapzen's terrain tiles, open data hosted by AWS. Shaded into hills here. */
const ELEVATION_TILES = "https://s3.amazonaws.com/elevation-tiles-prod/terrarium/{z}/{x}/{y}.png";
const ELEVATION_CREDIT =
  'Elevation: <a href="https://github.com/tilezen/joerd/blob/master/docs/attribution.md">Mapzen</a>, SRTM and GMTED2010 courtesy of the U.S. Geological Survey, ETOPO1 from NOAA';

const LABELS = [
  ["places", "map-place-label", "#ffffff"],
  ["state-names", "map-state-label", "#ffffff"],
  ["protected-labels", "map-protected-label", "#c9f5c1"],
  // Sighting names, on the full map only.
  ["points-labels", "map-state-label", "#ffffff"],
] as const;

/**
 * Switches between the drawn map, the satellite photo and the terrain map, and shows or
 * hides details. The photo and the heights are only downloaded once they're first shown.
 */
export function applyLook(map: MapLibreMap, look: MapLook) {
  const satellite = look.view === "satellite";
  const terrain = look.view === "terrain";
  if (satellite && !map.getSource("satellite")) {
    map.addSource("satellite", {
      type: "raster",
      tiles: [SATELLITE_TILES],
      tileSize: 256,
      // Sentinel-2 isn't any sharper than this. Closer in, the photo is enlarged.
      maxzoom: 14,
      attribution: SATELLITE_CREDIT,
    });
    map.addLayer({ id: "satellite", type: "raster", source: "satellite" }, "india");
  }
  if (terrain && !map.getSource("elevation")) {
    map.addSource("elevation", {
      type: "raster-dem",
      tiles: [ELEVATION_TILES],
      tileSize: 256,
      encoding: "terrarium",
      maxzoom: 12,
      attribution: ELEVATION_CREDIT,
    });
    map.addLayer(
      {
        id: "hillshade",
        type: "hillshade",
        source: "elevation",
        paint: {
          "hillshade-exaggeration": 0.55,
          "hillshade-shadow-color": themeColor("map-shadow"),
          "hillshade-accent-color": themeColor("map-shadow"),
          "hillshade-highlight-color": themeColor("map-highlight"),
        },
      },
      "water",
    );
  }

  const show = (id: string, visible: boolean) => {
    if (map.getLayer(id)) map.setLayoutProperty(id, "visibility", visible ? "visible" : "none");
  };
  show("satellite", satellite);
  show("hillshade", terrain);
  // The drawn land, forests, water and small roads would cover the photo.
  for (const id of ["india", "wood", "water", "rivers", "roads-minor"]) show(id, !satellite);
  show("protected", look.protectedAreas && !satellite);
  show("protected-lines", look.protectedAreas && satellite);
  show("protected-labels", look.protectedAreas && look.labels);
  show("places", look.labels);
  show("state-names", look.labels);

  // Light names with a dark edge can be read on a photo.
  for (const [id, color, onPhoto] of LABELS) {
    if (!map.getLayer(id)) continue;
    map.setPaintProperty(id, "text-color", satellite ? onPhoto : themeColor(color));
    map.setPaintProperty(
      id,
      "text-halo-color",
      satellite ? "rgba(0, 0, 0, 0.8)" : themeColor("map-halo"),
    );
  }
  if (map.getLayer("points-selected")) {
    map.setPaintProperty(
      "points-selected",
      "circle-stroke-color",
      satellite ? "#ffffff" : themeColor("map-state-label"),
    );
  }
  map.setPaintProperty(
    "state-lines",
    "line-color",
    satellite ? "rgba(255, 255, 255, 0.8)" : themeColor("map-border"),
  );
  for (const id of ["roads-main", "roads-major"]) {
    map.setPaintProperty(id, "line-opacity", satellite ? 0.55 : 1);
  }
}

export async function createMap(
  container: HTMLElement,
  options: Partial<Omit<MapOptions, "container" | "style">> = {},
) {
  const map = new MapLibreMap({
    container,
    style: await buildStyle(),
    bounds: INDIA_VIEW,
    fitBoundsOptions: { padding: 16 },
    maxBounds: [
      [25, -15],
      [140, 55],
    ],
    maxZoom: 16,
    dragRotate: false,
    pitchWithRotate: false,
    attributionControl: { compact: true },
    ...options,
  });
  map.touchZoomRotate.disableRotation();
  map.addControl(new NavigationControl({ showCompass: false }), "top-right");
  return map;
}
