import { readFileSync } from "node:fs";
import path from "node:path";
import type { FeatureCollection, MultiPolygon, Polygon, Position } from "geojson";

type StateShape = {
  name: string;
  bbox: [west: number, south: number, east: number, north: number];
  polygons: Position[][][];
};

let cache: StateShape[] | undefined;

function loadStates(): StateShape[] {
  if (cache) return cache;
  const file = path.join(process.cwd(), "public", "geo", "india-states.json");
  const data = JSON.parse(readFileSync(file, "utf8")) as FeatureCollection<
    Polygon | MultiPolygon,
    { name: string }
  >;

  cache = data.features.map((feature) => {
    const polygons =
      feature.geometry.type === "Polygon"
        ? [feature.geometry.coordinates]
        : feature.geometry.coordinates;
    let west = 180;
    let south = 90;
    let east = -180;
    let north = -90;
    for (const polygon of polygons) {
      for (const [lng, lat] of polygon[0]) {
        west = Math.min(west, lng);
        east = Math.max(east, lng);
        south = Math.min(south, lat);
        north = Math.max(north, lat);
      }
    }
    return { name: feature.properties.name, bbox: [west, south, east, north], polygons };
  });
  return cache;
}

function inRing(lng: number, lat: number, ring: Position[]) {
  let inside = false;
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const [xi, yi] = ring[i];
    const [xj, yj] = ring[j];
    if (yi > lat !== yj > lat && lng < ((xj - xi) * (lat - yi)) / (yj - yi) + xi) {
      inside = !inside;
    }
  }
  return inside;
}

function contains(state: StateShape, lat: number, lng: number) {
  const [west, south, east, north] = state.bbox;
  if (lng < west || lng > east || lat < south || lat > north) return false;
  return state.polygons.some(
    ([outer, ...holes]) => inRing(lng, lat, outer) && !holes.some((hole) => inRing(lng, lat, hole)),
  );
}

/** Distances (degrees) tried around a point that falls just off a simplified coastline. */
const COAST_SEARCH_DEGREES = [0.02, 0.05, 0.1];

/** The state or union territory at a point, or null if it is outside India. */
export function findState(lat: number, lng: number): string | null {
  const states = loadStates();
  const exact = states.find((state) => contains(state, lat, lng));
  if (exact) return exact.name;

  for (const distance of COAST_SEARCH_DEGREES) {
    for (let step = 0; step < 8; step++) {
      const angle = (step * Math.PI) / 4;
      const nearLat = lat + Math.sin(angle) * distance;
      const nearLng = lng + Math.cos(angle) * distance;
      const near = states.find((state) => contains(state, nearLat, nearLng));
      if (near) return near.name;
    }
  }
  return null;
}

export function stateNames(): string[] {
  return loadStates().map((state) => state.name);
}
