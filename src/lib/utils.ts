// Browser-safe utilities. Node-only helpers (sha256, adminToken) live in
// ./crypto.ts and are imported directly by server code — do NOT re-export
// them here, because this module is imported by client components and the
// bundler would then try to include node:crypto in the browser bundle.

export function slugify(input: string, max = 80): string {
  const s = input
    .toLowerCase()
    .normalize("NFKD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/&/g, " and ")
    .replace(/[^a-z0-9\s-]/g, "")
    .replace(/[\s-]+/g, "-")
    .replace(/^-+|-+$/g, "");
  return s.slice(0, max) || "post";
}

export function uniqueSlug(base: string, exists: (slug: string) => boolean): string {
  let slug = base;
  let i = 2;
  while (exists(slug)) {
    slug = `${base}-${i++}`;
  }
  return slug;
}

export function wordCount(html: string): number {
  const text = html
    .replace(/<[^>]+>/g, " ")
    .replace(/\s+/g, " ")
    .trim();
  if (!text) return 0;
  return text.split(" ").length;
}

export function readingTime(words: number): number {
  return Math.max(1, Math.round(words / 220));
}

export function htmlToText(html: string, maxWords = 60): string {
  const text = html
    .replace(/<script[\s\S]*?<\/script>/gi, " ")
    .replace(/<style[\s\S]*?<\/style>/gi, " ")
    .replace(/<[^>]+>/g, " ")
    .replace(/&nbsp;/g, " ")
    .replace(/&amp;/g, "&")
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/&rsquo;/g, "’")
    .replace(/&lsquo;/g, "‘")
    .replace(/&ldquo;/g, "“")
    .replace(/&rdquo;/g, "”")
    .replace(/&#8211;|&ndash;/g, "–")
    .replace(/&#8212;|&mdash;/g, "—")
    .replace(/\s+/g, " ")
    .trim();
  const words = text.split(" ");
  if (words.length <= maxWords) return text;
  return words.slice(0, maxWords).join(" ") + "…";
}

/**
 * Whitelist-based HTML sanitizer. Strips everything that is not explicitly
 * allowed; keeps safe attributes only. Applied to all LLM output and to
 * source HTML before storage, so the blog can render content safely.
 */
const ALLOWED_TAGS = new Set([
  "p", "h1", "h2", "h3", "h4", "h5", "h6",
  "ul", "ol", "li", "blockquote", "a", "strong", "em", "b", "i",
  "img", "br", "pre", "code", "figure", "figcaption", "div", "span",
]);
const ALLOWED_ATTRS: Record<string, Set<string>> = {
  a: new Set(["href", "title"]),
  img: new Set(["src", "alt", "loading", "width", "height"]),
  pre: new Set(["class"]),
  code: new Set(["class"]),
};

export function sanitizeHtml(html: string): string {
  // Remove script/style entirely, then walk tags.
  let out = html
    .replace(/<script[\s\S]*?<\/script>/gi, "")
    .replace(/<style[\s\S]*?<\/style>/gi, "")
    .replace(/<!--[\s\S]*?-->/g, "");

  out = out.replace(/<\/?([a-zA-Z][a-zA-Z0-9]*)((\s+[^<>]*?)?)\s*\/?>/g, (match) => {
    const tagMatch = match.match(/^<\/?([a-zA-Z][a-zA-Z0-9]*)/);
    if (!tagMatch) return "";
    const rawTag = tagMatch[1].toLowerCase();
    // Blog post bodies already have an <h1> (the page title) — demote any
    // LLM-emitted h1 to h2 so the heading hierarchy stays valid.
    const tag = rawTag === "h1" ? "h2" : rawTag;
    if (!ALLOWED_TAGS.has(tag)) return ""; // drop unknown tags, keep text
    const closing = match.startsWith("</");
    const attrs = ALLOWED_ATTRS[tag] ?? new Set<string>();
    let kept = "";
    if (!closing) {
      const attrMatches = match.matchAll(/\s([a-zA-Z-]+)\s*=\s*"([^"]*)"/g);
      for (const m of attrMatches) {
        const name = m[1].toLowerCase();
        let value = m[2].replace(/"/g, "");
        if (!attrs.has(name)) continue;
        if (name === "href" || name === "src") {
          if (!/^(https?:|\/|#|data:image\/)/i.test(value)) continue;
          value = value.replace(/[\\]/g, "");
        }
        kept += ` ${name}="${value}"`;
      }
    }
    return closing ? `</${tag}>` : `<${tag}${kept}>`;
  });

  return out.replace(/\n{3,}/g, "\n\n").trim();
}

export function shortUrl(url: string, max = 70): string {
  if (url.length <= max) return url;
  const head = url.slice(0, Math.floor(max * 0.75));
  const tail = url.slice(-Math.floor(max * 0.15));
  return `${head} … ${tail}`;
}

export function formatRelative(ms: number): string {
  const sec = Math.max(1, Math.round((Date.now() - ms) / 1000));
  if (sec < 60) return `${sec}s ago`;
  const min = Math.round(sec / 60);
  if (min < 60) return `${min}m ago`;
  const hr = Math.round(min / 60);
  if (hr < 24) return `${hr}h ago`;
  const day = Math.round(hr / 24);
  return `${day}d ago`;
}
