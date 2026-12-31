import "server-only";
import { alias } from "drizzle-orm/sqlite-core";
import {
  and,
  asc,
  count,
  desc,
  eq,
  inArray,
  isNotNull,
  isNull,
  like,
  ne,
  or,
  sql,
  type SQL,
} from "drizzle-orm";
import { db, tables } from "./db";
import { qualified, savedOrder } from "./db/qualified";
import { everydaySpecies } from "@/lib/everyday-names";
import { THREATENED, type GroupId, type SightingStatus } from "@/lib/records";

const { comments, identifications, likes, sightings, species, users } = tables;

/**
 * Columns that are safe to show anyone. The private exact_lat and exact_lng
 * columns are deliberately absent; only getOwnExactLocation reads them.
 */
const publicSighting = {
  id: sightings.id,
  source: sightings.source,
  status: sightings.status,
  observedOn: sightings.observedOn,
  state: sightings.state,
  placeName: sightings.placeName,
  lat: sightings.publicLat,
  lng: sightings.publicLng,
  approximate: sightings.approximate,
  photoUrl: sightings.photoUrl,
  photoWidth: sightings.photoWidth,
  photoHeight: sightings.photoHeight,
  photoCredit: sightings.photoCredit,
  photoLicense: sightings.photoLicense,
  sourceUrl: sightings.sourceUrl,
  ownName: sightings.ownName,
  speciesSlug: species.slug,
  commonName: species.commonName,
  scientificName: species.scientificName,
  username: users.username,
  displayName: users.displayName,
  avatarUrl: users.avatarUrl,
  likes:
    sql<number>`(select count(*) from ${likes} where ${qualified(likes.sightingId)} = ${qualified(sightings.id)})`.mapWith(
      Number,
    ),
  comments:
    sql<number>`(select count(*) from ${comments} where ${qualified(comments.sightingId)} = ${qualified(sightings.id)})`.mapWith(
      Number,
    ),
  hidden: sql<boolean>`${sightings.hiddenAt} is not null`.mapWith(Boolean),
};

/** Sightings the team hasn't hidden. Every public list and map uses only these. */
const visible = isNull(sightings.hiddenAt);

export type SightingSummary = {
  id: string;
  source: "community" | "inaturalist";
  status: SightingStatus;
  observedOn: string;
  state: string;
  placeName: string | null;
  lat: number;
  lng: number;
  approximate: boolean;
  photoUrl: string;
  photoWidth: number;
  photoHeight: number;
  photoCredit: string;
  photoLicense: string | null;
  sourceUrl: string | null;
  /** What the person who shared it calls it, shown with the species name. */
  ownName: string | null;
  speciesSlug: string | null;
  commonName: string | null;
  scientificName: string | null;
  username: string | null;
  displayName: string | null;
  avatarUrl: string | null;
  likes: number;
  comments: number;
  /** Hidden by the team. Only ever true in lists shown to the person who shared it. */
  hidden: boolean;
};

/** A place name can give away a protected location, so it is dropped with it. */
function redact<T extends SightingSummary>(row: T): T {
  return row.approximate ? { ...row, placeName: null } : row;
}

/** Leaves out hidden sightings unless asked, which is only for their owner. */
function selectSightings(where?: SQL, options: { withHidden?: boolean } = {}) {
  return db
    .select(publicSighting)
    .from(sightings)
    .leftJoin(species, eq(species.id, sightings.speciesId))
    .leftJoin(users, eq(users.id, sightings.userId))
    .where(options.withHidden ? where : and(visible, where))
    .$dynamic();
}

export const PAGE_SIZE = 24;

/** Waiting for people to name them or agree on a name. */
const UNSETTLED: SightingStatus[] = ["needs_id", "ai", "suggested"];

