/**
 * Article media extraction/embedding helpers (pure — no I/O, unit-tested).
 *
 * Why this exists: the LLM rewrite ("spin") step returns text-only HTML, so
 * any <img> tags in the source article are lost before media localization
 * ever sees them. The pipeline therefore extracts image references from the
 * SOURCE html deterministically (see extractImageRefs), localizes them via
 * the existing localizeImages() pass, and embeds the resulting <figure>
 * blocks into the spun body at sensible positions (embedFigures).
 */

export interface ImageRef {
  src: string;
  alt: string;
}

/** Body images embedded per post (featured/hero image is separate). */
export const MAX_BODY_IMAGES = 6;

function escapeAttr(s: string): string {
  return s
    .replace(/&/g, "&amp;")
    .replace(/"/g, "&quot;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;");
}

/** Decode the handful of entities that show up in alt attributes. */
function decodeEntities(s: string): string {
  return s
    .replace(/&amp;/g, "&")
    .replace(/&quot;/g, '"')
    .replace(/&#0?39;|&apos;/g, "'")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&nbsp;/g, " ");
}

function attrValue(attrs: string, name: string): string | null {
  const m = attrs.match(new RegExp(`\\b${name}\\s*=\\s*(?:"([^"]*)"|'([^']*)')`, "i"));
  if (!m) return null;
  return m[1] ?? m[2] ?? null;
}

/** src values that are placeholders rather than real images. */
const PLACEHOLDER_RE = /(?:placeholder|spacer|blank|transparent|loading|pixel|1x1)[^/]*\.(?:gif|png|jpe?g|webp)(?:\?|$)/i;

/**
 * Extract usable <img> references from article HTML, in document order,
 * de-duplicated by src. Prefers src, falling back to data-src when src is
 * a lazy-load placeholder or a data: URI. Skips 1x1 tracking pixels and
 * data: URIs with no usable fallback.
 */
export function extractImageRefs(html: string, limit = 8): ImageRef[] {
  if (!html) return [];
  const out: ImageRef[] = [];
  const seen = new Set<string>();
  for (const m of html.matchAll(/<img\b([^>]*)>/gi)) {
    const attrs = m[1];
    // 1x1 tracking pixels / spacers carry explicit tiny dimensions.
    const w = attrValue(attrs, "width");
    const h = attrValue(attrs, "height");
    if (w === "1" && h === "1") continue;

    let src = (attrValue(attrs, "src") ?? "").trim();
    if (!src || src.startsWith("data:") || PLACEHOLDER_RE.test(src)) {
      src = (attrValue(attrs, "data-src") ?? "").trim();
    }
    if (!src || src.startsWith("data:") || src.startsWith("javascript:")) continue;
    if (seen.has(src)) continue;
    seen.add(src);

    const alt = decodeEntities((attrValue(attrs, "alt") ?? "").replace(/<[^>]+>/g, " "))
      .replace(/\s+/g, " ")
      .trim()
      .slice(0, 160);
    out.push({ src, alt });
    if (out.length >= limit) break;
  }
  return out;
}

/**
 * Keep only refs that can actually be resolved: absolute http(s) URLs, or
 * any non-scheme relative reference when we have the article URL to resolve
 * against (localizeImages does the resolution).
 */
export function filterUsableRefs(refs: ImageRef[], sourceUrl: string | null): ImageRef[] {
  return refs.filter((r) => {
    if (/^https?:\/\//i.test(r.src)) return true;
    if (r.src.startsWith("//")) return true; // protocol-relative; localizeImages resolves via URL()
    if (sourceUrl && !/^[a-z][a-z0-9+.-]*:/i.test(r.src)) return true;
    return false;
  });
}

/** Build <figure> markup for refs (srcs are localized afterwards). */
export function buildFiguresHtml(refs: ImageRef[]): string {
  return refs
    .map((r) => `<figure><img src="${escapeAttr(r.src)}" alt="${escapeAttr(r.alt)}" loading="lazy"></figure>`)
    .join("\n");
}

/** Split localized HTML back into individual <figure>…</figure> blocks. */
export function splitFigureTags(html: string): string[] {
  if (!html) return [];
  return [...html.matchAll(/<figure\b[^>]*>[\s\S]*?<\/figure>/gi)].map((m) => m[0]);
}

/**
 * Salvage a featured-image URL from raw article HTML meta tags
 * (og:image, then twitter:image). Used when full-text extraction fails
 * (bot-walled pages often still serve the meta tags in the initial HTML,
 * or even a challenge page that carries them): the post keeps its feed
 * text but still gets a hero image.
 */
export function salvageOgImage(html: string, pageUrl: string): string | null {
  if (!html) return null;
  const patterns = [
    /<meta[^>]+property=["']og:image["'][^>]+content=["']([^"']+)["']/i,
    /<meta[^>]+content=["']([^"']+)["'][^>]+property=["']og:image["']/i,
    /<meta[^>]+name=["']twitter:image["'][^>]+content=["']([^"']+)["']/i,
    /<meta[^>]+content=["']([^"']+)["'][^>]+name=["']twitter:image["']/i,
  ];
  for (const re of patterns) {
    const raw = html.match(re)?.[1]?.trim();
    if (!raw) continue;
    const decoded = decodeEntities(raw);
    try {
      const abs = new URL(decoded, pageUrl).href;
      if (/^https?:\/\//i.test(abs)) return abs;
    } catch {
      // try the next pattern / give up below
    }
  }
  return null;
}

export function hasInlineImage(html: string | null | undefined): boolean {
  return !!html && /<img\b/i.test(html);
}

/**
 * Embed figures into an article body: first image after the opening
 * paragraph, second near the middle, the rest before the closing source
 * credit (or the end of the body). Bodies without </p> get all figures
 * appended at the end.
 */
export function embedFigures(bodyHtml: string, figures: string[]): string {
  if (!figures.length) return bodyHtml;
  const body = bodyHtml ?? "";

  // Insertion must land before the trailing source-credit paragraph when
  // the body was already composed (backfill path).
  const creditIdx = body.search(/<p\s+class="source-credit"/i);
  const endOff = creditIdx >= 0 ? creditIdx : body.length;
  const head = body.slice(0, endOff);
  const tail = body.slice(endOff);

  const paraEnds: number[] = [];
  for (const m of head.matchAll(/<\/p>/gi)) paraEnds.push(m.index + m[0].length);

  const inserts = new Map<number, string[]>();
  const at = (off: number, fig: string) => {
    const arr = inserts.get(off) ?? [];
    arr.push(fig);
    inserts.set(off, arr);
  };

  figures.forEach((fig, i) => {
    if (i === 0 && paraEnds.length > 0) {
      at(paraEnds[0], fig);
    } else if (i === 1 && paraEnds.length > 1) {
      at(paraEnds[Math.floor(paraEnds.length / 2)], fig);
    } else {
      at(head.length, fig);
    }
  });

  let out = head;
  for (const off of [...inserts.keys()].sort((a, b) => b - a)) {
    const block = inserts.get(off)!.join("\n");
    const before = out.slice(0, off);
    const after = out.slice(off);
    out = `${before}${before && !before.endsWith("\n") ? "\n" : ""}${block}\n${after}`;
  }
  return out + tail;
}
