"use server";

import { randomBytes } from "node:crypto";
import { and, eq, isNull, like, ne, or } from "drizzle-orm";
import { redirect } from "next/navigation";
import { refresh } from "next/cache";
import { z } from "zod";
import type { CommentResult, FormState } from "./actions";
import { getViewer, newId } from "./auth";
import { db, tables } from "./db";
import { mayComment, mayCreateCommunity, mayPost } from "./rate-limit";
import { COMMENT_MAX } from "@/lib/comments";
import {
  COMMUNITY_ABOUT_MAX,
  COMMUNITY_NAME_MAX,
  COMMUNITY_NAME_MIN,
  COMMUNITY_RULES_MAX,
  POST_BODY_MAX,
  POST_TITLE_MAX,
  slugFrom,
  tidyName,
} from "@/lib/communities";

const { communities, communityMembers, posts, postComments, sightings } = tables;

const text = (formData: FormData, name: string) => {
  const value = formData.get(name);
  return typeof value === "string" ? value.trim() : "";
};

function fieldErrors(error: z.ZodError) {
  const errors: Record<string, string> = {};
  for (const issue of error.issues) errors[String(issue.path[0] ?? "form")] ??= issue.message;
  return errors;
}

const newInviteCode = () => randomBytes(12).toString("base64url");

async function isMember(communityId: string, userId: string) {
  const [row] = await db
    .select({ userId: communityMembers.userId })
    .from(communityMembers)
    .where(and(eq(communityMembers.communityId, communityId), eq(communityMembers.userId, userId)));
  return Boolean(row);
}

// Communities -----------------------------------------------------------------

const communitySchema = z.object({
  name: z
    .string()
    .transform(tidyName)
    .pipe(
      z
        .string()
        .min(COMMUNITY_NAME_MIN, "Use at least 3 letters for the name.")
        .max(COMMUNITY_NAME_MAX, "Keep the name under 50 characters."),
    ),
  about: z.string().max(COMMUNITY_ABOUT_MAX, "Keep this under 300 characters."),
  rules: z.string().max(COMMUNITY_RULES_MAX, "Keep the rules under 2,000 characters."),
  privacy: z.enum(["public", "private"], "Choose who can join."),
});

function readCommunity(formData: FormData) {
  const values = {
    name: text(formData, "name"),
    about: text(formData, "about"),
    rules: text(formData, "rules"),
    privacy: text(formData, "privacy"),
  };
  return { values, parsed: communitySchema.safeParse(values) };
}

const NAME_TAKEN =
  "There’s already a community with this name. Search for it to join, or choose another name.";

async function nameTaken(name: string, except?: string) {
  const [row] = await db
    .select({ id: communities.id })
    .from(communities)
    .where(
      and(
        eq(communities.nameKey, name.toLowerCase()),
        except ? ne(communities.id, except) : undefined,
      ),
    );
  return Boolean(row);
}

/** "kerala-birders", or "kerala-birders-2" if that's gone. */
async function freeSlug(name: string) {
  const base = slugFrom(name) || "community";
  const used = new Set(
    (
      await db
        .select({ slug: communities.slug })
        .from(communities)
        .where(or(eq(communities.slug, base), like(communities.slug, `${base}-%`)))
    ).map((row) => row.slug),
  );
  if (!used.has(base)) return base;
  for (let n = 2; ; n++) if (!used.has(`${base}-${n}`)) return `${base}-${n}`;
}

/** The person who starts a community is its first member, and the one who can hide posts. */
export async function createCommunity(
  _previous: FormState,
  formData: FormData,
): Promise<FormState> {
  const viewer = await getViewer();
  if (!viewer) redirect("/login?next=/communities/new");
  const { values, parsed } = readCommunity(formData);
  if (!parsed.success) return { errors: fieldErrors(parsed.error), values };
  const { name, about, rules, privacy } = parsed.data;
  if (await nameTaken(name)) return { errors: { name: NAME_TAKEN }, values };
  if (!(await mayCreateCommunity(viewer.id))) {
    return {
      errors: { form: "You’ve started several communities today. Try again tomorrow." },
      values,
    };
  }

  const id = newId();
  const slug = await freeSlug(name);
  try {
    await db.transaction(async (tx) => {
      await tx.insert(communities).values({
        id,
        slug,
        name,
        nameKey: name.toLowerCase(),
        about: about || null,
        rules: rules || null,
        private: privacy === "private",
        inviteCode: newInviteCode(),
        ownerId: viewer.id,
      });
      await tx.insert(communityMembers).values({ communityId: id, userId: viewer.id });
    });
  } catch (error) {
    // Someone took the name a moment ago.
    if (await nameTaken(name)) return { errors: { name: NAME_TAKEN }, values };
    throw error;
  }
  redirect(`/communities/${slug}`);
}

