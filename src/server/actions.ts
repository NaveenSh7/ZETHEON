"use server";

import { and, eq, isNull } from "drizzle-orm";
import { redirect } from "next/navigation";
import { refresh } from "next/cache";
import { z } from "zod";
import { db, tables } from "./db";
import {
  clearFailures,
  endSession,
  getViewer,
  hashPassword,
  isLockedOut,
  newId,
  recordFailure,
  startSession,
  verifyPassword,
} from "./auth";
import { hashPhoto, readCameraData, readTicket, stateAt } from "./evidence";
import { deletePhoto, openPhoto, PhotoError, saveAvatar, savePhoto } from "./photos";
import { mayReport } from "./rate-limit";
import { applyConsensus } from "./sightings";
import { toApproximateLocation } from "@/lib/geo";
import { safeNextPath } from "@/lib/paths";
import { todayInIndia, type Evidence } from "@/lib/records";
import { REPORT_REASON_IDS } from "@/lib/reports";

export type FormState = {
  /** Field name -> what to fix. "form" holds problems that aren't about one field. */
  errors?: Record<string, string>;
  /** Echoed back so the form keeps what was typed. */
  values?: Record<string, string>;
  ok?: boolean;
  /** The sighting that was just shared. */
  sharedId?: string;
};

function fieldErrors(error: z.ZodError) {
  const errors: Record<string, string> = {};
  for (const issue of error.issues) errors[String(issue.path[0] ?? "form")] ??= issue.message;
  return errors;
}

const text = (formData: FormData, name: string) => {
  const value = formData.get(name);
  return typeof value === "string" ? value.trim() : "";
};

// Accounts -------------------------------------------------------------------

const signUpSchema = z.object({
  displayName: z
    .string()
    .min(1, "Enter the name people will see.")
    .max(60, "Keep your name under 60 characters."),
  username: z
    .string()
    .toLowerCase()
    .regex(/^[a-z0-9_]{3,24}$/, "Use 3 to 24 letters, numbers or underscores."),
  email: z.string().toLowerCase().pipe(z.email("Enter a valid email address.")),
  password: z
    .string()
    .min(10, "Use at least 10 characters.")
    .max(200, "Keep your password under 200 characters."),
});

export async function signUp(_previous: FormState, formData: FormData): Promise<FormState> {
  const values = {
    displayName: text(formData, "displayName"),
    username: text(formData, "username"),
    email: text(formData, "email"),
  };
  const parsed = signUpSchema.safeParse({
    ...values,
    password: String(formData.get("password") ?? ""),
  });
  if (!parsed.success) return { errors: fieldErrors(parsed.error), values };

  const { password, ...profile } = parsed.data;
  const { users } = tables;
  const taken = async (): Promise<Record<string, string> | null> => {
    const [[byName], [byEmail]] = await Promise.all([
      db.select({ id: users.id }).from(users).where(eq(users.username, profile.username)),
      db.select({ id: users.id }).from(users).where(eq(users.email, profile.email)),
    ]);
    if (byName) return { username: "That username is taken. Try another." };
    if (byEmail) return { email: "There's already an account with this email. Log in instead." };
    return null;
  };
  const conflict = await taken();
  if (conflict) return { errors: conflict, values };

  const id = newId();
  try {
    await db.insert(users).values({ id, ...profile, passwordHash: await hashPassword(password) });
  } catch (error) {
    // Someone may have claimed the name between the check and the insert.
    const lostRace = await taken();
    if (lostRace) return { errors: lostRace, values };
    throw error;
  }
  await startSession(id);
  redirect(safeNextPath(formData.get("next")));
}

export async function logIn(_previous: FormState, formData: FormData): Promise<FormState> {
  const email = text(formData, "email").toLowerCase();
  const values = { email };
  if (isLockedOut(email)) {
    return {
      errors: { form: "Too many failed attempts. Wait 10 minutes, then try again." },
      values,
    };
  }
  const [user] = await db
    .select({ id: tables.users.id, passwordHash: tables.users.passwordHash })
    .from(tables.users)
    .where(eq(tables.users.email, email));
  const valid = await verifyPassword(String(formData.get("password") ?? ""), user?.passwordHash);
  if (!user || !valid) {
    recordFailure(email);
    return { errors: { form: "That email and password don't match an account." }, values };
  }
  clearFailures(email);
  await startSession(user.id);
  redirect(safeNextPath(formData.get("next")));
}

export async function logOut() {
  await endSession();
  redirect("/");
}

// Profile --------------------------------------------------------------------

const profileSchema = z.object({
  displayName: z
    .string()
    .min(1, "Enter the name people will see.")
    .max(60, "Keep your name under 60 characters."),
  bio: z.string().max(200, "Keep your intro under 200 characters."),
});

