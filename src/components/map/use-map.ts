"use client";

import { useEffect, useRef, useState } from "react";
import type { Map as MapLibreMap, MapOptions } from "maplibre-gl";

/**
 * Creates a map in the returned container once the page is in the browser.
 * `map` is null until its style has loaded.
 */
export function useMap(options?: Partial<MapOptions>) {
  const container = useRef<HTMLDivElement>(null);
  const initialOptions = useRef(options);
  const [map, setMap] = useState<MapLibreMap | null>(null);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    let cancelled = false;
    let created: MapLibreMap | undefined;
    // MapLibre needs browser APIs and is large, so it's only loaded here.
    import("./base-map")
      .then(async ({ createMap }) => {
        if (cancelled || !container.current) return;
        created = await createMap(container.current, initialOptions.current);
        if (cancelled) return created.remove();
        created.once("load", () => {
          if (!cancelled) setMap(created!);
        });
      })
      .catch((error) => {
        console.error(error);
        if (!cancelled) setFailed(true);
      });
    return () => {
      cancelled = true;
      setMap(null);
      created?.remove();
    };
  }, []);

  return { container, map, failed };
}
