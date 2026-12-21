import { createHash, randomBytes } from "node:crypto";

/**
 * Node-only crypto helpers. Do NOT import this from a client component —
 * `node:crypto` is unavailable in the browser bundle.
 */

export function sha256(input: string): string {
  return createHash("sha256").update(input).digest("hex");
}

export function adminToken(): string {
  if (process.env.ADMIN_TOKEN) return process.env.ADMIN_TOKEN;
  const g = globalThis as { __ccDevAdminToken?: string };
  if (!g.__ccDevAdminToken) {
    g.__ccDevAdminToken = "dev-" + randomBytes(6).toString("hex");
    console.warn(`[cybercurator] ADMIN_TOKEN is not set — dev token issued: ${g.__ccDevAdminToken}`);
  }
  return g.__ccDevAdminToken;
}

export const ADMIN_COOKIE = "cc_admin";
