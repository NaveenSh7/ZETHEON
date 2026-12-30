import assert from "node:assert/strict";
import { rmSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { after, before, test } from "node:test";
import { addDays } from "../lib/analytics";

// Unique each run: Windows can't delete the file while the test runs, and reuses process ids.
const file = path.join(tmpdir(), `zetheon-analytics-test-${process.pid}-${Date.now()}.db`);
process.env.DATABASE_URL = `file:${file}`;

let db: typeof import("./db");
let analytics: typeof import("./analytics");
before(async () => {
  const { migrate } = await import("drizzle-orm/libsql/migrator");
  db = await import("./db");
  analytics = await import("./analytics");
  await migrate(db.db, { migrationsFolder: "./drizzle" });
});
after(() => {
  for (const suffix of ["", "-wal", "-shm"]) {
    try {
      rmSync(`${file}${suffix}`, { force: true });
    } catch {
      // Windows keeps the file open until the process ends.
    }
  }
});

const TODAY = "2026-12-31";

async function view(
  day: string,
  visitor: string,
  extra: { path?: string; loggedIn?: boolean } = {},
) {
  await analytics.saveView({
    day,
    visitor,
    path: extra.path ?? "/",
    source: null,
    device: "phone",
    loggedIn: extra.loggedIn ?? false,
  });
}

async function identified(day: string, visitor: string, loggedIn: boolean) {
  await analytics.saveIdentification({
    day,
    visitor,
    loggedIn,
    outcome: "species",
    boxed: false,
    live: false,
  });
}

test("a visitor's code holds for the day and changes the next day", async () => {
  const a = await analytics.visitorCode(TODAY, "1.2.3.4", "Browser");
  assert.equal(await analytics.visitorCode(TODAY, "1.2.3.4", "Browser"), a);
  assert.notEqual(await analytics.visitorCode(TODAY, "5.6.7.8", "Browser"), a);
  assert.notEqual(await analytics.visitorCode(TODAY, "1.2.3.4", "Other browser"), a);
  assert.notEqual(await analytics.visitorCode(addDays(TODAY, 1), "1.2.3.4", "Browser"), a);
  assert.doesNotMatch(a, /1\.2\.3\.4/);
});

test("the report counts visitors once a day, and identifications with or without an account", async () => {
  const yesterday = addDays(TODAY, -1);
  await view(yesterday, "a");
  await view(yesterday, "a", { path: "/map" });
  await view(yesterday, "b", { path: "/species/tiger" });
  await view(TODAY, "a");
  await identified(yesterday, "a", false);
  await identified(TODAY, "a", false);
  await identified(TODAY, "c", true);

  const report = await analytics.analyticsReport(7, TODAY);
  assert.equal(report.days.length, 7);
  assert.deepEqual(report.days.at(-2), {
    day: yesterday,
    visitors: 2,
    views: 3,
    identifications: 1,
    identifiedLoggedOut: 1,
  });
  assert.equal(report.days.at(-1)!.visitors, 1);
  assert.equal(report.totals.visitors, 3, "a on two days counts twice");
  assert.equal(report.totals.views, 4);
  assert.equal(report.totals.identifications, 3);
  assert.equal(report.totals.identifiedLoggedOut, 2);
  assert.deepEqual(report.loggedIn, [
    { label: "Not logged in", count: 2 },
    { label: "Logged in", count: 1 },
  ]);
  assert.equal(report.pages.find((row) => row.label === "Home")?.count, 2);
});

test("deleting details keeps the daily totals, and only 'everything' clears them", async () => {
  const before = await analytics.analyticsReport(7, TODAY);
  assert.equal(before.detailsDeleted, false, "nothing deleted yet");
  assert.equal(before.countingSince, addDays(TODAY, -1));
  const result = await analytics.deleteAnalytics("before-today", TODAY);
  assert.equal(result.rows, 4, "yesterday's three pages and one identification");

  const after = await analytics.analyticsReport(7, TODAY);
  assert.deepEqual(after.days, before.days, "the charts don't change");
  assert.equal(after.detailsSince, TODAY);
  assert.equal(after.detailsDeleted, true);
  assert.equal(after.countingSince, addDays(TODAY, -1), "the totals still go back");
  assert.equal(after.pages.find((row) => row.label === "Home")?.count, 1, "only today's left");

  await analytics.deleteAnalytics("everything", TODAY);
  const empty = await analytics.analyticsReport(7, TODAY);
  assert.equal(empty.totals.visitors, 0);
  assert.equal(empty.totals.identifications, 0);
  assert.equal(empty.detailsSince, null);
  assert.equal(empty.countingSince, null);
  assert.equal(empty.detailsDeleted, false);
});

test("details older than 90 days are deleted by themselves, once a day", async () => {
  const later = "2027-06-01";
  await view(addDays(later, -120), "old");
  await view(addDays(later, -10), "recent");
  await analytics.tidyAnalytics(later);
  const storage = await analytics.storageReport();
  assert.equal(storage.views, 1);
  assert.equal(storage.detailsSince, addDays(later, -10));
  assert.equal(storage.totalDays, 2, "both days' totals were saved first");
});
