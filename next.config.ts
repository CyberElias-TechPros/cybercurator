import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  output: process.env.NEXT_OUTPUT === "standalone" ? "standalone" : undefined,
  // Native modules must never be bundled: keep better-sqlite3 (Vercel
  // prebuilt) external; node:sqlite is a runtime builtin resolved at load
  // time via createRequire.
  serverExternalPackages: ["better-sqlite3"],
  images: {
    // Media is served from R2/public base; allow all http(s) so hotlinked
    // source images keep working before they are localised.
    remotePatterns: [{ protocol: "https", hostname: "**" }, { protocol: "http", hostname: "**" }],
  },
};

export default nextConfig;
