import RssParser from "rss-parser";
import { readResponseTextCapped, safeFetch } from "@/lib/ssrf";
import { BROWSER_MOBILE_USER_AGENT, BROWSER_USER_AGENT, findFeedLink, honestUserAgent, looksLikeHtml } from "@/lib/utils";

export interface FeedItem {
  guid: string;
  title: string;
  contentHtml: string;
  excerpt: string;
  link: string | null;
  isoDate: string | null;
  author: string | null;
  imageUrl: string | null;
  categories: string[];
  /** text prefix of content for dedupe (CyberSyn's GUID-and-title method, extended) */
  contentHash: string;
}

type RssItem = RssParser.Item & Record<string, unknown>;
type RssFeed = RssParser.Output<Record<string, unknown>>;

const parser = new RssParser({
  timeout: 30_000,
  maxRedirects: 5,
  requestOptions: {
    headers: { "User-Agent": BROWSER_USER_AGENT },
  },
});

function pickItemContent(item: RssItem): string {
  const encoded = item["content:encoded"];
  if (typeof encoded === "string" && encoded.trim()) return encoded;
  const content = item.content;
  if (typeof content === "string" && content.trim()) return content;
  return item.contentSnippet ?? item.summary ?? "";
}

function pickImageUrl(item: RssItem): string | null {
  const mediaThumbs = item["media:thumbnail"];
  if (Array.isArray(mediaThumbs) && mediaThumbs.length) {
    const t = mediaThumbs[0] as { url?: string };
    if (t?.url) return t.url;
  }
  if (typeof item.imageUrl === "string") return item.imageUrl;
  const enclosure = item["enclosure"] as unknown;
  if (Array.isArray(enclosure) && enclosure.length) {
    const e = enclosure[0] as { url?: string; type?: string };
    if (e?.url && /image\//i.test(e.type ?? "")) return e.url;
  }
  const fromContent = pickItemContent(item).match(/<img[^>]+src=["\']([^"\']+)["\']/i);
  if (fromContent?.[1]) return fromContent[1];
  return null;
}

/**
 * Fetch a feed through the SSRF-guarded client (validated DNS, pinned IP,
 * size cap, manual redirect re-validation) and parse the XML ourselves.
 * rss-parser's parseURL would bypass the guard: its own HTTP client follows
 * redirects to unvalidated hosts, and the previous call
 * `parseURL(url, undefined, 5)` actually requested 0 redirects, so any feed
 * that redirects even once failed permanently. parseString with a guarded
 * fetch fixes both, and lets us really retry with a browser-like UA when a
 * publisher blocks the default one.
 */
export async function fetchFeed(url: string, depth = 0): Promise<{ feed: RssFeed; items: FeedItem[] }> {
  // UA policy (see honestUserAgent in utils): honest identity first, then
  // one desktop-browser retry. The previous Googlebot-impersonation retry
  // was removed — deceptive, and useless against verifiers that check
  // reverse DNS/IP ranges.
  const userAgents = [honestUserAgent(), BROWSER_USER_AGENT, BROWSER_MOBILE_USER_AGENT];

  let lastError: unknown = null;
  for (const ua of userAgents) {
    try {
      const res = await safeFetch(url, {
        signal: AbortSignal.timeout(30_000),
        headers: { "User-Agent": ua, Accept: "application=rss+xml, application/atom+xml, application/xml, text/xml, */*" },
        // Feed URLs are admin-supplied, so loopback feeds are an explicit
        // operator choice (local dev / LAN feeds): ALLOW_LOOPBACK_FEEDS=1.
        // Redirect hops are re-validated with the same policy.
        ssrf: { allowLoopback: process.env.ALLOW_LOOPBACK_FEEDS === "1" },
        maxBytes: 5_000_000,
      });
      if (!res.ok) throw new Error(`Feed fetch failed: HTTP ${res.status}`);
      const xml = await readResponseTextCapped(res, 5_000_000);
      // Autodiscovery: a homepage URL pasted into the admin panel returns
      // HTML whose <link rel="alternate"> points at the real feed. Follow
      // it exactly once, through the same SSRF-guarded fetcher.
      if (depth === 0 && looksLikeHtml(xml)) {
        const discovered = findFeedLink(xml);
        if (discovered) {
          let resolved: string | null = null;
          try {
            resolved = new URL(discovered, url).href;
          } catch {
            resolved = null;
          }
          if (resolved && resolved !== url) return fetchFeed(resolved, depth + 1);
        }
      }
      const feed = (await parser.parseString(xml)) as RssFeed;
      const items: FeedItem[] = [];

      for (const raw of (feed.items ?? []).slice(0, 100)) {
        const item = raw as RssItem;
        const contentHtml = pickItemContent(item);
        const textOnly = contentHtml.replace(/<[^>]+>/g, " ").replace(/\s+/g, " ").trim();
        const link = (item.link as string | undefined) ?? null;
        const title = (item.title ?? "").trim();

        const guidRaw =
          (item.guid as string | undefined) ??
          (item.id as string | undefined) ??
          link ??
          `${title}|${item.isoDate ?? ""}`;

        items.push({
          guid: String(guidRaw).trim() || String(link ?? title),
          title,
          contentHtml,
          excerpt: textOnly.slice(0, 300),
          link,
          isoDate: item.isoDate ?? null,
          author: (item.creator as string | undefined) ?? (item.author as string | undefined) ?? null,
          imageUrl: pickImageUrl(item),
          categories: (item.categories ?? []).map(String).filter(Boolean),
          contentHash: textOnly.slice(0, 4000),
        });
        if (items.length >= 25) break;
      }

      return { feed, items };
    } catch (e) {
      lastError = e;
      // try the next user agent
    }
  }
  throw lastError instanceof Error ? lastError : new Error(String(lastError));
}
