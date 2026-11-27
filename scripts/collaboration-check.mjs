import { chromium } from "playwright-core";

const base = process.env.LOCAL_BASE_URL || "http://127.0.0.1:3002";
const browser = await chromium.launch({ executablePath: process.env.BROWSER_PATH || "C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe", headless: true });

async function newPage(name) {
  const context = await browser.newContext();
  await context.addInitScript(() => {
    window.turnstile = {
      render(_element, options) { queueMicrotask(() => options.callback("XXXX.DUMMY.TOKEN.XXXX")); return "test-widget"; },
      remove() {},
    };
  });
  const page = await context.newPage();
  const leaked = [];
  page.on("request", (request) => {
    if (request.url().includes("/api/private-sessions") && /Example planning meeting|Project updates/.test(request.postData() || "")) leaked.push(request.url());
  });
  return { context, page, name, leaked };
}

const owner = await newPage("Morgan");
const guest = await newPage("Alex");
try {
  await owner.page.goto(`${base}/meet?demo=1`);
  await owner.page.getByRole("textbox", { name: "Your name" }).fill(owner.name);
  await owner.page.getByRole("button", { name: "Open example" }).click();
  await owner.page.getByRole("button", { name: "Invite people" }).click();
  await owner.page.getByRole("button", { name: "Verify to share" }).click();
  await owner.page.getByRole("button", { name: "Start collaboration" }).click();
  await owner.page.getByLabel("Private collaboration invite link").waitFor();
  const invite = await owner.page.getByLabel("Private collaboration invite link").inputValue();
  if (!invite.includes("/meet?room=") || !invite.includes("#key=")) throw new Error("Invite URL is incomplete.");

  await guest.page.goto(invite);
  await guest.page.getByRole("textbox", { name: "Your name" }).fill(guest.name);
  await guest.page.getByRole("button", { name: "Join meeting" }).click();
  await guest.page.getByRole("heading", { name: "Example planning meeting" }).waitFor({ timeout: 15_000 });
  await owner.page.getByText("Alex", { exact: true }).first().waitFor({ timeout: 15_000 });
  if (owner.leaked.length || guest.leaked.length) throw new Error("Plaintext meeting content reached the signaling API.");
  console.log("Verified owner invite, guest join, shared meeting, and no plaintext signaling payload.");
} finally {
  await owner.context.close();
  await guest.context.close();
  await browser.close();
}
