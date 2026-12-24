import dns from "node:dns/promises";
import type { RequestOptions } from "node:http";
import http from "node:http";
import https from "node:https";
import { isIP } from "node:net";

/**
 * SSRF guard. Every outbound fetch in this app targets a URL that ultimately
 * comes from untrusted content (a feed publisher, an article page, an LLM
 * gateway setting). Without a guard, a hostile feed could point the app at
 * internal services (cloud metadata, the DB, localhost).
 *
 * Technique: resolve the hostname to its real IPs first, reject anything
 * private / link-local / loopback / reserved, then PIN the connection to a
 * validated IP (custom DNS lookup + TLS SNI for the original hostname) so a
 * DNS-rebinding second answer can't change the destination between check
 * and connect. Redirects are followed manually and every hop re-validated.
 * Response bodies are buffered with a hard byte cap.
 */

function parseIpv4(ip: string): number[] | null {
  const parts = ip.split(".");
  if (parts.length !== 4) return null;
  const nums = parts.map((p) => (/^\d{1,3}$/.test(p) ? Number(p) : NaN));
  if (nums.some((n) => !Number.isInteger(n) || n < 0 || n > 255)) return null;
  return nums;
}

function isBlockedIpv4(ip: string): boolean {
  const o = parseIpv4(ip);
  if (!o) return true; // unparseable numeric form: fail closed
  const [a, b, c] = o;
  if (a === 0) return true; // 0.0.0.0/8 "this network"
  if (a === 10) return true; // 10.0.0.0/8 private
  if (a === 127) return true; // loopback
  if (a === 169 && b === 254) return true; // link-local (cloud metadata)
  if (a === 172 && b >= 16 && b <= 31) return true; // 172.16.0.0/12 private
  if (a === 192 && b === 168) return true; // private
  if (a === 192 && b === 0 && c === 0) return true; // 192.0.0.0/24 special
  if (a === 192 && b === 0 && c === 2) return true; // TEST-NET-1
  if (a === 192 && b === 88 && c === 99) return true; // 6to4 relay (deprecated)
  if (a === 198 && (b === 18 || b === 19)) return true; // benchmarking 198.18.0.0/15
  if (a === 198 && b === 51 && c === 100) return true; // TEST-NET-2
  if (a === 203 && b === 0 && c === 113) return true; // TEST-NET-3
  if (a === 100 && b >= 64 && b <= 127) return true; // CGNAT 100.64.0.0/10
  if (a >= 224) return true; // multicast, reserved, broadcast
  return false;
}

function expandIpv6(ip: string): number[] | null {
  let s = ip.toLowerCase().split("%")[0]; // strip zone id
  // IPv4-embedded tail (::ffff:1.2.3.4 or ::1.2.3.4) -> two hex groups
  const v4match = s.match(/(\d+\.\d+\.\d+\.\d+)$/);
  if (v4match) {
    const v4 = parseIpv4(v4match[1]);
    if (!v4) return null;
    const hex = `${(((v4[0] << 8) | v4[1]) >>> 0).toString(16)}:${(((v4[2] << 8) | v4[3]) >>> 0).toString(16)}`;
    s = s.slice(0, s.length - v4match[1].length) + hex;
    if (s.endsWith(":")) s += "0"; // was a bare dotted quad; treat as :: equivalent head
  }
  const halves = s.split("::");
  if (halves.length > 2) return null;
  const parsePart = (part: string): number[] | null => {
    if (!part) return [];
    const out: number[] = [];
    for (const g of part.split(":")) {
      if (!/^[0-9a-f]{1,4}$/.test(g)) return null;
      out.push(parseInt(g, 16));
    }
    return out;
  };
  const left = parsePart(halves[0]);
  if (left === null) return null;
  let groups: number[];
  if (halves.length === 2) {
    const right = parsePart(halves[1]);
    if (right === null) return null;
    const missing = 8 - (left.length + right.length);
    if (missing < 0) return null;
    groups = [...left, ...Array(missing).fill(0), ...right];
  } else {
    if (left.length !== 8) return null;
    groups = left;
  }
  return groups;
}

