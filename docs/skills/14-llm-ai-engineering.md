# Skill 14 — LLM / AI Engineering

**Purpose:** the spinning/rewriting engine. Provider chaining, prompt
design, retries, guardrails, and quality control — all free-tier safe.

## Reference repos (techniques synthesized)
- `ollama` (ollama/ollama-js) — OpenAI-compatible local endpoint, streaming
- `agents-inc/skills` Ollama — client setup, structured output, error handling
- `llm-cost-gateway` / `ai-gateway` — cheapest-capable routing, circuit
  breakers, retries w/ backoff, per-provider rate limits, cache
- `promptfoo` / `deepchecks-llm` — eval harnesses + guardrails
- `langchain` / `llamaindex` — prompt templates, structured output (Zod)
- `guardrails-ai` — output schema validation, hallucination checks
- `vllm` — OpenAI-compatible serving of open models
- `litellm` — one interface over many providers + fallback + cost tracking
- `swarm` / `crewai` — multi-step content agents
- `semantic-scholar` — citation-aware rewriting
- `arxiv` API — full-text source for the rewriter

## Harmonized techniques
1. **One OpenAI-compatible chat path** behind a provider abstraction.
   Keyless chain: Kilo → GrexLabs → AI-Horde → Ollama(local) →
   OpenRouter/HF(keyed) → **builtin synonymizer** (always-available
   fallback). Per-feed `preferred_provider` override tried first.
2. **Prompt design.** A stable *editor* system prompt: rewrite in your own
   words, preserve facts/quotes/links, output semantic HTML, demote `h1`.
   Three styles (editorial / casual / news-brief).
3. **Guardrails.** Sanitize LLM HTML (whitelist) before store/render; strip
   a `TITLE:`/markdown fences; reject an empty/`null` completion and fall
   to the next provider; reason-models: read `content ?? reasoning`.
4. **Retries + backoff + circuit breaker.** Jittered exponential backoff;
   skip a provider for M seconds after N consecutive failures; honor
   `retry-after`.
5. **Resource saver.** `spinMinWords` skips the LLM for short articles
   (builtin synonymizer instead); exact-match cache; per-day budget.
6. **Evals.** A golden set (article → expected rewrite properties: same
   facts, no fabricated numbers, valid HTML) run in CI to catch prompt
   regressions.

## CyberCurator: apply
- Provider chain + sanitizer + per-feed override + `spinMinWords` +
  `provider_stats` are in place. **Add:** a circuit-breaker/cooldown on the
  chain, an exact-match spin cache, daily per-provider budget, and a prompt
  eval harness.
