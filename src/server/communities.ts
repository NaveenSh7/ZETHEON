import "server-only";
import { and, asc, desc, eq, isNull, like, or, sql, type SQL } from "drizzle-orm";
import type { SQLiteColumn } from "drizzle-orm/sqlite-core";
import { db, tables } from "./db";
import { qualified, savedOrder } from "./db/qualified";
import { fullTime, timeAgo } from "@/lib/comments";

const { communities, communityMembers, posts, postComments, sightings, species, users } = tables;

function contains(column: SQLiteColumn, text: string) {
  return sql`${like(column, `%${text.replace(/[\\%_]/g, "\\$&")}%`)} escape '\\'`;
}

const memberCount =
  sql<number>`(select count(*) from ${communityMembers} where ${qualified(communityMembers.communityId)} = ${qualified(communities.id)})`.mapWith(
    Number,
  );
const postCount =
  sql<number>`(select count(*) from ${posts} where ${qualified(posts.communityId)} = ${qualified(communities.id)} and ${qualified(posts.hiddenAt)} is null)`.mapWith(
    Number,
  );

/** Whether this person has joined. Always false for visitors who aren't logged in. */
function joinedBy(viewerId: string | null) {
  const exists = viewerId
    ? sql`exists (select 1 from ${communityMembers} where ${qualified(communityMembers.communityId)} = ${qualified(communities.id)} and ${qualified(communityMembers.userId)} = ${viewerId})`
    : sql`0`;
  return sql<boolean>`${exists}`.mapWith(Boolean);
}

const cardFields = (viewerId: string | null) => ({
  id: communities.id,
  slug: communities.slug,
  name: communities.name,
  about: communities.about,
  private: communities.private,
  members: memberCount,
  posts: postCount,
  joined: joinedBy(viewerId),
});

export type CommunityCard = Awaited<ReturnType<typeof findCommunities>>[number];

/**
 * Communities matching every word typed, most members first. Private ones only turn up
 * for people who have already joined them.
 */
export async function findCommunities(options: {
  q?: string;
  viewerId: string | null;
  limit?: number;
}) {
  const words = (options.q ?? "").split(/\s+/).filter(Boolean).slice(0, 6);
  const findable = options.viewerId
    ? or(eq(communities.private, false), joinedBy(options.viewerId))
    : eq(communities.private, false);
  const matching = words.map(
    (word) => or(contains(communities.name, word), contains(communities.about, word)) as SQL,
  );
  return db
    .select(cardFields(options.viewerId))
    .from(communities)
    .where(and(findable, ...matching))
    .orderBy(desc(memberCount), asc(communities.name))
    .limit(options.limit ?? 30);
}

/** The communities someone has joined, the most recently joined first. */
export async function joinedCommunities(viewerId: string) {
  return db
    .select(cardFields(viewerId))
    .from(communities)
    .innerJoin(
      communityMembers,
      and(eq(communityMembers.communityId, communities.id), eq(communityMembers.userId, viewerId)),
    )
    .orderBy(desc(communityMembers.joinedAt), asc(communities.name));
}

/** Everything about a community. Whether the viewer may see it is for the page to decide. */
export async function getCommunity(slug: string, viewerId: string | null) {
  const [row] = await db
    .select({
      ...cardFields(viewerId),
      rules: communities.rules,
      inviteCode: communities.inviteCode,
      ownerId: communities.ownerId,
      createdAt: communities.createdAt,
      owner: {
        username: users.username,
        displayName: users.displayName,
        avatarUrl: users.avatarUrl,
      },
    })
    .from(communities)
    .leftJoin(users, eq(users.id, communities.ownerId))
    .where(eq(communities.slug, slug));
  return row ?? null;
}

export type Community = NonNullable<Awaited<ReturnType<typeof getCommunity>>>;

/** Members see everything. Others see public communities, or a private one through its invite. */
export function canSee(community: Community) {
  return !community.private || community.joined;
}

