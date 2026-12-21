/**
 * Location privacy.
 *
 * Sensitive records are published at the centre of a fixed grid cell rather
 * than at a random offset. A fixed cell can't be averaged away by collecting
 * several records of the same animal from the same place.
 */
export const APPROX_CELL_DEGREES = 0.2;

/** Roughly how far the true location may be from the published one, in km. */
export const APPROX_RADIUS_KM = 16;

/** Bounding box used for the map and for validating submitted locations. */
export const INDIA_BOUNDS = {
  west: 68,
  south: 6.5,
  east: 97.6,
  north: 37.2,
} as const;

function snap(value: number) {
  const cell = Math.floor(value / APPROX_CELL_DEGREES);
  return Number(((cell + 0.5) * APPROX_CELL_DEGREES).toFixed(4));
}

export function toApproximateLocation(lat: number, lng: number) {
  return { lat: snap(lat), lng: snap(lng) };
}

export function isWithinIndiaBounds(lat: number, lng: number) {
  return (
    lat >= INDIA_BOUNDS.south &&
    lat <= INDIA_BOUNDS.north &&
    lng >= INDIA_BOUNDS.west &&
    lng <= INDIA_BOUNDS.east
  );
}
