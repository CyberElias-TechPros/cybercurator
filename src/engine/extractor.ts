import { JSDOM } from "jsdom";
import { Readability } from "@mozilla/readability";
import { readResponseTextCapped, safeFetch } from "@/lib/ssrf";
import { BROWSER_MOBILE_USER_AGENT, BROWSER_USER_AGENT, honestUserAgent } from "@/lib/utils";
import { salvageOgImage } from "@/lib/article-media";

export interface ExtractedArticle {
  title: string | null;
  contentHtml: string;
  textContent: string;
  excerpt: string;
  wordCount: number;
  byline: string | null;
  lang: string | null;
  publishedTime: string | null;
  ogImage: string | null;
}

/**
 * Port of the FiveFilters "Full-Text RSS" idea: when a feed item is
 * truncated, fetch the linked article and run Mozilla Readability against
 * it to recover the full text — the same engine FTR ships in the
 * cybersyn folder.
 */
export async function extractFullText(url: string, timeoutMs = 25_000): Promise<ExtractedArticle | null> {
  // UA policy (see honestUserAgent in utils): honest identity first, one
  // browser-UA retry. A bot-walled page typically 403s or parses to nothing
  // on the first pass; the retry only ever fetches publicly reachable HTML —
  // paywalled/login/challenge pages still yield null and the caller falls
  // back to the feed excerpt with source credit.
  let fallback: ExtractedArticle | null = null;
  let salvageOg: string | null = null;
  for (const ua of [honestUserAgent(), BROWSER_USER_AGENT, BROWSER_MOBILE_USER_AGENT]) {
    try {
      const res = await safeFetch(url, {
        signal: AbortSignal.timeout(timeoutMs),
        headers: {
          "User-Agent": ua,
          Accept: "text/html,application/xhtml+xml",
        },
        ssrf: {},
        maxBytes: 5_100_000,
      });
      if (!res.ok) continue;
      // Single capped read: res.text() can only be consumed once, so every
      // check below runs against this buffer (the previous peek-then-read
      // pattern threw on the second read and silently returned null).
      const html = await readResponseTextCapped(res, 5_000_000);
      const ctype = res.headers.get("content-type") ?? "";
      if (!/text\/html|application\/xhtml/i.test(ctype) && !ctype.includes("html")) {
        const peek = html.slice(0, 2000).toLowerCase();
        if (!peek.includes("<html") && !peek.includes("<!doctype")) continue;
      }
      const parsed = parseArticle(html, url);
      if (parsed) {
        // Bot-wall/challenge pages can parse to short junk under the honest
        // UA while the real article needs a browser UA — only accept a
        // substantive extraction immediately; keep thin parses as fallback.
        if (parsed.wordCount >= 40) return parsed;
        fallback = fallback ?? parsed;
      } else {
        // Readability found nothing (bot wall), but the HTML still
        // advertises a featured image we can salvage for the hero.
        salvageOg = salvageOg ?? salvageOgImage(html, url);
      }
    } catch {
      continue;
    }
  }
  if (fallback) return fallback;
  if (salvageOg) {
    // Extraction was walled on every UA, but the page still advertised a
    // featured image: return a content-less extraction so callers keep the
    // feed text and still get their hero image.
    return {
      title: null,
      contentHtml: "",
      textContent: "",
      excerpt: "",
      wordCount: 0,
      byline: null,
      lang: null,
      publishedTime: null,
      ogImage: salvageOg,
    };
  }
  return null;
}

export function parseArticle(html: string, pageUrl: string): ExtractedArticle | null {
  const dom = new JSDOM(html, { url: pageUrl });
  const doc = dom.window.document;

  const ogImage = doc.querySelector('meta[property="og:image"]')?.getAttribute("content") || null;

  try {
    const article = new Readability(doc.cloneNode(true) as Document, {
      charThreshold: 18,
    }).parse();
    if (!article || !article.textContent || article.textContent.trim().length < 80) {
      return null;
    }
    const wordCount = article.textContent.trim().split(/\s+/).length;
    return {
      title: article.title || doc.querySelector("title")?.textContent || null,
      contentHtml: article.content ?? "",
      textContent: article.textContent ?? "",
      excerpt: article.excerpt ?? article.textContent.slice(0, 300),
      wordCount,
      byline: article.byline ?? null,
      lang: article.lang ?? null,
      publishedTime: article.publishedTime ?? null,
      ogImage,
    };
  } catch {
    return null;
  }
}
