# Skill 05 — Frontend Engineering (React / Next.js)

**Purpose:** the blog + admin run on the Next.js App Router. The server/
client boundary, RSC usage, and performance budget decide the whole UX.

## Reference repos (techniques synthesized)
- `vercel/next.js` (examples, App Router) — RSC, server components, caching
- `vercel/next.js` docs "Caching" — static vs dynamic, `revalidate`
- `shadcn/ui` — accessible headless components, copy-own patterns
- `radix-ui` — accessible primitives (dialog, tabs, combobox)
- `swr` / `@tanstack/react-query` — client data fetching, retries, dedupe
- `react-hook-form` + `zod` — typed, validated forms
- `lucide-react` / `tabler-icons` — tree-shakeable icon sets
- `framer-motion` — performant, GPU-friendly motion
- `vite` + `next.js` perf guides — bundle analysis, route-level code split
- `next-view-transitions` — zero-flash navigations
- `react-scan` / `why-did-you-render` — re-render detection
- `tailwindcss` — atomic utility CSS, no purge surprises

## Harmonized techniques
1. **Server-first, client at the edges.** Data reads happen in server
   components (no client round-trip); `"use client"` only for interactivity
   (forms, panels, progress bars). Pass plain serializable props down.
2. **Dynamic where it matters, static where it can be.** The blog home can
   be cached/revalidated; post + category are dynamic (`force-dynamic`)
   because they read the live DB. Set `revalidate` on home for freshness.
3. **One image strategy.** Use `next/image` (or R2 + `next/image`) with
   explicit width/height or aspect ratio to kill CLS; `loading="eager"` for
   the hero, `lazy` for the rest; AVIF/WebP formats.
4. **State & effects discipline.** No data in `useEffect`; fetch in a
   server component or via a query hook; guard against the classic
   double-invoke in dev.
5. **Bundle hygiene.** Route-level code-splitting (Next does this), lazy
   admin-only components, and no big libs in the shared chunk.

## CyberCurator: apply
- RSC + `force-dynamic` + a client admin are already correct. **Add:** a
  `revalidate` on the home page, switch the post hero to `next/image`, and a
  `next-view-transitions`-style `useTransition` on the category/search
  filters for zero-flash browsing.
