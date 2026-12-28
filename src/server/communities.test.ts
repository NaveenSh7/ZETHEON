import assert from "node:assert/strict";
import { rmSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { after, before, test } from "node:test";
import { eq } from "drizzle-orm";

const file = path.join(tmpdir(), `zetheon-communities-test-${process.pid}.db`);
process.env.DATABASE_URL = `file:${file}`;

let db: typeof import("./db");
let communities: typeof import("./communities");
before(async () => {
  const { migrate } = await import("drizzle-orm/libsql/migrator");
  db = await import("./db");
  communities = await import("./communities");
  await migrate(db.db, { migrationsFolder: "./drizzle" });
  const { tables } = db;
  const person = (id: string) => ({
    id,
    email: `${id}@example.com`,
    username: id,
    displayName: id.toUpperCase(),
    passwordHash: "x",
  });
  await db.db
    .insert(tables.users)
    .values([person("maker"), person("member"), person("writer"), person("stranger")]);
  await db.db.insert(tables.communities).values([
    {
      id: "open",
      slug: "kerala-birders",
      name: "Kerala Birders",
      nameKey: "kerala birders",
      about: "Birds of the backwaters",
      private: false,
      inviteCode: "open-code",
      ownerId: "maker",
    },
    {
      id: "closed",
      slug: "secret-owls",
      name: "Secret Owls",
      nameKey: "secret owls",
      about: "Owl roosts near Pune",
      private: true,
      inviteCode: "owl-code",
      ownerId: "maker",
    },
  ]);
  await db.db.insert(tables.communityMembers).values([
    { communityId: "open", userId: "maker" },
    { communityId: "open", userId: "writer" },
    { communityId: "closed", userId: "maker" },
    { communityId: "closed", userId: "member" },
  ]);
  await db.db.insert(tables.posts).values([
    { id: "p1", communityId: "open", userId: "writer", title: "Kingfisher at dawn" },
    {
      id: "p2",
      communityId: "open",
      userId: "writer",
      title: "Off topic",
      hiddenAt: new Date(),
    },
    { id: "p3", communityId: "closed", userId: "member", title: "Barn owl roost" },
  ]);
  await db.db.insert(tables.postComments).values([
    { id: "c1", postId: "p1", userId: "maker", body: "Lovely" },
    { id: "c2", postId: "p1", userId: "writer", body: "Thanks", parentId: "c1" },
  ]);
});
after(() => {
  try {
    rmSync(file, { force: true });
  } catch {
    // Windows keeps the file open until the process ends.
  }
});

const ids = (rows: { id: string }[]) => rows.map((row) => row.id).sort();

test("private communities only turn up in search for their members", async () => {
  assert.deepEqual(ids(await communities.findCommunities({ viewerId: null })), ["open"]);
  assert.deepEqual(ids(await communities.findCommunities({ viewerId: "stranger" })), ["open"]);
  assert.deepEqual(ids(await communities.findCommunities({ viewerId: "member" })), [
    "closed",
    "open",
  ]);
  assert.deepEqual(ids(await communities.findCommunities({ q: "owl", viewerId: null })), []);
  assert.deepEqual(ids(await communities.findCommunities({ q: "OWL", viewerId: "member" })), [
    "closed",
  ]);
  // Every word has to match, in the name or the about line.
  assert.deepEqual(
    ids(await communities.findCommunities({ q: "kerala backwaters", viewerId: null })),
    ["open"],
  );
  assert.deepEqual(
    ids(await communities.findCommunities({ q: "kerala owls", viewerId: null })),
    [],
  );
  // A % typed in a search is just a character.
  assert.deepEqual(ids(await communities.findCommunities({ q: "%", viewerId: null })), []);
});

test("counts and membership come with each community", async () => {
  const [open] = await communities.findCommunities({ q: "kerala", viewerId: "writer" });
  assert.equal(open.members, 2);
  assert.equal(open.posts, 1, "hidden posts aren't counted");
  assert.equal(open.joined, true);
  const owls = await communities.getCommunity("secret-owls", "stranger");
  assert.ok(owls);
  assert.equal(communities.canSee(owls), false);
  assert.equal(
    communities.canSee((await communities.getCommunity("secret-owls", "member"))!),
    true,
  );
  assert.equal(communities.canSee((await communities.getCommunity("kerala-birders", null))!), true);
  assert.deepEqual(ids(await communities.joinedCommunities("maker")), ["closed", "open"]);
});

test("hidden posts are only listed for the creator and the person who wrote them", async () => {
  const open = (await communities.getCommunity("kerala-birders", null))!;
  const feed = async (viewer: string | null) =>
    ids((await communities.communityPosts(open, viewer)).rows);
  assert.deepEqual(await feed(null), ["p1"]);
  assert.deepEqual(await feed("stranger"), ["p1"]);
  assert.deepEqual(await feed("writer"), ["p1", "p2"]);
  assert.deepEqual(await feed("maker"), ["p1", "p2"]);
  const post = await communities.getPost("p1");
  assert.equal(post?.communitySlug, "kerala-birders");
  assert.equal(post?.comments, 2);
});

test("posts and comments saved in the same second keep the order they were saved in", async () => {
  const { tables } = db;
  const second = new Date("2020-01-01T10:00:00Z");
  // The ids sort the other way, so only the saved order can get this right.
  for (const id of ["zz-older", "aa-newer"]) {
    await db.db.insert(tables.posts).values({
      id,
      communityId: "closed",
      userId: "member",
      title: id,
      createdAt: second,
    });
  }
  for (const id of ["zz-first", "aa-second"]) {
    await db.db
      .insert(tables.postComments)
      .values({ id, postId: "zz-older", userId: "maker", body: id, createdAt: second });
  }
  const closed = (await communities.getCommunity("secret-owls", "member"))!;
  const { rows } = await communities.communityPosts(closed, "member");
  assert.deepEqual(
    rows.map((row) => row.id),
    ["p3", "aa-newer", "zz-older"],
  );
  const comments = await communities.getPostComments("zz-older");
  assert.deepEqual(
    comments.map((row) => row.id),
    ["zz-first", "aa-second"],
  );
});

test("deleting a community removes its members, posts and comments", async () => {
  const { tables } = db;
  await db.db.insert(tables.communities).values({
    id: "gone",
    slug: "gone",
    name: "Gone",
    nameKey: "gone",
    inviteCode: "gone-code",
    ownerId: "maker",
  });
  await db.db.insert(tables.communityMembers).values({ communityId: "gone", userId: "member" });
  await db.db
    .insert(tables.posts)
    .values({ id: "gp", communityId: "gone", userId: "member", title: "Hello" });
  await db.db
    .insert(tables.postComments)
    .values({ id: "gc", postId: "gp", userId: "maker", body: "Hi" });
  await db.db.delete(tables.communities).where(eq(tables.communities.id, "gone"));
  assert.equal(
    (await db.db.select().from(tables.posts).where(eq(tables.posts.id, "gp"))).length,
    0,
  );
  assert.equal(
    (await db.db.select().from(tables.postComments).where(eq(tables.postComments.id, "gc"))).length,
    0,
  );
  assert.equal(
    (
      await db.db
        .select()
        .from(tables.communityMembers)
        .where(eq(tables.communityMembers.communityId, "gone"))
    ).length,
    0,
  );
});

test("deleting an account keeps its communities but removes its posts and comments", async () => {
  const { tables } = db;
  await db.db.delete(tables.users).where(eq(tables.users.id, "writer"));
  const open = await communities.getCommunity("kerala-birders", null);
  assert.equal(open?.members, 1);
  assert.equal(
    (await db.db.select().from(tables.posts).where(eq(tables.posts.id, "p1"))).length,
    0,
  );
  await db.db.delete(tables.users).where(eq(tables.users.id, "maker"));
  const owls = await communities.getCommunity("secret-owls", "member");
  assert.ok(owls, "the community stays when its creator leaves");
  assert.equal(owls.ownerId, null);
  assert.equal(owls.owner?.username ?? null, null);
});
