import "server-only";
import { z } from "zod";
import { FOCUS_SIZE, type Focus } from "@/lib/identify";

/** Talks to the identifier service in /identifier, which runs the AI model. */

const url = () => process.env.IDENTIFIER_URL || "http://127.0.0.1:8787";
const headers = (): HeadersInit =>
  process.env.IDENTIFIER_KEY ? { Authorization: `Bearer ${process.env.IDENTIFIER_KEY}` } : {};

const answerSchema = z.object({
  isWildlife: z.boolean(),
  genus: z.object({ name: z.string(), chance: z.number() }),
  species: z.array(
    z.object({
      taxonId: z.number(),
      chance: z.number(),
      recordsInState: z.number().nullable(),
    }),
  ),
});

export type IdentifierAnswer = z.infer<typeof answerSchema>;

/** Long enough for a server that has been asleep to wake up and load the model. */
const PATIENCE_MS = 90_000;

/** The AI's answer, or null if it can't be reached. */
export async function askIdentifier(
  photo: Buffer,
  { state, focus }: { state: string | null; focus: Focus | null },
): Promise<IdentifierAnswer | null> {
  const query = new URLSearchParams();
  if (state) query.set("state", state);
  if (focus) query.set("focus", `${focus.x},${focus.y},${FOCUS_SIZE}`);
  try {
    const response = await fetch(`${url()}/identify?${query}`, {
      method: "POST",
      headers: headers(),
      body: new Uint8Array(photo),
      signal: AbortSignal.timeout(PATIENCE_MS),
    });
    if (!response.ok) throw new Error(`The identifier answered ${response.status}`);
    return answerSchema.parse(await response.json());
  } catch (error) {
    console.error("Couldn't identify a photo:", error instanceof Error ? error.message : error);
    return null;
  }
}

/** Starts a sleeping identifier, so it's ready by the time someone has picked a photo. */
export async function wakeIdentifier() {
  try {
    const response = await fetch(`${url()}/health`, {
      headers: headers(),
      signal: AbortSignal.timeout(PATIENCE_MS),
    });
    return response.ok;
  } catch {
    return false;
  }
}
