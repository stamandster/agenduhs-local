import { spawn } from "node:child_process";
import { createServer } from "node:net";
import { setTimeout as delay } from "node:timers/promises";
import path from "node:path";
import { chromium } from "playwright-core";

const folder = path.join(process.cwd(), "dist", "Agenduhs Local");
const runtime = path.join(folder, "runtime", "node.exe");
const app = path.join(folder, "app", "server.js");
const probe = createServer();
await new Promise((resolve) => probe.listen(0, "127.0.0.1", resolve));
const address = probe.address();
if (!address || typeof address === "string") throw new Error("Could not choose a test port.");
await new Promise((resolve) => probe.close(resolve));
const origin = `http://127.0.0.1:${address.port}`;
const child = spawn(runtime, [app], {
  cwd: path.dirname(app),
  env: { ...process.env, HOSTNAME: "127.0.0.1", PORT: String(address.port), AGENDUHS_PORTABLE_MODE: "1" },
  windowsHide: true,
  stdio: "ignore",
});
try {
  let ready = false;
  for (let attempt = 0; attempt < 80; attempt++) {
    if (child.exitCode !== null) throw new Error(`Portable server exited with ${child.exitCode}.`);
    try { ready = (await fetch(origin)).ok; if (ready) break; } catch { /* Server is starting. */ }
    await delay(250);
  }
  if (!ready) throw new Error("Portable server did not become ready.");
  const request = (body, source = origin) => fetch(`${origin}/api/private-sessions`, {
    method: "POST", headers: { "Content-Type": "application/json", Origin: source }, body: JSON.stringify(body),
  });
  const created = await request({ action: "create" });
  if (created.status !== 201) throw new Error(`Local meeting creation returned ${created.status}.`);
  const room = await created.json();
  if (!room.roomId || !room.peerToken) throw new Error("Local meeting creation omitted access details.");
  if (room.iceServers.length || room.relayAvailable) throw new Error("Portable collaboration must not use external ICE servers.");
  const forbidden = await request({ action: "create" }, "https://example.com");
  if (forbidden.status !== 403) throw new Error(`Other-origin request returned ${forbidden.status}.`);
  const invalid = await request({ action: "verify" });
  if (invalid.status !== 404) throw new Error(`Portable verification returned ${invalid.status}.`);
  const meeting = await fetch(`${origin}/meet`);
  if (!meeting.ok) throw new Error(`Meeting page returned ${meeting.status}.`);
  const browser = await chromium.launch({ executablePath: process.env.BROWSER_PATH || "C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe" });
  try {
    const context = await browser.newContext({ acceptDownloads: true });
    const external = [];
    await context.route("**/*", (route) => {
      if (route.request().url().startsWith(`${origin}/`)) return route.continue();
      external.push(route.request().url());
      return route.abort();
    });
    const owner = await context.newPage();
    await owner.goto(`${origin}/meet`);
    await owner.getByRole("textbox", { name: "Your name" }).fill("Morgan");
    await owner.getByRole("button", { name: "Create meeting" }).click();
    await owner.getByRole("heading", { name: "Untitled meeting" }).waitFor();
    for (const [name, extension] of [["Markdown", ".md"], ["PDF", ".pdf"], ["DOCX", ".docx"]]) {
      const [download] = await Promise.all([
        owner.waitForEvent("download"),
        owner.locator(".private-workspace-rail").getByRole("button", { name, exact: true }).click(),
      ]);
      if (await download.failure() || !download.suggestedFilename().endsWith(extension)) throw new Error(`Could not export ${name}.`);
    }
    await owner.getByRole("button", { name: "View people" }).click();
    await owner.getByRole("button", { name: "Start collaboration" }).click();
    const invite = await owner.getByLabel("Private collaboration invite link").inputValue();
    const guest = await context.newPage();
    await guest.goto(invite);
    await guest.getByRole("textbox", { name: "Your name" }).fill("Alex");
    await guest.getByRole("button", { name: "Join meeting" }).click();
    await guest.getByRole("heading", { name: "Untitled meeting" }).waitFor();
    await owner.getByText("Alex", { exact: true }).first().waitFor();
    if (external.length) throw new Error(`Portable session attempted an external request: ${external.join(", ")}`);
  } finally {
    await browser.close();
  }
  console.log("Portable build passed: local creation, origin checks, three exports, and browser-to-browser collaboration without external requests.");
} finally {
  child.kill();
}
