import { cp, mkdir, readFile, stat, writeFile } from "node:fs/promises";
import path from "node:path";

const root = process.cwd();
const runtime = process.argv[2];
if (!runtime) throw new Error("Pass the extracted official Node.js Windows x64 directory.");
const nodeExe = path.resolve(runtime, "node.exe");
const nodeLicense = path.resolve(runtime, "LICENSE");
await stat(nodeExe);
await stat(nodeLicense);
const standalone = path.join(root, ".next", "standalone");
await stat(path.join(standalone, "server.js"));
const packageDir = path.join(root, "dist", "Agenduhs Local");
await mkdir(packageDir, { recursive: true });
await mkdir(path.join(packageDir, "runtime"), { recursive: true });
await cp(nodeExe, path.join(packageDir, "runtime", "node.exe"));
await cp(nodeLicense, path.join(packageDir, "runtime", "LICENSE-Node.txt"));
await cp(path.join(root, "portable", "launcher.mjs"), path.join(packageDir, "launcher.mjs"));
await cp(path.join(root, "portable", "Start Agenduhs Local.cmd"), path.join(packageDir, "Start Agenduhs Local.cmd"));
await cp(standalone, path.join(packageDir, "app"), {
  recursive: true,
  filter: (source) => !/^\.env(?:\.|$)/i.test(path.basename(source)),
});
await cp(path.join(root, "public"), path.join(packageDir, "app", "public"), { recursive: true });
await cp(path.join(root, ".next", "static"), path.join(packageDir, "app", ".next", "static"), { recursive: true });
await cp(path.join(root, "LICENSE"), path.join(packageDir, "LICENSE-Agenduhs.txt"));
await writeFile(path.join(packageDir, "README.txt"), [
  "Agenduhs Local for Windows",
  "",
  "Double-click Start Agenduhs Local.cmd. Your default browser opens when ready.",
  "Keep the command window open while working. Close it to stop the app.",
  "Download a Markdown copy before closing the browser tab or command window.",
  "The app listens only on this computer. Invites for other devices require a separate signaling setup.",
  "No Node.js installation or account is required.",
  "",
  "Source: https://github.com/stamandster/agenduhs-local",
].join("\r\n"));
const copied = await readFile(path.join(packageDir, "launcher.mjs"), "utf8");
if (!copied.includes("127.0.0.1")) throw new Error("Portable launcher must bind to loopback.");
console.log(packageDir);
