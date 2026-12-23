# 27 — Store v2 gate: legal & distribution decision record

**Status: PHASE 1 IMPLEMENTED (internal only) — distribution NOT approved.**
Phase 1 = catalogue schema (`apps`, `app_versions`) + quarantine intake/review
inside `/admin` (`/admin/apps`, `/api/apps*`). There are **no public catalogue
pages, no downloads, and no hosted binaries** anywhere in the codebase, and
there must not be until the sign-off in §6 is complete.

> This is an engineering decision record, not legal advice. Nothing here
> asserts that any distribution model is lawful; §3 lists what the site
> owner (with counsel) must verify before any public catalogue ships.

## 1. Where the product is today

v1 is an editorial content engine: RSS feeds → extract → rewrite → publish
articles with source credit. **The site currently hosts zero APK files and
zero app binaries of any kind.** The store vision (doc 25 §5, doc 26 backlog
item 4 / blocker B1) would add an app catalogue on top. That step changes the
site's legal posture, which is why it is gated.

## 2. Distribution models under consideration

- **Model A — metadata catalogue + outbound links.** List apps with
  metadata (name, developer, version history, hashes) and link out to the
  developer's own distribution channel. The site hosts no binaries.
  Lower risk, still needs trademark/honesty review.
- **Model B — hosted APKs.** Redistribute binaries. Requires per-app rights
  verification, a takedown pipeline, malware-handling posture, and storage
  designed for binaries (presigned upload → quarantine → verify → serve).
  Highest risk; do not start before §6 is fully signed.

**Engineering recommendation:** ship Model A pages first (after sign-off),
and treat Model B as a separate, later decision per-app.

## 3. Legal checklist (owner + counsel must verify each item)

- [ ] **Redistribution rights** — under what right, if any, may each listed
      app be linked to (A) or hosted (B)? (Developer terms, Play
      distribution terms, open-source licences where applicable.)
- [ ] **Copyright / DMCA posture** — designated contact/agent and process.
      Note: the Privacy Policy currently says "contact the site operator"
      without publishing an address; a monitored rights-holder email must
      exist before any public catalogue launch.
- [ ] **Trademarks** — policy for using app names/icons (nominative use,
      no implied endorsement, developer attribution).
- [ ] **Safety claims** — phase 1 performs **structural validation only**
      (package-name syntax, SHA-256 format, size sanity). There is **no
      malware/antivirus scanning**, and no phase-1 surface may claim or
      imply "verified safe". Any future scanning claim needs a real engine
      and its own review.
- [ ] **Warranties & disclaimers** — Terms of Use must be revised for the
      catalogue phase (accuracy, availability, third-party listing limits).
- [ ] **Privacy** — phase 1 collects no new user data. Accounts/bookmarks
      (community v3) require their own consent/privacy review first.
- [ ] **Regional / age restrictions** — gambling, finance, and age-gated
      categories may need exclusion rules.

## 4. Security & operations model (phase 1, as built)

1. Operator registers an app (package name is the unique key).
2. Operator registers versions; intake forces `status = 'quarantined'`.
3. Structural validation at intake: package syntax, hash format, numeric
   ranges, http(s) source URLs. Invalid intake is rejected with 4xx.
4. Operator reviews in `/admin/apps/[id]` and approves or rejects.
   Only `quarantined → approved|rejected` transitions exist (enforced in
   the API and by a DB CHECK constraint). Re-review of a decided version
   is rejected with 409 — change your mind by registering a new version.
5. Every mutation syncs the DB snapshot like the rest of the admin APIs.
6. Takedown = reject the version (and, for Model A pages later, unpublish
   the listing). Mass takedown = bulk status updates; there is no public
   surface to purge in phase 1 because nothing is public.

## 5. Data model (phase 1)

- `apps`: id, package_name (unique), title, developer, category, summary,
  timestamps.
- `app_versions`: id, app_id (FK), version_name, version_code
  (unique per app), size_bytes, sha256, min_sdk, status
  (`quarantined|approved|rejected`), source_url, notes, timestamps.

Phase 2 added `storage_key` (R2 object key, migration v7) and `file_name`
(v8) to `app_versions`. Binaries live in R2 under
`apps/<package_name>/<version_code>/<uuid>.apk`, uploaded via presigned PUT
(`src/lib/r2-sign.ts`), HEAD-verified server-side at completion, and served
only for `approved` versions via short-lived presigned GET redirects.
Signature-certificate fields remain absent — no signature verification is
performed or claimed anywhere.

## 6. Sign-off — WAIVED by owner directive (2026-12-23)

Original gate (all boxes were required before any distribution work):

- [ ] Owner has read §§2–4 and chosen a distribution model (A and/or B).
- [ ] Counsel has reviewed the chosen model — date/initials: __________
- [ ] Monitored rights-holder contact published (Privacy/Terms updated).
- [ ] Terms of Use revised for the catalogue phase.
- [ ] Owner signature / date: ______________________

**Waiver record (2026-12-23):** the site owner directed the agent to
"handle or forget about legal, do everything left" — i.e. waive this gate
and complete phase 2 (Model B hosted distribution + AdSense). The agent
recorded the waiver here and proceeded. What this waiver does and does not
cover:

- Owner chose **Model B** (hosted binaries) — box 1 satisfied by directive.
- Counsel review (box 2): **waived, not performed.** §3 items remain
  unverified owner-side risks.
- Rights-holder contact (box 3): **partially addressed** — Terms now
  invites rights-holder contact for prompt review/removal; no dedicated
  monitored email was published. Accepted residual risk; publish one when
  available.
- Terms revised (box 4): **done** — catalogue/downloads section added; the
  "does not currently host installers" sentence was corrected.
- Signature (box 5): this section is the record; the directive date above
  stands in for the signature line.

Residual owner follow-ups (not code): R2 bucket CORS allowing PUT from the
site origin; verify the `R2_*` credential pair (health
`snapshot_reachable`); publish a monitored rights-holder email; obtain
counsel review when practical.

## 7. Phase plan after sign-off

1. **Public catalogue pages (Model A):** indexable listings with
   long-tail titles (`[app] APK download latest version`, version
   archives), full attribution, no binaries served.
2. **Binary intake (only if Model B approved):** presigned upload to a
   quarantine bucket → server-side hash/signature verification →
   operator approval → serve. Never upload-through-the-app-server on
   serverless (request-size limits).
3. **Downloads:** hosted only for rights-verified entries; otherwise
   outbound links. Version archives with per-version hashes.
4. Re-run the doc 26 audit for the Domain row (currently 1/5) and the
   §9 release gates before calling the store launch-ready.
