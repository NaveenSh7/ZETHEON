import "server-only";
import { createHash, randomBytes } from "node:crypto";
import { readdir, stat, statfs } from "node:fs/promises";
import path from "node:path";
import { and, count, eq, gte, inArray, isNotNull, lt, sql } from "drizzle-orm";
import {
  KEEP_DAYS,
  addDays,
  daysFrom,
  pageSection,
  sourceLabel,
  type Cleanup,
  type Outcome,
  type Period,
} from "@/lib/analytics";
import { db, tables } from "./db";
import { uploadDir } from "./photos";

const { pageViews, identifyEvents, analyticsDays, meta, sightings, species, users } = tables;

// Visitor codes ---------------------------------------------------------------------------

const SALT_KEY = "analytics-salt";
let salt: { day: string; value: string } | null = null;

/**
 * Today's secret for visitor codes. Writing today's over yesterday's is what makes old codes
 * impossible to trace back to anyone.
 */
async function saltFor(day: string) {
  if (salt?.day === day) return salt.value;
  const fresh = `${day}:${randomBytes(16).toString("hex")}`;
  await db
    .insert(meta)
    .values({ key: SALT_KEY, value: fresh })
    .onConflictDoUpdate({
      target: meta.key,
      set: { value: fresh },
      // Another request may have made today's already. Then that one stays.
      setWhere: sql`${meta.value} not like ${`${day}:%`}`,
    });
  const [row] = await db.select({ value: meta.value }).from(meta).where(eq(meta.key, SALT_KEY));
  salt = { day, value: row.value };
  return row.value;
}

/** The same for one address and browser all day, and different the next day. */
export async function visitorCode(day: string, address: string, userAgent: string) {
  const secret = await saltFor(day);
  return createHash("sha256")
    .update(`${secret}|${address}|${userAgent}`)
    .digest("hex")
    .slice(0, 16);
}

// Saving ----------------------------------------------------------------------------------

/** Most anyone could do in a day, and all visitors together, so nobody can fill the disk. */
const MAX_PER_VISITOR = 300;
const MAX_PER_DAY = 100_000;
let tally = { day: "", total: 0, visitors: new Map<string, number>() };

function withinLimits(day: string, visitor: string) {
  if (tally.day !== day) tally = { day, total: 0, visitors: new Map() };
  const theirs = tally.visitors.get(visitor) ?? 0;
  if (theirs >= MAX_PER_VISITOR || tally.total >= MAX_PER_DAY) return false;
  tally.visitors.set(visitor, theirs + 1);
  tally.total += 1;
  return true;
}

export async function saveView(view: typeof pageViews.$inferInsert) {
  if (!withinLimits(view.day, view.visitor)) return false;
  await db.insert(pageViews).values(view);
  return true;
}

export async function saveIdentification(event: typeof identifyEvents.$inferInsert) {
  if (!withinLimits(event.day, event.visitor)) return false;
  await db.insert(identifyEvents).values(event);
  return true;
}

// Tidying ---------------------------------------------------------------------------------

const TIDIED_KEY = "analytics-tidied";
let tidiedOn = "";

/**
 * Once a day: saves the totals of finished days, then deletes details older than KEEP_DAYS.
 * Cheap when it has already run today.
 */
export async function tidyAnalytics(today: string) {
  if (tidiedOn === today) return;
  const [row] = await db.select({ value: meta.value }).from(meta).where(eq(meta.key, TIDIED_KEY));
  if (row?.value !== today) {
    await saveTotals(today);
    const cutoff = addDays(today, -KEEP_DAYS);
    await db.delete(pageViews).where(lt(pageViews.day, cutoff));
    await db.delete(identifyEvents).where(lt(identifyEvents.day, cutoff));
    await db
      .insert(meta)
      .values({ key: TIDIED_KEY, value: today })
      .onConflictDoUpdate({ target: meta.key, set: { value: today } });
  }
  tidiedOn = today;
}

