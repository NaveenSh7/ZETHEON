import Image from "next/image";
import Link from "next/link";
import { Avatar, initials } from "@/components/avatar";
import { CommentIcon, LockIcon, PeopleIcon } from "@/components/icons";
import { formatDate, plural } from "@/lib/records";
import type { CommunityCard, PostView } from "@/server/communities";
import { HiddenPostTag } from "./post-controls";

const MARKS = { md: "size-12 text-base", lg: "size-16 text-xl sm:size-20 sm:text-2xl" } as const;

/** A community's square of initials, like a badge. */
export function CommunityMark({ name, size = "md" }: { name: string; size?: keyof typeof MARKS }) {
  return (
    <span
      aria-hidden="true"
      className={`${MARKS[size]} type-wide grid shrink-0 place-items-center rounded-control bg-primary leading-none text-white`}
    >
      {initials(name)}
    </span>
  );
}

export function PrivateTag() {
  return (
    <span className="inline-flex items-center gap-1 text-[0.9rem] font-medium text-soft">
      <LockIcon className="size-4" />
      Private
    </span>
  );
}

/** Communities as a plain list: name and what it's about first, numbers after. */
export function CommunityList({ items }: { items: CommunityCard[] }) {
  return (
    <ul className="divide-y divide-line border-y border-line">
      {items.map((community) => (
        <li key={community.id}>
          <Link
            href={`/communities/${community.slug}`}
            className="group flex gap-4 py-4 sm:items-center sm:gap-5"
          >
            <CommunityMark name={community.name} />
            <div className="min-w-0 flex-1">
              <p className="flex flex-wrap items-center gap-x-3 gap-y-1">
                <span className="text-lg leading-snug font-semibold break-words group-hover:underline group-hover:underline-offset-[3px]">
                  {community.name}
                </span>
                {community.private && <PrivateTag />}
                {community.joined && (
                  <span className="rounded-full bg-mist px-2 py-0.5 text-[0.8rem] leading-tight font-medium text-soft">
                    Joined
                  </span>
                )}
              </p>
              {community.about && (
                <p className="mt-0.5 line-clamp-2 break-words text-soft">{community.about}</p>
              )}
              <p className="mt-1.5 flex flex-wrap gap-x-4 gap-y-1 text-[0.9rem] text-soft sm:hidden">
                <Counts members={community.members} posts={community.posts} />
              </p>
            </div>
            <p className="hidden shrink-0 flex-col items-end gap-1 text-[0.9rem] text-soft sm:flex">
              <Counts members={community.members} posts={community.posts} />
            </p>
          </Link>
        </li>
      ))}
    </ul>
  );
}

function Counts({ members, posts }: { members: number; posts: number }) {
  return (
    <>
      <span className="inline-flex items-center gap-1.5">
        <PeopleIcon className="size-4" />
        {plural(members, "member")}
      </span>
      <span>{plural(posts, "post")}</span>
    </>
  );
}

export type TimedPost = PostView & { ago: { short: string; long: string }; fullTime: string };

/** The person, when, and the title: enough to decide whether to open it. */
export function PostByline({ post }: { post: TimedPost }) {
  return (
    <p className="flex flex-wrap items-center gap-x-2 gap-y-1 text-[0.95rem] text-soft">
      <Link
        href={`/people/${post.author.username}`}
        className="inline-flex items-center gap-2 font-medium text-ink hover:underline"
      >
        <Avatar name={post.author.displayName} url={post.author.avatarUrl} size="sm" />
        {post.author.displayName}
      </Link>
      <time dateTime={post.createdAt.toISOString()} title={post.fullTime}>
        <span aria-hidden="true">{post.ago.short}</span>
        <span className="sr-only">{post.ago.long}</span>
      </time>
      {post.hiddenAt && <HiddenPostTag />}
    </p>
  );
}

export function PostList({ posts }: { posts: TimedPost[] }) {
  return (
    <ul className="divide-y divide-line border-y border-line">
      {posts.map((post) => {
        const href = `/communities/${post.communitySlug}/posts/${post.id}`;
        return (
          <li key={post.id} className="py-5">
            <article className="flex gap-4">
              <div className="min-w-0 flex-1">
                <PostByline post={post} />
                <h3 className="mt-2 text-xl leading-snug font-semibold break-words">
                  <Link href={href} className="hover:underline hover:underline-offset-[3px]">
                    {post.title}
                  </Link>
                </h3>
                {post.body && (
                  <p className="mt-1 line-clamp-3 break-words whitespace-pre-line text-soft">
                    {post.body}
                  </p>
                )}
                <p className="mt-3">
                  <Link
                    href={`${href}#comments`}
                    className="inline-flex items-center gap-1.5 text-[0.95rem] font-medium text-soft hover:text-ink"
                  >
                    <CommentIcon className="size-4.5" />
                    {plural(post.comments, "comment")}
                  </Link>
                </p>
              </div>
              {post.sighting && (
                <Link
                  href={href}
                  tabIndex={-1}
                  aria-hidden="true"
                  className="relative size-20 shrink-0 overflow-hidden rounded-photo bg-mist sm:size-28"
                >
                  <Image
                    src={post.sighting.photoUrl}
                    alt=""
                    fill
                    sizes="7rem"
                    className="object-cover"
                  />
                </Link>
              )}
            </article>
          </li>
        );
      })}
    </ul>
  );
}

/** The sighting that came with a post, as a card that opens it. */
export function PostSighting({
  sighting,
  name,
}: {
  sighting: NonNullable<PostView["sighting"]>;
  name: string | null;
}) {
  return (
    <Link
      href={`/sightings/${sighting.id}`}
      className="group flex max-w-xl items-center gap-4 rounded-photo border border-line bg-raised p-3 hover:border-edge"
    >
      <span className="relative size-24 shrink-0 overflow-hidden rounded-photo bg-mist sm:size-32">
        <Image src={sighting.photoUrl} alt="" fill sizes="8rem" className="object-cover" />
      </span>
      <span className="min-w-0">
        <span className="block text-[0.9rem] text-soft">Sighting</span>
        <span className="block text-lg leading-snug font-semibold group-hover:underline">
          {name ?? "What is this?"}
        </span>
        <span className="block text-soft">
          {sighting.state}, {formatDate(sighting.observedOn)}
        </span>
      </span>
    </Link>
  );
}
