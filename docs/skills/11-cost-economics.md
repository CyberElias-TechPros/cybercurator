# Skill 11 — Cost / Resource Economics

**Purpose:** the "free to production" promise. Spend nothing on AI, stay
within free-tier rate limits, and don't burn a user's machine.

## Reference repos (techniques synthesized)
- `llm-cost-gateway` — learned router, daily budgets, exact-match cache,
  per-model rate limits, retries w/ backoff, circuit breakers + fallback
- `ai-gateway` (Sparsh101AI) — route to cheapest capable model, per-client
  token bucket, skip-a-model-after-3-failures circuit breaker, cost metrics
- `llm-cost-optimizer` — cheap-model-first cascade, confidence gates,
  exact + semantic cache, per-tenant budgets, audit ledger
- `sliding-window rate limiter` gist — burst + daily token budget, no timers
- `token-bucket` patterns — `retry-after` honoring
- `cache-hit` patterns — zero-cost repeated spins
- `model routing` — complexity-based tier selection
- `p-limit` / `p-queue` — concurrency + backpressure
- `free-tier` limit catalogs (Kilo/Ollama/HF) — per-provider caps
- `bun` native fetch — lower per-request overhead

## Harmonized techniques
1. **Cheap-first, escalate only when needed.** `auto` walks the keyless
   chain; only step up to a paid/keyed provider when the free ones fail or
   the task is genuinely complex.
2. **Cache to zero.** Exact-match cache on (title + style + provider) →
   re-spinning an unchanged article costs nothing.
3. **Respect rate limits.** Sliding-window limiter per provider; honor
   `retry-after`; exponential backoff + jitter; circuit-break a provider
   after N consecutive failures for M seconds, then auto-recover.
4. **Daily token / request budget.** A per-provider cap; over cap → skip to
   next, never 429-loop.
5. **Resource saver.** `spinMinWords` skips the LLM for short articles
   (already in place); cap image bytes + concurrency; idle-sleep the
   scheduler when there are no active feeds.

## CyberCurator: apply
- **Add:** a per-provider circuit breaker + sliding-window rate limiter
  (skip a provider for 5–30 min on repeated failure / 429), an exact-match
  spin cache, and a per-day request budget. These make the free-tier chain
  genuinely production-safe under load.
