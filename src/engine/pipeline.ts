import { db, now, type FeedRow, type PostRow } from "@/lib/db";
import { getSettings, type Provider } from "@/lib/settings";
import { sanitizeHtml, wordCount, readingTime, slugify, uniqueSlug } from "@/lib/utils";
import { sha256 } from "@/lib/crypto";
import { safeFetch } from "@/lib/ssrf";
import { detectNearDup } from "@/lib/dedupe-near";
import { uploadMedia } from "@/lib/media";
import { publishDbSnapshot, ensureDbReady } from "@/lib/db-sync";
import { sendAlert } from "./alerts";
import { fetchFeed, type FeedItem } from "./feeds";
import { extractFullText } from "./extractor";
import { rewrite } from "./rewriter";

export interface RunSummary {
  runId: number;
  feedId: number;
  fetched: number;
  processed: number;
  published: number;
  failed: number;
  log: string[];
}

const MAX_IMAGE_BYTES = 4 * 1024 * 1024;
const IMAGE_TYPES = new Set(["image/jpeg", "image/png", "image/webp", "image/gif"]);

function htmlToExcerpt(html: string): string {
  const text = html.replace(/<[^>]+>/g, " ").replace(/\s+/g, " ").trim();
  return text.slice(0, 220) + (text.length > 220 ? "…" : "");
}

/**
 * Localize the <img> tags in content (and the og image) into our storage
 * (R2 or public/media), returning the rewritten HTML. CyberSyn's
 * "store images locally" option, R2-first.
 */
