# Skill 16 — Media Engineering

**Purpose:** grab images/video from articles, store them on free R2 (or
local), and serve them fast with modern formats.

## Reference repos (techniques synthesized)
- `forma-ecommerce` R2 doc (Williansouzh) — pure SigV4 PUT, magic-byte
  detection, custom-domain serving, key-never-reaches-browser
- `good-lly/s3mini` — ~20 KB S3 client w/ SigV4, presigned URLs, multipart
- `sharp` — resize + AVIF/WebP generation at ingest
- `vercel/next.js` `next/image` — AVIF/WebP, `remotePatterns`
- `cloudflare/s3` R2 docs — S3-compatible endpoint + API token
- `is-in-ssh` / `ssrf-safeguard` — validate media URLs (no private IPs)
- `mime` / magic-byte detection — trust bytes, not Content-Type
- `bun`/`sharp` image pipeline — format negotiation
- `content-visibility` + `loading=lazy` — media CLS control

## Harmonized techniques
1. **Localize at ingest.** Download referenced `<img>` + the OG image,
   verify magic bytes are a real image (jpeg/png/webp/gif), cap at 4 MB.
2. **R2 via S3 SigV4** (no SDK). Hand-rolled SigV4 in `lib/media.ts`;
   upload to the bucket and rewrite the `<img src>` to the public base.
   Local `public/media` fallback when R2 isn't configured.
3. **Optimize.** Generate an AVIF/WebP variant with `sharp`; serve via
   `next/image` with `remotePatterns` for the media origin.
4. **Trust bytes.** Detect type from magic bytes, not the header; reject
   non-image bytes even if the URL says `image/*`.
5. **SSRF-safe.** Only fetch media from public hosts (reuse the SSRF guard).
6. **Free tier.** R2 has no egress charges — the "free to production"
   media path.

## CyberCurator: apply
- R2 SigV4 PUT + local fallback + byte-cap + URL-rewrite are in place.
  **Add:** magic-byte type detection, a `sharp` AVIF/WebP pass, and
  `next/image` `remotePatterns` for the media origin.
