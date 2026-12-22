# Skill 15 — Content Curation / Editorial

**Purpose:** the *quality and ethics* of what gets published — faithful
rewriting, source credit, near-duplicate detection, and a human review gate.

## Reference repos (techniques synthesized)
- `AI-DailyPulse` (DanMo661) — LLM-filter a pool, one editorial pass,
  "abort the edition if ≥50% of filter calls fail"
- `Cronkite` (tvanderb) — source-reputation scoring, geographic diversity,
  daily reports
- `TrendFlow` (im-Amrith) — multi-step agent: research → draft → critique
  → SEO → polish
- `article-spinner-tool` / `ReWriteX` (Manyata39) — synonym/LLM rephrase
  with undo/redo + export
- `datamuse` API — synonym suggestions for a deterministic spinner
- `fast-diff` / `similarity` (JS) — near-duplicate detection
- `dedupe` heuristics — MinHash / SimHash for near-dups
- `guardrails-ai` — fact/number preservation checks
- `spellcheck` / `cspell` — language quality gates
- `stylelint` / `editorial` checklists — house-style enforcement

## Harmonized techniques
1. **Rewrite, don't plagiarize.** Spin = new prose, *same facts, quotes,
   numbers, and names*. Preserve inline `img`/`a` tags; demote `h1`.
2. **Credit the source.** Every post carries a source URL + a visible
   "From <feed>" line; `canonical` points to the original. This is an AEO
   honesty signal and a compliance baseline.
3. **Near-duplicate gate.** Before publishing, compare the new post's
   text against recent posts in the same category (SimHash/MinHash or a
   simple shingle-overlap ratio); flag near-dups for review instead of
   auto-publishing.
4. **Quality gate + abort.** Track per-run success; if a high fraction of
   spins fail or are low-quality, mark the run `failed` rather than
   publishing junk (AI-DailyPulse's "better no issue than a broken one").
5. **Human review by default.** `autoPublish` off → posts land `ready` in a
   review queue with an original-vs-spun diff; admin approves to publish.
6. **Deterministic fallback.** The builtin synonymizer (datamuse-style
   dictionary + sentence rephrasing) guarantees a publishable, honest
   "slightly reworded" result when no AI is reachable — always on.

## CyberCurator: apply
- Spin + source credit + canonical + review queue + builtin synonymizer are
  in place. **Add:** a near-duplicate check (shingle-overlap against recent
  same-category posts) that marks a post `needs-review` instead of
  publishing, and a per-run "abort if ≥50% spins failed" guardrail.
