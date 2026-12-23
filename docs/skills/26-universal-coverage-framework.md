# 26 — Universal Application Development Coverage Framework + Maturity Scoring

**Status: ADOPTED (2026-12-22) as the governing engineering framework for this project.**
Companions: `25-expert-skills-matrix.md` (skill inventory + repo research),
`00-map.md` (skill map), `AGENTS.md` (agent entry point summarises this doc).

## 0. Three operating modes — never skip Mode 3

| Mode | Purpose | Output |
|------|---------|--------|
| 1. Product discovery & protection | Investigate the idea, discover hidden requirements, prevent incomplete planning | This doc §5–§8, backlog |
| 2. Autonomous implementation | Build, connect, test, resolve defects — dependency-ordered (§8) | Code + tests + evidence |
| 3. Independent verification | Audit the result as if a separate QA organisation built nothing | Sweep results (§4), scores (§7), blockers |

The agent that built a feature is never the only agent that declares it complete.

## 1. Core mission (§18.1, condensed)

The project owner may not know every discipline a complete product needs.
The agent must therefore compensate for the owner's knowledge gaps:

- The absence of a requirement in the owner's instructions does **not** mean
  it is unnecessary. Investigate independently.
- Think beyond the brief, beyond the current codebase, beyond competitors'
  visible surfaces.
- Establish the full requirement set for *this* application — but justify every
  proposed item by user need, domain necessity, security, reliability,
  accessibility, or operations. Do not add features indiscriminately.
- Ask the owner only when a decision materially affects product direction,
  user expectations, business policy, privacy, irreversible data operations,
  or external authorisation. Otherwise decide, preferring simple,
  maintainable, free/open-source, well-supported technology (§18.9).

## 2. Universal checklist — 35 domains (§18.2, titles + APK Vault mapping)

