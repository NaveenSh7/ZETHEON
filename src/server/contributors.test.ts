import assert from "node:assert/strict";
import { rmSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { after, before, test } from "node:test";

const file = path.join(tmpdir(), `zetheon-contributors-test-${process.pid}.db`);
process.env.DATABASE_URL = `file:${file}`;

let db: typeof import("./db");
let queries: typeof import("./queries");
before(async () => {
  const { migrate } = await import("drizzle-orm/libsql/migrator");
  db = await import("./db");
  queries = await import("./queries");
  await migrate(db.db, { migrationsFolder: "./drizzle" });
  const { tables } = db;
  const person = (id: string, displayName: string) => ({
    id,
    email: `${id}@example.com`,
    username: id,
    displayName,
    passwordHash: "x",
  });
  await db.db
    .insert(tables.users)
    .values([
      person("asha", "Asha"),
      person("bina", "Bina"),
      person("chetan", "Chetan"),
      person("quiet", "Quiet"),
    ]);
  await db.db.insert(tables.species).values([
    {
      id: 1,
      slug: "a",
      scientificName: "A a",
      commonName: "A",
      group: "birds",
      monthlyRecords: [],
    },
    {
      id: 2,
      slug: "b",
      scientificName: "B b",
      commonName: "B",
      group: "birds",
      monthlyRecords: [],
    },
  ]);
  const sighting = (id: string, userId: string, speciesId: number | null, hidden = false) => ({
    id,
    source: "community" as const,
    status: "suggested" as const,
    userId,
    speciesId,
    observedOn: "2026-12-01",
    month: 12,
    state: "Kerala",
    publicLat: 10.5,
    publicLng: 76.2,
    approximate: false,
    photoUrl: `/uploads/${id}.webp`,
    photoWidth: 10,
    photoHeight: 10,
    photoCredit: "x",
    hiddenAt: hidden ? new Date() : null,
  });
  await db.db
    .insert(tables.sightings)
    .values([
      sighting("a1", "asha", 1),
      sighting("a2", "asha", 1),
      sighting("a3", "asha", 2),
      sighting("a4", "asha", 2, true),
      sighting("b1", "bina", null),
    ]);
  const name = (id: string, sightingId: string, userId: string) => ({
    id,
    sightingId,
    userId,
    speciesId: 1,
  });
  await db.db.insert(tables.identifications).values([
    // Chetan names three of other people's sightings.
    name("i1", "a1", "chetan"),
    name("i2", "a2", "chetan"),
    name("i3", "b1", "chetan"),
    // Bina names one of Asha's. Asha naming her own doesn't count as helping.
    name("i4", "a3", "bina"),
    name("i5", "a1", "asha"),
  ]);
});
after(() => {
  try {
    rmSync(file, { force: true });
  } catch {
    // Windows keeps the file open until the process ends.
  }
});

test("top contributors are ranked by sightings shared plus names suggested for others", async () => {
  const top = await queries.topContributors();
  assert.deepEqual(
    top.map(({ username, shared, species, helped }) => ({ username, shared, species, helped })),
    [
      // 3 shared (the hidden one doesn't count), 2 species, naming her own isn't helping.
      { username: "asha", shared: 3, species: 2, helped: 0 },
      // 3 suggested. Tied with Asha, who shared more, so she comes first.
      { username: "chetan", shared: 0, species: 0, helped: 3 },
      { username: "bina", shared: 1, species: 0, helped: 1 },
    ],
  );
  assert.ok(
    !top.some((person) => person.username === "quiet"),
    "people with nothing aren't listed",
  );
  assert.equal((await queries.topContributors(2)).length, 2);
});
