import { db } from "@/lib/db";

export const dynamic = "force-dynamic";

const SITE_TITLE = "APK Vault";
const SITE_DESCRIPTION =
  "Download free Android APKs, mods and games — plus the freshest app and mobile-gaming stories, curated from top feeds, rewritten clean, and published daily.";

/**
 * llms.txt — a plain-text, LLM-friendly index of the site (the emerging
 * "prompt file" convention: a short description of what the site is, plus a
 * list of its most useful pages with one-line summaries). AI agents that
 * follow llms.txt can quickly learn what this blog is and which posts to
 * retrieve, without scraping the whole HTML.
 */
export async function GET(req: Request) {
  const base = new URL(req.url).origin;
  const d = db();
  const posts = d
    .prepare(
      `SELECT published_slug, title, excerpt_text, category, published_at
       FROM posts
       WHERE status = 'published' AND published_slug IS NOT NULL
       ORDER BY published_at DESC LIMIT 50`
    )
    .all() as {
    published_slug: string;
    title: string;
    excerpt_text: string | null;
    category: string | null;
    published_at: number;
  }[];

  const md = [
    `# ${SITE_TITLE}`,
    "",
    `> ${SITE_DESCRIPTION}`,
    "",
    "## Pages",
    "",
    `- [Home](${base}/) — the latest curated stories`,
    `- [RSS feed](${base}/feed.xml) — all curated posts as an RSS/Atom stream`,
    `- [Sitemap](${base}/sitemap.xml) — machine-readable index of every post`,
    "",
    "## Latest posts",
    "",
    ...posts.map((p) => {
      const cat = p.category ? ` (${p.category})` : "";
      const desc = p.excerpt_text?.slice(0, 140) ?? "";
      return `- [${p.title}${cat}](${base}/post/${encodeURIComponent(p.published_slug)})${desc ? ` — ${desc}` : ""}`;
    }),
    "",
  ].join("\n");

  return new Response(md, {
    headers: { "Content-Type": "text/markdown; charset=utf-8" },
  });
}
