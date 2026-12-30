"use client";

import Image from "next/image";
import Link from "next/link";
import { useEffect, useId, useRef, type ReactNode } from "react";
import type { IdentifyResult, SuggestedSpecies } from "@/lib/identify";
import { photoVariant } from "@/lib/photo-url";
import { formatDate, iucnLabel, THREATENED, type IucnCode } from "@/lib/records";
import { SpeciesName } from "../species-name";

/** The answer in a sentence, read out when someone changes the box on their photo. */
export function answerSummary(result: IdentifyResult) {
  const names = result.suggestions.map((species) => species.commonName);
  switch (result.kind) {
    case "species":
      return `This looks like ${names[0]}.`;
    case "genus":
    case "unsure":
      return `It could be one of these: ${names.join(", ")}.`;
    case "none":
      return "No animal or plant found in the box.";
    case "offline":
      return "The AI isn’t available right now.";
  }
}

/** Answers with several names, where the person picks the one that looks right. */
export const choosable = (result: IdentifyResult) =>
  (result.kind === "genus" || result.kind === "unsure") && result.suggestions.length > 0;

export function IdentifyAnswer({
  result,
  chosen,
  onChoose,
  adding,
  onAdd,
  onRetry,
  boxed,
}: {
  result: IdentifyResult;
  /** The suggestion picked, when there are several. */
  chosen?: string;
  onChoose: (slug: string) => void;
  adding: boolean;
  onAdd: () => void;
  onRetry: () => void;
  /** Whether the AI looked only inside a box drawn on the photo. */
  boxed: boolean;
}) {
  const heading = useRef<HTMLHeadingElement>(null);
  // Takes screen readers to the answer, and phones down to it. Not while someone is
  // adjusting the box on their photo, which would pull them away from it each time.
  useEffect(() => {
    if (document.activeElement?.closest("[data-photo-box]")) return;
    heading.current?.focus({ preventScroll: true });
    heading.current?.scrollIntoView({ block: "nearest" });
  }, []);

  const { kind, suggestions, place } = result;
  const [best, ...others] = suggestions;
  const title = (children: ReactNode) => (
    <h2
      ref={heading}
      tabIndex={-1}
      className="type-wide text-3xl shadow-none outline-none sm:text-4xl"
    >
      {children}
    </h2>
  );

  return (
    <section className="rounded-control border border-line bg-raised p-5 sm:p-6">
      {kind === "species" && (
        <>
          <Facts species={best} />
          <p className="mt-4 text-lg text-soft">This looks like</p>
          {title(
            <Link
              href={`/species/${best.slug}`}
              className="decoration-spark decoration-[3px] underline-offset-8 hover:underline"
            >
              <SpeciesName common={best.commonName} scientific={best.scientificName} />
            </Link>,
          )}
          {best.commonName !== best.scientificName && (
            <p className="binomial mt-2 text-2xl text-soft">{best.scientificName}</p>
          )}
          <div className="mt-5 flex flex-wrap items-center gap-4">
            {best.photoUrl && (
              <Image
                src={photoVariant(best.photoUrl, "medium")}
                alt={`Another photo of ${best.commonName}, to compare`}
                width={176}
                height={132}
                unoptimized
                className="h-33 w-44 shrink-0 rounded-photo bg-mist object-cover"
              />
            )}
            <div className="flex flex-wrap gap-3">
              <Link href={`/species/${best.slug}`} className="button-quiet">
                Detailed info
              </Link>
              {!result.abroad && (
                <button type="button" className="button-primary" onClick={onAdd} disabled={adding}>
                  {adding ? "One moment" : "Add it to the map"}
                </button>
              )}
            </div>
          </div>
          {best.newToState && place && (
            <p className="mt-4 max-w-lg font-medium">
              Nobody has an open record of it in {place.state} yet, so this would be a surprise.
              Check it carefully.
            </p>
          )}
          {others.length > 0 && (
            <details className="mt-4">
              <summary className="text-link w-fit list-none [&::-webkit-details-marker]:hidden">
                Doesn’t look right? See what else it could be
              </summary>
              <SuggestionList species={others} place={place?.state} />
            </details>
          )}
        </>
      )}
      {kind === "genus" && (
        <>
          {title("It’s probably one of these")}
          <p className="mt-3 max-w-lg">
            They’re close relatives, in the genus <span className="binomial">{result.genus}</span>.
            This photo may not be enough to tell them apart.
          </p>
          <Choices
            species={suggestions}
            chosen={chosen}
            onChoose={onChoose}
            place={place?.state}
            canAdd={!result.abroad}
            adding={adding}
            onAdd={onAdd}
          />
        </>
      )}
      {kind === "unsure" && (
        <>
          {title("It could be one of these")}
          <p className="mt-3 max-w-lg">
            The AI isn’t sure. A closer, sharper photo may help, or one from another side.
          </p>
          <Choices
            species={suggestions}
            chosen={chosen}
            onChoose={onChoose}
            place={place?.state}
            canAdd={!result.abroad}
            adding={adding}
            onAdd={onAdd}
          />
        </>
      )}
      {kind === "none" && (
        <>
          {title("No animal or plant found")}
          <p className="mt-3 max-w-lg">
            {boxed
              ? "Try a box that fits closely around it, or use the whole photo. Otherwise, try one taken from nearer."
              : "If there is something in the photo, draw a box around it and the AI will look closer. Otherwise, try one taken from nearer."}
          </p>
        </>
      )}
      {kind === "offline" && (
        <>
          {title("The AI isn’t available right now")}
          <p className="mt-3 max-w-lg">
            You can still add your photo to the map, and other people can help name it.
          </p>
          <button type="button" className="button-quiet mt-5" onClick={onRetry}>
            Try again
          </button>
          {process.env.NODE_ENV === "development" && (
            <p className="mt-3 max-w-lg rounded-control bg-mist px-4 py-3 text-[0.95rem]">
              Running this yourself? Download the model once with{" "}
              <code>npm run identifier:setup</code>, then restart <code>npm run dev</code>.
            </p>
          )}
        </>
      )}
    </section>
  );
}

