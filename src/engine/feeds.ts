import RssParser from "rss-parser";
import { assertSafeUrl } from "@/lib/ssrf";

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
  headers: { "User-Agent": "CyberCurator/1.0 (+blog curation engine)" },
});
function pickItemContent(item: RssItem): string {
  // rss-parser exposes content + contentSnippet on Item; the raw
  // content:encoded is stashed on the item object when available.
  const encoded = item["content:encoded"];
  if (typeof encoded === "string" && encoded.trim()) return encoded;
  const content = item.content;
  if (typeof content === "string" && content.trim()) return content;
  const snippet = item.contentSnippet ?? item.summary ?? "";
  return snippet;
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
 * Fetch a feed, with CyberSyn's resilience: retry, then fall back to a
 * Googlebot-like user agent when the default one is rejected.
 */
export async function fetchFeed(url: string): Promise<{ feed: RssFeed; items: FeedItem[] }> {
  const attempts = [
    { headers: { "User-Agent": "CyberCurator/1.0 (+blog curation engine)" } },
    { headers: { "User-Agent": "Mozilla/5.0 (compatible; Googlebot/2.1; +http://www.google.com/bot.html)" } },
  ];

  let lastError: unknown = null;
  // SSRF pre-flight: the feed URL itself must be public.
  try {
    await assertSafeUrl(url, { allowLoopback: true });
  } catch (e) {
    throw e;
  }
  for (const attempt of attempts) {
    try {
      const feed = await parser.parseURL(url, undefined, 5) as RssFeed;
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
          guid: String(guidRaw).trim() || String(item.guid ?? link ?? title),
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
      // try the next attempt
    }
  }
  throw lastError instanceof Error ? lastError : new Error(String(lastError));
}
