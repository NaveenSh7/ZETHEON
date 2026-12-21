import { cookies } from "next/headers";
import type { NextRequest } from "next/server";
import { z } from "zod";
import { startSession } from "@/server/auth";
import {
  accountFor,
  ATTEMPT_COOKIE,
  callbackUrl,
  finishAttempt,
  type Attempt,
} from "@/server/google";
import { safeNextPath } from "@/lib/paths";

const attemptSchema = z.object({
  state: z.string(),
  nonce: z.string(),
  verifier: z.string(),
  challenge: z.string(),
  next: z.string(),
});

const goTo = (path: string) => new Response(null, { status: 303, headers: { Location: path } });

/** Google sends the person back here with a one-time code. */
export async function GET(request: NextRequest) {
  const jar = await cookies();
  const saved = jar.get(ATTEMPT_COOKIE)?.value;
  jar.delete({ name: ATTEMPT_COOKIE, path: "/auth/google" });

  let attempt: Attempt | null = null;
  try {
    attempt = saved ? attemptSchema.parse(JSON.parse(saved)) : null;
  } catch {
    attempt = null;
  }
  const next = safeNextPath(attempt?.next);
  const failed = (reason: string) =>
    goTo(`/login?error=${reason}${next === "/" ? "" : `&next=${encodeURIComponent(next)}`}`);

  const params = request.nextUrl.searchParams;
  // The person pressed Cancel on Google's page.
  if (params.get("error")) return failed("google-cancelled");
  const code = params.get("code");
  if (!attempt || !code || params.get("state") !== attempt.state) return failed("google-failed");

  const profile = await finishAttempt(code, attempt, callbackUrl(request.nextUrl.origin)).catch(
    (error) => {
      console.error("Google sign-in failed:", error);
      return null;
    },
  );
  if (!profile) return failed("google-failed");

  const account = await accountFor(profile);
  if ("error" in account) return failed("google-password");
  await startSession(account.userId);
  return goTo(next);
}
