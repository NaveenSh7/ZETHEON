import assert from "node:assert/strict";
import { rmSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { after, before, test } from "node:test";
import { eq } from "drizzle-orm";

const file = path.join(tmpdir(), `zetheon-comments-test-${process.pid}.db`);
process.env.DATABASE_URL = `file:${file}`;

let db: typeof import("./db");
before(async () => {
  const { migrate } = await import("drizzle-orm/libsql/migrator");
  db = await import("./db");
  await migrate(db.db, { migrationsFolder: "./drizzle" });
  const { tables } = db;
  await db.db.insert(tables.users).values([
    { id: "owner", email: "o@example.com", username: "owner", displayName: "O", passwordHash: "x" },
    { id: "asha", email: "a@example.com", username: "asha", displayName: "A", passwordHash: "x" },
    { id: "ravi", email: "r@example.com", username: "ravi", displayName: "R", passwordHash: "x" },
  ]);
  await db.db.insert(tables.sightings).values({
    id: "s",
    source: "community",
    status: "needs_id",
    userId: "owner",
    observedOn: "2026-12-01",
    month: 12,
    state: "Kerala",
    publicLat: 10.537,
    publicLng: 76.213,
    approximate: false,
    photoUrl: "/uploads/x.webp",
    photoWidth: 10,
    photoHeight: 10,
    photoCredit: "O",
  });
});
after(() => {
  try {
    rmSync(file, { force: true });
  } catch {
    // Windows keeps the file open until the process ends.
  }
});

const ids = async () =>
  (await db.db.select({ id: db.tables.comments.id }).from(db.tables.comments))
    .map((row) => row.id)
    .sort();

test("deleting a comment deletes its replies, and only those", async () => {
  const { comments } = db.tables;
  await db.db.insert(comments).values([
    { id: "c1", sightingId: "s", userId: "asha", body: "Lovely" },
    { id: "c1-r1", sightingId: "s", userId: "ravi", body: "@asha agreed", parentId: "c1" },
    { id: "c1-r2", sightingId: "s", userId: "owner", body: "Thanks!", parentId: "c1" },
    { id: "c2", sightingId: "s", userId: "ravi", body: "Where was this?" },
    { id: "c2-r1", sightingId: "s", userId: "owner", body: "Munnar", parentId: "c2" },
  ]);
  await db.db.delete(comments).where(eq(comments.id, "c1-r1"));
  assert.deepEqual(await ids(), ["c1", "c1-r2", "c2", "c2-r1"]);
  await db.db.delete(comments).where(eq(comments.id, "c1"));
  assert.deepEqual(await ids(), ["c2", "c2-r1"]);
});

test("an account's comments, and replies to them, go with the account", async () => {
  const { comments, sightings, users } = db.tables;
  await db.db.insert(comments).values([
    { id: "c3", sightingId: "s", userId: "asha", body: "Is it a juvenile?" },
    { id: "c3-r1", sightingId: "s", userId: "owner", body: "I think so", parentId: "c3" },
  ]);
  await db.db.delete(users).where(eq(users.id, "asha"));
  assert.deepEqual(await ids(), ["c2", "c2-r1"]);
  await db.db.delete(sightings).where(eq(sightings.id, "s"));
  assert.deepEqual(await ids(), []);
});
