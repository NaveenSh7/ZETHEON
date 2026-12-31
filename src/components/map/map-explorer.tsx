"use client";

import Image from "next/image";
import Link from "next/link";
import { Avatar } from "../avatar";
import { useRouter } from "next/navigation";
import {
  useDeferredValue,
  useEffect,
  useMemo,
  useRef,
  useState,
  useSyncExternalStore,
} from "react";
import { GROUPS, MONTHS, formatDate, plural } from "@/lib/records";
import { fetchMapData, type LoadedMapData, type MapPoint } from "@/lib/map-data";
import { NO_FILTERS, type MapFilters } from "@/lib/map-filters";
import { lookSnapshot, parseLook, saveLook, subscribeLook } from "@/lib/map-views";
import { photoVariant } from "@/lib/photo-url";
import type { SightingPreview } from "@/server/queries";
import { CloseIcon, LocateIcon } from "../icons";
import { SpeciesPicker } from "../species-picker";
import { LayerPicker } from "./layer-picker";
import { useMap } from "./use-map";

const SPECIES_SHOWN = 40;
const CLICK_RADIUS = 6;
/** Fingers are less exact than a mouse pointer. */
const TAP_RADIUS = 14;
const MAX_SELECTED = 24;
/** From this width the list sits beside the map. Below it, a card over the map shows what's tapped. */
const WIDE = "(min-width: 64rem)";
/** About how much of the bottom of the map the card covers. */
const CARD_ROOM = 180;

type Pixel = { x: number; y: number };

const subscribeWide = (listener: () => void) => {
  const query = window.matchMedia(WIDE);
  query.addEventListener("change", listener);
  return () => query.removeEventListener("change", listener);
};
const isWide = () => window.matchMedia(WIDE).matches;

type Bounds = { west: number; south: number; east: number; north: number };

/** Sightings shared on Zetheon unless the source says otherwise. */
function fromSource(point: MapPoint, source: MapFilters["source"]) {
  return source === "all" || point.community === (source !== "open");
}

function matches(point: MapPoint, filters: MapFilters, data: LoadedMapData) {
  const species = point.species >= 0 ? data.species[point.species] : undefined;
  return (
    fromSource(point, filters.source) &&
    (!filters.species || species?.slug === filters.species) &&
    (!filters.group || species?.group === filters.group) &&
    (!filters.state || point.state === filters.state) &&
    (!filters.month || point.month === filters.month) &&
    (!filters.year || point.year === filters.year)
  );
}

function toQuery(filters: MapFilters) {
  const params = new URLSearchParams();
  for (const [key, value] of Object.entries(filters))
    if (value !== null) params.set(key, String(value));
  const query = params.toString();
  return query ? `?${query}` : "";
}

/**
 * Next.js keeps visited pages in memory. The key gives each new visit its own
 * filters, while going back still returns to the map as it was left.
 */
export function MapExplorer(props: { initialFilters: MapFilters }) {
  const { bfcacheId } = useRouter();
  return <Explorer key={bfcacheId} {...props} />;
}