async function localizeImages(
  html: string,
  ogImage: string | null,
  postTitle: string,
  feedName: string,
  sourceUrl: string | null = null
): Promise<{ html: string; ogImage: string | null; media: { url: string; bytes: number; mime: string }[] }> {
  const s = getSettings();
  const media: { url: string; bytes: number; mime: string }[] = [];
  const slug = slugify(postTitle, 60);
  const keyPrefix = `${slugify(feedName, 30)}/${slug}`;

  // Resolve relative img srcs (e.g. /static/browse/... on arxiv.org) against
  // the article's origin so they localize instead of breaking on our domain.
  const resolveUrl = (u: string): string | null => {
    if (/^https?:\/\//i.test(u)) return u;
    if (u.startsWith("/media/")) return null; // already local
    if (!sourceUrl) return null;
    try {
      return new URL(u, sourceUrl).href;
    } catch {
      return null;
    }
  };

  let counter = 0;
  const rewriteSrc = async (src: string): Promise<string | null> => {
    if (!src) return null;
    const abs = resolveUrl(src);
    if (!abs || abs.startsWith("/media/")) return src.startsWith("/media/") ? src : null;
    try {
      // SSRF-guarded fetch: media URLs come from third-party content.
      const res = await safeFetch(abs, {
        signal: AbortSignal.timeout(30_000),
        headers: sourceUrl
          ? { "User-Agent": "Mozilla/5.0 (compatible; CyberCurator media fetcher)", Referer: sourceUrl }
          : { "User-Agent": "Mozilla/5.0 (compatible; CyberCurator media fetcher)" },
        ssrf: {},
      });
      if (!res.ok) return null;
      const mime = (res.headers.get("content-type") ?? "").split(";")[0].trim();
      if (!IMAGE_TYPES.has(mime)) return null;
      const buf = Buffer.from(await res.arrayBuffer());
      if (buf.byteLength > MAX_IMAGE_BYTES) return null;
      const ext = mime === "image/png" ? "png" : mime === "image/webp" ? "webp" : "jpg";
      const stored = await uploadMedia(buf.buffer as ArrayBuffer, mime, `${keyPrefix}/img-${++counter}.${ext}`);
      media.push({ url: stored.url, bytes: stored.bytes, mime: stored.mime });
      return stored.url;
    } catch {
      return null;
    }
  };

  let out = html;
  const matches = [...out.matchAll(/<img([^>]*)src=["']([^"']+)["']([^>]*)>/gi)];
  for (const m of matches) {
    const src = m[2];
    const altMatch = m[1].match(/alt=["']([^"']*)["']/i);
    const newSrc = await rewriteSrc(src);
    if (newSrc) {
      out = out.replace(m[0], `<img${m[1]}alt="${altMatch?.[1] ?? ""}" src="${newSrc}"${m[3]}>`);
    }
  }

  let newOg = ogImage;
  if (newOg && !newOg.startsWith("/media/")) {
    const r = await rewriteSrc(newOg);
    if (r) newOg = r;
  }
  return { html: out, ogImage: newOg, media };
}

/**
 * Process a single already-fetched post: full-text extraction → rewrite →
 * media localization → ready/published. Exported so the admin "retry"
 * action can re-drive a failed post through the pipeline.
 */
export async function processPost(postId: number): Promise<"ready" | "published" | "failed"> {
  const d = db();
  const s = getSettings();
  const post = d
    .prepare("SELECT p.*, f.name AS feed_name FROM posts p JOIN feeds f ON f.id = p.feed_id WHERE p.id = ?")
    .get(postId) as (PostRow & { feed_name: string }) | undefined;
  if (!post) throw new Error("Post not found");

  const feedRow = d.prepare("SELECT * FROM feeds WHERE id = ?").get(post.feed_id) as FeedRow | undefined;
  const feedName = post.feed_name ?? feedRow?.name ?? "Feed";

  try {
    // 1. Full-text extraction (FiveFilters FTR port): when the stored source
    //    is thin, re-fetch the linked article and run Readability on it.
    let content = post.source_html ?? post.content_html ?? "";
    let ogImage = post.og_image;
    const wordsInItem = wordCount(content);
    if (s.fullTextMinWords > 0 && wordsInItem < s.fullTextMinWords && post.source_url) {
      const extracted = await extractFullText(post.source_url);
      if (extracted) {
        content = extracted.contentHtml || content;
        ogImage = ogImage ?? extracted.ogImage;
      }
    }
    if (!content || !content.trim()) throw new Error("No content after extraction");

    // 2. Rewrite / spin — honor this feed's preferred provider override so
    //    one feed can always spin locally while others use the keyless chain.
    const preferred = (feedRow?.preferred_provider as Provider | null | undefined) ?? null;
    const spun = await rewrite(post.title, content, post.source_url, {
      preferredProvider: preferred,
    });
    const wordCnt = wordCount(spun.contentHtml);

    // 3. Localize media (R2 or local public/media); resolve relative img
    //    srcs against the article origin so they don't break on our domain.
    const localized = await localizeImages(
      spun.contentHtml,
      ogImage,
      spun.title,
      feedName,
      post.source_url ?? null
    );
    const sourceCredit =
      s.linkToSource && post.source_url
        ? `<p class="source-credit">Source: <a href="${post.source_url}" rel="noopener" target="_blank">${post.source_url.replace(/^https?:\/\//, "")}</a></p>`
        : "";
    const fullBody = localized.html + sourceCredit;

    let finalStatus: "ready" | "published" = "ready";
    if (s.autoPublish) {
      // Near-duplicate gate: don't auto-publish what's effectively the same
      // story we already published in this category. Route it to review.
      const nearDup = detectNearDup({ ...post, content_html: fullBody } as PostRow);
      if (nearDup.isNearDup) {
        finalStatus = "ready"; // hold for a human instead of duplicating
        console.info(`[pipeline] post #${postId} near-dup of #${nearDup.against} (${Math.round(nearDup.similarity * 100)}%) → held for review`);
      } else {
        finalStatus = "published";
        const base = slugify(spun.title);
        const exists = (sl: string) =>
          !!d.prepare("SELECT 1 FROM posts WHERE published_slug = ? AND id != ?").get(sl, postId);
        const slug = uniqueSlug(base, exists);
        d.prepare(`UPDATE posts SET published_slug = ?, published_at = ?, status = 'published', updated_at = ? WHERE id = ?`).run(
          slug,
          now(),
          now(),
          postId
        );
      }
    }

    d.prepare(
      `UPDATE posts SET
         title = ?, content_html = ?, og_image = ?, media_json = ?,
         excerpt_text = ?, word_count = ?, read_minutes = ?,
         status = ?, llm_provider = ?, error = NULL, updated_at = ?
       WHERE id = ?`
    ).run(
      spun.title,
      fullBody,
      localized.ogImage,
      JSON.stringify(localized.media),
      htmlToExcerpt(fullBody),
      wordCnt,
      readingTime(wordCnt),
      finalStatus,
      spun.provider,
      now(),
      postId
    );

    return finalStatus;
  } catch (e) {
    d.prepare("UPDATE posts SET status = 'failed', error = ?, updated_at = ? WHERE id = ?").run((e as Error).message, now(), postId);
    throw e;
  }
}

/** Run one feed through the whole curation pipeline. */
export async function runFeed(feedId: number): Promise<RunSummary | null> {
  await ensureDbReady(); // serverless: restore the R2 snapshot before first SQLite open
  const d = db();
  const feed = d.prepare("SELECT * FROM feeds WHERE id = ?").get(feedId) as FeedRow | undefined;
  if (!feed || !feed.active) return null;

  const run = d
    .prepare(`INSERT INTO runs (feed_id, status, started_at) VALUES (?, 'running', ?) RETURNING id`)
    .get(feedId, now()) as { id: number };

  const log: string[] = [];
  let fetched = 0;
  let published = 0;
  let failed = 0;
  let processed = 0;

  try {
    log.push(`Fetching ${feed.url} …`);
    const { feed: parsed, items } = await fetchFeed(feed.url);
    const fresh = items.slice(0, feed.max_items);
    log.push(`Feed "${parsed.title ?? feed.name}" returned ${parsed.items?.length ?? 0} items; processing up to ${fresh.length}`);

    for (const item of fresh) {
      const rawGuid =
        item.guid && item.guid.length > 8
          ? item.guid
          : sha256(`${item.guid}|${item.link ?? ""}|${item.title}`).slice(0, 40);
      // Primary dedupe: same GUID within the feed (stable across runs).
      // Stored guids are `h:<contentHash>:<rawGuid>`, so match on the raw GUID suffix too.
      const dup = d
        .prepare("SELECT 1 AS x FROM posts WHERE feed_id = ? AND (guid = ? OR guid LIKE ?)")
        .get(feedId, rawGuid, `%:${rawGuid}`);
      if (dup) continue;

      // Secondary dedupe: same content hash (story republished under a new GUID)
      const hash = sha256(item.contentHash).slice(0, 40);
      const dupContent = d
        .prepare("SELECT 1 AS x FROM posts WHERE feed_id = ? AND guid LIKE ?")
        .get(feedId, `h:${hash}:%`);
      if (dupContent) continue;

      const postGuid = `h:${hash}:${rawGuid}`;
      const baseTitle = item.title || "Untitled";
      const cat = item.categories[0] ?? feed.category;
      const r = d
        .prepare(
          `INSERT INTO posts (
             feed_id, guid, source_url, source_title, source_html, title, excerpt_text,
             category, og_image, status, created_at, updated_at
           ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 'fetched', ?, ?)`
        )
        .run(
          feedId,
          postGuid,
          item.link ?? null,
          item.title ?? null,
          sanitizeHtml(item.contentHtml) || null,
          baseTitle,
          item.excerpt || null,
          cat,
          item.imageUrl,
          now(),
          now()
        );
      const postId = Number(r.lastInsertRowid);
      fetched++;
      log.push(`+ #${postId} "${baseTitle}"`);

      try {
        log.push(`  · processing via pipeline (${getSettings().rewriteProvider})`);
        const status = await processPost(postId);
        if (status === "published") published++;
        processed++;
        log.push(`  · → ${status}`);
      } catch (e) {
        failed++;
        log.push(`  ✗ failed: ${(e as Error).message}`);
      }
    }

    d.prepare("UPDATE feeds SET last_run_at = ?, last_error = NULL WHERE id = ?").run(now(), feedId);
    d.prepare("UPDATE runs SET status = 'done', fetched = ?, published = ?, failed = ?, finished_at = ?, log = ? WHERE id = ?")
      .run(fetched, published, failed, now(), JSON.stringify(log), run.id);
    await publishDbSnapshot().catch(() => {}); // serverless persistence (no-op on local FS)
    return { runId: Number(run.id), feedId, fetched, published, failed, processed, log };
  } catch (e) {
    const msg = (e as Error).message;
    d.prepare("UPDATE feeds SET last_run_at = ?, last_error = ? WHERE id = ?").run(now(), msg, feedId);
    d.prepare("UPDATE runs SET status = 'failed', finished_at = ?, log = ? WHERE id = ?")
      .run(now(), JSON.stringify([...log, `✗ ${msg}`]), run.id);
    await publishDbSnapshot().catch(() => {}); // persist last_run_at so the next cron tick is due
    // Alert on run failure (best-effort, never blocks the pipeline).
    await sendAlert({
      kind: "run-failed",
      title: `Feed run failed: ${feed.name}`,
      detail: msg,
      feedId,
      feedName: feed.name,
    }).catch(() => {});
    return { runId: Number(run.id), feedId, fetched, published: 0, failed, processed: 0, log: [...log, `✗ ${msg}`] };
  }
}

/** All due feeds right now; called by the scheduler and cron routes. */
export async function runDueFeeds(): Promise<RunSummary[]> {
  await ensureDbReady();
  const d = db();
  const due = d
    .prepare(
      `SELECT * FROM feeds
       WHERE active = 1 AND interval_minutes > 0
         AND (last_run_at IS NULL OR last_run_at + interval_minutes * 60000 <= ?)`
    )
    .all(now()) as unknown as FeedRow[];
  const out: RunSummary[] = [];
  for (const f of due) {
    const s = await runFeed(f.id);
    if (s) out.push(s);
  }
  return out;
}

/**
 * Ingest a one-off article by URL — for stories that don't live in any feed.
 * Fetches the page, runs Readability, stores it as a post under a virtual
 * "Manual" feed, and drives it through the same spin/media/publish pipeline.
 * Dedupes by URL hash so re-ingesting the same link is a no-op.
 */
export async function ingestOneOff(sourceUrl: string, category = "Manual"): Promise<PostRow> {
  await ensureDbReady();
  const d = db();

  // Ensure a virtual "Manual" feed exists to own one-off posts.
  let manualFeed = d
    .prepare("SELECT id FROM feeds WHERE name = ? AND url = ?")
    .get("Manual (one-off)", "manual://one-off") as { id: number } | undefined;
  if (!manualFeed) {
    const r = d
      .prepare("INSERT INTO feeds (name, url, category, interval_minutes, active) VALUES ('Manual (one-off)', 'manual://one-off', 'Manual', 0, 0) RETURNING id")
      .get() as { id: number };
    manualFeed = { id: Number(r.id) };
  }
  const feedId = manualFeed.id;

  const guid = `url:${sha256(sourceUrl).slice(0, 32)}`;
  const dup = d.prepare("SELECT id FROM posts WHERE feed_id = ? AND guid = ?").get(feedId, guid) as { id: number } | undefined;
  if (dup) {
    // Already ingested — refresh it through the pipeline if not yet published.
    const existing = d.prepare("SELECT * FROM posts WHERE id = ?").get(dup.id) as unknown as PostRow;
    if (existing.status !== "published") {
      await processPost(dup.id);
    }
    await publishDbSnapshot().catch(() => {});
    return d.prepare("SELECT * FROM posts WHERE id = ?").get(dup.id) as unknown as PostRow;
  }

  // Fetch + extract
  const extracted = await extractFullText(sourceUrl);
  if (!extracted || !extracted.contentHtml || !extracted.contentHtml.trim()) {
    throw new Error("Could not extract article content from that URL");
  }

  const title = extracted.title || sourceUrl;
  const r = d
    .prepare(
      `INSERT INTO posts (
         feed_id, guid, source_url, source_title, source_html, title, excerpt_text,
         category, og_image, status, created_at, updated_at
       ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 'fetched', ?, ?)`
    )
    .run(
      feedId,
      guid,
      sourceUrl,
      extracted.title ?? null,
      sanitizeHtml(extracted.contentHtml) || null,
      title,
      extracted.excerpt || null,
      category,
      extracted.ogImage,
      now(),
      now()
    );
  const postId = Number(r.lastInsertRowid);

  await processPost(postId);
  await publishDbSnapshot().catch(() => {});
  return d.prepare("SELECT * FROM posts WHERE id = ?").get(postId) as unknown as PostRow;
}
