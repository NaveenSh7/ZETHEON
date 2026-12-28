import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { connection } from "next/server";
import { Suspense, cache } from "react";
import { JoinButton } from "@/components/communities/community-buttons";
import { CommunityMark, PostByline, PostSighting } from "@/components/communities/community-parts";
import { DeletePostButton, HidePostButton } from "@/components/communities/post-controls";
import { CommentSection } from "@/components/comments/comment-section";
import { commenter, loginGate, toThreads } from "@/components/comments/sighting-comments";
import { HiddenIcon } from "@/components/icons";
import { getViewer, type Viewer } from "@/server/auth";
import {
  canSee,
  getCommunity,
  getPost,
  getPostComments,
  withTimes,
  type Community,
} from "@/server/communities";
import { addPostComment, removePostComment } from "@/server/community-actions";

const loadPost = cache(getPost);

/** The post, if this person may see it: hidden ones only for its writer and the creator. */
async function visiblePost(slug: string, id: string, viewer: Viewer | null) {
  const post = await loadPost(id);
  if (!post || post.communitySlug !== slug) return null;
  const community = await getCommunity(slug, viewer?.id ?? null);
  if (!community || !canSee(community)) return null;
  const owner = viewer !== null && viewer.id === community.ownerId;
  const author = viewer !== null && viewer.id === post.author.id;
  if (post.hiddenAt && !owner && !author) return null;
  return { post, community, owner, author };
}

export async function generateMetadata({
  params,
}: PageProps<"/communities/[slug]/posts/[id]">): Promise<Metadata> {
  const { slug, id } = await params;
  const found = await visiblePost(slug, id, await getViewer());
  if (!found) return { title: "Post not found", robots: { index: false } };
  const { post, community } = found;
  return {
    title: `${post.title} in ${community.name}`,
    robots: community.private || post.hiddenAt ? { index: false } : undefined,
  };
}

export default function PostPage({ params }: PageProps<"/communities/[slug]/posts/[id]">) {
  return (
    <Suspense fallback={<div className="shell h-[60dvh]" />}>
      <PostView params={params} />
    </Suspense>
  );
}

async function PostView({ params }: Pick<PageProps<"/communities/[slug]/posts/[id]">, "params">) {
  const { slug, id } = await params;
  await connection();
  const viewer = await getViewer();
  const found = await visiblePost(slug, id, viewer);
  if (!found) notFound();
  const { community, owner, author } = found;
  const [post] = withTimes([found.post]);
  const path = `/communities/${community.slug}`;

  return (
    <div className="shell pb-20">
      <p className="pt-8">
        <Link href={path} className="inline-flex items-center gap-2.5 font-medium hover:underline">
          <CommunityMark name={community.name} />
          {community.name}
        </Link>
      </p>

      {post.hiddenAt && (
        <div
          role="status"
          className="mt-6 flex max-w-3xl gap-3 rounded-control bg-alert-pale p-4 sm:p-5"
        >
          <HiddenIcon className="mt-0.5 size-6 shrink-0 text-alert" />
          <div>
            <p className="text-lg font-semibold">
              {owner ? "You’ve hidden this post" : "The community’s creator has hidden this post"}
            </p>
            <p className="mt-1">
              Only{" "}
              {owner && author
                ? "you"
                : owner
                  ? "you and the person who wrote it"
                  : "you and the creator"}{" "}
              can see it, and it can’t get new comments.
              {owner ? " You can show it again at any time." : ""}
            </p>
          </div>
        </div>
      )}

      <article className="mt-6 max-w-3xl">
        <PostByline post={post} />
        <h1 className="type-wide mt-3 text-3xl break-words sm:text-4xl">{post.title}</h1>
        {post.body && <p className="mt-4 text-lg break-words whitespace-pre-line">{post.body}</p>}
        {post.sighting && (
          <div className="mt-6">
            <PostSighting sighting={post.sighting} name={post.sightingName} />
          </div>
        )}
        {(owner || author) && (
          <div className="mt-6 flex flex-wrap items-start gap-3">
            {owner && <HidePostButton id={post.id} hidden={post.hiddenAt !== null} />}
            {author && <DeletePostButton id={post.id} then={path} />}
          </div>
        )}
      </article>

      <div className="mt-12 border-t border-line pt-10">
        <Suspense fallback={<div className="h-40" />}>
          <PostComments
            postId={post.id}
            authorId={post.author.id}
            community={community}
            hidden={post.hiddenAt !== null}
            viewer={viewer}
            loginHref={`/login?next=${encodeURIComponent(`${path}/posts/${post.id}`)}`}
          />
        </Suspense>
      </div>
    </div>
  );
}

async function PostComments({
  postId,
  authorId,
  community,
  hidden,
  viewer,
  loginHref,
}: {
  postId: string;
  authorId: string;
  community: Community;
  hidden: boolean;
  viewer: Viewer | null;
  loginHref: string;
}) {
  const rows = await getPostComments(postId);
  const { threads, known } = await toThreads(rows, authorId, viewer);
  const gate = hidden
    ? { note: <p>Comments are closed while this post is hidden.</p> }
    : viewer && !community.joined
      ? {
          note: (
            <div className="flex flex-wrap items-center gap-x-4 gap-y-3">
              <p>Join {community.name} to comment.</p>
              <JoinButton slug={community.slug} />
            </div>
          ),
        }
      : loginGate(viewer, loginHref);
  return (
    <CommentSection
      ownerId={authorId}
      ownerLabel="Posted this"
      threads={threads}
      viewer={commenter(viewer)}
      known={known}
      gate={gate}
      send={addPostComment.bind(null, postId)}
      erase={removePostComment}
    />
  );
}
