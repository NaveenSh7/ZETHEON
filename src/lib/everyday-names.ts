/**
 * Everyday words for animals whose names in the species list people wouldn't guess: breeds
 * ("husky"), young ones ("kitten"), the word most people use ("peacock", "cow") and common
 * Hindi words in English letters. Only where searching the list's own names finds nothing
 * useful: "goat" or "guinea pig" already find theirs.
 */
const EVERYDAY: [scientificName: string, words: string][] = [
  [
    "Canis familiaris",
    "dog doggy puppy pup husky labrador lab retriever shepherd alsatian pug beagle pomeranian dachshund doberman rottweiler spitz dalmatian boxer chihuahua shihtzu poodle bulldog terrier indie pariah kutta kutte",
  ],
  ["Felis catus", "cat kitten kitty persian siamese billi"],
  ["Bos taurus", "cow calf bull bullock ox cattle zebu gir sahiwal gai gaay gaai"],
  ["Bubalus bubalis", "buffalo bhains bhainsa murrah"],
  ["Capra hircus", "goat bakri bakra"],
  ["Ovis aries", "sheep lamb ram ewe bhed"],
  ["Equus caballus", "horse pony foal mare stallion ghoda ghodi"],
  ["Equus asinus", "donkey gadha"],
  ["Gallus gallus domesticus", "chicken hen rooster cock chick murga murgi"],
  ["Columba livia", "pigeon kabutar"],
  ["Pavo cristatus", "peacock peahen peafowl mor"],
  ["Psittacula krameri", "parrot parakeet tota"],
  ["Acridotheres tristis", "mynah maina"],
  ["Melopsittacus undulatus", "budgie"],
  ["Macaca mulatta", "monkey bandar"],
  ["Macaca radiata", "monkey bandar"],
  ["Semnopithecus entellus", "monkey hanuman bandar"],
  ["Axis axis", "deer hiran"],
  ["Rusa unicolor", "deer sambhar hiran"],
  ["Oryctolagus cuniculus", "rabbit bunny khargosh"],
];

/** Words that say what kind of one it is, not what it is: "black cat", "German shepherd". */
const DESCRIBING = new Set(
  "a an the my our baby little small young cute pet stray street indian desi black white brown grey gray golden german spotted".split(
    " ",
  ),
);

const species = EVERYDAY.map(([name, words]) => ({ name, words: words.split(" ") }));

/** "puppies" and "dogs" fit "puppy" and "dog". */
const forms = (word: string) => [
  word,
  word.replace(/ies$/, "y"),
  word.replace(/es$/, ""),
  word.replace(/s$/, ""),
];

/** A whole word, or from 4 letters the start of one, so it works while someone is typing. */
const fits = (typed: string, word: string) =>
  forms(typed).some((form) => form === word || (form.length >= 4 && word.startsWith(form)));

/**
 * The scientific names of the species that what someone typed means in everyday words.
 * Every word must fit, apart from describing ones, so "hen harrier" doesn't find chickens.
 */
export function everydaySpecies(query: string): string[] {
  const typed = query
    .toLowerCase()
    .split(/[^a-z]+/)
    .filter(Boolean)
    .slice(0, 6);
  const naming = typed.filter((word) => !DESCRIBING.has(word));
  if (naming.length === 0) {
    // "black", or "German" half way to "German shepherd": only describing words so far.
    return [];
  }
  return species
    .filter(({ words }) => naming.every((typed) => words.some((word) => fits(typed, word))))
    .map(({ name }) => name);
}
