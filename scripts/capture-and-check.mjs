import { chromium } from "playwright-core";
import { mkdir, readFile } from "node:fs/promises";
import path from "node:path";

const base = process.env.LOCAL_BASE_URL || "http://localhost:3001";
const browser = await chromium.launch({ executablePath: process.env.BROWSER_PATH || "C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe", headless: true });
const output = path.resolve("docs/screenshots");
await mkdir(output, { recursive: true });

async function openExample(page) {
  await page.goto(`${base}/meet?demo=1`);
  await page.getByRole("textbox", { name: "Your name" }).fill("Morgan");
  await page.getByRole("button", { name: "Open example" }).click();
  await page.getByRole("heading", { name: "Example planning meeting" }).waitFor();
}

try {
  const desktop = await browser.newContext({ viewport: { width: 1440, height: 900 }, acceptDownloads: true, deviceScaleFactor: 1 });
  const page = await desktop.newPage();
  const exportRequests = [];
  page.on("request", (request) => { if (/\/api\/.*(export|record)/i.test(request.url())) exportRequests.push(request.url()); });
  await page.goto(base);
  await page.getByRole("heading", { name: "A meeting you can take with you." }).waitFor();
  await page.locator(".wordmark-icon").evaluate((image) => image.decode());
  await page.screenshot({ path: path.join(output, "landing.png"), fullPage: true });
  await page.getByRole("link", { name: "Try an example meeting" }).click();
  await page.getByRole("textbox", { name: "Your name" }).fill("Morgan");
  await page.getByRole("button", { name: "Open example" }).click();
  await page.getByRole("heading", { name: "Example planning meeting" }).waitFor();
  if (await page.getByText("Decision needed").count() === 0) throw new Error("Example agenda did not load.");
  await page.screenshot({ path: path.join(output, "workspace.png"), fullPage: false });
  for (const [label, extension, signature] of [["Markdown", ".md", "<!-- agenduhs-private-meeting"], ["PDF", ".pdf", "%PDF"], ["DOCX", ".docx", "PK"]]) {
    const [download] = await Promise.all([page.waitForEvent("download"), page.locator(".private-workspace-rail").getByRole("button", { name: label }).click()]);
    if (!download.suggestedFilename().endsWith(extension)) throw new Error(`${label} filename was unexpected.`);
    const file = await download.path();
    if (!file || !(await readFile(file)).toString("utf8", 0, signature.length).startsWith(signature)) throw new Error(`${label} download was invalid.`);
  }
  if (exportRequests.length) throw new Error(`Meeting data was sent to an export API: ${exportRequests.join(", ")}`);

  const mobile = await browser.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 1 });
  const mobilePage = await mobile.newPage();
  await mobilePage.goto(base);
  await mobilePage.getByRole("heading", { name: "A meeting you can take with you." }).waitFor();
  await mobilePage.locator(".wordmark-icon").evaluate((image) => image.decode());
  const landingWidth = await mobilePage.evaluate(() => document.documentElement.scrollWidth);
  if (landingWidth > 390) throw new Error(`Landing page overflows at phone width: ${landingWidth}px`);
  await mobilePage.screenshot({ path: path.join(output, "mobile-landing.png"), fullPage: true });
  await openExample(mobilePage);
  const meetingWidth = await mobilePage.evaluate(() => document.documentElement.scrollWidth);
  if (meetingWidth > 390) throw new Error(`Meeting workspace overflows at phone width: ${meetingWidth}px`);
  await mobilePage.screenshot({ path: path.join(output, "mobile-workspace.png"), fullPage: false });
  console.log("Landing, example meeting, browser downloads, and mobile width verified.");
} finally {
  await browser.close();
}
