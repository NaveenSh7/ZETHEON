import type { MapData } from "@/server/queries";

export type MapPoint = {
  id: string;
  lng: number;
  lat: number;
  /** Index into species, or -1 when unidentified. */
  species: number;
  month: number;
  year: number;
  state: string;
  approximate: boolean;
  community: boolean;
  /** What the dot is called: the sharer's own name for it, or else the species. */
  name: string | null;
};

export type MapSpecies = { slug: string; name: string; group: string; photo: string | null };

export async function fetchMapData(signal: AbortSignal) {
  const response = await fetch("/api/map-data", { signal });
  if (!response.ok) throw new Error(`Map data request failed: ${response.status}`);
  const data = (await response.json()) as MapData;
  const species: MapSpecies[] = data.species.map(([slug, name, group, photo]) => ({
    slug,
    name,
    group,
    photo,
  }));
  const points: MapPoint[] = data.points.map(
    ([id, lng, lat, speciesIndex, month, year, state, approximate, community, ownName]) => ({
      id,
      lng,
      lat,
      species: speciesIndex,
      month,
      year,
      state: data.states[state],
      approximate: approximate === 1,
      community: community === 1,
      name: ownName ?? (speciesIndex >= 0 ? species[speciesIndex].name : null),
    }),
  );
  return { species, points, states: data.states };
}

export type LoadedMapData = Awaited<ReturnType<typeof fetchMapData>>;