function isBlockedIpv6(ip: string): boolean {
  const g = expandIpv6(ip);
  if (!g || g.length !== 8) return true; // fail closed on odd forms
  const [g0, g1, g2, g3, g4, g5, g6, g7] = g;
  if (g.every((x) => x === 0)) return true; // :: unspecified
  if (g0 === 0 && g1 === 0 && g2 === 0 && g3 === 0 && g4 === 0 && g5 === 0 && g6 === 0 && g7 === 1) return true; // ::1
  if ((g0 & 0xfe00) === 0xfc00) return true; // fc00::/7 unique-local
  if ((g0 & 0xffc0) === 0xfe80) return true; // fe80::/10 link-local
  if ((g0 & 0xffc0) === 0xfec0) return true; // fec0::/10 site-local (deprecated)
  if ((g0 & 0xff00) === 0xff00) return true; // ff00::/8 multicast
  if (g0 === 0x0100 && g1 === 0 && g2 === 0 && g3 === 0) return true; // 100::/64 discard-only
  if (g0 === 0x2001 && g1 === 0x0db8) return true; // 2001:db8::/32 documentation
  if (g0 === 0x2001 && g1 === 0x0000) return true; // Teredo 2001::/32
  // IPv4-mapped ::ffff:a.b.c.d and NAT64 64:ff9b::/96 / 64:ff9b:1::/48 embed an IPv4
  const embedded: string | null =
    g0 === 0 && g1 === 0 && g2 === 0 && g3 === 0 && g4 === 0 && g5 === 0xffff
      ? `${g6 >> 8}.${g6 & 0xff}.${g7 >> 8}.${g7 & 0xff}`
      : g0 === 0x0064 && g1 === 0xff9b && g2 === 0 && g3 === 0 && g4 === 0 && g5 === 0
        ? `${g6 >> 8}.${g6 & 0xff}.${g7 >> 8}.${g7 & 0xff}`
        : null;
  if (embedded) return isBlockedIpv4(embedded);
  if (g0 === 0x0064 && g1 === 0xff9b) return true; // local-use NAT64 64:ff9b:1::/48
  if (g0 === 0x2002) {
    // 6to4 embeds the IPv4 gateway in bits 16..48
    const v4 = `${g1 >> 8}.${g1 & 0xff}.${g2 >> 8}.${g2 & 0xff}`;
    if (isBlockedIpv4(v4)) return true;
  }
  return false;
}

/**
 * Returns true if `ip` is a host we must never connect to.
 */
export function isBlockedIp(ip: string): boolean {
  const kind = isIP(ip.split("%")[0]);
  if (kind === 4) return isBlockedIpv4(ip);
  if (kind === 6) return isBlockedIpv6(ip);
  return false;
}

function isLoopbackIp(ip: string): boolean {
  const clean = ip.toLowerCase().split("%")[0];
  if (clean === "::1") return true;
  const v4 = parseIpv4(clean);
  if (v4) return v4[0] === 127;
  const g = expandIpv6(clean);
  if (g && g[5] === 0xffff && g.slice(0, 5).every((x) => x === 0)) {
    return parseIpv4(`${g[6] >> 8}.${g[6] & 0xff}.${g[7] >> 8}.${g[7] & 0xff}`)?.[0] === 127;
  }
  return false;
}

export interface SsrfOptions {
  /** Allow connecting to loopback (e.g. a local Ollama). Defaults to false. */
  allowLoopback?: boolean;
  /** Allow connecting to a specific host (e.g. the R2 public base). */
  allowHosts?: string[];
}

function loopbackAllowed(opts: SsrfOptions, ip: string): boolean {
  return !!opts.allowLoopback && isLoopbackIp(ip);
}

/**
 * Resolve `url` and ensure it points at a safe, public host.
 * Throws if the host is private/link-local/loopback/reserved (unless
 * explicitly allowed). This is the pre-flight check; ALSO re-run it on each
 * redirect (handled inside safeFetch).
 */
