import "server-only";
import path from "node:path";
import { Worker } from "node:worker_threads";

/**
 * iPhones, and some Android phones, save photos as HEIC. Its pictures are compressed with
 * HEVC, which the image library we use can't decode, so they are decoded here instead.
 *
 * Decoding a phone photo takes a second or two of hard work. It runs on its own thread, so
 * the site keeps answering everyone else meanwhile, and only a couple run at once.
 */

const MAX_AT_ONCE = 2;
const TIMEOUT_MS = 30_000;

// Loaded by the worker when it starts, from the project's own packages.
const DECODER = path.join(
  /* turbopackIgnore: true */ process.cwd(),
  "node_modules",
  "heic-decode",
  "index.js",
);

const SOURCE = `
const { parentPort, workerData } = require("node:worker_threads");
const decode = require(workerData.decoder);
decode({ buffer: workerData.photo }).then(
  ({ width, height, data }) => parentPort.postMessage({ width, height, data }, [data.buffer]),
  (error) => parentPort.postMessage({ error: String((error && error.message) || error) }),
);
`;

export type Decoded = { width: number; height: number; data: Uint8ClampedArray };

let running = 0;
const waiting: (() => void)[] = [];

async function turn() {
  if (running < MAX_AT_ONCE) {
    running++;
    return;
  }
  // The finishing decode hands its place straight over.
  await new Promise<void>((resolve) => waiting.push(resolve));
}

function done() {
  const next = waiting.shift();
  if (next) next();
  else running--;
}

/** The photo's pixels, four bytes each (red, green, blue, alpha), turned the right way up. */
export async function decodeHeic(photo: Buffer): Promise<Decoded> {
  await turn();
  try {
    return await new Promise<Decoded>((resolve, reject) => {
      const worker = new Worker(SOURCE, {
        eval: true,
        workerData: { decoder: DECODER, photo },
      });
      const timer = setTimeout(() => {
        void worker.terminate();
        reject(new Error("Decoding the HEIC photo took too long"));
      }, TIMEOUT_MS);
      worker.once("message", (message: Decoded | { error: string }) => {
        clearTimeout(timer);
        void worker.terminate();
        if ("error" in message) reject(new Error(message.error));
        else resolve(message);
      });
      worker.once("error", (error) => {
        clearTimeout(timer);
        reject(error);
      });
    });
  } finally {
    done();
  }
}
