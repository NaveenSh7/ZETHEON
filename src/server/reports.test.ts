import assert from "node:assert/strict";
import { rmSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { after, before, test } from "node:test";
import { eq } from "drizzle-orm";
import { REPORT_REASON_IDS, reportReasonLabel } from "../lib/reports";

const file = path.join(tmpdir(), `zetheon-reports-test-${process.pid}.db`);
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
    { id: "team", email: "t@example.com", username: "team", displayName: "T", passwordHash: "x" },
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

const report = (id: string, userId: string | null) => ({
  id,
  sightingId: "s",
  userId,
  reason: "wrong_name" as const,
  details: "It’s a different bird.",
});

test("every reason has a label", () => {
  for (const id of REPORT_REASON_IDS) assert.notEqual(reportReasonLabel(id), "");
  assert.equal(reportReasonLabel("made-up"), "Something else");
});

test("a person has one open report per sighting, and anyone logged out can report", async () => {
  const { reports } = db.tables;
  await db.db
    .insert(reports)
    .values([report("r1", "asha"), report("r2", null), report("r3", null)]);
  await assert.rejects(db.db.insert(reports).values(report("r4", "asha")), "a second open one");

  // Once the team has dealt with it, the same person can report again.
  await db.db
    .update(reports)
    .set({ resolvedAt: new Date(), resolvedBy: "team" })
    .where(eq(reports.id, "r1"));
  await db.db.insert(reports).values(report("r5", "asha"));
  assert.equal((await db.db.select().from(reports)).length, 4);
});

test("deleting an account keeps its reports, and deleting the sighting removes them", async () => {
  const { reports, sightings, users } = db.tables;
  await db.db.delete(users).where(eq(users.id, "team"));
  await db.db.delete(users).where(eq(users.id, "asha"));
  const rows = await db.db.select().from(reports);
  assert.equal(rows.length, 4);
  assert.ok(rows.every((row) => row.userId === null && row.resolvedBy === null));
  assert.ok(rows.find((row) => row.id === "r1")?.resolvedAt, "still dealt with");

  await db.db.delete(sightings).where(eq(sightings.id, "s"));
  assert.equal((await db.db.select().from(reports)).length, 0);
});
