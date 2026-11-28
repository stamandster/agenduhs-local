import { execFileSync } from "node:child_process";
import { readdir } from "node:fs/promises";
import { fileURLToPath } from "node:url";

if (process.platform !== "darwin") throw new Error("Prepare the iPhone app on a Mac with Xcode.");

const root = new URL("../src-tauri/gen/apple/", import.meta.url);
const files = await readdir(root, { recursive: true });
const plistFiles = files.filter((name) => /^[^/]+_iOS\/Info\.plist$/.test(name));
if (plistFiles.length !== 1) throw new Error("Run npm run tauri -- ios init --ci before preparing the iPhone app.");
const plist = fileURLToPath(new URL(plistFiles[0], root));
const key = "NSLocalNetworkUsageDescription";
const description = "Agenduhs Local connects to another device on your network when you pair for a meeting.";
const args = (command) => ["-c", command, plist];
const plistBuddy = "/usr/libexec/PlistBuddy";
try {
  execFileSync(plistBuddy, args(`Set :${key} ${description}`), { stdio: "ignore" });
} catch {
  execFileSync(plistBuddy, args(`Add :${key} string ${description}`), { stdio: "inherit" });
}
