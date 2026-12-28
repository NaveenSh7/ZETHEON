import { readFileSync } from "node:fs";
import path from "node:path";
import Link from "next/link";
import { connection } from "next/server";
import { Suspense } from "react";
import { LivingMap } from "@/components/home/living-map";
import { TopContributors, TopContributorsSkeleton } from "@/components/home/top-contributors";
import { CameraIcon } from "@/components/icons";
import { GridSkeleton, SightingGrid } from "@/components/sighting-grid";
import { FRAME_HEIGHT, FRAME_WIDTH, project } from "@/lib/projection";
import {
  latestCommunitySightings,
  listSightings,
  seasonalSpecies,
  zetheonByMonth,
} from "@/server/queries";

const rings = JSON.parse(
  readFileSync(path.join(process.cwd(), "public", "geo", "india-outline.json"), "utf8"),
) as [number, number][][];

const outline = rings
  .map(
    (ring) =>
      `M${ring
        .map(([lng, lat]) =>
          project(lng, lat)
            .map((n) => n.toFixed(1))
            .join(" "),
        )
        .join("L")}Z`,
  )
  .join("");

function Intro() {
  return (
    <>
      <h1 className="type-wide text-[2.6rem] sm:text-6xl xl:text-7xl">
        Discover the living world around you
      </h1>
      <p className="mt-5 max-w-[34rem] text-lg text-white/85 sm:text-xl">
        Every dot here is an animal or plant someone stopped to look at. See what has been found
        near you, or show us a photo and find out what it is.
      </p>
      <div className="mt-7 flex flex-wrap gap-3">
        <Link href="/identify" className="button-primary">
          <CameraIcon className="size-5" />
          Identify a photo
        </Link>
        <Link
          href="/map"
          className="inline-flex items-center rounded-control border border-white/45 px-5 py-3 leading-none font-semibold text-white hover:bg-white/10"
        >
          Explore the map
        </Link>
      </div>
    </>
  );
}

export default function HomePage() {
  return (
    <>
      <Suspense fallback={<HeroFallback />}>
        <Hero />
      </Suspense>
      <div className="shell space-y-20 py-16">
        <Suspense fallback={<GridSkeleton count={4} />}>
          <Recent />
        </Suspense>
        <Suspense fallback={<TopContributorsSkeleton />}>
          <TopContributors />
        </Suspense>
        <section className="grid gap-x-12 gap-y-5 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.4fr)]">
          <h2 className="type-wide text-[1.7rem] sm:text-4xl">Every record says how sure it is</h2>
          <div className="max-w-2xl space-y-4 text-lg">
            <p>
              A name on a photo is a suggestion until people agree with it. Zetheon shows which
              names came from the AI, which the community has agreed on, and which come from other
              open collections.
            </p>
            <p>
              Threatened species are only ever shown at an approximate location, because an exact
              one can lead poachers to them.
            </p>
            <p>
              <Link href="/about/records" className="text-link">
                How records work
              </Link>
            </p>
          </div>
        </section>
      </div>
    </>
  );
}

async function Hero() {
  await connection();
  const [seasonal, zetheon] = await Promise.all([seasonalSpecies(), zetheonByMonth()]);
  const currentMonth = Number(
    new Intl.DateTimeFormat("en", { timeZone: "Asia/Kolkata", month: "numeric" }).format(
      new Date(),
    ),
  );
  return (
    <LivingMap outline={outline} seasonal={seasonal} zetheon={zetheon} currentMonth={currentMonth}>
      <Intro />
    </LivingMap>
  );
}

function HeroFallback() {
  return (
    <section className="bg-deep text-white">
      <div className="shell grid items-center gap-x-10 pt-10 pb-8 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.05fr)] lg:pt-6">
        <div className="lg:py-10">
          <Intro />
        </div>
        <svg
          viewBox={`0 0 ${FRAME_WIDTH} ${FRAME_HEIGHT}`}
          className="mx-auto w-full max-w-[40rem] lg:-my-2"
          aria-hidden="true"
        >
          <path d={outline} className="fill-land stroke-coast" strokeWidth="1.5" />
        </svg>
      </div>
      <div className="h-36" />
    </section>
  );
}

async function Recent() {
  await connection();
  const community = await latestCommunitySightings(8);
  if (community.length === 0) {
    const { rows } = await listSightings({ show: "open" });
    return (
      <section>
        <div className="mb-7 flex flex-wrap items-end justify-between gap-x-8 gap-y-3">
          <div>
            <h2 className="type-wide text-[1.7rem] sm:text-4xl">Seen recently in India</h2>
            <p className="mt-2 max-w-xl text-soft">
              From open records. Nobody has shared a sighting on Zetheon yet, so yours would be the
              first.
            </p>
          </div>
          <Link href="/identify" className="button-primary">
            Identify a photo
          </Link>
        </div>
        <SightingGrid rows={rows.slice(0, 8)} />
      </section>
    );
  }
  return (
    <section>
      <div className="mb-7 flex flex-wrap items-end justify-between gap-x-8 gap-y-3">
        <h2 className="type-wide text-[1.7rem] sm:text-4xl">Just shared on Zetheon</h2>
        <Link href="/sightings" className="text-link">
          All sightings
        </Link>
      </div>
      <SightingGrid rows={community} />
    </section>
  );
}