export async function updateProfile(_previous: FormState, formData: FormData): Promise<FormState> {
  const viewer = await getViewer();
  if (!viewer) redirect("/login?next=/settings");
  const values = { displayName: text(formData, "displayName"), bio: text(formData, "bio") };
  const parsed = profileSchema.safeParse(values);
  if (!parsed.success) return { errors: fieldErrors(parsed.error), values };

  let avatarUrl = viewer.avatarUrl;
  const file = formData.get("avatar");
  if (file instanceof File && file.size > 0) {
    try {
      avatarUrl = await saveAvatar(await openPhoto(file));
    } catch (error) {
      if (error instanceof PhotoError) return { errors: { avatar: error.message }, values };
      throw error;
    }
  } else if (formData.get("removeAvatar") === "on") {
    avatarUrl = null;
  }

  await db
    .update(tables.users)
    .set({ displayName: parsed.data.displayName, bio: parsed.data.bio || null, avatarUrl })
    .where(eq(tables.users.id, viewer.id));
  if (viewer.avatarUrl && viewer.avatarUrl !== avatarUrl) await deletePhoto(viewer.avatarUrl);
  refresh();
  return { ok: true, values };
}

/** Saves one privacy switch, as soon as it's flipped. */
export async function updatePrivacy(setting: "showEmail" | "hideLocations", on: boolean) {
  const viewer = await getViewer();
  if (!viewer) redirect("/login?next=/settings");
  const { sightings, users } = tables;
  await db.transaction(async (tx) => {
    await tx
      .update(users)
      .set({ [setting]: on })
      .where(eq(users.id, viewer.id));
    // Hides what they've already shared too. Turning it off again doesn't reveal those, as
    // some may have been hidden one by one, for a nest or a home.
    if (setting === "hideLocations" && on) {
      const own = await tx
        .update(sightings)
        .set({ hideLocation: true })
        .where(and(eq(sightings.userId, viewer.id), eq(sightings.hideLocation, false)))
        .returning({ id: sightings.id });
      for (const { id } of own) await applyConsensus(tx, id);
    }
  });
  refresh();
}

// Sightings ------------------------------------------------------------------

const observedOnSchema = z.iso
  .date("Choose the date you saw it.")
  .refine((date) => date <= todayInIndia(), "The date can't be in the future.")
  .refine((date) => date >= "1950-01-01", "Choose a date after 1950.");

const sightingSchema = z.object({
  notes: z.string().max(2000, "Keep your notes under 2,000 characters."),
  hideLocation: z.boolean(),
});

/**
 * Adds an identified photo to the map. The place, date and AI suggestions come
 * from the signed ticket made when the photo was identified. Anything the person
 * filled in instead is recorded as added by hand.
 */
