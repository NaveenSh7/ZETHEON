"use server";

import { and, eq, inArray, isNull, ne } from "drizzle-orm";
import { notFound, redirect } from "next/navigation";
import { refresh } from "next/cache";
import { z } from "zod";
import type { FormState } from "./actions";
import {
  getAdminAccess,
  lockAdmin,
  passwordMatches,
  requireAdminAction,
  safeAdminPath,
  unlockAdmin,
} from "./admin";
import { clearFailures, isLockedOut, recordFailure } from "./auth";
import { db, tables } from "./db";
import { stateAt } from "./evidence";
import { deletePhoto } from "./photos";
import { applyConsensus, removeSightings } from "./sightings";
import { toApproximateLocation } from "@/lib/geo";
import { todayInIndia } from "@/lib/records";
import { HIDE_REASON_MAX } from "@/lib/reports";

const { comments, identifications, reports, sessions, sightings, species, users } = tables;

const text = (formData: FormData, name: string) => {
  const value = formData.get(name);
  return typeof value === "string" ? value.trim() : "";
};

// Getting in -----------------------------------------------------------------

export async function unlockAdminPages(
  _previous: FormState,
  formData: FormData,
): Promise<FormState> {
  const access = await getAdminAccess();
  if (!access.viewer) redirect("/login?next=/admin");
  if (!access.allowed) notFound();
  const key = `admin:${access.viewer.id}`;
  if (isLockedOut(key)) {
    return { errors: { password: "Too many wrong passwords. Wait 10 minutes, then try again." } };
  }
  if (!passwordMatches(String(formData.get("password") ?? ""))) {
    recordFailure(key);
    return { errors: { password: "That isn’t the admin password." } };
  }
  clearFailures(key);
  await unlockAdmin(access.viewer.id);
  redirect(safeAdminPath(formData.get("next")));
}

export async function lockAdminPages() {
  await lockAdmin();
  redirect("/");
}

// Sightings ------------------------------------------------------------------

/** The sightings ticked in a list, or the one being looked at. */
const chosenIds = (formData: FormData) =>
  formData
    .getAll("ids")
    .filter((id): id is string => typeof id === "string" && id.length > 0)
    .slice(0, 500);

/** Goes back to where the form said, or stays and shows the change. */
function afterwards(formData: FormData) {
  const then = formData.get("then");
  if (then) redirect(safeAdminPath(then));
  refresh();
}

/** Deletes the sightings ticked in a list, or the one being edited. */
export async function adminDeleteSightings(formData: FormData) {
  await requireAdminAction();
  await removeSightings(chosenIds(formData));
  afterwards(formData);
}

/**
 * Takes sightings off the site without deleting anything. Their open reports count as
 * dealt with, since hiding is what the team decided to do about them.
 */
export async function adminHideSightings(formData: FormData) {
  const admin = await requireAdminAction();
  const ids = chosenIds(formData);
  const reason = text(formData, "reason").slice(0, HIDE_REASON_MAX) || null;
  if (ids.length > 0) {
    const now = new Date();
    await db
      .update(sightings)
      .set({ hiddenAt: now, hiddenBy: admin.id, hiddenReason: reason })
      .where(and(inArray(sightings.id, ids), isNull(sightings.hiddenAt)));
    await db
      .update(reports)
      .set({ resolvedAt: now, resolvedBy: admin.id })
      .where(and(inArray(reports.sightingId, ids), isNull(reports.resolvedAt)));
  }
  afterwards(formData);
}

/** Puts hidden sightings back on the site, just as they were. */
export async function adminShowSightings(formData: FormData) {
  await requireAdminAction();
  const ids = chosenIds(formData);
  if (ids.length > 0) {
    await db
      .update(sightings)
      .set({ hiddenAt: null, hiddenBy: null, hiddenReason: null })
      .where(inArray(sightings.id, ids));
  }
  afterwards(formData);
}

const editSchema = z.object({
  observedOn: z.iso
    .date("Choose the date it was seen.")
    .refine((date) => date <= todayInIndia(), "The date can't be in the future.")
    .refine((date) => date >= "1950-01-01", "Choose a date after 1950."),
  ownName: z.string().max(60, "Keep their name for it under 60 characters."),
  notes: z.string().max(2000, "Keep the notes under 2,000 characters."),
});

