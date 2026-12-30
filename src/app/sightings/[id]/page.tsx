import type { Metadata } from "next";
import Image from "next/image";
import Link from "next/link";
import { Avatar } from "@/components/avatar";
import { notFound } from "next/navigation";
import { connection } from "next/server";
import { Fragment, Suspense, cache } from "react";
import { CommentsButton } from "@/components/comments/comment-section";
import { SightingComments } from "@/components/comments/sighting-comments";
import { DeleteSightingButton, IdentifyForm } from "@/components/forms/discussion-forms";
import { AiIcon, ApproximateIcon, HiddenIcon } from "@/components/icons";
import { LikeButton } from "@/components/like-button";
import { PointsMap } from "@/components/map/points-map";
import { PhotoCredit } from "@/components/photo-credit";
import { ReportSighting } from "@/components/report-sighting";
import { SpeciesName } from "@/components/species-name";
import { StatusBadge } from "@/components/status-badge";
import { SURE } from "@/lib/identify";
import { STATUS, describeEvidence, formatDate, plural, sightingName } from "@/lib/records";
import { withdrawIdentification } from "@/server/actions";
import { getViewer, type Viewer } from "@/server/auth";
import {
  getAiSuggestions,
  getIdentifications,
  getOwnExactLocation,
  getOwnReport,
  getSighting,
  hasLiked,
  toPickerOption,
  type SightingDetail,
} from "@/server/queries";

const loadSighting = cache(getSighting);

export async function generateMetadata({
  params,
}: PageProps<"/sightings/[id]">): Promise<Metadata> {
  const sighting = await loadSighting((await params).id);
  if (!sighting) return { title: "Sighting not found" };
  if (sighting.hidden) return { title: "Hidden sighting", robots: { index: false } };
  return { title: `${sightingName(sighting) ?? "Unidentified sighting"} in ${sighting.state}` };
}

export default function SightingPage({ params }: PageProps<"/sightings/[id]">) {
  return (
    <Suspense fallback={<div className="h-[70dvh] bg-mist" />}>
      <Sighting params={params} />
    </Suspense>
  );
}

