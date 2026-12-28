import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { connection } from "next/server";
import { Suspense, type ReactNode } from "react";
import {
  InviteLink,
  JoinButton,
  LeaveButton,
  ShareButton,
} from "@/components/communities/community-buttons";
import { CommunityMark, PostList, PrivateTag } from "@/components/communities/community-parts";
import { PostForm } from "@/components/communities/post-form";
import { Avatar } from "@/components/avatar";
import { LockIcon, PeopleIcon, SettingsIcon } from "@/components/icons";
import { ruleList } from "@/lib/communities";
import { plural } from "@/lib/records";
import { getViewer } from "@/server/auth";
import {
  canSee,
  communityPosts,
  getCommunity,
  sightingsToShare,
  withTimes,
  type Community,
} from "@/server/communities";

export async function generateMetadata({
  params,
}: PageProps<"/communities/[slug]">): Promise<Metadata> {
  const viewer = await getViewer();
  const community = await getCommunity((await params).slug, viewer?.id ?? null);
  if (!community) return { title: "Community not found" };
  if (community.private) {
    return {
      title: canSee(community) ? community.name : "Private community",
      robots: { index: false },
    };
  }
  return { title: community.name, description: community.about ?? undefined };
}

export default function CommunityPage({ params, searchParams }: PageProps<"/communities/[slug]">) {
  return (
    <Suspense fallback={<div className="shell h-[60dvh]" />}>
      <CommunityView params={params} searchParams={searchParams} />
    </Suspense>
  );
}

async function CommunityView({
  params,
  searchParams,
}: Pick<PageProps<"/communities/[slug]">, "params" | "searchParams">) {
  const [{ slug }, query] = await Promise.all([params, searchParams]);
  await connection();
  const viewer = await getViewer();
  const community = await getCommunity(slug, viewer?.id ?? null);
  if (!community) notFound();
  const invite = typeof query.invite === "string" ? query.invite : "";

  if (!canSee(community)) {
    return invite === community.inviteCode ? (
      <Invited community={community} invite={invite} />
    ) : (
      <Private />
    );
  }

  const owner = viewer !== null && viewer.id === community.ownerId;
  const page = Math.min(500, Math.max(1, Math.floor(Number(query.page)) || 1));
  const [feed, shareable] = await Promise.all([
    communityPosts(community, viewer?.id ?? null, page),
    viewer && community.joined ? sightingsToShare(viewer.id) : [],
  ]);
  const posts = withTimes(feed.rows);
  const rules = ruleList(community.rules);
  const path = `/communities/${community.slug}`;
  const invitePath = `${path}?invite=${community.inviteCode}`;

  return (
    <div className="shell pb-20">
      <Header community={community}>
        {community.joined ? (
          owner ? (
            <Link href={`${path}/settings`} className="button-quiet">
              <SettingsIcon className="size-5" />
              Settings
            </Link>
          ) : (
            <LeaveButton slug={community.slug} isPrivate={community.private} />
          )
        ) : (
          <JoinButton slug={community.slug} />
        )}
        {(!community.private || owner) && (
          <ShareButton path={community.private ? invitePath : path} title={community.name} />
        )}
      </Header>

      <div className="grid gap-x-14 gap-y-10 pt-8 lg:grid-cols-[minmax(0,1fr)_20rem]">
        <section aria-labelledby="posts" className="min-w-0">
          <h2 id="posts" className="sr-only">
            Posts
          </h2>
          <div className="mb-6">
            {community.joined ? (
              <PostForm communityId={community.id} sightings={shareable} />
            ) : (
              <p className="rounded-control bg-mist px-4 py-3">
                {viewer ? (
                  "Join to post and comment."
                ) : (
                  <>
                    <Link href={`/login?next=${encodeURIComponent(path)}`} className="text-link">
                      Log in
                    </Link>{" "}
                    to join, post and comment.
                  </>
                )}
              </p>
            )}
          </div>

          {posts.length > 0 ? (
            <PostList posts={posts} />
          ) : (
            <p className="border-y border-line py-8 text-soft">
              {page > 1
                ? "No older posts."
                : community.joined
                  ? "No posts yet. Be the first to post."
                  : "No posts yet."}
            </p>
          )}
          {(page > 1 || feed.more) && (
            <nav aria-label="More posts" className="mt-6 flex gap-3">
              {page > 1 && (
                <Link
                  href={page === 2 ? path : `${path}?page=${page - 1}`}
                  className="button-quiet"
                >
                  Newer posts
                </Link>
              )}
              {feed.more && (
                <Link href={`${path}?page=${page + 1}`} className="button-quiet">
                  Older posts
                </Link>
              )}
            </nav>
          )}
        </section>

        <aside className="space-y-8 lg:border-l lg:border-line lg:pl-8">
          {owner && community.private && (
            <section aria-labelledby="invite">
              <h2 id="invite" className="font-semibold">
                Invite people
              </h2>
              <p className="mt-1 mb-3 text-[0.95rem] text-soft">
                Only people with this link can join.
              </p>
              <InviteLink key={invitePath} id={community.id} path={invitePath} />
            </section>
          )}
          {rules.length > 0 && (
            <section aria-labelledby="rules">
              <h2 id="rules" className="font-semibold">
                Rules
              </h2>
              <ol className="mt-3 space-y-2.5">
                {rules.map((rule, index) => (
                  <li key={index} className="flex gap-3">
                    <span className="w-5 shrink-0 text-right font-semibold text-soft tabular-nums">
                      {index + 1}.
                    </span>
                    <span className="min-w-0 break-words">{rule}</span>
                  </li>
                ))}
              </ol>
            </section>
          )}
          <section aria-labelledby="started">
            <h2 id="started" className="font-semibold">
              Started by
            </h2>
            {community.owner?.username ? (
              <Link
                href={`/people/${community.owner.username}`}
                className="mt-2 inline-flex items-center gap-2.5 hover:underline"
              >
                <Avatar
                  name={community.owner.displayName ?? ""}
                  url={community.owner.avatarUrl}
                  size="md"
                />
                {community.owner.displayName}
              </Link>
            ) : (
              <p className="mt-2 text-soft">Someone who has since left Zetheon</p>
            )}
            <p className="mt-2 text-[0.95rem] text-soft">
              {community.createdAt.toLocaleDateString("en-IN", {
                day: "numeric",
                month: "long",
                year: "numeric",
                timeZone: "Asia/Kolkata",
              })}
            </p>
          </section>
        </aside>
      </div>
    </div>
  );
}