export async function shareSighting(_previous: FormState, formData: FormData): Promise<FormState> {
  const viewer = await getViewer();
  if (!viewer) return { errors: { form: "You've been logged out. Log in, then try again." } };

  let photo: Buffer;
  try {
    photo = await openPhoto(formData.get("photo"));
  } catch (error) {
    if (error instanceof PhotoError) return { errors: { form: error.message } };
    throw error;
  }
  const photoHash = hashPhoto(photo);
  const ticket = await readTicket(formData.get("ticket"), photoHash);
  if (!ticket) {
    return {
      errors: {
        form: "It’s been a while since this photo was identified. Identify it again first.",
      },
    };
  }
  const { sightings, identifications, species } = tables;
  const findDuplicate = async (): Promise<FormState | null> => {
    const [existing] = await db
      .select({ userId: sightings.userId })
      .from(sightings)
      .where(eq(sightings.photoHash, photoHash));
    if (!existing) return null;
    return {
      errors: {
        form:
          existing.userId === viewer.id
            ? "You’ve already added this photo. It’s with your sightings."
            : "Someone has already added this photo. Only share photos you took yourself.",
      },
    };
  };
  const duplicate = await findDuplicate();
  if (duplicate) return duplicate;

  const errors: Record<string, string> = {};
  const parsed = sightingSchema.safeParse({
    notes: text(formData, "notes"),
    hideLocation: formData.get("hideLocation") === "on",
  });
  if (!parsed.success) Object.assign(errors, fieldErrors(parsed.error));

  let date = ticket.date as { evidence: Evidence; value: string } | null;
  if (text(formData, "observedOn") || !date) {
    const typed = observedOnSchema.safeParse(text(formData, "observedOn"));
    if (typed.success && typed.data !== date?.value) date = { evidence: "hand", value: typed.data };
    else if (!typed.success) errors.observedOn = typed.error.issues[0].message;
  }

  let place = ticket.place as { evidence: Evidence; lat: number; lng: number } | null;
  if (text(formData, "lat") && text(formData, "lng")) {
    place = {
      evidence: "hand",
      lat: Number(text(formData, "lat")),
      lng: Number(text(formData, "lng")),
    };
  }
  const state = place && stateAt(place.lat, place.lng);
  const camera = await readCameraData(photo);
  if (camera.point && !stateAt(camera.point.lat, camera.point.lng)) {
    errors.form = "This photo was taken outside India. Zetheon only covers India for now.";
  } else if (!place) {
    errors.location = "Mark where you saw it on the map.";
  } else if (!state) {
    errors.location = "That point is outside India. Zetheon only covers India for now.";
  }

  let speciesId: number | null = null;
  const speciesSlug = text(formData, "species");
  if (speciesSlug) {
    const [match] = await db
      .select({ id: species.id })
      .from(species)
      .where(eq(species.slug, speciesSlug));
    if (match) speciesId = match.id;
    else errors.species = "Choose a species from the list, or say you’re not sure.";
  }
  if (Object.keys(errors).length > 0 || !parsed.success || !place || !state || !date) {
    return { errors };
  }

  let saved;
  try {
    saved = await savePhoto(photo);
  } catch (error) {
    if (error instanceof PhotoError) return { errors: { form: error.message } };
    throw error;
  }

  const id = newId();
  const { notes } = parsed.data;
  const [owner] = await db
    .select({ hideLocations: tables.users.hideLocations })
    .from(tables.users)
    .where(eq(tables.users.id, viewer.id));
  const hideLocation = parsed.data.hideLocation || Boolean(owner?.hideLocations);
  const safePoint = toApproximateLocation(place.lat, place.lng);
  const aiSuggestions = ticket.ai.map(([suggested, chance]) => ({ speciesId: suggested, chance }));
  try {
    await db.transaction(async (tx) => {
      await tx.insert(sightings).values({
        id,
        source: "community",
        status: "needs_id",
        userId: viewer.id,
        aiSuggestions: aiSuggestions.length > 0 ? aiSuggestions : null,
        placeEvidence: place.evidence,
        dateEvidence: date.evidence,
        observedOn: date.value,
        month: Number(date.value.slice(5, 7)),
        state,
        notes: notes || null,
        exactLat: place.lat,
        exactLng: place.lng,
        hideLocation,
        // Start approximate; applyConsensus publishes the exact point if it's safe to.
        publicLat: safePoint.lat,
        publicLng: safePoint.lng,
        approximate: true,
        photoUrl: saved.url,
        photoWidth: saved.width,
        photoHeight: saved.height,
        photoHash,
        photoCredit: viewer.displayName,
      });
      if (speciesId !== null) {
        await tx
          .insert(identifications)
          .values({ id: newId(), sightingId: id, userId: viewer.id, speciesId });
      }
      await applyConsensus(tx, id);
    });
  } catch (error) {
    await deletePhoto(saved.url);
    // The same photo may have been added in the meantime, for example in another tab.
    const added = await findDuplicate();
    if (added) return added;
    throw error;
  }
  return { ok: true, sharedId: id };
}

export async function deleteSighting(formData: FormData) {
  const viewer = await getViewer();
  const id = text(formData, "id");
  if (!viewer) redirect(`/login?next=/sightings/${encodeURIComponent(id)}`);
  const [removed] = await db
    .delete(tables.sightings)
    .where(and(eq(tables.sightings.id, id), eq(tables.sightings.userId, viewer.id)))
    .returning({ photoUrl: tables.sightings.photoUrl });
  if (removed) await deletePhoto(removed.photoUrl);
  redirect(`/people/${viewer.username}`);
}

/** Likes or unlikes a sighting. Setting rather than toggling means a double click can't undo itself. */
export async function setLike(sightingId: string, liked: boolean) {
  const viewer = await getViewer();
  if (!viewer) redirect(`/login?next=/sightings/${encodeURIComponent(sightingId)}`);
  const { likes, sightings } = tables;
  const [sighting] = await db
    .select({ userId: sightings.userId })
    .from(sightings)
    .where(eq(sightings.id, sightingId));
  // People can't like their own sightings.
  if (!sighting || sighting.userId === viewer.id) return;
  if (liked) {
    await db.insert(likes).values({ sightingId, userId: viewer.id }).onConflictDoNothing();
  } else {
    await db
      .delete(likes)
      .where(and(eq(likes.sightingId, sightingId), eq(likes.userId, viewer.id)));
  }
  refresh();
}

async function findCommunitySighting(id: string) {
  const [row] = await db
    .select({ id: tables.sightings.id })
    .from(tables.sightings)
    .where(and(eq(tables.sightings.id, id), eq(tables.sightings.source, "community")));
  return row;
}

