import { readPhoto } from "@/server/photos";

export async function GET(_request: Request, context: RouteContext<"/uploads/[name]">) {
  const { name } = await context.params;
  const photo = await readPhoto(name);
  if (!photo) return new Response("Photo not found", { status: 404 });
  return new Response(new Uint8Array(photo), {
    headers: {
      "Content-Type": "image/webp",
      "Content-Security-Policy": "default-src 'none'",
      "X-Content-Type-Options": "nosniff",
      // Names are random and never reused, but a deleted photo should disappear soon.
      "Cache-Control": "public, max-age=3600",
    },
  });
}
