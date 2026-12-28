import type { Metadata } from "next";
import Image from "next/image";
import Link from "next/link";
import { notFound } from "next/navigation";
import { connection } from "next/server";
import { Fragment, Suspense, cache } from "react";
import { PointsMap } from "@/components/map/points-map";
import { MonthChart } from "@/components/month-chart";
import { FilterLink } from "@/components/filter-link";
import { PhotoCredit } from "@/components/photo-credit";
import { SightingGrid } from "@/components/sighting-grid";
import { SpeciesName } from "@/components/species-name";
import { IUCN, groupLabel, iucnLabel, plural } from "@/lib/records";
import { getSpecies, getSpeciesRecords } from "@/server/queries";

const loadSpecies = cache(getSpecies);

export async function generateMetadata({
  params,
}: PageProps<"/species/[slug]">): Promise<Metadata> {
  const species = await loadSpecies((await params).slug);
  if (!species) return { title: "Species not found" };
  return { title: species.commonName, description: species.summary?.slice(0, 160) };
}

export default function SpeciesDetailPage({ params, searchParams }: PageProps<"/species/[slug]">) {
  return (
    <Suspense fallback={<div className="h-[70dvh] bg-mist" />}>
      <SpeciesDetail params={params} searchParams={searchParams} />
    </Suspense>
  );
}

const SCALE = ["LC", "NT", "VU", "EN", "CR"] as const;

function ConservationStatus({ code, sensitive }: { code: string | null; sensitive: boolean }) {
  const position = SCALE.indexOf(code as (typeof SCALE)[number]);
  const fill = position >= 2 ? "bg-alert" : "bg-primary";
  return (
    <div>
      <h2 className="text-soft">Conservation status</h2>
      <p className="mt-0.5 text-xl font-semibold">{iucnLabel(code)}</p>
      {position >= 0 && (
        <div className="mt-2 max-w-xs" aria-hidden="true">
          <div className="grid grid-cols-5 gap-0.5">
            {SCALE.map((step, index) => (
              <span
                key={step}
                title={IUCN[step]}
                className={`h-2 ${index <= position ? fill : "bg-line"}`}
              />
            ))}
          </div>
          <div className="type-narrow mt-1 flex justify-between text-[0.9rem] text-soft">
            <span>Least concern</span>
            <span>Critical</span>
          </div>
        </div>
      )}
      <p className="type-narrow mt-2 text-[0.95rem] text-soft">
        {code
          ? "Global IUCN Red List category, as listed by iNaturalist."
          : "We have no IUCN Red List category for this species."}
        {sensitive && " Locations are shown approximately to protect it."}
      </p>
    </div>
  );
}

/** Wikipedia extracts arrive as plain text, so put the scientific name back in italics. */
function Prose({ text, binomial }: { text: string; binomial: string }) {
  return text.split(binomial).map((part, index) => (
    <Fragment key={index}>
      {index > 0 && <span className="binomial">{binomial}</span>}
      {part}
    </Fragment>
  ));
}

function describeStates(states: string[], open: boolean) {
  if (states.length === 0) {
    return open
      ? "There are no open records of this species yet."
      : "Nobody has shared a sighting of this species on Zetheon yet.";
  }
  const named = states.slice(0, 6);
  const rest = states.length - named.length;
  const list =
    rest > 0
      ? `${named.join(", ")} and ${rest} more`
      : named.length > 1
        ? `${named.slice(0, -1).join(", ")} and ${named.at(-1)}`
        : named[0];
  return `The records shown here come from ${list}.`;
}