async function Sighting({ params }: Pick<PageProps<"/sightings/[id]">, "params">) {
  const { id } = await params;
  await connection();
  const [sighting, viewer] = await Promise.all([loadSighting(id), getViewer()]);
  if (!sighting) notFound();
  const own = viewer !== null && sighting.userId === viewer.id;
  // Hidden by the team: only the person who shared it can still open it.
  if (sighting.hidden && !own) notFound();
  const [exact, liked, report] = await Promise.all([
    own && sighting.approximate ? getOwnExactLocation(id, viewer.id) : null,
    viewer && !own ? hasLiked(id, viewer.id) : false,
    viewer && !own ? getOwnReport(id, viewer.id) : null,
  ]);
  const place = exact?.placeName ?? sighting.placeName;
  const evidence =
    sighting.placeEvidence && sighting.dateEvidence
      ? describeEvidence(sighting.placeEvidence, sighting.dateEvidence)
      : null;

  return (
    <article>
      <div className="bg-deeper">
        <div className="mx-auto flex max-w-[84rem] justify-center">
          <Image
            src={sighting.photoUrl}
            alt={
              sightingName(sighting) ? `Photo of ${sightingName(sighting)}` : "Photo to identify"
            }
            width={sighting.photoWidth}
            height={sighting.photoHeight}
            sizes="100vw"
            preload
            className="max-h-[72dvh] w-auto object-contain"
          />
        </div>
      </div>

      {sighting.hidden && (
        <div className="shell pt-8">
          <div
            role="status"
            className="flex max-w-3xl gap-3 rounded-control bg-alert-pale p-4 sm:p-5"
          >
            <HiddenIcon className="mt-0.5 size-6 shrink-0 text-alert" />
            <div>
              <p className="text-lg font-semibold">Zetheon’s team has hidden this sighting</p>
              <p className="mt-1">
                Only you can see it. It isn’t on the map, in lists or on your profile for anyone
                else, and it can’t get new comments, likes or name suggestions. You can still delete
                it.
              </p>
              {sighting.hiddenReason && (
                <p className="mt-2">
                  <span className="font-medium">The team’s reason:</span> {sighting.hiddenReason}
                </p>
              )}
            </div>
          </div>
        </div>
      )}

      <div className="shell grid gap-x-14 gap-y-12 py-10 lg:grid-cols-[minmax(0,1.35fr)_minmax(0,1fr)]">
        <div className="space-y-12">
          <header>
            {sighting.ownName ? (
              // Their own name is the title. The species, which is what counts, sits under it.
              <>
                <h1 className="type-wide text-4xl sm:text-5xl">{sighting.ownName}</h1>
                <p className="mt-3 text-2xl">
                  {sighting.speciesSlug ? (
                    <>
                      <Link
                        href={`/species/${sighting.speciesSlug}`}
                        className="font-semibold underline decoration-spark decoration-2 underline-offset-4"
                      >
                        <SpeciesName
                          common={sighting.commonName!}
                          scientific={sighting.scientificName!}
                        />
                      </Link>
                      {sighting.scientificName !== sighting.commonName && (
                        <span className="binomial text-soft"> {sighting.scientificName}</span>
                      )}
                    </>
                  ) : (
                    <span className="text-soft">Species not known yet</span>
                  )}
                </p>
              </>
            ) : (
              <>
                <h1 className="type-wide text-4xl sm:text-5xl">
                  {sighting.speciesSlug ? (
                    <Link
                      href={`/species/${sighting.speciesSlug}`}
                      className="decoration-spark decoration-[3px] underline-offset-8 hover:underline"
                    >
                      <SpeciesName
                        common={sighting.commonName!}
                        scientific={sighting.scientificName!}
                      />
                    </Link>
                  ) : (
                    "What is this?"
                  )}
                </h1>
                {sighting.scientificName && sighting.scientificName !== sighting.commonName && (
                  <p className="binomial mt-2 text-2xl text-soft">{sighting.scientificName}</p>
                )}
              </>
            )}
            <p className="mt-4 text-lg">
              Seen on {formatDate(sighting.observedOn)} in {place ? `${place}, ` : ""}
              {sighting.state} by{" "}
              {sighting.username ? (
                <Link
                  className="text-link inline-flex items-center gap-1.5 align-bottom"
                  href={`/people/${sighting.username}`}
                >
                  <Avatar name={sighting.displayName!} url={sighting.avatarUrl} size="sm" />
                  {sighting.displayName}
                </Link>
              ) : (
                sighting.photoCredit
              )}
              .
            </p>
            <div className="mt-4">
              {own ? (
                <div className="flex flex-wrap items-center gap-x-3 gap-y-2">
                  <LikeButton
                    sightingId={sighting.id}
                    count={sighting.likes}
                    liked={false}
                    viewer="owner"
                  />
                  <CommentsButton count={sighting.comments} />
                </div>
              ) : (
                <ReportSighting
                  sightingId={sighting.id}
                  current={
                    report && {
                      reason: report.reason,
                      details: report.details,
                      on: report.createdAt.toLocaleDateString("en-IN", {
                        day: "numeric",
                        month: "long",
                        year: "numeric",
                        timeZone: "Asia/Kolkata",
                      }),
                    }
                  }
                >
                  <LikeButton
                    sightingId={sighting.id}
                    count={sighting.likes}
                    liked={liked}
                    viewer={viewer ? "can-like" : "logged-out"}
                  />
                  <CommentsButton count={sighting.comments} />
                </ReportSighting>
              )}
            </div>
            {sighting.notes && (
              <p className="mt-4 max-w-2xl text-lg whitespace-pre-line">{sighting.notes}</p>
            )}
            <div className="mt-5 max-w-2xl border-l-4 border-spark pl-4">
              <StatusBadge status={sighting.status} />
              <p className="text-soft">{STATUS[sighting.status].meaning}</p>
              {evidence && (
                <p className="mt-3 text-soft">
                  <span className="font-medium text-ink">{evidence.label}.</span> {evidence.meaning}{" "}
                  <Link className="text-link" href="/about/records#evidence">
                    What this proves
                  </Link>
                </p>
              )}
            </div>
          </header>

          {sighting.source === "community" ? (
            <Suspense fallback={<div className="h-72 rounded-control bg-mist" />}>
              <Discussion sighting={sighting} viewer={viewer} />
            </Suspense>
          ) : (
            <p className="max-w-2xl">
              People suggest names for this record on iNaturalist.{" "}
              <a className="text-link" href={sighting.sourceUrl ?? "https://www.inaturalist.org"}>
                See the original
              </a>
            </p>
          )}

          <Suspense fallback={<div className="h-48 rounded-control bg-mist" />}>
            <SightingComments
              sightingId={sighting.id}
              ownerId={sighting.userId}
              viewer={viewer}
              closed={sighting.hidden}
            />
          </Suspense>
        </div>

        <aside className="space-y-8">
          <div>
            <PointsMap
              key={`${sighting.lat},${sighting.lng},${sighting.approximate}`}
              className="h-80"
              zoom={sighting.approximate && !exact ? 7.5 : 10}
              label={`Map showing ${sighting.approximate && !exact ? "the approximate area" : "where"} this was seen`}
              points={[
                {
                  id: sighting.id,
                  lat: exact?.lat ?? sighting.lat,
                  lng: exact?.lng ?? sighting.lng,
                  approximate: sighting.approximate && !exact,
                  community: sighting.source === "community",
                },
              ]}
            />
            {sighting.approximate && (
              <p className="mt-3 flex gap-2 text-[0.95rem] text-soft">
                <ApproximateIcon className="mt-0.5 size-5 shrink-0" />
                <span>
                  {exact
                    ? "Only you can see this exact location. Everyone else sees an approximate area."
                    : "This location is approximate, to protect the wildlife or the person who shared it."}{" "}
                  <Link className="text-link" href="/about/records#locations">
                    Why
                  </Link>
                </span>
              </p>
            )}
            <PhotoCredit
              credit={sighting.photoCredit}
              license={sighting.photoLicense}
              sourceUrl={sighting.sourceUrl}
            />
          </div>
          {own && <DeleteSightingButton id={sighting.id} />}
        </aside>
      </div>
    </article>
  );
}