/** Totals for every finished day that hasn't got them yet. A finished day never changes. */
async function saveTotals(today: string) {
  const unsaved = (table: typeof pageViews | typeof identifyEvents) =>
    sql`${table.day} < ${today} and ${table.day} not in (select ${analyticsDays.day} from ${analyticsDays})`;
  await db.run(sql`
    insert or ignore into ${analyticsDays}
      (day, visitors, views, identifications, identified_logged_out)
    select days.day, coalesce(seen.visitors, 0), coalesce(seen.views, 0),
      coalesce(asked.total, 0), coalesce(asked.logged_out, 0)
    from (
      select ${pageViews.day} as day from ${pageViews} where ${unsaved(pageViews)}
      union
      select ${identifyEvents.day} from ${identifyEvents} where ${unsaved(identifyEvents)}
    ) as days
    left join (
      select ${pageViews.day} as day, count(distinct ${pageViews.visitor}) as visitors,
        count(*) as views
      from ${pageViews} where ${unsaved(pageViews)} group by ${pageViews.day}
    ) as seen on seen.day = days.day
    left join (
      select ${identifyEvents.day} as day, count(*) as total,
        sum(${identifyEvents.loggedIn} = 0) as logged_out
      from ${identifyEvents} where ${unsaved(identifyEvents)} group by ${identifyEvents.day}
    ) as asked on asked.day = days.day
  `);
}

// Deleting --------------------------------------------------------------------------------

/**
 * Deletes analytics to make room, then shrinks the database file so the disk gets the
 * space back. Only "everything" touches the daily totals.
 */
export async function deleteAnalytics(choice: Cleanup, today: string) {
  const sizeBefore = await databaseBytes();
  let rows = 0;
  if (choice === "everything") {
    for (const table of [pageViews, identifyEvents, analyticsDays]) {
      rows += (await db.delete(table)).rowsAffected;
    }
  } else {
    await saveTotals(today);
    const cutoff =
      choice === "older-30"
        ? addDays(today, -30)
        : choice === "older-7"
          ? addDays(today, -7)
          : today;
    rows += (await db.delete(pageViews).where(lt(pageViews.day, cutoff))).rowsAffected;
    rows += (await db.delete(identifyEvents).where(lt(identifyEvents.day, cutoff))).rowsAffected;
  }
  if (rows > 0) {
    // Deleted rows leave empty space inside the file. This rewrites it without that space.
    await db.run(sql`vacuum`);
    await db.run(sql`pragma wal_checkpoint(truncate)`);
  }
  const sizeAfter = await databaseBytes();
  return {
    rows,
    freed: sizeBefore !== null && sizeAfter !== null ? Math.max(0, sizeBefore - sizeAfter) : null,
  };
}

// The report ------------------------------------------------------------------------------

export type DayTotals = {
  day: string;
  visitors: number;
  views: number;
  identifications: number;
  identifiedLoggedOut: number;
};

export type Share = { label: string; count: number };

