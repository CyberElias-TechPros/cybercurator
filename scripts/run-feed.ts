/**
 * Run a specific feed through the pipeline from the command line.
 *
 *   npx tsx scripts/run-feed.ts <feedId-or-url>
 *
 * If a URL is given and not yet a feed, it's created first.
 */
import { db, now } from "../src/lib/db";

async function main() {
  const arg = process.argv[2];
  if (!arg) {
    console.log("Usage: npx tsx scripts/run-feed.ts <feedId-or-url>");
    process.exit(1);
  }

  const d = db();
  let feedId: number;

  if (/^https?:\/\//i.test(arg)) {
    // create feed from URL
    const host = new URL(arg).hostname;
    const existing = d.prepare("SELECT id FROM feeds WHERE url = ?").get(arg) as { id: number } | undefined;
    if (existing) {
      feedId = existing.id;
    } else {
      const r = d.prepare("INSERT INTO feeds (name, url, created_at) VALUES (?, ?, ?)").run(host, arg, now());
      feedId = Number(r.lastInsertRowid);
      console.log(`Created feed #${feedId} for ${arg}`);
    }
  } else {
    feedId = parseInt(arg, 10);
  }

  // use builtin + local so it works without Ollama/R2
  const { saveSetting } = await import("../src/lib/settings");
  saveSetting("rewriteProvider", process.env.FORCE_LLM ? "ollama" : "builtin");
  saveSetting("mediaStorage", process.env.FORCE_LLM ? "local" : "local");

  const { runFeed } = await import("../src/engine/pipeline");
  const summary = await runFeed(feedId);
  if (!summary) {
    console.error("Feed not found or inactive");
    process.exit(1);
  }
  console.log(JSON.stringify(summary, null, 2));

  // promote ready → published so the blog has content
  const ready = d.prepare("SELECT id, title FROM posts WHERE status = 'ready'").all() as { id: number; title: string }[];
  const { slugify, uniqueSlug } = await import("../src/lib/utils");
  for (const p of ready) {
    const base = slugify(p.title);
    const exists = (sl: string) => !!d.prepare("SELECT 1 FROM posts WHERE published_slug = ? AND id != ?").get(sl, p.id);
    const slug = uniqueSlug(base, exists);
    d.prepare("UPDATE posts SET status = 'published', published_slug = ?, published_at = ? WHERE id = ?").run(slug, now(), p.id);
    console.log(`published #${p.id} → /post/${slug}`);
  }
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
