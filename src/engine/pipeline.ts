import { db, instanceId, now, purgeRetentionData, type FeedRow, type PostRow } from "@/lib/db";
import { getSettings, type Provider } from "@/lib/settings";
import { escapeHtml, sanitizeHtml, wordCount, readingTime, slugify, uniqueSlug, BROWSER_USER_AGENT } from "@/lib/utils";
import { buildFiguresHtml, embedFigures, extractImageRefs, filterUsableRefs, hasInlineImage, splitFigureTags, MAX_BODY_IMAGES } from "@/lib/article-media";
import type { ExtractedArticle } from "./extractor";
import { sha256 } from "@/lib/crypto";
import { readResponseBufferCapped, safeFetch } from "@/lib/ssrf";
import { detectNearDup } from "@/lib/dedupe-near";
import { uploadMedia, makeWebpVariants } from "@/lib/media";
import { publishDbSnapshot, ensureDbReady } from "@/lib/db-sync";
import { sendAlert } from "./alerts";
import { rewrite } from "./rewriter";

// Lazy-loaded parser bundles. jsdom (extractor) and rss-parser (feeds)
// are heavy and must stay OUT of the /api/run + /api/cron/run serverless
// init graph: on Vercel their presence in the route bundle caused
// function-init failures (empty-body HTTP 500 on every pipeline route)
// while all other routes worked. Importing them at first use keeps cold
// starts light and confines any parser breakage to the run itself,
// where it is caught and reported per-feed.
async function loadFetchFeed() {
  const m = await import("./feeds");
  return m.fetchFeed;
}