async function SpeciesDetail({
  params,
  searchParams,
}: Pick<PageProps<"/species/[slug]">, "params" | "searchParams">) {
  const { slug } = await params;
  // Zetheon's own sightings unless someone asks for the open records.
  const open = (await searchParams).records === "open";
  await connection();
  const species = await loadSpecies(slug);
  if (!species) notFound();
  const records = await getSpeciesRecords(species.id);
  const rows = records.rows.filter((row) => (row.source === "community") !== open);
  const states = [...new Set(rows.map((row) => row.state))].sort();
  const counts = {
    zetheon: records.rows.filter((row) => row.source === "community").length,
    open: records.rows.filter((row) => row.source !== "community").length,
  };
  const monthlyTotal = species.monthlyRecords.reduce((sum, value) => sum + value, 0);

  const passages = [
    ["Appearance", species.appearance],
    ["Where it lives", species.habitat],
    ["Behaviour", species.behaviour],
  ].filter((passage): passage is [string, string] => passage[1] !== null);

  return (
    <article>
      <header className="bg-mist">
        <div className="shell grid gap-x-12 gap-y-8 py-8 lg:grid-cols-[minmax(0,1.25fr)_minmax(0,1fr)] lg:py-12">
          <div>
            {species.photoUrl ? (
              <>
                <Image
                  src={species.photoUrl}
                  alt={`Photo of ${species.commonName}`}
                  width={species.photoWidth!}
                  height={species.photoHeight!}
                  sizes="(min-width: 64rem) 46rem, 100vw"
                  preload
                  className="max-h-[34rem] w-full rounded-photo object-cover"
                />
                <PhotoCredit
                  credit={species.photoCredit!}
                  license={species.photoLicense}
                  sourceUrl={species.photoSourceUrl}
                />
              </>
            ) : (
              <div className="grid min-h-60 place-items-center rounded-photo bg-tint p-6 text-center">
                <p className="max-w-sm">
                  Nobody has shared a photo of this species that we’re free to show.
                </p>
              </div>
            )}
          </div>
          <div className="flex flex-col gap-7">
            <div>
              <h1 className="type-wide text-4xl sm:text-5xl">
                <SpeciesName common={species.commonName} scientific={species.scientificName} />
              </h1>
              {species.commonName !== species.scientificName && (
                <p className="binomial mt-2 text-2xl text-soft">{species.scientificName}</p>
              )}
              <p className="mt-3 text-soft">
                <Link className="text-link" href={`/species?group=${species.group}`}>
                  {groupLabel(species.group)}
                </Link>
                {species.familyName && (
                  <>
                    , family{" "}
                    <Link className="text-link" href={`/species?q=${species.familyName}`}>
                      {species.familyName}
                    </Link>
                  </>
                )}
              </p>
            </div>
            {species.summary && (
              <p className="text-lg">
                <Prose text={species.summary} binomial={species.scientificName} />
              </p>
            )}
            <ConservationStatus code={species.iucn} sensitive={species.sensitive} />
          </div>
        </div>
      </header>

      <div className="shell space-y-16 py-14">
        {(passages.length > 0 || species.wikipediaUrl) && (
          <section aria-label="About this species">
            <div className="grid gap-x-12 gap-y-8 lg:grid-cols-3">
              {passages.map(([heading, text]) => (
                <div key={heading}>
                  <h2 className="text-xl font-semibold">{heading}</h2>
                  <p className="mt-2">
                    <Prose text={text} binomial={species.scientificName} />
                  </p>
                </div>
              ))}
            </div>
            {species.wikipediaUrl && (
              <p className="mt-8 text-[0.95rem] text-soft">
                Descriptions are shortened extracts from{" "}
                <a className="text-link" href={species.wikipediaUrl}>
                  the Wikipedia article
                </a>
                , available under{" "}
                <a className="text-link" href="https://creativecommons.org/licenses/by-sa/4.0/">
                  CC BY-SA 4.0
                </a>
                .
              </p>
            )}
          </section>
        )}

        <section className="grid gap-x-12 gap-y-12 lg:grid-cols-2">
          {species.monthlyRecords.length > 0 ? (
            <div>
              <h2 className="type-wide text-2xl sm:text-3xl">When it’s recorded</h2>
              <p className="mt-2 mb-4 text-soft">
                {plural(monthlyTotal, "record")} in India on iNaturalist, by month. A busy month can
                also mean more people were out looking.
              </p>
              {monthlyTotal > 0 && (
                <MonthChart
                  values={species.monthlyRecords}
                  label={`iNaturalist records of ${species.commonName} in India by month`}
                />
              )}
            </div>
          ) : (
            <div>
              <h2 className="type-wide text-2xl sm:text-3xl">How often it’s recorded</h2>
              <p className="mt-2 text-soft">
                iNaturalist has {plural(species.records, "record")} from India. That depends on how
                many people look for it, as well as on how common it is.
              </p>
              <p className="mt-4">
                This is a short page. Zetheon has full ones for the species people record most.
              </p>
            </div>
          )}
          <div>
            <h2 className="type-wide text-2xl sm:text-3xl">Where it’s recorded</h2>
            <div className="mt-3 flex flex-wrap gap-1.5">
              <FilterLink href={`/species/${species.slug}`} active={!open}>
                Shared on Zetheon ({counts.zetheon})
              </FilterLink>
              <FilterLink href={`/species/${species.slug}?records=open`} active={open}>
                Open records ({counts.open})
              </FilterLink>
            </div>
            <p className="mt-3 mb-4 text-soft">{describeStates(states, open)}</p>
            {rows.length === 0 && !open && (
              <Link href="/identify" className="button-primary">
                Identify a photo
              </Link>
            )}
            {rows.length > 0 && (
              <>
                <PointsMap
                  className="h-88"
                  label={`Map of ${species.commonName} sightings`}
                  points={rows.map((row) => ({
                    id: row.id,
                    lat: row.lat,
                    lng: row.lng,
                    approximate: row.approximate,
                    community: row.source === "community",
                  }))}
                />
                <p className="mt-3">
                  {/* The same records as the map above. */}
                  <Link
                    className="text-link"
                    href={`/map?species=${species.slug}${open ? "&source=open" : ""}`}
                  >
                    Open on the full map
                  </Link>
                </p>
              </>
            )}
          </div>
        </section>

        {rows.length > 0 && (
          <section>
            <h2 className="type-wide mb-6 text-2xl sm:text-3xl">
              {open ? "Open records" : "Shared on Zetheon"}
            </h2>
            <SightingGrid rows={rows.slice(0, 12)} />
          </section>
        )}
      </div>
    </article>
  );
}
