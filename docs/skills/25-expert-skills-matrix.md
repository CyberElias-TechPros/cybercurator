# 25 — Expert skills matrix: everything this app needs, gap analysis, build order

> How to read this doc: §1 inventories every professional skill needed to take APK Vault
> from scratch to production *for free*; §2 maps each skill to the reference repositories
> researched on GitHub (10 per skill area, 180 total, Appendix); §3 lists user stories in
> implementation order; §4 the gaps found and what was closed; §5 the deliberate roadmap.

**Method & honesty note.** Reference repos were identified via the GitHub Search API
(sorted by stars) — real, live projects, listed verbatim in the Appendix. Patterns were
*distilled and reimplemented* in this stack (Next.js/TypeScript/SQLite), not copied
wholesale: upstream licenses vary, and stack-incompatible code would be a liability.
Each skill below names the harmonised pattern actually adopted where one exists in code.

## 1. The skills inventory (32 expert angles)

| # | Skill | Why APK Vault needs it | Status | Where it lives |
|---|-------|------------------------|--------|----------------|
| 1 | Product management & UX research | User stories, journeys, prioritisation — decides what gets built in what order | Partial — stories defined in this doc (§3); no analytics-driven roadmap yet | §3 below |
| 2 | Brand identity & naming | Trustworthy consumer brand for a download site (name, wordmark, voice) | Implemented — APK Vault + editorial system | src/app/layout.tsx, Header/Footer |
| 3 | Frontend engineering (Next.js, responsive) | Fast, mobile-first reading + admin UX on every screen size | Implemented — broadsheet grid, sticky rail, collapses to mobile | docs/skills/05 |
| 4 | Design systems & theming | Light/dark tokens, typography, component consistency | Implemented — CSS-variable tokens, Barlow/Commissioner/Plex Mono | src/app/globals.css |
| 5 | Accessibility (WCAG) | Keyboard/screen-reader users; legal + SEO quality signal | Implemented — skip-link, focus-visible, aria labels, semantic landmarks | docs/skills/06 |
| 6 | Web performance (Core Web Vitals) | LCP/CLS on mid-range phones in NG/IN/ID — the APK audience | Implemented — self-hosted fonts, lazy images; responsive image variants Roadmap | docs/skills/07 |
| 7 | Backend & API design | Feeds/posts/settings/providers APIs, admin operations | Implemented — REST, OpenAPI, typed validation | docs/skills/04 |
| 8 | Authentication & session security | Admin-only pipeline triggers, signed sessions, CSRF/rate limits | Implemented | docs/skills/02, 19 |
| 9 | Application security (SSRF/XSS) | Hostile feeds are the threat model: DNS-pinned fetch, sanitisation | Implemented | docs/skills/02 |
| 10 | Database engineering | SQLite on serverless: migrations, indexes, R2 snapshot sync | Implemented — additive migrations (view_count added this PR) | docs/skills/03, src/lib/db.ts |
| 11 | Backup & restore | Ephemeral serverless FS must never lose content | Implemented — sha256-verified R2 snapshots, merge-on-restore | docs/skills/03, src/lib/db-sync.ts |
| 12 | DevOps / serverless deployment | Vercel builds, env/secrets, zero-downtime deploys | Implemented | docs/skills/01 |
| 13 | Scheduling & automation | Hourly feed runs without Vercel Cron (Hobby limits) | Implemented — GitHub Actions → POST /api/run | docs/skills/18 |
| 14 | CI/CD & release engineering | Typecheck/audit/build gates on every PR | Implemented | docs/skills/09, 22 |
| 15 | Feed engineering (RSS/Atom) | Fetching/parsing/deduping hundreds of feeds reliably | Implemented — rss-parser behind SSRF guard, GUID+hash dedupe | docs/skills/12, src/engine/feeds.ts |
| 16 | Feed autodiscovery | Admins paste homepages, not feed URLs — must still work | NEW this PR — <link rel=alternate> following, depth-1, SSRF-guarded | src/lib/utils.ts findFeedLink |
| 17 | Full-text extraction | Feed teasers → full readable articles (Readability/Goose pattern) | Implemented | docs/skills/13, src/engine/extractor.ts |
| 18 | Deduplication (near-dupe) | Same story from 5 feeds must publish once | Implemented — content-hash + near-dupe judge | src/engine/dedupe-near.ts |
| 19 | LLM/AI engineering | Rewrite quality, provider chains, caching, circuit breakers | Implemented — 9-provider auto chain + multi-custom gateways | docs/skills/14 |
| 20 | AI cost economics | Free-first chains, spin cache, short-article bypass | Implemented | docs/skills/11 |
| 21 | Media engineering | Image localisation to R2, hotlink-proofing, attribution | Implemented — content-addressed storage; responsive variants Roadmap | docs/skills/16 |
| 22 | Editorial & curation ops | Categories, quality gates, source credit, publish workflow | Implemented — queue, auto-publish toggle, one-off ingest | docs/skills/15 |
| 23 | SEO — technical | Crawlability, schema, sitemaps, canonical strategy | Implemented — self-canonical posts, BreadcrumbList, WebSite/SearchAction JSON-LD | docs/skills/17 |
| 24 | SEO — content & keywords | Long-tail app/game searches are the traffic engine | Partial — H1/category targeting done; per-app pages are Roadmap v2 | docs/skills/17, category metadata |
| 25 | AEO / AI discoverability | llms.txt, FAQ schema, plain-text answers for AI retrievers | Implemented | src/app/llms.txt, post JSON-LD |
| 26 | Analytics & experimentation | Know what readers want; rank content by demand | Partial — first-party view counter + Most-read NEW this PR; privacy analytics Roadmap | posts.view_count |
| 27 | Observability & alerting | Provider stats, run logs, Telegram/webhook failure alerts | Implemented; external uptime monitor Roadmap | docs/skills/10, 24 |
| 28 | PWA / mobile web | Installable, app-like, home-screen presence | NEW this PR — manifest + icons; service-worker offline Roadmap | public/manifest.webmanifest |
| 29 | Android / APK domain expertise | APK/AAB formats, signing, versions, Play policy — required for a real store | Roadmap v2 — precondition for any APK hosting (see §5) | F-Droid pattern family, Appendix |
| 30 | Trust & safety / malware defence | Scanning, signature verification, DMCA process before hosting binaries | Roadmap v2 — hard gate: no APK hosting without it | docs/skills/20 (compliance) |
| 31 | Community (comments, accounts) | Returning-user loops: comments, bookmarks, collections | Roadmap v3 | — |
| 32 | Internationalisation | NG/IN/ID audiences may want localised UI later | Deferred by design — English v1; rewrite styles exist | docs/skills/23 |
| 33 | Documentation & runbooks | Operator knowledge survives context loss | Implemented — docs/skills/00–25 + README/AGENTS | docs/ |