export async function listSightings(options: {
  show?: "all" | "community" | "open" | "unnamed";
  group?: GroupId;
  page?: number;
}): Promise<{ rows: SightingSummary[]; total: number }> {
  const where = and(
    options.show === "community" ? eq(sightings.source, "community") : undefined,
    options.show === "open" ? eq(sightings.source, "inaturalist") : undefined,
    options.show === "unnamed" ? inArray(sightings.status, UNSETTLED) : undefined,
    options.group ? eq(species.group, options.group) : undefined,
  );
  const [rows, [{ total }]] = await Promise.all([
    selectSightings(where)
      .orderBy(desc(sightings.observedOn), desc(sightings.createdAt), asc(sightings.id))
      .limit(PAGE_SIZE)
      .offset(((options.page ?? 1) - 1) * PAGE_SIZE),
    db
      .select({ total: count() })
      .from(sightings)
      .leftJoin(species, eq(species.id, sightings.speciesId))
      .where(and(visible, where)),
  ]);
  return { rows: rows.map(redact), total };
}

export async function sightingPreviews(ids: string[]) {
  const rows = await selectSightings(inArray(sightings.id, ids));
  return rows.map((row) => ({
    id: row.id,
    name: row.commonName,
    ownName: row.ownName,
    status: row.status,
    observedOn: row.observedOn,
    state: row.state,
    approximate: row.approximate,
    photoUrl: row.photoUrl,
    observer: row.username
      ? { username: row.username, name: row.displayName!, avatarUrl: row.avatarUrl }
      : null,
    photoCredit: row.photoCredit,
  }));
}

export type SightingPreview = Awaited<ReturnType<typeof sightingPreviews>>[number];

export async function latestCommunitySightings(limit: number): Promise<SightingSummary[]> {
  const rows = await selectSightings(eq(sightings.source, "community"))
    .orderBy(desc(sightings.createdAt))
    .limit(limit);
  return rows.map(redact);
}

/** Community sightings that need a person's eye: unnamed ones first, then the AI's suggestions. */
export async function sightingsToIdentify(limit: number): Promise<SightingSummary[]> {
  const urgency = sql`case ${sightings.status} when 'needs_id' then 0 when 'ai' then 1 else 2 end`;
  const rows = await selectSightings(inArray(sightings.status, UNSETTLED))
    .orderBy(urgency, desc(sightings.createdAt))
    .limit(limit);
  return rows.map(redact);
}

/**
 * One sighting, hidden or not: the page shows a hidden one only to the person who shared it.
 */
export async function getSighting(id: string) {
  const [row] = await db
    .select({
      ...publicSighting,
      notes: sightings.notes,
      userId: sightings.userId,
      sensitive: species.sensitive,
      aiSuggestions: sightings.aiSuggestions,
      placeEvidence: sightings.placeEvidence,
      dateEvidence: sightings.dateEvidence,
      hiddenReason: sightings.hiddenReason,
    })
    .from(sightings)
    .leftJoin(species, eq(species.id, sightings.speciesId))
    .leftJoin(users, eq(users.id, sightings.userId))
    .where(eq(sightings.id, id));
  return row ? redact(row) : null;
}

export type SightingDetail = NonNullable<Awaited<ReturnType<typeof getSighting>>>;

/** The precise location and place name, only for the person who posted the sighting. */
export async function getOwnExactLocation(sightingId: string, viewerId: string) {
  const [row] = await db
    .select({
      lat: sightings.exactLat,
      lng: sightings.exactLng,
      placeName: sightings.placeName,
    })
    .from(sightings)
    .where(and(eq(sightings.id, sightingId), eq(sightings.userId, viewerId)));
  return row ?? null;
}

export async function getIdentifications(sightingId: string) {
  return db
    .select({
      id: identifications.id,
      reason: identifications.reason,
      createdAt: identifications.createdAt,
      userId: users.id,
      username: users.username,
      displayName: users.displayName,
      speciesId: species.id,
      speciesSlug: species.slug,
      commonName: species.commonName,
      scientificName: species.scientificName,
    })
    .from(identifications)
    .innerJoin(users, eq(users.id, identifications.userId))
    .innerJoin(species, eq(species.id, identifications.speciesId))
    .where(eq(identifications.sightingId, sightingId))
    .orderBy(asc(identifications.createdAt), asc(identifications.id));
}

