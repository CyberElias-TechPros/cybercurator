# CyberCurator — Master Skill Map

Every professional/expert angle this curation engine + blog needs to be
*fully implemented, free from scratch to production*, mapped to a single
harmonized "skill" (one distilled playbook per area) that will live in
`docs/skills/`. Each skill is synthesized from 10+ real open-source repos.

Legend: [A]=architecture, [S]=security, [Q]=quality/ops, [X]=domain, [F]=frontend

## 1. Core engineering skills
| # | Skill (expert angle) | Why this app needs it |
|---|---|---|
| 1 | **SRE / DevOps** [Q] | Scheduler, crash-safe loops, health checks, structured logging, backpressure |
| 2 | **Security engineering** [S] | HTML sanitization (XSS), SSRF on feed/article fetch, rate-limit, auth, secrets |
| 3 | **Data engineering** [Q] | SQLite schema, WAL, migrations, dedupe, retention/purge of stale rows |
| 4 | **API design** [A] | REST conventions, error envelope, pagination, versioning, OpenAPI |
| 5 | **Frontend engineering (React/Next)** [F] | App Router patterns, RSC, client/server boundaries, performance |
| 6 | **Accessibility (a11y)** [F] | WCAG: contrast, focus, ARIA, keyboard, screen readers |
| 7 | **Performance engineering** [Q] | LCP/CLS/INP, image optimization, caching, edge |
| 8 | **Testing / QA** [Q] | Unit, integration, E2E, property tests, coverage gates |
| 9 | **CI/CD** [Q] | Automated build/test/lint, preview deploys, release notes |
| 10 | **Observability** [Q] | Metrics, tracing, alert thresholds, SLOs |
| 11 | **Cost / resource economics** [Q] | Free-tier limits, provider cooldowns, batching, token budgets |

## 2. Domain / product skills
| # | Skill | Why |
|---|---|---|
| 12 | **RSS/Atom & syndication** [X] | Parse every dialect, media namespaces, enclosures, dedupe |
| 13 | **Full-text / content extraction** [X] | Readability port, per-site config, next-page, ads |
| 14 | **LLM / AI engineering** [X] | Prompt design, provider chains, retries, evals, guardrails |
| 15 | **Content curation / editorial** [X] | Rewriting ethics, source credit, near-dup detection, quality gates |
| 16 | **Media engineering** [X] | R2/S3, image resize/AVIF/WebP, CDN, hotlink protection |
| 17 | **SEO / AEO / AI-search** [X] | Schema.org, robots/llms.txt, OG, FAQ, canonical, freshness |
| 18 | **Scheduling / cron engineering** [X] | Interval semantics, catch-up, lock contention, drift |

## 3. Cross-cutting / ops skills
| # | Skill | Why |
|---|---|---|
| 19 | **Security / secrets management** [S] | Env hygiene, minimal creds, SSRF allowlist, CSP |
| 20 | **Compliance & licensing** [S] | GPL of original, content rights, DMCA, robots respect |
| 21 | **Documentation** [A] | DX onboarding, env reference, runbooks |
| 22 | **Release / versioning** [Q] | SemVer, changelog, migration safety |
| 23 | **Localization / i18n** [F] | Multi-language feeds, RTL, number/date |
| 24 | **Notification / alerting** [Q] | Telegram/webhook/Slack, dedupe, quiet hours |
| 25 | **Expert skills matrix (app audit)** [A] | 32-skill inventory, gap analysis, story-ordered backlog (`25-expert-skills-matrix.md`) |
| 26 | **Universal coverage framework + maturity scoring** [A] | Discovery engine, anti-partial protocol, completeness matrix, 0–5 scores + release blockers (`26-universal-coverage-framework.md`) |
| 27 | **Store v2 gate (legal/distribution)** [S] | Catalogue schema + quarantine intake landed (phase 1, internal); distribution blocked pending owner sign-off (`27-store-v2-gate.md`) |

Each row becomes one file: `docs/skills/<NN>-<slug>.md`, containing:
purpose, the 10+ reference repos consulted, the harmonized techniques,
and a "CyberCurator: apply this" section that lists the concrete deltas
to this codebase (already implemented or to-do).
