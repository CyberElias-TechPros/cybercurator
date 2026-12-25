import fs from "node:fs";
import path from "node:path";
import { createHash, createHmac } from "node:crypto";
import { getSettings } from "./settings";

/**
 * Media storage abstraction.
 *
 * - "r2":    uploads via Cloudflare R2's S3-compatible API. SigV4 signing is
 *            implemented directly with node:crypto (no SDK dependency).
 *            Public URLs come from R2_PUBLIC_BASE (a custom domain bound to
 *            the bucket, or an R2 public-access base).
 * - "local": writes into public/media so Next serves them directly.
 */

export interface StoredMedia {
  url: string;
  key: string; // bucket key or relative path
  bytes: number;
  mime: string;
  storage: "r2" | "local";
}

export async function uploadMedia(
  bytes: ArrayBuffer,
  mime: string,
  key: string
): Promise<StoredMedia> {
  const s = await getSettings();
  if (s.mediaStorage === "r2") {
    try {
      const result = await r2Put(bytes, mime, key);
      return { ...result, storage: "r2" as const };
    } catch (e) {
      console.error(`[media] R2 upload failed (${key}), falling back to local:`, (e as Error).message);
      const local = localPut(bytes, key, mime);
      return { ...local, storage: "local" };
    }
  }
  const local = localPut(bytes, key, mime);
  return { ...local, storage: "local" as const };
}

// --- Local --------------------------------------------------------------
function localPut(bytes: ArrayBuffer, key: string, mime: string) {
  const cleanKey = key.replace(/[^a-zA-Z0-9/_.-]/g, "_");
  // On a persistent host, write into public/media so Next serves it.
  // On Vercel the project dir is read-only and /var scratch files are
  // never served (they vanish on the next cold start) — fail explicitly
  // so the operator knows to switch media storage to R2.
  if (process.env.VERCEL) {
    throw new Error(
      "Local media storage is not available on Vercel (ephemeral, unserved). " +
      "Set MEDIA_STORAGE=r2 with R2_ENDPOINT/R2_BUCKET/R2_ACCESS_KEY_ID/R2_SECRET_ACCESS_KEY " +
      "so media survives cold starts.",
    );
  }
  const dest = path.join(process.cwd(), "public", "media", cleanKey);
  try {
    fs.mkdirSync(path.dirname(dest), { recursive: true });
    fs.writeFileSync(dest, Buffer.from(bytes));
  } catch (e) {
    throw new Error(
      `Local media write failed (${(e as Error).message}). Check DATA_DIR/permissions.`,
    );
  }
  // The returned URL must mirror the on-disk path exactly: Next serves
  // public/media/<key> at /media/<key>. (Previously the first path segment
  // was stripped, so every local URL 404'd.)
  const url = `/media/${cleanKey}`;
  return {
    url,
    key: `local:${cleanKey}`,
    bytes: bytes.byteLength,
    mime,
  };
}

// --- R2 / S3 SigV4 ------------------------------------------------------
function r2Credentials() {
  // Trim defensively: a trailing space/newline from a dashboard paste
  // silently breaks SigV4 (403 SignatureDoesNotMatch) even with a
  // correct key pair.
  const endpoint = process.env.R2_ENDPOINT?.trim() || "";
  const bucket = process.env.R2_BUCKET?.trim();
  const accessKeyId = process.env.R2_ACCESS_KEY_ID?.trim();
  const secret = process.env.R2_SECRET_ACCESS_KEY?.trim();
  const publicBase = process.env.R2_PUBLIC_BASE?.trim() || "";
  if (!endpoint || !bucket || !accessKeyId || !secret) {
    throw new Error("R2 credentials missing (R2_ENDPOINT, R2_BUCKET, R2_ACCESS_KEY_ID, R2_SECRET_ACCESS_KEY)");
  }
  return { endpoint, bucket, accessKeyId, secret, publicBase };
}