/** Oldest first. Replies have the id of the comment that starts their thread. */
export async function getComments(sightingId: string) {
  return db
    .select({
      id: comments.id,
      parentId: comments.parentId,
      body: comments.body,
      createdAt: comments.createdAt,
      userId: users.id,
      username: users.username,
      displayName: users.displayName,
      avatarUrl: users.avatarUrl,
    })
    .from(comments)
    .innerJoin(users, eq(users.id, comments.userId))
    .where(eq(comments.sightingId, sightingId))
    .orderBy(asc(comments.createdAt), asc(savedOrder(comments)));
}

/** Which of these usernames belong to someone, so @mentions of them can link. */
export async function existingUsernames(names: string[]) {
  if (names.length === 0) return [];
  const rows = await db
    .select({ username: users.username })
    .from(users)
    .where(inArray(users.username, [...new Set(names)]));
  return rows.map((row) => row.username);
}

/** The AI's guesses for a sighting, with their names. */
export async function getAiSuggestions(sighting: SightingDetail) {
  const guesses = sighting.aiSuggestions ?? [];
  if (guesses.length === 0) return [];
  const rows = await db
    .select({
      id: species.id,
      slug: species.slug,
      commonName: species.commonName,
      scientificName: species.scientificName,
    })
    .from(species)
    .where(
      inArray(
        species.id,
        guesses.map((guess) => guess.speciesId),
      ),
    );
  return guesses.flatMap(({ speciesId, chance }) => {
    const row = rows.find(({ id }) => id === speciesId);
    return row ? [{ ...row, chance }] : [];
  });
}

/** Species the identifier picked, by their iNaturalist number. */
export async function speciesByTaxon(taxonIds: number[]) {
  const rows = await db
    .select({
      id: species.id,
      taxonId: species.taxonId,
      slug: species.slug,
      commonName: species.commonName,
      scientificName: species.scientificName,
      group: species.group,
      photoUrl: species.photoUrl,
      sensitive: species.sensitive,
      iucn: species.iucn,
    })
    .from(species)
    .where(inArray(species.taxonId, taxonIds));
  return new Map(rows.map(({ taxonId, ...row }) => [taxonId, row]));
}

/** Matches any part of a name. `%` and `_` in the search are taken literally. */
function contains(
  column: typeof species.commonName | typeof species.scientificName | typeof species.familyName,
  text: string,
) {
  return sql`${like(column, `%${text.replace(/[\\%_]/g, "\\$&")}%`)} escape '\\'`;
}

export const MAX_LISTED = 120;

/**
 * Opens with the species that have full pages. A search covers everything
 * recorded in India, and so do the groups and filters no full page falls under.
 */
export async function listSpecies(options: { q?: string; group?: GroupId; threatened?: boolean }) {
  const filters = and(
    options.group ? eq(species.group, options.group) : undefined,
    options.threatened ? inArray(species.iucn, [...THREATENED]) : undefined,
  );
  const term = options.q?.trim();
  if (term) {
    const where = and(
      filters,
      or(
        contains(species.commonName, term),
        contains(species.scientificName, term),
        contains(species.familyName, term),
      ),
    );
    return listSpeciesWhere(where, [desc(species.featured), desc(species.records)]);
  }
  const featured = await listSpeciesWhere(
    and(filters, eq(species.featured, true)),
    [asc(species.commonName)],
    null,
  );
  return featured.rows.length > 0
    ? featured
    : listSpeciesWhere(and(filters, isNotNull(species.photoUrl)), [desc(species.records)]);
}

async function listSpeciesWhere(
  where: SQL | undefined,
  order: SQL[],
  limit: number | null = MAX_LISTED,
) {
  const query = db
    .select({
      slug: species.slug,
      commonName: species.commonName,
      scientificName: species.scientificName,
      group: species.group,
      familyName: species.familyName,
      iucn: species.iucn,
      photoUrl: species.photoUrl,
    })
    .from(species)
    .where(where)
    .orderBy(...order);
  const [rows, [{ total }]] = await Promise.all([
    limit === null ? query : query.limit(limit),
    db.select({ total: count() }).from(species).where(where),
  ]);
  return { rows, total };
}