export async function adminSaveSighting(
  _previous: FormState,
  formData: FormData,
): Promise<FormState> {
  await requireAdminAction();
  const [sighting] = await db
    .select()
    .from(sightings)
    .where(eq(sightings.id, text(formData, "id")));
  if (!sighting) return { errors: { form: "This sighting has been deleted." } };
  const community = sighting.source === "community";

  const errors: Record<string, string> = {};
  const parsed = editSchema.safeParse({
    observedOn: text(formData, "observedOn"),
    ownName: text(formData, "ownName"),
    notes: text(formData, "notes"),
  });
  if (!parsed.success) {
    for (const issue of parsed.error.issues) errors[String(issue.path[0])] ??= issue.message;
  }

  // The name: set by hand, or left to people's suggestions.
  const setName = !community || text(formData, "nameMode") === "set";
  let chosen: { id: number; sensitive: boolean } | undefined;
  if (setName) {
    const slug = text(formData, "species");
    if (!slug) {
      errors.species = "Choose a species.";
    } else {
      [chosen] = await db
        .select({ id: species.id, sensitive: species.sensitive })
        .from(species)
        .where(eq(species.slug, slug));
      if (!chosen) errors.species = "Choose a species from the list.";
    }
  }

  // The place, for sightings shared here. Open records keep iNaturalist's.
  let place: { lat: number; lng: number; state: string } | null = null;
  if (community && text(formData, "lat") && text(formData, "lng")) {
    const lat = Number(text(formData, "lat"));
    const lng = Number(text(formData, "lng"));
    const state = Number.isFinite(lat) && Number.isFinite(lng) ? stateAt(lat, lng) : null;
    if (!state) errors.location = "That point is outside India. Choose a place in India.";
    else if (lat !== sighting.exactLat || lng !== sighting.exactLng) place = { lat, lng, state };
  }

  if (Object.keys(errors).length > 0 || !parsed.success) return { errors };

  const { observedOn, ownName, notes } = parsed.data;
  const dateChanged = observedOn !== sighting.observedOn;
  const update: Partial<typeof sightings.$inferInsert> = {
    observedOn,
    month: Number(observedOn.slice(5, 7)),
    notes: notes || null,
  };
  // Open records have no own name, and their form has no field for one.
  if (community) update.ownName = ownName || null;
  // What was changed here no longer comes from the camera.
  if (community && dateChanged) update.dateEvidence = "hand";
  if (place) {
    Object.assign(update, {
      exactLat: place.lat,
      exactLng: place.lng,
      state: place.state,
      placeEvidence: "hand",
    });
  }
  if (community) update.hideLocation = formData.get("hideLocation") === "on";

  if (chosen) {
    update.speciesId = chosen.id;
    update.status = "checked";
    // Open records have no private location; blur the public one for a protected species.
    if (!community && chosen.sensitive && !sighting.approximate) {
      const point = toApproximateLocation(sighting.publicLat, sighting.publicLng);
      Object.assign(update, { approximate: true, publicLat: point.lat, publicLng: point.lng });
    }
  } else if (community && sighting.status === "checked") {
    // Hand the name back to people's suggestions; applyConsensus works it out.
    update.status = "needs_id";
  }

  await db.transaction(async (tx) => {
    await tx.update(sightings).set(update).where(eq(sightings.id, sighting.id));
    if (community) await applyConsensus(tx, sighting.id);
  });
  refresh();
  return { ok: true };
}

/** Removes one person's suggested name from a sighting. */
export async function adminRemoveSuggestion(formData: FormData) {
  await requireAdminAction();
  const [removed] = await db
    .delete(identifications)
    .where(eq(identifications.id, text(formData, "id")))
    .returning({ sightingId: identifications.sightingId });
  if (removed) await db.transaction((tx) => applyConsensus(tx, removed.sightingId));
  refresh();
}

export async function adminDeleteComment(formData: FormData) {
  await requireAdminAction();
  await db.delete(comments).where(eq(comments.id, text(formData, "id")));
  refresh();
}

// Communities ----------------------------------------------------------------

