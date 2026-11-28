import { spawn } from "node:child_process";
import { createServer } from "node:net";
import { setTimeout as delay } from "node:timers/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";

const folder = path.dirname(fileURLToPath(import.meta.url));
const host = "127.0.0.1";

async function freePort() {
  const probe = createServer();
  await new Promise((resolve, reject) => probe.once("error", reject).listen(0, host, resolve));
  const address = probe.address();
  if (!address || typeof address === "string") throw new Error("Could not choose a local port.");
  await new Promise((resolve) => probe.close(resolve));
  return address.port;
}

const port = await freePort();
const url = `http://${host}:${port}/meet`;
const server = spawn(process.execPath, [path.join(folder, "app", "server.js")], {
  cwd: path.join(folder, "app"),
  env: { ...process.env, HOSTNAME: host, PORT: String(port), AGENDUHS_PORTABLE_MODE: "1" },
  stdio: "inherit",
});

console.log("Agenduhs Local is starting on this computer.");
console.log(`If the browser does not open, visit ${url}`);
console.log("Keep this window open while using the app. Closing it ends local collaboration.");

let stopped = false;
let ready = false;
server.once("exit", (code) => { stopped = true; process.exitCode = code ?? (ready ? 0 : 1); });
process.once("SIGINT", () => server.kill());
process.once("SIGTERM", () => server.kill());
for (let attempt = 0; attempt < 100 && !stopped; attempt++) {
  try {
    const response = await fetch(url, { signal: AbortSignal.timeout(1000) });
    if (response.ok) {
      ready = true;
      if (!process.argv.includes("--no-open")) {
        const browser = spawn("rundll32.exe", ["url.dll,FileProtocolHandler", url], { stdio: "ignore", windowsHide: true });
        browser.once("error", () => console.error(`Open this address in your browser: ${url}`));
        browser.unref();
      }
      break;
    }
  } catch { /* The local server is still starting. */ }
  await delay(200);
}

if (!ready && !stopped) {
  console.error("The local app did not start in time.");
  server.kill();
}