export async function countSpecies() {
  const [{ total }] = await db.select({ total: count() }).from(species);
  return total;
}

export async function getSpecies(slug: string) {
  const [row] = await db.select().from(species).where(eq(species.slug, slug));
  return row ?? null;
}

export async function getSpeciesRecords(speciesId: number) {
  const ofSpecies = eq(sightings.speciesId, speciesId);
  const [rows, states] = await Promise.all([
    selectSightings(ofSpecies).orderBy(
      // Community sightings first, then most recent.
      asc(sightings.source),
      desc(sightings.observedOn),
    ),
    db
      .selectDistinct({ state: sightings.state })
      .from(sightings)
      .where(and(visible, ofSpecies))
      .orderBy(asc(sightings.state)),
  ]);
  return { rows: rows.map(redact), states: states.map((row) => row.state) };
}

const SEASONAL_MIN_RECORDS = 60;
const SEASONAL_PER_MONTH = 6;
const SEASONAL_PER_GROUP = 2;

/**
 * For each month, the species whose records are most concentrated in it.
 * Compares each species with the overall pattern, so months when more people
 * are out looking don't win by default.
 */
export async function seasonalSpecies() {
  const rows = await db
    .select({
      slug: species.slug,
      commonName: species.commonName,
      group: species.group,
      photoUrl: species.photoUrl,
      monthlyRecords: species.monthlyRecords,
    })
    .from(species)
    .where(and(eq(species.featured, true), isNotNull(species.photoUrl)));
  const sum = (values: number[]) => values.reduce((total, value) => total + value, 0);
  const everyMonth = Array.from({ length: 12 }, (_, month) =>
    sum(rows.map((row) => row.monthlyRecords[month])),
  );
  const everything = sum(everyMonth);

  return everyMonth.map((monthTotal, month) => {
    const ranked = rows
      .filter((row) => sum(row.monthlyRecords) >= SEASONAL_MIN_RECORDS)
      .map((row) => {
        const share = row.monthlyRecords[month] / sum(row.monthlyRecords);
        return { row, share, score: share / (monthTotal / everything) };
      })
      .sort((a, b) => b.score - a.score);
    const perGroup = new Map<string, number>();
    return ranked
      .filter(({ row }) => {
        const used = perGroup.get(row.group) ?? 0;
        perGroup.set(row.group, used + 1);
        return used < SEASONAL_PER_GROUP;
      })
      .slice(0, SEASONAL_PER_MONTH)
      .map(({ row, share }) => ({
        slug: row.slug,
        commonName: row.commonName,
        photoUrl: row.photoUrl!,
        share,
      }));
  });
}

export type SeasonalSpecies = Awaited<ReturnType<typeof seasonalSpecies>>;

/**
 * The species people have shared on Zetheon, the most seen first: from every month, and from
 * each month on its own. Pictured by the species' own photo, or failing that the newest one
 * someone shared.
 */
export async function zetheonByMonth() {
  const rows = await db
    .select({
      month: sightings.month,
      slug: species.slug,
      commonName: species.commonName,
      speciesPhoto: species.photoUrl,
      sightingPhoto: sightings.photoUrl,
    })
    .from(sightings)
    .innerJoin(species, eq(species.id, sightings.speciesId))
    .where(and(visible, eq(sightings.source, "community")))
    .orderBy(desc(sightings.observedOn), desc(sightings.createdAt));

  const tally = (month: number | null) => {
    const seen = new Map<
      string,
      { slug: string; commonName: string; photoUrl: string; count: number }
    >();
    for (const row of rows) {
      if (month !== null && row.month !== month) continue;
      const found = seen.get(row.slug);
      if (found) found.count += 1;
      else
        seen.set(row.slug, {
          slug: row.slug,
          commonName: row.commonName,
          photoUrl: row.speciesPhoto ?? row.sightingPhoto,
          count: 1,
        });
    }
    return [...seen.values()]
      .sort((a, b) => b.count - a.count || a.commonName.localeCompare(b.commonName))
      .slice(0, SEASONAL_PER_MONTH);
  };
  return {
    allYear: tally(null),
    months: Array.from({ length: 12 }, (_, index) => tally(index + 1)),
  };
}

