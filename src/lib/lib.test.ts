import assert from "node:assert/strict";
import { test } from "node:test";
import { resolveConsensus, type Vote } from "./consensus";
import { toApproximateLocation } from "./geo";
import { judge, squareFor, toFocus } from "./identify";
import { safeNextPath } from "./paths";
import { isHeic } from "./photo-preview";
import { everydaySpecies } from "./everyday-names";
import { describeEvidence, sightingName, type Evidence } from "./records";

const SPARROW = 1;
const MYNA = 2;
const TIGER = 3;
const vote = (userId: string, speciesId: number): Vote => ({
  userId,
  speciesId,
  sensitive: speciesId === TIGER,
});

test("a sighting with no identifications needs one and stays approximate", () => {
  assert.deepEqual(resolveConsensus([], "owner"), {
    status: "needs_id",
    speciesId: null,
    protectLocation: true,
  });
});

test("the owner naming a common species publishes the location", () => {
  assert.deepEqual(resolveConsensus([vote("owner", SPARROW)], "owner"), {
    status: "suggested",
    speciesId: SPARROW,
    protectLocation: false,
  });
});

test("one stranger's suggestion never reveals the location", () => {
  const result = resolveConsensus([vote("stranger", SPARROW)], "owner");
  assert.equal(result.speciesId, SPARROW);
  assert.equal(result.protectLocation, true);
});

test("one suggestion of a sensitive species protects the location", () => {
  const result = resolveConsensus(
    [vote("owner", SPARROW), vote("a", SPARROW), vote("b", SPARROW), vote("c", TIGER)],
    "owner",
  );
  assert.equal(result.status, "agreed");
  assert.equal(result.protectLocation, true);
});

test("agreement needs two people and more than two thirds", () => {
  const status = (...votes: Vote[]) => resolveConsensus(votes, "owner").status;
  assert.equal(status(vote("owner", SPARROW), vote("a", SPARROW)), "agreed");
  assert.equal(status(vote("owner", SPARROW), vote("a", MYNA)), "suggested");
  assert.equal(status(vote("owner", SPARROW), vote("a", SPARROW), vote("b", MYNA)), "suggested");
  assert.equal(
    status(vote("owner", SPARROW), vote("a", SPARROW), vote("b", SPARROW), vote("c", MYNA)),
    "agreed",
  );
});

test("ties go to the owner's choice, then the earliest suggestion", () => {
  assert.equal(
    resolveConsensus([vote("a", MYNA), vote("owner", SPARROW)], "owner").speciesId,
    SPARROW,
  );
  assert.equal(resolveConsensus([vote("a", MYNA), vote("b", SPARROW)], "owner").speciesId, MYNA);
});

test("approximate locations are fixed for a whole cell and stay near the truth", () => {
  const a = toApproximateLocation(26.011, 76.401);
  assert.deepEqual(toApproximateLocation(26.189, 76.599), a);
  assert.deepEqual(a, { lat: 26.1, lng: 76.5 });
  assert.deepEqual(toApproximateLocation(a.lat, a.lng), a);
});

test("only same-site paths are allowed after signing in", () => {
  assert.equal(safeNextPath("/sightings/new?x=1"), "/sightings/new?x=1");
  for (const bad of [
    "https://evil.test",
    "//evil.test",
    "/\\evil.test",
    "/\t/evil.test",
    "x",
    null,
  ]) {
    assert.equal(safeNextPath(bad), "/", String(bad));
  }
});

test("the AI names a sighting only until a person does, and never reveals its location", () => {
  const ai = { speciesId: MYNA, sensitive: false };
  assert.deepEqual(resolveConsensus([], "owner", ai), {
    status: "ai",
    speciesId: MYNA,
    protectLocation: true,
  });
  assert.equal(resolveConsensus([], "owner", { ...ai, speciesId: null }).status, "needs_id");

  const named = resolveConsensus([vote("owner", SPARROW)], "owner", ai);
  assert.equal(named.speciesId, SPARROW);
  assert.equal(named.protectLocation, false);
});

test("the AI's suggestion doesn't count as a vote", () => {
  const ai = { speciesId: SPARROW, sensitive: false };
  assert.equal(resolveConsensus([vote("owner", SPARROW)], "owner", ai).status, "suggested");
});

test("if the AI sees a threatened species, only agreement on another name reveals the place", () => {
  const ai = { speciesId: TIGER, sensitive: true };
  assert.equal(resolveConsensus([vote("owner", SPARROW)], "owner", ai).protectLocation, true);
  const agreed = [vote("owner", SPARROW), vote("a", SPARROW)];
  assert.equal(resolveConsensus(agreed, "owner", ai).protectLocation, false);
});

test("the AI gives one name only when it's very sure", () => {
  assert.equal(judge([{ chance: 0.93 }], 0.99), "species");
  assert.equal(judge([{ chance: 0.6 }, { chance: 0.35 }], 0.95), "genus");
  assert.equal(judge([{ chance: 0.6 }, { chance: 0.1 }], 0.7), "unsure");
});

test("hand-marked places are always labelled, however the date is known", () => {
  for (const date of ["live", "photo", "hand"] as Evidence[]) {
    assert.equal(describeEvidence("hand", date).label, "Location added by hand");
  }
  assert.equal(describeEvidence("live", "live").label, "Taken live");
  assert.match(describeEvidence("photo", "hand").meaning, /date was filled in by hand/);
});

