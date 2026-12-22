import { JSDOM } from "jsdom";
import { Readability } from "@mozilla/readability";
import { readResponseTextCapped, safeFetch } from "@/lib/ssrf";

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
  try {
    const res = await safeFetch(url, {
      signal: AbortSignal.timeout(timeoutMs),
      headers: {
        "User-Agent": "Mozilla/5.0 (compatible; CyberCurator fulltext extractor)",
        Accept: "text/html,application/xhtml+xml",
      },
      ssrf: {},
      maxBytes: 5_100_000,
    });
    if (!res.ok) return null;
    // Single capped read: res.text() can only be consumed once, so every
    // check below runs against this buffer (the previous peek-then-read
    // pattern threw on the second read and silently returned null).
    const html = await readResponseTextCapped(res, 5_000_000);
    const ctype = res.headers.get("content-type") ?? "";
    if (!/text\/html|application\/xhtml/i.test(ctype) && !ctype.includes("html")) {
      const peek = html.slice(0, 2000).toLowerCase();
      if (!peek.includes("<html") && !peek.includes("<!doctype")) return null;
    }
    return parseArticle(html, url);
  } catch {
    return null;
  }
}

export function parseArticle(html: string, pageUrl: string): ExtractedArticle | null {
  const dom = new JSDOM(html, { url: pageUrl });
  const doc = dom.window.document;

  const ogImage = doc.querySelector('meta[property="og:image"]')?.getAttribute("content") || null;
  const canonical = doc.querySelector('link[rel="canonical"]')?.getAttribute("href") || null;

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
