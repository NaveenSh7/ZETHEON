/** The kinds of map the Map page can show, and which details are drawn on it. */
export const MAP_VIEWS = [
  { id: "map", label: "Map" },
  { id: "satellite", label: "Satellite" },
  { id: "terrain", label: "Terrain" },
] as const;

export type MapViewId = (typeof MAP_VIEWS)[number]["id"];

export type MapLook = {
  view: MapViewId;
  /** National parks, sanctuaries and other protected land. */
  protectedAreas: boolean;
  /** Names of places, states and protected areas. */
  labels: boolean;
};

export const DEFAULT_LOOK: MapLook = { view: "map", protectedAreas: true, labels: true };

const STORAGE_KEY = "zetheon-map-look";
const listeners = new Set<() => void>();
/** Used when the browser blocks storage, so the choice still works until a reload. */
let unsaved: string | null = null;

export function parseLook(raw: string): MapLook {
  try {
    const saved = JSON.parse(raw) as Partial<MapLook>;
    return {
      view: MAP_VIEWS.find((view) => view.id === saved.view)?.id ?? DEFAULT_LOOK.view,
      protectedAreas: saved.protectedAreas ?? DEFAULT_LOOK.protectedAreas,
      labels: saved.labels ?? DEFAULT_LOOK.labels,
    };
  } catch {
    return DEFAULT_LOOK;
  }
}

/** For useSyncExternalStore: the saved choice, as text so it compares by value. */
export function lookSnapshot() {
  try {
    return localStorage.getItem(STORAGE_KEY) ?? unsaved ?? "";
  } catch {
    return unsaved ?? "";
  }
}

export function subscribeLook(listener: () => void) {
  listeners.add(listener);
  window.addEventListener("storage", listener);
  return () => {
    listeners.delete(listener);
    window.removeEventListener("storage", listener);
  };
}

/** Remembered on this device, like the theme. */
export function saveLook(look: MapLook) {
  unsaved = JSON.stringify(look);
  try {
    localStorage.setItem(STORAGE_KEY, unsaved);
  } catch {
    // Storage is blocked. The choice still applies until the page is reloaded.
  }
  for (const listener of listeners) listener();
}
