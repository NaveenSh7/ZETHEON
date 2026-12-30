import { after } from "next/server";
import { cleanPath } from "@/lib/analytics";
import { countView } from "@/server/visits";

const done = () => new Response(null, { status: 204 });

/**
 * Counts a page seen, for the admin analytics. Sent by the page after it has loaded, so
 * nobody waits for it, and answered before the counting starts.
 */
export async function POST(request: Request) {
  // Only Zetheon's own pages send these.
  if (request.headers.get("sec-fetch-site") === "cross-site") return done();
  const text = await request.text();
  if (text.length > 2000) return done();
  let body: Record<string, unknown>;
  try {
    body = JSON.parse(text);
  } catch {
    return done();
  }
  const path = cleanPath(body?.path);
  if (!path) return done();
  const referrer = typeof body.referrer === "string" ? body.referrer.slice(0, 500) : null;
  const touch = body.touch === true;
  after(() => countView({ path, referrer, touch }));
  return done();
}