async function Discussion({
  sighting,
  viewer,
}: {
  sighting: SightingDetail;
  viewer: Viewer | null;
}) {
  const [identifications, guesses] = await Promise.all([
    getIdentifications(sighting.id),
    getAiSuggestions(sighting),
  ]);
  const mine = identifications.find((row) => row.userId === viewer?.id);
  const logIn = (
    <Link className="text-link" href={`/login?next=/sightings/${sighting.id}`}>
      Log in
    </Link>
  );

  return (
    <section>
      <h2 className="type-wide text-2xl sm:text-3xl">
        {identifications.length === 0
          ? "Nobody has suggested a name yet"
          : `${plural(identifications.length, "suggestion")} from people`}
      </h2>
      {guesses.length > 0 && <AiGuesses guesses={guesses} />}
      {identifications.length > 0 && (
        <ul className="mt-4 divide-y divide-line border-y border-line">
          {identifications.map((row) => (
            <li key={row.id} className="py-3">
              <p>
                <Link
                  className="font-semibold hover:underline"
                  href={`/species/${row.speciesSlug}`}
                >
                  <SpeciesName common={row.commonName} scientific={row.scientificName} />
                </Link>{" "}
                {row.commonName !== row.scientificName && (
                  <span className="binomial text-soft">{row.scientificName}</span>
                )}
              </p>
              {row.reason && <p className="mt-0.5">{row.reason}</p>}
              <div className="mt-0.5 flex flex-wrap gap-x-4 text-[0.95rem] text-soft">
                <Link className="hover:underline" href={`/people/${row.username}`}>
                  {row.displayName}
                  {row.userId === sighting.userId && ", who shared it"}
                </Link>
                {row.userId === viewer?.id && (
                  <form action={withdrawIdentification}>
                    <input type="hidden" name="sightingId" value={sighting.id} />
                    <button className="text-link">Withdraw</button>
                  </form>
                )}
              </div>
            </li>
          ))}
        </ul>
      )}
      <div className="mt-5">
        {sighting.hidden ? (
          <p className="text-soft">Name suggestions are closed while this sighting is hidden.</p>
        ) : viewer ? (
          <IdentifyForm
            key={mine?.id ?? "new"}
            sightingId={sighting.id}
            current={
              mine
                ? {
                    species: toPickerOption({ ...mine, slug: mine.speciesSlug }),
                    reason: mine.reason,
                  }
                : null
            }
          />
        ) : (
          <p>{logIn} to suggest what this is.</p>
        )}
      </div>
    </section>
  );
}

/** Kept apart from people's suggestions, because the AI doesn't get a vote. */
function AiGuesses({ guesses }: { guesses: Awaited<ReturnType<typeof getAiSuggestions>> }) {
  const sure = guesses[0].chance >= SURE;
  const shown = sure ? guesses.slice(0, 1) : guesses;
  return (
    <p className="mt-3 flex max-w-2xl gap-2 text-soft">
      <AiIcon className="mt-0.5 size-5 shrink-0" />
      <span>
        {sure
          ? "From the photo, the AI suggests "
          : "From the photo, the AI wasn’t sure. It considered "}
        {shown.map((guess, index) => (
          <Fragment key={guess.id}>
            {index > 0 && (index === shown.length - 1 ? " and " : ", ")}
            <Link className="text-link" href={`/species/${guess.slug}`}>
              <SpeciesName common={guess.commonName} scientific={guess.scientificName} />
            </Link>
          </Fragment>
        ))}
        .
      </span>
    </p>
  );
}
