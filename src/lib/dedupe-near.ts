import { db, type PostRow } from "./db";

/**
 * Near-duplicate detection (Skill 15, "content curation / editorial").
 *
 * Before a spun post is auto-published, compare its text against the recent
 * published posts in the same category. If the shingle overlap is too high
 * it's effectively the same story republished (or a feed re-sent it) and
 * should go to the review queue instead of silently duplicating the blog.
 *
 * Technique: character 5-gram (shingle) Jaccard similarity over a
 * normalized text form — cheap, dependency-free, and robust to the light
 * rewording a spinner produces. Synthesized from fast-diff / simhash
 * heuristics used by news-aggregator dedupe layers.
 */

const NORMALIZE = (s: string) =>
  s
    .toLowerCase()
    .replace(/<[^>]+>/g, " ")
    .replace(/[^a-z0-9\s]/g, " ")
    .replace(/\s+/g, " ")
    .trim();

function shingles(text: string, n = 5): Set<string> {
  const t = NORMALIZE(text);
  const out = new Set<string>();
  for (let i = 0; i + n <= t.length; i += 1) {
    out.add(t.slice(i, i + n));
  }
  return out;
}

function jaccard(a: Set<string>, b: Set<string>): number {
  if (a.size === 0 || b.size === 0) return 0;
  let inter = 0;
  const [small, large] = a.size < b.size ? [a, b] : [b, a];
  for (const k of small) if (large.has(k)) inter++;
  return inter / (a.size + b.size - inter);
}

export interface NearDupResult {
  isNearDup: boolean;
  similarity: number;
  against: number | null; // post id it most resembles
  title: string | null;
}

/**
 * Compare `post` (already spun, in `content_html`) against the N most
 * recent published posts in the same category. Returns the strongest match.
 * `threshold` defaults to 0.75 (same-story, lightly reworded).
 */
export async function detectNearDup(
  post: PostRow,
  threshold = 0.75,
  limit = 15
): Promise<NearDupResult> {
  const d = await db();
  const candidates = await d
    .prepare(
      `SELECT id, title, content_html FROM posts
       WHERE status = 'published' AND category = ? AND id != ?
       ORDER BY published_at DESC LIMIT ?`
    )
    .all(post.category ?? "", post.id, limit) as unknown as { id: number; title: string; content_html: string }[];

  const mine = shingles(post.content_html ?? "");
  let best = 0;
  let bestId: number | null = null;
  let bestTitle: string | null = null;

  for (const c of candidates) {
    const s = jaccard(mine, shingles(c.content_html ?? ""));
    if (s > best) {
      best = s;
      bestId = c.id;
      bestTitle = c.title;
    }
  }

  return { isNearDup: best >= threshold, similarity: best, against: bestId, title: bestTitle };
}
