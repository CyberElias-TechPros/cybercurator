import { DatabaseSync } from "node:sqlite";
import path from "node:path";

export const E2E_SLUG = "e2e-seed-story";

/** Idempotently insert one published Games post into the e2e database. */
export function seedE2EPost(): void {
  const dataDir = process.env.DATA_DIR;
  if (!dataDir) throw new Error("DATA_DIR env is required for e2e seeding");
  const db = new DatabaseSync(path.join(dataDir, "cybercurator.db"));
  try {
    if (db.prepare("SELECT id FROM posts WHERE published_slug = ?").get(E2E_SLUG)) return;
    const now = Date.now();
    db.prepare(
      "INSERT OR IGNORE INTO feeds (name,url,category,active,created_at) VALUES (?,?,?,?,?)"
    ).run("E2E Seed Feed", "https://example.com/e2e-feed.xml", "Games", 1, now - 86_400_000);
    const feed = db.prepare("SELECT id FROM feeds WHERE url = ?").get(
      "https://example.com/e2e-feed.xml"
    ) as { id: number };
    db.prepare(
      `INSERT INTO posts (feed_id,guid,source_url,title,content_html,excerpt_text,category,status,llm_provider,word_count,read_minutes,published_slug,published_at,view_count,created_at,updated_at)
       VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)`
    ).run(
      feed.id,
      "e2e-1",
      "https://example.com/original-e2e",
      "E2E Seed Story",
      "<p>Body text for the end-to-end seed story used by the Playwright smoke tests.</p>",
      "Excerpt text for the e2e seed story.",
      "Games",
      "published",
      "builtin",
      300,
      2,
      E2E_SLUG,
      now - 3_600_000,
      0,
      now - 3_600_000,
      now - 3_600_000
    );
  } finally {
    db.close();
  }
}
