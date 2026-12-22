import { db } from "@/lib/db";
import { getSettings } from "@/lib/settings";

export const dynamic = "force-dynamic";

/**
 * robots.txt — advertise every machine-readable surface so search engines,
 * crawlers, and LLM "web agents" can find the site, its RSS, its sitemap,
 * and the llms.txt prompt-file for AI retrieval.
 */
export async function GET(req: Request) {
  const base = process.env.NEXT_PUBLIC_SITE_URL?.trim()
    ? process.env.NEXT_PUBLIC_SITE_URL.trim().replace(/\/$/, "")
    : new URL(req.url).origin;
  const s = getSettings();
  // Admin is token-gated; keep crawlers out of it.
  const lines = [
    "User-agent: *",
    "Disallow: /admin",
    "Allow: /",
    "",
    "# Sitemaps & feeds",
    `Sitemap: ${base}/sitemap.xml`,
    "",
    "# RSS (the blog's own curated output)",
    `Allow: /feed.xml`,
    "",
    "# LLM prompt-file (AI retrieval)",
    `Allow: /llms.txt`,
  ];
  return new Response(lines.join("\n"), {
    headers: { "Content-Type": "text/plain; charset=utf-8" },
  });
}