/** Invites the person to share the sighting, or to try again when it can't be shared. */
export function NextStep({
  result,
  live,
  adding,
  onAdd,
  onStartOver,
}: {
  result: IdentifyResult;
  /** Taken with Zetheon's camera, rather than chosen from a gallery. */
  live: boolean;
  adding: boolean;
  onAdd: () => void;
  onStartOver: () => void;
}) {
  if (result.kind === "none" || result.abroad) {
    return (
      <section className="space-y-4">
        {result.abroad && (
          <p className="max-w-lg">
            This photo was taken outside India, so it can’t go on the map. Zetheon only covers India
            for now, and the AI only knows species found here.
          </p>
        )}
        <button type="button" className="button-primary" onClick={onStartOver}>
          Try another photo
        </button>
      </section>
    );
  }
  return (
    <section className="relative overflow-hidden rounded-control bg-deep p-5 text-white sm:p-6">
      {/* Scattered dots, like sightings on a map. */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-y-0 right-0 w-1/2 bg-[radial-gradient(var(--dot)_1.6px,transparent_1.8px)] bg-size-[18px_18px] mask-l-from-0%"
      />
      <div className="relative">
        <div className="flex items-center gap-3">
          <span className="grid size-11 shrink-0 place-items-center rounded-full bg-spark text-on-accent">
            <PinIcon />
          </span>
          <h3 className="type-wide text-2xl">Put it on the map</h3>
        </div>
        <p className="mt-3 max-w-md text-white/90">
          Show others what lives here, and let them check the name.
        </p>
        <ul className="mt-3 max-w-md space-y-1 text-[0.95rem] text-white/75">
          <li>{evidence(result, live)}</li>
          {result.suggestions[0]?.sensitive && (
            <li>It may be threatened, so its exact spot stays hidden.</li>
          )}
        </ul>
        <div className="mt-5 flex flex-wrap gap-3">
          <button type="button" className="button-primary" onClick={onAdd} disabled={adding}>
            {adding ? "One moment" : "Add it to the map"}
          </button>
          <button
            type="button"
            className="rounded-control border border-white/45 px-5 py-3 leading-none font-semibold hover:bg-white/10"
            onClick={onStartOver}
          >
            Try another photo
          </button>
        </div>
      </div>
    </section>
  );
}

function PinIcon() {
  return (
    <svg viewBox="0 0 24 24" className="size-6" fill="none" aria-hidden="true">
      <path
        d="M12 21s-7-6.2-7-11.5a7 7 0 0 1 14 0C19 14.8 12 21 12 21Z"
        stroke="currentColor"
        strokeWidth="2"
        strokeLinejoin="round"
      />
      <circle cx="12" cy="9.5" r="2.5" fill="currentColor" />
    </svg>
  );
}

/** Never 100%: the AI can always be wrong. */
const percent = (chance: number) => `${Math.min(99, Math.round(chance * 100))}%`;

/** Two side-by-side boxes: how sure the AI is, and how the species is doing in the wild. */
function Facts({ species }: { species: SuggestedSpecies }) {
  const threatened = THREATENED.includes(species.iucn as IucnCode);
  return (
    <dl className="grid grid-cols-2 gap-3">
      <div className="rounded-control border border-line p-4">
        <dt className="text-[0.95rem] text-soft">Accuracy</dt>
        <dd className="type-wide mt-1 text-3xl">{percent(species.chance)}</dd>
      </div>
      <div
        className={`rounded-control border p-4 ${threatened ? "border-alert/40 bg-alert-pale text-alert" : "border-line"}`}
      >
        <dt className={`text-[0.95rem] ${threatened ? "" : "text-soft"}`}>Conservation status</dt>
        <dd className="mt-1 text-xl leading-tight font-semibold">{iucnLabel(species.iucn)}</dd>
      </div>
    </dl>
  );
}

/** What we already know about where and when, so nobody is surprised by it later. */
function evidence({ place, date }: IdentifyResult, live: boolean) {
  const when = date ? `, ${formatDate(date.value)}` : "";
  if (place) return `${place.state}${when}, ${live ? "from your camera" : "from the photo"}.`;
  if (live) return "Your phone didn’t share where you are, so you’ll mark the spot.";
  // Phones usually remove the location from photos chosen from the gallery, before any
  // website gets them, so say what to do next time.
  return `This photo has no location saved in it, so you’ll mark the spot. Phones often remove it when you choose from the gallery. ${
    onIPhone()
      ? "Next time, tap Options in the photo picker and turn on Location."
      : "Taking the photo in Zetheon records the place for you."
  }`;
}

/** iPhones and iPads, including iPads that say they're a Mac. */
function onIPhone() {
  return (
    /iPhone|iPad|iPod/.test(navigator.userAgent) ||
    (navigator.userAgent.includes("Macintosh") && navigator.maxTouchPoints > 1)
  );
}

/**
 * Several names to pick from, the AI's favourite picked to begin with. The one picked
 * shows how sure the AI is of it and how it's doing in the wild.
 */
function Choices({
  species,
  chosen,
  onChoose,
  place,
  canAdd,
  adding,
  onAdd,
}: {
  species: SuggestedSpecies[];
  chosen?: string;
  onChoose: (slug: string) => void;
  place?: string;
  canAdd: boolean;
  adding: boolean;
  onAdd: () => void;
}) {
  const group = useId();
  const picked = species.find((row) => row.slug === chosen) ?? species[0];
  return (
    <>
      <fieldset className="mt-5">
        <legend className="mb-2 font-medium">Pick the one that looks right</legend>
        <div className="space-y-2">
          {species.map((row) => (
            <label
              key={row.slug}
              className="flex cursor-pointer items-center gap-3 rounded-control border border-line p-2 pr-3 hover:border-ink has-checked:border-primary has-checked:bg-tint has-focus-visible:outline-3 has-focus-visible:outline-offset-2 has-focus-visible:outline-primary"
            >
              <input
                type="radio"
                name={group}
                value={row.slug}
                checked={row.slug === picked.slug}
                onChange={() => onChoose(row.slug)}
                className="ml-1 size-5 shrink-0 accent-primary"
              />
              {row.photoUrl ? (
                <Image
                  src={photoVariant(row.photoUrl, "small")}
                  alt=""
                  width={96}
                  height={72}
                  unoptimized
                  className="h-18 w-24 shrink-0 rounded-photo bg-mist object-cover"
                />
              ) : (
                <span className="grid h-18 w-24 shrink-0 place-items-center rounded-photo bg-mist p-2 text-center text-[0.8rem] leading-tight text-soft">
                  No open photo yet
                </span>
              )}
              <span className="min-w-0 flex-1">
                <span className="block leading-snug font-semibold">
                  <SpeciesName common={row.commonName} scientific={row.scientificName} />
                </span>
                {row.commonName !== row.scientificName && (
                  <span className="binomial block leading-snug text-soft">
                    {row.scientificName}
                  </span>
                )}
                {row.newToState && place && (
                  <span className="type-narrow mt-0.5 block text-[0.95rem] text-soft">
                    No open records in {place} yet
                  </span>
                )}
              </span>
              <span className="type-narrow shrink-0 text-soft tabular-nums">
                {percent(row.chance)}
              </span>
            </label>
          ))}
        </div>
      </fieldset>
      <div className="mt-5">
        <Facts species={picked} />
      </div>
      <div className="mt-4 flex flex-wrap gap-3">
        <Link href={`/species/${picked.slug}`} className="button-quiet">
          Detailed info
        </Link>
        {canAdd && (
          <button type="button" className="button-primary" onClick={onAdd} disabled={adding}>
            {adding ? "One moment" : "Add it to the map"}
          </button>
        )}
      </div>
    </>
  );
}

function SuggestionList({ species, place }: { species: SuggestedSpecies[]; place?: string }) {
  return (
    <ul className="mt-5 border-b border-line">
      {species.map((row) => (
        <Suggestion key={row.slug} species={row} place={place} />
      ))}
    </ul>
  );
}

function Suggestion({ species, place }: { species: SuggestedSpecies; place?: string }) {
  return (
    <li className="border-t border-line">
      <Link href={`/species/${species.slug}`} className="group flex gap-4 py-3">
        {species.photoUrl ? (
          <Image
            src={photoVariant(species.photoUrl, "small")}
            alt=""
            width={112}
            height={88}
            unoptimized
            className="h-22 w-28 shrink-0 rounded-photo bg-mist object-cover"
          />
        ) : (
          <span className="grid h-22 w-28 shrink-0 place-items-center rounded-photo bg-mist p-2 text-center text-[0.85rem] leading-tight text-soft">
            No open photo yet
          </span>
        )}
        <span className="min-w-0 self-center">
          <span className="block leading-snug font-semibold group-hover:underline group-hover:underline-offset-[3px]">
            <SpeciesName common={species.commonName} scientific={species.scientificName} />
          </span>
          {species.commonName !== species.scientificName && (
            <span className="binomial block leading-snug text-soft">{species.scientificName}</span>
          )}
          {species.newToState && place && (
            <span className="type-narrow mt-0.5 block text-[0.95rem] text-soft">
              No open records in {place} yet
            </span>
          )}
        </span>
      </Link>
    </li>
  );
}
