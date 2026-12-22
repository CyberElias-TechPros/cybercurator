# Skill 08 — Testing / QA

**Purpose:** a pyramid that lets you refactor the engine without fear —
fast units for the hot logic, a few stable E2Es for the flows that matter.

## Reference repos (techniques synthesized)
- `vitest` + `@testing-library/react` — fast unit + component tests
- `@playwright/test` — E2E with auth fixtures, tracing, stable selectors
- `lobehub nextjs-testing skill` — RSC testing, MSW mocking, isolation
- `devgod frontend-testing` reference — pyramid guidance + lane templates
- `supertest` — route handler tests without a server
- `msw` — mock external HTTP (feeds, LLM) in tests
- `c8` / `istanbul` — coverage with thresholds
- `fast-check` — property-based tests (dedupe, slug, sanitize invariants)
- `jest` — alternative runner; `testing-library` user-centric queries
- `playwright trace` — capture + replay failures in CI
- `axe` in Playwright — a11y assertions in the E2E lane

## Harmonized techniques
1. **Pyramid, not ice-cream cone.** Most tests are units (ms, per-PR); a
   handful of E2Es cover critical flows (run a feed → post lands `ready`);
   never invert.
2. **Mock the trust boundaries.** Use `msw` to stub RSS feeds and LLM
   gateways so tests are deterministic and offline; assert on real pipeline
   outputs, not mocks.
3. **Property invariants.** `sanitizeHtml` (no `<script>`, no `javascript:`),
   `slugify` (stable, unique, no leading/trailing dashes), dedupe (idempotent)
   are great `fast-check` targets.
4. **Route handler tests** with `supertest`/`Response` for the `/api/*`
   envelope, 404/401/400 paths, and idempotency.
5. **E2E auth fixtures.** Log in once to a cookie, reuse across specs;
   parallel-safe with per-worker data namespaces.
6. **Coverage gate.** Enforce a threshold; require new engine code to be
   tested.

## CyberCurator: apply
- **Add:** a `tests/` dir — vitest units for `sanitizeHtml`, `slugify`,
  dedupe, provider-chain fallback; an `msw`-mocked pipeline integration test;
  and a Playwright E2E that seeds a fixture feed, runs it, and asserts a post
  is published with the right schema. Wire into CI with a coverage gate.