export async function assertSafeUrl(
  url: string,
  opts: SsrfOptions = {}
): Promise<{ url: string; ip: string }> {
  let parsed: URL;
  try {
    parsed = new URL(url);
  } catch {
    throw new Error(`Not a valid URL: ${url}`);
  }
  if (parsed.protocol !== "http:" && parsed.protocol !== "https:") {
    throw new Error(`Unsupported URL scheme: ${parsed.protocol}`);
  }
  const host = parsed.hostname;

  // An explicit IP literal — check it directly.
  if (isIP(host) !== 0) {
    if (isBlockedIp(host) && !loopbackAllowed(opts, host)) {
      throw new Error(`Blocked private/link-local address: ${host}`);
    }
    return { url, ip: host };
  }

  const allow = new Set((opts.allowHosts ?? []).map((h) => h.toLowerCase()));
  if (allow.has(host.toLowerCase())) {
    return { url, ip: host }; // trusted host, skip resolution
  }

  let ips: string[];
  try {
    const results = await dns.lookup(host, { all: true, verbatim: true });
    ips = results.map((r) => r.address);
  } catch (e) {
    throw new Error(`DNS resolution failed for ${host}: ${(e as Error).message}`);
  }
  if (!ips.length) throw new Error(`DNS resolution failed for ${host}: no addresses`);

  const bad = ips.filter((ip) => isBlockedIp(ip) && !loopbackAllowed(opts, ip));
  if (bad.length > 0) {
    throw new Error(`Blocked ${host} — resolves to private/link-local ${bad[0]}`);
  }
  // Prefer IPv4 for pinning (widest compatibility); every candidate was
  // validated above, so pinning to this one cannot land on a blocked IP.
  const ip = ips.find((a) => isIP(a) === 4) ?? ips[0];
  return { url, ip };
}

export interface SafeFetchInit extends RequestInit {
  ssrf?: SsrfOptions;
  /** Hard cap on response body size in bytes (default 10 MB). */
  maxBytes?: number;
}

async function bodyToBuffer(body: BodyInit | null | undefined): Promise<Buffer | undefined> {
  if (body === undefined || body === null) return undefined;
  if (typeof body === "string") return Buffer.from(body);
  if (body instanceof URLSearchParams) return Buffer.from(body.toString());
  if (body instanceof ArrayBuffer) return Buffer.from(body);
  if (ArrayBuffer.isView(body)) return Buffer.from(body.buffer, body.byteOffset, body.byteLength);
  if (typeof Blob !== "undefined" && body instanceof Blob) return Buffer.from(await body.arrayBuffer());
  throw new Error("safeFetch does not support streaming/FormData request bodies");
}

/** Read a fetch Response body with a hard byte cap, streaming. */
export async function readResponseBufferCapped(res: Response, maxBytes: number): Promise<Buffer> {
  const declared = Number(res.headers.get("content-length") ?? "");
  if (Number.isFinite(declared) && declared > maxBytes) {
    throw new Error(`Response too large: ${declared} bytes (limit ${maxBytes})`);
  }
  if (!res.body) {
    const buf = Buffer.from(await res.arrayBuffer());
    if (buf.byteLength > maxBytes) throw new Error(`Response too large: ${buf.byteLength} bytes (limit ${maxBytes})`);
    return buf;
  }
  const reader = res.body.getReader();
  const chunks: Buffer[] = [];
  let total = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    total += value.byteLength;
    if (total > maxBytes) {
      await reader.cancel().catch(() => {});
      throw new Error(`Response too large: exceeded ${maxBytes} bytes`);
    }
    chunks.push(Buffer.from(value));
  }
  return Buffer.concat(chunks, total);
}

export async function readResponseTextCapped(res: Response, maxBytes: number): Promise<string> {
  return (await readResponseBufferCapped(res, maxBytes)).toString("utf8");
}

/** One request pinned to a previously validated IP (no second DNS answer). */
type PinnedLookupCallback = (
  err: NodeJS.ErrnoException | null,
  address: string | { address: string; family: number }[],
  family?: number
) => void;

/**
 * DNS `lookup` pinned to one pre-validated IP. Honors BOTH Node call
 * contracts: classic `(address, family)` and the `autoSelectFamily`
 * form (default on modern Node) which passes `{ all: true }` and
 * expects an array of `{ address, family }`. Returning a bare string
 * for the `all` form makes net iterate the string's characters and
 * throw ERR_INVALID_IP_ADDRESS ("Invalid IP address: undefined") —
 * which broke every real-hostname fetch (IP literals skip lookup, so
 * loopback-only local proofs never hit it).
 */
export function pinnedLookup(ip: string) {
  const family = isIP(ip);
  return (_hostname: string, options: unknown, callback: PinnedLookupCallback) => {
    const cb = (typeof options === "function" ? options : callback) as PinnedLookupCallback;
    if (typeof options === "object" && options !== null && (options as { all?: unknown }).all) {
      cb(null, [{ address: ip, family }]);
    } else {
      cb(null, ip, family);
    }
  };
}