1. Product discovery & validation — vision, audience, MVP, metrics (doc 25 §3 stories)
2. Requirements engineering — functional/non-functional, traceability to tests
3. User roles & permissions — visitor / operator only today; server-enforced
4. UX & journey design — all 16 lifecycle stages; never happy-path only
5. Information architecture — sitemap, breadcrumbs, deep links, 404, redirects
6. UI design system — tokens/components in `src/app/globals.css`
7. Frontend engineering — RSC/client boundaries, caching, offline (SW roadmap)
8. Backend engineering — services under `src/engine/`, idempotency, transactions
9. Database & data — migrations, integrity, retention, export, lifecycle
10. Authentication & accounts — currently operator-token only (see §7 auth gap)
11. API & integrations — every external call has a failure strategy
12. Files & media — validation, quotas, orphans, malware scan (store v2 gate)
13. Search & discovery — relevance, typo tolerance, permission-aware results
14. Notifications — Telegram/webhook alerts exist; delivery verification partial
15. Real-time — N/A today (no websockets); revisit only with a real need
16. Payments — N/A (no billing); never improvise ledgers if added later
17. Security — threat model, OWASP, headers/CSP, audit logging (doc 02/19)
18. Privacy & data governance — minimisation, retention, rights pages (§4 fix)
19. Accessibility — WCAG 2.2 AA target; gates tracked in §8
20. Performance — budgets + CWV; measure before/after (doc 07)
21. Reliability — timeouts, breakers, graceful degradation, recovery drills
22. Testing & QA — unit → integration → E2E → a11y/security/load (doc 08)
23. DevOps & infra — envs, secrets, DNS/HTTPS, cost ceilings (doc 01)
24. Observability — logs, metrics, uptime, alerting (doc 10/24)
25. Administration — operator UX gets security-grade attention (doc 25 #23)
26. Moderation & trust — required before any user-generated content (v3 gate)
27. i18n/l10n — deferred by design; no hardcoded formats in new code
28. SEO & discoverability — indexable vs private surfaces kept distinct
29. Growth & analytics — privacy-first; first-party view counts only today
30. Continuity & lifecycle — releases, rollbacks, deprecation, debt (doc 22)
31. Legal/ethical — ToS/privacy/IP/DMCA; never present assumptions as legal advice
32. DX & maintainability — types, lint, ADRs, onboarding (doc 21)
33. Mobile/cross-platform — PWA now; native only if product demands it
34. AI/automation — provider chains, fallbacks, evals, output validation (doc 14)
35. Specialised domain — **APK/Android distribution** (doc 25 §5 gates)

## 3. Hidden-requirement discovery engine (§18.3)

For every feature ask all 20: what the user sees/expects; what happens behind
the UI; data created/changed; business rules; who may act; failure, repeat,
concurrency, dependency-failure, abandonment, return, missing-data, and
access-loss behaviour; test, monitoring, admin-investigation, and recovery
paths; privacy/security implications; documentation needs.

Worked examples from this codebase (each was a real missed-behind-the-feature item):
- "Add feed" → SSRF-guarded fetch, autodiscovery, dedupe, media localisation,
  retention purge, failure alerting, last-error surfacing.
- "Search box" → view counting, popularity signal, bot filtering, empty states.
- "Canonical toggle" → a settings bit that silently decided whether any post
  could rank; discovered by audit, removed entirely (PR #5).

## 4. Anti-partial-implementation protocol (§18.7) — sweep log

Sweep patterns: TODO/FIXME/HACK/PLACEHOLDER/XXX, mock/stub/sample-data,
disabled handlers, dead anchors/links, fabricated metrics, unwired APIs.

**2026-12-22 sweep (Mode 3):** TODO/FIXME/HACK/PLACEHOLDER in `src/`:
**0 hits**. Mock/stub/hardcoded sample data: **0 hits**. Dead anchors:
**1 found** — footer "Source attribution" → `/#how-it-works` (section renamed
in PR #8) — fixed in the adopting PR, column retitled with Privacy/Terms.
Also corrected AGENTS.md "Testing" claims (Vitest/Playwright were aspirational;
reality is `node:test` — now stated honestly with the gate as roadmap).

## 5. Feature completeness matrix (§18.5, condensed)

Verdict per feature = weakest material dimension (others sampled at audit).
Dims: PR=product req, J=journey, UI, FE, BE, DB, API, Authn, Authz, Val,
Err, Rec=recovery, A11y, Resp, Sec, Priv, Perf, Test, Mon, Doc.
Legend: NA / – / P=partial / ✓=implemented / T=tested / V=verified.

| Feature | Weakest dimensions | Verdict |
|---|---|---|
| Visitor reading (home/post/category) | Test=P (no E2E), Mon=P | Implemented; e2e gate in §8 |
| Search, filter, sort | Test=P, relevance=P (substring) | Implemented; relevance backlog |
| RSS out (`/feed.xml`, llms.txt) | — | Implemented + verified |
| Admin: feeds | Rec=P (manual rerun) | Implemented |
| Admin: posts queue | Bulk ops=– | Implemented (single ops) |
| AI providers & settings | Doc=P (env ref) | Implemented |
| Scheduler (hourly) | Mon=P (no external uptime) | Implemented |
| Media → R2 | Responsive variants=– | Implemented |
| SEO surfaces (meta/schema/sitemap) | — | Implemented + verified |
| PWA install | Offline/SW=– | Partial (manifest done) |
| Privacy/Terms pages | — | Implemented in adopting PR |
| Accounts, comments, bookmarks | all=– | Not started — Roadmap v3 (doc 25) |
| APK store (catalog/download) | all=– | Blocked on legal+scanning gates (doc 25 §5) |

## 6. Application-specific completeness audit (§18.10)

A. **Purpose:** free, fast, trustworthy discovery of Android apps/games and
   their news — an APK Vault storefront with an editorial front end.
B. **Users must be able to:** browse/search/filter stories, read in light or
   dark, install the PWA, subscribe via RSS, follow source credits.
   Operators must: add feeds (any URL), run/publish/review, tune providers,
   see health, receive failure alerts.
C. **Subsystems:** ingestion (fetch/parse/dedupe/extract), AI rewrite chain,
   media localisation, publishing (posts/categories/search), syndication
   (RSS/sitemap/llms), admin (feeds/posts/providers/settings), scheduling,
   persistence+backup sync, observability/alerting.
D/E. **Features/supporting features:** see §5 matrix + doc 25 §3 stories.
F. **Technical dependencies:** Next.js 16, node:sqlite, rss-parser,
   Readability/jsdom, Fontsource, R2 (optional), GitHub Actions scheduler,
   AI provider gateways (env-configured, incl. `CUSTOM_LLM_PROVIDERS`).
G/H. **Skills/disciplines:** §2 (35 domains) + doc 25 (32-skill matrix).
I. **Missing/incomplete:** see §7 gaps + §8 backlog.
J. **Security concerns:** single-factor admin token (accepted, documented);
   per-instance in-memory rate limits on serverless (accepted); token was
   historically committed to git (owner declined rotation — recorded, doc 19);
   outbound-fetch abuse surface mitigated by SSRF guard (§17).
K. **Data requirements:** referential integrity (FK cascades), UNIQUE(feed,guid),
   additive migrations only, R2 snapshot verify+merge restore, retention purge.
L. **Operational requirements:** hourly external scheduler, provider probes,
   run logs, Telegram/webhook alerts, health endpoint.
M. **Legal/compliance:** source attribution per story; self-canonical posts;
   no APK hosting today (terms state this); privacy/terms pages (adopting PR);
   DMCA/contact path still needs a monitored operator email (owner action).
N. **Proposed improvements:** §8 backlog, dependency-ordered.
O. **Unresolved assumptions:** provider gateway availability (kilo/grexmlabs
   defaults unreachable at last probe); R2 bucket privacy posture (owner-side);
   search-engine treatment of rewritten content (monitor via Search Console).
P. **External blockers:** store v2 legal review + malware-scanning pipeline;
   operator email for rights requests; Keyword Planner validation for catalog.
Q. **Architecture:** server-first Next.js monolith; SQLite + R2 snapshot sync;
   provider-chain AI behind one interface; SSRF-guarded egress everywhere.
R. **Sequence:** §8.
S. **Production-ready criteria:** §9 gates.

## 7. Maturity scoring (Part 19) — evidence, blockers override averages

Scale: 0 not investigated · 1 identified · 2 designed · 3 implemented,
insufficiently tested · 4 tested/substantially verified · 5 verified vs criteria.
"Initial" = state at takeover audit (commit a6a9df4 findings).

| # | Category | Initial | Current | Target | Evidence / gap |
|---|----------|---------|---------|--------|----------------|
| 1 | Product | 2 | 3 | 4 | v1 live; store vision unbuilt (B1) |
| 2 | Requirements | 2 | 3 | 4 | docs 00–26; traceability informal |
| 3 | User journeys | 2 | 3 | 4 | visitor+admin done; account journeys N/A v1 |
| 4 | UI/UX | 2 | 4 | 5 | redesign runtime-verified; no usability tests |
| 5 | Frontend | 3 | 4 | 5 | RSC boundaries, lazy media, CWV-conscious |
| 6 | Backend | 2 | 4 | 5 | engine modules, idempotent runs, locks |
| 7 | Database | 3 | 4 | 5 | migrations+indexes+FK; single-node SQLite ceiling |
| 8 | API | 3 | 4 | 5 | OpenAPI, typed errors, pagination |
| 9 | Authentication | 1 | 3 | 4 | signed 24h sessions; single-factor token (B3) |
| 10 | Authorization | 1 | 3 | 4 | server-enforced admin/public split; no roles (single operator) |
| 11 | Business logic | 2 | 4 | 5 | pipeline/dedupe/chain with stats |
| 12 | Integrations | 2 | 3 | 4 | kilo/grexlabs defaults unreachable (probe) |
| 13 | Security | 1 | 4 | 5 | PR #1 hardening; residual accepted risks §6J |
| 14 | Privacy | 1 | 3 | 5 | no trackers; privacy page added adopting PR; no DSAR flow (no accounts) |
| 15 | Accessibility | 1 | 3 | 5 | skip-link/focus/aria + axe gate in CI (e2e.yml); manual screen-reader testing still absent |
| 16 | Performance | 2 | 4 | 5 | self-hosted fonts, WebP responsive variants + SW offline cache; no field CWV (RUM) |
| 17 | Reliability | 1 | 4 | 5 | breaker+fallbacks to builtin; restore drills manual |
| 18 | Testing | 0 | 3 | 4 | 21 unit tests + Playwright smoke/a11y gate in CI (e2e.yml) |
| 19 | Infrastructure | 2 | 4 | 5 | Vercel+Actions+R2, env hygiene |
| 20 | Deployment | 2 | 4 | 5 | PR previews, merge-gated prod |
| 21 | Monitoring | 1 | 4 | 4 | in-app stats/alerts + external uptime probe (uptime.yml → /api/health) + error_events log (/admin/errors) |
| 22 | Documentation | 3 | 4 | 5 | docs 00–26 + README/AGENTS |
| 23 | Admin functionality | 2 | 4 | 5 | dashboard/feeds/queue/providers/settings |
| 24 | Maintainability | 2 | 4 | 5 | strict TS, small modules; ESLint gate in CI (--max-warnings=0) |
| 25 | Domain (APK store) | 1 | 3 | 4 | content engine + catalogue schema/quarantine intake + games/apps/blog vertical tailoring + public catalogue (`/apps`) + hosted downloads for operator-approved versions (phase 2; doc-27 legal gate waived by owner 2026-12-23) |

**Blockers (never averaged away):**
- B1 — Domain/store layer absent vs the stated app-store vision (product-scope blocker; not a defect of v1 content product).
- B2 — RESOLVED by e2e.yml (Playwright smoke + axe gate on every PR); coverage breadth still growing.
- B3 — Single-factor admin auth + per-instance rate limiting (accepted risks, §6J).
- B4 — RESOLVED: uptime.yml probes /api/health + home + RSS every 10 min (issue on failure); onRequestError captures server errors to error_events (/admin/errors + dashboard widget).

Scores are inputs to judgement, not substitutes for §9 gates.

## 8. Dependency-ordered backlog (§18.6)

Foundations first (data integrity → auth → core flows → hardening):
1. ~~**E2E + a11y CI gate**~~ — DONE: `e2e.yml` (Playwright smoke + axe on /, /post/*, /category/*, /privacy, /terms). Lifts #18 (2→3) and #15 evidence.
2. ~~**External uptime + error tracking**~~ — DONE: `uptime.yml` (10-min external probe, issue-on-failure) + `error_events` capture via instrumentation onRequestError. Lifts #21 (3→4), resolves B4.
3. ~~**Lint gate in CI**~~ — DONE: ESLint flat config (core-web-vitals + TS), zero-warning gate in ci.yml. (#24)
4. **Store v2 sequence** (doc 25 §5) — PHASE 2 DONE: public catalogue (`/apps`, `/apps/[packageName]`) + presigned-R2 binary intake → quarantine → approve → public download; sitemap + homepage strip. Legal gate **waived by owner** 2026-12-23 (recorded in `27-store-v2-gate.md` §6) — counsel review and a monitored rights-holder email remain owner follow-ups.
5. **Community v3**: accounts (full §18.3 lifecycle: verify, reset, revoke, delete) → comments with moderation queue (Domain 26) → bookmarks.
6. ~~**Offline/service-worker + responsive image variants**~~ — DONE: hand-rolled `public/sw.js` (network-first pages + offline fallback, SWR static/images; /api + /admin never cached) + sharp-generated 640/1280 WebP variants at localize time (og columns + in-body srcset).
7. **Search relevance** (FTS5) when corpus size justifies it; **privacy analytics** only with consent model decided.

## 9. Production-readiness gates (all must pass; scores never override)

1. Typecheck + tests + production build green (CI).
2. No critical security defects open (SSRF/XSS/authz audit clean).
3. Primary journeys verified at runtime (add feed → publish → read; sign-in/out).
4. Backups restorable (snapshot verify exercised at least once per release train).
5. Public pages free of internal-mechanics copy (lexicon-swept, PR #9 standard).
6. Legal basics present (privacy/terms; attribution; no unlicensed hosting claims).
7. Known blockers (§7) explicitly accepted by the owner with rationale recorded.

**Governing principle (§18.11):** the developer describes the destination;
the agent discovers the complete journey — and proves arrival in Mode 3.
