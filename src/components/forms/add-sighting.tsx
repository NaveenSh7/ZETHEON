"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  startTransition,
  useActionState,
  useEffect,
  useId,
  useRef,
  useState,
  type ReactNode,
} from "react";
import { LocationPicker, type Coordinates } from "@/components/map/location-picker";
import { PointsMap } from "@/components/map/points-map";
import { SpeciesName } from "@/components/species-name";
import { SpeciesPicker, type PickerOption } from "@/components/species-picker";
import { clearDraft, loadDraft, type Draft } from "@/lib/draft";
import type { IdentifyResult } from "@/lib/identify";
import { describeEvidence, formatDate } from "@/lib/records";
import { shareSighting, type FormState } from "@/server/actions";
import { FormError, TextArea, TextField } from "./fields";

const start: FormState = {};

/** Picks up the photo that was identified before logging in. */
export function AddSighting({
  today,
  alwaysPrivate,
}: {
  today: string;
  /** The person has chosen to keep every sighting's exact location private. */
  alwaysPrivate: boolean;
}) {
  const [draft, setDraft] = useState<(Draft & { preview: string }) | null | "loading">("loading");

  useEffect(() => {
    let cancelled = false;
    let preview: string | undefined;
    loadDraft().then((saved) => {
      if (cancelled) return;
      preview = saved ? URL.createObjectURL(saved.shown ?? saved.photo) : undefined;
      setDraft(saved && preview ? { ...saved, preview } : null);
    });
    return () => {
      cancelled = true;
      if (preview) URL.revokeObjectURL(preview);
    };
  }, []);

  if (draft === "loading") return <div className="h-dvh" />;
  if (!draft) {
    return (
      <div className="border-t border-line py-8">
        <p className="text-xl font-semibold">Start with a photo</p>
        <p className="mt-1 mb-5 max-w-lg text-soft">
          Zetheon looks at your photo first, to suggest a name and read where and when it was taken.
        </p>
        <Link href="/identify" className="button-primary">
          Identify a photo
        </Link>
      </div>
    );
  }
  return (
    <AddForm key={draft.result.ticket} draft={draft} today={today} alwaysPrivate={alwaysPrivate} />
  );
}

function AddForm({
  draft,
  today,
  alwaysPrivate,
}: {
  draft: Draft & { preview: string };
  today: string;
  alwaysPrivate: boolean;
}) {
  const { photo, preview, result, chosen } = draft;
  const router = useRouter();
  const [state, action, pending] = useActionState(
    async (previous: FormState, formData: FormData) => {
      formData.set("photo", photo);
      formData.set("ticket", result.ticket);
      const answer = await shareSighting(previous, formData);
      if (answer.sharedId) {
        await clearDraft(result.ticket);
        startTransition(() => router.push(`/sightings/${answer.sharedId}`));
      }
      return answer;
    },
    start,
  );
  const form = useRef<HTMLFormElement>(null);
  const errors = state.errors ?? {};

  // After a failed attempt, go to the first thing that needs fixing.
  useEffect(() => {
    if (!state.errors) return;
    const first = form.current?.querySelector<HTMLElement>("[data-invalid], [aria-invalid]");
    first?.scrollIntoView({ block: "center" });
    first?.focus({ preventScroll: true });
  }, [state]);

  return (
    <form
      ref={form}
      className="space-y-12"
      noValidate
      // Submitted by hand so that React doesn't reset the form when something needs fixing.
      onSubmit={(event) => {
        event.preventDefault();
        const data = new FormData(event.currentTarget);
        startTransition(() => action(data));
      }}
    >
      <div data-invalid={errors.form ? true : undefined} tabIndex={-1}>
        <FormError>{errors.form}</FormError>
      </div>

      {/* eslint-disable-next-line @next/next/no-img-element -- a local preview, not a served image */}
      <img src={preview} alt="Your photo" className="max-h-[60dvh] max-w-full rounded-photo" />

      <NameField
        result={result}
        chosen={chosen}
        error={errors.species}
        ownNameError={errors.ownName}
      />
      <DateField date={result.date} today={today} error={errors.observedOn} />
      <PlaceField place={result.place} error={errors.location} />

      <section className="space-y-6">
        <TextArea
          label="Notes (optional)"
          hint="What was it doing? How many were there? Notes are public, so leave out directions to nests or dens."
          name="notes"
          maxLength={2000}
          error={errors.notes}
        />
        <label className="flex items-start gap-3">
          <input
            type="checkbox"
            name="hideLocation"
            className="mt-1 size-5 accent-primary"
            {...(alwaysPrivate ? { checked: true, disabled: true } : {})}
          />
          <span>
            <span className="font-medium">Always keep the exact location private</span>
            <span className="block text-[0.95rem] text-soft">
              {alwaysPrivate
                ? "On for all your sightings. You can change this in your settings."
                : "Good for nests, dens and roosts, or if this is near your home."}
            </span>
          </span>
        </label>
      </section>

      <div>
        <button className="button-primary px-7" disabled={pending}>
          {pending ? "Adding" : "Add to the map"}
        </button>
        <p className="mt-3 max-w-lg text-[0.95rem] text-soft">
          Only share photos you took yourself. Your name, photo, date and state will be public.
        </p>
      </div>
    </form>
  );
}

/**
 * Asks what the person themselves thinks. Not being sure is a perfectly good answer. When
 * the AI gave several names, the one they picked is chosen to begin with.
 */
