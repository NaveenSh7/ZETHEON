import { parseGroup } from "./records";

export type MapFilters = {
  species: string | null;
  group: string | null;
  state: string | null;
  month: number | null;
  year: number | null;
  source: "community" | "open" | null;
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
  const source = one("source");
  return {
    species: one("species"),
    group: parseGroup(one("group")) ?? null,
    state: one("state"),
    month: whole("month", 1, 12),
    year: whole("year", 1900, 2200),
    source: source === "community" || source === "open" ? source : null,
  };
}
