import "server-only";
import { mkdir, readFile, unlink, writeFile } from "node:fs/promises";
import path from "node:path";
import { randomUUID } from "node:crypto";
import sharp from "sharp";
import { MAX_PHOTO_BYTES, MAX_PHOTO_LABEL } from "@/lib/identify";

const MAX_EDGE = 1800;
/** Large enough to crop into when someone taps a small animal. */
const MAX_IDENTIFY_EDGE = 2400;
const MAX_PIXELS = 120_000_000;
const ALLOWED_FORMATS = new Set(["jpeg", "png", "webp"]);
const FILE_NAME = /^[0-9a-f-]{36}\.webp$/;

const uploadDir = () =>
  process.env.UPLOAD_DIR || path.join(/* turbopackIgnore: true */ process.cwd(), "data", "uploads");

const UNREADABLE = "That file couldn’t be read as a photo. Use a JPEG, PNG or WebP image.";

export class PhotoError extends Error {}

/** The uploaded file's bytes, once it's known to be a photo we can use. */
export async function openPhoto(file: FormDataEntryValue | null): Promise<Buffer> {
  if (!(file instanceof File) || file.size === 0) throw new PhotoError("Choose a photo first.");
  if (file.size > MAX_PHOTO_BYTES) {
    throw new PhotoError(`That photo is over ${MAX_PHOTO_LABEL}. Choose a smaller one.`);
  }
  const photo = Buffer.from(await file.arrayBuffer());
  const format = await sharp(photo, { limitInputPixels: MAX_PIXELS })
    .metadata()
    .then((metadata) => metadata.format)
    .catch(() => undefined);
  if (!format || !ALLOWED_FORMATS.has(format)) throw new PhotoError(UNREADABLE);
  return photo;
}

const shrink = (photo: Buffer, edge: number) =>
  sharp(photo, { limitInputPixels: MAX_PIXELS })
    .rotate()
    .resize({ width: edge, height: edge, fit: "inside", withoutEnlargement: true });

/** A smaller copy for the AI. Like saved photos, it carries no metadata. */
export async function copyForIdentifier(photo: Buffer) {
  return shrink(photo, MAX_IDENTIFY_EDGE)
    .jpeg({ quality: 92 })
    .toBuffer()
    .catch(() => {
      throw new PhotoError(UNREADABLE);
    });
}

/**
 * Re-encodes an uploaded photo. Besides shrinking it, this drops all embedded
 * metadata, which often includes the GPS position where it was taken.
 */
export async function savePhoto(photo: Buffer) {
  const output = await shrink(photo, MAX_EDGE)
    .webp({ quality: 82 })
    .toBuffer({ resolveWithObject: true })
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
  const output = await sharp(photo, { limitInputPixels: MAX_PIXELS })
    .rotate()
    .resize({ width: AVATAR_EDGE, height: AVATAR_EDGE, fit: "cover", position: "attention" })
    .webp({ quality: 82 })
    .toBuffer()
    .catch(() => {
      throw new PhotoError(UNREADABLE);
    });
  const name = `${randomUUID()}.webp`;
  await mkdir(uploadDir(), { recursive: true });
  await writeFile(path.join(uploadDir(), name), output);
  return `/uploads/${name}`;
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
