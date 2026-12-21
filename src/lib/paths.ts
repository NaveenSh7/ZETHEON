/** The step after identifying a photo, and the first one that needs an account. */
export const ADD_SIGHTING = "/sightings/new";

/**
 * Where to go after signing in. Only same-site paths are allowed, so a crafted
 * link can't use the login page to send someone to another website.
 */
export function safeNextPath(value: unknown): string {
  if (typeof value !== "string" || !value.startsWith("/")) return "/";
  try {
    const base = "http://zetheon.invalid";
    const url = new URL(value, base);
    return url.origin === base ? `${url.pathname}${url.search}` : "/";
  } catch {
    return "/";
  }
}