function Explorer({ initialFilters }: { initialFilters: MapFilters }) {
  const { container, map, failed: mapFailed } = useMap();
  const [filters, setFilters] = useState(initialFilters);
  const [data, setData] = useState<LoadedMapData | null>(null);
  const [dataFailed, setDataFailed] = useState(false);
  const [bounds, setBounds] = useState<Bounds | null>(null);
  const [selected, setSelected] = useState<Selected | null>(null);
  const [locationNote, setLocationNote] = useState<string | null>(null);
  const [layersReady, setLayersReady] = useState(false);
  // Map type and details are remembered on this device, separately from the filters.
  const savedLook = useSyncExternalStore(subscribeLook, lookSnapshot, () => "");
  const look = useMemo(() => parseLook(savedLook), [savedLook]);
  const wide = useSyncExternalStore(subscribeWide, isWide, () => false);

  const update = (change: Partial<MapFilters>) => {
    setSelected(null);
    setFilters((current) => ({ ...current, ...change }));
  };

  useEffect(() => {
    const controller = new AbortController();
    fetchMapData(controller.signal)
      .then(setData)
      .catch((error) => {
        if (controller.signal.aborted) return;
        console.error(error);
        setDataFailed(true);
      });
    return () => controller.abort();
  }, []);

  // Keep the address in step with the filters, so a view can be shared.
  useEffect(() => {
    window.history.replaceState(window.history.state, "", `/map${toQuery(filters)}`);
  }, [filters]);

  const visible = useMemo(
    () => (data ? data.points.filter((point) => matches(point, filters, data)) : []),
    [data, filters],
  );

  // Draw the points, and redraw when the filters change.
  useEffect(() => {
    if (!map) return;
    let cancelled = false;
    import("./point-layers").then(({ addPointLayers, addExplorerLayers, toFeatures }) => {
      if (cancelled) return;
      const source = map.getSource("points") as
        { setData: (data: GeoJSON.FeatureCollection) => void } | undefined;
      if (source) source.setData({ type: "FeatureCollection", features: toFeatures(visible) });
      else {
        addPointLayers(map, visible);
        addExplorerLayers(map);
      }
      setLayersReady(true);
    });
    return () => {
      cancelled = true;
    };
  }, [map, visible]);

  useEffect(() => {
    if (!map) return;
    let cancelled = false;
    import("./base-map").then(({ applyLook }) => {
      if (!cancelled) applyLook(map, look);
    });
    return () => {
      cancelled = true;
    };
    // Again once the points are drawn, so their names suit the satellite photo too.
  }, [map, look, layersReady]);

  useEffect(() => {
    if (!map || !layersReady) return;
    let cancelled = false;
    import("./point-layers").then(({ showSelected }) => {
      if (!cancelled) showSelected(map, selected?.ids ?? []);
    });
    return () => {
      cancelled = true;
    };
  }, [map, layersReady, selected]);

  useEffect(() => {
    if (!map || !layersReady) return;
    const readBounds = () => {
      const view = map.getBounds();
      setBounds({
        west: view.getWest(),
        south: view.getSouth(),
        east: view.getEast(),
        north: view.getNorth(),
      });
    };
    let cancelled = false;
    let cleanUp = () => {};
    import("./point-layers").then(({ POINT_LAYERS }) => {
      if (cancelled) return;
      // A sighting's name can be tapped as well as its dot.
      const layers = [...POINT_LAYERS, "points-labels"];
      const onClick = (event: { point: Pixel }) => {
        const { x, y } = event.point;
        const onPhone = !isWide();
        const radius = onPhone ? TAP_RADIUS : CLICK_RADIUS;
        const found = map.queryRenderedFeatures(
          [
            [x - radius, y - radius],
            [x + radius, y + radius],
          ],
          { layers },
        );
        const distance = (feature: (typeof found)[number]) => {
          if (feature.geometry.type !== "Point") return Infinity;
          const [lng, lat] = feature.geometry.coordinates;
          const at = map.project([lng, lat]);
          return (at.x - x) ** 2 + (at.y - y) ** 2;
        };
        // Zoomed in, an approximate ring covers a wide area. When the tap is on a dot or a
        // name, the rings around it aren't what was meant.
        const onDot = found.filter(
          (feature) =>
            feature.layer.id !== "points-approximate" || distance(feature) <= (radius + 8) ** 2,
        );
        // Nearest first, so the card starts with the dot under the finger.
        const nearestFirst = (onDot.length > 0 ? onDot : found)
          .map((feature) => ({ id: String(feature.properties.id), distance: distance(feature) }))
          .sort((a, b) => a.distance - b.distance);
        const ids = [...new Set(nearestFirst.map((feature) => feature.id))];
        setSelected(ids.length > 0 ? { ids: ids.slice(0, MAX_SELECTED), total: ids.length } : null);
        // The card covers the bottom of the map, so a dot there moves up into view.
        const clear = map.getContainer().clientHeight - CARD_ROOM;
        if (onPhone && ids.length > 0 && y > clear - 16) {
          const animate = !window.matchMedia("(prefers-reduced-motion: reduce)").matches;
          map.panBy([0, y - clear / 2], { animate });
        }
      };
      const onMove = (event: { point: Pixel }) => {
        const over = map.queryRenderedFeatures([event.point.x, event.point.y], { layers });
        map.getCanvas().style.cursor = over.length > 0 ? "pointer" : "";
      };
      map.on("moveend", readBounds);
      map.on("click", onClick);
      map.on("mousemove", onMove);
      readBounds();
      cleanUp = () => {
        map.off("moveend", readBounds);
        map.off("click", onClick);
        map.off("mousemove", onMove);
      };
    });
    return () => {
      cancelled = true;
      cleanUp();
    };
  }, [map, layersReady]);

  // Zoom to a state when one is chosen, and back out when it's cleared.
  const fitted = useRef<{ map: typeof map; state: string | null }>({ map: null, state: null });
  useEffect(() => {
    if (!map) return;
    const isNewMap = fitted.current.map !== map;
    const sameState = fitted.current.state === filters.state;
    fitted.current = { map, state: filters.state };
    // A new map already starts with all of India in view.
    if (isNewMap ? filters.state === null : sameState) return;
    const animate = !window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    let cancelled = false;
    import("./base-map").then(async ({ stateBounds, INDIA_VIEW }) => {
      const target = filters.state ? await stateBounds(filters.state) : INDIA_VIEW;
      if (!cancelled && target) map.fitBounds(target, { padding: 32, animate });
    });
    return () => {
      cancelled = true;
    };
  }, [map, filters.state]);

  const deferredBounds = useDeferredValue(bounds);
  const inView = useMemo(() => {
    if (!data || !deferredBounds) return null;
    const { west, south, east, north } = deferredBounds;
    const counts = new Map<number, number>();
    let total = 0;
    for (const point of visible) {
      if (point.lng < west || point.lng > east || point.lat < south || point.lat > north) continue;
      total += 1;
      if (point.species >= 0) counts.set(point.species, (counts.get(point.species) ?? 0) + 1);
    }
    const species = [...counts]
      .map(([index, count]) => ({ ...data.species[index], count }))
      .sort((a, b) => b.count - a.count || a.name.localeCompare(b.name));
    return { total, species };
  }, [data, visible, deferredBounds]);

  // The choices only offer what the chosen source has, so they don't lead to an empty map.
  const fromChosen = useMemo(
    () => (data ? data.points.filter((point) => fromSource(point, filters.source)) : []),
    [data, filters.source],
  );
  const present = useMemo(
    () => new Set(fromChosen.flatMap((point) => (point.species >= 0 ? [point.species] : []))),
    [fromChosen],
  );
  const options = useMemo(
    () =>
      data?.species
        .filter((_, index) => present.has(index))
        .map(({ slug, name }) => ({ slug, name })) ?? [],
    [data, present],
  );
  const chosenSpecies = data?.species.find((row) => row.slug === filters.species);
  const years = useMemo(
    () => [...new Set(fromChosen.map((point) => point.year))].sort((a, b) => b - a),
    [fromChosen],
  );
  const states = useMemo(
    () => [...new Set(fromChosen.map((point) => point.state))].sort(),
    [fromChosen],
  );
  // Some groups have no sightings yet, so there would be nothing to filter to.
  const groups = useMemo(() => {
    const groupsPresent = new Set([...present].map((index) => data?.species[index].group));
    return GROUPS.filter(
      (group) => !data || groupsPresent.has(group.id) || filters.group === group.id,
    );
  }, [data, present, filters.group]);
  const filtered = Object.values(filters).some((value) => value !== null);

  const goToMe = () => {
    setLocationNote(null);
    if (!navigator.geolocation) {
      setLocationNote("This browser can’t share your location. Choose a state instead.");
      return;
    }
    navigator.geolocation.getCurrentPosition(
      ({ coords }) => map?.flyTo({ center: [coords.longitude, coords.latitude], zoom: 9 }),
      () =>
        setLocationNote(
          "Your location isn’t available. Allow it in your browser, or choose a state.",
        ),
      { timeout: 10_000, maximumAge: 300_000 },
    );
  };

  return (
    <div className="grid lg:h-[calc(100dvh-4rem)] lg:grid-cols-[23rem_minmax(0,1fr)]">
      <section
        aria-label="Filters and results"
        className="order-2 flex min-h-0 flex-col lg:order-1 lg:border-r lg:border-line"
      >
        <div className="space-y-4 border-b border-line p-4 lg:p-5">
          <SpeciesPicker
            label="Find a species"
            options={options}
            value={chosenSpecies ? { slug: chosenSpecies.slug, name: chosenSpecies.name } : null}
            onChange={(species) => update({ species: species?.slug ?? null })}
            placeholder="Tiger, kingfisher, banyan"
          />
          <fieldset>
            <legend className="sr-only">Group</legend>
            <div className="flex flex-wrap gap-1.5">
              {groups.map((group) => {
                const active = filters.group === group.id;
                return (
                  <button
                    key={group.id}
                    type="button"
                    aria-pressed={active}
                    onClick={() => update({ group: active ? null : group.id })}
                    className="type-narrow rounded-full border border-line px-3 py-1 hover:border-ink aria-pressed:border-selected aria-pressed:bg-selected aria-pressed:text-white"
                  >
                    {group.label}
                  </button>
                );
              })}
            </div>
          </fieldset>
          <div className="grid grid-cols-2 gap-2">
            <FilterSelect
              label="State"
              value={filters.state}
              onChange={(state) => update({ state })}
              all="All of India"
              options={states.map((state) => [state, state])}
            />
            <FilterSelect
              label="Month"
              value={filters.month?.toString() ?? null}
              onChange={(month) => update({ month: month ? Number(month) : null })}
              all="Any month"
              options={MONTHS.map((month, index) => [String(index + 1), month])}
            />
            <FilterSelect
              label="Year"
              value={filters.year?.toString() ?? null}
              onChange={(year) => update({ year: year ? Number(year) : null })}
              all="Any year"
              options={years.map((year) => [String(year), String(year)])}
            />
            <FilterSelect
              label="Source"
              value={filters.source}
              onChange={(source) => update({ source: source as MapFilters["source"] })}
              all="Shared on Zetheon"
              options={[
                ["open", "Open records"],
                ["all", "All records"],
              ]}
            />
          </div>
          <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
            <button
              type="button"
              onClick={goToMe}
              disabled={!map}
              className="button-quiet px-3 py-2"
            >
              <LocateIcon className="size-5" />
              Near me
            </button>
            {filtered && (
              <button type="button" className="text-link" onClick={() => update(NO_FILTERS)}>
                Clear filters
              </button>
            )}
          </div>
          {locationNote && (
            <p role="status" className="text-[0.95rem] text-alert">
              {locationNote}
            </p>
          )}
        </div>

        <div className="min-h-0 flex-1 overflow-y-auto p-4 lg:p-5">
          {dataFailed ? (
            <p>The sightings couldn’t load. Check your connection, then reload the page.</p>
          ) : selected && data && wide ? (
            <SelectedSightings selected={selected} onClose={() => setSelected(null)} />
          ) : inView ? (
            <>
              <p role="status" className="font-semibold">
                {inView.total === 0
                  ? "No sightings here"
                  : `${plural(inView.total, "sighting")} in view, ${plural(inView.species.length, "species", "species")}`}
              </p>
              {inView.total === 0 ? (
                <p className="mt-1 text-soft">
                  {filtered
                    ? "Zoom out or clear a filter to see more."
                    : filters.source === null
                      ? "Zoom out, show open records in Source, or be the first to share one from this area."
                      : "Zoom out to see more."}
                </p>
              ) : (
                <ul className="mt-3 space-y-0.5">
                  {inView.species.slice(0, SPECIES_SHOWN).map((species) => (
                    <li key={species.slug}>
                      <button
                        type="button"
                        onClick={() => update({ species: species.slug })}
                        className="flex w-full items-center gap-3 rounded-control p-1.5 text-left hover:bg-mist"
                      >
                        {species.photo ? (
                          <Image
                            src={photoVariant(species.photo, "square")}
                            alt=""
                            width={40}
                            height={40}
                            unoptimized
                            className="size-10 rounded-photo bg-mist object-cover"
                          />
                        ) : (
                          <span className="size-10 rounded-photo bg-mist" />
                        )}
                        <span className="min-w-0 flex-1 truncate">{species.name}</span>
                        <span className="type-narrow pr-1 text-soft tabular-nums">
                          {species.count}
                        </span>
                      </button>
                    </li>
                  ))}
                </ul>
              )}
              {inView.species.length > SPECIES_SHOWN && (
                <p className="mt-3 text-[0.95rem] text-soft">
                  Plus {inView.species.length - SPECIES_SHOWN} more. Zoom in to narrow the list.
                </p>
              )}
              {filters.species && (
                <p className="mt-4">
                  <Link className="text-link" href={`/species/${filters.species}`}>
                    Read about this species
                  </Link>
                </p>
              )}
            </>
          ) : (
            <p className="text-soft">Loading sightings</p>
          )}
        </div>
      </section>

      <div className="relative order-1 h-[58dvh] bg-map-outside lg:order-2 lg:h-auto">
        <div
          ref={container}
          role="region"
          aria-label="Map of sightings. The list beside it shows the same sightings."
          // The credits wrap before they reach the Layers button in the bottom left.
          className="size-full [&_.maplibregl-ctrl-bottom-right]:max-w-[calc(100%-6.5rem)]"
        />
        {mapFailed && (
          <p className="absolute inset-0 grid place-items-center p-6 text-center">
            The map couldn’t load. Check your connection, then reload the page.
          </p>
        )}
        <MapLegend source={filters.source} />
        {map && <LayerPicker look={look} onChange={saveLook} />}
        {selected && !wide && (
          <PreviewCards
            key={selected.ids.join(",")}
            selected={selected}
            onClose={() => setSelected(null)}
          />
        )}
      </div>
    </div>
  );
}

