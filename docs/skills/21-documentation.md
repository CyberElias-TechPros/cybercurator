# Skill 21 — Documentation

**Purpose:** a new developer or operator can stand up, run, and modify the
app in minutes; the repo is self-documenting.

## Reference repos (techniques synthesized)
- `lobehub` skill docs — `SKILL.md` + `references/` split (load only what
  you need)
- `vercel/next.js` docs — concept-first, copy-paste recipes
- `docsify` / `vitepress` — in-repo doc sites
- `docusaurus` — the de-facto React docs framework
- `openapi`/`swagger` — API docs as code
- `readthedocs` — doc build + versioning
- `commitlint` + `release-please` — changelog from commits
- `AGENTS.md` / `CLAUDE.md` conventions — machine-readable onboarding
- `contributor-covenant` + `CONTRIBUTING.md` — contribution flow
- `.env.example` as documentation — every var explained inline

## Harmonized techniques
1. **Layered docs.** `README` (what + quickstart), `docs/` (concepts),
   `docs/skills/` (per-domain playbooks + reference repos), `.env.example`
   (every var inline-commented), `CONTRIBUTING` (how to change).
2. **Recipes over prose.** Every feature gets a copy-pasteable example
   (add a feed, run the pipeline, wire R2, point at a local Ollama).
3. **Runbooks.** "What to do when X fails" (provider down, feed 404, DB
   lock, scheduler not firing) in `docs/ops/`.
4. **Machine-readable onboarding.** An `AGENTS.md` pointing at the skills +
   key files so an AI agent can navigate the repo.
5. **API docs as code.** An OpenAPI spec (Skill 04) so the API is
   documented and validated together.
6. **Changelog from commits.** Conventional Commits → auto changelog.

## CyberCurator: apply
- README + `.env.example` + `docs/skills/` exist. **Add:** an `AGENTS.md`,
  a `CONTRIBUTING.md`, `docs/ops/` runbooks (5 top failures), and an
  OpenAPI spec.
