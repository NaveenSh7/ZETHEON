import Link from "next/link";
import { connection } from "next/server";
import { fullTime, mentionsIn, timeAgo } from "@/lib/comments";
import { postComment, removeComment } from "@/server/actions";
import type { Viewer } from "@/server/auth";
import { existingUsernames, getComments } from "@/server/queries";
import {
  CommentSection,
  type CommentAuthor,
  type CommentGate,
  type CommentView,
  type ThreadView,
} from "./comment-section";

/** Loads a sighting's comments and puts them into threads, newest thread first. */
export async function SightingComments({
  sightingId,
  ownerId,
  viewer,
  closed = false,
}: {
  sightingId: string;
  /** Who shared the sighting. Null for open records. */
  ownerId: string | null;
  viewer: Viewer | null;
  /** No new comments or replies, while the team has the sighting hidden. */
  closed?: boolean;
}) {
  await connection();
  const rows = await getComments(sightingId);
  const { threads, known } = await toThreads(rows, ownerId, viewer);
  const loginHref = `/login?next=${encodeURIComponent(`/sightings/${sightingId}`)}`;
  return (
    <CommentSection
      ownerId={ownerId}
      ownerLabel="Shared this"
      threads={threads}
      viewer={commenter(viewer)}
      known={known}
      gate={
        closed
          ? { note: <p>Comments are closed while this sighting is hidden.</p> }
          : loginGate(viewer, loginHref)
      }
      send={postComment.bind(null, sightingId)}
      erase={removeComment}
    />
  );
}

export function commenter(viewer: Viewer | null): CommentAuthor | null {
  return (
    viewer && {
      id: viewer.id,
      username: viewer.username,
      displayName: viewer.displayName,
      avatarUrl: viewer.avatarUrl,
    }
  );
}

export function loginGate(viewer: Viewer | null, loginHref: string): CommentGate | null {
  if (viewer) return null;
  return {
    note: (
      <p className="text-ink">
        <Link className="text-link" href={loginHref}>
          Log in
        </Link>{" "}
        to comment.
      </p>
    ),
    href: loginHref,
  };
}

type CommentRow = {
  id: string;
  parentId: string | null;
  body: string;
  createdAt: Date;
  userId: string;
  username: string;
  displayName: string;
  avatarUrl: string | null;
};

/**
 * Puts comments into threads, newest thread first, with replies oldest first. People can
 * delete their own comments, and the owner of the sighting or post can delete any.
 */
export async function toThreads(rows: CommentRow[], ownerId: string | null, viewer: Viewer | null) {
  const now = Date.now();
  const known = await existingUsernames(rows.flatMap((row) => mentionsIn(row.body)));
  const view = (row: CommentRow): CommentView => ({
    id: row.id,
    body: row.body,
    author: {
      id: row.userId,
      username: row.username,
      displayName: row.displayName,
      avatarUrl: row.avatarUrl,
    },
    at: row.createdAt.toISOString(),
    ago: timeAgo(row.createdAt, now),
    fullTime: fullTime(row.createdAt),
    byOwner: row.userId === ownerId,
    canDelete: viewer !== null && (row.userId === viewer.id || ownerId === viewer.id),
  });
  const threads = new Map<string, ThreadView>();
  for (const row of rows) if (!row.parentId) threads.set(row.id, { ...view(row), replies: [] });
  for (const row of rows) if (row.parentId) threads.get(row.parentId)?.replies.push(view(row));
  return { threads: [...threads.values()].reverse(), known };
}
