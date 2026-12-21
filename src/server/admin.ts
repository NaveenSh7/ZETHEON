import "server-only";
import { timingSafeEqual } from "node:crypto";
import { eq } from "drizzle-orm";
import { cookies } from "next/headers";
import { notFound, redirect } from "next/navigation";
import { connection } from "next/server";
import { cache } from "react";
import { currentSessionKey, getViewer, secureCookies, type Viewer } from "./auth";
import { ADMIN_PATH, adminPassword, isAdminEmail, signature } from "./admin-rules";
import { db, tables } from "./db";

export {
  ADMIN_PATH,
  adminEmails,
  isAdminEmail,
  passwordMatches,
  safeAdminPath,
} from "./admin-rules";

const COOKIE = "zetheon_admin";
const UNLOCK_HOURS = 12;

export type AdminAccess = {
  viewer: Viewer | null;
  /** Logged in with an email on the admin list. */
  allowed: boolean;
  /** Has also typed the admin password recently. */
  unlocked: boolean;
};

export const getAdminAccess = cache(async (): Promise<AdminAccess> => {
  const viewer = await getViewer();
  if (!viewer || adminPassword() === "") return { viewer, allowed: false, unlocked: false };
  const [row] = await db
    .select({ email: tables.users.email })
    .from(tables.users)
    .where(eq(tables.users.id, viewer.id));
  if (!row || !isAdminEmail(row.email)) return { viewer, allowed: false, unlocked: false };

  // Only sent to the admin pages, so elsewhere this stops here.
  const unlock = (await cookies()).get(COOKIE)?.value;
  if (!unlock) return { viewer, allowed: true, unlocked: false };
  const [expiresText, signed] = unlock.split(".");
  const expires = Number(expiresText);
  const sessionKey = await currentSessionKey();
  // The clock may only be read while answering a request, not while prerendering.
  await connection();
  const unlocked =
    sessionKey !== null &&
    Number.isFinite(expires) &&
    expires > Date.now() &&
    typeof signed === "string" &&
    signed.length > 0 &&
    safeEqual(signed, signature(viewer.id, sessionKey, expires));
  return { viewer, allowed: true, unlocked };
});

function safeEqual(a: string, b: string) {
  const left = Buffer.from(a);
  const right = Buffer.from(b);
  return left.length === right.length && timingSafeEqual(left, right);
}

/** Opens the admin pages for this login. Call only after checking the password. */
export async function unlockAdmin(userId: string) {
  const sessionKey = await currentSessionKey();
  if (!sessionKey) return;
  const expires = Date.now() + UNLOCK_HOURS * 3_600_000;
  (await cookies()).set(COOKIE, `${expires}.${signature(userId, sessionKey, expires)}`, {
    httpOnly: true,
    sameSite: "strict",
    secure: secureCookies(),
    path: ADMIN_PATH,
    expires: new Date(expires),
  });
}

export async function lockAdmin() {
  (await cookies()).delete({ name: COOKIE, path: ADMIN_PATH });
}

/**
 * For admin pages. Sends people who aren't logged in to the login page and asks
 * admins for the password; everyone else sees "not found", so the pages stay hidden.
 */
export async function requireAdmin(path: string): Promise<Viewer> {
  const access = await getAdminAccess();
  if (!access.viewer) redirect(`/login?next=${encodeURIComponent(path)}`);
  if (!access.allowed) notFound();
  if (!access.unlocked) redirect(`${ADMIN_PATH}/unlock?next=${encodeURIComponent(path)}`);
  return access.viewer;
}

/** For admin actions: the same check, without revealing anything. */
export async function requireAdminAction(): Promise<Viewer> {
  const access = await getAdminAccess();
  if (!access.viewer || !access.allowed) notFound();
  if (!access.unlocked) redirect(`${ADMIN_PATH}/unlock`);
  return access.viewer;
}