export async function suggestIdentification(
  _previous: FormState,
  formData: FormData,
): Promise<FormState> {
  const viewer = await getViewer();
  if (!viewer) return { errors: { form: "Log in to suggest an identification." } };

  const sighting = await findCommunitySighting(text(formData, "sightingId"));
  if (!sighting) return { errors: { form: "This sighting is no longer available." } };
  const [match] = await db
    .select({ id: tables.species.id })
    .from(tables.species)
    .where(eq(tables.species.slug, text(formData, "species")));
  if (!match) return { errors: { species: "Choose a species from the list." } };
  const reason = text(formData, "reason");
  if (reason.length > 500) return { errors: { reason: "Keep this under 500 characters." } };

  await db.transaction(async (tx) => {
    const values = { speciesId: match.id, reason: reason || null, createdAt: new Date() };
    await tx
      .insert(tables.identifications)
      .values({ id: newId(), sightingId: sighting.id, userId: viewer.id, ...values })
      .onConflictDoUpdate({
        target: [tables.identifications.sightingId, tables.identifications.userId],
        set: values,
      });
    await applyConsensus(tx, sighting.id);
  });
  refresh();
  return { ok: true };
}

export async function withdrawIdentification(formData: FormData) {
  const viewer = await getViewer();
  if (!viewer) return;
  const sightingId = text(formData, "sightingId");
  await db.transaction(async (tx) => {
    await tx
      .delete(tables.identifications)
      .where(
        and(
          eq(tables.identifications.sightingId, sightingId),
          eq(tables.identifications.userId, viewer.id),
        ),
      );
    await applyConsensus(tx, sightingId);
  });
  refresh();
}

export async function addComment(_previous: FormState, formData: FormData): Promise<FormState> {
  const viewer = await getViewer();
  if (!viewer) return { errors: { form: "Log in to comment." } };
  const body = text(formData, "body");
  if (!body) return { errors: { body: "Write something first." } };
  if (body.length > 2000) {
    return { errors: { body: "Keep comments under 2,000 characters." }, values: { body } };
  }
  const sighting = await findCommunitySighting(text(formData, "sightingId"));
  if (!sighting) return { errors: { form: "This sighting is no longer available." } };
  await db
    .insert(tables.comments)
    .values({ id: newId(), sightingId: sighting.id, userId: viewer.id, body });
  refresh();
  return { ok: true };
}

export async function deleteComment(formData: FormData) {
  const viewer = await getViewer();
  if (!viewer) return;
  await db
    .delete(tables.comments)
    .where(
      and(eq(tables.comments.id, text(formData, "id")), eq(tables.comments.userId, viewer.id)),
    );
  refresh();
}

// Reports --------------------------------------------------------------------

const reportSchema = z.object({
  reason: z.enum(REPORT_REASON_IDS, "Choose what’s wrong."),
  details: z
    .string()
    .min(5, "Tell us a little about what’s wrong, so we know what to look for.")
    .max(1000, "Keep it under 1,000 characters."),
});

/**
 * Anyone can report a sighting, logged in or not. Someone who reports the same sighting
 * again changes what they said, until the team has dealt with it.
 */
export async function reportSighting(_previous: FormState, formData: FormData): Promise<FormState> {
  const values = { reason: text(formData, "reason"), details: text(formData, "details") };
  const parsed = reportSchema.safeParse(values);
  if (!parsed.success) return { errors: fieldErrors(parsed.error), values };

  const { reports, sightings } = tables;
  const [sighting] = await db
    .select({ id: sightings.id, userId: sightings.userId })
    .from(sightings)
    .where(eq(sightings.id, text(formData, "sightingId")));
  if (!sighting) return { errors: { form: "This sighting has been removed." }, values };
  const viewer = await getViewer();
  if (viewer && sighting.userId === viewer.id) {
    return { errors: { form: "This is your own sighting. You can delete it instead." }, values };
  }
  if (!(await mayReport(viewer?.id ?? null))) {
    return {
      errors: { form: "You’ve sent a lot of reports. Wait an hour, then try again." },
      values,
    };
  }

  const [open] = viewer
    ? await db
        .select({ id: reports.id })
        .from(reports)
        .where(
          and(
            eq(reports.sightingId, sighting.id),
            eq(reports.userId, viewer.id),
            isNull(reports.resolvedAt),
          ),
        )
    : [];
  if (open) {
    await db.update(reports).set(parsed.data).where(eq(reports.id, open.id));
  } else {
    await db
      .insert(reports)
      .values({ id: newId(), sightingId: sighting.id, userId: viewer?.id ?? null, ...parsed.data });
  }
  return { ok: true };
}