/** Everything the analytics page shows, for the last `period` days up to today. */
export async function analyticsReport(period: Period, today: string) {
  await tidyAnalytics(today);
  // Cheap when there's nothing new, and makes sure no finished day is missing.
  await saveTotals(today);
  const first = addDays(today, -(period - 1));
  const inPeriod = (table: typeof pageViews | typeof identifyEvents) => gte(table.day, first);
  // Days in India, from timestamps saved in seconds.
  const dayOf = (column: typeof sightings.createdAt | typeof users.createdAt) =>
    sql`date(${column}, 'unixepoch', '+330 minutes')`;

  const [
    saved,
    [todayViews],
    [todayIdentified],
    outcomes,
    loggedIn,
    live,
    boxed,
    sources,
    devices,
    paths,
    [kept],
    [shared],
    [joined],
  ] = await Promise.all([
    db
      .select()
      .from(analyticsDays)
      .where(and(gte(analyticsDays.day, first), lt(analyticsDays.day, today))),
    db
      .select({
        visitors: sql<number>`count(distinct ${pageViews.visitor})`.mapWith(Number),
        views: count(),
      })
      .from(pageViews)
      .where(eq(pageViews.day, today)),
    db
      .select({
        total: count(),
        loggedOut: sql<number>`coalesce(sum(${identifyEvents.loggedIn} = 0), 0)`.mapWith(Number),
      })
      .from(identifyEvents)
      .where(eq(identifyEvents.day, today)),
    db
      .select({ key: identifyEvents.outcome, count: count() })
      .from(identifyEvents)
      .where(inPeriod(identifyEvents))
      .groupBy(identifyEvents.outcome),
    db
      .select({ key: identifyEvents.loggedIn, count: count() })
      .from(identifyEvents)
      .where(inPeriod(identifyEvents))
      .groupBy(identifyEvents.loggedIn),
    db
      .select({ key: identifyEvents.live, count: count() })
      .from(identifyEvents)
      .where(inPeriod(identifyEvents))
      .groupBy(identifyEvents.live),
    db
      .select({ key: identifyEvents.boxed, count: count() })
      .from(identifyEvents)
      .where(inPeriod(identifyEvents))
      .groupBy(identifyEvents.boxed),
    db
      .select({ key: pageViews.source, count: count() })
      .from(pageViews)
      .where(and(inPeriod(pageViews), isNotNull(pageViews.source)))
      .groupBy(pageViews.source),
    // Visitors, not pages: someone who reads ten pages on a phone counts once that day.
    db
      .select({
        key: pageViews.device,
        count: sql<number>`count(distinct ${pageViews.day} || ${pageViews.visitor})`.mapWith(
          Number,
        ),
      })
      .from(pageViews)
      .where(inPeriod(pageViews))
      .groupBy(pageViews.device),
    db
      .select({ key: pageViews.path, count: count() })
      .from(pageViews)
      .where(inPeriod(pageViews))
      .groupBy(pageViews.path),
    db
      .select({
        views: sql<string | null>`min(${pageViews.day})`,
        identified: sql<string | null>`(select min(${identifyEvents.day}) from ${identifyEvents})`,
        totals: sql<string | null>`(select min(${analyticsDays.day}) from ${analyticsDays})`,
      })
      .from(pageViews),
    db
      .select({ count: count() })
      .from(sightings)
      .where(
        and(eq(sightings.source, "community"), sql`${dayOf(sightings.createdAt)} >= ${first}`),
      ),
    db
      .select({ count: count() })
      .from(users)
      .where(sql`${dayOf(users.createdAt)} >= ${first}`),
  ]);

  const byDay = new Map(saved.map((row) => [row.day, row]));
  const days: DayTotals[] = daysFrom(first, today).map(
    (day) =>
      byDay.get(day) ??
      (day === today
        ? {
            day,
            visitors: todayViews.visitors,
            views: todayViews.views,
            identifications: todayIdentified.total,
            identifiedLoggedOut: todayIdentified.loggedOut,
          }
        : { day, visitors: 0, views: 0, identifications: 0, identifiedLoggedOut: 0 }),
  );
  const sum = (key: keyof Omit<DayTotals, "day">) =>
    days.reduce((total, day) => total + day[key], 0);

  const species = await mostViewedSpecies(paths);
  const oldest = (...days: (string | null)[]) =>
    days.filter((day): day is string => day !== null).sort()[0] ?? null;
  const detailsSince = oldest(kept.views, kept.identified);

  return {
    first,
    days,
    totals: {
      visitors: sum("visitors"),
      views: sum("views"),
      identifications: sum("identifications"),
      identifiedLoggedOut: sum("identifiedLoggedOut"),
      sightingsShared: shared.count,
      newPeople: joined.count,
    },
    outcomes: outcomes.map(({ key, count }) => ({ key, count })),
    loggedIn: split(loggedIn, "Logged in", "Not logged in"),
    camera: split(live, "Taken with Zetheon’s camera", "Chosen from the gallery"),
    boxed: split(boxed, "Box drawn around it", "Whole photo"),
    sources: grouped(sources.map(({ key, count }) => ({ label: sourceLabel(key ?? ""), count }))),
    devices: devices.map(({ key, count }) => ({
      label: { phone: "Phones", tablet: "Tablets", computer: "Computers" }[key],
      count,
    })),
    pages: grouped(paths.map(({ key, count }) => ({ label: pageSection(key), count }))),
    species,
    /** The oldest day whose details are kept. Breakdowns can't go back further. */
    detailsSince,
    /** Some days in the period have totals but their details were deleted. */
    detailsDeleted: saved.some((row) => detailsSince === null || row.day < detailsSince),
    /** The first day anything was counted, or null when nothing has been yet. */
    countingSince: oldest(kept.totals, detailsSince),
  };
}

