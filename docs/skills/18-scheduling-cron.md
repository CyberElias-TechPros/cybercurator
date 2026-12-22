# Skill 18 — Scheduling / Cron Engineering

**Purpose:** fetch feeds on their interval without drift, re-entry, or
missed catch-ups — even across restarts.

## Reference repos (techniques synthesized)
- `node-cron` — calendar semantics, explicit timezone
- `pg-boss` — cron + clock-drift offset, single-instance throttle
- `setinterval-async` / `node-backoff` — no-reentry self-correcting loops
- `namoer` setInterval drift notes — `setTimeout` self-correction
  (`delay = interval - cost`) so a slow tick doesn't compound drift
- `openclaw` cron catch-up ADR — replay missed slots **once**, bounded
  look-back, log "fired late by Ns"
- `bullmq` / `agenda` — durable job stores, cron expressions
- external cron → `POST /api/run` (host-level; e.g. GitHub Actions)

## Harmonized techniques
1. **Monotonic, self-correcting tick.** A `setTimeout` loop that recomputes
   the next delay as `interval - lastRunCost` (no re-entry, bounded drift).
   Never a plain `setInterval` on heavy work.
2. **Due-based, not fire-based.** Each feed has `interval_minutes` +
   `last_run_at`; the tick runs a feed iff `last_run_at + interval <= now`.
   Restart-safe: a long downtime just makes several feeds due at once.
3. **Catch-up with a cap.** After a long gap, fire each due feed **once**
   (not once-per-missed-slot), bounded to the feed's own interval, and log
   "fired late by Ns".
4. **Sequential per tick, isolated errors.** Run due feeds one at a time; a
   failure in one never blocks the next.
5. **Host-level fallback.** `POST /api/run` (external cron, e.g.
   GitHub Actions) when the in-process scheduler is disabled.

## CyberCurator: apply
- Due-based intervals + sequential isolation + `POST /api/run` are in
  place. **Add:** self-correcting `setTimeout` timing (replace plain
  `setInterval`), a bounded catch-up with "fired late" logging, and an
  explicit `timezone` for any calendar semantics.
