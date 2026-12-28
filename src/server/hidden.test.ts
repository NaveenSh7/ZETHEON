import assert from "node:assert/strict";
import { rmSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { after, before, test } from "node:test";
import { eq } from "drizzle-orm";

const file = path.join(tmpdir(), `zetheon-hidden-test-${process.pid}.db`);
process.env.DATABASE_URL = `file:${file}`;

let db: typeof import("./db");
let queries: typeof import("./queries");
before(async () => {
  const { migrate } = await import("drizzle-orm/libsql/migrator");
  db = await import("./db");
  queries = await import("./queries");
  await migrate(db.db, { migrationsFolder: "./drizzle" });
  const { tables } = db;
  await db.db.insert(tables.users).values([
    { id: "owner", email: "o@example.com", username: "owner", displayName: "O", passwordHash: "x" },
    { id: "team", email: "t@example.com", username: "team", displayName: "T", passwordHash: "x" },
  ]);
  const sighting = (id: string) => ({
    id,
    source: "community" as const,
    status: "needs_id" as const,
    userId: "owner",
    observedOn: "2026-12-01",
    month: 12,
    state: "Kerala",
    publicLat: 10.5,
    publicLng: 76.2,
    approximate: false,
    photoUrl: `/uploads/${id}.webp`,
    photoWidth: 10,
    photoHeight: 10,
    photoCredit: "O",
  });
  await db.db.insert(tables.sightings).values([sighting("shown"), sighting("hid")]);
  await db.db
    .update(tables.sightings)
    .set({ hiddenAt: new Date(), hiddenBy: "team", hiddenReason: "Not wild" })
    .where(eq(tables.sightings.id, "hid"));
});
after(() => {
  try {
    rmSync(file, { force: true });
  } catch {
    // Windows keeps the file open until the process ends.
  }
});

test("hidden sightings are left out of lists, previews and the map", async () => {
  const listed = await queries.listSightings({ show: "community" });
  assert.deepEqual(
    listed.rows.map((row) => row.id),
    ["shown"],
  );
  assert.equal(listed.total, 1);
  assert.deepEqual(
    (await queries.sightingPreviews(["hid", "shown"])).map((row) => row.id),
    ["shown"],
  );
  assert.deepEqual(
    (await queries.latestCommunitySightings(10)).map((row) => row.id),
    ["shown"],
  );
  assert.deepEqual(
    (await queries.mapData()).points.map((point) => point[0]),
    ["shown"],
  );
});

test("only the owner sees their hidden sighting on their profile", async () => {
  const others = await queries.getProfile("owner", null);
  assert.deepEqual(
    others!.rows.map((row) => row.id),
    ["shown"],
  );
  const own = await queries.getProfile("owner", "owner");
  assert.deepEqual(own!.rows.map((row) => [row.id, row.hidden]).sort(), [
    ["hid", true],
    ["shown", false],
  ]);
  const page = await queries.getSighting("hid");
  assert.equal(page?.hidden, true);
  assert.equal(page?.hiddenReason, "Not wild");
});

test("it stays hidden after the person who hid it leaves the team", async () => {
  const { sightings, users } = db.tables;
  await db.db.delete(users).where(eq(users.id, "team"));
  const [row] = await db.db.select().from(sightings).where(eq(sightings.id, "hid"));
  assert.ok(row.hiddenAt);
  assert.equal(row.hiddenBy, null);
});
