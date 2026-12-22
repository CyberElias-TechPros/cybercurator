# Skill 13 — Full-text / Content Extraction

**Purpose:** recover the *full* article when a feed only carries a teaser
(the FiveFilters FullText-RSS idea this app already ships as a port).

## Reference repos (techniques synthesized)
- `mozilla/readability` — the core article extractor we use
- `fivefilters/content-extractor` + `site_config/` — per-host `find/replace`,
  CSS content selectors, `autodetect` on failure, `next_page` pagination
- `jina.ai/reader` / `satori` — "reader" endpoints that return clean text
- `trafilatura` — heuristic main-content + date/author detection
- `node-html-parser` / `cheerio` — fast lenient DOM for pre-processing
- `jsdom` — full DOM for Readability in Node
- `readability.js` browser build — same engine client-side
- `html2text` / `turndown` — HTML → Markdown for LLM input
- `domino` — minimal DOM for the server
- `lunary` / `firecrawl` — extraction services (paid; reference patterns)

## Harmonized techniques
1. **Two-tier extraction.** (a) Trust `content:encoded`/`media` from the
   feed; (b) if thin (< `fullTextMinWords`), fetch `item.link` and run
   Readability. Already implemented in `extractor.ts`.
2. **Per-site config.** A `site_config/<host>.json` layer (CSS content
   selectors, string find/replace, next-page) that overrides Readability
   for known-picky publishers. (CyberSyn's `fivefilters` folder is exactly
   this.)
3. **Clean LLM input.** HTML → Markdown via `turndown`-style strip before
   prompting, so the model gets prose, not tags.
4. **Byline / date / lang / og:image** captured for schema + credit.

## CyberCurator: apply
- Readability full-text + og:image capture are in place. **Add:** a
  `site_config/` loader (per-host CSS selectors + find/replace + next-page)
  mirroring fivefilters, and HTML→Markdown for the LLM prompt.
