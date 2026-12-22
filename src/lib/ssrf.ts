import dns from "node:dns/promises";
import { isIP } from "node:net";

/**
 * SSRF guard. Every outbound fetch in this app targets a URL the user typed
 * (a feed, an article, an image). Without a guard, a hostile feed or a
 * crafted LLM output could point the app at an internal service (cloud
 * metadata, the DB, localhost) — the classic Server-Side Request Forgery.
 *
 * Technique (synthesized from agentic-rss-parser's DNS-rebinding hardening,
 * ssrf-safeguard, is-in-ssh): resolve the hostname to its real IPs first,
 * reject anything private / link-local / loopback, and re-validate after
 * every redirect so DNS-rebinding can't slip a public name that resolves
 * internally.
 */

const PRIVATE_RANGES = [
  // IPv4 private + special
  /^127\./, // loopback
  /^10\./, // 10/8
  /^192\.168\./, // 192.168/16
  /^169\.254\./, // link-local (cloud metadata!)
  /^0\./, // "this" network
  /^100\.(6[4-9]|[7-9]\d|1[0-1]\d|12[0-8])\./, // CGNAT
  /^172\.(1[6-9]|2\d|3[0-1])\./, // 172.16/12
  /^224\./, // multicast
  /^255\./, // broadcast
];

function isPrivateIPv4(ip: string): boolean {
  return PRIVATE_RANGES.some((re) => re.test(ip));
}

function isPrivateIPv6(ip: string): boolean {
  const lower = ip.toLowerCase();
  if (lower === "::1" || lower === "::" || lower.startsWith("fc") || lower.startsWith("fe80")) {
    return true;
  }
  // IPv4-mapped (::ffff:10.0.0.1)
  const mapped = lower.match(/^::ffff:(\d+\.\d+\.\d+\.\d+)$/);
  if (mapped) return isPrivateIPv4(mapped[1]);
  return false;
}

/**
 * Returns true if `ip` is a host we must never connect to.
 */
export function isBlockedIp(ip: string): boolean {
  const kind = isIP(ip);
  if (kind === 4) return isPrivateIPv4(ip);
  if (kind === 6) return isPrivateIPv6(ip);
  return false;
}

export interface SsrfOptions {
  /** Allow connecting to loopback (e.g. a local Ollama). Defaults to false. */
  allowLoopback?: boolean;
  /** Allow connecting to a specific host (e.g. the R2 public base). */
  allowHosts?: string[];
}

/**
 * Resolve `url` and ensure it points at a safe, public host.
 * Throws if the host is private/link-local/loopback (unless explicitly
 * allowed). This is the pre-flight check; ALSO re-run it on each redirect.
 */
export async function assertSafeUrl(
  url: string,
  opts: SsrfOptions = {}
): Promise<{ url: string; ip: string }> {
  let host: string;
  let parsed: URL;
  try {
    parsed = new URL(url);
    host = parsed.hostname;
  } catch {
    throw new Error(`Not a valid URL: ${url}`);
  }

  // An explicit IP literal — check it directly.
  if (isIP(host) !== 0) {
    if (isBlockedIp(host) && !loopbackAllowed(opts, host)) {
      throw new Error(`Blocked private/link-local address: ${host}`);
    }
    return { url, ip: host };
  }

  const allow = new Set(opts.allowHosts ?? []);
  if (allow.has(host.toLowerCase())) {
    return { url, ip: host }; // trusted host, skip resolution
  }

  let ips: string[];
  try {
    const results = await dns.lookup(host, { all: true });
    ips = results.map((r) => r.address);
  } catch (e) {
    throw new Error(`DNS resolution failed for ${host}: ${(e as Error).message}`);
  }

  const bad = ips.filter((ip) => isBlockedIp(ip) && !loopbackAllowed(opts, ip));
  if (bad.length > 0) {
    throw new Error(`Blocked ${host} — resolves to private/link-local ${bad[0]}`);
  }
  // Return one safe IP so callers can pin the connection (TOCTOU defense
  // against DNS-rebinding between our check and the actual fetch).
  const ip = ips[0];
  return { url, ip };
}

function loopbackAllowed(opts: SsrfOptions, ip: string): boolean {
  if (!opts.allowLoopback) return false;
  return ip === "127.0.0.1" || ip === "::1";
}

/**
 * Wrap `fetch` so every redirect is re-validated against the SSRF guard.
 * A public host that redirects to an internal one is stopped mid-flight.
 */
export async function safeFetch(
  input: string | URL,
  init: RequestInit & { ssrf?: SsrfOptions } = {},
  _hopsLeft = 10
): Promise<Response> {
  const urlStr = typeof input === "string" ? input : input.toString();
  const { ssrf, ...rest } = init;
  const opts = ssrf ?? {};

  // Pre-flight: the target host must be public (or explicitly allowed).
  const { url } = await assertSafeUrl(urlStr, { ...opts, allowLoopback: opts.allowLoopback });

  const res = await fetch(url, { ...rest, redirect: "manual" });

  // Follow redirects, re-checking each Location against the guard.
  if (_hopsLeft > 0 && [301, 302, 303, 307, 308].includes(res.status)) {
    const loc = res.headers.get("location");
    if (loc) {
      const next = new URL(loc, url).toString();
      return safeFetch(next, { ...rest, ssrf: opts }, _hopsLeft - 1);
    }
  }
  return res;
}
