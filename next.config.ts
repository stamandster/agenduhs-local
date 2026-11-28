import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  devIndicators: false,
  turbopack: { root: process.cwd() },
  ...(process.env.AGENDUHS_PORTABLE_BUILD === "1" ? { output: "standalone" as const } : {}),
};

export default nextConfig;
