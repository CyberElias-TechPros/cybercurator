# Skill 01 — SRE / DevOps (12-factor resilience)

**Purpose:** keep the in-process curation loop alive, observable, and
recoverable across restarts and partial failures.

## Reference repos (techniques synthesized)
- `pinojs/pino` — structured JSON logging, child loggers, `redact` for secrets
- `12-factor-app` patterns — config via env, stateless app + persistent store
- `node-redis`/BullMQ docs (queue semantics) — job isolation, retry w/ backoff
- `express-healthcheck` / `p-mem` — in-memory health + LRU
- `got` / `undici` — retry w/ exponential backoff + jitter, abort signals
- `node-cron` / `setinterval-async` — drift-free tick loops
- `systemd` / `pm2` docs — process supervision, auto-restart
- `open-telemetry/nodejs` — trace/span propagation
- `node-json-logger` — request-id correlation
- `healthchecks.io` client patterns — "dead man's switch" heartbeat
- `node-backoff` — jittered backoff helper
- `fastify` 12-factor logging integration

## Harmonized techniques
1. **One scheduler loop, many isolated jobs.** A single `setInterval` tick
   (30s) that finds *due* feeds and runs them **sequentially** so one slow
   feed never starves the others; wrap each `runFeed` in its own try/catch so
   a failure is contained and logged, never fatal.
2. **Crash-safe resume.** Persist state to SQLite *before* work and mark
   `running` → `done/failed` after. On restart, any `running` row older than
   N minutes is reaped, so a crash mid-run doesn't wedge a feed.
3. **Drift-free + backoff.** Tick with a monotonic clock; on a feed error,
   exponential backoff + jitter before retry; never hammer a dead host.
4. **Structured logs.** Emit `{level, ts, msg, ctx}` JSON to stdout; add a
   `requestId`/`runId` correlation key; `redact` secrets. 12-factor: log to
   stdout, let the platform ship it.
5. **Health + heartbeat.** `GET /api/health` (liveness: process up, DB
   reachable) and a "dead man's switch" that the scheduler pings every tick;
   a missing ping alerts ops.
6. **Backpressure cap.** Bound concurrent in-flight fetches (semaphore, ~3)
   and cap image bytes (4 MB) so a burst can't OOM the process.

## CyberCurator: apply
- `src/engine/scheduler.ts` already isolates per-feed errors. **Add:** a
  `running`-row reaper on boot + a `GET /api/health` route + per-feed
  exponential backoff when a run fails (store `consecutive_failures` on the
  feed). Log JSON with `runId` correlation. These are the deltas.
