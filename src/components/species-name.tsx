/** Species without a common name go by their scientific one, which is always in the serif. */
export function SpeciesName({ common, scientific }: { common: string; scientific: string }) {
  return common === scientific ? <span className="binomial">{scientific}</span> : common;
}
