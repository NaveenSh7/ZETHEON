import "server-only";
import { createHash, randomBytes, randomUUID, scrypt, timingSafeEqual } from "node:crypto";
import { cache } from "react";
import { cookies } from "next/headers";
import { and, eq, gt, lt, sql } from "drizzle-orm";
import { db, tables } from "./db";

const COOKIE = "zetheon_session";
const SESSION_DAYS = 30;
const KEY_LENGTH = 64;
const SCRYPT_OPTIONS = { N: 2 ** 15, r: 8, p: 3, maxmem: 128 * 1024 * 1024 };

export type Viewer = {
  id: string;
  username: string;
  displayName: string;
  avatarUrl: string | null;
};

function derive(password: string, salt: Buffer) {
  return new Promise<Buffer>((resolve, reject) =>
    scrypt(password.normalize("NFKC"), salt, KEY_LENGTH, SCRYPT_OPTIONS, (error, key) =>
      error ? reject(error) : resolve(key),
    ),
  );
}

export async function hashPassword(password: string) {
  const salt = randomBytes(16);
  const key = await derive(password, salt);
  return `${salt.toString("base64")}.${key.toString("base64")}`;
}

/** Compared against when an account doesn't exist, so both cases take as long. */
const DUMMY_HASH = `${Buffer.alloc(16).toString("base64")}.${Buffer.alloc(KEY_LENGTH).toString("base64")}`;

export async function verifyPassword(password: string, stored: string | undefined) {
  const [salt, key] = (stored ?? DUMMY_HASH).split(".").map((part) => Buffer.from(part, "base64"));
  const candidate = await derive(password, salt);
  return timingSafeEqual(candidate, key) && stored !== undefined;
}

const hashToken = (token: string) => createHash("sha256").update(token).digest("hex");

export async function startSession(userId: string) {
  const token = randomBytes(32).toString("base64url");
  const expiresAt = new Date(Date.now() + SESSION_DAYS * 86_400_000);
  await db.delete(tables.sessions).where(lt(tables.sessions.expiresAt, new Date()));
  await db.insert(tables.sessions).values({ tokenHash: hashToken(token), userId, expiresAt });
  (await cookies()).set(COOKIE, token, {
    httpOnly: true,
    sameSite: "lax",
    secure: secureCookies(),
    path: "/",
    expires: expiresAt,
  });
}

export async function endSession() {
  const jar = await cookies();
  const token = jar.get(COOKIE)?.value;
  if (token) {
    await db.delete(tables.sessions).where(eq(tables.sessions.tokenHash, hashToken(token)));
  }
  jar.delete(COOKIE);
}

/** The signed-in person, or null. Deduplicated within a single render. */
export const getViewer = cache(async (): Promise<Viewer | null> => {
  const token = (await cookies()).get(COOKIE)?.value;
  if (!token) return null;
  const [row] = await db
    .select({
      id: tables.users.id,
      username: tables.users.username,
      displayName: tables.users.displayName,
      avatarUrl: tables.users.avatarUrl,
    })
    .from(tables.sessions)
    .innerJoin(tables.users, eq(tables.users.id, tables.sessions.userId))
    .where(
      and(
        eq(tables.sessions.tokenHash, hashToken(token)),
        // Compared by the database: reading the clock here would break prerendering.
        gt(tables.sessions.expiresAt, sql`unixepoch()`),
      ),
    );
  return row ?? null;
});

/** The hashed token of the current login, or null. Ties other cookies to this login. */
export async function currentSessionKey() {
  const token = (await cookies()).get(COOKIE)?.value;
  return token ? hashToken(token) : null;
}

/** Same rule as the login cookie: secure on the real site. */
export const secureCookies = () =>
  process.env.NODE_ENV === "production" && process.env.ALLOW_HTTP_SESSIONS !== "1";

export const newId = () => randomUUID();

/**
 * Slows down password guessing. Held in memory, so it resets on restart and
 * isn't shared between servers; replace it with a shared store before running
 * more than one instance.
 */
const failures = new Map<string, { count: number; resetAt: number }>();
const MAX_FAILURES = 8;
const WINDOW_MS = 10 * 60_000;

export function isLockedOut(key: string) {
  const entry = failures.get(key);
  if (!entry) return false;
  if (entry.resetAt < Date.now()) {
    failures.delete(key);
    return false;
  }
  return entry.count >= MAX_FAILURES;
}

export function recordFailure(key: string) {
  const now = Date.now();
  for (const [other, entry] of failures) if (entry.resetAt < now) failures.delete(other);
  const entry = failures.get(key);
  if (entry) entry.count += 1;
  else failures.set(key, { count: 1, resetAt: now + WINDOW_MS });
}

export function clearFailures(key: string) {
  failures.delete(key);
}
