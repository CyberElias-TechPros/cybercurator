import { ADMIN_COOKIE, adminToken, safeEqual, verifyAdminSession } from "@/lib/crypto";

export { adminToken, ADMIN_COOKIE, safeEqual };

function cookieValue(req: Request): string | null {
  const raw = req.headers.get("cookie")?.match(new RegExp(`(?:^|; )${ADMIN_COOKIE}=([^;]*)`))?.[1];
  if (!raw) return null;
  try {
    return decodeURIComponent(raw);
  } catch {
    return raw;
  }
}

export function bearerToken(req: Request): string | null {
  const auth = req.headers.get("authorization");
  if (!auth) return null;
  const m = auth.match(/^Bearer\s+(.+)$/i);
  return m ? m[1].trim() : null;
}

const MUTATING = new Set(["POST", "PUT", "PATCH", "DELETE"]);

/**
 * CSRF defence for cookie-authenticated mutations: when a browser sends an
 * Origin/Referer on a mutating request it must be same-host. Bearer-token
 * (non-browser) callers are exempt — they are not ambient-authority requests.
 * Requests with no Origin/Referer at all (curl, server-to-server) are allowed
 * here and rely on the secret itself.
 */
function cookieMutationOriginOk(req: Request): boolean {
  if (!MUTATING.has(req.method.toUpperCase())) return true;
  let expectedHost: string;
  try {
    expectedHost = new URL(req.url).host;
  } catch {
    return false;
  }
  for (const header of ["origin", "referer"]) {
    const value = req.headers.get(header);
    if (!value) continue;
    try {
      if (new URL(value).host !== expectedHost) return false;
    } catch {
      return false;
    }
  }
  return true;
}

/**
 * Check admin auth on an incoming request.
 * Accepts EITHER a valid signed admin session cookie (browser UI, 24h expiry)
 * OR a Bearer token equal to ADMIN_TOKEN (external schedulers: GitHub
 * Actions, curl). The raw ADMIN_TOKEN is never accepted as a cookie value.
 */
export function isAuthed(req: Request): boolean {
  const session = cookieValue(req);
  if (session && verifyAdminSession(session)) {
    return cookieMutationOriginOk(req);
  }
  const bearer = bearerToken(req);
  if (bearer && safeEqual(bearer, adminToken())) return true;
  return false;
}

export function clientIp(req: Request): string {
  const forwarded = req.headers.get("x-forwarded-for");
  if (forwarded) return forwarded.split(",")[0].trim() || "unknown";
  return req.headers.get("x-real-ip")?.trim() || "unknown";
}

// ── Best-effort in-process rate limiting ──────────────────────────────────
// Per-instance token buckets (serverless instances each keep their own), so
// this blunts brute-force and accidental loops rather than guaranteeing a
// global quota. Pair with platform-level limits for hard guarantees.
type RateState = Map<string, number[]>;
const rateStore: RateState =
  (globalThis as { __ccRateLimits?: RateState }).__ccRateLimits ??
  (((globalThis as { __ccRateLimits?: RateState }).__ccRateLimits = new Map<string, number[]>()) as RateState);

/** Returns true when the request is within `limit` hits per `windowMs` for this bucket+IP. */
export function rateLimit(req: Request, bucket: string, limit: number, windowMs: number): boolean {
  const key = `${bucket}:${clientIp(req)}`;
  const now = Date.now();
  const cutoff = now - windowMs;
  let hits = rateStore.get(key);
  if (!hits) {
    hits = [];
    rateStore.set(key, hits);
  }
  while (hits.length && hits[0] <= cutoff) hits.shift();
  if (hits.length >= limit) return false;
  hits.push(now);
  if (rateStore.size > 5000) {
    for (const [k, v] of rateStore) {
      if (!v.length || v[v.length - 1] <= cutoff) rateStore.delete(k);
    }
  }
  return true;
}

export function ok<T>(data: T) {
  return Response.json(data);
}

export function err(status: number, message: string) {
  return Response.json({ error: message }, { status });
}
