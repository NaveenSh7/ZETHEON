/** What the identify page and the server tell each other. Safe to import anywhere. */
import type { Evidence } from "./records";

export const MAX_PHOTO_BYTES = 20 * 1024 * 1024;
export const MAX_PHOTO_LABEL = "20 MB";
export const PHOTO_TYPES = "image/jpeg,image/png,image/webp,image/heic,image/heif,.heic,.heif";

/** From this chance up, the AI gives one name. In tests, 94% of those were right. */
export const SURE = 0.9;
/** A quick tap, with no box drawn, looks at a square this share of the photo's shorter side. */
export const TAP_BOX = 0.4;
/** Smaller boxes than this share of the photo are too few pixels to tell anything apart. */
const MIN_BOX = 0.02;
/**
 * A box at least this share of the photo both ways shows the AI what the whole photo does,
 * so it's treated as no box. Otherwise a box drawn just inside the edges, cut out a little
 * differently, could change the answer.
 */
const NEARLY_WHOLE = 0.9;

/**
 * The part of the photo to look at closely: its left and top edges, its width and its
 * height, each as a share of the photo from 0 to 1.
 */
export type Focus = { x: number; y: number; width: number; height: number };

/** A box that came from a form, if it's a sensible one, trimmed to fit inside the photo. */
export function toFocus(values: (number | null)[]): Focus | null {
  const [x, y, width, height] = values;
  if (x === null || y === null || width === null || height === null) return null;
  if (![x, y, width, height].every(Number.isFinite)) return null;
  if (x < 0 || y < 0 || x >= 1 || y >= 1) return null;
  const box = { x, y, width: Math.min(width, 1 - x), height: Math.min(height, 1 - y) };
  if (box.width >= NEARLY_WHOLE && box.height >= NEARLY_WHOLE) return null;
  return box.width >= MIN_BOX && box.height >= MIN_BOX ? box : null;
}

/** The AI looks at squares, so smaller ones are no use to it. */
const MIN_SIDE_PX = 32;

/**
 * The square of the photo, in pixels, that the AI is shown for a box: all of the box,
 * with a little of what's around it to make up the square. A box wider or taller than
 * the photo allows gets the biggest square that fits, centred on the box. Filling out a
 * square with grey instead made the animal smaller to the AI, and its answers worse: 60
 * right of 80 test photos with a box just inside the edges, against 64 for the square.
 */
export function squareFor(focus: Focus, photoWidth: number, photoHeight: number) {
  const box = {
    left: focus.x * photoWidth,
    top: focus.y * photoHeight,
    width: focus.width * photoWidth,
    height: focus.height * photoHeight,
  };
  const side = Math.round(
    Math.min(Math.max(box.width, box.height, MIN_SIDE_PX), photoWidth, photoHeight),
  );
  const along = (start: number, length: number, photoLength: number) =>
    Math.round(Math.min(Math.max(start + length / 2 - side / 2, 0), photoLength - side));
  return {
    left: along(box.left, box.width, photoWidth),
    top: along(box.top, box.height, photoHeight),
    width: side,
    height: side,
  };
}

export type SuggestedSpecies = {
  slug: string;
  commonName: string;
  scientificName: string;
  group: string;
  photoUrl: string | null;
  sensitive: boolean;
  /** IUCN Red List category, if it has one. */
  iucn: string | null;
  /** How likely the AI thinks this name is, from 0 to 1. */
  chance: number;
  /** True when iNaturalist has no record of it in the state where the photo was taken. */
  newToState: boolean;
};

export type IdentifyResult = {
  /**
   * species: one name, very likely right
   * genus:   almost certainly one of these close relatives
   * unsure:  best guesses
   * none:    no animal or plant was found in the photo
   * offline: the identifier couldn't be reached, but the photo can still be added
   */
  kind: "species" | "genus" | "unsure" | "none" | "offline";
  suggestions: SuggestedSpecies[];
  genus: string | null;
  place: { evidence: Evidence; state: string; lat: number; lng: number } | null;
  /** The photo says it was taken outside India, which Zetheon doesn't cover. */
  abroad: boolean;
  date: { evidence: Evidence; value: string } | null;
  /** Proof of this result, checked when the photo is added to the map. */
  ticket: string;
};

export type IdentifyError = { error: string };

/** Turns the model's chances into how sure to sound. */
export function judge(
  species: { chance: number }[],
  genusChance: number,
): "species" | "genus" | "unsure" {
  if ((species[0]?.chance ?? 0) >= SURE) return "species";
  return genusChance >= SURE ? "genus" : "unsure";
}
