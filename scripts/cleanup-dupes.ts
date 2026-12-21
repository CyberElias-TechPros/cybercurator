import { DatabaseSync } from "node:sqlite";
const d = new DatabaseSync("data/cybercurator.db");
d.prepare(`UPDATE posts SET status = 'discarded', published_slug = NULL, published_at = NULL WHERE id IN (7,8,9)`).run();
console.log("Discarded pre-dedupe duplicates #7-9");