test("a drawn box is checked and trimmed to the photo", () => {
  assert.deepEqual(toFocus([0.1, 0.2, 0.3, 0.4]), { x: 0.1, y: 0.2, width: 0.3, height: 0.4 });
  assert.deepEqual(toFocus([0.8, 0.9, 0.5, 0.5]), {
    x: 0.8,
    y: 0.9,
    width: 0.19999999999999996,
    height: 0.09999999999999998,
  });
  assert.equal(toFocus([0.5, 0.5, null, 0.2]), null);
  assert.equal(toFocus([-0.1, 0.5, 0.2, 0.2]), null);
  assert.equal(toFocus([0.5, 0.5, 0.001, 0.3]), null, "too thin");
  assert.equal(toFocus([Number.NaN, 0.5, 0.2, 0.2]), null);
  assert.equal(toFocus([1, 0.5, 0.2, 0.2]), null);
  // Just inside the edges is the whole photo, so it gets the whole photo's answer.
  assert.equal(toFocus([0.01, 0.02, 0.98, 0.96]), null, "nearly whole");
  assert.deepEqual(toFocus([0, 0, 1, 0.8]), { x: 0, y: 0, width: 1, height: 0.8 });
});

test("the AI is shown a square around the box, with some of what's around it", () => {
  // A wide box in a 1000 by 800 photo: the square is as tall as the box is wide.
  assert.deepEqual(squareFor({ x: 0.1, y: 0.4, width: 0.4, height: 0.1 }, 1000, 800), {
    left: 100,
    top: 160,
    width: 400,
    height: 400,
  });
  // Near the edge, the square slides inside the photo rather than past it.
  assert.deepEqual(squareFor({ x: 0.9, y: 0.9, width: 0.1, height: 0.1 }, 1000, 800), {
    left: 900,
    top: 700,
    width: 100,
    height: 100,
  });
  // A tall box in a narrow photo gets the biggest square that fits, around its middle.
  assert.deepEqual(squareFor({ x: 0.2, y: 0, width: 0.6, height: 1 }, 300, 1000), {
    left: 0,
    top: 350,
    width: 300,
    height: 300,
  });
  // A wide box in a landscape photo: a square as tall as the photo, centred on the box.
  assert.deepEqual(squareFor({ x: 0.1, y: 0.5, width: 0.85, height: 0.45 }, 1000, 750), {
    left: 150,
    top: 0,
    width: 750,
    height: 750,
  });
  // Tiny boxes still give the AI enough to look at.
  assert.deepEqual(squareFor({ x: 0.5, y: 0.5, width: 0.02, height: 0.02 }, 1000, 1000), {
    left: 494,
    top: 494,
    width: 32,
    height: 32,
  });
});

test("iPhone photos are known by their type, or their name when the browser gives no type", () => {
  const file = (name: string, type: string) => new File([new Uint8Array(1)], name, { type });
  assert.equal(isHeic(file("IMG_1234.HEIC", "image/heic")), true);
  assert.equal(isHeic(file("IMG_1234.heif", "")), true);
  assert.equal(isHeic(file("photo", "image/heif-sequence")), true);
  assert.equal(isHeic(file("IMG_1234.jpg", "image/jpeg")), false);
  assert.equal(isHeic(file("heic-notes.png", "image/png")), false);
});

test("a sighting's own name comes first, with the species after it", () => {
  assert.equal(
    sightingName({ ownName: "Husky puppy", commonName: "Domestic Dog" }),
    "Husky puppy (Domestic Dog)",
  );
  assert.equal(sightingName({ ownName: "Bruno", commonName: null }), "Bruno");
  assert.equal(sightingName({ ownName: null, commonName: "Tiger" }), "Tiger");
  assert.equal(sightingName({ ownName: null, commonName: null }), null);
});

test("everyday words find the species people mean", () => {
  const dog = ["Canis familiaris"];
  assert.deepEqual(everydaySpecies("husky"), dog);
  assert.deepEqual(everydaySpecies("Husky puppy"), dog);
  assert.deepEqual(everydaySpecies("husk"), dog, "while still typing");
  assert.deepEqual(everydaySpecies("German shepherd"), dog);
  assert.deepEqual(everydaySpecies("puppies"), dog);
  assert.deepEqual(everydaySpecies("kittens"), ["Felis catus"]);
  assert.deepEqual(everydaySpecies("cow"), ["Bos taurus"]);
  assert.deepEqual(everydaySpecies("peacock"), ["Pavo cristatus"]);
  assert.deepEqual(everydaySpecies("deer"), ["Axis axis", "Rusa unicolor"]);
});

test("everyday words don't take over other names", () => {
  assert.deepEqual(everydaySpecies("hen harrier"), []);
  assert.deepEqual(everydaySpecies("wild dog"), []);
  assert.deepEqual(everydaySpecies("spotted owlet"), []);
  assert.deepEqual(everydaySpecies("German"), [], "only a describing word so far");
  assert.deepEqual(everydaySpecies("ca"), []);
  assert.deepEqual(everydaySpecies("cat"), ["Felis catus"], "not cattle as well");
  assert.deepEqual(everydaySpecies(""), []);
});
