# Skill 19 — Security / Secrets Management

**Purpose:** the app talks to the open internet and runs a token-gated
admin. Secrets must be minimal, env-based, and never leak.

## Reference repos (techniques synthesized)
- `helmet` — secure default response headers
- `dotenv` / `godotenv` / `envalid` — typed, validated env loading
- `godotenv` `.env.example` — document every secret, never commit values
- `vault` / `cloudflare secrets` — secrets at the edge
- `jsonwebtoken`/`jose` — signed admin tokens; `scrypt`/`argon2` for creds
- `csurf` / Origin allowlist — CSRF for state-changing routes
- `express-rate-limit` — abuse limits
- `OWASP` nodejs — input validation + output encoding
- `eslint-plugin-security` / `nektos` secret-scanning — CI leak gates
- `pre-commit` secret hooks — block committing `.env` / keys

## Harmonized techniques
1. **Env-only secrets.** `ADMIN_TOKEN`, `OPENROUTER_API_KEY`,
   `HF_API_TOKEN`, `R2_*`, `TELEGRAM_*` come from the environment; a
   `.env.example` documents all with empty values. The DB stores *user*
   settings, not secrets.
2. **Typed, validated load.** Parse + range-check at boot (`envalid`-style);
   fail fast on missing required vars in production.
3. **Minimal creds.** R2 API token scoped to one bucket, Read+Write only.
   Admin is a single shared token (httpOnly + SameSite=Lax cookie).
4. **CSRF on mutations.** `Origin`/`Referer` allowlist or a double-submit
   token on `/api/*` POST/PATCH/DELETE.
5. **Rate-limit the public surface.** Per-IP caps on ingest/run.
6. **CI leak gate.** Secret-scanning (gitleaks/trufflehog) so a key never
   ships in the repo.

## CyberCurator: apply
- `.env.example` + httpOnly cookie + env-based settings are in place.
  **Add:** an `Origin`/CSRF check on the mutating API routes, an env
  validation-at-boot pass, and a secret-scanning CI step.