async function loadExtractFullText() {
  const m = await import("./extractor");
  return m.extractFullText;
}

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
): Promise<{ html: string; ogImage: string | null; ogVariants: { w: number; url: string }[]; media: { url: string; bytes: number; mime: string }[] }> {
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

  const rewriteSrc = async (
    src: string
  ): Promise<{ url: string; variants: { w: number; url: string }[] } | null> => {
    if (!src) return null;
    const abs = resolveUrl(src);
    if (!abs || abs.startsWith("/media/")) return src.startsWith("/media/") ? { url: src, variants: [] } : null;
    try {
      // SSRF-guarded fetch: media URLs come from third-party content.
      const res = await safeFetch(abs, {
        signal: AbortSignal.timeout(30_000),
        // Browser UA + source Referer: image CDNs/hosts routinely 403
        // unknown bot agents on hotlink-protected media.
        headers: sourceUrl
          ? { "User-Agent": BROWSER_USER_AGENT, Referer: sourceUrl }
          : { "User-Agent": BROWSER_USER_AGENT },
        ssrf: {},
      });
      if (!res.ok) return null;
      const mime = (res.headers.get("content-type") ?? "").split(";")[0].trim();
      if (!IMAGE_TYPES.has(mime)) return null;
      const buf = await readResponseBufferCapped(res, MAX_IMAGE_BYTES).catch(() => null);
      if (!buf || buf.byteLength === 0) return null;
      // Content-addressed key: re-processing the same image overwrites the
      // same object instead of minting img-1, img-2, ... forever (which
      // also leaked storage on every retry of a failed post).
      const ext = mime === "image/png" ? "png" : mime === "image/webp" ? "webp" : mime === "image/gif" ? "gif" : "jpg";
      const digest = sha256(buf.toString("binary")).slice(0, 20);
      const stored = await uploadMedia(new Uint8Array(buf).buffer as ArrayBuffer, mime, `${keyPrefix}/${digest}.${ext}`);
      media.push({ url: stored.url, bytes: stored.bytes, mime: stored.mime });
      const variants: { w: number; url: string }[] = [];
      if (mime !== "image/gif") {
        try {
          const vm = await makeWebpVariants(new Uint8Array(buf).buffer as ArrayBuffer, [640, 1280]);
          for (const [w, vb] of vm) {
            const vstored = await uploadMedia(vb, "image/webp", `${keyPrefix}/${digest}-${w}.webp`);
            variants.push({ w, url: vstored.url });
          }
        } catch {
          // Variants are progressive enhancement — never fail localization.
        }
      }
      return { url: stored.url, variants };
    } catch {
      return null;
    }
  };

  let out = html;
  const matches = [...out.matchAll(/<img([^>]*)src=["']([^"']+)["']([^>]*)>/gi)];
  for (const m of matches) {
    const src = m[2];
    const rewritten = await rewriteSrc(src);
    if (rewritten) {
      let pre = m[1];
      let post = m[3];
      let extra = "";
      if (rewritten.variants.length > 0) {
        // Our generated variants supersede any publisher-supplied srcset/sizes.
        const strip = (a: string) => a.replace(/\s(?:srcset|sizes)\s*=\s*(?:"[^"]*"|'[^']*')/gi, "");
        pre = strip(pre);
        post = strip(post);
        const ss = rewritten.variants.map((v) => `${v.url} ${v.w}w`).join(", ");
        extra += ` srcset="${ss}" sizes="(max-width: 768px) 100vw, 768px"`;
      }
      if (!/\bloading\s*=/i.test(pre + post)) extra += ` loading="lazy"`;
      out = out.replace(m[0], `<img${pre}src="${rewritten.url}"${extra}${post}>`);
    }
  }

  let newOg = ogImage;
  let ogVariants: { w: number; url: string }[] = [];
  if (newOg && !newOg.startsWith("/media/")) {
    const r = await rewriteSrc(newOg);
    if (r) {
      newOg = r.url;
      ogVariants = r.variants;
    }
  }
  return { html: out, ogImage: newOg, ogVariants, media };
}

/**
 * Process a single already-fetched post: full-text extraction → rewrite →
 * media localization → ready/published. Exported so the admin "retry"
 * action can re-drive a failed post through the pipeline.
 */
export async function processPost(postId: number): Promise<"ready" | "published" | "failed"> {
  const d = await db();
  const s = await getSettings();
  const post = await d
    .prepare("SELECT p.*, f.name AS feed_name FROM posts p JOIN feeds f ON f.id = p.feed_id WHERE p.id = ?")
    .get(postId) as (PostRow & { feed_name: string }) | undefined;
  if (!post) throw new Error("Post not found");
  if (post.status === "published") return "published";
  // Mark in-flight so a crashed/duplicate invocation is visible in the UI
  // and a later automatic retry can find it (see reapStuckRuns).
  await d.prepare("UPDATE posts SET status = 'processing', updated_at = ? WHERE id = ?").run(now(), postId);

  const feedRow = await d.prepare("SELECT * FROM feeds WHERE id = ?").get(post.feed_id) as FeedRow | undefined;
  const feedName = post.feed_name ?? feedRow?.name ?? "Feed";

  try {
    // 1. Full-text extraction (FiveFilters FTR port): when the stored source
    //    is thin, re-fetch the linked article and run Readability on it.
    let content = post.source_html ?? post.content_html ?? "";
    let ogImage = post.og_image;
    let extracted: ExtractedArticle | null = null;
    let extractionTried = false;
    const wordsInItem = wordCount(content);
    if (s.fullTextMinWords > 0 && wordsInItem < s.fullTextMinWords && post.source_url) {
      try {
        const extractFullText = await loadExtractFullText();
        extractionTried = true;
        extracted = await extractFullText(post.source_url);
        if (extracted) {
          content = extracted.contentHtml || content;
          ogImage = ogImage ?? extracted.ogImage;
        }
      } catch (e) {
        // Extraction is an enhancement over the feed's own content —
        // never let a parser failure sink the post.
        console.warn(
          `[pipeline] full-text extraction unavailable for post ${postId}:`,
          (e as Error).message
        );
      }
    }
    if (!content || !content.trim()) throw new Error("No content after extraction");

    // 1b. Media source: images must be harvested from SOURCE html — the spin
    //     output is text-only. Feed content:encoded often carries no <img>
    //     at all (screenshots live only on the article page), so when the
    //     feed text yielded no images and no og image, consult the article
    //     page (reusing the extraction above when it already ran).
    let mediaHtml = content;
    let imageRefs = filterUsableRefs(extractImageRefs(mediaHtml), post.source_url ?? null);
    if (imageRefs.length === 0 && !ogImage && post.source_url) {
      try {
        if (!extracted && !extractionTried) {
          const extractFullText = await loadExtractFullText();
          extracted = await extractFullText(post.source_url);
        }
        if (extracted) {
          ogImage = ogImage ?? extracted.ogImage;
          if (extractImageRefs(extracted.contentHtml).length > 0) mediaHtml = extracted.contentHtml;
        }
      } catch {
        // Media is an enhancement — never let it sink the post.
      }
      imageRefs = filterUsableRefs(extractImageRefs(mediaHtml), post.source_url ?? null);
    }

    // 2. Rewrite / spin — honor this feed's preferred provider override so
    //    one feed can always spin locally while others use the keyless chain.
    const preferred = (feedRow?.preferred_provider as Provider | null | undefined) ?? null;
    const spun = await rewrite(post.title, content, post.source_url, {
      preferredProvider: preferred,
    });
    const wordCnt = wordCount(spun.contentHtml);

    // 3. Localize media (R2 or local public/media); resolve relative img
    //    srcs against the article origin so they don't break on our domain.
    //    The spin returns text-only HTML, so images are localized from the
    //    SOURCE refs harvested above (featured = og image or first ref) and
    //    embedded into the spun body. A failed localization keeps its remote
    //    src and hotlinks instead of disappearing.
    const featuredSrc = ogImage ?? imageRefs[0]?.src ?? null;
    const bodyRefs = imageRefs.filter((r) => r.src !== featuredSrc).slice(0, MAX_BODY_IMAGES);
    const localized = await localizeImages(
      buildFiguresHtml(bodyRefs),
      featuredSrc,
      spun.title,
      feedName,
      post.source_url ?? null
    );
    const bodyHtml = embedFigures(spun.contentHtml, splitFigureTags(localized.html));
    // CRITICAL: source_url is attacker-controlled (feed publisher). It must
    // be scheme-validated AND HTML-escaped before interpolation — previously
    // a URL like https://x.example/"><svg onload=...> broke out of the href
    // and injected markup that sanitizeHtml (applied to the article body
    // upstream) never saw. The composed credit is sanitized as a final net.
    const safeSourceUrl =
      post.source_url && /^https?:\/\/[^\s"'<>\]]+$/i.test(post.source_url) ? post.source_url : null;
    const sourceCredit =
      s.linkToSource && safeSourceUrl
        ? sanitizeHtml(
            `<p class="source-credit">Source: <a href="${escapeHtml(safeSourceUrl)}" rel="noopener" target="_blank">${escapeHtml(safeSourceUrl.replace(/^https?:\/\//, ""))}</a></p>`
          )
        : s.linkToSource && post.source_url
          ? // Untrusted/malformed source URL: credit as inert escaped text, never as a link.
            sanitizeHtml(`<p class="source-credit">Source: ${escapeHtml(post.source_url.replace(/^https?:\/\//, ""))}</p>`)
          : "";
    const fullBody = bodyHtml + sourceCredit;

    let finalStatus: "ready" | "published" = "ready";
    if (s.autoPublish) {
      // Near-duplicate gate: don't auto-publish what's effectively the same
      // story we already published in this category. Route it to review.
      const nearDup = await detectNearDup({ ...post, content_html: fullBody } as PostRow);
      if (nearDup.isNearDup) {
        finalStatus = "ready"; // hold for a human instead of duplicating
        console.info(`[pipeline] post #${postId} near-dup of #${nearDup.against} (${Math.round(nearDup.similarity * 100)}%) → held for review`);
      } else {
        finalStatus = "published";
        const base = slugify(spun.title);
        const exists = async (sl: string) =>
          !!(await d.prepare("SELECT 1 FROM posts WHERE published_slug = ? AND id != ?").get(sl, postId));
        const slug = await uniqueSlug(base, exists);
        await d.prepare(`UPDATE posts SET published_slug = ?, published_at = ?, status = 'published', updated_at = ? WHERE id = ?`).run(
          slug,
          now(),
          now(),
          postId
        );
      }
    }

    await d.prepare(
      `UPDATE posts SET
         title = ?, content_html = ?, og_image = ?, og_image_640 = ?, og_image_1280 = ?, media_json = ?,
         excerpt_text = ?, word_count = ?, read_minutes = ?,
         status = ?, llm_provider = ?, error = NULL, updated_at = ?
       WHERE id = ?`
    ).run(
      spun.title,
      fullBody,
      localized.ogImage,
      localized.ogVariants.find((v) => v.w === 640)?.url ?? null,
      localized.ogVariants.find((v) => v.w === 1280)?.url ?? null,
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
    await d.prepare("UPDATE posts SET status = 'failed', error = ?, updated_at = ? WHERE id = ?").run((e as Error).message, now(), postId);
    throw e;
  }
}

/**
 * Backfill media for an already-processed post (admin "Add media" action):
 * harvest images from the stored source HTML (or the live article page when
 * the feed carried none), localize them, and embed them into the existing
 * body without re-spinning. Idempotent: a post that already has inline
 * images and a featured image is left untouched.
 */
export async function refreshPostMedia(postId: number): Promise<{ changed: boolean; reason: string }> {
  const d = await db();
  const post = await d
    .prepare("SELECT p.*, f.name AS feed_name FROM posts p JOIN feeds f ON f.id = p.feed_id WHERE p.id = ?")
    .get(postId) as (PostRow & { feed_name: string }) | undefined;
  if (!post) throw new Error("Post not found");
  if (post.status === "processing") return { changed: false, reason: "Post is still processing" };
  if (post.status === "discarded") return { changed: false, reason: "Post is discarded" };

  const hasBody = hasInlineImage(post.content_html);
  if (hasBody && post.og_image) return { changed: false, reason: "Post already has images" };

  let mediaHtml = post.source_html ?? "";
  let ogImage: string | null = post.og_image;
  let refs = filterUsableRefs(extractImageRefs(mediaHtml), post.source_url ?? null);
  if (refs.length === 0 && post.source_url) {
    try {
      const extractFullText = await loadExtractFullText();
      const extracted = await extractFullText(post.source_url);
      if (extracted) {
        ogImage = ogImage ?? extracted.ogImage;
        if (extractImageRefs(extracted.contentHtml).length > 0) mediaHtml = extracted.contentHtml;
      }
    } catch {
      // Fall through to the no-media result below.
    }
    refs = filterUsableRefs(extractImageRefs(mediaHtml), post.source_url ?? null);
  }

  const featuredSrc = ogImage ?? refs[0]?.src ?? null;
  const bodyRefs = refs.filter((r) => r.src !== featuredSrc).slice(0, MAX_BODY_IMAGES);
  if (!featuredSrc && bodyRefs.length === 0) {
    return { changed: false, reason: "No images found at the source" };
  }

  const localized = await localizeImages(
    buildFiguresHtml(bodyRefs),
    featuredSrc,
    post.title,
    post.feed_name ?? "Feed",
    post.source_url ?? null
  );
  const figures = splitFigureTags(localized.html);
  const newBody = hasBody ? (post.content_html ?? "") : embedFigures(post.content_html ?? "", figures);

  await d.prepare(
    `UPDATE posts SET
       content_html = ?, og_image = ?, og_image_640 = ?, og_image_1280 = ?, media_json = ?,
       updated_at = ?
     WHERE id = ?`
  ).run(
    newBody,
    localized.ogImage,
    localized.ogVariants.find((v) => v.w === 640)?.url ?? post.og_image_640 ?? null,
    localized.ogVariants.find((v) => v.w === 1280)?.url ?? post.og_image_1280 ?? null,
    JSON.stringify(localized.media),
    now(),
    postId
  );
  await publishDbSnapshot().catch(() => {});
  return {
    changed: true,
    reason:
      figures.length > 0
        ? `${figures.length} image${figures.length === 1 ? "" : "s"} added`
        : "Featured image set",
  };
}

/** Run one feed through the whole curation pipeline. */
export async function runFeed(feedId: number): Promise<RunSummary | null> {
  await ensureDbReady(); // serverless: restore the R2 snapshot before first SQLite open
  const d = await db();
  const feed = await d.prepare("SELECT * FROM feeds WHERE id = ?").get(feedId) as FeedRow | undefined;
  if (!feed || !feed.active) return null;

  await reapStuckRuns();

  // Per-feed lock (DB-backed, so it works across serverless instances):
  // two overlapping invocations (cron + manual click) must not process the
  // same feed twice and double-publish. Locks older than 20 minutes are
  // considered abandoned and may be stolen.
  const LOCK_STALE_MS = 20 * 60 * 1000;
  const lockToken = instanceId();
  const lockRow = await d
    .prepare(
      `UPDATE feeds SET locked_at = ?, locked_by = ?
       WHERE id = ? AND active = 1 AND (locked_at IS NULL OR locked_at < ?)
       RETURNING id`
    )
    .get(now(), lockToken, feedId, now() - LOCK_STALE_MS) as { id: number } | undefined;
  if (!lockRow) {
    console.info(`[pipeline] feed ${feedId} is locked by another run — skipping`);
    return null;
  }
  const releaseLock = async (): Promise<void> => {
    try {
      await d.prepare("UPDATE feeds SET locked_at = NULL, locked_by = NULL WHERE id = ? AND locked_by = ?").run(feedId, lockToken);
    } catch {}
  };

  const run = await d
    .prepare(`INSERT INTO runs (feed_id, status, started_at) VALUES (?, 'running', ?) RETURNING id`)
    .get(feedId, now()) as { id: number };

  const log: string[] = [];
  let fetched = 0;
  let published = 0;
  let failed = 0;
  let processed = 0;

  try {
    log.push(`Fetching ${feed.url} …`);
    const fetchFeed = await loadFetchFeed();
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
      const dup = await d
        .prepare("SELECT 1 AS x FROM posts WHERE feed_id = ? AND (guid = ? OR guid LIKE ?)")
        .get(feedId, rawGuid, `%:${rawGuid}`);
      if (dup) continue;

      // Secondary dedupe: same content hash (story republished under a new GUID)
      const hash = sha256(item.contentHash).slice(0, 40);
      const dupContent = await d
        .prepare("SELECT 1 AS x FROM posts WHERE feed_id = ? AND guid LIKE ?")
        .get(feedId, `h:${hash}:%`);
      if (dupContent) continue;

      const postGuid = `h:${hash}:${rawGuid}`;
      const baseTitle = item.title || "Untitled";
      const cat = item.categories[0] ?? feed.category;
      const r = await d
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
        log.push(`  · processing via pipeline (${(await getSettings()).rewriteProvider})`);
        const status = await processPost(postId);
        if (status === "published") published++;
        processed++;
        log.push(`  · → ${status}`);
      } catch (e) {
        failed++;
        log.push(`  ✗ failed: ${(e as Error).message}`);
      }
    }

    await d.prepare("UPDATE feeds SET last_run_at = ?, last_error = NULL WHERE id = ?").run(now(), feedId);
    await d.prepare("UPDATE runs SET status = 'done', fetched = ?, published = ?, failed = ?, finished_at = ?, log = ? WHERE id = ?")
      .run(fetched, published, failed, now(), JSON.stringify(log), run.id);
    await releaseLock();
    await purgeRetentionData();
    await publishDbSnapshot().catch(() => {}); // serverless persistence (no-op on local FS)
    return { runId: Number(run.id), feedId, fetched, published, failed, processed, log };
  } catch (e) {
    const msg = (e as Error).message;
    await d.prepare("UPDATE feeds SET last_run_at = ?, last_error = ? WHERE id = ?").run(now(), msg, feedId);
    await d.prepare("UPDATE runs SET status = 'failed', finished_at = ?, log = ? WHERE id = ?")
      .run(now(), JSON.stringify([...log, `✗ ${msg}`]), run.id);
    await releaseLock();
    await publishDbSnapshot().catch(() => {}); // persist last_run_at so the next cron tick is due
    // Alert on run failure (best-effort, never blocks the pipeline).
    await sendAlert({
      kind: "run-failed",
      title: `Feed run failed: ${feed.name}`,
      detail: msg,
      feedId,
      feedName: feed.name,
    }).catch(() => {});
    return { runId: Number(run.id), feedId, fetched, published, failed, processed, log: [...log, `✗ ${msg}`] };
  }
}

/**
 * Reap runs that died mid-flight (serverless timeout, OOM, deploy): mark
 * runs stuck in 'running' for >20m as failed and clear stale feed locks.
 * Without this, a single timeout left a feed's run row (and lock) stuck
 * forever and the auto chain could never make progress again.
 */
export async function reapStuckRuns(): Promise<number> {
  const d = await db();
  const cutoff = now() - 20 * 60 * 1000;
  let reaped = 0;
  try {
    const stale = await d
      .prepare("SELECT id, log FROM runs WHERE status = 'running' AND started_at < ?")
      .all(cutoff) as { id: number; log: string | null }[];
    for (const r of stale) {
      let logArr: string[] = [];
      try {
        const parsed: unknown = JSON.parse(r.log ?? "[]");
        if (Array.isArray(parsed)) logArr = parsed.map(String);
      } catch {}
      logArr.push("✗ reaped: run abandoned (stuck >20m — likely a platform timeout)");
      await d.prepare("UPDATE runs SET status = 'failed', finished_at = ?, log = ? WHERE id = ?").run(now(), JSON.stringify(logArr), r.id);
      reaped++;
    }
    await d.prepare("UPDATE feeds SET locked_at = NULL, locked_by = NULL WHERE locked_at IS NOT NULL AND locked_at < ?").run(cutoff);
    if (reaped > 0) console.warn(`[pipeline] reaped ${reaped} stuck run(s)`);
  } catch {}
  return reaped;
}

/** All due feeds right now; called by the scheduler and cron routes. */
export async function runDueFeeds(): Promise<RunSummary[]> {
  await ensureDbReady();
  await reapStuckRuns();
  const d = await db();
  const due = await d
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
  const d = await db();

  // Ensure a virtual "Manual" feed exists to own one-off posts.
  let manualFeed = await d
    .prepare("SELECT id FROM feeds WHERE name = ? AND url = ?")
    .get("Manual (one-off)", "manual://one-off") as { id: number } | undefined;
  if (!manualFeed) {
    const r = await d
      .prepare("INSERT INTO feeds (name, url, category, interval_minutes, active, created_at) VALUES ('Manual (one-off)', 'manual://one-off', 'Manual', 0, 0, ?) RETURNING id")
      .get(now()) as { id: number };
    manualFeed = { id: Number(r.id) };
  }
  const feedId = manualFeed.id;

  const guid = `url:${sha256(sourceUrl).slice(0, 32)}`;
  const dup = await d.prepare("SELECT id FROM posts WHERE feed_id = ? AND guid = ?").get(feedId, guid) as { id: number } | undefined;
  if (dup) {
    // Already ingested — refresh it through the pipeline if not yet published.
    const existing = await d.prepare("SELECT * FROM posts WHERE id = ?").get(dup.id) as unknown as PostRow;
    if (existing.status !== "published") {
      await processPost(dup.id);
    }
    await publishDbSnapshot().catch(() => {});
    return await d.prepare("SELECT * FROM posts WHERE id = ?").get(dup.id) as unknown as PostRow;
  }

  // Fetch + extract (lazy parser; failure degrades to the same
  // user-facing "could not extract" error below)
  const extracted = await loadExtractFullText()
    .then((f) => f(sourceUrl))
    .catch(() => null);
  if (!extracted || !extracted.contentHtml || !extracted.contentHtml.trim()) {
    throw new Error("Could not extract article content from that URL");
  }

  const title = extracted.title || sourceUrl;
  const r = await d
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
  return await d.prepare("SELECT * FROM posts WHERE id = ?").get(postId) as unknown as PostRow;
}
