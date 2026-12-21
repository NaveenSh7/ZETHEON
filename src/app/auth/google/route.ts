import { cookies } from "next/headers";
import type { NextRequest } from "next/server";
import { safeNextPath } from "@/lib/paths";
import {
  ATTEMPT_COOKIE,
  authorizeUrl,
  callbackUrl,
  googleConfig,
  newAttempt,
} from "@/server/google";

/** Sends the person to Google to choose an account. */
export async function GET(request: NextRequest) {
  const next = safeNextPath(request.nextUrl.searchParams.get("next"));
  const config = googleConfig();
  if (!config) {
    const back = new URL("/login", request.nextUrl);
    back.searchParams.set("error", "google-off");
    if (next !== "/") back.searchParams.set("next", next);
    return Response.redirect(back, 303);
  }
  const attempt = newAttempt(next);
  (await cookies()).set(ATTEMPT_COOKIE, JSON.stringify(attempt), {
    httpOnly: true,
    sameSite: "lax",
    secure: process.env.NODE_ENV === "production" && process.env.ALLOW_HTTP_SESSIONS !== "1",
    path: "/auth/google",
    maxAge: 600,
  });
  const target = authorizeUrl(attempt, config.clientId, callbackUrl(request.nextUrl.origin));
  return new Response(null, { status: 303, headers: { Location: target } });
}
