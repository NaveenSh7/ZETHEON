/** What the identify page and the server tell each other. Safe to import anywhere. */
import type { Evidence } from "./records";

export const MAX_PHOTO_BYTES = 20 * 1024 * 1024;
export const MAX_PHOTO_LABEL = "20 MB";
export const PHOTO_TYPES = "image/jpeg,image/png,image/webp";

/** From this chance up, the AI gives one name. In tests, 94% of those were right. */
export const SURE = 0.9;
/** A photo tapped to look closer is cropped to this share of its shorter side. */
export const FOCUS_SIZE = 0.4;

export type Focus = { x: number; y: number };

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
