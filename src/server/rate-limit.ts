import "server-only";
import { headers } from "next/headers";

/**
 * Keeps one visitor from using up the AI, flooding the team with reports, or filling
 * sightings with comments. Held in memory, so each server counts separately and a
 * restart clears it.
 */
function limiter(max: number, windowMs: number) {
  const visits = new Map<string, number[]>();
  return (key: string) => {
    const since = Date.now() - windowMs;
    for (const [other, times] of visits) if (times.at(-1)! < since) visits.delete(other);
    const recent = (visits.get(key) ?? []).filter((time) => time > since);
    if (recent.length >= max) return false;
    visits.set(key, [...recent, Date.now()]);
    return true;
  };
}

/** Hosts add the visitor's address to the end of this list. Anything before it can be made up. */
export async function visitorAddress() {
  const forwarded = (await headers()).get("x-forwarded-for");
  return forwarded?.split(",").at(-1)?.trim() || "unknown";
}

const identifying = limiter(30, 10 * 60_000);

export async function mayIdentify() {
  return identifying(await visitorAddress());
}

const reporting = limiter(10, 60 * 60_000);

/** People who are logged in are counted by account, everyone else by address. */
export async function mayReport(userId: string | null) {
  return reporting(userId ? `user:${userId}` : `address:${await visitorAddress()}`);
}

const commenting = limiter(30, 10 * 60_000);

/** Only people who are logged in can comment, so they are counted by account. */
export async function mayComment(userId: string) {
  return commenting(userId);
}

const founding = limiter(5, 24 * 60 * 60_000);

/** Starting communities: a few a day is plenty for anyone. */
export async function mayCreateCommunity(userId: string) {
  return founding(userId);
}

const posting = limiter(20, 60 * 60_000);

export async function mayPost(userId: string) {
  return posting(userId);
}

const previewing = limiter(40, 10 * 60_000);

/** Turning HEIC photos into something a browser can show, for the page that chose them. */
export async function mayPreview() {
  return previewing(await visitorAddress());
}