const postFields = {
  id: posts.id,
  communityId: posts.communityId,
  title: posts.title,
  body: posts.body,
  createdAt: posts.createdAt,
  hiddenAt: posts.hiddenAt,
  author: {
    id: users.id,
    username: users.username,
    displayName: users.displayName,
    avatarUrl: users.avatarUrl,
  },
  comments:
    sql<number>`(select count(*) from ${postComments} where ${qualified(postComments.postId)} = ${qualified(posts.id)})`.mapWith(
      Number,
    ),
  // Only shown while the sighting itself is on the site.
  sighting: {
    id: sightings.id,
    photoUrl: sightings.photoUrl,
    observedOn: sightings.observedOn,
    state: sightings.state,
  },
  sightingName: species.commonName,
};

function selectPosts(where: SQL | undefined) {
  return db
    .select({ ...postFields, communitySlug: communities.slug })
    .from(posts)
    .innerJoin(users, eq(users.id, posts.userId))
    .innerJoin(communities, eq(communities.id, posts.communityId))
    .leftJoin(sightings, and(eq(sightings.id, posts.sightingId), isNull(sightings.hiddenAt)))
    .leftJoin(species, eq(species.id, sightings.speciesId))
    .where(where)
    .$dynamic();
}

export type PostView = Awaited<ReturnType<typeof communityPosts>>["rows"][number];

export const POSTS_PER_PAGE = 20;

/**
 * A page of a community's posts, newest first. Hidden posts are only listed for the
 * community's creator, and for the person who wrote them.
 */
export async function communityPosts(
  community: Pick<Community, "id" | "ownerId">,
  viewerId: string | null,
  page = 1,
) {
  const visible =
    viewerId && viewerId === community.ownerId
      ? undefined
      : viewerId
        ? or(isNull(posts.hiddenAt), eq(posts.userId, viewerId))
        : isNull(posts.hiddenAt);
  const rows = await selectPosts(and(eq(posts.communityId, community.id), visible))
    .orderBy(desc(posts.createdAt), desc(savedOrder(posts)))
    .limit(POSTS_PER_PAGE + 1)
    .offset((page - 1) * POSTS_PER_PAGE);
  return { rows: rows.slice(0, POSTS_PER_PAGE), more: rows.length > POSTS_PER_PAGE };
}

/** One post with the address of its community. Whether the viewer may see it is the page's job. */
export async function getPost(id: string) {
  const [row] = await selectPosts(eq(posts.id, id)).limit(1);
  return row ?? null;
}

/** Oldest first. Replies have the id of the comment that starts their thread. */
export async function getPostComments(postId: string) {
  return db
    .select({
      id: postComments.id,
      parentId: postComments.parentId,
      body: postComments.body,
      createdAt: postComments.createdAt,
      userId: users.id,
      username: users.username,
      displayName: users.displayName,
      avatarUrl: users.avatarUrl,
    })
    .from(postComments)
    .innerJoin(users, eq(users.id, postComments.userId))
    .where(eq(postComments.postId, postId))
    .orderBy(asc(postComments.createdAt), asc(savedOrder(postComments)));
}

/** The person's own sightings that are on the site, to add to a post. */
export async function sightingsToShare(userId: string) {
  return db
    .select({
      id: sightings.id,
      name: species.commonName,
      observedOn: sightings.observedOn,
      state: sightings.state,
    })
    .from(sightings)
    .leftJoin(species, eq(species.id, sightings.speciesId))
    .where(and(eq(sightings.userId, userId), isNull(sightings.hiddenAt)))
    .orderBy(desc(sightings.createdAt))
    .limit(100);
}

/** Adds "2h"-style times to posts. Call after connection(), since it reads the clock. */
export function withTimes<T extends { createdAt: Date }>(rows: T[]) {
  const now = Date.now();
  return rows.map((row) => ({
    ...row,
    ago: timeAgo(row.createdAt, now),
    fullTime: fullTime(row.createdAt),
  }));
}
