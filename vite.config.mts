import { fileURLToPath } from "node:url";
import react from "@vitejs/plugin-react";
import { defineConfig } from "vite";

const root = fileURLToPath(new URL(".", import.meta.url));
const browserComponent = fileURLToPath(new URL("./desktop/image.tsx", import.meta.url));
const browserLink = fileURLToPath(new URL("./desktop/link.tsx", import.meta.url));

export default defineConfig({
  plugins: [react()],
  resolve: { alias: { "@": root, "next/image": browserComponent, "next/link": browserLink } },
  define: {
    "process.env.NEXT_PUBLIC_AGENDUHS_DESKTOP": JSON.stringify("1"),
    "process.env.NEXT_PUBLIC_AGENDUHS_PORTABLE": JSON.stringify("1"),
    "process.env.NEXT_PUBLIC_TURNSTILE_SITE_KEY": JSON.stringify(""),
  },
  build: { outDir: "dist/desktop" },
});