function Header({
  community,
  children,
}: {
  community: Pick<Community, "name" | "about" | "private" | "members">;
  children?: ReactNode;
}) {
  return (
    <header className="flex flex-col gap-5 border-b border-line pt-10 pb-7 sm:flex-row sm:items-start sm:pt-14">
      <CommunityMark name={community.name} size="lg" />
      <div className="min-w-0 flex-1">
        <h1 className="type-wide text-3xl break-words sm:text-4xl">{community.name}</h1>
        {community.about && (
          <p className="mt-2 max-w-2xl text-lg break-words text-soft">{community.about}</p>
        )}
        <p className="mt-3 flex flex-wrap items-center gap-x-4 gap-y-1 text-[0.95rem] text-soft">
          <span className="inline-flex items-center gap-1.5">
            <PeopleIcon className="size-4" />
            {plural(community.members, "member")}
          </span>
          {community.private ? <PrivateTag /> : <span>Public</span>}
        </p>
        {children && <div className="mt-5 flex flex-wrap items-start gap-3">{children}</div>}
      </div>
    </header>
  );
}

/** Someone followed the invite link: show what they're joining, but no posts yet. */
function Invited({ community, invite }: { community: Community; invite: string }) {
  return (
    <div className="shell pb-20">
      <Header community={community} />
      <div className="max-w-xl py-8">
        <p className="text-lg font-semibold">You’ve been invited to join</p>
        <p className="mt-1 text-soft">
          It’s a private community. Join to see its posts and take part.
        </p>
        <div className="mt-5">
          <JoinButton slug={community.slug} invite={invite} />
        </div>
      </div>
    </div>
  );
}

function Private() {
  return (
    <div className="shell max-w-xl py-16 sm:py-24">
      <LockIcon className="size-8 text-soft" />
      <h1 className="type-wide mt-4 text-3xl sm:text-4xl">This community is private</h1>
      <p className="mt-3 text-lg text-soft">
        To join, ask the person who started it for an invite link.
      </p>
      <p className="mt-6">
        <Link href="/communities" className="text-link">
          See other communities
        </Link>
      </p>
    </div>
  );
}
