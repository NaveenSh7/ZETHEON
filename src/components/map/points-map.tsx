"use client";

import { useEffect, useState } from "react";
import { useMap } from "./use-map";
import type { PlottedPoint } from "./point-layers";

/** A small map of a fixed set of sightings. */
export function PointsMap({
  points,
  zoom,
  label,
  className = "",
}: {
  points: PlottedPoint[];
  /** Set to centre on a single point. Leave out to show all of India. */
  zoom?: number;
  label: string;
  className?: string;
}) {
  const [options] = useState(() => ({
    cooperativeGestures: true,
    ...(zoom && points[0]
      ? { bounds: undefined, center: [points[0].lng, points[0].lat] as [number, number], zoom }
      : {}),
  }));
  const { container, map, failed } = useMap(options);

  useEffect(() => {
    if (!map) return;
    import("./point-layers").then(({ addPointLayers }) => {
      // The map may have been removed while this loaded.
      if (map.getContainer().isConnected && !map.getSource("points")) addPointLayers(map, points);
    });
  }, [map, points]);

  return (
    <div className={`relative overflow-hidden rounded-photo bg-map-outside ${className}`}>
      <div ref={container} role="region" aria-label={label} className="size-full" />
      {failed && (
        <p className="absolute inset-0 grid place-items-center p-4 text-center text-soft">
          The map couldn’t load. Check your connection, then reload the page.
        </p>
      )}
    </div>
  );
}
