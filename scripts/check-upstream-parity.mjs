import { readFile } from "node:fs/promises";
import path from "node:path";

// Run this when the repo lives inside the Agenduhs source checkout.
const here = process.cwd();
const parent = path.dirname(here);
const shared = [
  "lib/private-collaboration-document.ts",
  "lib/private-ice.ts",
  "lib/private-meeting-export.ts",
  "lib/private-meeting-markdown.ts",
  "lib/private-meeting-pdf.ts",
  "lib/private-sessions.ts",
  "lib/meeting-schedule.ts",
  "lib/turnstile.ts",
];
const differences = [];
for (const file of shared) {
  const local = await readFile(path.join(here, file), "utf8");
  let upstream;
  try { upstream = await readFile(path.join(parent, file), "utf8"); }
  catch { console.log("Agenduhs source is not beside this repo; upstream parity check skipped."); process.exit(0); }
  if (local.replaceAll("\r\n", "\n") !== upstream.replaceAll("\r\n", "\n")) differences.push(file);
}
if (differences.length) {
  console.error(`These shared files differ from Agenduhs:\n${differences.map((file) => `- ${file}`).join("\n")}`);
  process.exitCode = 1;
} else console.log("Shared private meeting core matches Agenduhs.");