function FilterSelect({
  label,
  value,
  onChange,
  all,
  options,
}: {
  label: string;
  value: string | null;
  onChange: (value: string | null) => void;
  all: string;
  options: (readonly [value: string, label: string])[];
}) {
  return (
    <label className="block">
      <span className="sr-only">{label}</span>
      <select
        className="field type-narrow px-2 py-2"
        value={value ?? ""}
        onChange={(event) => onChange(event.target.value || null)}
      >
        <option value="">{all}</option>
        {options.map(([optionValue, optionLabel]) => (
          <option key={optionValue} value={optionValue}>
            {optionLabel}
          </option>
        ))}
        {value && !options.some(([optionValue]) => optionValue === value) && (
          <option value={value}>{value}</option>
        )}
      </select>
    </label>
  );
}

/** Only explains the kinds of dot the chosen source shows. */
function MapLegend({ source }: { source: MapFilters["source"] }) {
  return (
    <ul className="type-narrow absolute top-3 left-3 space-y-1 rounded-control bg-raised/95 px-3 py-2 text-[0.95rem]">
      {source !== null && (
        <li className="flex items-center gap-2">
          <span className="size-3 rounded-full bg-map-record" />
          Open record
        </li>
      )}
      {source !== "open" && (
        <li className="flex items-center gap-2">
          <span className="size-3 rounded-full border-2 border-map-community-edge bg-map-community" />
          Shared on Zetheon
        </li>
      )}
      <li className="flex items-center gap-2">
        <span
          className={`size-3 rounded-full border-[1.5px] ${source === null ? "border-map-community bg-map-community/10" : "border-map-record bg-map-record/10"}`}
        />
        Approximate location
      </li>
    </ul>
  );
}

