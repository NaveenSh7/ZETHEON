export type Vote = { userId: string; speciesId: number; sensitive: boolean };

/** The AI's leading guess, if it was sure enough to name one. */
export type AiName = { speciesId: number | null; sensitive: boolean };

export type Consensus = {
  status: "needs_id" | "ai" | "suggested" | "agreed";
  speciesId: number | null;
  /** True when the public location has to stay approximate. */
  protectLocation: boolean;
};

const MIN_AGREEING = 2;
const AGREEMENT_SHARE = 2 / 3;

/**
 * Works out what a sighting should be called from everyone's identifications.
 *
 * @param votes one per person, oldest first
 * @param ownerId who posted the sighting; their choice breaks ties
 * @param ai what the AI suggested. It only names a sighting until a person does.
 */
export function resolveConsensus(
  votes: Vote[],
  ownerId: string | null,
  ai: AiName | null = null,
): Consensus {
  if (votes.length === 0) {
    // It could turn out to be anything, so keep the location approximate for now.
    // The AI makes bad mistakes too often to be trusted with that.
    return ai?.speciesId
      ? { status: "ai", speciesId: ai.speciesId, protectLocation: true }
      : { status: "needs_id", speciesId: null, protectLocation: true };
  }

  const counts = new Map<number, number>();
  for (const vote of votes) counts.set(vote.speciesId, (counts.get(vote.speciesId) ?? 0) + 1);
  const highest = Math.max(...counts.values());
  const leaders = [...counts].filter(([, count]) => count === highest).map(([id]) => id);

  const ownersChoice = votes.find((vote) => vote.userId === ownerId)?.speciesId;
  const speciesId =
    ownersChoice !== undefined && leaders.includes(ownersChoice) ? ownersChoice : leaders[0];

  const agreed = highest >= MIN_AGREEING && highest / votes.length > AGREEMENT_SHARE;
  return {
    status: agreed ? "agreed" : "suggested",
    speciesId,
    // One suggestion of a sensitive species is enough to protect the location. A
    // stranger's suggestion is never enough to reveal it: otherwise anyone could
    // expose an unidentified tiger by calling it a sparrow.
    // If the AI sees a tiger, one person calling it a cat isn't enough either.
    protectLocation:
      votes.some((vote) => vote.sensitive) ||
      !(agreed || ownersChoice !== undefined) ||
      (!agreed && ai !== null && ai.sensitive),
  };
}
