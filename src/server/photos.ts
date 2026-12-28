import "server-only";
import { mkdir, readFile, unlink, writeFile } from "node:fs/promises";
import path from "node:path";
import { randomUUID } from "node:crypto";
import sharp from "sharp";
import { MAX_PHOTO_BYTES, MAX_PHOTO_LABEL, squareFor, type Focus } from "@/lib/identify";
import { decodeHeic } from "./heic";

const MAX_EDGE = 1800;
/** Large enough to crop into when someone taps a small animal. */
const MAX_IDENTIFY_EDGE = 2400;
/** The working copy a drawn box is cut from. */
const MAX_CROP_EDGE = 4000;
const MAX_PIXELS = 120_000_000;
/** "heif" is HEIC, from iPhones, and AVIF. */
const ALLOWED_FORMATS = new Set(["jpeg", "png", "webp", "heif"]);
const FILE_NAME = /^[0-9a-f-]{36}\.webp$/;

const uploadDir = () =>
  process.env.UPLOAD_DIR || path.join(/* turbopackIgnore: true */ process.cwd(), "data", "uploads");

const UNREADABLE = "That file couldn’t be read as a photo. Use a JPEG, PNG, WebP or HEIC image.";

export class PhotoError extends Error {}

/** The uploaded file's bytes, once it's known to be a photo we can use. */
export async function openPhoto(file: FormDataEntryValue | null): Promise<Buffer> {
  if (!(file instanceof File) || file.size === 0) throw new PhotoError("Choose a photo first.");
  if (file.size > MAX_PHOTO_BYTES) {
    throw new PhotoError(`That photo is over ${MAX_PHOTO_LABEL}. Choose a smaller one.`);
  }
  const photo = Buffer.from(await file.arrayBuffer());
  const metadata = await sharp(photo, { limitInputPixels: MAX_PIXELS })
    .metadata()
    .catch(() => undefined);
  if (!metadata?.format || !ALLOWED_FORMATS.has(metadata.format)) throw new PhotoError(UNREADABLE);
  // HEIC is decoded without the image library, which would otherwise enforce this.
  if (metadata.width * metadata.height > MAX_PIXELS) throw new PhotoError(UNREADABLE);
  return photo;
}

/**
 * The photo ready to resize, the right way up. HEIC from phones is compressed in a way the
 * image library can't read, so it's decoded separately; its metadata the library reads fine.
 */
async function load(photo: Buffer) {
  const { format, compression } = await sharp(photo).metadata();
  if (format === "heif" && compression === "hevc") {
    const { width, height, data } = await decodeHeic(photo);
    return sharp(Buffer.from(data.buffer, data.byteOffset, data.byteLength), {
      raw: { width, height, channels: 4 },
      limitInputPixels: MAX_PIXELS,
    }).removeAlpha();
  }
  return sharp(photo, { limitInputPixels: MAX_PIXELS }).rotate();
}

const shrink = async (photo: Buffer, edge: number) =>
  (await load(photo)).resize({
    width: edge,
    height: edge,
    fit: "inside",
    withoutEnlargement: true,
  });

/** The grey the AI uses for empty space, so filling out a square adds nothing to look at. */
const NEUTRAL = "#808080";

/**
 * A smaller copy for the AI. Like saved photos, it carries no metadata. With a box drawn,
 * it's just the square around that box, so the AI looks only there.
 */
export async function copyForIdentifier(photo: Buffer, focus: Focus | null = null) {
  try {
    if (!focus) {
      return await (await shrink(photo, MAX_IDENTIFY_EDGE)).jpeg({ quality: 92 }).toBuffer();
    }
    // Turned the right way up first, as the person saw it when drawing the box, and kept
    // big enough that a small bird in the box still has plenty of pixels.
    const { data, info } = await (
      await shrink(photo, MAX_CROP_EDGE)
    )
      .raw()
      .toBuffer({ resolveWithObject: true });
    const region = squareFor(focus, info.width, info.height);
    const side = Math.max(region.width, region.height);
    return await sharp(data, { raw: info })
      .extract(region)
      .resize({
        width: Math.min(side, MAX_IDENTIFY_EDGE),
        height: Math.min(side, MAX_IDENTIFY_EDGE),
        // A narrow photo can't give a whole square, so the rest is filled with grey.
        fit: "contain",
        background: NEUTRAL,
      })
      .jpeg({ quality: 92 })
      .toBuffer();
  } catch {
    throw new PhotoError(UNREADABLE);
  }
}

/**
 * Re-encodes an uploaded photo. Besides shrinking it, this drops all embedded
 * metadata, which often includes the GPS position where it was taken.
 */
export async function savePhoto(photo: Buffer) {
  const output = await shrink(photo, MAX_EDGE)
    .then((image) => image.webp({ quality: 82 }).toBuffer({ resolveWithObject: true }))
    .catch(() => {
      throw new PhotoError(UNREADABLE);
    });
  const name = `${randomUUID()}.webp`;
  await mkdir(uploadDir(), { recursive: true });
  await writeFile(path.join(uploadDir(), name), output.data);
  return { url: `/uploads/${name}`, width: output.info.width, height: output.info.height };
}

const AVATAR_EDGE = 400;

/** A square crop for a profile photo, also without metadata. */
export async function saveAvatar(photo: Buffer) {
  const output = await load(photo)
    .then((image) =>
      image
        .resize({ width: AVATAR_EDGE, height: AVATAR_EDGE, fit: "cover", position: "attention" })
        .webp({ quality: 82 })
        .toBuffer(),
    )
    .catch(() => {
      throw new PhotoError(UNREADABLE);
    });
  const name = `${randomUUID()}.webp`;
  await mkdir(uploadDir(), { recursive: true });
  await writeFile(path.join(uploadDir(), name), output);
  return `/uploads/${name}`;
}

const PREVIEW_EDGE = 1600;

/**
 * A JPEG to show in a browser that can't show the photo itself, as most can't show HEIC.
 * Like the other copies, it carries no metadata.
 */
export async function previewCopy(photo: Buffer) {
  return shrink(photo, PREVIEW_EDGE)
    .then((image) => image.jpeg({ quality: 85 }).toBuffer())
    .catch(() => {
      throw new PhotoError(UNREADABLE);
    });
}

export async function readPhoto(name: string) {
  if (!FILE_NAME.test(name)) return null;
  try {
    return await readFile(path.join(uploadDir(), name));
  } catch {
    return null;
  }
}

export async function deletePhoto(url: string) {
  const name = url.replace("/uploads/", "");
  if (FILE_NAME.test(name)) await unlink(path.join(uploadDir(), name)).catch(() => {});
}