export type ZetheonMonths = Awaited<ReturnType<typeof zetheonByMonth>>;

/**
 * Species whose names contain every word typed, the most recorded in India first. What the
 * words mean in everyday speech comes before that: "husky puppy" finds the Domestic Dog,
 * and "peacock" the Indian Peafowl before the Peacock Pansy butterfly. A species' whole name
 * comes before both.
 */
export async function searchSpeciesNames(q: string) {
  const words = q.split(/\s+/).filter(Boolean).slice(0, 6);
  const named = and(
    ...words.map((word) =>
      or(contains(species.commonName, word), contains(species.scientificName, word)),
    ),
  );
  const everyday = everydaySpecies(q);
  const meant = everyday.length > 0 ? inArray(species.scientificName, everyday) : undefined;
  // Typing a species' whole name puts it first: the Tiger before the Plain Tiger butterfly.
  const whole = words.join(" ").toLowerCase();
  const exact = whole ? sql`lower(${species.commonName}) = ${whole}` : undefined;
  const rows = await db
    .select({
      slug: species.slug,
      commonName: species.commonName,
      scientificName: species.scientificName,
    })
    .from(species)
    .where(meant ? or(named, meant) : named)
    .orderBy(
      ...(exact ? [desc(exact)] : []),
      ...(meant ? [desc(meant)] : []),
      desc(species.records),
    )
    .limit(30);
  return rows.map(toPickerOption);
}

export const toPickerOption = (row: {
  slug: string;
  commonName: string;
  scientificName: string;
}) => ({
  slug: row.slug,
  name: row.commonName,
  detail: row.scientificName === row.commonName ? undefined : row.scientificName,
});

/** A person's profile. They see their own hidden sightings too; nobody else does. */
export async function getProfile(username: string, viewerId: string | null) {
  const [user] = await db
    .select({
      id: users.id,
      username: users.username,
      displayName: users.displayName,
      avatarUrl: users.avatarUrl,
      bio: users.bio,
      email: users.email,
      showEmail: users.showEmail,
      createdAt: users.createdAt,
    })
    .from(users)
    .where(eq(users.username, username.toLowerCase()));
  if (!user) return null;
  // Emails stay private unless the person has chosen to show theirs.
  const { email, showEmail, ...shown } = user;

  const owner = alias(sightings, "owner");
  const [rows, [{ helped }]] = await Promise.all([
    selectSightings(eq(sightings.userId, user.id), { withHidden: viewerId === user.id }).orderBy(
      desc(sightings.createdAt),
    ),
    db
      .select({ helped: count() })
      .from(identifications)
      .innerJoin(owner, eq(owner.id, identifications.sightingId))
      .where(and(eq(identifications.userId, user.id), ne(owner.userId, user.id))),
  ]);
  const speciesSeen = new Set(
    rows.flatMap((row) => (row.hidden || !row.speciesSlug ? [] : [row.speciesSlug])),
  ).size;
  return {
    user: { ...shown, email: showEmail ? email : null },
    rows: rows.map(redact),
    speciesSeen,
    helped,
  };
}

/** Whether the viewer has liked a sighting. */
export async function hasLiked(sightingId: string, userId: string) {
  const [row] = await db
    .select({ userId: likes.userId })
    .from(likes)
    .where(and(eq(likes.sightingId, sightingId), eq(likes.userId, userId)));
  return Boolean(row);
}

