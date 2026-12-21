import "server-only";
import { headers } from "next/headers";

/**
 * Keeps one visitor from using up the AI, or flooding the team with reports. Held in
 * memory, so each server counts separately and a restart clears it.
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
async function visitorAddress() {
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
