import type { Metadata } from "next";
import Form from "next/form";
import Image from "next/image";
import Link from "next/link";
import { Suspense } from "react";
import { FilterLink } from "@/components/filter-link";
import { SearchIcon } from "@/components/icons";
import { PageTitle } from "@/components/page-title";
import { SpeciesName } from "@/components/species-name";
import { photoVariant } from "@/lib/photo-url";
import { GROUPS, THREATENED, iucnLabel, parseGroup, plural, type IucnCode } from "@/lib/records";
import { countSpecies, listSpecies } from "@/server/queries";

export const metadata: Metadata = {
  title: "Species",
  description: "Learn about the animals and plants recorded across India.",
};

export default function SpeciesPage({ searchParams }: PageProps<"/species">) {
  return (
    <div className="shell pb-20">
      <PageTitle title="Species">
        <p>
          The animals and plants people record most often in India, and some of its rarest. Search
          to look through everything else.
        </p>
      </PageTitle>
      <Suspense fallback={<div className="h-[60dvh]" />}>
        <Catalogue searchParams={searchParams} />
      </Suspense>
    </div>
  );
}

async function Catalogue({ searchParams }: Pick<PageProps<"/species">, "searchParams">) {
  const params = await searchParams;
  const q = typeof params.q === "string" ? params.q.slice(0, 80) : "";
  const group = parseGroup(params.group);
  const threatened = params.threatened === "1";
  const [{ rows, total }, everything] = await Promise.all([
    listSpecies({ q, group, threatened }),
    countSpecies(),
  ]);

  const link = (change: { group?: string | null; threatened?: boolean }) => {
    const next = { group, threatened, ...change };
    const query = new URLSearchParams();
    if (q) query.set("q", q);
    if (next.group) query.set("group", next.group);
    if (next.threatened) query.set("threatened", "1");
    return query.size > 0 ? `/species?${query}` : "/species";
  };

  return (
    <>
      <div className="flex flex-col gap-4 border-b border-line pb-6 lg:flex-row lg:items-center">
        <Form action="/species" className="flex gap-2 lg:w-96" role="search">
          <label htmlFor="species-search" className="sr-only">
            Search species
          </label>
          <input
            key={q}
            id="species-search"
            name="q"
            type="search"
            defaultValue={q}
            placeholder={`Search ${everything.toLocaleString("en-IN")} species`}
            className="field"
          />
          {group && <input type="hidden" name="group" value={group} />}
          {threatened && <input type="hidden" name="threatened" value="1" />}
          <button className="button-quiet px-3" aria-label="Search">
            <SearchIcon className="size-5" />
          </button>
        </Form>
        <div className="flex flex-wrap gap-1.5">
          <FilterLink href={link({ group: null })} active={!group}>
            All groups
          </FilterLink>
          {GROUPS.map(({ id, label }) => (
            <FilterLink key={id} href={link({ group: id })} active={group === id}>
              {label}
            </FilterLink>
          ))}
          <FilterLink href={link({ threatened: !threatened })} active={threatened}>
            Threatened only
          </FilterLink>
        </div>
      </div>

      <p className="py-4 text-soft" role="status">
        {rows.length === 0
          ? "No species match. Try a shorter name, or clear a filter."
          : rows.length < total
            ? `The ${rows.length} most recorded of ${plural(total, "species", "species")}. Search by name to find the rest.`
            : plural(total, "species", "species")}
      </p>

      <ul className="grid gap-x-8 sm:grid-cols-2 xl:grid-cols-3">
        {rows.map((row) => (
          <li key={row.slug} className="border-t border-line">
            <Link href={`/species/${row.slug}`} className="group flex gap-4 py-3">
              {row.photoUrl ? (
                <Image
                  src={photoVariant(row.photoUrl, "small")}
                  alt=""
                  width={112}
                  height={88}
                  unoptimized
                  className="h-22 w-28 shrink-0 rounded-photo bg-mist object-cover"
                />
              ) : (
                <span className="h-22 w-28 shrink-0 rounded-photo bg-mist" />
              )}
              <span className="min-w-0 self-center">
                <span className="block leading-snug font-semibold group-hover:underline group-hover:underline-offset-[3px]">
                  <SpeciesName common={row.commonName} scientific={row.scientificName} />
                </span>
                {row.commonName !== row.scientificName && (
                  <span className="binomial block leading-snug text-soft">
                    {row.scientificName}
                  </span>
                )}
                {THREATENED.includes(row.iucn as IucnCode) && (
                  <span className="type-narrow mt-0.5 block text-[0.95rem] font-medium text-alert">
                    {iucnLabel(row.iucn)}
                  </span>
                )}
              </span>
            </Link>
          </li>
        ))}
      </ul>
    </>
  );
}
