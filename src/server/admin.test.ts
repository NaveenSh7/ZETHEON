import assert from "node:assert/strict";
import { rmSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { after, before, test } from "node:test";

const file = path.join(tmpdir(), `zetheon-admin-test-${process.pid}.db`);
process.env.DATABASE_URL = `file:${file}`;
process.env.ADMIN_EMAILS = " Ravi@Example.com, meera@example.com ;asha@example.com ";
process.env.ADMIN_PASSWORD = "tutu";

let admin: typeof import("./admin-rules");
let sightings: typeof import("./sightings");
let db: typeof import("./db");
before(async () => {
  const { migrate } = await import("drizzle-orm/libsql/migrator");
  db = await import("./db");
  await migrate(db.db, { migrationsFolder: "./drizzle" });
  admin = await import("./admin-rules");
  sightings = await import("./sightings");
});
after(() => {
  try {
    rmSync(file, { force: true });
  } catch {
    // Windows keeps the file open until the process ends.
  }
});

test("only listed emails are admins, in any case", () => {
  assert.deepEqual([...admin.adminEmails()].sort(), [
    "asha@example.com",
    "meera@example.com",
    "ravi@example.com",
  ]);
  assert.equal(admin.isAdminEmail("RAVI@example.com"), true);
  assert.equal(admin.isAdminEmail("someone@example.com"), false);
});

test("the admin password must match exactly, and an empty one never does", () => {
  assert.equal(admin.passwordMatches("tutu"), true);
  assert.equal(admin.passwordMatches("Tutu"), false);
  assert.equal(admin.passwordMatches("tutu "), false);
  assert.equal(admin.passwordMatches(""), false);
  process.env.ADMIN_PASSWORD = "";
  try {
    assert.equal(admin.passwordMatches(""), false);
    assert.equal(admin.isAdminEmail("ravi@example.com"), false, "no password, no admins");
  } finally {
    process.env.ADMIN_PASSWORD = "tutu";
  }
});

test("after unlocking, only admin pages can be returned to", () => {
  assert.equal(admin.safeAdminPath("/admin/sightings?q=kite"), "/admin/sightings?q=kite");
  assert.equal(admin.safeAdminPath("/admin"), "/admin");
  for (const unsafe of [
    "/people/ravi",
    "/administrator",
    "/admin/../people",
    "//evil.example/admin",
    "https://evil.example/admin",
    undefined,
  ]) {
    assert.equal(admin.safeAdminPath(unsafe), "/admin", String(unsafe));
  }
});

test("a name an admin checked survives new suggestions, and protects sensitive species", async () => {
  const { tables } = db;
  await db.db.insert(tables.users).values([
    { id: "owner", email: "o@example.com", username: "owner", displayName: "O", passwordHash: "x" },
    { id: "other", email: "p@example.com", username: "other", displayName: "P", passwordHash: "x" },
  ]);
  const species = (id: number, sensitive: boolean) => ({
    id,
    slug: `s${id}`,
    commonName: `Species ${id}`,
    scientificName: `Species ${id}`,
    group: "birds",
    sensitive,
    monthlyRecords: [],
  });
  await db.db
    .insert(tables.species)
    .values([species(1, false), species(2, false), species(3, true)]);
  await db.db.insert(tables.sightings).values({
    id: "s",
    source: "community",
    status: "checked",
    userId: "owner",
    speciesId: 1,
    observedOn: "2026-12-01",
    month: 12,
    state: "Kerala",
    exactLat: 10.537,
    exactLng: 76.213,
    publicLat: 10.537,
    publicLng: 76.213,
    approximate: true,
    photoUrl: "/uploads/x.webp",
    photoWidth: 10,
    photoHeight: 10,
    photoCredit: "O",
  });
  // Two people agree on something else; an unchecked sighting would take their name.
  await db.db.insert(tables.identifications).values([
    { id: "i1", sightingId: "s", userId: "owner", speciesId: 2 },
    { id: "i2", sightingId: "s", userId: "other", speciesId: 2 },
  ]);
  const read = async () =>
    (await db.db.select().from(tables.sightings)).find((row) => row.id === "s")!;

  await db.db.transaction((tx) => sightings.applyConsensus(tx, "s"));
  let row = await read();
  assert.equal(row.status, "checked");
  assert.equal(row.speciesId, 1);
  assert.equal(row.approximate, false, "a checked, unprotected species shows its exact spot");

  await db.db.update(tables.sightings).set({ speciesId: 3 });
  await db.db.transaction((tx) => sightings.applyConsensus(tx, "s"));
  row = await read();
  assert.equal(row.approximate, true, "a checked sensitive species stays approximate");
  assert.notEqual(row.publicLat, 10.537);

  // Handing the name back to people.
  await db.db.update(tables.sightings).set({ status: "needs_id" });
  await db.db.transaction((tx) => sightings.applyConsensus(tx, "s"));
  row = await read();
  assert.equal(row.status, "agreed");
  assert.equal(row.speciesId, 2);

  assert.equal(await sightings.removeSightings(["s", "missing"]), 1);
  assert.equal((await db.db.select().from(tables.identifications)).length, 0);
});
