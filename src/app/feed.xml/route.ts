import { db, type PostRow } from "@/lib/db";
import { siteBaseUrl } from "@/lib/utils";
import { NextResponse } from "next/server";

export const dynamic = "force-dynamic";

function esc(s: string) {
  return s
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

// The blog itself emits an RSS feed of its published posts — CyberSyn-style
// syndication loop: your curated output becomes a source for others.
export async function GET() {
  const d = db();
  const posts = d
    .prepare(
      `SELECT * FROM posts WHERE status = 'published' ORDER BY published_at DESC LIMIT 50`
    )
    .all() as unknown as PostRow[];

  const base = siteBaseUrl();

  const items = posts
    .map((p) => {
      const desc = p.excerpt_text ? esc(p.excerpt_text.slice(0, 300)) : "";
      const link = `${base}/post/${p.published_slug ?? p.id}`;
      return `    <item>
      <title>${esc(p.title)}</title>
      <link>${esc(link)}</link>
      <guid isPermaLink="false">${esc(String(p.id))}</guid>
      ${p.published_at ? `<pubDate>${new Date(p.published_at).toUTCString()}</pubDate>` : ""}
      ${p.category ? `<category>${esc(p.category)}</category>` : ""}
      ${desc ? `<description>${desc}</description>` : ""}
      ${p.og_image ? `<image>${esc(p.og_image)}</image>` : ""}
    </item>`;
    })
    .join("\n");

  const xml = `<?xml version="1.0" encoding="UTF-8"?>
<rss version="2.0" xmlns:atom="http://www.w3.org/2005/Atom">
  <channel>
    <title>APK Vault — Free Android APKs &amp; Games</title>
    <link>${base}</link>
    <description>Download free Android APKs, mods and games — plus the freshest app and mobile-gaming stories, curated from top feeds, rewritten clean, and published daily.</description>
    <language>en</language>
    <generator>APK Vault</generator>
${items}
  </channel>
</rss>
`;

  return new Response(xml, {
    status: 200,
    headers: {
      "Content-Type": "application/rss+xml; charset=utf-8",
      "Cache-Control": "public, max-age=60",
    },
  });
}
