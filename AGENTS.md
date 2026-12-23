# AGENTS.md — onboarding for an AI coding agent

CyberCurator is a Next.js 16 App Router curation engine + blog. An RSS feed is
pulled, full-text extracted, AI-rewritten (free keyless LLM chain, or local
Ollama/custom), media localized to R2/local, and published to the blog.

## Repo map (start here)

- `src/engine/` — the curation pipeline (server-only, `node:sqlite`, no
  browser imports here):
  - `pipeline.ts` fetch → dedupe → extract → spin → localize → publish
  - `feeds.ts` RSS/Atom parse; `extractor.ts` FullText-RSS (Readability)
  - `rewriter.ts` LLM provider chain + circuit breaker + spin cache
  - `synonymizer.ts` deterministic builtin spinner (always-available fallback)
  - `scheduler.ts` in-process due-feed loop; `probe-providers.ts` gateway pings
  - `alerts.ts` Telegram/webhook run-failure alerts
- `src/lib/` — `db.ts` (SQLite schema + migrations), `settings.ts`
  (DB-backed settings w/ env fallbacks), `utils.ts` (sanitize/slugify),
  `ssrf.ts` (outbound-URL guard), `dedupe-near.ts` (near-dup gate),
  `media.ts` (R2 SigV4 / local), `db-sync.ts` (R2 DB snapshot
  restore/publish for ephemeral serverless filesystems),
  `crypto.ts` (node-only crypto).
- `src/app/` — blog pages (`/`, `/post/[slug]`, `/category/[slug]`), SEO
  surfaces (`/robots.txt`, `/sitemap.xml`, `/llms.txt`, `/feed.xml`),
  `/admin/*` dashboard, and `/api/*` route handlers.
- `src/instrumentation.ts` — boot hook: restores the R2 DB snapshot
  (`ensureDbReady`), starts the in-process scheduler only when
  `SCHEDULER_MODE=in-process`; also captures unhandled server errors
  into `error_events` (view/clear at `/admin/errors`).
- `scripts/` — one-shot Node tooling (seed, run, probe, smoke).
- `docs/zero-cost.md` — the $0 deployment matrix (Vercel + R2,
  GitHub Actions cron, self-host) and how state survives serverless.
- `.github/workflows/scheduler.yml` — free GitHub Actions hourly cron
  pinging `/api/run` (Bearer `ADMIN_TOKEN` accepted). Every failure
  emits a `::error::` annotation with the HTTP code + body excerpt (or
  which repo secret is missing) — check the run's annotations first
  when the engine "isn't running". Fallback floor: Vercel daily cron
  → `/api/cron/run` (Bearer `CRON_SECRET`, or `ADMIN_TOKEN`).
  Pipeline parsers (jsdom in `extractor.ts`, rss-parser in `feeds.ts`)
  are **lazy-imported** inside `pipeline.ts` — keep them out of route
  init graphs; statically bundling them made every pipeline route
  return empty-body HTTP 500 on Vercel while the rest of the site
  worked. Run routes catch execution errors into JSON 500s so the
  scheduler annotation shows the real message.
- `.github/workflows/uptime.yml` — external probe every 10 min of
  `/api/health` + home + RSS; failures open an "Uptime check failed" issue.
- `public/sw.js` — service worker (network-first pages w/ offline
  fallback, stale-while-revalidate static/images; /api + /admin never
  cached). Pipeline generates 640/1280 WebP variants via sharp at
  localize time (best-effort, never blocks publishing).
- Store catalogue (phase 2): `apps`/`app_versions` tables,
  `/api/apps*` admin APIs, `/admin/apps` quarantine review, public
  `/apps` catalogue + detail pages, and presigned-R2 binary intake
  (`src/lib/r2-sign.ts` + `[vid]/upload` route: browser PUTs straight to
  R2, server HEAD-verifies, operator approval publishes, public
  downloads are short-lived presigned GET redirects). The doc-27 legal
  gate was waived by the owner on 2026-12-23 (see
  `docs/skills/27-store-v2-gate.md` §6). AdSense: `public/ads.txt` +
  loader in `layout.tsx` head; CSP allow-lists live in `next.config.ts`.
- `src/lib/categories.ts` — vertical taxonomy (Android Games /
  Android Apps / Game Blog): maps free-text stored categories to
  verticals for homepage sections, header/footer nav, and curated
  category pages (`/category/android-games` etc.; legacy slugs
  `games`/`apps`/`blog` alias to the same defs). Starter-feed presets
  in `admin/feeds/feeds-client.tsx` use the canonical category names
  (URLs verified live 2026-12-23).
