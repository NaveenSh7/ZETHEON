import type { NextRequest } from "next/server";
import { sightingPreviews } from "@/server/queries";

const MAX_IDS = 24;

/** Short previews for the sightings someone has selected on the map. */
export async function GET(request: NextRequest) {
  const ids = (request.nextUrl.searchParams.get("ids") ?? "")
    .split(",")
    .filter((id) => /^[\w-]{1,64}$/.test(id))
    .slice(0, MAX_IDS);
  return Response.json(ids.length > 0 ? await sightingPreviews(ids) : []);
}
