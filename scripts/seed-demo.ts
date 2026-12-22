/**
 * Demo seed: adds two well-known public RSS feeds and runs them through
 * the full pipeline (rule-based spinner, local media) so the blog has
 * content immediately — no keys, no local Ollama required.
 *
 *   npx tsx scripts/seed-demo.ts
 */
import { db, now } from "../src/lib/db";

const FEEDS = [
  { name: "Hacker News (best)", url: "https://hnrss.org/frontpage", category: "Tech", interval: 15, max: 3 },
  { name: "MIT Tech Review", url: "https://www.technologyreview.com/feed/", category: "Science", interval: 120, max: 3 },
];

async function main() {
  const d = db();
  console.log("Seeding demo feeds…");
  for (const f of FEEDS) {
    const existing = d.prepare("SELECT id FROM feeds WHERE url = ?").get(f.url);
    if (!existing) {
      d.prepare(
        "INSERT INTO feeds (name, url, category, interval_minutes, max_items, created_at) VALUES (?, ?, ?, ?, ?, ?)"
      ).run(f.name, f.url, f.category, f.interval, f.max, now());
      console.log(`  + ${f.name}`);
    }
  }

  console.log("Running pipeline (builtin synonymizer, local media)…");
  const { runDueFeeds } = await import("../src/engine/pipeline");
  // Force the settings to builtin + local so this works without Ollama/R2
  const { saveSetting } = await import("../src/lib/settings");
  saveSetting("rewriteProvider", "builtin");
  saveSetting("mediaStorage", "local");

  const summaries = await runDueFeeds();
  for (const s of summaries) {
    console.log(
      `  feed ${s.feedId}: ${s.fetched} fetched, ${s.published} published, ${s.failed} failed`
    );
    for (const line of s.log.slice(0, 12)) console.log(`    ${line}`);
  }

  // Promote all 'ready' to 'published' so the home page has content
  const { now } = await import("../src/lib/db");
  const { uniqueSlug, slugify } = await import("../src/lib/utils");
  const ready = d.prepare("SELECT id, title FROM posts WHERE status = 'ready'").all() as { id: number; title: string }[];
  for (const p of ready) {
    const base = slugify(p.title);
    const exists = (sl: string) => !!d.prepare("SELECT 1 FROM posts WHERE published_slug = ? AND id != ?").get(sl, p.id);
    const slug = uniqueSlug(base, exists);
    d.prepare("UPDATE posts SET status = 'published', published_slug = ?, published_at = ? WHERE id = ?").run(slug, now(), p.id);
    console.log(`  published #${p.id} → /post/${slug}`);
  }

  console.log("\nDone. Start the server with: npm run dev  →  http://localhost:3000");
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
