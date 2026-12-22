# CyberCurator

A state-of-the-art **RSS curation engine + blog**, rebuilt from the CyberSyn (CyberSEO Lite) WordPress plugin concepts. Pull feeds, extract full text, spin/rewrite with free AI, localize media to R2 (or local), and publish to a beautiful Next.js blog.

## What it does

```
RSS feeds ──► fetch ──► dedupe ──► full-text extract ──► AI rewrite ──► media ──► publish
              (UA      (GUID+     (FiveFilters FTR     (keyless chain:    (R2 or
               fallback)  hash)     port, Readability)   Kilo → GrexLabs →    local)
                                               AI Horde → Ollama →
                                               OpenRouter → HF → builtin)
```

- **Blog** — `/` home with featured post, category grid, reading-progress bar, post pages with JSON-LD + OG.
- **Curation engine** — in-process scheduler ticks every 30s, pulls due feeds, and runs them through the pipeline.
- **Free AI spinning, keyless-first** — the default `auto` mode walks an ordered provider chain and uses the first one that responds: **Kilo Gateway** (anonymous `:free` routes, no key), **GrexLabs** (`auto:free`, keyless), **AI Horde** (anonymous shared key), **Ollama** (local, zero keys), then key-based OpenRouter / Hugging Face, and finally the deterministic **builtin synonymizer** (CyberSyn's "synonymizer mode") so a post is never blocked on AI. No signup, no cost on the default path.
- **Full-text RSS** — port of FiveFilters' FTR idea: when a feed item is truncated, the linked article is fetched and run through Mozilla Readability.
- **Media** — downloads images referenced in content and the OG image, uploads to Cloudflare R2 (S3-compatible, hand-rolled SigV4 — no SDK) or stores locally in `public/media`.
- **Admin** — `/admin` dashboard with feed CRUD, post review queue (original vs spun), settings, and run-now.
- **Resource saving** — `SPIN_MIN_WORDS` skips the LLM entirely for short articles and uses the fast builtin synonymizer instead; the keyless chain also means zero paid tokens on the default path.

## Quick start

```bash
cd cybercurator
npm install

# 1. Configure
#    Defaults work out of the box: REWRITE_PROVIDER=auto walks the keyless
#    free chain (Kilo → GrexLabs → AI Horde → Ollama → …), local media,
#    and the builtin synonymizer as the last-resort fallback. No keys needed.

# 2. (Optional) run a local Ollama for offline / zero-egress spinning
#    docker run -d -p 11434:11434 ollama/ollama serve
#    docker run --rm --network host ollama/ollama pull qwen2.5:7b

# 3. Seed a demo feed and run the pipeline once
npm run seed-demo

# 4. Start the app
npm run dev          # http://localhost:3000
# or production:
npm run build && npm start
```

## Free AI providers (the keyless chain)

The `auto` default is ordered so the **least-resource, no-key** options are tried first:

| Order | Provider | Auth | Notes |
|------|----------|------|-------|
| 1 | **Kilo Gateway** (`ai-gateway.kilo.ai/api/v1`) | none (IP rate-limit) | Use a `:free` route, e.g. `kilo-auto/free`. OpenAI-compatible. |
| 2 | **GrexLabs** (`www.grexlabs.in/api/v1`) | none | `auto:free` picks a free model. Can be slow (shared capacity). |
| 3 | **AI Horde** (`aihorde.net`) | anonymous key `0000000000` | Free crowd-sourced workers; queued, inconsistent speed. |
| 4 | **Ollama** (`localhost:11434/v1`) | none | Local models — zero egress, ideal when the app is hosted but you run Ollama on a box you control. |
| 5 | **OpenRouter** | free API key | Free-tier model ids end in `:free`. |
| 6 | **Hugging Face** | free token | Free inference endpoint. |
| 7 | **Builtin synonymizer** | none | Deterministic rule-based spin — always works, zero tokens. |

All of these are OpenAI-compatible except AI Horde (async poll) and the builtin. If one is down or rate-limited, the chain falls through to the next, so a post is **never blocked on AI**.

You can pin a single provider instead of `auto` via `REWRITE_PROVIDER=kilo` (or any of the above). Each provider's base URL and model id are editable in `/admin/settings` and overridable via env vars (see `.env.example`).

> **Local AI when hosted:** the app calls providers over HTTP, so "local" just means pointing `OLLAMA_BASE_URL` at a machine you reach (your home server, a VPS, a docker sidecar, or a tunnel). Ollama behind a reverse proxy works too — anything that speaks the OpenAI-compatible `/v1/chat/completions` API is usable as a provider.

## Architecture

| Layer | Tech |
|-------|------|
| Framework | Next.js 15 App Router, React 19, TypeScript |
| Styling | Tailwind CSS v4, glass/dark SOTA theme, Inter + Space Grotesk |
| Database | `node:sqlite` (built into Node 24, zero native deps) |
| Feed parsing | `rss-parser` (RSS 2.0 + Atom) |
| Full-text extraction | `@mozilla/readability` + `jsdom` (FiveFilters FTR port) |
| AI rewrite (keyless-first) | Kilo Gateway → GrexLabs → AI Horde → Ollama (local) → OpenRouter / Hugging Face (keyed) → builtin synonymizer, all behind one `auto` chain |
| Media storage | Cloudflare R2 via S3 SigV4 (hand-rolled, no SDK) or `public/media` |
| Scheduling | In-process tick loop (`instrumentation.ts`, opt-in) or external cron → `POST /api/run` (Bearer `ADMIN_TOKEN`; GitHub Actions hourly in `.github/workflows/scheduler.yml`) |

## CyberSyn feature mapping

| CyberSyn (PHP/WordPress) | CyberCurator (Node/Next.js) |
|---|---|
| `CyberSyn_Syndicator` feed list (WP options) | `feeds` table in SQLite |
| `csyn_file_get_contents` w/ UA fallback | `fetchFeed` w/ Googlebot UA retry |
| `fivefilters-full-text-rss` (Readability) | `@mozilla/readability` + `jsdom` port |
| Yandex/Google translate slots | LLM rewrite chain (Kilo/GrexLabs/AI Horde/Ollama/OpenRouter/HF + builtin) |
| `spinners.php` 3rd-party spinners | `rewriter.ts` + `synonymizer.ts` |
| GUID + title duplicate check | `UNIQUE(feed_id, guid)` + content-hash dedupe |
| `store_images` to uploads dir | R2 or `public/media` local storage |
| `post_footer` with `%link%` | `linkToSource` credit line |
| `canonical_link` option | `canonicalToSource` `<link rel=canonical>` |
| Pseudo-cron / real cron | In-process scheduler (`SCHEDULER_MODE=in-process`) or external cron hitting `/api/run` |
| `rel="canonical"` to source | Same, on published post pages |

## R2 setup

1. Create an R2 bucket in the Cloudflare dashboard.
2. Create an API token (Object Read + Write).
3. Set in `.env.local`:
   ```
   MEDIA_STORAGE=r2
   R2_ENDPOINT=https://<account-id>.r2.cloudflarestorage.com
   R2_BUCKET=cybercurator-media
   R2_ACCESS_KEY_ID=<access-key-id>
   R2_SECRET_ACCESS_KEY=<secret>
   R2_PUBLIC_BASE=https://media.yourdomain.com   # custom domain bound to the bucket
   ```

## Deployment

- **Self-hosted (Node 24+)** — the in-process scheduler runs automatically. Mount `DATA_DIR` on a persistent volume so the SQLite DB and local media survive restarts/redeploys.
- **Vercel / serverless** — schedule externally: `.github/workflows/scheduler.yml` POSTs hourly to `/api/run` with Bearer `ADMIN_TOKEN` (set both as GitHub Actions secrets). Vercel Cron is *not* used — the Hobby plan allows only one cron run per day, which is useless for curation (this limitation also rejects deployments whose `vercel.json` declares sub-daily crons). On a Pro plan you may add a `crons` entry to `vercel.json` hitting `GET /api/run` and set `CRON_SECRET`; the route accepts it. `/api/run` is authenticated either way: unauthenticated calls are rejected. Serverless filesystems are ephemeral, so persistence uses Cloudflare R2: set `MEDIA_STORAGE=r2` for media and let DB snapshot sync (`db-sync.ts`) keep the SQLite file in R2 (`DB_SNAPSHOT_KEY`, keep it in a private prefix/bucket — the snapshot contains your whole database). There is no Postgres backend; SQLite + R2 snapshots are the storage story.
- **Local AI when hosted** — a provider base URL is just an HTTP target. To use Ollama/OmniRoute/FreeLLM on your own machine, expose it with a tunnel (Cloudflare Tunnel, ngrok, Tailscale) and set that public URL as `CUSTOM_LLM_BASE_URL` (or pin a feed to the `custom` provider). A plain `localhost` only works when the gateway runs on the same host as the app.

## User stories

| User story | Where it's handled |
|---|---|
| **Reader** opens the home page and browses curated stories | `/` with search + pagination + category filters |
| **Reader** searches for a topic | `/?q=…` full-text search over title + excerpt |
| **Reader** reads an article | `/post/[slug]` with JSON-LD, canonical-to-source, source credit, related posts |
| **Reader** follows the blog via RSS | `/feed.xml` (the blog's own output) |
| **Search engine** discovers posts | `/sitemap.xml` + per-post `rel=canonical` + OG/JSON-LD |
| **Operator** adds a feed | `/admin/feeds` (name, category, interval, max items, preferred provider) |
| **Operator** sees which AI gateways are live | `/admin/settings` → *Test providers* (pings each gateway) |
| **Operator** pins a feed to local AI | per-feed “spin:” picker on the feeds page → `preferred_provider` |
| **Operator** reviews spun posts before they go live | `/admin/posts` queue with original-vs-spun preview + publish/discard/retry |
| **Operator** auto-publishes trusted feeds | settings → *Auto-publish* |
| **Operator** ingests a story not in any feed | dashboard → *Ingest a story by URL* (`POST /api/posts`) |
| **Operator** schedules pulls | in-process scheduler (self-hosted, `SCHEDULER_MODE=in-process`) or GitHub Actions hourly (`POST /api/run`, Bearer `ADMIN_TOKEN`) — Vercel Cron needs Pro (Hobby: 1/day) |

## Production checklist

- Set `ADMIN_TOKEN` (otherwise a per-boot random token is logged).
- Set `DATA_DIR` to a persistent path.
- Pick your provider chain: `auto` is the default; use the *Test providers* button to confirm reachability before enabling auto-publish.
- Decide `MEDIA_STORAGE` (local vs R2) and configure accordingly.
- Enable `CANONICAL_TO_SOURCE` + `LINK_TO_SOURCE` for SEO credit to the original publishers.
- For serverless, enable the GitHub Actions scheduler (secrets `NEXT_PUBLIC_SITE_URL` + `ADMIN_TOKEN`) or your own cron hitting `POST /api/run`. Local media storage is unavailable serverless — use `MEDIA_STORAGE=r2`.

## License

This project is MIT-licensed (see `LICENSE`). It is an independent re-implementation of the *concepts* of the original CyberSyn code (GPL-3.0, CyberSEO Lite) for a modern Node.js stack; no original GPL code is included.
