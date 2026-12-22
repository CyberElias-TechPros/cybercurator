import { DatabaseSync } from "node:sqlite";
import fs from "node:fs";
import path from "node:path";

const d = new DatabaseSync("data/cybercurator.db");
const posts = d
  .prepare("SELECT id, status, llm_provider, word_count, og_image, published_slug, length(content_html) AS html_len FROM posts")
  .all();
for (const p of posts) {
  console.log(
    `#${p.id} ${p.status} provider=${p.llm_provider} ${p.word_count}w og=${p.og_image ?? "(none)"} → /post/${p.published_slug}`
  );
}

function walk(dir: string): string[] {
  try {
    return fs.readdirSync(dir, { withFileTypes: true }).reduce<string[]>(
      (acc, e) =>
        e.isDirectory() ? [...acc, ...walk(path.join(dir, e.name))] : [...acc, path.join(dir, e.name)],
      []
    );
  } catch {
    return [];
  }
}

const media = walk("public/media");
console.log("\nMedia files:");
if (media.length > 0) {
  media.forEach((m) => console.log(" ", m));
} else {
  console.log("  (none)");
}
