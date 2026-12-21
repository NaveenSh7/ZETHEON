import { connection } from "next/server";
import { mapData } from "@/server/queries";

export async function GET() {
  await connection();
  return Response.json(await mapData(), { headers: { "Cache-Control": "no-cache" } });
}
