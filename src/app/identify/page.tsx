import type { Metadata } from "next";
import Link from "next/link";
import { connection } from "next/server";
import { Suspense } from "react";
import { IdentifyTool } from "@/components/identify/identify-tool";
import { PageTitle } from "@/components/page-title";
import { SightingGrid } from "@/components/sighting-grid";
import { sightingsToIdentify } from "@/server/queries";

export const metadata: Metadata = {
  title: "Identify a photo",
  description: "Take or choose a photo of an animal or plant in India and find out what it is.",
};

export default function IdentifyPage() {
  return (
    <div className="shell pb-20">
      <PageTitle title="What did you find?">
        <p>Show us an animal or plant, and we’ll tell you what it’s likely to be.</p>
      </PageTitle>
      <IdentifyTool />
      <Suspense>
        <Waiting />
      </Suspense>
    </div>
  );
}

async function Waiting() {
  await connection();
  const rows = await sightingsToIdentify(8);
  if (rows.length === 0) return null;
  return (
    <section className="mt-20">
      <div className="mb-7 flex flex-wrap items-end justify-between gap-x-8 gap-y-3">
        <div>
          <h2 className="type-wide text-[1.7rem] sm:text-4xl">Do you recognise these?</h2>
          <p className="mt-2 max-w-xl text-soft">
            Other people found them and would like a name, or a second opinion on one.
          </p>
        </div>
        <Link href="/sightings?show=unnamed" className="text-link">
          All sightings that need a name
        </Link>
      </div>
      <SightingGrid rows={rows} />
    </section>
  );
}
