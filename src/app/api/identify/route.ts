import { after, connection } from "next/server";
import type { Outcome } from "@/lib/analytics";
import { judge, toFocus, type IdentifyError, type IdentifyResult } from "@/lib/identify";
import { todayInIndia } from "@/lib/records";
import { hashPhoto, readCameraData, stateAt, writeTicket } from "@/server/evidence";
import { askIdentifier, wakeIdentifier } from "@/server/identifier";
import { copyForIdentifier, openPhoto, PhotoError } from "@/server/photos";
import { speciesByTaxon } from "@/server/queries";
import { mayIdentify } from "@/server/rate-limit";
import { countIdentification } from "@/server/visits";

/** A position vaguer than this says more about the internet provider than about the photo. */
const MAX_ACCURACY_METRES = 2000;
/** Guesses below this aren't worth showing, as long as a few are left. */
const MIN_CHANCE = 0.01;
const MIN_GUESSES = 3;

const refuse = (error: string, status: number) =>
  Response.json({ error } satisfies IdentifyError, { status });

const number = (form: FormData, name: string) => {
  const value = form.get(name);
  const parsed = typeof value === "string" && value !== "" ? Number(value) : NaN;
  return Number.isFinite(parsed) ? parsed : null;
};

/** Called when the identify page opens, so that a sleeping AI is awake when it's needed. */
export async function GET() {
  await connection();
  return Response.json({ ready: await wakeIdentifier() });
}

/**
 * Names the animal or plant in a photo. Needs no account, and keeps nothing but a count for
 * the admin analytics: what the AI answered, never the photo.
 */
export async function POST(request: Request) {
  if (!(await mayIdentify())) {
    return refuse("That’s a lot of photos at once. Wait a few minutes, then try again.", 429);
  }
  let form: FormData;
  try {
    form = await request.formData();
  } catch {
    return refuse("The photo didn’t arrive in one piece. Try again.", 400);
  }

  const live = form.get("live") === "1";
  const focus = toFocus(
    ["focusX", "focusY", "focusWidth", "focusHeight"].map((name) => number(form, name)),
  );
  const boxed = focus !== null;

  try {
    const photo = await openPhoto(form.get("photo"));
    const { place, abroad, date } = await findEvidence(form, photo);
    const state = place && stateAt(place.lat, place.lng);

    const answer = await askIdentifier(await copyForIdentifier(photo, focus), state);

    const guesses = (answer?.isWildlife ? answer.species : []).filter(
      ({ chance }, index) => index < MIN_GUESSES || chance >= MIN_CHANCE,
    );
    const known = await speciesByTaxon(guesses.map((guess) => guess.taxonId));
    const named = guesses.flatMap((guess) => {
      const species = known.get(guess.taxonId);
      return species ? [{ ...guess, species }] : [];
    });

    const result: IdentifyResult = {
      kind: !answer ? "offline" : named.length === 0 ? "none" : judge(named, answer.genus.chance),
      suggestions: named.map(({ species: { id: _id, ...species }, chance, recordsInState }) => {
        void _id;
        return { ...species, chance, newToState: recordsInState === 0 };
      }),
      genus: answer?.genus.name ?? null,
      place: place && state ? { ...place, state } : null,
      abroad,
      date,
      ticket: await writeTicket({
        photo: hashPhoto(photo),
        ai: named.map(({ species, chance }) => [species.id, chance]),
        place,
        date,
      }),
    };
    const outcome: Outcome = answer && !answer.isWildlife ? "not_wildlife" : result.kind;
    after(() => countIdentification({ outcome, boxed, live }));
    return Response.json(result);
  } catch (error) {
    if (error instanceof PhotoError) {
      after(() => countIdentification({ outcome: "bad_photo", boxed, live }));
      return refuse(error.message, 422);
    }
    throw error;
  }
}

async function findEvidence(form: FormData, photo: Buffer) {
  const camera = await readCameraData(photo);
  // Zetheon's own camera leaves no data in the file. If there is some, it came from elsewhere.
  if (form.get("live") === "1" && !camera.found) {
    const lat = number(form, "lat");
    const lng = number(form, "lng");
    const accuracy = number(form, "accuracy");
    const located =
      lat !== null && lng !== null && accuracy !== null && accuracy <= MAX_ACCURACY_METRES;
    const inIndia = located && stateAt(lat, lng) !== null;
    return {
      place: inIndia ? { evidence: "live" as const, lat, lng } : null,
      abroad: located && !inIndia,
      date: { evidence: "live" as const, value: todayInIndia() },
    };
  }

  const inIndia = camera.point !== null && stateAt(camera.point.lat, camera.point.lng) !== null;
  return {
    place: inIndia ? { evidence: "photo" as const, ...camera.point! } : null,
    abroad: camera.point !== null && !inIndia,
    date: camera.date ? { evidence: "photo" as const, value: camera.date } : null,
  };
}
