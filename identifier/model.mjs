/**
 * Names the animal or plant in a photo with BioCLIP 2.5 (MIT licence).
 *
 * The photo becomes 1,024 numbers, which are compared with the numbers for each
 * species recorded in India. How often a species is recorded in the state where
 * the photo was taken then tips the balance between lookalikes.
 */
import { existsSync, readFileSync } from "node:fs";
import { open } from "node:fs/promises";
import { availableParallelism } from "node:os";
import path from "node:path";
import ort from "onnxruntime-node";
import sharp from "sharp";

const DIMENSIONS = 1024;
const SIDE = 224;
const MEAN = [0.48145466, 0.4578275, 0.40821073];
const DEVIATION = [0.26862954, 0.26130258, 0.27577711];

/** How strongly location counts. Chosen on 400 photos; 0.4 to 0.7 did equally well. */
const PLACE_WEIGHT = 0.5;
/**
 * Below this, the photo looks more like a person, a room or a view than any
 * species. In tests it stopped every photo of a person (about 50) and 47 of 51
 * other scenes, and turned away 4 of 400 wildlife photos and 2 of 129 of pets and
 * farm animals. Below 0.315, people start to be given the names of animals.
 */
const WILDLIFE_MINIMUM = 0.325;

const MODEL_DIR = process.env.IDENTIFIER_MODEL_DIR || path.join(import.meta.dirname, "model");
/**
 * The model can be here in two forms. The 8-bit one (made by make-int8.py) stores its numbers
 * with less precision: a quarter of the size, about twice as fast on a processor, and as accurate
 * on 300 test photos (82% against 82%). It is used whenever it is here, unless
 * IDENTIFIER_MODEL=full. The full one is what setup.mjs downloads.
 */
const FORMS = {
  "8-bit": { graph: "vision-int8.onnx", weights: "vision-int8.bin" },
  full: { graph: "vision.onnx", weights: "vision.bin" },
};
export const modelForm =
  process.env.IDENTIFIER_MODEL !== "full" &&
  existsSync(path.join(MODEL_DIR, FORMS["8-bit"].weights))
    ? "8-bit"
    : "full";
export const weightsFile = path.join(MODEL_DIR, FORMS[modelForm].weights);
export const isInstalled = () => existsSync(weightsFile);

function loadNames() {
  const species = JSON.parse(readFileSync(path.join(MODEL_DIR, "species.json"), "utf8"));
  const file = readFileSync(path.join(MODEL_DIR, "names.bin"));
  const bytes = file.buffer.slice(file.byteOffset, file.byteOffset + file.byteLength);
  const rows = bytes.byteLength / (DIMENSIONS + 8);
  if (!Number.isInteger(rows) || rows <= species.ids.length) {
    throw new Error("names.bin doesn't match species.json. Run identifier/build-names.py again.");
  }
  return {
    ...species,
    rows,
    genus: species.names.map((name) => name.split(" ")[0]),
    scale: new Float32Array(bytes, 0, rows),
    bias: new Float32Array(bytes, rows * 4, rows),
    values: new Int8Array(bytes, rows * 8),
  };
}

/** The share of records each species makes up, in one state or across India, as logarithms. */
function placeOdds(names, state) {
  const here = new Float64Array(names.ids.length);
  const list = names.states[state] ?? [];
  for (let i = 0; i < list.length; i += 2) here[list[i]] = list[i + 1];
  // Recorded elsewhere in India counts a little, and nothing is ruled out completely.
  const weights = here.map((count, i) => count + 0.02 * names.records[i] + 0.05);
  const total = weights.reduce((sum, weight) => sum + weight, 0);
  return { odds: weights.map((weight) => Math.log(weight / total)), here };
}

async function toPixels(photo, focus) {
  let image = sharp(photo, { limitInputPixels: 120_000_000 }).autoOrient();
  if (focus) {
    const { autoOrient } = await sharp(photo).metadata();
    const side = Math.max(
      32,
      Math.round(Math.min(autoOrient.width, autoOrient.height) * focus.size),
    );
    const place = (centre, length) =>
      Math.round(Math.min(Math.max(centre * length - side / 2, 0), length - side));
    image = sharp(await image.toBuffer()).extract({
      left: place(focus.x, autoOrient.width),
      top: place(focus.y, autoOrient.height),
      width: Math.min(side, autoOrient.width),
      height: Math.min(side, autoOrient.height),
    });
  }
  const bytes = await image
    .resize(SIDE, SIDE, { fit: "cover", kernel: "cubic", fastShrinkOnLoad: false })
    .flatten({ background: "#808080" })
    .toColourspace("srgb")
    .raw()
    .toBuffer();
  const pixels = new Float32Array(3 * SIDE * SIDE);
  for (let i = 0; i < SIDE * SIDE; i++) {
    for (let c = 0; c < 3; c++) {
      pixels[c * SIDE * SIDE + i] = (bytes[i * 3 + c] / 255 - MEAN[c]) / DEVIATION[c];
    }
  }
  return new ort.Tensor("float32", pixels, [1, 3, SIDE, SIDE]);
}

