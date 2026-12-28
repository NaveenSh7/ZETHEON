/** Rules for communities and their posts. Shared by the pages and the server. */

export const COMMUNITY_NAME_MIN = 3;
export const COMMUNITY_NAME_MAX = 50;
export const COMMUNITY_ABOUT_MAX = 300;
export const COMMUNITY_RULES_MAX = 2000;
export const POST_TITLE_MAX = 150;
export const POST_BODY_MAX = 5000;

/** Addresses the site already uses under /communities. */
const TAKEN = new Set(["new"]);

/**
 * The address part made from a community's name: "Kerala Birders!" becomes
 * "kerala-birders". Names in other scripts give nothing, so the caller adds a fallback.
 */
export function slugFrom(name: string) {
  const slug = name
    .normalize("NFKD")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 40)
    .replace(/-+$/g, "");
  return TAKEN.has(slug) ? `${slug}-community` : slug;
}

/** Spaces tidied, so "Kerala  Birders " and "Kerala Birders" count as the same name. */
export function tidyName(name: string) {
  return name.replace(/\s+/g, " ").trim();
}

/** Rules are written one per line. Blank lines and leading numbers or bullets are dropped. */
export function ruleList(rules: string | null) {
  return (rules ?? "")
    .split("\n")
    .map((rule) => rule.replace(/^\s*(?:\d+[.)]|[-*•])\s*/, "").trim())
    .filter(Boolean);
}
