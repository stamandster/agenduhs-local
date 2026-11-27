import { readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import postcss from "postcss";

const here = process.cwd();
const currentPath = path.join(here, "app/globals.css");
const upstreamPath = path.join(path.dirname(here), "app/globals.css");
const marker = "/* Standalone landing and privacy pages; the meeting workspace retains Agenduhs styles. */";
const current = await readFile(currentPath, "utf8");
const custom = current.slice(current.indexOf(marker));
if (!custom.startsWith(marker)) throw new Error("Local CSS marker is missing.");
const upstream = postcss.parse(await readFile(upstreamPath, "utf8"));
const sources = [
  "app/page.tsx", "app/privacy/page.tsx", "app/meet/page.tsx",
  "components/private-meeting-workspace.tsx", "components/ui/button.tsx", "components/ui/dialog.tsx",
  "components/ui/date-time-picker.tsx", "components/ui/turnstile-widget.tsx",
  "components/ui/wordmark.tsx", "components/ui/meeting-heading-edit.tsx",
];
const used = (await Promise.all(sources.map((file) => readFile(path.join(here, file), "utf8")))).join("\n");
upstream.walkRules((rule) => {
  const classes = [...rule.selector.matchAll(/\.([a-zA-Z_-][\w-]*)/g)].map((match) => match[1]);
  const dynamicStatus = new Set(["status-pre-meeting", "status-in-progress", "status-completed"]);
  if (classes.length && !classes.some((name) => used.includes(name) || dynamicStatus.has(name))) rule.remove();
});
upstream.walkAtRules((rule) => { if (rule.nodes && rule.nodes.length === 0) rule.remove(); });
await writeFile(currentPath, `/* Shared meeting styles selected from Agenduhs. Refresh with npm run sync:styles inside its source checkout. */\n${upstream.toString()}\n${custom}`, "utf8");
console.log("Selected meeting styles and retained standalone page styles.");