function NameField({
  result,
  chosen,
  error,
  ownNameError,
}: {
  result: IdentifyResult;
  chosen?: string;
  error?: string;
  ownNameError?: string;
}) {
  const group = useId();
  const certain = result.kind === "species";
  const offered = certain ? result.suggestions.slice(0, 1) : result.suggestions;
  const [choice, setChoice] = useState(
    !certain && offered.length > 0
      ? (offered.find((species) => species.slug === chosen) ?? offered[0]).slug
      : "",
  );
  const [other, setOther] = useState<PickerOption | null>(null);

  const option = (value: string, label: ReactNode, detail?: ReactNode) => (
    <label
      key={value}
      className="flex items-start gap-3 rounded-control border border-line px-4 py-3 hover:border-ink has-checked:border-primary has-checked:bg-tint"
    >
      <input
        type="radio"
        name={group}
        value={value}
        checked={choice === value}
        onChange={() => setChoice(value)}
        className="mt-1 size-5 shrink-0 accent-primary"
      />
      <span>
        <span className="font-medium">{label}</span>
        {detail && <span className="block text-[0.95rem] text-soft">{detail}</span>}
      </span>
    </label>
  );

  return (
    <section>
      <fieldset>
        <legend className="type-wide text-2xl">Do you know what it is?</legend>
        <p className="mt-2 mb-4 max-w-lg text-soft">
          {certain
            ? "Choose a name only if you’d say so without the AI. Other people will be asked too."
            : "The one you picked is chosen. Change it if another looks more like it, or choose “I’m not sure”. Other people will be asked too."}
        </p>
        <div className="space-y-2">
          {option(
            "",
            "I’m not sure",
            certain
              ? "It stays an AI suggestion until people agree on it."
              : "It goes up without a name, for others to help with.",
          )}
          {offered.map((species) =>
            option(
              species.slug,
              <>
                {certain && "Yes, it’s "}
                <SpeciesName common={species.commonName} scientific={species.scientificName} />
              </>,
              species.commonName !== species.scientificName && (
                <span className="binomial">{species.scientificName}</span>
              ),
            ),
          )}
          {option("other", "It’s something else")}
        </div>
      </fieldset>
      {choice === "other" ? (
        <div className="mt-4">
          <SpeciesPicker
            label="What is it?"
            hint="Type what you’d call it, such as husky or kitten, then pick it from the list. Names here are species, so a husky is a Domestic Dog."
            name="species"
            value={other}
            onChange={setOther}
            error={error}
          />
          {/* So that a name typed but never picked from the list isn't quietly dropped. */}
          <input type="hidden" name="speciesChoice" value="other" />
        </div>
      ) : (
        <input type="hidden" name="species" value={choice} />
      )}
      <div className="mt-6 max-w-md">
        <TextField
          label="Your name for it (optional)"
          hint="A breed or a pet’s name, such as “Husky puppy” or “Bruno”. It’s shown with the species name."
          name="ownName"
          maxLength={60}
          autoComplete="off"
          error={ownNameError}
        />
      </div>
    </section>
  );
}

function DateField({
  date,
  today,
  error,
}: {
  date: IdentifyResult["date"];
  today: string;
  error?: string;
}) {
  const [changing, setChanging] = useState(date === null);
  return (
    <section>
      <h2 className="type-wide text-2xl">When did you see it?</h2>
      {changing ? (
        <div className="mt-4 max-w-60">
          <TextField
            label="Date"
            name="observedOn"
            type="date"
            defaultValue={date?.value}
            min="1950-01-01"
            max={today}
            required
            error={error}
          />
          {date && (
            <button type="button" className="mt-2 text-link" onClick={() => setChanging(false)}>
              Use {formatDate(date.value)} again
            </button>
          )}
        </div>
      ) : (
        <p className="mt-2 text-lg">
          {formatDate(date!.value)},{" "}
          {date!.evidence === "live" ? "when you took the photo" : "from the photo"}.{" "}
          <button type="button" className="text-link" onClick={() => setChanging(true)}>
            Change the date
          </button>
        </p>
      )}
    </section>
  );
}

function PlaceField({ place, error }: { place: IdentifyResult["place"]; error?: string }) {
  const [marking, setMarking] = useState(place === null);
  const [marked, setMarked] = useState<Coordinates | null>(null);
  return (
    <section data-invalid={error ? true : undefined} tabIndex={-1}>
      <h2 className="type-wide text-2xl">Where did you see it?</h2>
      {marking ? (
        <>
          <p className="mt-2 mb-4 max-w-xl text-soft">
            {!place && "This photo didn’t come with a location. "}
            Zoom in and click the spot, or use your location if you’re still there. It will be
            labelled “{describeEvidence("hand", "hand").label}”, so people know it didn’t come from
            the photo.
          </p>
          <LocationPicker value={marked} onChange={setMarked} error={error} />
          {place && (
            <button type="button" className="mt-3 text-link" onClick={() => setMarking(false)}>
              Use the recorded location again
            </button>
          )}
        </>
      ) : (
        <>
          <p className="mt-2 mb-4 text-lg">
            {place!.state},{" "}
            {place!.evidence === "live"
              ? "where you were when you took the photo"
              : "from the photo"}
            .{" "}
            <button type="button" className="text-link" onClick={() => setMarking(true)}>
              Mark a different spot
            </button>
          </p>
          <PointsMap
            className="h-72"
            zoom={11}
            label="Map showing where the photo was taken"
            points={[
              { id: "here", lat: place!.lat, lng: place!.lng, approximate: false, community: true },
            ]}
          />
          {error && <p className="mt-1.5 text-[0.95rem] font-medium text-alert">{error}</p>}
        </>
      )}
      <p className="mt-3 max-w-xl text-[0.95rem] text-soft">
        Threatened and unidentified species are shown to others at an approximate location.
      </p>
    </section>
  );
}
