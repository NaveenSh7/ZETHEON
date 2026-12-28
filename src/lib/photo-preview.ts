/**
 * Most browsers can't show HEIC, the format iPhones save photos in. Those photos are still
 * sent as they are, so the server reads where and when they were taken; this only finds
 * something to show on the page meanwhile.
 */

/** HEIC or HEIF, by its type or, where the browser gives none, its name. */
export const isHeic = (file: File) =>
  /^image\/hei[cf]/i.test(file.type) || /\.hei[cf]$/i.test(file.name);

const browserShows = (file: File) =>
  new Promise<boolean>((resolve) => {
    const url = URL.createObjectURL(file);
    const image = new Image();
    image.onload = () => {
      URL.revokeObjectURL(url);
      resolve(image.naturalWidth > 0);
    };
    image.onerror = () => {
      URL.revokeObjectURL(url);
      resolve(false);
    };
    image.src = url;
  });

export class PreviewProblem extends Error {}

/** The photo itself if this browser can show it, otherwise a JPEG of it made by the server. */
export async function showablePhoto(file: File): Promise<Blob> {
  if (!isHeic(file) || (await browserShows(file))) return file;
  const body = new FormData();
  body.set("photo", file);
  const response = await fetch("/api/photo-preview", { method: "POST", body }).catch(() => {
    throw new PreviewProblem("We couldn’t reach Zetheon. Check your connection, then try again.");
  });
  if (!response.ok) {
    const answer = (await response.json().catch(() => null)) as { error?: string } | null;
    throw new PreviewProblem(answer?.error ?? "This photo couldn’t be shown here.");
  }
  return response.blob();
}
