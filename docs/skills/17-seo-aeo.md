# Skill 17 — SEO / AEO / AI-Search

**Purpose:** be indexable by Google *and* quotable by AI answer engines
(ChatGPT, Perplexity, Gemini, Google AI Overviews) — "easily indexed and
recommended by any system."

## Reference repos (techniques synthesized)
- `geo-optimizer` (GEO/AI-SEO audit engine) — robots/llms.txt presence,
  8 schema types, canonical, dates, byline, 0 prompt-injection patterns,
  Knowledge-Graph `sameAs` links
- `AI-SEO.js` (Veeeetzzzz) — FAQ JSON-LD injection, LLM-readability
- `LeadMagic/gtm-skills` AEO strategy — answer-first structure, entity
  coverage, citation-worthy data
- `schema.org` + Google Search Central — JSON-LD for rich results
- `next.js` metadata API — `generateMetadata`, canonical, OG, robots
- `llms.txt` spec (the-llms-txt / huggingface llms.txt) — AI retrieval
- `simonw` + `tanm17` AEO playbooks — clear Q&A, evidence, quotes
- `hreflang` / `i18n routing` — multi-language SEO
- `search-console` API — submit sitemaps, index now

## Harmonized techniques
1. **Full machine-readable surface.** `robots.txt` (disallow /admin, allow
   the LLM crawlers + sitemap + llms.txt), `sitemap.xml`, `/feed.xml`, and
   `llms.txt` (site description + page index + last 50 posts w/ summaries).
2. **Site-wide JSON-LD.** `Organization` + `WebSite` (with `SearchAction`)
   + `Blog` on every page; `sameAs` to Knowledge-Graph entities.
3. **Per-post JSON-LD.** `BlogPosting` graph: author, publisher,
   `datePublished/Modified`, `articleSection`, `wordCount`, `timeRequired`,
   `isBasedOn` (source credit), `articleBody` (plain-text answer for AEO),
   + a derived `FAQPage` + `BreadcrumbList`.
4. **OG + Twitter.** `og:type=article`, absolute image, `article:*` tags,
   `summary_large_image` card.
5. **Canonical honesty.** `rel=canonical` → the original source when
   `canonicalToSource` is on (an AEO honesty signal, not a penalty — it
   credits the source).
6. **AEO answer-first.** A concise plain-text `articleBody`, clear headings,
   a derived FAQ, and quotable figures/quotes.
7. **Indexing.** Submit `sitemap.xml` to Search Console + Bing Webmaster;
   optional index-now on publish.

## CyberCurator: apply
- robots/sitemap/feed/llms.txt + site + post JSON-LD + canonical + OG are
  all in place. **Add:** `sameAs` Knowledge-Graph links, a Bing/Google
  sitemap submit + optional index-now on publish, and `hreflang` once
  feeds go multi-language.
