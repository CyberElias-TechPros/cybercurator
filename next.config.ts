import type { NextConfig } from "next";

const SECURITY_HEADERS = [
  { key: "X-Content-Type-Options", value: "nosniff" },
  { key: "X-Frame-Options", value: "SAMEORIGIN" },
  { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
  { key: "Permissions-Policy", value: "camera=(), microphone=(), geolocation=()" },
  { key: "Strict-Transport-Security", value: "max-age=63072000; includeSubDomains" },
  {
    key: "Content-Security-Policy",
    // Next injects inline bootstrap scripts and the JSON-LD blocks; fonts are
    // self-hosted at runtime. Images/media come from arbitrary publisher
    // hosts (localized to R2/local, but hotlinked og images may remain).
    // AdSense domains are allow-listed narrowly for the loader in
    // src/app/layout.tsx (ads render in cross-origin iframes); ep2 is
    // Google's ad-traffic-quality script, static.cloudflareinsights.com
    // is Cloudflare Web Analytics' cookieless beacon (auto-injected at
    // the edge — without the allow-list it just logs CSP violations).
    value: [
      "default-src 'self'",
      "script-src 'self' 'unsafe-inline' https://pagead2.googlesyndication.com https://www.googletagmanager.com https://www.google-analytics.com",
      "style-src 'self' 'unsafe-inline'",
      "img-src 'self' data: blob: https: http:",
      "font-src 'self' data:",
      "connect-src 'self' https:",
      "frame-src https://googleads.g.doubleclick.net https://tpc.googlesyndication.com https://www.google.com https://www.googletagmanager.com",
      "frame-ancestors 'self'",
      "object-src 'none'",
      "base-uri 'self'",
      "form-action 'self'",
    ].join("; "),
  },
];

const nextConfig: NextConfig = {
  output: process.env.NEXT_OUTPUT === "standalone" ? "standalone" : undefined,
  poweredByHeader: false,
  // Native modules must never be bundled: keep better-sqlite3 (Vercel
  // prebuilt) external; node:sqlite is a runtime builtin resolved at load
  // time via createRequire.
  serverExternalPackages: ["better-sqlite3", "sharp"],
  // NOTE: next/image is intentionally unused (plain <img> tags hotlink
  // publisher media until localized). Allowing `remotePatterns: ** ` here
  // would turn the image optimizer into an open SSRF/proxy, so it stays off.
  async headers() {
    return [{ source: "/:path*", headers: SECURITY_HEADERS }];
  },
};

export default nextConfig;
