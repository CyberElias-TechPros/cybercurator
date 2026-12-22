# Skill 07 — Performance Engineering

**Purpose:** Core Web Vitals (LCP/CLS/INP), fast TTFB, and a healthy bundle.

## Reference repos (techniques synthesized)
- `vercel-labs/web-interface-guidelines` — images need width/height (CLS),
  `font-display: swap`, virtualize lists > 50, no layout reads in render
- `vercel/next.js` `next/image` — AVIF/WebP, `priority`, `fetchpriority`
- `vercel/next.js` caching — `revalidate`, route segment config
- `react-scan` / `why-did-you-render` — re-render detection
- `bun` / `swc` — fast transforms; `web-vitals` lib — RUM
- `lighthouse-ci` / `web-vitals` — performance budgets in CI
- `content-visibility: auto` — skip rendering off-screen work
- `nucleus` / `@vercel/og` — fast server-rendered OG images
- `nitro` / edge caching — `stale-while-revalidate`
- `sharp` — image resize on ingest (AVIF/WebP generation)

## Harmonized techniques
1. **No CLS.** Give every image explicit `width`/`height` or an aspect-ratio
   box; `loading="lazy"` below the fold, `priority` for the hero.
2. **No LCP regressions.** Above-the-fold hero image is fetchpriority high;
   critical fonts `font-display: swap`; preconnect to the media origin.
3. **INP / main-thread.** Avoid heavy work in event handlers; the admin
   panels should stay under ~200ms input latency — defer heavy admin JS and
   keep the blog's JS minimal (content-first).
4. **Server cost.** `revalidate` the home; keep post pages dynamic but cheap
   (one indexed query + one related query). Avoid N+1 in the listing.
5. **CI budget.** A Lighthouse performance + accessibility assertion so a
   regression fails the build.

## CyberCurator: apply
- **Add:** explicit dimensions on the post hero, `priority` for LCP, a
  `revalidate` on home, `content-visibility` on the card grid, and a
  `lighthouse-ci` step asserting Perf + A11y budgets.