function sha256hex(data: Buffer | string): string {
  return createHash("sha256").update(data).digest("hex");
}

function hmac(key: Buffer | string, data: string): Buffer {
  return createHmac("sha256", key).update(data).digest();
}

async function r2Put(bytes: ArrayBuffer, mime: string, key: string): Promise<StoredMedia> {
  const { endpoint, bucket, accessKeyId, secret, publicBase } = r2Credentials();
  const body = Buffer.from(bytes);
  const cleanKey = key.replace(/[^a-zA-Z0-9/_.-]/g, "_");

  const date = new Date();
  const amzDate = date.toISOString().replace(/[:-]|\.\d{3}/g, ""); // 20250101T000000Z
  const dateStamp = amzDate.slice(0, 8);
  const region = "auto";

  const payloadHash = sha256hex(body);
  const host = new URL(endpoint).host;
  const path = `/${bucket}/${cleanKey}`;

  const canonicalHeaders =
    `host:${host}\nx-amz-content-sha256:${payloadHash}\nx-amz-date:${amzDate}\n`;
  const signedHeaders = "host;x-amz-content-sha256;x-amz-date";
  const canonicalRequest = [
    "PUT",
    path,
    "",
    canonicalHeaders,
    signedHeaders,
    payloadHash,
  ].join("\n");

  const scope = `${dateStamp}/${region}/s3/aws4_request`;
  const stringToSign = [
    "AWS4-HMAC-SHA256",
    amzDate,
    scope,
    sha256hex(canonicalRequest),
  ].join("\n");

  let k = hmac("AWS4" + secret, dateStamp);
  k = hmac(k, region);
  k = hmac(k, "s3");
  k = hmac(k, "aws4_request");
  const signature = hmac(k, stringToSign).toString("hex");

  const url = `${endpoint.replace(/\/$/, "")}${path}`;
  // The endpoint is operator configuration, not user input, but refuse
  // obviously unsupported schemes before signing anything.
  const ep = new URL(url);
  if (ep.protocol !== "https:" && ep.protocol !== "http:") {
    throw new Error(`R2 endpoint must be http(s): ${ep.protocol}`);
  }
  const res = await fetch(url, {
    method: "PUT",
    headers: {
      "Content-Type": mime,
      "x-amz-date": amzDate,
      "x-amz-content-sha256": payloadHash,
      Authorization: `AWS4-HMAC-SHA256 Credential=${accessKeyId}/${scope}, SignedHeaders=${signedHeaders}, Signature=${signature}`,
    },
    body,
  });
  if (!res.ok) {
    const text = await res.text().catch(() => "");
    throw new Error(`R2 PUT failed: ${res.status} ${text.slice(0, 200)}`);
  }

  const base = publicBase || `${endpoint.replace(/\/$/, "")}/${bucket}`;
  return {
    url: `${base.replace(/\/$/, "")}/${cleanKey}`,
    key: `r2:${cleanKey}`,
    bytes: body.byteLength,
    mime,
    storage: "r2" as const,
  };
}

/**
 * Generate WebP resize variants at the given widths (skipping widths >=
 * the source width). Progressive enhancement: callers wrap in try/catch —
 * a failure here must never block media localization. GIFs are skipped by
 * callers (a static WebP variant would flatten animation).
 */
export async function makeWebpVariants(
  bytes: ArrayBuffer,
  widths: number[]
): Promise<Map<number, ArrayBuffer>> {
  const sharp = (await import("sharp")).default;
  const input = Buffer.from(bytes);
  const meta = await sharp(input).metadata();
  const out = new Map<number, ArrayBuffer>();
  for (const w of widths) {
    if (meta.width && meta.width <= w) continue;
    const buf = await sharp(input)
      .resize({ width: w, withoutEnlargement: true })
      .webp({ quality: 78 })
      .toBuffer();
    out.set(w, buf.buffer.slice(buf.byteOffset, buf.byteOffset + buf.byteLength));
  }
  return out;
}
