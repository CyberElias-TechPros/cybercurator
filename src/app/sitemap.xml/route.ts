import { db } from "@/lib/db";

export const dynamic = "force-dynamic";

export async function GET(req: Request) {
  const configured = (process.env.SITE_URL ?? process.env.NEXT_PUBLIC_SITE_URL)?.trim();
  const base = configured ? configured.replace(/\/$/, "") : new URL(req.url).origin;
  const d = await db();
  const rows = await d
    .prepare(
      `SELECT published_slug, updated_at FROM posts
       WHERE status = 'published' AND published_slug IS NOT NULL
       ORDER BY published_at DESC`
    )
    .all() as { published_slug: string; updated_at: number }[];

  const posts = rows
    .map(
      (r) => `  <url>
    <loc>${base}/post/${encodeURIComponent(r.published_slug)}</loc>
    <lastmod>${new Date(r.updated_at).toISOString()}</lastmod>
  </url>`
    )
    .join("\n");

  const appRows = await d
    .prepare(
      `SELECT a.package_name, MAX(v.updated_at) AS lastmod
       FROM apps a JOIN app_versions v ON v.app_id = a.id
       WHERE v.status = 'approved'
       GROUP BY a.id ORDER BY a.title ASC`
    )
    .all() as { package_name: string; lastmod: number }[];

  const apps = appRows
    .map(
      (r) => `  <url>
    <loc>${base}/apps/${encodeURIComponent(r.package_name)}</loc>
    <lastmod>${new Date(r.lastmod).toISOString()}</lastmod>
  </url>`
    )
    .join("\n");

  const xml = `<?xml version="1.0" encoding="UTF-8"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">
  <url>
    <loc>${base}/</loc>
  </url>
  <url>
    <loc>${base}/feed.xml</loc>
  </url>
  <url>
    <loc>${base}/apps</loc>
  </url>
${posts}
${apps}
</urlset>`;

  return new Response(xml, {
    headers: { "Content-Type": "application/xml; charset=utf-8" },
  });
}