/** Its creator can change everything but the address. */
export async function updateCommunity(
  _previous: FormState,
  formData: FormData,
): Promise<FormState> {
  const viewer = await getViewer();
  if (!viewer) return { errors: { form: "Log in to change this community." } };
  const id = text(formData, "id");
  const [community] = await db
    .select({ id: communities.id })
    .from(communities)
    .where(and(eq(communities.id, id), eq(communities.ownerId, viewer.id)));
  if (!community) {
    return { errors: { form: "Only the person who started this community can change it." } };
  }
  const { values, parsed } = readCommunity(formData);
  if (!parsed.success) return { errors: fieldErrors(parsed.error), values };
  const { name, about, rules, privacy } = parsed.data;
  if (await nameTaken(name, id)) return { errors: { name: NAME_TAKEN }, values };
  await db
    .update(communities)
    .set({
      name,
      nameKey: name.toLowerCase(),
      about: about || null,
      rules: rules || null,
      private: privacy === "private",
    })
    .where(eq(communities.id, id));
  refresh();
  return { ok: true };
}

/** Anyone can join a public community. A private one needs its current invite link. */
export async function joinCommunity(formData: FormData) {
  const slug = text(formData, "slug");
  const invite = text(formData, "invite");
  const viewer = await getViewer();
  if (!viewer) {
    const back = `/communities/${slug}${invite ? `?invite=${encodeURIComponent(invite)}` : ""}`;
    redirect(`/login?next=${encodeURIComponent(back)}`);
  }
  const [community] = await db
    .select({ id: communities.id, private: communities.private, invite: communities.inviteCode })
    .from(communities)
    .where(eq(communities.slug, slug));
  if (!community) return;
  if (community.private && invite !== community.invite) return;
  await db
    .insert(communityMembers)
    .values({ communityId: community.id, userId: viewer.id })
    .onConflictDoNothing();
  // Drop the invite from the address once it has done its job.
  if (invite) redirect(`/communities/${slug}`);
  refresh();
}

/** Its creator stays. Leaving a private community means needing an invite to come back. */
export async function leaveCommunity(formData: FormData) {
  const viewer = await getViewer();
  if (!viewer) return;
  const [community] = await db
    .select({ id: communities.id, private: communities.private, ownerId: communities.ownerId })
    .from(communities)
    .where(eq(communities.slug, text(formData, "slug")));
  if (!community || community.ownerId === viewer.id) return;
  await db
    .delete(communityMembers)
    .where(
      and(eq(communityMembers.communityId, community.id), eq(communityMembers.userId, viewer.id)),
    );
  if (community.private) redirect("/communities");
  refresh();
}

/** A new invite link for a private community. The old one stops working. */
export async function changeInviteLink(formData: FormData) {
  const viewer = await getViewer();
  if (!viewer) return;
  await db
    .update(communities)
    .set({ inviteCode: newInviteCode() })
    .where(and(eq(communities.id, text(formData, "id")), eq(communities.ownerId, viewer.id)));
  refresh();
}

// Posts -----------------------------------------------------------------------

const postSchema = z.object({
  title: z
    .string()
    .min(1, "Give your post a title.")
    .max(POST_TITLE_MAX, "Keep the title under 150 characters."),
  body: z.string().max(POST_BODY_MAX, "Keep the post under 5,000 characters."),
});

