/** Pieces of the admin analytics that need no database, so they can be tested alone. */

/** How long the details of each visit are kept. The daily totals stay. */
export const KEEP_DAYS = 90;

/** The periods the analytics page can show, in days. */
export const PERIODS = [7, 30, 90] as const;
export type Period = (typeof PERIODS)[number];

export const parsePeriod = (value: string | undefined): Period =>
  PERIODS.find((days) => String(days) === value) ?? 30;

/** What can be deleted to make room. Every choice but the last keeps the daily totals. */
export const CLEANUPS = {
  "older-30": "Details older than 30 days",
  "older-7": "Details older than 7 days",
  "before-today": "All details from before today",
  everything: "Everything, including the daily totals",
} as const;
export type Cleanup = keyof typeof CLEANUPS;

export const isCleanup = (value: unknown): value is Cleanup =>
  typeof value === "string" && Object.hasOwn(CLEANUPS, value);

/** "2026-12-31" moved by whole days. Worked out in UTC, which has no clock changes. */
export function addDays(day: string, days: number) {
  const date = new Date(`${day}T00:00:00Z`);
  date.setUTCDate(date.getUTCDate() + days);
  return date.toISOString().slice(0, 10);
}

/** Every day from the first to the last, both included. */
export function daysFrom(first: string, last: string) {
  const days: string[] = [];
  for (let day = first; day <= last; day = addDays(day, 1)) days.push(day);
  return days;
}

/** "31 Dec". */
export function shortDate(day: string) {
  return new Date(`${day}T00:00:00Z`).toLocaleDateString("en-IN", {
    day: "numeric",
    month: "short",
    timeZone: "UTC",
  });
}

/** "13.2 MB". */
export function formatBytes(bytes: number) {
  const units = ["bytes", "KB", "MB", "GB", "TB"];
  let value = bytes;
  let unit = 0;
  while (value >= 1000 && unit < units.length - 1) {
    value /= 1000;
    unit += 1;
  }
  const digits = unit === 0 || value >= 100 ? 0 : 1;
  return `${value.toLocaleString("en-IN", { maximumFractionDigits: digits })} ${units[unit]}`;
}

const BOTS =
  /bot|crawl|spider|slurp|headless|lighthouse|pagespeed|preview|monitor|curl|wget|python|axios|node-fetch|go-http|java\//i;

/** Search engines, link previews and scripts. Real browsers always say who they are. */
export const isBot = (userAgent: string) => userAgent.trim() === "" || BOTS.test(userAgent);

/**
 * From the browser's description of itself. iPads describe themselves as Macs, so the page
 * also says whether the screen is a touch screen.
 */
export function deviceFrom(userAgent: string, touch = false): "phone" | "tablet" | "computer" {
  if (
    /iPad|Tablet|PlayBook|Silk|Kindle/i.test(userAgent) ||
    (/Android/i.test(userAgent) && !/Mobile/i.test(userAgent)) ||
    (/Macintosh/i.test(userAgent) && touch)
  ) {
    return "tablet";
  }
  if (/Mobi|iPhone|iPod|Android|Windows Phone/i.test(userAgent)) return "phone";
  return "computer";
}

/** Pages worth counting: not the admin pages, and not files or the site's own requests. */
const SKIPPED = /^\/(admin|api|_next|uploads)(\/|$)/;

/** The page's path without its query, or null when it isn't one to count. */
export function cleanPath(value: unknown): string | null {
  if (typeof value !== "string" || !value.startsWith("/") || value.startsWith("//")) return null;
  const path = value.split(/[?#]/)[0].replace(/\/+$/, "") || "/";
  if (path.length > 200 || SKIPPED.test(path)) return null;
  return path;
}

/**
 * The site a visit came from, such as "google.com"; "" when the browser doesn't say; or
 * null when it came from Zetheon itself, as when a page is reloaded.
 */
export function sourceFrom(referrer: string, ownHost: string): string | null {
  if (referrer === "") return "";
  let host: string;
  try {
    host = new URL(referrer).hostname.toLowerCase().replace(/^www\./, "");
  } catch {
    return "";
  }
  const own = ownHost
    .toLowerCase()
    .split(":")[0]
    .replace(/^www\./, "");
  if (host === "" || host === own) return null;
  return host.slice(0, 100);
}

/** Sites grouped under the names people know. Android apps give their app's name instead. */
const SOURCES: [RegExp, string][] = [
  [/^mail\.|com\.google\.android\.gm|outlook|yahoo/, "Email"],
  [/(^|\.)google\.|googlequicksearchbox/, "Google"],
  [/(^|\.)bing\.com$/, "Bing"],
  [/duckduckgo/, "DuckDuckGo"],
  [/whatsapp|^wa\.me$/, "WhatsApp"],
  [/instagram/, "Instagram"],
  [/facebook|^fb\.(com|me)$|^m\.me$/, "Facebook"],
  [/^t\.co$|(^|\.)x\.com$|twitter/, "X (Twitter)"],
  [/youtube|^youtu\.be$/, "YouTube"],
  [/linkedin|^lnkd\.in$/, "LinkedIn"],
  [/reddit/, "Reddit"],
  [/inaturalist/, "iNaturalist"],
  [/chatgpt|openai/, "ChatGPT"],
];

export function sourceLabel(host: string) {
  if (host === "") return "Typed, bookmarked or from an app";
  return SOURCES.find(([pattern]) => pattern.test(host))?.[1] ?? host;
}

const SECTIONS: [RegExp, string][] = [
  [/^\/$/, "Home"],
  [/^\/identify$/, "Identify a photo"],
  [/^\/sightings\/new$/, "Share a sighting"],
  [/^\/sightings\/./, "A sighting"],
  [/^\/sightings$/, "Sightings list"],
  [/^\/species\/./, "A species"],
  [/^\/species$/, "Species list"],
  [/^\/map$/, "Map"],
  [/^\/communities/, "Communities"],
  [/^\/people\//, "Profiles"],
  [/^\/about/, "About"],
  [/^\/(login|signup|auth)/, "Log in and sign up"],
  [/^\/settings/, "Settings"],
];

/** Pages grouped by kind, so that 500 species pages show as one line. */
export const pageSection = (path: string) =>
  SECTIONS.find(([pattern]) => pattern.test(path))?.[1] ?? "Other pages";

/** What the AI answered, in the words the identify page uses. */
export const OUTCOMES = {
  species: "Named the species",
  genus: "Probably one of a few",
  unsure: "Could be one of several",
  none: "Nothing it recognised",
  not_wildlife: "No animal or plant found",
  offline: "The AI was offline",
  bad_photo: "The photo couldn’t be read",
} as const;
export type Outcome = keyof typeof OUTCOMES;

/** The top of a chart's scale: the next round number at or above the highest value. */
export function niceCeiling(value: number) {
  if (value <= 0) return 1;
  const power = 10 ** Math.floor(Math.log10(value));
  const step = [1, 2, 2.5, 5, 10].find((step) => step * power >= value)!;
  return step * power;
}

/** "42%", or "under 1%" for a small share that would otherwise round to nothing. */
export function percent(part: number, whole: number) {
  if (whole === 0) return "0%";
  const share = (part / whole) * 100;
  return share > 0 && share < 1 ? "under 1%" : `${Math.round(share)}%`;
}
