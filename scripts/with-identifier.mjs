/**
 * Runs a command with the identifier beside it, so one `npm run dev` starts
 * everything. Skips the identifier if it's hosted elsewhere or not downloaded.
 */
import { spawn } from "node:child_process";
import { existsSync } from "node:fs";

// Next.js reads these files itself, but IDENTIFIER_URL matters here too. Values
// already set win, so .env.local comes before .env.
for (const file of [".env.local", ".env"]) if (existsSync(file)) process.loadEnvFile(file);

const children = [];
let stopping = false;
function stop(code = 0) {
  if (stopping) return;
  stopping = true;
  for (const child of children) child.kill();
  process.exitCode = code;
}

if (!process.env.IDENTIFIER_URL) {
  const model = ["vision-int8.bin", "vision.bin"].map((file) => `identifier/model/${file}`);
  if (model.some((file) => existsSync(file))) {
    children.push(
      spawn(process.execPath, ["identifier/server.mjs"], {
        stdio: "inherit",
        // PORT and HOST are meant for the website.
        env: { ...process.env, PORT: "8787", HOST: "127.0.0.1" },
      }),
    );
  } else {
    console.log(
      "\nNaming photos is off until you download the model (2.5 GB): npm run identifier:setup\n",
    );
  }
}

const [command, ...args] = process.argv.slice(2);
const main = spawn(process.execPath, [`node_modules/${command}`, ...args], { stdio: "inherit" });
children.push(main);
main.on("exit", (code) => stop(code ?? 0));
for (const signal of ["SIGINT", "SIGTERM"]) process.on(signal, () => stop());
