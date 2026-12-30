import "server-only";
import { headers } from "next/headers";
import { deviceFrom, isBot, sourceFrom, type Outcome } from "@/lib/analytics";
import { todayInIndia } from "@/lib/records";
import { getAdminAccess } from "./admin";
import { saveIdentification, saveView, tidyAnalytics, visitorCode } from "./analytics";
import { getViewer } from "./auth";
import { visitorAddress } from "./rate-limit";

/**
 * Who is asking, as the analytics need it. Null for search engines and other bots, and for
 * admins, so the team's own visits don't count.
 */
async function analyticsVisitor() {
  const userAgent = (await headers()).get("user-agent") ?? "";
  if (isBot(userAgent)) return null;
  const [viewer, access] = await Promise.all([getViewer(), getAdminAccess()]);
  if (access.allowed) return null;
  const day = todayInIndia();
  return {
    day,
    userAgent,
    visitor: await visitorCode(day, await visitorAddress(), userAgent),
    loggedIn: viewer !== null,
  };
}

/** A page seen. The referrer comes only with the first page of a visit. */
export async function countView(page: { path: string; referrer: string | null; touch: boolean }) {
  const who = await analyticsVisitor();
  if (!who) return;
  const host = (await headers()).get("host") ?? "";
  await saveView({
    day: who.day,
    visitor: who.visitor,
    path: page.path,
    source: page.referrer === null ? null : sourceFrom(page.referrer, host),
    device: deviceFrom(who.userAgent, page.touch),
    loggedIn: who.loggedIn,
  });
  await tidyAnalytics(who.day);
}

/** A photo given to the AI, and what it answered. */
export async function countIdentification(event: {
  outcome: Outcome;
  boxed: boolean;
  live: boolean;
}) {
  const who = await analyticsVisitor();
  if (!who) return;
  await saveIdentification({
    day: who.day,
    visitor: who.visitor,
    loggedIn: who.loggedIn,
    ...event,
  });
}
