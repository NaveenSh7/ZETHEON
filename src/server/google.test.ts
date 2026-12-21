import assert from "node:assert/strict";
import { rmSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { after, before, beforeEach, test } from "node:test";

const file = path.join(tmpdir(), `zetheon-google-test-${process.pid}.db`);
process.env.DATABASE_URL = `file:${file}`;
process.env.GOOGLE_CLIENT_ID = "client-123";
process.env.GOOGLE_CLIENT_SECRET = "secret";

let google: typeof import("./google");
let db: typeof import("./db");
before(async () => {
  const { migrate } = await import("drizzle-orm/libsql/migrator");
  db = await import("./db");
  await migrate(db.db, { migrationsFolder: "./drizzle" });
  google = await import("./google");
});
after(() => {
  for (const suffix of ["", "-wal", "-shm"]) {
    try {
      rmSync(file + suffix, { force: true });
    } catch {
      // Windows keeps the file locked until the process ends.
    }
  }
});

/** Pretends to be Google's token endpoint, answering with these claims. */
const realFetch = globalThis.fetch;
let sent: URLSearchParams | null = null;
function googleAnswers(claims: Record<string, unknown>, status = 200) {
  globalThis.fetch = (async (_url: string, init: RequestInit) => {
    sent = init.body as URLSearchParams;
    const token = ["e30", Buffer.from(JSON.stringify(claims)).toString("base64url"), "sig"];
    return new Response(JSON.stringify({ id_token: token.join(".") }), { status });
  }) as typeof fetch;
}
beforeEach(() => {
  globalThis.fetch = realFetch;
  sent = null;
});

const good = (attempt: { nonce: string }, extra: Record<string, unknown> = {}) => ({
  iss: "https://accounts.google.com",
  aud: "client-123",
  sub: "google-1",
  exp: Math.floor(Date.now() / 1000) + 600,
  nonce: attempt.nonce,
  email: "Asha.K@gmail.com",
  email_verified: true,
  name: "Asha K",
  ...extra,
});

test("sends people to Google with a code challenge, not the secret", () => {
  const attempt = google.newAttempt("/sightings/new");
  const url = new URL(google.authorizeUrl(attempt, "client-123", "http://x/auth/google/callback"));
  assert.equal(url.searchParams.get("code_challenge_method"), "S256");
  assert.equal(url.searchParams.get("state"), attempt.state);
  assert.ok(!url.toString().includes("secret"));
  assert.notEqual(url.searchParams.get("code_challenge"), attempt.verifier);
});

test("reads a good reply from Google", async () => {
  const attempt = google.newAttempt("/");
  googleAnswers(good(attempt));
  const profile = await google.finishAttempt("code", attempt, "http://x/cb");
  assert.deepEqual(profile, { googleId: "google-1", email: "asha.k@gmail.com", name: "Asha K" });
  assert.equal(sent?.get("code_verifier"), attempt.verifier);
});

test("refuses replies that don't add up", async () => {
  const attempt = google.newAttempt("/");
  for (const wrong of [
    { aud: "someone-else" },
    { nonce: "replayed" },
    { email_verified: false },
    { iss: "https://evil.example" },
    { exp: Math.floor(Date.now() / 1000) - 10 },
  ]) {
    googleAnswers(good(attempt, wrong));
    assert.equal(
      await google.finishAttempt("code", attempt, "http://x/cb"),
      null,
      JSON.stringify(wrong),
    );
  }
  googleAnswers({}, 400);
  assert.equal(await google.finishAttempt("code", attempt, "http://x/cb"), null);
});

test("makes an account once, then finds it again", async () => {
  const profile = { googleId: "google-7", email: "ravi.m@gmail.com", name: "Ravi M" };
  const first = await google.accountFor(profile);
  const again = await google.accountFor({ ...profile, name: "Changed" });
  assert.ok("userId" in first && "userId" in again);
  assert.equal(first.userId, again.userId);
  const [user] = await db.db.select().from(db.tables.users);
  assert.equal(user.username, "ravi_m");
  assert.equal(user.displayName, "Ravi M");
});

test("never joins up with a password account that has the same email", async () => {
  const { hashPassword } = await import("./auth");
  await db.db.insert(db.tables.users).values({
    id: "someone",
    email: "taken@gmail.com",
    username: "taken",
    displayName: "Taken",
    passwordHash: await hashPassword("correct horse battery"),
  });
  const result = await google.accountFor({ googleId: "g-9", email: "taken@gmail.com", name: "X" });
  assert.deepEqual(result, { error: "password-account" });
});

test("picks a free username", async () => {
  const a = await google.accountFor({ googleId: "g-a", email: "ravi.m@yahoo.com", name: "R" });
  const b = await google.accountFor({ googleId: "g-b", email: "x@gmail.com", name: "X" });
  const names = new Map(
    (await db.db.select().from(db.tables.users)).map((user) => [user.id, user.username]),
  );
  assert.match(names.get("userId" in a ? a.userId : "")!, /^ravi_m_\d{4}$/);
  assert.match(names.get("userId" in b ? b.userId : "")!, /^[a-z0-9_]{3,24}$/);
});
