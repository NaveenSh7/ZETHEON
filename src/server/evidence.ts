import "server-only";
import { createHash, createHmac, randomBytes, timingSafeEqual } from "node:crypto";
import exifReader from "exif-reader";
import { eq } from "drizzle-orm";
import sharp from "sharp";
import { z } from "zod";
import { db, tables } from "./db";
import { findState } from "./states";
import { isWithinIndiaBounds } from "@/lib/geo";
import { todayInIndia } from "@/lib/records";

/**
 * Where and when a photo was taken, and how we know.
 *
 * This is evidence, not proof. The data in a photo can be edited, and a device
 * can report a false location, so the site says where each fact came from and
 * never that it has been verified.
 */

/** Cameras forget the date when their battery dies, and start again at 1970, 1980 or 2000. */
const EARLIEST_CAMERA_DATE = "2000-01-02";

export type CameraData = {
  point: { lat: number; lng: number } | null;
  date: string | null;
  /** Photos taken in Zetheon never have any camera data in them. */
  found: boolean;
};

function toDegrees(parts: unknown, ref: unknown, negative: string) {
  if (!Array.isArray(parts) || parts.length < 3) return null;
  const [degrees, minutes, seconds] = parts.map(Number);
  const value = degrees + minutes / 60 + seconds / 3600;
  if (!Number.isFinite(value)) return null;
  return String(ref).toUpperCase().startsWith(negative) ? -value : value;
}

/**
 * XMP writes a coordinate as "12,58,12N" or "12,58.2N". Some apps and editors keep the
 * location only there.
 */
function xmpDegrees(xmp: string, name: string) {
  const match =
    xmp.match(new RegExp(`exif:${name}="([^"]+)"`)) ??
    xmp.match(new RegExp(`<exif:${name}>([^<]+)</exif:${name}>`));
  const parts = match?.[1]
    .trim()
    .match(/^(\d+(?:\.\d+)?),(\d+(?:\.\d+)?)(?:,(\d+(?:\.\d+)?))?\s*([NSEW])$/i);
  if (!parts) return null;
  const value = Number(parts[1]) + Number(parts[2]) / 60 + Number(parts[3] ?? 0) / 3600;
  return /[SW]/i.test(parts[4]) ? -value : value;
}

function xmpDate(xmp: string) {
  for (const name of ["exif:DateTimeOriginal", "photoshop:DateCreated", "xmp:CreateDate"]) {
    const match =
      xmp.match(new RegExp(`${name}="(\\d{4}-\\d{2}-\\d{2})`)) ??
      xmp.match(new RegExp(`<${name}>(\\d{4}-\\d{2}-\\d{2})`));
    if (match) return match[1];
  }
  return null;
}

export async function readCameraData(photo: Buffer): Promise<CameraData> {
  const nothing: CameraData = { point: null, date: null, found: false };
  try {
    const { exif, xmp: xmpData } = await sharp(photo).metadata();
    if (!exif && !xmpData) return nothing;
    const { GPSInfo: gps, Photo: details } = exif ? exifReader(exif) : {};
    const xmp = xmpData?.toString("utf8") ?? "";

    // The camera data first, then XMP for photos whose app only wrote it there.
    const lat =
      toDegrees(gps?.GPSLatitude, gps?.GPSLatitudeRef, "S") ?? xmpDegrees(xmp, "GPSLatitude");
    const lng =
      toDegrees(gps?.GPSLongitude, gps?.GPSLongitudeRef, "W") ?? xmpDegrees(xmp, "GPSLongitude");
    const valid =
      lat !== null &&
      lng !== null &&
      Math.abs(lat) <= 90 &&
      Math.abs(lng) <= 180 &&
      // Some phones write zeros when they have no fix.
      !(lat === 0 && lng === 0);

    // The time on the camera's own clock, which is the local date where it was taken.
    const taken = details?.DateTimeOriginal;
    const date =
      taken instanceof Date && !Number.isNaN(taken.getTime())
        ? taken.toISOString().slice(0, 10)
        : xmpDate(xmp);
    return {
      point: valid ? { lat: Number(lat.toFixed(5)), lng: Number(lng.toFixed(5)) } : null,
      date: date && date >= EARLIEST_CAMERA_DATE && date <= todayInIndia() ? date : null,
      found: Boolean(gps || details || lat !== null || xmpDate(xmp)),
    };
  } catch {
    return nothing;
  }
}

/** The state a point is in, or null if it's outside India. */
export function stateAt(lat: number, lng: number) {
  return isWithinIndiaBounds(lat, lng) ? findState(lat, lng) : null;
}

export const hashPhoto = (photo: Buffer) => createHash("sha256").update(photo).digest("hex");

// Tickets --------------------------------------------------------------------

/**
 * Identifying a photo needs no account, so nothing about it is stored. Instead
 * the visitor is handed the result with a signature. If they add the photo to
 * the map later, the signature shows that the evidence and the AI's suggestions
 * are the ones we gave out for that exact file.
 */
const ticketSchema = z.object({
  photo: z.string(),
  /** [species id, chance], most likely first. */
  ai: z.array(z.tuple([z.number(), z.number()])),
  place: z
    .object({ evidence: z.enum(["live", "photo"]), lat: z.number(), lng: z.number() })
    .nullable(),
  date: z.object({ evidence: z.enum(["live", "photo"]), value: z.string() }).nullable(),
  expires: z.number(),
});

export type Ticket = z.infer<typeof ticketSchema>;

const TICKET_HOURS = 24;
const SECRET_KEY = "ticket-secret";
let secret: Promise<string> | undefined;

async function loadSecret() {
  const { meta } = tables;
  // Made once and kept in the database, so every server signs the same way.
  await db
    .insert(meta)
    .values({ key: SECRET_KEY, value: randomBytes(32).toString("base64url") })
    .onConflictDoNothing();
  const [row] = await db.select().from(meta).where(eq(meta.key, SECRET_KEY));
  return row.value;
}

async function sign(body: string) {
  secret ??= loadSecret().catch((error) => {
    secret = undefined;
    throw error;
  });
  return createHmac("sha256", await secret)
    .update(body)
    .digest();
}

export async function writeTicket(ticket: Omit<Ticket, "expires">) {
  const expires = Date.now() + TICKET_HOURS * 3_600_000;
  const body = Buffer.from(JSON.stringify({ ...ticket, expires })).toString("base64url");
  return `${body}.${(await sign(body)).toString("base64url")}`;
}

/** The ticket's contents, or null if it's forged, expired or for another photo. */
export async function readTicket(value: unknown, photoHash: string): Promise<Ticket | null> {
  if (typeof value !== "string" || value.length > 4000) return null;
  const [body, signature] = value.split(".");
  if (!body || !signature) return null;
  const expected = await sign(body);
  const given = Buffer.from(signature, "base64url");
  if (given.length !== expected.length || !timingSafeEqual(given, expected)) return null;
  const ticket = ticketSchema.parse(JSON.parse(Buffer.from(body, "base64url").toString("utf8")));
  return ticket.photo === photoHash && ticket.expires > Date.now() ? ticket : null;
}
