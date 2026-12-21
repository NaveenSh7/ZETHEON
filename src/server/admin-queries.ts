import "server-only";
import {
  and,
  count,
  countDistinct,
  desc,
  eq,
  inArray,
  isNotNull,
  isNull,
  like,
  or,
  sql,
  type SQL,
} from "drizzle-orm";
import { alias, type SQLiteColumn } from "drizzle-orm/sqlite-core";
import { db, tables } from "./db";
import { getComments, getIdentifications } from "./queries";
import type { SightingStatus } from "@/lib/records";

const { comments, identifications, likes, reports, sessions, sightings, species, users } = tables;

export const ADMIN_PAGE_SIZE = 40;

const WAITING: SightingStatus[] = ["needs_id", "ai", "suggested"];

/** Matches any part of the text. `%` and `_` typed in a search are taken literally. */
function contains(column: SQLiteColumn, text: string) {
  return sql`${like(column, `%${text.replace(/[\\%_]/g, "\\$&")}%`)} escape '\\'`;
}

const lastWeek = (column: SQLiteColumn) => sql`${column} > unixepoch() - 604800`;

const countOf = (table: typeof likes | typeof comments | typeof identifications) =>
  sql<number>`(select count(*) from ${table} where ${table.sightingId} = ${sightings.id})`.mapWith(
    Number,
  );

const sightingRow = {
  id: sightings.id,
  source: sightings.source,
  status: sightings.status,
  photoUrl: sightings.photoUrl,
  observedOn: sightings.observedOn,
  state: sightings.state,
  createdAt: sightings.createdAt,
  approximate: sightings.approximate,
  hideLocation: sightings.hideLocation,
  photoCredit: sightings.photoCredit,
  commonName: species.commonName,
  scientificName: species.scientificName,
  username: users.username,
  displayName: users.displayName,
  avatarUrl: users.avatarUrl,
  likes: countOf(likes),
  comments: countOf(comments),
  suggestions: countOf(identifications),
  openReports:
    sql<number>`(select count(*) from ${reports} where ${reports.sightingId} = ${sightings.id} and ${reports.resolvedAt} is null)`.mapWith(
      Number,
    ),
};

export type AdminSightingRow = Awaited<ReturnType<typeof adminSightings>>["rows"][number];

export type SourceFilter = "community" | "inaturalist" | "all";

export async function adminSightings(options: {
  q?: string;
  source?: SourceFilter;
  /** "waiting" is everything people haven't agreed a name for yet. */
  status?: SightingStatus | "waiting";
  username?: string;
  page?: number;
  limit?: number;
}) {
  const term = options.q?.trim();
  const where = and(
    options.source && options.source !== "all" ? eq(sightings.source, options.source) : undefined,
    options.status === "waiting"
      ? inArray(sightings.status, WAITING)
      : options.status
        ? eq(sightings.status, options.status)
        : undefined,
    options.username ? eq(users.username, options.username) : undefined,
    term
      ? or(
          eq(sightings.id, term),
          contains(species.commonName, term),
          contains(species.scientificName, term),
          contains(users.username, term),
          contains(users.displayName, term),
          contains(sightings.state, term),
          contains(sightings.notes, term),
          contains(sightings.photoCredit, term),
        )
      : undefined,
  );
  const limit = options.limit ?? ADMIN_PAGE_SIZE;
  const [rows, [{ total }]] = await Promise.all([
    db
      .select(sightingRow)
      .from(sightings)
      .leftJoin(species, eq(species.id, sightings.speciesId))
      .leftJoin(users, eq(users.id, sightings.userId))
      .where(where)
      .orderBy(desc(sightings.createdAt), desc(sightings.observedOn), sightings.id)
      .limit(limit)
      .offset(((options.page ?? 1) - 1) * limit),
    db
      .select({ total: count() })
      .from(sightings)
      .leftJoin(species, eq(species.id, sightings.speciesId))
      .leftJoin(users, eq(users.id, sightings.userId))
      .where(where),
  ]);
  return { rows, total };
}