type Selected = { ids: string[]; total: number };

/** The selected sightings in the order asked for, null while loading. */
function useSightingPreviews(ids: string[]) {
  const [loaded, setLoaded] = useState<{ key: string; rows: SightingPreview[] | "failed" } | null>(
    null,
  );
  const key = ids.join(",");

  useEffect(() => {
    const controller = new AbortController();
    fetch(`/api/sightings?ids=${key}`, { signal: controller.signal })
      .then((response) => {
        if (!response.ok) throw new Error(`Request failed: ${response.status}`);
        return response.json() as Promise<SightingPreview[]>;
      })
      .then((result) => {
        const order = key.split(",");
        result.sort((a, b) => order.indexOf(a.id) - order.indexOf(b.id));
        setLoaded({ key, rows: result });
      })
      .catch((error) => {
        if (controller.signal.aborted) return;
        console.error(error);
        setLoaded({ key, rows: "failed" });
      });
    return () => controller.abort();
  }, [key]);

  return loaded?.key === key ? loaded.rows : null;
}

/** The sharer's own name for it if they gave one, with the species under it. */
function PreviewName({ row, className }: { row: SightingPreview; className: string }) {
  return (
    <>
      <span className={className}>{row.ownName ?? row.name ?? "Not identified yet"}</span>
      {row.ownName && row.name && (
        <span className="block truncate text-[0.95rem] text-soft">{row.name}</span>
      )}
    </>
  );
}