## 2. What was missing (gap analysis, found by auditing the running app)

1. **Feed autodiscovery** — pasting a homepage URL (the natural admin behaviour) failed;
   only direct feed URLs worked. → **closed this PR.**
2. **No popularity signal** — no view counts, so no "Most read", no popularity sort, no
   demand feedback for the editorial queue. → **closed this PR** (`posts.view_count`,
   bot-filtered, first-party only).
3. **Category pages lacked structured breadcrumbs** (post pages had them). → **closed.**
4. **Not installable** — no web manifest/icons. → **closed** (manifest + generated PNG icons).
5. **No reader analytics beyond views** — privacy-friendly external analytics still Roadmap.
6. **No APK catalog/hosting/scanning** — the "store" half of the APKPure vision. Deliberately
   gated behind legal + malware-safety work (§5); shipping fake download buttons would be
   worse than not shipping them.
7. **No accounts/comments/bookmarks** — read-only Web2 publication for now (Roadmap v3).
8. **No service worker/offline**, **no responsive image variants**, **no external uptime
   monitor**, **no OPML import/export**, **no full manual post editor** (queue + one-off
   ingest exist). All Roadmap, none blocking today's user stories.

## 3. User stories in implementation order

| Order | Story | Flow | Status |
|-------|-------|------|--------|
| US-01 | As an admin, I paste any site URL and stories flow in | Admin → Feeds → paste homepage → autodiscovery → scheduled runs | **Done (this PR)** |
| US-02 | As a visitor, I see what's popular right now | Post view → counter → home "Most read" rail + `?sort=popular` | **Done (this PR)** |
| US-03 | As a search engine, I understand the site hierarchy | Category BreadcrumbList JSON-LD + self-canonical posts | **Done (this PR)** |
| US-04 | As a visitor, I install APK Vault on my home screen | Manifest + 192/512 PNG icons + apple-touch-icon | **Done (this PR)** |
| US-05 | As the owner, I see content health at a glance | Admin dashboard runs/queue + provider stats + alerts | Implemented earlier |
| US-06 | As a visitor, I download APKs safely | App catalog → version history → signature check → malware scan → download | **Roadmap v2 (§5)** |
| US-07 | As a visitor, I comment/save/bookmark | Accounts → comments (moderated) → bookmarks/collections | **Roadmap v3** |
| US-08 | As the owner, I measure growth privately | Privacy analytics (Plausible-class) on top of view_count | **Roadmap** |

## 4. What this PR implemented (in the order above)

- **US-01 — Feed autodiscovery** (`src/lib/utils.ts`, `src/engine/feeds.ts`): when a fetch
  returns HTML, the engine follows the best `<link rel="alternate">` (RSS → Atom → JSON
  Feed) exactly once through the same SSRF-guarded fetcher. Pure helpers are unit-tested
  (`test/feeds.test.ts`, 6 new tests).
- **US-02 — Popularity loop** (`src/lib/db.ts` migration `v4_post_view_count`,
  `src/app/post/[slug]/page.tsx`, `src/app/page.tsx`): bot-filtered view counter (UA sniff
  only — no cookies/IPs), "Most read" rail card, and a `sort=popular` option.
- **US-03 — Category breadcrumbs**: BreadcrumbList JSON-LD on `/category/[slug]`.
- **US-04 — PWA**: `public/manifest.webmanifest` + generated 192/512/apple-touch PNG icons
  matching `icon.svg`; layout `manifest` + `appleWebApp` metadata.

## 5. Roadmap — the store layer (v2), and its hard gates

Building a real APK store on this codebase means, in order:
1. **Legal gate**: redistribution rights per-app (F-Droid's all-FOSS catalogue is the safe
   model), trademark policy (no "Play Store"/competitor brands), DMCA/contact process.
2. **Catalogue model**: apps → versions → assets (APK/AAB), package id, developer,
   signatures/cert fingerprints, Android requirements, screenshots, permissions, changelog.
3. **Intake pipeline**: upload/mirror intake → signature verification → multi-engine
   malware scan → quarantine → publish. *No binary goes live unscanned.*
4. **Pages that rank**: `/app/<slug>/` with the long-tail title formula, version archive
   ("download old version" cluster), requirements table, what's-new — fed by the same
   editorial engine for news/reviews.
5. **v3 community**: accounts, comments with moderation queue, bookmarks/collections,
   ratings — only after trust & safety basics exist.

## Appendix — reference repositories researched per skill area (GitHub, by stars)

