import { copyFile, readFile, writeFile } from "node:fs/promises";

const app = new URL("../src-tauri/gen/android/app/src/main/", import.meta.url);
const manifest = new URL("AndroidManifest.xml", app);
const original = await readFile(manifest, "utf8");
const internet = '<uses-permission android:name="android.permission.INTERNET" />';
const local = '<uses-permission android:name="android.permission.ACCESS_LOCAL_NETWORK" />';
if (!original.includes(internet)) throw new Error("Run npm run tauri -- android init --ci before preparing the Android app.");
if (!original.includes(local)) await writeFile(manifest, original.replace(internet, `${internet}\n    ${local}`));
await copyFile(
  new URL("../src-tauri/android/LocalNetworkPlugin.kt", import.meta.url),
  new URL("java/com/agenduhs/local/LocalNetworkPlugin.kt", app),
);
