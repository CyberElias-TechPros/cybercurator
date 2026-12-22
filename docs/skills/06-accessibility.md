# Skill 06 — Accessibility (WCAG 2.2 AA)

**Purpose:** the blog must be usable by screen-reader and keyboard users,
and pass an automated AA gate so it doesn't quietly regress.

## Reference repos (techniques synthesized)
- `deque/axe-core` + `@axe-core/playwright` — AA rule set, CI gate
- `vercel/next.js` a11y patterns — native landmarks, focus
- `radix-ui` — accessible primitives (focus-trap, aria wiring)
- `a11y-next-app` (chandansamal) — label/htmlFor, alt, contrast, focus
- `lumen` accessibility gate — Playwright + axe AA on every PR
- `wcag2-quickref` — criteria by level
- `eslint-plugin-jsx-a11y` — static a11y checks
- `lighthouse` — accessibility category audit
- `w3c/aria-practices` — correct ARIA patterns (tabs, live regions)
- `tailwind` a11y tokens — `focus-visible` rings, contrast-safe palettes
- `storybook` a11y decorators — component-level checks

## Harmonized techniques
1. **Native first, ARIA second.** Real `<button>`, `<a>`, form labels;
   `htmlFor` on every input; meaningful `alt` on content images
   (decorative → empty).
2. **Contrast AA.** 4.5:1 normal text, 3:1 large text/UI. The dark-glass
   palette's dim text must meet 4.5:1 — verify, don't assume.
3. **Keyboard + focus.** Logical tab order, visible `:focus-visible` ring,
   no focus trap, skip-to-content link.
4. **Semantic landmarks + headings.** One `<h1>` per page, ordered;
   `<main>`, `<nav>`, `<article>` regions.
5. **Motion + timing.** Honor `prefers-reduced-motion`; the reading-progress
   bar and any animation must disable for it.
6. **Gate it.** Playwright + `@axe-core/playwright` tags
   `wcag2a,wcag2aa,wcag21a,wcag21aa,wcag22aa` on critical pages, failing
   serious/critical; run in CI so regressions are caught pre-merge.

## CyberCurator: apply
- Semantic markup + a reading-progress bar exist. **Add:** a `htmlFor`/`alt`
  pass, a `:focus-visible` ring on all interactive elements,
  `prefers-reduced-motion` guards, and a `tests/a11y` Playwright suite with
  the axe AA tag set as a CI gate.
