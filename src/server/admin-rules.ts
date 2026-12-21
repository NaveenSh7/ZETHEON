import "server-only";
import { createHash, createHmac, timingSafeEqual } from "node:crypto";
import { safeNextPath } from "@/lib/paths";

/**
 * Who can use the admin pages, from .env:
 *   ADMIN_EMAILS   the accounts allowed in, separated by commas
 *   ADMIN_PASSWORD asked for again before the admin pages open
 * Both are needed. With either one empty, the admin pages don't exist.
 *
 * Kept apart from admin.ts, which needs Next.js, so these rules can be tested alone.
 */

/** The unlock cookie is only sent to the admin pages. */
export const ADMIN_PATH = "/admin";

export function adminEmails() {
  return new Set(
    (process.env.ADMIN_EMAILS ?? "")
      .split(/[\s,;]+/)
      .map((email) => email.trim().toLowerCase())
      .filter(Boolean),
  );
}

export const adminPassword = () => process.env.ADMIN_PASSWORD ?? "";

export function isAdminEmail(email: string) {
  return adminPassword() !== "" && adminEmails().has(email.toLowerCase());
}

const digest = (value: string) => createHash("sha256").update(value).digest();

export function passwordMatches(typed: string) {
  const expected = adminPassword();
  // Comparing hashes keeps the time the same whatever the length typed.
  return expected !== "" && timingSafeEqual(digest(typed), digest(expected));
}

/**
 * Signed with the admin password, so changing the password locks everyone out,
 * and tied to this login, so logging out locks the admin pages too.
 */
export function signature(userId: string, sessionKey: string, expires: number) {
  return createHmac("sha256", `zetheon-admin:${adminPassword()}`)
    .update(`${userId}.${sessionKey}.${expires}`)
    .digest("base64url");
}

/** Only admin pages may be returned to after unlocking. */
export function safeAdminPath(value: unknown) {
  const path = safeNextPath(value);
  const page = path.split("?")[0];
  return page === ADMIN_PATH || page.startsWith(`${ADMIN_PATH}/`) ? path : ADMIN_PATH;
}
