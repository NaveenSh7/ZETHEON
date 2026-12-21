import type { Map as MapLibreMap } from "maplibre-gl";
import type { Feature, Point } from "geojson";
import { themeColor } from "@/lib/theme";

export type PlottedPoint = {
  id: string;
  lng: number;
  lat: number;
  approximate: boolean;
  community: boolean;
};

export const POINT_LAYERS = ["points-approximate", "points-open", "points-community"];

export function toFeatures(points: PlottedPoint[]): Feature<Point>[] {
  return points.map(({ id, lng, lat, approximate, community }) => ({
    type: "Feature",
    properties: { id, approximate, community },
    geometry: { type: "Point", coordinates: [lng, lat] },
  }));
}

/** Solid dots are precise. Wide, hollow rings mark approximate locations. */
export function addPointLayers(map: MapLibreMap, points: PlottedPoint[]) {
  map.addSource("points", {
    type: "geojson",
    data: { type: "FeatureCollection", features: toFeatures(points) },
  });
  // Keep place names readable on top of the dots.
  const below = "places";
  const record = themeColor("map-record");
  const community = themeColor("map-community");
  const color = ["case", ["get", "community"], community, record] as never;
  map.addLayer(
    {
      id: "points-approximate",
      type: "circle",
      source: "points",
      filter: ["get", "approximate"],
      paint: {
        // From zoom 6 the ring covers about APPROX_RADIUS_KM on the ground, so it
        // doesn't suggest more precision than there is.
        "circle-radius": [
          "interpolate",
          ["exponential", 2],
          ["zoom"],
          4,
          4.5,
          6,
          14,
          12,
          14 * 2 ** 6,
        ],
        "circle-color": color,
        "circle-opacity": ["interpolate", ["linear"], ["zoom"], 6, 0.12, 9, 0.05],
        "circle-stroke-color": color,
        "circle-stroke-width": 1.5,
        "circle-stroke-opacity": 0.75,
      },
    },
    below,
  );
  const radius = ["interpolate", ["linear"], ["zoom"], 4, 3, 8, 5.5, 12, 8] as never;
  map.addLayer(
    {
      id: "points-open",
      type: "circle",
      source: "points",
      filter: ["all", ["!", ["get", "approximate"]], ["!", ["get", "community"]]],
      paint: {
        "circle-radius": radius,
        "circle-color": record,
        "circle-opacity": 0.9,
        "circle-stroke-color": themeColor("map-record-edge"),
        "circle-stroke-width": 0.8,
      },
    },
    below,
  );
  map.addLayer(
    {
      id: "points-community",
      type: "circle",
      source: "points",
      filter: ["all", ["!", ["get", "approximate"]], ["get", "community"]],
      paint: {
        "circle-radius": ["interpolate", ["linear"], ["zoom"], 4, 5, 8, 7.5, 12, 10],
        "circle-color": community,
        "circle-stroke-color": themeColor("map-community-edge"),
        "circle-stroke-width": 1.8,
      },
    },
    below,
  );
}
