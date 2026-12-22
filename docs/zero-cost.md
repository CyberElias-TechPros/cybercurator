# Zero-cost deployment options

CyberCurator runs at **$0** on any of these targets — and any combination of
them at once. The pieces are independent: persistence (R2 snapshots),
scheduling (Vercel Cron / GitHub Actions / in-process), and media (R2 /
local). Mix freely.

## How state survives serverless

On Vercel the function filesystem is wiped on every cold start, so the
SQLite file can't be the source of truth. `src/lib/db-sync.ts` solves this:

- **boot** — `ensureDbReady()` (called from `instrumentation.ts` + the
  pipeline entry points) downloads the latest DB snapshot from R2 if the
  local `data/cybercurator.db` is missing.
- **after every state change** — curation runs, one-off ingestion, feed
  add/update/delete, post publish/discard/retry, and settings writes each
  call `publishDbSnapshot()`: `VACUUM INTO` a clean single-file copy,
  upload to R2 (SigV4, no SDK), plus a sha256 meta sidecar.

Enablement: `DB_SYNC=1` forces it on, `DB_SYNC=0` off, unset = auto
(on when `VERCEL` is set and the four R2 env vars exist). On a persistent
volume (self-hosted VPS/home server) it's a no-op — the filesystem already
persists.

Concurrency note: two simultaneous curation runs can each publish a
snapshot; the last writer wins. Snapshots are consistent VACUUM copies, so
worst case is losing the in-flight deltas of the losing run — acceptable
for a curation engine, and near-impossible in practice since runs are
serialized by due-feed intervals.

## Option 1 — Vercel Hobby (free) + Cloudflare R2 (free)

Frontend, API routes, and Vercel Cron all on Vercel's free tier; R2
(same free tier as media storage) holds the DB snapshots + media.

| Piece | Where | Cost |
|---|---|---|
| Blog + API | Vercel Hobby (serverless) | $0 |
| Scheduler | Vercel Cron — `vercel.json` pings `/api/run` every 15 min | $0 |
| DB | R2 snapshot restore/publish | $0 (10 GB storage, unlimited egress) |
| Media | R2 (`MEDIA_STORAGE=r2`, `R2_PUBLIC_BASE`) | $0 |
| AI spinning | keyless chain (kilo → grexlabs → ai-horde → ollama* → builtin) | $0 |

*Ollama in the chain is only reachable if you tunnel a home Ollama
(CUSTOM_LLM_BASE_URL or OLLAMA_BASE_URL pointing at a free Cloudflare
Tunnel URL) — otherwise the chain skips past it.

Required Vercel env vars (Dashboard → Project → Settings → Environment
Variables, all environments unless noted):

```
ADMIN_TOKEN=…long-random…
NEXT_PUBLIC_SITE_URL=https://your-project.vercel.app
R2_ENDPOINT=https://<account>.r2.cloudflarestorage.com
R2_BUCKET=cybercurator
R2_ACCESS_KEY_ID=…
R2_SECRET_ACCESS_KEY=…
R2_PUBLIC_BASE=https://media.<your-domain>   (or the R2 public base)
MEDIA_STORAGE=r2   (or set once in /admin/settings)
DB_SYNC=           (leave empty → auto-on because VERCEL + R2 creds)
SCHEDULER_MODE=    (leave empty → in-process loop stays OFF)
```

The Vercel Cron trigger in `vercel.json` needs no credentials: Vercel's
own cron fires the internal `/api/run` route, which is the unauthenticated
idempotent "run all due feeds" path.

Deploy: push to the repo, connect it to Vercel. The GitHub CI
(`.github/workflows/ci.yml`) also deploys on `main` when
`VERCEL_TOKEN` / `VERCEL_PROJECT_ID` secrets exist.

## Option 2 — GitHub Actions as scheduler (free)

`<none>` extra infra — GitHub Actions is free for public repos (and a
generous free tier on private ones). `scheduler.yml` POSTs `/api/run`
hourly; add `ADMIN_TOKEN` + `NEXT_PUBLIC_SITE_URL` as **repository
secrets** and it authenticates (the Bearer-token path in
`src/lib/api-helpers.ts` accepts `Bearer <ADMIN_TOKEN>`).

Use this alone (in-process loop off), or alongside Vercel Cron for a
finer cadence. Combine with a self-hosted target instead of Vercel — see
Option 3.

Manual trigger: the workflow has `workflow_dispatch` (Run workflow), and
anyone can also `curl -X POST https://your-site/api/run` (idempotent).

## Option 3 — Self-hosted (your own hardware = $0 marginal)

```bash
SCHEDULER_MODE=in-process DB_SYNC=0 MEDIA_STORAGE=local \
DATA_DIR=/path/to/persistent/data \
npm start
```

The in-process scheduler runs on its self-correcting tick loop; SQLite
lives on your disk; media lives in `public/media`. Expose it behind
Cloudflare Tunnel (free) for a public URL. This is the original
CyberSyn-style setup, now opt-in via `SCHEDULER_MODE`.

## Combination matrix

| Schedulers | Persistence | Media | Total |
|---|---|---|---|
| Vercel Cron + GitHub Actions (redundancy) | R2 snapshots | R2 | $0 |
| Vercel Cron only | R2 snapshots | R2 | $0 |
| GitHub Actions only | R2 snapshots | R2 | $0 |
| In-process (self-host) | local disk | local or R2 | $0 (hardware you own) |

## First-boot note

The very first boot on Vercel finds no R2 snapshot: the app starts a
fresh DB, logs a warning, and the first admin feed-add is what publishes
snapshot #1. From then on every cold start restores the latest state.
