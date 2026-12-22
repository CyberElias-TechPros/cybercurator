# Skill 09 — CI / CD

**Purpose:** every push is type-checked, linted, tested, built, and
(a11y/perf-gated) before it can reach main; main auto-deploys.

## Reference repos (techniques synthesized)
- `vercel-action` / `danielivanovz/deploy-to-vercel-action` — GitHub Actions
  deploy to Vercel (org/project/token secrets, PR preview URLs)
- `dev.to` Next.js CI guide — type-check + lint + test + build on PR, deploy
  on merge, Slack on failure
- `github/super-linter` — repo-wide lint gate
- `npm security` / `audit` — dependency vulnerability gate
- `codecov` — coverage upload
- `lighthouse-ci` / `actions-artifacts` — perf + a11y budgets in CI
- `commitlint` + `release-please` — Conventional Commits + auto changelog
- `dependabot` — dependency + Actions update PRs
- `nektos/act` — run Actions locally
- `woodpecker` / `gitea-act` — self-hosted runners
- `buildkit` / layer caching — `npm ci` + build cache for fast CI

## Harmonized techniques
1. **One workflow, staged gates.** `ci.yml` on PR: `typecheck` → `lint`
   → `test` (+coverage) → `build` → `a11y`+`perf` audit. Only green PRs merge.
2. **Deploy on merge to main.** A `deploy.yml` that builds and ships
   (Vercel, or `output: 'standalone'` + Docker for self-host). Previews per
   PR branch.
3. **Security + supply-chain.** `npm audit`/Snyk gate, Dependabot PRs,
   Actions provenance attestations.
4. **Conventional Commits + release automation.** `commitlint` +
   `release-please` to generate the changelog and version tag on merge.
5. **Cache for speed.** Cache `npm ci` and the Next build; target < 5 min.

## CyberCurator: apply
- **Add:** `.github/workflows/ci.yml` (typecheck/lint/test/build/a11y) +
  `deploy.yml` (Vercel or standalone Docker). Add `commitlint` config,
  Dependabot, and `output: 'standalone'` in `next.config` for the
  self-hosted path. `vercel.json` is already present for the Vercel path.
