# Skill 12 — RSS / Atom & Syndication

**Purpose:** parse every feed dialect, extract media, and dedupe so a feed
never double-posts or drops items.

## Reference repos (techniques synthesized)
- `rss-parser` (whitlock) — Promise API, `customFields`, `headers`, timeouts
- `feedparser` (indutny) — stream-based, large-feed friendly
- `agentic-rss-parser` (bluecarbons) — drop-in rss-parser fork w/ SHA-256
  item IDs, SQLite dedupe, JSON Feed + OPML, SSRF hardening, incremental
  streaming caps
- `fivefilters` Content-Only / FTR — per-site `site_config` patterns
- `libxml` / `fast-xml-parser` — low-level XML; namespace handling
- `atom` spec + `rss 2.0` namespaces — `media:content`, `media:thumbnail`,
  `enclosure`, `dc:creator`, `content:encoded`
- `opml` parsers — batch-import feed lists
- `http-conditional-cache` — `ETag`/`If-Modified-Since` to skip unchanged
  feeds
- `node-html-parser` — fast, lenient HTML → text
- `undici` — `ETag`/`Last-Modified` caching

## Harmonized techniques
1. **Parse RSS 2.0 + Atom + JSON Feed + OPML.** One parser with
   `content:encoded`, `media:thumbnail`/`media:content`, `enclosure`,
   `dc:creator` extracted into a normalized `FeedItem`.
2. **Stable identity.** Prefer the item `<guid>`/`<id>`; if absent or
   trivially short, SHA-256 of `guid|link|title`. Store `h:<contentHash>:
   <rawGuid>` so the same story republished under a new GUID still dedupes.
3. **Conditional caching.** Send `ETag` + `If-Modified-Since`; on 304
   skip the whole fetch+parse for that feed (a big free-tier saver).
4. **Stream for big feeds.** Cap items-per-run (`max_items`) and use a
   streaming parser for very large feeds to bound memory.
5. **OPML import.** Accept an OPML file in the admin to add a whole feed
   list at once.
6. **Output.** The blog emits its own RSS/Atom (`/feed.xml`) — the
   CyberSyn "syndication loop" closed.

## CyberCurator: apply
- rss-parser + GUID/hash dedupe + `/feed.xml` are in place. **Add:**
  `ETag`/`If-Modified-Since` conditional fetch, JSON-Feed/OPML support, and
  a streaming cap for >25-item feeds.
