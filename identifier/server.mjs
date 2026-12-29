/**
 * A small private web service around the model. Only Zetheon's own server talks
 * to it. It is separate from the website so each can be given the memory it
 * needs, and so the website stays up while the model is loading.
 *
 *   GET  /health                           { ready: true }, once the model has loaded
 *   POST /identify?state=Kerala&focus=x,y,size    body: the photo
 */
import { createServer } from "node:http";
import { isInstalled, loadModel, modelForm, readWeights } from "./model.mjs";

const PORT = Number(process.env.PORT) || 8787;
// On your own computer, only listen to your own computer.
const HOST = process.env.HOST || "127.0.0.1";
const KEY = process.env.IDENTIFIER_KEY;
const MAX_BYTES = 8 * 1024 * 1024;
/** Photos are handled one at a time. Past this many, it's kinder to say "busy" than to queue. */
const MAX_WAITING = 8;

if (!isInstalled()) {
  console.error("The identification model isn't here yet. Run: npm run identifier:setup");
  process.exit(1);
}
if (HOST !== "127.0.0.1" && !KEY) {
  console.warn("IDENTIFIER_KEY isn't set, so anyone who can reach this port can use it.");
}

let identify;
const seconds = (since) => ((performance.now() - since) / 1000).toFixed(1);
const loading = (async () => {
  const started = performance.now();
  await readWeights();
  console.log(`Model file read in ${seconds(started)}s`);
  identify = await loadModel();
  console.log(`Identifier ready in ${seconds(started)}s (${modelForm} model)`);
})();
loading.catch((error) => {
  console.error("The model couldn't be loaded:", error);
  process.exit(1);
});

let waiting = 0;
let queue = loading;

async function readBody(request) {
  const chunks = [];
  let size = 0;
  for await (const chunk of request) {
    size += chunk.length;
    if (size > MAX_BYTES) return null;
    chunks.push(chunk);
  }
  return Buffer.concat(chunks);
}

function parseFocus(value) {
  if (!value) return undefined;
  const [x, y, size] = value.split(",").map(Number);
  const share = (number) => number >= 0 && number <= 1;
  return share(x) && share(y) && share(size) && size > 0 ? { x, y, size } : undefined;
}

const server = createServer(async (request, response) => {
  const send = (status, body) => {
    response.writeHead(status, { "Content-Type": "application/json" });
    response.end(JSON.stringify(body));
  };
  try {
    const url = new URL(request.url, "http://identifier");
    if (KEY && request.headers.authorization !== `Bearer ${KEY}`) {
      return send(401, { error: "Wrong or missing key" });
    }
    if (request.method === "GET" && url.pathname === "/health") {
      // Answers once the model is ready. On AWS Lambda the function only runs while it is
      // answering, so the website's wake-up call has to wait here for the model to load.
      await loading;
      return send(200, { ready: Boolean(identify) });
    }
    if (request.method !== "POST" || url.pathname !== "/identify") {
      return send(404, { error: "Not found" });
    }
    if (waiting >= MAX_WAITING) return send(503, { error: "Busy" });

    const photo = await readBody(request);
    if (!photo) return send(413, { error: "Photo too large" });
    waiting += 1;
    const started = performance.now();
    const result = queue.then(() =>
      identify(photo, {
        state: url.searchParams.get("state") ?? undefined,
        focus: parseFocus(url.searchParams.get("focus")),
      }),
    );
    queue = result.catch(() => {});
    try {
      send(200, await result);
    } catch {
      send(422, { error: "That photo couldn't be read" });
    } finally {
      waiting -= 1;
      console.log(`Photo handled in ${((performance.now() - started) / 1000).toFixed(1)}s`);
    }
  } catch (error) {
    console.error(error);
    if (!response.headersSent) send(500, { error: "Something went wrong" });
  }
});

server.on("error", (error) => {
  if (error.code === "EADDRINUSE") {
    console.log(`Port ${PORT} is already in use, so an identifier is probably running.`);
    process.exit(0);
  }
  throw error;
});
server.listen(PORT, HOST, () => console.log(`Identifier listening on http://${HOST}:${PORT}`));
