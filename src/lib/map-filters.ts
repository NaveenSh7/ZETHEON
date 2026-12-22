import { parseGroup } from "./records";

export type MapFilters = {
  species: string | null;
  group: string | null;
  state: string | null;
  month: number | null;
  year: number | null;
  /** Null shows the sightings shared on Zetheon, which is where the map starts. */
  source: "open" | "all" | null;
};

export const NO_FILTERS: MapFilters = {
  species: null,
  group: null,
  state: null,
  month: null,
  year: null,
  source: null,
};

/** Reads filters from the address, ignoring anything that isn't valid. */
export function parseMapFilters(params: Record<string, string | string[] | undefined>): MapFilters {
  const one = (key: string) => (typeof params[key] === "string" ? (params[key] as string) : null);
  const whole = (key: string, min: number, max: number) => {
    const value = Number(one(key));
    return Number.isInteger(value) && value >= min && value <= max ? value : null;
  };
  return {
    species: one("species"),
    group: parseGroup(one("group")) ?? null,
    state: one("state"),
    month: whole("month", 1, 12),
    year: whole("year", 1900, 2200),
    source: one("source") === "open" ? "open" : one("source") === "all" ? "all" : null,
  };
}