/** Everything about one sighting, including the private location and who shared it. */
export async function adminSighting(id: string) {
  const [row] = await db
    .select({
      sighting: sightings,
      speciesSlug: species.slug,
      commonName: species.commonName,
      scientificName: species.scientificName,
      sensitive: species.sensitive,
      owner: {
        username: users.username,
        displayName: users.displayName,
        email: users.email,
        avatarUrl: users.avatarUrl,
      },
      likes: countOf(likes),
    })
    .from(sightings)
    .leftJoin(species, eq(species.id, sightings.speciesId))
    .leftJoin(users, eq(users.id, sightings.userId))
    .where(eq(sightings.id, id));
  if (!row) return null;
  const guesses = row.sighting.aiSuggestions ?? [];
  const [suggestions, discussion, reported, guessed] = await Promise.all([
    getIdentifications(id),
    getComments(id),
    reportsOn([id]),
    guesses.length === 0
      ? []
      : db
          .select({ id: species.id, commonName: species.commonName })
          .from(species)
          .where(
            inArray(
              species.id,
              guesses.map((guess) => guess.speciesId),
            ),
          ),
  ]);
  const ai = guesses.flatMap(({ speciesId, chance }) => {
    const match = guessed.find((guess) => guess.id === speciesId);
    return match ? [{ id: speciesId, name: match.commonName, chance }] : [];
  });
  return {
    ...row,
    owner: row.owner?.username ? row.owner : null,
    suggestions,
    discussion,
    reports: reported,
    ai,
  };
}

export type AdminSighting = NonNullable<Awaited<ReturnType<typeof adminSighting>>>;

const personRow = {
  id: users.id,
  username: users.username,
  displayName: users.displayName,
  email: users.email,
  avatarUrl: users.avatarUrl,
  bio: users.bio,
  createdAt: users.createdAt,
  google: isNotNull(users.googleId),
  sightings:
    sql<number>`(select count(*) from ${sightings} where ${sightings.userId} = ${users.id})`.mapWith(
      Number,
    ),
  comments:
    sql<number>`(select count(*) from ${comments} where ${comments.userId} = ${users.id})`.mapWith(
      Number,
    ),
  suggestions:
    sql<number>`(select count(*) from ${identifications} where ${identifications.userId} = ${users.id})`.mapWith(
      Number,
    ),
};

export type AdminPersonRow = Awaited<ReturnType<typeof adminPeople>>["rows"][number];

export async function adminPeople(options: { q?: string; page?: number; limit?: number }) {
  const term = options.q?.trim();
  const where = term
    ? or(
        contains(users.username, term),
        contains(users.displayName, term),
        contains(users.email, term),
      )
    : undefined;
  const limit = options.limit ?? ADMIN_PAGE_SIZE;
  const [rows, [{ total }]] = await Promise.all([
    db
      .select(personRow)
      .from(users)
      .where(where)
      .orderBy(desc(users.createdAt), users.id)
      .limit(limit)
      .offset(((options.page ?? 1) - 1) * limit),
    db.select({ total: count() }).from(users).where(where),
  ]);
  return { rows, total };
}

export async function adminPerson(username: string) {
  const [person] = await db
    .select({
      ...personRow,
      showEmail: users.showEmail,
      hideLocations: users.hideLocations,
      likesGiven:
        sql<number>`(select count(*) from ${likes} where ${likes.userId} = ${users.id})`.mapWith(
          Number,
        ),
      devices:
        sql<number>`(select count(*) from ${sessions} where ${sessions.userId} = ${users.id} and ${sessions.expiresAt} > unixepoch())`.mapWith(
          Number,
        ),
    })
    .from(users)
    .where(eq(users.username, username.toLowerCase()));
  return person ?? null;
}

export type AdminCommentRow = Awaited<ReturnType<typeof adminComments>>["rows"][number];

export async function adminComments(options: {
  q?: string;
  username?: string;
  page?: number;
  limit?: number;
}) {
  const term = options.q?.trim();
  const where = and(
    options.username ? eq(users.username, options.username) : undefined,
    term
      ? or(
          contains(comments.body, term),
          contains(users.username, term),
          contains(users.displayName, term),
        )
      : undefined,
  );
  const limit = options.limit ?? ADMIN_PAGE_SIZE;
  const [rows, [{ total }]] = await Promise.all([
    db
      .select({
        id: comments.id,
        body: comments.body,
        createdAt: comments.createdAt,
        sightingId: comments.sightingId,
        sightingName: species.commonName,
        username: users.username,
        displayName: users.displayName,
        avatarUrl: users.avatarUrl,
      })
      .from(comments)
      .innerJoin(users, eq(users.id, comments.userId))
      .innerJoin(sightings, eq(sightings.id, comments.sightingId))
      .leftJoin(species, eq(species.id, sightings.speciesId))
      .where(where)
      .orderBy(desc(comments.createdAt), comments.id)
      .limit(limit)
      .offset(((options.page ?? 1) - 1) * limit),
    db
      .select({ total: count() })
      .from(comments)
      .innerJoin(users, eq(users.id, comments.userId))
      .where(where),
  ]);
  return { rows, total };
}

