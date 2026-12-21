import "server-only";
import { and, asc, eq, inArray } from "drizzle-orm";
import { db, tables } from "./db";
import { deletePhoto } from "./photos";
import { resolveConsensus } from "@/lib/consensus";
import { toApproximateLocation } from "@/lib/geo";
import { SURE } from "@/lib/identify";

export type Transaction = Parameters<Parameters<typeof db.transaction>[0]>[0];

/** An AI guess this likely is enough to keep a threatened species' location approximate. */
const PLAUSIBLE = 0.1;

/**
 * Recalculates a sighting's name, status and public location from its identifications.
 * A name an admin has checked stays put; only the location is worked out again.
 */
export async function applyConsensus(tx: Transaction, sightingId: string) {
  const { identifications, sightings, species } = tables;
  const [sighting] = await tx.select().from(sightings).where(eq(sightings.id, sightingId));
  if (!sighting || sighting.exactLat === null || sighting.exactLng === null) return;

  let named: { status: typeof sighting.status; speciesId: number | null; protect: boolean };
  if (sighting.status === "checked") {
    const [chosen] =
      sighting.speciesId === null
        ? []
        : await tx
            .select({ sensitive: species.sensitive })
            .from(species)
            .where(eq(species.id, sighting.speciesId));
    named = {
      status: "checked",
      speciesId: sighting.speciesId,
      protect: chosen?.sensitive ?? true,
    };
  } else {
    const votes = await tx
      .select({
        userId: identifications.userId,
        speciesId: identifications.speciesId,
        sensitive: species.sensitive,
      })
      .from(identifications)
      .innerJoin(species, eq(species.id, identifications.speciesId))
      .where(eq(identifications.sightingId, sightingId))
      .orderBy(asc(identifications.createdAt), asc(identifications.id));

    const guesses = (sighting.aiSuggestions ?? []).filter(({ chance }) => chance >= PLAUSIBLE);
    const protectedGuesses =
      guesses.length === 0
        ? []
        : await tx
            .select({ id: species.id })
            .from(species)
            .where(
              and(
                inArray(
                  species.id,
                  guesses.map((guess) => guess.speciesId),
                ),
                eq(species.sensitive, true),
              ),
            );
    const [best] = guesses;
    const result = resolveConsensus(votes, sighting.userId, {
      speciesId: best && best.chance >= SURE ? best.speciesId : null,
      sensitive: protectedGuesses.length > 0,
    });
    named = { status: result.status, speciesId: result.speciesId, protect: result.protectLocation };
  }

  const approximate = sighting.hideLocation || named.protect;
  const point = approximate
    ? toApproximateLocation(sighting.exactLat, sighting.exactLng)
    : { lat: sighting.exactLat, lng: sighting.exactLng };
  await tx
    .update(sightings)
    .set({
      status: named.status,
      speciesId: named.speciesId,
      approximate,
      publicLat: point.lat,
      publicLng: point.lng,
    })
    .where(eq(sightings.id, sightingId));
}

/**
 * Deletes sightings with everything attached to them (comments, suggestions, likes),
 * then their photo files. Returns how many were deleted.
 */
export async function removeSightings(ids: string[]) {
  if (ids.length === 0) return 0;
  const removed = await db
    .delete(tables.sightings)
    .where(inArray(tables.sightings.id, ids))
    .returning({ photoUrl: tables.sightings.photoUrl });
  // Only uploads are deleted; open records point at iNaturalist's copies.
  for (const { photoUrl } of removed) await deletePhoto(photoUrl);
  return removed.length;
}
