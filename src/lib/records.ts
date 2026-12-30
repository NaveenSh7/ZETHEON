/** Shared vocabulary for species and sightings. Safe to import anywhere. */

export const GROUPS = [
  { id: "birds", label: "Birds", one: "bird" },
  { id: "mammals", label: "Mammals", one: "mammal" },
  { id: "reptiles", label: "Reptiles", one: "reptile" },
  { id: "amphibians", label: "Amphibians", one: "amphibian" },
  { id: "fish", label: "Fish", one: "fish" },
  { id: "insects", label: "Insects", one: "insect" },
  { id: "arachnids", label: "Spiders and kin", one: "arachnid" },
  { id: "molluscs", label: "Snails and kin", one: "mollusc" },
  { id: "plants", label: "Plants", one: "plant" },
  { id: "fungi", label: "Fungi", one: "fungus" },
  { id: "other", label: "Other life", one: "living thing" },
] as const;

export type GroupId = (typeof GROUPS)[number]["id"];

export function parseGroup(value: unknown): GroupId | undefined {
  return GROUPS.find((group) => group.id === value)?.id;
}

export function groupLabel(id: string) {
  return GROUPS.find((group) => group.id === id)?.label ?? id;
}

/** IUCN Red List categories, ordered from lowest to highest risk. */
export const IUCN = {
  LC: "Least concern",
  NT: "Near threatened",
  VU: "Vulnerable",
  EN: "Endangered",
  CR: "Critically endangered",
  EW: "Extinct in the wild",
  EX: "Extinct",
  DD: "Data deficient",
} as const;

export type IucnCode = keyof typeof IUCN;

export const THREATENED: readonly IucnCode[] = ["VU", "EN", "CR"];

export function iucnLabel(code: string | null) {
  return code && code in IUCN ? IUCN[code as IucnCode] : "Not assessed";
}

export type SightingStatus = "needs_id" | "ai" | "suggested" | "agreed" | "checked" | "imported";

/**
 * Every record says how far its identification can be relied on. None of these
 * mean "confirmed by an expert", and the wording shouldn't imply it.
 */
export const STATUS: Record<SightingStatus, { label: string; meaning: string }> = {
  needs_id: {
    label: "Needs identifying",
    meaning: "Nobody has suggested what this is yet.",
  },
  ai: {
    label: "AI suggestion",
    meaning: "Zetheon’s AI picked this name from the photo. No person has agreed with it yet.",
  },
  suggested: {
    label: "Suggested",
    meaning: "Someone has suggested a name, but not enough people have agreed.",
  },
  agreed: {
    label: "Community agreed",
    meaning:
      "At least two people, and more than two thirds of those who weighed in, chose this name. It has not been checked by an expert.",
  },
  checked: {
    label: "Checked by Zetheon",
    meaning:
      "Someone on Zetheon’s team looked at the photo and set this name. People’s suggestions no longer change it.",
  },
  imported: {
    label: "Open record",
    meaning:
      "From iNaturalist, where its community reached agreement on the name. Zetheon has not checked it again.",
  },
};

/**
 * How a sighting's place or date is known: recorded as the photo was taken in
 * Zetheon, read from the data a camera saved in the file, or filled in by hand.
 */
export type Evidence = "live" | "photo" | "hand";

const PLACE_EVIDENCE: Record<Evidence, { label: string; meaning: string }> = {
  live: {
    label: "Taken live",
    meaning: "The photo was taken in Zetheon, which recorded where the device was.",
  },
  photo: {
    label: "Location from photo",
    meaning: "The place comes from data the camera saved in the photo.",
  },
  hand: {
    label: "Location added by hand",
    meaning: "The person who shared this marked the spot on the map.",
  },
};

const DATE_EVIDENCE: Record<Evidence, string> = {
  live: "The date was recorded as the photo was taken.",
  photo: "The date comes from the photo too.",
  hand: "The date was filled in by hand.",
};

/** What to tell people about how a sighting's place and date are known. */
export function describeEvidence(place: Evidence, date: Evidence) {
  const { label, meaning } = PLACE_EVIDENCE[place];
  if (place === "live" && date === "live") {
    return { label, meaning: "The photo was taken in Zetheon, which recorded the time and place." };
  }
  if (place !== "photo" && date === "photo") {
    return { label, meaning: `${meaning} The date comes from data the camera saved in the photo.` };
  }
  if (place === "hand" && date === "hand") {
    return { label, meaning: "The person who shared this filled in the place and the date." };
  }
  return { label, meaning: `${meaning} ${DATE_EVIDENCE[date]}` };
}

export const MONTHS = [
  "January",
  "February",
  "March",
  "April",
  "May",
  "June",
  "July",
  "August",
  "September",
  "October",
  "November",
  "December",
] as const;

const LICENSES: Record<string, { label: string; url: string }> = {
  cc0: { label: "CC0", url: "https://creativecommons.org/publicdomain/zero/1.0/" },
  "cc-by": { label: "CC BY 4.0", url: "https://creativecommons.org/licenses/by/4.0/" },
  "cc-by-sa": { label: "CC BY-SA 4.0", url: "https://creativecommons.org/licenses/by-sa/4.0/" },
};

export function licenseInfo(code: string | null) {
  return code ? LICENSES[code] : undefined;
}

/** "2026-12-19" -> "19 December 2026". Parsed by hand to avoid time zone shifts. */
export function formatDate(isoDate: string) {
  const [year, month, day] = isoDate.split("-").map(Number);
  return `${day} ${MONTHS[month - 1]} ${year}`;
}

/** Today's date in India, where sightings are recorded, as "2026-12-19". */
export function todayInIndia() {
  return new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Kolkata" }).format(new Date());
}

export function plural(count: number, one: string, many = `${one}s`) {
  return `${count.toLocaleString("en-IN")} ${count === 1 ? one : many}`;
}

/**
 * What to call a sighting in a page title or a photo's description: the sharer's own name
 * for it ("Husky puppy") with the species after it, or just one of them.
 */
export function sightingName(row: { ownName: string | null; commonName: string | null }) {
  if (row.ownName && row.commonName) return `${row.ownName} (${row.commonName})`;
  return row.ownName ?? row.commonName;
}
