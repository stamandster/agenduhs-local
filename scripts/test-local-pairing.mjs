import { chromium } from "playwright-core";
import { createServer } from "vite";

const server = await createServer({ server: { host: "127.0.0.1", port: 0 }, logLevel: "error" });
await server.listen();
const address = server.httpServer.address();
const browser = await chromium.launch({
  executablePath: process.env.BROWSER_PATH || "C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe",
});
const origin = `http://127.0.0.1:${address.port}`;
const violations = [];

async function openMeeting(name) {
  const context = await browser.newContext();
  await context.route("**/*", (route) => {
    if (route.request().url().startsWith(`${origin}/`) && !route.request().url().includes("/api/")) return route.continue();
    violations.push(route.request().url());
    return route.abort();
  });
  const page = await context.newPage();
  await page.goto(origin);
  await page.getByRole("textbox", { name: "Your name" }).fill(name);
  await page.getByRole("button", { name: "Create meeting" }).click();
  await page.getByRole("tab", { name: "People" }).click();
  return page;
}

try {
  const host = await openMeeting("Morgan");
  const guest = await openMeeting("Alex");
  await host.getByRole("button", { name: "Create invite" }).click();
  const offer = await host.getByLabel("Your invite code").inputValue();
  await guest.getByLabel("Invite code", { exact: true }).fill(offer);
  await guest.getByRole("button", { name: "Join with invite" }).click();
  await guest.getByRole("button", { name: "Join meeting", exact: true }).click();
  const reply = await guest.getByLabel("Your reply code").inputValue();
  await host.getByLabel("Reply code").fill("invalid");
  await host.getByRole("button", { name: "Connect device" }).click();
  await host.getByText("Paste a complete pairing code.").waitFor();
  await host.getByLabel("Reply code").fill(reply);
  await host.getByRole("button", { name: "Connect device" }).click();
  await host.getByText("Connected with Alex.", { exact: true }).waitFor({ timeout: 20_000 });
  await guest.getByRole("tab", { name: "Agenda" }).click();
  await guest.getByRole("button", { name: "Add topic" }).click();
  await host.getByRole("tab", { name: "Agenda" }).click();
  await host.getByText("New topic", { exact: true }).first().waitFor();
  if (violations.length) throw new Error(`Unexpected network requests: ${violations.join(", ")}`);
  console.log("Direct pairing, invalid code rejection, and guest topic sync passed without a signaling API.");
} finally {
  await browser.close();
  await server.close();
}
