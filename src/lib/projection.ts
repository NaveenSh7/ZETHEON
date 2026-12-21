import { INDIA_BOUNDS } from "./geo";

/** Web Mercator, scaled so India's bounding box fills a WIDTH x HEIGHT frame. */
export const FRAME_WIDTH = 1000;

const mercator = (lat: number) =>
  (Math.log(Math.tan(Math.PI / 4 + (lat * Math.PI) / 360)) * 180) / Math.PI;

const scale = FRAME_WIDTH / (INDIA_BOUNDS.east - INDIA_BOUNDS.west);
const top = mercator(INDIA_BOUNDS.north);

export const FRAME_HEIGHT = Math.round((top - mercator(INDIA_BOUNDS.south)) * scale);

export function project(lng: number, lat: number): [x: number, y: number] {
  return [(lng - INDIA_BOUNDS.west) * scale, (top - mercator(lat)) * scale];
}
