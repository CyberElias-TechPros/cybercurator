# Skill 03 — Data Engineering

**Purpose:** SQLite is the single source of truth for feeds, posts, runs,
settings, and provider stats. It must be schema-stable, migration-safe,
dedupe-correct, and bounded (no unbounded growth).

## Reference repos (techniques synthesized)
- `sqlx` / `knex` — migration discipline (versioned, idempotent)
- `drizzle-orm` — schema-as-code, typed queries, SQLite backend
- `better-sqlite3` / `node:sqlite` docs — WAL mode, busy timeout
- `up` (rowanjp) — declarative migrations, up/down pairs
- `hasura` — unique constraints + indexes for dedupe
- `postgrate` / `prisma-migrate` — atomic schema changes
- `sqlite-utils` — inspect, index, purge utilities
- `bun` / `deno` node:sqlite examples — built-in, zero-native
- `pg-mem`-style invariants — referential integrity + ON DELETE CASCADE
- `sqlite-vacuum` / `PRAGMA incremental_vacuum` — size control
- `dedupe` heuristics — content-hash + stable GUID

## Harmonized techniques
1. **WAL + busy_timeout.** `PRAGMA journal_mode=WAL` (concurrent reader
   while scheduler writes) and `busy_timeout` so writers don't fail on a
   locked DB. Already set.
2. **Idempotent migrations.** `schema_migrations(id)` + `ALTER TABLE ADD
   COLUMN` guarded by try/catch (a concurrent boot that added it first is
   ignored). Already set. New columns must always be additive + defaultable.
3. **Dedupe by stable identity.** Primary key on `(feed_id, guid)`; guid is
   the item's stable id (or SHA-256 of guid|link|title when the feed has no
   stable id). Secondary dedupe on content-hash so a republished story under a
   new GUID is still caught. Already set.
4. **Bounded growth.** Index hot paths (`status, published_at`, `feed_id`);
   schedule retention: purge `discarded`/`failed` posts and old `runs`/
   `provider_stats` beyond N days; `PRAGMA incremental_vacuum` to reclaim.
5. **Typed row shapes.** `SELECT *` casts to typed interfaces; avoid
   ad-hoc strings. Keep a single `db()` handle process-wide.

## CyberCurator: apply
- WAL, migrations, dedupe are in place. **Add:** a retention purge job (in
  the scheduler tick, once daily) that deletes old `runs`/`provider_stats`
  and `discarded` posts, plus `incremental_vacuum`. That's the one real gap.
