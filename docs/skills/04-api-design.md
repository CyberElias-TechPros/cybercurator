# Skill 04 — API Design

**Purpose:** the `/api/*` routes are consumed by the admin UI, external
schedulers (external cron), and possibly third parties. They need consistent
conventions, a predictable error envelope, pagination, and discoverability.

## Reference repos (techniques synthesized)
- `express` + `http-errors` — status code semantics (4xx client, 5xx server)
- `nestjs` / `fastify` OpenAPI — auto-generated API docs
- `json-api.org` — resource-oriented, consistent response shape
- `hal` (Hypermedia) — self-describing responses
- `problem-json` (RFC 7807) — structured error bodies
- `express-zod` — request body validation
- `zod` — runtime schema validation + type inference
- `drash` — minimal route + status conventions
- `httpie` — pagination params (`limit`, `offset` / cursor)
- `stripe` API docs — versioning, idempotency keys
- `openapi-typescript` — generate TS clients from a spec
- `hapi` — route schemas + strict payloads

## Harmonized techniques
1. **Consistent envelope.** `2xx` → the resource (or `{data}`); `4xx/5xx` →
   `{ error, detail? }`. 404 for missing id, 400 for bad input, 401/403 for
   auth, 409 for conflicts (duplicate feed URL).
2. **Validate every input.** Zod schema per route; reject unknown fields in
   strict mode; coerce + range-clamp numbers.
3. **Pagination + filtering.** List endpoints accept `limit` (capped, e.g.
   100) + `offset`/cursor; post list supports `status`, `feed_id`, `q`
   filters. Return `next_cursor` when more exist.
4. **Idempotency + versioning.** `POST /api/posts` ingest is idempotent by
   content-hash (duplicate → `200 already-exists`, not `201` + a dup row).
   Pin `v1` semantics in the path or `Accept` header.
5. **Discoverability.** Ship an OpenAPI spec (or at least a machine-readable
   route index) so external consumers + LLM agents can call the API without
   reading code.

## CyberCurator: apply
- Envelope (`{error}`) + filters + a `limit` cap are in place. **Add:** Zod
  request validation on the ingest + feeds POST bodies, an idempotent
  `already-exists` result for duplicate ingest, and an `openapi.yaml` (or
  generated) spec published at `/api/openapi.json`.