/** Members can post. A post can bring one of the person's own sightings with it. */
export async function createPost(_previous: FormState, formData: FormData): Promise<FormState> {
  const viewer = await getViewer();
  const values = {
    title: text(formData, "title"),
    body: text(formData, "body"),
    sighting: text(formData, "sighting"),
  };
  if (!viewer) return { errors: { form: "Log in to post." }, values };
  const communityId = text(formData, "communityId");
  if (!(await isMember(communityId, viewer.id))) {
    return { errors: { form: "Join this community to post in it." }, values };
  }
  const parsed = postSchema.safeParse(values);
  if (!parsed.success) return { errors: fieldErrors(parsed.error), values };
  if (values.sighting) {
    const [own] = await db
      .select({ id: sightings.id })
      .from(sightings)
      .where(
        and(
          eq(sightings.id, values.sighting),
          eq(sightings.userId, viewer.id),
          isNull(sightings.hiddenAt),
        ),
      );
    if (!own) return { errors: { sighting: "Choose one of your own sightings." }, values };
  }
  if (!(await mayPost(viewer.id))) {
    return { errors: { form: "You’ve posted a lot in the last hour. Try again later." }, values };
  }
  await db.insert(posts).values({
    id: newId(),
    communityId,
    userId: viewer.id,
    title: parsed.data.title,
    body: parsed.data.body || null,
    sightingId: values.sighting || null,
  });
  refresh();
  return { ok: true };
}

/** Only the person who wrote a post can delete it. */
export async function deletePost(formData: FormData) {
  const viewer = await getViewer();
  if (!viewer) return;
  await db
    .delete(posts)
    .where(and(eq(posts.id, text(formData, "id")), eq(posts.userId, viewer.id)));
  const then = text(formData, "then");
  if (then.startsWith("/communities/")) redirect(then);
  refresh();
}

/**
 * The community's creator can hide a post, and show it again. Hidden posts aren't
 * deleted: the creator and the person who wrote it can still see them.
 */
export async function setPostHidden(formData: FormData) {
  const viewer = await getViewer();
  if (!viewer) return;
  const id = text(formData, "id");
  const [post] = await db
    .select({ id: posts.id })
    .from(posts)
    .innerJoin(communities, eq(communities.id, posts.communityId))
    .where(and(eq(posts.id, id), eq(communities.ownerId, viewer.id)));
  if (!post) return;
  await db
    .update(posts)
    .set({ hiddenAt: text(formData, "hide") === "1" ? new Date() : null })
    .where(eq(posts.id, id));
  refresh();
}

// Comments on posts -----------------------------------------------------------

/** Members can comment on posts that aren't hidden. Replies join their comment's thread. */
export async function addPostComment(
  postId: string,
  body: string,
  replyTo: string | null,
): Promise<CommentResult> {
  const viewer = await getViewer();
  if (!viewer) return { ok: false, error: "Log in to comment." };
  const words = typeof body === "string" ? body.trim() : "";
  if (!words) return { ok: false, error: "Write something first." };
  if (words.length > COMMENT_MAX) {
    return { ok: false, error: "Keep comments under 2,000 characters." };
  }
  const [post] = await db
    .select({ id: posts.id, communityId: posts.communityId })
    .from(posts)
    .where(and(eq(posts.id, String(postId)), isNull(posts.hiddenAt)));
  if (!post) return { ok: false, error: "This post has been removed." };
  if (!(await isMember(post.communityId, viewer.id))) {
    return { ok: false, error: "Join this community to comment." };
  }

  let parentId: string | null = null;
  if (replyTo) {
    const [parent] = await db
      .select({ id: postComments.id, parentId: postComments.parentId })
      .from(postComments)
      .where(and(eq(postComments.id, String(replyTo)), eq(postComments.postId, post.id)));
    if (!parent) return { ok: false, error: "That comment has been deleted, so you can’t reply." };
    parentId = parent.parentId ?? parent.id;
  }
  if (!(await mayComment(viewer.id))) {
    return { ok: false, error: "You’re commenting very fast. Wait a few minutes, then try again." };
  }
  await db
    .insert(postComments)
    .values({ id: newId(), postId: post.id, userId: viewer.id, parentId, body: words });
  refresh();
  return { ok: true };
}

/** People can delete their own comments, and any comment on their own post. */
export async function removePostComment(id: string): Promise<CommentResult> {
  const viewer = await getViewer();
  if (!viewer) return { ok: false, error: "Log in to delete comments." };
  const [row] = await db
    .select({ author: postComments.userId, postAuthor: posts.userId })
    .from(postComments)
    .innerJoin(posts, eq(posts.id, postComments.postId))
    .where(eq(postComments.id, String(id)));
  if (!row) return { ok: true }; // Already gone.
  if (row.author !== viewer.id && row.postAuthor !== viewer.id) {
    return {
      ok: false,
      error: "You can only delete your own comments, or comments on your posts.",
    };
  }
  await db.delete(postComments).where(eq(postComments.id, String(id)));
  refresh();
  return { ok: true };
}