/** Deletes a community with its members, posts and their comments. */
export async function adminDeleteCommunity(formData: FormData) {
  await requireAdminAction();
  await db.delete(tables.communities).where(eq(tables.communities.id, text(formData, "id")));
  refresh();
}

// Reports --------------------------------------------------------------------

/** Marks one report, or every open report on a sighting, as dealt with. */
export async function adminResolveReports(formData: FormData) {
  const admin = await requireAdminAction();
  const id = text(formData, "id");
  const sightingId = text(formData, "sightingId");
  if (!id && !sightingId) return;
  await db
    .update(reports)
    .set({ resolvedAt: new Date(), resolvedBy: admin.id })
    .where(
      and(id ? eq(reports.id, id) : eq(reports.sightingId, sightingId), isNull(reports.resolvedAt)),
    );
  refresh();
}

/** Puts a report back on the open list. */
export async function adminReopenReport(formData: FormData) {
  await requireAdminAction();
  const [report] = await db
    .select({ sightingId: reports.sightingId, userId: reports.userId })
    .from(reports)
    .where(eq(reports.id, text(formData, "id")));
  if (!report) return;
  // A person can only have one open report on a sighting. If they've sent a newer one,
  // that one is already open.
  if (report.userId) {
    const [newer] = await db
      .select({ id: reports.id })
      .from(reports)
      .where(
        and(
          eq(reports.sightingId, report.sightingId),
          eq(reports.userId, report.userId),
          isNull(reports.resolvedAt),
        ),
      );
    if (newer) {
      refresh();
      return;
    }
  }
  await db
    .update(reports)
    .set({ resolvedAt: null, resolvedBy: null })
    .where(eq(reports.id, text(formData, "id")));
  refresh();
}

// People ---------------------------------------------------------------------

/** Takes down a profile photo or intro that shouldn't be there. */
export async function adminClearProfile(formData: FormData) {
  await requireAdminAction();
  const id = text(formData, "userId");
  const part = text(formData, "part");
  if (part === "avatar") {
    const [before] = await db
      .select({ avatarUrl: users.avatarUrl })
      .from(users)
      .where(eq(users.id, id));
    await db.update(users).set({ avatarUrl: null }).where(eq(users.id, id));
    if (before?.avatarUrl) await deletePhoto(before.avatarUrl);
  } else if (part === "bio") {
    await db.update(users).set({ bio: null }).where(eq(users.id, id));
  }
  refresh();
}

/** Logs someone out on every device, for a stolen phone or a shared computer. */
export async function adminLogOutEverywhere(formData: FormData) {
  const admin = await requireAdminAction();
  const id = text(formData, "userId");
  // Admins log themselves out from the account menu instead.
  if (id === admin.id) return;
  await db.delete(sessions).where(eq(sessions.userId, id));
  refresh();
}

/**
 * Deletes an account with everything the person shared. Names they suggested on
 * other people's sightings go too, so those sightings are worked out again.
 */
export async function adminDeletePerson(formData: FormData) {
  const admin = await requireAdminAction();
  const id = text(formData, "userId");
  if (!id || id === admin.id) return;

  const [person] = await db
    .select({ avatarUrl: users.avatarUrl })
    .from(users)
    .where(eq(users.id, id));
  if (!person) redirect("/admin/people");
  const [own, voted] = await Promise.all([
    db.select({ photoUrl: sightings.photoUrl }).from(sightings).where(eq(sightings.userId, id)),
    db
      .selectDistinct({ id: identifications.sightingId })
      .from(identifications)
      .innerJoin(sightings, eq(sightings.id, identifications.sightingId))
      .where(and(eq(identifications.userId, id), ne(sightings.userId, id))),
  ]);

  // Sightings, suggestions, comments, likes and logins go with the account.
  await db.delete(users).where(eq(users.id, id));
  for (const { photoUrl } of own) await deletePhoto(photoUrl);
  if (person.avatarUrl) await deletePhoto(person.avatarUrl);
  const affected = voted.map((row) => row.id);
  if (affected.length > 0) {
    const still = await db
      .select({ id: sightings.id })
      .from(sightings)
      .where(inArray(sightings.id, affected));
    await db.transaction(async (tx) => {
      for (const row of still) await applyConsensus(tx, row.id);
    });
  }
  redirect("/admin/people");
}
