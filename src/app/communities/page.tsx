import type { Metadata } from "next";
import Form from "next/form";
import Link from "next/link";
import { Suspense } from "react";
import { CommunityList } from "@/components/communities/community-parts";
import { SearchIcon } from "@/components/icons";
import { PageTitle } from "@/components/page-title";
import { getViewer } from "@/server/auth";
import { findCommunities, joinedCommunities } from "@/server/communities";

export const metadata: Metadata = {
  title: "Communities",
  description:
    "Groups of people who watch wildlife in the same places, or look for the same animals.",
};

export default function CommunitiesPage({ searchParams }: PageProps<"/communities">) {
  return (
    <div className="shell pb-20">
      <PageTitle title="Communities">
        <p>Find people who watch the same places or the same wildlife as you, or start a group.</p>
      </PageTitle>
      <Suspense fallback={<div className="h-96" />}>
        <Directory searchParams={searchParams} />
      </Suspense>
    </div>
  );
}

async function Directory({ searchParams }: Pick<PageProps<"/communities">, "searchParams">) {
  const params = await searchParams;
  const q = typeof params.q === "string" ? params.q.trim().slice(0, 80) : "";
  const viewer = await getViewer();
  const [found, mine] = await Promise.all([
    findCommunities({ q, viewerId: viewer?.id ?? null, limit: q ? 50 : 30 }),
    viewer && !q ? joinedCommunities(viewer.id) : [],
  ]);
  const joined = new Set(mine.map((community) => community.id));
  const others = q ? found : found.filter((community) => !joined.has(community.id));
  const start = viewer ? "/communities/new" : "/login?next=/communities/new";

  return (
    <>
      <div className="flex flex-col gap-4 border-b border-line pb-6 sm:flex-row sm:items-center sm:justify-between">
        <Form action="/communities" className="flex gap-2 sm:w-96" role="search">
          <label htmlFor="community-search" className="sr-only">
            Search communities
          </label>
          <input
            key={q}
            id="community-search"
            name="q"
            type="search"
            defaultValue={q}
            placeholder="Search communities"
            className="field"
          />
          <button className="button-quiet px-3" aria-label="Search">
            <SearchIcon className="size-5" />
          </button>
        </Form>
        <Link href={start} className="button-primary self-start sm:self-auto">
          Start a community
        </Link>
      </div>

      {q ? (
        <section aria-labelledby="results" className="mt-8">
          <h2 id="results" className="text-xl font-semibold" role="status">
            {found.length === 0
              ? `No communities match “${q}”`
              : `${found.length === 1 ? "1 community matches" : `${found.length} communities match`} “${q}”`}
          </h2>
          {found.length > 0 ? (
            <div className="mt-4">
              <CommunityList items={found} />
            </div>
          ) : (
            <p className="mt-2 text-soft">
              Try a shorter word, or{" "}
              <Link href={start} className="text-link">
                start one
              </Link>
              . Private communities don’t show up in search.
            </p>
          )}
        </section>
      ) : (
        <>
          {mine.length > 0 && (
            <section aria-labelledby="yours" className="mt-8">
              <h2 id="yours" className="type-wide text-2xl">
                Your communities
              </h2>
              <div className="mt-4">
                <CommunityList items={mine} />
              </div>
            </section>
          )}
          <section aria-labelledby="everyone" className="mt-10">
            <h2 id="everyone" className="type-wide text-2xl">
              {mine.length > 0 ? "More communities" : "All communities"}
            </h2>
            {others.length > 0 ? (
              <div className="mt-4">
                <CommunityList items={others} />
              </div>
            ) : (
              <p className="mt-3 max-w-xl text-soft">
                {mine.length > 0
                  ? "You’ve joined every community so far. "
                  : "No communities yet. "}
                <Link href={start} className="text-link">
                  {mine.length > 0 ? "Start a new one" : "Start the first one"}
                </Link>
                .
              </p>
            )}
          </section>
        </>
      )}
    </>
  );
}
