import type { NextRequest } from "next/server";
import { searchSpeciesNames } from "@/server/queries";

/** Names for the species pickers, as someone types. */
export async function GET(request: NextRequest) {
  const q = (request.nextUrl.searchParams.get("q") ?? "").slice(0, 80);
  return Response.json(await searchSpeciesNames(q));
}
