import "server-only";
import { createHash, randomBytes } from "node:crypto";
import { eq } from "drizzle-orm";
import { z } from "zod";
import { hashPassword, newId } from "./auth";
import { db, tables } from "./db";

/**
 * "Continue with Google", using Google's standard OpenID Connect sign-in. The
 * person is sent to Google, which sends them back with a one-time code that
 * this server swaps for their name and email address.
 */

const AUTHORIZE = "https://accounts.google.com/o/oauth2/v2/auth";
const TOKEN = "https://oauth2.googleapis.com/token";
export const CALLBACK_PATH = "/auth/google/callback";
/** Holds one sign-in attempt for ten minutes. */
export const ATTEMPT_COOKIE = "zetheon_google";

export function googleConfig() {
  const clientId = process.env.GOOGLE_CLIENT_ID?.trim();
  const clientSecret = process.env.GOOGLE_CLIENT_SECRET?.trim();
  return clientId && clientSecret ? { clientId, clientSecret } : null;
}

export const isGoogleEnabled = () => googleConfig() !== null;

/** Where Google sends people back to. It must be listed exactly like this in Google Cloud. */
export function callbackUrl(requestOrigin: string) {
  const site = process.env.SITE_URL?.trim().replace(/\/+$/, "") || requestOrigin;
  return `${site}${CALLBACK_PATH}`;
}

const base64url = (bytes: Buffer) => bytes.toString("base64url");

/** Random values that tie Google's reply to this browser and this attempt. */
export function newAttempt(next: string) {
  const verifier = base64url(randomBytes(32));
  return {
    state: base64url(randomBytes(24)),
    nonce: base64url(randomBytes(24)),
    verifier,
    challenge: base64url(createHash("sha256").update(verifier).digest()),
    next,
  };
}

export type Attempt = ReturnType<typeof newAttempt>;

export function authorizeUrl(attempt: Attempt, clientId: string, redirectUri: string) {
  const url = new URL(AUTHORIZE);
  url.search = new URLSearchParams({
    client_id: clientId,
    redirect_uri: redirectUri,
    response_type: "code",
    scope: "openid email profile",
    state: attempt.state,
    nonce: attempt.nonce,
    code_challenge: attempt.challenge,
    code_challenge_method: "S256",
    prompt: "select_account",
  }).toString();
  return url.toString();
}

const claimsSchema = z.object({
  iss: z.enum(["https://accounts.google.com", "accounts.google.com"]),
  aud: z.string(),
  sub: z.string().min(1),
  exp: z.number(),
  nonce: z.string(),
  email: z.string().email(),
  email_verified: z.boolean(),
  name: z.string().optional(),
});

export type GoogleProfile = { googleId: string; email: string; name: string };

/** Swaps the code for the person's details, or returns null if anything doesn't add up. */
export async function finishAttempt(
  code: string,
  attempt: Attempt,
  redirectUri: string,
): Promise<GoogleProfile | null> {
  const config = googleConfig();
  if (!config) return null;
  const response = await fetch(TOKEN, {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({
      code,
      client_id: config.clientId,
      client_secret: config.clientSecret,
      redirect_uri: redirectUri,
      grant_type: "authorization_code",
      code_verifier: attempt.verifier,
    }),
    signal: AbortSignal.timeout(15_000),
  });
  if (!response.ok) {
    console.error("Google refused the sign-in code:", response.status, await response.text());
    return null;
  }
  const { id_token: idToken } = (await response.json()) as { id_token?: string };
  // The token came straight from Google over HTTPS, so its contents can be read as they are.
  const payload = idToken?.split(".")[1];
  if (!payload) return null;
  const claims = claimsSchema.safeParse(JSON.parse(Buffer.from(payload, "base64url").toString()));
  if (!claims.success) return null;
  const { aud, exp, nonce, email, email_verified: verified, sub, name } = claims.data;
  if (aud !== config.clientId || nonce !== attempt.nonce || exp * 1000 < Date.now() || !verified) {
    return null;
  }
  return { googleId: sub, email: email.toLowerCase(), name: name?.trim() || email.split("@")[0] };
}

/** A free username made from the email address, like asha_k or asha_k_4821. */
async function freeUsername(email: string) {
  let base = email
    .split("@")[0]
    .toLowerCase()
    .replace(/[^a-z0-9_]+/g, "_")
    .replace(/^_+|_+$/g, "")
    .slice(0, 18);
  if (base.length < 3) base = `${base}_user`.replace(/^_/, "");
  for (let attempt = 0; attempt < 20; attempt++) {
    const name = attempt === 0 ? base : `${base}_${1000 + Math.floor(Math.random() * 9000)}`;
    const [taken] = await db
      .select({ id: tables.users.id })
      .from(tables.users)
      .where(eq(tables.users.username, name));
    if (!taken) return name;
  }
  return `user_${randomBytes(6).toString("hex")}`;
}

export type GoogleLogin = { userId: string } | { error: "password-account" };

/**
 * Finds or makes the account for a Google sign-in.
 *
 * An existing account with the same email but no Google link is not joined up
 * automatically: Zetheon never checked that the person who made it owns that
 * email, so joining it could hand someone else's account over, or the other way round.
 */
export async function accountFor(profile: GoogleProfile): Promise<GoogleLogin> {
  const { users } = tables;
  const [linked] = await db
    .select({ id: users.id })
    .from(users)
    .where(eq(users.googleId, profile.googleId));
  if (linked) return { userId: linked.id };

  const [sameEmail] = await db
    .select({ id: users.id })
    .from(users)
    .where(eq(users.email, profile.email));
  if (sameEmail) return { error: "password-account" };

  const id = newId();
  try {
    await db.insert(users).values({
      id,
      email: profile.email,
      username: await freeUsername(profile.email),
      displayName: profile.name.slice(0, 60),
      passwordHash: await hashPassword(base64url(randomBytes(32))),
      googleId: profile.googleId,
    });
  } catch (error) {
    // The same person may have finished signing in twice at once, in two tabs.
    const [made] = await db
      .select({ id: users.id })
      .from(users)
      .where(eq(users.googleId, profile.googleId));
    if (made) return { userId: made.id };
    throw error;
  }
  return { userId: id };
}