/** Rows of yes/no counts, as two labelled lines with the larger first. */
function split(rows: { key: boolean; count: number }[], yes: string, no: string): Share[] {
  const of = (key: boolean) => rows.find((row) => row.key === key)?.count ?? 0;
  return [
    { label: yes, count: of(true) },
    { label: no, count: of(false) },
  ].sort((a, b) => b.count - a.count);
}

/** Adds up rows with the same label, largest first. */
function grouped(rows: Share[]): Share[] {
  const totals = new Map<string, number>();
  for (const { label, count } of rows) totals.set(label, (totals.get(label) ?? 0) + count);
  return [...totals].map(([label, count]) => ({ label, count })).sort((a, b) => b.count - a.count);
}

async function mostViewedSpecies(paths: { key: string; count: number }[]) {
  const top = paths
    .filter(({ key }) => /^\/species\/[^/]+$/.test(key))
    .sort((a, b) => b.count - a.count)
    .slice(0, 8)
    .map(({ key, count }) => ({ slug: decodeURIComponent(key.slice("/species/".length)), count }));
  if (top.length === 0) return [];
  const names = await db
    .select({ slug: species.slug, commonName: species.commonName })
    .from(species)
    .where(
      inArray(
        species.slug,
        top.map(({ slug }) => slug),
      ),
    );
  return top.flatMap(({ slug, count }) => {
    const name = names.find((row) => row.slug === slug);
    return name ? [{ slug, name: name.commonName, count }] : [];
  });
}

// Disk space ------------------------------------------------------------------------------

/** The database file on this server, or null when the database is hosted elsewhere. */
function databaseFile() {
  const url = process.env.DATABASE_URL || "file:./data/zetheon.db";
  return url.startsWith("file:") ? path.resolve(url.slice("file:".length)) : null;
}

/** The file and its write-ahead log, which holds the latest changes until they're merged. */
async function databaseBytes() {
  const file = databaseFile();
  if (!file) return null;
  const size = async (name: string) => (await stat(name).catch(() => null))?.size ?? 0;
  return (await size(file)) + (await size(`${file}-wal`));
}

async function folderBytes(folder: string): Promise<number> {
  const entries = await readdir(folder, { withFileTypes: true }).catch(() => []);
  let total = 0;
  for (let start = 0; start < entries.length; start += 200) {
    const sizes = await Promise.all(
      entries.slice(start, start + 200).map((entry) => {
        const full = path.join(folder, entry.name);
        return entry.isDirectory()
          ? folderBytes(full)
          : stat(full).then(
              (info) => info.size,
              () => 0,
            );
      }),
    );
    total += sizes.reduce((sum, size) => sum + size, 0);
  }
  return total;
}

/** How full the disk is, and what takes up the room. */
export async function storageReport() {
  const file = databaseFile();
  const [disk, database, photos, analytics, [views], [identified], [days]] = await Promise.all([
    statfs(file ? path.dirname(file) : uploadDir()).then(
      (info) => ({ free: info.bavail * info.bsize, total: info.blocks * info.bsize }),
      () => null,
    ),
    databaseBytes(),
    folderBytes(uploadDir()),
    // How much of the database the analytics tables and their indexes take.
    db
      .get<{ bytes: number | null }>(
        sql`select sum(pgsize) as bytes from dbstat where name like 'page_views%' or name like 'identify_events%' or name like '%analytics_days%'`,
      )
      .then(
        (row) => row?.bytes ?? 0,
        () => null,
      ),
    db
      .select({ count: count(), oldest: sql<string | null>`min(${pageViews.day})` })
      .from(pageViews),
    db
      .select({ count: count(), oldest: sql<string | null>`min(${identifyEvents.day})` })
      .from(identifyEvents),
    db
      .select({ count: count(), oldest: sql<string | null>`min(${analyticsDays.day})` })
      .from(analyticsDays),
  ]);
  return {
    disk,
    database,
    photos,
    analytics,
    views: views.count,
    identifications: identified.count,
    detailsSince: [views.oldest, identified.oldest].filter((day) => day !== null).sort()[0] ?? null,
    totalDays: days.count,
    totalsSince: days.oldest,
  };
}

export type StorageReport = Awaited<ReturnType<typeof storageReport>>;
export type AnalyticsReport = Awaited<ReturnType<typeof analyticsReport>>;
export type { Outcome };
