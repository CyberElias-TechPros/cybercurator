# Skill 22 — Release / Versioning

**Purpose:** a predictable, low-risk release cycle: every version is tagged,
changelodged, and its DB migrations are backward-compatible.

## Reference repos (techniques synthesized)
- `PBNZ/repo-kit` commit conventions — Conventional Commits, `Refs #NN`
  traceability, no-auto-close guard
- `seasons-ai/Osen` release docs — one version per repo, annotated
  `vX.Y.Z` tag, hooks gate commit-msg + tag↔version, CI on PR, squash
- `release-please` — auto-changelog + version from Conventional Commits
- `commitlint` — enforce commit format in CI
- `semver` — breaking vs minor vs patch
- `up` / `drizzle-migrate` — forward-only, idempotent, versioned migrations
- `semantic-release` — conventional-commits → tag/release automation
- `tag-version` mismatch guard — reject a tag that doesn't match package.json
- `npm` publish + `provenance` — signed, reproducible artifacts
- `git-cliff` / `conventional-changelog` — changelog generation

## Harmonized techniques
1. **Conventional Commits.** `feat/fix/perf/docs/refactor/test/build/ci/
   chore` (+ optional scope); one logical change per commit.
2. **SemVer + tags.** `vX.Y.Z` annotated tag per release; `feat` → minor,
   `fix` → patch, `!`/`BREAKING CHANGE` → major.
3. **Migration safety.** Schema changes are **forward-only + additive +
   idempotent** (`ALTER TABLE ADD COLUMN` guarded by `try/catch`, tracked in
   `schema_migrations`). A new build must run on the *previous* DB (no
   destructive down-migration), and an old build must not corrupt a newer DB.
4. **Auto changelog.** `release-please`/`git-cliff` generate the release
   notes + version from commit types; a CI hook checks tag↔version.
5. **Reproducible artifacts.** Deterministic builds + npm provenance; a
   Docker image for the self-host path.

## CyberCurator: apply
- Idempotent additive migrations (`schema_migrations`) are in place.
  **Add:** `commitlint` + `release-please` (or `git-cliff`) for
  changelog/version automation, a `.versionrc`/tag guard, and a note that
  all migrations are forward-only so an old build can read a newer DB.