- `vercel.json` — function `maxDuration`s + ONE daily cron
  (`/api/cron/run`, 06:00 UTC — the Hobby-plan ceiling; hourly cadence
  stays with GitHub Actions, see the scheduler bullet above).
- `docs/skills/` — **24 expert-skill playbooks** (SRE, security, data, API,
  a11y, perf, testing, CI/CD, observability, cost, RSS, extraction, LLM,
  curation, media, SEO/AEO, scheduling, secrets, compliance, docs, release,
  i18n, alerting). Each lists the reference repos + the concrete deltas for
  this app. **Read the relevant skill before changing that area.**

## Invariants that must never break

1. **Trust boundary:** all third-party HTML (feed `content:encoded`, LLM
   output, extracted articles) is sanitized by `sanitizeHtml` (whitelist) and
   URI-filtered before storage *and* render.
2. **No SSRF:** every outbound URL (feeds, articles, media) goes through
   `safeFetch`/`assertSafeUrl` (SSRF-guarded), except explicitly-allowed
   loopback for local Ollama/custom gateways.
3. **Post never blocked on AI:** the chain always falls through to the
   builtin synonymizer.
4. **Additive-only DB migrations:** new columns are `ALTER TABLE ADD COLUMN`
   guarded + recorded in `schema_migrations`; an old build must read a newer DB.
5. **Client components never import `node:` builtins** — node-only code lives
   in `src/lib/crypto.ts` / `src/engine/*`.
6. **DB snapshot sync is best-effort.** `publishDbSnapshot()` must never
   throw into the pipeline or turn a successful write into a 500; failures
   are logged and swallowed (`sync()` helper).
7. **Scheduler is pluggable & idempotent.** In-process loop only when
   `SCHEDULER_MODE=in-process`; external schedulers hit `/api/run`
   (GitHub Actions hourly with Bearer `ADMIN_TOKEN` is the default).
   Only
   *due* feeds run — safe to overlap (per-feed DB locks +
   `reapStuckRuns` guard against double-runs and abandoned runs).

## Conventions

- TypeScript strict; `tsc --noEmit` and `next build` must pass.
- Conventional Commits (`feat/fix/perf/docs/refactor/test/build/ci/chore`).
- Secrets are env-only (see `.env.example`); user settings live in the DB.
- Admin is token-gated: cookie `cc_admin` == `ADMIN_TOKEN` (browser UI), or
  `Authorization: Bearer <ADMIN_TOKEN>` (external schedulers / cURL).

## Run it

```bash
npm install
npm run dev            # http://localhost:3000
npm run build && npm start
npx tsx scripts/seed-demo.ts    # seed a demo feed + run one spin
```

## Testing

- Unit (`node --test`, `npm test`) for pure logic in `src/lib/utils.ts`:
  sanitisation, slugify, feed autodiscovery, UA policy, settings parsing.
- E2E + a11y gate (`.github/workflows/e2e.yml`): Playwright smoke journeys
  plus axe WCAG checks on `/`, `/post/*`, `/category/*`, `/privacy`, `/terms`.
  Runs on every PR; a red e2e job blocks merge (doc 26 §9).
- Lint gate (`npm run lint`, ESLint flat config): zero-warning policy
  (`--max-warnings=0`) on every PR via ci.yml; scoped disables must
  carry a justification comment.
- Monitoring: `.github/workflows/uptime.yml` probes production every
  10 min; unhandled server errors are logged to `error_events`
  (dashboard widget + `/admin/errors`) via `src/instrumentation.ts`.

## Governing framework — read before implementing anything

This project runs under the Universal Application Development Coverage
framework: `GUIDE.md` (operating manual) and
`docs/skills/26-universal-coverage-framework.md` (audit + scores). In short:

- Owner briefs are incomplete by default. Discover hidden requirements with
  the §3 question list before building; a visible feature is never the spec.
- Work in three modes: discovery → autonomous implementation →
  independent verification (anti-partial sweep: no mock UI, dead links,
  fabricated data, or unwired handlers).
- Feature completeness (§5) and maturity scores (§7) in doc 26 are living
  documents — update them when a feature's state changes. Release blockers
  (§7 B1–B4) override any average score; §9 gates must all pass.
