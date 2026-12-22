import { createHash, createHmac, randomBytes, timingSafeEqual } from "node:crypto";

/**
 * Node-only crypto helpers. Do NOT import this from a client component —
 * `node:crypto` is unavailable in the browser bundle.
 */

export function sha256(input: string): string {
  return createHash("sha256").update(input).digest("hex");
}

/** Constant-time string comparison (length-independent via pre-hashing). */
export function safeEqual(a: string | null | undefined, b: string | null | undefined): boolean {
  const ha = createHash("sha256").update(String(a ?? "")).digest();
  const hb = createHash("sha256").update(String(b ?? "")).digest();
  return timingSafeEqual(ha, hb);
}

export function adminToken(): string {
  if (process.env.ADMIN_TOKEN) return process.env.ADMIN_TOKEN;
  if (process.env.NODE_ENV === "production") {
    // Fail closed: a missing production secret must never silently fall back
    // to a guessable/generated credential.
    throw new Error("ADMIN_TOKEN must be set in production");
  }
  const g = globalThis as { __ccDevAdminToken?: string };
  if (!g.__ccDevAdminToken) {
    g.__ccDevAdminToken = "dev-" + randomBytes(16).toString("hex");
    console.warn(`[cybercurator] ADMIN_TOKEN is not set — dev token issued: ${g.__ccDevAdminToken}`);
  }
  return g.__ccDevAdminToken;
}

export const ADMIN_COOKIE = "cc_admin";
export const ADMIN_SESSION_TTL_MS = 60 * 60 * 24 * 1000; // 24h

function sessionSignature(payload: string): string {
  return createHmac("sha256", adminToken()).update(payload).digest("hex");
}

/**
 * Mint a signed, expiring admin session cookie value. The cookie never
 * contains the raw ADMIN_TOKEN, so a leaked cookie is worthless after expiry
 * and rotating ADMIN_TOKEN invalidates every outstanding session.
 */
export function createAdminSession(nowMs: number = Date.now()): string {
  const exp = nowMs + ADMIN_SESSION_TTL_MS;
  const payload = `v1.${exp}`;
  return `${payload}.${sessionSignature(payload)}`;
}

export function verifyAdminSession(value: string | null | undefined, nowMs: number = Date.now()): boolean {
  if (!value) return false;
  const parts = value.split(".");
  if (parts.length !== 3 || parts[0] !== "v1") return false;
  const exp = Number(parts[1]);
  if (!Number.isFinite(exp) || exp <= nowMs) return false;
  try {
    return safeEqual(parts[2], sessionSignature(`v1.${parts[1]}`));
  } catch {
    return false;
  }
}