/**
 * Reads the whole weights file once, in big pieces side by side, so it is in memory before the
 * first photo. On AWS Lambda the files in the image are fetched from storage as they are first
 * read: left to the model, which reads a little here and there, the first photo took over two
 * minutes. On a computer that has read the file before, this takes a second or two.
 */
export async function readWeights({ piece = 8 * 1024 * 1024, together = 8 } = {}) {
  const file = await open(weightsFile);
  try {
    const { size } = await file.stat();
    let next = 0;
    const reader = async () => {
      const buffer = Buffer.allocUnsafe(piece);
      while (next < size) {
        const position = next;
        next += piece;
        await file.read(buffer, 0, Math.min(piece, size - position), position);
      }
    };
    await Promise.all(Array.from({ length: together }, reader));
  } finally {
    await file.close();
  }
}

export async function loadModel() {
  const names = loadNames();
  const session = await ort.InferenceSession.create(path.join(MODEL_DIR, FORMS[modelForm].graph), {
    intraOpNumThreads:
      Number(process.env.IDENTIFIER_THREADS) ||
      Math.max(1, Math.min(8, Math.ceil(availableParallelism() / 2))),
    // Reads the weights straight from disk as needed: ready in a second instead of
    // fifteen, for the same speed afterwards.
    extra: { session: { disable_prepacking: "1" } },
  });
  // A first run on a plain grey square, so the first real photo isn't the slow one.
  const grey = await sharp({
    create: { width: SIDE, height: SIDE, channels: 3, background: "#808080" },
  })
    .png()
    .toBuffer();
  await session.run({ photo: await toPixels(grey) });
  const oddsByState = new Map();

  /**
   * @param {Buffer} photo
   * @param {{ state?: string, focus?: { x: number, y: number, size: number } }} options
   *   focus looks at one square of the photo: its centre, and its size as a share
   *   of the shorter side, all from 0 to 1.
   */
  return async function identify(photo, { state, focus } = {}) {
    const { embedding } = await session.run({ photo: await toPixels(photo, focus) });
    const numbers = embedding.data;

    const likeness = new Float64Array(names.rows);
    for (let row = 0; row < names.rows; row++) {
      let sum = 0;
      const start = row * DIMENSIONS;
      for (let i = 0; i < DIMENSIONS; i++) sum += numbers[i] * names.values[start + i];
      likeness[row] = sum * names.scale[row] + names.bias[row];
    }
    const count = names.ids.length;
    const wildlife = likeness.subarray(0, count).reduce((a, b) => Math.max(a, b));
    const other = likeness.subarray(count).reduce((a, b) => Math.max(a, b));

    const key = state && names.states[state] ? state : "";
    if (!oddsByState.has(key)) oddsByState.set(key, placeOdds(names, key));
    const { odds, here } = oddsByState.get(key);
    const scores = new Float64Array(count);
    let best = -Infinity;
    for (let i = 0; i < count; i++) {
      scores[i] = 100 * likeness[i] + PLACE_WEIGHT * odds[i];
      best = Math.max(best, scores[i]);
    }
    let total = 0;
    for (let i = 0; i < count; i++) total += scores[i] = Math.exp(scores[i] - best);

    const genera = new Map();
    for (let i = 0; i < count; i++) {
      scores[i] /= total;
      genera.set(names.genus[i], (genera.get(names.genus[i]) ?? 0) + scores[i]);
    }
    const [genus, genusChance] = [...genera].reduce((a, b) => (b[1] > a[1] ? b : a));
    const top = [...scores.keys()].sort((a, b) => scores[b] - scores[a]).slice(0, 5);
    const round = (value) => Math.round(value * 1e4) / 1e4;
    return {
      isWildlife: wildlife - other / 2 >= WILDLIFE_MINIMUM,
      genus: { name: genus, chance: round(genusChance) },
      species: top.map((i) => ({
        taxonId: names.ids[i],
        chance: round(scores[i]),
        /** Records in that state, or null when the state isn't known. */
        recordsInState: key ? here[i] : null,
      })),
    };
  };
}
