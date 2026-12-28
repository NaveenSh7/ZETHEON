import { openPhoto, PhotoError, previewCopy } from "@/server/photos";
import { mayPreview } from "@/server/rate-limit";

const refuse = (error: string, status: number) => Response.json({ error }, { status });

/**
 * A JPEG of a photo for a browser that can't show it, as most can't show HEIC from iPhones.
 * The photo itself is sent again when it's identified or added, so nothing is kept here.
 */
export async function POST(request: Request) {
  if (!(await mayPreview())) {
    return refuse("That’s a lot of photos at once. Wait a few minutes, then try again.", 429);
  }
  let form: FormData;
  try {
    form = await request.formData();
  } catch {
    return refuse("The photo didn’t arrive in one piece. Try again.", 400);
  }
  try {
    const preview = await previewCopy(await openPhoto(form.get("photo")));
    return new Response(new Uint8Array(preview), {
      headers: { "Content-Type": "image/jpeg", "Cache-Control": "no-store" },
    });
  } catch (error) {
    if (error instanceof PhotoError) return refuse(error.message, 422);
    throw error;
  }
}
