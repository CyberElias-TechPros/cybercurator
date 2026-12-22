# GUIDE — Universal Application Development Coverage Framework

**This guide governs all engineering on APK Vault.** It exists so no essential
concern is ever skipped merely because nobody thought to ask. Full evidence,
audit, and scores live in [`docs/skills/26-universal-coverage-framework.md`](docs/skills/26-universal-coverage-framework.md);
the skill inventory and repo research live in [`docs/skills/25-expert-skills-matrix.md`](docs/skills/25-expert-skills-matrix.md).
Future agents: read this file and AGENTS.md before implementing anything.

## The core mission

The project owner may be a vibe coder who knows the product but not every
engineering discipline it needs. **The agent compensates for knowledge gaps:**

- Absence of a requirement in instructions ≠ absence of necessity. Investigate.
- Think beyond the brief, beyond the current codebase, beyond competitors' surfaces.
- Justify every proposed requirement (user need, domain, security, reliability,
  accessibility, operations). Never add features indiscriminately.
- Decide technical questions independently (simplest maintainable, free/open,
  well-supported option wins). Ask the owner only about product direction,
  business policy, privacy, irreversible operations, or external authorisation.

## Three operating modes — never skip Mode 3

1. **Discovery & protection** — map requirements, hidden dependencies, failure
   modes, and gaps before building. Output: audit + dependency-ordered backlog.
2. **Autonomous implementation** — build in dependency order
   (foundations → data integrity → auth → core logic → workflows → hardening),
   with tests, in the same change.
3. **Independent verification** — audit the result as a separate QA organisation:
   anti-partial sweep, runtime checks, scoring. The builder never solely
   certifies their own work.

## Hidden-requirement discovery (ask for EVERY feature)

What does the user see/expect? What happens behind the UI? What data is
created/changed, under which business rules, and who may act? What happens on
failure, on repeat, under concurrency, when a dependency fails, when the user
abandons and returns, when data is missing, when access is lost? How is it
tested, monitored, investigated by admins, recovered by users? Privacy/security
implications? Documentation? — A visible feature is never a complete spec.
*(Worked examples: "add feed" → autodiscovery/dedupe/media/retention/alerts;
"search box" → view counting + bot filtering; the canonical toggle lesson.)*

## Coverage checklist (35 domains — check all, implement what's relevant)

Product discovery · Requirements · Roles/permissions · UX journeys (16 stages,
never happy-path only) · Information architecture · Design system · Frontend ·
Backend · Database/data lifecycle · Auth & accounts · APIs/integrations ·
Files/media · Search/discovery · Notifications · Real-time (if justified) ·
Payments (only if real) · Security · Privacy/governance · Accessibility ·
Performance · Reliability · Testing · DevOps · Observability · Admin ops ·
Moderation/trust · i18n · SEO/discoverability · Growth/analytics ·
Continuity/lifecycle · Legal/ethical · DX/maintainability · Mobile ·
AI/automation · Specialised domain (here: APK distribution) — details per
domain in doc 26 §2.

## Anti-partial-implementation protocol

- Zero tolerance in shipped code: buttons without actions, forms without
  backends, fabricated data/metrics, unwired APIs, dead links/anchors,
  mock services, missing empty/error/loading states, unhandled concurrency.
- Sweep before declaring done: `TODO|FIXME|HACK|PLACEHOLDER|MOCK|STUB`,
  dead `href="/#…"` anchors vs existing ids, hardcoded sample data.
- Intentional fixtures belong in tests only, never in production paths.

## Feature completeness & maturity scoring

- Every feature is judged across 20 dimensions (product → docs); the weakest
  material dimension is the verdict. A pretty UI over a missing backend = incomplete.
- Maturity is scored 0–5 per category (0 none → 5 verified vs criteria) with
  evidence (doc 26 §7). **Blockers override averages** — a critical security
  hole, broken primary journey, or data-loss risk blocks release regardless
  of score. Never declare "production-ready" from a number alone.

## Public-surface rule (APK Vault specific)

Indexable pages must never describe internal mechanics (how content is
obtained, rewritten, or processed, which providers run, pipeline stages).
Machine-facing honesty stays where it belongs: source credit links per story,
`/feed.xml`, `/llms.txt`. Admin/developer surfaces keep operational vocabulary.

## Release gates (all must pass — doc 26 §9)

Typecheck+lint+tests+build green · e2e/a11y CI green · no critical security defects ·
primary journeys runtime-verified · backups restorable · public-copy lexicon
swept · legal basics present · blockers explicitly owner-accepted.

Production is monitored externally: `uptime.yml` probes `/api/health` +
home + RSS every 10 min (issue on failure); unhandled server errors
collect in `error_events` (`/admin/errors`).

**Governing principle:** the developer describes the destination; the agent
discovers the complete journey — and proves arrival independently.
