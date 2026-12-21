/**
 * Downloads the photo half of BioCLIP 2.5 (2.5 GB, MIT licence) from Hugging Face.
 * It is one unbroken stretch of the published file, saved exactly as it is.
 * Safe to stop and run again: it carries on from where it got to.
 */
import { createHash } from "node:crypto";
import { createReadStream, createWriteStream, existsSync, renameSync, statSync } from "node:fs";
import { mkdir } from "node:fs/promises";
import path from "node:path";
import { Readable } from "node:stream";
import { pipeline } from "node:stream/promises";

const SOURCE =
  "https://huggingface.co/imageomics/bioclip-2.5-vith14/resolve/6e3d04e3d6522012c88181085c5ae666e14c45cd/open_clip_model.safetensors";
const START = 1_416_210_604;
const LENGTH = 2_528_307_200;
const SHA256 = "bd1f9d8b93105c545aaae2a9a8335c74d1466678a0d51f664cac7909c5e87927";

const folder = process.env.IDENTIFIER_MODEL_DIR || path.join(import.meta.dirname, "model");
const target = path.join(folder, "vision.bin");
const partial = `${target}.partial`;
const sizeOf = (file) => (existsSync(file) ? statSync(file).size : 0);

if (sizeOf(target) === LENGTH) {
  console.log("The identification model is already here.");
  process.exit();
}
await mkdir(folder, { recursive: true });

const progress = setInterval(() => {
  const done = sizeOf(partial) / LENGTH;
  console.log(`Downloading the identification model: ${Math.floor(done * 100)}% of 2.5 GB`);
}, 10_000);
for (let failures = 0; sizeOf(partial) < LENGTH;) {
  const before = sizeOf(partial);
  try {
    const response = await fetch(SOURCE, {
      headers: { Range: `bytes=${START + before}-${START + LENGTH - 1}` },
    });
    if (response.status !== 206) throw new Error(`Hugging Face answered ${response.status}`);
    await pipeline(Readable.fromWeb(response.body), createWriteStream(partial, { flags: "a" }));
  } catch (error) {
    failures = sizeOf(partial) > before ? 0 : failures + 1;
    if (failures === 5) {
      console.error(`The download failed: ${error.message}. Run this again to carry on.`);
      process.exit(1);
    }
    await new Promise((resolve) => setTimeout(resolve, 3000));
  }
}
clearInterval(progress);

console.log("Checking the download");
const hash = createHash("sha256");
await pipeline(createReadStream(partial), hash);
if (hash.digest("hex") !== SHA256) {
  console.error(`The download is damaged. Delete ${partial} and run this again.`);
  process.exit(1);
}
renameSync(partial, target);
console.log("The identification model is ready.");