/** On a phone: a card over the bottom of the map, swiped sideways when several are here. */
function PreviewCards({ selected, onClose }: { selected: Selected; onClose: () => void }) {
  const rows = useSightingPreviews(selected.ids);
  const several = selected.ids.length > 1;
  const card = "flex gap-3 rounded-control border border-line bg-raised p-2";

  return (
    <section
      aria-label="Selected on the map"
      onKeyDown={(event) => event.key === "Escape" && onClose()}
      className="absolute inset-x-2 bottom-2 z-10 rounded-[10px] bg-raised pt-1.5 pb-2.5 shadow-menu"
    >
      <div className="flex items-center justify-between gap-3 pr-1 pl-3.5">
        <p role="status" className="font-semibold">
          {plural(selected.total, "sighting")} here
          {several && <span className="font-normal text-soft">, swipe to see them all</span>}
        </p>
        <button
          type="button"
          onClick={onClose}
          className="grid size-9 place-items-center rounded-control hover:bg-mist"
          aria-label="Close"
        >
          <CloseIcon className="size-5" />
        </button>
      </div>
      {rows === "failed" ? (
        <p className="px-3.5 pt-1">This couldn’t load. Tap the dot again.</p>
      ) : (
        <ul className="mt-1 flex snap-x snap-mandatory scroll-px-2.5 gap-2 overflow-x-auto overscroll-x-contain px-2.5 scrollbar-none">
          {rows === null ? (
            <li className={`${card} w-full`}>
              <span className="size-22 shrink-0 rounded-photo bg-mist" />
              <span className="text-soft">Loading</span>
            </li>
          ) : (
            rows.map((row) => (
              <li key={row.id} className={`shrink-0 snap-start ${several ? "w-[86%]" : "w-full"}`}>
                <Link href={`/sightings/${row.id}`} className={`${card} hover:bg-mist`}>
                  <Image
                    src={photoVariant(row.photoUrl, "square")}
                    alt=""
                    width={88}
                    height={88}
                    unoptimized
                    className="size-22 shrink-0 rounded-photo bg-mist object-cover"
                  />
                  <span className="min-w-0 flex-1">
                    <PreviewName row={row} className="block truncate font-semibold" />
                    <span className="block truncate text-[0.95rem] text-soft">
                      {formatDate(row.observedOn)}, {row.state}
                      {row.approximate && ", approximate"}
                    </span>
                    {row.observer ? (
                      <span className="mt-1 flex items-center gap-1.5 text-[0.95rem]">
                        <Avatar name={row.observer.name} url={row.observer.avatarUrl} size="sm" />
                        <span className="truncate">{row.observer.name}</span>
                      </span>
                    ) : (
                      <span className="mt-1 block truncate text-[0.9rem] text-soft">
                        {row.photoCredit}, via iNaturalist
                      </span>
                    )}
                  </span>
                </Link>
              </li>
            ))
          )}
        </ul>
      )}
      {selected.total > selected.ids.length && (
        <p className="px-3.5 pt-2 text-[0.9rem] text-soft">
          Showing {selected.ids.length} of {selected.total}. Zoom in to separate them.
        </p>
      )}
    </section>
  );
}

