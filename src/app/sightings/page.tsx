import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { FilterLink } from "@/components/filter-link";
import { PageTitle } from "@/components/page-title";
import { GridSkeleton, SightingGrid } from "@/components/sighting-grid";
import { GROUPS, parseGroup, plural } from "@/lib/records";
import { PAGE_SIZE, listSightings } from "@/server/queries";

export const metadata: Metadata = {
  title: "Sightings",
  description: "Recent wildlife sightings from across India.",
};

export default function SightingsPage({ searchParams }: PageProps<"/sightings">) {
  return (
    <div className="shell pb-20">
      <PageTitle title="Sightings">
        <p>What people have come across, newest first.</p>
      </PageTitle>
      <Suspense fallback={<GridSkeleton />}>
        <Feed searchParams={searchParams} />
      </Suspense>
    </div>
  );
}

/** Zetheon's own sightings come first; the open records are one choice away. */
const SHOW = [
  ["community", "Shared on Zetheon"],
  ["unnamed", "Needs a name"],
  ["open", "Open records"],
  ["all", "Everything"],
] as const;

async function Feed({ searchParams }: Pick<PageProps<"/sightings">, "searchParams">) {
  const params = await searchParams;
  const show = SHOW.find(([id]) => id === params.show)?.[0] ?? "community";
  const group = parseGroup(params.group);
  const page = Math.min(1000, Math.max(1, Math.floor(Number(params.page)) || 1));
  const { rows, total } = await listSightings({ show, group, page });
  const pages = Math.max(1, Math.ceil(total / PAGE_SIZE));

  const link = (change: { show?: string; group?: string | null; page?: number }) => {
    const next = { show, group, ...change };
    const query = new URLSearchParams();
    if (next.show !== "community") query.set("show", next.show);
    if (next.group) query.set("group", next.group);
    if (change.page && change.page > 1) query.set("page", String(change.page));
    return query.size > 0 ? `/sightings?${query}` : "/sightings";
  };

  return (
    <>
      <div className="mb-8 space-y-3 border-b border-line pb-6">
        <div className="flex flex-wrap gap-1.5">
          {SHOW.map(([id, label]) => (
            <FilterLink key={id} href={link({ show: id })} active={show === id}>
              {label}
            </FilterLink>
          ))}
        </div>
        <div className="flex flex-wrap gap-1.5">
          <FilterLink href={link({ group: null })} active={!group}>
            All groups
          </FilterLink>
          {GROUPS.map(({ id, label }) => (
            <FilterLink key={id} href={link({ group: id })} active={group === id}>
              {label}
            </FilterLink>
          ))}
        </div>
      </div>

      {rows.length > 0 ? (
        <SightingGrid rows={rows} eager />
      ) : (
        <div className="max-w-lg py-8">
          <p className="text-xl font-semibold">
            {show === "community"
              ? "Nothing shared here yet"
              : show === "unnamed"
                ? "Nothing is waiting for a name"
                : "No sightings match"}
          </p>
          <p className="mt-1 mb-5 text-soft">
            {show === "community"
              ? "Seen a bird, a beetle or a flower lately? Take a photo and find out what it is."
              : show === "unnamed"
                ? "New sightings show up here until people agree on what they are."
                : "Try another group, or go back to everything."}
          </p>
          <Link href="/identify" className="button-primary">
            Identify a photo
          </Link>
        </div>
      )}

      {pages > 1 && (
        <nav aria-label="Pages" className="mt-12 flex flex-wrap items-center gap-4">
          {page > 1 && (
            <Link href={link({ page: page - 1 })} className="button-quiet">
              Newer
            </Link>
          )}
          <span className="text-soft tabular-nums">
            Page {page} of {pages}, {plural(total, "sighting")}
          </span>
          {page < pages && (
            <Link href={link({ page: page + 1 })} className="button-quiet">
              Older
            </Link>
          )}
        </nav>
      )}
    </>
  );
}
