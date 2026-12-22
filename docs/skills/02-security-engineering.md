# Skill 02 — Security Engineering

**Purpose:** the app renders **untrusted third-party HTML** (feeds, LLM
output) and fetches **arbitrary URLs** — two of the highest-risk surfaces in
a curation engine. Get both right or the app is an XSS + SSRF proxy.

## Reference repos (techniques synthesized)
- `cure53/DOMPurify` — DOM/JS-based XSS sanitizer, explicit tag/attr whitelist
- `simonw/safe-html-rendering` (gist) — whitelist + URI protocol validation
- `agents-inc/skills` (security patterns) — XSS prevention, CSP headers
- `express-rate-limit` / `koa-ratelimit` — rate limiting
- `helmet` / `csp` — secure default headers (CSP, HSTS, X-Frame-Options)
- `undici` + SSRF allowlists — block private/link-local IP ranges, DNS-rebind
- `agentic-rss-parser` SSRF-hardening notes — close DNS-rebinding + IPv6
  link-local gaps, streaming size caps
- `jsonwebtoken` / `jose` — stateless admin tokens
- `argon2` / `scrypt` — credential hashing
- `csurf` / `double-submit` — CSRF for state-changing admin actions
- `ssrf-safeguard` / `is-in-ssh` — private-IP detection
- `OWASP nodejs` — input validation, output encoding

## Harmonized techniques
1. **Sanitize at the trust boundary, twice.** LLM output *and* source HTML
   pass a whitelist sanitizer (`p, h2–h4, a, img, ul/ol/li, blockquote,
   pre/code, strong/em, br`) before storage **and** before render. `h1`
   inside a body is demoted to `h2`. This is already in `sanitizeHtml`.
2. **URI protocol allowlist.** Only `http(s):` and relative `/#` URLs survive
   `href`/`src`; strip `javascript:`, `data:` (except tiny `data:image`),
   `vbscript:`. Already enforced.
3. **SSRF-guard every outbound fetch** (feeds, full-text, images). Resolve
   the hostname first; reject private/link-local/loopback ranges
   (`10/8, 172.16/12, 192.168/16, 127/8, 169.254/16, ::1, fe80::/10, fc00::/8`)
   **and** re-check after redirect to defeat DNS-rebinding. Add a domain
   allow/deny toggle so ops can restrict to known publishers.
4. **Auth + CSRF.** Admin cookie is httpOnly + SameSite=Lax; for
   state-changing API routes, add a `CSRF` token check or `Origin` allowlist.
   Admin token: support a real secret (ADMIN_TOKEN) over the dev-issued one.
5. **Rate-limit** the public ingest + run endpoints so a hostile caller can't
   trigger unbounded fetches.
6. **Headers.** Serve `Content-Security-Policy: default-src 'self'; img-src
   'self' <media-origin>; connect-src 'self'`, `X-Content-Type-Options`,
   `Referrer-Policy: no-referrer`.

## CyberCurator: apply
- Sanitizer + protocol filter are in place. **Add:** an SSRF resolver
  wrapper around every `fetch` (feed fetch, `extractFullText`, media
  download), `helmet`-equivalent headers via a Next `headers` config, and a
  small rate limiter on `/api/run` + `/api/posts`.