const reporter = alias(users, "reporter");
const resolver = alias(users, "resolver");

/** Reports on these sightings, open ones first, then newest first. */
async function reportsOn(sightingIds: string[], where?: SQL) {
  if (sightingIds.length === 0) return [];
  return db
    .select({
      id: reports.id,
      sightingId: reports.sightingId,
      reason: reports.reason,
      details: reports.details,
      createdAt: reports.createdAt,
      resolvedAt: reports.resolvedAt,
      reporter: { username: reporter.username, displayName: reporter.displayName },
      resolver: { displayName: resolver.displayName },
    })
    .from(reports)
    .leftJoin(reporter, eq(reporter.id, reports.userId))
    .leftJoin(resolver, eq(resolver.id, reports.resolvedBy))
    .where(and(inArray(reports.sightingId, sightingIds), where))
    .orderBy(sql`${reports.resolvedAt} is not null`, desc(reports.createdAt), reports.id);
}

export type AdminReport = Awaited<ReturnType<typeof reportsOn>>[number];

export type ReportFilter = "open" | "done";

/**
 * Sightings that have been reported, each with its reports. "open" lists the ones the team
 * hasn't dealt with yet, most recently reported first.
 */
export async function adminReports(options: { show: ReportFilter; page?: number; limit?: number }) {
  const matching =
    options.show === "open" ? isNull(reports.resolvedAt) : isNotNull(reports.resolvedAt);
  const latest = sql`max(${options.show === "open" ? reports.createdAt : reports.resolvedAt})`;
  const limit = options.limit ?? 20;
  const [groups, [{ total }]] = await Promise.all([
    db
      .select({ sightingId: reports.sightingId })
      .from(reports)
      .where(matching)
      .groupBy(reports.sightingId)
      .orderBy(desc(latest), reports.sightingId)
      .limit(limit)
      .offset(((options.page ?? 1) - 1) * limit),
    db
      .select({ total: countDistinct(reports.sightingId) })
      .from(reports)
      .where(matching),
  ]);
  const ids = groups.map((group) => group.sightingId);
  if (ids.length === 0) return { items: [], total };
  const [rows, reported] = await Promise.all([
    db
      .select(sightingRow)
      .from(sightings)
      .leftJoin(species, eq(species.id, sightings.speciesId))
      .leftJoin(users, eq(users.id, sightings.userId))
      .where(inArray(sightings.id, ids)),
    reportsOn(ids, matching),
  ]);
  const items = ids.flatMap((id) => {
    const sighting = rows.find((row) => row.id === id);
    return sighting
      ? [{ sighting, reports: reported.filter((report) => report.sightingId === id) }]
      : [];
  });
  return { items, total };
}

/** For the badge on the Reports tab. */
export async function openReportCount() {
  const [{ n }] = await db.select({ n: count() }).from(reports).where(isNull(reports.resolvedAt));
  return n;
}

const total = async (table: Parameters<ReturnType<typeof db.select>["from"]>[0], where?: SQL) =>
  (await db.select({ n: count() }).from(table).where(where))[0].n;

/** The numbers at the top of the admin overview. */
export async function adminTotals() {
  const shared = eq(sightings.source, "community");
  const [
    people,
    newPeople,
    sharedSightings,
    newSightings,
    waiting,
    open,
    allComments,
    newComments,
    allLikes,
    [{ openReports, reportedSightings }],
  ] = await Promise.all([
    total(users),
    total(users, lastWeek(users.createdAt)),
    total(sightings, shared),
    total(sightings, and(shared, lastWeek(sightings.createdAt))),
    total(sightings, and(shared, inArray(sightings.status, WAITING))),
    total(sightings, eq(sightings.source, "inaturalist")),
    total(comments),
    total(comments, lastWeek(comments.createdAt)),
    total(likes),
    db
      .select({ openReports: count(), reportedSightings: countDistinct(reports.sightingId) })
      .from(reports)
      .where(isNull(reports.resolvedAt)),
  ]);
  return {
    people,
    newPeople,
    sharedSightings,
    newSightings,
    waiting,
    open,
    comments: allComments,
    newComments,
    likes: allLikes,
    openReports,
    reportedSightings,
  };
}