/** The viewer's report on a sighting, while the team hasn't dealt with it yet. */
export async function getOwnReport(sightingId: string, userId: string) {
  const { reports } = tables;
  const [row] = await db
    .select({ reason: reports.reason, details: reports.details, createdAt: reports.createdAt })
    .from(reports)
    .where(
      and(
        eq(reports.sightingId, sightingId),
        eq(reports.userId, userId),
        isNull(reports.resolvedAt),
      ),
    );
  return row ?? null;
}

/** What only the person themselves sees in their settings. */
export async function getOwnSettings(userId: string) {
  const [row] = await db
    .select({
      email: users.email,
      showEmail: users.showEmail,
      hideLocations: users.hideLocations,
      google: isNotNull(users.googleId),
    })
    .from(users)
    .where(eq(users.id, userId));
  return row ?? null;
}

/**
 * Everything the maps draw, packed as arrays to keep the download small.
 * Uses published coordinates only.
 */
export async function mapData() {
  const [speciesRows, points] = await Promise.all([
    db
      .select({
        id: species.id,
        slug: species.slug,
        name: species.commonName,
        group: species.group,
        photo: species.photoUrl,
      })
      .from(species)
      .where(
        inArray(species.id, db.select({ id: sightings.speciesId }).from(sightings).where(visible)),
      )
      .orderBy(asc(species.commonName)),
    db
      .select({
        id: sightings.id,
        lng: sightings.publicLng,
        lat: sightings.publicLat,
        speciesId: sightings.speciesId,
        month: sightings.month,
        observedOn: sightings.observedOn,
        state: sightings.state,
        approximate: sightings.approximate,
        source: sightings.source,
        ownName: sightings.ownName,
      })
      .from(sightings)
      .where(visible)
      .orderBy(asc(sightings.source)),
  ]);

  const speciesIndex = new Map(speciesRows.map((row, index) => [row.id, index]));
  const states = [...new Set(points.map((point) => point.state))].sort();
  const stateIndex = new Map(states.map((name, index) => [name, index]));
  return {
    species: speciesRows.map(({ slug, name, group, photo }) => [slug, name, group, photo] as const),
    states,
    points: points.map(
      (point) =>
        [
          point.id,
          point.lng,
          point.lat,
          point.speciesId === null ? -1 : speciesIndex.get(point.speciesId)!,
          point.month,
          Number(point.observedOn.slice(0, 4)),
          stateIndex.get(point.state)!,
          point.approximate ? 1 : 0,
          point.source === "community" ? 1 : 0,
          point.ownName,
        ] as const,
    ),
  };
}

export type MapData = Awaited<ReturnType<typeof mapData>>;

/**
 * The people who have done the most: sightings shared that are on the site, plus names
 * suggested for other people's sightings, as counted on their profiles.
 */
export async function topContributors(limit = 6) {
  const shared = sql<number>`(select count(*) from ${sightings} where ${qualified(sightings.userId)} = ${qualified(users.id)} and ${qualified(sightings.hiddenAt)} is null)`;
  const speciesSeen = sql<number>`(select count(distinct ${qualified(sightings.speciesId)}) from ${sightings} where ${qualified(sightings.userId)} = ${qualified(users.id)} and ${qualified(sightings.hiddenAt)} is null)`;
  const helped = sql<number>`(select count(*) from identifications as given join sightings as theirs on theirs.id = given.sighting_id where given.user_id = ${qualified(users.id)} and theirs.user_id <> ${qualified(users.id)})`;
  const total = sql`${shared} + ${helped}`;
  return db
    .select({
      id: users.id,
      username: users.username,
      displayName: users.displayName,
      avatarUrl: users.avatarUrl,
      shared: shared.mapWith(Number),
      species: speciesSeen.mapWith(Number),
      helped: helped.mapWith(Number),
    })
    .from(users)
    .where(sql`${total} > 0`)
    .orderBy(desc(total), desc(shared), asc(users.displayName), asc(users.id))
    .limit(limit);
}

export type Contributor = Awaited<ReturnType<typeof topContributors>>[number];
