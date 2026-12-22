# Skill 20 — Compliance & Licensing

**Purpose:** the original CyberSyn is GPL; the content being spun is
third-party IP. Ship without legal risk while honoring both.

## Reference repos (techniques synthesized)
- `Qin-jiahao/Research-ai-skills` sources-and-attribution — classify
  original / known-source / unknown-source; never copy verbatim, always
  credit
- `L05a-3` code-theft notes — three boundaries: *permission, attribution,
  task rules*; safe-reuse rules (keep license headers, cite version)
- `GPL-3.0` (FSF) + `SPDX` — license headers, dual-licensing
- `DMCA` / `copyright` takedown patterns — a takedown + blocklist flow
- `robots.txt` respect — don't scrape hosts that forbid it
- `CC` / content-license detection — honor upstream licenses
- `licensee` / `reuse` — license checking
- `contributor-covenant` CoC — community governance
- `OSI` open-source guidelines — what "free" legally means

## Harmonized techniques
1. **Re-implement, don't vendor.** This app is an *independent
   re-implementation* of CyberSyn's *concepts* (its own code was not
   copied) — the GPL of the original does not bind us. Note this clearly in
   the README + a LICENSE (choose MIT/Apache for the new code).
2. **Source credit on every post.** Always link + name the original source
   (the `linkToSource` + `isBasedOn` schema do this). Rewriting = a
   derivative; credit is the legal + ethical floor.
3. **Respect robots.txt + content licenses.** Don't fetch hosts that
   disallow; detect and honor `CC`/copyright notices in feeds.
4. **A takedown path.** A "report / DMCA" mechanism + a per-feed blocklist
   so flagged sources stop being crawled.
5. **No verbatim copying.** The spinner rewrites; a *near-duplicate* guard
   (Skill 15) prevents accidental verbatim publication.
6. **License your new code** with a header + `LICENSE` + `SPDX` tags.

## CyberCurator: apply
- Independent re-implementation + source credit + canonical are in place.
  **Add:** a top-level `LICENSE`, license headers, robots.txt respect in the
  feed fetcher, a per-feed blocklist + DMCA/report endpoint, and a note in
  the README distinguishing the GPL original from the new permissive code.