## RSS & feed syndication engineering
query: rss parser feed
- [mmcdole/gofeed](https://github.com/mmcdole/gofeed) ★2896 — Parse RSS, Atom and JSON feeds in Go
- [kurtmckee/feedparser](https://github.com/kurtmckee/feedparser) ★2472 — Parse feeds in Python
- [mwaterfall/MWFeedParser](https://github.com/mwaterfall/MWFeedParser) ★2261 — An Objective-C RSS / Atom Feed Parser for iOS
- [feedjira/feedjira](https://github.com/feedjira/feedjira) ★2099 — A feed parsing library
- [danmactough/node-feedparser](https://github.com/danmactough/node-feedparser) ★1971 — Robust RSS, Atom, and RDF feed parsing in Node.js
- [jeckman/YouTube-Downloader](https://github.com/jeckman/YouTube-Downloader) ★893 — PHP script for downloading videos from youtube; also parsing youtube feed into RSS enclosures for podcatchers
- [macieklamberski/feedsmith](https://github.com/macieklamberski/feedsmith) ★644 — Fast, all‑in‑one JavaScript feed parser and generator for RSS, Atom, RDF, and JSON Feed, with support for popular namespaces and O
- [prof18/RSS-Parser](https://github.com/prof18/RSS-Parser) ★632 — Kotlin Multiplatform library for parsing RSS, Atom, and RDF feeds on Android, iOS, macOS, tvOS, watchOS, JVM, JS, and Wasm.
- [ahorn/android-rss](https://github.com/ahorn/android-rss) ★525 — Lightweight Android library to parse RSS 2.0 feeds.
- [rust-syndication/rss](https://github.com/rust-syndication/rss) ★506 — Library for serializing the RSS web content syndication format

## Full-text extraction
query: readability extract article
- [extractus/article-extractor](https://github.com/extractus/article-extractor) ★1926 — To extract article from given URL
- [scotteh/php-goose](https://github.com/scotteh/php-goose) ★461 — Readability / Html Content / Article Extractor & Web Scrapping library written in PHP
- [j0k3r/graby](https://github.com/j0k3r/graby) ★391 — Graby helps you extract article content from web pages
- [hipstermojo/paperoni](https://github.com/hipstermojo/paperoni) ★132 — An article extractor in Rust
- [mohaps/xtractor](https://github.com/mohaps/xtractor) ★47 — XTractor is an algorithmic text extractor from web pages written in Java. It builds upon the "commonly used web design practices" 
- [ArchiveBox/readability-extractor](https://github.com/ArchiveBox/readability-extractor) ★46 — Javascript/Node wrapper around Mozilla's Readability library so that ArchiveBox can call it as a oneshot CLI command to extract ea
- [croqaz/a-extractor](https://github.com/croqaz/a-extractor) ★40 — Article content extraction database
- [blogsareback/extension](https://github.com/blogsareback/extension) ★11 — Browser extension for Blogs Are Back — auto-discovers RSS feeds, bypasses CORS for feed fetching, and extracts readable article co
- [Zlitus/graby.js](https://github.com/Zlitus/graby.js) ★9 — Graby extract article content from web pages, using puppeteer (Chrome Headless). Inspired by j0ck3r/graby
- [AndyTheFactory/article-extraction-dataset](https://github.com/AndyTheFactory/article-extraction-dataset) ★9 — Article title, authors, date and body extraction dataset. 

## Next.js blog / content platform
query: nextjs blog starter
- [timlrx/tailwind-nextjs-starter-blog](https://github.com/timlrx/tailwind-nextjs-starter-blog) ★10545 — This is a Next.js, Tailwind CSS blogging starter template. Comes out of the box configured with the latest technologies to make te
- [transitive-bullshit/nextjs-notion-starter-kit](https://github.com/transitive-bullshit/nextjs-notion-starter-kit) ★7041 — Deploy your own Notion-powered website in minutes with Next.js and Vercel.
- [vercel/nextjs-portfolio-starter](https://github.com/vercel/nextjs-portfolio-starter) ★729 — Easily create a portfolio with Next.js and Markdown.
- [ixartz/Next-js-Blog-Boilerplate](https://github.com/ixartz/Next-js-Blog-Boilerplate) ★689 — 🚀 Nextjs Blog Boilerplate is starter code for your blog based on Next framework. ⚡️ Made with Nextjs 12, TypeScript, ESLint, Prett
- [Hashnode/starter-kit](https://github.com/Hashnode/starter-kit) ★651 — A blog starter kit to use Hashnode as a Headless CMS using GraphQL APIs.
- [netlify-templates/nextjs-blog-theme](https://github.com/netlify-templates/nextjs-blog-theme) ★578 — A customizable Next.js and Tailwind blog starter with visual editing and Git Content Source. Designed by the Bejamas agency.
- [colinhacks/devii](https://github.com/colinhacks/devii) ★495 — A developer blog starter for 2021 (Next.js + React + TypeScript + Markdown + syntax highlighting)
- [lorenseanstewart/nextjs-mdx-blog-kit](https://github.com/lorenseanstewart/nextjs-mdx-blog-kit) ★473 — Starter code for creating a static blog system using Next.js and MDX. A service worker for offline reading is set up, and the blog
- [ChangoMan/nextjs-mdx-blog](https://github.com/ChangoMan/nextjs-mdx-blog) ★429 — UPDATED to Next.js App Router! Starter template built with Contentlayer, MDX, shadcn-ui, and Tailwind CSS.
- [coremvp/Hikari](https://github.com/coremvp/Hikari) ★389 — OPEN SOURCE: Next.js 16 starter with updated Supabase API keys, authentication, protected pages, Stripe subscription billing, docs

## Android app store server
query: android app store server
- [landy22granatt/Kumpulan-Script-Termux](https://github.com/landy22granatt/Kumpulan-Script-Termux) ★778 — Ok, Langsung Saja Ke Materi. Sesuai Judul, Disini Saya Akan Memberikan Kumpulan Script Termux Yang Masih Work. Karena, Jarang Seka
- [Taoviqinvicible/Tools-termux](https://github.com/Taoviqinvicible/Tools-termux) ★615 — 1.[Script Termux] -Cmatrix *apt-get update *apt-get upgrade *apt-get install nmap *apt-get install python *apt-get install list *a
- [chrisneagu/FTC-Skystone-Dark-Angels-Romania-2020](https://github.com/chrisneagu/FTC-Skystone-Dark-Angels-Romania-2020) ★331 — NOTICE This repository contains the public FTC SDK for the SKYSTONE (2019-2020) competition season. If you are looking for the cur
- [AsoBeast/asobeast](https://github.com/AsoBeast/asobeast) ★281 — Open-source ASO tool and keyword rank tracker for the App Store and Google Play. Try asobeast.com free for 7 days or self-host wit
- [Masudbro94/python-hacked-mobile-phone-](https://github.com/Masudbro94/python-hacked-mobile-phone-) ★167 — Open in app Get started   ITNEXT Published in ITNEXT  You have 2 free member-only stories left this month. Sign up for Medium and 
- [xuelinger2333/flutter_patcher](https://github.com/xuelinger2333/flutter_patcher) ★161 — Open-source, self-hosted over-the-air (OTA) hotfix tool for Flutter (Android & iOS). Ship critical bug fixes directly from your ow
- [plutonicdev/GroceryStore-with-server](https://github.com/plutonicdev/GroceryStore-with-server) ★133 — Grocery Store with server integration
- [subinps/TelePlay](https://github.com/subinps/TelePlay) ★131 — A self-hosted media streaming solution that lets you store, organize, and stream your video files from Telegram Servers. Access yo
- [tunaarikaya/magaza-mcp](https://github.com/tunaarikaya/magaza-mcp) ★115 — One MCP server, two stores: App Store Connect + Google Play.
- [swati1024/torrents](https://github.com/swati1024/torrents) ★112 — Skip to content   Search… All gists Back to GitHub Sign in Sign up Instantly share code, notes, and snippets.  @giansalex giansale

## Open-source APK distribution
query: fdroid server
- [tuskyapp/Tusky](https://github.com/tuskyapp/Tusky) ★2559 — An Android client for the microblogging server Mastodon
- [gotify/android](https://github.com/gotify/android) ★1556 — An app for creating push notifications for new messages posted to gotify/server.
- [f-droid/fdroidserver](https://github.com/f-droid/fdroidserver) ★849 — F-Droid server and build tools.
- [dzianisv/opencode-mobile](https://github.com/dzianisv/opencode-mobile) ★386 — OpenCode Mobile — open-source Android client for the OpenCode AI coding agent. Run AI coding sessions from your phone against your
- [NoMore201/playmaker](https://github.com/NoMore201/playmaker) ★280 — Fdroid repository manager fetching apps from Play Store
- [aoxzh/lekis-music](https://github.com/aoxzh/lekis-music) ★119 — Open-source local & NAS lossless music player (Rust + Flutter) — Zero-server SMB/WebDAV/NFS/SFTP, Navidrome/Jellyfin/Plex, WASAPI 
- [riveerxd/nightbell](https://github.com/riveerxd/nightbell) ★82 — Android uptime monitoring with no server and no account. Checks run on your phone; an outage arrives as a full-screen page with a 
- [norsehorse-dev/AgePonyAndroid](https://github.com/norsehorse-dev/AgePonyAndroid) ★59 — Kotlin implementation of the age encryption protocol for Android, with SSH key support. Encrypt and decrypt files locally — no ser
- [rustemar/voice-keyboard](https://github.com/rustemar/voice-keyboard) ★48 — Open-source Android voice keyboard. Dictate with Google Gemini, Groq, OpenAI, Mistral, OpenRouter or your own server. Optionally c
- [samyyy2311/CassetteCat](https://github.com/samyyy2311/CassetteCat) ★38 — A music player for Android. Plays your own files, Jellyfin and Navidrome/Subsonic servers, and internet radio, with synced lyrics,

## APK metadata & scanning
query: apk malware scan
- [pass-with-high-score/universal-installer](https://github.com/pass-with-high-score/universal-installer) ★2047 — A modern Android app for installing and managing APK packages with split APK support, silent install via Shizuku, and VirusTotal m
- [Net-Zer0/Git-MalScan](https://github.com/Net-Zer0/Git-MalScan) ★16 — A Python script to automatically search GitHub for .exe, .com, .pif, .msi, .scr, .bat, .cmd, .dll, .sys, .drv, .ocx, .vbs, .js, .p
- [cookiemonster/BXAQ_base.apk](https://github.com/cookiemonster/BXAQ_base.apk) ★10 — The BXAQ malware is used in China. They force tourists to install this app at the border. The malware downloads a tourist’s text m
- [repod-ce/repod](https://github.com/repod-ce/repod) ★5 — Self-hosted APT/RPM/APK repository manager with built-in malware and CVE scanning
- [Kucing-Dev/Dexscope](https://github.com/Kucing-Dev/Dexscope) ★5 — Static Android malware analysis CLI written in pure C3. Parses DEX bytecode and binary AndroidManifest.xml straight from APKs, wit
- [mal2-project/android-malware-detection_android_app](https://github.com/mal2-project/android-malware-detection_android_app) ★4 — MAL2 Android-Malware Detection - Android app for scanning your device for potentially harmful applications based on the mal_ai pre
- [Rayet63/Pocket-app-manager-](https://github.com/Rayet63/Pocket-app-manager-) ★4 — A fast, glassy Android app manager with storage analytics, usage insights, and VirusTotal malware scanning.
- [sridhar9raikar/APK-scanner](https://github.com/sridhar9raikar/APK-scanner) ★2 — Its a python script that searches an .apk file for any malware and vulnerabilities by searching specific keywords within all the f
- [mouresh/SentinelGuard-Android-Malware-Detection-Privacy-Audit](https://github.com/mouresh/SentinelGuard-Android-Malware-Detection-Privacy-Audit) ★2 — Android security application built with Flutter that provides malware detection, URL scanning, privacy auditing, APK analysis, sec
- [secbeast/SecBeastAPK](https://github.com/secbeast/SecBeastAPK) ★2 — 🚀 **SecBeastAPK** — Advanced Android Security Analysis Framework    🔍 Automated APK scanning with multiple profiles (Quick, Full, 

## PWA / installable web apps
query: pwa manifest nextjs
- [MiladJoodi/PWA_Starter](https://github.com/MiladJoodi/PWA_Starter) ★37 — A starter kit to quickly build fast, offline-capable Progressive Web Apps using Next.js 15 and TypeScript. Includes service worker
- [imekachi/next-pwa-notification](https://github.com/imekachi/next-pwa-notification) ★1 — Playground project to learn how to build PWA that can  'Add to Home screen ' and get notification
- [j4pro/junaid-home.github.io](https://github.com/j4pro/junaid-home.github.io) ★1 — Portfolio Website Artifact deployed on  **Github Pages**.
- [avvio-agency/favicon-generator](https://github.com/avvio-agency/favicon-generator) ★1 — Free favicon generator — favicon.ico, Apple touch & PWA icons, manifest and HTML snippet from one image. 100% client-side.
- [chriscodex/nextjs-pwa-manifest](https://github.com/chriscodex/nextjs-pwa-manifest) ★0 — 
- [mrdave001/nextjs-pwa-starter](https://github.com/mrdave001/nextjs-pwa-starter) ★0 — Next.js 15 PWA starter with service worker, offline support, and manifest
- [mpena2099/pwa-nextjs-skill](https://github.com/mpena2099/pwa-nextjs-skill) ★0 — Agent skill for shipping an installable PWA on Next.js App Router: manifest, icons, service worker, install button, middleware tra
- [Chea-MengLim/pwa-nextjs-setup-guide](https://github.com/Chea-MengLim/pwa-nextjs-setup-guide) ★0 — This project is configured as a Progressive Web App (PWA) using Serwist for service worker generation and runtime caching, plus a 
- [diegovasquez-ai/pwa-instalable](https://github.com/diegovasquez-ai/pwa-instalable) ★0 — Skill para Claude Code: tu app en el celular sin App Store ni Play Store. Un solo prompt: íconos, manifest, service worker y notif
- [ifeanyi-ugwu/nextjs-favicon](https://github.com/ifeanyi-ugwu/nextjs-favicon) ★0 — Generate and place all favicon files for a Next.js project in one command. Supports both the App Router and Pages Router, generate

## Privacy-first analytics
query: privacy analytics self hosted
- [umami-software/umami](https://github.com/umami-software/umami) ★40981 — Umami is a privacy-first web and product analytics platform. Traffic, campaigns, behavior, conversions, and revenue in one place. 
- [plausible/analytics](https://github.com/plausible/analytics) ★30217 — Open source, privacy-first web analytics. Lightweight, cookie-free Google Analytics alternative. Self-hosted or cloud.
- [Openpanel-dev/openpanel](https://github.com/Openpanel-dev/openpanel) ★7408 — OpenPanel is an open-source web and product analytics platform, an open-source alternative to Mixpanel with optional self-hosting.
- [electerious/Ackee](https://github.com/electerious/Ackee) ★4736 — Self-hosted, Node.js based analytics tool for those who care about privacy.
- [obsei/obsei](https://github.com/obsei/obsei) ★1462 — Open source, privacy-first Voice of Customer analytics. A self-hosted alternative to Enterpret and Unwrap that strips PII from fee
- [Swetrix/swetrix](https://github.com/Swetrix/swetrix) ★1240 — 📈 Open source, privacy-first web analytics — a cookie-less Google Analytics alternative with built-in error tracking and performan
- [medama-io/medama](https://github.com/medama-io/medama) ★650 — Self-hostable, privacy-focused website analytics.
- [shivamanupadi/traks](https://github.com/shivamanupadi/traks) ★356 — Self-hosted, privacy-friendly web analytics that deploys into your own Cloudflare account in two minutes. Free forever, MIT.
- [OmniRise/LinkBreeze](https://github.com/OmniRise/LinkBreeze) ★288 — The self-hosted Linktree alternative. Import from any competitor in 30 seconds. Multi-page, privacy-respecting analytics, one-line
- [shafy/fugu](https://github.com/shafy/fugu) ★214 — Free, privacy-friendly, simple, open-source and self-hostable product analytics.

## LLM gateway / provider fallback
query: llm gateway provider
- [coaidev/coai](https://github.com/coaidev/coai) ★9339 — 🚀 Next Gen Multi-tenant AI One-Stop Solution. Builtin Admin & Billing System. Enterprise-Grade Unified LLM Gateway Support for 200
- [aklivity/zilla](https://github.com/aklivity/zilla) ★1670 — 🦎 A lightweight, streaming-native, multi-protocol gateway for AI, APIs, and real-time data. Route LLM requests across providers, g
- [DemonDamon/AgenticX](https://github.com/DemonDamon/AgenticX) ★1426 — A unified, production-ready agent stack spanning the Python Agent Runtime, Near Desktop, and Enterprise. SDK + agx CLI + Studio, M
- [mozilla-ai/otari](https://github.com/mozilla-ai/otari) ★1139 — Open-source AI gateway you run yourself. One endpoint for 40+ providers, with virtual keys, budgets, and usage tracking.
- [lmdk321321/AI-API-Gateway-Rankings](https://github.com/lmdk321321/AI-API-Gateway-Rankings) ★1124 — AI API gateway ranking · OpenAI API reseller · Claude API relay · cheapest OpenAI API gateway · Claude API discount · AI API proxy
- [sdcb/chats](https://github.com/sdcb/chats) ★625 — A powerful and flexible frontend & AI gateway for large language models, supporting 21+ mainstream AI model providers.
- [Mirrowel/LLM-API-Key-Proxy](https://github.com/Mirrowel/LLM-API-Key-Proxy) ★567 — Universal LLM Gateway: One API, every LLM. OpenAI/Anthropic-compatible endpoints with multi-provider translation and intelligent l
- [yolorouter/yolorouter](https://github.com/yolorouter/yolorouter) ★425 — A self-hosted, OpenAI-compatible LLM gateway with multi-provider failover, key rotation, and a built-in admin console. 
- [yanstd888/9routerx](https://github.com/yanstd888/9routerx) ★401 — Self-hosted LLM gateway in one Go binary: 416 providers, 248 free models. Use Claude Code, Cursor, Codex & Cline: auto-failover, t
- [LIUFelix2004/dsh-workbuddy](https://github.com/LIUFelix2004/dsh-workbuddy) ★285 — Import WorkBuddy accounts into DeepSeek Harness as model providers: one route per account, full model list, per-account credit bal

## SEO structured data (schema.org)
query: json-ld schema seo
- [ookyet/web3-identity-seo](https://github.com/ookyet/web3-identity-seo) ★336 — Open-source architecture for making ENS identities into Google-recognized entities: Schema.org structured data, verification, and 
- [JayHoltslander/Structured-Data-JSON-LD](https://github.com/JayHoltslander/Structured-Data-JSON-LD) ★279 — Collection of structured data snippets in Google preferred JSON-LD format.
- [mjebrahimi/SeoTags](https://github.com/mjebrahimi/SeoTags) ★176 — 🚀 SeoTags generates All SEO Tags you need such as meta, link, Twitter card (twitter:), Open Graph (for Facebook) (og:), and JSON-L
- [google/schemarama](https://github.com/google/schemarama) ★152 — Schemarama is a project exploring standards-based validation for structured data, especially Schema.org.
- [bentaylor2/react-structured-data](https://github.com/bentaylor2/react-structured-data) ★135 — React Structured Data provides an easy way to add structured data to your React apps
- [public-law/schema-dot-org](https://github.com/public-law/schema-dot-org) ★79 — Easy structured data for websites. All validated for syntax and semantics. Simple declarative-style coding.
- [lexiq-legal/pydantic_schemaorg](https://github.com/lexiq-legal/pydantic_schemaorg) ★75 — Schema.org classes in pydantic
- [jdevalk/seo-graph](https://github.com/jdevalk/seo-graph) ★50 — Agent-ready SEO for JavaScript — schema.org JSON-LD graph builder with an Astro integration.
- [pedroborges/meta-tags](https://github.com/pedroborges/meta-tags) ★45 — HTML meta tags generator for PHP. Supports Open Graph, Twitter Cards, and JSON Linked Data out of the box
- [Kobee1203/schema-org-java](https://github.com/Kobee1203/schema-org-java) ★34 — Java library for working with Schema.org data in JSON-LD format

## SQLite backup & sync
query: sqlite backup sync
- [heyroute-ai/codex-threadkeeper](https://github.com/heyroute-ai/codex-threadkeeper) ★105 — Keep Codex threads visible by syncing session metadata, SQLite state, and managed backups.
- [pangkk18/codex-history-sync](https://github.com/pangkk18/codex-history-sync) ★65 — Codex History Sync is a lightweight, dependency-free Python command-line tool that updates Codex history metadata across SQLite, s
- [PhongPham101190/Red-C-SDK](https://github.com/PhongPham101190/Red-C-SDK) ★21 — MEGA SDK - Client Access Engine Coverity Scan Build Status MEGA --- The Privacy Company --- is a Secure Cloud Storage provider tha
- [RMANOV/sqlite-memory-mcp](https://github.com/RMANOV/sqlite-memory-mcp) ★19 — Local-first MCP memory for coding agents. SQLite WAL, FTS5 and hybrid search, task and session tracking, cross-machine bridge sync
- [JayacharanR/Clean-Backup](https://github.com/JayacharanR/Clean-Backup) ★19 — Intelligent media organizer with Rust-powered perceptual deduplication, on-device AI classification (scene + face recognition via 
- [vitaly-zdanevich/telegram_channel_to_static_website](https://github.com/vitaly-zdanevich/telegram_channel_to_static_website) ★11 — Sync a public Telegram channel into a self-contained Zola static website — no bot, token, or API; or full with MTProto, also with 
- [yvesdylane/dy](https://github.com/yvesdylane/dy) ★11 — Telegram bot + mini app for institute management - attendance tracking with QR codes, tasks with file submissions, notes & announc
- [TheGuyDangerous/Syncy](https://github.com/TheGuyDangerous/Syncy) ★10 — Fast, secure, local-first P2P folder sync for Windows, macOS, Linux and Android. An open-source Syncthing alternative with block-l
- [FZ2000/da-cli](https://github.com/FZ2000/da-cli) ★9 — Sync DeviantArt galleries to local folders — zero-dependency Python CLI with OAuth 2.1 PKCE, a SQLite index, and scheduled macOS s
- [HeartArmy/BookmarkSyncer](https://github.com/HeartArmy/BookmarkSyncer) ★6 — Cross‑platform backup for Brave/Chrome/Chromium history + bookmarks (SQLite → JSON/CSV), with size‑safe overwrites and easy schedu

## Design systems & dark mode
query: design system dark mode
- [akveo/nebular](https://github.com/akveo/nebular) ★8116 — :boom: Customizable Angular UI Library based on Eva Design System :new_moon_with_face::sparkles:Dark Mode
- [Madelena/Metrology-for-Hass](https://github.com/Madelena/Metrology-for-Hass) ★693 — 🎨 Give your Home Assistant a modern and clean facelift. 🟥🟧🟩🟦🟪 24 Variations with 2 Styles + 6 Colors (Magenta Red / Orange / Green
- [chrisneagu/FTC-Skystone-Dark-Angels-Romania-2020](https://github.com/chrisneagu/FTC-Skystone-Dark-Angels-Romania-2020) ★331 — NOTICE This repository contains the public FTC SDK for the SKYSTONE (2019-2020) competition season. If you are looking for the cur
- [wu-kan/jekyll-theme-WuK](https://github.com/wu-kan/jekyll-theme-WuK) ★114 — A content-first theme for Jekyll, based on GitHub primer design. Dark mode support. KaTeX, mermaid, vega-lite support. Giscus as c
- [klonnet23/helloy-word](https://github.com/klonnet23/helloy-word) ★96 —     {   "releases": {     "2.0.4": [       "[Fixed] Refresh for Enterprise repositories did not handle API error querying branches
- [drJhonatan00/Pulse](https://github.com/drJhonatan00/Pulse) ★56 — Pulse is a lightweight, responsive Progressive Web App designed to track, visualize, and analyze release downloads and repository 
- [Ch-Jad/CH-JaDi-Rajput1](https://github.com/Ch-Jad/CH-JaDi-Rajput1) ★22 — # Cmder  [![Join the chat at https://gitter.im/cmderdev/cmder](https://badges.gitter.im/Join%20Chat.svg)](https://gitter.im/cmderd
- [Infintrix-Technologies/infintrix_theme](https://github.com/Infintrix-Technologies/infintrix_theme) ★18 — Infintrix Theme – A modern, Fluent UI–inspired theme for Frappe/ERPNext with customizable fonts, colors, font sizes, dark mode, an
- [Alickx/nuxt3-blog](https://github.com/Alickx/nuxt3-blog) ★16 — 🚀 一个使用 Nuxt3、TypeScript 和 UnoCSS 构建的现代化个人博客系统。特点包括响应式设计、深色模式支持、文章搜索、评论系统以及优秀的 SEO 表现。A modern personal blog system built with Nuxt
- [JNDreviews/est-Smartphones-under-Rs.15000-](https://github.com/JNDreviews/est-Smartphones-under-Rs.15000-) ★14 — WHICH ARE THE BEST SMARTPHONES UNDER 15000 . Best Smartphones under Rs.15000 models 2021  Step by step instructions to track down 

## Web accessibility tooling
query: wcag accessibility
- [Manavarya09/design-extract](https://github.com/Manavarya09/design-extract) ★5381 — Extract any website's complete design system with one command. DTCG tokens, semantic+primitive+composite, MCP server for Claude Co
- [plugin87/ux-ui-agent-skills](https://github.com/plugin87/ux-ui-agent-skills) ★3345 — Design-system skills for Claude Code, Codex, Cursor, Copilot and Gemini CLI: DTCG tokens, WCAG 2.2 AA to AAA, 2,144 design systems
- [danfickle/openhtmltopdf](https://github.com/danfickle/openhtmltopdf) ★2211 — An HTML to PDF library for the JVM. Based on Flying Saucer and Apache PDF-BOX 2. With SVG image support. Now also with accessible 
- [brunopulis/awesome-a11y](https://github.com/brunopulis/awesome-a11y) ★2022 — A curate list about A11Y
- [wet-boew/wet-boew](https://github.com/wet-boew/wet-boew) ★1752 — Web Experience Toolkit (WET): Open source code library for building innovative websites that are accessible, usable, interoperable
- [w3c/wcag](https://github.com/w3c/wcag) ★1550 — Web Content Accessibility Guidelines
- [incluud/accessible-astro-starter](https://github.com/incluud/accessible-astro-starter) ★1201 — An Accessible, WCAG compliant Starter Theme for Astro 7+ including several accessibility features such as, better focus-outline, l
- [squizlabs/HTML_CodeSniffer](https://github.com/squizlabs/HTML_CodeSniffer) ★1148 — HTML_CodeSniffer is a client-side JavaScript application that checks a HTML document or source code, and detects violations of a d
- [protesilaos/modus-themes](https://github.com/protesilaos/modus-themes) ★921 — Highly accessible themes for GNU Emacs, conforming with the highest standard for colour contrast between background and foreground
- [ngocanhnckh/renderlint](https://github.com/ngocanhnckh/renderlint) ★795 — Lint the rendered UI: catches overflowing text, low contrast, overlaps, broken responsive layouts, emoji icons and more in any web

## Comments & community moderation
query: comment system moderation
- [hootlex/laravel-moderation](https://github.com/hootlex/laravel-moderation) ★526 — A simple Content Moderation System for Laravel 5.* that allows you to Approve or Reject resources like posts, comments, users, etc
- [karthikeyankc/discuss](https://github.com/karthikeyankc/discuss) ★22 — Discuss is an ultra-lightweight, fast, open-source comment system. A customisable 10 KB widget, threaded replies, an admin dashboa
- [AgungHari/TinyBERT-Enhanced-Chat-System-for-Mobile-Legends](https://github.com/AgungHari/TinyBERT-Enhanced-Chat-System-for-Mobile-Legends) ★9 —  I developed a TinyBERT powered chat moderation system for Mobile Legends. It classifies in-game comments as positive, neutral, or
- [CoderofOne/kirby-comments](https://github.com/CoderofOne/kirby-comments) ★8 — A lightweight, database-free comment system for Kirby CMS 5+, designed to feel native to Kirby while providing a clean moderation 
- [Venkat-023/TACOS-ToxicityAnalysis-Comment-Observation-System](https://github.com/Venkat-023/TACOS-ToxicityAnalysis-Comment-Observation-System) ★5 — This is a comment moderation system for detecting toxic, abusive, and harmful comments in online user-generated content. It levera
- [Arshia-Moharrary/iLearn-CMS](https://github.com/Arshia-Moharrary/iLearn-CMS) ★5 — iLearn-CMS is a simple yet powerful Content Management System (CMS) built with the Laravel framework. It features an advanced admi
- [fiachehr/laravel-comments-pro](https://github.com/fiachehr/laravel-comments-pro) ★4 — A professional, production-ready comments system for Laravel with nested replies, moderation, notifications, and polymorphic model
- [arpitpatel1364/InsightHub](https://github.com/arpitpatel1364/InsightHub) ★3 — The InsightHub is Blog Management System, a full-featured web application that allows users to create, edit, and categorize conten
- [dzakiluqman/TubeMod](https://github.com/dzakiluqman/TubeMod) ★3 — A web-based system designed to support YouTube comment moderation and filtering. TubeMod is built using native PHP and implements 
- [foliovision/thoughtful-comments](https://github.com/foliovision/thoughtful-comments) ★2 — Manage incomming comments more effectively by using frontend comment moderation system provided by this plugin.

## Newsletter from RSS
query: rss newsletter
- [alaskasquirrel/Email-newsletter-RSS](https://github.com/alaskasquirrel/Email-newsletter-RSS) ★1646 — 邮箱 📧 newsletter RSS 荟萃 News
- [sgermosen/xReader](https://github.com/sgermosen/xReader) ★355 — XML, NEWS, RSS & Scrapping Reader maked in Xamarin, for educational purpose.
- [ElliotKillick/rss2newsletter](https://github.com/ElliotKillick/rss2newsletter) ★281 — Convert RSS/Atom feed to email newsletters
- [LeonMusCoden/LetterFeed](https://github.com/LeonMusCoden/LetterFeed) ★218 — Convert email newsletters into RSS feeds
- [data-is-plural/newsletter-archive](https://github.com/data-is-plural/newsletter-archive) ★122 — Markdown archive & RSS/Atom feeds for Data Is Plural
- [ChengTang1205/signal-brief](https://github.com/ChengTang1205/signal-brief) ★74 — Signal Brief 信号早报 | Compare Chinese and English coverage of the same story. Open-source Python RSS aggregator with cross-language 
- [bytemain/mail2rss](https://github.com/bytemain/mail2rss) ★72 — 0 成本的邮件转RSS订阅(zero cost method for converting newsletter to RSS). Power by testmail.app and cloudflare workers
- [yl8976/Email-to-RSS](https://github.com/yl8976/Email-to-RSS) ★66 — A guide to host your own "kill-the-newsletter.com"-like email to RSS service using only free platforms (Cloudflare and ForwardEmai
- [kamui-fin/readspace](https://github.com/kamui-fin/readspace) ★48 — Self-hostable RSS reader with 120,000+ searchable feeds, newsletter support, daily digests, and polished mobile apps. Discover fee
- [EndlessFractal/Threat-Intel-Feed](https://github.com/EndlessFractal/Threat-Intel-Feed) ★42 — Automated threat intel feed parsing and consolidation💻👾🤖 

## Uptime & health monitoring
query: uptime monitor status page
- [upptime/upptime](https://github.com/upptime/upptime) ★17238 — ⬆️ GitHub Actions uptime monitor & status page by @AnandChowdhary
- [TwiN/gatus](https://github.com/TwiN/gatus) ★13196 — Automated developer-oriented status page with alerting and incident support
- [openstatusHQ/openstatus](https://github.com/openstatusHQ/openstatus) ★9329 — Open-source status page, incident response and uptime monitoring
- [statping/statping](https://github.com/statping/statping) ★7296 — Status Page for monitoring your websites and applications with beautiful graphs, analytics, and plugins. Run on any type of enviro
- [lyc8503/UptimeFlare](https://github.com/lyc8503/UptimeFlare) ★3990 — ✔ Free and serverless uptime monitoring / status page on Cloudflare Workers, with Geo-specific checks
- [kuvasz-uptime/kuvasz](https://github.com/kuvasz-uptime/kuvasz) ★768 — Kuvasz (pronounce as [ˈkuvɒs]) is an open-source uptime and SSL monitoring service, with multiple notification channels, status pa
- [SelmiAbderrahim/pulsy.org](https://github.com/SelmiAbderrahim/pulsy.org) ★556 — Pulsy is a free, open-source, self-hosted uptime monitoring   platform with incident tracking, TLS certificate checks, multi-   ch
- [VrianCao/Uptimer](https://github.com/VrianCao/Uptimer) ★497 — A Powerful Serverless Uptime Monitoring & Status Page on Cloudflare's Edge Network
- [zszszszsz/.config](https://github.com/zszszszsz/.config) ★380 — # # Automatically generated file; DO NOT EDIT. # OpenWrt Configuration # CONFIG_MODULES=y CONFIG_HAVE_DOT_CONFIG=y # CONFIG_TARGET
- [status-base/statusbase-nuxt](https://github.com/status-base/statusbase-nuxt) ★226 — A modern, zero-dependency uptime monitoring tool & status page based on GitHub Actions & Nuxt Content v2.

## Media pipeline / image localization
query: image optimization pipeline
- [mingchen/docker-android-build-box](https://github.com/mingchen/docker-android-build-box) ★627 — An optimized docker image includes Android, Kotlin, Flutter sdk.
- [sayantann11/all-classification-templetes-for-ML](https://github.com/sayantann11/all-classification-templetes-for-ML) ★308 — Classification - Machine Learning This is ‘Classification’ tutorial which is a part of the Machine Learning course offered by Simp
- [2cc2ic/Motion-Detection-System-Based-On-Background-Reconstruction](https://github.com/2cc2ic/Motion-Detection-System-Based-On-Background-Reconstruction) ★45 — This work is based on PYNQ-Z2 development board provided by organizer, and adopts the cooperation scheme of hardware and software 
- [CoBrALab/optimized_antsMultivariateTemplateConstruction](https://github.com/CoBrALab/optimized_antsMultivariateTemplateConstruction) ★41 — A re-implementation of antsMultivariateTemplateConstruction2.sh using optimized image pyramid scale-space and qbatch support
- [AgriciDaniel/claude-gif](https://github.com/AgriciDaniel/claude-gif) ★40 — Ultimate GIF creator skill for Claude Code. 6 generation pipelines: Remotion, Veo 3.1, SVG-to-transparent-GIF, FFmpeg, image seque
- [Munter/generator-greenfield](https://github.com/Munter/generator-greenfield) ★38 — A full and clean frontend web workflow Yeoman generator. Simple configuration, powerful preprocessing and image pipeline, liverelo
- [ImageArm/ImageArm](https://github.com/ImageArm/ImageArm) ★29 — Native macOS app to batch-optimize images (PNG, JPEG, HEIF, GIF, AVIF, SVG, WebP) — multi-tool pipeline, GPU acceleration, Finder 
- [hexojs/hexo-asset-pipeline](https://github.com/hexojs/hexo-asset-pipeline) ★28 — A hexo plugin to minify/optimize HTML, CSS, JS and images. Supports revisioning of assets.
- [bnussbau/epaper-pipeline-php](https://github.com/bnussbau/epaper-pipeline-php) ★23 — Convert HTML/images into optimized images for a range of e-ink devices.
- [amir2510/script](https://github.com/amir2510/script) ★20 — <!DOCTYPE html>  <html lang="en" dir="ltr" data-cast-api-enabled="true"> <head><meta name="viewport" content="width=device-width, 

## Visual regression & E2E testing
query: playwright testing template
- [Azure-Samples/contoso-real-estate](https://github.com/Azure-Samples/contoso-real-estate) ★976 — Intelligent enterprise-grade reference architecture for JavaScript, featuring OpenAI integration, Azure Developer CLI template and
- [akshayp7/playwright-typescript-playwright-test](https://github.com/akshayp7/playwright-typescript-playwright-test) ★757 —  This is a boilerplate/template for a Playwright-Typescript framework for web UI, API, mobile emulation, DB, and visual testing. D
- [vasu31dev/playwright-ts-template](https://github.com/vasu31dev/playwright-ts-template) ★139 — Playwright Typescript Automation testing framework Template is designed for Web (Desktop & Mobile), API, and Electron apps. Stable
- [asbhogal/Fyrre-Magazine](https://github.com/asbhogal/Fyrre-Magazine) ★138 — A bold, striking arts and life magazine website built as an SPA using Next.js, TypeScript, React Suspense, React Hook Form, Zod, T
- [abhaybharti/playwright-framework-template](https://github.com/abhaybharti/playwright-framework-template) ★60 — This is a Boilerplate/Template for Playwright-TypeScript framework for Web, API, Mobile, Load Testing. 
- [riipandi/vite-react-template](https://github.com/riipandi/vite-react-template) ★55 — Starter template React with Vite, React, Base UI, StyleX, TanStack, Vitest, and Testing Library. ⚡️
- [ktisakib/kazooo](https://github.com/ktisakib/kazooo) ★42 — A modern web application template built with Next.js 16, React 19, TypeScript, Tailwind CSS 4, shadcn/ui (Base UI), Supabase SSR A
- [ticup/xk6-browser-template-typescript-playwright](https://github.com/ticup/xk6-browser-template-typescript-playwright) ★38 — Template repository for a monorepo with playwright e2e tests and xk6-browser load testing, using Typescript
- [twinklejoshi/ai-agent-playwright-typescript-template](https://github.com/twinklejoshi/ai-agent-playwright-typescript-template) ★33 — Production-ready Playwright test automation starter for teams and startups: strict TypeScript, Page Object Model, environment mana
- [clerk/playwright-e2e-template](https://github.com/clerk/playwright-e2e-template) ★32 — Playwright End to End testing suite template