function SelectedSightings({ selected, onClose }: { selected: Selected; onClose: () => void }) {
  const rows = useSightingPreviews(selected.ids);

  return (
    <>
      <div className="flex items-center justify-between gap-3">
        <p role="status" className="font-semibold">
          {plural(selected.total, "sighting")} here
        </p>
        <button
          type="button"
          onClick={onClose}
          className="grid size-8 place-items-center rounded-control hover:bg-mist"
          aria-label="Back to everything in view"
        >
          <CloseIcon className="size-5" />
        </button>
      </div>
      {rows === "failed" && (
        <p className="mt-2">These sightings couldn’t load. Try selecting them again.</p>
      )}
      {rows === null && <p className="mt-2 text-soft">Loading sightings</p>}
      {Array.isArray(rows) && (
        <ul className="mt-3 space-y-1">
          {rows.map((row) => (
            <li key={row.id} className="relative flex gap-3 rounded-control p-1.5 hover:bg-mist">
              <Image
                src={photoVariant(row.photoUrl, "small")}
                alt=""
                width={88}
                height={72}
                unoptimized
                className="h-18 w-22 shrink-0 rounded-photo bg-mist object-cover"
              />
              <div className="min-w-0">
                {/* The whole row opens the sighting; the person's name opens their profile. */}
                <Link
                  href={`/sightings/${row.id}`}
                  className="block font-medium after:absolute after:inset-0 after:rounded-control"
                >
                  <PreviewName row={row} className="block" />
                </Link>
                <span className="block text-[0.95rem] text-soft">
                  {formatDate(row.observedOn)}, {row.state}
                  {row.approximate && ", approximate"}
                </span>
                {row.observer ? (
                  <Link
                    href={`/people/${row.observer.username}`}
                    className="relative z-10 mt-1 inline-flex max-w-full items-center gap-1.5 rounded-full py-0.5 pr-2 text-[0.95rem] font-medium hover:underline"
                  >
                    <Avatar name={row.observer.name} url={row.observer.avatarUrl} size="sm" />
                    <span className="truncate">{row.observer.name}</span>
                  </Link>
                ) : (
                  <span className="mt-1 block truncate text-[0.9rem] text-soft">
                    {row.photoCredit}, via iNaturalist
                  </span>
                )}
              </div>
            </li>
          ))}
        </ul>
      )}
      {selected.total > selected.ids.length && (
        <p className="mt-3 text-[0.95rem] text-soft">
          Showing {selected.ids.length} of {selected.total}. Zoom in to separate them.
        </p>
      )}
    </>
  );
}
