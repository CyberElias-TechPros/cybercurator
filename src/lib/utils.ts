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

export async function uniqueSlug(base: string, exists: (slug: string) => Promise<boolean>): Promise<string> {
  let slug = base;
  let i = 2;
  while (await exists(slug)) {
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
const VOID_TAGS = new Set(["img", "br"]);
const ALLOWED_ATTRS: Record<string, Set<string>> = {
  a: new Set(["href", "title", "rel", "target"]),
  img: new Set(["src", "alt", "loading", "width", "height", "srcset", "sizes"]),
  p: new Set(["class"]),
  pre: new Set(["class"]),
  code: new Set(["class"]),
};
// Elements whose *contents* are dangerous/meaningless in article bodies.
const DROP_WITH_CONTENTS = new Set([
  "script", "style", "iframe", "object", "embed", "svg", "math", "form",
  "template", "noscript", "head", "title", "link", "meta", "base", "video",
  "audio", "source", "track", "input", "button", "select", "textarea",
]);

function decodeHtmlEntities(value: string): string {
  return value
    .replace(/&#x([0-9a-fA-F]+);?/g, (_, hex) => safeCodePoint(parseInt(hex, 16)))
    .replace(/&#(\d+);?/g, (_, dec) => safeCodePoint(parseInt(dec, 10)))
    .replace(/&quot;/gi, '"')
    .replace(/&apos;/gi, "'")
    .replace(/&lt;/gi, "<")
    .replace(/&gt;/gi, ">")
    .replace(/&nbsp;/gi, " ")
    .replace(/&amp;/gi, "&");
}

function safeCodePoint(code: number): string {
  if (!Number.isInteger(code) || code <= 0 || code > 0x10ffff || (code >= 0xd800 && code <= 0xdfff)) return "";
  try {
    return String.fromCodePoint(code);
  } catch {
    return "";
  }
}

function escapeAttrValue(value: string): string {
  return value
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

function isSafeUrl(raw: string, kind: "href" | "src"): boolean {
  // Decode first so entity/whitespace-obfuscated schemes can't slip through.
  const decoded = decodeHtmlEntities(raw).trim().replace(/[\u0000-\u001f\u007f]/g, "");
  if (!decoded) return false;
  if (decoded.includes("\\")) return false;
  if (decoded.startsWith("//")) return false; // protocol-relative
  if (decoded.startsWith("#")) return kind === "href";
  if (decoded.startsWith("/")) return true;
  const scheme = decoded.match(/^([a-zA-Z][a-zA-Z0-9+.-]*):/)?.[1]?.toLowerCase();
  if (!scheme) return true; // relative path / query
  if (scheme === "http" || scheme === "https") return true;
  if (kind === "href" && (scheme === "mailto" || scheme === "tel")) return true;
  if (kind === "src" && /^data:image\/(?:png|jpe?g|gif|webp);base64,/i.test(decoded)) return true;
  return false;
}

function sanitizeAttrValue(tag: string, name: string, rawValue: string): string | null {
  const value = decodeHtmlEntities(rawValue);
  if (name === "href") return isSafeUrl(value, "href") ? value.trim() : null;
  if (name === "src") return isSafeUrl(value, "src") ? value.trim() : null;
  if (name === "target") return value.trim() === "_blank" ? "_blank" : null;
  if (name === "rel") {
    const tokens = value.toLowerCase().split(/\s+/).filter((t) => ["noopener", "noreferrer", "nofollow", "ugc", "sponsored"].includes(t));
    return tokens.length ? [...new Set(tokens)].join(" ") : null;
  }
  if (name === "loading") return value.trim() === "lazy" || value.trim() === "eager" ? value.trim() : null;
  if (name === "width" || name === "height") {
    const m = value.trim().match(/^(\d{1,5})(px|%)?$/i);
    return m ? `${m[1]}${(m[2] ?? "").toLowerCase()}` : null;
  }
  if (name === "class") {
    const tokens = value.split(/\s+/).filter(Boolean);
    if (tag === "p") return tokens.includes("source-credit") ? "source-credit" : null;
    const safe = tokens.filter((t) => /^[a-zA-Z0-9_-]+$/.test(t));
    return safe.length ? safe.join(" ") : null;
  }
  return value;
}

function escapeStrayLt(text: string): string {
  return text.replace(/</g, "&lt;");
}

export function sanitizeHtml(html: string): string {
  // Drop dangerous containers together with their contents (incl. unclosed).
  let cleaned = html;
  for (const tag of DROP_WITH_CONTENTS) {
    const re = new RegExp(`<${tag}\\b[^>]*>[\\s\\S]*?(?:</${tag}\\s*>|$)`, "gi");
    cleaned = cleaned.replace(re, "");
  }
  cleaned = cleaned.replace(/<!--[\s\S]*?-->/g, "").replace(/<!\[CDATA\[[\s\S]*?\]\]>/g, "");

  const tagRe = /<\/?([a-zA-Z][a-zA-Z0-9]*)((?:\s+[^\s<>"'/=]+(?:\s*=\s*(?:"[^"]*"|'[^']*'|[^\s"'`=<>]+))?)*)\s*\/?>/g;
  let out = "";
  let lastIndex = 0;
  let match: RegExpExecArray | null;
  while ((match = tagRe.exec(cleaned)) !== null) {
    out += escapeStrayLt(cleaned.slice(lastIndex, match.index));
    lastIndex = match.index + match[0].length;

    const rawTag = match[1].toLowerCase();
    const tag = rawTag === "h1" ? "h2" : rawTag;
    if (!ALLOWED_TAGS.has(tag)) continue; // drop unknown tags, keep text
    const closing = match[0].startsWith("</");
    if (closing) {
      if (!VOID_TAGS.has(tag)) out += `</${tag}>`;
      continue;
    }
    const allowed = ALLOWED_ATTRS[tag] ?? new Set<string>();
    let kept = "";
    const seen = new Set<string>();
    const attrString = match[2] ?? "";
    const attrRe = /([a-zA-Z_:][a-zA-Z0-9_:.-]*)(?:\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s"'`=<>]+)))?/g;
    let attrMatch: RegExpExecArray | null;
    while ((attrMatch = attrRe.exec(attrString)) !== null) {
      const name = attrMatch[1].toLowerCase();
      if (!allowed.has(name) || seen.has(name)) continue;
      seen.add(name);
      const rawValue = attrMatch[2] ?? attrMatch[3] ?? attrMatch[4] ?? "";
      const value = sanitizeAttrValue(tag, name, rawValue);
      if (value === null) continue;
      kept += ` ${name}="${escapeAttrValue(value)}"`;
    }
    out += `<${tag}${kept}>`;
  }
  out += escapeStrayLt(cleaned.slice(lastIndex));

  return out.replace(/\n{3,}/g, "\n\n").trim();
}

/** Escape a value for safe interpolation into HTML text or a quoted attribute. */
export function escapeHtml(value: string): string {
  return value
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

/** Escape a user term for use inside a SQLite LIKE pattern (use with ESCAPE '\\'). */
export function escapeLikePattern(value: string): string {
  return value.replace(/\\/g, "\\\\").replace(/%/g, "\\%").replace(/_/g, "\\_");
}

/** Parse a stored/env boolean. Canonical stored form is "1"/"0". */
export function parseStoredBool(value: string | undefined | null, fallback: boolean): boolean {
  if (value === undefined || value === null || value === "") return fallback;
  const v = String(value).trim().toLowerCase();
  if (["1", "true", "yes", "on"].includes(v)) return true;
  if (["0", "false", "no", "off"].includes(v)) return false;
  return fallback;
}

/**
 * Absolute site base URL from env, without a trailing slash.
 * Primary: SITE_URL (server-only). NEXT_PUBLIC_SITE_URL is still honored
 * as a transitional fallback during the rename — the value is public by
 * design (canonicals/OG/sitemap), but app code never reads it client-side,
 * so the NEXT_PUBLIC_ prefix (browser exposure + Vercel lint) is unwanted.
 */
export function siteBaseUrl(): string {
  const env = (process.env.SITE_URL ?? process.env.NEXT_PUBLIC_SITE_URL ?? "").trim();
  if (env) return env.replace(/\/$/, "");
  if (process.env.VERCEL_URL) return `https://${process.env.VERCEL_URL.replace(/\/$/, "")}`;
  return "http://localhost:3000";
}

/** JSON.stringify hardened for safe embedding in inline <script> JSON-LD. */
export function stringifyJsonLd(value: unknown): string {
  return JSON.stringify(value)
    .replace(/</g, "\\u003c")
    .replace(/>/g, "\\u003e")
    .replace(/&/g, "\\u0026")
    .replace(/\u2028/g, "\\u2028")
    .replace(/\u2029/g, "\\u2029");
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

export function looksLikeHtml(text: string): boolean {
  const head = text.slice(0, 1024).toLowerCase();
  return head.includes("<!doctype html") || head.includes("<html");
}

/**
 * Best feed URL advertised in an HTML page's <link rel="alternate"> tags.
 * RSS preferred, then Atom, then JSON Feed. Returns the raw href (possibly
 * relative) or null. Regex over the first 200KB — autodiscovery only ever
 * needs the document head, not a full DOM parse.
 */
export function findFeedLink(html: string): string | null {
  const candidates: { rank: number; href: string }[] = [];
  const linkTags = html.slice(0, 200_000).match(/<link\b[^>]*>/gi) ?? [];
  for (const tag of linkTags) {
    const rel = /\brel\s*=\s*["']([^"']*)["']/i.exec(tag)?.[1] ?? "";
    if (!/\balternate\b/i.test(rel)) continue;
    const href = /\bhref\s*=\s*["']([^"']*)["']/i.exec(tag)?.[1]?.trim();
    if (!href) continue;
    const type = (/\btype\s*=\s*["']([^"']*)["']/i.exec(tag)?.[1] ?? "").toLowerCase();
    const rank = type.includes("rss") ? 0 : type.includes("atom") ? 1 : type.includes("json") ? 2 : 3;
    candidates.push({ rank, href });
  }
  candidates.sort((a, b) => a.rank - b.rank);
  return candidates[0]?.href ?? null;
}

/** Cheap bot sniff for view counting (UA-only; no fingerprinting, no storage). */
export function isBotUserAgent(ua: string): boolean {
  return /bot|crawl|spider|slurp|bingpreview|facebookexternalhit|twitterbot|whatsapp|telegram|discordbot|semrush|ahrefs|mj12|dotbot|petalbot|bytespider/i.test(ua);
}

/**
 * Outbound-fetch identity policy (feeds, extraction, media):
 * 1) Honest bot UA carrying our site URL — publishers can identify and
 *    allowlist us, the way Googlebot/Bingbot identify themselves.
 * 2) One desktop-browser UA retry for publicly reachable pages sitting
 *    behind simple UA filters.
 * Never impersonate third-party crawlers (Googlebot etc.), and never use
 * UA tricks against paywalls, logins, CAPTCHAs or JS challenges — content
 * protected that way is used as feed excerpt + credit link instead.
 */
export function honestUserAgent(): string {
  return `APKVault/1.0 (+${siteBaseUrl()})`;
}

export const BROWSER_USER_AGENT =
  "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/143.0.0.0 Safari/537.36";

/** Latest-Chrome mobile UA — second browser retry for publishers that
 *  serve stripped/legacy content to desktop agents (or vice versa). */
export const BROWSER_MOBILE_USER_AGENT =
  "Mozilla/5.0 (Linux; Android 16; Pixel 9) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/143.0.0.0 Mobile Safari/537.36";

/** Build an <img> srcset from stored responsive variants (640w/1280w), if any. */
export function imageSrcSet(
  v640: string | null | undefined,
  v1280: string | null | undefined
): string | undefined {
  const parts: string[] = [];
  if (v640) parts.push(`${v640} 640w`);
  if (v1280) parts.push(`${v1280} 1280w`);
  return parts.length > 0 ? parts.join(", ") : undefined;
}

/** Android application id: dot-separated segments (e.g. com.example.app). */
export function isValidPackageName(value: string): boolean {
  return /^[a-z][a-z0-9_]*(\.[a-z][a-z0-9_]*)+$/i.test(value) && value.length <= 255;
}

/** Hex SHA-256 digest (64 chars, either case). */
export function isValidSha256(value: string): boolean {
  return /^[a-f0-9]{64}$/i.test(value);
}