function pinnedRequest(
  parsed: URL,
  ip: string,
  init: { method: string; headers: Record<string, string>; body?: Buffer; signal?: AbortSignal | null },
  maxBytes: number
): Promise<Response> {
  return new Promise((resolve, reject) => {
    const isHttps = parsed.protocol === "https:";
    const port = parsed.port ? Number(parsed.port) : isHttps ? 443 : 80;
    const lookup = pinnedLookup(ip);
    const req = (isHttps ? https.request : http.request)(
      {
        protocol: parsed.protocol,
        hostname: parsed.hostname,
        port,
        path: `${parsed.pathname || "/"}${parsed.search}`,
        method: init.method,
        headers: init.headers,
        lookup: lookup as unknown as NonNullable<RequestOptions["lookup"]>,
        servername: isHttps && isIP(parsed.hostname) === 0 ? parsed.hostname : undefined,
        signal: init.signal ?? undefined,
      },
      (res) => {
        const chunks: Buffer[] = [];
        let total = 0;
        res.on("data", (chunk: Buffer) => {
          total += chunk.length;
          if (total > maxBytes) {
            req.destroy(new Error(`Response too large: exceeded ${maxBytes} bytes`));
            return;
          }
          chunks.push(Buffer.from(chunk));
        });
        res.on("end", () => {
          const headers = new Headers();
          for (const [k, v] of Object.entries(res.headers)) {
            if (Array.isArray(v)) v.forEach((x) => headers.append(k, x));
            else if (v !== undefined) headers.set(k, v);
          }
          const body = Buffer.concat(chunks, total);
          resolve(
            new Response(total > 0 && init.method !== "HEAD" ? body : null, {
              status: res.statusCode ?? 0,
              statusText: res.statusMessage ?? "",
              headers,
            })
          );
        });
      }
    );
    req.on("error", reject);
    if (init.body) req.write(init.body);
    req.end();
  });
}

/**
 * Wrap `fetch` so every redirect is re-validated against the SSRF guard and
 * the connection is pinned to a validated IP. A public host that redirects
 * to an internal one is stopped mid-flight.
 */
export async function safeFetch(
  input: string | URL,
  init: SafeFetchInit = {},
  _hopsLeft = 10
): Promise<Response> {
  const urlStr = typeof input === "string" ? input : input.toString();
  const { ssrf, maxBytes = 10_000_000, ...rest } = init;
  const opts = ssrf ?? {};

  const { ip } = await assertSafeUrl(urlStr, opts);
  const parsed = new URL(urlStr);
  const method = (rest.method ?? "GET").toUpperCase();
  const headers = new Headers(rest.headers as HeadersInit | undefined);
  if (!headers.has("accept-encoding")) headers.set("accept-encoding", "identity");

  let res: Response;
  if (isIP(ip) !== 0) {
    // Pinned path — the socket goes to the validated IP, not a fresh lookup.
    const headerObj: Record<string, string> = {};
    headers.forEach((v, k) => {
      headerObj[k] = v;
    });
    res = await pinnedRequest(
      parsed,
      ip,
      { method, headers: headerObj, body: method === "GET" || method === "HEAD" ? undefined : await bodyToBuffer(rest.body), signal: rest.signal },
      maxBytes
    );
  } else {
    // Explicitly trusted host (allowHosts) — no IP to pin to.
    res = await fetch(urlStr, { ...rest, redirect: "manual" });
  }

  if (_hopsLeft > 0 && [301, 302, 303, 307, 308].includes(res.status)) {
    const loc = res.headers.get("location");
    if (loc) {
      if (_hopsLeft === 1) throw new Error("Too many redirects");
      const next = new URL(loc, urlStr).toString();
      const convertToGet =
        res.status === 303 || ((res.status === 301 || res.status === 302) && method === "POST");
      const nextHeaders = new Headers(rest.headers as HeadersInit | undefined);
      if (convertToGet) {
        nextHeaders.delete("content-length");
        nextHeaders.delete("content-type");
      }
      return safeFetch(
        next,
        {
          ...rest,
          method: convertToGet ? "GET" : method,
          headers: nextHeaders,
          body: convertToGet ? undefined : rest.body,
          ssrf: opts,
          maxBytes,
        },
        _hopsLeft - 1
      );
    }
  }
  return res;
}
